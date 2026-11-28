# 06：干净环境复验、最终提交与回执

Status: in_progress（2026-11-28 自动化部分已完成，人工项见下）
Blocked by: 03、04、05
规格：[国赛提交计划](../map.md)

## 目标

在干净目录从固定提交包安装、启动并验证主路径，完成最终材料检查和真实提交；保存回执，形成军训期间无需继续开发的只读应急包。

## 前置

- 03 的材料已冻结并与候选 SHA 一致。
- 04、05 的提交范围已冻结；未稳定项已退出。
- 负责人已核对最新官方通知、真实 UID、手机号、网盘和公开视频链接。

## 范围

1. 在全新临时目录解压固定包，严格按 README 执行安装、启动和关键路径验证。
2. 检查包内无真实 API Key、个人敏感字段、依赖目录、缓存、本机绝对路径和未授权素材。
3. 复跑材料、文档、构建、类型和相关测试；记录 Node、npm、Windows 版本与提交 SHA。
4. 准备最终上传清单、5 分钟和 3 分钟答辩稿、技术问答、离线演示和双备份索引。
5. 保存真实提交回执、最终版本和哈希；未取得回执时明确标记“待提交”。

## 验收

- [x] 干净目录按 README 可安装、构建、启动，无密钥回放和主路径可用。
      → 2026-11-28 仓库外导出 `8728cbb` 固定包（352706663 字节 / `5f78d92b…`）解压后 `npm ci`／typecheck／build 全部 0；回放接口 200、e2e 10 passed / 2 skipped、0 次模型调用。证据：[06 README](../../../docs/evidence/national-finals-2026/06-cleanroom-submit/README.md)。
- [x] 固定包 SHA-256、manifest、文件字节数与候选一致；旧包不被覆盖。
      → 导出后复算两次同值；9 项交付材料按 manifest 逐项复算 `checked 9 bad 0`。
- [x] 包内无真实密钥、手机号、邮箱、本机用户路径、缓存和无关大文件。
      → `sk-` 0 命中、手机号 0 命中、邮箱仅 `example.com` 占位、本机真实账户 0 命中、node_modules/dist/缓存/.env 均 0、>20MB 仅交付视频。
- [x] 类型检查、单元测试、构建、材料与文档检查通过；浏览器测试按候选范围通过。
      → `npm test` 在无 `.git` 的导出包首轮 7 failed（`fatal: not a git repository`），补 `.git` 后 **488 项全绿**，真实仓库定向复跑 14 项通过；未改代码。浏览器：source-audit 45 项、全量 e2e 174 通过 / 3 既有跳过。
      交付前提：这条 git 依赖已写进根 `README.md`「评审获取方式」、`docs/DEVELOPMENT.md`「离线检查」与上传清单第 6 节，评委按 ZIP 解压后不会被 7 项红误导。
- [ ] 材料、视频、截图和 README 与固定 SHA 一致；未入镜能力有明确边界说明。
      → 材料与哈希已一致；但正式视频为 2026-10-29 生成，未展示 2026-11-28 的轨迹面板改造，属人工待办（见上传清单第 2 节）。
- [x] 最终上传清单逐项有实际值；没有的值保留待办，不填示例。
      → 清单已建（`docs/submission/national-finals-2026/upload-checklist.md`）：9 项交付文件的字节与 SHA-256 全部为实测值（root 用 `node crypto` 按 manifest 复算 `checked 9 bad 0`），12 条人工待办每条写明「现在缺什么／谁做／拿到什么算完成」，UID、手机号、网盘链接、回执一律写「待办」，无示例值。第 6 节另补 ZIP 快照的 git 前提（无 `.git` 时 `npm test` 红 7 项，`git init` 后 488 项通过）。
- [ ] 官网实际提交成功并保存回执截图/文件；没有真实回执时不得写“已提交”。
- [ ] 军训期间应急包可用：PDF、视频、源码、离线回放、答辩稿、联系人和回执索引。
      → 2026-11-28 已建 [应急包备忘](../../../.scratch/national-finals-2026/emergency-kit.md)：手机要存的四份答辩材料、六份演示备份的实际字节、无网络时的回放路径（`/source-audit?replay=product-live-2026-10-13`，0 次模型调用）、现场三句禁忌表述、回执与联系人口径。仍缺：真实回执文件、应急联系人姓名与电话（由负责人填），以及**仓库当前为 PRIVATE** 导致手机可能打不开仓库这一项处置决定。

## 国赛打包脚本（2026-11-28 落地）

- 脚本：`docs/submission/closeout/create-nationals-package.py`（632 行，Python 3 标准库，不联网、不调用模型）。三模式：默认 `--build`（要求工作区干净）、`--local-test`（允许脏工作区，校验清单写 `localTest: true` 与 `readyForCloudUpload: false`）、`--check <目录>`。
- 不硬编：材料路径、字节与 SHA-256 全部从 `docs/submission/materials.json`、`03-materials/manifest.json`、`docs/evidence/final-video-2026-10-28/video-verification.json` 现读；脚本内 0 个硬编码哈希、0 个官方截止日期（`officialDeadline: null` 并附「以官方最新通知为准」说明）；不写 UID、手机号、邮箱、网盘链接与提取码。
- 包内八文件沿用上传清单第 5 节命名（`01_图证作品介绍.pdf` … `08_图证作品说明书.pdf`），`04_图证完整源码.zip` 为 `git archive HEAD`（1467 条目 / 352737374 字节 / `e063527d…f14e3f67`，包内 `.git`、`node_modules`、`dist`、`.cache` 计数均 0）。
- root 独立实测：`--local-test` 包 392749287 字节 / `1ee642b37c7df8f4f5fcd6c32e7990e8aca2ae38fde23896c5e0de281a01f393`，`--check` 13 项全通过；两次自行篡改（外层 ZIP 加 1 字节、内层成员改字节）均退出码 1 且报出具体不一致项；`py_compile` 0；`npm run docs:check` 0。
- 修正两个真实缺陷：Windows 文本模式把 05/06/07 写成 CRLF 导致自检哈希不符（改为按字节写）；`--label` 目录名缺分隔符（`…2026-11-28tamper`）。
- 仍不覆盖：真实赛事系统上传、官方截止日期核对、评委验收、第二台机器复验；包只证明「八个文件的字节与 SHA-256 与校验清单一致，源码包对应清单记录的提交」。
- 2026-11-28 16:35 新增 `npm run verify:demo`（`scripts/verify-demo-walkthrough.mjs`）：7 步无密钥回放走查，root 连跑三次 1071／1498／1382 ms 全通过，0 次 investigate、0 次外部请求；它只证明机器路径通畅，P0「演示路径 5–8 分钟」仍待负责人掐表彩排。证据在 `docs/evidence/national-finals-2026/06-demo-walkthrough/`。
- 2026-11-28 14:35 在干净工作区（HEAD `1db3708`）用默认 `--build` 重建：包 392782514 字节 / `c501438d0b6251a58ecf82a0057de2cb540c4be771b3551fc9e04225e1ae23aa`，源码包 352770969 / `28df7012f80ae8dd34a3e177b11b401726b3b4dadb0bf33eb8265ab5d314970b`（1474 条目，因新增 `e2e/navigation.ts` 比上一轮多 1 条）；`--check` 13 项全通过；01/02/03/08 四份交付件的字节与哈希与上一轮完全相同，只有源码包随提交前移而变化。推送后 CI run `46116794964` 结论 success。
- 2026-11-28 17:19 在干净工作区（HEAD `c06a8b0`，检索默认切换后）再用默认 `--build` 重建：包 **392802028 字节 / `ea4774d85bea84d1a02de2a6f1acc890d99035166ca6f4a6f6022ac75fc20241`**，源码包 **352790483 / `48eff9b2bf646c329367a10ae1822f8b8920a185f1c0abca575eb3d991a3537e`（1478 条目）**；`--check` 13 项全通过。01/02/03/08 四份交付件第三轮依旧字节一致。**注意 `05_运行与提交说明.md`（2880 / `d1fdaaa3…24e6`）与 `06_评审意见落实说明.md`（2758 / `f773739c…c199b`）的哈希每轮都变**，因为内容里含构建时的提交号，不能当稳定资产引用。推送后 CI run `46129514983` 结论 success。

## 证据与回退

- 证据目录建议：docs/evidence/national-finals-2026/06-cleanroom-submit/。
- 任一步失败时回到上个已验证固定包，不修改历史包；修复后重新打包并重新计算全部哈希。
- 12 月 16 日完成提交，12 月 17 日只处理入口或上传异常；不把最后一天当开发日。
