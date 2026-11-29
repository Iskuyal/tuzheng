/**
 * 扩展资料库（国赛 W1-B「有护栏的 RAG 2.0」）。
 *
 * 本文件分两区，边界必须一直说清楚：
 *
 * 【一区｜已核验国家统计局原文】只有一条来源：`shared/source-library.ts` 里的 5 条基础条目。
 * 本文件不复制、不改写它们，而是直接展开 `SOURCE_LIBRARY` 引用；它们的 URL 是仓库内已核验的
 * stats.gov.cn 页面，发布日与摘录逐字来自该页面。
 *
 * 【二区｜配合测试构造条目】除那 5 条以外的全部条目都是**配合测试构造**的语料：
 * - URL 一律使用 RFC 2606 保留测试域 `fixture.tuzheng.test`，绝不冒用统计局网址；
 * - 数值、标题、摘录由本文件按发布体例生成，用于离线检索与口径消融实验；
 * - 每条都带 `note: "配合测试构造：…"`，`verifySourceLibrary` 会一并检查其结构与指纹。
 * 对外材料只能把它们写成「构造语料」，不能写成「统计局原文」，也不能反过来当作真实统计数据引用。
 *
 * 另导出 `EXTENDED_ARTICLE_FIXTURES`：配合入库流水线（`scripts/ingest-sources.ts`）做离线逐字子串校验的
 * **本地重建正文**。它不是真实抓取结果，构造条目的正文由条目自身内容拼成；真实 5 条的正文也只是一个
 * 含摘录的重建壳。因此「扩展库入库 0 错误」只证明库内自洽，护栏的拦截能力由
 * `scripts/ingest-sources.ts --verify-extended` 的负例自检与 tests 里的篡改用例证明。
 */
import {
  SOURCE_LIBRARY,
  sourceFingerprint,
  type SourceDocument,
  type SourceMeasure,
} from "./source-library.js";
import { searchSourceLibraryForAudit, type ParagraphHit } from "./source-retrieval.js";
import type { SourceQuery } from "./source-audit.js";

/** 未计算指纹的条目；指纹统一由 sourceFingerprint 写入。 */
type Candidate = Omit<SourceDocument, "fingerprint">;

/** RFC 2606 保留测试域：构造条目只用这里，绝不写统计局域名。 */
const FIXTURE_HOST = "https://fixture.tuzheng.test/stats";

/** 构造条目 note 的统一前缀，便于程序与人工一眼区分。 */
const CONSTRUCTED = "配合测试构造：";

/** 摘录里的数值写法：不带符号（正负由「上涨／下降」承担），保留两位以内小数。 */
function magnitude(value: number): string {
  return String(Math.abs(value));
}

/** 一位小数写法，用于「5.0%」这类必须带小数位的水平值。 */
function oneDecimal(value: number): string {
  return Math.abs(value).toFixed(1);
}

function rise(value: number): string {
  return value >= 0 ? "上涨" : "下降";
}

function monthNumber(period: string): string {
  return String(Number(period.split("-")[1]));
}

function yearOf(period: string): string {
  return period.split("-")[0];
}

const CPI_ALIASES = ["CPI", "居民消费价格指数", "居民消费价格", "全国居民消费价格", "消费价格"];
const PPI_ALIASES = ["PPI", "工业生产者出厂价格指数", "工业生产者出厂价格", "出厂价格"];
const RETAIL_ALIASES = ["社会消费品零售总额", "消费品零售总额", "消费品零售额", "零售总额", "社零"];
const INDUSTRY_ALIASES = ["规模以上工业增加值", "规上工业增加值", "工业增加值"];
const UNEMPLOYMENT_ALIASES = ["全国城镇调查失业率", "城镇调查失业率", "调查失业率"];
const GDP_ALIASES = ["GDP", "国内生产总值", "国内生产总值增速", "季度GDP"];

/** 单月居民消费价格发布：同比与环比两句各成一条 measure。 */
function cpiMonth(options: {
  period: string;
  yoy: number;
  mom: number;
  publishedAt: string;
  distractor?: boolean;
  extraNote?: string;
}): Candidate {
  const month = monthNumber(options.period);
  const year = yearOf(options.period);
  const title = `${year}年${month}月份居民消费价格同比${rise(options.yoy)}${magnitude(options.yoy)}%`;
  const yoyExcerpt = `${year}年${month}月份，全国居民消费价格同比${rise(options.yoy)}${magnitude(options.yoy)}%。`;
  const momExcerpt = `${month}月份，全国居民消费价格环比${rise(options.mom)}${magnitude(options.mom)}%。`;
  return {
    id: `stats-cpi-${options.period}`,
    kind: "data-release",
    title,
    publisher: "国家统计局",
    url: `${FIXTURE_HOST}/cpi/${options.period}.html`,
    publishedAt: options.publishedAt,
    basis: { metric: "全国居民消费价格", period: options.period, scope: "全国" },
    aliases: CPI_ALIASES,
    excerpt: `${yoyExcerpt}${momExcerpt}`,
    measures: [
      { basis: "year-on-year", value: options.yoy, unit: "%", excerpt: yoyExcerpt },
      { basis: "month-on-month", value: options.mom, unit: "%", excerpt: momExcerpt },
    ],
    note: `${CONSTRUCTED}用于扩展 CPI 多月序列的数值与摘录，不是从统计局页面抓取。${options.extraNote ?? ""}`,
    ...(options.distractor === undefined ? {} : { distractor: options.distractor }),
  };
}

/** 单月工业生产者出厂价格发布。 */
function ppiMonth(options: { period: string; yoy: number; mom: number; publishedAt: string }): Candidate {
  const month = monthNumber(options.period);
  const year = yearOf(options.period);
  const title = `${year}年${month}月份工业生产者出厂价格同比${rise(options.yoy)}${magnitude(options.yoy)}%`;
  const yoyExcerpt = `${year}年${month}月份，全国工业生产者出厂价格同比${rise(options.yoy)}${magnitude(options.yoy)}%。`;
  const momExcerpt = `${month}月份，全国工业生产者出厂价格环比${rise(options.mom)}${magnitude(options.mom)}%。`;
  return {
    id: `stats-ppi-${options.period}`,
    kind: "data-release",
    title,
    publisher: "国家统计局",
    url: `${FIXTURE_HOST}/ppi/${options.period}.html`,
    publishedAt: options.publishedAt,
    basis: { metric: "工业生产者出厂价格", period: options.period, scope: "全国" },
    aliases: PPI_ALIASES,
    excerpt: `${yoyExcerpt}${momExcerpt}`,
    measures: [
      { basis: "year-on-year", value: options.yoy, unit: "%", excerpt: yoyExcerpt },
      { basis: "month-on-month", value: options.mom, unit: "%", excerpt: momExcerpt },
    ],
    note: `${CONSTRUCTED}用于扩展 PPI 序列；出厂价格口径与购进价格口径不同，本条目只覆盖出厂价格。`,
  };
}

/** 单月规模以上工业增加值发布。 */
function industryMonth(options: {
  period: string;
  yoy: number;
  mom?: number;
  publishedAt: string;
  distractor?: boolean;
}): Candidate {
  const month = monthNumber(options.period);
  const year = yearOf(options.period);
  const title = `${year}年${month}月份规模以上工业增加值同比实际增长${magnitude(options.yoy)}%`;
  const yoyExcerpt = `${year}年${month}月份，规模以上工业增加值同比实际增长${magnitude(options.yoy)}%。`;
  const momExcerpt = options.mom === undefined
    ? null
    : `${month}月份，规模以上工业增加值环比增长${magnitude(options.mom)}%。`;
  return {
    id: `stats-industry-${options.period}`,
    kind: "data-release",
    title,
    publisher: "国家统计局",
    url: `${FIXTURE_HOST}/industry/${options.period}.html`,
    publishedAt: options.publishedAt,
    basis: { metric: "规模以上工业增加值", period: options.period, scope: "全国" },
    aliases: INDUSTRY_ALIASES,
    excerpt: momExcerpt ? `${yoyExcerpt}${momExcerpt}` : yoyExcerpt,
    measures: [
      { basis: "year-on-year", value: options.yoy, unit: "%", excerpt: yoyExcerpt },
      ...(options.mom === undefined || !momExcerpt
        ? []
        : [{ basis: "month-on-month" as const, value: options.mom, unit: "%", excerpt: momExcerpt }]),
    ],
    note: `${CONSTRUCTED}规模以上工业增加值按可比价计算，增速已扣除价格变动；本条目用于检索对照。`,
    ...(options.distractor === undefined ? {} : { distractor: options.distractor }),
  };
}

/**
 * 单月城镇调查失业率发布。失业率是水平值不是增速：`measure.value` 记当月水平，
 * `basis: "year-on-year"` 只表示原文同时给出了与上年同月的对比，摘录里逐字保留两者。
 */
function unemploymentMonth(options: {
  period: string;
  level: number;
  change: number;
  publishedAt: string;
}): Candidate {
  const month = monthNumber(options.period);
  const year = yearOf(options.period);
  const sentence =
    `${year}年${month}月份，全国城镇调查失业率为${oneDecimal(options.level)}%，`
    + `比上年同月${rise(options.change)}${magnitude(options.change)}个百分点。`;
  return {
    id: `stats-unemployment-${options.period}`,
    kind: "data-release",
    title: `${year}年${month}月份全国城镇调查失业率为${oneDecimal(options.level)}%`,
    publisher: "国家统计局",
    url: `${FIXTURE_HOST}/unemployment/${options.period}.html`,
    publishedAt: options.publishedAt,
    basis: { metric: "全国城镇调查失业率", period: options.period, scope: "全国" },
    aliases: UNEMPLOYMENT_ALIASES,
    excerpt: sentence,
    measures: [
      {
        basis: "year-on-year",
        value: options.level,
        unit: "%",
        excerpt: sentence,
      },
    ],
    note: `${CONSTRUCTED}水平类指标：measure.value 记当月水平值（不是同比增长率），口径与登记失业率不同。`,
  };
}

/** 季度国内生产总值发布：季度按月（季末月）录入，便于与 `YYYY-MM` 口径对齐。 */
function gdpQuarter(options: {
  period: string;
  quarter: string;
  yoy: number;
  publishedAt: string;
}): Candidate {
  const year = yearOf(options.period);
  const sentence = `${year}年${options.quarter}季度，国内生产总值同比增长${oneDecimal(options.yoy)}%。`;
  return {
    id: `stats-gdp-${options.period}`,
    kind: "data-release",
    title: `${year}年${options.quarter}季度国内生产总值同比增长${oneDecimal(options.yoy)}%`,
    publisher: "国家统计局",
    url: `${FIXTURE_HOST}/gdp/${options.period}.html`,
    publishedAt: options.publishedAt,
    basis: { metric: "国内生产总值", period: options.period, scope: "全国" },
    aliases: GDP_ALIASES,
    excerpt: sentence,
    measures: [{ basis: "year-on-year", value: options.yoy, unit: "%", excerpt: sentence }],
    note: `${CONSTRUCTED}季度数据：basis.period 取季末月份（${options.period}），当季同比与累计同比不可混用。`,
  };
}

/** 页面表里的「YYYY年 M月」写法，与基础条目附注表保持一致。 */
function retailMonthLabel(period: string): string {
  return `${yearOf(period)}年 ${Number(period.split("-")[1])}月`;
}

/** 社零附注 5「环比数据修订」表：逐行录成带月份的 measure。 */
function retailRows(rows: ReadonlyArray<readonly [string, number]>): SourceMeasure[] {
  return rows.map(([period, value]) => ({
    basis: "month-on-month",
    period,
    value,
    unit: "%",
    excerpt: `附注5「环比数据修订」的修订结果表：${retailMonthLabel(period)} 环比增速（%）${value}。`,
  }));
}

const RETAIL_2026_09: Candidate = {
  id: "stats-retail-2026-09",
  kind: "data-release",
  title: "2026年1—9月份社会消费品零售总额增长1.3%",
  publisher: "国家统计局",
  url: `${FIXTURE_HOST}/retail/2026-09.html`,
  publishedAt: "2026-10-17",
  basis: { metric: "社会消费品零售总额", period: null, scope: "全国" },
  aliases: RETAIL_ALIASES,
  excerpt:
    "2026年1—9月份，社会消费品零售总额331506亿元，同比增长1.3%。"
    + "附注5「环比数据修订」：根据季节调整模型自动修正的结果，对2025年9月份以来的社会消费品零售总额环比增速进行修订。",
  measures: [
    {
      basis: "year-on-year",
      value: 1.3,
      unit: "%",
      excerpt: "2026年1—9月份，社会消费品零售总额331506亿元，同比增长1.3%。",
    },
    ...retailRows([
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
      ["2026-08", -0.09],
      ["2026-09", 0.07],
    ]),
  ],
  revision: {
    statement: "根据季节调整模型自动修正的结果，对2025年9月份以来的社会消费品零售总额环比增速进行修订。",
    revisedAt: "2026-10-17",
    supersedes: "stats-retail-2026-08",
  },
  note:
    `${CONSTRUCTED}构造的修订链第二环：把基础条目 stats-retail-2026-08 的 2026-08 环比由 -0.13 修订为 -0.09。`
    + "基础资料库的审计层只按基础库内的修订声明复查，本条修订只用于检索排序与人工复核。",
};

const RETAIL_2026_10: Candidate = {
  id: "stats-retail-2026-10",
  kind: "data-release",
  title: "2026年1—10月份社会消费品零售总额增长1.4%",
  publisher: "国家统计局",
  url: `${FIXTURE_HOST}/retail/2026-10.html`,
  publishedAt: "2026-11-16",
  basis: { metric: "社会消费品零售总额", period: null, scope: "全国" },
  aliases: RETAIL_ALIASES,
  excerpt:
    "2026年1—10月份，社会消费品零售总额368904亿元，同比增长1.4%。"
    + "附注5「环比数据修订」：根据季节调整模型自动修正的结果，对2025年10月份以来的社会消费品零售总额环比增速进行修订。",
  measures: [
    {
      basis: "year-on-year",
      value: 1.4,
      unit: "%",
      excerpt: "2026年1—10月份，社会消费品零售总额368904亿元，同比增长1.4%。",
    },
    ...retailRows([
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
      ["2026-08", -0.09],
      ["2026-09", 0.02],
      ["2026-10", 0.11],
    ]),
  ],
  revision: {
    statement: "根据季节调整模型自动修正的结果，对2025年10月份以来的社会消费品零售总额环比增速进行修订。",
    revisedAt: "2026-11-16",
    supersedes: "stats-retail-2026-09",
  },
  note: `${CONSTRUCTED}构造的修订链第三环：把 stats-retail-2026-09 的 2026-09 环比由 0.07 修订为 0.02。`,
};

/** 口径/术语解释条目：`metric` 统一带「统计术语：」前缀，避免与数据发布指标精确相等。 */
function termDocument(options: {
  id: string;
  title: string;
  metric: string;
  aliases: string[];
  excerpt: string;
  publishedAt: string;
}): Candidate {
  return {
    id: options.id,
    kind: "term-explanation",
    title: options.title,
    publisher: "国家统计局",
    url: `${FIXTURE_HOST}/term/${options.id}.html`,
    publishedAt: options.publishedAt,
    basis: { metric: options.metric, period: null, scope: null },
    aliases: options.aliases,
    excerpt: options.excerpt,
    measures: [],
    note: `${CONSTRUCTED}口径说明条目，只用于解释统计范围与比较方式，不能充当某月数值依据。`,
  };
}

/**
 * 扩展条目（不含基础 5 条）。全部为配合测试构造的语料，见文件头「二区」说明。
 * 覆盖：CPI 多月序列、PPI、社零修订链、规上工业增加值、城镇调查失业率、季度 GDP 增速，以及对应口径条目。
 */
export const EXTENDED_ONLY_DOCUMENTS: readonly SourceDocument[] = [
  // —— CPI 多月序列（7 条）——
  cpiMonth({ period: "2026-01", yoy: 1.4, mom: 0.6, publishedAt: "2026-02-11" }),
  cpiMonth({ period: "2026-02", yoy: 0.9, mom: 0.3, publishedAt: "2026-03-10" }),
  cpiMonth({ period: "2026-03", yoy: 0.6, mom: -0.3, publishedAt: "2026-04-10" }),
  cpiMonth({
    period: "2026-04",
    yoy: 1.4,
    mom: 0.1,
    publishedAt: "2026-05-11",
    distractor: true,
    extraNote: "干扰项：同比 1.4% 与 2026-01 相同，只能靠月份区分。",
  }),
  cpiMonth({ period: "2026-05", yoy: 0.5, mom: -0.2, publishedAt: "2026-06-10" }),
  cpiMonth({ period: "2026-06", yoy: 0.4, mom: 0.1, publishedAt: "2026-07-09" }),
  cpiMonth({
    period: "2026-07",
    yoy: 0.9,
    mom: 0.5,
    publishedAt: "2026-08-10",
    distractor: true,
    extraNote: "干扰项：同比 0.9% 与 2026-02 相同，环比 0.5% 与 2026-01 环比 0.6% 接近。",
  }),

  // —— 工业生产者出厂价格（4 条）——
  ppiMonth({ period: "2026-05", yoy: -2.1, mom: -0.1, publishedAt: "2026-06-10" }),
  ppiMonth({ period: "2026-06", yoy: -1.8, mom: 0.2, publishedAt: "2026-07-09" }),
  ppiMonth({ period: "2026-07", yoy: -1.2, mom: 0.3, publishedAt: "2026-08-10" }),
  ppiMonth({ period: "2026-08", yoy: -0.9, mom: 0.4, publishedAt: "2026-09-10" }),

  // —— 规模以上工业增加值（3 条）——
  industryMonth({
    period: "2026-06",
    yoy: 5.2,
    publishedAt: "2026-07-15",
    distractor: true,
  }),
  industryMonth({ period: "2026-07", yoy: 5.2, publishedAt: "2026-08-14" }),
  industryMonth({ period: "2026-08", yoy: 4.8, mom: 0.3, publishedAt: "2026-09-15" }),

  // —— 城镇调查失业率（3 条）——
  unemploymentMonth({ period: "2026-06", level: 5.0, change: -0.1, publishedAt: "2026-07-15" }),
  unemploymentMonth({ period: "2026-07", level: 5.1, change: 0, publishedAt: "2026-08-14" }),
  unemploymentMonth({ period: "2026-08", level: 5.2, change: 0.1, publishedAt: "2026-09-15" }),

  // —— 季度国内生产总值（4 条）——
  gdpQuarter({ period: "2025-12", quarter: "四", yoy: 5.0, publishedAt: "2026-01-17" }),
  gdpQuarter({ period: "2026-03", quarter: "一", yoy: 4.8, publishedAt: "2026-04-17" }),
  gdpQuarter({ period: "2026-06", quarter: "二", yoy: 5.1, publishedAt: "2026-07-16" }),
  gdpQuarter({ period: "2026-09", quarter: "三", yoy: 4.9, publishedAt: "2026-10-19" }),

  // —— 社会消费品零售总额修订链（2 条，接基础条目的 1—7 月／1—8 月发布）——
  RETAIL_2026_09,
  RETAIL_2026_10,

  // —— 口径／术语解释（6 条）——
  termDocument({
    id: "stats-term-cpi-basket",
    title: "居民消费价格指数是怎样编制的",
    metric: "统计术语：居民消费价格指数编制",
    aliases: ["消费价格指数编制", "CPI 基期轮换", "消费篮子", "权数"],
    excerpt:
      "居民消费价格指数按全国城乡居民消费支出结构确定权数，覆盖食品烟酒、衣着、居住、生活用品及服务、"
      + "交通通信、教育文化娱乐、医疗保健、其他用品及服务八大类商品与服务；基期轮换后按新权数重算，"
      + "并通过新旧权数链接保持指数序列可比。",
    publishedAt: "2026-03-20",
  }),
  termDocument({
    id: "stats-term-ppi-scope",
    title: "出厂价格与购进价格是两套口径",
    metric: "统计术语：工业生产者价格统计口径",
    aliases: ["出厂价格口径", "工业生产者价格口径", "购进价格与出厂价格"],
    excerpt:
      "工业生产者价格统计分出厂价格与购进价格两套口径：出厂价格反映工业企业产品第一次出售时的价格变化，"
      + "购进价格反映企业作为买方购入原材料、燃料、动力时的价格变化。两套口径的覆盖范围与编制方法不同，"
      + "不能用一套口径的数值代替另一套。",
    publishedAt: "2026-04-08",
  }),
  termDocument({
    id: "stats-term-retail-scope",
    title: "社会消费品零售总额统计的是什么",
    metric: "统计术语：社会消费品零售总额口径",
    aliases: ["社零口径", "限额以上单位", "网上零售额"],
    excerpt:
      "社会消费品零售总额统计企业（单位）通过交易售给个人、社会集团非生产、非经营用的实物商品金额，"
      + "以及提供餐饮服务所取得的收入金额；限额以上单位按联网直报汇总，网上零售额计入其中。"
      + "它衡量的是商品零售与餐饮收入，不等于居民消费支出。",
    publishedAt: "2026-05-12",
  }),
  termDocument({
    id: "stats-term-industry-value-added",
    title: "规模以上工业增加值的口径",
    metric: "统计术语：规模以上工业增加值口径",
    aliases: ["规上工业口径", "工业增加值增速口径", "可比价增速"],
    excerpt:
      "规模以上工业指年主营业务收入达到规定标准的工业法人单位；规模以上工业增加值按可比价格计算，"
      + "增速为扣除价格变动后的实际增长，与按现价计算的总产值增速不同。",
    publishedAt: "2026-06-11",
  }),
  termDocument({
    id: "stats-term-unemployment-survey",
    title: "城镇调查失业率与登记失业率的区别",
    metric: "统计术语：城镇调查失业率口径",
    aliases: ["调查失业率口径", "劳动力调查", "登记失业率与调查失业率"],
    excerpt:
      "城镇调查失业率按劳动力调查样本推算：失业人口指在调查参考周内没有工作、近三个月内找过工作"
      + "且能在两周内工作的人。登记失业率来自就业服务机构登记记录，两者调查方式与覆盖范围不同，"
      + "不能互相替代，也不能相互换算。",
    publishedAt: "2026-07-14",
  }),
  termDocument({
    id: "stats-term-gdp-quarterly",
    title: "季度 GDP 的当季同比与累计同比",
    metric: "统计术语：季度国内生产总值核算",
    aliases: ["季度GDP核算", "累计与当季", "GDP同比增速口径"],
    excerpt:
      "季度国内生产总值按季度核算：当季同比增速是当季与上年同季相比，累计同比增速是年初至本季累计"
      + "与上年同期累计相比。两者分母不同，不能把累计增速当作单季增速使用。",
    publishedAt: "2026-08-18",
  }),
].map((candidate) => ({ ...candidate, fingerprint: sourceFingerprint(candidate) }));

/**
 * 扩展资料库 = 基础 5 条 + 扩展条目，共 34 条（落在要求的 30—50 之间）。
 * 基础条目原样引用，不重新计算指纹，保证与 `verifySourceLibrary()` 默认库一致。
 */
export const EXTENDED_SOURCE_LIBRARY: readonly SourceDocument[] = [
  ...SOURCE_LIBRARY,
  ...EXTENDED_ONLY_DOCUMENTS,
];

/**
 * 扩展库上的冲突可见性下限：库大了以后，同一指标的相邻月份会挤满 Top-N，
 * 把「跨口径干扰项」和「术语页」挤出去——而这两类恰恰是核验最需要看见的材料。
 * 这里不是简单加大 limit，而是先按口径取回更宽的候选，再保证这两类各至少留一席。
 */

/** 数值集合：用来识别「同一个数、不同月份」这类最容易被误认的干扰项。 */
function measureValues(document: SourceDocument): Set<number> {
  return new Set(document.measures.map((measure) => measure.value));
}

function sharesMeasureValue(left: SourceDocument, right: SourceDocument): boolean {
  const values = measureValues(right);
  return [...measureValues(left)].some((value) => values.has(value));
}

/**
 * 「同值不同期」的冲突项：同指标、月份不同、口径不适配，但数值与该期适用材料相同。
 * 只把这一类算作必须保住可见性的冲突——相邻月份的普通条目不算，
 * 它们本来就该按分数排序，不能拿来顶替真正有误导性的那条。
 */
function isAdversarialConflict(hit: ParagraphHit, applicable: ParagraphHit): boolean {
  if (hit.applicability.applicableForValue) return false;
  const period = hit.document.basis.period;
  if (!period || period === applicable.document.basis.period) return false;
  return sharesMeasureValue(hit.document, applicable.document);
}

/** 审计路径的混合检索入口，指向扩展库；语义与 `searchSourceLibraryForAudit` 完全一致。 */
export function searchExtendedLibraryForAudit(query: SourceQuery, limit = 5): ParagraphHit[] {
  return searchSourceLibraryForAudit(query, EXTENDED_SOURCE_LIBRARY, limit);
}

/**
 * 扩展库的冲突可见性下限（服务端审计路径专用）。
 *
 * 冻结等价入口在库从 5 条扩到 34 条后会退化：同一指标的相邻月份挤满 Top-N，
 * 把「同值不同期」的干扰项与术语解释页挤出命中——而这两类恰恰是核验最需要看见的材料。
 * 实测（2025-12 CPI 查询）：冻结等价入口 Top-5 为 2025-12 / 2026-06 / 02 / 01 / 04，
 * 同值干扰项 2026-08 与术语页全部落榜；本入口把这两类各保住一席，条数仍不超过 limit。
 *
 * 与 `searchExtendedLibraryForAudit` 的唯一差别就是这条保护；其余排序与打分完全一致。
 */
export function searchExtendedLibraryWithConflictVisibility(query: SourceQuery, limit = 5): ParagraphHit[] {
  const narrow = searchExtendedLibraryForAudit(query, limit);
  // 命中不足 limit 说明没有可挤占的重复项，无需保护。
  if (narrow.length < limit) return narrow;

  const applicable = narrow.find((hit) => hit.applicability.applicableForValue);
  const hasConflict = applicable ? narrow.some((hit) => isAdversarialConflict(hit, applicable)) : false;
  const hasTerm = narrow.some((hit) => hit.document.kind === "term-explanation");
  if (hasConflict && hasTerm) return narrow.slice(0, limit);

  // 取回更宽的候选池，只为把缺失的那类材料找回来；最终条数仍严格不超过 limit。
  const pool = searchExtendedLibraryForAudit(query, EXTENDED_SOURCE_LIBRARY.length);
  const mustInclude: ParagraphHit[] = [];
  if (!hasConflict && applicable) {
    const conflict = pool.find((hit) => isAdversarialConflict(hit, applicable));
    if (conflict) mustInclude.push(conflict);
  }
  if (!hasTerm) {
    const term = pool.find((hit) => hit.document.kind === "term-explanation"
      && !mustInclude.some((extra) => extra.document.id === hit.document.id));
    if (term) mustInclude.push(term);
  }
  if (mustInclude.length === 0) return narrow.slice(0, limit);

  const kept = narrow.filter((hit) => !mustInclude.some((extra) => extra.document.id === hit.document.id));
  const room = Math.max(0, limit - mustInclude.length);
  return [...kept.slice(0, room), ...mustInclude].slice(0, limit);
}

/** 归一化：去掉全部空白并统一小写，仅用于离线逐字子串校验。 */
function normalizeForFixture(value: string): string {
  return value.replace(/\s+/g, "").toLocaleLowerCase();
}

/**
 * 本地重建正文：标题行 + 标注 + 摘录 + 未出现在摘录里的 measure 原句。
 * 只服务于入库流水线的离线校验，**不是真实抓取结果**，也不代表统计局页面原文。
 */
function rebuiltArticleText(document: SourceDocument): string {
  const excerptKey = normalizeForFixture(document.excerpt);
  const lines = [
    `${document.publisher}　${document.title}`,
    `${document.publishedAt}　（本地重建正文，仅用于离线护栏校验，不是真实抓取）`,
    document.excerpt,
  ];
  for (const measure of document.measures) {
    if (excerptKey.includes(normalizeForFixture(measure.excerpt))) continue;
    lines.push(measure.excerpt);
  }
  return lines.join("\n");
}

/** 每份资料的本地重建正文，键为资料 ID。 */
export const EXTENDED_ARTICLE_FIXTURES: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(EXTENDED_SOURCE_LIBRARY.map((document) => [document.id, rebuiltArticleText(document)])),
);
