import { describe, expect, it } from "vitest";
import {
  EXTENDED_ONLY_DOCUMENTS,
  EXTENDED_SOURCE_LIBRARY,
  searchExtendedLibraryForAudit,
  searchExtendedLibraryWithConflictVisibility,
} from "../shared/source-library-extended.js";
import {
  SOURCE_LIBRARY,
  findSupersedingDocument,
  sourceFingerprint,
  verifySourceLibrary,
} from "../shared/source-library.js";
import { searchSourceLibraryForAudit } from "../shared/source-retrieval.js";
import { buildIngestGuardReport, verifyIngestedCandidate } from "../scripts/ingest-sources.js";

describe("扩展资料库结构与规模", () => {
  it("总数落在 30—50 之间，且等于基础 5 条加扩展条目", () => {
    expect(EXTENDED_SOURCE_LIBRARY.length).toBeGreaterThanOrEqual(30);
    expect(EXTENDED_SOURCE_LIBRARY.length).toBeLessThanOrEqual(50);
    expect(EXTENDED_SOURCE_LIBRARY.length).toBe(SOURCE_LIBRARY.length + EXTENDED_ONLY_DOCUMENTS.length);
  });

  it("verifySourceLibrary 在扩展库上返回 0 个问题", () => {
    expect(verifySourceLibrary(EXTENDED_SOURCE_LIBRARY)).toEqual([]);
  });

  it("扩展条目里没有重复基础 5 条，指纹也逐条自洽", () => {
    const baseIds = new Set(SOURCE_LIBRARY.map((document) => document.id));
    for (const document of EXTENDED_ONLY_DOCUMENTS) {
      expect(baseIds.has(document.id)).toBe(false);
      expect(document.fingerprint).toBe(sourceFingerprint(document));
    }
  });

  it("基础 5 条在扩展库里原样保留，指纹未被重算", () => {
    for (const base of SOURCE_LIBRARY) {
      expect(EXTENDED_SOURCE_LIBRARY.find((document) => document.id === base.id)).toEqual(base);
    }
  });

  it("构造条目的链接只用保留测试域，不冒用统计局域名", () => {
    const constructed = EXTENDED_SOURCE_LIBRARY.filter(
      (document) => !SOURCE_LIBRARY.some((base) => base.id === document.id),
    );
    expect(constructed.length).toBeGreaterThan(0);
    for (const document of constructed) {
      expect(document.url.startsWith("https://fixture.tuzheng.test/")).toBe(true);
      expect(document.url).not.toContain("stats.gov.cn");
      expect(document.note).toContain("配合测试构造");
    }
  });

  it("覆盖到要求的指标族：CPI 多月序列、PPI、社零、工业增加值、失业率、季度 GDP", () => {
    const metrics = new Set(EXTENDED_ONLY_DOCUMENTS.map((document) => document.basis.metric));
    for (const metric of ["全国居民消费价格", "工业生产者出厂价格", "社会消费品零售总额", "规模以上工业增加值", "全国城镇调查失业率", "国内生产总值"]) {
      expect(metrics.has(metric)).toBe(true);
    }
    const cpiPeriods = EXTENDED_ONLY_DOCUMENTS
      .filter((document) => document.basis.metric === "全国居民消费价格")
      .map((document) => document.basis.period);
    expect(cpiPeriods.length).toBeGreaterThanOrEqual(6);
    expect(new Set(cpiPeriods).size).toBe(cpiPeriods.length);
  });

  it("扩展库里仍有干扰项，且社零修订链真的改了值", () => {
    expect(EXTENDED_SOURCE_LIBRARY.some((document) => document.distractor)).toBe(true);
    const revised = EXTENDED_SOURCE_LIBRARY.find((document) => document.id === "stats-retail-2026-09");
    expect(revised?.revision?.supersedes).toBe("stats-retail-2026-08");
    expect(findSupersedingDocument("stats-retail-2026-09", EXTENDED_SOURCE_LIBRARY)?.id).toBe("stats-retail-2026-10");
  });

  it("searchExtendedLibraryForAudit 与冻结实现同输入同输出", () => {
    const query = { metric: "全国居民消费价格", period: "2026-04", scope: "全国", terms: ["同比"] };
    expect(searchExtendedLibraryForAudit(query)).toEqual(
      searchSourceLibraryForAudit(query, EXTENDED_SOURCE_LIBRARY),
    );
    expect(searchExtendedLibraryForAudit(query)[0]?.document.id).toBe("stats-cpi-2026-04");
  });

  it("冲突可见性保护把同值不同期干扰项与术语页从密集月度序列里捞回来", () => {
    const query = { metric: "全国居民消费价格", period: "2025-12", scope: "全国", terms: ["同比", "环比", "上涨"] };
    const frozen = searchExtendedLibraryForAudit(query);
    // 冻结等价入口在 34 条库上退化：Top-5 全是相邻月份，同值干扰项与术语页都落榜。
    const frozenIds = frozen.map((hit) => hit.document.id);
    expect(frozenIds).not.toContain("stats-cpi-2026-08");
    expect(frozenIds).not.toContain("stats-term-yoy-mom");

    const guarded = searchExtendedLibraryWithConflictVisibility(query);
    const guardedIds = guarded.map((hit) => hit.document.id);
    expect(guardedIds).toContain("stats-cpi-2025-12");
    expect(guardedIds).toContain("stats-cpi-2026-08");
    expect(guardedIds).toContain("stats-term-yoy-mom");
    expect(guarded.length).toBeLessThanOrEqual(5);
    // 保住的必须是「同值不同期」那条：2026-08 同比同为 0.8%，环比 0.4%。
    const conflict = guarded.find((hit) => hit.document.id === "stats-cpi-2026-08");
    expect(conflict?.applicability.applicableForValue).toBe(false);
    expect(conflict?.applicability.mismatchFields).toContain("period");
  });

  it("命中不足 limit 时不做可见性保护，原样返回", () => {
    const query = { metric: "国内生产总值", period: "2026-03", scope: "全国", terms: [] };
    expect(searchExtendedLibraryWithConflictVisibility(query, 5)).toEqual(
      searchExtendedLibraryForAudit(query, 5),
    );
  });
});

describe("入库防幻觉护栏", () => {
  const cpi = EXTENDED_SOURCE_LIBRARY.find((document) => document.id === "stats-cpi-2025-12");
  if (!cpi) throw new Error("基础条目 stats-cpi-2025-12 必须在扩展库内");
  const rawText = `国家统计局　${cpi.title}\n${cpi.publishedAt}\n${cpi.excerpt}`;
  const { fingerprint: _ignored, ...candidate } = cpi;

  it("逐字摘录的候选通过三道护栏并获得指纹", () => {
    const verdict = verifyIngestedCandidate(rawText, candidate);
    expect(verdict.ok).toBe(true);
    expect(verdict.findings).toEqual([]);
    expect(verdict.document?.fingerprint).toBe(sourceFingerprint(candidate));
  });

  it("护栏 1 拦截改写的摘录", () => {
    const verdict = verifyIngestedCandidate(rawText, { ...candidate, excerpt: cpi.excerpt.replace("上涨", "走高") });
    expect(verdict.ok).toBe(false);
    expect(verdict.findings.map((finding) => finding.guard)).toContain("verbatim");
    expect(verdict.findings[0].reason).toContain("逐字子串");
  });

  it("护栏 1 拦截搬来的别份资料句子", () => {
    const verdict = verifyIngestedCandidate(rawText, {
      ...candidate,
      measures: [{ ...cpi.measures[0], excerpt: "2026年8月份，全国居民消费价格同比上涨0.8%。" }],
    });
    expect(verdict.ok).toBe(false);
    expect(verdict.findings.some((finding) => finding.guard === "verbatim" && finding.field === "measures[0].excerpt")).toBe(true);
  });

  it("护栏 2 拦截与摘录不符的幻觉数值", () => {
    const verdict = verifyIngestedCandidate(rawText, {
      ...candidate,
      measures: [{ ...cpi.measures[0], value: 0.9 }, cpi.measures[1]],
    });
    expect(verdict.ok).toBe(false);
    expect(verdict.findings).toEqual([
      expect.objectContaining({ guard: "value-anchor", field: "measures[0].value" }),
    ]);
  });

  it("护栏 2 按量级锚定：负值按绝对值匹配，方向写在摘录里", () => {
    const ppi = EXTENDED_SOURCE_LIBRARY.find((document) => document.id === "stats-ppi-2026-08");
    if (!ppi) throw new Error("stats-ppi-2026-08 必须在扩展库内");
    const { fingerprint: _fp, ...ppiCandidate } = ppi;
    expect(verifyIngestedCandidate(ppi.excerpt, ppiCandidate).ok).toBe(true);
    // 把 -0.9 改成 -0.8：摘录里没有 0.8，必须拦。
    const tampered = {
      ...ppiCandidate,
      measures: [{ ...ppi.measures[0], value: -0.8 }, ppi.measures[1]],
    };
    expect(verifyIngestedCandidate(ppi.excerpt, tampered).findings.map((finding) => finding.guard))
      .toContain("value-anchor");
  });

  it("护栏 3 拦截非 https 链接与非法日期格式", () => {
    const insecure = verifyIngestedCandidate(rawText, { ...candidate, url: "http://example.test/x.html" });
    expect(insecure.findings.some((finding) => finding.guard === "source-safety" && finding.field === "url")).toBe(true);
    const badDate = verifyIngestedCandidate(rawText, { ...candidate, publishedAt: "2026年1月9日" });
    expect(badDate.findings.some((finding) => finding.guard === "source-safety" && finding.field === "publishedAt")).toBe(true);
  });

  it("护栏 3 拦截批次内重复 ID", () => {
    const verdict = verifyIngestedCandidate(rawText, candidate, { duplicateIds: new Set([cpi.id]) });
    expect(verdict.ok).toBe(false);
    expect(verdict.findings.some((finding) => finding.reason.includes("重复"))).toBe(true);
  });

  it("报告口径：扩展库全量入库 0 拦截，且负例自检全部被拦", async () => {
    const report = await buildIngestGuardReport();
    expect(report.modelCalls).toBe(0);
    expect(report.library.problems).toEqual([]);
    expect(report.ingest.candidates).toBe(EXTENDED_SOURCE_LIBRARY.length);
    expect(report.ingest.accepted).toBe(EXTENDED_SOURCE_LIBRARY.length);
    expect(report.rejected).toEqual([]);
    expect(report.negativeProbes.total).toBeGreaterThanOrEqual(6);
    expect(report.negativeProbes.failed).toEqual([]);
    expect(report.negativeProbes.blocked).toBe(report.negativeProbes.total);
  });
});
