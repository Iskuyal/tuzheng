# 04-rag-v2 扩展官方资料库三臂离线对照实验（W1-B）

生成时间：2026-11-29（Asia/Shanghai）｜记录于 `6cbbdb6` 之上的未提交工作区
模型调用：**0 次**（`modelCalls: 0`，`execution: "offline: fixed extended library + fixed queries; no network, no model"`）

## 三臂定义

| 臂 | 含义 | 启用方式 |
| --- | --- | --- |
| no-retrieval | 不返回任何材料，用于对照「没有检索时会怎样」 | 实验内直接构造 |
| legacy | 旧排序 `searchSourceLibrary`（整篇文档级，无段落定位） | 实验内直接调用冻结实现 |
| hybrid | 段落级 BM25 + TF-IDF 混合检索与重排 `searchSourceLibraryHybrid` | 默认路径 |

三臂共用**同一套固定问题集与同一份扩展资料库**，数值一致性按资料原文的 measure 复算。

## 固定输入

- 问题集：[cases-v2.json](cases-v2.json)｜30 条（25 条可回答 + 5 条应留空）｜SHA-256 `7d619e2d4739cfa3fcb674d4bbc28bd16a8f8393811b0cb515a1a08037ed3193`（磁盘原始字节，19075 B，CRLF 642 处）
- 资料库：`shared/source-library-extended.ts`（37 条 = 冻结基线 5 条 + 本轮核验 32 条）｜SHA-256 `0e58dcb550237f35f712fcc9dbb78ccf819445e8bbc2a760107f9de8ca3ec744`
- 原文快照：[snapshots/text](snapshots/text) 下 75 份统计局发布页纯文本（[manifest.json](snapshots/manifest.json) 记录 url／标题／抓取状态）

**32 条扩展条目**的每一条 `excerpt` 与 `measure.excerpt` 都能在上述快照里逐字命中，由 `npx tsx scripts/ingest-sources.ts --verify-extended` 强制复核（`ingest-guard-report.json` 的 `candidates.total = 32` 自证覆盖范围），不靠人工声明。

这条保证**不覆盖冻结基线 5 条**：其中 `stats-cpi-2025-12`、`stats-term-yoy-mom` 无原文快照；`stats-cpi-2026-08` 的 excerpt 由两句拼接；两份社零的 13 条 `month-on-month` measure 由 `retailMeasures()` 生成成「附注5……2026年 6月 环比增速（%）0.4。」这类自述式模板串，本就不是原文连续子串。逐条清单与成因见 [04-rag-acceptance/README.md](../04-rag-acceptance/README.md) 的「资料库自审计」（31 条问题全部落在基线，扩展 32 条 0 问题）。

**问题的 SHA 口径**：评测脚本用 `readFileSync(path, "utf8")` 后哈希，所以产物 `inputs.casesSha256` 记的是上表这个原始字节值。若按 LF 归一（等同 git blob）算是 `c28263cb4c160a4623c7cac7f6a259d5529267378b1e55d5cab31794180fdb8d`（18433 B）；按 `JSON.stringify` 整份算是 `547ac5dded38517faccd3fa84fbb336c71fef9104720c8b2d06640f37b3e0e30`。三种口径都对，但不可混引。

## 重跑命令

```bash
npx tsx scripts/ingest-sources.ts --verify-extended
npx tsx scripts/evaluate-retrieval-v2.ts
```

`--verify-extended` 跑完三护栏后会顺带落盘 [ingest-guard-report.json](ingest-guard-report.json)（UTF-8，`JSON.stringify(…, null, 2)` 加一个换行）：三护栏的 id／名称／规则、资料库规模、候选与拦截计数。当前实测四个关键数字：**扩展库合计 37 条**（冻结基线 5 条 + 本轮核验 32 条）、**扩展条目 32 条**、**原文快照 75 份**、**被拦截 0 条**（`candidates.verified` 32 / `candidates.blocked` 0，`blockedIds` 为空数组）。这份产物只含每次运行都稳定的事实，不含时间戳、commit、dirty 状态或绝对路径。

两个脚本都是**主动落盘**，不是把 stdout 重定向成文件；而且落盘对象剔除了 `code` 字段（该字段记录生成时的 `commit`／`dirty`／`status` 快照，留在产物里会让每次重跑都产生差异）。因此本目录的 [retrieval-comparison-v2.json](retrieval-comparison-v2.json) 是脚本同次运行写出的产物文件，与 stdout **并不完全相同**——stdout 保留 `code` 用于排查「这份结果是在什么工作区状态下跑出来的」，产物文件不带它。

## 实测汇总（`summary` 字段）

| 指标 | no-retrieval | legacy | hybrid |
| --- | --- | --- | --- |
| 可回答题数 | 25 | 25 | 25 |
| Top-1 命中 | 0 | 22 | **22** |
| 引用正确 | 0 | 22 | **22** |
| 整篇级证据 | 25 | 25 | 25 |
| 段落级证据（段落含期望数值） | 0 | 0 | **16** |
| 段落定位对齐（段落就是登记该数值的原文摘录） | 0 | 0 | **9** |
| 口径冲突可见（5 题） | 0 | 0 | **3** |
| 错误确定性结论 | 0 | **2** | **0** |
| 应留空题（5 题）正确留空 | 5 | 0 | 4 |

读法：legacy 在扩库上仍有 22/25 的整篇级命中，但**看不到任何口径冲突**（5 个同环比／修订／口径错配案例全部不可见），并产生 **2 次错误确定性结论**（把普通 CPI 当成「核心 CPI」可用依据）；hybrid 在同样输入下同样 22/25 命中，但把 **16 条**证据落到具体段落、**9 条**精确对齐到登记该数值的原文摘录，冲突可见 3/5，且 0 次错误确定性结论。**别把两套分母混着比**：v1 是 11 题（9 条可回答），v2 是 30 题（25 条可回答），题库和资料库都换了。同臂对照才有意义——v1 legacy 6/9、hybrid 9/9；v2 legacy 22/25、hybrid 22/25。v1 到 v2 的 hybrid Top-1 比率从 100%（9/9）落到 88%（22/25），不是能力退步，而是扩库把 7—10 月的 CPI／PPI／规上工业／失业率／社零／GDP 都放了进来（冻结基线 5 条里这些月份根本不存在），题变难了。真正的可比较增量在**段落级**：v1 hybrid 9/9 段落级、4/4 冲突可见；v2 hybrid 16/25 段落级证据、9/25 段落对齐、3/5 冲突可见——扩库后段落定位开始出错，这是本轮验收查出的主要问题。

## 可重复性

三个产物文件都由脚本主动落盘，且**不含任何每次运行会变的字段**（无时间戳、无 commit、无 dirty 状态、无绝对路径）：

- [retrieval-comparison-v2.json](retrieval-comparison-v2.json) 与 [retrieval-table-v2.md](retrieval-table-v2.md) 由 `scripts/evaluate-retrieval-v2.ts` 写出，落盘对象已剔除 `code` 字段；stdout 仍保留 `code` 供排查「这份结果是在什么状态下跑的」。
- [ingest-guard-report.json](ingest-guard-report.json) 由 `scripts/ingest-sources.ts --verify-extended` 写出，只含护栏定义与库／候选的计数。

2026-11-30 实测：同一提交、同一工作区把两个脚本各连跑两次，三个文件 SHA-256 全部不变，`git status --porcelain docs/evidence/national-finals-2026/04-rag-v2/` 为空。

2026-12-07 在 `8ea612c` 再验一次：`scripts/evaluate-retrieval-v2.ts` 连跑两次，落盘产物的副本与冻结文件**字节相同**（`8ad83fc1…702db`，0 处字段差异）。同轮对 v1 产物重跑发现了 17 处 `hits[].score` 漂移（归一化修复 `7692663` 不在冻结提交的祖先链上），与 v2 无关但同类风险已一并记录。原始输出、差异路径与复现命令见 [04-rag-acceptance](../04-rag-acceptance/README.md) 与其中的 `reproducibility.json`。

```
8ad83fc1ed1c02c03fca725ea0a5c48c913799a91ae323740a62a605fa3702db  retrieval-comparison-v2.json
5cfa73173e270715a946e97d22ee4cdb03eeb4a1a830c3b752408882fb8b287c  retrieval-table-v2.md
4ea231a68bd8e56afb5fdc175a3d459bb7622647c752e3207cb2d6c79b82454c  ingest-guard-report.json
```

## 失败与降级案例（必须保留）

hybrid 的 30 条里 10 条未满分（9 条可回答 + 1 条应留空）。按 [04-rag-acceptance](../04-rag-acceptance/README.md) 的逐条核查，分类是：**6 条文档对但段落选错行**、**3 条 Top-1 错文档**（社零修订三题，都引到 `stats-retail-2026-08` 或 `ext-retail-2026-10`）、**1 条口径差**（术语页返回、strict 不通过）。没有为了指标去改脚本判定：

- `ext-cpi-mom-2026-07`（环比 -0.1）：Top-1 正确，但段落选到「2026年7月份，全国居民消费价格同比上涨0.5%。」这条同比句，因为环比句里的 `-0.1` 与同比句共享绝大部分词面。
- `ext-industry-yoy-2026-08`（当月 5.2%）：Top-1 正确，段落选到累计口径「1—8月份，规模以上工业增加值同比增长5.3%。」——同一页里累计句排在当月句前面，且它是行 23 的首句。
- `ext-unemp-2026-10`（全国城镇调查失业率 5.1%）：Top-1 正确，段落选到「本地户籍劳动力调查失业率为5.2%；」，与期望的全国口径句只差一个限定词。
- `ext-gdp-q3-yoy` 与 `ext-gdp-cumulative-as-quarter`（4.5% / 4.6%）：Top-1 正确，段落选到引导句「…经初步核算，我国2026年三季度GDP核算结果如下。」，真实数值在紧跟其后的表格里，段落切分把表格单独切开。**后者还有一层题面缺陷**：它的 `expected.period = 2026-01`、`expected.value = 4.6` 指向「前三季度累计」，而配文也写 4.6，两者相同——矛盾根本不成立，任何检索都无法在这条题上证明「冲突可见」。冻结产物里的 `contradictionVisible: false` 是题面造成的，不是检索能力问题；这条不改冻结数据，只在验收目录登记。
- `ext-fai-yoy-2026-10`（-8.1%）：Top-1 正确，段落选到「其中，知识产权产品投资同比增长9.2%。」，固定资产投资总额句未被选中。
- `ext-retail-yoy-2026-08`：Top-1 错成 `ext-retail-2026-10`。该页「环比数据修订表」里有一行「8月 / -0.21」，与查询词面高度重合并按修订加权排到最前；整篇证据仍然正确，错在文档级排序。验收核查还查出第二层问题：返回的段落就是这个两行碎片「8月 / -0.21」，**能逐字命中却解析不出 0.4**，所以这条在页面选错之外，还暴露了「表格行被切成过短段落」的切分缺陷。
- `ext-retail-revised-mom-2026-06`（修订后 0.25%）与 `ext-retail-stale-mom-2026-06`（修订前 0.40%）：Top-1 都错成 `stats-retail-2026-08`（修订链的上一版），因为两者与 2026-06 的修订表行「6月 环比增速（%）0.4」词面几乎相同，而冻结基线里那份同样登记了 0.40。这两条也说明「同月多版本」必须靠修订链与 `revisedAt` 判定，不能只靠词面排序。
- `unanswerable-cpi-2026-11`（2026 年 11 月 CPI 尚未发布）：hybrid 返回 `ext-term-cpi-basis`（术语页），记 `unexpected-hits`。这是设计行为——检索层按指标相等返回材料，是否可用由 `evaluateApplicability` 判定；术语页 `applicableForValue: false`，所以 `falseCertainty` 仍为 0，没有把未发布的数据说成已核实。
- legacy 的 2 次错误确定性结论来自 `unanswerable-core-cpi`（问「核心 CPI」）与 `unanswerable-typo-metric`（含错别字）：无指标门禁，任何 CPI 材料都能进来，且整篇级判定认为可用。这是引入 hybrid 指标门禁的直接理由。

## 本轮验证命令与结果

| 命令 | 结果 |
| --- | --- |
| `npx tsx scripts/ingest-sources.ts --verify-extended` | 扩展 32 条全部通过三护栏，0 条被拦截；扩库合计 37 条；原文快照 75 份 |
| `npx tsx scripts/evaluate-retrieval-v2.ts`（跑 2 次） | 成功，除 `code` 外输出一致；2026-12-07 复验：落盘产物与冻结文件字节相同（`8ad83fc1…702db`） |
| `npx vitest run tests/source-library-extended.test.ts tests/prompt-injection-defense.test.ts` | 2 个文件、**21 项通过**（扩展库 17 + 注入攻防 4） |
| `npm test` | 39 个文件、**610 项通过** |
| `npm run typecheck` | 通过（web / server / e2e 三套 tsconfig） |
| `npm run docs:check` | 223 份文档、1150 条本地链接、**0 缺失** |
| `npx tsx docs/evidence/national-finals-2026/04-rag-acceptance/verify-citations.ts` | 引用核查：30 条的 URL 30/30、日期 30/30、段落逐字 23/30、结论 26/30；资料库自审计 31 条问题全部落在基线 5 条，扩展 32 条 0 问题 |
| `npx tsx docs/evidence/national-finals-2026/04-rag-acceptance/check-reproducibility.ts` | 冻结 vs 重跑差异 0 条；`cases-v2.json` 原始字节 SHA `7d619e2d…3193` |

## 边界

- 全部为**离线**实验：固定扩展资料库 + 固定问题集，没有真实模型调用，没有联网抓取。
- 语料只用国家统计局`https://www.stats.gov.cn/sj/zxfb/`正式发布页；快照保留纯文本与 manifest，抓取脚本一次性使用后不进仓库。
- 「向量」是离线 TF-IDF 余弦，不是神经 embedding；结论仅限本问题集与当前扩展库，不外推为「通用检索显著提升」。
- 扩库不修改任何冻结文件：`shared/source-library.ts`、`shared/source-audit.ts`、`shared/source-retrieval.ts`、`server/**` 均未改动，扩库通过 `EXTENDED_SOURCE_LIBRARY` 与 `searchExtendedLibraryForAudit` 组合暴露能力。
- 段落级证据 ≠ 事实正确：`paragraphEvidence` 只说明段落里出现了该数值，`paragraphAligned` 才说明段落就是登记该数值的原文摘录。两者分开统计，不合并成一个更好看的数字。
- 规模与构成：单题库、30 题（25 可回答 + 5 应留空）、37 条资料、75 份快照。这个量级不足以支撑「通用检索能力提升」的结论，只能支撑「在本题库上 hybrid 的段落级定位优于 legacy」。
- 段落逐字命中也不等于引用正确：它只证明引用文本出现在该页原文里；页面选错、期次选错时照样能逐字命中。判断引用是否正确要看 `docMatch` 与 `verdictMatch`，验收目录里逐条分开列。
- 已知且不修的题面／语料缺陷：`ext-gdp-cumulative-as-quarter` 矛盾不成立、基线 5 条的模板串 excerpt 与两篇无快照文档、社零表格被切成两行碎片。三条都已在 [04-rag-acceptance](../04-rag-acceptance/README.md) 登记，冻结数据不动。
