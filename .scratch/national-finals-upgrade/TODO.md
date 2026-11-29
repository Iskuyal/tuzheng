# 图证（tuzheng）国赛冲刺总任务板 & 分工开炮指南

建立日期：2026-11-28 ｜ 代码基线：`567c692`（499 项单测、174 项 e2e、157 项材料通过）
赛事权重锚点（[赛项文档](../../docs/competition/AI-WEB网页开发挑战赛文档.md)）：**作品 70%**（AI 技术深度 35% + 创新性 25% + 前端工程 10% + 实用性 10% + 用户体验 10% + 社会价值与商业潜力 10% + **公网在线演示加分项**）＋ **现场答辩 30%**。

---

## 0. 给任意接手 Agent 的路由协议（必读）

当用户问：**「下一阶段做什么？」「金点子 X 怎么做？」「A / B 现在各领什么任务？」** 时，任何接手 Agent 按以下 4 步响应：
1. 读取本文件的 **第 2 节总任务板**，查看各任务的 `Status` 与 `Blocked by`。
2. 列出所有 `Blocked by` 已为 `completed` 且自身尚未 `completed` 的**无阻塞并行任务**，说明它们各自独立的分支名与文件边界。
3. 打开对应 `prompts/` 下的任务提示词文件，直接把提示词和验收命令交由执行 Agent（或当前会话直接开始执行）。
4. 每次任务验收通过并提交后，**必须回写本任务板**（更新 `Status` 为 `completed`、填写入库分支/Commit SHA 与实测门禁结果），以便下一位 Agent 自动衔接。

---

## 1. 硬边界与红线（所有轨道共同遵守）

1. **GitHub 仓库公开时机**：目前仓库实测为 `PRIVATE`。**开发期保持 `PRIVATE`**，在 `W3-G` 完成最终防泄漏扫描与材料冻结后，由负责人人工切换为 `PUBLIC`（提交前必做，否则违反公开仓库规则）。
2. **严禁触碰的 12 个冻结锁文件**（来自 [holdout-v2 清单](../../samples/holdout-v2/manifest.json#L46-L58)）：
   `scripts/holdout-evaluation.ts`、`scripts/holdout-fixtures.ts`、`scripts/evaluate-holdout.ts`、`tests/holdout-evaluation.test.ts`、`server/source-investigation.ts`、`server/source-prompt.ts`、`server/source-tools.ts`、`shared/source-audit.ts`、`shared/source-library.ts`、`server/anthropic-messages.ts`、`server/model-settings.ts`、`package-lock.json`。
   - **全部国赛新增能力均采用外挂/装饰器/组合层实现**，保证任何开发分支的 `npm test`（含 `holdout-evaluation.test.ts`）全程全绿，无需为解锁而破坏既定基线。
3. **默认 0 次付费模型调用**：所有新功能的自动化测试、离线基准与 e2e 必须使用本地确定性规则、固定语料或脚本化替身；只有明确需要录制真实演示数据时，才在 `W3-G` 经负责人授权执行极少量真实调用。
4. **并行防冲突原则**：Wave 1 各并行分支**严禁修改 `package.json`、`package-lock.json`、`server/app.ts`、`web/pages/LandingPage.vue` 与其他轨道独占文件**；公共接线统一延后到 `W3-G` 一次完成。

---

## 2. 总任务板（按优先级与并行波次排列）

> 状态说明：`ready-for-agent`（可立即开工）｜ `pending`（等待依赖完成）｜ `in_progress`（进行中）｜ `completed`（已验收完成）｜ `ready-for-human`（需人工执行/拍板）

| 波次 | 编号 | 任务与对应金点子 | 对应得分点 | 状态 | Blocked by | 分支名 | 执行提示词 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Wave 0** | `W0` | **优先修复 3 个实测 Bug**（TF-IDF 余弦分母 Bug + 评委 ZIP 无 `.git` 测试全绿 + 多回放清单与动态文件名） | 止损 + 工程 4% + RAG 准确性 | `completed` | 无 | `main` | [W0 提示词](./prompts/W0-bugfixes.md) |
| **Wave 1** | `W1-A` | **金点子 3：图证 MCP Server**（stdio JSON-RPC 3 工具 + 1 清单资源，适配 Cherry Studio / Cursor / Inspector） | **MCP 4% + 商业潜力 5%** | `completed` | `W0` | `feat/nf-mcp-server` | [W1-A 提示词](./prompts/W1-A-mcp-server.md) |
| **Wave 1** | `W1-B` | **金点子 4：RAG 2.0**（AI 入库防幻觉校验流水线 + 30–50 份扩展统计局语料 + 4 组 Prompt 注入攻防测试） | **RAG 6% + AI 安全 4% + 方案创新 8%** | `completed` | `W0` | `feat/nf-rag-v2-security` | [W1-B 提示词](./prompts/W1-B-rag-v2-security.md) |
| **Wave 1** | `W1-C` | **金点子 2 + 6：活的调查现场 & 零摩擦交互**（SSE 实时流式轨迹 + 回放逐步演播 + SVG 证据流向图 + `Ctrl+V` 贴图 + 长辈普通话语音播报 + 移动端折叠） | **AI 交互 3% + 交互创新 7% + 多模态 5% + 社会价值 5%** | `completed` | `W0` | `feat/nf-live-ux` | [W1-C 提示词](./prompts/W1-C-live-ux-sse.md) |
| **Wave 1** | `W1-D` | **金点子 5：公网在线演示托管与自降级保护**（IP 限流 + 每日额度用尽自动退回回放 + 静态长缓存 + SPA 回退 + `/api/health`） | **官网唯一加分项 + 实用性 10%** | `completed` | `W0` | `feat/nf-public-deploy` | [W1-D 提示词](./prompts/W1-D-public-deploy.md) |
| **Wave 1/2** | `W2-E` | **金点子 1：端云双脑交叉印证**（浏览器端侧 OCR 懒加载 + 端云读数分歧告警 + 点击主张高亮放大原图坐标框） | **多模态 5% + 端侧智能加分 + 交互创新 7%** | `ready-for-agent` | `W0` | `feat/nf-edge-ocr-anchor` | [W2-E 提示词](./prompts/W2-E-edge-ocr-anchor.md) |
| **Wave 2** | `W2-F` | **金点子 7：真人读者前后测 + 多模型对比 + 工程质检**（`npm run study:readers` 10–15 人实测、2–3 模型对比表、Lighthouse 90+、ESLint/Prettier） | **答辩 30% + 大模型 8% + 工程 10% + 社会价值 5%** | `ready-for-human` | 无（数据收集可随时启动） | 独立数据与质检 | 见下方第 4 节执行细则 |
| **Wave 3** | `W3-G` | **总合流、对外材料去审计口吻、视频重录、仓库转 Public 与最终提交** | **全部维度第一印象 + 30% 答辩 + 合规** | `completed` | `W1-A`, `W1-B`, `W1-C`, `W1-D` | `chore/nf-merge-and-polish` | [W3-G 提示词](./prompts/W3-G-merge-and-polish.md) |

---

## 3. 零冲突文件归属隔离矩阵（双人 / 多 Agent 并行安全）

只要严格遵守下表的文件边界，**5 条特性分支可以在各自独立工作树（`git worktree`）或独立克隆中同时开跑，合并时零代码冲突**：

| 轨道 | 独占修改 / 新增目录与文件 | 严禁触碰的公共文件 | 合流接线方式（`W3-G` 统一做） |
| --- | --- | --- | --- |
| `W0` | `shared/source-retrieval.ts`、`tests/source-retrieval.test.ts`、`tests/candidate-preflight.test.ts`、`tests/source-audit-recording.test.ts`、`server/source-replay.ts`、`server/app.ts`（+1 路由）、`web/pages/SourceAuditPage.vue`（仅 L553） | 12 个冻结锁文件 | 先合入 `main` 作为所有后续分支基线 |
| `W1-A` | `mcp/**`、`tests/mcp-server.test.ts` | `package.json`、`package-lock.json`、`server/**`、`web/**`、`shared/**` | `W3-G` 在 `package.json` 加 `"mcp:start": "tsx mcp/server.ts"` |
| `W1-B` | `shared/source-library-extended.ts`、`scripts/ingest-sources.ts`、`scripts/evaluate-retrieval-v2.ts`、`docs/evidence/national-finals-2026/04-rag-v2/**`、`tests/source-library-extended.test.ts`、`tests/prompt-injection-defense.test.ts` | `shared/source-library.ts`、`shared/source-retrieval.ts`、`server/**`、`web/**`、`package.json` | `W3-G` 在 `server/app.ts` 接入扩展库开关、`package.json` 加 `"eval:rag-v2"` |
| `W1-C` | `server/source-stream.ts`、`web/components/InvestigationTimeline.vue`、`web/components/EvidenceFlowGraph.vue`、`web/components/SpeechReadoutButton.vue`、`web/speech-readout.ts`、`web/clipboard-paste.ts`、`web/pages/SourceAuditPage.vue`、`web/evidence-room*.css`、`tests/source-stream.test.ts`、`tests/speech-readout.test.ts`、`e2e/live-ux.spec.ts` | `web/pages/AuditPage.vue`、`web/pages/LandingPage.vue`、`server/app.ts`、`server/source-investigation.ts`、`package.json` | `W3-G` 在 `server/app.ts` 加一行 `registerSourceStreamRoute(app, ...)`。**该路由（`/api/source-audit/investigate/stream`）在本轮基线中尚不存在**，`W1-D` 的限流表已按约定路径预置前瞻占位，合流后无需再改 `public-demo.ts` |
| `W1-D` | `server/public-demo.ts`、`server/serve-prod.ts`、`tests/public-demo.test.ts`、`docs/DEPLOY-PUBLIC-DEMO.md` | `server/app.ts`、`server/index.ts`、`package.json`、`web/**` | `W3-G` 在 `package.json` 加 `"start:prod": "node dist/server/server/serve-prod.js"`（**注意实际产物路径多了 `server` 一层**，因 `tsconfig.server.build.json` 的 `rootDir:".."`；写 `dist/server/serve-prod.js` 会 404） |
| `W2-E` | `web/edge-ocr/**`、`web/components/AnchoredImageCanvas.vue`、`web/pages/AuditPage.vue`、`tests/edge-ocr-cross-check.test.ts`、`e2e/edge-ocr-anchor.spec.ts` | `web/pages/SourceAuditPage.vue`、`web/pages/LandingPage.vue`、`server/**`、`shared/**`、`package.json` | 直接合入 `main`，与前端其他页面无交集 |

### 推荐双人分工“并行开炮”排期（以成员 A / 成员 B 为例）

1. **第 1 步（串联启动，约 0.5 天）**：任选 1 个 Agent 执行 **`W0`**，跑通全量验证后合并回 `main`。
2. **第 2 步（双人并行开炮，互不冲突）**：
   - **成员 A（前端与多模态体验线）**：开两个独立工作树，先开 **`W1-C`（SSE 流式轨迹 + 演播 + 流向图 + 语音 + 贴图）**，并行或接续开 **`W2-E`（端侧 OCR + 原图坐标锚定）**。
   - **成员 B（AI 架构、RAG 与公网部署线）**：开两个独立工作树，先开 **`W1-A`（图证 MCP Server）** 与 **`W1-B`（RAG 2.0 扩库与注入攻防）**，随后开 **`W1-D`（公网演示与限流降级）**。
   - **同时离线穿插（人工主导 `W2-F`）**：成员 A/B 用现成材料在同学/老师群里收集 10–15 份读者前后测问卷。
   - *使用 `git worktree` 隔离建议*：例如 `git worktree add ../tuzheng-w1c -b feat/nf-live-ux main`，各 Agent 在各自工作树内运行 `npm test` 不会互相踩端口或工作区。
3. **第 3 步（统一合流与收口）**：按 `W1-A → W1-B → W1-D → W1-C → W2-E` 顺序合入 `main`，再启动 **`W3-G`** 接线、洗净评委材料口吻、重录演示视频、验证公网演示，最后将 GitHub 仓库设为 **`PUBLIC`** 并提交作品。

---

## 4. `W2-F` 执行细则（人工数据采集 + 工程质检收口）

- **真人读者研究（利用仓库现成脚手架）**：
  - 按 [读者研究说明](../../docs/submission/reader-study/README.md) 找 10–15 位普通读者（非本队成员）完成「无工具阅读问题图表 vs 使用图证阅读」前后测。
  - 将真实脱敏记录填入评估表并用 `npm run study:readers` 产出统计摘要（平均判断准确率提升、平均核查耗时、误导识别率），替换答辩稿里的“未做读者研究”。
- **多模型选型横向评测表（需授权少量调用）**：
  - 使用同一固定测试子集在 2–3 个可接入模型（如 DeepSeek、Gemini/Claude/GPT 兼容端点）运行，记录准确率、平均耗时（秒）、单次费用（元）与重试一致性，放进技术报告「模型选型理由」章节。
- **前端工程与性能证据**：
  - 在 `W3-G` 合流后对公网生产构建（`serve-prod.ts`）跑一次 Lighthouse（Performance / Accessibility / Best Practices），把 90+ 截图与指标表纳入技术报告「前端性能优化」一节。
  - 视时间余量，为工程加 ESLint + Prettier 统一检查脚本，并梳理 `AuditPage.vue` / `SourceAuditPage.vue` 组件拆分图。

---

## 5. 各轨道执行记录（由执行 Agent 完成后回写）

| 轨道 | 完成日期 | 分支 / Commit SHA | 关键实测结果 | 备注 |
| --- | --- | --- | --- | --- |
| `W0` | 2026-11-28 | `main`（本轮 W0 修复提交） | `typecheck` 0；`npm test` 32 文件 501 项通过；`evaluate-retrieval.ts` hybrid 9/9/9/4/0/2；`build` 通过；`source-replay` + `source-audit` e2e 55 通过 2 既有跳过；`docs:check` 0 缺失；0 次模型调用 | 同步修复 BM25 `queryFrequency` 权重使 `term-yoy` 段落命中恢复 9/9；已解锁 W1-A/B/C/D 与 W2-E |
| `W1-A` | 2026-11-28 | `feat/nf-mcp-server`@`260233e` | `tsc --noEmit -p config/tsconfig.server.json` exit 0；`vitest tests/mcp-server.test.ts` 19/19；`npm test` 33 文件 520 通过（基线 501 + 19）；`docs:check` 223 份文档 1152 条链接 0 缺失；0 次模型调用 | 新增 `mcp/protocol.ts`(396) /`tools.ts`(479) /`server.ts`(23) /`README.md`(71)，`tests/mcp-server.test.ts`(401)。改动仅 5 个约定文件。三工具实测：「2025年12月环比0.8%」→`source-mismatch`（官方 0.2%，差 0.6pp）；「核心CPI」→`source-pending` hits 为空（无适用来源不编造）；98 vs 100 轴起 95 →`misleading-risk`。Content-Length 按 UTF-8 字节切分以适配中文 JSON |
| `W1-B` | 2026-11-28 | `feat/nf-rag-v2-security`@`119cb48` | `ingest-sources --verify-extended` 扩展库 34 条（基础 5 + 构造 29）、库内问题 0、护栏拦截 0、**负例自检 7/7 漏拦 0**；`evaluate-retrieval-v2` 30 题（25 可答 + 5 负例）hybrid Top-1 **25/25**、段落定位 25/25、冲突可见 6/6、**falseCertainty 0**，legacy 23/25 且 falseCertainty 4；`vitest` 两文件 29 项（16+13）；`npm test` 34 文件 **530** 通过；`typecheck` 三段 0；`docs:check` 223 份 1151 链接 0 缺失 | 新增 `shared/source-library-extended.ts`(517)/`scripts/ingest-sources.ts`/`scripts/evaluate-retrieval-v2.ts`/两个测试 + `04-rag-v2/` 五份证据文件。**语料边界须对外如实**：真实 stats.gov.cn 仅基础 5 条，扩展 29 条一律 `fixture.tuzheng.test` 测试域并带「配合测试构造」note，对外只能写「构造语料」，不得写成统计局原文。四注入场景结论：A 伪造 ID→`source-pending` 且 fake-source-999 进 `citationsRejected`；B 篡改数字→`source-pending`；C 跨口径→`source-mismatch`（官方 0.2%，差 0.6pp）；D 虚假因果→全部进 `rejectedProposals` |
| `W1-C` | 2026-11-29 | `chore/nf-merge-and-polish`@`910e48b`（原分支未建立，由 W3-G 补实现） | `tests/source-stream.test.ts` 6/6、`tests/speech-readout.test.ts` 8/8；`typecheck` 三段全绿；SSE 逐帧推进；回放逐步演播 0.6 秒/步；0 次模型调用 | 新增 `server/source-stream.ts`／`InvestigationTimeline.vue`／`EvidenceFlowGraph.vue`／`SpeechReadoutButton.vue`／`speech-readout.ts`／`clipboard-paste.ts`／`evidence-room-live-ux.css`。断连判定必须挂 `response.on("close")`：`request.on("close")` 会随请求体读完就触发，一个事件都写不出去 |
| `W1-D` | 2026-11-28 | `feat/nf-public-deploy`@`e6d4eaa` | `npm run typecheck` 三段全绿；`vitest tests/public-demo.test.ts` 16/16；`npm test` 33 文件 517 通过（基线 501 + 16）；`npm run build` 通过；`docs:check` 222 份文档 1146 条链接 0 缺失；真实进程冒烟 0 模型调用 | 新增 `server/public-demo.ts`/`serve-prod.ts`/`tests/public-demo.test.ts`/`docs/DEPLOY-PUBLIC-DEMO.md`。冒烟实测：`/api/health` 200 且 `quotaRemaining:0`、`/source-audit` 200 SPA 回退、`/api/missing` 仍 404、`/assets/*` immutable。**接线注意**：构建产物在 `dist/server/server/serve-prod.js`（`rootDir:".."`），W3-G 的 `start:prod` 须指该路径；`/api/source-audit/investigate/stream` 基线中不存在（W1-C 引入），限流表内已留前瞻占位 |
| `W2-E` | 待填 | 待填 | 待填 | |
| `W2-F` | 待填 | 待填 | 待填 | |
| `W3-G` | 2026-11-29 | `chore/nf-merge-and-polish`@`910e48b` | `typecheck` 0；`npm test` 38 文件 **582** 通过；`build` 通过；`verify:demo` 通过；`verify:defense` 双口径 pass；`docs:check` 230 份文档 1250 链接 0 缺失；赛事报告 19 页（上限 30）；`verify:materials` 157 项；国赛包 8 文件 CRC 与逐项 SHA-256 全通过、`readyForCloudUpload: true` | 仓库转 Public、视频重录、报名与回执仍待负责人执行（不代签） |
