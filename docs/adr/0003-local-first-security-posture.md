# 本地优先的安全姿态：暂不改依赖、可见性以实测为准、许可证保留所有权利、不启用依赖机器人

**Status:** accepted（2026-11-28）

2026-11-28 对远端与本地做了一次只读巡检，发现四件互相关联的事：`npm audit` 报 11 项告警、README 里还写着仓库是 PUBLIC 而实测已是 PRIVATE、仓库没有许可证文件、Dependabot 未开启。四个决定写在这里，配套的原始命令输出见 [远端巡检记录](../evidence/national-finals-2026/06-cleanroom-submit/remote-audit-2026-11-28.md)。

## 决策

### 一、赛事提交前不升级依赖，告警如实记录不隐匿

**实测证据。**

- `npm audit`：共 11 项，critical 2 / high 6 / moderate 3 / low 0 / info 0。
- `npm audit --omit=dev`：共 6 项，high 5 / moderate 1，critical 0。
- 直接依赖相关的六条：`multer`（high，异步 fileFilter 在请求销毁后才触发导致 DoS）、`openai`（high，经 `zod`）、`zod`（high，校验超大受限集合时内存耗尽）、`concurrently`（critical，devDependency，经 `shell-quote` 命令注入）、`vite`（high，devDependency，经 `launch-editor`）、`vitest`（moderate，devDependency，经 `@vitest/mocker`）。间接项另有 `body-parser`（high）、`qs`（moderate）、`source-map-js`（high）。
- 冻结锁：`samples/holdout-v2/manifest.json` 的 `runtime` 以 `runtimeHashMode: "utf8-lf"` 锁定 12 个文件，其中包含 `package-lock.json`；`scripts/holdout-evaluation.ts:61` 的 `verifyPack` 对每个 runtime 文件比对 `runtimeSha256`，不符即抛 `冻结运行代码改变：<file>`，源码注释写明「只核验，绝不自动更新锁」。

**理由。** 任何依赖版本变动都会改动 `package-lock.json`，直接让 `tests/holdout-evaluation.test.ts` 变红，并推翻「题集在看见结果之前冻结」这一证据属性——而这份冻结证据是技术报告与答辩的支点。用一次依赖升级换掉告警，代价是把已冻结的实验前提拆掉，不划算。

**降险措施（都是代码事实，不是推测）。**

- 服务只监听回环地址：`server/index.ts:17` `const server = app.listen(port, "127.0.0.1");`，不对外提供端口。
- 请求体上限：`server/app.ts:212` `app.use(express.json({ limit: "32kb" }));`。
- 上传上限：`server/app.ts:208-211` `multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } })`。
- 未使用 multer 的 `fileFilter` 选项（`grep -n fileFilter server/app.ts` 无命中），因此该 DoS 条目的触发前提在本仓库不成立。
- `zod` 只校验本地请求体，输入规模被 32kb 上限约束。

**结论。** 提交前不改依赖；`npm audit` 结果逐条抄进 ADR 与巡检记录；材料里不写「无已知漏洞」。赛后或不处冻结期时再统一升级。

**备选与否决。** 用 `overrides` 只顶掉有告警的间接依赖——仍会改锁文件，冻结校验同样失败。把冻结校验放宽成「只核验题面与图片」——等于自己拆掉证据边界，且要改已冻结的运行代码，连锁改动更大。

### 二、仓库可见性只写实测，不复述历史结论

**实测证据。** `gh repo view Iskuyal/tuzheng --json isPrivate,visibility` 返回 `{"isPrivate":true,"visibility":"PRIVATE"}`。历史记录 `docs/evidence/non-video-closeout-2026-10-23/anonymous-access.json` 的 `sourceSha` 是 `4d37f74c45862006880edf53b0b19fd6f8b8cc30`，当时的匿名访问检查确实通过。

**理由。** 两者都对，但描述的不是同一个时点。文档若继续只写「已设为 PUBLIC 并通过匿名访问检查」，评委按公开状态去取用材料会直接失败，比不写更糟。

**处理。** `README.md` 第 61 行改成两段事实：2026-10-23 曾公开、结论只对应 `4d37f74`；2026-11-28 实测为 PRIVATE、匿名访问不再成立、取用改用仓库 ZIP 或被授权后的 `git clone --depth 1` 或网盘包，是否重新公开由负责人决定。旧证据文件保持原样不改，它就是那个时点的记录。

### 三、许可证采用「保留所有权利」，不套用开源许可

**理由。** 仓库包含团队自制的演示视频、赛事提交材料和第三方公开资料的引用。视频与文档的权利人是团队本身，第三方资料的权利人是各原始发布方；团队无权替第三方授权。套一份 MIT 或 Apache 文本，等于对这些内容做了没有依据的对外授权。

**处理。** 新建根目录 `LICENSE`，写明版权年份 2026 与「岭南凤翔团队」，未经书面许可不得复制、修改、分发、商用；`samples/` 与 `docs/evidence/` 的引用内容原始权利归各发布方；第三方依赖按各自许可证（见 `package-lock.json`）；末句写明本文件不构成对赛事主办方要求的豁免，赛事规则另有约定时以赛事规则为准。

**备选与否决。** 选 MIT——对第三方资料无权授权。干脆不放许可证——默认也是保留所有权利，但读者无法从仓库看出团队意图，且与「明确边界」的提交纪律不符。

### 四、不启用 Dependabot 版本更新

**实测证据。** `gh api repos/Iskuyal/tuzheng/vulnerability-alerts` 返回 404（该端点还需要 admin 类 scope，当前令牌 scope 为 `gist, read:org, repo`）；`gh api repos/Iskuyal/tuzheng/dependabot/alerts` 返回 403，正文是 `Dependabot alerts are disabled for this repository.`。

**理由。** 即便补上配置，Dependabot 的自动 PR 必然改 `package-lock.json`，直接触发第一条的冻结锁失败；而且在冻结期内引入无人复核的依赖变更，与「每次只完成一条端到端路径」的节奏冲突。

**结论。** 保持关闭；依赖升级作为赛后的独立事项处理，升级时同步重冻结题集并在提交里说明。

## 副作用与边界

- `npm audit` 的 11 项在赛前一直存在，评委若自行运行会看到同样的数字。这一点已写进 ADR 与巡检记录，不藏。
- 不启用 Dependabot 意味着没有自动的安全通告。作为替代，巡检记录里保留了 `npm outdated` 的相关条目（`@playwright/test` 1.63.0→1.65.1、`@types/node` 24.13.6→24.19.4、`@vitejs/plugin-vue` 6.0.9→6.0.11、`concurrently` 9.2.4→10.0.7、`@types/supertest` 6.0.3→7.2.1），赛后照着升。
- 保留所有权利会限制他人复用代码，这是有意选择；赛事规则若要求公开源码，以赛事规则为准。

## 备选方案与否决理由

- **整体升级依赖再重冻结题集**：重冻结要重跑题集、重写报告里所有数值，工作量远超收益，且赛前重跑会引入新的不确定性。
- **把仓库改成 public 并补开源许可证**：视频与第三方资料的授权问题没有解决，公开反而是放大风险。
- **只写「依赖审计已评估」不列数字**：评审无法复核，等于把结论当证据用。
