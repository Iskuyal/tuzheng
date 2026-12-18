# 改动评审：走 PR，不直接推 main

本文件规定改动如何进入 `main`。它与[任务跟踪约定](issue-tracker.md)、[分诊标签](triage-labels.md)并用。

## 为什么

2026-11-29 之前，本仓库的改动全部由协作者直接 `git push` 到 `main`：从 `db269e9` 到 `567c692` 之间累计 62 个提交、没有一个是经过评审的合并。那是历史做法，不是本仓库想要的做法。直接推 `main` 的问题不是"会不会出错"，而是**负责人没有任何一个地方能一次性看到"这一批到底改了什么"**——只能翻提交列表，而提交说明天然是碎片。

从本文件生效起，改动通过 Pull Request 进入 `main`。

## 流程

1. 从最新的 `main` 开分支，命名 `<类型>/<短语>`，类型用 `feat`、`fix`、`docs`、`test`、`chore` 之一，例如 `docs/pr-review-workflow`。
2. 在分支上提交，提交说明用中文（见 [AGENTS.md](../../AGENTS.md) 的「提交」条）。
3. 推送分支并开 PR，base 是 `main`。PR 描述按 [模板](../../.github/pull_request_template.md) 填，自测项必须逐条勾选并粘贴命令输出。
4. 等 CI（`.github/workflows/ci.yml`）在 PR 上跑完并通过。
5. **由负责人（仓库 owner）评审并合并**。协作者的令牌有 `push` 权限但没有 `admin`，无法自行开启分支保护，也无法在需要审批时批准自己的 PR。
6. 合并后按负责人要求处理分支。

本轮国赛整合已获负责人明确授权。使用 `codex/project-integration` 创建单独 PR，独立 Agent 对固定提交复验、问题修复且对应 CI 通过后，由主控 Agent 合并并跟踪主线 CI。保留原 PR、分支和历史。代理复审不代表负责人已人工签字。

## 评审看什么

- 是不是只做了一条端到端路径，而不是顺手改了五处。
- 自测项是不是真的跑过，命令输出与结论是否对得上。
- 有没有把计划写成已交付（对照 [docs/PHASES.md](../PHASES.md) 的阶段状态）。
- 有没有动到被 `samples/holdout-v2/manifest.json` 的 `runtime` 哈希锁定的 12 个文件；动了就等于推翻"题集在看见结果前冻结"这条证据。
- 文档里的数字是不是当次实测值，有没有写死会随并行改动漂移的计数。

## CI 在 PR 上做什么

`.github/workflows/ci.yml` 的触发条件包含 `pull_request`，步骤与 `main` 上完全一致：文档本地链接、当前提交材料与录制指纹、类型检查、构建、单元与 API 行为测试、实录预算恢复回归、固定样例评测、独立预留题冻结与三臂替身验证、SVG→PNG 同源核对、浏览器端到端测试（320／390／1280）。全程离线，不配置模型密钥，也不执行 `npm run eval:source-audit`。

`concurrency: group: ci-${{ github.ref }}, cancel-in-progress: true` 意味着同一分支连续推送会取消前一次运行——被取消不是失败，看最后一次。

## 负责人还需要手动做一次的事

协作者令牌没有 `admin` 权限，分支保护只能在 GitHub 网页或用有 admin 权限的令牌设置。建议在 `main` 上启用：

- Require a pull request before merging（至少 1 个 approving review）
- Require status checks to pass（选 `verify`）
- Do not allow bypassing the above settings

开启之后，直接 `git push origin main` 会被拒绝，规则由平台强制执行，不再依赖自觉。

## 历史提交怎么算

`db269e9..567c692` 这 62 个提交是规则生效前直接推上去的，已经通过 CI，工作区干净，不作回溯重写。它们的内容与门禁结果记录在 [`.scratch/national-finals-2026/map.md`](../../.scratch/national-finals-2026/map.md)，需要追溯时按那里的时点读。
