# Apple 视觉系统接入规格

Status: completed

## Problem Statement

页面此前使用的暖纸色与深靛蓝主题在多个新增组件与旧样式表之间存在硬编码色值分散、无系统暗色适配、按钮与圆角尺度不统一的问题，四个真实路由（`/`、`/audit`、`/source-audit`、`/settings`）及其挂载的复用组件在视觉层级和对比度边界上不够一致。

## Solution

在 `web/apple-system.css` 建立单一语义令牌层与基础层（浅／暗两套 `--sk-*` 表面与文字令牌、WCAG AA 达标的状态色 `--sk-red`／`--sk-amber`／`--sk-green`、系统 SF Pro 字体栈与等宽字体栈、400／600 字重、七档圆角、主缓动曲线、44px 触控最小尺寸与 980px 主容器宽度），并通过 `:root` 兼容层统一映射历史变量名，全站四路由及全部复用组件的局部样式一并接入该令牌层，零字面色残留。

## Implementation Decisions

- `web/main.ts` 按 `style.css` → `apple-system.css` → `evidence-room.css` → `evidence-room-workspaces.css` 顺序加载：`apple-system.css` 位于 `style.css` 之后，使其 `:root` 语义令牌与历史变量兼容层作为唯一真源直接覆写 `style.css` 的历史默认变量。
- `web/apple-system.css` 只保留实际使用的令牌、基础重置、键盘焦点环与 `prefers-reduced-motion` 保护，不保留零引用的冗余工具类或死变量。
- `web/evidence-room.css`、`web/evidence-room-workspaces.css` 以及全站全部 17 份带 `<style>` 的 Vue 页面与组件统一改用 `--sk-*` 语义变量，去除硬编码浅色背景与旧字体，保证浅／暗两套主题下对比度达标。
- 顶栏 `.room-header` 保持 `position: relative`：避免 sticky 与锚点 `scroll-margin-top` 以及移动端展开菜单高度冲突。
- 不引入字体文件、不联网取字体，只用系统字体栈；不新增任何依赖，不改动 12 个冻结运行文件。
- 视觉契约检查脚本 `scripts/verify-ui-theme.mjs` 纳入仓库跟踪：覆盖 4 路由 × 320／390／1440 × 浅／暗 24 组及 12 组展开面板，校验画布底色、SF Pro 字族、标题色、顶栏 `position: relative`、横向溢出、旧主题残留色块、逐文本节点对比度与 44px 触控高度，输出 36 屏与 `manifest.json` 到 `docs/evidence/apple-design-2026-12-06/current/`。

## Testing Decisions

- 离线门禁：`npm run lint`、`npm run typecheck`、`npm run build`、`npm test`、`npm run test:recording`、`npm run eval:samples`、`npm run eval:holdout -- --verify`、`npm run docs:check`、`npm run verify:materials`、`npm run verify:model-config` 全部通过。
- 视觉与对比度实测：`node scripts/verify-ui-theme.mjs --states` 与 `python -X utf8 scripts/verify-screenshots.py --dir docs/evidence/apple-design-2026-12-06/current` 均退出 0，36 屏、24 组路由主题与 12 组展开面板均为 0 失败、0 对比度失败、0 低于 44px 触控项、0 页面错误、0 次真实模型调用。
- 全量浏览器回归：`npm run test:e2e` 三视口全量通过。

## Out of Scope

- 不改任何业务行为、中文文案、ARIA 语义、数据流或服务端逻辑。
- 不新增依赖，不打包字体，不联网取字体。
- 不改动已冻结的 12 个评测运行文件与国赛既有 PDF／视频原件；是否重编国赛 PDF 与 PPT 另行确认。
- 不做真机 Safari／Firefox、读屏或真人读者研究；这些不属于本次范围，也不在验收里声称通过。
