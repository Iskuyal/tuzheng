/**
 * 核验摘要卡的防篡改指纹验真。
 *
 * 分享摘要由 `buildShareSummary` 确定性生成，末尾带一行
 * `摘要指纹：<16 位十六进制>`（FNV-1a 64）。这里做的是接收方视角的事：
 * 拿到一段转发来的摘要，重算正文指纹，和它自己声称的那个比对。
 *
 * 三条边界（改文案时不要破坏）：
 * 1. 指纹只证明「这段正文没被改过」，不证明内容正确，也不证明发布者身份；
 * 2. 比对的正文是「指纹行之前的全部文字」，换行归一化只在计算前做，展示仍用原文；
 * 3. 认不出指纹行时状态是 `missing-fingerprint`，不猜、不硬凑一个「已验真」。
 */
import {
  SHARE_BOUNDARY,
  SHARE_TITLE,
  buildShareSummary,
  shareSummaryFingerprint,
} from "./source-share.js";
import { SOURCE_LIBRARY } from "../shared/source-library.js";
import type { ClaimSourceConclusion, SourceHit, SourceInvestigationResult } from "../shared/source-audit.js";

/** 摘要里指纹行的固定前缀。 */
export const FINGERPRINT_LABEL = "摘要指纹：";

/** 指纹行之后的固定免责句（`buildShareSummary` 里写死的那一句）。 */
export const FINGERPRINT_CAVEAT = "（指纹用于比对摘要正文，不证明内容正确或发布者身份。）";

export type ShareVerifyStatus = "valid" | "tampered" | "missing-fingerprint";

export interface ShareVerifyResult {
  status: ShareVerifyStatus;
  /** 摘要自己声称的指纹；没检测到指纹行时为 null。 */
  claimedFingerprint: string | null;
  /** 用正文重算出来的指纹。正文为空时也要算，所以恒有值。 */
  actualFingerprint: string;
  /** 被拿去重算的正文（指纹行之前、已做换行归一化）。 */
  body: string;
  /** 一句中文解释：说清这次验真说明了什么、没说明什么。 */
  message: string;
  /** 正文里是否带标准边界声明（`SHARE_BOUNDARY`）。 */
  hasBoundaryNotice: boolean;
  /** 正文里是否带摘要标题（`SHARE_TITLE`）。 */
  hasTitle: boolean;
}

/** 换行归一化：`\r\n` 与 `\r` 一律当 `\n`，其余字符不动。 */
export function normalizeShareText(rawText: string): string {
  return rawText.replace(/\r\n?/g, "\n");
}

/** 正文里是否有那句标准边界声明；换行与空白差异不影响判断。 */
function hasBoundary(text: string): boolean {
  const compact = text.replace(/\s+/g, "");
  return compact.includes(SHARE_BOUNDARY.replace(/\s+/g, ""));
}

/**
 * 验真一段分享摘要。
 * 状态只有三种：指纹一致、指纹不一致（正文已被改过）、认不出指纹行。
 */
export function verifyShareSummary(rawText: string): ShareVerifyResult {
  const normalized = normalizeShareText(rawText);
  // 指纹行可能在末尾，也可能被粘贴工具截断在中间：只要有一行匹配就按它切分。
  const lines = normalized.split("\n");
  let fingerprintLineIndex = -1;
  let claimedFingerprint: string | null = null;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const matched = lines[index].match(/^\s*摘要指纹：\s*([0-9a-f]{16})\s*$/);
    if (!matched) continue;
    fingerprintLineIndex = index;
    claimedFingerprint = matched[1];
    break;
  }

  const body = (fingerprintLineIndex >= 0 ? lines.slice(0, fingerprintLineIndex) : lines)
    .join("\n")
    // 只削掉尾部为排版留下的空行：正文内部的空行是内容的一部分。
    .replace(/\n+$/, "");
  const actualFingerprint = shareSummaryFingerprint(body);
  const common = {
    claimedFingerprint,
    actualFingerprint,
    body,
    hasBoundaryNotice: hasBoundary(body),
    hasTitle: body.replace(/\s+/g, "").includes(SHARE_TITLE.replace(/\s+/g, "")),
  };

  if (claimedFingerprint === null) {
    return {
      ...common,
      status: "missing-fingerprint",
      message: `未检测到「${FINGERPRINT_LABEL}<16 位十六进制>」这一行，无法验真：这段文字可能不是图证生成的摘要，也可能指纹行在转发时被删掉了。下面给出正文的实算指纹，可以拿它和原摘要逐字对照。`,
    };
  }

  if (claimedFingerprint === actualFingerprint) {
    return {
      ...common,
      status: "valid",
      message: "指纹一致：这段摘要的正文与生成时逐字相同，没有被改过。指纹只证明正文完整，不证明结论正确，也不证明转发者身份。",
    };
  }

  return {
    ...common,
    status: "tampered",
    message: "指纹不一致：正文被改动过（哪怕只改了一个数字），声称的指纹与按当前正文实算的结果对不上。请以原始核验结果为准。",
  };
}

/**
 * 演示用的合法摘要：用真实的确定性样例调 `buildShareSummary`，不手写假数据。
 * 样例里的两个数值（环比 0.2%、同比 0.8%）都来自固定资料库。
 */
export function createSampleShareSummary(): string {
  const document = SOURCE_LIBRARY.find((entry) => entry.id === "stats-cpi-2025-12");
  const mom = document?.measures.find((measure) => measure.basis === "month-on-month");
  const yoy = document?.measures.find((measure) => measure.basis === "year-on-year");
  if (!document || !mom || !yoy) throw new Error("固定资料库里找不到 2025 年 12 月 CPI 发布，无法生成演示摘要。");

  const hit: SourceHit = {
    document,
    score: 7.25,
    matchReasons: ["指标与资料口径匹配", "资料适用月份为 2025-12", "范围与资料一致（全国）"],
    applicability: {
      applicableForValue: true,
      applicableForTerm: false,
      mismatchFields: [],
      missingFields: [],
    },
  };

  const conclusion: ClaimSourceConclusion = {
    claimText: `2025 年 12 月 CPI 环比上涨 ${mom.value}%`,
    claimKind: "direct",
    fromImage: false,
    status: "source-match",
    summary: `与所引国家统计局发布《${document.title}》（${document.publishedAt}）记载的环比 ${mom.value}% 一致。`,
    basisLabel: "环比",
    claimValue: mom.value,
    officialValue: mom.value,
    difference: 0,
    citedSourceIds: [document.id],
    reasons: [`依据原句：${mom.excerpt}`],
    unresolved: [],
    parts: [],
    origin: {
      fromImage: false,
      originText: "2025 年 12 月 CPI 环比上涨 0.2%。",
      traceable: true,
      coverage: 1,
      matchedRun: "2025 年 12 月 CPI 环比上涨 0.2%",
      note: null,
    },
    periodNote: null,
    supplement: null,
  };

  const result: SourceInvestigationResult = {
    model: "确定性样例（0 次模型调用）",
    latencyMs: 0,
    rounds: 0,
    stopReason: "演示样例：结论由固定资料库与程序核对生成，没有调用模型。",
    trace: [],
    claims: [],
    conclusions: [conclusion],
    citations: [{ sourceId: document.id, role: "value-basis", note: null }],
    acceptedCitations: [{ sourceId: document.id, role: "value-basis", note: null }],
    citationsRejected: [],
    hits: [hit],
    excludedSources: [],
    unresolvedItems: [],
    noApplicableSourceReason: null,
    clarification: null,
    toolCallsUsed: 0,
    usage: null,
    omittedClaims: [],
    captionCoverage: 1,
    captionCoverageNote: null,
    supplement: null,
    conclusionChanges: null,
    captionSuggestion: null,
    investigationId: null,
    inputFingerprint: null,
  };

  return buildShareSummary({ result, caption: "2025 年 12 月 CPI 环比上涨 0.2%。" });
}

/**
 * 模拟篡改：把摘要正文里的第一个百分比数字做最小改动（0.2% → 0.3%，整数如 5% → 6%）。
 * 只改指纹行之前的正文数字、不动指纹行，所以验真必然变成「已被篡改」。
 */
export function tamperShareSummary(rawText: string): string {
  const normalized = normalizeShareText(rawText);
  const markerMatch = normalized.match(/(?:^|\n)摘要指纹：/);
  const bodyEnd = markerMatch && markerMatch.index !== undefined ? markerMatch.index : normalized.length;
  const head = normalized.slice(0, bodyEnd);
  const tail = normalized.slice(bodyEnd);

  const decimalTarget = head.match(/(\d+)\.(\d+)(?=\s*%)/);
  if (decimalTarget && decimalTarget.index !== undefined) {
    const fraction = decimalTarget[2];
    // 最小改动：末位 +1，9 回绕到 0；小数位数不变，肉眼几乎看不出来。
    const changed = `${fraction.slice(0, -1)}${(Number(fraction.slice(-1)) + 1) % 10}`;
    const replacement = `${decimalTarget[1]}.${changed}`;
    return `${head.slice(0, decimalTarget.index)}${replacement}${head.slice(decimalTarget.index + decimalTarget[0].length)}${tail}`;
  }

  const intTarget = head.match(/(\d+)(?=\s*%)/);
  if (!intTarget || intTarget.index === undefined) return normalized;
  const replacement = String(Number(intTarget[1]) + 1);
  return `${head.slice(0, intTarget.index)}${replacement}${head.slice(intTarget.index + intTarget[0].length)}${tail}`;
}

/** 页面展示用的状态文案。 */
export const SHARE_VERIFY_LABELS: Record<ShareVerifyStatus, string> = {
  valid: "一致 · 未被改动",
  tampered: "已篡改 · 指纹不匹配",
  "missing-fingerprint": "缺少指纹 · 无法验真",
};
