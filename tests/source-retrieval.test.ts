import { describe, expect, it } from "vitest";
import { SOURCE_LIBRARY } from "../shared/source-library.js";
import { searchSourceLibrary, type SourceHit } from "../shared/source-audit.js";
import { paragraphsOf, searchSourceLibraryHybrid, type ParagraphHit } from "../shared/source-retrieval.js";

const CPI_QUERY = {
  metric: "全国居民消费价格",
  period: "2025-12",
  scope: "全国",
  terms: ["同比", "环比"],
};

function hitById(hits: SourceHit[], id: string): SourceHit {
  const hit = hits.find((candidate) => candidate.document.id === id);
  if (!hit) throw new Error(`缺少命中：${id}`);
  return hit;
}

describe("段落级混合检索", () => {
  it("把长摘录切成句子，并为逐月数值补出独立段落", () => {
    const cpi = SOURCE_LIBRARY.find((document) => document.id === "stats-cpi-2025-12");
    const retail = SOURCE_LIBRARY.find((document) => document.id === "stats-retail-2026-07");
    if (!cpi || !retail) throw new Error("缺少测试资料");

    const cpiParagraphs = paragraphsOf(cpi);
    expect(cpiParagraphs.map((paragraph) => paragraph.text)).toEqual([
      "2025年12月份，全国居民消费价格同比上涨0.8%。",
      "12月份，全国居民消费价格环比上涨0.2%。",
    ]);

    const retailParagraphs = paragraphsOf(retail);
    expect(retailParagraphs.filter((paragraph) => paragraph.measure?.period === "2026-06")).toHaveLength(1);
    expect(retailParagraphs.filter((paragraph) => paragraph.measure?.period === "2026-06")[0]?.text).toContain("0.35");
  });

  it("保留旧检索的候选、文档指纹和适用性，并给出命中的具体段落", () => {
    const legacy = searchSourceLibrary(CPI_QUERY);
    const hybrid = searchSourceLibraryHybrid(CPI_QUERY);
    const metricCandidates = legacy.filter((hit) => hit.document.basis.metric === CPI_QUERY.metric);
    expect(hybrid.map((hit) => hit.document.id)).toEqual(metricCandidates.map((hit) => hit.document.id));

    const hit = hitById(hybrid, "stats-cpi-2025-12") as ParagraphHit;
    expect(hit.document.fingerprint).toBe(SOURCE_LIBRARY.find((document) => document.id === "stats-cpi-2025-12")?.fingerprint);
    expect(hit.paragraph?.index).toBeGreaterThanOrEqual(1);
    expect(hit.paragraph?.total).toBeGreaterThanOrEqual(2);
    expect(hit.paragraph?.text.length).toBeGreaterThan(0);
    expect(hit.matchReasons.some((reason) => reason.startsWith("段落"))).toBe(true);
  });

  it("月份完全一致的资料排在只有同指标、不同月份的资料之前", () => {
    const hits = searchSourceLibraryHybrid(CPI_QUERY);
    expect(hits[0]?.document.id).toBe("stats-cpi-2025-12");
    const distractor = hitById(hits, "stats-cpi-2026-08");
    expect(distractor.applicability.mismatchFields).toContain("period");
  });

  it("同一指标存在修订时，修订后的发布排在旧发布前面", () => {
    const hits = searchSourceLibraryHybrid({
      metric: "社会消费品零售总额",
      period: "2026-06",
      scope: "全国",
      terms: ["环比"],
    });
    expect(hits[0]?.document.id).toBe("stats-retail-2026-08");
    const old = hitById(hits, "stats-retail-2026-07");
    expect(old.matchReasons.some((reason) => reason.includes("修订替代"))).toBe(true);
  });

  it("资料库里没有的指标不会因为公共词凭空命中", () => {
    expect(searchSourceLibraryHybrid({ metric: "营业收入", period: "2025-12", scope: "全国", terms: [] })).toEqual([]);
  });

  it("按月比较的社零数据会选中查询月份对应的段落", () => {
    const hits = searchSourceLibraryHybrid({
      metric: "社会消费品零售总额",
      period: "2026-06",
      scope: "全国",
      terms: ["环比"],
    });
    const hit = hitById(hits, "stats-retail-2026-08") as ParagraphHit;
    expect(hit.paragraph?.text).toContain("2026年 6月");
    expect(hit.paragraph?.text).toContain("0.4");
  });

  it("指标名不存在或只差一个字时不会退化为公共词命中", () => {
    const core = searchSourceLibraryHybrid({
      metric: "核心CPI",
      period: "2025-12",
      scope: "全国",
      terms: ["同比"],
    });
    const typo = searchSourceLibraryHybrid({
      metric: "居民消费价",
      period: "2025-12",
      scope: "全国",
      terms: ["同比"],
    });
    expect(core).toEqual([]);
    expect(typo).toEqual([]);
  });
});
