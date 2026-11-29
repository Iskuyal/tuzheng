# 图证 MCP Server

把「图证」的本地确定性核查能力包成一个标准 [Model Context Protocol](https://modelcontextprotocol.io/) stdio server，
让 Cherry Studio、Cursor、Claude Desktop、MCP Inspector 这类客户端把图证当成外部核查工具直接调用。

- 传输：stdio（stdin 读 JSON-RPC 2.0，stdout 只写单行 NDJSON）。
- 依赖：只用 Node 标准库 + 仓库已有的 `zod`，**不新增 npm 包**（未使用 `@modelcontextprotocol/sdk`）。
- 模型调用：**0 次**。全部走仓库内置的固定官方资料库与冻结的审计/轴风险规则，不联网、不抓页面。
- 协议版本：`2024-11-05`；服务器标识 `tuzheng-mcp` / `0.1.0`。

## 三个工具与一份资源

| 名字 | 类型 | 作用 |
| --- | --- | --- |
| `search_official_sources` | 工具 | 按指标/月份/范围检索内置资料库，返回标题、发布机构、发布日期、原始链接、口径适用性与命中段落 |
| `verify_numeric_claim` | 工具 | 核对一条统计口径主张（「2025年12月环比上涨0.8%」这类），给出与来源一致／不一致／推断依据不足／无适用来源待核对 |
| `check_axis_distortion` | 工具 | 判断柱状图截断纵轴是否放大视觉差异，返回风险等级、放大倍数与白话解释 |
| `tuzheng://library/manifest` | 资源 | 内置资料库全量元数据：官方链接、发布日期、口径、内容指纹、修订链 |

`verify_numeric_claim` 的五步链（刻意不跳过任何一步）：

1. 把入参构造为 `SourceClaim`；
2. 用 `claimQueryOf` 派生检索查询；
3. 用 `searchSourceLibraryForAudit` 真检索；
4. **命中为空就直接停止**，返回「无适用来源待核对」，绝不编造来源；
5. 有命中才把 `value-basis` 引用交给 `auditClaimsAgainstSources`，结论措辞、修订复查全部复用仓库的 `shared/` 实现。

## 启动

在仓库根目录（`node_modules` 已安装）任选一种：

```bash
npx tsx mcp/server.ts            # 推荐
node --import tsx mcp/server.ts
```

服务启动后只在 stderr 打一行启动日志，stdout 保持干净，等待 stdin 的 JSON-RPC 输入。
EOF、Ctrl+C（SIGINT）或 SIGTERM 都会优雅退出。

## Cherry Studio

设置 → MCP 服务器 → 添加服务器，选「标准输入（stdio）」类型：

```json
{
  "mcpServers": {
    "tuzheng": {
      "command": "npx",
      "args": ["tsx", "mcp/server.ts"],
      "cwd": "D:/path/to/tuzheng",
      "env": { "SOURCE_RETRIEVAL": "hybrid" }
    }
  }
}
```

`cwd` 必须是仓库根目录（`node_modules` 所在层）；Windows 上写反斜杠路径也可以。

## Cursor

在仓库根目录新建 `.cursor/mcp.json`：

```json
{
  "mcpServers": {
    "tuzheng": {
      "command": "npx",
      "args": ["tsx", "mcp/server.ts"],
      "cwd": "D:/path/to/tuzheng"
    }
  }
}
```

若 Cursor 从别的目录启动，把 `cwd` 换成仓库绝对路径，或在 `args` 里直接写
`["D:/path/to/tuzheng/mcp/server.ts"]`（tsx 会按文件位置读取仓库内的 `shared/`）。

## MCP Inspector

```bash
npx @modelcontextprotocol/inspector npx tsx mcp/server.ts
```

打开 Inspector 后依次点 Connect → Tools → List，即可在浏览器里逐条试三个工具；
Resources 页能看到 `tuzheng://library/manifest`，Read 出来的就是资料库清单 JSON。

## Claude Desktop（可选）

`claude_desktop_config.json`：

```json
{
  "mcpServers": {
    "tuzheng": {
      "command": "npx",
      "args": ["tsx", "mcp/server.ts"],
      "cwd": "D:/path/to/tuzheng"
    }
  }
}
```

## 1 分钟演示脚本

手写 stdin 就能看见回包，不需要任何客户端。以下三组消息复制到终端（`Ctrl+Shift+V` 后回车即可）：

**① 握手与能力清单**

```bash
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{}}}' '{"jsonrpc":"2.0","method":"notifications/initialized"}' '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | npx tsx mcp/server.ts
```

期望看到两行回包：`initialize` 回 `protocolVersion`／`capabilities`／`serverInfo`，
`tools/list` 列出 `search_official_sources`、`verify_numeric_claim`、`check_axis_distortion`。
`notifications/initialized` 是通知，没有 id，不回包。

**② 检索 2025-12 的 CPI 来源（带段落定位）**

```bash
printf '%s\n' '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_official_sources","arguments":{"metric":"全国居民消费价格","period":"2025-12","scope":"全国","limit":3}}}' | npx tsx mcp/server.ts
```

回包里能看到《2025年12月份居民消费价格同比上涨0.8%》、发布机构「国家统计局」、
发布日期 `2026-01-09`、原始链接 `https://www.stats.gov.cn/...` 与命中段落 `2/2`。

**③ 核验一条环比主张（重点：差异会被指出来）**

```bash
printf '%s\n' '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"verify_numeric_claim","arguments":{"claimText":"2025年12月环比上涨0.8%","metric":"全国居民消费价格","period":"2025-12","scope":"全国","value":0.8,"basis":"month-on-month"}}}' | npx tsx mcp/server.ts
```

回包结论是「与来源不一致」，附官方原句「12月份，全国居民消费价格环比上涨0.2%。」与相差 0.6 个百分点。
把 `value` 改成 `0.2` 再跑一次，结论变成「与来源一致」。
把 `metric` 改成库里没有的「核心CPI」，结论变成「无适用来源待核对」，并且明确说明不会编造来源。

**④ 截断纵轴（可直接讲给评委看）**

```bash
printf '%s\n' '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"check_axis_distortion","arguments":{"firstValue":98,"secondValue":100,"axisMin":95,"axisMax":100,"unit":"%"}}}' | npx tsx mcp/server.ts
```

回包 `level` 为 `misleading-risk`：从零起点是 1.02 倍，按原图轴范围是 1.67 倍，视觉差被放大约 1.64 倍；
同时提示「这是呈现方式的风险提示，不能据此认定作者造假」。

## 协议细节

- 读入同时接受 **NDJSON**（一行一条消息，MCP 官方 stdio 传输）与 **Content-Length 帧**
  （帧首行 `Content-Length: N` 后跟空行再跟 N 字节 UTF-8 正文，LSP 风格）。
  判别只在缓冲区里进行，半帧会留在缓冲区等下一次输入。
- 输出统一 **单行 NDJSON**：stdout 上每一行都是可 `JSON.parse` 的完整消息，任何日志都写 stderr。
- 方法：`initialize`、`notifications/initialized`、`ping`、`tools/list`、`tools/call`、
  `resources/list`、`resources/read`。
- 错误：未知方法回 `-32601`；入参非法回 `-32602`（附字段名与原因）；
  工具内部异常回结果体 `{ "isError": true, "content": [{ "type": "text", "text": "..." }] }`，不污染协议层。

## 想改什么改哪里

| 文件 | 职责 |
| --- | --- |
| `mcp/protocol.ts` | JSON-RPC 编解码（NDJSON／Content-Length）、方法分发、错误码 |
| `mcp/tools.ts` | 三个工具的 zod 入参、资料库清单资源、结论措辞 |
| `mcp/server.ts` | stdin/stdout 接线与退出收尾，没有业务逻辑 |
| `tests/mcp-server.test.ts` | 协议层、三个工具、清单资源与 stdio 子进程端到端 |

口径规则不在本目录：检索、审计结论、修订复查与轴风险都在 `shared/`，MCP 只是把它们翻译成工具。
改判定规则请改共享层并同步页面，别在这里另写一套。
