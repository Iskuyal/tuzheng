# W1-A · 金点子 3：图证 MCP Server（对应 4% MCP + 5% 商业潜力）

- Task ID: `W1-A`
- Branch: `feat/nf-mcp-server`
- Status: `ready-for-agent`（`W0` 已完成，可立即从 `main` 切出分支执行）
- Blocked by: `W0`
- Owned Files（独占，不与其他 W1 分支冲突）:
  - `mcp/protocol.ts`（新建）
  - `mcp/tools.ts`（新建）
  - `mcp/server.ts`（新建）
  - `mcp/README.md`（新建，含 Cherry Studio / Cursor / MCP Inspector 配置样例）
  - `tests/mcp-server.test.ts`（新建）
- Forbidden Files:
  - 严禁修改 `package-lock.json` 与 `samples/holdout-v2/manifest.json` 锁定的全部 12 个文件
  - 本分支暂不修改 `package.json` 和 `server/app.ts`（留给 `W3-G` 统一加一行 `mcp:start` script，避免并行合流冲突）
- Merge Hook: `W3-G` 合流时在 `package.json` 添加 `"mcp:start": "tsx mcp/server.ts"`。

## 可直接复制给执行 Agent 的提示词

```text
你是「图证（tuzheng）」国赛冲刺线的 W1-A 执行 Agent。请在分支 `feat/nf-wave0-bugs` 合入 `main` 后，从 `main` 切出新分支 `feat/nf-mcp-server`，实现标准的图证 MCP Server（Model Context Protocol，stdio 传输），让评委或第三方客户端（Cherry Studio、Cursor、Claude Desktop、MCP Inspector）可以直接把「图证」作为外部核查工具调用。

### 硬约束
1. **绝对禁止修改 `package-lock.json` 和任何 `samples/holdout-v2/manifest.json` 锁定的 12 个文件**。
2. 为了避免改 `package-lock.json` 以及避免在并行分支制造冲突，**使用 Node 24 原生能力 + 仓库现有 `zod` 实现标准 MCP JSON-RPC 2.0 over stdio**（支持 Content-Length 帧与换行 NDJSON 两种 MCP stdio 常见封装，优先按 MCP 2024-11-05 / 2025-03-26 规范处理换行 JSON-RPC 消息），不要修改 `package.json`（`package.json` 的 `mcp:start` 入口脚本会在 W3-G 合并时统一添加）。
3. 严禁发起付费模型调用；所有工具只调用本地确定性检索与规则引擎。
4. 仅编辑 `mcp/**` 与 `tests/mcp-server.test.ts`，不要碰 `web/`、`server/`、`shared/`（只读复用 `shared/`）。

### 功能设计要求

#### 1. `mcp/protocol.ts`
- 实现轻量、强类型的 MCP stdio 传输与消息分发：
  - 支持 `initialize`（返回 `protocolVersion`、`capabilities: { tools: {}, resources: {} }`、`serverInfo: { name: "tuzheng-mcp", version: "0.1.0" }`）
  - 支持 `notifications/initialized`、`ping`
  - 支持 `tools/list`、`tools/call`
  - 支持 `resources/list`、`resources/read`
  - 对未知方法返回标准 JSON-RPC `-32601` 错误，对非法参数返回 `-32602` 或工具级 `{ isError: true, content: [...] }`。
  - 所有调试日志严格写 `process.stderr`，绝不污染 `process.stdout` 的 JSON-RPC 流。

#### 2. `mcp/tools.ts`（复用 `shared/` 确定性能力）
暴露 3 个高价值工具与 1 个只读资源：
- 工具 1：`search_official_sources`
  - 入参（zod 校验）：`metric`（string | null）、`period`（string | null）、`scope`（string | null）、`terms`（string[] optional）、`limit`（number 1..10 default 5）
  - 实现：调用 `shared/source-retrieval.ts` 的 `searchSourceLibraryForAudit`，返回命中条目的标题、发布机构、发布日期、URL、适用性（`applicableForValue` / `applicableForTerm` / `mismatchFields`）、命中段落（`paragraphOf`）及内容指纹（`fingerprint`）。
- 工具 2：`verify_numeric_claim`
  - 入参：`claimText`、`metric`、`period`、`scope`、`value`（number | null）、`basis`（`"year-on-year" | "month-on-month" | null`）、`kind`（`"direct" | "inference" | "opinion"` default `"direct"`）
  - 实现：复用 `shared/source-audit.ts` 的口径检索与 `compareValues` / `auditClaimsAgainstSources`（注意先阅读 `shared/source-audit.ts` 确认导出函数签名，不要修改 `shared/source-audit.ts`），输出结构化判断（一致 / 不一致 / 推断依据不足 / 无适用来源待核对）、计算差值与可核查原文引用；缺少来源时明确停止结论，禁止编造来源。
- 工具 3：`check_axis_distortion`
  - 入参：`firstValue`、`secondValue`、`axisMin`（number | null）、`axisMax`（number | null optional）、`unit`（string | null optional）
  - 实现：调用 `shared/axis-risk.ts` 的 `assessAxisRisk`，返回纵轴视觉放大倍数（`fromZeroRatio` vs `onAxisRatio`）、风险等级（`ok` / `misleading-risk` / `needs-confirmation`）与白话解释。
- 资源 1：`tuzheng://library/manifest`
  - `resources/list` 列出该资源；`resources/read` 返回 `SOURCE_LIBRARY` 的全量元数据摘要、官方链接、发布日期、修订链关系与 `fnv1a64` 指纹 JSON。

#### 3. `mcp/server.ts` 与 `mcp/README.md`
- `mcp/server.ts`：CLI 入口，支持 `npx tsx mcp/server.ts` 启动 stdio 服务。
- `mcp/README.md`：写清评审与答辩时的快速接入方法，给出 **Cherry Studio**、**Cursor**（`.cursor/mcp.json`）与 **MCP Inspector**（`npx @modelcontextprotocol/inspector npx tsx mcp/server.ts`）的完整配置片段与 1 分钟演示示例。

#### 4. `tests/mcp-server.test.ts`
- 使用内存流或子进程（`spawn("npx", ["tsx", "mcp/server.ts"])` 或直接测传输层 + 1 条子进程端到端握手测试）覆盖：
  1. `initialize` → `tools/list` 返回 3 个工具、`resources/list` 返回 manifest。
  2. `tools/call` 调用 `search_official_sources` 查 `2025-12` CPI，返回包含段落定位和官方 URL。
  3. `tools/call` 调用 `verify_numeric_claim` 验证「2025年12月环比上涨0.8%」，精准检出与 0.2% 矛盾；验证库外指标「核心CPI」返回无适用来源而非编造一致。
  4. `tools/call` 调用 `check_axis_distortion` 验证截断纵轴（95 起步对比 98 与 100）给出 `misleading-risk`。
  5. `resources/read` 读取 `tuzheng://library/manifest` 返回有效 JSON 且含指纹。

### 验收与收尾
1. 运行：
   - `npx tsc --noEmit -p config/tsconfig.server.json`（并确认 `mcp/*.ts` 无 TS 类型错误）
   - `npx vitest run tests/mcp-server.test.ts`
   - `npm test`
   - `npm run docs:check`
2. 确认 `git diff --name-only` 仅包含 `mcp/**` 与 `tests/mcp-server.test.ts`。
3. 提交到 `feat/nf-mcp-server`，在 `.scratch/national-finals-upgrade/TODO.md` 中更新 `W1-A` 状态为 `completed` 并记录 commit SHA。
```
