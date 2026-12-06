import { describe, expect, it } from "vitest";
import {
  BASIS_TEXT,
  CORPUS_PRESETS,
  buildCorpusSearchUrl,
  summarizeCompareDiff,
  type CorpusExplorerHit,
  type CorpusExplorerPayload,
} from "../web/corpus-explorer.js";

function makeHit(id: string, withParagraph = true): CorpusExplorerHit {
  return {
    id,
    title: `测试发布 ${id}`,
    publisher: "国家统计局",
    publishedAt: "2026-08-15",
    url: `https://www.stats.gov.cn/sj/zxfb/test-${id}.html`,
    kind: "data-release",
    basis: { metric: "全国居民消费价格", period: "2026-07", scope: "全国" },
    score: 8.5,
    matchReasons: ["指标匹配"],
    applicability: {
      applicableForValue: true,
      applicableForTerm: false,
      mismatchFields: [],
      missingFields: [],
    },
    paragraph: withParagraph
      ? {
          index: 2,
          total: 5,
          text: "2026年7月份，全国居民消费价格同比上涨0.5%。",
          keywordScore: 4.321,
          vectorScore: 0.789,
        }
      : null,
    revision: null,
  };
}

describe("语料探索器前端工具", () => {
  it("预设列表覆盖四条典型查询，字段完整且口径文本齐全", () => {
    expect(CORPUS_PRESETS).toHaveLength(4);
    for (const preset of CORPUS_PRESETS) {
      expect(preset.id.length).toBeGreaterThan(0);
      expect(preset.label.length).toBeGreaterThan(0);
      expect(preset.metric.length).toBeGreaterThan(0);
    }
    expect(BASIS_TEXT["year-on-year"]).toBe("同比");
    expect(BASIS_TEXT["month-on-month"]).toBe("环比");
  });

  it("buildCorpusSearchUrl 只附带非空参数并夹紧 limit 范围", () => {
    const url = buildCorpusSearchUrl({
      metric: " 全国居民消费价格 ",
      period: "",
      scope: "全国",
      terms: "同比, 核心CPI",
      limit: 99,
      library: "extended",
      compare: true,
    });
    const parsed = new URL(`http://localhost${url}`);
    expect(parsed.pathname).toBe("/api/source-audit/search");
    expect(parsed.searchParams.get("metric")).toBe("全国居民消费价格");
    expect(parsed.searchParams.has("period")).toBe(false);
    expect(parsed.searchParams.get("scope")).toBe("全国");
    expect(parsed.searchParams.get("terms")).toBe("同比, 核心CPI");
    expect(parsed.searchParams.get("limit")).toBe("10");
    expect(parsed.searchParams.get("library")).toBe("extended");
    expect(parsed.searchParams.get("compare")).toBe("true");
  });

  it("summarizeCompareDiff 正确统计段落命中数、双路分数与成员差异", () => {
    const payload: CorpusExplorerPayload = {
      query: { metric: "全国居民消费价格", period: "2026-07", scope: "全国", terms: ["同比"] },
      libraryMode: "extended",
      librarySize: 37,
      retrievalMode: "hybrid",
      durationMs: 1.2,
      compare: true,
      hits: [makeHit("ext-cpi-2026-07"), makeHit("ext-cpi-2026-08", false)],
      legacy: [makeHit("ext-cpi-2026-07", false), makeHit("stats-cpi-2025-12", false)],
    };
    const summary = summarizeCompareDiff(payload);
    expect(summary.hybridCount).toBe(2);
    expect(summary.legacyCount).toBe(2);
    expect(summary.paragraphLocatedCount).toBe(1);
    expect(summary.topBm25Score).toBe(4.321);
    expect(summary.topVectorScore).toBe(0.789);
    expect(summary.hybridOnlyIds).toEqual(["ext-cpi-2026-08"]);
    expect(summary.legacyOnlyIds).toEqual(["stats-cpi-2025-12"]);
    expect(summary.orderChanged).toBe(true);
    expect(summary.headline).toContain("37 份");
  });
});
