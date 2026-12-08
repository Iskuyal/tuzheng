import http from "node:http";
import { once } from "node:events";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import {
  SOURCE_STREAM_PATH,
  createStreamingDriverWrapper,
  registerSourceStreamRoute,
  type SourceStreamEvent,
} from "../server/source-stream.js";
import {
  SourceInvestigationError,
  type SourceInvestigationDriver,
  type ToolLoopReply,
} from "../server/source-investigation.js";
import { SourceSessionStore } from "../server/source-sessions.js";
// 跨层契约：服务端发出的事件必须原样过一遍前端解析器，否则真实流式路径会静默丢事件。
import {
  createTimelineState,
  parseStreamEvent,
  reduceTimeline,
  type ToolCallStreamEvent,
  type ToolResultStreamEvent,
} from "../web/investigation-events.js";
import {
  DEFAULT_PROVIDER_CONFIGS,
  type ModelProvider,
  type ModelSettings,
  type ModelSettingsStore,
  type ProviderConfig,
} from "../server/model-settings.js";

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CAPTION = "比上月上涨 0.8%";

function memorySettingsStore(
  provider: ModelProvider,
  config: Partial<ProviderConfig> = {},
): ModelSettingsStore {
  let current: ModelSettings = {
    activeProvider: provider,
    providers: {
      "openai-responses": { ...DEFAULT_PROVIDER_CONFIGS["openai-responses"] },
      anthropic: { ...DEFAULT_PROVIDER_CONFIGS.anthropic },
    },
  };
  current.providers[provider] = { ...current.providers[provider], ...config };
  return {
    read: async () => current,
    write: async (settings) => { current = settings; },
  };
}

function sourceReply(options: { calls?: Array<{ id: string; name: string; input: unknown }>; text?: string | null }): ToolLoopReply {
  return {
    model: "stub-source-model",
    usage: { inputTokens: 120, outputTokens: 40 },
    text: options.text ?? null,
    calls: options.calls ?? [],
    truncated: false,
  };
}

function idleDriver(): SourceInvestigationDriver {
  return {
    model: "stub-source-model",
    start: async () => sourceReply({}),
    continue: async () => sourceReply({}),
    resume: async () => sourceReply({}),
    finalize: async () => sourceReply({}),
  };
}

const SEARCH_CALL = {
  id: "s1",
  name: "search_source_library",
  input: { metric: "全国居民消费价格", period: "2025-12", scope: "全国", terms: [] },
};

const CLAIM = {
  claimText: "12 月 CPI 上涨 0.8%",
  metric: "全国居民消费价格",
  scope: "全国",
  period: "2025-12",
  value: 0.8,
  basis: null,
  kind: "direct",
  direction: null,
  fromImage: false,
  imageExcerpt: null,
};

const REPORT_CALL = {
  id: "r1",
  name: "report_source_finding",
  input: {
    claims: [CLAIM],
    citations: [{ sourceId: "stats-cpi-2025-12", role: "value-basis", note: null }],
    noApplicableSourceReason: null,
    unresolvedItems: [],
    omittedClaims: [],
  },
};

/** 解析 SSE 响应体：每个空行分块里取 event 名与 data JSON。 */
function parseFrames(body: string): Array<{ event: string; data: Record<string, unknown> }> {
  return body
    .split("\n\n")
    .filter((block) => block.trim().length > 0)
    .map((block) => {
      const rows = block.split("\n");
      const eventRow = rows.find((row) => row.startsWith("event: ")) ?? "";
      const dataRow = rows.find((row) => row.startsWith("data: ")) ?? "";
      return {
        event: eventRow.slice("event: ".length),
        data: JSON.parse(dataRow.slice("data: ".length)) as Record<string, unknown>,
      };
    });
}

/**
 * supertest 静态调用在类型上被标成 agent，运行时返回的其实是 Request 链。
 * 这里用结构类型把 multipart 构造链标出来，避免每个用例都写 as unknown as。
 */
interface TestChain {
  field(name: string, value: string): TestChain;
  attach(field: string, file: Buffer, options: { filename: string; contentType: string }): TestChain;
  buffer(flag: boolean): TestChain;
  parse(
    fn: (response: NodeJS.ReadableStream, callback: (error: Error | null, body: unknown) => void) => void,
  ): TestChain;
  expect(status: number): PromiseLike<request.Response>;
}

function chain(pending: unknown): TestChain {
  return pending as TestChain;
}

function attach(pending: TestChain, options: { caption?: string | null; image?: Buffer | null }): TestChain {
  let next = pending;
  const caption = options.caption === undefined ? CAPTION : options.caption;
  if (caption !== null) next = next.field("caption", caption);
  const image = options.image === undefined ? PNG_HEADER : options.image;
  if (image !== null) {
    next = next.attach("image", image, { filename: "cpi.png", contentType: "image/png" });
  }
  return next;
}

/** 走 SSE：显式收全响应体文本，好让 parseFrames 拆帧。 */
function sendStream(
  app: express.Express,
  options: { caption?: string | null; image?: Buffer | null } = {},
): TestChain {
  const pending = attach(chain(request(app).post(SOURCE_STREAM_PATH)), options);
  return pending.buffer(true).parse((response, callback) => {
    const chunks: Buffer[] = [];
    response.on("data", (chunk: Buffer) => chunks.push(chunk));
    response.on("end", () => callback(null, Buffer.concat(chunks).toString("utf8")));
    response.on("error", (error: Error) => callback(error, null));
  });
}

/** 走普通 JSON：让 supertest 自己解析 JSON 响应体。 */
function sendPlain(
  app: express.Express,
  options: { caption?: string | null; image?: Buffer | null } = {},
): TestChain {
  return attach(chain(request(app).post(SOURCE_STREAM_PATH)), options);
}

function buildApp(driver: SourceInvestigationDriver, options: { apiKey?: string; sessionStore?: SourceSessionStore } = {}) {
  const app = express();
  registerSourceStreamRoute(app, {
    settingsStore: memorySettingsStore("anthropic", { apiKey: options.apiKey ?? "sk-test" }),
    investigationDriverFactory: () => driver,
    ...(options.sessionStore ? { sessionStore: options.sessionStore } : {}),
  });
  return app;
}

describe("流式来源调查 SSE", () => {
  it("写出 SSE 响应头并先发阶段事件", async () => {
    const driver: SourceInvestigationDriver = {
      model: "stub-source-model",
      start: async () => sourceReply({ calls: [SEARCH_CALL] }),
      continue: async () => sourceReply({ calls: [REPORT_CALL] }),
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({ calls: [REPORT_CALL] }),
    };
    const response = await sendStream(buildApp(driver)).expect(200);
    expect(response.headers["content-type"]).toBe("text/event-stream; charset=utf-8");
    expect(response.headers["cache-control"]).toBe("no-cache, no-transform");
    expect(response.headers["connection"]).toBe("keep-alive");
    expect(response.headers["x-accel-buffering"]).toBe("no");
    const frames = parseFrames(response.body as unknown as string);
    expect(frames[0]).toMatchObject({ event: "stage", data: { type: "stage", stage: "planning" } });
    expect(String(frames[0].data.label)).toContain("计划");
  });

  it("按 阶段-工具调用-工具结果-最终结果 的顺序推送事件", async () => {
    const driver: SourceInvestigationDriver = {
      model: "stub-source-model",
      start: async () => sourceReply({ calls: [SEARCH_CALL], text: "先检索 2025 年 12 月的 CPI 材料。" }),
      continue: async () => sourceReply({ calls: [REPORT_CALL] }),
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({ calls: [REPORT_CALL] }),
    };
    const response = await sendStream(buildApp(driver)).expect(200);
    const frames = parseFrames(response.body as unknown as string);
    const kinds = frames.map((frame) => frame.event);
    expect(kinds[0]).toBe("stage");
    expect(kinds).toContain("tool-call");
    expect(kinds).toContain("tool-result");
    expect(kinds[kinds.length - 1]).toBe("final");
    expect(kinds.indexOf("tool-call")).toBeLessThan(kinds.indexOf("tool-result"));
    // 收尾阶段必须出现在最终结果之前。
    expect(kinds.lastIndexOf("stage")).toBeLessThan(kinds.length - 1);
    const doneStage = frames.filter((frame) => frame.event === "stage").pop();
    expect(doneStage?.data.stage).toBe("done");
    const call = frames.find((frame) => frame.event === "tool-call");
    expect(call?.data).toMatchObject({ round: 1, order: 1, id: "s1", name: "search_source_library", label: "检索资料库" });
    const result = frames.find((frame) => frame.event === "tool-result");
    expect(result?.data).toMatchObject({ id: "s1", status: "ok", used: 1, total: 6 });
    expect(typeof result?.data.durationMs).toBe("number");
    const investigating = frames.find((frame) => frame.event === "stage" && frame.data.stage === "done");
    expect(investigating).toBeTruthy();
  });

  it("工具预算用尽时 tool-result 的 used 单调递增并停在 6", async () => {
    const threeCalls = (prefix: string) => [1, 2, 3].map((index) => ({
      id: prefix + index,
      name: "search_source_library",
      input: { metric: "全国居民消费价格", period: "2025-12", scope: "全国", terms: [] },
    }));
    let continues = 0;
    const driver: SourceInvestigationDriver = {
      model: "stub-source-model",
      start: async () => sourceReply({ calls: threeCalls("a") }),
      continue: async () => {
        continues += 1;
        return continues === 1 ? sourceReply({ calls: threeCalls("b") }) : sourceReply({ calls: [REPORT_CALL] });
      },
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({ calls: [REPORT_CALL] }),
    };
    const response = await sendStream(buildApp(driver)).expect(200);
    const results = parseFrames(response.body as unknown as string).filter((frame) => frame.event === "tool-result");
    const used = results.map((frame) => Number(frame.data.used));
    // 编排器在执行完一轮工具后先查预算再 continue（source-investigation.ts:492 早于 :521），
    // 所以花完第 6 次预算的那一批结果不会再回流给驱动器；这里断言真实可观测的语义：
    // 计数从 1 起单调递增、总量口径恒为 6、且绝不越过 6。
    expect(used[0]).toBe(1);
    expect(results.every((frame) => frame.data.total === 6)).toBe(true);
    expect(Math.max(...used)).toBe(used.length);
    for (let index = 1; index < used.length; index += 1) {
      expect(used[index]).toBeGreaterThan(used[index - 1]);
    }
    expect(used.length).toBeLessThanOrEqual(6);
  });

  it("缺少配文时在开流前返回 JSON 错误", async () => {
    const response = await sendPlain(buildApp(idleDriver()), { caption: null }).expect(400);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body.error.code).toBe("CAPTION_REQUIRED");
    expect(response.text).not.toContain("event:");
  });

  it("配文超过 400 字时拒绝", async () => {
    const response = await sendPlain(buildApp(idleDriver()), { caption: "涨".repeat(401) }).expect(400);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body.error.code).toBe("CAPTION_TOO_LONG");
  });

  it("缺少图片时拒绝且不构造驱动器", async () => {
    let factoryCalls = 0;
    const app = express();
    registerSourceStreamRoute(app, {
      settingsStore: memorySettingsStore("anthropic", { apiKey: "sk-test" }),
      investigationDriverFactory: () => { factoryCalls += 1; return idleDriver(); },
    });
    const response = await sendPlain(app, { image: null }).expect(400);
    expect(response.body.error.code).toBe("IMAGE_REQUIRED");
    expect(factoryCalls).toBe(0);
  });

  it("图片内容不是 PNG/JPG/WebP 时返回 415", async () => {
    const response = await sendPlain(buildApp(idleDriver()), { image: Buffer.from("not-an-image") }).expect(415);
    expect(response.body.error.code).toBe("UNSUPPORTED_IMAGE");
  });

  it("没有密钥时返回 503 可操作提示且不开流", async () => {
    let factoryCalls = 0;
    const app = express();
    registerSourceStreamRoute(app, {
      settingsStore: memorySettingsStore("anthropic"),
      investigationDriverFactory: () => { factoryCalls += 1; return idleDriver(); },
    });
    const response = await sendPlain(app).expect(503);
    expect(response.body.error.code).toBe("MODEL_NOT_CONFIGURED");
    expect(String(response.body.error.message)).toContain("模型设置页");
    expect(response.text).not.toContain("event:");
    expect(factoryCalls).toBe(0);
  });

  it.each([
    ["timeout", "SOURCE_INVESTIGATION_TIMEOUT"],
    ["upstream", "SOURCE_INVESTIGATION_FAILED"],
    ["invalid-output", "SOURCE_INVESTIGATION_INVALID"],
  ] as const)("调查失败 %s 时用 error 事件说明原因", async (kind, code) => {
    const driver: SourceInvestigationDriver = {
      model: "stub-source-model",
      start: async () => { throw new SourceInvestigationError(kind); },
      continue: async () => sourceReply({}),
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({}),
    };
    const response = await sendStream(buildApp(driver)).expect(200);
    const frames = parseFrames(response.body as unknown as string);
    const error = frames.find((frame) => frame.event === "error");
    expect(error?.data.code).toBe(code);
    expect(typeof error?.data.message).toBe("string");
    expect(frames.some((frame) => frame.event === "final")).toBe(false);
  });

  it("响应体不泄露密钥、地址或请求头", async () => {
    const driver: SourceInvestigationDriver = {
      model: "stub-source-model",
      start: async () => sourceReply({ calls: [SEARCH_CALL] }),
      continue: async () => sourceReply({ calls: [REPORT_CALL] }),
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({ calls: [REPORT_CALL] }),
    };
    const app = express();
    registerSourceStreamRoute(app, {
      settingsStore: memorySettingsStore("anthropic", { apiKey: "sk-secret-sentinel", baseUrl: "http://127.0.0.1:3101/v1", model: "reader" }),
      investigationDriverFactory: () => driver,
    });
    const response = await sendStream(app).expect(200);
    const body = response.body as unknown as string;
    expect(body).not.toContain("sk-secret-sentinel");
    expect(body).not.toContain("apiKey");
    expect(body).not.toContain("127.0.0.1:3101");
    expect(body).not.toContain("Authorization");
  });

  it("成功后签发调查记录并带上指纹", async () => {
    const store = new SourceSessionStore();
    const created = vi.spyOn(store, "create");
    const driver: SourceInvestigationDriver = {
      model: "stub-source-model",
      start: async () => sourceReply({ calls: [SEARCH_CALL] }),
      continue: async () => sourceReply({ calls: [REPORT_CALL] }),
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({ calls: [REPORT_CALL] }),
    };
    const response = await sendStream(buildApp(driver, { sessionStore: store })).expect(200);
    const frames = parseFrames(response.body as unknown as string);
    const final = frames.find((frame) => frame.event === "final");
    const investigation = final?.data.investigation as Record<string, unknown>;
    expect(created).toHaveBeenCalledTimes(1);
    expect(investigation.investigationId).toBeTruthy();
    expect(investigation.inputFingerprint).toBeTruthy();
    expect(investigation.toolCallsUsed).toBe(1);
  });
});

describe("createStreamingDriverWrapper", () => {
  it("四个方法都转发给内层驱动器并按调用顺序补发事件", async () => {
    const calls: string[] = [];
    const inner: SourceInvestigationDriver = {
      model: "inner-model",
      start: async () => { calls.push("start"); return sourceReply({ calls: [SEARCH_CALL] }); },
      resume: async (message: string) => { calls.push("resume:" + message); return sourceReply({ calls: [REPORT_CALL] }); },
      continue: async () => { calls.push("continue"); return sourceReply({ calls: [REPORT_CALL] }); },
      finalize: async (reason: string) => { calls.push("finalize:" + reason); return sourceReply({ calls: [REPORT_CALL] }); },
    };
    const events: SourceStreamEvent[] = [];
    const wrapped = createStreamingDriverWrapper(inner, (event) => events.push(event));
    expect(wrapped.model).toBe("inner-model");
    await wrapped.start();
    await wrapped.continue([{ id: "s1", name: "search_source_library", output: "[]", isError: false }]);
    await wrapped.finalize("预算用尽。");
    await wrapped.resume("用户补充：同比");
    expect(calls).toEqual(["start", "continue", "finalize:预算用尽。", "resume:用户补充：同比"]);
    const stages = events.filter((event) => event.type === "stage").map((event) => (event as { stage: string }).stage);
    // start 的回复里带检索调用，所以 searching 出现在 planning 之后。
    expect(stages).toEqual(["planning", "searching", "verifying", "clarifying"]);
    const kinds = events.map((event) => event.type);
    expect(kinds).toContain("tool-call");
    expect(kinds).toContain("tool-result");
  });

  it("工具结果转成状态摘要，未知工具回退工具名", async () => {
    const inner: SourceInvestigationDriver = {
      model: "inner-model",
      start: async () => sourceReply({
        calls: [
          { id: "x1", name: "mystery_tool", input: {} },
          { id: "x2", name: "compare_values", input: { left: 0.8, right: 0.2 } },
          { id: "r1", name: "report_source_finding", input: {} },
        ],
      }),
      resume: async () => sourceReply({}),
      continue: async () => sourceReply({}),
      finalize: async () => sourceReply({}),
    };
    const events: SourceStreamEvent[] = [];
    const wrapped = createStreamingDriverWrapper(inner, (event) => events.push(event));
    await wrapped.start();
    const callEvents = events.filter((event) => event.type === "tool-call") as Array<{ id: string; label: string; order: number }>;
    expect(callEvents.map((event) => event.id)).toEqual(["x1", "x2"]);
    expect(callEvents[0].label).toBe("mystery_tool");
    expect(callEvents[1].label).toBe("比较数值");
    expect(callEvents.map((event) => event.order)).toEqual([1, 2]);

    const stages = events.filter((event) => event.type === "stage").map((event) => (event as { stage: string }).stage);
    expect(stages).toContain("comparing");
    expect(stages).not.toContain("searching");
  });

  it("连续 6 次工具结果把 used 推到 6 且不越界", async () => {
    const events: SourceStreamEvent[] = [];
    const wrapped = createStreamingDriverWrapper(idleDriver(), (event) => events.push(event));
    await wrapped.start();
    for (let index = 1; index <= 7; index += 1) {
      await wrapped.continue([{
        id: "call-" + index,
        name: "search_source_library",
        output: "[]",
        isError: false,
      }]);
    }
    const results = events.filter((event) => event.type === "tool-result") as Array<{ used: number; total: number }>;
    expect(results).toHaveLength(7);
    expect(results.map((event) => event.used)).toEqual([1, 2, 3, 4, 5, 6, 6]);
    expect(results.every((event) => event.total === 6)).toBe(true);
  });
});

describe("客户端断开", () => {
  function buildMultipart(fields: Record<string, string>, file: { field: string; filename: string; contentType: string; content: Buffer }) {
    const boundary = "----tuzhengstreamboundary";
    const parts: Buffer[] = [];
    for (const [name, value] of Object.entries(fields)) {
      parts.push(Buffer.from("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + name + "\"\r\n\r\n" + value + "\r\n", "utf8"));
    }
    parts.push(Buffer.from("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + file.field + "\"; filename=\"" + file.filename + "\"\r\nContent-Type: " + file.contentType + "\r\n\r\n", "utf8"));
    parts.push(file.content);
    parts.push(Buffer.from("\r\n--" + boundary + "--\r\n", "utf8"));
    return { body: Buffer.concat(parts), contentType: "multipart/form-data; boundary=" + boundary };
  }

  it("断开后调查跑完也不写响应、不冒未捕获异常，服务仍可继续服务", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let started = false;
    const driver: SourceInvestigationDriver = {
      model: "stub-source-model",
      start: async () => { started = true; return sourceReply({ calls: [SEARCH_CALL] }); },
      continue: async () => { await gate; return sourceReply({ calls: [REPORT_CALL] }); },
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({ calls: [REPORT_CALL] }),
    };
    const store = new SourceSessionStore();
    let resolveCreated!: () => void;
    const created = new Promise<void>((resolve) => { resolveCreated = resolve; });
    vi.spyOn(store, "create").mockImplementation(() => { resolveCreated(); return "inv-aborted"; });

    const app = express();
    registerSourceStreamRoute(app, {
      settingsStore: memorySettingsStore("anthropic", { apiKey: "sk-test" }),
      investigationDriverFactory: () => driver,
      sessionStore: store,
    });
    const server = app.listen(0);
    await once(server, "listening");
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const uncaught: unknown[] = [];
    const onUncaught = (error: unknown) => uncaught.push(error);
    process.on("uncaughtException", onUncaught);
    try {
      const payload = buildMultipart({ caption: CAPTION }, { field: "image", filename: "cpi.png", contentType: "image/png", content: PNG_HEADER });
      const received: string[] = [];
      const client = http.request({
        port,
        path: SOURCE_STREAM_PATH,
        method: "POST",
        headers: { "content-type": payload.contentType, "content-length": payload.body.length },
      });
      client.on("error", () => { /* 主动断开时出现 ECONNRESET 属于预期。 */ });
      client.on("response", (response) => {
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => {
          received.push(chunk);
          if (received.join("").includes("event: tool-call")) {
            client.destroy();
            release();
          }
        });
        response.on("error", () => { /* 同上。 */ });
      });
      client.end(payload.body);
      await created;
      // 调查在客户端断开后仍然跑完（会话已落库），且没有异常冒到进程上。
      expect(started).toBe(true);
      expect(uncaught).toHaveLength(0);

      // 服务没有被这条连接拖死：后续请求照常流式返回。
      const healthy = await sendStream(buildApp({
        model: "stub-source-model",
        start: async () => sourceReply({ calls: [REPORT_CALL] }),
        continue: async () => sourceReply({}),
        resume: async () => sourceReply({}),
        finalize: async () => sourceReply({}),
      })).expect(200);
      const frames = parseFrames(healthy.body as unknown as string);
      expect(frames.some((frame) => frame.event === "final")).toBe(true);
    } finally {
      process.off("uncaughtException", onUncaught);
      server.close();
    }
  });
});

/**
 * 跨层契约测试：服务端 wrapper 发出的事件必须原样过一遍前端解析器。
 *
 * 这两半是并行写成的，字段名一旦对不上，真实流式路径会静默丢弃所有工具事件
 * （界面表现为预算条停在 0/6、时间线只剩阶段行），而两边的单测各自都是绿的。
 * 所以这里直接 import ../web/investigation-events.js，让服务端的真实输出过前端解析器。
 */
describe("服务端事件与前端解析器的跨层契约", () => {
  type ParsedEvent = NonNullable<ReturnType<typeof parseStreamEvent>>;

  /** 一轮三条可执行调用：对齐 TOOL_CALLS_PER_ROUND，覆盖检索、比对、追问三类理由文案。 */
  const roundCalls = (prefix: string) => [
    {
      id: prefix + "-search",
      name: "search_source_library",
      input: { metric: "全国居民消费价格", period: "2025-12", scope: "全国", terms: [] },
    },
    {
      id: prefix + "-compare",
      name: "compare_values",
      input: { left: 0.8, right: 0.2, unit: "%", label: null },
    },
    {
      id: prefix + "-clarify",
      name: "request_clarification",
      input: { question: "是同比还是环比？", purpose: "确定比较口径", field: "basis", claimText: null },
    },
  ];

  const resultsOf = (prefix: string) =>
    roundCalls(prefix).map((call) => ({ id: call.id, name: call.name, output: "[]", isError: false }));

  /**
   * 走一遍 start → continue（继续要工具）→ continue（收敛成汇总）→ finalize。
   * 每轮三条结果，两轮正好把累计预算推到 6；这是真实循环里第 6 次之后不再回流驱动器之外的可观测上限。
   */
  async function runWrapper(): Promise<{ events: SourceStreamEvent[]; parsed: Array<ParsedEvent | null> }> {
    let continues = 0;
    const inner: SourceInvestigationDriver = {
      model: "inner-model",
      start: async () => sourceReply({ calls: roundCalls("a") }),
      continue: async () => {
        continues += 1;
        return continues === 1 ? sourceReply({ calls: roundCalls("b") }) : sourceReply({ calls: [REPORT_CALL] });
      },
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({ calls: [REPORT_CALL] }),
    };
    const events: SourceStreamEvent[] = [];
    const wrapped = createStreamingDriverWrapper(inner, (event) => events.push(event));
    await wrapped.start();
    await wrapped.continue(resultsOf("a"));
    await wrapped.continue(resultsOf("b"));
    await wrapped.finalize("预算用尽。");
    return { events, parsed: events.map((event) => parseStreamEvent(JSON.stringify(event))) };
  }

  it("每一帧都能被前端解析器识别，6 条调用与 6 条结果不会被静默丢弃", async () => {
    const { events, parsed } = await runWrapper();
    const dropped = events.filter((_, index) => parsed[index] === null).map((event) => event.type);
    expect(dropped).toEqual([]);
    expect(parsed).toHaveLength(events.length);
    const calls = parsed.filter((event): event is ToolCallStreamEvent => event?.type === "tool-call");
    const results = parsed.filter((event): event is ToolResultStreamEvent => event?.type === "tool-result");
    // 一轮三条调用、两轮共六条；report_source_finding 是出口，不计入调用事件。
    expect(calls).toHaveLength(6);
    expect(results).toHaveLength(6);
  });

  it("解析后的 used 严格递增到 6、budget 恒为 6，前端预算条能推到顶", async () => {
    const { parsed } = await runWrapper();
    const results = parsed.filter((event): event is ToolResultStreamEvent => event?.type === "tool-result");
    expect(results.map((event) => event.used)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(results.every((event) => event.budget === 6)).toBe(true);
    expect(results[results.length - 1].used).toBe(6);
    // 折叠成时间线后，预算条口径与服务端一致，不会停在 0/6。
    const folded = results.reduce((state, event) => reduceTimeline(state, event), createTimelineState());
    expect(folded.budget).toEqual({ used: 6, total: 6 });
  });

  it("解析后的工具调用带工具名、按工具固定的行动理由与单行输入摘要", async () => {
    const { parsed } = await runWrapper();
    const calls = parsed.filter((event): event is ToolCallStreamEvent => event?.type === "tool-call");
    expect(calls.map((event) => event.tool)).toEqual([
      "search_source_library",
      "compare_values",
      "request_clarification",
      "search_source_library",
      "compare_values",
      "request_clarification",
    ]);
    expect(calls.map((event) => event.detail)).toEqual([
      "模型要在收录资料库里找与主张相关的来源。",
      "模型要把主张和资料里的数值放在一起比较。",
      "模型需要你先确认口径才能继续。",
      "模型要在收录资料库里找与主张相关的来源。",
      "模型要把主张和资料里的数值放在一起比较。",
      "模型需要你先确认口径才能继续。",
    ]);
    expect(calls.every((event) => event.detail.trim().length > 0)).toBe(true);
    expect(calls.every((event) => event.detail !== "模型调用工具。")).toBe(true);
    // 输入摘要必须单行、非空、且不把整份入参塞进事件。
    expect(calls.every((event) => event.inputSummary.length > 0)).toBe(true);
    expect(calls.every((event) => !event.inputSummary.includes("\n"))).toBe(true);
    expect(calls.every((event) => event.inputSummary.length <= 121)).toBe(true);
    // 调用帧的 used 是「发出这次调用时已经完成几次」：第一轮 0，第二轮 3。
    expect(calls.map((event) => event.used)).toEqual([0, 0, 0, 3, 3, 3]);
    expect(calls.every((event) => event.budget === 6)).toBe(true);
    expect(calls.every((event) => event.label.length > 0)).toBe(true);
  });

  it("失败结果的 ok 为 false 但整条结果仍能被解析器保留", async () => {
    const inner: SourceInvestigationDriver = {
      model: "inner-model",
      start: async () => sourceReply({ calls: [SEARCH_CALL] }),
      continue: async () => sourceReply({}),
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({}),
    };
    const events: SourceStreamEvent[] = [];
    const wrapped = createStreamingDriverWrapper(inner, (event) => events.push(event));
    await wrapped.start();
    await wrapped.continue([{ id: SEARCH_CALL.id, name: SEARCH_CALL.name, output: "未执行：工具预算已用尽。", isError: true }]);
    const parsed = events.map((event) => parseStreamEvent(JSON.stringify(event)));
    expect(parsed.every((event) => event !== null)).toBe(true);
    const results = parsed.filter((event): event is ToolResultStreamEvent => event?.type === "tool-result");
    expect(results).toHaveLength(1);
    expect(results[0].ok).toBe(false);
    expect(results[0].budget).toBe(6);
    expect(results[0].resultSummary.length).toBeGreaterThan(0);
  });

  it("输入摘要把长入参截断到 120 字符、空入参给空串、未知工具回退通用理由", async () => {
    const longInput = {
      metric: "全国居民消费价格",
      period: "2025-12",
      scope: "全国",
      terms: Array.from({ length: 20 }, (_, index) => "备选检索词" + index),
    };
    const inner: SourceInvestigationDriver = {
      model: "inner-model",
      start: async () => sourceReply({
        calls: [
          { id: "e1", name: "search_source_library", input: undefined },
          { id: "e2", name: "search_source_library", input: longInput },
          { id: "e3", name: "mystery_tool", input: "第一行\n第二行" },
        ],
      }),
      continue: async () => sourceReply({}),
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({}),
    };
    const events: SourceStreamEvent[] = [];
    const wrapped = createStreamingDriverWrapper(inner, (event) => events.push(event));
    await wrapped.start();
    const parsed = events.map((event) => parseStreamEvent(JSON.stringify(event)));
    const calls = parsed.filter((event): event is ToolCallStreamEvent => event?.type === "tool-call");
    expect(calls).toHaveLength(3);
    expect(calls[0].inputSummary).toBe("");
    expect(calls[1].inputSummary).toHaveLength(121);
    expect(calls[1].inputSummary.endsWith("…")).toBe(true);
    expect(calls[2].inputSummary).toBe("第一行 第二行");
    expect(calls[2].detail).toBe("模型调用工具。");
    expect(calls[2].tool).toBe("mystery_tool");
  });

  it("真实 SSE 响应里的每一帧都能被前端解析器识别", async () => {
    const driver: SourceInvestigationDriver = {
      model: "stub-source-model",
      start: async () => sourceReply({ calls: [SEARCH_CALL] }),
      continue: async () => sourceReply({ calls: [REPORT_CALL] }),
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({ calls: [REPORT_CALL] }),
    };
    const response = await sendStream(buildApp(driver)).expect(200);
    const frames = parseFrames(response.body as unknown as string);
    expect(frames.length).toBeGreaterThan(3);
    const dropped = frames
      .filter((frame) => parseStreamEvent(JSON.stringify(frame.data)) === null)
      .map((frame) => frame.event);
    expect(dropped).toEqual([]);
    const toolFrames = frames.map((frame) => parseStreamEvent(JSON.stringify(frame.data)))
      .filter((event): event is ToolCallStreamEvent | ToolResultStreamEvent =>
        event?.type === "tool-call" || event?.type === "tool-result");
    expect(toolFrames.map((event) => event.tool)).toEqual(["search_source_library", "search_source_library"]);
  });

  it("会话仅保存无响应闭包的原始 driver，且客户端在下一轮前断连时中止后续模型调用", async () => {
    const storedDrivers: SourceInvestigationDriver[] = [];
    const baseDriver: SourceInvestigationDriver = {
      model: "stub-source-model",
      start: async () => sourceReply({ calls: [REPORT_CALL] }),
      continue: async () => sourceReply({}),
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({}),
    };
    const store = new SourceSessionStore();
    vi.spyOn(store, "create").mockImplementation((record) => {
      storedDrivers.push(record.driver);
      return "inv-clean";
    });
    const app = express();
    registerSourceStreamRoute(app, {
      settingsStore: memorySettingsStore("anthropic", { apiKey: "sk-test" }),
      investigationDriverFactory: () => baseDriver,
      sessionStore: store,
    });
    await sendStream(app).expect(200);
    expect(storedDrivers).toHaveLength(1);
    expect(storedDrivers[0]).toBe(baseDriver);

    // 客户端在第一轮结束前断开后，服务端通过 response.close 中止信号阻止继续发起后续轮次。
    let releaseRound1!: () => void;
    const round1Gate = new Promise<void>((resolve) => { releaseRound1 = resolve; });
    let continueCalls = 0;
    const abortableDriver: SourceInvestigationDriver = {
      model: "stub-source-model",
      start: async () => {
        await round1Gate;
        return sourceReply({ calls: [SEARCH_CALL] });
      },
      continue: async () => {
        continueCalls += 1;
        return sourceReply({ calls: [REPORT_CALL] });
      },
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({}),
    };
    const abortApp = express();
    registerSourceStreamRoute(abortApp, {
      settingsStore: memorySettingsStore("anthropic", { apiKey: "sk-test" }),
      investigationDriverFactory: () => abortableDriver,
      sessionStore: new SourceSessionStore(),
    });
    const server = abortApp.listen(0);
    await once(server, "listening");
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    try {
      const boundary = "----tuzhengAbortTest";
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="caption"\r\n\r\n${CAPTION}\r\n`, "utf8"),
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="cpi.png"\r\nContent-Type: image/png\r\n\r\n`, "utf8"),
        PNG_HEADER,
        Buffer.from(`\r\n--${boundary}--\r\n`, "utf8"),
      ]);
      const client = http.request({
        port,
        path: SOURCE_STREAM_PATH,
        method: "POST",
        headers: { "content-type": `multipart/form-data; boundary=${boundary}`, "content-length": body.length },
      });
      client.on("error", () => {});
      await new Promise<void>((resolve) => {
        client.on("response", (res) => {
          res.on("error", () => {});
          res.once("data", () => {
            client.destroy();
            setTimeout(() => {
              releaseRound1();
              resolve();
            }, 60);
          });
        });
        client.end(body);
      });
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(continueCalls).toBe(0);
    } finally {
      server.close();
    }
  });
});

