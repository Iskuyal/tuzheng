import { describe, expect, it, vi } from "vitest";
import {
  createSpeechInputController,
  extractTranscript,
  isSpeechInputSupported,
  speechErrorMessage,
  type SpeechRecognitionErrorEventLike,
  type SpeechRecognitionEventLike,
  type SpeechRecognitionLike,
} from "../web/speech-input.js";

class FakeRecognition implements SpeechRecognitionLike {
  static instances: FakeRecognition[] = [];
  lang = "";
  continuous = true;
  interimResults = true;
  maxAlternatives = 0;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null = null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null = null;
  started = false;
  stopped = false;
  aborted = false;

  constructor() {
    FakeRecognition.instances.push(this);
  }

  start(): void {
    this.started = true;
    this.onstart?.();
  }

  stop(): void {
    this.stopped = true;
    this.onend?.();
  }

  abort(): void {
    this.aborted = true;
  }
}

describe("浏览器原生普通话语音输入", () => {
  it("无 SpeechRecognition 时如实返回不支持并在启动时提示降级", () => {
    expect(isSpeechInputSupported({})).toBe(false);
    const onError = vi.fn();
    const controller = createSpeechInputController({
      host: {},
      onTranscript: vi.fn(),
      onError,
    });
    expect(controller.supported).toBe(false);
    expect(controller.start()).toBe(false);
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("不支持"));
  });

  it("支持 webkitSpeechRecognition 时按 zh-CN 启动、回传识别文字并回到 idle", () => {
    FakeRecognition.instances = [];
    const onTranscript = vi.fn();
    const states: string[] = [];
    const controller = createSpeechInputController({
      host: { webkitSpeechRecognition: FakeRecognition },
      onTranscript,
      onStateChange: (state) => states.push(state),
    });

    expect(controller.supported).toBe(true);
    expect(controller.start()).toBe(true);
    const instance = FakeRecognition.instances[0];
    expect(instance.lang).toBe("zh-CN");
    expect(instance.continuous).toBe(false);
    expect(instance.interimResults).toBe(false);

    instance.onresult?.({
      results: {
        length: 1,
        0: { length: 1, 0: { transcript: "  比上月上涨 0.8%  " } },
      },
    });
    expect(onTranscript).toHaveBeenCalledWith("比上月上涨 0.8%");

    instance.onend?.();
    expect(states[states.length - 1]).toBe("idle");
  });

  it("权限被拒或无语音时给出清晰中文提示并清理状态", () => {
    FakeRecognition.instances = [];
    const onError = vi.fn();
    const states: string[] = [];
    const controller = createSpeechInputController({
      host: { SpeechRecognition: FakeRecognition },
      onTranscript: vi.fn(),
      onStateChange: (state) => states.push(state),
      onError,
    });

    controller.start();
    FakeRecognition.instances[0].onerror?.({ error: "not-allowed" });
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("麦克风权限"));
    expect(states[states.length - 1]).toBe("idle");

    expect(speechErrorMessage("no-speech")).toContain("没有听到");
    expect(speechErrorMessage("audio-capture")).toContain("麦克风设备");
    expect(speechErrorMessage("network")).toContain("手动输入");
    expect(speechErrorMessage("aborted")).toBe("");
  });

  it("stop 与 dispose 安全结束在途识别，extractTranscript 合并多段结果", () => {
    FakeRecognition.instances = [];
    const controller = createSpeechInputController({
      host: { SpeechRecognition: FakeRecognition },
      onTranscript: vi.fn(),
    });
    controller.start();
    controller.stop();
    expect(FakeRecognition.instances[0].stopped).toBe(true);

    controller.start();
    controller.dispose();
    expect(FakeRecognition.instances[1].aborted).toBe(true);

    expect(extractTranscript({
      results: {
        length: 2,
        0: { length: 1, 0: { transcript: "2025年12月" } },
        1: { length: 1, 0: { transcript: "CPI环比上涨0.8%" } },
      },
    })).toBe("2025年12月 CPI环比上涨0.8%");
  });
});
