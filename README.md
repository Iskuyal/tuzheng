# 图证 · 让结论有据可查

把一张图表截图和一段配文放在一起，检查数字是否自洽、推断缺什么依据，以及适用公开来源是否支持这些说法。

图证面向没有原始数据文件的普通读者，也可供内容编辑在发布前核稿。模型读取图表、拆解主张，程序计算数值、检索资料并校验引用，用户逐项确认后再采用修改建议。

从首页点「换成我的图」，选择「手动录入 · 免密钥」，填入两期读数与图中文字，确认后可导出核对单。想看来源核验的完整过程，点「看完整回放 · 免密钥」。真实核验需另行配置模型并主动发起。

![图证当前首页](docs/reviews/2026-12-18-home.png)

[整合任务板](.scratch/project-integration/spec.md) · [回归与限制](docs/reviews/2026-12-18-integration.md)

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

ZIP 快照与单提交克隆不含完整提交历史，解压后直接运行 `npm ci && npm test` 即可通过（强依赖仓库 `.git` 状态的测试会在无 `.git` 时自动跳过，其余测试全量运行，不影响 `npm run dev` 与零密钥回放）；完整 Git 克隆则会执行全部测试（当前 59 文件 777 项全部通过，三视口端到端 318 项通过 / 3 项既有跳过）。

## 可以做什么

| 用户任务 | 路径与结果 |
| --- | --- |
| 只有截图，先核对数字 | `/audit`：模型提取 ＋ 端侧 OCR 坐标锚定 ＋ 人工确认/更正 → 程序计算、公式与离线核稿单导出 |
| 一张图里有多条说法 | 主张独立确认、重算、会话记录和重置；缺少可复查依据时保留待核对；可一键带图升级进入来源核验 |
| 比较两张图或检查视觉失真 | 核对时间、单位和范围；柱状图支持像素级柱高标尺与手动框选校准；折叠工具箱支持饼图占比加总、多柱对比与折线坡度体检 |
| 核查一篇文章的多张配图 | `/audit` 单篇文章多图核查清单：最多 12 张配图批量建单、状态流转与合订 Markdown / 可打印 HTML 报告导出 |
| 核对图表和配文的来源 | `/source-audit`：主张拆解、SSE 实时轨迹、37 份统计局扩库检索（或 5 份基线）、口径对照、修订复查、4 场景真实历史回放与语音输入 |
| 修改一段配文并留存记录 | 逐处查看建议、理由和引用，主动采用；输入改变后旧结论进入历史；本机核验夹支持收藏归档并一键送入指纹验真 |
| 现场检验安全防线与检索消融 | 底部「安全防线与验真实验室」免密钥运行 5 大标签页：4 类提示词注入攻防、摘要 `fnv1a64` 指纹验真、37 份语料检索对比、MCP 2.0 协议试跑台与真实评测归档看板 |
| 把核验结果交给别人复核 | 结果区「分享这次核验」：复制纯文本摘要、下载 1080 宽长图，或一键导出结构化 Markdown / JSON 审计证据包 |
| 接入桌面 AI 客户端或浏览器右键核验 | `mcp/server.ts`（零新增依赖 stdio MCP 2.0，含 5 工具 2 资源，网页内同时提供 JSON-RPC 试跑台）与 `extension/`（图片＋选中配文右键核验，弹窗支持切公网 HTTPS） |

图中的数字相互一致，不能证明原始数据真实。来源核验只覆盖当前收录的资料，检索命中的材料还要核对是否适用。必要补证能力已实现，但是否追问取决于实际运行；新版视频中的缺口径案例仍为待核对，没有触发追问或恢复调查。

## 演示与提交材料

| 材料 | 当前入口 |
| --- | --- |
| 新版实机视频 | [6 分 38 秒有声 MP4](docs/submission/tuzheng-competition-demo-2026-10-28.mp4)，1080p / 30 fps；[技术检查](docs/evidence/final-video-2026-10-28/README.md)通过 |
| 配音 | [九段时间轴与完整讲稿](docs/submission/demo-2026-10-18/voiceover.md)、[章节 SRT](docs/submission/demo-2026-10-18/chapters.srt)；国赛重录用 [11 段配音稿 v2](docs/submission/demo-2026-10-18/voiceover-v2.md)、[章节 SRT v2](docs/submission/demo-2026-10-18/chapters-v2.srt)、[拍摄执行单](docs/submission/national-finals-2026/video-script-2026-11-30.md)（待重录） |
| 赛事技术文档 | [赛事技术报告 PDF](docs/submission/web-match-competition-report.pdf)、[HTML 源](docs/submission/competition-report.html)，随国赛最终主干重编，页数控制在 30 页上限内 |
| 国赛答辩文稿与追问 | [12 页可编辑 PPTX](docs/submission/national-finals-2026/tuzheng-national-finals-defense.pptx)、[5 分钟计时讲稿与 15 题追问手册](docs/submission/national-finals-2026/defense-script-and-qa.md) |
| 当前材料和人工待办 | [提交材料索引](docs/submission/README.md)、[交付包与第二环境回执](docs/submission/closeout/README.md) |
| 正式省赛提交 | [4页作品介绍](docs/submission/tuzheng-project-introduction.pdf)、[11月16日提交指南](docs/submission/formal-submit-guide-2026-11-16.md)；正式表单截止11月18日15:00，每队仅提交一次 |
| 公开视频 | [B站播放页](https://www.bilibili.com/video/BV1iKxF6bE3o/)，用户提供；页面标注6分39秒、1920×1080；不将平台转码文件当作本地MP4字节完全相同 |

2026-10-18 实录使用当前生产页面和 DeepSeek 官方真实请求：7 次模型 HTTP，用量完整。这段实录展示产品操作；模型效果评测、CI、人工验收和真实读者收益另有各自的记录，见[证据索引](docs/evidence/README.md)。

仓库目前保持私有开发态，将于最终提交前切回公开以支持匿名克隆评测；完整历史与材料清单见 [提交材料索引](docs/submission/README.md) 与 [交付更新](docs/submission/closeout/delivery-update-2026-10-28.json)。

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
