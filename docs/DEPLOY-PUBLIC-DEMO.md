# 公网在线演示部署（生产托管层）

> **用途**：把「图证」放到公网，评委用自己的电脑直接打开，不需要我们的机器在场。
> **加分的那个点**：在线体验额度用完时，站点不报废——自动降级到已归档的真实核验回放与图内确定性核验，评委照样能看到完整证据链。
> **状态**：本文描述的托管层、限流、配额降级与 SPA 回退已由 `server/serve-prod.ts` 与 `server/public-demo.ts` 实现，并有 16 条 `supertest` 单测覆盖；公网域名与证书部分仍是操作步骤，未在本机实测。

本机演示与 Windows 服务器手工部署见[DEPLOY-WINDOWS-SERVER.md](DEPLOY-WINDOWS-SERVER.md)，模型配置项的取值规则见[MODEL-CONFIG.md](MODEL-CONFIG.md)。

---

## 1. 它比 `server/index.ts` 多了什么

| 层 | 行为 | 为什么必须有 |
| --- | --- | --- |
| 静态托管 | `/assets/*` 长缓存 `immutable`，`index.html` 走 `no-cache` | 评委刷新拿到新资源引用，不会卡在旧哈希上 |
| SPA 回退 | 非 `/api/*` 的 GET 一律回 `index.html` | 评委手打 `/source-audit` 或刷新页面不能 404 |
| 接口隔离 | `/api/*` 缺失仍是 JSON 404 | 不能被回退吞成 HTML，否则前端把一段 HTML 当 JSON 解析 |
| IP 限流 | 每 IP 每 10 分钟 12 次高成本请求，超限 429 + `Retry-After` | 挡住单人刷爆额度 |
| 每日配额 | 全站当日 120 次付费模型调用，按 `Asia/Shanghai` 零点重置 | 账单有上限；耗尽后自动降级而不是整站挂掉 |
| 健康检查 | `/api/health` 只报模式/检索路径/剩余额度/回放可用 | 监控探活，且不泄漏任何密钥与环境变量 |

**计入限流与配额的高成本路径**（每一条都会真的打一次付费模型）：

- `POST /api/audit/image`
- `POST /api/source-audit/investigate`
- `POST /api/source-audit/resume`
- `POST /api/settings/test-connection`

**永不计额、配额为 0 也照常可用**：

- `GET /api/health`、`GET /api/samples`、`GET /api/source-audit/library`、`GET /api/source-audit/sample`
- `GET /api/source-audit/replay`、`GET /api/source-audit/replays`
- `POST /api/audit/sample`、`POST /api/audit/check`（纯图内确定性计算）

> 任务书里提到的 `/api/source-audit/investigate/stream` 在当前 `server/app.ts` 中**不存在**。限流层的路径表保留了这一项，等流式路由落地时不需要再改防护层；它现在不匹配任何真实请求，因此不影响任何行为。

---

## 2. 一键构建与启动

```powershell
npm run build

$env:MODEL_CONFIG_SOURCE = "env"
$env:MODEL_PROVIDER     = "openai-responses"   # 或 anthropic
$env:MODEL_BASE_URL     = "https://api.openai.com/v1"
$env:MODEL_NAME         = "gpt-4.1-mini"
$env:MODEL_API_KEY      = "<服务端密钥>"
$env:PUBLIC_DEMO_MODE   = "true"
$env:PUBLIC_DEMO_DAILY_QUOTA = "120"
$env:HOST               = "0.0.0.0"
$env:PORT               = "3001"
$env:TRUST_PROXY        = "true"               # 只有在 nginx/Caddy 后面才设

npx tsx server/serve-prod.ts
```

`npm run build` 之后的产物入口是 `node dist/server/serve-prod.js`（`tsconfig.server.build.json` 的 `rootDir` 是仓库根，`outDir` 是 `dist/server`，所以 `server/serve-prod.ts` 实际落到 `dist/server/server/serve-prod.js`，与既有 `dist/server/server/index.js` 同级）。用 `Get-ChildItem dist -Recurse -Filter serve-prod.js` 确认一次再启动。

### 环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | 绑非回环地址时，必须同时设 `MODEL_CONFIG_SOURCE=env`，否则启动即告警 |
| `PORT` | `3001` | 非法值启动即失败并给出可读原因 |
| `PUBLIC_DEMO_MODE` | 未设 | `true` 才启用 IP 限流与每日配额 |
| `PUBLIC_DEMO_DAILY_QUOTA` | `120` | `0` = 纯静态演示模式，只留回放与图内确定性核验 |
| `TRUST_PROXY` | 未设 | 只有显式 `true` 才从 `X-Forwarded-For` 首段取 IP，否则只看 TCP 对端 |

### 密钥安全铁律

- 公网演示强制 `MODEL_CONFIG_SOURCE=env`：配置从环境变量一次读全，设置页变只读，`PUT /api/settings` 返回 409。
- 若 `HOST` 不是回环地址而 `MODEL_CONFIG_SOURCE` 不是 `env`，`serve-prod.ts` 启动时打印明确警告——那种状态下任何人都能打开设置页改模型地址，站点会变成一台公共网关。
- `/api/health` 的响应只含 `ok`、`mode`、`retrieval`、`quotaRemaining`、`replayAvailable` 五个字段；测试里逐字断言过它不含 `apiKey`、`sk-` 前缀、环境变量名与内网路径。
- 密钥只进服务端内存，不落文件、不回传页面、不进日志、不进仓库。

---

## 3. 反向代理模板

### 3.1 Nginx

关键两行是 `proxy_buffering off;` 与 `X-Accel-Buffering: no`——来源核验的流式轨迹靠 SSE 回推，缓冲一开，评委看到的就是「转圈 20 秒，然后一次性刷出全文」，追问过程的证据感全没了。

```nginx
server {
    listen 80;
    server_name demo.example.com;

    # 单张图最大 5 MB，留一点余量给表单字段
    client_max_body_size 8m;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;

        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        # 只追加真实对端；TRUST_PROXY=true 时服务端取这一段的首项
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # ── SSE：不缓冲、不压缩、不切分 ───────────────────────────
        proxy_buffering     off;
        proxy_cache         off;
        proxy_request_buffering off;
        chunked_transfer_encoding on;
        proxy_read_timeout  600s;
        proxy_send_timeout  600s;
    }

    # 静态资源在 Node 里已带 immutable，代理层别再覆盖
    location /assets/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_buffering on;
    }

    # 健康检查不写访问日志，避免日志被探活刷满
    location = /api/health {
        proxy_pass http://127.0.0.1:3001;
        access_log off;
    }
}
```

Windows 上的 nginx 把**当前工作目录**当 prefix，所有命令都必须先 `cd` 进 nginx 目录再执行 `.\nginx.exe -t` 和 `.\nginx.exe -s reload`；不要从别处调用 exe 路径，那会让它去找 `<当前目录>\conf\nginx.conf` 并报 `test failed`。完整可整份替换的配置示例见[nginx.conf.example](../config/nginx/nginx.conf.example)。

### 3.2 Caddy

Caddy 默认不缓冲响应体，SSE 开箱可用；仍显式写上头，避免以后有人加了 `encode` 全局指令把流压住。

```caddyfile
demo.example.com {
    encode zstd gzip

    @sse path /api/source-audit/*
    header @sse X-Accel-Buffering "no"
    header @sse Cache-Control "no-cache, no-transform"

    reverse_proxy 127.0.0.1:3001 {
        header_up X-Real-IP {remote_host}
        flush_interval -1
    }
}
```

`flush_interval -1` 是 Caddy 里与 `proxy_buffering off` 等价的那一下：立即刷出每个字节。

---

## 4. 国内主机、备案与免备案兜底

### 4.1 备案周期

用中国大陆境内主机对外提供 HTTP 服务，需要 ICP 备案。走完「主体信息核验 → 管局审核」的常见周期是 **1–3 周**（材料齐、主体无历史问题的偏 1 周；首次备案、跨省主体、需补充证件的最长可到 3 周）。这段时间里域名解析到境内主机也无法正常访问，所以**备案要在决定公网演示的第一天就开始，不要等代码写完**。

备案期间用境内主机的 IP 直连 + 非 80/443 端口做内部联调，不要指望评委能访问。

### 4.2 免备案兜底（三选一）

| 方案 | 适用 | 代价 |
| --- | --- | --- |
| 境外 / 港澳台 VPS（香港、新加坡） | 只要能打开、延迟可接受 | 大陆访问延迟 40–150 ms；不占备案额度 |
| 已有的备案域名 + 子路径反代 | 团队本来就有备案过的主域名 | 需要主站能加 `location /tuzheng/`，前端 `base` 要对应改 |
| 纯静态冻结演示 | 只在答辩现场给人看 | 放弃在线模型体验，只演示回放与图内确定性核验 |

免备案不等于免责任：境外主机同样要设 `PUBLIC_DEMO_DAILY_QUOTA`，否则被扫描器当免费模型网关刷是几分钟的事。

### 4.3 上线后 Lighthouse 90+

1. Chrome 无痕窗口打开线上地址，DevTools → Lighthouse → **Mobile**，类别只勾 Performance / Accessibility / Best Practices / SEO，跑一次拿基线。
2. 前端产物用 `npm run build` 的默认压缩，不要在 nginx 上用 `gzip_types *` 把已压缩的 JS 再压一遍；`/assets/*` 的 `immutable` 已经由 Node 发出，代理层别覆盖 `Cache-Control`。
3. 首屏不预加载回放 JSON：回放归档体积大，改成用户点进「历史核验」再 `fetch`。
4. 图片样例统一给 `width`/`height`，避免 CLS 扣分；样例图用 WebP。
5. Accessibility 常见扣分点是按钮缺 `aria-label`、对比度不足——按 Lighthouse 逐条点开给的 DOM 节点修，不要凭感觉调色。
6. SEO 只需保证 `index.html` 有 `<title>`、`<meta name="description">`、`lang="zh-CN"`，以及 `/robots.txt` 不误挡静态资源。
7. 每次改完重新跑 Lighthouse，直到 Performance / Accessibility / Best Practices / SEO 四项均 ≥ 90。

---

## 5. 验收与冒烟

```powershell
npm run typecheck
npx vitest run tests/public-demo.test.ts
npm test
npm run build
npm run docs:check
```

真实进程冒烟（0 次模型调用）：

```powershell
$env:PUBLIC_DEMO_MODE = "true"
$env:PUBLIC_DEMO_DAILY_QUOTA = "0"      # 纯静态：确认降级路径也活着
node dist/server/server/serve-prod.js
```

另开一个窗口：

```powershell
(Invoke-WebRequest http://127.0.0.1:3001/api/health).Content
(Invoke-WebRequest http://127.0.0.1:3001/source-audit).StatusCode   # 期望 200（SPA 回退）
```

确认 `dependencies` 里的 `public-demo.test.ts` 四组断言全绿后**立刻关掉进程**，不要让它在演示机上空跑一天把配额耗在探活上。

---

## 6. 已知取舍

- 配额与限流都是**进程内存**计数：单进程足够，多进程 / PM2 cluster 模式下每个 worker 各算一份，实际额度会翻倍。需要严格上限时上 Redis 或改成单 worker。
- 限流的桶只在有新请求时清理旧时间戳，长期运行的进程里过期 IP 会留在 Map 中。演示周期短，不为此加定时器。
- `Retry-After` 取窗口内最早一次请求到期的时间，超额请求不推进窗口——持续打点不会让等待时间无限延长。
- 配额耗尽时的降级回放固定指向 `product-live-2026-10-13` 这份已归档的真实核验记录；换归档要同步改 `DEMO_FALLBACK_REPLAY_ID` 与前端文案。
