# 06 干净环境复验（国赛提交）

复验时间：2026-11-28（Asia/Shanghai）
执行者：fixer 专家（agent，程序化复验）；真实提交回执、UID、手机号、网盘链接、第二台电脑与目视确认由负责人完成

## 本轮真实执行

导出口径：在仓库之外用 `git archive --format=zip --prefix=tuzheng/ 8728cbb` 导出固定包，另存临时目录后解压，全部命令都在解压目录内从零执行。结构与数据见 [cleanroom-2026-11-28.json](cleanroom-2026-11-28.json)。

| 项 | 实测值 |
| --- | --- |
| 提交 | `8728cbbb2eb23e489d42b1869accc776949ea1cc`（main，简称 8728cbb） |
| 固定包 | `tuzheng-8728cbb.zip`，**352706663 字节**，SHA-256 `5f78d92be107e0a4abfe4346a5e52ef75ad7ec409d5301f7988a9a68ca5b3355` |
| 解压产物 | 1323 个文件、385M；不含 `.git`（git archive 语义） |
| 环境 | Windows 10.0.26200.9974、Node v26.8.1、npm 11.19.0、MSYS bash |

## 六条门禁

| 命令 | 退出码 | 关键输出 |
| --- | --- | --- |
| `npm ci` | 0 | added 213 packages, and audited 214 packages in 15s；11 vulnerabilities（依赖审计项，本轮未处理） |
| `npm run typecheck` | 0 | web / server / e2e 三份 tsconfig 全通过，无诊断 |
| `npm test`（首次，无 .git） | 1 | **7 failed / 481 passed（488）**；失败全部来自 git：`git status --porcelain=v1 --untracked-files=all` 与 `git rev-parse HEAD` 报 `fatal: not a git repository` |
| `npm test`（`git init` 后） | 0 | **32 个测试文件、488 项全通过**，Duration 3.88s |
| `npx vitest run` 定向复跑（真实仓库） | 0 | 上述两组用例 **14 项**全通过 |
| `npm run build` | 0 | vite **63 modules transformed**，built in 1.23s；server tsc 成功 |
| `npm run docs:check` | 0 | **197 份文档，1004 条本地链接，0 缺失** |
| `npm run verify:materials` | 0 | **已核对 157 项**；正式视频 398.233 秒、至少 1080p、1 条音轨；**0 次模型请求** |

> 首轮 `npm test` 的失败是导出包形态导致：这两个用例按设计要读仓库状态，而 `git archive` 不打包 `.git`。代码未改，补齐本地 `.git` 后 488 项全绿，并在真实仓库定向复跑确认。

> `docs:check` 复跑（写入本目录后，2026-11-28 04:00）：**202 份文档、1053 条本地链接、0 缺失**。数字高于上文 197/1004，是因为同一工作区里其他角色并发新增了 `docs/submission/national-finals-2026/` 下的 defense/qa 文档；本目录两份文件已计入该次复跑，缺失仍为 0。

## 无密钥回放

| 检查 | 结果 |
| --- | --- |
| `GET /api/source-audit/replay?id=product-live-2026-10-13` | **200**，11734 字节 |
| 回放标记 | `product-live-2026-10-13` / `recordedAt 2026-10-13` / `baseCommit 8a89374` / `requestCount 4` |
| 未知 id | 404 `REPLAY_NOT_FOUND` |
| 页面 `/source-audit?replay=product-live-2026-10-13` | **200** |
| e2e `e2e/source-replay.spec.ts` | 退出 0，**10 passed / 2 skipped**；断言 `investigateCalls === 0` 与横幅「历史回放，非本次模型调用」 |
| 真实模型调用 | **0 次**；未配置任何 API Key（`%LOCALAPPDATA%\TuZheng\settings.json` 不存在，未设置 `MODEL_*`） |

服务以 `PORT=3111 WEB_PORT=5211 npm run dev` 后台启动，验证完成后终止进程，端口复测为 connection refused。

## 泄漏扫描

| 项 | 结论 | 依据 |
| --- | --- | --- |
| 真实 API Key（`sk-`） | 未命中 | 575 个 <2M 文本候选，`grep -IlE 'sk-[A-Za-z0-9_-]{16,}'` 命中 0 文件 |
| 长 base64 | 未命中 | 22 行命中全为 `package-lock.json` 的 sha512 integrity；其余为 sha256 常量 |
| 手机号 | 未命中 | 11 位手机号正则命中 0 行 |
| 邮箱 | 仅占位 | 只有 `secret@example.com`、`password@example.com` 各 1 处 |
| `C:\Users\<name>` | 7 文件，均为示例 | 用户名仅 `Administrator`、`dusta`；本机真实账户（文档里不写具体账户名；`/c/Users/` 目录名）0 命中 |
| node_modules / dist / 缓存 | 未命中 | 导出包内计数均为 0 |
| .env | 仅模板 | 只有 `.env.example`，键值全空 |
| >20MB 大文件 | 6 个，均相关 | 全部是交付用演示视频（最大 41465801 字节的 `tuzheng-formal-demo-uncut.webm`） |

## 提交与重建说明（2026-11-28 11:20 追加）

- 打包脚本与本节证据已随提交 `d17acff`（feat: 增加国赛材料打包脚本与校验证据）与 `a252c78`（docs: 补注检索任务里 e2e 计数）推送到 `origin/main`。
- 自测包是在 `c588e81` 上构建的；上述提交之后 HEAD 已前移，因此现在对该包跑 `--check` 会报「源码提交与当前 HEAD 不一致」——这是脚本设计的漂移检测，不是缺陷。**正式上传前必须在最终提交上重新跑一次默认 `--build`**（工作区需干净），再用 `--check` 复核。
- 推送时本机到 `github.com:443` 的直连间歇失败（`Recv failure: Connection was reset`／`Failed to connect … after 21s`，DNS 解析到 `20.205.243.166` 不可达；`api.github.com` 与 `20.247.166.64` 可达），最终用本机 127.0.0.1 上的 CONNECT 转发到可达地址完成推送。临时转发脚本与自测包均可删除，不入仓库。

## 本次未覆盖

真实赛事提交回执、真实参赛 UID 与手机号、网盘分享链接、第二台电脑复验、目视确认截图与重录视频、依赖审计的 11 项 vulnerabilities、以及本轮改动的提交与推送（两个证据文件仅在本地工作区）。

## 国赛打包脚本（create-nationals-package.py）

打包脚本：`docs/submission/closeout/create-nationals-package.py`（633 行，Python 3 标准库，不联网、不调用模型）。
证据：`nationals-package-2026-11-28.json`（与本节同一目录）。

### 三种运行模式

| 模式 | 命令 | 行为 |
| --- | --- | --- |
| 默认构建 | `python -X utf8 docs/submission/closeout/create-nationals-package.py` | 要求 `git status --porcelain` 为空，否则报错退出；产出可上传的完整包 |
| 本地自测 | `python -X utf8 docs/submission/closeout/create-nationals-package.py --local-test` | 工作区不干净也允许构建，校验清单写 `localTest: true` 与 `readyForCloudUpload: false`，标准输出打印醒目提醒 |
| 只校验 | `python -X utf8 docs/submission/closeout/create-nationals-package.py --check .cache/nationals-package-YYYY-MM-DD/<提交>` | 校验 ZIP 内文件名集合、CRC、逐项 SHA-256、旁注哈希，以及源码提交是否仍为当前 HEAD；逐项打印结果 |

可选参数：`--name`（ZIP 文件名，默认 `图证_国赛作品材料_YYYYMMDD.zip`）、`--date`、`--label`（同一天多轮构建的目录后缀）、`--material-root`（只与 `--local-test` 同用，用来验证校验会失败）。参数非法时打印中文用法并以 1 退出。

输出目录固定在仓库内被忽略的 `.cache/nationals-package-日期/<提交>/`，包外另写一份 `ZIP-SHA256.txt` 旁注；不写入任何已跟踪路径。

### ZIP 内八个文件的来源

| 包内文件 | 来源 |
| --- | --- |
| `01_图证作品介绍.pdf` | `docs/submission/tuzheng-project-introduction.pdf`，字节与哈希取自 03 材料冻结清单 |
| `02_图证技术报告.pdf` | `docs/submission/materials.json#technicalReport.path`（`web-match-competition-report.pdf`），字节与哈希与冻结清单核对 |
| `03_图证演示视频.mp4` | `docs/submission/materials.json#formalVideo` + `docs/evidence/final-video-2026-10-28/video-verification.json`（10-28 有声版） |
| `04_图证完整源码.zip` | `git archive --format=zip HEAD`，不含 `.git`、依赖目录、构建产物与缓存；自身字节与哈希写进校验清单 |
| `05_运行与提交说明.md` | 脚本生成：提交号、包内文件清单、评审如何运行、边界；不写任何截止日期 |
| `06_评审意见落实说明.md` | 脚本生成：只复述仓库内既有记录与本包文件，未落实项如实保留 |
| `07_文件校验.json` | 脚本生成：`kind`、`builtAt`（+08:00）、`sourceSha`、每个文件 path/bytes/sha256/sourcePath、`formSubmitted: false`、`officialDeadline: null` 与说明、`modelRequests: 0`、仓库与提交链接；不含 UID、手机号、邮箱、网盘链接与提取码 |
| `08_图证作品说明书.pdf` | `docs/submission/tuzheng-project-manual.pdf`，字节与哈希取自 03 材料冻结清单 |

八个文件的命名沿用 `docs/submission/national-finals-2026/upload-checklist.md` 第 5 节；命名是团队整理方式，官方未规定统一格式。

### 本轮实测结果

- `--local-test` 构建：退出码 0，包 `图证_国赛作品材料_20261128.zip`，392749287 字节，SHA-256 `1ee642b3…a01f393`，8 个文件；源码包 1467 个条目、352737374 字节、SHA-256 `e063527d…f14e3f67`。
- `--check` 同一目录：退出码 0，文件名集合、CRC、7 项逐项 SHA-256、旁注哈希、源码提交与当前 HEAD 全部通过。
- 故意把 `tuzheng-project-manual.pdf` 复制到 `.cache` 改坏再让脚本读到：退出码 1，报「复制后文件校验失败：08_图证作品说明书.pdf（期望 775514 字节 … 实际 775515 字节 …）」，本轮输出目录被清理。
- 工作区不干净时用默认 `--build`：退出码 1，提示先提交或改用 `--local-test`。
- 干净工作区的默认 `--build`：在 detached worktree（HEAD `8bf3328c…`、`git status --porcelain` 为空）实测退出码 0，包 392760112 字节、SHA-256 `ee82f783…64a237`、`localTest: false`、`readyForCloudUpload: true`，同一 worktree 内 `--check` 通过；验证后删除该 worktree。
- 提交漂移检测：拿 worktree 的包在主仓库跑 `--check`，退出码 1，报「源码提交与当前 HEAD 不一致」，其余项仍逐项通过。
- `python -X utf8 -m py_compile` 与 `npm run docs:check`（209 份文档、1103 条链接、0 缺失）均通过。

### 2026-11-28 14:35 在提交 1db3708 上的重建（工作区干净、默认 --build）

CI 抖动修复并推送后，主工作区 `git status --porcelain` 为空、HEAD 为 `1db3708`，直接跑默认模式重建，无需 worktree：

- 命令：`python -X utf8 docs/submission/closeout/create-nationals-package.py --build`，退出码 0，模式 `build`，源码提交 `1db3708a51412b89106747bfbf221ba58c3fbc15`。
- 产物：`.cache/nationals-package-2026-11-28/1db3708a…/图证_国赛作品材料_20261128.zip`，**392782514 字节 / SHA-256 `c501438d0b6251a58ecf82a0057de2cb540c4be771b3551fc9e04225e1ae23aa`**，8 个文件，`localTest: false`，`readyForCloudUpload: true`，`builtAt 2026-11-28T14:35:38+08:00`。
- 源码包 `04_图证完整源码.zip`：**352770969 字节 / `28df7012f80ae8dd34a3e177b11b401726b3b4dadb0bf33eb8265ab5d314970b`**，1474 个条目（比上一轮多 1 个，因新增 `e2e/navigation.ts`）。
- 逐项字节与哈希：`01_图证作品介绍.pdf` 1047105 / `85e0e653…b8b4`；`02_图证技术报告.pdf` 1680790 / `b9eff99c…a9c4`；`03_图证演示视频.mp4` 36498045 / `5fdae469…1e09`；`08_图证作品说明书.pdf` 775514 / `0d013daf…6f3b`；`05_运行与提交说明.md` 2880 / `b2960c45…9766`；`06_评审意见落实说明.md` 2758 / `8eb4e25c…c902`。
- `--check` 同一目录：退出码 0，13 项全通过（8 个文件名集合、CRC、7 项逐项 SHA-256、旁注 `c501438d…23aa`、源码提交与当前 HEAD 一致、`formSubmitted: false`、`officialDeadline: null`、`modelRequests: 0`）。
- 说明：包内 PDF 与视频取自 03 材料冻结清单，本轮 CI 修复只动 `e2e/`（含新增 `e2e/navigation.ts`），不改变任何交付件的字节，所以 01/02/03/08 的哈希与上一轮完全相同；只有源码包随提交前移而变化。

仍与上一个包一样只证明包内一致性与源码提交对应，不证明已上传、已验收或官方截止日期已核对。

### 这个包证明什么、不证明什么

- 只证明：包内八个文件的字节与 SHA-256 与校验清单一致，源码包对应清单记录的提交。
- 不证明：作品已提交到赛事系统、评委已验收或给出评分、官方截止日期已核对。官方截止日期未经负责人核对，以赛事官方最新通知为准。

### 2026-11-28 17:19 在提交 c06a8b0 上的重建（来源检索默认切换后）

来源检索默认从旧排序切到段落级混合检索（提交 `c06a8b0`）后 HEAD 前移，正式上传前按约定在最终提交上重跑一次默认构建：

- 命令：`python -X utf8 docs/submission/closeout/create-nationals-package.py --build`，退出码 0，模式 `build`，工作区干净，源码提交 `c06a8b01de4ee5aa7ea3cb3d072eb8af94fae5d3`。
- 产物：`.cache/nationals-package-2026-11-28/c06a8b01de…/图证_国赛作品材料_20261128.zip`，**392802028 字节 / SHA-256 `ea4774d85bea84d1a02de2a6f1acc890d99035166ca6f4a6f6022ac75fc20241`**，8 个文件，`localTest: false`，`readyForCloudUpload: true`，`builtAt 2026-11-28T17:19:39+08:00`。
- 源码包 `04_图证完整源码.zip`：**352790483 字节 / `48eff9b2bf646c329367a10ae1822f8b8920a185f1c0abca575eb3d991a3537e`**，1478 个条目。
- 四份交付件字节与哈希与前两轮完全一致（仍取自 03 材料冻结清单）：`01_图证作品介绍.pdf` 1047105 / `85e0e653…b8b4`；`02_图证技术报告.pdf` 1680790 / `b9eff99c…a9c4`；`03_图证演示视频.mp4` 36498045 / `5fdae469…1e09`；`08_图证作品说明书.pdf` 775514 / `0d013daf…6f3b`。
- 两个生成的说明文件：`05_运行与提交说明.md` 2880 / `d1fdaaa3…24e6`，`06_评审意见落实说明.md` 2758 / `f773739c…c199b`。这两个哈希每轮都会变（内容含构建时的提交号），不是稳定资产。
- `--check` 同一目录：退出码 0，13 项全通过（8 个文件名集合、CRC、7 项逐项 SHA-256、旁注 `ea4774d8…0241`、源码提交与当前 HEAD 一致、`formSubmitted: false`、`officialDeadline: null`、`modelRequests: 0`）。
- 推送后 CI run `46129514983` 结论 success（`gh run watch --exit-status` 退出 0，唯一注解是 Node.js 20 运行时弃用提示）。

### 2026-11-28 20:40 在提交 63a0d76 上的重建（技术报告条数更正与答辩稿重算后）

技术报告第 220 行「三条官方材料」改为「五条」并重出 PDF、两份答辩稿字数重算之后，HEAD 再次前移，正式上传前在最终提交上重建：

- 命令：`python -X utf8 docs/submission/closeout/create-nationals-package.py --build`，退出码 0，模式 `build`，工作区干净，源码提交 `63a0d76a99cee6e712f3cc4bf5488b5028925ecd`。
- 产物：`.cache/nationals-package-2026-11-28/63a0d76a…/图证_国赛作品材料_20261128.zip`，**392830730 字节 / SHA-256 `f88d357abef9344237ebf996d0d1e1da84a24820e21f2abeb5d7a0104c151144`**，8 个文件，`localTest: false`，`readyForCloudUpload: true`，`builtAt 2026-11-28T20:40:48+08:00`。
- 源码包 `04_图证完整源码.zip`：**352819185 字节 / `4862fdbf917dbb19918284fc125121b51cd09ef14dea4edbf0c840538a73b28b`**，1482 个条目（比上轮多 4 条：新增的 `scripts/verify-defense-script.mjs`、两份答辩稿与 06-demo-walkthrough 的两份证据）。
- 四份交付件字节与哈希与前几轮完全一致（仍取自 03 材料冻结清单）：`01_图证作品介绍.pdf` 1047105 / `85e0e653…b8b4`；`02_图证技术报告.pdf` 1680790 / `b9eff99c…a9c4`；`03_图证演示视频.mp4` 36498045 / `5fdae469…1e09`；`08_图证作品说明书.pdf` 775514 / `0d013daf…6f3b`。
- 两个生成的说明文件：`05_运行与提交说明.md` 2880 / `89574c3f…f41c`，`06_评审意见落实说明.md` 2758 / `a488ccab…f004`。这两个哈希每轮都会变（内容含构建时的提交号），不是稳定资产。
- `--check` 同一目录：退出码 0，13 项全通过（8 个文件名集合、CRC、7 项逐项 SHA-256、旁注 `f88d357a…1144`、源码提交与当前 HEAD 一致、`formSubmitted: false`、`officialDeadline: null`、`modelRequests: 0`）。
- **映射口径**：包内 `02_图证技术报告.pdf` 取注册表 `technicalReport.path`，指向**赛事**技术报告（本节当次值 18 页 / 1680790 字节；该文件在 20:58 那一轮随赛事报告重出变为 1680787 / `7cab2b2d…`，又在 21:59 那一轮变为 1680781 / `22c6f17a…`，以最新一节为准）；25 页的开发技术报告（1651674 / `725bd669…`）不在包内，属既定映射而非漏打包。

### 2026-11-28 20:58 在提交 9c24f02 上的重建（赛事报告单测计数更正后）

`competition-report.html` 两处「488 项单测」改为「490 项」并重出 18 页赛事报告后，HEAD 再次前移，按约定在干净工作区重建：

- 命令：`python -X utf8 docs/submission/closeout/create-nationals-package.py --build`，退出码 0，模式 `build`，工作区干净，源码提交 `9c24f02d5df205a0fa6b426f67bdc1c78db3adcc`。
- 产物：`.cache/nationals-package-2026-11-28/9c24f02d…/图证_国赛作品材料_20261128.zip`，**392834904 字节 / SHA-256 `4b0a80b176e16caf31c9b1d3b41ffe914e8b3c43145eaa0e37dd330f6e094111`**，8 个文件，`localTest: false`，`readyForCloudUpload: true`，`builtAt 2026-11-28T20:57:59+08:00`。
- 源码包 `04_图证完整源码.zip`：**352823362 字节 / `c069cb6a6280655b35791435004acfe3951f26e4cbe11f7aa83de3bc5d3da31c`**，仍是 1482 个条目（本轮只改文档与 PDF，未增删文件）。
- 四份交付件：`01_图证作品介绍.pdf` 1047105 / `85e0e653…b8b4`（未动）；**`02_图证技术报告.pdf` 1680787 / `7cab2b2d…94be`（本轮随赛事报告重出而变，此前 1680790 / `b9eff99c…` 已作废；该值随后又被 21:59 那一轮的 1680781 / `22c6f17a…` 取代）**；`03_图证演示视频.mp4` 36498045 / `5fdae469…1e09`（未动）；`08_图证作品说明书.pdf` 775514 / `0d013daf…6f3b`（未动）。
- 两个生成的说明文件：`05_运行与提交说明.md` 2880 / `c19d4aa6…3078`，`06_评审意见落实说明.md` 2758 / `b04a90d8…96b9`；这两个哈希每轮都变，不是稳定资产。
- `--check` 同一目录：退出码 0，13 项全通过（含旁注 `4b0a80b1…4111`、源码提交与当前 HEAD 一致、`formSubmitted: false`、`officialDeadline: null`、`modelRequests: 0`）。
- **映射口径仍然成立**：包内 `02_图证技术报告.pdf` 取注册表 `technicalReport.path`，指向**赛事**技术报告；25 页开发技术报告（1651674 / `725bd669…`）不在包内。

### 2026-11-28 21:59 在提交 b3e1d28 上的重建（单测计数改到 499 后）

`competition-report.html` 两处「490 项单测」改为「499 项」并重出 18 页赛事报告（1680781 / `22c6f17a…`）后，HEAD 再次前移，按约定在干净工作区重建：

- 命令：`python -X utf8 docs/submission/closeout/create-nationals-package.py --build`，退出码 0，模式 `build`，工作区干净，源码提交 `b3e1d281ce39c6307072fdd05807368711b7fd68`。
- 产物：`.cache/nationals-package-2026-11-28/b3e1d281…/图证_国赛作品材料_20261128.zip`，**392843420 字节 / SHA-256 `7865e2a856b46ea8e4b8b012b79d8ef89d7cff4febbdccfd773e91c15a12da0d`**，8 个文件，`localTest: false`，`readyForCloudUpload: true`，`builtAt 2026-11-28T21:59:54+08:00`。
- 源码包 `04_图证完整源码.zip`：**352831884 字节 / `d3279e36d5c3c334eab0b741f57f20d8bcc398a5d78a73ce250ecd3cffdcbcc7`**，1484 个条目（比上轮 1482 多 2 条，来自本轮新增的存证与测试文件）。
- 四份交付件：`01_图证作品介绍.pdf` 1047105 / `85e0e653…b8b4`（未动）；**`02_图证技术报告.pdf` 1680781 / `22c6f17a…9a52`（本轮随赛事报告重出而变；1680787 / `7cab2b2d…`、1680790 / `b9eff99c…` 均已作废）**；`03_图证演示视频.mp4` 36498045 / `5fdae469…1e09`（未动）；`08_图证作品说明书.pdf` 775514 / `0d013daf…6f3b`（未动）。
- 两个生成的说明文件：`05_运行与提交说明.md` 2880 / `8e190742…6e7d`，`06_评审意见落实说明.md` 2758 / `17adc04c…d0c1`；这两个哈希每轮都变（内容含构建时的提交号），不是稳定资产。
- `--check` 同一目录：退出码 0，13 项全通过（含旁注 `7865e2a8…4a0d`、源码提交与当前 HEAD 一致、`formSubmitted: false`、`officialDeadline: null`、`modelRequests: 0`）。
- **映射口径仍然成立**：包内 `02_图证技术报告.pdf` 取注册表 `technicalReport.path`，指向**赛事**技术报告；25 页开发技术报告（1651674 / `725bd669…`）不在包内，属既定映射而非漏打包。

### 2026-11-28 22:26 在提交 f8b5c05 上的重建（收尾定版）

`daf79a5` 按只读核查修正陈旧当前值与互相矛盾的引用、`f8b5c05` 重跑答辩折算证据后，HEAD 前移到 `f8b5c05`，在干净工作区最后一次重建：

- 命令：`python -X utf8 docs/submission/closeout/create-nationals-package.py --build`，退出码 0，模式 `build`，工作区干净，源码提交 `f8b5c05a5b051cb1787ace3667bf80dcfe6b66d7`。
- 产物：`.cache/nationals-package-2026-11-28/f8b5c05a…/图证_国赛作品材料_20261128.zip`，**392859278 字节 / SHA-256 `2a04f4914382dc1e9b87defb893b8cfe573c97fd4f0e63cd4081b57e9b7363c0`**，8 个文件，`localTest: false`，`readyForCloudUpload: true`，`builtAt 2026-11-28T22:26:08+08:00`。
- 源码包 `04_图证完整源码.zip`：**352847742 字节 / `867c3d6970b69e31c3a4ff2d9947c0cb39f01f2bfb5e878e2d6ac2cb41f6706c`**，1486 个条目（比上轮 1484 多 2 条，来自本轮新增的截图自检脚本与存证）。
- 四份交付件：`01_图证作品介绍.pdf` 1047105 / `85e0e653…b8b4`（未动）；`02_图证技术报告.pdf` 1680781 / `22c6f17a…9a52`（未动）；`03_图证演示视频.mp4` 36498045 / `5fdae469…1e09`（未动）；`08_图证作品说明书.pdf` 775514 / `0d013daf…6f3b`（未动）。
- 两个生成的说明文件：`05_运行与提交说明.md` 2880 / `43937f14…efbf`，`06_评审意见落实说明.md` 2758 / `e1e2ab6e…f335`；这两个哈希每轮都变（内容含构建时的提交号），不是稳定资产。
- `--check` 同一目录：退出码 0，13 项全通过（含旁注 `2a04f491…63c0`、源码提交与当前 HEAD 一致、`formSubmitted: false`、`officialDeadline: null`、`modelRequests: 0`）。
- **映射口径仍然成立**：包内 `02_图证技术报告.pdf` 取注册表 `technicalReport.path`，指向**赛事**技术报告；25 页开发技术报告（1651674 / `725bd669…`）不在包内，属既定映射而非漏打包。

### 2026-11-29 在最终包上的干净环境复验

这一轮不重新导出源码：直接拆已经构建好的最终包，把包内 `04_图证完整源码.zip` 解到仓库之外的临时目录，从零安装依赖后跑全部门禁。目的不是再证明一次「能构建」，而是证明**要交出去的那个包本身**能构建、能测、能自检，且包内没有明文密钥与本机路径以外的敏感外发。结构与数据见 [cleanroom-2026-11-29-final.json](cleanroom-2026-11-29-final.json)。

| 项 | 实测值 |
| --- | --- |
| 整包 | `.cache/nationals-package-2026-11-28/f8b5c05a…/图证_国赛作品材料_20261128.zip`，**392859278 字节**，SHA-256 `2a04f4914382dc1e9b87defb893b8cfe573c97fd4f0e63cd4081b57e9b7363c0`，8 个文件 |
| 源码包 | `04_图证完整源码.zip`，**352847742 字节**，SHA-256 `867c3d6970b69e31c3a4ff2d9947c0cb39f01f2bfb5e878e2d6ac2cb41f6706c`，**1486 个条目**（1354 文件 + 132 目录），不含 `.git` |
| 解压产物 | 1354 个文件、400759103 字节（排除 `.git`、`node_modules`、`dist`、`.cache`、`coverage`）；与包内文件条目数逐项一致 |
| 环境 | Windows 10.0.26200.9974、Node v26.8.1、npm 11.19.0、Python 3.14.7、MSYS bash |
| HEAD | 起始 `a20e8f02`，结束时 `41e8e398`（执行期间因并行写文档前移，详见下文「前提偏差」） |

九条门禁，全部在解压目录（仓库之外）执行：

| 命令 | 退出码 | 关键输出 |
| --- | --- | --- |
| `npm ci` | 0 | 213 个包；`node_modules` 131M；`esbuild@0.28.2` 的 postinstall 有未审批提示，不影响后续 |
| `npm run typecheck` | 0 | web / server / e2e 三份 tsconfig 全通过，无诊断 |
| `npm test`（无 `.git`） | 1 | **7 failed / 492 passed（499）**；失败全部来自 `git status --porcelain=v1` 与 `git rev-parse HEAD` 报 `fatal: not a git repository` |
| `npm test`（`git init` 并提交后） | 0 | **32 个测试文件、499 项全通过**，Duration 3.74s；代码未改 |
| `npm run build` | 0 | vite **63 modules transformed**，built in 1.03s；server tsc 成功 |
| `npm run docs:check` | 0 | **213 份文档，1124 条本地链接，0 缺失** |
| `npm run verify:materials` | 0 | **已核对 157 项**；正式视频 398.233 秒、至少 1080p、1 条音轨；**0 次模型请求** |
| `npm run verify:screens` | 0 | **checked 36 / suspicious 0 / dimensionMismatch 0**；整页 27 张、元素截图 9 张 |
| `scripts/verify-demo-walkthrough.mjs` | 0 | 三档全通过：320x640 1569ms、390x844 773ms、1280x900 929ms；investigate 0 次、外部请求拦截 0 次、页面错误 0 次 |

走查脚本输出的 `withinTarget` 为 `false` 属正常：它的 `targetRangeSeconds`（300–480 秒）对应台上讲解时长，脚本量的是机器操作与渲染耗时，两者不能互相替代。

**前提偏差（如实记录）**：任务书给出的起始 HEAD 是 `a20e8f02`，实测该提交存在；但复验执行期间 HEAD 前移到 `41e8e398`（中间还有 `da5a594`），两次提交只改答辩稿与证据/任务文档。后果是重跑 `create-nationals-package.py --check` 时，**「源码提交」漂移检测项由通过变为失败，脚本退出码 1，其余 15 项仍通过**。这是脚本按设计的工作方式，不是包内容损坏：包内 8 个文件的字节与哈希未变，四份交付件哈希未变。本轮不重建包，是否在 `41e8e398` 上重建由负责人决定。

与本轮上一版（2026-11-28 在提交 8728cbb 上的复验）的差异：

- 被测提交：`8728cbb` → 包内 `f8b5c05`。
- 单测规模：488 项 → **499 项**（32 个文件不变）。
- 新增门禁：`npm run verify:screens` 与 `scripts/verify-demo-walkthrough.mjs`，上一轮没有这两项。
- 源码包条目：1484 / 1323 个文件级记录 → **1486 个条目 / 1354 个文件**。
- 文档规模：`197 份 / 1004 条链接` → 解压包内 `213 份 / 1124 条链接`（主仓库当前 213 份 / 1132 条，差额来自本轮并行写入的证据文档）。
- 泄漏扫描口径：上一轮用 grep 扫解压树，本轮直接按条目解码源码包，并对手机号正则补了十六进制边界排除（`(?<![0-9a-fA-F])1[3-9]\d{9}(?![0-9a-fA-F])`），把上一轮落在 sha256 串内部的 12 处误报排掉。

泄漏扫描结论：

- 明文 API 密钥、手机号：**0 命中**。整包按字节扫描时 `04_图证完整源码.zip` 内部计到 2 次 `sk-` 前缀，是压缩流里的偶然字节，解压树上同长度正则 0 文件；解压树上可检索到的 `sk-` 全是 `tests/` 里的短测试串（`sk-test` 等，少于 16 字符）。
- 包内没有 `.env`，只有 `.env.example`，含值的两个键是默认端口。
- **一条交付卫生问题（已处置）**：上一轮复验证据 `cleanroom-2026-11-28.json` 的 3 处导出包绝对路径里带有本机真实 Windows 账户名，且已随提交 `9832e14` 进入源码包。2026-11-29 已把这三处与本节对应表述一起替换为 `<本机账户>`，并在该 JSON 里加了 `redaction` 字段说明改动范围与原因；历史提交里仍有旧值，重写历史不在本轮范围。
- **另一条（已处置）**：仓库根目录曾有一个被跟踪的调试输出文件 `n`（294 字节，内容是 `numeric=… ids=["fake-1"…]` 这类记录），不含密钥与个人信息，但不属于仓库内容，2026-11-29 已从索引删除。

这一节证明什么、不证明什么：

- 证明：包内源码能在没有 `.git`、没有 `node_modules`、没有历史产物的干净目录里安装、类型检查、跑完 499 项单测、构建、通过材料与截图自检；包内文件字节与校验清单一致；包内没有明文密钥与手机号。
- 不证明：截图只有结构与像素统计（不是空白、尺寸与清单一致），**不能替代人看布局、文案与错别字**；不证明已上传、已通过赛事形式审查、官方截止日期已核对；不覆盖第二台电脑复验、目视复核 36 张截图与重录视频；不覆盖依赖审计（`npm audit` 的 vulnerabilities 项本轮未处理）。

## 2026-11-29 02:06 在 HEAD `06ce87c` 上的重建（与上一节包对齐）

上一节复验的是 `f8b5c05` 的包，复验期间 HEAD 前移到 `41e8e398`，`--check` 的「源码提交」检测项因此失败。之后又做了两件会改仓库内容的事（去掉证据里的本机账户名、`git rm` 调试残留 `n`），提交为 `06ce87c`。为了让「包 = 当前 HEAD」重新成立，在干净工作区重建了一次。

- 命令：`python -X utf8 docs/submission/closeout/create-nationals-package.py --build`，退出码 0，模式 `build`，工作区干净，源码提交 `06ce87cae3e4ba4f1fbf4493af1c3ef361591250`。
- 产物：`.cache/nationals-package-2026-11-29/06ce87cae3e4ba4f1fbf4493af1c3ef361591250/图证_国赛作品材料_20261129.zip`，**392872634 字节 / SHA-256 `a1ea2d00a19fc28561ae06ef600facf4e80596765e5850d414e923e91603c27d`**，8 个文件，`localTest: false`，`readyForCloudUpload: true`，`builtAt 2026-11-29T02:06:22+08:00`。
- `--check` 同一目录：退出码 0，**13 项全通过**（文件名集合、CRC、7 项逐项 SHA-256、旁注 `a1ea2d00…c27d`、源码提交与当前 HEAD 一致、`formSubmitted: false`、`officialDeadline: null`、`modelRequests: 0`）。
- 包内与上一轮（`f8b5c05`）的差异只有源码包与两份 md：`04_图证完整源码.zip` 352861098 / `13ea35ea3dbe5855ef5d8bc4e2044c46425aba1a78a4bd40dea79989888810fe`；`05_运行与提交说明.md` 2880 / `bc9fe4e0647e731cb2756c75bbf8099390ae89020b4f38d6641588de87e342a4`；`06_评审意见落实说明.md` 2758 / `a49f6f6a5da91e6a3dba33e5803c2d961a5f5725c0c70811dffecdd40ea98301`。四份交付件字节与哈希未变：`01` 1047105 / `85e0e653…`、`02` 1680781 / `22c6f17a…`、`03` 36498045 / `5fdae469…`、`08` 775514 / `0d013daf…`。
- 重建前的门禁：`npm run typecheck` 0；`npm test` **32 文件 / 499 项**；`npm run docs:check` 213 份 / 1133 条链接 / 0 缺失；`npm run verify:materials` 157 项 / 0 次模型请求。
- 仍未做：任何人工项（官方通知核对、真实 UID 与手机号、网盘链接、提交回执、第二台电脑、截图逐张目视、有声视频听审、A/B 分工）。ZIP 名日期是 `20261129`，若正式提交在 12 月，重新构建即可，脚本按当天日期命名。

### 最终一版包（提交 `ed60a06`）

记录本节会在提交后让 HEAD 前移，所以按「建包时就地校验、事后只记录」的顺序做：

- 产物：`.cache/nationals-package-2026-11-29/ed60a06be464d442cd1b940dc6a2cfc4b302d90d/图证_国赛作品材料_20261129.zip`，**392873348 字节 / SHA-256 `a9a452f39e7ba973744a317d4e0eedca366f1622383c6e5342cd22d62225ba30`**，8 个文件，`localTest: false`，`readyForCloudUpload: true`，`builtAt 2026-11-29T02:07:35+08:00`，源码提交 `ed60a06be464d442cd1b940dc6a2cfc4b302d90d`。
- 包内：`04_图证完整源码.zip` 352861812 / `f9ffaed1b901c71a4cae74be6a580cc5d329e2ab42e5001d6777a8d7d999c315`；`05_运行与提交说明.md` 2880 / `3f4029be18f0b1dc4a846f9fca65c2abc40aa870a44e4a7249e99656765d81a6`；`06_评审意见落实说明.md` 2758 / `967c1c92aed54a52b02d7b50d4aa94dba81a565e7607ec192afdaead6b1b366e`；四份交付件字节与哈希同上一轮未变。
- `--check` 在建包后立即执行：退出码 0，13 项全通过（含「源码提交：与当前 HEAD 一致（ed60a06…）」）。
- **已知漂移**：本记录提交后 HEAD 会前移，再做 `--check` 时「源码提交」一项必然报不一致，其余 12 项仍通过。这不是包坏了，是脚本按设计提醒「包不等于当前 HEAD」。正式上传前应重跑一次 `--build`，让包与当时的 HEAD 对齐，并把新的字节与 SHA-256 记在提交回执旁。

