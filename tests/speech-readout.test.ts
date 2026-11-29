import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  ClaimSourceConclusion,
  ClaimSourceStatus,
  ModelCitation,
  SourceInvestigationResult,
} from "../shared/source-audit.js";
import type { SourceDocument } from "../shared/source-library.js";
import {
  buildPlainLanguageScript,
  countSpokenChars,
  createSpeechReadout,
  isSupported,
  SPEECH_MAX_CHARS,
  SPEECH_MIN_CHARS,
} from "../web/speech-readout.js";

const CPI_DOCUMENT: SourceDocument = {
  id: "stats-cpi-2025-12",
  kind: "data-release",
  title: "2025年12月份居民消费价格同比上涨0.8%",
  publisher: "国家统计局",
  url: "https://www.stats.gov.cn/sj/zxfb/202601/t20260109_1962273.html",
  publishedAt: "2026-01-09",
  basis: { metric: "全国居民消费价格", period: "2025-12", scope: "全国" },
  aliases: [],
  excerpt: "2025年12月份，全国居民消费价格同比上涨0.8%。12月份，全国居民消费价格环比上涨0.2%。",
  measures: [
    {
      basis: "year-on-year",
      value: 0.8,
      unit: "%",
      excerpt: "2025年12月份，全国居民消费价格同比上涨0.8%。",
    },
    {
      basis: "month-on-month",
      value: 0.2,
      unit: "%",
      excerpt: "12月份，全国居民消费价格环比上涨0.2%。",
    },
  ],
  fingerprint: "cpi-2025-12",
};

function conclusion(status: ClaimSourceStatus, overrides: Partial<ClaimSourceConclusion> = {}): ClaimSourceConclusion {
  return {
    claimText: "比上月上涨0.8%",
    claimKind: "direct",
    fromImage: false,
    status,
    summary: "按月份与比较方式对齐后的结论说明。",
    basisLabel: "环比",
    claimValue: 0.8,
    officialValue: status === "source-mismatch" ? 0.2 : 0.8,
    difference: status === "source-mismatch" ? -0.6 : 0,
    citedSourceIds: ["stats-cpi-2025-12"],
    reasons: ["按月份与比较方式对齐后比较数值。"],
    unresolved: [],
    parts: [],
    origin: {
      fromImage: false,
      originText: "比上月上涨0.8%",
      traceable: true,
      coverage: 1,
      matchedRun: "比上月上涨0.8%",
      note: null,
    },
    periodNote: null,
    supplement: null,
    ...overrides,
  };
}

const CITATION: ModelCitation = {
  sourceId: "stats-cpi-2025-12",
  role: "value-basis",
  note: "环比数值",
};

function result(overrides: Partial<SourceInvestigationResult> = {}): SourceInvestigationResult {
  return {
    model: "test-model",
    latencyMs: 1234,
    rounds: 2,
    stopReason: "完成核验。",
    trace: [],
    claims: [],
    conclusions: [conclusion("source-match")],
    citations: [CITATION],
    acceptedCitations: [CITATION],
    citationsRejected: [],
    hits: [{ document: CPI_DOCUMENT, score: 0.9, matchReasons: ["数值匹配"], applicability: {
      applicableForValue: true,
      applicableForTerm: true,
      mismatchFields: [],
      missingFields: [],
    } }],
    excludedSources: [],
    unresolvedItems: [],
    noApplicableSourceReason: null,
    clarification: null,
    toolCallsUsed: 3,
    usage: null,
    omittedClaims: [],
    captionCoverage: 1,
    captionCoverageNote: null,
    supplement: null,
    conclusionChanges: null,
    captionSuggestion: null,
    investigationId: null,
    inputFingerprint: null,
    ...overrides,
  };
}

function withinRange(text: string): boolean {
  const chars = countSpokenChars(text);
  return chars >= SPEECH_MIN_CHARS && chars <= SPEECH_MAX_CHARS;
}

describe("buildPlainLanguageScript：四段白话稿", () => {
  it("一致：明说与官方一致，并念出所引原文的数字", () => {
    const script = buildPlainLanguageScript(result(), "比上月上涨0.8%");
    expect(script).toContain("与官方一致");
    expect(script).toContain("比上月上涨0.8%");
    expect(script).toContain("2025年12月份，全国居民消费价格同比上涨0.8%");
    expect(script).toContain("国家统计局");
    expect(withinRange(script)).toBe(true);
  });

  it("矛盾：明说有矛盾，并给出原文里对不上的那一句", () => {
    const script = buildPlainLanguageScript(result({ conclusions: [conclusion("source-mismatch")] }), "比上月上涨0.8%");
    expect(script).toContain("有矛盾");
    expect(script).toContain("12月份，全国居民消费价格环比上涨0.2%");
    expect(withinRange(script)).toBe(true);
  });

  it("待核对：明说目前不能确定，并说明缺的是什么", () => {
    const script = buildPlainLanguageScript(
      result({
        conclusions: [
          conclusion("source-pending", {
            citedSourceIds: [],
            officialValue: null,
            basisLabel: null,
            unresolved: ["配文没有写明是同比还是环比。"],
          }),
        ],
        acceptedCitations: [],
        citations: [],
      }),
      "比上月上涨0.8%",
    );
    expect(script).toContain("目前不能确定");
    expect(script).toContain("待核对");
    expect(script).toContain("没有可以引用的官方原文");
    expect(withinRange(script)).toBe(true);
  });

  it("采纳引用为空时不编造任何数字", () => {
    const script = buildPlainLanguageScript(
      result({
        conclusions: [conclusion("source-match", { claimValue: 0.8 })],
        acceptedCitations: [],
        citations: [],
      }),
      "比上月上涨",
    );
    expect(script).toContain("所以我不念任何数字");
    expect(/[0-9]/.test(script)).toBe(false);
    expect(script).not.toContain("0.8");
    expect(withinRange(script)).toBe(true);
  });

  it("引用只解释术语（非数值依据）时同样不念数字", () => {
    const termCitation: ModelCitation = { sourceId: "stats-cpi-2025-12", role: "term-explanation", note: null };
    const script = buildPlainLanguageScript(
      result({ acceptedCitations: [termCitation], citations: [termCitation] }),
      "比上月上涨",
    );
    expect(script).toContain("只用来解释词语");
    expect(/[0-9]/.test(script)).toBe(false);
  });

  it("字数始终落在 120–260 之间：最短与最长输入都不越界", () => {
    const minimal = buildPlainLanguageScript(result({ conclusions: [] }), "");
    const maximal = buildPlainLanguageScript(
      result({
        conclusions: [
          conclusion("source-mismatch", {
            unresolved: [
              "主张没有写明统计口径，需要先确认是同比还是环比才能继续比较。",
              "图上抄录的月份与发布标题中的月份不一致，需要人工确认是否同一期。",
              "资料库中该指标只有年度累计值，没有单月值，无法逐月对照。",
            ],
          }),
        ],
        unresolvedItems: ["发布日期的页面标注与链接路径不一致，已按页面标注记录。"],
        noApplicableSourceReason: "资料库中没有覆盖该地区口径的发布，需要另行补充来源后才能继续核验。",
        captionCoverageNote: "配文中还有两处说法没有展开核验，已保留原文，需要时可以再次提交。",
      }),
      "比上月上涨0.8%，涨幅比上月回落0.1个百分点，物价总体保持平稳运行态势。",
    );
    expect(withinRange(minimal)).toBe(true);
    expect(withinRange(maximal)).toBe(true);
  });

  it("空结果返回可朗读的说明，不抛异常", () => {
    expect(() => buildPlainLanguageScript(null, "")).not.toThrow();
    expect(() => buildPlainLanguageScript(undefined, "比上月上涨0.8%")).not.toThrow();
    const script = buildPlainLanguageScript(null, "");
    expect(script).toContain("还没有");
    expect(withinRange(script)).toBe(true);
  });

  it("退化数据（缺字段）也不抛异常", () => {
    const degenerate = {
      model: "",
      latencyMs: 0,
      rounds: 0,
      stopReason: "",
      trace: [],
      claims: [],
      conclusions: [],
      citations: [],
      acceptedCitations: [],
      citationsRejected: [],
      hits: [],
      excludedSources: [],
      unresolvedItems: [],
      noApplicableSourceReason: null,
      clarification: null,
      toolCallsUsed: 0,
      usage: null,
      omittedClaims: [],
      captionCoverage: null,
      captionCoverageNote: null,
      supplement: null,
      conclusionChanges: null,
      captionSuggestion: null,
      investigationId: null,
      inputFingerprint: null,
    } as unknown as SourceInvestigationResult;
    expect(() => buildPlainLanguageScript(degenerate, "")).not.toThrow();
    expect(withinRange(buildPlainLanguageScript(degenerate, ""))).toBe(true);
  });
});

describe("语音能力探测：没有 speechSynthesis 时不抛异常", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("node 环境默认不支持，IsSupported() 返回 false", () => {
    expect(typeof (globalThis as { speechSynthesis?: unknown }).speechSynthesis).toBe("undefined");
    expect(isSupported()).toBe(false);
    expect(createSpeechReadout()).toBeNull();
  });

  it("只有 speechSynthesis 而缺少构造函数时也返回 false", () => {
    vi.stubGlobal("speechSynthesis", {
      speak: () => {},
      cancel: () => {},
      pause: () => {},
      resume: () => {},
      speaking: false,
      paused: false,
    });
    expect(isSupported()).toBe(false);
    expect(createSpeechReadout()).toBeNull();
  });

  it("接口齐备时可播报、可暂停、可停止，且语速与语言按长辈档设置", () => {
    const spoken: Array<{ text: string; lang: string; rate: number }> = [];
    let cancelled = 0;
    class FakeUtterance {
      lang = "";
      rate = 1;
      pitch = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onstart: (() => void) | null = null;
      constructor(public text: string) {}
    }
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    vi.stubGlobal("speechSynthesis", {
      speak: (utterance: FakeUtterance) => {
        spoken.push({ text: utterance.text, lang: utterance.lang, rate: utterance.rate });
      },
      cancel: () => {
        cancelled += 1;
      },
      pause: () => {},
      resume: () => {},
      speaking: false,
      paused: false,
    });

    expect(isSupported()).toBe(true);
    const controller = createSpeechReadout();
    expect(controller).not.toBeNull();
    const seen: string[] = [];
    const unsubscribe = controller!.subscribe((status) => seen.push(status));
    expect(controller!.play("这次核对的是你写的这句话。")).toBe(true);
    expect(spoken[0]).toEqual({ text: "这次核对的是你写的这句话。", lang: "zh-CN", rate: 0.95 });
    expect(controller!.status).toBe("speaking");
    controller!.pause();
    expect(controller!.status).toBe("paused");
    controller!.resume();
    expect(controller!.status).toBe("speaking");
    controller!.stop();
    expect(controller!.status).toBe("idle");
    expect(cancelled).toBeGreaterThan(0);
    unsubscribe();
    expect(seen).toEqual(["speaking", "paused", "speaking", "idle"]);
  });

  it("朗读接口抛错时收回空闲状态，不把异常抛给页面", () => {
    class FakeUtterance {
      lang = "";
      rate = 1;
      pitch = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onstart: (() => void) | null = null;
      constructor(public text: string) {}
    }
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    vi.stubGlobal("speechSynthesis", {
      speak: () => {
        throw new Error("speech blocked");
      },
      cancel: () => {},
      pause: () => {},
      resume: () => {},
      speaking: false,
      paused: false,
    });
    const controller = createSpeechReadout();
    expect(controller!.play("试试念一句。")).toBe(false);
    expect(controller!.status).toBe("idle");
  });
});
