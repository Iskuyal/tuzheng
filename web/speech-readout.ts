/**
 * 长辈友好的「白话解读」稿与语音播报封装。
 *
 * 两条边界写在代码里，而不是靠调用方记得：
 * 1. 稿子里出现的每个数字都必须能在本次核验的证据里找到出处（所引官方原文的摘录）；
 *    找不到就明说没有数字可念，绝不按常见口径补齐、绝不凭印象报数。
 * 2. 语音只用浏览器原生 speechSynthesis，没有就返回 null：不抛异常、不引第三方脚本，
 *    页面照常可用，只是把话交回给「看文稿」这条路径。
 */
import type {
  ClaimSourceConclusion,
  ClaimSourceStatus,
  SourceInvestigationResult,
} from "../shared/source-audit.js";

/** 白话稿的字数区间：短到能听完，长到把四件事说全。 */
export const SPEECH_MIN_CHARS = 120;
export const SPEECH_MAX_CHARS = 260;

/** 结论的口语说法：先给结论，再补一句为什么。 */
const STATUS_VERDICT: Record<ClaimSourceStatus, string> = {
  "source-match": "与官方一致。",
  "source-mismatch": "有矛盾。",
  "source-pending": "目前不能确定。",
  "inference-unsupported": "目前不能确定。",
  "not-verifiable": "不能核对。",
};

const STATUS_DETAIL: Record<ClaimSourceStatus, string> = {
  "source-match": "官方原文也是这个说法，数字对得上。",
  "source-mismatch": "官方原文的数字和这句话不一样。",
  "source-pending": "有些说法没有写清楚，还缺一项信息才能对上。",
  "inference-unsupported": "这句话是推断，现有资料还推不出来。",
  "not-verifiable": "这句话是看法，不是能核对的数字。",
};

/** 字数不够时按顺序补的过渡句：都是事实性提醒，不夹带结论。 */
const PADDING_SENTENCES = [
  "如果你只想记一句话，就记住上面的核查结果。",
  "需要更细的依据，可以回到页面上逐条展开对照原文。",
  "看不懂的词，页面上都有对应的解释。",
  "页面上的每个数字都标了出处，可以自己再核一遍。",
  "这份解读只把核对到的事实说清楚，不替你下别的结论。",
];

/** 按「念得出来的字」计数：空白不算，标点算。 */
export function countSpokenChars(text: string): number {
  return Array.from(String(text ?? "").replace(/\s+/g, "")).length;
}

function clipped(text: string, limit: number): string {
  const chars = Array.from(String(text ?? "").trim());
  if (chars.length <= limit) return chars.join("");
  return chars.slice(0, limit).join("") + "…";
}

/** 挑最该说明的一条：先看不一致，再看待核对，最后退回第一条。 */
function pickPrimary(conclusions: readonly ClaimSourceConclusion[]): ClaimSourceConclusion | null {
  if (!conclusions.length) return null;
  const order: ClaimSourceStatus[] = [
    "source-mismatch",
    "source-pending",
    "inference-unsupported",
    "source-match",
    "not-verifiable",
  ];
  for (const status of order) {
    const found = conclusions.find((entry) => entry.status === status);
    if (found) return found;
  }
  return conclusions[0] ?? null;
}

interface OfficialLine {
  /** 原文摘录（逐字来自资料库文档，不做改写）。 */
  excerpt: string;
  /** 原文出自哪份发布，供听者回页面对照。 */
  publisher: string;
  /** 数值单位；只在资料里写明时才有值。 */
  unit: string;
}

/**
 * 官方原文只从 result.acceptedCitations 里取：
 * 没有有效引用、引用只用来解释术语、或命中的文档里找不到这条数值，都返回 null。
 */
function officialLine(
  result: SourceInvestigationResult,
  conclusion: ClaimSourceConclusion | null,
): OfficialLine | null {
  if (!conclusion) return null;
  for (const sourceId of conclusion.citedSourceIds ?? []) {
    const citation = (result.acceptedCitations ?? []).find((entry) => entry.sourceId === sourceId);
    if (!citation || citation.role !== "value-basis") continue;
    const document = (result.hits ?? []).find((hit) => hit.document.id === sourceId)?.document;
    if (!document) continue;
    const measures = document.measures ?? [];
    const exact = measures.find((entry) => entry.value === conclusion.officialValue);
    const fallback = measures.find((entry) => typeof entry.excerpt === "string" && entry.excerpt.length > 0);
    const measure = exact ?? fallback;
    if (measure && measure.excerpt) {
      return {
        excerpt: clipped(measure.excerpt, 56),
        publisher: document.publisher ?? "所引公开资料",
        unit: typeof measure.unit === "string" ? measure.unit : "",
      };
    }
    if (document.excerpt) {
      return {
        excerpt: clipped(document.excerpt, 56),
        publisher: document.publisher ?? "所引公开资料",
        unit: "",
      };
    }
  }
  return null;
}

/** 引用存在、但没有一条能当数值依据时，把这件事说明白，而不是保持沉默。 */
function hasTermOnlyCitation(
  result: SourceInvestigationResult,
  conclusion: ClaimSourceConclusion | null,
): boolean {
  if (!conclusion) return false;
  return (conclusion.citedSourceIds ?? []).some((sourceId) => {
    const citation = (result.acceptedCitations ?? []).find((entry) => entry.sourceId === sourceId);
    return Boolean(citation) && citation!.role !== "value-basis";
  });
}

/** 先把话说全，再按字数裁剪；裁剪只删补充句，不动结论与出处。 */
function fitToRange(parts: string[]): string {
  let kept = parts.filter((part) => Boolean(part && part.trim()));
  while (countSpokenChars(kept.join("")) > SPEECH_MAX_CHARS && kept.length > 4) {
    kept = kept.filter((_, index) => index !== kept.length - 2);
  }
  let text = kept.join("");
  if (countSpokenChars(text) > SPEECH_MAX_CHARS) {
    const sentences = text.split("。").filter((sentence) => sentence.length > 0);
    let output = "";
    for (const sentence of sentences) {
      if (countSpokenChars(output + sentence + "。") > SPEECH_MAX_CHARS - 1) break;
      output = output + sentence + "。";
    }
    text = output || clipped(text, SPEECH_MAX_CHARS - 1);
  }
  for (const sentence of PADDING_SENTENCES) {
    if (countSpokenChars(text) >= SPEECH_MIN_CHARS) break;
    if (text.includes(sentence)) continue;
    text = text + sentence;
  }
  return text;
}

/**
 * 生成普通话白话稿，四段顺序固定：核查哪句话 -> 结果 -> 官方原文数字 -> 边界与待核对项。
 * 空结果也返回一段可朗读的说明，不抛异常。
 */
export function buildPlainLanguageScript(
  result: SourceInvestigationResult | null | undefined,
  caption: string,
): string {
  const spokenCaption = clipped(caption ?? "", 40);
  if (!result) {
    return fitToRange([
      spokenCaption
        ? "这次核对的是你写的这句话：「" + spokenCaption + "」。"
        : "这次还没有可以朗读的核验结果。",
      "目前不能确定：还没有拿到本次核验的结论。",
      "请先运行一次来源核验，再回来听这份白话解读。",
      "这份解读只说明说法和所引公开来源的关系，不能证明整张图或原始数据是真的。",
    ]);
  }

  const parts: string[] = [];
  parts.push(
    spokenCaption
      ? "这次核对的是你写的这句话：「" + spokenCaption + "」。"
      : "这次核对的是图上的说法。",
  );

  const conclusions = result.conclusions ?? [];
  const primary = pickPrimary(conclusions);
  if (primary) {
    parts.push("核查结果是：" + (STATUS_VERDICT[primary.status] ?? "目前不能确定。"));
    parts.push(STATUS_DETAIL[primary.status] ?? "有些说法还没有对完。");
  } else if (result.clarification) {
    parts.push("核查结果是：目前不能确定。");
    parts.push("需要你先补充一项信息，才能继续对上原文。");
  } else {
    parts.push("核查结果是：目前不能确定。");
    parts.push("这次没有形成可用的结论，原因写在页面的停止原因里。");
  }

  const official = officialLine(result, primary);
  if (official) {
    // 只有拿到原文证据时才念数字：先念这句话自己写的，再念原文里那一句。
    if (primary && typeof primary.claimValue === "number") {
      parts.push("这句话写的是 " + primary.claimValue + official.unit + "。");
    }
    parts.push("官方原文写的是：「" + official.excerpt + "」。");
    parts.push("这段原文来自" + official.publisher + "。");
  } else if (hasTermOnlyCitation(result, primary)) {
    parts.push("这次引用的资料只用来解释词语，不作为数字依据，所以我不念任何数字。");
  } else {
    parts.push("这次没有可以引用的官方原文，所以我不念任何数字。");
  }

  const unresolved = (primary?.unresolved ?? []).filter((item) => Boolean(item && item.trim()));
  const globalUnresolved = (result.unresolvedItems ?? []).filter((item) => Boolean(item && item.trim()));
  if (unresolved.length || globalUnresolved.length) {
    const list = unresolved.length ? unresolved : globalUnresolved;
    parts.push("还有 " + list.length + " 项待核对：" + clipped(list[0], 34) + "。");
  }
  if (result.noApplicableSourceReason) {
    parts.push("没有适用来源的原因：" + clipped(result.noApplicableSourceReason, 34) + "。");
  }
  parts.push("这条结论只说明它和所引公开资料的关系，不能证明整张图或数据来源都是真的。");
  return fitToRange(parts);
}

/** 浏览器语音接口的最小形状：只声明用到的成员，避免把 DOM 类型带进纯逻辑测试。 */
interface SpeechSynthesisLike {
  speak(utterance: unknown): void;
  cancel(): void;
  pause(): void;
  resume(): void;
  readonly speaking: boolean;
  readonly paused: boolean;
}

interface UtteranceLike {
  lang: string;
  rate: number;
  pitch: number;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  onstart: (() => void) | null;
}

interface UtteranceCtor {
  new (text: string): UtteranceLike;
}

interface SpeechScope {
  speechSynthesis?: SpeechSynthesisLike;
  SpeechSynthesisUtterance?: UtteranceCtor;
}

function speechScope(): SpeechScope {
  return globalThis as unknown as SpeechScope;
}

/** 有可用的语音合成器才返回实例；否则 null（调用方据此降级，不报错）。 */
export function resolveSpeechSynthesis(): SpeechSynthesisLike | null {
  const synthesis = speechScope().speechSynthesis;
  if (!synthesis || typeof synthesis.speak !== "function" || typeof synthesis.cancel !== "function") return null;
  return synthesis;
}

/** 环境是否支持朗读：缺 speechSynthesis 或构造函数都算不支持。 */
export function isSupported(): boolean {
  return resolveSpeechSynthesis() !== null && typeof speechScope().SpeechSynthesisUtterance === "function";
}

export type SpeechReadoutStatus = "idle" | "speaking" | "paused";

export interface SpeechReadoutController {
  readonly status: SpeechReadoutStatus;
  /** 开始朗读；返回 false 表示当前环境念不了（调用方据此提示看文稿）。 */
  play(text: string): boolean;
  pause(): void;
  resume(): void;
  stop(): void;
  subscribe(listener: (status: SpeechReadoutStatus) => void): () => void;
}

export interface SpeechReadoutOptions {
  lang?: string;
  /** 略慢于默认语速，长辈更容易跟上。 */
  rate?: number;
}

/**
 * 朗读控制器：只在浏览器里实例化。所有异常都收在内部，
 * 页面只需要读 status，不需要 try/catch。
 */
export function createSpeechReadout(options: SpeechReadoutOptions = {}): SpeechReadoutController | null {
  const synthesis = resolveSpeechSynthesis();
  const Utterance = speechScope().SpeechSynthesisUtterance;
  if (!synthesis || typeof Utterance !== "function") return null;

  const lang = options.lang ?? "zh-CN";
  const rate = typeof options.rate === "number" ? options.rate : 0.95;
  const listeners = new Set<(status: SpeechReadoutStatus) => void>();
  let status: SpeechReadoutStatus = "idle";

  function emit(next: SpeechReadoutStatus): void {
    status = next;
    for (const listener of listeners) {
      try {
        listener(next);
      } catch {
        // 单个订阅者出错不影响朗读状态。
      }
    }
  }

  return {
    get status() {
      return status;
    },
    play(text: string): boolean {
      try {
        synthesis.cancel();
        const utterance = new Utterance(text);
        utterance.lang = lang;
        utterance.rate = rate;
        utterance.pitch = 1;
        utterance.onstart = () => emit("speaking");
        utterance.onend = () => emit("idle");
        utterance.onerror = () => emit("idle");
        synthesis.speak(utterance);
        emit("speaking");
        return true;
      } catch {
        emit("idle");
        return false;
      }
    },
    pause(): void {
      try {
        synthesis.pause();
        emit("paused");
      } catch {
        emit(status);
      }
    },
    resume(): void {
      try {
        synthesis.resume();
        emit("speaking");
      } catch {
        emit(status);
      }
    },
    stop(): void {
      try {
        synthesis.cancel();
      } catch {
        // 取消失败也把状态收回空闲，避免按钮卡在「暂停」。
      }
      emit("idle");
    },
    subscribe(listener: (next: SpeechReadoutStatus) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
