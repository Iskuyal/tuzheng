# RAG 验收（2026-12-07）

对 `04-rag`（v1，11 题）与 `04-rag-v2`（v2，30 题）两套冻结对照实验做三项验收：**同提交重跑是否复现**、**引用 URL／发布日期／引用段落／结论是否真的对应**、**指标口径是否写清**。两份冻结产物保持原样不动，本目录只放新增的只读核查脚本、原始重跑输出和结论。

## 结论

1. **可复现**：v2 在 HEAD `8ea612c` 重跑两次，落盘产物与冻结文件**字节相同**（`8ad83fc1…`，0 处字段差异）。v1 重跑两次彼此字节相同，但与冻结产物有 **20 处字段差异**——`code.commit`、`code.status`、`note` 三处属环境记录，另外 **17 处是 hybrid 臂的 `hits[].score`**。原因已定位：冻结产物生成于 `08a1889`，而 `7692663 fix: 修复混合检索余弦归一化` 既不在 `08a1889` 也不在初版复验用的 `8728cbb` 的祖先链上，于是分数按新归一化重算；**三臂聚合计数逐项相同**，判定结论不变。
2. **引用可核查**：v2 hybrid 30 条中 30 条 URL、30 条日期、23 条段落可逐字命中、26 条结论与引用值一致。10 条未满分可精确分为三类：**6 条文档对但段落选错行**（`ext-cpi-mom-2026-07`、`ext-industry-yoy-2026-08`、`ext-unemp-2026-10`、`ext-gdp-q3-yoy`、`ext-fai-yoy-2026-10`、`ext-gdp-cumulative-as-quarter`，其中最后一条同时是题面缺陷）、**3 条跨期页面选错**（社零修订三题都引到 `stats-retail-2026-08` 或 `ext-retail-2026-10`）、**1 条口径差**（`unanswerable-cpi-2026-11` 返回术语页，relaxed 通过 strict 不通过）。逐条见 `citation-audit-a.json`。
3. **口径已补**：`cases-v2.json` 在磁盘上是 CRLF，评测脚本按原始字节算 SHA（`7d619e2d…`），而 README 旧版写的是 LF 归一的 git blob 哈希（`c28263cb…`）。两者都对，但必须标明口径；本目录 `reproducibility.json` 把四种口径并列。
4. **一条题面缺陷**：`ext-gdp-cumulative-as-quarter` 的期望值是「前三季度累计 4.6」，配文也写 4.6，矛盾根本立不住，两臂都判不出「可见冲突」。这条不改冻结产物，只在此登记，避免被当成检索能力问题。

## 文件

| 文件 | 作用 |
| --- | --- |
| `verify-citations.ts` | 只读核查：资料库自审计（excerpt／measure 是否原文子串）＋逐题比对引用 URL、日期、段落逐字命中、引用值、结论判定 |
| `check-reproducibility.ts` | 只读比对：冻结产物 vs 本目录重跑输出，输出叶子级字段差异路径、`cases` 四种 SHA 口径、三臂计数是否一致 |
| `citation-audit-a.json` `citation-audit-b.json` | 核查脚本连跑两次的输出（两次字节相同） |
| `rerun-v1-a.json` `rerun-v1-b.json` | `scripts/evaluate-retrieval.ts` 连跑两次的 stdout（两次字节相同） |
| `rerun-v2-artifact-a.json` `rerun-v2-artifact-b.json` | `scripts/evaluate-retrieval-v2.ts` 连跑两次落盘产物的副本（与冻结文件字节相同） |
| `reproducibility.json` | 上述全部比对的机器可读结论 |

## 复现命令

```bash
npx tsx docs/evidence/national-finals-2026/04-rag-acceptance/verify-citations.ts \
  > docs/evidence/national-finals-2026/04-rag-acceptance/citation-audit-a.json
npx tsx scripts/evaluate-retrieval.ts \
  > docs/evidence/national-finals-2026/04-rag-acceptance/rerun-v1-a.json
# v2 脚本会覆盖 04-rag-v2 下的产物：先备份三份文件，跑完 cp 回来并核对 SHA
npx tsx scripts/evaluate-retrieval-v2.ts
npx tsx docs/evidence/national-finals-2026/04-rag-acceptance/check-reproducibility.ts
```

**必须在仓库根执行**：两个 `.ts` 里的产物路径都是相对仓库根的常量，在 `04-rag-acceptance/` 目录里跑会 `ENOENT` 并写出 0 字节文件；`check-reproducibility.ts` 会原地重写本目录的 `reproducibility.json`（输出本身可字节复现，重写前后 SHA 相同）。

全部离线：固定题库、固定资料库、仓库内原文快照，无网络、无模型调用（`modelCalls: 0`）。v1 脚本只写 stdout，重跑不会碰到冻结文件；v2 脚本会落盘，所以必须先备份 `retrieval-comparison-v2.json`／`retrieval-table-v2.md`／`ingest-guard-report.json`，跑完恢复并逐个核对 SHA（本轮已如此操作，恢复后三份 SHA 与冻结值一致）。

## 复现性实测

| 对象 | 冻结 SHA-256 | 重跑 SHA-256 | 差异路径 | 结论 |
| --- | --- | --- | --- | --- |
| v2 产物 | `8ad83fc1…702db` | `8ad83fc1…702db` | 0 | 字节相同 |
| v1 产物 | `7ee48721…1aedd` | `6fed0cd4…1f70e` | 20（3 环境 + 17 分数） | 聚合计数据相同，判定不变 |
| 引用核查（两次） | — | `14fd4a1f…e7a40e` | 0 | 两次输出字节相同 |

v1 的 17 处分数漂移落在 `cpi-yoy-2025-12`、`cpi-mom-2025-12`、`cpi-mom-as-yoy` 三条题的命中上（例：hit0 `stats-cpi-2025-12` 7.36→7.28、hit1 `stats-cpi-2026-08` 3.18→3.10）。排序没变，Top-1 与判定也没变——`hits[].score` 是归一化后的相对分数，不是可跨提交比较的绝对量。完整路径清单见 `reproducibility.json` 的 `comparison.v1.frozenVsRerunDiffPaths`。

## 指标口径

**题库 SHA（三套口径并存，别混用）**

| 数据集 | 磁盘原始字节 | LF 归一（=git blob） | `JSON.stringify` 整份 | 题数 |
| --- | --- | --- | --- | --- |
| v1 `04-rag/retrieval-cases.json` | `ebed6d63…de5d3`（6816 B，CRLF 0） | `ebed6d63…de5d3` | `e95ac961…331d` | 11 |
| v2 `04-rag-v2/cases-v2.json` | `7d619e2d…3193`（19075 B，CRLF 642） | `c28263cb…fdb8d`（18433 B） | `547ac5dd…e0e30` | 30 |

评测脚本用 `readFileSync(..., "utf8")` 后哈希，落盘记的是**原始字节**值：v1 `ebed6d63…`、v2 `7d619e2d…`。v2 README 旧版第 18 行写的 `c28263cb…` 是 LF 归一值，与产物并排会显得自相矛盾，已在 README 中标明口径而不是改产物。

**资料库 SHA**：基线 5 条 `4732b84a…925e`（v1 产物亦记此值）；扩展 32 条 `0e58dcb5…c744`（v2 产物记的是扩展库）。v2 用 37 条 = 基线 5 + 扩展 32。

**引用核查判据**（`verify-citations.ts`）

- 文档：引用文档 id == `expected.documentId`；应留空题（`documentId: null`）要求**没有引用**。
- URL：必须是 `https://www.stats.gov.cn/` 开头。
- 日期：`YYYY-MM-DD` 且与 `snapshots/manifest.json` 该页记录一致；无快照时记 `no-snapshot` 仍算通过。
- 段落逐字：去掉空白后，引用段落是否为该页快照的连续子串；**无快照记 `null`，不算失败**。
- 段落含值：段落里能解析出期望数值（按 `valueForms` 生成「上涨0.8%」「下降0.1%」等中文写法）。
- 结论：`supported` 要求引用值 == 期望值；`contradicted` 要求**引用值 == 真实值且配文值 != 真实值**；术语类用 `contains`；应留空题分双口径——relaxed（无命中或 `applicableForValue === false`）与 strict（必须无命中）。

**一个必须写明的口径差**：legacy 臂没有段落级检索，核查脚本用 `top?.paragraph?.text ?? citedDoc?.excerpt` 兜底，即**拿整篇 excerpt 当「段落」**。所以 legacy 的「段落逐字命中 27/30」不可与 hybrid 的「23/30」直接比较——整篇摘录本来就来自原文，命中率高是口径带来的，不是段落定位更准。

## 引用核查结果

| 臂 | 题数 | 文档对 | URL 对 | 日期对 | 段落逐字 | 无快照／无引用 | 段落含值 | 结论对 | 应留空 strict | 未满分 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| v1 hybrid | 11 | 11 | 11 | 11 | 2 | 6 | 11 | 11 | 2/2 | 3 |
| v1 legacy | 11 | 6 | 11 | 11 | 0 | 6 | 8 | 6 | 0/2 | 7 |
| v2 hybrid | 30 | 26 | 30 | 30 | 23 | 5 | 21 | 26 | 4/5 | 10 |
| v2 legacy | 30 | 22 | 30 | 30 | 27 | 1 | 23 | 24 | 0/5 | 12 |

「无快照／无引用」列有两类成因，不要混读：①该臂没返回任何材料（留空题），②所引页面不在快照集内。冻结基线里 `stats-cpi-2025-12` 与 `stats-term-yoy-mom` 两个文档从未抓取页面，任何引用它们的题都会落进 `null`；v1 hybrid 的 6 条全部属于第 ②类（3 条 CPI + 1 条术语 + 2 条留空题引到旧期 CPI 页），v2 hybrid 的 5 条是 1 条术语页 + 4 条留空题未返回材料。

**资料库自审计**：31 条问题全部落在基线 5 条，扩展 32 条 **0 问题**。

- `noSnapshot` 2 条：`stats-cpi-2025-12`、`stats-term-yoy-mom`。
- `excerptNotVerbatim` 3 条：`stats-cpi-2026-08`（两句拼接）、`stats-retail-2026-07`／`stats-retail-2026-08`。
- `measureNotVerbatim` 26 条：两份社零文档各 13 条 `month-on-month`，其 measure 摘录由 `retailMeasures()` 生成成「附注5……2026年 6月 环比增速（%）0.4。」这类自述式模板串，本就不是原文连续子串；扩展库改用 `${month}月\n${value.toFixed(2)}` 才对上修订表行。

所以「每条 excerpt／measure 都能在快照里逐字命中」**只对 32 条扩展成立**，基线 5 条不在保证内；两份 README 的相应表述已按此收窄。

## 未满分的 10 条（v2 hybrid）逐类归因

| 题目 | 段落逐字 | 段落含值 | 结论对 | 归因 |
| --- | --- | --- | --- | --- |
| `ext-cpi-mom-2026-07` | 是 | 否 | 是 | 引到同比段落（0.5%），环比值在另一段——**段落选错行，文档与结论都对** |
| `ext-industry-yoy-2026-08` | 是 | 否 | 是 | 段落是「1—8月份…增长5.3%」，引用的 5.2 在另一段，同类问题 |
| `ext-unemp-2026-10` | 是 | 否 | 是 | 引到「本地户籍…5.2%」，全国城镇 5.1% 在别处 |
| `ext-gdp-q3-yoy` | 是 | 否 | 是 | 引到导语句，数值在表格里 |
| `ext-fai-yoy-2026-10` | 是 | 否 | 是 | 引到「知识产权产品投资…9.2%」分项句 |
| `ext-retail-yoy-2026-08` | 是 | 否 | 否 | 引到 `ext-retail-2026-10`，段落是表格碎片「8月\n-0.21」，解析不出 0.4——**跨期页面 + 表格碎片** |
| `ext-retail-revised-mom-2026-06` | 否 | 否 | 否 | 引到基线 `stats-retail-2026-08` 的模板串，值 0.4 与期望 0.25 不符 |
| `ext-retail-stale-mom-2026-06` | 否 | 否 | 否 | 同上，且配文写 0.4，真实值 0.25——**引旧期修订表** |
| `ext-gdp-cumulative-as-quarter` | 是 | 否 | 否 | 题面缺陷：期望值与配文都是 4.6，矛盾不成立 |
| `unanswerable-cpi-2026-11` | 是 | 是 | 是 | 返回术语页 `ext-term-cpi-basis`，relaxed 通过、strict 不通过——**「口径不适用」与「完全留空」两档之差** |

## 与冻结产物、答辩稿的关系

- 本目录**不改** `04-rag`／`04-rag-v2` 的任何一个数字、SHA 或汇总表；冻结产物逐字节还原，`git status --porcelain` 对两个目录为空。
- 两套数字分工不变：v1（11 题）用于三分钟／五分钟答辩稿与 QA 里的 9/9、6/9、4/4；v2（30 题）用于 PPT 与看板的 0→16/25、2→0。**分母不同，不能互相换算或夸大成「提升 3.7 倍」**。
- 任何后续改动若影响检索或题库，必须重跑本目录两条命令并更新 `reproducibility.json`；只改文档不影响。

## 边界

- 单题库、30 题量级；检索是 BM25 + TF-IDF 词频加权的混合排序，不是神经向量检索。
- 「段落逐字命中」不等于事实正确：它只证明引用文本确实出现在该页原文里。
- 快照只覆盖已抓取的页面；两个基线文档无快照，相关题目在核查中记为 `null` 而不是「通过」。
- 不予修复的已知项：v2 的 `ext-gdp-cumulative-as-quarter` 题面缺陷、基线 5 条的模板串 excerpt、表格碎片段落——都已在上面登记，冻结产物不动。
