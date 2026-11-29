# W1-C · 金点子 2 + 6：SSE 实时流式轨迹 + 回放逐步演播 + 证据流向图 + 贴图 & 语音播报

- Task ID: `W1-C`
- Branch: `feat/nf-live-ux`
- Status: `ready-for-agent`（`W0` 已完成，可立即从 `main` 切出分支执行）
- Blocked by: `W0`
- Owned Files（独占，不与其他 W1 分支冲突）:
  - `server/source-stream.ts`（新建，提供 SSE 路由注册函数与事件流包装器，不碰冻结文件）
  - `web/components/InvestigationTimeline.vue`（新建：实时 SSE 思考过程 + 历史回放逐步演播 + 工具预算进度条）
  - `web/components/EvidenceFlowGraph.vue`（新建：轻量纯 SVG 证据溯源流向图）
  - `web/speech-readout.ts`（新建：基于结论与边界生成白话普通话朗读文本 + `Web Speech API` 封装）
  - `web/components/SpeechReadoutButton.vue`（新建：长辈友好「语音听懂这条核验」按钮与播放控制）
  - `web/clipboard-paste.ts`（新建：全局 `Ctrl+V` 剪贴板贴图提取与校验工具）
  - `web/pages/SourceAuditPage.vue`（接入上述组件、贴图监听、SSE 请求切换及移动端结果后输入区自动折叠）
  - `web/evidence-room-workspaces.css` / `web/evidence-room.css`（仅追加 W1-C 专属样式类）
  - `tests/source-stream.test.ts`、`tests/speech-readout.test.ts`（新建）
  - `e2e/live-ux.spec.ts`（新建，三视口覆盖演播、贴图、折叠与语音降级）
- Forbidden Files:
  - 严禁修改 `samples/holdout-v2/manifest.json` 锁定的 12 个文件（尤其是 `server/source-investigation.ts`、`shared/source-audit.ts`）
  - 严禁修改 `web/pages/AuditPage.vue`（留给 `W2-E` 独占，防止前端冲突）
  - 严禁修改 `web/pages/LandingPage.vue`（留给 `W3-G` 统一收口）
  - 本分支尽量不改 `server/app.ts`（测试里直接挂载 `registerSourceStreamRoute(app, ...)`；`W3-G` 合流时在 `server/app.ts` 加 1 行调用即可完成全站挂载，确保与 `W0`/`W1-D` 零合并冲突）。

## 可直接复制给执行 Agent 的提示词

```text
你是「图证（tuzheng）」国赛冲刺线的 W1-C 执行 Agent。请在 `W0` 合入 `main` 后，从 `main` 切出分支 `feat/nf-live-ux`，落地金点子 2（SSE 实时流式调查过程 + 回放逐步演播 + SVG 证据流向图）和金点子 6（全局 Ctrl+V 贴图 + 长辈友好 Web Speech 普通话语音播报 + 移动端折叠输入区）。

### 硬约束
1. **绝对禁止修改 `samples/holdout-v2/manifest.json` 锁定的 12 个文件**，尤其是 `server/source-investigation.ts`、`shared/source-audit.ts`、`server/source-prompt.ts`、`server/source-tools.ts`。
2. **禁止修改 `web/pages/AuditPage.vue`**（归 W2-E 独占）。
3. **本分支不修改 `server/app.ts`**（为确保与 W1-D 并行零冲突，你在 `server/source-stream.ts` 导出 `registerSourceStreamRoute(app, deps)`，`tests/source-stream.test.ts` 直接用 `createApp` + `registerSourceStreamRoute` 验证；前端对 `/api/source-audit/investigate/stream` 失败返回 404 时优雅自动回退到既有 `POST /api/source-audit/investigate`，待 W3-G 合流时在 `server/app.ts` 加一行 `registerSourceStreamRoute(...)` 即可全量打通）。
4. 0 次付费模型调用；所有流式与界面测试使用确定性替身与回放数据。

### 核心功能实现

#### 1. 服务端流式调查外挂层（`server/source-stream.ts`）
在不改 `server/source-investigation.ts` 的前提下，采用**驱动器装饰器（Driver Wrapper）**捕获每轮模型调用与工具返回事件，并通过 `runSourceInvestigation` 实时推送 SSE：
- 导出 `createStreamingDriverWrapper(innerDriver, emitEvent)`：包装 `start()` / `continue()` / `finalize()` / `resume()`，在每个节点实时发出事件：
  - `stage`（`planning` 规划主张 → `searching` 检索资料库 → `comparing` 数值/口径比对 → `clarifying` 请求补充 → `verifying` 程序校验引用 → `done` 完成 / `error` 失败）
  - `tool-call`（轮次、工具名、输入摘要、行动理由）
  - `tool-result`（对应工具结果摘要与累计预算 `used/6`）
  - `final`（完整 `SourceInvestigationResult`）
  - `error`（脱敏后的标准错误码与消息，与 `sendInvestigationError` 对齐）
- 导出 `registerSourceStreamRoute(app, deps)` 注册 `POST /api/source-audit/investigate/stream`：
  - 设置 `Content-Type: text/event-stream; charset=utf-8`、`Cache-Control: no-cache, no-transform`、`X-Accel-Buffering: no`（防止代理缓冲）。
  - 复用相同的图片上传限制（5 MB、PNG/JPG/WebP）、配文长度校验（1–400 字）和 `sessionStore` 会话创建。
  - 客户端断开（`request.on("close", ...)`）时安全终止写入；不在日志和 SSE 中泄露 API Key。
  - 注意：`config/vite.config.ts` 代理 `/api` 默认支持流式，勿引入缓冲中间件。

#### 2. 前端实时思考时间线 & 回放逐步演播（`web/components/InvestigationTimeline.vue`）
- 取代原先「等待时只有秒表、完成后轨迹藏在最底端折叠区」的体验：
  - **实时态**：调查运行期间，在结果区顶部展示实时步骤时间线、当前步骤脉冲指示、工具预算进度条（如 `已用 3 / 6 次`）和「取消调查」按钮。
  - **历史回放演播态（重点亮点）**：当页面处于 `replayMeta` 回放态时，默认提供**「逐步演播过程（0.6s/步）」**与**「立即展示全貌」**按钮，不调用任何模型，让评委即使断网也能亲眼看到“规划 → 检索命中与排除干扰 → 计算比对 → 校验结论”的动态过程。
  - **结束后**：在核心结论下方保留精简版「过程摘要条」（默认可见 1 行阶段胶囊），原底部详细轨迹继续保留，既有 `e2e/source-audit.spec.ts` 断言不得破坏！

#### 3. 轻量 SVG 证据溯源流向图（`web/components/EvidenceFlowGraph.vue`）
- 纯前端 SVG 组件，零外部图表库依赖，响应 320px/390px/1280px 三档宽度：
  - 左列：配文/图内主张节点（最多 3 条 + 未展开计数）
  - 中列：检索命中资料 / 被排除干扰项节点
  - 右列：最终结论状态节点（一致 / 矛盾 / 待核对 / 推断不足）
  - 连线区分实线（已采纳引用）与虚线（未采用/排除），鼠标悬停或点击节点可高亮关联路径并定位到对应卡片（`#source-document-...`）。

#### 4. 长辈友好普通话语音播报（`web/speech-readout.ts` + `web/components/SpeechReadoutButton.vue`）
- `buildPlainLanguageScript(result, caption)`（纯函数，易于单测）：把结构化 `SourceInvestigationResult` 翻译为 120–260 字通俗白话广播稿，依次说明：
  1. 核查了哪句话；
  2. 结果是什么（与官方一致 / 有矛盾 / 目前不能确定）；
  3. 官方原文数字是多少（仅引用 `acceptedCitations` 对应证据，不编造数字）；
  4. 还有哪些边界或待核对项。
- `SpeechReadoutButton.vue`：调用浏览器原生 `window.speechSynthesis`（`lang = "zh-CN"`），支持播放 / 暂停 / 停止；若环境不支持 `speechSynthesis`（如无头测试环境），降级为展示「白话解读文稿弹层/展开卡」并给出提示，绝不报错崩溃。

#### 5. 零摩擦 `Ctrl+V` 贴图 + 移动端折叠输入区（`web/clipboard-paste.ts` + `SourceAuditPage.vue`）
- `clipboard-paste.ts`：监听页面 `paste` 事件提取 `image/png`、`image/jpeg`、`image/webp`（受 5 MB 限制），注意当焦点在 `<textarea>` / `<input>` 且剪贴板仅含纯文本时**绝对不要拦截文本粘贴**！仅当剪贴板含图片文件时才载入图片并触发 `invalidateCurrentResult`。
- 移动端视口（`<= 768px`）下，当 `result` 出现时默认收起冗长的图片上传与说明区，提供「展开/修改图文输入」切换按钮，大幅压缩手机端首屏到结论的滚动距离。

### 验收与收尾
1. 运行：
   - `npm run typecheck`
   - `npx vitest run tests/source-stream.test.ts tests/speech-readout.test.ts`
   - `npm test`
   - `npm run build`
   - `npm run test:e2e -- e2e/source-audit.spec.ts e2e/source-replay.spec.ts e2e/live-ux.spec.ts`
   - `npm run docs:check`
2. 确认未修改 `AuditPage.vue` 与任何 `holdout-v2` 锁文件。
3. 提交到 `feat/nf-live-ux`，更新 `.scratch/national-finals-upgrade/TODO.md` 中 `W1-C` 状态与 commit SHA。
```
