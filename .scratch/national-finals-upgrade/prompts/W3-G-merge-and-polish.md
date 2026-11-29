# W3-G · 总合流、材料换口吻、视频与公网重验、仓库公开

- Task ID: `W3-G`
- Branch: `chore/nf-merge-and-polish`（合入 `main`）
- Status: `pending`（等待 `W1-A`、`W1-B`、`W1-C`、`W1-D` 完成并合入；`W2-E`、`W2-F` 按进度一并合入）
- Blocked by: `W1-A`, `W1-B`, `W1-C`, `W1-D`
- Owned Files（统一收口修改文件）:
  - `server/app.ts`（挂载 `registerSourceStreamRoute` 与扩展语料开关 `searchExtendedLibraryForAudit`）
  - `package.json`（补齐 `mcp:start`、`start:prod`、`eval:rag-v2` 等 npm scripts）
  - `server/source-replay.ts` & `docs/evidence/**`（补录 1–2 份基于新版 hybrid 段落检索 + 补证恢复的真实模型回放归档）
  - `web/pages/LandingPage.vue`（补齐首屏高亮新能力入口、多回放切换链接与快速贴图提示）
  - `README.md`、`docs/submission/competition-report.html`、`docs/submission/technical-report.html`、`docs/submission/national-finals-2026/defense-5min.md`、`defense-3min.md`、`qa-prep.md`、`upload-checklist.md`
  - 重建 PDF 与国赛提交包

## 可直接复制给执行 Agent 的提示词

```text
你是「图证（tuzheng）」国赛冲刺线的 W3-G 总合流与收口 Agent。请在前置并行分支（W1-A / W1-B / W1-C / W1-D 以及已完成的 W2-E / W2-F）全部合入 `main` 后，执行全站接线、回归验证、评委材料换口吻改写与最终提交包重建。

### 第 1 步：有序合流与两处最小接线
确认以下合流顺序完成且工作区无冲突：
`W0` → `W1-A` → `W1-B` → `W1-D` → `W1-C` → `W2-E`（如有）→ 本分支 `chore/nf-merge-and-polish`。
1. 在 `server/app.ts` 接入两处一行级改动：
   - 调用 `registerSourceStreamRoute(app, ...)` 挂载 `POST /api/source-audit/investigate/stream`；
   - 在 `sourceSearch()` 中通过环境变量 `SOURCE_LIBRARY_MODE`（默认或显式启用扩展库时走 `searchExtendedLibraryForAudit`，设 `baseline` 回退 5 条冻结库，确保旧 `evaluate-retrieval.ts` 与新 `evaluate-retrieval-v2.ts` 均 100% 通过）。
2. 在 `package.json` 补齐 `mcp:start`、`start:prod`、`eval:rag-v2`、`lint`（若 W2-F 已配好）脚本。
3. 在 `web/pages/LandingPage.vue` 增补多份回放快捷入口与「支持全局 Ctrl+V 直接贴图」引导说明。

### 第 2 步：补录新版真实回放（需负责人授权极少量真实模型调用）
- 如已获授权，用当前默认 hybrid 路径跑 2 次真实模型调用并归档到 `server/source-replay.ts`：
  1. `cpi-hybrid-2026`：带 `paragraph` 段落定位 + SSE 流式轨迹的 CPI 同环比错位案例；
  2. `cpi-clarify-resume-2026`：缺口径追问 → 用户补证 → `conclusionChanges` 前后变化完整案例。
- 若未授权付费调用，保留离线回放演播（`InvestigationTimeline` 支持逐步动画演播既有归档），绝不伪造真实模型调用记录。

### 第 3 步：彻底清洗“对外评委材料”口吻（高ROI！）
参考 `.scratch/national-final-2026-12/suggestions.md` 的 P0-3 与 P0-5，严格区分**对外评委材料**（`README.md`、`docs/submission/competition-report.html`、`tuzheng-project-introduction.pdf`、`defense-5min.md`、`defense-3min.md`）与**对内过程留痕**（`docs/reviews/`、`docs/evidence/`）：
1. **清除内部记账/AI 审计口吻**：
   - 删除「用户已完整看听」「旧请求按用户决定停止核账，历史费用仍未知」「81 分为用户转述，不作正式省赛成绩」「负责人签字与平台回执仍待完成」「替身响应界面截图」等令评委误解“没做完/文档是 AI 写的”的措辞。
   - 对外统一用团队第一人称自信陈述「图证解决了什么问题、做了哪些技术创新、实测数据是多少」，把当前边界写成专业的「当前应用边界与后续演进规划」。
2. **把隐藏王牌拉到最显眼位置**：
   - 在 `README.md` 首屏与技术报告前两页放上：**一句话核心价值 + 公网在线演示 URL + 架构图 + 4 大 AI 亮点（端云交叉锚定 / 有界 Agent 流式轨迹 / 口径感知 RAG 2.0 + 注入防线 / MCP Server）+ 实测对比表（有/无检索对比、扩展语料对比、读者前后测对比）**。
   - 在技术报告（控制在 **30 页以内**，建议 24–28 页）单列「技术创新点 & 应用创新点对比表」「AI 选型理由、集成方式与优化策略」「竞品对比（人工核查 vs 直接问通用大模型 vs 图证）」「商业模式与社会价值」。
   - 同步更新 5 分钟 / 3 分钟答辩稿，去掉“主动背诵一长串未完成项”的负向表达，改用实测亮点收口，并跑 `npm run verify:defense` 确认时长严格落在上限内。

### 第 4 步：全量门禁与重建国赛交付包
1. 执行全量门禁（记录全部实测值）：
   - `npm run typecheck`
   - `npm test`
   - `npm run build`
   - `npm run test:e2e`
   - `npm run verify:demo`
   - `npm run verify:defense`
   - `npm run docs:check`
   - `node docs/submission/build-report.mjs --competition` 及 `--check`
   - `npm run verify:materials`
   - `python -X utf8 docs/submission/closeout/create-nationals-package.py --build` 与 `--check`
2. 确认所有 `samples/holdout-v2` 与新加测试全绿。

### 第 5 步：人工收尾清单（务必向负责人明确提示，不得代签）
1. **将 GitHub 仓库 `Iskuyal/tuzheng` 从 `PRIVATE` 切换为 `PUBLIC`**（再次运行防泄漏扫描确认无密钥/个人敏感信息后公开）。
2. 按最新功能重录 **5–8 分钟 1080p 有声普通话演示视频**（涵盖：公网/回放逐步演播、端云坐标锚定、MCP Inspector/Cherry Studio 调用、语音播报）并更新公开播放页与网盘链接。
3. 核对公网在线演示地址可达、完成 2 次掐表模拟答辩、并在赛事官网完成最终报名与作品提交保存回执。
```
