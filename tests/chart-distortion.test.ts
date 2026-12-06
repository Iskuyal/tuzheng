import { describe, expect, it } from "vitest";
import {
  DISTORTION_BOUNDARY,
  checkLineAspectDistortion,
  checkMultiBarPair,
  checkPieChartSum,
} from "../web/chart-distortion.js";

describe("离线图表失真体检工具箱", () => {
  it("饼图加总校验：识别正常四舍五入、超过 100%、不足 100% 与非法输入", () => {
    const ok = checkPieChartSum([
      { label: "A", value: 52.4 },
      { label: "B", value: 31.3 },
      { label: "C", value: 16.2 },
    ]);
    expect(ok.verdict).toBe("consistent");
    expect(ok.totalPercent).toBe(99.9);
    expect(ok.boundary).toBe(DISTORTION_BOUNDARY);

    const over = checkPieChartSum([
      { label: "A", value: 42 },
      { label: "B", value: 38 },
      { label: "C", value: 28 },
    ]);
    expect(over.verdict).toBe("over-100");
    expect(over.totalPercent).toBe(108);
    expect(over.deltaPercent).toBe(8);

    const under = checkPieChartSum([
      { label: "A", value: 40 },
      { label: "B", value: 35 },
    ]);
    expect(under.verdict).toBe("under-100");
    expect(under.deltaPercent).toBe(-25);

    expect(checkPieChartSum([{ label: "A", value: 100 }]).verdict).toBe("invalid");
    expect(checkPieChartSum([{ label: "A", value: -5 }, { label: "B", value: 105 }]).verdict).toBe("invalid");
  });

  it("多柱任选双柱对比：精确计算截断放大倍数并保护非法基线", () => {
    const bars = [
      { label: "Q1", value: 92 },
      { label: "Q2", value: 96 },
      { label: "Q4", value: 108 },
    ];
    const exaggerated = checkMultiBarPair({ bars, firstIndex: 0, secondIndex: 2, axisMin: 90 });
    expect(exaggerated.verdict).toBe("exaggerated");
    expect(exaggerated.trueRatio).toBe(1.17);
    expect(exaggerated.visualRatio).toBe(9);
    expect(exaggerated.amplification).toBeGreaterThan(7);

    const faithful = checkMultiBarPair({ bars, firstIndex: 0, secondIndex: 2, axisMin: 0 });
    expect(faithful.verdict).toBe("faithful");
    expect(faithful.amplification).toBe(1);

    const clipped = checkMultiBarPair({ bars, firstIndex: 0, secondIndex: 2, axisMin: 92 });
    expect(clipped.verdict).toBe("undecidable");

    const missingMin = checkMultiBarPair({ bars, firstIndex: 0, secondIndex: 2, axisMin: null });
    expect(missingMin.verdict).toBe("needs-confirmation");
  });

  it("折线图坡度与宽高比体检：识别纵轴截断拉陡、拉宽压平与贴合状态", () => {
    const steep = checkLineAspectDistortion({
      startValue: 98,
      endValue: 102,
      axisMin: 97,
      axisMax: 103,
      plotWidthPx: 360,
      plotHeightPx: 280,
    });
    expect(steep.verdict).toBe("steepened");
    expect(steep.changePercent).toBeCloseTo(4.08, 2);
    expect(steep.steepnessFactor).toBeGreaterThan(10);

    const flat = checkLineAspectDistortion({
      startValue: 50,
      endValue: 90,
      axisMin: 0,
      axisMax: 400,
      plotWidthPx: 900,
      plotHeightPx: 120,
    });
    expect(flat.verdict).toBe("flattened");

    const faithful = checkLineAspectDistortion({
      startValue: 60,
      endValue: 90,
      axisMin: 0,
      axisMax: 100,
      plotWidthPx: 640,
      plotHeightPx: 360,
    });
    expect(faithful.verdict).toBe("faithful");

    expect(checkLineAspectDistortion({
      startValue: 100,
      endValue: 105,
      axisMin: 110,
      axisMax: 100,
      plotWidthPx: 400,
      plotHeightPx: 300,
    }).verdict).toBe("undecidable");
  });
});
