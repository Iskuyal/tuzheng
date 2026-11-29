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
| **Wave 1** | `W1-A` | **金点子 3：图证 MCP Server**（stdio JSON-RPC 3 工具 + 1 清单资源，适配 Cherry Studio / Cursor / Inspector） | **MCP 4% + 商业潜力 5%** | `completed`（`86be623`） | `W0` | `feat/nf-mcp-server` | [W1-A 提示词](./prompts/W1-A-mcp-server.md) |
| **Wave 1** | `W1-B` | **金点子 4：RAG 2.0**（AI 入库防幻觉校验流水线 + 30–50 份扩展统计局语料 + 4 组 Prompt 注入攻防测试） | **RAG 6% + AI 安全 4% + 方案创新 8%** | `completed` | `W0` | `feat/nf-rag-v2-security` | [W1-B 提示词](./prompts/W1-B-rag-v2-security.md)（实测校正版：[verified](./prompts/W1-B-rag-v2-security-verified.md)） |
| **Wave 1** | `W1-C` | **金点子 2 + 6：活的调查现场 & 零摩擦交互**（SSE 实时流式轨迹 + 回放逐步演播 + SVG 证据流向图 + `Ctrl+V` 贴图 + 长辈普通话语音播报 + 移动端折叠） | **AI 交互 3% + 交互创新 7% + 多模态 5% + 社会价值 5%** | `completed` | `W0` | `feat/nf-live-ux` | [W1-C 提示词](./prompts/W1-C-live-ux-sse.md) |
| **Wave 1** | `W1-D` | **金点子 5：公网在线演示托管与自降级保护**（IP 限流 + 每日额度用尽自动退回回放 + 静态长缓存 + SPA 回退 + `/api/health`） | **官网唯一加分项 + 实用性 10%** | `completed`（已合入 `main`，`61c6596`） | `W0` | `feat/nf-public-deploy` | [W1-D 提示词](./prompts/W1-D-public-deploy.md) |
| **Wave 1/2** | `W2-E` | **金点子 1：端云双脑交叉印证**（浏览器端侧 OCR 懒加载 + 端云读数分歧告警 + 点击主张高亮放大原图坐标框） | **多模态 5% + 端侧智能加分 + 交互创新 7%** | `completed` | `W0` | `feat/nf-edge-ocr-anchor` | [W2-E 提示词](./prompts/W2-E-edge-ocr-anchor.md) |
| **Wave 3** | `W3-P` | **金点子 3 前半：免 Key 评委 3 分钟体验条**（首页与来源核验页四张一键卡片，踩在纯确定性路由上，评委不填密钥就能看到完整核验） | **公网演示加分 + 用户体验 10% + 实用性 10%** | `completed` | 无 | `feat/nf-judge-demo` | [W3-P 提示词](./prompts/W3-P-judge-demo.md) |
| **Wave 3** | `W3-X` | **金点子 4：浏览器右键「用图证核验」扩展原型**（MV3 + contextMenus + shadow DOM 结果卡，读新闻时右键任意图表直接核验） | **创新性 25% + 实用性 10% + 商业潜力 10%** | `completed` | 无 | `feat/nf-browser-extension` | [W3-X 提示词](./prompts/W3-X-browser-extension.md) |
| **Wave 2** | `W2-F` | **金点子 7：真人读者前后测 + 多模型对比 + 工程质检**（`npm run study:readers` 10–15 人实测、2–3 模型对比表、Lighthouse 90+、ESLint/Prettier） | **答辩 30% + 大模型 8% + 工程 10% + 社会价值 5%** | `ready-for-human` | 无（数据收集可随时启动） | 独立数据与质检 | 见下方第 4 节执行细则 |
| **Wave 3** | `W3-R` | **金点子 1：像素级柱高标尺**（读图上像素量出两根柱的真实高度，与用户填写的两个数值相比算出视觉放大倍数并给出四态判定；canvas 光栅 + SVG 源文本双路径） | **视觉误导可量化 + AI 技术深度 + 交互创新** | `completed` | 无 | `feat/nf-pixel-ruler` | 见本节执行记录 |
| **Wave 3** | `W3-G` | **总合流、对外材料去审计口吻、视频重录、仓库转 Public 与最终提交** | **全部维度第一印象 + 30% 答辩 + 合规** | `completed`（代码与材料，`a32fa50` + 并入远端历史 `415f795`）；仓库转 PUBLIC / 视频重录 / 真实回放补录属人工 | 无（W1-A/W1-B/W1-C/W1-D/W2-E/W3-P/W3-X/W3-R 已全部合入 `main`；仅余 W2-F 人工数据） | `chore/nf-merge-and-polish` → `main` | [W3-G 提示词](./prompts/W3-G-merge-and-polish.md) |

---

## 3. 零冲突文件归属隔离矩阵（双人 / 多 Agent 并行安全）

只要严格遵守下表的文件边界，**5 条特性分支可以在各自独立工作树（`git worktree`）或独立克隆中同时开跑，合并时零代码冲突**：

| 轨道 | 独占修改 / 新增目录与文件 | 严禁触碰的公共文件 | 合流接线方式（`W3-G` 统一做） |
| --- | --- | --- | --- |
| `W0` | `shared/source-retrieval.ts`、`tests/source-retrieval.test.ts`、`tests/candidate-preflight.test.ts`、`tests/source-audit-recording.test.ts`、`server/source-replay.ts`、`server/app.ts`（+1 路由）、`web/pages/SourceAuditPage.vue`（仅 L553） | 12 个冻结锁文件 | 先合入 `main` 作为所有后续分支基线 |
| `W1-A` | `mcp/**`、`tests/mcp-server.test.ts` | `package.json`、`package-lock.json`、`server/**`、`web/**`、`shared/**` | `W3-G` 在 `package.json` 加 `"mcp:start"` |
| `W1-B` | `shared/source-library-extended.ts`、`scripts/ingest-sources.ts`、`scripts/evaluate-retrieval-v2.ts`、`docs/evidence/national-finals-2026/04-rag-v2/**`、`tests/source-library-extended.test.ts`、`tests/prompt-injection-defense.test.ts` | `shared/source-library.ts`、`shared/source-retrieval.ts`、`server/**`、`web/**`、`package.json` | `W3-G` 在 `server/app.ts` 接入扩展库开关、`package.json` 加 `"eval:rag-v2"` |
| `W1-C` | `server/source-stream.ts`、`web/components/InvestigationTimeline.vue`、`web/components/EvidenceFlowGraph.vue`、`web/components/SpeechReadoutButton.vue`、`web/speech-readout.ts`、`web/clipboard-paste.ts`、`web/pages/SourceAuditPage.vue`、`web/evidence-room*.css`、`tests/source-stream.test.ts`、`tests/speech-readout.test.ts`、`e2e/live-ux.spec.ts` | `web/pages/AuditPage.vue`、`web/pages/LandingPage.vue`、`server/app.ts`、`server/source-investigation.ts`、`package.json` | `W3-G` 在 `server/app.ts` 加一行 `registerSourceStreamRoute(app, ...)` |
| `W1-D` | `server/public-demo.ts`、`server/serve-prod.ts`、`tests/public-demo.test.ts`、`docs/DEPLOY-PUBLIC-DEMO.md` | `server/app.ts`、`server/index.ts`、`package.json`、`web/**` | `W3-G` 在 `package.json` 加 `"start:prod"` |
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
| `W1-A` | 2026-11-29 | `feat/nf-mcp-server` / `86be623` | `typecheck` 0（含 vue-tsc / e2e）；`vitest tests/mcp-server.test.ts` 12/12 通过（含 2 例 stdio 子进程端到端）；`npm test` 42 文件 657 项通过；`docs:check` 230 份文档 1158 条链接 0 缺失；`printf` 三条消息管道实测有回包（initialize 回 protocolVersion 2024-11-05、tools/list 列出 3 工具、resources/read 回清单 JSON）；0 次模型调用 | 5 文件 +1449 行（`mcp/protocol.ts` 372、`mcp/tools.ts` 415、`mcp/server.ts` 74、`mcp/README.md` 166、`tests/mcp-server.test.ts` 422）；手写 JSON-RPC 2.0 over stdio，只用 Node 标准库 + 仓库已有 zod，**未新增 npm 依赖**；NDJSON 与 Content-Length 双封装自动判别；`verify_numeric_claim` 严格五步链（构造 SourceClaim → claimQueryOf → searchSourceLibraryForAudit → 命中为空直接停止 → 有命中才 auditClaimsAgainstSources），实测「2025年12月环比上涨0.8%」检出与官方 0.2% 矛盾（差 0.6 个百分点），「核心CPI」返回无适用来源；`check_axis_distortion` 对 95 起步的 98/100 判 misleading-risk（放大 1.64 倍）；`package.json`/`package-lock.json`/`server`/`web`/`shared`/`scripts`/`config` 与 12 个冻结锁文件零改动；`W3-G` 仍需在 `package.json` 加 `"mcp:start": "npx tsx mcp/server.ts"` |
| `W1-B` | 2026-11-29 | `feat/nf-rag-v2-security` / `6cbbdb6` 之上的未提交工作区 | `ingest --verify-extended` 扩展 32 条全过三护栏（扩库 37 条，原文快照 75 份）；`evaluate-retrieval-v2` 25 可回答/5 留空：no-retrieval 0/0/0/0/0/5、legacy 22/22/25/0/2/0、hybrid 22/22/25/16/0/4（Top-1／引用／整篇证据／段落证据／错误确定性／正确留空），hybrid 段落对齐全库 9 条；`npm test` 39 文件 610 项通过（新增扩展库 17 例 + 注入攻防 4 例）；`typecheck` 0；`docs:check` 0 缺失；0 次模型调用 | 85 文件；冻结锁文件与 package/web/server 零改动；`server/app.ts` 未接线；扩库经 `EXTENDED_SOURCE_LIBRARY` + `searchExtendedLibraryForAudit` 组合暴露，不改 `shared/source-library.ts`／`source-retrieval.ts` |
| `W1-C` | 2026-11-29 | `feat/nf-live-ux` / `96fad83` | `typecheck` 0；`npm test` 36 文件 566 项通过（含新增跨层契约 6 例）；`vitest source-stream + investigation-events + clipboard-paste + speech-readout` 65 项通过；`build` 通过（SourceAuditPage 114.87 kB / gzip 39.49 kB）；`e2e source-audit + source-replay + live-ux` 70 通过 2 既有跳过（320/390/1280 三视口）；`docs:check` 221 份文档 0 缺失；0 次模型调用 | 14 文件 +5362/−2；`server/app.ts` 未接线（留 W3-G 一行 registerSourceStreamRoute）；冻结锁文件与 package/LandingPage/AuditPage 零改动 |
| `W1-D` | 2026-11-29 | `feat/nf-public-deploy` / `b1c072b`（合入 `main`：`61c6596`） | `vitest public-demo` 19/19 通过；`npm test` 41 文件 645 项通过；`typecheck` 0；`build` 通过（dist/client + dist/server/server/serve-prod.js）；`docs:check` 229 份文档 1158 条链接 0 缺失；实启动 `node dist/server/server/serve-prod.js`（PORT 3199）：`/api/health` 200 且只含 status/uptimeSeconds/quota/version、首页 200 `Cache-Control: no-cache`、`/source-audit` 深链 200、`/assets/*.css` 200 `immutable`、`/api/nope` 404 JSON；同一 IP 连打 13 次 `/api/source-audit/investigate`：前 12 次 400（空 body 校验失败）、第 13 次 429 `RATE_LIMIT_EXCEEDED` + `Retry-After: 597`，此后 `/api/health` 仍 200 且额度降到 108；0 次模型调用 | 4 文件 +798；`server/app.ts`/`server/index.ts`/`package.json`/冻结锁/`shared`/`web`/`config` 零改动；流式路由由 `serve-prod` 通过 `registerRoutes` 自行补挂，`app.ts` 未接线（留 W3-G）；`W3-G` 需在 `package.json` 加 `"start:prod": "node dist/server/server/serve-prod.js"` |
| `W2-E` | 2026-11-29 | `feat/nf-edge-ocr-anchor` / `f1de212` | `vue-tsc` 0；`npm test` 33 文件 524 项通过；`vitest tests/edge-ocr-cross-check.test.ts` 23 项通过；`build` 通过（engine/cross-check/AnchoredImageCanvas 各自独立 chunk，主包未膨胀）；`e2e edge-ocr-anchor + reader-workbench + evidence-room` 81 通过（含 320/390/1280 三视口）；`docs:check` 0 缺失；0 次模型调用 | 7 文件 +2267/−1；冻结锁文件与 package/ app.ts/LandingPage 零改动 |
| `W2-F` | 待填 | 待填 | 待填 | |
| `W3-G` | 2026-11-30 | `chore/nf-merge-and-polish` / `a32fa50` + `ff08f1b`（PDF 重出与材料清单回写）；合入 `main` 为 `23ac4d5`，再并入远端历史得 `415f795` | `typecheck` 0（vue-tsc web + tsc server + tsc e2e）；`npm test` 44 文件 685 项通过（含新增 `tests/w3g-wiring.test.ts` 4 例）；`build` 通过（LandingPage 9.53 kB、AuditPage 81.91 kB、SourceAuditPage 115.37 kB，均未异常膨胀）；全量 e2e 255 通过 3 既有跳过（三视口 320/390/1280，含新增 `e2e/landing-upgrade.spec.ts` 18 项）；`docs:check` 233 份文档 1184 条链接 0 缺失；`npm run lint` 0 处问题；`verify:materials` 已核对 157 项；两份 PDF 重出 18 页 / 1,678,305 字节 / `fea7d1cd…` 与 25 页 / 1,652,430 字节 / `ccb854cb…`（内嵌提交 `a32fa50`）；12 个冻结锁文件 `git diff e87b755` 0 行；0 次模型调用 | 15 文件 +363/−96 加 6 个新文件；`server/app.ts` 挂 `registerSourceStreamRoute`（共用同一份 settingsStore/sessionStore/驱动器工厂），`server/serve-prod.ts` 去掉重复补挂；新增 `SOURCE_LIBRARY_MODE` 开关（默认 baseline 5 份，显式 extended 才切 37 份，清单与检索读同一判定）；首屏「本轮新增能力」四张证据卡与 Ctrl+V 贴图引导，三张既有入口未动；`scripts/user-study.ts` 放宽到 8—15 人（P01—P15、记录数 = 人数×8、校验重复/越界/配额），默认 8 人模板与既有证据一致；`package.json` 补 `eval:rag-v2` / `mcp:start` / `start:prod`；对外材料删预参赛分数自述、视频状态改为已录制并指向实际成片；新增国赛重录配音稿 v2 / SRT v2 / 拍摄执行单（待重录）；`package.json` 再补 `lint` / `ingest:sources` / `eval:retrieval` 三条脚本（合计 33 条）；远端 `origin/main` 与本线分叉（11 缺失 / 34 领先）已用 `git merge -s ours` 记录祖先（`415f795`，树与本线逐字节相同），取回远端独有的 `scripts/lint-style.mjs` 与 `.scratch/national-final-2026-12/suggestions.md`，其余远端独有件（`web/evidence-room-live-ux.css` 死类名、06-demo-walkthrough 旧基线截图、`04-rag-v2` 异语料数字、被压缩的 README 与回退的材料口吻）经实测判定为本线前一版，未纳入；`docs/evidence/national-finals-2026/04-rag-v2/` 三份产物（`retrieval-comparison-v2.json` / `retrieval-table-v2.md` / `ingest-guard-report.json`）改由脚本主动落盘、剔除 `code` 字段，实测连跑两次 SHA-256 不变且 `git status` 为空；仍在人工：仓库转 PUBLIC、视频重录、W1-D 真实回放补录（需负责人授权）、W2-F 真人前后测 |
| `W3-X` | 2026-11-29 | `feat/nf-browser-extension` / `e3f87a3` | `node -e` 清单探针 → `3 background.js contextMenus,scripting,activeTab,storage`；`vitest extension-contract` 16 项通过；`typecheck` 0；`npm test` 38 文件 605 项通过；`build` 通过（81 modules / 1.47s）；`docs:check` 224 份文档 1145 条链接 0 缺失；0 次模型调用 | 5 文件 +1089/−0；`extension/` 全新目录、零 npm 依赖；服务端默认端口按 `shared/ports.ts` 实测取 3001（草案 8787 已弃）；冻结锁文件与 package/server/web/shared/config/e2e 零改动 |
| `W3-R` | 2026-11-30 | `feat/nf-pixel-ruler` / `f07fb2d`（文档回写 `a926830`；合入 `main` 见下） | `typecheck` 0；`vitest tests/pixel-measure.test.ts` 18 项通过（合成像素缓冲 5 例 + 判定边界 4 例 + 柱对比 4 例 + 真实 SVG 5 例）；`npm test` 41 文件 644 项通过；`build` 通过（PixelRulerPanel 独立 chunk 11.97 kB / gzip 4.92 kB，AuditPage 81.91 kB 未异常膨胀）；`e2e pixel-ruler + reader-workbench + evidence-room` 75 通过（三视口；axis-zero-based 实跑 149px/187px → `faithful`，axis-truncated 柱高 0 被丢弃只剩 1 根 → `undecidable`）；`docs:check` 228 份文档 1153 条链接 0 缺失；0 次模型调用 | 6 文件；`web/pixel-measure.ts`（纯逻辑，判据 TOLERANCE=0.15、任一根柱 < 4px 或比例非有限数一律 undecidable；SVG 解析排除带 stroke/opacity 的装饰与批注矩形）× 单测 + `PixelRulerPanel.vue`（`defineAsyncComponent` 懒加载，canvas→SVG 双路径降级）+ `AuditPage.vue` 两处最小接入 + `evidence-room-workspaces.css` 追加 60 行；冻结锁文件、package*.json、server/shared/config/scripts 零改动 |
| `W3-P` | 2026-11-29 | `feat/nf-judge-demo` / `f816a2b` | `typecheck` 0；`npm test` 37 文件 589 项通过；`build` 通过（JudgeDemoBar 独立 chunk 3.45 kB / gzip 1.77 kB，AuditPage 80.86 kB、SourceAuditPage 115.37 kB 未异常膨胀）；`e2e judge-demo + evidence-room + reader-workbench + source-audit + source-replay` 142 通过 2 既有跳过（judge-demo 三视口 21 项）；`docs:check` 225 份文档 1145 条链接 0 缺失；`POST /api/audit/sample {"id":"axis-truncated"}` 200、`POST /api/audit/check` 200（consistent，无 503/401）；0 次模型调用 | 6 文件 +368/−1；仅动 JudgeDemoBar.vue（新增）、LandingPage/SourceAuditPage/AuditPage、evidence-room.css、e2e/judge-demo.spec.ts；冻结锁文件、package*.json、server/**、shared/**、config/** 零改动；卡片 D 如实标注需密钥 |
