# 03 材料冻结核对（国赛）

核对时间：2026-11-28（Asia/Shanghai）
执行者：lead（root 代理）；当前主题截图由 fixer 专家生成，赛事报告更新由 designer 专家执行；本轮 PDF 重建与页数核对由 fixer 专家（agent-2）执行

## 本轮真实执行

| 命令 | 结果 |
| --- | --- |
| `npm run verify:materials` | 通过。已核对 **157 项**当前交付材料；正式视频 **398.233 秒**、至少 1080p、**1 条音轨**，字节与归档指纹一致；**0 次模型请求** |
| `npm run docs:check` | 通过。**197 份文档、1004 条本地链接、0 缺失**（不检查网络与锚点；含本轮截图目录、04 文档与 PDF 重建记录） |
| `git rev-parse HEAD` | `44811427b0f51b7812fe7530efcbe80958f92d22`（main） |
| `git status --porcelain` | 2 项修改（本 README、提交材料 README）+ 1 个未跟踪截图目录；材料尚未与提交 SHA 对齐 |

> 上表两项校验在全部证据写入后复跑（2026-11-28 02:43:40–02:43:42，退出码均为 0），表中数字即复跑实测值；原始 stdout 见 [pdf-rebuild-2026-11-28.json](pdf-rebuild-2026-11-28.json) 的 finalVerification。

清单与哈希：[manifest.json](manifest.json)（9 个交付文件，逐个记录字节数与 SHA-256）。

## 冻结快照

| 文件 | 字节 | SHA-256（前 16 位） |
| --- | --- | --- |
| tuzheng-project-introduction.pdf | 1047105 | `85e0e6536c0e77de` |
| technical-report.html | 80309 | `a74e54c23e6153e5` |
| competition-report.html | 52595 | `2c1b91fb47b0c32c` |
| web-match-technical-report.pdf | 1651674 | `725bd669f2547180` |
| web-match-competition-report.pdf | 1680781 | `22c6f17a61a507c6` |
| tuzheng-project-manual.pdf | 775514 | `0d013daf91b8977d` |
| tuzheng-formal-demo-silent-v2.mp4 | 40843731 | `80c4545087a930e3` |
| materials.json | 9480 | `961c56c839378c5d` |
| README.md | 10612 | `c52eb95bd9ce1627` |

> 各行按 2026-11-28 21:53 最后一次重建后的实测值更新（技术报告条数更正、单测计数 488→490→499）；`README.md` 一行取同目录 `manifest.json` 的当次记录值，与 `stat` + `sha256sum` 实测一致。该文件随本轮修订反复变化，每次改动后都要重算这一行。

## PDF 重建与页数核对（2026-11-28）

| 命令 | 退出码 | 关键输出 |
| --- | --- | --- |
| `node docs/submission/build-report.mjs --competition`（第 1 次） | 1 | `18 节排成 19 页，请修复分页，保留已有文件。`（旧 PDF 未被改写） |
| `node docs/submission/build-report.mjs --competition`（修复分页后） | 0 | `页数：18 / 上限 30` / `已写入 docs/submission/web-match-competition-report.pdf` |
| `node docs/submission/build-report.mjs` | 0 | `页数：25 / 上限 30` / `已写入 docs/submission/web-match-technical-report.pdf` |
| `node docs/submission/build-report.mjs --competition --check` | 0 | `现有 PDF：docs/submission/web-match-competition-report.pdf；页数：18 / 上限 30` |

| 文件 | 页数 | 字节 | SHA-256（前 16 位） | 构建时间（Asia/Shanghai） |
| --- | --- | --- | --- | --- |
| web-match-competition-report.pdf | 18 | 1680781 | `22c6f17a61a507c6` | 2026-11-28 21:53（单测计数 490→499 后重出；20:54 那次 1680787 / `7cab2b2d…` 已作废） |
| web-match-technical-report.pdf | 25 | 1651674 | `725bd669f2547180` | 2026-11-28 20:20（第 220 行三条改五条后重出） |

第二轮重建（同日 03:32）：`docs/submission/assets/source-trace.png` 由 925×506 换成新界面截图 **1850×1614 / 283170 字节 / `a95136c8…`**，图注补充「类别（检索／计算／请求确认／汇总）与状态（已执行／未执行／失败）」；因新图更高，受限工具循环一节在 A4 打印宽度下超出 6px（实测 `section.sheet` 高度 1007 / 可用 1002），加 `figure img[src$="source-trace.png"]{max-height:78mm}` 后该节回到 997px，`build-report.mjs --competition` 退出码 0、18 节 18 页。首次尝试仅改图注未压图，脚本以退出码 1 报 `18 节排成 19 页` 并保留旧 PDF。

完整命令、原始输出与逐页 kicker：[pdf-rebuild-2026-11-28.json](pdf-rebuild-2026-11-28.json)。

首次重建失败的原因与修法（改动都在 `docs/submission/competition-report.html`，没有改赛事主张与结论）：

- 检索一节新增段落级混合检索说明后正文多一行，`source-library.png` 的 `max-height:74mm` 让 18 节排成 19 页；按既有「按高度约束」写法压到 70mm（注释记了日期）。70 / 68 / 66 / 64mm 四个候选都是 18 页且末行留在第 8 页，取改动最小的 70mm。
- 目录 11 项页码与评分维度表的页引用原按 19 页手工推算，整体偏 1 页；`pypdf` 逐页核对后改为实测页码，正文「第18页 / 第9页」改为「第17页 / 第8页」（结果分享 17、混合检索 8）。

逐页 kicker（`pypdf` 抽取）：`3` 项目概述、`4` 需求分析、`5` 系统架构、`6` 选型与读取、`7` 受限工具循环、`8` 检索与引用、`9` CPI 案例、`10` 必要补证、`11` 官方修订、`12` 前端工程、`13` 评测设计、`14` 评测结果、`15` 测试运行、`16` 创新、`17` 结果分享、`18` 附录；目录 11 项与之一一对应。

## 验收项对照（只勾有实测证据的）

- [x] materials.json 更新后，`verify:materials` 与 `docs:check` 通过。
- [x] 视频时长、分辨率、音轨有检查记录（398.233 秒 / ≥1080p / 1 条音轨），由 `verify:materials` 实测。
- [x] 生成交付文件字节数与 SHA-256 清单（本目录 manifest.json）。
- [x] 介绍、报告、README、截图、视频与源码指向**同一提交 SHA**：冻结当时（HEAD `4481142`）不成立；2026-11-28 后材料与代码已全部提交推送，`git diff --stat origin/main HEAD` 为空、九项交付文件按 manifest 复算 `checked 9 bad 0`，见下文「提交后复核」。
- [x] 技术报告不超过 30 页：`pypdf` 实测赛事报告 **18 页**、开发技术报告 **25 页**，均未超过脚本上限 30 页。
- [ ] 视频为普通话讲解的新版录制：现有正式视频为**静音版**，讲解音轨与内容未在本轮重新录制，属人工待办。
- [ ] 截图全部来自当前候选且逐张目视确认：本轮已按当前主题生成 36 张（见下节），逐张目视确认仍待人工完成。
- [x] PDF 重建脚本：赛事报告 `node docs/submission/build-report.mjs --competition` 退出码 0（18 页）；开发技术报告 `node docs/submission/build-report.mjs` 退出码 0（25 页）；首次运行以退出码 1 拒绝写入（18 节排成 19 页），修复分页后通过，`--check` 退出码 0。
- [ ] 网盘链接、公开视频播放页、UID、手机号、真实回执：仍为人工待办，未填写示例值。

## 边界

- 本轮重新生成了当前主题截图，并按当前候选代码重建两份 PDF（赛事报告 18 页、开发技术报告 25 页）；没有重录视频、没有上传、没有真实模型请求。
- `verify:materials` 通过只证明材料内部一致（时长/分辨率/音轨/归档指纹），不证明赛事已提交，也不证明真人读者验收。
- 工作区未提交期间，任何「与提交 SHA 一致」的说法都不成立。

## 专家派发记录

本轮专家派发：fixer 已成功生成 36 张当前主题截图；designer 正在更新赛事报告；另一次 explorer 因系统提前停止，无产出。03 的核对、清单与文档收口仍由 root 完成。

## 当前主题截图（2026-11-28）

| 项 | 值 |
| --- | --- |
| 命令 | `node scripts/verify-ui-theme.mjs --output=docs/evidence/national-finals-2026/03-materials/screenshots-current --states` |
| 前置 | 本机 `npm run dev`（API 3001、网页 5173），`UI_BASE_URL` 使用默认 `http://127.0.0.1:5173`，未覆盖 |
| 输出目录 | [screenshots-current/](screenshots-current/)，清单 [manifest.json](screenshots-current/manifest.json) |
| 截图数量 | **36 张 PNG**（4 条路由 × 3 档视口 = 12 张默认态，另 8 种状态 × 3 档 = 24 张） |
| 视口 | **320 / 390 / 1440 px** 宽（320、390 高 844；1440 高 1000） |
| 版本哈希 | `d33ce9fd89b493cea7f042fcc943702e03ad52702546d2203303b45c41925ff7`（manifest `version`，由 76 个 `web/` 源文件与脚本自身的 SHA-256 汇总；轨迹面板改版后重拍，旧值 `f1cae86a…`） |
| failedScreens | **0**（无横向溢出、无旧主题背景残留） |
| pageErrors / unexpectedPosts | **0 / 0** |
| 真实模型请求 | **0**（`realModelRequests: 0`；测试连接 6 次全部由页面路由替身应答，未触达模型） |

覆盖：`/`、`/audit`、`/source-audit`、`/settings` 四条路由的默认态，以及 `multi-result`、`image-viewer`、`axis`、`cross-result`、`readonly-fixture`、`connection-success-fixture`、`connection-error-fixture`、`clear-pending-fixture` 八种状态。

**截图口径**：36 张里有 **27 张是整页长图**，**9 张是元素截图**，文件名后缀的 `-320`／`-390`／`-1440` 是**截图时的视口宽度档位**，不是图片的像素宽。

- 27 张整页长图走 `page.screenshot({ fullPage: true })`（`scripts/verify-ui-theme.mjs:34`）：图片**宽 = 视口宽**（320／390／1440），**高 = 整文档高**，例如 `home-320.png` 为 **320×2436**、`audit-320.png` 为 **320×3025**。它们的高度由页面内容决定，不构成「一屏」的尺寸。
- 9 张元素截图走 `page.locator(clip).screenshot()`（`scripts/verify-ui-theme.mjs:33`）：`image-viewer`、`axis`、`cross-result` 三个状态各三档，图片宽高由被截元素决定，与文件名后缀的数字不相等——`image-viewer`（`dialog[open]`）**304×474／374×544／1080×820**，`axis`（`.axis-section`）**238×863／308×768／560×506**，`cross-result`（`.cross-section`）**238×1544／308×1378／560×1047**。
- [manifest.json](screenshots-current/manifest.json) 每条记录的 `width` 字段记的是**视口宽**，不是图片像素宽；区分口径的是 `clip` 字段——元素截图记元素选择器（`dialog[open]`、`.axis-section`、`.cross-section`），整页截图记 `null`。只看 `width` 会把元素截图误判成视口尺寸。

**这些是当前主题的真实页面截图，但设置与 API 是替身**：画布为暖纸色、主标题为 Noto Serif SC + 靛蓝，均由脚本逐屏断言；`/api/settings` 返回假配置（含 `readonly-fixture` 的 env 只读态），`/api/settings/test-connection` 由假成功/假失败响应满足，非 GET 的 `/api` 请求一律拦截并计数（本轮 0）。因此这组图只证明当前主题的渲染与排版，不证明真实模型链路可用。

**这组截图不证明 04 段落块 UI**：`shared/samples.ts` 的样例不含 `paragraph` 字段（`grep -c paragraph shared/samples.ts` 为 0），`/audit` 页面不会出现段落块。04 段落 UI 的覆盖来自 e2e 的 45 项断言（15 用例 × 3 视口），不是本目录的截图。

## 2026-11-28 04:35 提交后复核

上文「本轮真实执行」表记录的是冻结当时的工作区状态（HEAD `4481142`，材料未提交）。此后材料与代码已全部提交并推送，本节记录提交后的复核值。

| 项 | 提交后实测 |
| --- | --- |
| 提交链 | `26b5be6` 轨迹面板 → `6d7afb7` 材料冻结 → `8728cbb` 按基线重出 PDF → `fdea5ad` 答辩四件套与读者材料 → `3be404f` → `038d3b4` → `16f2b9d` → `76e2311` → `2b3d7f7` → `1958d34`，均已推送 `origin/main` |
| `git diff --stat origin/main HEAD` | 空（本地与远端同点） |
| 九项交付文件复算 | `node crypto` 按 manifest 逐项复算，**checked 9 bad 0** |
| 两份 PDF | 赛事报告 **18 页 / 1680781 字节 / `22c6f17a…`**（2026-11-28 21:53 单测计数 490→499 后重出；此前 1680787 / `7cab2b2d…` 与 1680790 / `b9eff99c…` 均已作废）；开发技术报告 **25 页 / 1651674 字节 / `725bd669…`**（2026-11-28 20:20 第 220 行三条改五条后重出；此前 1651675 / `90810f1c…` 已作废）；`build-report.mjs --check` 两份 exit 0 |
| `npm run docs:check` | 213 份文档、1119 条本地链接、0 缺失（文档数与链接数随并行新增继续变化，以提交前最后一次输出为准） |
| `npm run verify:materials` | 157 项通过、0 次模型请求 |

`docs/submission/README.md` 在 `16f2b9d` 更正候选（改 `038d3b4`）、门禁数字（全量 e2e 174 通过 3 跳过、208 文档 1095 链接）、技术报告行（改本轮实测字节与哈希）与仓库可见性口径（实测 **PRIVATE**）后，其字节从 10097 变为 10385、SHA-256 从 `128a7273…` 变为 `293f5eb4…`（**这两个是 16f2b9d 那一轮的中间值，已被后续重算取代**）；该文件此后又因改名候选句、同步技术报告哈希与单测计数多次重算，**当前以同目录 `manifest.json` 的 10612 字节 / `c52eb95b…` 为准**，manifest 与上传清单已同步该值。该文件每次改动都要重算这一行。

仓库可见性：2026-11-28 实测 `gh repo view Iskuyal/tuzheng --json isPrivate` 返回 `true`。2026-10-23 的匿名访问证据对应旧远端 `4d37f74`，对当前状态不成立；是否重新公开待负责人决定，本目录不作推定。

## 截图结构检查（2026-11-28）

本目录的截图在本轮只做了**结构化与像素统计**核对，没有做目视复核：当前会话的读图工具不支持图像输入，四次尝试均失败，存证见 [screenshot-review-unavailable-2026-11-28.md](screenshot-review-unavailable-2026-11-28.md)。下列数据是对「能不能用机器便宜地排除空白页与尺寸错位」的回答，不构成「图对」的结论。

| 项 | 值 |
| --- | --- |
| 命令 | `python -X utf8 scripts/verify-screenshots.py`（等价 npm 入口 `npm run verify:screens`） |
| 脚本 | [scripts/verify-screenshots.py](../../../../scripts/verify-screenshots.py)，只用标准库与 Pillow，不联网、不调模型 |
| 输入 | [screenshots-current/](screenshots-current/) 的 36 张 PNG 与其 [manifest.json](screenshots-current/manifest.json) |
| 输出 | [screenshot-structure-2026-11-28.json](screenshot-structure-2026-11-28.json)（`--output=<path>` 可改） |
| 结果 | checked **36**、suspicious **0**、dimensionMismatch **0**、sha256Mismatch **0**、missing **0**、undecodable **0**，退出码 **0** |
| 退出码 | 0 全部通过或无可疑；1 有尺寸/哈希不一致或可疑空白页；2 环境缺 Pillow 或文件缺失 |

判据是保守的两条，满足任一即记可疑空白页：`distinctColors <= 2`，或接近纯白像素（r、g、b 均 ≥ 250）占比 `>= 0.995`。本轮 36 张的去重颜色数为 4091–18122，接近纯白占比 0.0000–0.2976，离两条阈值都很远，因此没有可疑项。

**它证明什么**：36 个文件都存在且 PNG 能完整解码；像素宽高与清单口径自洽（27 张整页图宽恰为 320／390／1440，9 张元素图宽不超过对应视口宽且清单 `clip` 非空）；36 张的 SHA-256 与清单逐条一致；没有可量化的空白页。

**它不证明什么**：版式、对齐、间距是否正确；文案、数字、状态名是否正确；有无错别字、有无文字被截断或遮挡；颜色对比度是否可读；截图内容是否与其声称的状态相符。这些仍然要人看，机器统计代替不了。

人工复核的优先队列（按非背景像素占比排序，低的一头最可能是「图太空」，高的一头最可能是「图太挤」）一并写进了 JSON 的 `lowestInk` 与 `highestInk`：最低 5 张是 `audit-axis-1440.png`(0.1485)、`audit-axis-390.png`(0.1748)、`audit-axis-320.png`(0.1926)、`audit-cross-result-320.png`(0.3085)、`audit-cross-result-390.png`(0.3350)，最高 5 张是 `audit-image-viewer-390.png`(0.7456)、`audit-image-viewer-320.png`(0.7456)、`audit-image-viewer-1440.png`(0.6990)、`settings-connection-success-fixture-1440.png`(0.6288)、`settings-readonly-fixture-1440.png`(0.6277)。这是复核顺序建议，不是判定。

复现口径：脚本对清单 `records` 逐条比对，不新增也不跳过记录；`records` 无 `height` 字段（已实测），所以宽度按 `clip` 口径比对，高度只对整页图做「不低于视口高」的下限检查。`--dir` 指向别处时默认输出到该目录下的 `screenshot-structure.json`，不会覆盖本目录的正式证据文件。

## 2026-12-08 第三轮重建（失败态工具轨迹 + 暗色档对比度返修）

本轮起因是任务 05 的遗留项「失败响应不携带工具轨迹」：流式失败响应现在回传失败前已发生的调用明细（含「中断」态），页面三档呈现；同时修掉暗色档 10 组历史变量残留导致的对比度不足（最低 1.03:1）。

| 命令 | 退出码 | 关键输出 |
| --- | --- | --- |
| `npm run build` | 0 | `✓ built in 1.38s`（`SourceAuditPage-FU-L8LiD.js` 151.55 kB） |
| `$env:UI_BASE_URL='http://127.0.0.1:4173'; node scripts/verify-ui-theme.mjs --output=docs/evidence/national-finals-2026/03-materials/screenshots-current --states` | 0 | `screens: 36, failedScreens: 0`；`themeAuditSummary: {groups: 24, failedGroups: 0, minLightContrast: 4.69, minDarkContrast: 5.89, totalContrastFailures: 0, totalTouchViolations: 0}`；`panelAuditSummary: {panels: 12, failedPanels: 0}`；`pageErrors: []`、`unexpectedPosts: 0` |
| `python -X utf8 scripts/verify-screenshots.py --output=docs/evidence/national-finals-2026/03-materials/screenshot-structure-2026-12-08.json` | 0 | checked **36**、suspicious **0**、dimensionMismatch **0**、sha256Mismatch **0**、missing **0**、undecodable **0** |
| `node docs/submission/build-report.mjs --competition` | 0 | `页数：18 / 上限 30`（首次因正文多一段报「18 节排成 19 页」，把新增句并入既有灰框后回到 18 页） |
| `node docs/submission/build-report.mjs` | 0 | `页数：25 / 上限 30` |
| `node docs/submission/build-report.mjs --introduction` | 0 | `页数：4 / 上限 30` |
| `npm run verify:materials` | 0 | 已核对 **157 项**；正式视频 398.233 秒、至少 1080p、1 条音轨；**0 次模型请求** |
| `npm run docs:check` | 0 | 249 份文档、1269 条本地链接、0 缺失 |

| 文件 | 页数 | 字节 | SHA-256（前 16 位） |
| --- | --- | --- | --- |
| web-match-competition-report.pdf | 18 | 1358327 | `44dd21af24b9a01b` |
| tuzheng-project-introduction.pdf | 4 | 628348 | `c9151f545e626e6b` |
| web-match-technical-report.pdf | 25 | 1310704 | `5cf557ac28715f3b` |

完整命令、源文与 PPT 指纹见 [pdf-rebuild-2026-12-08.json](pdf-rebuild-2026-12-08.json)。

**截图必须在生产构建上冻结**：同一脚本对 dev 服务器（`127.0.0.1:5173`）跑会报 9 组暗色对比度失败（本轮修复前的既有问题，与失败态轨迹改动无关，用 `git stash` 对照确认逐组 `same=true`）。暗色档根因是 `web/apple-system.css:124-131` 的历史变量兼容层声明在 `:root`、被 `web/main.ts` 的两次 import 去重后落在 `web/style.css` 之前，旧色字面值成了最终值；修法是在最后导入的 `web/evidence-room-workspaces.css` 末尾补一个只在 `prefers-color-scheme: dark` 生效的兜底块（25 行），把 `--ink`/`--muted`/`--quiet` 重新指到既有 `--sk-*` 令牌，并把暗色档仍是浅底的 `.room-source .source-image-stage` 改深底。浅色档经 5916 个元素计算值逐一比对零变化。

**赛事报告正文本轮增补一句**（并入「兼容与失败处理」既有灰框，未加节、未压图）：工具循环中途失败时回传失败前已发生的调用；没等到结果的调用单列「中断」、不给结果摘要、不写「停止原因」；一次性回退通道结构上不产生明细，页面只说该通道不回传记录。图 2 图注同步改为「正常结束时……中途失败时同一块改为列出失败前已发生的调用」。

**未做的**：截图仍未经人眼逐张目视确认（本轮只做了结构与像素统计）；`pdf-rebuild-2026-12-08.json` 的 `candidateCommit` 为空——改动仍在工作区，提交后需重出 PDF 并补记 SHA。

