import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp, sourceLibraryMode } from "../server/app.js";
import { SOURCE_LIBRARY } from "../shared/source-library.js";
import { EXTENDED_SOURCE_LIBRARY } from "../shared/source-library-extended.js";
import { SOURCE_STREAM_PATH } from "../server/source-stream.js";
import { SourceSessionStore } from "../server/source-sessions.js";
import type { SourceInvestigationDriver, ToolLoopReply } from "../server/source-investigation.js";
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

const SEARCH_CALL = {
  id: "s1",
  name: "search_source_library",
  input: { metric: "全国居民消费价格", period: "2025-12", scope: "全国", terms: [] },
};

const REPORT_CALL = {
  id: "r1",
  name: "report_source_finding",
  input: {
    claims: [
      {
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
      },
    ],
    citations: [{ sourceId: "stats-cpi-2025-12", role: "value-basis", note: null }],
    noApplicableSourceReason: null,
    unresolvedItems: [],
    omittedClaims: [],
  },
};

/** 假驱动器：start 给 1 个检索调用，continue 给汇总，finalize 也给汇总。全流程 0 次真实模型请求。 */
function fakeDriver(): SourceInvestigationDriver {
  return {
    model: "stub-source-model",
    start: async () => sourceReply({ calls: [SEARCH_CALL] }),
    continue: async () => sourceReply({ calls: [REPORT_CALL] }),
    resume: async () => sourceReply({}),
    finalize: async () => sourceReply({ calls: [REPORT_CALL] }),
  };
}

function buildApp() {
  return createApp({
    settingsStore: memorySettingsStore("anthropic", { apiKey: "sk-test" }),
    sessionStore: new SourceSessionStore(),
    investigationDriverFactory: () => fakeDriver(),
  });
}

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
 * 与 tests/source-stream.test.ts 用同一套结构类型，避免写 as unknown as any。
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

/** 走 SSE：显式收全响应体文本，好让 parseFrames 拆帧。 */
function sendStream(app: ReturnType<typeof createApp>): TestChain {
  return chain(request(app).post(SOURCE_STREAM_PATH))
    .field("caption", CAPTION)
    .attach("image", PNG_HEADER, { filename: "cpi.png", contentType: "image/png" })
    .buffer(true)
    .parse((response, callback) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => callback(null, Buffer.concat(chunks).toString("utf8")));
      response.on("error", (error: Error) => callback(error, null));
    });
}

const originalLibraryMode = process.env.SOURCE_LIBRARY_MODE;

afterEach(() => {
  if (originalLibraryMode === undefined) delete process.env.SOURCE_LIBRARY_MODE;
  else process.env.SOURCE_LIBRARY_MODE = originalLibraryMode;
});

describe("W3-G 合流接线：SSE 路由已挂进 createApp", () => {
  it("POST /api/source-audit/investigate/stream 走真实 app 返回 SSE 三件套事件", async () => {
    const app = buildApp();
    const response = await sendStream(app).expect(200);
    expect(response.headers["content-type"]).toContain("text/event-stream");
    expect(response.headers["cache-control"]).toBe("no-cache, no-transform");
    expect(response.headers["x-accel-buffering"]).toBe("no");

    const frames = parseFrames(response.body as unknown as string);
    const kinds = frames.map((frame) => frame.event);
    expect(kinds).toContain("stage");
    expect(kinds).toContain("tool-call");
    expect(kinds).toContain("final");

    const final = frames.find((frame) => frame.event === "final");
    const investigation = final?.data.investigation as Record<string, unknown> | undefined;
    expect(investigation?.investigationId).toBeTruthy();
    // 假驱动器全程被使用：检索调用 1 次、0 次真实模型请求。
    expect(investigation?.toolCallsUsed).toBe(1);
  });

  it("空配文仍在开流前返回纯 JSON 400 CAPTION_REQUIRED", async () => {
    const app = buildApp();
    const response = await request(app)
      .post(SOURCE_STREAM_PATH)
      .field("caption", "")
      .attach("image", PNG_HEADER, { filename: "cpi.png", contentType: "image/png" })
      .expect(400);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body.error.code).toBe("CAPTION_REQUIRED");
    expect(response.text).not.toContain("event:");
  });
});

describe("W3-G 语料开关：/api/source-audit/library 与检索用同一份库", () => {
  it("未设置 SOURCE_LIBRARY_MODE 时维持冻结基线，清单条数等于基线条数", async () => {
    delete process.env.SOURCE_LIBRARY_MODE;
    expect(sourceLibraryMode()).toBe("baseline");

    const app = createApp({ settingsStore: memorySettingsStore("anthropic", { apiKey: "sk-test" }) });
    const response = await request(app).get("/api/source-audit/library").expect(200);
    const ids = response.body.library.map((entry: { id: string }) => entry.id);
    expect(ids).toEqual(SOURCE_LIBRARY.map((document) => document.id));
    expect(ids).not.toHaveLength(EXTENDED_SOURCE_LIBRARY.length);
    // 清单结构与既有字段不变。
    expect(response.body.library[0]).toMatchObject({ measureCount: 2, aliasCount: expect.any(Number) });
  });

  it("显式 SOURCE_LIBRARY_MODE=extended 时切到扩展库，清单条数等于扩展库条数", async () => {
    process.env.SOURCE_LIBRARY_MODE = "extended";
    expect(sourceLibraryMode()).toBe("extended");

    const app = createApp({ settingsStore: memorySettingsStore("anthropic", { apiKey: "sk-test" }) });
    const response = await request(app).get("/api/source-audit/library").expect(200);
    expect(response.body.libraryMode).toBe("extended");
    expect(response.body.extendedCount).toBe(EXTENDED_SOURCE_LIBRARY.length);
    const ids = response.body.library.map((entry: { id: string }) => entry.id);
    expect(ids).toHaveLength(EXTENDED_SOURCE_LIBRARY.length);
    expect(EXTENDED_SOURCE_LIBRARY.length).toBeGreaterThan(SOURCE_LIBRARY.length);
    expect(ids.slice(0, SOURCE_LIBRARY.length)).toEqual(SOURCE_LIBRARY.map((document) => document.id));
  });

  it("流式路由在 SOURCE_LIBRARY_MODE=extended 时检索 37 份扩展库并命中 PPI 公报", async () => {
    process.env.SOURCE_LIBRARY_MODE = "extended";
    const ppiSearchCall = {
      id: "s-ppi",
      name: "search_source_library",
      input: { metric: "工业生产者出厂价格", period: "2026-07", scope: "全国", terms: ["同比"] },
    };
    const ppiReportCall = {
      id: "r-ppi",
      name: "report_source_finding",
      input: {
        claims: [
          {
            claimText: "2026年7月PPI同比上涨3.5%",
            metric: "工业生产者出厂价格",
            scope: "全国",
            period: "2026-07",
            value: 3.5,
            basis: "year-on-year",
            kind: "direct",
            direction: "up",
            fromImage: false,
            imageExcerpt: null,
          },
        ],
        citations: [{ sourceId: "ext-ppi-2026-07", role: "value-basis", note: null }],
        noApplicableSourceReason: null,
        unresolvedItems: [],
        omittedClaims: [],
      },
    };
    const ppiDriver: SourceInvestigationDriver = {
      model: "stub-source-model",
      start: async () => sourceReply({ calls: [ppiSearchCall] }),
      continue: async () => sourceReply({ calls: [ppiReportCall] }),
      resume: async () => sourceReply({}),
      finalize: async () => sourceReply({ calls: [ppiReportCall] }),
    };
    const app = createApp({
      settingsStore: memorySettingsStore("anthropic", { apiKey: "sk-test" }),
      sessionStore: new SourceSessionStore(),
      investigationDriverFactory: () => ppiDriver,
    });

    const response = await chain(request(app).post(SOURCE_STREAM_PATH))
      .field("caption", "2026年7月PPI同比上涨3.5%")
      .attach("image", PNG_HEADER, { filename: "ppi.png", contentType: "image/png" })
      .buffer(true)
      .parse((stream, callback) => {
        const chunks: Buffer[] = [];
        stream.on("data", (chunk: Buffer) => chunks.push(chunk));
        stream.on("end", () => callback(null, Buffer.concat(chunks).toString("utf8")));
        stream.on("error", (error: Error) => callback(error, null));
      })
      .expect(200);

    const frames = parseFrames(response.body as unknown as string);
    const final = frames.find((frame) => frame.event === "final");
    const investigation = final?.data.investigation as {
      hits?: Array<{ document: { id: string } }>;
      conclusions?: Array<{ status: string }>;
    } | undefined;
    expect(investigation?.hits?.some((hit) => hit.document.id === "ext-ppi-2026-07")).toBe(true);
    expect(investigation?.conclusions?.[0]?.status).toBe("source-match");
  });
});
