/**
 * 像素级柱高标尺（纯逻辑，无 Vue / 无 DOM 依赖）。
 *
 * 要解决的问题：柱状图把纵轴截断（比如从 80 起而不是从 0 起）之后，
 * 两根柱子的像素高度差会被放大成「视觉上更悬殊」，而读者很难凭眼睛判断放大到了什么程度。
 * 这里把「看图」变成「量图」：读像素量出两根柱的真实高度，和用户填的两个数值比，
 * 算出视觉放大倍数 factor，并给出可复现的判定。
 *
 * 全部是本地确定性计算，不联网、不调模型。测试里用合成像素缓冲与真实样例 SVG 逐条断言。
 */

/** 判定容忍带：factor 与 1 相差在这个范围内视为「一致」。 */
export const TOLERANCE = 0.15;

/**
 * 浮点补偿：0.85 与 1 的差在双精度里是 0.15000000000000002，
 * 不加这层补偿，恰好落在容忍带边界的图会被判成「缩小」。
 */
const EPSILON = 1e-9;

/** 一根柱子至少要有这么多像素高才算量到了；贴基线的 0 高柱会被丢弃。 */
export const MIN_BAR_HEIGHT = 4;

/** 与底色亮度差超过它才算「前景像素」。本仓库样例图的柱色与底色差在 60 以上，文字也在此之上。 */
const BACKGROUND_LUMA_THRESHOLD = 24;

/** alpha 低于它视为透明背景。 */
const ALPHA_THRESHOLD = 32;

/**
 * 柱高第二道过滤：只保留不低于最高候选柱这个比例的竖条。
 * 作用是把标题文字、顶部色带、网格线这类「也是前景但不是柱子」的竖条排掉。
 */
const TALLEST_KEEP_RATIO = 0.4;

/** 一根柱子至少要有这么多列宽。 */
const MIN_BAR_WIDTH = 2;

/** 相邻列之间允许的断口（抗锯齿／描边造成的单列空隙）。 */
const COLUMN_GAP_TOLERANCE = 1;

/** SVG 路径里排除装饰矩形的比例阈值：超过它就不是柱子。 */
const SVG_MAX_BAR_WIDTH_RATIO = 0.4;
const SVG_MAX_BAR_HEIGHT_RATIO = 0.6;

export interface BarMeasurement {
  index: number;
  x: number;
  width: number;
  top: number;
  bottom: number;
  height: number;
}

export interface MeasureBarsOptions {
  minHeight?: number;
  maxBars?: number;
}

export interface BarComparison {
  pixelRatio: number;
  claimedRatio: number;
  verdict: "faithful" | "exaggerated" | "understated" | "undecidable";
  factor: number;
  note: string;
}

export type AmplificationVerdict = BarComparison["verdict"];

const UNDECIDABLE_NOTE_SHORT_BAR = "其中一根柱子不足 4 像素高（可能被画成贴基线了），量不出比值";
const UNDECIDABLE_NOTE_CLAIM = "两个数值算不出可用的比例（缺一个数，或分母是 0）";
const UNDECIDABLE_NOTE_PIXEL = "两张柱的像素高度算不出可用的比例";

function round2(value: number): string {
  return value.toFixed(2);
}

/** 把「量不出来」写成一句人话，绝不留 NaN / Infinity 给界面。 */
function undecidable(note: string): BarComparison {
  return { pixelRatio: Number.NaN, claimedRatio: Number.NaN, verdict: "undecidable", factor: Number.NaN, note };
}

function lumaAt(data: ArrayLike<number>, offset: number): number {
  return 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];
}

/**
 * 四角采样估底色：取四角小块里不透明像素的中位亮度。
 * 纯透明图没有底色可言（返回 null），调用方据此安全返回空数组。
 */
function estimateBackgroundLuma(data: ArrayLike<number>, width: number, height: number): number | null {
  const patchWidth = Math.max(1, Math.min(8, Math.floor(width / 4)));
  const patchHeight = Math.max(1, Math.min(8, Math.floor(height / 4)));
  const origins: Array<[number, number]> = [
    [0, 0],
    [Math.max(0, width - patchWidth), 0],
    [0, Math.max(0, height - patchHeight)],
    [Math.max(0, width - patchWidth), Math.max(0, height - patchHeight)],
  ];
  const samples: number[] = [];
  for (const [originX, originY] of origins) {
    for (let y = originY; y < originY + patchHeight; y += 1) {
      for (let x = originX; x < originX + patchWidth; x += 1) {
        const offset = (y * width + x) * 4;
        if (offset + 3 >= data.length) continue;
        if (data[offset + 3] < ALPHA_THRESHOLD) continue;
        samples.push(lumaAt(data, offset));
      }
    }
  }
  if (samples.length === 0) return null;
  samples.sort((left, right) => left - right);
  return samples[Math.floor(samples.length / 2)];
}

interface ColumnRun {
  x: number;
  top: number;
  bottom: number;
  length: number;
}

/** 逐列找最长的连续前景竖条；这就是这一列「柱子」的上下边界。 */
function scanColumnRuns(
  data: ArrayLike<number>,
  width: number,
  height: number,
  backgroundLuma: number,
): ColumnRun[] {
  const runs: ColumnRun[] = [];
  for (let x = 0; x < width; x += 1) {
    let bestStart = -1;
    let bestEnd = -1;
    let runStart = -1;
    for (let y = 0; y < height; y += 1) {
      const offset = (y * width + x) * 4;
      const opaque = offset + 3 < data.length && data[offset + 3] >= ALPHA_THRESHOLD;
      const differs = opaque && Math.abs(lumaAt(data, offset) - backgroundLuma) > BACKGROUND_LUMA_THRESHOLD;
      if (differs) {
        if (runStart < 0) runStart = y;
      } else if (runStart >= 0) {
        if (y - runStart > bestEnd - bestStart) {
          bestStart = runStart;
          bestEnd = y;
        }
        runStart = -1;
      }
    }
    if (runStart >= 0 && height - runStart > bestEnd - bestStart) {
      bestStart = runStart;
      bestEnd = height;
    }
    if (bestStart >= 0 && bestEnd > bestStart) {
      runs.push({ x, top: bestStart, bottom: bestEnd, length: bestEnd - bestStart });
    }
  }
  return runs;
}

function groupColumnRuns(runs: ColumnRun[]): BarMeasurement[] {
  const bars: BarMeasurement[] = [];
  let current: { left: number; right: number; top: number; bottom: number } | null = null;
  for (const run of runs) {
    if (!current) {
      current = { left: run.x, right: run.x, top: run.top, bottom: run.bottom };
      continue;
    }
    if (run.x - current.right <= COLUMN_GAP_TOLERANCE + 1) {
      current.right = run.x;
      current.top = Math.min(current.top, run.top);
      current.bottom = Math.max(current.bottom, run.bottom);
      continue;
    }
    bars.push({
      index: 0,
      x: current.left,
      width: current.right - current.left + 1,
      top: current.top,
      bottom: current.bottom,
      height: current.bottom - current.top,
    });
    current = { left: run.x, right: run.x, top: run.top, bottom: run.bottom };
  }
  if (current) {
    bars.push({
      index: 0,
      x: current.left,
      width: current.right - current.left + 1,
      top: current.top,
      bottom: current.bottom,
      height: current.bottom - current.top,
    });
  }
  return bars;
}

/**
 * 读 RGBA 像素，量出图上的竖直柱。
 *
 * 纯白图、纯透明图、全黑图、宽或高为 0 的输入一律安全返回 []——量不出来是正常结果，不当异常。
 */
export function measureBars(
  imageData: { data: Uint8ClampedArray | Uint8Array; width: number; height: number },
  options: MeasureBarsOptions = {},
): BarMeasurement[] {
  const minHeight = Math.max(1, Math.floor(options.minHeight ?? MIN_BAR_HEIGHT));
  const maxBars = Math.max(1, Math.floor(options.maxBars ?? 4));
  const { data, width, height } = imageData;
  if (!data || data.length === 0) return [];
  if (!Number.isFinite(width) || !Number.isFinite(height)) return [];
  const pixelWidth = Math.floor(width);
  const pixelHeight = Math.floor(height);
  if (pixelWidth <= 0 || pixelHeight <= 0) return [];
  if (data.length < pixelWidth * pixelHeight * 4) return [];

  const backgroundLuma = estimateBackgroundLuma(data, pixelWidth, pixelHeight);
  if (backgroundLuma === null) return [];

  const runs = scanColumnRuns(data, pixelWidth, pixelHeight, backgroundLuma);
  if (runs.length === 0) return [];

  const grouped = groupColumnRuns(runs)
    .filter((bar) => bar.height >= minHeight && bar.width >= MIN_BAR_WIDTH)
    .sort((left, right) => right.height - left.height);
  if (grouped.length === 0) return [];

  const tallest = grouped[0].height;
  const keepThreshold = Math.max(minHeight, tallest * TALLEST_KEEP_RATIO);
  return grouped
    .filter((bar) => bar.height >= keepThreshold)
    .sort((left, right) => left.x - right.x)
    .slice(0, maxBars)
    .map((bar, index) => ({ ...bar, index }));
}

function parseNumberAttribute(source: string, name: string): number | null {
  const match = new RegExp(String.raw`\b${name}\s*=\s*"([^"]*)"`).exec(source);
  if (!match) return null;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

function viewBoxSize(svgText: string): { width: number; height: number } | null {
  const match = /viewBox\s*=\s*"([^"]*)"/.exec(svgText);
  if (!match) return null;
  const parts = match[1].trim().split(/[\s,]+/).map((part) => Number.parseFloat(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
  if (parts[2] <= 0 || parts[3] <= 0) return null;
  return { width: parts[2], height: parts[3] };
}

/**
 * 从 SVG 源文本里量柱子：<rect x= y= width= height=> 直接就是柱子的位置与高度。
 *
 * 这是 canvas 路失败时的降级路径，必须能独立工作：它只依赖字符串解析，
 * 不需要 DOM、不需要 canvas、不需要渲染。样例图里同时存在整张底色、顶部色带与白色卡片这些
 * 「也是 rect」的装饰矩形，因此按「带 stroke、或宽高接近整幅图」把它们排掉。
 */
export function measureBarsFromSvg(svgText: string, options: MeasureBarsOptions = {}): BarMeasurement[] {
  const minHeight = Math.max(1, Math.floor(options.minHeight ?? MIN_BAR_HEIGHT));
  const maxBars = Math.max(1, Math.floor(options.maxBars ?? 4));
  if (typeof svgText !== "string" || svgText.trim().length === 0) return [];

  const rects = svgText.match(/<rect\b[^>]*>/g) ?? [];
  const measured: BarMeasurement[] = [];
  let maxRight = 0;
  let maxBottom = 0;
  for (const rect of rects) {
    const width = parseNumberAttribute(rect, "width");
    const height = parseNumberAttribute(rect, "height");
    if (width === null || height === null || width <= 0 || height <= 0) continue;
    const x = parseNumberAttribute(rect, "x") ?? 0;
    const y = parseNumberAttribute(rect, "y") ?? 0;
    maxRight = Math.max(maxRight, x + width);
    maxBottom = Math.max(maxBottom, y + height);
    // 带描边的矩形是卡片／面板边框，不是柱子；带 opacity 的是批注块（例如 axis-unknown-start.svg
    // 里标「刻度已模糊」的淡色方块），也不是柱子的高度，一并排掉。
    if (/\bstroke\s*=/.test(rect) || /\bopacity\s*=/.test(rect)) continue;
    measured.push({ index: 0, x, width, top: y, bottom: y + height, height });
  }

  const box = viewBoxSize(svgText) ?? { width: maxRight, height: maxBottom };
  const bars = measured
    .filter((bar) => bar.width <= box.width * SVG_MAX_BAR_WIDTH_RATIO)
    .filter((bar) => bar.height <= box.height * SVG_MAX_BAR_HEIGHT_RATIO)
    .filter((bar) => bar.height >= minHeight)
    .sort((left, right) => left.x - right.x)
    .slice(0, maxBars)
    .map((bar, index) => ({ ...bar, index }));
  return bars;
}

/**
 * 把「像素比」与「数值比」对上，给出判定。
 *
 * 三条硬底线：柱子太矮、数值算不出比例、像素比不是有限数，一律 undecidable，
 * 绝不除零算出 Infinity，也不写「无限倍夸大」这种没有依据的话。
 */
export function explainAmplification(input: {
  pixelRatio: number;
  claimedRatio: number;
}): { verdict: AmplificationVerdict; factor: number; note: string } {
  const { pixelRatio, claimedRatio } = input;
  if (!Number.isFinite(pixelRatio) || !Number.isFinite(claimedRatio) || claimedRatio <= 0) {
    return { verdict: "undecidable", factor: Number.NaN, note: UNDECIDABLE_NOTE_CLAIM };
  }
  const factor = pixelRatio / claimedRatio;
  if (!Number.isFinite(factor)) {
    return { verdict: "undecidable", factor: Number.NaN, note: UNDECIDABLE_NOTE_PIXEL };
  }
  const pixelText = round2(pixelRatio);
  const claimedText = round2(claimedRatio);
  if (Math.abs(factor - 1) <= TOLERANCE + EPSILON) {
    return {
      verdict: "faithful",
      factor,
      note: `图上两根柱的高度比是 ${pixelText}，按数值算出来的比例是 ${claimedText}，两者对得上，这张图没有靠柱高放大差距。`,
    };
  }
  if (factor > 1) {
    return {
      verdict: "exaggerated",
      factor,
      note: `图上第二根看起来是第一根的 ${pixelText} 倍高，但按数值只应是 ${claimedText} 倍，纵轴起点被抬高或刻度被压缩，视觉上把差距放大了。`,
    };
  }
  return {
    verdict: "understated",
    factor,
    note: `图上第二根只有第一根的 ${pixelText} 倍高，按数值却应是 ${claimedText} 倍，柱高把实际差距画小了。`,
  };
}

/**
 * 量到的两根柱 + 用户填的两个数值 → 判定。
 *
 * 约定 first 是较早／左边那根，second 是较晚／右边那根；
 * 任一柱缺失（比如被画成 0 高而被丢弃）也按 undecidable 处理，让调用方自己决定怎么呈现单柱情形。
 */
export function compareBars(
  first: BarMeasurement,
  second: BarMeasurement,
  firstValue: number,
  secondValue: number,
): BarComparison {
  if (first.height < MIN_BAR_HEIGHT || second.height < MIN_BAR_HEIGHT) {
    return undecidable(UNDECIDABLE_NOTE_SHORT_BAR);
  }
  const pixelRatio = second.height / first.height;
  const claimedRatio = secondValue / firstValue;
  if (
    !Number.isFinite(firstValue) ||
    !Number.isFinite(secondValue) ||
    firstValue === 0 ||
    !Number.isFinite(claimedRatio) ||
    claimedRatio <= 0
  ) {
    return {
      pixelRatio: Number.isFinite(pixelRatio) ? pixelRatio : Number.NaN,
      claimedRatio: Number.NaN,
      verdict: "undecidable",
      factor: Number.NaN,
      note: UNDECIDABLE_NOTE_CLAIM,
    };
  }
  const explained = explainAmplification({ pixelRatio, claimedRatio });
  return { pixelRatio, claimedRatio, verdict: explained.verdict, factor: explained.factor, note: explained.note };
}

export interface ManualBarCalibration {
  frameHeight: number;
  frameWidth?: number;
  baselinePct: number;
  bar1TopPct: number;
  bar2TopPct: number;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

/**
 * 手动校准兜底：当复杂社交截图无法自动分离柱子时，按用户标出的基线与两根柱顶百分比位置
 * 换算为标准 BarMeasurement，直接复用 compareBars 给出确定性放大倍数与结论。
 */
export function buildManualBars(input: ManualBarCalibration): BarMeasurement[] {
  const height = Number.isFinite(input.frameHeight) && input.frameHeight > 0 ? Math.round(input.frameHeight) : 400;
  const width = Number.isFinite(input.frameWidth) && (input.frameWidth ?? 0) > 0 ? Math.round(input.frameWidth as number) : 600;
  const baselinePx = Math.round((clampPercent(input.baselinePct) / 100) * height);
  const top1 = Math.round((clampPercent(input.bar1TopPct) / 100) * height);
  const top2 = Math.round((clampPercent(input.bar2TopPct) / 100) * height);
  const barWidth = Math.max(MIN_BAR_WIDTH, Math.round(width * 0.12));
  return [
    {
      index: 0,
      x: Math.round(width * 0.28),
      width: barWidth,
      top: Math.min(top1, baselinePx),
      bottom: baselinePx,
      height: Math.max(0, baselinePx - top1),
    },
    {
      index: 1,
      x: Math.round(width * 0.6),
      width: barWidth,
      top: Math.min(top2, baselinePx),
      bottom: baselinePx,
      height: Math.max(0, baselinePx - top2),
    },
  ];
}
