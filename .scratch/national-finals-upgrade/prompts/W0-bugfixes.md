# W0 · 优先 Bug 修复（底座任务，先合入 `main`）

- Task ID: `W0`
- Branch: `fix/nf-wave0-bugs`
- Status: `completed`（2026-11-28 已在 `main` 完成修复与验收，已解锁 W1-A/B/C/D 与 W2-E）
- Blocked by: 无（基线提交 `567c692`）
- Owned Files:
  - `shared/source-retrieval.ts`
  - `tests/source-retrieval.test.ts`
  - `tests/candidate-preflight.test.ts`
  - `tests/source-audit-recording.test.ts`
  - `server/source-replay.ts`
  - `server/app.ts`（仅追加 `GET /api/source-audit/replays` 列表路由）
  - `web/pages/SourceAuditPage.vue`（仅修复第 553 行硬编码文件名与回放列表读取）
  - `tests/api.test.ts`（如需补接口断言）
- Forbidden Files:
  - 严禁修改 `samples/holdout-v2/manifest.json` 锁定的 12 个运行文件：
    `scripts/holdout-evaluation.ts`、`scripts/holdout-fixtures.ts`、`scripts/evaluate-holdout.ts`、`tests/holdout-evaluation.test.ts`、`server/source-investigation.ts`、`server/source-prompt.ts`、`server/source-tools.ts`、`shared/source-audit.ts`、`shared/source-library.ts`、`server/anthropic-messages.ts`、`server/model-settings.ts`、`package-lock.json`
- Merge Hook: 完成后先合入 `main`，再解锁 `W1-A`、`W1-B`、`W1-C`、`W1-D`、`W2-E` 并行开炮。

## 可直接复制给执行 Agent 的提示词

```text
你是「图证（tuzheng）」国赛冲刺线的 W0 执行 Agent。请在分支 `fix/nf-wave0-bugs` 上基于最新 `main` 修复 3 个实测 Bug，不得修改 `samples/holdout-v2/manifest.json` 锁定的 12 个运行文件，不得发起任何付费模型请求（0 次模型调用）。

### 硬约束
1. 绝对禁止修改以下 12 个冻结锁文件：
   `scripts/holdout-evaluation.ts`、`scripts/holdout-fixtures.ts`、`scripts/evaluate-holdout.ts`、`tests/holdout-evaluation.test.ts`、`server/source-investigation.ts`、`server/source-prompt.ts`、`server/source-tools.ts`、`shared/source-audit.ts`、`shared/source-library.ts`、`server/anthropic-messages.ts`、`server/model-settings.ts`、`package-lock.json`。
2. 保持 `npx tsx scripts/evaluate-retrieval.ts` 三臂对照指标不退化（hybrid 保持 Top-1 9/9、引用 9/9、段落 9/9、冲突可见 4/4、错误确定性 0、留空 2/2）。

### 需要修复的 3 个 Bug

#### Bug 1：TF-IDF 余弦相似度分母未对完整段落向量归一化（`shared/source-retrieval.ts`）
- 现状：`shared/source-retrieval.ts` 第 189–197 行在计算 `documentVector` 时先执行了 `if (!queryVector.has(token)) continue;`，导致 `documentNorm` 只计算了与查询词交集的分量，丢失了段落长度惩罚，长噪音段落得分虚高。
- 修改：
  1. 用完整 `frequencies`（不要跳过 `!queryVector.has(token)`）计算全段落 TF-IDF 向量的 `documentNorm`；点积 `dot` 仍只对交集词累加 `tf * idf * queryWeight`。
  2. 在 `searchSourceLibraryHybrid` 中对每份文档缓存一次 `paragraphsOf(document)` 的结果，避免第 250/265 行重复分词切句。
  3. 同步增强 `metricCandidates` 匹配：保持 `核心CPI` / 错别字不命中（不破坏 `falseCertainty: 0`），同时支持常见简称（如 `normalizeForMatch` 命中 `document.aliases`）精确匹配。
- 单测：在 `tests/source-retrieval.test.ts` 增加回归测试，构造「精准短段落 vs 含大量无关词但蹭到 1 个查询词的长噪音段落」，验证修复后精准短段落的 `vectorScore` 严格高于长噪音段落。

#### Bug 2：评委下载 ZIP（无 `.git` 目录）直接运行 `npm test` 失败 7 项
- 现状：`README.md` 已记录无 `.git` 时 `tests/candidate-preflight.test.ts` 与 `tests/source-audit-recording.test.ts` 会因调用 `git` 报 `fatal: not a git repository` 而失败 7 项。
- 修改：
  1. 在 `tests/candidate-preflight.test.ts` 与 `tests/source-audit-recording.test.ts` 中检查当前工作目录是否存在 `.git`（例如 `existsSync(resolve(process.cwd(), ".git"))`）。
  2. 在真实仓库（存在 `.git`）下保持 100% 严格执行原有全部断言；在无 `.git` 的纯快照解压目录中，仅对强依赖仓库 `.git` 历史/状态的用例使用 `it.skipIf(!hasGitRepo)`（或将 `captureProvenance` 的非临时目录测试与临时 `git init` 目录测试区分开——注意临时目录自建 `git init` 的用例在无外层 `.git` 时仍可执行！）。
  3. 在无 `.git` 的临时目录复制一份测试或用 mock 验证该降级条件不会掩盖真实仓库里的任何失败。
  4. 注意不要修改冻结的 `tests/holdout-evaluation.test.ts`。

#### Bug 3：历史回放文件名硬编码 & 缺少多回放清单接口
- 现状：`web/pages/SourceAuditPage.vue` 第 553 行将 `selectedFileName.value` 硬编码为 `"cpi-2025-12.png（历史归档）"`；`server/source-replay.ts` 只支持单个固定回放且缺少清单枚举接口，不利于后续挂入「新版 hybrid 段落定位 + 追问补证」多条回放。
- 修改：
  1. 在 `server/source-replay.ts` 中导出 `SOURCE_REPLAYS`（数组/映射）和 `listSourceReplays()`，返回每条回放的 `meta` 摘要（保留默认 `product-live-2026-10-13` 字节级兼容，确保既有 `e2e/source-replay.spec.ts` 与 API 测试全部通过）。
  2. 在 `server/app.ts` 新增 `GET /api/source-audit/replays`，返回 `{ replays: listSourceReplays() }`；保留既有 `GET /api/source-audit/replay?id=...` 契约不变（未知 id 仍返回 404 `REPLAY_NOT_FOUND`）。
  3. 在 `web/pages/SourceAuditPage.vue` 第 553 行改为从 `replay.meta.imageUrl` 提取真实文件名（例如 `const fileName = replay.meta.imageUrl.split("/").pop() || "archive.png"; selectedFileName.value = `${fileName}（历史归档）`;`），并在结果不变前提下保持既有 `data-testid` 不变。

### 验收与收尾（必须全部执行并实测通过）
1. 运行：
   - `npm run typecheck`
   - `npm test`
   - `npx tsx scripts/evaluate-retrieval.ts`
   - `npm run build`
   - `npm run test:e2e -- e2e/source-replay.spec.ts e2e/source-audit.spec.ts`
   - `npm run docs:check`
2. 模拟无 `.git` 场景抽检 `tests/candidate-preflight.test.ts` 与 `tests/source-audit-recording.test.ts` 逻辑（勿破坏工作区 `.git`）。
3. 提交代码到 `fix/nf-wave0-bugs`，更新 `.scratch/national-finals-upgrade/TODO.md` 中 `W0` 的 `Status` 为 `completed`，记录 commit SHA 与实测数字。
```
