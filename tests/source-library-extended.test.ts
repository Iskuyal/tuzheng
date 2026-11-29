import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  EXTENDED_ONLY_DOCUMENTS,
  EXTENDED_SOURCE_LIBRARY,
  searchExtendedLibraryForAudit,
} from "../shared/source-library-extended.js";
import {
  SOURCE_LIBRARY,
  sourceFingerprint,
  verifySourceLibrary,
  type SourceDocument,
} from "../shared/source-library.js";
import { searchSourceLibraryForAudit } from "../shared/source-retrieval.js";
import {
  ingestDocuments,
  normalizeForSubstring,
  textFileNameOfUrl,
  valueAnchored,
  verifyIngestedCandidate,
} from "../scripts/ingest-sources.js";

const TEXT_DIR = fileURLToPath(new URL("../docs/evidence/national-finals-2026/04-rag-v2/snapshots/text", import.meta.url));

/** 读全部原文快照：入库校验必须对着抓下来的统计局原文跑，不能用自造字面量代替。 */
function readSnapshots(): Map<string, string> {
  const snapshots = new Map<string, string>();
  for (const name of readdirSync(TEXT_DIR)) {
    if (!name.endsWith(".txt")) continue;
    snapshots.set(name, readFileSync(join(TEXT_DIR, name), "utf8"));
  }
  return snapshots;
}

const snapshots = readSnapshots();

function rawTextOf(document: SourceDocument): string | null {
  return snapshots.get(textFileNameOfUrl(document.url)) ?? null;
}

function byId(id: string): SourceDocument {
  const document = EXTENDED_ONLY_DOCUMENTS.find((entry) => entry.id === id);
  if (!document) throw new Error(`扩展库里没有 ${id}`);
  return document;
}

function withField(document: SourceDocument, patch: Partial<SourceDocument>): SourceDocument {
  const next = { ...document, ...patch } as SourceDocument;
  // 手改内容后必须重算指纹，否则测的是指纹护栏而不是目标护栏。
  return { ...next, fingerprint: sourceFingerprint(next) };
}

describe("扩展官方资料库的规模与结构", () => {
  it("扩展条目不小于 25 份，并整体并入冻结基线", () => {
    expect(EXTENDED_ONLY_DOCUMENTS.length).toBeGreaterThanOrEqual(25);
    expect(EXTENDED_SOURCE_LIBRARY.length).toBe(SOURCE_LIBRARY.length + EXTENDED_ONLY_DOCUMENTS.length);
  });

  it("整库通过冻结的资料库自检（指纹、链接、日期、修订链、干扰项）", () => {
    expect(verifySourceLibrary(EXTENDED_SOURCE_LIBRARY)).toEqual([]);
  });

  it("标识唯一，且每条指纹都按冻结实现现算", () => {
    const ids = EXTENDED_SOURCE_LIBRARY.map((document) => document.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const document of EXTENDED_SOURCE_LIBRARY) {
      expect(document.fingerprint).toBe(sourceFingerprint(document));
      expect(document.url.startsWith("https://www.stats.gov.cn/")).toBe(true);
      expect(document.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("覆盖 CPI 多月、PPI、社零修订链、规上工业、失业率、季度 GDP 与口径术语", () => {
    const metricOf = (document: SourceDocument) => document.basis.metric;
    const metrics = new Set(EXTENDED_SOURCE_LIBRARY.map(metricOf));
    for (const metric of ["全国居民消费价格", "工业生产者出厂价格", "社会消费品零售总额", "规模以上工业增加值", "全国城镇调查失业率", "国内生产总值"]) {
      expect(metrics).toContain(metric);
    }
    // CPI 至少有四个不同月份，才谈得上「多月序列」。
    const cpiPeriods = new Set(
      EXTENDED_SOURCE_LIBRARY.filter((document) => metricOf(document) === "全国居民消费价格").map((document) => document.basis.period),
    );
    expect(cpiPeriods.size).toBeGreaterThanOrEqual(4);

    const terms = EXTENDED_SOURCE_LIBRARY.filter((document) => document.kind === "term-explanation");
    expect(terms.length).toBeGreaterThanOrEqual(2);

    const distractors = EXTENDED_SOURCE_LIBRARY.filter((document) => document.distractor);
    expect(distractors.length).toBeGreaterThanOrEqual(2);

    const revisions = EXTENDED_SOURCE_LIBRARY.filter((document) => document.revision !== undefined);
    expect(revisions.length).toBeGreaterThanOrEqual(1);
    for (const document of revisions) {
      const supersedes = document.revision!.supersedes;
      expect(EXTENDED_SOURCE_LIBRARY.some((entry) => entry.id === supersedes)).toBe(true);
    }
  });
});

describe("入库三护栏（对着真实抓取的原文快照跑）", () => {
  it("32 条扩展条目逐条通过三护栏，0 条被拦截", () => {
    const report = ingestDocuments(EXTENDED_ONLY_DOCUMENTS, rawTextOf);
    expect(report.blocked).toEqual([]);
    expect(report.verified).toBe(EXTENDED_ONLY_DOCUMENTS.length);
    expect(report.documents.map((document) => document.id)).toEqual(
      EXTENDED_ONLY_DOCUMENTS.map((document) => document.id),
    );
  });

  it("找不到原文快照的候选被拦截并说明原因", () => {
    const report = ingestDocuments([byId("ext-cpi-2026-09")], () => null);
    expect(report.verified).toBe(0);
    expect(report.blocked).toEqual([{ id: "ext-cpi-2026-09", errors: ["找不到对应的原文快照。"] }]);
  });

  it("护栏 1：篡改摘录一个字符就必须被拒（防幻觉的核心反例）", () => {
    const document = byId("ext-cpi-2026-09");
    const raw = rawTextOf(document)!;
    expect(verifyIngestedCandidate(raw, document)).toEqual([]);

    // 把「同比上涨0.9%」的 0.9 改成 0.8：数值仍像真的，但不是原文。
    const tamperedExcerpt = document.excerpt.replace("同比上涨0.9%", "同比上涨0.8%");
    expect(tamperedExcerpt).not.toBe(document.excerpt);
    const tampered = withField(document, { excerpt: tamperedExcerpt });
    expect(verifyIngestedCandidate(raw, tampered)).toEqual(["资料摘录不是原文的逐字子串：ext-cpi-2026-09"]);
  });

  it("护栏 1：单条数值摘录被改同样被拒", () => {
    const document = byId("ext-cpi-2026-09");
    const raw = rawTextOf(document)!;
    const measures = document.measures.map((measure, index) =>
      index === 0 ? { ...measure, excerpt: measure.excerpt.replace("0.9%", "0.8%") } : measure,
    );
    const tampered = withField(document, { measures });
    expect(verifyIngestedCandidate(raw, tampered)).toContain(
      "数值摘录不是原文的逐字子串：ext-cpi-2026-09（year-on-year）",
    );
  });

  it("护栏 2：数值与摘录脱钩被拒（摘录里没有这个数）", () => {
    const document = byId("ext-cpi-2026-09");
    const raw = rawTextOf(document)!;
    const measures = document.measures.map((measure, index) => (index === 0 ? { ...measure, value: 8.9 } : measure));
    const tampered = withField(document, { measures });
    expect(verifyIngestedCandidate(raw, tampered)).toContain("数值没有在摘录里带方向地出现：ext-cpi-2026-09 → 8.9%");
  });

  it("护栏 3：非统计局正式页、日期格式错、指纹对不上都被拒", () => {
    const document = byId("ext-cpi-2026-09");
    const raw = rawTextOf(document)!;
    expect(verifyIngestedCandidate(raw, withField(document, { url: "http://www.stats.gov.cn/sj/zxfb/202610/t20261014_1965477.html" })))
      .toContain("资料链接不在国家统计局正式页白名单内：ext-cpi-2026-09");
    expect(verifyIngestedCandidate(raw, withField(document, { publishedAt: "2026/10/14" })))
      .toContain("资料发布日期格式不正确：ext-cpi-2026-09");
    const handEdited = { ...document, excerpt: document.excerpt + "。" };
    expect(verifyIngestedCandidate(raw, handEdited)).toContain("资料指纹与内容不匹配（内容被手改过？）：ext-cpi-2026-09");
  });

  it("护栏 3：数据发布没有数值、修订声明为空都被拒", () => {
    const document = byId("ext-cpi-2026-09");
    const raw = rawTextOf(document)!;
    expect(verifyIngestedCandidate(raw, withField(document, { measures: [] }))).toContain(
      "数据发布没有登记任何数值：ext-cpi-2026-09",
    );
    const retail = byId("ext-retail-2026-10");
    const retailRaw = rawTextOf(retail)!;
    const brokenRevision = withField(retail, {
      revision: { statement: "   ", revisedAt: retail.revision!.revisedAt, supersedes: retail.revision!.supersedes },
    });
    expect(verifyIngestedCandidate(retailRaw, brokenRevision)).toContain("修订声明为空：ext-retail-2026-10");
    const badDate = withField(retail, {
      revision: { statement: retail.revision!.statement, revisedAt: "2026/11/16", supersedes: retail.revision!.supersedes },
    });
    expect(verifyIngestedCandidate(retailRaw, badDate)).toContain("修订日期格式不正确：ext-retail-2026-10");
  });
});

describe("入库辅助函数", () => {
  it("发布页链接映射到快照文件名时把月份目录并进前缀", () => {
    expect(textFileNameOfUrl("https://www.stats.gov.cn/sj/zxfb/202610/t20261014_1965477.html"))
      .toBe("202610_t20261014_1965477.txt");
    expect(textFileNameOfUrl("https://www.stats.gov.cn/sj/zxfb/202611/t20261116_1965839.html"))
      .toBe("202611_t20261116_1965839.txt");
  });

  it("原文比对会抹掉换行、全角空格与软连字符", () => {
    expect(normalizeForSubstring("附注5\n环比\u3000数据\u00ad修订")).toBe("附注5环比数据修订");
  });

  it("负增长摘录必须有下降方向词才算数值锚定", () => {
    expect(valueAnchored({ basis: "month-on-month", value: -0.1, unit: "%", excerpt: "环比下降0.1%" })).toBe(true);
    expect(valueAnchored({ basis: "month-on-month", value: -0.1, unit: "%", excerpt: "环比上涨0.1%" })).toBe(false);
    // 纯表格行没有方向词时只要求数值出现。
    expect(valueAnchored({ basis: "month-on-month", value: 0.06, unit: "%", period: "2026-07", excerpt: "7月\n0.06" })).toBe(true);
  });
});

describe("扩库审计检索入口", () => {
  it("与冻结检索同签名，只把资料库换成扩展库", () => {
    const query = { metric: "全国居民消费价格", period: "2026-09", scope: "全国", terms: ["同比"] };
    const extended = searchExtendedLibraryForAudit(query, 3);
    expect(extended).toEqual(searchSourceLibraryForAudit(query, EXTENDED_SOURCE_LIBRARY, 3));
    expect(EXTENDED_SOURCE_LIBRARY.some((document) => document.id === extended[0]?.document.id)).toBe(true);
  });

  it("扩展条目能被扩库检索命中（冻结基线里没有 2026-09 的 CPI）", () => {
    const extended = searchExtendedLibraryForAudit({ metric: "全国居民消费价格", period: "2026-09", scope: "全国", terms: ["同比"] }, 5);
    const baseline = searchSourceLibraryForAudit({ metric: "全国居民消费价格", period: "2026-09", scope: "全国", terms: ["同比"] }, SOURCE_LIBRARY, 5);
    expect(baseline.some((hit) => hit.document.id === "ext-cpi-2026-09")).toBe(false);
    expect(extended[0].document.id).toBe("ext-cpi-2026-09");
    expect(extended[0].applicability.applicableForValue).toBe(true);
  });

  it("无指标查询不会凭空命中（指标门禁在扩库里同样生效）", () => {
    expect(searchExtendedLibraryForAudit({ metric: "核心CPI", period: null, scope: null, terms: [] }, 5)).toEqual([]);
  });
});
