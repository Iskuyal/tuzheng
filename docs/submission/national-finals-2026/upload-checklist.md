# 国赛最终上传清单（图证）

更新：2026-11-28（Asia/Shanghai）。本清单只写仓库内能核对的事实；没有的值一律写「待办：…」，不填示例值。
代码基线：写作时 `main`（当时 HEAD 为 `b7ba411`，父提交 `8728cbb`）；此后仓库仍有提交，最新以 `git log -1` 为准。本清单不把任何固定 SHA 断言成「当前 HEAD」。
死线口径：团队内部死线为 **2026-12-16 完成提交、12-17 只处理上传异常、12-11 功能 Go/No-Go**，见[国赛提交计划](../../../.scratch/national-finals-2026/map.md)。仓库所载赛事文档写报名 2026-12-10 至 12-21、作品截止 **2026-12-27**（见[赛事文档](../../competition/AI-WEB网页开发挑战赛文档.md)），与内部死线冲突，属**待负责人核对项**，不是官方确认的截止时间。

字节数与 SHA-256 取自[材料冻结清单](../../evidence/national-finals-2026/03-materials/manifest.json)，并已在本机用 `sha256sum` 逐项复算一致。哈希只证明文件未被改动，不证明赛事已提交或评委已验收。

## 1 已冻结的九项交付文件

| 材料名 | 仓库内路径 | 字节数 | SHA-256 | 状态 | 表单字段／用途 | 负责 |
| --- | --- | --- | --- | --- | --- | --- |
| 4 页作品介绍 PDF | [tuzheng-project-introduction.pdf](../tuzheng-project-introduction.pdf) | 1047105 | `85e0e6536c0e77dead1b3afecbeb81e915569905410ac4a6c3a8fdf0d87cb8b4` | 已具备 | 表单第 6 项，单文件 ≤100MB | A |
| 赛事技术报告 PDF（18 页） | [web-match-competition-report.pdf](../web-match-competition-report.pdf) | 1680781 | `22c6f17a61a507c688397c22b0fe5e20bcc50fea7af0d287f4de960b29e89a52` | 已具备 | 网盘包内第 02 号，≤30 页 | A |
| 开发技术报告 PDF（25 页） | [web-match-technical-report.pdf](../web-match-technical-report.pdf) | 1651674 | `725bd669f2547180beea7161a6e3d564da2e047c5c40ce1249d9dde5abb2640e` | 已具备 | 网盘包内，开发过程归档 | A |
| 赛事报告 HTML 源 | [competition-report.html](../competition-report.html) | 52595 | `2c1b91fb47b0c32cefabe0690d226b98d4b3ad58ad8a2b2f60108a97ff931952` | 已具备 | 源码 ZIP 内，可复查排版来源 | B |
| 开发报告 HTML 源 | [technical-report.html](../technical-report.html) | 80309 | `a74e54c23e6153e5f09613f5b0445c43860643a0c8a220d203014753ec8b34c5` | 已具备 | 源码 ZIP 内 | B |
| 作品说明书 PDF（10 页） | [tuzheng-project-manual.pdf](../tuzheng-project-manual.pdf) | 775514 | `0d013daf91b8977db6959fe5a0423fb090afbef2920e0d72c2b74c25047e6f3b` | 已具备 | 网盘包内第 08 号补充说明 | A |
| 无声演示母版 MP4 | [tuzheng-formal-demo-silent-v2.mp4](../tuzheng-formal-demo-silent-v2.mp4) | 40843731 | `80c4545087a930e3737a3eff4cfdc9cb87e0cdf64317d602f8175d2389c97807` | 已具备 | 归档副本，不作提交件 | B |
| 材料选择清单 | [materials.json](../materials.json) | 9480 | `961c56c839378c5d7f02411dfb40136e33fc263d5d8ea0b11b276cd3d23c656a` | 已具备 | 校验脚本读取入口 | B |
| 提交材料说明 | [docs/submission/README.md](../README.md) | 10612 | `c52eb95bd9ce1627ca8fbb7aa1abf960b392e8d86e81b6a25fc72438296b4a07` | 已具备 | 材料索引与人工待办记录；该文件随本轮修订变化，改动后需重算此行的字节与哈希 | A |

## 2 正式有声视频（不在上述九项内）

| 材料名 | 仓库内路径 | 字节数 | SHA-256 | 状态 | 表单字段／用途 | 负责 |
| --- | --- | --- | --- | --- | --- | --- |
| 正式有声演示视频 | [tuzheng-competition-demo-2026-10-28.mp4](../tuzheng-competition-demo-2026-10-28.mp4) | 36498045 | `5fdae469d8fde160b4111da76de8da8d1e3286062530e1fb67c057eb6ff91e09` | 待办：普通话讲解听审与十三项最终走查未完成 | 表单第 7 项所指公开播放页的源文件 | B |

技术检查来自[视频核验记录](../../evidence/final-video-2026-10-28/video-verification.json)（2026-10-28）：**398.233333 秒**、11947 帧、1920×1080、30fps、H.264 `yuv420p`、**1 条** AAC 音轨（44100Hz 单声道，mean −18.9 dB、max −2.0 dB、非静音）、完整解码通过、视频流与无声母版一致、**0 次模型请求**。

同一记录里三项仍未完成：`mandarinListeningReview: not-performed`、`mixQualityReview: not-performed`、`thirteenItemFinalWalkthrough: pending`。用户此前确认「已完整看听、可作为提交版」，那是用户口头确认，不是工具听审，两者不能互相替代。

## 3 当前主题截图（36 张）

| 材料名 | 仓库内路径 | 数量 | 版本哈希 | 状态 | 表单字段／用途 | 负责 |
| --- | --- | --- | --- | --- | --- | --- |
| 当前主题四路由与八状态截图 | [screenshots-current/manifest.json](../../evidence/national-finals-2026/03-materials/screenshots-current/manifest.json) | 36 张 PNG | `d33ce9fd89b493cea7f042fcc943702e03ad52702546d2203303b45c41925ff7` | 待办：36 张未逐张目视确认（2026-11-28 三次自动化目视尝试受执行环境无图像输入能力阻断，见[存证](../../evidence/national-finals-2026/03-materials/screenshot-review-unavailable-2026-11-28.md)） | 报告配图与答辩备用 | A |

生成方式：`node scripts/verify-ui-theme.mjs --output=docs/evidence/national-finals-2026/03-materials/screenshots-current --states`；视口 320／390／1440 px（这是截图脚本的桌面档 1440；e2e 三档是 320／390／1280，两者不是同一组参数）；4 条路由默认态 12 张 + 8 种状态 24 张 = 36 张。清单记录 `failedScreens: 0`、`pageErrors: []`、`realModelRequests: 0`。这三项是截图脚本的自动断言，只等于「脚本没报失败」，不等于目视复核；目视状态见第 4 节与[截图目视复核不可用记录](../../evidence/national-finals-2026/03-materials/screenshot-review-unavailable-2026-11-28.md)。文件名后缀的 320／390／1440 是截图时的视口档位，不是图片的像素宽：其中 image-viewer、axis、cross-result 三个状态属元素截图（脚本分别截 `dialog[open]`、`.axis-section`、`.cross-section`），像素尺寸小于所在视口宽，报告配图与答辩引用时按元素尺寸理解，不要按视口宽度推断图片高度。

边界：这组图的设置接口与来源接口由页面路由确定性响应器应答（假配置、假测试连接），只证明当前主题的渲染与排版，不证明真实模型链路可用；也不覆盖段落级证据块。

## 4 人工待办（谁做、拿到什么算完成）

| 待办 | 现在缺什么 | 谁做 | 拿到什么算完成 |
| --- | --- | --- | --- |
| 官网最新通知与提交入口核对 | 仓库文档写 12-27，团队死线 12-16；两者冲突，未见最新通知原文 | 负责人 | 用未登录窗口复读国赛页面与提交表单，截图或文本存档，写明真实截止时间与入口地址；仓库内记一条带日期的核对记录 |
| 真实 UID | 表单第 1 项所需，仓库内不得出现 | 提交人本人 | 本人在表单里填入赛事 UID；仓库只记「已填」与日期，不记值 |
| 联系人手机号 | 表单第 4 项所需，仓库内不得出现 | 提交人本人 | 本人核对后填入；仓库只记「已填」与日期 |
| 完整作品网盘链接 | 表单第 5 项所需，ZIP 尚未上传 | A 打包、提交人上传 | 从当前提交生成固定 ZIP，上传百度／夸克／阿里云盘，取得链接与提取码，并用未登录窗口打开确认可下载 |
| 公开视频播放页 | B 站链接已由用户于 2026-11-15 提供，国赛是否沿用未确认，游客全程连贯播放也未复核 | B | 确认国赛表单可用的公开播放地址；用未登录窗口从头播到尾，记录中断点与处理方式 |
| 真实提交回执 | 尚无任何形式的提交回执 | 提交人 | 表单提交成功页截图或系统回执文件，写明时间；未拿到前仓库不得写「已提交」 |
| 另一台 Windows 复验 | 用户 2026-10-28 称另一位开发者已验收，但环境、版本与原始报告未提供 | A | 在该机器按 README 执行 `npm ci`、`npm run dev`、无密钥回放，交出命令输出与截图（含 Node／npm／Windows 版本） |
| 36 张截图逐张目视确认 | 只跑过自动断言，没有人眼逐张核对；2026-11-28 四次自动化目视尝试（1440 桌面档、320 档、390 档各一次各 12 张，当晚 20:52 又用观察者模型单读一张复核）都在读第一张图时失败，工具报错为 `cannot read "..." as an image: model "deepseek/deepseek-v4.1-flash" does not declare image input; switch to an image-capable model to read images`，三次均当即停止、未产出任何画面判断、未写复核文件，详见[存证](../../evidence/national-finals-2026/03-materials/screenshot-review-unavailable-2026-11-28.md)；本轮只核对了「36 个 PNG 存在且 PNG 文件头可解析」这类文件级事实，不构成目视结论 | A | 36 张全部看过并逐张记录 ok／problem／unclear 与具体问题、处理方式，写明复核时点与所用模型或「人工目视」；改图后按任务 05 的顺序重跑截图与两份 PDF |
| 有声视频最终听审 | 工具侧普通话听审与混音评审均未执行 | B | 从头看完听完，逐项记录口播与画面是否对应、有无发音／混音问题；有改动则重录并更新哈希 |
| 表单第 6 项上传 | 文件只在仓库内，尚未提交到表单 | 提交人 | 表单里上传 4 页介绍 PDF，保存成功提示 |
| 仓库匿名访问复核 | 2026-10-23 的匿名检查对应旧远端 `4d37f74`；该检查对当前状态不成立（2026-11-28 实测仓库为 **PRIVATE**） | B | 未登录窗口打开仓库、README 与两份 PDF，记录 HTTP 状态与**复核当时**的提交 SHA；若最终保持私库，本行改为记录网盘包的匿名下载核对 |
| 两人分工填写 | 仓库未推定分工，本清单用 A／B 占位 | 负责人 | 把 A／B 换成实际承担人，并在答辩稿里同步 |

## 5 包内八个文件与命名

包内结构与命名沿用[11 月 16 日提交指南](../formal-submit-guide-2026-11-16.md)：`01_图证作品介绍.pdf`、`02_图证技术报告.pdf`、`03_图证演示视频.mp4`、`04_图证完整源码.zip`、`05_运行与提交说明.md`、`06_评审意见落实说明.md`、`07_文件校验.json`、`08_图证作品说明书.pdf`。命名是团队整理方式，官方未规定 ZIP 内统一命名格式。**映射口径**：包内 `02_图证技术报告.pdf` 取 `docs/submission/materials.json` 的 `technicalReport.path`，装的是**赛事**技术报告（18 页 / 1680781 字节 / `22c6f17a…`，2026-11-28 21:53 单测计数 490→499 后重出；此前 1680787 / `7cab2b2d…` 与 1680790 / `b9eff99c…` 均已作废）；25 页的开发技术报告（1651674 / `725bd669…`）不在包内，属既定映射而非漏打包，要引用它请直接用仓库里的 `docs/submission/web-match-technical-report.pdf`。

## 6 赛前复核命令

```powershell
npm run verify:materials
npm run docs:check
node docs/submission/build-report.mjs --competition --check
npm run dev            # 另开一个终端，等 api:3001 / web:5173 就绪
npm run verify:demo    # 无密钥回放路径 7 步计时，0 次模型调用
npm run verify:defense # 两份答辩稿的字数—秒数折算（估算，不替代彩排）
npm run verify:screens # 36 张截图的尺寸/哈希/像素统计（结构自检，不替代目视）
```

2026-11-28 实测：`verify:materials` 通过 157 项（正式视频 398.233 秒、至少 1080p、1 条音轨、0 次模型请求）；`docs:check` 报告 0 缺失（份数与链接数随并行新增文档变化，以提交前最后一次运行输出为准，本文件不写死份数）。两条命令只证明材料内部一致，不重新解码、不听审、不联网、不代签回执。`verify:screens` 对 36 张截图做结构化核对（存在、PNG 可解码、SHA-256 与清单一致、宽度口径、去重颜色数与接近纯白占比），2026-11-28 实测 `checked 36 / suspicious 0 / dimensionMismatch 0`，它只排除空白页与尺寸错位，**不替代逐张目视**。`verify:demo` 只在**无密钥历史回放的机器路径**上计时（2026-11-28 实测：基准档 1280×900 为 0.56 秒，三档累计 2.10 秒，单档最长 0.97 秒；7 步全通过、0 次 `investigate`、0 次外部请求），它**不能**证明台上讲稿能压进 5–8 分钟——那一条仍要靠彩排掐表，本清单不把脚本秒数写成演示时长。

评审侧在 ZIP 快照里跑测试时有一条前提：`git archive` 或 ZIP 导出的目录不含 `.git`，直接 `npm test` 会有 7 项失败，全部来自 `tests/candidate-preflight.test.ts` 与 `tests/source-audit-recording.test.ts` 这两个要读仓库状态的用例，报错 `fatal: not a git repository`。先执行 `git init && git add -A && git commit -m "评审快照"`，实测 499 项通过；代码未因此改动。这一条同时写在根 `README.md`「评审获取方式」与 `docs/DEVELOPMENT.md`「离线检查」。

## 7 本清单明确不写的东西

- 不写未经核对的官方截止日期、提交入口或表单字段名。
- 不写 UID、手机号、邮箱、网盘提取码等个人或凭据字段的值。
- 不把「用户口头确认」写成工具实测，不把「代理复核」写成人工盲审。
- 不把 `verify:materials` 通过写成「已具备提交资格」。
