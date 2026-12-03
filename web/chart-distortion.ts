/**
 * 离线图表视觉失真体检工具箱（纯前端确定性计算，0 次模型调用，0 外部依赖）。
 *
 * 面向只有截图的普通读者，补齐双柱纵轴之外三类最常见的社媒图表误导呈现方式：
 * 1. 饼图扇区百分比加总校验（超过 100% 重叠口径或不足 100% 缺项）；
 * 2. 多柱图任意两根柱子的截断视觉放大倍数评估；
 * 3. 折线图纵轴截断与宽高比压缩导致的坡度拉陡／压平评估。
 */

export const DISTORTION_BOUNDARY = "只评估呈现方式对视觉判断的影响，不判断数据真伪或制作者动机。";

export interface PieSliceInput {
  label: string;
  value: number | null;
}

export interface PieSumAssessment {
  verdict: "consistent" | "over-100" | "under-100" | "invalid";
  validCount: number;
  totalPercent: number | null;
  deltaPercent: number | null;
  summary: string;
  boundary: string;
}

export function checkPieChartSum(slices: readonly PieSliceInput[]): PieSumAssessment {
  const valid = slices.filter((item) => typeof item.value === "number" && Number.isFinite(item.value));
  if (valid.length < 2) {
    return {
      verdict: "invalid",
      validCount: valid.length,
      totalPercent: null,
      deltaPercent: null,
      summary: "至少填写 2 个有效扇区百分比才能核对饼图加总。",
      boundary: DISTORTION_BOUNDARY,
    };
  }
  if (valid.some((item) => (item.value as number) < 0)) {
    return {
      verdict: "invalid",
      validCount: valid.length,
      totalPercent: null,
      deltaPercent: null,
      summary: "饼图占比不能出现负数，请检查输入数值。",
      boundary: DISTORTION_BOUNDARY,
    };
  }

  const total = Number(valid.reduce((sum, item) => sum + (item.value as number), 0).toFixed(2));
  const delta = Number((total - 100).toFixed(2));
  if (Math.abs(delta) <= 0.5) {
    return {
      verdict: "consistent",
      validCount: valid.length,
      totalPercent: total,
      deltaPercent: delta,
      summary: `${valid.length} 个扇区加总为 ${total}%（与 100% 相差 ${delta >= 0 ? `+${delta}` : delta} 个百分点），在四舍五入合理误差范围内。`,
      boundary: DISTORTION_BOUNDARY,
    };
  }
  if (delta > 0.5) {
    return {
      verdict: "over-100",
      validCount: valid.length,
      totalPercent: total,
      deltaPercent: delta,
      summary: `${valid.length} 个扇区加总为 ${total}%，超出 100% 达 ${delta} 个百分点；常见原因是将多选／重叠口径画成互斥饼图，或标注数字有误。`,
      boundary: DISTORTION_BOUNDARY,
    };
  }
  const missing = Number(Math.abs(delta).toFixed(2));
  return {
    verdict: "under-100",
    validCount: valid.length,
    totalPercent: total,
    deltaPercent: delta,
    summary: `${valid.length} 个扇区加总为 ${total}%，距离 100% 缺少 ${missing} 个百分点；可能遗漏了「其他」项或仅展示局部构成。`,
    boundary: DISTORTION_BOUNDARY,
  };
}

export interface NamedBarInput {
  label: string;
  value: number | null;
}

export interface MultiBarPairAssessment {
  verdict: "faithful" | "exaggerated" | "understated" | "needs-confirmation" | "undecidable";
  firstLabel: string;
  secondLabel: string;
  trueRatio: number | null;
  visualRatio: number | null;
  amplification: number | null;
  summary: string;
  boundary: string;
}

export function checkMultiBarPair(input: {
  bars: readonly NamedBarInput[];
  firstIndex: number;
  secondIndex: number;
  axisMin: number | null;
}): MultiBarPairAssessment {
  const first = input.bars[input.firstIndex];
  const second = input.bars[input.secondIndex];
  const firstLabel = first?.label?.trim() || `第 ${input.firstIndex + 1} 柱`;
  const secondLabel = second?.label?.trim() || `第 ${input.secondIndex + 1} 柱`;

  if (
    !first
    || !second
    || input.firstIndex === input.secondIndex
    || typeof first.value !== "number"
    || typeof second.value !== "number"
    || !Number.isFinite(first.value)
    || !Number.isFinite(second.value)
    || first.value <= 0
    || second.value <= 0
  ) {
    return {
      verdict: "undecidable",
      firstLabel,
      secondLabel,
      trueRatio: null,
      visualRatio: null,
      amplification: null,
      summary: "请选择两根不同的正数值柱子进行比例核对。",
      boundary: DISTORTION_BOUNDARY,
    };
  }

  const trueRatio = Number((second.value / first.value).toFixed(2));
  if (input.axisMin === null || !Number.isFinite(input.axisMin)) {
    return {
      verdict: "needs-confirmation",
      firstLabel,
      secondLabel,
      trueRatio,
      visualRatio: null,
      amplification: null,
      summary: `「${secondLabel}」与「${firstLabel}」的真实数值比为 ${trueRatio} 倍；请补充纵轴起点后再判断是否放大视觉差。`,
      boundary: DISTORTION_BOUNDARY,
    };
  }

  const minVal = Math.min(first.value, second.value);
  if (input.axisMin >= minVal) {
    return {
      verdict: "undecidable",
      firstLabel,
      secondLabel,
      trueRatio,
      visualRatio: null,
      amplification: null,
      summary: `纵轴起点 ${input.axisMin} 不低于较矮柱子（${minVal}），较矮柱子在图上会贴基线消失或倒置，无法计算有限放大倍数。`,
      boundary: DISTORTION_BOUNDARY,
    };
  }

  const rawTrueRatio = second.value / first.value;
  const rawVisualRatio = (second.value - input.axisMin) / (first.value - input.axisMin);
  const visualRatio = Number(rawVisualRatio.toFixed(2));
  const rawAmp = rawVisualRatio / rawTrueRatio;
  const amplification = Number(rawAmp.toFixed(2));

  if (Math.abs(rawAmp - 1) <= 0.15 + 1e-9) {
    return {
      verdict: "faithful",
      firstLabel,
      secondLabel,
      trueRatio,
      visualRatio,
      amplification,
      summary: `纵轴从 ${input.axisMin} 起时，图上柱高比约 ${visualRatio} 倍，与真实数值比 ${trueRatio} 倍基本一致（系数 ${amplification}）。`,
      boundary: DISTORTION_BOUNDARY,
    };
  }
  if (rawAmp > 1) {
    return {
      verdict: "exaggerated",
      firstLabel,
      secondLabel,
      trueRatio,
      visualRatio,
      amplification,
      summary: `纵轴从 ${input.axisMin} 截断后，「${secondLabel}」看起来是「${firstLabel}」的 ${visualRatio} 倍高，但真实数值只有 ${trueRatio} 倍，视觉差被放大约 ${amplification} 倍。`,
      boundary: DISTORTION_BOUNDARY,
    };
  }
  return {
    verdict: "understated",
    firstLabel,
    secondLabel,
    trueRatio,
    visualRatio,
    amplification,
    summary: `纵轴起点 ${input.axisMin} 低于零点，「${secondLabel}」与「${firstLabel}」图上高度比仅 ${visualRatio} 倍，弱化了真实数值比（${trueRatio} 倍）。`,
    boundary: DISTORTION_BOUNDARY,
  };
}

export interface LineAspectInput {
  startValue: number | null;
  endValue: number | null;
  axisMin: number | null;
  axisMax: number | null;
  plotWidthPx: number | null;
  plotHeightPx: number | null;
}

export interface LineAspectAssessment {
  verdict: "faithful" | "steepened" | "flattened" | "undecidable";
  changePercent: number | null;
  actualAngleDeg: number | null;
  referenceAngleDeg: number | null;
  steepnessFactor: number | null;
  summary: string;
  boundary: string;
}

export function checkLineAspectDistortion(input: LineAspectInput): LineAspectAssessment {
  const { startValue, endValue, axisMin, axisMax, plotWidthPx, plotHeightPx } = input;
  if (
    startValue === null || endValue === null || axisMin === null || axisMax === null
    || plotWidthPx === null || plotHeightPx === null
    || ![startValue, endValue, axisMin, axisMax, plotWidthPx, plotHeightPx].every(Number.isFinite)
    || axisMax <= axisMin
    || plotWidthPx <= 0
    || plotHeightPx <= 0
    || startValue <= 0
    || endValue < 0
  ) {
    return {
      verdict: "undecidable",
      changePercent: null,
      actualAngleDeg: null,
      referenceAngleDeg: null,
      steepnessFactor: null,
      summary: "请填写有效的起止正数值、纵轴上下限（上限须大于下限）及绘图区宽高。",
      boundary: DISTORTION_BOUNDARY,
    };
  }

  const delta = Math.abs(endValue - startValue);
  const changePercent = Number((((endValue - startValue) / startValue) * 100).toFixed(2));
  const actualSpan = delta / (axisMax - axisMin);
  const actualAngleRad = Math.atan2(actualSpan * plotHeightPx, plotWidthPx);
  const actualAngleDeg = Number(((actualAngleRad * 180) / Math.PI).toFixed(1));

  const refMax = Math.max(axisMax, startValue, endValue);
  const refSpan = refMax > 0 ? delta / refMax : 0;
  const refAngleRad = Math.atan2(refSpan * 9, 16);
  const referenceAngleDeg = Number(((refAngleRad * 180) / Math.PI).toFixed(1));

  if (delta === 0 || referenceAngleDeg < 0.1) {
    return {
      verdict: "faithful",
      changePercent,
      actualAngleDeg,
      referenceAngleDeg,
      steepnessFactor: 1,
      summary: `起止数值几乎持平（变动 ${changePercent}%），折线趋近水平。`,
      boundary: DISTORTION_BOUNDARY,
    };
  }

  const rawFactor = actualAngleDeg / referenceAngleDeg;
  const steepnessFactor = Number(rawFactor.toFixed(2));
  const direction = endValue >= startValue ? "上升" : "下降";

  if (rawFactor >= 1.5) {
    return {
      verdict: "steepened",
      changePercent,
      actualAngleDeg,
      referenceAngleDeg,
      steepnessFactor,
      summary: `实际仅${direction} ${Math.abs(changePercent)}%，但当前折线视觉倾角约 ${actualAngleDeg}°，是零起点 16:9 标准图（${referenceAngleDeg}°）的 ${steepnessFactor} 倍；纵轴截断或图幅横向压窄拉陡了趋势观感。`,
      boundary: DISTORTION_BOUNDARY,
    };
  }
  if (rawFactor <= 0.65) {
    return {
      verdict: "flattened",
      changePercent,
      actualAngleDeg,
      referenceAngleDeg,
      steepnessFactor,
      summary: `实际${direction} ${Math.abs(changePercent)}%，但当前折线视觉倾角仅 ${actualAngleDeg}°，低于零起点 16:9 标准图（${referenceAngleDeg}°）；过宽纵轴范围或拉长横轴弱化了波动观感。`,
      boundary: DISTORTION_BOUNDARY,
    };
  }
  return {
    verdict: "faithful",
    changePercent,
    actualAngleDeg,
    referenceAngleDeg,
    steepnessFactor,
    summary: `实际${direction} ${Math.abs(changePercent)}%，当前折线倾角约 ${actualAngleDeg}°，与零起点 16:9 标准图（${referenceAngleDeg}°）大致贴合。`,
    boundary: DISTORTION_BOUNDARY,
  };
}
