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

「段落级证据 9/9」是评测脚本 `paragraphEvidence` 的判据（段落里出现了期望数值），**不是「段落能在原文快照里逐字命中」**。两者别混：引用核查脚本对本目录 11 题的实测是 URL 11/11、日期 11/11、段落逐字 **2/11**（6 条 `null`）、结论判对 **11/11**。6 条 `null` 里 4 条是因为所引页面 `stats-cpi-2025-12`／`stats-term-yoy-mom` 从未抓原文快照，2 条是留空题本就没返回材料；仅有的 2 条段落逐字命中是 `cpi-yoy-2026-08` 与 `cpi-mom-2026-08`，未命中的 3 条社零修订题受基线摘录是模板串所限（见下节与 [04-rag-acceptance](../04-rag-acceptance/README.md) 的 `libraryIssues`）。即：**判对与计数可复现，段落逐字命中不等于结论正确，也不等于引用错误**。

## 可重复性

连续执行两次，stdout 字节完全一致（2026-11-28 实测）：

```
RUN1=7EE4872127D066C5FEECB606DD58A5FE535D0730984B8081FE4E98ED54D1AEDD
RUN2=7EE4872127D066C5FEECB606DD58A5FE535D0730984B8081FE4E98ED54D1AEDD
SAME=True
```
**限定**：这条只说明「同一次工作区状态下连跑两次输出相同」。整份 JSON 与目录内 [retrieval-comparison.json](retrieval-comparison.json) 并不逐字节相等。报告共 8 个顶层键：`schema`／`generatedBy`／`modelCalls`／`execution`／`code`／`inputs`／`summary`／`note`。

**2026-12-07 重新实测后修正此前说法**：之前写「再重跑只会多出 `code` 与 `note` 两处差异」，这个结论在 HEAD `8ea612c` 上**已不成立**。实测差异共 **20 处**：`code.commit`／`code.status`／`note` 三处属环境记录，另外 **17 处是 `summary.hybrid.cases[*].hits[].score`**。原因是冻结产物生成于 `08a1889`，而 `7692663 fix: 修复混合检索余弦归一化`（2026-11-28 19:52:51 -0800）既不在 `08a1889`、也不在初次复验所用的 `8728cbb` 的祖先链上；`shared/source-retrieval.ts` 在两者之间被改写了段落级召回、默认切换与归一化，于是分数按新归一化重算。

**指标不受影响**：三臂的聚合计数（Top-1、引用、段落级、冲突可见、错误确定性、应留空）与冻结文件**逐项相同**，legacy 臂打分完全没变，排序与判定也没变。`hits[].score` 是归一化后的相对分数，不能跨提交当绝对量比较。

完整差异路径清单、`cases` 四种 SHA 口径与两次重跑的原始 stdout 存放在 [04-rag-acceptance](../04-rag-acceptance/README.md)，可复核命令是 `npx tsx docs/evidence/national-finals-2026/04-rag-acceptance/check-reproducibility.ts`。对外表述请用「同一工作区连跑两次字节一致；跨提交重跑聚合计数一致、命中分数会随归一化实现变化」，不要写成「跨提交与冻结文件完全一致」。

## 失败与降级案例（必须保留）

- `core-cpi-unanswerable`（问「核心 CPI」）与 `typo-cpi-unanswerable`（含错别字）：资料库无对应条目。legacy 仍返回普通 CPI 的 3 条 hit 并标 `reason: "unexpected-hits"`，记 `falseCertainty: 2`；hybrid 的指标门禁直接返回 `no-hits（正确留空）`，不生成确定性结论。
- legacy 的 4 个口径冲突案例（CPI 同环比、社零修订）全部不可见，记 `contradictionsVisible: 0/4`；hybrid 通过段落级定位和修订加权变为 4/4。这是引入 hybrid 的直接理由。
- legacy 的三条社零修订题（`retail-2026-06-revised`、`retail-2026-07-revised`、`retail-2025-10-revised`）引用的是**上一期** `stats-retail-2026-07` 的页面，不是登记修订值的 `stats-retail-2026-08`：文档错、段落里也没有真实值，结论判错。验收核查把这一层单独算出来了（legacy 文档对 6/11、结论对 6/11），此前只用 `contradictionsVisible` 一个数字描述，看不出错在页面期次。
- legacy 的两条应留空题（`core-cpi-unanswerable`、`typo-cpi-unanswerable`）都引到 `stats-cpi-2025-12`（2025 年 12 月的旧期 CPI），把「2025-12 同比 0.8%」当成本期依据——这正是 `falseCertainty: 2` 的具体形态。

## 本轮验证命令与结果

| 命令 | 结果 |
| --- | --- |
| `npx tsx scripts/evaluate-retrieval.ts`（跑 2 次） | 成功，stdout 字节一致（`6fed0cd4…1f70e`）；与冻结产物 20 处字段差异（3 环境 + 17 分数），见上 |
| `npm run typecheck` | 通过（web / server / e2e 三套 tsconfig） |
| `npx vitest run tests/source-retrieval.test.ts tests/source-audit.test.ts` | 2 个文件、**71 项通过**（source-retrieval 7 + source-audit 64） |
| `npm test` | 2026-12-07 在 `8ea612c` 实测 **59 个文件、777 项通过**（Duration 4.81s）；文档成形时（`8728cbb`）为 32 文件 488 项，其后随用例增加至 499、777 |
| `npm run build` | Vite 63 模块 + server tsc 通过 |
| `npm run test:e2e -- e2e/source-audit.spec.ts` | **45 项通过**（15 用例 × 320/390/1280 三档，32.0s；轨迹面板改版后复跑） |
| `npm run docs:check` | 2026-12-07 实测 251 份文档、1234 条本地链接、0 缺失（份数随文档增删变化，以当次输出为准） |
| `npx tsx docs/evidence/national-finals-2026/04-rag-acceptance/verify-citations.ts` | 引用核查：11 题的 URL 11/11、日期 11/11、段落逐字 2/11（6 条 `null`）、结论 11/11；失败项 3 条全是段落逐字 |
| `npx tsx docs/evidence/national-finals-2026/04-rag-acceptance/check-reproducibility.ts` | 冻结 vs 重跑 20 处差异、三臂聚合计数逐项相同 |

## 边界

- 全部为**离线**实验：固定资料库 + 固定问题集，没有真实模型调用，没有网络抓取。
- 本文件记录的是 `08a1889` + 04 未提交改动；这些改动已随 `4481142` 提交并推送到 `origin/main`。
- 2026-11-28 在 `8728cbb` 上用 `npx tsx scripts/evaluate-retrieval.ts` 重跑一次，`summary` 与目录内 `retrieval-comparison.json` **逐字段相同**（脚本比对 `JSON.stringify` 相等），说明该对照可由固定问题集与固定资料库复现；重跑仍为 0 次模型调用。
- 2026-12-07 在 `8ea612c` 再验：三臂聚合计数仍逐项相同，但 `summary.hybrid.cases[*].hits[].score` 有 17 处漂移（归一化实现 `7692663` 的变更所致）。所以「可复现」在这份产物上要分两层说：**判定与计数可复现，命中分数不可跨提交复现**。原始 stdout 与差异路径见 [04-rag-acceptance](../04-rag-acceptance/README.md)。
- 界面侧「命中 N 条 / 采用与淘汰原因」由 `web/pages/SourceAuditPage.vue` 承担；`e2e/source-audit.spec.ts` 已在 320/390/1280 三档断言“命中段落 i/n”和“本次引用/未采用”，但截图证据仍归 05 任务。
- “向量”是离线 TF-IDF 余弦，不是神经 embedding；结论仅限本问题集与当前资料库，不外推为“通用检索显著提升”。
- 默认已启用段落级混合检索；设 `SOURCE_RETRIEVAL=legacy` 可回退到旧排序。默认切换后本目录 [retrieval-comparison.json](retrieval-comparison.json) 里的 `note` 文案已过时（冻结文件不再改动），`summary` 三臂数值仍与本轮重跑逐字段相同。也不再需要设 `SOURCE_RETRIEVAL=hybrid`——设成 `hybrid` 与不设等价，只有设成 `legacy` 才改变行为（`shared/source-retrieval.ts` 的 `sourceRetrievalMode()` 只判断取值是否等于 `legacy`，其余取值含不设与拼错都按 hybrid 处理）。
