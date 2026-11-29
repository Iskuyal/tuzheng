# W1-D · 金点子 5：公网在线演示托管 + IP 限流与额度自降级保护

- Task ID: `W1-D`
- Branch: `feat/nf-public-deploy`
- Status: `ready-for-agent`（`W0` 已完成，可立即从 `main` 切出分支执行）
- Blocked by: `W0`
- Owned Files（独占，不与其他 W1 分支冲突）:
  - `server/public-demo.ts`（新建：IP 滑动窗口限流、每日调用配额统计与超额降级中间件、静态 `dist/client` 托管与 SPA 回退、`/api/health`）
  - `server/serve-prod.ts`（新建：生产服务器入口，与开发入口 `server/index.ts` 完全隔离）
  - `tests/public-demo.test.ts`（新建：覆盖限流 429、每日配额耗尽 `DEMO_QUOTA_EXCEEDED`、静态资源长缓存、SPA 回退、健康检查）
  - `docs/DEPLOY-PUBLIC-DEMO.md`（新建：公网部署指南，含反向代理 SSE `X-Accel-Buffering: no`、免备案/ICP 说明、Lighthouse 验证流程）
- Forbidden Files:
  - 严禁修改 `samples/holdout-v2/manifest.json` 锁定的 12 个文件（尤其是 `server/model-settings.ts`、`package-lock.json`）
  - 本分支不修改 `server/app.ts`、`server/index.ts`、`package.json`（`serve-prod.ts` 通过 `createApp()` 挂载 `public-demo.ts` 中间件即可独立运行与测试；`W3-G` 合流时在 `package.json` 补一行 `"start:prod"`）。
- Merge Hook: `W3-G` 合流时在 `package.json` 添加 `"start:prod": "node dist/server/serve-prod.js"`，并核对 `config/tsconfig.server.build.json` 已覆盖 `server/*.ts`。

## 可直接复制给执行 Agent 的提示词

```text
你是「图证（tuzheng）」国赛冲刺线的 W1-D 执行 Agent。请在 `W0` 合入 `main` 后，从 `main` 切出分支 `feat/nf-public-deploy`，实现赛项加分项「公网在线演示」的生产托管层与防刷/自动降级保护。

### 硬约束
1. **绝对禁止修改 `samples/holdout-v2/manifest.json` 锁定的 12 个文件**（尤其是 `server/model-settings.ts` 与 `package-lock.json`）。
2. 本分支**不修改 `server/app.ts`、`server/index.ts` 与 `package.json`**，保证与其他 W1 分支 0 合并冲突。
3. **密钥安全铁律**：公网演示必须强制使用 `MODEL_CONFIG_SOURCE=env` 只读模式；若误设开放公网绑定而未配置 `MODEL_CONFIG_SOURCE=env`，`serve-prod.ts` 启动时必须明确警告或拒绝写入本机设置；禁止把任何密钥回传页面、写进 `/api/health` 或打印到 stdout/stderr。
4. 0 次真实模型调用；所有限流、配额、回退测试均使用 `supertest` 与内存伪造时钟/计数器。

### 核心任务

#### 1. 公网限流、配额保护与静态托管模块（`server/public-demo.ts`）
- 导出 `createDemoRateLimiter(options)`：
  - 基于客户端 IP（注意仅在明确配置 `TRUST_PROXY=true` 时才取 `X-Forwarded-For` 首段，默认取 `request.socket.remoteAddress` 防伪造头绕过）做滑动窗口限流（默认每 IP 每 10 分钟最多 12 次高成本模型请求，覆盖 `/api/audit/image`、`/api/source-audit/investigate`、`/api/source-audit/investigate/stream`、`/api/source-audit/resume`）。
  - 超限返回 HTTP `429`，错误体格式与全局约定一致：`{ error: { code: "RATE_LIMIT_EXCEEDED", message: "..." } }`，并附 `Retry-After` 秒数头。
- 导出 `createDailyQuotaGuard(options)`：
  - 内存统计当日（`Asia/Shanghai` 日期边界）全站付费模型调用总次数（可通过环境变量 `PUBLIC_DEMO_DAILY_QUOTA` 配置，默认 `120`；设为 `0` 表示「纯静态演示/仅允许回放与图内确定性计算」模式）。
  - **绝不拦截**只读与确定性路由：`/api/health`、`/api/samples`、`/api/audit/sample`、`/api/audit/check`、`/api/source-audit/library`、`/api/source-audit/sample`、`/api/source-audit/replay`、`/api/source-audit/replays`。
  - 配额耗尽时拦截模型调用接口，返回 HTTP `429`：`{ error: { code: "DEMO_QUOTA_EXCEEDED", message: "今日公网在线体验额度已用完，系统已为您保留免费的历史真实核验回放与图内确定性核验。", fallbackReplayId: "product-live-2026-10-13" } }`。
- 导出 `mountStaticClient(app, distClientDir)`：
  - 对 `/assets/*` 设置强缓存 `Cache-Control: public, max-age=31536000, immutable`；
  - 对 `index.html` 设置 `Cache-Control: no-cache`；
  - 对所有非 `/api/*` 的 `GET` 请求做 SPA History 回退到 `index.html`，避免评委直接刷新 `/source-audit` 或 `/audit` 出现 404！
- 导出 `registerHealthEndpoint(app, statusProvider)`：
  - `GET /api/health` 返回 `{ ok: true, mode: "public-demo" | "local", retrieval: "hybrid" | "legacy", quotaRemaining: number | null, replayAvailable: true }`（绝对不包含环境变量、密钥、Host 内网路径等敏感字段）。

#### 2. 生产服务入口（`server/serve-prod.ts`）
- 创建主 `express()` 应用，按顺序挂载：
  1. `/api/health`
  2. （当 `PUBLIC_DEMO_MODE=true` 时）IP 限流 + 每日配额拦截中间件（挂在模型接口前）
  3. 复用 `createApp()` 的全部 API 路由
  4. `mountStaticClient(app, path.resolve("dist/client"))`（确保即使未运行 `vite dev` 也能单进程提供前后端完整服务）
- 支持环境变量：`HOST`（本地默认 `127.0.0.1`，公网容器可传 `0.0.0.0`）、`PORT`（默认 `3001`）、`PUBLIC_DEMO_MODE`、`PUBLIC_DEMO_DAILY_QUOTA`、`TRUST_PROXY`。
- 注意沿用 `server/index.ts` 的 `server.on("listening" | "error")` 模式，不要把启动日志写进 `app.listen` 回调。

#### 3. 单元测试与部署文档
- `tests/public-demo.test.ts`：
  1. 用临时目录模拟 `dist/client/index.html` 与 `dist/client/assets/app.abcdef.js`，验证 `/assets/*` 带 `immutable` 缓存、`/source-audit` 刷新返回 `index.html`、`GET /api/missing` 仍走 API 404 不被吞成 HTML。
  2. 验证 IP 限流超过阈值返回 429 `RATE_LIMIT_EXCEEDED`。
  3. 验证每日配额耗尽后，`/api/source-audit/investigate` 返回 `DEMO_QUOTA_EXCEEDED` 且附 `fallbackReplayId`，而 `/api/source-audit/replay`、`/api/audit/check`、`/api/health` 仍正常返回 200！
  4. 验证 `/api/health` 不含 `apiKey` / `sk-` / 环境变量泄漏。
- `docs/DEPLOY-PUBLIC-DEMO.md`：
  - 写清一键构建与启动命令（`npm run build && MODEL_CONFIG_SOURCE=env PUBLIC_DEMO_MODE=true HOST=0.0.0.0 npx tsx server/serve-prod.ts`）
  - 给出 Nginx / Caddy 反向代理配置模板（重点标注 `proxy_buffering off;` 与 `X-Accel-Buffering: no`，保证 SSE 流式轨迹不被缓冲）
  - 提示国内主机 ICP 备案周期（1–3 周）与免备案兜底方案、以及上线后用 Chrome/Edge DevTools 跑 Lighthouse 90+ 性能审计的操作步骤。

### 验收与收尾
1. 运行：
   - `npm run typecheck`
   - `npx vitest run tests/public-demo.test.ts`
   - `npm test`
   - `npm run build`
   - `npm run docs:check`
2. 启动一次临时生产进程测试（`node dist/server/serve-prod.js` 验证 `GET /api/health` 和 `GET /source-audit` 返回 200 后立刻关闭进程，0 模型调用）。
3. 提交到 `feat/nf-public-deploy`，更新 `.scratch/national-finals-upgrade/TODO.md` 中 `W1-D` 状态与 commit SHA。
```
