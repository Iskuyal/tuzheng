# 图证 MCP Server（stdio）

把图证的「查官方来源、核数值主张、判纵轴是否放大差异」三项能力做成标准 MCP Server，
供 Cherry Studio、Cursor、MCP Inspector 等 MCP 客户端直接接入。

全部能力来自仓库内冻结的国家统计局资料库与确定性规则：**不调用任何模型、不发起任何外部 HTTP**，
同一入参永远得到同一结论，答辩现场断网也能演示。启动方式统一是 `npx tsx mcp/server.ts`。

## 三个工具与一个资源

| 工具 | 用途 | 关键点 |
| --- | --- | --- |
| `search_official_sources` | 按指标／月份／范围／自由词在资料库检索 | 返回官方链接、发布日期、口径适用性、命中的具体段落（`段落 N/M`）与内容指纹 |
| `verify_numeric_claim` | 核验一条数值主张 | 输出一致／不一致／推断依据不足／来源待核对，附差值与可核查原文；缺适用来源时明确停在「无适用来源，停止结论」 |
| `check_axis_distortion` | 判断柱状图纵轴是否放大视觉差异 | 给 `level`、`fromZeroRatio`、`onAxisRatio`、视觉放大倍数与白话解释；只提示呈现风险，不判断动机 |
| `tuzheng://library/manifest`（资源） | 资料库全量清单 | 官方链接、发布日期、逐月数值、内容指纹与官方修订链 |

## 接入配置

### Cherry Studio

设置 → MCP 服务器 → 添加，使用以下 JSON（把 `cwd` 换成本机仓库路径）：

```json
{
  "mcpServers": {
    "tuzheng": {
      "command": "npx",
      "args": ["tsx", "mcp/server.ts"],
      "cwd": "F:\\VibeCoding\\web-match",
      "env": {}
    }
  }
}
```

Windows 上若 `npx` 不在 PATH，把 `command` 换成 `npx.cmd`，或改成绝对路径的 Node 加 `--import tsx`：

```json
{
  "mcpServers": {
    "tuzheng": {
      "command": "node",
      "args": ["--import", "tsx", "mcp/server.ts"],
      "cwd": "F:\\VibeCoding\\web-match"
    }
  }
}
```

### Cursor

在仓库根目录新建 `.cursor/mcp.json`（本项目不入库，按需本地创建）：

```json
{
  "mcpServers": {
    "tuzheng": {
      "command": "npx",
      "args": ["tsx", "mcp/server.ts"],
      "cwd": "F:\\VibeCoding\\web-match"
    }
  }
}
```

保存后在 Cursor 设置 → MCP 里确认 `tuzheng` 显示为已连接、工具数为 3。

### MCP Inspector

```bash
npx @modelcontextprotocol/inspector npx tsx mcp/server.ts
```

Inspector 打开后在左侧点 Connect，切到 Tools 标签即可逐项调用；Resources 标签能看到 `tuzheng://library/manifest`。

## 1 分钟演示脚本

1. **问**：`帮我在国家统计局资料库里查 2025 年 12 月的 CPI，同比和环比各是多少？`
   **看到**：`search_official_sources` 返回 `stats-cpi-2025-12`，官方链接 `https://www.stats.gov.cn/...`，
   段落 `2/2：「12月份，全国居民消费价格环比上涨0.2%。」`，并标注「可作数值依据」。另一条 2026-08 被标为「口径不适配」。
2. **问**：`有人说 2025 年 12 月 CPI 环比上涨 0.8%，对吗？`
   **看到**：`verify_numeric_claim` 回 `source-mismatch`，官方值 0.2%、主张值 0.8%、相差 0.6 个百分点，
   并附上「依据原句：12月份，全国居民消费价格环比上涨0.2%。」
3. **问**：`那核心 CPI 呢？`
   **看到**：`source-pending`，明确写「无适用来源，停止结论」——不会编造来源，也不会回落到某个硬编码答案。
4. **问**：`柱状图两根柱子是 98 和 100，纵轴从 95 开始，这样画有问题吗？`
   **看到**：`check_axis_distortion` 回 `misleading-risk`，从零起点高度比 1.02、按原图轴范围 1.67、视觉放大 1.64 倍，
   并说明「这是呈现方式的风险提示，不能据此认定作者造假」。
5. **查**：Resources 里读 `tuzheng://library/manifest`
   **看到**：5 条资料的官方链接、发布日期、逐月数值、16 位内容指纹，以及社零 2026-07 → 2026-08 的官方修订链。

## 实现要点

- 只跑在 stdio 上：stdout 只写 JSON-RPC，所有日志走 stderr，不会污染协议流。
- 同时兼容两种 stdio 封装：MCP 规范的换行分隔 JSON（NDJSON，优先）与 LSP 风格的 `Content-Length: N\r\n\r\n{...}`，
  用状态机增量解析，不假设一次读取就是一整条消息。
- 错误分层：未知方法 `-32601`、参数非法 `-32602`、无法解析的 JSON `-32700`；
  工具内部业务失败（例如纵轴起点缺失）用结果级 `isError: true` 表达，协议调用本身仍算成功。
- 协议层与流层分离：`createProtocolHandler` 是纯函数，`attachStdioServer` 才碰流，两者都能单独测试。

## 自检

```bash
npx vitest run tests/mcp-server.test.ts
```

端到端用例会用 `node --import tsx mcp/server.ts` 起真实子进程，验证工具数量、结论状态与 stdout 无日志污染。
