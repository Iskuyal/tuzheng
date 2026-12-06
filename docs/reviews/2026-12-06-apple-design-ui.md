# 12月6日 Apple 视觉系统全站接入

2026-12-06，分支 `ui/apple-com-replica`，基线 main `b2b6de3`。改动尚未提交、尚未推送。本轮只动视觉层：`/`、`/audit`、`/source-audit`、`/settings` 四个真实路由改用同一套 Apple 视觉令牌；业务行为、中文文案、ARIA、数据流与服务端逻辑一律未改，未新增依赖，未联网取字体。

## 版本与实际发现

设计基准是本机 `D:\Z. Leon\Documents\apple-design-system.md`，来自 675 页 computed style 实测：16 档字号 96／80／72／64／56／48／44／40／34／32／28／24／21／17／14／12；≥21px 用 SF Pro Display、<21px 用 SF Pro Text，34px 标题作为特例仍用 Text；字重只有 400／600；圆角取 5／12／18／28／40／980／50%；主曲线 `cubic-bezier(.4,0,.6,1)`、辅曲线 `cubic-bezier(.28,.11,.32,1)`，时长 .02／.1／.24／.32／.344s；毛玻璃只有 `blur(20px)`、`saturate(1.8) blur(20px)`、`blur(7px)` 三种；44px 顶栏、12px 槽距、980px 主容器。

实际改动为 4 改 1 新：

- 新增 `web/apple-system.css`（281 行）：令牌层 + 16 档 `.sk-type-*` + `.sk-button`，浅色与暗色两套 `--sk-*` 变量；兼容层把旧变量（`--ink`／`--paper`／`--canvas`／`--teal`／`--pixel-blue` 等）重指向新令牌，因此页面无需逐个改类名。
- `web/main.ts`：+1 行 `import "./apple-system.css";`，位置必须在 `import "./style.css";` 之前，否则新令牌被旧样式覆盖。
- `web/evidence-room.css`、`web/evidence-room-workspaces.css`、`web/pages/AuditPage.vue`（仅 scoped style）：`web/style.css` 里写死的旧主题色（硬编码 hex）需要逐个盖掉，所以覆盖写在具体作用域选择器里，而不是只改 `:root`。

顶栏曾试 `position: sticky`，与 `web/style.css:638` 的 `scroll-margin-top: 58px` 以及移动端菜单展开后的 241px 高度冲突，锚点跳转会被遮挡，最终回退为 `position: relative`。

## 今天实际通过的检查

| 项 | 实测结果 |
| --- | --- |
| 类型检查 | `npm run typecheck` 退出 0 |
| 生产构建 | `npm run build` 退出 0，Vite 7.3.6，87 modules |
| 风格门禁 | `npm run lint` 退出 0，0 处问题 |
| 四路由 × 三视口 × 两主题 | 24 组（4 路由 × 1440／390／320 × 浅色／暗色）：水平溢出 0、对比度失败 0、小于 44px 的触控控件 0、文字裁切 0、页面 JS 错误 0；脚本 `.cache/ui-tools/audit.mjs`，报告 `.cache/ui-apple/final/report-apple-final.json`，截图同目录 |
| 真实交互（首页） | 顶栏菜单实际展开，含首页／审计工作台／来源核验／模型设置；免 Key 样例卡跳到 `/audit?sample=conflict&autocheck=1`，结果标题 40%、图内计算 25%、相差 15 个百分点 |
| 真实交互（来源核验） | `/source-audit?replay=product-live-2026-10-13` 回放显示证据关系图／引用／结论／来源资料，47 个可访问控件 |
| 真实交互（模型设置） | `/settings` 的协议、预设、地址、模型、密钥输入均可见；未写入任何配置或密钥 |
| 端口 | 5173／3001 验收后均已关闭 |

本轮另把此前被误改的 `docs/evidence/evidence-room-full-2026-10-18/current/` 历史截图与 manifest 恢复原状，该目录现无改动。

## 结论与剩余事项

四个路由在三种视口、两套主题下都没有溢出、对比度失败、过小触控目标、文字裁切或页面报错；菜单、样例审计、来源核验回放和设置页的真实交互也都跑通了。改动已提交到分支 `ui/apple-com-replica`，未推送；是否合入主分支与部署由负责人决定。

剩余事项按优先级：提交前需确认 SF Pro 在本机的可用性（当前渲染回落到 Microsoft YaHei，字形差异未验证）；对比度的推算方式见下方限制，需要像素级结论时另做采样；真机 Safari／Firefox、读屏与真人读者研究都还没做。

## 限制

1. 本机没有 SF Pro，CDP 实测实际渲染回落到 Microsoft YaHei。「≥21px 用 Display、<21px 用 Text」只验证到 computed `font-family` 的声明值与类映射正确，字形差异未验。
2. 对比度按祖先背景色程序化推算，不是像素采样；顶栏 0.8 半透明底按最近的不透明祖先取值，属于近似。
3. 页面实际只出现 12／14／17／21／24／40／56 七档，其余 9 档是通过插入探针读 computed style 验证「类定义正确」，不等于本页真的用到。
4. 全程 0 次真实模型调用；未做真机 Safari／Firefox、未做读屏、未做真人读者研究，这些都不能写成通过。
5. 审计脚本的结论只覆盖它实际遍历的路由与状态；未在 CI 复跑，也不是无障碍合规认证。
6. 界面契约检查脚本 `npm run verify:ui`（`scripts/verify-ui-theme.mjs`）原断言旧主题（暖纸色画布、Noto Serif 标题、靛蓝主标题），默认输出也指向历史证据 `docs/evidence/evidence-room-full-2026-10-18/current`；本轮已改为断言 Apple 令牌（画布浅色底取 `--sk-bg` #ffffff 或 `--sk-bg-alt` #fafafc——四路由的最近不透明祖先是 `.app-shell` 的 #fafafc，故两者都算通过；标题须在 SF Pro 字族内、不追究 34px 特例走 Display 还是 Text；正文色 #1d1d1f；无横向溢出；main 内无旧主题色块），默认输出迁到 `docs/evidence/apple-design-2026-12-06/current`，实测 36 屏 0 失败、0 页面报错、0 次意外写入。`docs/evidence/national-finals-2026/03-materials/screenshots-current` 下的 36 张国赛截图仍是改造前界面的历史材料，未重新生成，不得当作新主题证据。

7. 本轮浏览器验收时另发现一处旧主题残留：`web/style.css:761` 的 `.source-caption-field` 在暗色下文字落在纯黑上是 2.39:1，低于正文 4.5:1。上面第 2 条的推算方式漏掉它，是因为该色写在外层 label 上、内部 `<span>`／`<textarea>` 又被单独覆盖，按“最近不透明祖先背景”取样时不构成一个被检查的文字节点。改用逐文字节点扫描（`.cache/ui-tools/contrast-all.mjs`）后，四个路由 × 浅／暗共 8 组对比度失败数归零，暗色最低 4.99:1；修复见 `web/evidence-room.css`、`web/evidence-room-workspaces.css` 末尾的令牌覆盖。
