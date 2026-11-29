# 图证 · 让结论有据可查

把一张图表截图和一段配文放在一起，检查数字是否自洽、推断缺什么依据，以及适用公开来源是否支持这些说法。

图证面向没有原始数据文件的普通读者，也可供内容编辑在发布前核稿。模型读取图表、拆解主张，程序计算数值、检索资料并校验引用，用户逐项确认后再采用修改建议。

![图证当前首页](docs/evidence/evidence-room-indigo-2026-10-18/current/home-1440.png)

首页为静态示意，不是模型运行结果。当前界面采用暖纸色与靛蓝，覆盖首页、图内工作台、来源核验和模型设置四个页面。

## 快速开始

Windows 开发环境使用 Node.js 24、npm 与系统 Edge。

```powershell
npm ci
npm run dev
```

打开 `http://127.0.0.1:5173`。API 默认监听 `127.0.0.1:3001`；端口被占用时明确报错。自定义端口、WebStorm、模型配置及验证方式见[开发与运行](docs/DEVELOPMENT.md)。

可以先使用团队自制样例，预置的图内观察不会调用模型。只有主动读取新图片、运行来源核验、提交补证或测试连接时，才会请求配置的上游服务。默认通过设置页保存本机配置；如何启用环境配置、选择协议及保护密钥，见[模型配置](docs/MODEL-CONFIG.md)。

### 评审获取方式

评审不需要完整提交历史，可任选一种：

- 仓库首页 `Code` → `Download ZIP`：只取当前分支的文件快照。
- `git clone --depth 1 https://github.com/Iskuyal/tuzheng.git`：只取最近一次提交。

两种方式都拿不到早先的提交记录；完整历史仍在仓库中，需要逐条追溯时再取完整克隆。演示视频与录屏随仓库提供，体积构成与后续处理方案见[仓库体积评审](docs/reviews/2026-11-13-repo-size.md)。

ZIP 快照与单提交克隆都不含完整提交历史，ZIP 里连 `.git` 目录本身也没有。在这样的目录里直接运行 `npm test`，会有 7 项失败，全部来自 `tests/candidate-preflight.test.ts` 与 `tests/source-audit-recording.test.ts` 这两个需要读取仓库状态的测试，报错为 `fatal: not a git repository`。要让测试全部通过，先在该目录执行 `git init && git add -A && git commit -m "评审快照"`，再运行 `npm test`，实测 685 项通过。这一步只影响测试对仓库状态的依赖，不影响 `npm run dev` 启动，也不影响无密钥回放入口。

## 可以做什么

| 用户任务 | 路径与结果 |
| --- | --- |
| 只有截图，先核对数字 | `/audit`：模型提取 → 人工确认/更正 → 程序计算 → 图内结论、公式与证据摘录 |
| 一张图里有多条说法 | 主张独立确认、重算、会话记录和重置；缺少可复查依据时保留待核对 |
| 比较两张图或检查视觉呈现 | 核对时间、单位和范围，再比较数字；柱状图可查看纵轴风险与零起点对照 |
| 核对图表和配文的来源 | `/source-audit`：主张拆解、固定公开资料库检索、口径对照、引用与真实工具轨迹 |
| 修改一段配文 | 逐处查看建议、理由和引用，主动采用；输入改变后旧结论进入历史，需重新核验 |
| 把核验结果交给别人复核 | 结果区「分享这次核验」：弹层里选①文字 ②图片。文字档给纯文本摘要（结论、引用来源与角色、数值对照、未解决项、停止原因、使用边界），可复制或选中后 Ctrl+C；图片档把同一份文字排成 1080 宽竖版长图，可下载或复制；带 `fnv1a64` 指纹，用于比对正文，不证明内容正确或发布者身份 |

图中的数字相互一致，不能证明原始数据真实。来源核验只覆盖当前收录的资料，检索命中的材料还要核对是否适用。必要补证能力已实现，但是否追问取决于实际运行；新版视频中的缺口径案例仍为待核对，没有触发追问或恢复调查。

## 演示与提交材料

| 材料 | 当前入口 |
| --- | --- |
| 新版实机视频 | [6 分 38 秒有声 MP4](docs/submission/tuzheng-competition-demo-2026-10-28.mp4)，1080p / 30 fps；[技术检查](docs/evidence/final-video-2026-10-28/README.md)通过，用户已完整看听并确认可作为提交版 |
| 配音 | [九段时间轴与完整讲稿](docs/submission/demo-2026-10-18/voiceover.md)、[章节 SRT](docs/submission/demo-2026-10-18/chapters.srt)；国赛重录用 [11 段配音稿 v2](docs/submission/demo-2026-10-18/voiceover-v2.md)、[章节 SRT v2](docs/submission/demo-2026-10-18/chapters-v2.srt)、[拍摄执行单](docs/submission/national-finals-2026/video-script-2026-11-30.md)（待重录） |
| 赛事技术文档 | [18 页 PDF](docs/submission/web-match-competition-report.pdf)、[HTML 源](docs/submission/competition-report.html)，2026-11-30 按当前界面与能力重出，页数仍 18 |
| 当前材料和人工待办 | [提交材料索引](docs/submission/README.md)、[交付包与第二环境回执](docs/submission/closeout/README.md) |
| 正式省赛提交 | [4页作品介绍](docs/submission/tuzheng-project-introduction.pdf)、[11月16日提交指南](docs/submission/formal-submit-guide-2026-11-16.md)；正式表单截止11月18日15:00，每队仅提交一次 |
| 公开视频 | [B站播放页](https://www.bilibili.com/video/BV1iKxF6bE3o/)，用户提供；页面标注6分39秒、1920×1080；不将平台转码文件当作本地MP4字节完全相同 |

2026-10-18 实录使用当前生产页面和 DeepSeek 官方真实请求：7 次模型 HTTP，用量完整。这段实录展示产品操作；模型效果评测、CI、人工验收和真实读者收益另有各自的记录，见[证据索引](docs/evidence/README.md)。

2026-10-23 曾补入团队资料，并按用户授权把 [GitHub 仓库](https://github.com/Iskuyal/tuzheng)设为 PUBLIC，当时的[匿名访问检查](docs/evidence/non-video-closeout-2026-10-23/anonymous-access.json)通过，该结论只对应当时远端提交 `4d37f74`。2026-11-28 实测仓库为 PRIVATE，匿名访问不再成立；评审要取用材料需改用仓库 ZIP、被授予访问权后的 `git clone --depth 1`，或网盘包；是否重新公开由负责人决定。2026-10-28 用户提供有声视频，并确认第二台 Windows 已由另一位开发者验收，见[交付更新](docs/submission/closeout/delivery-update-2026-10-28.json)；该机器原始报告未提供。旧请求已按用户决定停止核账，负责人抽查和赛事作品提交仍待完成。

## 开发与检查

前端为 Vue 3 / Vue Router / Vite / TypeScript，Node + Express 负责模型适配与核验，`shared/` 保存领域类型和确定性规则。本机 API 仅监听回环地址；不需要数据库进程或本地 GPU。

```powershell
npm run docs:check
npm run verify:materials
npm test
npm run build
npm run test:e2e
```

以上命令运行离线检查。配置矩阵、固定样例、受控在线评测及 CI 的验证范围，见[开发指南](docs/DEVELOPMENT.md)和[脚本导航](scripts/README.md)。付费评测需另行授权，不能由日常验证命令意外触发。

## 文档与团队

- [文档导航](docs/README.md)：按运行、结构、材料与证据查阅。
- [当前路线图](docs/PHASES.md)：阶段状态与最近实测；[历史记录](docs/history/PHASES-2026-10-18.md)保留旧轮次。
- [产品蓝图](PLAN.md)、[领域术语](CONTEXT.md)、[项目结构](docs/STRUCTURE.md)。

团队名称：**岭南凤翔团队**。以下信息由用户于 2026-10-23 提供；用户随后确认已报名缴费、联系人已核对，见[确认记录](docs/submission/closeout/progress-2026-10-23.json)。该记录是用户确认，尚无赛事作品提交回执；未推定两位成员的个人分工。

| 成员 | 学校 | 报名组别 |
| --- | --- | --- |
| 梁钦健 | 岭南职业技术学院（清远校区） | C组 |
| 梁智量 | 岭南职业技术学院（清远校区） | C组 |

项目问题与反馈可提交到[仓库 Issues](https://github.com/Iskuyal/tuzheng/issues)。个人电话和邮箱尚未提供，材料中不代填。

技术标识和仓库名为 `tuzheng`。旧材料文件名中的 `web-match` 为历史标识，保留路径供追溯。

正式省赛材料已于2026-11-15复核，以当日新生成的完整包为准；介绍文档、技术PDF和正式表单见[上传指南](docs/submission/formal-submit-guide-2026-11-15.md)。11月11日旧包没有11月13日重建后的报告及后续提交，不用于本轮上传。既有有声视频未展示新增分享功能；预参赛反馈不等于正式提交回执。

2026-11-16新增[10页作品说明书](docs/submission/tuzheng-project-manual.pdf)，配有[Word稿](docs/submission/tuzheng-project-manual.docx)和[可编辑流程图](docs/submission/tuzheng-project-manual.drawio)。本轮提交包含该PDF，实际上传以[11月16日指南](docs/submission/formal-submit-guide-2026-11-16.md)为准，表单第6项仍用4页作品介绍。
