import { describe, expect, it } from "vitest";
import { EXTENDED_SOURCE_LIBRARY } from "../shared/source-library-extended.js";
import type { SourceDocument } from "../shared/source-library.js";

// 仅供资料入库复查：相同索引下的不同值可能来自版本修订或累计区间，不能直接作产品结论。
function reviewGroups(documents: readonly SourceDocument[]) {
  const groups = new Map<string, Array<{ id: string; value: number }>>();
  for (const document of documents) {
    const { metric, scope, period } = document.basis;
    for (const measure of document.measures) {
      const month = measure.period ?? period;
      if (!metric || !month || !scope) continue;
      const key = [metric, scope, month, measure.basis, measure.unit].join("|");
      const entries = groups.get(key) ?? [];
      entries.push({ id: document.id, value: measure.value });
      groups.set(key, entries);
    }
  }
  return [...groups].filter(([, entries]) => new Set(entries.map(entry => entry.value)).size > 1);
}

describe("来源差值候选筛查（离线，不改变线上判定）", () => {
  it("合成样例保留双方记录，排除地区、时间、单位及比较方式不符的记录", () => {
    function sample(id: string, value: number): SourceDocument {
      return {
        id, kind: "data-release", publisher: "合成样例", title: "离线测试", publishedAt: "2026-12-01",
        url: "https://example.invalid/" + id, aliases: [], excerpt: "合成", fingerprint: "test-only",
        basis: { metric: "演示指标", period: "2026-10", scope: "全国" },
        measures: [{ value, basis: "year-on-year", unit: "%", excerpt: "合成" }],
      };
    }
    const others = ["地区", "时期", "比较", "单位"].map(id => sample(id, 3));
    others[0].basis.scope = "城市";
    others[1].measures[0].period = "2026-11";
    others[2].measures[0].basis = "month-on-month";
    others[3].measures[0].unit = "百分点";
    const a = sample("A", 1);
    const b = sample("B", 2);
    expect(reviewGroups([a, ...others])).toEqual([]);
    expect(reviewGroups([a, b, ...others])).toEqual([
      ["演示指标|全国|2026-10|year-on-year|%", [{ id: "A", value: 1 }, { id: "B", value: 2 }]],
    ]);
  });

  it("固定资料库的差值均在人工复查清单中，新增候选须逐组核对原文", () => {
    const keys = reviewGroups(EXTENDED_SOURCE_LIBRARY).map(([key]) => key);
    const months = [
      "2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02",
      "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09",
    ];
    expect(keys.sort()).toEqual([
      ...months.map(month => ["社会消费品零售总额", "全国", month, "month-on-month", "%"].join("|")),
      "社会消费品零售总额|全国|2026-01|year-on-year|%",
      "国内生产总值|全国|2026-01|year-on-year|%",
    ].sort());
  });
});
