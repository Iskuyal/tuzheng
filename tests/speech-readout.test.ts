import { describe, expect, it } from "vitest";
import { buildPlainLanguageScript, speechSynthesisAvailable, speakScript } from "../web/speech-readout.js";
import {
  extractPastedImage,
  installClipboardPaste,
  PASTE_MAX_BYTES,
  type PasteEventLike,
  type PasteTargetLike,
} from "../web/clipboard-paste.js";
import { SOURCE_REPLAY } from "../server/source-replay.js";
import type { SourceInvestigationResult } from "../shared/source-audit.js";

describe("白话朗读稿", () => {
  it("按归档结果生成非空广播稿，并且只引用已采纳来源", () => {
    const result: SourceInvestigationResult = SOURCE_REPLAY.result;
    const script = buildPlainLanguageScript(result, SOURCE_REPLAY.caption);
    expect(script.text.length).toBeGreaterThan(40);
    expect(script.text).toContain(SOURCE_REPLAY.caption);
    const acceptedIds = new Set(result.acceptedCitations.map((citation) => citation.sourceId));
    for (const id of script.sourceIds) expect(acceptedIds.has(id)).toBe(true);
  });

  it("逐条说明结论状态，不臆造缺失的官方数值", () => {
    const result: SourceInvestigationResult = {
      ...SOURCE_REPLAY.result,
      conclusions: [
        {
          ...SOURCE_REPLAY.result.conclusions[0],
          status: "source-mismatch",
          officialValue: 0.2,
          citedSourceIds: ["stats-cpi-2025-12"],
        },
        {
          ...SOURCE_REPLAY.result.conclusions[1],
          status: "source-pending",
          officialValue: null,
        },
      ],
    };
    const script = buildPlainLanguageScript(result, "比上月上涨 0.8%");
    expect(script.text).toContain("与来源不一致");
    expect(script.text).toContain("来源待核对");
    expect(script.text).toContain("0.2");
    // 待核对那条没有官方值，稿子里不能凭空出现第二个数字表述。
    expect(script.text.match(/官方数字是/g)?.length ?? 0).toBe(1);
  });

  it("没有结论时明确说明不据此判断，不复述假的结论", () => {
    const result: SourceInvestigationResult = {
      ...SOURCE_REPLAY.result,
      conclusions: [],
      noApplicableSourceReason: "资料库里没有与这条主张口径一致的材料。",
    };
    const script = buildPlainLanguageScript(result, "图上写着上涨");
    expect(script.text).toContain("没有形成可用的逐条结论");
    expect(script.boundaries).toContain("资料库里没有与这条主张口径一致的材料。");
  });

  it("无头环境下语音合成不可用，speakScript 返回 null 而不抛错", () => {
    expect(speechSynthesisAvailable()).toBe(false);
    expect(speakScript("测试")).toBeNull();
  });
});

function clipboardEvent(items: Array<{ kind: string; type: string; file?: File }>): PasteEventLike {
  const clipboardData = {
    items: items.map((item) => ({
      kind: item.kind,
      type: item.type,
      getAsFile: () => item.file ?? null,
    })),
  };
  return { clipboardData, preventDefault: () => {} };
}

describe("Ctrl+V 贴图", () => {
  it("剪贴板带 PNG 时返回文件", () => {
    const file = new File([Buffer.from([137, 80, 78, 71])], "paste.png", { type: "image/png" });
    const outcome = extractPastedImage(clipboardEvent([{ kind: "file", type: "image/png", file }]));
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.file.name).toBe("paste.png");
  });

  it("纯文本粘贴一律放行，绝不拦截", () => {
    const outcome = extractPastedImage(clipboardEvent([{ kind: "string", type: "text/plain" }]));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.reason).toBe("no-image");
  });

  it("超过 5 MB 的剪贴板图片被拒绝并给出提示", () => {
    const huge = new File([Buffer.alloc(PASTE_MAX_BYTES + 1)], "big.png", { type: "image/png" });
    const outcome = extractPastedImage(clipboardEvent([{ kind: "file", type: "image/png", file: huge }]));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.reason).toBe("too-large");
      expect(outcome.message).toContain("5 MB");
    }
  });

  it("安装后在捕获阶段取到图片并卸载监听", () => {
    const listeners: Array<(event: Event) => void> = [];
    const doc: PasteTargetLike = {
      addEventListener: (_name, handler) => { listeners.push(handler); },
      removeEventListener: () => {},
    };
    const received: string[] = [];
    const uninstall = installClipboardPaste(doc, (file) => received.push(file.name));
    expect(listeners).toHaveLength(1);
    const file = new File([Buffer.from([137, 80, 78, 71])], "shot.png", { type: "image/png" });
    listeners[0](clipboardEvent([{ kind: "file", type: "image/png", file }]) as unknown as Event);
    expect(received).toEqual(["shot.png"]);
    uninstall();
  });
});
