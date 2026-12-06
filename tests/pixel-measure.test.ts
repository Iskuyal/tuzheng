import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MIN_BAR_HEIGHT,
  buildManualBars,
  compareBars,
  explainAmplification,
  measureBars,
  measureBarsFromSvg,
  type BarMeasurement,
} from "../web/pixel-measure.js";

/**
 * 像素级柱高标尺的确定性测试。
 *
 * 这里不依赖浏览器：vitest 的 environment 是 node，没有 DOM、没有 canvas。
 * 像素路径用代码里现画的合成 RGBA 缓冲，SVG 路径直接读仓库里的真实样例文件。
 */

const SAMPLE_DIR = "web/public/samples";

function readSample(name: string): string {
  return readFileSync(`${SAMPLE_DIR}/${name}`, "utf8");
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
  color: [number, number, number];
}

/** 造一张纯色底 + 若干实心矩形的 RGBA 缓冲，用来当「柱状图截图」。 */
function makeImage(width: number, height: number, background: [number, number, number, number], rects: Rect[]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = background[0];
    data[i * 4 + 1] = background[1];
    data[i * 4 + 2] = background[2];
    data[i * 4 + 3] = background[3];
  }
  for (const rect of rects) {
    for (let y = rect.y; y < rect.y + rect.height; y += 1) {
      for (let x = rect.x; x < rect.x + rect.width; x += 1) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const offset = (y * width + x) * 4;
        data[offset] = rect.color[0];
        data[offset + 1] = rect.color[1];
        data[offset + 2] = rect.color[2];
        data[offset + 3] = 255;
      }
    }
  }
  return { data, width, height };
}

const WHITE: [number, number, number, number] = [255, 255, 255, 255];
const DARK: [number, number, number] = [28, 116, 113];

/** 左柱 50px 高、右柱 80px 高的双柱图；像素比 1.6。 */
function twoBarImage() {
  return makeImage(200, 100, WHITE, [
    { x: 30, y: 50, width: 30, height: 50, color: DARK },
    { x: 120, y: 20, width: 30, height: 80, color: DARK },
  ]);
}

describe("measureBars：从像素里量柱高", () => {
  it("量出两根柱的高度、位置与上下边界", () => {
    const bars = measureBars(twoBarImage());
    expect(bars).toHaveLength(2);
    expect(bars[0]).toMatchObject({ index: 0, x: 30, width: 30, top: 50, bottom: 100, height: 50 });
    expect(bars[1]).toMatchObject({ index: 1, x: 120, width: 30, top: 20, bottom: 100, height: 80 });
    // 从左到右排序，index 连续。
    expect(bars.map((bar) => bar.x)).toEqual([30, 120]);
    expect(bars.map((bar) => bar.index)).toEqual([0, 1]);
  });

  it("纯白图、全黑图、纯透明图、零尺寸输入都安全返回空数组", () => {
    expect(measureBars(makeImage(80, 60, WHITE, []))).toEqual([]);
    expect(measureBars(makeImage(80, 60, [0, 0, 0, 255], []))).toEqual([]);
    // 全黑图里没有任何与底色不同的像素，量不到柱子是正常结果。
    expect(measureBars(makeImage(80, 60, [0, 0, 0, 0], []))).toEqual([]);
    expect(measureBars({ data: new Uint8ClampedArray(0), width: 0, height: 0 })).toEqual([]);
    expect(measureBars({ data: new Uint8ClampedArray(0), width: 10, height: 10 })).toEqual([]);
    expect(measureBars({ data: new Uint8ClampedArray(400), width: 0, height: 100 })).toEqual([]);
  });

  it("minHeight 丢掉贴基线的碎片柱", () => {
    const image = makeImage(200, 100, WHITE, [
      { x: 30, y: 98, width: 30, height: 2, color: DARK },
      { x: 120, y: 20, width: 30, height: 80, color: DARK },
    ]);
    expect(measureBars(image)).toHaveLength(1);
    expect(measureBars(image)[0].height).toBe(80);
    // 显式抬到 100 之后连这根也留不下。
    expect(measureBars(image, { minHeight: 100 })).toEqual([]);
  });

  it("maxBars 限制返回根数，仍按从左到右给前几根", () => {
    const image = makeImage(320, 100, WHITE, [
      { x: 20, y: 40, width: 20, height: 60, color: DARK },
      { x: 100, y: 20, width: 20, height: 80, color: DARK },
      { x: 180, y: 50, width: 20, height: 50, color: DARK },
      { x: 260, y: 30, width: 20, height: 70, color: DARK },
    ]);
    const bars = measureBars(image, { maxBars: 2 });
    expect(bars).toHaveLength(2);
    expect(bars.map((bar) => bar.x)).toEqual([20, 100]);
  });

  it("柱间有间隙时不会把两根柱并成一根", () => {
    const bars = measureBars(twoBarImage());
    expect(bars[0].width).toBe(30);
    expect(bars[1].width).toBe(30);
    // 两柱之间的空隙没有被算进任何一根柱的宽度里。
    expect(bars[1].x - (bars[0].x + bars[0].width)).toBeGreaterThan(1);
  });
});

describe("explainAmplification：像素比对齐数值比", () => {
  it("容忍带内判 faithful", () => {
    const outcome = explainAmplification({ pixelRatio: 1.255, claimedRatio: 1.25 });
    expect(outcome.verdict).toBe("faithful");
    expect(outcome.factor).toBeCloseTo(1.004, 3);
    // 1.255 在双精度里略小于 1.255，保留两位小数就是 1.25；note 只用传进来的数字。
    expect(outcome.note).toContain("1.25");
    expect(outcome.note).toContain("两者对得上");
  });

  it("容忍带边界算 faithful，刚超出算夸大／缩小", () => {
    expect(explainAmplification({ pixelRatio: 1.15, claimedRatio: 1 }).verdict).toBe("faithful");
    expect(explainAmplification({ pixelRatio: 0.85, claimedRatio: 1 }).verdict).toBe("faithful");
    const exaggerated = explainAmplification({ pixelRatio: 1.16, claimedRatio: 1 });
    expect(exaggerated.verdict).toBe("exaggerated");
    expect(exaggerated.factor).toBeCloseTo(1.16, 5);
    expect(explainAmplification({ pixelRatio: 0.84, claimedRatio: 1 }).verdict).toBe("understated");
  });

  it("纵轴截断时的放大倍数算得出来且写成白话", () => {
    const outcome = explainAmplification({ pixelRatio: 2.8, claimedRatio: 1.25 });
    expect(outcome.verdict).toBe("exaggerated");
    expect(outcome.factor).toBeCloseTo(2.24, 5);
    expect(outcome.note).toContain("2.80");
    expect(outcome.note).toContain("1.25");
    // 倍数只保留两位小数，不出现更长的尾巴。
    expect(outcome.note).not.toMatch(/\d\.\d{3,}/);
  });

  it("分母为 0、NaN、非有限数都判 undecidable，绝不算出 Infinity", () => {
    for (const claimedRatio of [0, -0, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const outcome = explainAmplification({ pixelRatio: 2, claimedRatio });
      expect(outcome.verdict).toBe("undecidable");
      expect(Number.isFinite(outcome.factor)).toBe(false);
      expect(outcome.note).not.toContain("Infinity");
      expect(outcome.note).not.toContain("无限");
    }
    for (const pixelRatio of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const outcome = explainAmplification({ pixelRatio, claimedRatio: 1.25 });
      expect(outcome.verdict).toBe("undecidable");
      expect(Number.isFinite(outcome.factor)).toBe(false);
    }
  });
});

describe("compareBars：一根柱都没有 / 只有一根柱", () => {
  const bar = (height: number, index = 0): BarMeasurement => ({
    index,
    x: index * 100,
    width: 40,
    top: 100 - height,
    bottom: 100,
    height,
  });

  it("双柱对齐时给出 faithful", () => {
    const comparison = compareBars(bar(149, 0), bar(187, 1), 80, 100);
    expect(comparison.verdict).toBe("faithful");
    expect(comparison.pixelRatio).toBeCloseTo(1.255, 3);
    expect(comparison.claimedRatio).toBeCloseTo(1.25, 5);
    expect(comparison.factor).toBeCloseTo(1.004, 3);
    expect(comparison.note.length).toBeGreaterThan(0);
  });

  it("柱高差被放大时判 exaggerated", () => {
    const comparison = compareBars(bar(80, 0), bar(224, 1), 80, 100);
    expect(comparison.verdict).toBe("exaggerated");
    expect(comparison.factor).toBeCloseTo(2.24, 3);
  });

  it("柱子不足 MIN_BAR_HEIGHT 像素时判 undecidable，不除零", () => {
    const zeroHeight = compareBars(bar(0, 0), bar(224, 1), 80, 100);
    expect(zeroHeight.verdict).toBe("undecidable");
    expect(Number.isFinite(zeroHeight.factor)).toBe(false);
    expect(zeroHeight.note).not.toContain("Infinity");
    expect(MIN_BAR_HEIGHT).toBe(4);

    const nearlyZero = compareBars(bar(3, 0), bar(224, 1), 80, 100);
    expect(nearlyZero.verdict).toBe("undecidable");
  });

  it("数值缺一根或分母为 0 时判 undecidable，并保留量到的像素比", () => {
    const missing = compareBars(bar(149, 0), bar(187, 1), Number.NaN, 100);
    expect(missing.verdict).toBe("undecidable");
    expect(missing.pixelRatio).toBeCloseTo(1.255, 3);
    expect(Number.isFinite(missing.claimedRatio)).toBe(false);

    const zeroValue = compareBars(bar(149, 0), bar(187, 1), 0, 100);
    expect(zeroValue.verdict).toBe("undecidable");
    expect(Number.isFinite(zeroValue.factor)).toBe(false);
    expect(zeroValue.note).not.toContain("Infinity");
  });
});

describe("measureBarsFromSvg：canvas 失败时的降级路径", () => {
  it("axis-zero-based.svg：量到 149px 与 187px 两根柱", () => {
    const bars = measureBarsFromSvg(readSample("axis-zero-based.svg"));
    expect(bars).toHaveLength(2);
    expect(bars[0]).toMatchObject({ index: 0, x: 296, width: 128, top: 345, bottom: 494, height: 149 });
    expect(bars[1]).toMatchObject({ index: 1, x: 582, width: 128, top: 307, bottom: 494, height: 187 });
    // 背景色块、顶部色带、白色卡片这些「也是 rect」的装饰矩形必须被排掉。
    expect(bars.every((bar) => bar.width === 128)).toBe(true);
  });

  it("axis-zero-based.svg：与 80 / 100 两个数值比出来是 faithful", () => {
    const [older, newer] = measureBarsFromSvg(readSample("axis-zero-based.svg"));
    const comparison = compareBars(older, newer, 80, 100);
    expect(comparison.verdict).toBe("faithful");
    expect(comparison.pixelRatio).toBeCloseTo(1.255, 3);
  });

  it("axis-truncated.svg：0 高的贴基线柱被丢弃，只剩 1 根可用柱", () => {
    const bars = measureBarsFromSvg(readSample("axis-truncated.svg"));
    expect(bars).toHaveLength(1);
    expect(bars[0]).toMatchObject({ x: 582, width: 128, top: 270, bottom: 494, height: 224 });
    const onlyBar = bars[0];
    expect(onlyBar.height).toBeGreaterThanOrEqual(MIN_BAR_HEIGHT);
  });

  it("axis-unknown-start.svg：带 opacity 的「刻度已模糊」批注块不被当成第三根柱", () => {
    const bars = measureBarsFromSvg(readSample("axis-unknown-start.svg"));
    expect(bars).toHaveLength(2);
    expect(bars.map((bar) => bar.x)).toEqual([296, 582]);
    const comparison = compareBars(bars[0], bars[1], 80, 100);
    expect(comparison.verdict).toBe("faithful");
  });

  it("空串、没有 rect、rect 高宽为 0 的输入安全返回空数组", () => {
    expect(measureBarsFromSvg("")).toEqual([]);
    expect(measureBarsFromSvg('<svg viewBox="0 0 100 100"></svg>')).toEqual([]);
    expect(measureBarsFromSvg('<svg viewBox="0 0 100 100"><rect x="10" y="10" width="0" height="20"/></svg>')).toEqual([]);
  });
});

describe("手动标线校准 buildManualBars", () => {
  it("按基线与柱顶百分比换算为标准像素高度，可直接喂给 compareBars 判定视觉放大", () => {
    const [older, newer] = buildManualBars({
      frameHeight: 500,
      frameWidth: 800,
      baselinePct: 80,
      bar1TopPct: 70,
      bar2TopPct: 20,
    });
    expect(older.height).toBe(50);
    expect(newer.height).toBe(300);
    const result = compareBars(older, newer, 80, 100);
    expect(result.verdict).toBe("exaggerated");
    expect(result.pixelRatio).toBeCloseTo(6, 5);
    expect(result.factor).toBeCloseTo(4.8, 5);
  });

  it("柱顶低于基线或超出边界时安全钳制为 0 高，由 compareBars 判为 undecidable", () => {
    const [older, newer] = buildManualBars({
      frameHeight: 400,
      baselinePct: 50,
      bar1TopPct: 60,
      bar2TopPct: -10,
    });
    expect(older.height).toBe(0);
    expect(newer.top).toBe(0);
    expect(newer.height).toBe(200);
    expect(compareBars(older, newer, 80, 100).verdict).toBe("undecidable");
  });
});
