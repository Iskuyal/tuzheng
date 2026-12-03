/**
 * 浏览器原生普通话语音输入（Web Speech API SpeechRecognition / webkitSpeechRecognition）。
 *
 * 零第三方依赖、不发送音频到本仓库服务端；浏览器不支持或未授权麦克风时优雅降级为手动输入。
 */

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  readonly length: number;
  readonly isFinal?: boolean;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

export interface SpeechRecognitionEventLike {
  readonly results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike | undefined;
  };
}

export interface SpeechRecognitionErrorEventLike {
  readonly error?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export type SpeechInputState = "idle" | "listening";

export interface SpeechInputHost {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

export interface SpeechInputController {
  readonly supported: boolean;
  start(): boolean;
  stop(): void;
  dispose(): void;
}

export function getSpeechRecognitionCtor(host: SpeechInputHost = globalThis as SpeechInputHost): SpeechRecognitionCtor | null {
  if (!host) return null;
  if (typeof host.SpeechRecognition === "function") return host.SpeechRecognition;
  if (typeof host.webkitSpeechRecognition === "function") return host.webkitSpeechRecognition;
  return null;
}

export function isSpeechInputSupported(host: SpeechInputHost = globalThis as SpeechInputHost): boolean {
  return getSpeechRecognitionCtor(host) !== null;
}

export function speechErrorMessage(code: string | undefined): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "麦克风权限未开启，请在浏览器权限设置中允许后再试。";
    case "no-speech":
      return "没有听到语音输入，请靠近麦克风重试或改为手动输入。";
    case "audio-capture":
      return "未检测到可用麦克风设备，请改为手动输入。";
    case "network":
      return "浏览器原生语音识别服务暂不可用，请改为手动输入。";
    case "aborted":
      return "";
    default:
      return "语音识别未能完成，请改为手动输入。";
  }
}

export function extractTranscript(event: SpeechRecognitionEventLike): string {
  const parts: string[] = [];
  const total = event.results?.length ?? 0;
  for (let index = 0; index < total; index += 1) {
    const text = event.results[index]?.[0]?.transcript?.trim();
    if (text) parts.push(text);
  }
  return parts.join(" ").trim();
}

export function createSpeechInputController(options: {
  lang?: string;
  host?: SpeechInputHost;
  onTranscript: (text: string) => void;
  onStateChange?: (state: SpeechInputState) => void;
  onError?: (message: string) => void;
}): SpeechInputController {
  const ctor = getSpeechRecognitionCtor(options.host);
  let active: SpeechRecognitionLike | null = null;

  function setState(state: SpeechInputState): void {
    options.onStateChange?.(state);
  }

  function clearActive(): void {
    if (!active) return;
    active.onstart = null;
    active.onend = null;
    active.onresult = null;
    active.onerror = null;
    active = null;
  }

  function start(): boolean {
    if (!ctor) {
      options.onError?.("当前浏览器不支持原生语音识别，请直接输入或粘贴配文。");
      return false;
    }
    if (active) return true;
    try {
      const recognition = new ctor();
      recognition.lang = options.lang ?? "zh-CN";
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => setState("listening");
      recognition.onresult = (event) => {
        const transcript = extractTranscript(event);
        if (transcript) options.onTranscript(transcript);
      };
      recognition.onerror = (event) => {
        const message = speechErrorMessage(event.error);
        if (message) options.onError?.(message);
        clearActive();
        setState("idle");
      };
      recognition.onend = () => {
        clearActive();
        setState("idle");
      };
      active = recognition;
      setState("listening");
      recognition.start();
      return true;
    } catch {
      clearActive();
      setState("idle");
      options.onError?.("无法启动浏览器语音识别，请改为手动输入。");
      return false;
    }
  }

  function stop(): void {
    if (!active) return;
    const current = active;
    clearActive();
    setState("idle");
    try {
      current.stop();
    } catch {
      // 忽略浏览器已自动停止时抛出的异常。
    }
  }

  function dispose(): void {
    if (!active) return;
    const current = active;
    clearActive();
    setState("idle");
    try {
      current.abort();
    } catch {
      // 销毁时静默收尾。
    }
  }

  return {
    supported: ctor !== null,
    start,
    stop,
    dispose,
  };
}
