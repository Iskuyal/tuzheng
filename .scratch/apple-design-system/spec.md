# Apple 视觉系统接入规格

Status: completed

## Problem Statement

页面此前用的是自带主题：字号、圆角、动效曲线和颜色都由 `web/style.css` 各自写死，各页面之间不统一，也不对齐任何可核查的视觉基准。四个真实路由（`/`、`/audit`、`/source-audit`、`/settings`）看到的按钮、标题层级和表面材质彼此不一致。

## Solution

以 `D:\Z. Leon\Documents\apple-design-system.md`（675 页 computed style 实测）为唯一基准，抽出一层视觉令牌并全站接入：16 档字号、两档字重（400／600）、七档圆角、两条贝塞尔曲线与五档时长、三种毛玻璃，以及 44px 顶栏、12px 槽距、980px 主容器。令牌落在新的 `web/apple-system.css`，旧变量通过兼容层重指向新令牌，页面类名尽量不动。

## Implementation Decisions

- `web/apple-system.css` 只有令牌层、16 档 `.sk-type-*` 和 `.sk-button`，不写具体页面的布局与文案。
- `web/main.ts` 的 `import "./apple-system.css";` 必须排在 `import "./style.css";` 之前；旧样式表加载更晚，顺序反了会把新令牌盖回去。
- `web/style.css` 里存在硬编码十六进制主题色，`:root` 级覆盖赢不了这些具体规则，因此按页面把覆盖写进 `web/evidence-room.css`、`web/evidence-room-workspaces.css` 和 `web/pages/AuditPage.vue` 的 scoped style，用同等或更高优先级的作用域选择器逐条盖掉。
- 不引入字体文件、不联网取字体，只用系统字体栈；不新增任何依赖。
- 顶栏保持 `position: relative`：sticky 会与 `web/style.css:638` 的 `scroll-margin-top: 58px` 以及移动端菜单 241px 的展开高度冲突。

## Testing Decisions

- 结构门禁：`npm run typecheck`、`npm run build`、`npm run lint` 三项都必须退出 0。
- 视觉审计：4 路由 × 1440／390／320 三视口 × 浅／暗两主题共 24 组，逐组断言水平溢出、对比度、小于 44px 的触控控件、文字裁切和页面 JS 错误，全部为 0。
- 真实交互：顶栏菜单展开、首页免 Key 样例跳转、来源核验回放、设置页表单可见性，都要在浏览器里实际点一遍。
- 不新增业务断言：本轮不改交互语义，原有测试与文案不动。

## Out of Scope

- 不改任何业务行为、中文文案、ARIA 属性、数据流或服务端逻辑。
- 不新增依赖，不打包字体，不联网取字体。
- 不做响应式断点重构，不改路由结构。
- 不做真机 Safari／Firefox、读屏或真人读者研究；这些不属于本次范围，也不在验收里声称通过。
