# 图内核算、OCR 与资料差值复查

2026 年 12 月 18 日。基线为 `7682c2d`，独立工作区的核算、OCR、差值复查提交依次为 `5e819e8`、`1696a56`、`98930cd`。合并后的版本应重新生成候选锁。全程没有付费请求。

## 读者能看到的变化

在旧代码加入第一批回归后，52 项中 15 项失败。复现包括 13 月被当作 3 月、年与月份混比、合法的同年 Q1 至 Q2 无法计算、0.001 显示为除数 0、溢出得出确定结论，以及年份和负号被错误定位。修复后同批 52 项通过。补充 API、数字分隔及资料筛查后，本工作区 61 个文件 808 项单元与 API 测试全部通过，固定样例 23/23，类型和风格检查通过。

- 对同一张图，时间只按能完整辨认的年份、季度或月份比较。两期粒度不同、标签不合法或顺序不明时，保留原始输入并提示需要确认。月份改对后可直接重算。原始数值在公式中保留复算所需精度，增长率沿用既有两位小数规则。
- OCR 对照不再用日期里的年份和月份代替数值。明确的负号、独立数字、千分位、低可信度或越界识别框分别处理。验证使用测试文字和坐标，未测真实照片的识别准确率。
- 各项单独复验可运行 `npm test -- tests/audit.test.ts tests/api.test.ts tests/edge-ocr-cross-check.test.ts tests/source-difference-review.test.ts`。

## 同口径分歧仍需补证

本次查阅国家统计局四个公开页面。2025 年 12 月全国 CPI 同比上涨 0.8%、环比上涨 0.2%，[发布](https://www.stats.gov.cn/sj/zxfb/202601/t20260109_1962273.html)与[解读](https://www.stats.gov.cn/sj/sjjd/202601/t20260109_1962271.html)一致。2026 年 11 月全国 CPI 同比上涨 0.6%、环比下降 0.2%，[12 月 9 日解读](https://www.stats.gov.cn/sj/sjjd/202612/t20261209_1966047.html)与[12 月 15 日发布会第八节](https://www.stats.gov.cn/sj/xwfbh/fbhwd/202612/t20261215_1966084.html)一致。原始月报的两个 URL 在本次检索中未能打开，未作为已读证据。每一组都来自同一机构。

在 37 份现有资料中，按指标、范围、记录月份、比较方式和单位初筛，出现 16 组差值。指标相同和记录月份相同仍不足以证明存在冲突。

- 14 组涉及 2025 年 8 月至 2026 年 9 月社零环比。核对 [8 月](../evidence/national-finals-2026/04-rag-v2/snapshots/text/202608_t20260817_1965052.txt)、[9 月](../evidence/national-finals-2026/04-rag-v2/snapshots/text/202609_t20260915_1965311.txt)、[10 月](../evidence/national-finals-2026/04-rag-v2/snapshots/text/202610_t20261019_1965614.txt)、[11 月](../evidence/national-finals-2026/04-rag-v2/snapshots/text/202611_t20261116_1965839.txt)发布快照的环比数据修订附注，数值变化有季节调整修订说明。
- 另外 2 组的记录月份都为 2026-01。社零累计同比覆盖 1—7 月到 1—10 月的不同区间，GDP 累计同比则分别覆盖[上半年](../evidence/national-finals-2026/04-rag-v2/snapshots/text/202607_t20260716_1964142.txt)与[前三季度](../evidence/national-finals-2026/04-rag-v2/snapshots/text/202610_t20261020_1965658.txt)。比较期间终点不同。

筛查测试使用独立的合成 A、B 文本验证如何保留两个读数并排除地区、时期、单位、同比环比错配。该测试仅用于入库复核。按 [ADR 0002](../adr/0002-revision-substitution-in-source-library.md)，未改变冻结的来源核验代码，未新增线上分歧结论。后续须取得相同期间和口径、无修订替代关系的可追溯原文，并先复核版本和精度。

## 离线评测记录

在干净基线执行下列检索命令，关键信息与已有归档相符。可回答题分母分别是 9 和 25，无法回答题分母分别是 2 和 5。

| 执行命令 | 无检索 / 旧检索 / 混合检索首位命中 | 混合检索可见反证 | 旧检索 / 混合检索错误确定 |
| --- | --- | --- | --- |
| `npm run eval:retrieval` | 0 / 6 / 9 | 4/4 | 2 / 0 |
| `npm run eval:rag-v2` | 0 / 22 / 22 | 3/5 | 2 / 0 |

在隔离副本运行 `npm run ingest:sources -- --verify-extended`，32 个扩展条目均通过摘录、数值与来源核验，使用 75 份本地快照。旧报告和检索产物未被替换。检索结果不用于推算模型表现。

- `npm run eval:holdout -- --verify` 通过 12 题与运行指纹检查。`npm run eval:holdout -- --offline --output .cache/verify/fixture.json` 记录 36 条路径、42 个计划阶段。A、B、C 三臂分别记录 14、14、25 次替身请求，A 故意失败 1 次，C 故意失败 1 次、阻塞 1 次。全部保留。
- 在 `98930cd` 上依次执行 `npm run eval:preflight -- --prepare .cache/verify/candidate-code.json` 和 `npm run eval:preflight -- --verify .cache/verify/candidate-code.json`，核验通过。该工作区候选哈希为 `0eb5a155f3ee0c7224be5fdf95f2cc8acbcf57e1a8a8930e473fe4697e2feca0`，尚无签字或在线结果。
- `npm run study:readers -- --report docs/submission/reader-study/records-template.json` 返回 0 名参与者，64 条待执行。按[现有执行包](../submission/reader-study/README.md)邀请 5—8 名自愿参与者，交叉安排手工及产品任务，记录超时、失败、帮助次数和逐人原答。历史证据卡单独统计。

## 后续实验和预算

每个获准模型分别冻结配置和候选版本，按[运行手册](../evaluations/candidate-runbook.md)和[逐题复核表](../evaluations/holdout-owner-review-template.json)操作。每个模型计划 12 题 × 3 臂 × 3 轮，共 108 条路径、126 个阶段。当前单模型候选上限为 360 次 HTTP，2 个或 3 个模型分别最多 720 或 1080 次，未经授权实际可发送次数为 0。另列五题演示 15 次初查、最多 3 次恢复，需独立核定 HTTP 上限。阶段数不能用作费用上限。价格未确认时金额保留空值，不自动重启中断批次。

| 模型与候选锁 | 协议及实际版本 | 授权请求数 / 金额 | 实发请求及未知用量 | A / B / C 完整路径 | 失败 / 阻塞 / 退化 | 费用与计价依据 |
| --- | --- | --- | --- | --- | --- | --- |
| 每个授权模型独占一行 | 待定 | 待授权 | 未执行 | 未执行 | 未执行 | 未核定 |

负责人签字、真实模型结果和读者研究均待外部条件。旧网关未知请求沿用停止核账决定。
