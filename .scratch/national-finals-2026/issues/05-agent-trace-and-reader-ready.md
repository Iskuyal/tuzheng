# 05：Agent 工具轨迹与真实读者材料准备

Status: completed（2026-11-28：界面侧与读者材料侧均已落地；真人会话为负责人待办，不在本任务自动化范围）
Blocked by: 02
规格：[国赛提交计划](../map.md)

## 目标

让评委能看见模型如何选择检索、计算或请求确认，为什么停止，失败时如何兜底；同时准备真实读者研究所需的材料。没有真人原始记录时，只准备工具和模板，不写收益结论。

## 现状

- 服务端已有来源调查工具循环、工具预算和事件记录的基础。
- 界面是否完整呈现工具选择理由、输入输出摘要、停止原因和失败恢复，尚未按本轮基线验收。
- MCP 仍是可选技术项，不是主路径前置。

## 2026-11-28 本轮决定：只改前端，不动冻结运行代码

侦察结论（代码行号见本轮 explorer 汇报）：事件类型 `ToolTraceEvent`（`shared/source-audit.ts:1351`）只有 `status: ok|rejected|failed`，没有类别与未执行原因；界面把 `rejected` 一律显示成“未执行”，把“预算/轮次未执行”和“参数非法/汇总被推迟”混为一类；失败时错误体（`server/app.ts:161-179`）只回 `code/message`，不带轨迹。

服务端加字段的方案**已实施后回退**：`samples/holdout-v1|v2/manifest.json` 的 `runtime` 以 utf8-lf 哈希锁定 `server/source-investigation.ts` 与 `shared/source-audit.ts`；改动后 `npm test` 出现 24 项失败（`tests/holdout-evaluation.test.ts`、`tests/candidate-preflight.test.ts` 报「冻结运行代码改变」）。在提交前一周重冻或改写冻结包会让已有评测证据失去对应关系，代价高于收益。

因此本轮口径：

1. **前端解决类别与可读性**：用现有 `event.tool` 映射出“检索 / 计算 / 请求确认 / 汇总”，三档状态显式区分，未执行原因直接呈现 `resultSummary` 里已有的具体说明（预算上限、轮次上限、参数非法、已追问过、汇总被推迟）。
2. **失败态**：按 `errorCode` 给不同中文说明与恢复提示；没有轨迹数据时不渲染空轨迹、不伪造事件。停止原因仅在服务端返回 `stopReason` 时显示。
3. **已知边界（如实记录）**：失败响应仍不携带已发生的工具轨迹，服务端事件仍无 `intent`/`rejection` 字段。这不是“已实现”，属遗留项；若 12 月后允许重冻评测包，可作为后续版本改动。
4. 冻结包保持原样，不重算 `runtime` 哈希；旧评测结果继续对应旧运行代码。

## 2026-11-28 前端改造已落地（designer 实现，root 复验）

改动只在三个文件：`web/pages/SourceAuditPage.vue`（+208）、`web/style.css`（+66/−15，891–960 段）、`e2e/source-audit.spec.ts`（+181，新增 3 个用例）；`server/`、`shared/`、`tests/` 的 diff 为空。

- 类别：`TOOL_CATEGORY_BY_TOOL` 把四个工具映射为检索／计算／请求确认／汇总，未知工具回退「未识别」；徽标按类别分色（检索 #e4ebfb、计算 #dcece5、请求确认 #f7e8c8、汇总 #eae3f6）。
- 三档状态：已执行 #1b5e4f、未执行 #7a5210、失败 #8f2f22（白字）；未执行／失败的原因块承载 `resultSummary` 全文（`pre-wrap`，无省略号），并给 `title` 悬浮全文。
- 折叠摘要行：`已执行 N · 未执行 N · 失败 N` + 类别概览 + 有问题时的提醒；无事件时不渲染空 `tool-trace`，只给一句说明。
- 失败态按 `errorCode` 分块（504 超时／502 上游／409 输入已变／410 过期／503 未配置等），各有标题、原因、下一步，按语气分色。
- 回放 `?replay=product-live-2026-10-13` 走同一模板：折叠摘要实测「已执行 5 未执行 0 失败 0」，类别概览「检索 2 次 · 计算 2 次 · 汇总 1 次」，5 条徽标依次 检索／检索／计算／计算／汇总，无横向溢出。

root 独立复验（2026-11-28）：`npm run typecheck` exit 0；`npm test` 32 文件 488 项通过；`npm run build` exit 0；`npm run test:e2e -- e2e/source-audit.spec.ts` 45 passed / 0 failed（15 用例 × 3 视口）；`e2e/source-replay.spec.ts` 10 passed / 2 skipped（既有两个 skip 保留）；回放页 `documentElement.scrollWidth - clientWidth = 0`；折叠摘要与 5 条事件类别／状态经 DOM 直读确认。

## 后续依赖（前端一改就必须重跑，否则材料与代码不一致）

- `docs/evidence/national-finals-2026/03-materials/screenshots-current/manifest.json` 的 `version` 由 76 个 `web/` 源文件 + 脚本自身 SHA-256 汇总得出；本轮任务 05 一旦改动 `web/pages/SourceAuditPage.vue` 或 `web/style.css`，该哈希与 36 张截图即失效。
- 因此任务 05 合入后必须重跑：`node scripts/verify-ui-theme.mjs --output=docs/evidence/national-finals-2026/03-materials/screenshots-current --states`，再重建两份 PDF（`docs/submission/competition-report.html` → 18 页、`web-match-technical-report.pdf` → 25 页），最后 `npm run verify:materials`。
- 顺序不可颠倒：先冻结前端，再重截图，再重建 PDF，最后核对哈希；否则会出现"PDF 里的截图对不上提交代码"。

## 范围

1. 在现有结果或过程区域展示工具调用序列、调用目的、关键输入、输出摘要、被拒绝原因、预算和停止条件。
2. 对超时、上游失败、格式非法、来源缺失和用户输入变化给出可理解终态；不残留半条结论。
3. 准备读者研究协议、任务说明、知情同意、原始记录表和结果模板，复用现有 study 脚本（若可用）。
4. 只有在主干稳定、且能真实跑通客户端时，才把 MCP 工具封装作为可选增强；否则保留为 P2。

## 验收

- [x] 结果页或过程区能区分“检索”“计算”“请求确认”和“未执行”，并显示停止原因。（停止原因仅在服务端返回 `stopReason` 时显示；当前实时响应不带该字段，回放归档带）
- [x] 工具失败、超时、无适用来源和输入变化都有明确状态与恢复边界。（`ERROR_GUIDES` 覆盖 13 个错误码，含 504／502／409／410／503／SETTINGS_READ_ONLY／INVALID_ENV_SETTINGS／INVALID_STORED_SETTINGS／IMAGE_REQUIRED／UNSUPPORTED_IMAGE；`e2e/source-audit.spec.ts:1216-1234` 断言标题、下一步与「没有可展示的工具事件」空态）
- [x] 至少一组离线替身覆盖完整工具轨迹；若发生真实模型调用，单独记录次数、日期和费用授权。（回放 `?replay=product-live-2026-10-13` 5 条事件全 status=ok，类别依次 检索／检索／计算／计算／汇总；`modelCalls: 0`，未发生真实模型调用）
- [x] 读者材料包含目标、任务、记录字段、退出条件和隐私说明；没有真实会话时状态保持待办。（`docs/evidence/national-finals-2026/05-agent-reader/` 六份文件，`README.md` 状态行写明「材料已备，真人会话未开始」，记录表与汇总表全部留空）
- [x] 不把脚本模板、代理复核或 AI 自评写成真人读者研究结果。（`analysis-template.md` 第 5 节 8 条写作约束；目录内无任何达成率数字）
- [x] 相关测试、构建和回归通过；MCP 未实测时不得写入“已集成”。（`typecheck` 0、`npm test` 32 文件 488 项、`build` 0、`source-audit` e2e 45 通过／15 用例×3 视口；MCP 全仓无实现代码，文档中仍列为 P2 可选，未写“已集成”）
- [x] 若新增轨迹影响主路径稳定性，回退到只读的结果证据展示，不牺牲提交稳定性。（本轮未改 `server/`、`shared/`、`tests/`，冻结包 `runtime` 哈希未动，488 项全绿）

## 证据与回退

- 证据目录建议：docs/evidence/national-finals-2026/05-agent-reader/。
- 回退点：任务开始前的提交 SHA；新增轨迹可隐藏，不影响原有结论与分享。
- 读者研究的真实记录、签字和收益结论必须由负责人完成并单独归档。
