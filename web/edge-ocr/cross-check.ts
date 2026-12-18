import type { AnchorObservation, AnchorObservationInput, EdgeOcrToken, OcrBBox } from "./types.js";

/** 端侧置信度低于该值时只作为提示，不用来定锚点或判定冲突。 */
const MIN_USABLE_CONFIDENCE = 0.5;
/** 默认冲突半径：两个识别框中心点的归一化距离。 */
const DEFAULT_CONFLICT_DISTANCE = 0.18;
/** 数值比较的容差：同一读数可能写成 0.8 或 0.80。 */
const NUMBER_EPSILON = 1e-9;

const FULLWIDTH_FIRST = 0xff01;
const FULLWIDTH_LAST = 0xff5e;
const FULLWIDTH_SPACE = 0x3000;
const FULLWIDTH_OFFSET = 0xfee0;

/** 各种 Unicode 横线写法统一成半角减号。 */
const MINUS_SIGNS = /[\u2212\u2013\u2014\u2015]/g;
/** 数字中间的千分位逗号（1,234 → 1234）；全角逗号此时已是半角。 */
const THOUSAND_SEPARATOR = /(?<![\d,])\d{1,3}(?:,\d{3})+(?![\d,])/g;
const WHITESPACE = /\s+/g;
const PERCENT_SIGN = /%/g;
const LEADING_PLUS = /^\+/;
const NUMBER_PATTERN = /-?\d+(?:\.\d+)?/g;

/**
 * 允许出现在"纯读数"里的单位字。带这些字之外的文字（年、月、涨、降……）的 token
 * 视为别的字段的内容，不作为冲突证据 —— 否则「2026 年 8 月」会被误判成 0.8% 的另一读数。
 */
const READING_UNITS = new Set(["万", "亿", "元", "个", "百", "分", "点", "千", "十", "负"]);

const MISSING_NOTE = "端侧未检出该数值，已退回文字摘录。";
const EMPTY_NOTE = "该条记录没有可锚定的候选值，已退回文字摘录。";

/** 全角数字、百分号、标点转半角；全角空格转普通空格。 */
function toHalfWidth(text: string): string {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code === FULLWIDTH_SPACE) {
      out += " ";
      continue;
    }
    if (code >= FULLWIDTH_FIRST && code <= FULLWIDTH_LAST) {
      out += String.fromCharCode(code - FULLWIDTH_OFFSET);
      continue;
    }
    out += char;
  }
  return out;
}

/** 取出文本里的数值基线，用于比较 0.8% 与 0.8 是不是同一个读数。 */
function extractNumericValues(text: string): number[] {
  // 日期只可用来定位时间字段。不同数字间的空格必须保留为分隔符。
  const normalized = normalizeNumericText(toHalfWidth(text)
    .replace(/(\d)\s*%\s*(?=\d)/g, "$1|")
    .replace(/(\d)\s+(?=\d)/g, "$1|"))
    .replace(/\d{4}[-/]\d{1,2}(?:[-/]\d{1,2})?|\d+(?:年|月|日|季度?|周|期|页)|Q[1-4]/gi, "|");
  const values: number[] = [];
  const pattern = new RegExp(NUMBER_PATTERN.source, "g");
  let match = pattern.exec(normalized);
  while (match !== null) {
    const parsed = Number(match[0]);
    if (Number.isFinite(parsed)) values.push(parsed);
    match = pattern.exec(normalized);
  }
  return values;
}

/**
 * 把一段文字规范成可比较的形式：全角转半角、去千分位逗号、去空白、去掉百分号、统一正负号。
 * 纯文字原样保留（仅去空白与首尾空格）；含文字的混合串返回整串规范化结果，
 * 比较时再用数值基线判断。
 */
export function normalizeNumericText(text: string): string {
  if (!text) return "";
  let out = toHalfWidth(text).replace(MINUS_SIGNS, "-").replace(/负\s*(?=\d)/g, "-");
  out = out.replace(THOUSAND_SEPARATOR, (group) => group.replaceAll(",", ""));
  return out.replace(PERCENT_SIGN, "").replace(WHITESPACE, "").replace(LEADING_PLUS, "").trim();
}

function hasPercent(text: string): boolean {
  const half = toHalfWidth(text);
  return half.includes("%");
}

/** 只有一个读数（而不是一句话、一个日期标签）的 token，才可能是同一字段的另一个读数。 */
function isReadingLike(text: string): boolean {
  const half = toHalfWidth(text).replace(MINUS_SIGNS, "-").replace(THOUSAND_SEPARATOR, (group) => group.replaceAll(",", ""));
  for (const char of half) {
    if (char >= "0" && char <= "9") continue;
    if (char === "." || char === "-" || char === "+" || char === "%" || char === " ") continue;
    if (READING_UNITS.has(char)) continue;
    return false;
  }
  return true;
}

function numbersEqual(left: number, right: number): boolean {
  return left === right || (Math.sign(left) === Math.sign(right) && Math.abs(left - right) < NUMBER_EPSILON);
}

function sharesNumber(pool: number[], targets: number[]): boolean {
  return targets.some((target) => pool.some((value) => numbersEqual(value, target)));
}

function isFiniteBox(bbox: OcrBBox | null | undefined): bbox is OcrBBox {
  if (!bbox || typeof bbox !== "object") return false;
  const { x, y, width, height } = bbox;
  return [x, y, width, height].every(Number.isFinite)
    && x >= 0 && y >= 0 && width > 0 && height > 0
    && x + width <= 1 && y + height <= 1;
}

function centerOf(bbox: OcrBBox): { x: number; y: number } {
  return { x: bbox.x + bbox.width / 2, y: bbox.y + bbox.height / 2 };
}

/** 两个识别框中心点的距离；坐标都已归一化，所以结果落在 0..1.42 之间。 */
function centerDistance(left: OcrBBox, right: OcrBBox): number {
  const a = centerOf(left);
  const b = centerOf(right);
  return Math.hypot(a.x - b.x, a.y - b.y);
}

interface NumericCandidate {
  raw: string;
  normalized: string;
  numbers: number[];
  percent: boolean;
}

function toCandidates(values: string[]): NumericCandidate[] {
  const candidates: NumericCandidate[] = [];
  for (const value of values ?? []) {
    const raw = typeof value === "string" ? value.trim() : "";
    const normalized = normalizeNumericText(raw);
    if (!normalized) continue;
    candidates.push({
      raw,
      normalized,
      numbers: extractNumericValues(raw),
      percent: hasPercent(raw),
    });
  }
  return candidates;
}

/** token 是否读到了这个候选值：有数值就比数值，纯文字就比包含关系。 */
function tokenMatchesCandidate(token: EdgeOcrToken, candidate: NumericCandidate): boolean {
  const tokenNormalized = normalizeNumericText(token.text);
  if (candidate.numbers.length === 0) {
    return candidate.normalized.length > 0 && tokenNormalized.includes(candidate.normalized);
  }
  return sharesNumber(extractNumericValues(token.text), candidate.numbers);
}

function isUsableToken(token: EdgeOcrToken): boolean {
  return (
    typeof token?.text === "string" &&
    isFiniteBox(token.bbox) &&
    typeof token.confidence === "number" &&
    Number.isFinite(token.confidence) &&
    token.confidence >= MIN_USABLE_CONFIDENCE && token.confidence <= 1
  );
}

/**
 * 在锚点附近找"读到的是另一个数"的 token。
 *
 * 只有同时满足这些条件才算冲突证据，避免把邻近的日期、标题误判成另一读数：
 * 1. token 是一个纯读数（只含数字、正负号、小数点、百分号与少量单位字）；
 * 2. 与候选值的百分号形态一致（0.8% 只和带 % 的读数比）；
 * 3. 数值与候选值的任何一个数值都不相等；
 * 4. 中心点在冲突半径内（默认 0.18）。多条命中时取最近的一条。
 */
function findConflictNeighbor(
  anchor: EdgeOcrToken,
  usableTokens: EdgeOcrToken[],
  candidate: NumericCandidate,
  conflictDistance: number,
): EdgeOcrToken | null {
  let best: { token: EdgeOcrToken; distance: number } | null = null;
  for (const token of usableTokens) {
    if (token === anchor) continue;
    if (!isReadingLike(token.text)) continue;
    if (hasPercent(token.text) !== candidate.percent) continue;
    const numbers = extractNumericValues(token.text);
    if (numbers.length !== 1) continue;
    if (sharesNumber(numbers, candidate.numbers)) continue;
    const distance = centerDistance(anchor.bbox, token.bbox);
    if (distance >= conflictDistance) continue;
    if (best === null || distance < best.distance) best = { token, distance };
  }
  return best === null ? null : best.token;
}

function matchedObservation(observation: AnchorObservationInput, anchor: EdgeOcrToken): AnchorObservation {
  const text = anchor.text.trim();
  return {
    id: observation.id,
    label: observation.label,
    kind: "matched",
    matchedText: text,
    bbox: { ...anchor.bbox },
    confidence: anchor.confidence,
    cloudValue: null,
    edgeValue: null,
    note: `端侧在图上读到「${text}」，已定位到原图对应位置，可直接对照。`,
  };
}

function conflictObservation(
  observation: AnchorObservationInput,
  candidate: NumericCandidate,
  neighbor: EdgeOcrToken,
): AnchorObservation {
  const edgeValue = neighbor.text.trim();
  return {
    id: observation.id,
    label: observation.label,
    kind: "conflict",
    matchedText: null,
    bbox: { ...neighbor.bbox },
    confidence: neighbor.confidence,
    cloudValue: candidate.raw,
    edgeValue,
    note: `端侧读数为 ${edgeValue}，与当前记录的 ${candidate.raw} 不一致，请人工核对原图。`,
  };
}

function unanchoredObservation(observation: AnchorObservationInput, note: string): AnchorObservation {
  return {
    id: observation.id,
    label: observation.label,
    kind: "unanchored",
    matchedText: null,
    bbox: null,
    confidence: null,
    cloudValue: null,
    edgeValue: null,
    note,
  };
}

function lowConfidenceNote(token: EdgeOcrToken): string {
  const raw = Number.isFinite(token.confidence) ? Math.min(1, Math.max(0, token.confidence)) : 0;
  const percent = Math.round(raw * 100);
  const threshold = Math.round(MIN_USABLE_CONFIDENCE * 100);
  return `端侧读到「${token.text.trim()}」，但识别置信度仅 ${percent}%，低于 ${threshold}% 的可信阈值，已退回文字摘录。`;
}

function resolveConflictDistance(distance: number | undefined): number {
  if (typeof distance !== "number" || !Number.isFinite(distance) || distance <= 0) {
    return DEFAULT_CONFLICT_DISTANCE;
  }
  return distance;
}

/**
 * 把一条记录的候选值与端侧识别结果做对照。
 *
 * 规则（纯函数、确定性、无副作用，输出顺序与输入一致）：
 * 1. 按候选值顺序找可信锚点（置信度 ≥ 0.5）；锚点邻域内还有"另一个读数"则判 conflict。
 * 2. 没有冲突再判 matched，取锚点的框与置信度。
 * 3. 只有低置信度 token 命中时判 unanchored，并在说明里写清置信度不足。
 * 4. 什么都没命中时判 unanchored，bbox 为 null —— 绝不按数值推测位置。
 */
export function crossCheckObservations(
  observations: AnchorObservationInput[],
  tokens: EdgeOcrToken[],
  options: { conflictDistance?: number } = {},
): AnchorObservation[] {
  const conflictDistance = resolveConflictDistance(options.conflictDistance);
  const allTokens = (tokens ?? []).filter(
    (token): token is EdgeOcrToken =>
      typeof token === "object" && token !== null && typeof (token as EdgeOcrToken).text === "string",
  );
  const usableTokens = allTokens.filter(isUsableToken);
  const weakTokens = allTokens.filter((token) => token.confidence >= 0 && token.confidence < MIN_USABLE_CONFIDENCE && isFiniteBox(token.bbox));

  return (observations ?? []).map((observation) => {
    const candidates = toCandidates(observation.values);
    if (candidates.length === 0) return unanchoredObservation(observation, EMPTY_NOTE);

    for (const candidate of candidates) {
      const anchor = usableTokens.find((token) => tokenMatchesCandidate(token, candidate));
      if (!anchor) continue;
      const neighbor = findConflictNeighbor(anchor, usableTokens, candidate, conflictDistance);
      if (neighbor) return conflictObservation(observation, candidate, neighbor);
    }

    for (const candidate of candidates) {
      const anchor = usableTokens.find((token) => tokenMatchesCandidate(token, candidate));
      if (anchor) return matchedObservation(observation, anchor);
    }

    for (const token of weakTokens) {
      if (candidates.some((candidate) => tokenMatchesCandidate(token, candidate))) {
        return unanchoredObservation(observation, lowConfidenceNote(token));
      }
    }

    return unanchoredObservation(observation, MISSING_NOTE);
  });
}

/** 汇总三类结论的数量，total 恒等于条目数。 */
export function summarizeObservations(
  items: AnchorObservation[],
): { matched: number; conflict: number; unanchored: number; total: number } {
  const list = items ?? [];
  const summary = { matched: 0, conflict: 0, unanchored: 0, total: list.length };
  for (const item of list) {
    if (item.kind === "matched") summary.matched += 1;
    else if (item.kind === "conflict") summary.conflict += 1;
    else summary.unanchored += 1;
  }
  return summary;
}

/** 找出应该高亮的一条：只有真的带识别框才返回，否则返回 null（界面上不加框）。 */
export function findHighlightToken(items: AnchorObservation[], id: string): AnchorObservation | null {
  const found = (items ?? []).find((item) => item.id === id);
  if (!found || !isFiniteBox(found.bbox)) return null;
  return found;
}
