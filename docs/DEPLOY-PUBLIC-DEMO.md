# 公网演示部署：限流、每日额度与生产静态托管

这份文档描述**把一个本地跑通的演示实例放到公网**时要补的那一层：不是新功能，而是保护层。
目标很朴素——评委打开链接就能自己点、自己传图，但任何人都没法把我们的模型额度刷光；额度真被刷光了，页面也没崩，而是自动退回可直接看的历史真实核验回放。

> 状态说明：本文是**待实测的部署方案**，尚未在真实公网服务器上验收。仓库当前的部署事实以[当前路线图](PHASES.md)与[当前提交材料](submission/README.md)为准，不要据本文宣称「已上公网」。

## 1. 目标拓扑

单机 + 反向代理，两个进程都不要直接暴露到公网：

```
            公网 443
               │
      ┌────────▼────────┐
      │  nginx / Caddy  │   TLS、域名、压缩、静态直出（可选）
      └────────┬────────┘
               │ http://127.0.0.1:3001
      ┌────────▼─────────────┐
      │  node serve-prod.js  │   /api/* + dist/client 静态托管
      └──────────────────────┘
               │ 服务端内存里的密钥（MODEL_API_KEY）
               ▼
        模型服务（HTTPS）
```

要点：

- **只有一个端口**：`serve-prod` 同时提供 `/api/*` 与前端产物，反代只代理一个上游，不存在前后端跨域配置；
- **反向代理负责 TLS 与域名**，Node 进程只监听回环或内网地址，证书与 443 不归它管；
- **前端产物来自 `npm run build`**（vite 的 `root` 是 `web/`，产物目录 `dist/client/`），`serve-prod` 只读不构建。

## 2. 必须设置的环境变量

下表是公网演示的最小集合。缺一项的后果写在「说明」里，别靠猜。

| 变量 | 必填 | 示例 | 说明 |
| --- | --- | --- | --- |
| `MODEL_CONFIG_SOURCE` | 是 | `env` | 公网**必须**是 `env`：模型四件套只从环境变量读取，一次快照、只读，不写回磁盘。写成 `file`（默认值）会把 API Key 落到本机配置文件里。 |
| `MODEL_PROVIDER` | 是 | `openai-responses` | 只支持 `openai-responses` / `anthropic`；与下面三项必须成套出现，缺任何一项服务端读取配置时会明确报错。 |
| `MODEL_BASE_URL` | 是 | `https://api.example.com/v1` | 必须是 HTTPS 根地址，或本机回环 HTTP；不能带凭据、查询参数、片段，也不能是完整接口路径。 |
| `MODEL_NAME` | 是 | `gpt-4.1-mini` | 模型名，最长 120 字符。 |
| `MODEL_API_KEY` | 是 | `sk-...` | 密钥。只进服务端内存，不回传页面、不写日志、不进仓库。 |
| `PUBLIC_DEMO_PORT` | 否 | `3001` | 演示端口，优先级高于 `API_PORT` / `PORT`，默认 3001。 |
| `PUBLIC_DEMO_HOST` | 否 | `127.0.0.1` | 监听地址，默认 `0.0.0.0`。用 nginx 同机反代时建议改成 `127.0.0.1`，少一层暴露面。 |
| `PUBLIC_DEMO_DAILY_QUOTA` | 否 | `120` | 每日高成本请求额度，默认 120。`0` = 纯静态演示，高成本接口一律 429 并引导看回放。 |
| `TRUST_PROXY` | 强烈建议 | `true` | 只有 `true` 时才按 `X-Forwarded-For` **首段**限流。走反代必须开，否则所有请求都被算成 `127.0.0.1` 一个桶，第 13 个人就被全站限流。不走反代时保持未设置。 |
| `PUBLIC_DEMO_STATIC_DIR` | 否 | `<仓库>/dist/client` | 静态目录，默认按启动工作目录解析 `dist/client`。 |
| `SOURCE_LIBRARY_MODE` | 否 | `extended` | 资料库档位。未设置或 `baseline` = 冻结基线 5 份；`extended` = 37 份扩展库。`/api/source-audit/library` 清单与检索读同一个判定，页面显示几条就按几条检索。默认 `baseline` 的原因写在 `server/app.ts` 的 `sourceLibraryMode()` 上方注释：两条既有 API 用例把清单与排除来源写死成基线顺序。 |
| `SOURCE_RETRIEVAL` | 否 | `hybrid` | 检索方式。未设置或任何非 `legacy` 取值都走段落级混合检索（拼错不会静默回退）；只有显式 `legacy` 才回退整篇级旧排序。回退后命中不再带段落定位。 |

> 密钥铁律：`MODEL_API_KEY` 出现在任何日志、响应或 `/api/health` 里都算事故。启动日志只打印端口、额度与配置来源。

## 3. 限流与额度

两层保护，各自管不同的事，**顺序是硬约束**：

```
/api/health  →  IP 滑动窗口限流  →  每日额度  →  业务路由  →  /api 404  →  静态托管
```

探活排在限流之前，否则额度一耗尽连探活都 429，负载均衡会误判进程已死。

### 3.1 IP 滑动窗口限流

- 默认 **每个 IP 每 10 分钟 12 次**高成本请求；
- 只统计四条真打模型的路径：`/api/audit/image`、`/api/source-audit/investigate`、`/api/source-audit/investigate/stream`、`/api/source-audit/resume`；
- 超限返回 `429` + `Retry-After`（秒），错误码 `RATE_LIMIT_EXCEEDED`；
- IP 取法：`TRUST_PROXY=true` 时取 `X-Forwarded-For` 首段并 trim，否则用连接地址；拿不到地址统一落 `unknown` 桶——**不会因为解析失败就整站放行**；
- 窗口用可注入的单调时钟，测试里能把时间推过窗口边界，不依赖真实等待。

### 3.2 每日额度

高成本请求先经过 IP 限流，再检查当天余量。输入无效、缺少模型配置、会话过期等在模型处理前被拒绝的请求不扣每日额度。开始读图、测连或调查时同步复核并扣一次，后续上游失败仍计入，同一轮调查的多次工具调用不重复扣减。

- 默认 `PUBLIC_DEMO_DAILY_QUOTA=120`，按 **Asia/Shanghai** 日边界统计（用 `Intl.DateTimeFormat` 取 `YYYY-MM-DD`，不手算 UTC 偏移，也不受夏令时影响）；
- 耗尽后高成本接口返回 `429`，错误码 `DEMO_QUOTA_EXCEEDED`，并带 `fallbackReplayId`，前端据此把页面切到历史真实核验回放；
- 额度为 `0` 时是「纯静态演示」：页面、历史回放、图内确定性核验全部可用，只有在线核验被拦；
- **永远不拦**这些路径（额度耗尽时也要能看东西）：`/api/health`、`/api/samples`、`/api/audit/sample`、`/api/audit/check`、`/api/source-audit/library`、`/api/source-audit/sample`、`/api/source-audit/replay`、`/api/source-audit/replays`。

### 3.3 调参建议

| 场景 | 建议 |
| --- | --- |
| 比赛评委开放日（几十人轮流点） | `PUBLIC_DEMO_DAILY_QUOTA=120`，限流保持默认 12/10min |
| 只给人看回放、不联网核验 | `PUBLIC_DEMO_DAILY_QUOTA=0`，最稳，零模型调用 |
| 需要长时间挂着但没人看 | `PUBLIC_DEMO_DAILY_QUOTA=0`，避免被爬虫把额度刷光 |
| 自己内网联调 | 额度调大（如 1000），并保持 `TRUST_PROXY` 未设置 |

限流默认值改不了由环境变量控制——只有单测与代码里能改。真觉得 12 次太少，先看额度够不够，不要盲目放开单 IP 频率：**单 IP 高频刷才是真正的风险源**。

## 4. 反向代理片段

### 4.1 nginx

```nginx
upstream tuzheng_demo {
  server 127.0.0.1:3001;
  keepalive 32;
}

server {
  listen 443 ssl http2;
  server_name demo.example.com;

  ssl_certificate     /etc/letsencrypt/live/demo.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/demo.example.com/privkey.pem;

  client_max_body_size 6m;      # 服务端限制单图 5 MB，前端留一点余量

  location / {
    proxy_pass http://tuzheng_demo;
    proxy_http_version 1.1;
    proxy_set_header Host              $host;
    proxy_set_header X-Real-IP         $remote_addr;
    # X-Forwarded-For 首段必须是真实客户端：用 $remote_addr 而不是 $proxy_add_x_forwarded_for，
    # 否则客户端自带一个伪造头就能把限流桶打散。
    proxy_set_header X-Forwarded-For   $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
  }

  # SSE：来源调察是流式的，必须关掉缓冲，否则事件会被攒到结束才一次性吐出。
  location = /api/source-audit/investigate/stream {
    proxy_pass http://tuzheng_demo;
    proxy_http_version 1.1;
    proxy_set_header Host              $host;
    proxy_set_header Connection        "";
    proxy_set_header X-Forwarded-For   $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;

    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 300s;   # 必须 ≥ 180s：模型一轮调查常常要 1-2 分钟
    proxy_send_timeout 300s;
    add_header X-Accel-Buffering no always;
  }

  location = /api/health {
    proxy_pass http://tuzheng_demo;
    access_log off;
  }
}
```

### 4.2 Caddy

```caddy
demo.example.com {
	tls internal

	handle /api/source-audit/investigate/stream {
		reverse_proxy 127.0.0.1:3001 {
			header_up X-Forwarded-For {remote_host}
			header_up X-Accel-Buffering "no"
			flush_interval -1          # 流式响应立刻刷出
			transport http {
				read_timeout 300s
				write_timeout 300s
			}
		}
	}

	handle {
		reverse_proxy 127.0.0.1:3001 {
			header_up X-Forwarded-For {remote_host}
		}
	}
}
```

SSE 三件套，缺一不可：**上游关缓冲**、**回 `X-Accel-Buffering: no`**、**读超时 ≥ 180s**。

### 4.3 静态资源要不要交给反代？

可以，但不是必需：`serve-prod` 已经给出正确的 `Cache-Control`（`/assets/*` 为 `public, max-age=31536000, immutable`，`index.html` 为 `no-cache`）。
要让 nginx 直接读盘托管 `dist/client`，必须保证**目录结构与服务端一致**，且 `/api/*` 仍回上游；否则 SPA 回退与 404 语义会分叉。

## 5. 健康检查

```
GET /api/health
200 { "status": "ok", "uptimeSeconds": 42, "quota": { "remaining": 118, "limit": 120 }, "version": "0.1.0" }
```

- **只看 200**：额度耗尽、限流触发都不会影响它，可以放心挂负载均衡探针；
- **不含任何敏感字段**：没有密钥、没有模型地址、没有模型名、没有 provider；
- 建议 10—30 秒一次，超时 3 秒；返回非 200 或超时即摘除。

## 6. 故障降级路径

| 现象 | 用户看到什么 | 处理 |
| --- | --- | --- |
| 额度耗尽（`DEMO_QUOTA_EXCEEDED`） | 在线核验入口收起，自动切到历史真实核验回放 + 图内确定性核验 | 次日自动恢复；也可临时把 `PUBLIC_DEMO_DAILY_QUOTA` 调大后重启 |
| 单 IP 刷得太快（`RATE_LIMIT_EXCEEDED`） | 提示「稍后再试或先看回放」，带 `Retry-After` | 无需运维介入；恶意来源可在反代层加 IP 黑名单 |
| 模型服务不可用 | 502 + 「暂时无法完成来源调查」，页面其它部分正常 | 检查 `MODEL_BASE_URL` / 网络出口；不降级成假结果 |
| 密钥缺失或配置缺项 | 环境配置缺项时拒绝启动，日志提示缺项 | 补齐环境变量后重启，**不会回退到本机配置** |
| `dist/client` 不存在 | 页面 503 `CLIENT_NOT_BUILT`；`/api/*` 仍可用 | 先跑 `npm run build` 再启动 |
| 前端发版后仍看到旧页面 | — | `index.html` 是 `no-cache`，正常刷新即可；不是缓存问题就去查反代是否覆盖了 `Cache-Control` |

设计原则：**额度耗尽不是「挂掉」，而是「换个更便宜的入口继续能用」**。回放与图内核验都不打模型，永远免费。

## 7. 上线前 7 项检查清单

1. [ ] `MODEL_CONFIG_SOURCE=env` 且四件套齐全；`curl -s localhost:3001/api/settings` 里的 `configuration.source` 是 `env`、`readOnly` 是 `true`。
2. [ ] 启动日志里没有出现密钥、模型地址或模型名（只应有端口、额度、`TRUST_PROXY` 状态与配置来源）。
3. [ ] `curl -i localhost:3001/api/health` 返回 200，响应体只有 `status` / `uptimeSeconds` / `quota` / `version`。
4. [ ] 连打 13 次 `/api/source-audit/investigate`，第 13 次是 429 且带 `Retry-After`；`/api/health` 此时仍是 200。
5. [ ] 把额度临时设成 `0` 重启：高成本接口 429 `DEMO_QUOTA_EXCEEDED`，而 `/api/source-audit/replays`、`/api/source-audit/library` 仍 200。
6. [ ] 首页 200 且 `Cache-Control: no-cache`，任一 `/assets/*.js` 200 且 `Cache-Control` 含 `immutable`；刷新 `/source-audit` 直接回车不会 404。
7. [ ] `/api/nope` 返回 **JSON** 404（不是 index.html），且反代没有把 4xx/5xx 改写成 200。

附属检查（不占 7 项名额，建议一起做）：SSE 在反代后能**边跑边出**（不是在结束才一次性刷出）；`client_max_body_size` ≥ 5 MB；`TRUST_PROXY=true` 时伪造 `X-Forwarded-For` 不能换出新额度。

## 8. 本地复现与排障

```bash
# 构建前端 + 服务端产物
npm run build

# 以公网演示方式启动（只读端口、额度与配置来源，不打印密钥）
PUBLIC_DEMO_DAILY_QUOTA=0 MODEL_CONFIG_SOURCE=env node dist/server/server/serve-prod.js

# 探活 / 限流 / 静态 / 404 语义
curl -i http://127.0.0.1:3001/api/health
curl -i http://127.0.0.1:3001/ | head -20
curl -i http://127.0.0.1:3001/api/nope
```

若服务端产物不在 `dist/server/server/`（取决于 `config/tsconfig.server.build.json` 的 `rootDir`），直接用 `npx tsx server/serve-prod.ts` 启动同样生效——两者跑的是同一份代码。

相关的运行与模型配置说明见[开发与运行](DEVELOPMENT.md)与[模型配置](MODEL-CONFIG.md)；更早的临时演示方案见[临时演示方案](DEPLOY-DEMO-QUICK.md)。

## 版本切换与回退

先在独立目录按固定提交执行 `npm ci` 和 `npm run build`。用独立端口验证健康检查、样例、深链与回放，保留上一版本的服务端和静态目录。生产服务会为支持 gzip 的客户端压缩大于等于 1 KiB 的静态文本，API 和事件流不参与。检查反向代理保留 Vary 头。

仅在授权部署且依赖风险已处理后切换上游。探活异常、深链空白、流式输出停滞或额度异常时，恢复上一版本的整套进程和静态目录，复查回放与探活。不得把本机可写配置暴露给外部。当前仅完成回环演练。
