# 国赛提交计划：图证（2026-12）

状态：进行中。建立于 2026-11-28。本轮只建立计划、任务和提交基线；计划或测试基线不等于功能已完成。

## 已确认事实

- 用户报告：省赛 **82 分、二等奖**，已晋级国赛；原始成绩回执尚未进入仓库，本文件不代填。
- 团队内部死线：**2026-12-16 完成提交，2026-12-17 只做最后异常处理**；之后全员军训，不能再依赖持续开发。
- 仓库所载赛事文档 [国赛安排](../../docs/competition/AI-WEB网页开发挑战赛文档.md) 写的是报名 2026-12-10 至 2026-12-21、作品截止 2026-12-27。它与团队死线不一致，**以 12 月 17 日为内部死线**；同时把“核对最新官方通知与提交入口”列为人工前置，不把仓库旧规则冒充最新通知。
- 本轮开始时本地为 `64f062b`；按更新后的定时任务前置同步远端后，已快进到 **`db269e9ab658263203a6972a99d6d21c16eae52d`**（含 `7e2620e` 11 月 15 日上传前复核、`db269e9` 11 月 16 日作品说明书）。分支 `main`，工作区除本轮任务文件外无改动。
- 远端最新材料记录：11 月 15 日复核覆盖 479 项单元、155 项浏览器（1 项既有跳过）、四组配置、23/23 样例与 18/18 图片；11 月 16 日新增 10 页作品说明书 PDF。截至 11 月 16 日仓库记录“正式提交回执尚未提供”；用户本轮报告省赛 82 分、二等奖并晋级国赛，原始成绩回执仍未提供。
- 外部定时任务前置引用的 docs/planning/national-2026-12-17-plan.md、docs/status.md、docs/tasks/pending.md 在 `db269e9` 中不存在。本轮不伪造这些文件，继续以本任务板和 docs/PHASES.md 为准；后续若远端出现，以远端最新版本优先。
- 本机基线环境：Windows（MSYS_NT-10.0-26200），Node `v26.8.1`，npm `11.19.0`。
- 当前代码仍是**非流式**调查路径；资料库只有少量可核查条目；省赛后计划中的 RAG 改进、无密钥回放和实时轨迹尚未按本轮基线验收。以下任务按“待实现/待验收”记录，不按已交付记录。

## 本轮基线结果（2026-11-28 00:54，Asia/Shanghai）

命令：`npm run typecheck && npm test && npm run build && npm run docs:check && npm run verify:materials`

本轮先在 `64f062b` 执行一次；按更新后的定时任务前置快进到 `db269e9` 后复跑。下表是同步后结果，初次结果保留在任务 01。

| 检查 | 实测结果 | 状态 |
| --- | --- | --- |
| 类型检查 | web、server、e2e 三套 tsconfig 均通过 | 通过 |
| 单元测试 | 30 个文件、479 项通过、0 失败（5.84s） | 通过 |
| 生产构建 | Vite 63 模块 + 服务端 tsc 均通过 | 通过 |
| 文档检查 | 194 份文档、973 条本地链接、0 缺失 | 通过 |
| 材料核对 | 157 项；正式视频 398.233 秒、至少 1080p、1 条音轨，SHA 与归档一致 | 通过 |
| 模型调用 | 0 次请求 | 边界记录 |

本轮**未运行**浏览器 e2e，未做真实模型调用，未部署公网，未做第二台设备复验。它们分别属于后续任务，不能用本轮基线替代。

## 目标与非目标

### 目标

1. 保持一条可复现的主线：`图表截图 → 图内检查 → 主张与口径识别 → 工具检索/计算 → 来源对照 → 证据卡 → 人工确认/重算 → 分享结果`。
2. 让没有 API Key 的评委也能看到完整、明确标注为回放的结果页，并看见 AI 工具选择和停止原因。
3. 用可重跑的检索对照证明 RAG 改进，而不是只增加资料数量或技术名词。
4. 在 12 月 16 日前形成固定提交包；材料、视频、代码和证据版本一致。

### 非目标（本轮不承诺）

- 不重写框架、不更换产品主线、不为了凑评分项增加无关模块。
- 不把公网部署、MCP、流式动画作为 P0；只有主干稳定且能实测时才纳入。
- 不虚构真实读者研究、真实模型增益、第二台设备验收或赛事回执。
- 默认不发起付费模型调用；需要真实模型证据时单独授权并记录次数。

## 评分映射与优先级

| 评分维度 | 权重 | 本轮抓手 | 优先级 |
| --- | --- | --- | --- |
| AI 技术深度 | 35% | 工具选择轨迹、RAG 对照、来源适用性、停止与兜底 | P1 |
| 创新性 | 25% | “只凭截图也能分级核验”的交互与证据边界 | P0/P1 |
| 前端工程质量 | 10% | TypeScript、组件边界、构建与回归稳定 | P0 |
| 实用性 | 10% | 无 Key 体验、清晰的问题定义与可复核结论 | P0 |
| 用户体验 | 10% | 主路径、移动端、失败状态、可读性 | P0 |
| 社会价值与商业潜力 | 10% | 已有来源核验能力，不新增未经验证的商业声明 | P2 |

## 任务板

| 编号 | 任务 | 状态 | 阻塞于 |
| --- | --- | --- | --- |
| [01](issues/01-baseline-and-deadline.md) | 核对要求、建立国赛任务板与质量基线 | completed | 无 |
| [02](issues/02-stable-replay-path.md) | 稳定主路径与无密钥回放 | completed（2026-11-28，[证据](../../docs/evidence/national-finals-2026/02-replay/README.md)） | 01 |
| [03](issues/03-materials-freeze.md) | 重建并冻结提交材料 | in_progress（2026-11-28 完成核对、冻结清单、36 张当前主题截图与两份 PDF 重建；有声视频重录、逐张目视确认、网盘/UID/回执仍为人工项，[证据](../../docs/evidence/national-finals-2026/03-materials/README.md)） | 02 |
| [04](issues/04-rag-upgrade.md) | RAG 改进与可复核对照实验 | completed（2026-11-28，[证据](../../docs/evidence/national-finals-2026/04-rag/README.md)） | 02 |
| [05](issues/05-agent-trace-and-reader-ready.md) | Agent 工具轨迹与真实读者材料准备 | completed（2026-11-28 界面侧：类别徽标／三档状态／分码失败说明／回放兼容，e2e 45 通过；材料侧：[05 读者材料包](../../docs/evidence/national-finals-2026/05-agent-reader/README.md) 六份文件，真人会话为负责人待办） | 02 |
| [06](issues/06-cleanroom-and-submit.md) | 干净环境复验、最终提交与回执 | in_progress（2026-11-28 自动化复验与国赛打包脚本完成，[证据](../../docs/evidence/national-finals-2026/06-cleanroom-submit/README.md)；回执／UID／网盘／第二台电脑仍为人工项） | 03、04、05 |

2026-11-28：02 已完成本地实现与实测，回放入口保留；03/04/05 可开始。

2026-11-28：03 的「核对 + 冻结清单 + 当前主题截图」已完成（verify:materials 157 项、docs:check 197 文档/998 链接、9 个交付文件 SHA-256 入证据目录；fixer 生成 36 张截图，manifest version f1cae86…，failedScreens 0）。重建 PDF、重录有声视频、逐张目视确认仍未执行，属人工待办；赛事报告正在由 designer 更新 04 检索章节。

2026-11-28：04 完成离线三臂对照。hybrid 9/9 Top-1、9/9 引用正确、9/9 段落级、4/4 口径冲突可见、0 次错误确定性；legacy 6/9、0/4 冲突可见、2 次错误确定性；no-retrieval 全 0。全量 488 项单测、构建、source-audit e2e 36 项、197 文档/994 链接通过；0 次模型调用。默认仍为 legacy，设置 `SOURCE_RETRIEVAL=hybrid` 才启用新路径。

2026-11-28 总门禁（`4481142` + 03 未提交文档/截图）：`npm test` 32 文件 / **488 项通过**；`npm run build` 通过；`npm run typecheck` 通过；`npm run test:e2e -- e2e/source-audit.spec.ts` **36 项通过**；`npm run docs:check` 197 文档 / 998 链接 / 0 缺失；`npm run verify:materials` 157 项通过，0 次模型请求。

2026-11-28 03:40 复跑门禁（含轨迹面板前端改动与材料重建）：`npm run typecheck` exit 0；`npm test` 32 文件 / **488 项通过**；`npm run build` exit 0；`npm run test:e2e -- e2e/source-audit.spec.ts` **45 项通过**（15 用例 × 3 视口，新增 3 个轨迹用例）；`npm run test:e2e -- e2e/source-replay.spec.ts` 10 通过 / 2 既有跳过；`npm run docs:check` 197 文档 / 1004 链接 / 0 缺失；`npm run verify:materials` 157 项通过，0 次模型请求。PDF（基线 `6d7afb7`）：赛事报告 18 页 / 1680790 字节 / `b9eff99c466fd182…`，技术报告 25 页 / 1651675 字节 / `90810f1c40bec7e8…`。代码已提交：`26b5be6` 轨迹面板、`6d7afb7` 材料冻结。

2026-11-28：专家子代理通道已恢复。fixer 已成功生成 36 张当前主题截图；designer 正在更新赛事报告；一次 explorer 因系统提前停止，无产出。03/04 的收口由 root 完成，05 的界面改动仍留给 designer。

2026-11-28 04:30：交付前提已写入文档并推送。`git archive` 导出的包不含 `.git`，直接 `npm test` 会红 7 项（`fatal: not a git repository`，来自 `tests/candidate-preflight.test.ts` 与 `tests/source-audit-recording.test.ts` 读仓库状态），补 `git init && git add -A && git commit` 后 488 项全绿、未改代码；该前提已进根 `README.md`「评审获取方式」、`docs/DEVELOPMENT.md`「离线检查」与上传清单第 6 节。同轮把 `docs/submission/README.md` 的候选改为 `038d3b4`、门禁数字改为全量 e2e 174 通过 3 跳过 / 208 文档 1095 链接、技术报告行改成本轮实测 18 页 1680790 `b9eff99c…`、代码访问行注明实测为 PRIVATE；manifest 与上传清单同步重算（九项 node crypto 复算 `checked 9 bad 0`）。`npm run docs:check` 208 份 / 1095 链接 / 0 缺失，`npm run verify:materials` 157 项。已推送：`038d3b4`、`16f2b9d`、`76e2311`、`2b3d7f7`。上传清单第 6 节与本段同时记下同一条前提；军训期间用的[应急包备忘](emergency-kit.md)已建（手机要存的四份材料、六份备份、无网络回放路径与三句禁忌表述）。

状态定义：`needs-info` 需要外部信息；`ready-for-agent` 规格完整可执行；`in_progress` 正在做；`completed` 仅在所有验收项有实际证据后使用；`ready-for-human` 必须由负责人完成。

## 日期与门禁

| 日期 | 门禁 | 通过条件 |
| --- | --- | --- |
| 11-28 至 11-30 | 基线与任务板 | 全量离线基线有记录；最新通知差异已登记 |
| 12-01 至 12-03 | P0 稳定体验 | 无 Key 回放、主路径、异常和移动端有实测 |
| 12-04 至 12-07 | RAG 改进 | 对照实验可重跑，引用 URL/日期/段落可核对 |
| 12-08 至 12-10 | 技术证据收口 | 工具轨迹、读者材料、回归全部有证据 |
| 12-11 | 功能 Go/No-Go | 不稳定项退出提交版；此后只修阻断 |
| 12-12 至 12-13 | 材料重建 | 视频、PDF、截图与代码一致；人工项明确列出 |
| 12-14 | 干净环境 | 新目录按 README 可安装、启动和回放 |
| 12-15 | 材料冻结 | 固定包、manifest、SHA-256 完成 |
| 12-16 | 提前提交 | 最终上传清单和真实回执 |
| 12-17 | 最后异常处理 | 只处理入口/上传问题，不开发新功能 |

## 人工前置与外部依赖

- 核对国赛最新官方通知、报名入口和最终截止日期（仓库文档与研究团队死线冲突，尚未由负责人确认）。
- 提供真实 UID、联系人手机号、网盘链接、公开视频播放页；仓库不写个人敏感字段。
- 真实模型调用的费用与次数授权；本轮基线只做离线验证。
- 有声视频的最终看听与确认、第二台 Windows 验收、真人读者研究。
- 赛事官网实际提交与回执；未取得回执不得写成“已提交”。
- 最新官方通知、提交入口和真实字段仍由负责人核对；仓库文档与外部定时任务前置都不能替代官方页面。

## 证据与边界

- 计划、实现、实测、负责人验收四种状态分开记录；测试失败保留原始输出。
- 所有模型路径默认离线拦截或替身；真实模型调用次数、日期和上下文单独记录。
- 索引、引用和数值结论必须能回到原图、原句或公开来源；缺少适用来源时不作确定性结论。
- 本计划中的日期和任务不是赛事官方承诺；赛事规则以最新官方页面为准。

## 回退原则

- 每个任务开始前记录当前提交 SHA 和可运行命令；失败时回到上一个已验证候选，不重写 Git 历史。
- RAG 或 Agent 改动无法稳定复现时，提交版保留已验证的旧路径，新实现留在分支/任务记录中。
- 材料冻结后只允许阻断修复；任何改动都必须重新测试、重打包并更新哈希。
2026-11-28 04:00 干净环境复验（任务 06，fixer 专家执行 + root 复核）：在仓库外 `git archive --format=zip --prefix=tuzheng/ 8728cbb` 导出固定包 **352706663 字节 / SHA-256 `5f78d92be107e0a4abfe4346a5e52ef75ad7ec409d5301f7988a9a68ca5b3355`**（root 独立复算一致），解压 1323 文件 / 385M、不含 `.git`。`npm ci` 0、`typecheck` 0、`build` 0（vite 63 modules）、`docs:check` 0、`verify:materials` 0（157 项）。`npm test` 首轮 **1**（7 failed / 481 passed），失败全是 `fatal: not a git repository`——`tests/candidate-preflight.test.ts` 与 `tests/source-audit-recording.test.ts` 按设计读仓库状态；`git init` 后 **488 项全绿**，真实仓库定向复跑 14 项通过，未改代码。回放 `GET /api/source-audit/replay?id=product-live-2026-10-13` → 200 / 11734 字节，未知 id 404 `REPLAY_NOT_FOUND`，e2e 10 passed / 2 skipped，**0 次模型调用**。泄漏扫描：`sk-` 0 命中、手机号 0 命中、邮箱仅 `example.com` 占位、本机真实账户 0 命中、node_modules/dist/缓存/.env 均 0、>20MB 仅交付视频。详见 [06 证据](../../docs/evidence/national-finals-2026/06-cleanroom-submit/README.md)。

2026-11-28 04:01 root 补测回放可重复性：连续两次 `curl` 回放接口，两次均 **11734 字节、SHA-256 `524ed7a4…` 逐字节相同**；归档源文件 `docs/evidence/product-live-demo-2026-10-13/source-result.json` 的 SHA-256 为 `2bfad4f622618019d9f2f0a7ee16aa72975a458918bff512cc7b93e8c6008fa3`。两者值不同属正常：接口返回的是页面装载对象，归档文件是原始记录体。由此确认 02 与 05 稿里「两次重跑输出字节一致」对**回放接口**成立。

2026-11-28 04:02 更正一处表述范围：`docs/evidence/national-finals-2026/04-rag/README.md` 的可重复性段落与 `docs/submission/national-finals-2026/qa-prep.md` 第 4 题补上限定——检索对照的「字节一致」只指**同一提交、同一工作区内连跑两次**；整份记录与冻结版并不逐字节相等，8 个顶层键中 `code`（commit/dirty/status 快照）必变，其余 `summary`／`execution`／`inputs` 逐字段相同。

2026-11-28 04:22 补充一条交付前提（root 实测）：`git archive` 导出的固定包不含 `.git`，直接跑 `npm test` 会 7 项失败（`fatal: not a git repository`），全部来自 `tests/candidate-preflight.test.ts` 与 `tests/source-audit-recording.test.ts` 按设计读取仓库状态；补 `git init && git add -A && git commit` 后 488 项全绿，未改代码。已要求把这条前提写进根 `README.md` 的「评审获取方式」、`docs/DEVELOPMENT.md` 的「离线检查」与上传清单第 6 节，避免评委按 ZIP 解压后误判。这不是缺陷，回放与 `npm run dev` 不受影响。

2026-11-28 10:49 应用答辩材料核对意见（root 执行；explorer 只读核对回报 4 条 A 级、8 条 B 级）：A 级三条成立并已改——`qa-prep.md` 的 `traceable` 判定改指 `shared/source-audit.ts:230`（原写 232 行）、`upload-checklist.md` 两处仍挂旧 SHA 并称「写作本文件时 git rev-parse HEAD 实测」的句子改为「写作时 main，不把固定 SHA 断言成当前 HEAD」；第四条称技术报告 PDF 为 1632832 字节，**root 实测 1651675 / `90810f1c…`，该条不成立、未采纳**。B 级八条全部处理：折叠摘要出处改指任务 05 记录与 `docs/evidence/product-live-demo-2026-10-13/source-result.json`；段落级字段改指 `shared/source-retrieval.ts` 的 `paragraphOf()`；`PHASES` 的「局限一节」改指「最近可核查的交付」表边界列与「下一步与阻塞」段；45 项与「10 通过 2 跳过」补上真实出处；截图视口 1440 注明是脚本桌面档、与 e2e 320/390/1280 不同组；文档计数改为不写死、以 manifest `verifier` 当次值为准；`03-materials/README.md` 的 `README.md` 行旧哈希 10097/`128a7273…` 改 10452/`de77ef38…`。另把 `docs/PHASES.md`、`docs/submission/README.md` 里写死的文档份数与链接数改成「0 缺失 + 当次实测值」，避免每次新增文档都要改多处。门禁复跑：`npm run docs:check` 209 份 / 1103 条链接 / 0 缺失；`npm run verify:materials` 157 项、0 次模型请求；manifest 九项复算 `checked 9 bad 0`。

2026-11-28 11:10 国赛打包脚本落地（fixer 专家执行 + root 独立复核）：新增 `docs/submission/closeout/create-nationals-package.py`（632 行，Python 3 标准库，不联网、不调用模型），三模式 `--build` / `--local-test` / `--check <目录>`；材料路径、字节与 SHA-256 全部从 `docs/submission/materials.json`、`03-materials/manifest.json` 与 `docs/evidence/final-video-2026-10-28/video-verification.json` 现读，脚本内 **0 个硬编码哈希、0 个官方截止日期**，绕开省赛包对 `formal-submit-guide-{date}.md` / `reviewer-feedback-{date}.md` 的依赖；源码包用 `git archive --format=zip HEAD`，输出落在被忽略的 `.cache/nationals-package-日期/<提交>/`。root 实测：`python -X utf8 -m py_compile` 0；`--check` 对 `--local-test` 产物（`.cache/nationals-package-2026-11-28/c588e81…/`，包 392749287 字节 / `1ee642b37c7df8f4…`）**13 项逐条通过**（8 个文件名集合、CRC、7 项 SHA-256、旁注哈希、源码提交与 HEAD 一致、`formSubmitted: false`、`officialDeadline: null`、`modelRequests: 0`）；在包副本上另做两次独立篡改——外层 ZIP 追加 1 字节 → 退出码 1 报「旁注 ZIP SHA-256 不符」（记录 `1ee642b3…`，实际 `3c166bf8…`）；重写 ZIP 把 `08_图证作品说明书.pdf` 追加 1 字节 → 退出码 1 报「2 项问题」（清单 775514/`0d013daf…` 实际 775515/`11b7200a…`，旁注同时不符）。证据 `docs/evidence/national-finals-2026/06-cleanroom-submit/nationals-package-2026-11-28.json`（193 行）与同目录 README（63→109 行）。**未覆盖**：真实赛事上传、官方截止日期核对、评委验收、第二台机器；`.cache` 下自测包约 375 MB 已被忽略，可随时删。

2026-11-28 13:30 远端巡检（root 执行，用户指令「浏览远端仓库把问题解决先」）：本地与 `origin/main` 同为 `9fb976b`（`git rev-list --left-right --count origin/main...HEAD` = `0 0`）。CI run `46102561317` 在 `9fb976b` 上 `success`，唯一 `skipped` 是「上传 Playwright trace」（无失败产物即跳过）；另 5 个 run 为 `cancelled` 是 `.github/workflows/ci.yml` 的 `concurrency: cancel-in-progress: true` 所致，不是失败。仓库实测 `isPrivate: true`、`diskUsage 284667` KB、`pushedAt 2026-11-28T03:22:40Z`、无 open issue、PR `#22`–`#31` 全部 MERGED。**网络**：直连 `github.com` 解析到 `20.205.243.166` 时 TLS 超时（`Recv failure: Connection was reset`），本机所有外网须走 `http://127.0.0.1:17890` 代理（`curl -x` 探 `https://github.com/` 返回 200）；已写入仓库本地配置 `git config --local http.proxy http://127.0.0.1:17890`，`git ls-remote` 恢复可用。`npm audit` 11 项（critical 2 / high 6 / moderate 3），`--omit=dev` 6 项（high 5 / moderate 1、critical 0）；受 `samples/holdout-v2/manifest.json` 的 `package-lock.json` 冻结锁约束，赛事前不改依赖。仓库卫生：根目录此前无 `.gitattributes`，`core.autocrlf=true` 导致 99 个已跟踪文件带 `w/crlf`（`i/lf w/crlf` 96 个、`i/crlf w/crlf` 3 个，索引侧仍是 LF）；`samples/holdout-v1|v2` 自带 `-text`，两包 74 个冻结文件按磁盘字节复算 `74 ok 74 bad 0`。处置方案已按硬约束派给 fixer（新建根 `.gitattributes` 只声明二进制、`LICENSE` 保留所有权利、改 `README.md` 第 61 行的 PUBLIC 表述、新增 ADR 0003、新增本目录 `remote-audit-2026-11-28.md`）。

2026-11-28 13:45 巡检修复落地并推送（root 执行）：新增根 .gitattributes（只声明二进制类型，刻意不写 text/eol 规则，避免把 docs/submission/README.md 从磁盘 10452 字节改成 10378 字节而推翻冻结哈希）、LICENSE（保留所有权利，声明 samples/ 与 docs/evidence/ 的第三方归属）、docs/adr/0003-local-first-security-posture.md（赛前不升依赖／可见性只写实测／许可证保留／暂不开 Dependabot）、docs/evidence/national-finals-2026/06-cleanroom-submit/remote-audit-2026-11-28.md（CI 归因、仓库元数据、npm audit 11 与 6 项、换行分布、冻结包两包 74 文件复算），并把 README.md 第 61 行的 PUBLIC 表述改为「该结论只对应当时远端 4d37f74，2026-11-28 实测为 PRIVATE」。改动落地后门禁复跑：npm run docs:check 211 份文档 / 1106 条本地链接 / 0 缺失；npm run verify:materials 157 项、398.233 秒、0 次模型请求；npm run typecheck 退出 0（web/server/e2e 三套）；npm test 32 文件 / 488 项通过（3.90s）；npx vitest run tests/holdout-evaluation.test.ts 11 项通过；git status --porcelain 恰好 6 条，没有出现批量 CRLF 改写。提交 be19354（6 文件 / +218 / -1），经本机代理 http://127.0.0.1:17890 推送到 origin/main（9fb976b..be19354），git rev-list --left-right --count origin/main...HEAD = 0 0。仍未解决且需负责人决定：仓库是否重新公开、是否开启 Dependabot；npm audit 11 项按 ADR 0003 留到赛后再升。

2026-11-28 14:30 CI 偶发失败定位与 e2e 挂载兜底（root 定位 + fixer 执行）：`de5edae` 的 run `46113657380` 唯一失败项是浏览器 e2e 的 390px 用例「现场改配文后旧结论立即失效转为历史，迟到响应不复活它」，报 `waiting for getByTestId('load-source-sample')` 超时。从 CI artifact 的 playwright-trace 里读到根因：`GET http://127.0.0.1:5173/evidence-room.css` 返回 `net::ERR_NO_BUFFER_SPACE`（status -1），而 `web/main.ts:4-6` 的三条 CSS 是模块图 import，任一条取不回来应用就不完成挂载，按钮永不出现——是 runner 上浏览器资源缓冲耗尽的抖动，不是产品逻辑问题。旁证：本地 `--repeat-each=2` 与整个 390px project 共 30 项全绿；CI 上 `gh run rerun --failed` 即 success。处置：新增 `e2e/navigation.ts`，`gotoSourceAudit(page, path = "/source-audit")` 用「样例按钮 15 秒内可见」判挂载，失败 `page.reload()` 重试 2 次，用尽后原样抛最后一次断言错误（不改断言口径、不改 60 秒 timeout、trace 仍 retain-on-failure）；`openSourceAuditWithSample` 供 12 处起点复用。全部 12 处 `page.goto("/source-audit…")` 已改走 helper（source-audit 2、source-share 1、source-replay 3、source-entry 3、evidence-room 4，含两处 `?sample=` 深链）；首页 `/`、`/settings`、`/audit?sample=multi-claims` 不动。**兜底边界**：只覆盖「整页没挂载」，挂载后资源失败（样例图、replay 接口、分享长图）照旧失败；同一资源持续失败时重载无效；最坏吃掉约 45 秒用例预算；判据是按钮可见，若按钮先于样式表渲染会提前通过。门禁复跑：`npm run typecheck` 0；`npm run test:e2e` 全量 **174 passed / 3 skipped（2.2m）**；`npm run docs:check` 211 份 / 1106 条链接 / 0 缺失；`npm run verify:materials` 157 项、0 次模型请求；`grep -rn 'page.goto("/source-audit' e2e/` 现为 0。

2026-11-28 14:40 提交 `1db3708` 并重建国赛包（root 执行）：`git push origin main` 经本机代理成功（`de5edae..1db3708`），CI run `46116794964` 在 `1db3708` 上 **success**（verify 19 步：18 通过、1 skipped 为无失败产物时的 trace 上传）。工作区干净后直接用默认 `--build` 重建，不再需要 detached worktree：包 **392782514 字节 / `c501438d0b6251a58ecf82a0057de2cb540c4be771b3551fc9e04225e1ae23aa`**，源码包 352770969 / `28df7012…4970b`（1474 条目，比上一轮多 1 条因新增 `e2e/navigation.ts`）；`--check` 13 项全通过。01/02/03/08 四份交付件取自 03 材料冻结清单，本轮只改 `e2e/`，字节与哈希与上一轮完全相同。证据已写入 `docs/evidence/national-finals-2026/06-cleanroom-submit/README.md`（新增「在提交 1db3708 上的重建」一节）与同名 JSON 的 `rebuildOnCleanHead` 键。仍不覆盖：真实赛事上传、官方截止日期核对、评委验收、第二台机器复验。`py_compile` 会在 `docs/submission/closeout/` 留下 `__pycache__/`，默认 `--build` 会因工作区不干净拒绝，删掉即可。

2026-11-28 16:35 演示路径走查落地（root 复核并提交）：新增 `scripts/verify-demo-walkthrough.mjs`（Playwright msedge、1280×900、7 步固定顺序）与 `npm run verify:demo` 入口（`package.json` scripts、`scripts/README.md` 表格、`docs/DEVELOPMENT.md` 离线检查段各加一行）。脚本**不自带 dev server**（`npm run dev` 的 check-ports + concurrently + vite strictPort 会抢端口，冷启动编译也会掺进第一步测量），只 fetch 探测，未就绪退出 2；**不联网**：非 `127.0.0.1` 请求在路由层 abort 并计入 `blockedExternalRequests`，`POST /api/source-audit/investigate` 同样拦截计数，用来证明走查 0 次模型调用。root 独立复跑三次：1071／1498／1382 ms，7 步全过、investigate 0 次、外部拦截 0 次、轨迹 5 条类别依次 检索/检索/计算/计算/汇总、分享摘要 1612 字。**关键边界**：这条只证明机器路径通畅，量的是导航与渲染耗时，`withinTarget: false`（1.1–1.5 秒 vs 300–480 秒）——P0 里「演示路径 5–8 分钟走完」仍未由任何实测关闭，仍需负责人上台掐表彩排；`docs/submission/national-finals-2026/defense-5min.md` 与 `defense-3min.md` 的彩排表实测列因此保持「待填」。证据：`docs/evidence/national-finals-2026/06-demo-walkthrough/`（脚本自生成的 README.md + walkthrough-2026-11-28.json）。

2026-11-28 17:10 来源检索默认从旧排序切到段落级混合检索（fixer 专家执行 + root 复核）：改 `server/app.ts` 的 `sourceSearch()`，只有 `process.env.SOURCE_RETRIEVAL === "legacy"` 才返回 `undefined`（交给内置旧排序），其余取值一律走混合检索；`shared/source-retrieval.ts` 的 `sourceRetrievalMode()` 同步改成同一口径（`=== "legacy" ? "legacy" : "hybrid"`），服务端只调它一处判断，不再自己写一份。新增 `searchSourceLibraryForAudit()` 作为审计路径入口：先跑 `searchSourceLibraryHybrid`，再按旧检索口径补齐术语解释页——相关性直接复用冻结的 `searchSourceLibrary`（它只在 relatedToQuery 时才给术语页加分，因此「结果里出现 kind === "term-explanation"」就等于旧检索判定的「相关」），术语页一律追加在数值依据之后、不参与数值依据之间的排序，名额上限仍是 `limit`，数值依据零条时不补。这样默认切换后 `auditClaimsAgainstSources` 从 hits 派生的 `excludedSources` 与旧排序语义一致（`stats-term-yoy-mom` 仍作为排除原因出现），而 `searchSourceLibraryHybrid` 本身行为不变，`tests/source-retrieval.test.ts` 既有 8 条断言不动。`tests/source-retrieval.test.ts` 新增 2 条用例（不设变量时默认走混合检索、命中带段落定位；设 `SOURCE_RETRIEVAL=legacy` 时命中不带段落定位），走进程内 `createApp` + supertest，不起真实端口，`afterEach` 还原环境变量。同期更新 6 处「默认仍是 legacy」表述：`scripts/evaluate-retrieval.ts:182` 的 note、`docs/evidence/national-finals-2026/04-rag/README.md:11-12` 与第 78 行、`.scratch/national-finals-2026/emergency-kit.md` 的现场第二句、`docs/submission/national-finals-2026/qa-prep.md:31/71`、`defense-5min.md:27/31`、`defense-3min.md:23/25`，只改措辞不改结论；`retrieval-comparison.json` 是被冻结原样保存的历史 stdout，其 `note` 文案留在原样不改，已在 04 README 标明。门禁实测：`npm run typecheck` 退出 0；`npm test` 32 文件 490 项通过（原 488 + 新增 2）；`npm run build` 退出 0；`npx tsx scripts/evaluate-retrieval.ts` 三臂 hybrid 9/9/9/4、legacy 6/6/9/0、no-retrieval 0/0/9/0，与冻结记录一致；`npx vitest run tests/source-retrieval.test.ts tests/api.test.ts` 62 项全绿；`npm run docs:check` 0 缺失；`npm run verify:materials` 157 项、0 次模型请求。12 个冻结运行文件与 `package-lock.json` 零改动。**未覆盖**：默认切换只在本机离线对照与单测上验证，没有真实模型调用；术语页补回是审计路径的 parity 补丁，`searchSourceLibraryHybrid` 的对外行为仍是纯数值依据。

2026-11-28 17:20 检索默认切换后的国赛包重建（root 执行）：`c06a8b0` 推送成功（`658ab20..c06a8b0`），CI run `46129514983` 结论 **success**（`gh run watch --exit-status` 退出 0，唯一注解是 Node.js 20 运行时弃用提示）。工作区干净后在 `c06a8b0` 上跑默认 `--build`：包 **392802028 字节 / `ea4774d85bea84d1a02de2a6f1acc890d99035166ca6f4a6f6022ac75fc20241`**，8 个文件，`readyForCloudUpload: true`；源码包 **352790483 / `48eff9b2…a3537e`（1478 条目）**；两个生成的说明文件本轮为 `05` 2880/`d1fdaaa3…24e6`、`06` 2758/`f773739c…c199b`——**这两个哈希每轮都会变（内容含构建时提交号），不是稳定资产**。01/02/03/08 四份交付件仍是从 03 材料冻结清单取的同一批字节，第三轮依旧完全相同。`--check` 13 项全通过。证据写入 `docs/evidence/national-finals-2026/06-cleanroom-submit/README.md`（新增「在提交 c06a8b0 上的重建」一节）与同名 JSON 的 `rebuildAfterRetrievalDefault` 键。

**推送故障与可行做法（务必记住）**：本机代理 `http://127.0.0.1:17890` 本轮失效——`curl -x` 与 `git push` 均报 `schannel: failed to receive handshake, SSL/TLS connection failed`（`proxy:000`，端口 17890 仍在监听但握手失败；`git -c http.sslBackend=openssl` 被 git 忽略，Windows 构建无 openssl 后端）。直连探测 `curl --resolve github.com:443:<ip>` 对 20.247.166.64／140.82.113.4／20.205.243.166 都是 200。**结论：不要靠代理，用 `git -c http.proxy= push origin main` 绕过本地代理配置直连**，本轮一次成功；随后 `git config --local --unset http.proxy` 移除失效配置（当前 `git config --get http.proxy` 输出 `NO_PROXY_SET`）。下次推送先 `git config --get http.proxy`，若有值且 push 报 schannel 握手失败，就直接按这条处理。

2026-11-28 20:15 截图口径与三档走查落地（root 派发、多个子代理执行、root 复核）：本批派发 8 个专家任务（截图尺寸核对、走查脚本三视口、目视复核存证、P1 反证架构判断、答辩时长校准、默认切换一致性核查、截图口径三处说明、口径三处修正），已回 5 个。**截图口径查明**：36 张里不是 3 张而是 9 张是元素截图（image-viewer／axis／cross-result 三状态 × 320／390／1440 三档全为元素截图，实测 304×474／374×544／1080×820、238×863／308×768／560×506、238×1544／308×1378／560×1047），其余 27 张是 fullPage 整页长图（宽=视口宽、高=整文档高，如 home-320 320×2436、audit-320 320×3025）。成因在 `scripts/verify-ui-theme.mjs:32-34`：文件名里的 width 是**视口宽**不是图片宽，`clip` 非空才走 `locator.screenshot`，`--states` 分支只有三处带 clip。manifest 的 `width` 字段对 9 条记的是视口宽，`clip` 才是区分字段。36 条 sha256 全部复算一致，version 仍 `d33ce9fd…`。全仓没有「整屏／全屏／满屏」的失实表述，属可核查的误导而非失实；已在 `docs/evidence/national-finals-2026/03-materials/README.md` 新增「截图口径」小节、`upload-checklist.md:39` 补限定、`qa-prep.md` 加附录一节说明引用口径，未动任何冻结哈希。**目视复核仍为未完成且原因已存证**：三次尝试（1440／320／390 各 12 张）全部在首张图失败，工具报错原文 `model "deepseek/deepseek-v4.1-flash" does not declare image input`，已写入 `docs/evidence/national-finals-2026/03-materials/screenshot-review-unavailable-2026-11-28.md`，明确没做 OCR／像素采样／DOM 推断／编造 verdict，人工待办保留不删除。**演示走查扩到三档**：`scripts/verify-demo-walkthrough.mjs` 重写为 320×640／390×844／1280×900 各走一遍 7 步，顶层字段向后兼容，新增 `viewportSelection`／`viewports[]`／`viewportsTotalMs`／`slowestViewport`／`slowestViewportMs`／`totalMsSemantics`／`baselineViewportIsBaseline`；耗时三义分离（基准档单档 totalMs、三档累计 viewportsTotalMs、单档最长 slowestViewportMs），`withinTarget` 仍只看基准档；每档独立 context 使 route 拦截与计数不串档。实测三档全跑退出 0：基准档 547 ms、三档累计 1868 ms、单档最长 755 ms，investigate 0 次、外部拦截 0 次、页面错误 0 次；连跑多次同量级无累积退化。**P0「演示 5–8 分钟」仍未关闭**——脚本量的是机器路径，不是人讲稿，彩排表实测列继续待填。**默认切 hybrid 后的一致性核查（只读）**：需要改的旧说法 0 处；`technical-report.html` 里 `hybrid|混合|BM25|TF-IDF` 0 命中，属完全未覆盖新默认而非冲突，因哈希冻结本轮不改；`competition-report.html` 三处「默认」均与检索无关，切换后仍准确。唯一实质问题是**回放归档的 hits 没有 paragraph 字段**（旧构建 8a89374 产物），回放页只渲染 `hit.document.excerpt`，「命中段落 i/n」块由 `v-if="paragraphOf(hit)"` 控制故回放时不出现，而 `defense-3min.md`／`defense-5min.md` 把「段落级引用能看到原文那一句」与「这段是回放」写在同一段，观众会预期落空——已派任务补限定，不删原句、不否定能力。另报告 `technical-report.html` 内部数目不一致（`:220` 写「三条官方材料」，`:145`／`:258` 写「五条」），该文件被 03 材料清单以 80309／`dc9ab58f9a7c63dad5e86612b22d09a011f3a973ade73a6fb05b34ffeadf83fc` 冻结、root 实测哈希与磁盘一致，本轮只在交付说明里报告，不动文件。**仍未覆盖**：真实模型调用（本机无 `%LOCALAPPDATA%\TuZheng` 配置）、公网部署、真人读者会话、裁判回执与 UID／手机号／网盘。

2026-11-28 20:25 答辩稿折算落地、技术报告自相矛盾已修、P1 反证判定为「被材料阻断」（root 汇总）：**技术报告条数更正**——`docs/submission/technical-report.html:220` 的「构建期固定的三条官方材料」是 2026-10-01 扩库（3→5）前残留，同章 `:177`／`:258`／`:442`／`:509`／`:637` 都写五条；只改这一个数字（同 `<td>` 后半句「这三件事」指材料存在／口径匹配／摘录未被改动，与条数无关，未动），重出 PDF 得 **25 页 / 1651674 字节 / `725bd669f2547180beea7161a6e3d564da2e047c5c40ce1249d9dde5abb2640e`**（原 1651675 / `90810f1c…`），HTML 字节仍 80309 但 sha256 变 `a74e54c23e6153e5f09613f5b0445c43860643a0c8a220d203014753ec8b34c5`；03 材料清单、上传清单、`docs/submission/README.md`、同目录 README 与 `pdf-rebuild-2026-11-28.json` 的 `round3` 键已同步，复算 `checked 9 ok 9 bad 0`。**答辩稿字数折算**：新增 `scripts/verify-defense-script.mjs` 与 `npm run verify:defense`（纯 Node、不联网、`--rate=`／`--count=han|spoken`／`--output=`），只取每段 `##` 标题下以 `>` 开头的引用行当念读正文，去掉行内代码／整条链接／HTML 标签／括注说明／Markdown 标记；实测 5 分钟稿 1247 汉字 319.7 秒（上限 330，余 10.3）、3 分钟稿 775 汉字 198.7 秒（上限 200，余 1.3），文档隐含语速都是 3.90 字/秒；严格口径（汉字＋数字 1345／834 字）两份都 over（344.9／213.8 秒），单列不覆盖默认判定；结构漂移（删段、改段标题）退出码 1。**它是折算不是实测**，彩排表实测列仍待填，证据 `docs/evidence/national-finals-2026/06-demo-walkthrough/defense-timing-2026-11-28.json` 的 `boundaries` 六条把这条写死。**P1 反证（stage-4 issue 06「同口径冲突 → 来源存在分歧」）只读判定**：冻结代码里判定入口只持有单文档单 measure（`shared/source-audit.ts:943` 取单文档、`:1038` 调 `measureFor`、`:682-695` 只在单文档 measures 内 `find`、`:1089-1105` 单值相减且 `citedSourceIds` 单元素），`ClaimSourceConclusion` 唯一能承载双方数值的字段 `revisionReview` 语义已被「官方修订声明」占死，库内 5 条中同口径不同值只有已被 `revision.supersedes` 覆盖的社零 07/08 与月份不同的 CPI 两条 → **零素材**。三条路：A 加资料条目＋平行字段要同时破 `shared/source-library.ts` 与 `shared/source-audit.ts` 两个冻结文件并整包重冻结（会把已归档评测证据整体作废）；B 加第六状态横切面远大于 ADR 0002 说的 8 站、且 `claimStatusAccuracy` 五值口径与 `z.enum` 一并失效；C 在 `server/app.ts` 派生（新模块自带数据、响应加兄弟字段 `divergences`、不改 `status`、界面独立区块不复用一致色）架构上唯一干净，但 `scripts/evaluate-source-audit.ts:1334` 与 `scripts/holdout-evaluation.ts:291` 直连 `runSourceInvestigation` 绕过 `server/app.ts`，评测侧永久零覆盖。**结论：C 的真正阻断点是材料不是代码**——拿不到一对「同 metric＋同 basis＋同 period、两个独立发布、无修订声明关联、双方 https 可归档」的真实材料就只能装自造数据，属「看起来做了实际没用」，因此本轮**不实现**，`docs/PHASES.md:13` 与 stage-4 issue 06 的 `needs-info`／`ready-for-human` 状态保持原样。仍不覆盖：真实模型调用、公网部署、真人读者会话、全部人工提交项。

2026-11-28 20:40 答辩稿按新口径重算并复检（root 执行）：`defense-5min.md`／`defense-3min.md` 的重算在 `npm run verify:defense` 下收敛为 **1247 汉字 319.7 秒**（上限 330，余 10.3；严格口径 1345 字 344.9 秒 over）与 **775 汉字 198.7 秒**（上限 200，余 1.3；严格口径 834 字 213.8 秒 over），两份都只报汉字口径、严格口径单列不覆盖判定。段内「（约 N 秒）」预算同步上调（5 分钟稿段 2 由 120→133、3 分钟稿段 2 由 90→99），逐段差全部收敛到 ±0.4 秒以内。**3 分钟稿余量只剩 1.3 秒**，是全套材料里最紧的一处：彩排若超时就先从段 2 的演示细节删句，别动段 3 的三臂对照数字。`docs/PHASES.md:15` 与本节 20:25 段的旧值（1196／306.7、739／189.5、1293／797、331.5／204.4）已同步改成本轮实测值。门禁：`node scripts/check-docs.mjs` 213 份文档／1120 条链接／0 缺失。**仍未覆盖**：彩排掐表（脚本是字数折算，不是人声实测）、真实模型调用、公网部署、真人读者会话、全部人工提交项。

2026-11-28 20:42 在最终 HEAD `63a0d76` 上重建国赛包（root 执行）：技术报告条数更正与答辩稿重算后 HEAD 前移，按约定在最终提交上再跑一次默认构建。产物 `.cache/nationals-package-2026-11-28/63a0d76a…/图证_国赛作品材料_20261128.zip`，**392830730 字节 / `f88d357abef9344237ebf996d0d1e1da84a24820e21f2abeb5d7a0104c151144`**，8 文件，`localTest: false`，`readyForCloudUpload: true`，`builtAt 2026-11-28T20:40:48+08:00`；源码包 **352819185 / `4862fdbf917dbb19918284fc125121b51cd09ef14dea4edbf0c840538a73b28b`，1482 条目**（比上轮多 4 条）；`05` 2880 / `89574c3f…f41c`、`06` 2758 / `a488ccab…f004`；`--check` 13 项全通过。01/02/03/08 四份交付件字节与哈希与前几轮完全相同。**本轮顺带核实一处映射**：包内 `02_图证技术报告.pdf` 取注册表 `technicalReport.path`，内容其实是**赛事**技术报告（18 页 / 1680790），25 页的开发技术报告不在包内——这是既定映射不是漏打包，已写进 `06-cleanroom-submit/README.md`、同名 JSON 的 `rebuildOnFinalHead` 键与 `upload-checklist.md` 第 5 节。证据：`docs/evidence/national-finals-2026/06-cleanroom-submit/{README.md, nationals-package-2026-11-28.json}`（JSON 现 19 个顶层键，末尾 `rebuildOnFinalHead`）。

2026-11-28 20:46 陈旧计数与作废哈希清理（root 执行，提交 `587cb59`）：全仓扫过期数字，改掉三处会误导的——单测 **488→490 项**（`README.md` 评审获取方式、`upload-checklist.md` 第 6 节、`docs/submission/README.md:5`、`defense-5min.md:37`、`defense-3min.md:54`）；`docs/evidence/national-finals-2026/03-materials/README.md:117` 的开发技术报告改成 **1651674 / `725bd669…`** 并注明旧的 1651675 / `90810f1c…` 已作废。`docs/submission/README.md` 改动后重算为 **10555 字节 / `f5f8e5e056dcf32b64fb907ea1bb125614d94b53a614c8d2dccd77c889260c67`**，manifest 与上传清单同步（复算 `checked 9 ok 9 bad 0`）。**未改的历史值**：`03-materials/README.md:49` 的「旧图 925×506」与 `competition-report.html:34` 的同一句是「第二轮重建前是什么」的历史记录，仍然成立，不改；`pdf-rebuild-2026-11-28.json` 里的 `1541864`／`3c3cfa2a`／`5ecb3e82` 是第一轮的 round 记录，也是历史事实。门禁复跑：`npm run typecheck` exit 0、`npm test` 32 文件 490 项、`npm run build` exit 0、全量 `npm run test:e2e` **174 passed / 3 skipped（2.1m）**、`npm run verify:materials` 157 项 0 次模型请求、`npm run verify:defense` 5min 319.7 秒 / 3min 198.7 秒均 pass、`node scripts/check-docs.mjs` 213 份文档 1120 条链接 0 缺失。推送 `dd408fb..587cb59`，本地与远端同点。**仍未覆盖**：真实模型调用、公网部署、真人读者会话、彩排掐表与全部人工提交项。

2026-11-28 20:51 应急包与任务板按实测收敛（root 执行，提交 `467fff5`）：`.scratch/national-finals-2026/emergency-kit.md` 第 29 行的开发技术报告字节由 1651675 改为 **1651674**（与 `725bd669…` 一致），第 13 行 5 分钟稿分段时长由「34／120／91／44／14 秒」改为 **34／133／94／44／14 秒**（与 `defense-5min.md` 段内预算一致）。issue 06 两条未勾项各补一条实测依据（`06-cleanroom-and-submit.md:36` 写明 20:39 复算 `checked 9 ok 9 bad 0` 且技术报告 PDF 因条数更正重出为 25 页 1651674／`725bd669…`；`:41` 写明应急包已同步 1651674 与 34／133／94／44／14），两条**仍保持未勾**——未勾的理由分别是正式视频未展示 11-28 轨迹面板改造、缺真实回执与应急联系人。推送 `587cb59..467fff5`（经 `http://127.0.0.1:17890` 代理；直连仍报 `Recv failure: Connection was reset`）。**仍未覆盖**：真实模型调用、公网部署、真人读者会话、彩排掐表与全部人工提交项。

2026-11-28 20:57 赛事报告单测计数按实测更正并重出（root 执行）：`competition-report.html` 两处「488 项」改 490（第 64 行当前交付段、第 394 行 11-11 对照段的当前候选数；同段的 479 是 2026-11-11 历史值，保留），`node docs/submission/build-report.mjs --competition` → 18 页 OK，赛事报告 PDF 由 1680790 / `b9eff99c…` 变为 **1680787 字节 / `7cab2b2d4e927c835ca232e7d8d1090455bdec0c0bf6571d0c6168667b2694be`**，HTML 52595 字节不变但 sha256 变 **`fb147bf350ff47d1b29732d6f7fdfa51bb9bb392f9e4f1d57f96f715d4627bc3`**。同步：03 材料 manifest 两条、`03-materials/README.md` 三处（含 PDF 重建表与提交后复核段）、`docs/submission/README.md` 第 17 行、上传清单第 14／16 行、`defense-5min.md:40` 的「488 项单测」→490、`04-rag/README.md:66` 注明 488 是提交 `8728cbb` 当次、当前 490、`pdf-rebuild-2026-11-28.json` 新增 `round4`（现 16 顶层键）。`docs/submission/README.md` 改后重算 **10555 字节 / `cbdc208c73565f062fd8c70cc88ca9b39d482a08d3f336920911050829478237`**，manifest 与上传清单第 21 行同步。复算 `checked 9 ok 9 bad 0`；`node scripts/check-docs.mjs` 213 份文档 1120 条链接 0 缺失；`npm run verify:materials` 157 项 0 次模型请求。**仍未覆盖**：真实模型调用、公网部署、真人读者会话、彩排掐表与全部人工提交项。**国赛包需在本次提交后重建**，因为包内 02 号取 manifest 值。

2026-11-28 20:58 在提交 `9c24f02` 上重建国赛包（root 执行）：赛事报告单测计数更正后 HEAD 前移，按约定再构建一次。产物 `.cache/nationals-package-2026-11-28/9c24f02d…/图证_国赛作品材料_20261128.zip`，**392834904 字节 / `4b0a80b176e16caf31c9b1d3b41ffe914e8b3c43145eaa0e37dd330f6e094111`**，8 文件，`localTest: false`，`readyForCloudUpload: true`，`builtAt 2026-11-28T20:57:59+08:00`；源码包 **352823362 / `c069cb6a6280655b35791435004acfe3951f26e4cbe11f7aa83de3bc5d3da31c`，1482 条目**（本轮只改文档与 PDF，条目数与上轮相同）。**包内 02 号随赛事报告重出而变**：1680787 / `7cab2b2d…`（此前 1680790 / `b9eff99c…` 已作废）；01／03／08 三份未动。`05` 2880 / `c19d4aa6…3078`、`06` 2758 / `b04a90d8…96b9`。`--check` 13 项全通过。证据：`06-cleanroom-submit/README.md` 新增「2026-11-28 20:58 在提交 9c24f02 上的重建」一节，同名 JSON 新增 `rebuildAfterTestCountFix` 键（现 20 顶层键）。**仍未覆盖**：真实模型调用、公网部署、真人读者会话、彩排掐表与全部人工提交项。

2026-11-28 21:09 CI 复核：提交 `1d160c1`（澄清包内 02 号在两轮重建间的取值）的 run **46147570095 已 completed success**，19 个步骤 18 通过、1 skipped（无失败产物时的 trace 上传）。此前 `2681354`（46147399071）、`9c24f02`（46147205595）、`674d8f4`（46146727661）三个 run 均 cancelled，原因是 `.github/workflows/ci.yml` 的 `concurrency: ci-${{ github.ref }}` + `cancel-in-progress: true`（连续 push 取消前一个），不是失败。本地=origin/main=`1d160c1`，`git status --porcelain` 为空。同时清理了 `.cache` 里 4 个旧国赛包（各 375M），只留 `9c24f02d…` 一份 375M，`.cache` 从 2.5G 降到 622M。

2026-11-28 21:20 CI 二次失败与修复：提交 `e663b03` 的 run **46148242256 失败**，唯一失败步骤仍是浏览器 e2e，这次是 `[320px]` 的 `e2e/evidence-room.spec.ts:4`「证据阅读室：自己的图文从首页进入来源工作台」：`TimeoutError: locator.setInputFiles: Timeout 2500ms exceeded`，`waiting for locator('#landing-source-upload')`（该用例自己的 2500ms 上限，不是全局 60 秒）。根因与前次同源：首页也没挂载完成，而 `gotoLanding` 兜底当时只覆盖了 `/source-audit`。**修复**：`e2e/navigation.ts` 新增 `gotoLanding(page, path = "/")`，判据用 `#landing-source-upload` 的 **attached**（input 本身隐藏，visible 永不成立），失败重载两次；`e2e/evidence-room.spec.ts`、`e2e/source-entry.spec.ts`、`e2e/source-replay.spec.ts` 三处首页 `page.goto("/")` 改为 `gotoLanding(page)`（`source-entry.spec.ts:132` 的窄屏导航用例保留裸 goto）。实测：`npx tsc --noEmit -p config/tsconfig.e2e.json` exit 0；320px 三个 spec 16 passed (21.2s)；全量 `npm run test:e2e` **174 passed / 3 skipped（2.2m）**。提交 `ac0f915` 推送成功，run **46149377299 completed success**。

2026-11-28 21:45 答辩材料事实核查的 A／B 级修正落地（root 执行；explorer 只读核对四份材料，报 A 级 2 条、B 级 5 条、C 级 8 条，另 88 条确认无误）：**A1** `upload-checklist.md:62` 包内 02 号仍写旧值 1680790 / `b9eff99c…`，改 **1680787 / `7cab2b2d…`**（20:54 单测计数更正后重出，旧值注明作废），与同文件 `:14` 表格行、`docs/submission/README.md:17`、`03-materials/README.md:117` 三处对齐；**A2** `upload-checklist.md:75` 的「`verify:demo` 实测 1.1–1.5 秒」全仓仅此一处、与三份计时记录都不符，改为 **基准档 1280×900 为 0.56 秒、三档累计 2.10 秒、单档最长 0.97 秒**。**B 级**：`qa-prep.md:19` 段落字段改指 `ParagraphHit.paragraph` 类型、`paragraphOf()` 只是读取器；`qa-prep.md:37` 的 `traceClaimOrigin` 改指函数在 `shared/source-audit.ts:195`、`traceable` 判定在 `:230`（原先混指一处）；`qa-prep.md:83` 的「整页记 `null`」改为「9 条记选择器、27 条里 15 条 `clip` 为 `null`、12 条 settings 记录不带 `clip` 键」；`defense-3min.md:31` 删掉段 4 依据行里两个正文并未出现的数字（45 项与「10 通过 2 跳过」只属 5 分钟稿）。**B5 处理方式**：`defense-5min.md:40` 原称「在本会话跑 `npm test`」但仓库内无该次 stdout，改为引用新存证 `docs/evidence/national-finals-2026/06-cleanroom-submit/unit-test-2026-11-28.txt`（3449 字节 / `c44ac43c4713219c33c051c84cecd25c55c855091845514aefb10f2439f483ab`，退出码 0，`Test Files 32 passed (32)` / `Tests 490 passed (490)`、Duration 3.02s）。**C 级 8 条不改**：全是带日期的历史时点值（`docs/PHASES.md:15` 的 488 项、`04-rag/README.md:32` 的 31 文件 481 项与 `:69` 的 197/1004、`02-replay/README.md:32,37`、`06-cleanroom-submit/README.md:27`、`technical-report.html:482-483` 的 353/353 与 90/90），改掉会篡改历史记录。**未采纳的 agent-26 判断**：它把 490 项的「精确构成」列为未能确认（估算约 475、差约 15 未定位），本轮用一次完整 `npm test` stdout 直接闭合，不靠估算。门禁复跑：`npm run docs:check` **213 份文档 / 1119 条本地链接 / 0 缺失**（比上次少 1 条，因 `defense-3min.md:31` 删掉两个链接）；`npm run verify:materials` 157 项、正式视频 398.233 秒、至少 1080p、1 条音轨、0 次模型请求；manifest 的 `verifier` 段与 `03-materials/README.md` 的 docs:check 行同步为 213/1119。`npm run verify:defense` 仍 pass（5min 1247 汉字 319.7 秒、3min 775 汉字 198.7 秒，严格口径两份 over，不覆盖默认判定）。

2026-11-28 21:56 单测计数改到 499 并重出赛事报告（root 执行，提交 `b3e1d28`）：`tests/source-retrieval.test.ts` 新增 9 条用例（名额边界 2 条、环境变量解析 6 条展开、跨轮段落一致 1 条走真实 resume 路由）后 `npm test` **32 文件 499 项**。同步把「490 项」改成 499 的落点：`docs/PHASES.md:15`、`docs/submission/README.md:5`、`defense-5min.md:37`／`:40`、`defense-3min.md:54`、`upload-checklist.md:77`、`README.md:33`、`04-rag/README.md:66`（改成「先 488→490，再加 9 项到 499」）。`competition-report.html` 两处「490 项」改 499 后 `build-report.mjs --competition` 重出：**18 页 / 1680781 字节 / `22c6f17a61a507c688397c22b0fe5e20bcc50fea7af0d287f4de960b29e89a52`**（原 1680787 / `7cab2b2d…`），HTML 52595 字节 / **`2c1b91fb47b0c32cefabe0690d226b98d4b3ad58ad8a2b2f60108a97ff931952`**（原 `fb147bf3…`）。`docs/submission/README.md` 改后重算 **10612 字节 / `c52eb95bd9ce1627ca8fbb7aa1abf960b392e8d86e81b6a25fc72438296b4a07`**（原 10555 / `cbdc208c…`）。manifest 三条同步（`rehashedAt` 21:55、`pdfRebuiltAt` 21:53 并在 `pdfRebuildNote` 里点明两次重出）、`03-materials/README.md` 五处、`upload-checklist.md` 三处、`pdf-rebuild-2026-11-28.json` 新增 `round5`（17 顶层键）。新存证 `06-cleanroom-submit/unit-test-2026-11-28.txt` **3550 字节 / `2550a9d660b4ab1b941aef6d6a9eb48d719ec77c7e4946f159ac0a17b598765f`**（`Tests 499 passed`、Duration 3.32s），旧 3449 字节版本已被覆盖作废。复算 `checked 9 ok 9 bad 0`、`node scripts/check-docs.mjs` 213 份 / 1119 条 / 0 缺失、`npm run typecheck` exit 0、`npm test` 32 文件 499 项、`npm run verify:materials` 157 项 0 次模型请求。推送经 `http://127.0.0.1:17890` 代理（`2dfc8b6..b3e1d28`）。

2026-11-28 21:59 在提交 `b3e1d28` 上重建国赛包（root 执行，提交 `73b7e2a`）：`.cache/nationals-package-2026-11-28/b3e1d281…/图证_国赛作品材料_20261128.zip`，**392843420 字节 / `7865e2a856b46ea8e4b8b012b79d8ef89d7cff4febbdccfd773e91c15a12da0d`**，8 文件，`localTest: false`，`readyForCloudUpload: true`，`builtAt 2026-11-28T21:59:54+08:00`。源码包 **352831884 / `d3279e36d5c3c334eab0b741f57f20d8bcc398a5d78a73ce250ecd3cffdcbcc7`，1484 条目**；`05` 2880 / `8e190742…6e7d`、`06` 2758 / `17adc04c…d0c1`。**包内 02 号随赛事报告重出而变**为 1680781 / `22c6f17a…`；01/03/08 未动。`--check` 13 项全通过。证据写进 `06-cleanroom-submit/README.md` 新增一节与同名 JSON 的 `rebuildAfterTestCount499` 键（21 顶层键）。

2026-11-28 22:15 截图结构自检落地（agent-30 执行、root 复核）：新建 `scripts/verify-screenshots.py`（396 行，Python 3 + Pillow，不联网不调模型）与 npm 入口 `verify:screens`。对 `screenshots-current/` 的 36 张逐条比对清单 `records`：文件存在、PNG 可解码、像素宽高符口径（27 张整页图宽恰为 320／390／1440，9 张元素图 `clip` 非空且宽 ≤ 视口宽）、SHA-256 逐条一致；另统计 `distinctColors`／`nearWhiteRatio`／`inkRatio`，`distinctColors <= 2` 或 `nearWhiteRatio >= 0.995` 记可疑空白页。实测 **checked 36 / suspicious 0 / dimensionMismatch 0 / sha256Mismatch 0 / missing 0 / undecodable 0，退出码 0**；`distinctColors` 4091–18122、`nearWhiteRatio` 0.0000–0.2976，离阈值很远。存证 `docs/evidence/national-finals-2026/03-materials/screenshot-structure-2026-11-28.json`（1285 行，含 `lowestInk`／`highestInk` 各 5 条作人工复核优先队列），`03-materials/README.md` 新增「截图结构检查（2026-11-28）」节，`scripts/README.md` 与 `upload-checklist.md` 第 6 节命令块各加一行。**边界写死**：只证明图不是空白、尺寸与清单自洽，**不证明**版式/对齐/文案/错别字/对比度/内容与状态是否相符，不替代逐张目视；清单 `records` 无 `height` 字段，故记 `recordHeightFieldAvailable: false`，宽度按 `clip` 分口径、高度只做下限检查。纯白 1×1 图实测被判 `suspicious=1` 且退出码 1，缺文件退出码 2。复算 `checked 9 ok 9 bad 0`（九项冻结交付件未动），`node scripts/check-docs.mjs` 213 份文档 1124 条链接 0 缺失。

2026-11-28 22:26 收尾定版（root 执行，提交待推）：`daf79a5` 按只读核查修正陈旧当前值与互相矛盾的引用（A2/A3/B1–B8 八处，C 级历史时值不改）、`f8b5c05` 重跑答辩折算证据后，在干净工作区最后一次重建国赛包：`.cache/nationals-package-2026-11-28/f8b5c05a…/图证_国赛作品材料_20261128.zip`，**392859278 字节 / `2a04f4914382dc1e9b87defb893b8cfe573c97fd4f0e63cd4081b57e9b7363c0`**，8 文件，`localTest: false`，`readyForCloudUpload: true`，`builtAt 2026-11-28T22:26:08+08:00`。源码包 **352847742 / `867c3d6970b69e31c3a4ff2d9947c0cb39f01f2bfb5e878e2d6ac2cb41f6706c`，1486 条目**；`05` 2880 / `43937f14…efbf`、`06` 2758 / `e1e2ab6e…f335`。01/02/03/08 四份未动（1047105／1680781／36498045／775514）。`--check` 13 项全通过（旁注 `2a04f491…63c0`、源码提交与 HEAD 一致、`formSubmitted: false`、`officialDeadline: null`、`modelRequests: 0`）。证据写进 `06-cleanroom-submit/README.md` 新增一节与同名 JSON 的 `rebuildOnFinalHeadForDelivery` 键（22 顶层键）。门禁：`docs:check` 213 份 / 1124 链接 / 0 缺失，`verify:materials` 157 项 / 0 次模型请求，`verify:defense` 两份仍 pass（严格口径均 over）。

2026-11-29 02:08 干净环境复验收尾与最终包定版（root 执行，提交 `06ce87c`、`ed60a06`）：agent-30 在仓库外解 `04_图证完整源码.zip` 完成九条门禁（`npm ci` 0、typecheck 0、无 `.git` 时 `npm test` 1（7 失败 / 492 通过）、`git init` 后 499 项 0、build 0、docs:check 213/1124/0、verify:materials 157 项、verify:screens checked 36/suspicious 0、走查三档 1569/773/929 ms 且 investigate 0 次），产出 `cleanroom-2026-11-29-final.json`（15 键）与 README 新节。它报的两条交付卫生问题已处置：`cleanroom-2026-11-28.json` 的 3 处绝对路径与 README 的 1 处对应表述带本机真实账户名 → 替换为 `<本机账户>` 并加 `redaction` 字段；根目录被跟踪的调试残留 `n`（294 字节）→ `git rm` 删除（历史提交不重写）。在 HEAD `06ce87c` 与 `ed60a06` 各重建一次包，最终 `.cache/nationals-package-2026-11-29/ed60a06b…/图证_国赛作品材料_20261129.zip` **392873348 字节 / `a9a452f39e7ba973744a317d4e0eedca366f1622383c6e5342cd22d62225ba30`**，`--check` 13 项全通过。门禁：typecheck 0、`npm test` 32 文件 499 项、docs:check 213 份 1133 链接 0 缺失、verify:materials 157 项 / 0 次模型请求。
