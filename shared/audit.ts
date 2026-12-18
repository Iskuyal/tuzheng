export type ObservationSource = "preset-example" | "vision-model" | "manual";
export type ValueSource = "preset" | "model" | "user" | "unreadable";
export type AuditStatus = "consistent" | "contradictory" | "needs-confirmation";

export interface DataPointObservation {
  period: string | null;
  value: number | null;
  unit: string | null;
  evidenceText: string | null;
  valueSource: ValueSource;
}

export interface RawDataPointObservation {
  period: string | null;
  value: number | null;
  unit: string | null;
  evidenceText: string | null;
}

export interface AxisObservation {
  label: string | null;
  min: number | null;
  max: number | null;
  unit: string | null;
}

export interface GrowthClaimObservation {
  id: string;
  claimText: string | null;
  /** 口径：指标名与范围／人群。读不清或图上没写时为 null，不推断。 */
  metric: string | null;
  scope: string | null;
  claimedGrowthPercent: number | null;
  older: RawDataPointObservation;
  newer: RawDataPointObservation;
  unreadableItems: string[];
}

export interface ChartObservation {
  source: ObservationSource;
  claims: GrowthClaimObservation[];
  /** 柱状图的纵轴范围；非柱状图为 null，柱状图刻度读不清时保留对象并将相应字段设为 null。 */
  axis?: AxisObservation | null;
}

export interface ModelReadTrace {
  model: string;
  latencyMs: number;
  imageBytes: number;
  requestId: string | null;
  usage: { inputTokens: number | null; outputTokens: number | null } | null;
  rawText: string;
}

export interface AuditObservation {
  titleOriginal: string | null;
  claimedGrowthPercent: number | null;
  older: DataPointObservation;
  newer: DataPointObservation;
  unreadableItems: string[];
  confirmed: boolean;
  source: ObservationSource;
}

export interface AuditResult {
  status: AuditStatus;
  calculatedGrowthPercent: number | null;
  formula: string | null;
  summary: string;
  reasons: string[];
}

export function initialValueSource(
  source: ObservationSource,
  point: RawDataPointObservation,
): ValueSource {
  if (point.value === null) return "unreadable";
  return source === "manual" ? "user" : source === "preset-example" ? "preset" : "model";
}

export function toDataPointObservation(
  source: ObservationSource,
  point: RawDataPointObservation,
): DataPointObservation {
  return { ...point, valueSource: initialValueSource(source, point) };
}

export function toAuditObservation(
  chartObservation: ChartObservation,
  claim: GrowthClaimObservation,
): AuditObservation {
  return {
    titleOriginal: claim.claimText,
    claimedGrowthPercent: claim.claimedGrowthPercent,
    older: toDataPointObservation(chartObservation.source, claim.older),
    newer: toDataPointObservation(chartObservation.source, claim.newer),
    unreadableItems: [...claim.unreadableItems],
    confirmed: false,
    source: chartObservation.source,
  };
}

export function formatNumber(value: number, maximumFractionDigits = 2): string {
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits }).format(value);
}

export function formatPercent(value: number): string {
  return `${formatNumber(value)}%`;
}

function needsConfirmation(
  reason: string,
  calculatedGrowthPercent: number | null = null,
  formula: string | null = null,
): AuditResult {
  return {
    status: "needs-confirmation",
    calculatedGrowthPercent,
    formula,
    summary: reason,
    reasons: [reason],
  };
}

// 只比较同一时间粒度。完整匹配标签，避免把 13 月截成 3 月或把未知季度当作整年。
function periodKey(period: string | null): { unit: "year" | "quarter" | "month"; key: number } | null {
  const label = period?.normalize("NFKC").replace(/\s+/g, "");
  const parts = label?.match(/^((?:19|20|21)\d{2})(.*)$/);
  if (!parts) return null;

  const year = Number(parts[1]);
  const suffix = parts[2];
  if (/^(?:年(?:度)?)?$/.test(suffix)) return { unit: "year", key: year };
  const quarter = suffix.match(/^(?:年|-)?(?:Q([1-4])|第?([1-4一二三四])季(?:度)?|([1-4])Q)$/i);
  if (quarter) {
    const value = quarter[1] ?? quarter[2] ?? quarter[3];
    return { unit: "quarter", key: year * 4 + (Number(value) || "一二三四".indexOf(value) + 1) };
  }

  const month = suffix.match(/^(?:年(?:第)?(\d{1,2})月份?|[-/](\d{1,2}))$/);
  if (!month) return null;
  const value = Number(month[1] ?? month[2]);
  return value >= 1 && value <= 12 ? { unit: "month", key: year * 12 + value } : null;
}

function formatOperand(value: number): string {
  // 计算只舍入结果；公式中的原始读数必须可以用于复算。
  return new Intl.NumberFormat("zh-CN", { maximumSignificantDigits: 17 }).format(value);
}

export function evaluateGrowth(observation: AuditObservation): AuditResult {
  if (!observation.confirmed) {
    return needsConfirmation("请先确认或更正图表观察值。");
  }

  if (observation.older.value === null || observation.newer.value === null) {
    return needsConfirmation("关键数值尚未读清；请补充或更正后再计算。");
  }

  const olderUnit = observation.older.unit?.trim().toLocaleLowerCase();
  const newerUnit = observation.newer.unit?.trim().toLocaleLowerCase();
  if (!olderUnit || !newerUnit || olderUnit !== newerUnit) {
    return needsConfirmation("两个数值的单位不一致。");
  }

  if (!observation.older.evidenceText?.trim()) {
    return needsConfirmation("旧数值缺少可复查的图内文字依据。");
  }
  if (!observation.newer.evidenceText?.trim()) {
    return needsConfirmation("新数值缺少可复查的图内文字依据。");
  }

  const olderPeriod = periodKey(observation.older.period);
  const newerPeriod = periodKey(observation.newer.period);
  if (olderPeriod === null || newerPeriod === null || olderPeriod.unit !== newerPeriod.unit || newerPeriod.key <= olderPeriod.key) {
    return needsConfirmation("时间顺序无法从标签确认。");
  }

  const oldValue = observation.older.value;
  const newValue = observation.newer.value;
  if (oldValue === 0) {
    return needsConfirmation("旧值为 0，无法计算增长率。");
  }

  const growth = Number((((newValue - oldValue) / oldValue) * 100).toFixed(2));
  if (!Number.isFinite(growth)) {
    return needsConfirmation("计算结果超出可表示的范围，请核对数值和单位。");
  }
  const formula = `(${formatOperand(newValue)} - ${formatOperand(oldValue)}) / ${formatOperand(oldValue)} × 100 = ${formatPercent(growth)}`;
  const reasons: string[] = [];

  if (observation.older.valueSource === "user") {
    reasons.push(observation.source === "manual" ? "旧数值由用户手动录入。" : "旧数值由用户手动更正。");
  }
  if (observation.newer.valueSource === "user") {
    reasons.push(observation.source === "manual" ? "新数值由用户手动录入。" : "新数值由用户手动更正。");
  }

  if (!observation.titleOriginal?.trim() || observation.claimedGrowthPercent === null) {
    return {
      status: "needs-confirmation",
      calculatedGrowthPercent: growth,
      formula,
      summary: `已确认数字算得 ${formatPercent(growth)}，但标题没有可比较的增长率主张。`,
      reasons: [...reasons, "标题中没有可比较的增长率主张。"],
    };
  }

  const difference = Math.abs(growth - observation.claimedGrowthPercent);
  const consistent = growth === observation.claimedGrowthPercent;
  const status: AuditStatus = consistent ? "consistent" : "contradictory";
  const summary = consistent
    ? `标题写 ${formatPercent(observation.claimedGrowthPercent)}，已确认数字算得 ${formatPercent(growth)}，图内一致。`
    : `标题写 ${formatNumber(observation.claimedGrowthPercent, 6)}%，已确认数字算得 ${formatPercent(growth)}，相差 ${formatNumber(difference, 6)} 个百分点。`;

  return { status, calculatedGrowthPercent: growth, formula, summary, reasons };
}
