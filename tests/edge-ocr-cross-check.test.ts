import { describe, expect, it } from "vitest";
import {
  crossCheckObservations,
  findHighlightToken,
  normalizeNumericText,
  summarizeObservations,
} from "../web/edge-ocr/cross-check.js";
import {
  createInjectedEngine,
  detectEdgeCapabilities,
  loadEdgeOcrEngine,
  runEdgeOcrOnImage,
} from "../web/edge-ocr/engine.js";
import type { AnchorObservationInput, EdgeOcrResult, EdgeOcrToken } from "../web/edge-ocr/types.js";

function token(text: string, x: number, y: number, confidence = 0.9): EdgeOcrToken {
  return { text, bbox: { x, y, width: 0.1, height: 0.04 }, confidence };
}

const emptyResult: EdgeOcrResult = { tokens: [], engine: "injected", durationMs: 12, width: 1200, height: 800 };

describe("端侧数值规范化", () => {
  it("百分号归一：0.8% 与 0.8 走同一基线", () => {
    expect(normalizeNumericText("0.8%")).toBe("0.8");
    expect(normalizeNumericText("0.8")).toBe("0.8");
    expect(normalizeNumericText("0.8%")).toBe(normalizeNumericText("0.8"));
  });

  it("去千分位逗号：1,234 变成 1234", () => {
    expect(normalizeNumericText("1,234")).toBe("1234");
    expect(normalizeNumericText("12,345,678")).toBe("12345678");
  });

  it("全角数字与全角百分号转半角后同样可比较", () => {
    expect(normalizeNumericText("０.８％")).toBe("0.8");
    expect(normalizeNumericText("０.８％")).toBe(normalizeNumericText("0.8%"));
  });

  it("负号归一：−0.2% 与 -0.2 一致", () => {
    expect(normalizeNumericText("−0.2%")).toBe("-0.2");
    expect(normalizeNumericText("－0.2％")).toBe("-0.2");
    expect(normalizeNumericText("-0.2")).toBe("-0.2");
  });

  it("纯文字原样保留，只去空白", () => {
    expect(normalizeNumericText(" 居民消费价格 ")).toBe("居民消费价格");
    expect(normalizeNumericText("标题原文")).toBe("标题原文");
  });

  it("空串返回空串", () => {
    expect(normalizeNumericText("")).toBe("");
    expect(normalizeNumericText("   ")).toBe("");
  });
});

describe("端侧读数与记录的对照", () => {
  const tokens: EdgeOcrToken[] = [
    token("居民消费价格同比上涨 0.8%", 0.1, 0.2, 0.93),
    token("2026 年 8 月", 0.1, 0.1, 0.9),
  ];

  it.each([
    [["80", "2024 年 80 万元"], "2024 年"],
    [["8%"], "2026 年 8 月"],
    [["1%"], "2026年第1季"],
    [["1%"], "2026年第1周"],
    [["8%"], "2026年第8期"],
    [["5%"], "第5页"],
    [["0.2%"], "负０.２％"],
    [["1234"], "12 34"],
    [["1234"], "12,34"],
    [["1234"], "12% 34%"],
    [["1234567"], "1234,567"],
    [["20%"], "10% 20年"],
  ] as Array<[string[], string]>)("数值 %j 不把 %s 当作原图读数", (values, text) => {
    const [item] = crossCheckObservations([{ id: "value", label: "图中数值", values }], [token(text, 0.2, 0.3)]);
    expect(item.kind).toBe("unanchored");
    expect(item.bbox).toBeNull();
  });

  it("时间和页码旁的百分比仍可定位", () => {
    for (const text of ["2026年8月 10%", "第5页 10%", "2026年第1季 10%"]) {
      const [item] = crossCheckObservations([{ id: "value", label: "数值", values: ["10%"] }], [token(text, 0.2, 0.3)]);
      expect(item.kind).toBe("matched");
    }
  });

  it("年份标签仍可定位，中文负号不丢失", () => {
    const items = crossCheckObservations([
      { id: "older.period", label: "年份", values: ["2024 年"] },
      { id: "value", label: "数值", values: ["-0.2%"] },
    ], [token("2024 年", 0.2, 0.3), token("负０.２％", 0.5, 0.3)]);
    expect(items.map(item => item.kind)).toEqual(["matched", "matched"]);
  });

  it("残缺、越界或零面积的框不能用来定位", () => {
    for (const bbox of [
      { x: -0.1, y: 0.2, width: 0.1, height: 0.2 },
      { x: 0.95, y: 0.2, width: 0.1, height: 0.2 },
      { x: 0.1, y: 0.2, width: 0, height: 0.2 },
    ]) {
      const [item] = crossCheckObservations([{ id: "v", label: "读数", values: ["80"] }], [
        { text: "80", confidence: 0.95, bbox },
      ]);
      expect(item.kind).toBe("unanchored");
      expect(item.bbox).toBeNull();
    }
  });

  it("命中时绑定真实 bbox 与置信度", () => {
    const [item] = crossCheckObservations([{ id: "cpi", label: "2026 年 8 月同比", values: ["0.8%"] }], tokens);
    expect(item.kind).toBe("matched");
    expect(item.bbox).toEqual(tokens[0].bbox);
    expect(item.confidence).toBeCloseTo(0.93, 5);
    expect(item.matchedText).toContain("0.8");
    expect(item.note).toContain("原图");
  });

  it("邻近区域读到另一个数时判为冲突，并给出双方读数", () => {
    const conflictTokens: EdgeOcrToken[] = [token("0.8%", 0.1, 0.2, 0.9), token("1.8%", 0.14, 0.21, 0.88)];
    const [alone] = crossCheckObservations([{ id: "cpi", label: "同比", values: ["0.8%"] }], [conflictTokens[0]]);
    expect(alone.kind).toBe("matched");

    const [item] = crossCheckObservations([{ id: "cpi", label: "同比", values: ["0.8%"] }], conflictTokens);
    expect(item.kind).toBe("conflict");
    expect(item.cloudValue).toBe("0.8%");
    expect(item.edgeValue).toBe("1.8%");
    expect(item.note).toContain("1.8%");
    expect(item.note).toContain("0.8%");
    expect(item.note).toContain("请人工核对原图");
    expect(item.bbox).toEqual(conflictTokens[1].bbox);
  });

  it("相隔很远的另一个数不算冲突（默认阈值 0.18）", () => {
    const farTokens: EdgeOcrToken[] = [token("0.8%", 0.05, 0.05, 0.9), token("1.8%", 0.8, 0.8, 0.9)];
    const [item] = crossCheckObservations([{ id: "cpi", label: "同比", values: ["0.8%"] }], farTokens);
    expect(item.kind).toBe("matched");
  });

  it("可选 conflictDistance 能放宽冲突判定半径", () => {
    const farTokens: EdgeOcrToken[] = [token("0.8%", 0.05, 0.05, 0.9), token("1.8%", 0.3, 0.3, 0.9)];
    const [strict] = crossCheckObservations([{ id: "cpi", label: "同比", values: ["0.8%"] }], farTokens);
    expect(strict.kind).toBe("matched");

    const [loose] = crossCheckObservations([{ id: "cpi", label: "同比", values: ["0.8%"] }], farTokens, {
      conflictDistance: 0.5,
    });
    expect(loose.kind).toBe("conflict");
    expect(loose.edgeValue).toBe("1.8%");
  });

  it("置信度低于 0.5 的 token 降级为 unanchored，并在说明里写清置信度不足", () => {
    const weak: EdgeOcrToken[] = [token("0.8%", 0.1, 0.2, 0.31)];
    const [item] = crossCheckObservations([{ id: "cpi", label: "同比", values: ["0.8%"] }], weak);
    expect(item.kind).toBe("unanchored");
    expect(item.bbox).toBeNull();
    expect(item.confidence).toBeNull();
    expect(item.note).toContain("31%");
    expect(item.note).toContain("置信度");
  });

  it("没有命中任何 token 时 unanchored 且不猜框", () => {
    const [item] = crossCheckObservations([{ id: "unemployment", label: "失业率", values: ["5.2%"] }], tokens);
    expect(item.kind).toBe("unanchored");
    expect(item.bbox).toBeNull();
    expect(item.matchedText).toBeNull();
    expect(item.note).toContain("退回文字摘录");
  });

  it("空 token 列表与空候选值都退回 unanchored，顺序与输入一致", () => {
    const inputs: AnchorObservationInput[] = [
      { id: "a", label: "甲", values: [] },
      { id: "b", label: "乙", values: ["3.1%"] },
      { id: "c", label: "丙", values: ["标题原文"] },
    ];
    const items = crossCheckObservations(inputs, []);
    expect(items.map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(items.every((item) => item.kind === "unanchored")).toBe(true);
    expect(items.every((item) => item.bbox === null)).toBe(true);
  });

  it("纯文字候选值按包含关系匹配", () => {
    const textTokens: EdgeOcrToken[] = [token("2026 年 8 月社会消费品零售总额", 0.2, 0.3, 0.8)];
    const [item] = crossCheckObservations(
      [{ id: "title", label: "标题原文", values: ["社会消费品零售总额"] }],
      textTokens,
    );
    expect(item.kind).toBe("matched");
    expect(item.matchedText).toContain("社会消费品零售总额");
  });

  it("多条记录混合时分别给出 matched / conflict / unanchored", () => {
    const mixed: EdgeOcrToken[] = [
      token("0.8%", 0.1, 0.1, 0.9),
      token("2.4%", 0.6, 0.6, 0.9),
      token("3.6%", 0.64, 0.61, 0.9),
    ];
    const items = crossCheckObservations(
      [
        { id: "ok", label: "同比", values: ["0.8%"] },
        { id: "bad", label: "环比", values: ["2.4%"] },
        { id: "none", label: "失业率", values: ["5.2%"] },
      ],
      mixed,
    );
    expect(items.map((item) => item.kind)).toEqual(["matched", "conflict", "unanchored"]);
    expect(items[1].cloudValue).toBe("2.4%");
    expect(items[1].edgeValue).toBe("3.6%");
  });
});

describe("对照结果的聚合与高亮", () => {
  const items = crossCheckObservations(
    [
      { id: "ok", label: "同比", values: ["0.8%"] },
      { id: "none", label: "失业率", values: ["5.2%"] },
    ],
    [token("0.8%", 0.1, 0.1, 0.9)],
  );

  it("summarizeObservations 正确计数", () => {
    expect(summarizeObservations(items)).toEqual({ matched: 1, conflict: 0, unanchored: 1, total: 2 });
    expect(summarizeObservations([])).toEqual({ matched: 0, conflict: 0, unanchored: 0, total: 0 });
  });

  it("findHighlightToken 命中返回该条，未命中返回 null", () => {
    const hit = findHighlightToken(items, "ok");
    expect(hit).not.toBeNull();
    expect(hit?.bbox).toEqual(items[0].bbox);
    expect(findHighlightToken(items, "none")).toBeNull();
    expect(findHighlightToken(items, "missing-id")).toBeNull();
  });
});

describe("端侧引擎适配层", () => {
  it("detectEdgeCapabilities 在 node 环境不抛异常，可注入 target", () => {
    expect(() => detectEdgeCapabilities()).not.toThrow();
    const nodeLike = detectEdgeCapabilities(globalThis);
    expect(typeof nodeLike.webgpu).toBe("boolean");
    expect(nodeLike.speechIndependent).toBe(true);

    const fake = detectEdgeCapabilities({
      navigator: { gpu: { requestAdapter: () => null } },
      WebAssembly: { instantiate: () => undefined },
      Worker: function Worker() {},
    });
    expect(fake).toEqual({ webgpu: true, wasm: true, worker: true, speechIndependent: true });

    expect(detectEdgeCapabilities({})).toEqual({ webgpu: false, wasm: false, worker: false, speechIndependent: true });
    expect(() => detectEdgeCapabilities(null)).not.toThrow();
  });

  it("没有注入 loader 时返回 unavailable，且完全按默认离线文案", async () => {
    const loaded = await loadEdgeOcrEngine();
    expect(loaded.status).toBe("unavailable");
    expect(loaded.engine).toBeNull();
    expect(loaded.message).toBe("端侧 OCR 引擎当前离线或未加载，已切回人工框选与文字摘录。");

    await expect(runEdgeOcrOnImage({ width: 800, height: 600 })).resolves.toEqual({
      ok: false,
      status: "unavailable",
      message: "端侧 OCR 引擎当前离线或未加载，已切回人工框选与文字摘录。",
    });
  });

  it("注入 engine 时能返回识别结果", async () => {
    const engine = createInjectedEngine(async () => emptyResult);
    const outcome = await runEdgeOcrOnImage({ width: 1200, height: 800 }, { engine });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) throw new Error("unexpected failure");
    expect(outcome.result.engine).toBe("injected");
    expect(outcome.result.tokens).toEqual([]);
  });

  it("loader 返回 null 时降级为 unavailable", async () => {
    const loaded = await loadEdgeOcrEngine({ loader: async () => null });
    expect(loaded.status).toBe("unavailable");
    expect(loaded.engine).toBeNull();
  });

  it("识别抛错时不外抛，统一返回 ok:false failed", async () => {
    const engine = createInjectedEngine(async () => {
      throw new Error("模型文件缺失");
    });
    const outcome = await runEdgeOcrOnImage({ width: 800, height: 600 }, { engine });
    expect(outcome).toEqual({
      ok: false,
      status: "failed",
      message: "端侧识别失败（模型文件缺失），已切回人工框选与文字摘录。",
    });
  });

  it("AbortSignal 中止时返回 aborted", async () => {
    const controller = new AbortController();
    const engine = createInjectedEngine(
      () =>
        new Promise<EdgeOcrResult>((resolve) => {
          setTimeout(() => resolve(emptyResult), 50);
        }),
    );
    const pending = runEdgeOcrOnImage({ width: 800, height: 600 }, { engine, signal: controller.signal });
    controller.abort();
    const outcome = await pending;
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw new Error("unexpected success");
    expect(outcome.status).toBe("aborted");

    const loaded = await loadEdgeOcrEngine({ loader: async () => engine, signal: controller.signal });
    expect(loaded.status).toBe("aborted");
    expect(loaded.engine).toBeNull();
  });
});
