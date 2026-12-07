# Apple 规范符合性评审（2026-12-07）

## 页面与版本

- 仓库：`D:/tuzheng-main`，分支 `ui/apple-com-replica`
- 被评审路由：`/`、`/audit`、`/source-audit`、`/settings`
- 评审依据：`.scratch/apple-design-system/prompts/00-master-prompt.md` ～ `06-acceptance.md`
- 结论：**PASS WITH FOLLOWUPS** —— 首轮 5 个 blocker、次轮 7 项、第三轮键盘焦点可见性（P6，第一轮回归）全部修复并独立复验通过；剩余仅两项**主动搁置**的重构与已记录的 WCAG 内联例外

## 环境

- Windows + Node + Vite 7.3.6，web 5173 / api 3001 均已启动
- Playwright 1.63 + Edge headless；字体本机无 SF Pro 字形，测的是声明与回退链
- `config/vite.config.ts` 加了 `server.watch.ignored`（`**/.*.tmpdir/**`、`**/*.tmp`）：Windows 上编辑器原子替换写出的临时文件会让 chokidar 抛 `EBUSY` 并杀掉 dev server，属工具链修复，不属视觉改动

## 检查视口

1440×1000、390×844、320×844 × {浅色, 暗色} = 24 组；导航折叠另扫 320/390/640/641/833/1024/1440；触控与标题按 4 路由 × 明暗 × 1440/390/320 全量扫描。

## 首轮返修（已验收）

| 项 | 返修前 | 返修后 |
| --- | --- | --- |
| 字号 | 799 处字面量 / 50 个取值，运行时 18 种 | 字面量 0，全部走 `var(--sk-fs-N)`，运行时 7 种：12/14/17/21/28/34/56 |
| 字重 | 越界 116 处（700×70、500×20、800×15…） | 只剩 400 / 600 |
| 焦点环 | 32 处散在 15 个文件，3 套描边色 | 1 条令牌规则，实测全部 2px + 2px 偏移 |
| 字族 | 令牌栈缺中文回退 | 补齐 system-ui / PingFang SC / Microsoft YaHei，另立 `--sk-font-mono` |
| 浮层阴影 | `rgba(...) 3px 5px 30px`（顺序错） | `0 3px 30px 5px rgba(0,0,0,.22)` |
| 圆角 | 4px×59 等 111 处越界 | 只剩 5/12/18/28/40/980/50% |
| 死样式 | 1239 组（62%） | 交叉验证后删 113 个孤儿块，其余因源码出现而保留 |

## 第二轮返修（已验收）

| 项 | 返修前（首轮复验实测） | 返修后（本轮实测） |
| --- | --- | --- |
| P3 导航当前项 | 1px `rgb(210,210,215)` 描边，对背景 1.45:1（暗 1.62:1），且 `:last-child` 让第四项形态特殊 | `border: 0px none`；当前项 = 底色 `rgb(232,232,237)`（暗 `rgb(29,29,31)`）+ 字重 600 + 主文字色，文字对底色 **13.78:1 / 15.46:1**；`aria-current="page"` 保留 |
| P1 标题层级 | home H2 = 21/21/21/**28**；audit H3 18 > H2 17 | home H1 56 → H2 **21×4** → H3 **17×3**；audit H1 34 → H2 **21×4** → H3 17；source H1 34 → H2 21×4；settings H1 34 → H2 21×2 → H3 17×2；每页 1 个 H1，无倒挂 |
| P2 导航折叠点 | 760px 与 620px 两处折叠块并存 → 833 起才显示完整 | 两处都收敛到 **640**：320/390/640 折叠（0 链接 + 菜单按钮），641/833/1024/1440 完整 4 项；`nav` 高 **44px** |
| P5 虚线边框 | home 上传区 441×98、audit 空态 408×240 用 `1px dashed`，另有 18 处 | 全站 `border-style` 的 dashed/dotted **0 处**；投放区改 `1px solid var(--line-strong)` + `--sk-fill-2` 底色 |
| I5 触控 | 「语音输入配文」97.28×**43** | **97.3×44**；另修 `pixel-ruler-manual-toggle` 138×44、`audit-step-nav` 60×44；4 路由全量扫描所有控件 ≥44×44 |
| I7 零引用令牌 | 10 个（`--sk-size-*` 7 别名、`--sk-fs-44`、`--sk-r-media`、`--sk-r-round`） | 删 8 个（7 别名 + `--sk-fs-44`）；`--sk-r-media`(5 处)、`--sk-r-round`(9 处) 本就存活，保留；另将零引用的 `--sk-radius-0` 转正用于 3 处 |
| I8 死 fallback | 125 处 `var(--x, #hex)` 分布在 9 个组件 | **0 处**，12 个变量全部有定义，删后无一处掉色 |

### 附带修复

- `strong, b` 与 `optgroup, option` 的 UA 700 字重收进 600，字重面彻底只剩 400/600
- `--mono` 原本错指 `--sk-font-text`，改为 `--sk-font-mono`
- 令牌层字号阶注释由 16 档改为 15 档并说明理由：44px 只作触控区/图标容器（`--sk-touch`），从来不是文字档。这是对 01 号文件的一处**有意偏离**，理由记在 `web/apple-system.css` 原地注释里

## 第三轮返修（已验收）

第二轮复验时用真实 Tab 走查发现的最后一项，是**第一轮引入的回归**：首轮把 45 条焦点规则收敛成 1 条时，`HEAD` 上原有的 `.room-upload:focus-within` 一并被删，导致 4 个视觉隐藏的上传框（`0×0` + `clip-path: inset(50%)`）被 Tab 命中时，焦点环画在塌陷盒子上，屏幕没有任何反馈。

| 项 | 返修前 | 返修后 |
| --- | --- | --- |
| 上传框焦点可见性 | 24 次零面积停靠（3 个唯一元素：`#landing-source-upload`、`#chart-upload`、`#source-audit-upload`），自身 outline 有 2px 但父级无环 → 屏幕无反馈 | `label:has(input:focus-visible)` 接管：环落在可见 label 上 441×98 / 134×47 / 111×47，`2px solid var(--sk-focus)` offset 2px，贴 28px / 980px 圆角不裁切 |

实现只动一个文件的一处：[web/evidence-room.css](web/evidence-room.css#L46-L51)。用 `:has(input:focus-visible)` 而非 `:focus-within`——后者在鼠标点击 label 转发焦点时也会亮，是噪声。选择器按各自类名收窄（`.room-upload` / `label.room-button` / `label.upload-button`），不波及同页其他 label（`/audit` 的 `label.cross-picker.cross-upload` 未被波及）。

**顺带订正两处上游描述**：

- `/audit` 那个 0 宽 `select` 在宽屏不可达——父 `label.audit-mobile-step-picker` 是 `display:none`，`select.focus()` 无效；移动断点下它是 112×44 的正常控件。不是缺陷。
- 第三轮不涉及 `.vue`：17 个改过的 `.vue` 仍与第二轮同一份，模板/脚本零改动。

## 复验证据（root 独立执行，未采信子代理自述）

1. **作用域**：17 个被改的 `.vue` 剥掉 `<style>` 后与 `git show HEAD:` 逐字符比对 → **违规 0**，模板/脚本零改动
2. **静态字面量**：29 个 `web/**/*.{css,vue}` 的 style 块内 `font-size:` / `font-weight:` / `border-radius:` 数值字面量 **0**、`var(--x, #hex|rgb()) ` **0**、`dashed|dotted` **0**
3. **导航**：明暗 × 7 档视口实测折叠点与当前项（见上表），`navH = 44`
4. **标题层级**：四路由 `h1/h2/h3` computed 字号打印（见上表）
5. **触控**：4 路由 × 明暗 × 3 视口，含加载样例后的交互态，`button/input/select/summary/[role=button]/块级 a` 全部 ≥44×44；残余 3 处为段落内联链接
6. **对比度**：文本节点失败 **0**、控件边框对比 <3:1 命中 **0**（首轮那条 1.45:1 的导航描边已随描边一起消失）
7. **焦点**：152 个真实 Tab 停靠点全部 `solid 2px rgb(0,113,227) offset 2px`（暗 `rgb(41,151,255)`）；「无焦点环」清单为空。2 处带 `box-shadow` 的是 `.sample-button.active` 的选中态内描边，非焦点样式
8. **暗色**：四路由（审计页先加载样例）「背景亮度 >0.72 且面积 >80×40」命中 **0**
9. **动效**：模拟 `prefers-reduced-motion: reduce` 后 `transitionDuration` 降到 `1e-05s`
10. **零尺寸焦点面**：4 个视觉隐藏的 `input[type=file]` 会被 Tab 命中但屏幕无反馈 → **第三轮已把环搬到可见 label**，复测 3/3 全部有环
11. **门禁**：`npm run lint` 0 问题、`typecheck` exit 0、`build` ✓ 1.36s、`verify:ui` `screens 12 / failedScreens 0 / pageErrors [] / unexpectedPosts 0`

### 404 溯源

56 组探针里恒定的 14 条 `404 (Not Found)` 不是 JS 异常：来源是 `web/demo-health.ts:49` 的 `fetchImpl("/api/health")` 探活，`web/demo-health.ts:4` 注释写明本地开发未挂该接口时静默返回 null。改前基线同样 14 条，非回归。

## 一处自我更正（首轮）

初审判定的 blocker「第三套调色板导致暗色破裂」**已撤回**。12 个面板的硬编码色全部写在 `var(--x, #hex)` 的 fallback 位，而变量始终有定义（`--paper` 解析为 `--sk-bg`），fallback 从不生效。实测暗色下面板背景为 `rgb(0,0,0)`、前景 `rgb(245,245,247)`。该项降级为维护债（I8），本轮已把 fallback 全部删掉。

**方法论教训**：静态字面量计数不能推断运行时暗色表现，必须实测。

## 主动搁置（不是遗漏）

| 项 | 规模 | 理由 |
| --- | --- | --- |
| I2 断点归一 | 19 种取值 / 47 处，规范 7 档 | 纯映射重写，无用户可见收益；回归面覆盖全部布局。若个别断点导致错版再单修 |
| I4 间距归一 | 1609 个 px 值 / 60 种取值 | 同上。间距阶的价值在于新增代码不再引入第 61 个值，已交付页面无需返工 |

## 已记录的内联例外

3 处段落内联链接小于 44×44：「查看范围 ↗」（`web/pages/LandingPage.vue:154`，内联 427×39）、面包屑「开始」（`web/pages/SourceAuditPage.vue:1178` 24×14、`web/pages/SettingsPage.vue:270` 24×25）。它们嵌在正文行内，抬到 44 会撑破段落行距；按 WCAG 2.5.8「内联文本」例外处理，不计入控件门槛。

## 未测

五态（空/载入/错误/禁用/成功）未逐条截图；1920 视口未做完整 12 项；真实模型调用链路未跑（本环境未配置密钥，图内检查走确定性规则）；12 个交互面板在四路由默认态不渲染，仅审计页加载样例后的面板被覆盖。

## 结论

**PASS WITH FOLLOWUPS**：blocker 清零；两轮功能返修（B1–B5、I1、I3、I6）与三轮 polish（P1/P2/P3/P5 + I5/I7/I8，第三轮补回第一轮弄丢的键盘焦点可见性）全部落地并独立复验通过。剩余两条为主动搁置的重构（I2/I4）与已记录的内联例外，均不阻塞交付；UX 层面的信息架构问题不在本包覆盖范围内，另行处理。
