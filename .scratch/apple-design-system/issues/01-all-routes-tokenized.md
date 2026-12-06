# 01：四个真实路由与全站组件接入 Apple 视觉令牌

**What to build:** 将 `/`、`/audit`、`/source-audit`、`/settings` 四个路由以及主线全部复用组件的样式统一迁到 `web/apple-system.css` 令牌层，修正 CSS 层叠顺序、顶栏定位与暗色模式对比度，并将浅／暗色逐节点核验纳入仓库跟踪脚本 `scripts/verify-ui-theme.mjs`。

**Blocked by:** none

Status: completed

- [x] 变基到主线 `0fe2c37`，解决 `docs/PHASES.md` 与 `web/pages/AuditPage.vue` 冲突。
- [x] 调整 `web/main.ts` 导入顺序为 `style.css` → `apple-system.css` → `evidence-room.css` → `evidence-room-workspaces.css`，统一 `:root` 兼容层唯一真源并清理 `apple-system.css` 零引用类与死变量。
- [x] 将 `.room-header` 改为 `position: relative`，清理 `evidence-room.css` 与 `evidence-room-workspaces.css` 的重复规则与字面色。
- [x] 将全站 17 份含局部样式或内联色的 Vue 组件与页面（含主线新增的 10 个组件及 4 个既有组件）统一迁至 `--sk-*` 令牌，消除暗色白字白底与旧字体残留。
- [x] 升级 `scripts/verify-ui-theme.mjs` 纳入浅／暗 24 组路由审计与 12 组展开面板逐节点对比度、触控高度与顶栏定位检查；36 屏、24 组与 12 组均 0 失败，36 张截图结构自检通过。
- [x] 同步 `PLAN.md`、`docs/STRUCTURE.md`、`docs/evidence/README.md`、`docs/PHASES.md` 与 `docs/reviews/2026-12-06-apple-design-ui.md`，清理外部本机路径与 `.cache/` 引用。
- [x] 离线门禁与全量三视口 `npm run test:e2e` 通过，12 个冻结文件 0 改动，0 次真实模型调用。

## Comments

**2026-12-06（合流审查后修复）：**原分支基于旧基线 `b2b6de3`，存在两处合并冲突、CSS 导入顺序写反、`.room-header` 仍为 `sticky`、`manifest.json` 指纹失步以及主线新增 10 余个组件与 4 个既有组件在暗色下不可读等问题。本轮已在本地 `ui/apple-com-replica` 变基至 `0fe2c37` 并逐项修复；首次运行逐节点对比度实测还发现暗色次级文字 `#86868b` 在状态底色上为 4.42–4.45:1、`style.css:731` 的 `.axis-input span` 残留 `#435d68` 以及三处 `<summary>` 高度低于 44px，均已收口后复测归零（浅色最低 4.63:1、暗色最低 5.16:1）。
