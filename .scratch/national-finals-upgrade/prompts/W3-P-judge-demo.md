# W3-P 免 Key 评委体验条（金点子 3 前半 · 纯前端 · 0 模型调用）

分支：`feat/nf-judge-demo`（工作树 `D:/tuzheng-main`）
依赖：无（已合入 main 的 W1-C/W2-E，HEAD `6cbbdb6`）

## 为什么这条最能立刻加分
赛项权重里**公网在线演示加分 + 用户体验 10% + 实用性 10%**都要靠「评委自己点得动」。现有 `POST /api/audit/sample`（server/app.ts:285）与 `POST /api/audit/check`（:304）是**纯确定性路由，不碰模型、不需要密钥**，评委点一下就能看到完整图内核验结论。缺口只是首页没有入口。

## Owned（只准改这些）
- `web/pages/LandingPage.vue`
- `web/pages/SourceAuditPage.vue`
- `web/pages/AuditPage.vue`（若需要 query 免 Key 打开；只改 query 处理与顶部提示，不动既有结果区）
- `web/components/JudgeDemoBar.vue`（新建）
- `web/evidence-room.css` 或 `web/evidence-room-workspaces.css`（追加样式，扁平 `.judge-demo-*` 前缀）
- `e2e/judge-demo.spec.ts`（新建）
- `.scratch/national-finals-upgrade/TODO.md`（仅回写状态行）

## 严禁
- 12 个冻结锁文件、`package.json`、`package-lock.json`、`server/app.ts`、`server/*.ts` 全部、`shared/**`
- 破坏既有 e2e 断言：`e2e/evidence-room.spec.ts`（Landing 首屏）、`e2e/reader-workbench.spec.ts`（`#chart-upload`、`.observation-form .confirm-button`、`.result-sheet .result-status`、`#mobile-sample-select`、`.crop-overlay`）、`e2e/source-audit.spec.ts`、`e2e/source-replay.spec.ts`、`e2e/live-ux.spec.ts`、`e2e/edge-ocr-anchor.spec.ts`
- 不要新增 npm 依赖、不要改 `package.json` 脚本

## 产品要求
1. **统一入口组件 `JudgeDemoBar.vue`**：4 张一键卡片，每张 = 标题 + 一句「你会看到什么」+ 标签（`0 次模型调用`）。默认全部免 Key 可点。
   - 卡片 A「图内矛盾」→ `/audit?sample=conflict`
   - 卡片 B「纵轴被截断」→ `/audit?sample=axis-truncated`（这是最能说明问题的样例：2024 年 80 万元画成 0 高度，2025 年 100 万元画成 224px 高，纵轴自 80 起）
   - 卡片 C「多条主张分组核对」→ `/audit?sample=multi-claims`
   - 卡片 D「来源核验样例（要 Key）」→ `/source-audit?sample=cpi-2025-12`，卡片上**明确标注**「此卡需要模型密钥」，不可伪装免 Key
2. **首页**：在 `<section class="room-hero">` 的 `.room-hero-actions` 之后、`.room-upload` 之前插入 `<JudgeDemoBar variant="landing" />`。不得删除或改写现有 3 个 `RouterLink`（`e2e/evidence-room.spec.ts` 依赖）。
3. **`/audit?sample=<id>` 免 Key 直达**：`AuditPage` 已有 `route.query.sample` 处理（:652）。确认它走的是 `POST /api/audit/sample`（免 Key）而不是 `/api/audit/image`（要 Key）；若是后者，改成优先 `/api/audit/sample`。进入后顶部显示一条「免 Key 演示：本卡使用内置样例与确定性规则，未调用任何模型」提示条（`role="note"`）。
4. **来源核验页顶部**：`<JudgeDemoBar variant="source" />` 放在来源核验页 hero 之后，只显示卡片 D 并说明需要密钥 + 一键载入样例。
5. **可访问性**：卡片是 `<button>` 或 `<RouterLink>`，键盘可达，`aria-label` 含「免 Key」。焦点样式可见。
6. **响应式**：≤768px 单列堆叠；320px 不横向溢出。

## 验收命令（全部必须实跑通过）
```bash
cd /d/tuzheng-main
npm run typecheck
npx vitest run --config config/vitest.config.ts
npm test
npm run build
npm run test:e2e -- e2e/judge-demo.spec.ts e2e/evidence-room.spec.ts e2e/reader-workbench.spec.ts e2e/source-audit.spec.ts e2e/source-replay.spec.ts
npm run docs:check
git status --porcelain   # 只能出现 owned 列表里的文件
```
e2e 用 `page.route` 拦截 `/api/audit/sample` 返回真实样例结构；`npm run test:e2e` 会自起 `npm run dev`（reuseExistingServer:true，workers:1，三视口 320/390/1280，channel msedge）。若 5173 已被占用，先确认是不是自己的 dev server。

## 完成标准
- 4 张卡片在 320/390/1280 三个视口都能点、不溢出、不遮挡
- 点卡片 A/B/C 后 3 秒内看到 `.result-sheet .result-status`（证明免 Key 通了），网络面板里**没有** `/api/audit/image` 请求
- 点卡片 D 明确提示需要密钥，不会静默失败
- 既有 e2e 全绿
- 提交后回写 `.scratch/national-finals-upgrade/TODO.md` 第 5 节 W3-P 行（状态 completed + 分支 + SHA + 门禁结果）
