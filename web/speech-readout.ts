import type { SourceInvestigationResult } from "../shared/source-audit.js";
import { CLAIM_STATUS_LABELS } from "../shared/source-audit.js";

/**
 * 白话播报稿与浏览器语音合成封装。
 *
 * 刻意不引用 DOM 全局类型：server tsconfig 不含 DOM 库，而 tests 会直接导入这个模块。
 * 真正用到的那几个 Web Speech API 成员在这里按最小结构声明，
 * 浏览器里的原生实现天然满足它们。
 */

/** 一条播报的纯文本稿：120—260 字，只用结构化结论里已有的数字，不补任何外部数值。 */
export interface ReadoutScript {
  /** 完整广播稿，供语音合成直接朗读。 */
  text: string;
  /** 稿件实际引用到的资料 ID：用于界面标注“这条播报引用的是哪份证据”。 */
  sourceIds: string[];
  /** 结束时的口径提示；无边界时为空数组。 */
  boundaries: string[];
}

/** `SpeechSynthesisUtterance` 里真正用到的字段。 */
export interface UtteranceLike {
  lang: string;
  rate: number;
  pitch: number;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

/** `window.speechSynthesis` 里真正用到的方法。 */
export interface SynthesisLike {
  speak(utterance: UtteranceLike): void;
  cancel(): void;
  pause(): void;
  resume(): void;
}

/** 承载语音合成的最小宿主；浏览器里传 `window`，测试里可注入替身。 */
export interface SpeechHostLike {
  speechSynthesis?: SynthesisLike;
  SpeechSynthesisUtterance?: new (text: string) => UtteranceLike;
}

function browserHost(): SpeechHostLike | null {
  const host = (globalThis as unknown as { window?: SpeechHostLike }).window;
  return host ?? null;
}

function trimSentence(value: string, maxLength: number): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

/**
 * 把核验结果翻成普通读者能听懂的一段话，依次说明：
 * 1) 核验了哪句话；2) 结论是什么；3) 依据里的官方数字是多少；4) 还有哪些待核对项。
 * 只读 `conclusions` / `acceptedCitations` / `unresolvedItems`，不推测、不补数。
 */
export function buildPlainLanguageScript(
  result: SourceInvestigationResult,
  caption: string,
): ReadoutScript {
  const claimText = trimSentence(caption || result.claims[0]?.claimText || "这句话", 60);
  const parts: string[] = [`您核对的这句话是：${claimText}。`];
  const boundaries: string[] = [];
  const sourceIds: string[] = [];

  const conclusions = result.conclusions ?? [];
  if (conclusions.length === 0) {
    parts.push("这次核验没有形成可用的逐条结论，请不要据此判断对错。");
    if (result.noApplicableSourceReason) boundaries.push(result.noApplicableSourceReason);
  } else {
    for (const conclusion of conclusions.slice(0, 3)) {
      const label = CLAIM_STATUS_LABELS[conclusion.status] ?? conclusion.status;
      parts.push(`对于「${trimSentence(conclusion.claimText, 40)}」，结论是${label}。`);
      if (conclusion.officialValue !== null && conclusion.officialValue !== undefined) {
        const unit = conclusion.reasons[0]?.match(/%|‰|个百分点/)?.[0] ?? "";
        parts.push(`依据里的官方数字是 ${conclusion.officialValue}${unit}。`);
      }
      for (const id of conclusion.citedSourceIds ?? []) {
        if (!sourceIds.includes(id)) sourceIds.push(id);
      }
    }
  }

  if (result.clarification) {
    parts.push(`还有一处需要您补充：${trimSentence(result.clarification.question, 50)}`);
  }
  for (const item of (result.unresolvedItems ?? []).slice(0, 2)) boundaries.push(trimSentence(item, 60));
  if (boundaries.length > 0) parts.push(`另外还有 ${boundaries.length} 处需要进一步核对，页面上已逐条列出。`);
  parts.push("以上只核对了这句话与本次收录的来源，没有确认整张图的真实性。");

  return { text: parts.join(""), sourceIds, boundaries };
}

/** 浏览器语音合成是否可用；无头环境与部分隐私模式下为 false，调用方据此降级为文稿。 */
export function speechSynthesisAvailable(host: SpeechHostLike | null = browserHost()): boolean {
  return Boolean(host?.speechSynthesis && typeof host.SpeechSynthesisUtterance === "function");
}

export interface SpeechHandle {
  stop(): void;
  pause(): void;
  resume(): void;
}

/**
 * 用浏览器原生语音合成朗读普通话；语速放慢一档照顾长辈读者。
 * 回调只在真正发声时触发，失败时交给调用方降级，不抛错。
 */
export function speakScript(
  text: string,
  hooks: { onEnd?: () => void; onError?: () => void } = {},
  host: SpeechHostLike | null = browserHost(),
): SpeechHandle | null {
  if (!host?.speechSynthesis || typeof host.SpeechSynthesisUtterance !== "function") return null;
  const synthesis = host.speechSynthesis;
  synthesis.cancel();
  const utterance = new host.SpeechSynthesisUtterance(text);
  utterance.lang = "zh-CN";
  utterance.rate = 0.9;
  utterance.pitch = 1;
  utterance.onend = () => hooks.onEnd?.();
  utterance.onerror = () => hooks.onError?.();
  synthesis.speak(utterance);
  return {
    stop: () => synthesis.cancel(),
    pause: () => synthesis.pause(),
    resume: () => synthesis.resume(),
  };
}
