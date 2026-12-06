# 01：四个真实路由接入视觉令牌

**What to build:** 把 `/`、`/audit`、`/source-audit`、`/settings` 四个路由的视觉迁到 `web/apple-system.css` 的令牌层，旧主题色由作用域选择器覆盖。

**Blocked by:** none

Status: completed

- [x] 新增 `web/apple-system.css`（281 行）：令牌层、16 档 `.sk-type-*`、`.sk-button`，浅／暗两套 `--sk-*`，并把旧变量（`--ink`／`--paper`／`--canvas`／`--teal`／`--pixel-blue` 等）重指向新令牌。
- [x] `web/main.ts` 加入 `import "./apple-system.css";`，且排在 `import "./style.css";` 之前。
- [x] 在 `web/evidence-room.css`、`web/evidence-room-workspaces.css`、`web/pages/AuditPage.vue` 的 scoped style 里用具体作用域选择器覆盖 `web/style.css` 的硬编码主题色。
- [x] `npm run typecheck` 退出 0。
- [x] `npm run build` 退出 0（Vite 7.3.6，87 modules）。
- [x] `npm run lint` 退出 0，0 处问题。
- [x] 24 组审计（4 路由 × 1440／390／320 × 浅／暗）水平溢出 0、对比度失败 0、小于 44px 触控控件 0、文字裁切 0、页面 JS 错误 0；报告 `.cache/ui-apple/final/report-apple-final.json`。
- [x] 真实交互验证：顶栏菜单展开（首页／审计工作台／来源核验／模型设置）；首页免 Key 样例跳 `/audit?sample=conflict&autocheck=1` 得到 40%／25%／相差 15 个百分点；`/source-audit?replay=product-live-2026-10-13` 回放显示证据关系图与 47 个可访问控件；`/settings` 表单可见且未写入配置或密钥。
- [x] 业务行为、中文文案、ARIA、数据流与服务端逻辑未改；未新增依赖；未联网取字体。
- [x] 验收后关闭 5173／3001 端口。

## Comments

**2026-12-06：**旧 `web/style.css` 加载晚于新令牌文件，所以覆盖必须写在 `evidence-room*.css` 的作用域选择器里，只改 `:root` 会被后加载的硬编码 hex 盖掉。顶栏曾试 sticky，因 `web/style.css:638` 的 `scroll-margin-top: 58px` 与移动端菜单 241px 高度冲突而回退为 `position: relative`。
