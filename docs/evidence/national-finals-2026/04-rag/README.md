# 04 RAG 三臂离线对照实验

生成时间：2026-11-28（Asia/Shanghai）｜首次记录于 `08a18899` 的未提交工作区，随 `4481142` 提交；2026-11-28 在 `8728cbb` 上重跑并逐字段比对一致
模型调用：**0 次**（`modelCalls: 0`，`execution: "offline: fixed library + fixed queries; no network, no model"`）

## 三臂定义

| 臂 | 含义 | 启用方式 |
| --- | --- | --- |
| no-retrieval | 不返回任何材料，用于对照「没有检索时会怎样」 | 实验内直接构造 |
| legacy | 旧排序 `searchSourceLibrary`（整篇文档级） | `SOURCE_RETRIEVAL=legacy` 回退 |
| hybrid | 段落级 BM25 + TF-IDF 混合检索与重排 `searchSourceLibraryHybrid` | 默认路径 |

三臂共用**同一套固定问题集与同一份资料库**，数值一致性按资料原文的 measure 复算。

## 固定输入

- 问题集：[retrieval-cases.json](retrieval-cases.json)｜11 条（9 条可回答 + 2 条应留空）｜SHA-256 `ebed6d636952bff425860aa117dbdb01da7a3161a73f8a13ffc6aeea1c0de5d3`
- 资料库：`shared/source-library.ts`｜SHA-256 `4732b84a1e8e07d3a8a24e55f6d2533bb9e6c50490ee371fd93bdda4aace925e`

## 重跑命令

```bash
npx tsx scripts/evaluate-retrieval.ts
```

脚本把完整 JSON 写到 stdout；本目录的 [retrieval-comparison.json](retrieval-comparison.json) 是该次 stdout 的原样保存。

## 实测汇总（`summary` 字段）

| 指标 | no-retrieval | legacy | hybrid |
| --- | --- | --- | --- |
| 可回答题数 | 9 | 9 | 9 |
| Top-1 命中 | 0 | 6 | **9** |
| 引用正确 | 0 | 6 | **9** |
| 段落级证据 | 0 | 0 | **9** |
| 口径冲突可见（4 题） | 0 | 0 | **4** |
| 错误确定性结论 | 0 | **2** | **0** |
| 应留空题（2 题）正确留空 | 2 | 0 | 2 |

读法：legacy 能给出 6/9 的整篇级命中，但**看不到任何口径冲突**（4 个 CPI 同环比/修订口径案例全部不可见），并产生 **2 次错误确定性结论**；hybrid 在同样输入下 9/9 命中、9/9 引用正确、9/9 定位到段落、4/4 冲突可见，且 0 次错误确定性结论。

## 可重复性

连续执行两次，stdout 字节完全一致（2026-11-28 实测）：

```
RUN1=7EE4872127D066C5FEECB606DD58A5FE535D0730984B8081FE4E98ED54D1AEDD
RUN2=7EE4872127D066C5FEECB606DD58A5FE535D0730984B8081FE4E98ED54D1AEDD
SAME=True
```
**限定**：这条只说明「同一次工作区状态下连跑两次输出相同」。整份 JSON 与目录内 [retrieval-comparison.json](retrieval-comparison.json) 并不逐字节相等——`code` 字段记录生成时的 `commit`／`dirty`／`status` 快照，工作区一变它就会变。报告共 8 个顶层键：`schema`／`generatedBy`／`modelCalls`／`execution`／`code`／`inputs`／`summary`／`note`。2026-11-28 那次重跑实测只有 `code` 不同，其余 7 个键逐字段相同。同日后 `scripts/evaluate-retrieval.ts` 的 `note` 文案随默认检索切换改成「hybrid 是当前默认检索；legacy 是旧排序，设 `SOURCE_RETRIEVAL=legacy` 可回退」，冻结文件不改，所以现在再重跑会多出 `note` 一处差异：差异共 `code` 与 `note` 两处，`summary`／`execution`／`inputs`／`schema`／`generatedBy`／`modelCalls` 仍逐字段相同。对外表述请用「同一提交、同一工作区内重跑，结果字段逐字段一致」，不要写成「与冻结文件字节完全一致」。

## 失败与降级案例（必须保留）

- `core-cpi-unanswerable`（问「核心 CPI」）与 `typo-cpi-unanswerable`（含错别字）：资料库无对应条目。legacy 仍返回普通 CPI 的 3 条 hit 并标 `reason: "unexpected-hits"`，记 `falseCertainty: 2`；hybrid 的指标门禁直接返回 `no-hits（正确留空）`，不生成确定性结论。
- legacy 的 4 个口径冲突案例（CPI 同环比、社零修订）全部不可见，记 `contradictionsVisible: 0/4`；hybrid 通过段落级定位和修订加权变为 4/4。这是引入 hybrid 的直接理由。

## 本轮验证命令与结果

| 命令 | 结果 |
| --- | --- |
| `npx tsx scripts/evaluate-retrieval.ts`（跑 2 次） | 成功，stdout 字节一致，见上 |
| `npm run typecheck` | 通过（web / server / e2e 三套 tsconfig） |
| `npx vitest run tests/source-retrieval.test.ts tests/source-audit.test.ts` | 2 个文件、**71 项通过**（source-retrieval 7 + source-audit 64） |
| `npm test` | 32 个文件、**488 项通过**（该次为提交 `8728cbb`；2026-11-28 晚先新增 2 项检索默认模式用例到 490 项，再新增 9 项检索边界与跨轮一致性用例，当前为 499 项） |
| `npm run build` | Vite 63 模块 + server tsc 通过 |
| `npm run test:e2e -- e2e/source-audit.spec.ts` | **45 项通过**（15 用例 × 320/390/1280 三档，32.0s；轨迹面板改版后复跑） |
| `npm run docs:check` | 197 份文档、1004 条本地链接、0 缺失 |

## 边界

- 全部为**离线**实验：固定资料库 + 固定问题集，没有真实模型调用，没有网络抓取。
- 本文件记录的是 `08a1889` + 04 未提交改动；这些改动已随 `4481142` 提交并推送到 `origin/main`。
- 2026-11-28 在 `8728cbb` 上用 `npx tsx scripts/evaluate-retrieval.ts` 重跑一次，`summary` 与目录内 `retrieval-comparison.json` **逐字段相同**（脚本比对 `JSON.stringify` 相等），说明该对照可由固定问题集与固定资料库复现；重跑仍为 0 次模型调用。
- 界面侧「命中 N 条 / 采用与淘汰原因」由 `web/pages/SourceAuditPage.vue` 承担；`e2e/source-audit.spec.ts` 已在 320/390/1280 三档断言“命中段落 i/n”和“本次引用/未采用”，但截图证据仍归 05 任务。
- “向量”是离线 TF-IDF 余弦，不是神经 embedding；结论仅限本问题集与当前资料库，不外推为“通用检索显著提升”。
- 默认已启用段落级混合检索；设 `SOURCE_RETRIEVAL=legacy` 可回退到旧排序。默认切换后本目录 [retrieval-comparison.json](retrieval-comparison.json) 里的 `note` 文案已过时（冻结文件不再改动），`summary` 三臂数值仍与本轮重跑逐字段相同。也不再需要设 `SOURCE_RETRIEVAL=hybrid`——设成 `hybrid` 与不设等价，只有设成 `legacy` 才改变行为（`shared/source-retrieval.ts` 的 `sourceRetrievalMode()` 只判断取值是否等于 `legacy`，其余取值含不设与拼错都按 hybrid 处理）。
