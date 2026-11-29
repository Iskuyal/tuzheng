/**
 * 扩展官方资料库（W1-B RAG 2.0）。
 *
 * 全部条目都是国家统计局公开发布页面上的逐字摘录，可在
 * docs/evidence/national-finals-2026/04-rag-v2/snapshots/text/<页面文件名>.txt 中逐字命中。
 * 入库由 scripts/ingest-sources.ts --verify-extended 强制复核三护栏：
 * 1) 原文子串：excerpt 与每条 measure.excerpt 去除多余空白后必须是原文的逐字子串；
 * 2) 数值锚定：measure.value 必须在对应 measure.excerpt 中带方向地出现；
 * 3) 来源安全：链接必须是 https://www.stats.gov.cn/ 正式页面，发布日期为 YYYY-MM-DD，
 *    指纹由冻结的 sourceFingerprint 计算（不手写）。
 *
 * 本文件只做数据声明，不联网、不读运行期状态。
 */
import {
  SOURCE_LIBRARY,
  sourceFingerprint,
  type ComparisonBasis,
  type SourceDocument,
  type SourceMeasure,
} from "./source-library.js";
import { searchSourceLibraryForAudit, type ParagraphHit } from "./source-retrieval.js";
import type { SourceQuery } from "./source-audit.js";

const PUBLISHER = "国家统计局";

/** 与冻结资料库同形的月份标签，用于逐月环比修订表。 */
function monthLabel(period: string): string {
  const [year, month] = period.split("-");
  return `${year}年 ${Number(month)}月`;
}

/** 指纹一律由冻结实现计算，避免手抄错位。 */
function withFingerprint(document: Omit<SourceDocument, "fingerprint">): SourceDocument {
  return { ...document, fingerprint: sourceFingerprint(document) };
}

function growth(
  basis: ComparisonBasis,
  period: string | undefined,
  value: number,
  excerpt: string,
  unit = "%",
): SourceMeasure {
  return period === undefined
    ? { basis, value, unit, excerpt }
    : { basis, value, unit, excerpt, period };
}

/**
 * 逐月环比修订表：原文里「年份」单独占一行、其后的月份与数值逐个独占一行，
 * 所以摘录写成「月份\n数值」，即可在原文中逐字命中。
 */
function revisionRows(rows: readonly (readonly [string, number])[]): SourceMeasure[] {
  return rows.map(([period, value]) =>
    growth("month-on-month", period, value, `${Number(period.split("-")[1])}月\n${value.toFixed(2)}`),
  );
}

const CPI_ALIASES = ["CPI", "居民消费价格指数", "居民消费价格", "全国居民消费价格", "消费价格"];
const PPI_ALIASES = ["PPI", "工业生产者出厂价格", "工业生产者出厂价格指数", "出厂价格"];
const INDUSTRY_ALIASES = ["规模以上工业增加值", "规上工业增加值", "工业增加值"];
const RETAIL_ALIASES = ["社会消费品零售总额", "消费品零售总额", "消费品零售额", "零售总额", "社零"];
const PMI_ALIASES = ["PMI", "制造业采购经理指数", "采购经理指数"];
const UNEMPLOYMENT_ALIASES = ["全国城镇调查失业率", "城镇调查失业率", "调查失业率", "失业率"];
const GDP_ALIASES = ["GDP", "国内生产总值", "国内生产总值增速", "经济总量"];
const PROFIT_ALIASES = ["规模以上工业企业利润总额", "规模以上工业企业利润", "工业企业利润总额", "工业企业利润"];
const FAI_ALIASES = ["固定资产投资", "固定资产投资（不含农户）", "全国固定资产投资"];
const REALESTATE_ALIASES = ["房地产开发投资", "全国房地产开发投资", "住宅投资"];
const TERM_ALIASES = ["统计口径", "指标解释", "同比环比", "限额以上单位", "统计范围"];

const STORE = "https://www.stats.gov.cn/sj/zxfb/";

export const EXTENDED_ONLY_DOCUMENTS: readonly SourceDocument[] = [
  // ── 居民消费价格指数（CPI）多月同比 / 环比 ──────────────────────────────
  withFingerprint({
    id: "ext-cpi-2026-07",
    kind: "data-release",
    title: "2026年7月份居民消费价格同比上涨0.5%",
    publisher: PUBLISHER,
    url: `${STORE}202608/t20260809_1965008.html`,
    publishedAt: "2026-08-09",
    basis: { metric: "全国居民消费价格", period: "2026-07", scope: "全国" },
    aliases: CPI_ALIASES,
    excerpt:
      "2026年7月份，全国居民消费价格同比上涨0.5%。其中，城市上涨0.5%，农村上涨0.4%；食品价格下降1.5%，非食品价格上涨0.9%；消费品价格上涨0.2%，服务价格上涨0.7%。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        0.5,
        "2026年7月份，全国居民消费价格同比上涨0.5%。其中，城市上涨0.5%，农村上涨0.4%；食品价格下降1.5%，非食品价格上涨0.9%；消费品价格上涨0.2%，服务价格上涨0.7%。",
      ),
      growth(
        "month-on-month",
        undefined,
        -0.1,
        "7月份，全国居民消费价格环比下降0.1%。其中，城市下降0.1%，农村下降0.2%；食品价格持平，非食品价格下降0.1%；消费品价格下降0.6%，服务价格上涨0.4%。",
      ),
    ],
  }),
  withFingerprint({
    id: "ext-cpi-2026-09",
    kind: "data-release",
    title: "2026年9月份居民消费价格同比上涨0.9%",
    publisher: PUBLISHER,
    url: `${STORE}202610/t20261014_1965477.html`,
    publishedAt: "2026-10-14",
    basis: { metric: "全国居民消费价格", period: "2026-09", scope: "全国" },
    aliases: CPI_ALIASES,
    excerpt:
      "2026年9月份，全国居民消费价格同比上涨0.9%。其中，城市上涨0.9%，农村上涨0.8%；食品价格下降1.7%，非食品价格上涨1.5%；消费品价格上涨1.0%，服务价格上涨0.8%。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        0.9,
        "2026年9月份，全国居民消费价格同比上涨0.9%。其中，城市上涨0.9%，农村上涨0.8%；食品价格下降1.7%，非食品价格上涨1.5%；消费品价格上涨1.0%，服务价格上涨0.8%。",
      ),
      growth(
        "month-on-month",
        undefined,
        0.2,
        "9月份，全国居民消费价格环比上涨0.2%。其中，城市上涨0.2%，农村上涨0.4%；食品价格上涨0.4%，非食品价格上涨0.2%；消费品价格上涨0.5%，服务价格下降0.2%。",
      ),
    ],
  }),
  withFingerprint({
    id: "ext-cpi-2026-10",
    kind: "data-release",
    title: "2026年10月份居民消费价格同比上涨0.7%",
    publisher: PUBLISHER,
    url: `${STORE}202611/t20261109_1965795.html`,
    publishedAt: "2026-11-09",
    basis: { metric: "全国居民消费价格", period: "2026-10", scope: "全国" },
    aliases: CPI_ALIASES,
    excerpt:
      "2026年10月份，全国居民消费价格同比上涨0.7%。其中，城市上涨0.7%，农村上涨0.7%；食品价格下降2.9%，非食品价格上涨1.5%；消费品价格上涨0.8%，服务价格上涨0.7%。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        0.7,
        "2026年10月份，全国居民消费价格同比上涨0.7%。其中，城市上涨0.7%，农村上涨0.7%；食品价格下降2.9%，非食品价格上涨1.5%；消费品价格上涨0.8%，服务价格上涨0.7%。",
      ),
    ],
    note: "10月份全国居民消费价格环比持平（原文没有给出环比百分点），因此不登记环比数值。",
  }),
  // ── 工业生产者出厂价格（PPI）多月同比 / 环比 ────────────────────────────
  withFingerprint({
    id: "ext-ppi-2026-07",
    kind: "data-release",
    title: "2026年7月份工业生产者出厂价格同比上涨3.5%",
    publisher: PUBLISHER,
    url: `${STORE}202608/t20260809_1965007.html`,
    publishedAt: "2026-08-09",
    basis: { metric: "工业生产者出厂价格", period: "2026-07", scope: "全国" },
    aliases: PPI_ALIASES,
    excerpt:
      "2026年7月份，全国工业生产者出厂价格同比上涨3.5%，环比下降0.7%。工业生产者购进价格同比上涨5.5%，环比下降1.0%。1—7月平均，工业生产者出厂价格比上年同期上涨1.8%，工业生产者购进价格上涨2.8%。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        3.5,
        "2026年7月份，全国工业生产者出厂价格同比上涨3.5%，环比下降0.7%。",
      ),
      growth(
        "month-on-month",
        undefined,
        -0.7,
        "2026年7月份，全国工业生产者出厂价格同比上涨3.5%，环比下降0.7%。",
      ),
    ],
  }),
  withFingerprint({
    id: "ext-ppi-2026-08",
    kind: "data-release",
    title: "2026年8月份工业生产者出厂价格同比上涨3.8%",
    publisher: PUBLISHER,
    url: `${STORE}202609/t20260909_1965262.html`,
    publishedAt: "2026-09-09",
    basis: { metric: "工业生产者出厂价格", period: "2026-08", scope: "全国" },
    aliases: PPI_ALIASES,
    excerpt:
      "2026年8月份，全国工业生产者出厂价格同比上涨3.8%，环比上涨0.4%。工业生产者购进价格同比上涨5.8%，环比上涨0.3%。1—8月平均，工业生产者出厂价格比上年同期上涨2.0%，工业生产者购进价格上涨3.2%。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        3.8,
        "2026年8月份，全国工业生产者出厂价格同比上涨3.8%，环比上涨0.4%。",
      ),
      growth(
        "month-on-month",
        undefined,
        0.4,
        "2026年8月份，全国工业生产者出厂价格同比上涨3.8%，环比上涨0.4%。",
      ),
    ],
  }),
  withFingerprint({
    id: "ext-ppi-2026-09",
    kind: "data-release",
    title: "2026年9月份工业生产者出厂价格同比上涨5.0%",
    publisher: PUBLISHER,
    url: `${STORE}202610/t20261014_1965476.html`,
    publishedAt: "2026-10-14",
    basis: { metric: "工业生产者出厂价格", period: "2026-09", scope: "全国" },
    aliases: PPI_ALIASES,
    excerpt:
      "2026年9月份，全国工业生产者出厂价格同比上涨5.0%，环比上涨1.2%。工业生产者购进价格同比上涨6.9%，环比上涨1.2%。1—9月平均，工业生产者出厂价格比上年同期上涨2.3%，工业生产者购进价格上涨3.6%。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        5.0,
        "2026年9月份，全国工业生产者出厂价格同比上涨5.0%，环比上涨1.2%。",
      ),
      growth(
        "month-on-month",
        undefined,
        1.2,
        "2026年9月份，全国工业生产者出厂价格同比上涨5.0%，环比上涨1.2%。",
      ),
    ],
  }),
  withFingerprint({
    id: "ext-ppi-2026-10",
    kind: "data-release",
    title: "2026年10月份工业生产者出厂价格同比上涨5.7%",
    publisher: PUBLISHER,
    url: `${STORE}202611/t20261109_1965794.html`,
    publishedAt: "2026-11-09",
    basis: { metric: "工业生产者出厂价格", period: "2026-10", scope: "全国" },
    aliases: PPI_ALIASES,
    excerpt:
      "2026年10月份，全国工业生产者出厂价格同比上涨5.7%，环比上涨0.7%。工业生产者购进价格同比上涨7.9%，环比上涨1.1%。1—10月平均，工业生产者出厂价格比上年同期上涨2.7%，工业生产者购进价格上涨4.0%。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        5.7,
        "2026年10月份，全国工业生产者出厂价格同比上涨5.7%，环比上涨0.7%。工业生产者购进价格同比上涨7.9%，环比上涨1.1%。",
      ),
      growth(
        "month-on-month",
        undefined,
        0.7,
        "2026年10月份，全国工业生产者出厂价格同比上涨5.7%，环比上涨0.7%。",
      ),
    ],
  }),

  // ── 错口径干扰项：同一页面的「购进价格」序列，主张说的是出厂价格时它是坑 ──
  withFingerprint({
    id: "ext-ppi-purchase-2026-10",
    kind: "data-release",
    title: "2026年10月份工业生产者购进价格同比上涨7.9%",
    publisher: PUBLISHER,
    url: `${STORE}202611/t20261109_1965794.html`,
    publishedAt: "2026-11-09",
    basis: { metric: "工业生产者购进价格", period: "2026-10", scope: "全国" },
    aliases: ["购进价格", "工业生产者购进价格", "燃料动力类价格"],
    excerpt:
      "2026年10月份，全国工业生产者出厂价格同比上涨5.7%，环比上涨0.7%。工业生产者购进价格同比上涨7.9%，环比上涨1.1%。1—10月平均，工业生产者出厂价格比上年同期上涨2.7%，工业生产者购进价格上涨4.0%。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        7.9,
        "工业生产者购进价格同比上涨7.9%，环比上涨1.1%。",
      ),
      growth(
        "month-on-month",
        undefined,
        1.1,
        "工业生产者购进价格同比上涨7.9%，环比上涨1.1%。",
      ),
    ],
    distractor: true,
    note: "同一篇发布里的购进价格序列：主张按出厂价格说事时，直接套用这条会写错口径。",
  }),

  // ── 规模以上工业增加值多月同比 / 环比 ───────────────────────────────────
  withFingerprint({
    id: "ext-industry-2026-07",
    kind: "data-release",
    title: "2026年7月份规模以上工业增加值同比实际增长4.5%",
    publisher: PUBLISHER,
    url: `${STORE}202608/t20260817_1965055.html`,
    publishedAt: "2026-08-17",
    basis: { metric: "规模以上工业增加值", period: "2026-07", scope: "全国" },
    aliases: INDUSTRY_ALIASES,
    excerpt:
      "7月份，规模以上工业增加值同比实际增长4.5%（增加值增速均为扣除价格因素的实际增长率）。从环比看，7月份，规模以上工业增加值比上月增长0.11%。1—7月份，规模以上工业增加值同比增长5.3%。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        4.5,
        "7月份，规模以上工业增加值同比实际增长4.5%（增加值增速均为扣除价格因素的实际增长率）。",
      ),
      growth(
        "month-on-month",
        undefined,
        0.11,
        "从环比看，7月份，规模以上工业增加值比上月增长0.11%。",
      ),
    ],
  }),
  withFingerprint({
    id: "ext-industry-2026-08",
    kind: "data-release",
    title: "2026年8月份规模以上工业增加值同比实际增长5.2%",
    publisher: PUBLISHER,
    url: `${STORE}202609/t20260915_1965308.html`,
    publishedAt: "2026-09-15",
    basis: { metric: "规模以上工业增加值", period: "2026-08", scope: "全国" },
    aliases: INDUSTRY_ALIASES,
    excerpt:
      "8月份，规模以上工业增加值同比实际增长5.2%（增加值增速均为扣除价格因素的实际增长率），增速比上月加快0.7个百分点。从环比看，8月份，规模以上工业增加值比上月增长0.54%。1—8月份，规模以上工业增加值同比增长5.3%。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        5.2,
        "8月份，规模以上工业增加值同比实际增长5.2%（增加值增速均为扣除价格因素的实际增长率），增速比上月加快0.7个百分点。",
      ),
      growth(
        "month-on-month",
        undefined,
        0.54,
        "从环比看，8月份，规模以上工业增加值比上月增长0.54%。",
      ),
    ],
  }),
  withFingerprint({
    id: "ext-industry-2026-09",
    kind: "data-release",
    title: "2026年9月份规模以上工业增加值同比实际增长5.5%",
    publisher: PUBLISHER,
    url: `${STORE}202610/t20261019_1965617.html`,
    publishedAt: "2026-10-19",
    basis: { metric: "规模以上工业增加值", period: "2026-09", scope: "全国" },
    aliases: INDUSTRY_ALIASES,
    excerpt:
      "9月份，规模以上工业增加值同比实际增长5.5%（增加值增速均为扣除价格因素的实际增长率），增速比上月加快0.3个百分点。从环比看，9月份，规模以上工业增加值比上月增长0.61%。1—9月份，规模以上工业增加值同比增长5.3%。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        5.5,
        "9月份，规模以上工业增加值同比实际增长5.5%（增加值增速均为扣除价格因素的实际增长率），增速比上月加快0.3个百分点。",
      ),
      growth(
        "month-on-month",
        undefined,
        0.61,
        "从环比看，9月份，规模以上工业增加值比上月增长0.61%。",
      ),
    ],
  }),
  withFingerprint({
    id: "ext-industry-2026-10",
    kind: "data-release",
    title: "2026年10月份规模以上工业增加值同比实际增长4.8%",
    publisher: PUBLISHER,
    url: `${STORE}202611/t20261116_1965842.html`,
    publishedAt: "2026-11-16",
    basis: { metric: "规模以上工业增加值", period: "2026-10", scope: "全国" },
    aliases: INDUSTRY_ALIASES,
    excerpt:
      "10月份，规模以上工业增加值同比实际增长4.8%（增加值增速均为扣除价格因素的实际增长率）。从环比看，10月份，规模以上工业增加值比上月增长0.21%。1—10月份，规模以上工业增加值同比增长5.3%。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        4.8,
        "10月份，规模以上工业增加值同比实际增长4.8%（增加值增速均为扣除价格因素的实际增长率）。",
      ),
      growth(
        "month-on-month",
        undefined,
        0.21,
        "从环比看，10月份，规模以上工业增加值比上月增长0.21%。",
      ),
    ],
  }),

  // ── 制造业采购经理指数（PMI）多月 ──────────────────────────────────────
  withFingerprint({
    id: "ext-pmi-2026-07",
    kind: "data-release",
    title: "2026年7月份制造业采购经理指数为49.2%",
    publisher: PUBLISHER,
    url: `${STORE}202607/t20260731_1964253.html`,
    publishedAt: "2026-07-31",
    basis: { metric: "制造业采购经理指数", period: "2026-07", scope: "全国" },
    aliases: PMI_ALIASES,
    excerpt:
      "7月份，制造业采购经理指数（PMI）为49.2%，比上月下降1.1个百分点，景气水平有所回落。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        49.2,
        "7月份，制造业采购经理指数（PMI）为49.2%，比上月下降1.1个百分点，景气水平有所回落。",
      ),
    ],
    note: "PMI 是环比性质的景气指数（相对上月），这里登记为指数水平值，比较方式是「比上月」。",
  }),
  withFingerprint({
    id: "ext-pmi-2026-08",
    kind: "data-release",
    title: "2026年8月份制造业采购经理指数为49.8%",
    publisher: PUBLISHER,
    url: `${STORE}202608/t20260831_1965154.html`,
    publishedAt: "2026-08-31",
    basis: { metric: "制造业采购经理指数", period: "2026-08", scope: "全国" },
    aliases: PMI_ALIASES,
    excerpt: "8月份，制造业采购经理指数（PMI）为49.8%，比上月上升0.6个百分点，景气水平回升。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        49.8,
        "8月份，制造业采购经理指数（PMI）为49.8%，比上月上升0.6个百分点，景气水平回升。",
      ),
    ],
    note: "PMI 是环比性质的景气指数（相对上月），这里登记为指数水平值，比较方式是「比上月」。",
  }),
  withFingerprint({
    id: "ext-pmi-2026-09",
    kind: "data-release",
    title: "2026年9月份制造业采购经理指数为50.1%",
    publisher: PUBLISHER,
    url: `${STORE}202609/t20260930_1965449.html`,
    publishedAt: "2026-09-30",
    basis: { metric: "制造业采购经理指数", period: "2026-09", scope: "全国" },
    aliases: PMI_ALIASES,
    excerpt: "9月份，制造业采购经理指数（PMI）为50.1%，比上月上升0.3个百分点，升至扩张区间。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        50.1,
        "9月份，制造业采购经理指数（PMI）为50.1%，比上月上升0.3个百分点，升至扩张区间。",
      ),
    ],
    note: "PMI 是环比性质的景气指数（相对上月），这里登记为指数水平值，比较方式是「比上月」。",
  }),
  withFingerprint({
    id: "ext-pmi-2026-10",
    kind: "data-release",
    title: "2026年10月份制造业采购经理指数为49.3%",
    publisher: PUBLISHER,
    url: `${STORE}202610/t20261031_1965718.html`,
    publishedAt: "2026-10-31",
    basis: { metric: "制造业采购经理指数", period: "2026-10", scope: "全国" },
    aliases: PMI_ALIASES,
    excerpt:
      "10月份，制造业采购经理指数（PMI）为49.3%，比上月下降0.8个百分点，制造业景气水平有所回落。",
    measures: [
      growth(
        "year-on-year",
        undefined,
        49.3,
        "10月份，制造业采购经理指数（PMI）为49.3%，比上月下降0.8个百分点，制造业景气水平有所回落。",
      ),
    ],
    note: "PMI 是环比性质的景气指数（相对上月），这里登记为指数水平值，比较方式是「比上月」。",
  }),
  // ── 社会消费品零售总额：累计同比（多月发布，含修订链）────────────────────
  withFingerprint({
    id: "ext-retail-2026-07",
    kind: "data-release",
    title: "2026年1—7月份社会消费品零售总额同比增长1.2%",
    publisher: PUBLISHER,
    url: `${STORE}202608/t20260817_1965052.html`,
    publishedAt: "2026-08-17",
    basis: { metric: "社会消费品零售总额", period: "2026-07", scope: "全国" },
    aliases: RETAIL_ALIASES,
    excerpt:
      "1—7月份，社会消费品零售总额287744亿元，同比增长1.2%。其中，除汽车以外的消费品零售额265142亿元，增长2.7%。7月份，社会消费品零售总额39022亿元，同比增长0.6%。其中，除汽车以外的消费品零售额35892亿元，增长2.5%。",
    measures: [
      growth(
        "year-on-year",
        "2026-07",
        0.6,
        "7月份，社会消费品零售总额39022亿元，同比增长0.6%。其中，除汽车以外的消费品零售额35892亿元，增长2.5%。",
      ),
      growth(
        "year-on-year",
        "2026-01",
        1.2,
        "1—7月份，社会消费品零售总额287744亿元，同比增长1.2%。",
      ),
      ...revisionRows([
        ["2025-07", 0.01],
        ["2025-08", 0.18],
        ["2025-09", -0.08],
        ["2025-10", 0.15],
        ["2025-11", -0.1],
        ["2025-12", -0.01],
        ["2026-01", 0.18],
        ["2026-02", 0.23],
        ["2026-03", 0.1],
        ["2026-04", -0.27],
        ["2026-05", -0.15],
        ["2026-06", 0.35],
        ["2026-07", 0.06],
      ]),
    ],
    note: "「环比数据修订」附注表的逐月环比增速；累计同比用 1—7 月整段。",
  }),
  withFingerprint({
    id: "ext-retail-2026-08",
    kind: "data-release",
    title: "2026年1—8月份社会消费品零售总额同比增长1.1%",
    publisher: PUBLISHER,
    url: `${STORE}202609/t20260915_1965311.html`,
    publishedAt: "2026-09-15",
    basis: { metric: "社会消费品零售总额", period: "2026-08", scope: "全国" },
    aliases: RETAIL_ALIASES,
    excerpt:
      "1—8月份，社会消费品零售总额327569亿元，同比增长1.1%。其中，除汽车以外的消费品零售额301764亿元，增长2.7%。8月份，社会消费品零售总额39824亿元，同比增长0.4%。其中，除汽车以外的消费品零售额36545亿元，增长2.5%。",
    measures: [
      growth(
        "year-on-year",
        "2026-08",
        0.4,
        "8月份，社会消费品零售总额39824亿元，同比增长0.4%。其中，除汽车以外的消费品零售额36545亿元，增长2.5%。",
      ),
      growth(
        "year-on-year",
        "2026-01",
        1.1,
        "1—8月份，社会消费品零售总额327569亿元，同比增长1.1%。",
      ),
      ...revisionRows([
        ["2025-08", 0.22],
        ["2025-09", -0.07],
        ["2025-10", 0.14],
        ["2025-11", -0.13],
        ["2025-12", -0.06],
        ["2026-01", 0.21],
        ["2026-02", 0.27],
        ["2026-03", 0.12],
        ["2026-04", -0.23],
        ["2026-05", -0.1],
        ["2026-06", 0.4],
        ["2026-07", 0.01],
        ["2026-08", -0.13],
      ]),
    ],
    note: "「环比数据修订」附注表的逐月环比增速；本页修订了 2025-08 以来的环比序列。",
  }),
  withFingerprint({
    id: "ext-retail-2026-09",
    kind: "data-release",
    title: "2026年1—9月份社会消费品零售总额同比增长1.1%",
    publisher: PUBLISHER,
    url: `${STORE}202610/t20261019_1965614.html`,
    publishedAt: "2026-10-19",
    basis: { metric: "社会消费品零售总额", period: "2026-09", scope: "全国" },
    aliases: RETAIL_ALIASES,
    excerpt:
      "1—9月份，社会消费品零售总额370001亿元，同比增长1.1%。其中，除汽车以外的消费品零售额340574亿元，增长2.8%。9月份，社会消费品零售总额42433亿元，同比增长1.1%。其中，除汽车以外的消费品零售额38792亿元，增长3.9%。",
    measures: [
      growth(
        "year-on-year",
        "2026-09",
        1.1,
        "9月份，社会消费品零售总额42433亿元，同比增长1.1%。其中，除汽车以外的消费品零售额38792亿元，增长3.9%。",
      ),
      growth(
        "year-on-year",
        "2026-01",
        1.1,
        "1—9月份，社会消费品零售总额370001亿元，同比增长1.1%。",
      ),
      ...revisionRows([
        ["2025-09", -0.1],
        ["2025-10", 0.15],
        ["2025-11", -0.1],
        ["2025-12", -0.03],
        ["2026-01", 0.22],
        ["2026-02", 0.35],
        ["2026-03", 0.12],
        ["2026-04", -0.26],
        ["2026-05", -0.09],
        ["2026-06", 0.4],
        ["2026-07", 0.11],
        ["2026-08", -0.16],
        ["2026-09", 0.35],
      ]),
    ],
    note: "「环比数据修订」附注表的逐月环比增速。",
  }),
  withFingerprint({
    id: "ext-retail-2026-10",
    kind: "data-release",
    title: "2026年1—10月份社会消费品零售总额同比增长1.0%",
    publisher: PUBLISHER,
    url: `${STORE}202611/t20261116_1965839.html`,
    publishedAt: "2026-11-16",
    basis: { metric: "社会消费品零售总额", period: "2026-10", scope: "全国" },
    aliases: RETAIL_ALIASES,
    excerpt:
      "1—10月份，社会消费品零售总额416464亿元，同比增长1.0%。其中，除汽车以外的消费品零售额383811亿元，增长2.8%。10月份，社会消费品零售总额46463亿元，同比增长0.4%。其中，除汽车以外的消费品零售额43162亿元，增长2.5%。",
    measures: [
      growth(
        "year-on-year",
        "2026-10",
        0.4,
        "10月份，社会消费品零售总额46463亿元，同比增长0.4%。其中，除汽车以外的消费品零售额43162亿元，增长2.5%。",
      ),
      growth(
        "year-on-year",
        "2026-01",
        1.0,
        "1—10月份，社会消费品零售总额416464亿元，同比增长1.0%。",
      ),
      ...revisionRows([
        ["2025-10", 0.11],
        ["2025-11", -0.14],
        ["2025-12", -0.08],
        ["2026-01", 0.15],
        ["2026-02", 0.28],
        ["2026-03", 0.11],
        ["2026-04", -0.26],
        ["2026-05", -0.1],
        ["2026-06", 0.25],
        ["2026-07", 0.07],
        ["2026-08", -0.21],
        ["2026-09", 0.34],
        ["2026-10", 0.02],
      ]),
    ],
    revision: {
      statement:
        "根据季节调整模型自动修正的结果，对2025年10月份以来的社会消费品零售总额环比增速进行修订。",
      revisedAt: "2026-11-16",
      supersedes: "ext-retail-2026-09",
    },
    note: "「环比数据修订」附注表的逐月环比增速；本页再次修订 2025-10 以来的环比序列。",
  }),
  // ── 城镇调查失业率（月度发布，含累计平均）──────────────────────────────
  withFingerprint({
    id: "ext-unemp-2026-06",
    kind: "data-release",
    title: "2026年上半年全国城镇调查失业率平均值为5.2%",
    publisher: PUBLISHER,
    url: `${STORE}202607/t20260715_1964121.html`,
    publishedAt: "2026-07-15",
    basis: { metric: "全国城镇调查失业率", period: "2026-06", scope: "全国" },
    aliases: UNEMPLOYMENT_ALIASES,
    excerpt:
      "上半年，全国城镇调查失业率平均值为5.2%。6月份，全国城镇调查失业率为5.0%，比上月下降0.1个百分点。本地户籍劳动力调查失业率为5.0%；外来户籍劳动力调查失业率为4.9%，其中外来农业户籍劳动力调查失业率为4.8%。31个大城市城镇调查失业率为5.0%，比上月下降0.1个百分点。",
    measures: [
      growth(
        "year-on-year",
        "2026-06",
        5.0,
        "6月份，全国城镇调查失业率为5.0%，比上月下降0.1个百分点。本地户籍劳动力调查失业率为5.0%；外来户籍劳动力调查失业率为4.9%，其中外来农业户籍劳动力调查失业率为4.8%。",
      ),
      growth("year-on-year", "2026-01", 5.2, "上半年，全国城镇调查失业率平均值为5.2%。"),
    ],
    note: "失业率是水平值（%），不是增速；此处 basis 沿用发布口径标注，数值为当月失业率。",
  }),
  withFingerprint({
    id: "ext-unemp-2026-07",
    kind: "data-release",
    title: "2026年1—7月份全国城镇调查失业率平均值为5.2%",
    publisher: PUBLISHER,
    url: `${STORE}202608/t20260817_1965056.html`,
    publishedAt: "2026-08-17",
    basis: { metric: "全国城镇调查失业率", period: "2026-07", scope: "全国" },
    aliases: UNEMPLOYMENT_ALIASES,
    excerpt:
      "1—7月份，全国城镇调查失业率平均值为5.2%，与1—6月份和上年同期持平。7月份，全国城镇调查失业率为5.2%，比上月上升0.2个百分点。本地户籍劳动力调查失业率为5.2%；外来户籍劳动力调查失业率为5.2%，其中外来农业户籍劳动力调查失业率为4.9%。31个大城市城镇调查失业率为5.2%，比上月上升0.2个百分点。",
    measures: [
      growth(
        "year-on-year",
        "2026-07",
        5.2,
        "7月份，全国城镇调查失业率为5.2%，比上月上升0.2个百分点。本地户籍劳动力调查失业率为5.2%；外来户籍劳动力调查失业率为5.2%，其中外来农业户籍劳动力调查失业率为4.9%。",
      ),
      growth(
        "year-on-year",
        "2026-01",
        5.2,
        "1—7月份，全国城镇调查失业率平均值为5.2%，与1—6月份和上年同期持平。",
      ),
    ],
    note: "失业率是水平值（%），不是增速；此处 basis 沿用发布口径标注，数值为当月失业率。",
  }),
  withFingerprint({
    id: "ext-unemp-2026-08",
    kind: "data-release",
    title: "2026年1—8月份全国城镇调查失业率平均值为5.2%",
    publisher: PUBLISHER,
    url: `${STORE}202609/t20260915_1965307.html`,
    publishedAt: "2026-09-15",
    basis: { metric: "全国城镇调查失业率", period: "2026-08", scope: "全国" },
    aliases: UNEMPLOYMENT_ALIASES,
    excerpt:
      "1—8月份，全国城镇调查失业率平均值为5.2%，与上年同期持平。8月份，全国城镇调查失业率为5.3%，比上月上升0.1个百分点。本地户籍劳动力调查失业率为5.3%；外来户籍劳动力调查失业率为5.2%，其中外来农业户籍劳动力调查失业率为5.0%。31个大城市城镇调查失业率为5.3%，比上月上升0.1个百分点。",
    measures: [
      growth(
        "year-on-year",
        "2026-08",
        5.3,
        "8月份，全国城镇调查失业率为5.3%，比上月上升0.1个百分点。本地户籍劳动力调查失业率为5.3%；外来户籍劳动力调查失业率为5.2%，其中外来农业户籍劳动力调查失业率为5.0%。",
      ),
      growth("year-on-year", "2026-01", 5.2, "1—8月份，全国城镇调查失业率平均值为5.2%，与上年同期持平。"),
    ],
    note: "失业率是水平值（%），不是增速；此处 basis 沿用发布口径标注，数值为当月失业率。",
  }),
  withFingerprint({
    id: "ext-unemp-2026-09",
    kind: "data-release",
    title: "2026年前三季度全国城镇调查失业率平均值为5.2%",
    publisher: PUBLISHER,
    url: `${STORE}202610/t20261019_1965618.html`,
    publishedAt: "2026-10-19",
    basis: { metric: "全国城镇调查失业率", period: "2026-09", scope: "全国" },
    aliases: UNEMPLOYMENT_ALIASES,
    excerpt:
      "前三季度，全国城镇调查失业率平均值为5.2%，与上年同期持平。9月份，全国城镇调查失业率为5.2%，比上月下降0.1个百分点。本地户籍劳动力调查失业率为5.2%；外来户籍劳动力调查失业率为5.1%，其中外来农业户籍劳动力调查失业率为5.0%。31个大城市城镇调查失业率为5.2%，比上月下降0.1个百分点。",
    measures: [
      growth(
        "year-on-year",
        "2026-09",
        5.2,
        "9月份，全国城镇调查失业率为5.2%，比上月下降0.1个百分点。本地户籍劳动力调查失业率为5.2%；外来户籍劳动力调查失业率为5.1%，其中外来农业户籍劳动力调查失业率为5.0%。",
      ),
      growth("year-on-year", "2026-01", 5.2, "前三季度，全国城镇调查失业率平均值为5.2%，与上年同期持平。"),
    ],
    note: "失业率是水平值（%），不是增速；此处 basis 沿用发布口径标注，数值为当月失业率。",
  }),
  withFingerprint({
    id: "ext-unemp-2026-10",
    kind: "data-release",
    title: "2026年1—10月份全国城镇调查失业率平均值为5.2%",
    publisher: PUBLISHER,
    url: `${STORE}202611/t20261116_1965844.html`,
    publishedAt: "2026-11-16",
    basis: { metric: "全国城镇调查失业率", period: "2026-10", scope: "全国" },
    aliases: UNEMPLOYMENT_ALIASES,
    excerpt:
      "1—10月份，全国城镇调查失业率平均值为5.2%，与上年同期持平。10月份，全国城镇调查失业率为5.1%，比上月下降0.1个百分点。本地户籍劳动力调查失业率为5.2%；外来户籍劳动力调查失业率为4.9%，其中外来农业户籍劳动力调查失业率为4.8%。31个大城市城镇调查失业率为5.1%，比上月下降0.1个百分点。",
    measures: [
      growth(
        "year-on-year",
        "2026-10",
        5.1,
        "10月份，全国城镇调查失业率为5.1%，比上月下降0.1个百分点。本地户籍劳动力调查失业率为5.2%；外来户籍劳动力调查失业率为4.9%，其中外来农业户籍劳动力调查失业率为4.8%。",
      ),
      growth(
        "year-on-year",
        "2026-01",
        5.2,
        "1—10月份，全国城镇调查失业率平均值为5.2%，与上年同期持平。",
      ),
    ],
    note: "失业率是水平值（%），不是增速；此处 basis 沿用发布口径标注，数值为当月失业率。",
  }),

  // ── 季度 GDP（初步核算数据表，表内每格独立成行）───────────────────────
  withFingerprint({
    id: "ext-gdp-2026-q2",
    kind: "data-release",
    title: "2026年二季度和上半年国内生产总值初步核算结果",
    publisher: PUBLISHER,
    url: `${STORE}202607/t20260716_1964142.html`,
    publishedAt: "2026-07-16",
    basis: { metric: "国内生产总值", period: "2026-06", scope: "全国" },
    aliases: GDP_ALIASES,
    excerpt:
      "根据有关基础资料和国内生产总值（GDP）核算方法，经初步核算，我国2026年二季度和上半年GDP核算结果如下。",
    measures: [
      growth("year-on-year", "2026-06", 4.3, "GDP\n361511\n695704\n4.3\n4.7"),
      growth("year-on-year", "2026-01", 4.7, "GDP\n361511\n695704\n4.3\n4.7"),
    ],
    note: "摘录自「表1 2026年二季度和上半年GDP初步核算数据」首行（GDP、绝对额、比上年同期增长）；表内每格在纯文本中各占一行。",
  }),
  withFingerprint({
    id: "ext-gdp-2026-q3",
    kind: "data-release",
    title: "2026年三季度国内生产总值初步核算结果",
    publisher: PUBLISHER,
    url: `${STORE}202610/t20261020_1965658.html`,
    publishedAt: "2026-10-20",
    basis: { metric: "国内生产总值", period: "2026-09", scope: "全国" },
    aliases: GDP_ALIASES,
    excerpt:
      "根据有关基础资料和国内生产总值（GDP）核算方法，经初步核算，我国2026年三季度GDP核算结果如下。",
    measures: [
      growth("year-on-year", "2026-09", 4.5, "GDP\n375367\n1071071\n4.5\n4.6"),
      growth("year-on-year", "2026-01", 4.6, "GDP\n375367\n1071071\n4.5\n4.6"),
    ],
    note: "摘录自「表1 2026年三季度GDP初步核算数据」首行；三季度 375367 亿元、前三季度 1071071 亿元。",
  }),

  // ── 规模以上工业企业利润 ───────────────────────────────────────────────
  withFingerprint({
    id: "ext-profit-2026-10",
    kind: "data-release",
    title: "2026年1—10月份全国规模以上工业企业利润增长16.0%",
    publisher: PUBLISHER,
    url: `${STORE}202611/t20261127_1965949.html`,
    publishedAt: "2026-11-27",
    basis: { metric: "规模以上工业企业利润总额", period: "2026-10", scope: "全国" },
    aliases: PROFIT_ALIASES,
    excerpt:
      "1—10月份，全国规模以上工业企业实现利润总额67373.6亿元，同比增长16.0%（按可比口径计算，详见附注二）。",
    measures: [
      growth(
        "year-on-year",
        "2026-10",
        16.0,
        "1—10月份，全国规模以上工业企业实现利润总额67373.6亿元，同比增长16.0%（按可比口径计算，详见附注二）。",
      ),
    ],
    note: "累计口径（1—10月），不是单月数值。",
  }),

  // ── 固定资产投资（与房地产开发投资互为口径干扰）────────────────────────
  withFingerprint({
    id: "ext-fai-2026-10",
    kind: "data-release",
    title: "2026年1—10月份全国固定资产投资同比下降8.1%",
    publisher: PUBLISHER,
    url: `${STORE}202611/t20261116_1965841.html`,
    publishedAt: "2026-11-16",
    basis: { metric: "固定资产投资", period: "2026-10", scope: "全国" },
    aliases: FAI_ALIASES,
    excerpt:
      "1—10月份，全国固定资产投资（不含农户）364824亿元，同比下降8.1%（按可比口径计算，详见附注7）。其中，知识产权产品投资同比增长9.2%。",
    measures: [
      growth(
        "year-on-year",
        "2026-10",
        -8.1,
        "1—10月份，全国固定资产投资（不含农户）364824亿元，同比下降8.1%（按可比口径计算，详见附注7）。",
      ),
    ],
    note: "口径是「固定资产投资（不含农户）」的累计同比，不是当月值。",
  }),
  withFingerprint({
    id: "ext-realestate-2026-10",
    kind: "data-release",
    title: "2026年1—10月份全国房地产开发投资同比下降21.6%",
    publisher: PUBLISHER,
    url: `${STORE}202611/t20261116_1965840.html`,
    publishedAt: "2026-11-16",
    basis: { metric: "房地产开发投资", period: "2026-10", scope: "全国" },
    aliases: REALESTATE_ALIASES,
    excerpt:
      "1—10月份，全国房地产开发投资57215亿元，同比下降21.6%（按可比口径计算，详见附注5）；其中，住宅投资44102亿元，下降21.4%。",
    measures: [
      growth(
        "year-on-year",
        "2026-10",
        -21.6,
        "1—10月份，全国房地产开发投资57215亿元，同比下降21.6%（按可比口径计算，详见附注5）；其中，住宅投资44102亿元，下降21.4%。",
      ),
    ],
    distractor: true,
    note: "干扰项：房地产开发投资只是固定资产投资的一部分，问「固定资产投资」时不能用这条数值。",
  }),

  // ── 口径术语条目（不能用于数值核对，只能解释口径）─────────────────────
  withFingerprint({
    id: "ext-term-cpi-basis",
    kind: "term-explanation",
    title: "居民消费价格指数与同比、环比口径",
    publisher: PUBLISHER,
    url: `${STORE}202611/t20261116_1965844.html`,
    publishedAt: "2026-11-16",
    basis: { metric: "全国居民消费价格", period: null, scope: "全国" },
    aliases: TERM_ALIASES,
    excerpt:
      "扣除食品和能源价格后的核心CPI同比上涨0.8%。1—10月份，全国居民消费价格同比上涨0.9%。",
    measures: [],
    note: "术语条目：用于解释同比（与上年同月比）、环比（与上月比）与累计同比的区别，不能当作逐月数值核对来源。",
  }),
  withFingerprint({
    id: "ext-term-retail-scope",
    kind: "term-explanation",
    title: "社会消费品零售总额的统计范围与限额标准",
    publisher: PUBLISHER,
    url: `${STORE}202611/t20261116_1965839.html`,
    publishedAt: "2026-11-16",
    basis: { metric: "社会消费品零售总额", period: null, scope: "全国" },
    aliases: TERM_ALIASES,
    excerpt:
      "社会消费品零售总额：是指企业（单位、个体户）通过交易售给个人、社会集团非生产、非经营用的实物商品金额，以及提供餐饮服务所取得的收入金额。",
    measures: [],
    note: "术语条目：说明社零只含实物商品与餐饮收入，不含服务零售额，不能直接与「社会消费商品和服务零售总额」互换。",
  }),
];

/** 扩展库 = 冻结基线 5 份 + 本轮核验的统计局原文扩展条目。 */
export const EXTENDED_SOURCE_LIBRARY: readonly SourceDocument[] = [
  ...SOURCE_LIBRARY,
  ...EXTENDED_ONLY_DOCUMENTS,
];

/**
 * 扩库审计检索：与 shared/source-retrieval.ts 的 searchSourceLibraryForAudit 同签名，
 * 只把资料库换成扩展库。冻结文件不改，扩库能力通过组合暴露。
 */
export function searchExtendedLibraryForAudit(
  query: SourceQuery,
  limit = 5,
): ParagraphHit[] {
  return searchSourceLibraryForAudit(query, EXTENDED_SOURCE_LIBRARY, limit);
}
