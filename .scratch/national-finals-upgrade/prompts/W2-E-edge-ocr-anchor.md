# W2-E · 金点子 1：端云双脑交叉印证（浏览器端侧 OCR + 原图坐标高亮锚定）

- Task ID: `W2-E`
- Branch: `feat/nf-edge-ocr-anchor`
- Status: `ready-for-agent`（`W0` 已完成，可立即从 `main` 切出分支与 W1 并行执行）
- Blocked by: `W0`
- Owned Files（独占，不与任何 W1 分支冲突）:
  - `web/edge-ocr/types.ts`（新建）
  - `web/edge-ocr/cross-check.ts`（新建：端侧 OCR 框与云端视觉读数的确定性交叉比对算法）
  - `web/edge-ocr/engine.ts`（新建：浏览器端侧 OCR 懒加载适配器，支持按需加载与离线确定性测试替身）
  - `web/components/AnchoredImageCanvas.vue`（新建：原图叠加坐标框、点击主张卡高亮与局部放大镜）
  - `web/pages/AuditPage.vue`（唯一允许修改本文件的轨道，接入端云交叉印证与点证据亮原图）
  - `tests/edge-ocr-cross-check.test.ts`（新建）
  - `e2e/edge-ocr-anchor.spec.ts`（新建）
- Forbidden Files:
  - 严禁修改 `package-lock.json` 与 `samples/holdout-v2/manifest.json` 锁定的 12 个文件
  - 严禁修改 `web/pages/SourceAuditPage.vue`、`web/pages/LandingPage.vue`、`server/**`、`shared/**`
- Merge Hook: 因独占 `web/pages/AuditPage.vue` 与 `web/edge-ocr/**`，合并时无代码冲突。

## 可直接复制给执行 Agent 的提示词

```text
你是「图证（tuzheng）」国赛冲刺线的 W2-E 执行 Agent。请在 `W0` 合入 `main` 后，从 `main` 切出分支 `feat/nf-edge-ocr-anchor`，实现金点子 1「端云双脑交叉印证：浏览器端侧 OCR + 原图坐标高亮锚定」，精准命中赛道「鼓励探索浏览器端 AI 推理」与多模态交互创新得分点。

### 硬约束
1. **绝对禁止修改 `package-lock.json` 和任何 `samples/holdout-v2/manifest.json` 锁定的 12 个文件**。
2. **禁止修改 `web/pages/SourceAuditPage.vue`、`server/**`、`shared/**`**；本分支只修改 `web/edge-ocr/**`、`web/components/AnchoredImageCanvas.vue`、`web/pages/AuditPage.vue` 与本轨道新增测试，保证与其他并行分支 0 冲突。
3. **首屏零负担 + 离线测试安全**：端侧 OCR 引擎必须在用户主动点击「端侧交叉校验 / 定位原图坐标」时才懒加载，绝不拖慢首屏加载；在 Playwright e2e 和 Vitest 单测中不访问外部 CDN，通过可注入的本地/SVG 语义坐标或测试替身完成确定性测试。
4. 0 次付费模型调用。

### 功能架构设计

#### 1. 端云交叉比对核心（`web/edge-ocr/types.ts` + `web/edge-ocr/cross-check.ts`）
定义结构化端侧识别结果与交叉比对纯函数：
- `EdgeOcrToken`: `{ text: string; bbox: { x: number; y: number; width: number; height: number }; confidence: number }`（坐标归一化为 `0..1` 相对原图宽高比例，天然适配任意显示尺寸）。
- `crossCheckObservations(claims, edgeTokens)`:
  - 从图内工作台 `AuditPage.vue` 的每条主张（`titleOriginal`、`older`、`newer`、`claimedGrowthPercent` 等数值与关键短语）提取待锚定数值/短语。
  - 在 `edgeTokens` 中匹配数值（考虑百分号、`0.8%` vs `0.8`、千分位逗号、正负号规范化）和标题片段：
    - **端云一致（`matched`）**：端侧识别到相同数值/文字，绑定 `bbox` 锚点，标记「端云双脑一致（置信度 X%）」。
    - **端云读数分歧（`conflict`）**：同一位置或相邻数值框里端侧读数与云端读数不同（例如端侧读 `0.2%` 而云端/当前观察值写 `0.8%`），输出明确警告「端云读数存疑，请人工核对原图」，阻止静默采信！
    - **仅云端可见 / 端侧未检出（`unanchored`）**：模糊或极小字号场景，退回纯文字摘录，不强行画框。

#### 2. 浏览器端侧 OCR 懒加载引擎（`web/edge-ocr/engine.ts`）
- 提供统一接口 `runEdgeOcrOnImage(imageSource, options)`：
  1. 优先支持注入自定义识别器（供单测与 Playwright 测试使用）。
  2. 支持对站内自制 SVG/样例图或 Canvas 预处理（灰度 + 对比度增强），在浏览器端按需懒加载轻量 OCR 运行时（例如动态 ESM 加载 `tesseract.js` 或本地静态 worker；若当前环境无离线模型包或处于断网模式，提供清晰可控的降级提示「端侧 OCR 引擎当前离线/未加载，已切回人工框选与文字摘录」，绝不卡死页面或抛未捕获异常）。
  3. 特别加分设计：在设置/工作台状态区明确显示当前端侧能力探测结果（`WebGPU / WASM` 可用性与引擎加载状态），让评委直观看见“浏览器端侧推理”能力。

#### 3. 交互式坐标锚定画布（`web/components/AnchoredImageCanvas.vue`）
- 在 `AuditPage.vue` 左侧原图展示区接入该组件：
  - 在原图上方叠加 SVG/HTML 高亮框图层，支持：
    - 默认用浅色虚线框标出已锚定的关键数字；
    - 当用户点击/聚焦右侧任意一条主张卡或数字字段时，左侧原图对应的 `bbox` 立刻高亮闪烁，并在画布旁/下方展示**局部 2.5 倍放大预览窗（Zoom Loupe）**，实现真正的“点证据、亮原图、放大核对”；
    - 遇到 `conflict` 分歧框时以琥珀/警示红边框标出并显示双方读数对比气泡。
  - 支持键盘导航与 `aria-label` 无障碍描述，保持响应式（320px / 390px / 1280px 均不溢出）。

#### 4. 接入 `web/pages/AuditPage.vue`
- 先仔细阅读 `web/pages/AuditPage.vue` 现有结构（1923 行），只做最小侵入接入：
  - 在图内工具栏新增「端侧 OCR 交叉校对与坐标定位」触发按钮（不改变原有默认加载流程和既有 e2e 选择器）。
  - 展示「端云一致 N 项 / 分歧 M 项 / 未锚定 K 项」概览标签；点击分歧项可直接聚焦对应数值输入框便于用户人工更正并重算！

### 验收与收尾
1. 运行：
   - `npm run typecheck`
   - `npx vitest run tests/edge-ocr-cross-check.test.ts`
   - `npm test`
   - `npm run build`
   - `npm run test:e2e -- e2e/edge-ocr-anchor.spec.ts`（并跑既有 `AuditPage` 相关 e2e 确认零回归）
   - `npm run docs:check`
2. 检查包体积：`npm run build` 主 bundle 体积不应因端侧 OCR 显著膨胀（引擎须动态懒加载）。
3. 提交到 `feat/nf-edge-ocr-anchor`，更新 `.scratch/national-finals-upgrade/TODO.md` 中 `W2-E` 状态与 commit SHA。
```
