# 当前提交材料与收尾事项

更新：2026-12-26。省赛历史材料以[11月16日指南](formal-submit-guide-2026-11-16.md)保留记录；11月11日旧包不含后续技术PDF重建和提交。用户报告预参赛得分与评语，随后报告省赛获奖并晋级国赛；原始成绩和正式提交回执尚未提供，本页不记录具体分数。2026-12-25 已实地读取官网通知与赛道页，确认第九届传智杯全国总决赛作品提交截止为 2026-12-27 15:00（无补交通道），2026-12-26 已实测确认 GitHub 仓库为 PUBLIC。

国赛阶段的任务板、死线和不一致记录见[国赛提交计划](../../.scratch/national-finals-2026/map.md)。2026-12-17 主线已同步深色液态玻璃界面与 CI 修复（提交 `2e83ab6`），在生产构建（`serve-prod.js`）上刷新 36 张状态截图、三视口无密钥回放走查与三份国赛 PDF（内嵌提交 `2e83ab6`）：36 屏与 24 组主题对比度全通过（最低 5.97:1、0 对比度/触控违规）、36 张刷新截图结构自检 0 异常（[结构核验](../evidence/national-finals-2026/03-materials/screenshot-structure-2026-12-17.json)）、单测 59 文件 781 项通过、CI 模式全量端到端 285 通过 / 3 既有跳过（3 分 37 秒）、文档链接 0 缺失、157 项材料核对通过（详见根目录 [README](../../README.md) 与 [证据清单](../evidence/national-finals-2026/03-materials/manifest.json)）；本轮截图与 PDF 重建均为 0 次付费模型调用。另本机独立目录 `docs/submission/demo-2026-12-06/` 存有 2026-12-06 录制的双输出演示视频（361.967 秒，含经授权的 1 次实时流式模型调用，待负责人完整看听确认后再决定是否替换 2026-10-28 正式主视频及 `materials.json`）。尚未完成公网域名上线、仓库转公开、新版视频切换确认与官方最终提交。

以下保留前轮材料来源：h09已在新v2包明确季调口径，v1及旧判保留；本轮核对预指导与正式提交入口，具体操作见[预指导提交指南](pre-guidance-submit-guide.md)。有声视频及第二Windows确认见[交付更新](closeout/delivery-update-2026-10-28.json)。当前材料由 [materials.json](materials.json)选择；团队、访问、报名和停止核账的旧记录保留。

## 12 月 26 日抗闪烁定稿视频、官网核验与作品介绍文档

2026-12-25 实地读取组委会官网（`https://www.boxuegu.com/matchNotice/` 与 `https://www.boxuegu.com/matchTrack/detail/?id=10037`），确认第九届传智杯 AI WEB 全国总决赛作品截止为 2026-12-27 15:00（需先完成报名缴费，提交后不可修改）。2026-12-26 实测确认 GitHub 仓库 `Iskuyal/tuzheng` 已设为 `PUBLIC`。

针对 12 月 23 日版演示视频在深色板岩背景出现的色度跳色闪烁问题，已完成根因定位（Playwright 内置低码率 VP8 编码与缺失 BT.709 色彩标签）并改用 Chromium CDP 无损 PNG 逐帧直出全链路 BT.709 H.264 编码，重新打包并交叉校验国赛定稿提交包（仓库外独立目录，不覆盖 `materials.json` 原确认范围）：

- 抗闪烁定稿演示视频（`03_图证演示视频.mp4`）：基于 `24fc80e` 生产构建 `serve-prod.js` 实机 1920×1080 / 30 fps 录制，全链路 `bt709 / bt709 / bt709 / tv`，全长 423.85 秒（7 分 04 秒），56,180,507 字节，SHA-256 `ed772bf735e5f66c3088e458fd10fc9f486a97ed05d5009a62ba1a82a1b6bbbb`，复用已确认的 Edge Neural `zh-CN-YunyangNeural` 48 kHz 立体声 `-16 LUFS` 音轨；全片 9 段自动化色差回归校验 0 次色度跳色（最大帧间色偏 0.01，Ch02/Ch06/Ch08 背景边缘 RGB 波动 0.0），全帧解码通过，0 次付费模型调用。
- 国赛最终提交包（`图证_第九届传智杯国赛提交包_20261226.zip`）：419,349,608 字节，SHA-256 `a4dbe80f9b4fc43f18e502a6e508066eec2e8d8e347c991471f94a9e09dc28d8`（外层 8 文件 CRC 与 7 项成员 SHA-256 全部通过；含 4 页介绍 PDF、18 页技术报告 PDF、8 页说明书 PDF、抗闪烁 MP4 与 `24fc80e` 完整源码包），另备轻量源码包 `图证_轻量源码_24fc80e_不含历史视频.zip`（127,452,740 字节，SHA-256 `b38bf65d97a02ddcd13c8784a1ab25ecca354e85c34f4c7408385962ffe10c6e`）。
- 七项在线作品介绍文档：已同步入库至 [作品介绍文档（2026-12-26）](national-finals-2026/project-intro-2026-12-26.md)（含 7 张 `24fc80e` 实机配图），仓库外同步产出 `.docx`、7 页 `.pdf` 与单文件 `.html` 版本，覆盖官网表单全部 7 项要求。
- 人工提交向导 [submit-wizard.sh](../../.scratch/national-finals-2026/submit-wizard.sh) 已同步指向 2026-12-26 最终包与作品介绍文档。剩余人工项仅剩网盘上传、公开视频播放页上传、官网表单填写确认提交与回执保存，以及现场答辩掐表彩排。

## 12 月 23 日最新主线演示视频与候选包

2026-12-23 已确认本地与远端 `main` 同步于 `24fc80e6fa3f794ec4cd706602a999358f906fc9`（主线 CI [50282141643](https://github.com/Iskuyal/tuzheng/actions/runs/50282141643) 通过），并在仓库外独立目录重录 24fc80e 实机演示视频、升级神经普通话配音与重打候选压缩包（不覆盖 12 月 18 日历史包与 `materials.json` 原确认范围）：

- 新版有声演示视频（`03_图证演示视频.mp4`）：基于 `24fc80e` 生产构建 `serve-prod.js` 实机 1920×1080 / 30 fps 录制，全长 423.99 秒（7 分 04 秒），90,038,348 字节，SHA-256 `1e640ba24a5863fc45bb4203c47e44d6d7ad73a8a2391724d6f353d5027db518`，全帧解码通过，0 次付费模型调用；配音替换此前本机合成音，改用 Edge Neural `zh-CN-YunyangNeural` 经 48 kHz 立体声母带润色与 `-16 LUFS` 响度归一化，附同帧率无声母版与女声 `zh-CN-XiaoxiaoNeural` 试听样片。
- 新版国赛候选包（`图证_国赛候选材料.zip`）：453,161,649 字节，SHA-256 `deb27e2348854390f70d63b92ed13c5662239f105c2c75d6d4ef17ab52756fc1`，外层 8 文件 CRC 与 7 项成员 SHA-256 交叉校验通过。
- 人工提交向导已生成在 [submit-wizard.sh](../../.scratch/national-finals-2026/submit-wizard.sh)（已通过 `bash -n`）；用户已确认可采用本版 `zh-CN-YunyangNeural` 男声演示视频，并授权关闭历史 PR #32/#34/#35 与清理 9 个临时工作树。GitHub 仓库权限调整、网盘上传、公开视频页与官网提交回执仍待负责人完成。

## 12 月 18 日整合候选与国赛要求

[组委会通知](https://www.boxuegu.com/matchNotice/)列明 AI WEB 国赛作品截止为 2026 年 12 月 27 日 15:00。12 月 17 日为内部收尾节点。[官方赛道页](https://www.boxuegu.com/matchTrack/detail/?id=10037)允许私有仓库为评审授权，公网演示为可选项。缴费、账号可见的提交字段、评审访问和回执均未核实。

新版 01 号介绍 4 页、02 号技术报告 18 页、03 号视频 391.733 秒、08 号说明书 8 页。另备 12 页答辩幻灯、3 分钟及 5 分钟讲稿、15 题问答。新候选独立保存在本地，03 号为 c690632 的免密钥录屏与普通话合成配音，待负责人审片。后续功能实测见[整合复验](../reviews/2026-12-18-integration.md)。下方旧材料和 materials.json 保持原确认范围。

## 12 月 18 日本地候选版本

[草稿 PR #35](https://github.com/Iskuyal/tuzheng/pull/35) 的本地自测包已校验 8 项文件。源码包可直接核对文档，05 号说明已移除创建临时提交的过时步骤。完整仓库 785 项单元与 API 测试通过。自测包未替换正式材料，远端结果以该 PR 最新提交为准。

[读者入口与模型额度检查](../reviews/2026-12-18-reader-entry.md)记录基于 `adc35a1` 的本地改动。首页样例、利润纠错提示、上传操作、手动录入与结果展示已变化。下表中的 PDF、视频、截图及源码包保留原版本和确认状态，尚未纳入这次修改。完成合并后应按最终提交重新核对截图、讲稿、PDF 和源码包。12 月 6 日候选视频仍待审片，10 月 28 日正式视频的确认不延伸到候选视频。

2026-12-18 复核 GitHub 仓库仍为 PRIVATE。主线与 PR #34 最近一次远端 CI 均失败。本地候选版本单元与 API 测试 784 项通过，构建产物三视口测试 300 项通过、3 项按视口跳过，未调用付费模型。

## 当前材料

| 材料 | 入口 | 状态 |
| --- | --- | --- |
| 正式七项及反馈落实 | [上传指南](formal-submit-guide-2026-11-15.md)、[落实说明](reviewer-feedback-2026-11-15.md)、[本轮报告](../reviews/2026-11-15-pre-upload-recheck.md) | 新表单SltUAlpn；截止11月18日15:00；B站播放页已提供；网盘实际链接及正式回执待提供 |
| 项目说明与运行 | [README](../../README.md)、[开发指南](../DEVELOPMENT.md) | 已写入岭南凤翔团队、梁钦健/梁智量、岭南职业技术学院（清远校区）和 C组；个人电话邮箱未提供 |
| 作品说明书 | [10页PDF](tuzheng-project-manual.pdf)、[Word源稿](tuzheng-project-manual.docx)、[draw.io图源](tuzheng-project-manual.drawio) | 11月16日新增；移除匿名字样及说明，补回团队成员学校；新包08号文件，表单第6项仍用4页介绍 |
| 正式作品介绍 | [4页PDF](tuzheng-project-introduction.pdf)、[HTML源](pre-guidance-introduction.html) | **4 页 / 632,393 字节 / `e392c836…`**（2026-12-17 基于 `2e83ab6` 重出，`build-report.mjs --introduction --check` exit 0）；含分享截图、预参赛反馈性质及原创说明 |
| 赛事技术报告 | [PDF](web-match-competition-report.pdf)、[HTML 源](competition-report.html)、[重建记录](../evidence/national-finals-2026/03-materials/pdf-rebuild-2026-12-17.json) | **18 页 / 1,374,943 字节 / `f50de3ea…`**（2026-12-17 基于 `2e83ab6` 重出，`build-report.mjs --competition --check` exit 0；12-06 版 `e167582e…` 及更早版本均已作废）；开发技术报告 **25 页 / 1,315,789 字节 / `3172c627…`**（同日基于 `2e83ab6` 同步重出，`build-report.mjs --check` exit 0，页数未变）。历史旧版仅存档 |
| 正式提交核对表 | [今天七项对应](formal-submit-guide-2026-11-15.md)、[13日历史核对](formal-checklist-2026-11-13.md) | 团队/学校/PDF已具备，B站链接已提供；UID、手机号由本人填写，网盘链接及回执待提供 |
| 当前有声演示视频 | [MP4](tuzheng-competition-demo-2026-10-28.mp4)、[技术检查](../evidence/final-video-2026-10-28/README.md) | 398.233 秒、1920×1080/30 fps、一条 AAC 音轨，完整解码通过；画面与原母版一致，用户已完整看听并确认可作为提交版，确认绑定文件哈希 |
| 公开视频播放页 | [图证B站视频](https://www.bilibili.com/video/BV1iKxF6bE3o/)、[元数据检查](../evidence/pre-upload-2026-11-15/bilibili-read.json) | 用户11月15日提供；未登录页面HTTP200、399秒、源分辨率1920×1080；约61秒弹登录窗，正常关闭后可续播至70秒，未证明全片连续观看；不与本地MP4作字节相同声明 |
| 配音资料 | [九段时间轴与完整讲稿](demo-2026-10-18/voiceover.md)、[章节 SRT](demo-2026-10-18/chapters.srt) | 已按最终成片对齐；这是当前成片的对应稿 |
| 国赛答辩演示文稿与追问 | [12 页 PPTX](national-finals-2026/tuzheng-national-finals-defense.pptx)、[生成脚本](national-finals-2026/build-defense-deck.py)、[5 分钟讲稿与 15 题追问手册](national-finals-2026/defense-script-and-qa.md) | 2026-12-06 升级 Apple 视觉体系与全新界面配图（430,946 字节 / 12 页 / ZIP 完整 / PowerPoint 导出全 12 页目视检查通过）；覆盖端侧 OCR、像素标尺与手动校准、离线失真体检、多图清单、37 份语料 RAG 2.0、注入沙盒、指纹验真、MCP 2.0 网页试跑台、真实评测看板与 24 组 WCAG AA 对比度门禁 |
| 国赛重录稿 | [11 段配音稿 v2](demo-2026-10-18/voiceover-v2.md)、[章节 SRT v2](demo-2026-10-18/chapters-v2.srt)、[拍摄执行单](national-finals-2026/video-script-2026-11-30.md) | 2026-11-30 按当前能力重写，合计 1666 汉字 / 427 秒（7 分 07 秒），SRT 22 条末条对齐 00:07:07,000；**对应的是待重录的新版本，不是现有成片**，现有成片仍以上一行 v1 为准 |
| 实录工程与证明 | [工程及原片](demo-2026-10-18/README.md)、[视频检查](../evidence/formal-demo-2026-10-18/video-verification.json) | 当次官方模型 7 次实际 HTTP；当前图文路径演示，非独立评测 |
| 版本交付与人工回执 | [固定交付工具](closeout/README.md)、[非视频接管](closeout/non-video-handoff.md)、[空白回执](closeout/acceptance-receipt.json) | 基线固定包已重新验证；新提交的包以其 manifest 为准，模板不是人工验收结果 |
| 代码访问 | [GitHub 仓库](https://github.com/Iskuyal/tuzheng)、[匿名访问证据](../evidence/non-video-closeout-2026-10-23/anonymous-access.json) | 2026-10-23 曾设为 PUBLIC 并做过匿名访问核对（当时远端 `4d37f74`）；2026-12-18 曾复核为 PRIVATE；**2026-12-26 实测确认已恢复为 PUBLIC** |
| 报名、缴费与联系人 | [用户确认记录](closeout/progress-2026-10-23.json) | 用户确认“已报名缴费，联系人已核对”；未读取赛事个人中心，尚无作品提交回执 |
| 第二台 Windows | [用户确认记录](closeout/delivery-update-2026-10-28.json) | 用户确认另一位开发者已验收；原机器报告、环境与测试版本未提供，不代填，也不要求重复验收 |
| 12 题代理复核 | [原v1报告](../reviews/2026-10-28-holdout-agent-review.md)、[v2修订](../../samples/holdout-v2/README.md)、[v2复核记录](../evidence/submission-prep-2026-10-29/h09-v2-review.json) | v1的11通过/1待澄清结果保留；新v2明确h09口径，代理复核12项通过；无人员盲审、人工签字或新模型成绩 |
| 旧网关第 13 次请求 | [处理决定与代查记录](closeout/accounting-handoff.md) | 按用户决定停止核账，不发送查询邮件；历史用量和费用仍未知，已移出当前待办 |
| 赛事规则与预指导 | [2026-10-29两入口对照](../competition/submission-requirements-2026-10-29.md)、[操作指南](pre-guidance-submit-guide.md) | 预指导截止10月31日15:00；正式省赛截止11月18日，需另行提交。两处材料限制分别解释 |

有声文件的视频流与原母版相同。口径不明案例仍为待核对，没有触发追问或执行 resume；格式恢复只演示到输入合法图片。旧脚本中的预期动作不能算作本片已演示的内容。普通话讲解、音画对应、混音及最终走查的完成依据是用户明确回复“已完整检查，可作为提交版”；技术工具未转录或听审，旧 13 项表没有收到逐项回执，不伪造勾选记录。

## 仓库侧预检

```powershell
npm run docs:check
npm run verify:materials
node docs/submission/build-report.mjs --competition --check
```

材料预检会检查文件、PDF 文件头及所选视频的路径、大小、SHA-256 与音轨状态是否匹配归档证明。团队资料、指定 SHA 的公开访问证明和第二环境用户确认分别写入交付包，保留各自证据范围。预检不会重新联网、解码、听审或代签回执。

PDF 重建使用 `node docs/submission/build-report.mjs --competition`；无声视频重新导出见[录制工程](demo-2026-10-18/README.md)，复用现有原片无需模型请求。已完成的实录批次不会重复发起付费调用。

工作区提交后才能[生成固定提交的交付包](closeout/README.md)。提交前的预检只说明当时工作区通过了检查，尚未生成固定版本包；旧 SHA 的 CI 和候选锁也不能用于证明新提交通过。

## 尚未完成的人工事项

| 事项 | 当前状态 | 下一步与完成依据 |
| --- | --- | --- |
| 预参赛记录 | 用户于2026-11-11报告预参赛得分及评语，未收录原始回执 | 仅作预参赛反馈；不沿用旧表单再提交，不当作正式回执 |
| 负责人确认与最终冻结 | h09修订及v2代理复核完成，尚无人工签字 | 实际候选、负责人认可和最终文件分别记录；不把AI代理审阅称作人工盲审，不把未授权付费评测当作填表前置 |
| 正式省赛提交 | 用户报告省赛获奖并晋级国赛；原始成绩回执与正式提交回执尚未提供 | 不再按省赛表单重交；国赛按最新官方通知和[国赛计划](../../.scratch/national-finals-2026/map.md)准备，真实回执由负责人补录 |

正式三臂盲审和真实读者收益声明分别需要完整评测及[真实读者记录](reader-study/README.md)。没有这些证据时，按已有能力与演示范围准备作品；实验的失败、阻塞与未知用量继续保留。

第二环境此前缺少环境的状态已由 2026-10-28 用户确认更新；原始报告未提供，不写成 agent 实测。视频已获用户最终确认，新增有声文件交付后需核对其最终地址。此前检查保留在[2026-10-23 收尾报告](../reviews/2026-10-23-non-video-closeout.md)，本次视频与确认范围见[追加记录](../evidence/final-video-2026-10-28/README.md)。

## 历史材料

| 归档 | 用途 |
| --- | --- |
| [2026-10-18 无声母版](tuzheng-competition-demo-2026-10-18-silent.mp4) | 原始画面和配音工程参考；当前主材料为上方有声文件，旧哈希保留 |
| [2026-10-16 正式实录 v2](formal-demo/README.md) | 旧界面的 7 分 29 秒画面版、旧讲稿与当次 15 次模型请求 |
| [2026-10-13 90 秒实录](code-demo/README.md) | 历史短片，不满足正式 5–8 分钟时长 |
| [旧演示方案](demo-video-script.md) | 冻结题与录制备选，不是新版成片时间轴；2026-11-30 起国赛重录以[配音稿 v2](demo-2026-10-18/voiceover-v2.md) 与[拍摄执行单](national-finals-2026/video-script-2026-11-30.md)为准，本文件仅存档 |
| [开发技术报告](web-match-technical-report.pdf) | 开发过程归档，当前赛事阅读版使用上方独立 PDF |
| [2026-10-15 收尾记录](closeout-2026-10-15.md)、[2026-10-07 接管记录](final-handoff-2026-10-07.md) | 保留原基线、失败与当时待办，当前选择以本页为准 |

主视频未展示11月新增分享功能；新功能由介绍/技术PDF及[分享复核报告](../reviews/2026-11-11-formal-submission-prep.md)说明，未冒称新版真实模型实录。

原件和现有分享路径继续保留，通过索引区分各批归档材料，旧批次指纹不变。

文字修订和 PDF 检查记录见[本轮修订报告](../reviews/2026-10-23-document-language.md)。
