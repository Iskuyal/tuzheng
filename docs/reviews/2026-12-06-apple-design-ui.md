# 12月6日 Apple 视觉令牌系统合流与全站接入

2026-12-06，本地分支 `ui/apple-com-replica` 已变基至主线 `0fe2c37` 并完成合流修复，尚未合入 `main`、尚未推送。本轮只动视觉层与视觉校验脚本：`/`、`/audit`、`/source-audit`、`/settings` 四个真实路由及全站复用组件统一接入 `web/apple-system.css` 语义令牌层；业务行为、中文文案、ARIA 语义、数据流与服务端逻辑未改，未新增依赖，未联网取字体，12 个冻结运行文件 0 改动。

## 本轮改动与审查修复

1. **变基与冲突处理**：原分支从 `b2b6de3` 切出，落后主线 18 个提交。本轮变基到 `0fe2c37`，合并 [docs/PHASES.md](../PHASES.md) 进度记录，并在 `web/pages/AuditPage.vue` 保留主线新增的升级交接、报告导出与多图核查面板样式并接入 `--sk-*` 令牌。
2. **修正 CSS 层叠方向与单一真源**：调整 `web/main.ts` 导入顺序为 `style.css` → `apple-system.css` → `evidence-room.css` → `evidence-room-workspaces.css`，使 `apple-system.css` 的 `:root` 语义令牌与历史变量兼容层直接覆写 `style.css` 历史默认值；删除零引用的 `.sk-type-*`、`.sk-button`、`--sk-size-*` 与 `--sk-paper-ink`，新增达标绿色状态令牌 `--sk-green`／`--sk-green-fill` 与框选底色 `--sk-crop-fill`，并将暗色次级文字上调至 `#98989d`（在暗色状态底上实测 ≥ 5.16:1）。
3. **顶栏定位与样式表去重**：将 `web/evidence-room.css` 中的 `.room-header` 改为 `position: relative`（与规格一致，避免与锚点 `scroll-margin-top` 和移动端展开菜单冲突），清理 `evidence-room.css` 与 `evidence-room-workspaces.css` 的重复覆写、字面色与 `.15s ease`，并补齐三处低于 44px 的 `<summary>` 触控高度及 `style.css:731` 的 `.axis-input span` 覆盖。
4. **全站 17 份 Vue 组件与页面迁移**：将主线新增的 10 个组件（`ArticleBatchDrawer.vue`、`ChartDistortionToolbox.vue`、`CorpusExplorerPanel.vue`、`DemoHealthBanner.vue`、`McpPlaygroundPanel.vue`、`PixelRulerPanel.vue`、`PromptInjectionSandbox.vue`、`ShareCardVerifier.vue`、`TrustBenchmarkPanel.vue`、`SourceShareDialog.vue`）、4 个既有局部样式组件（`AnchoredImageCanvas.vue`、`EvidenceFlowGraph.vue`、`InvestigationTimeline.vue`、`SpeechReadoutButton.vue`）以及 `SiteHeader.vue`、`SettingsPage.vue`、`SourceAuditPage.vue` 一并迁至 `--sk-*` 令牌，消除暗色模式下的白字白底、旧字族 `Noto Sans SC` 与旧主题色块 `#2b3551` 残留。
5. **可复现的浅／暗色与对比度校验入库**：升级 [scripts/verify-ui-theme.mjs](../../scripts/verify-ui-theme.mjs)，将 4 路由 × 3 视口（320／390／1440）× 浅／暗 24 组审计与 12 组展开面板（含历史回放、证据流向图、白话朗读、可信实验室全部 5 个标签页、公网额度提示条及审计工作台附加面板与端侧 OCR 锚定）的逐文本节点对比度、触控高度、顶栏定位、横向溢出与旧色块检查写入仓库脚本，不再依赖被忽略的 `.cache/` 临时脚本或本机私有路径。
6. **文档与索引同步**：同步 [PLAN.md](../../PLAN.md)、[docs/STRUCTURE.md](../STRUCTURE.md)、[docs/evidence/README.md](../evidence/README.md)、[docs/PHASES.md](../PHASES.md) 与 [.scratch/apple-design-system/spec.md](../../.scratch/apple-design-system/spec.md)。

## 本轮实际通过的检查

| 项 | 实测结果 |
| --- | --- |
| 风格门禁 | `npm run lint` 退出 0，0 处问题 |
| 类型检查 | `npm run typecheck` 退出 0 |
| 生产构建 | `npm run build` 退出 0（Vite 7.3.6，127 modules，独立异步拆包） |
| 单元与 API 测试 | `npm test` 59 文件 777 项全部通过 |
| 录制预算恢复 | `npm run test:recording` 6 / 6 通过 |
| 固定样例与冻结锁 | `npm run eval:samples` 23 / 23 通过；`npm run eval:holdout -- --verify` 12 题及 12 个运行文件指纹通过，0 次模型调用 |
| 配置与端口矩阵 | `npm run verify:model-config` 4 组（file／env × 3001／3107 与 5173／5187）全部通过，0 次模型调用 |
| 材料与文档链接 | `npm run verify:materials` 157 项通过；`npm run docs:check` 0 缺失 |
| 视觉契约与浅暗色逐节点对比度 | `node scripts/verify-ui-theme.mjs --states`（生产服务 `serve-prod.js` 挂 127.0.0.1:4173）退出 0：36 屏 0 失败、24 组路由主题 0 失败（浅色最低对比度 4.63:1、暗色最低 5.16:1）、12 组展开面板 0 失败、0 处低于 44px 触控项、顶栏均为 `position: relative`、0 页面报错、0 次意外写入、0 次真实模型调用；清单见 [manifest.json](../evidence/apple-design-2026-12-06/current/manifest.json) |
| 36 张截图结构自检 | `python -X utf8 scripts/verify-screenshots.py --dir docs/evidence/apple-design-2026-12-06/current` 退出 0：checked 36 / suspicious 0 / dimensionMismatch 0 / sha256Mismatch 0 / missing 0 / undecodable 0，结果见 [screenshot-structure.json](../evidence/apple-design-2026-12-06/current/screenshot-structure.json) |
| 浏览器端到端回归 | 全量 `npm run test:e2e`（320／390／1280 三视口 321 项）首跑 301 通过 / 3 既有跳过，320px 档 `e2e/reader-workbench.spec.ts` 在 `beforeAll` 轮询 5173 时遇 1 次本机 `connect ETIMEDOUT` 导致该文件 320px 档 16 项未执行；随后单独复跑 `e2e/reader-workbench.spec.ts` 三视口 51 / 51 全部通过（合计 318 通过 / 3 既有跳过，0 功能回归） |

## 边界与剩余事项

1. **与国赛既有提交材料的关系**：本分支保留 `docs/evidence/national-finals-2026/03-materials/screenshots-current/`、三份国赛 PDF 与 12 页答辩 PPT 为 `0fe2c37` 时的暖纸色加深靛蓝历史快照，未自动覆盖。若确认将本分支合入 `main` 用于国赛现场演示，需另行决定是否按新界面同步重编三份 PDF 与答辩 PPT。
2. **字形与渲染限制**：本机 Windows 环境未安装 SF Pro，实际渲染回落到系统默认中文字体，检查仅验证 computed `font-family` 含 `SF Pro` 字族，未验证 macOS／iOS 上的字形差异。
3. **对比度计算方式**：逐文本节点对比度按祖先背景色与透明度合成推算，属于程序化 DOM 检查，不是像素采样，不替代人工无障碍合规认证。
4. **未覆盖范围**：全程 0 次真实模型调用；未做真机 Safari／Firefox、读屏朗读或真人读者研究，这些均未宣称通过。
