# 验证证据索引

按记录的版本、输入、执行方式和分母解释结果。截图与 HTTP 200 不能单独证明任务通过；本地测试和 CI 不代替负责人、设备或真实读者验收。

| 要核对什么 | 入口 | 可证明的范围 |
| --- | --- | --- |
| Apple 视觉令牌与浅暗色核验 | [2026-12-06 报告](../reviews/2026-12-06-apple-design-ui.md)、[36 屏与 24 组浅暗色清单](apple-design-2026-12-06/current/manifest.json)、[结构自检](apple-design-2026-12-06/current/screenshot-structure.json) | 四个路由 × 三视口 × 浅／暗 24 组与 12 组展开面板的逐节点对比度、触控高度、顶栏定位、横向溢出与旧色块检查，以及 36 张截图结构自检；0 次真实模型调用，不替代真机、读屏或真人读者研究 |
| 技术报告按当前主题重建 | [重建记录](formal-prep-2026-11-13/pdf-rebuild.json)、[核对表](../submission/formal-checklist-2026-11-13.md) | 截图脚本修复后重生成20张插图并重建18页PDF；逐节测量无溢出、第4/8/17页目视通过；未新增真实模型调用 |
| 81分后的网站验收与提升盘点 | [本轮评审](../reviews/2026-11-11-improvement-review.md)、[四路由与结果态截图](improvement-review-2026-11-11/) | 当前基线`53aaf82`的只读验收：479项单元、155项浏览器、生产构建与首屏焦点环、favicon、截图脚本失效的实测；模型调用0次，估分与提升项均为判断 |
| 11月15日上传前复核 | [今天报告](../reviews/2026-11-15-pre-upload-recheck.md)、[官网/表单/文件与运行证据](pre-upload-2026-11-15/) | 新远端版本与旧包差异、4/18页PDF、视频完整解码、离线回归及B站元数据；不是提交回执或新模型成绩 |
| 11月分享复核及正式材料 | [本轮报告](../reviews/2026-11-11-formal-submission-prep.md)、[验证记录](formal-prep-2026-11-11/validation.json)、[正式表单原文](formal-prep-2026-11-11/submission-form.txt) | 分享实际PNG下载、三视口回归及PDF/正式要求；无新真实模型调用，尚无正式回执 |
| h09修订与预指导准备 | [2026-10-29报告](../reviews/2026-10-29-pre-guidance-prep.md)、[两入口要求](submission-prep-2026-10-29/requirements.json)、[v2代理复核](submission-prep-2026-10-29/h09-v2-review.json) | v1不改、v2明确季调口径；表单与正式赛道已只读核对，介绍PDF及指南已准备，未上传或提交 |
| 12 题代理复核 | [2026-10-28 报告](../reviews/2026-10-28-holdout-agent-review.md)、[逐题 JSON](holdout-agent-review-2026-10-28/review.json)、[原页对照](holdout-agent-review-2026-10-28/source-verification.json) | 五个原页与 30 条资料数值重新核对；11 项通过，h09 季调口径待澄清。AI 代理复核，不是人员盲审、负责人签字或模型成绩 |
| 有声视频与第二环境确认 | [2026-10-28 视频检查](final-video-2026-10-28/README.md)、[交付更新](../submission/closeout/delivery-update-2026-10-28.json) | 有声文件通过解码和画面对应检查，用户最终接受绑定文件哈希；第二 Windows 为用户转述另一开发者已验收，原始报告未提供；负责人 12 题抽查另行完成 |
| 非视频收尾与公开访问 | [本轮报告](../reviews/2026-10-23-non-video-closeout.md)、[匿名访问](non-video-closeout-2026-10-23/anonymous-access.json)、[非视频记录](../submission/closeout/non-video-record-2026-10-23.json) | 用户提供的团队信息、指定远端 SHA 的公开访问、官网读取及离线检查；视频延期，第二环境/账单/负责人/平台仍分别待办 |
| 结构与材料收尾 | [整理报告](../reviews/2026-10-18-structure-closeout.md)、[文档/PDF 检查](structure-closeout-2026-10-18/document-verification.json)、[打包机制检查](structure-closeout-2026-10-18/package-verification.json) | 当前文档、材料指纹、离线回归及独立临时仓库打包；不构成固定提交包或人工验收 |
| 最新实录是否为当前网页操作 | [2026-10-18 视频证明](formal-demo-2026-10-18/video-verification.json)、[录制说明](../submission/demo-2026-10-18/README.md) | 本次 1080p 无声画面、原片映射、实际播放和动作；配音/最终人工走查待完成 |
| 最新官方调用与用量 | [请求核对](formal-demo-2026-10-18/accounting-verification.json)、[汇总](formal-demo-2026-10-18/summary.json) | 7 次实际 HTTP 与已知用量；是演示，不是盲审或稳定性结论 |
| 当前 UI 和离线回归 | [主线交付报告](../reviews/2026-10-18-main-delivery.md)、[靛蓝主题报告](../reviews/2026-10-18-evidence-room-indigo.md) | 对应版本的本地/API/替身浏览器、配色及配置端口检查 |
| 本机文件与环境配置 | [配置矩阵验收](model-config-env-2026-10-02.md) | 临时目录、假密钥、file/env 与默认/自定义端口；不是付费模型验证 |
| 来源核验及历史失败分母 | [可靠性整理](../reviews/2026-10-02-source-audit-reliability.md) | 历史原始记录、失败、阻塞和 replay 重统计；不升级为当前修复在线效果 |
| 冻结输入与正式执行方式 | [受控评测说明](../evaluations/candidate-runbook.md)、[三臂计划](../evaluations/) | 输入冻结、预算、逐请求账本与负责人抽查条件；准备不等于已执行 |
| 国赛无密钥回放（0 次模型调用） | [02 回放证据](national-finals-2026/02-replay/README.md) | 归档构建的历史回放：固定 `REPLAY_ID`、接口两次逐字节相同、未知 id 报 `REPLAY_NOT_FOUND`；是旧构建记录，不是本次模型调用 |
| 国赛材料冻结与哈希 | [03 材料证据](national-finals-2026/03-materials/README.md)、[manifest](national-finals-2026/03-materials/manifest.json) | 9 个交付文件的字节与 SHA-256、两份 PDF 逐轮重建记录、36 张截图的口径与结构自检；不证版式与文案对错，不替代逐张目视 |
| 国赛检索三臂对照 | [04 RAG 证据](national-finals-2026/04-rag/README.md)、[对照数据](national-finals-2026/04-rag/retrieval-comparison.json) | 固定资料库与固定题目上的离线对照（hybrid/legacy/无检索），0 次模型调用；结果只在这个固定对照集上成立，不外推为通用提升 |
| 国赛读者验证材料 | [05 读者材料包](national-finals-2026/05-agent-reader/README.md) | 协议、任务单、同意要点与记录模板；**真人会话未开始**，目录里没有研究结果 |
| 国赛演示走查与打包复验 | [06 走查](national-finals-2026/06-demo-walkthrough/README.md)、[干净环境与打包](national-finals-2026/06-cleanroom-submit/README.md) | 三档视口的机器路径计时（不是人讲稿时长）、干净环境门禁复验、国赛包逐轮重建与 `--check` 校验 |
| 中断探索和旧网关未知请求 | [核账交接](../submission/closeout/accounting-handoff.md)、[原收尾核对](../submission/closeout-2026-10-15.md) | 12 次确认执行与第 13 次送达/用量未知分别保留；不按零费用处理 |

日期目录里的 `before`、`review-*`、`current` 是同一工作项的不同轮次，不相加成独立用户试验。模型替身、团队自制图片和静态首页示例在说明中明确区分。独立审阅、产品路径演示、正式评测和人工签字分别保留各自状态。

整理新材料时增加日期报告及本索引链接，保留原始 JSON/JSONL、失败运行、指纹和停止原因。当前进度在[路线图](../PHASES.md)，最终提交待办在[材料清单](../submission/README.md)。
