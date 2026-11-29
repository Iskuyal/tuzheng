import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../server/app.js";
import { registerSourceStreamRoute, createStreamingDriverWrapper, stageForTool } from "../server/source-stream.js";
import { SourceSessionStore } from "../server/source-sessions.js";
import type {
  SourceInvestigationDriver,
  ToolLoopReply,
  ToolResultPayload,
} from "../server/source-investigation.js";
import { SOURCE_CPI_SAMPLE } from "../shared/cpi-sample.js";

const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);

/** 脚本化驱动器：三轮固定对话，产出与真实编排结构一致的最小汇总。 */
function scriptedDriver(): SourceInvestigationDriver {
  const reply = (text: string, calls: ToolLoopReply["calls"]): ToolLoopReply => ({
    model: "fixture/model",
    usage: { inputTokens: 10, outputTokens: 5 },
    text,
    calls,
    truncated: false,
  });
  let round = 0;
  return {
    model: "fixture/model",
    async start() {
      return reply("先检索资料库。", [
        { id: "c1", name: "search_source_library", input: { metric: "全国居民消费价格", period: "2025-12", scope: "全国" } },
      ]);
    },
    async resume() {
      return reply("补充后继续检索。", [
        { id: "c2", name: "search_source_library", input: { metric: "全国居民消费价格", period: "2025-12", scope: "全国" } },
      ]);
    },
    async continue(_results: ToolResultPayload[]) {
      round += 1;
      if (round < 2) {
        return reply("比对数值。", [
          { id: "c3", name: "compare_values", input: { left: 0.8, right: 0.2, unit: "%" } },
        ]);
      }
      return reply("汇总。", [
        { id: "c4", name: "report_source_finding", input: { claims: [], citations: [], rewrites: [] } },
      ]);
    },
    async finalize() {
      return reply("结束。", []);
    },
  };
}

function streamApp() {
  const app = createApp({
    settingsStore: {
      read: async () => ({
        activeProvider: "openai-responses" as const,
        providers: {
          "openai-responses": { baseUrl: "https://example.test/v1", model: "fixture/model", apiKey: "fixture-key" },
          anthropic: { baseUrl: "https://example.test/v1", model: "fixture/model", apiKey: "" },
        },
      }),
      write: async () => {},
    },
    investigationDriverFactory: () => scriptedDriver(),
  });
  return app;
}

/** 把 SSE 响应体切成事件帧，便于逐条断言。 */
function parseFrames(text: string): Array<{ event: string; data: Record<string, unknown> }> {
  return text
    .split("\n\n")
    .map((frame) => frame.trim())
    .filter(Boolean)
    .flatMap((frame) => {
      const event = frame.split("\n").find((line) => line.startsWith("event:"))?.slice(6).trim() ?? "";
      const data = frame.split("\n").find((line) => line.startsWith("data:"))?.slice(5).trim();
      if (!data) return [];
      return [{ event, data: JSON.parse(data) as Record<string, unknown> }];
    });
}

describe("流式调查路由", () => {
  it("挂载后按阶段推送事件并以 final 收口", async () => {
    const app = streamApp();
    const response = await request(app)
      .post("/api/source-audit/investigate/stream")
      .field("caption", SOURCE_CPI_SAMPLE.caption)
      .attach("image", pngBytes, { filename: "cpi.png", contentType: "image/png" })
      .expect(200);

    expect(response.headers["content-type"]).toContain("text/event-stream");
    expect(response.headers["x-accel-buffering"]).toBe("no");
    const frames = parseFrames(response.text);
    const stages = frames.filter((frame) => frame.event === "stage").map((frame) => frame.data.stage);
    expect(stages).toContain("planning");
    expect(stages).toContain("done");
    const finals = frames.filter((frame) => frame.event === "final");
    expect(finals).toHaveLength(1);
    expect(finals[0].data.investigation).toBeTruthy();
  });

  it("与 JSON 初查共用同一套输入校验", async () => {
    const app = streamApp();
    await request(app).post("/api/source-audit/investigate/stream").field("caption", "").expect(400);
    await request(app)
      .post("/api/source-audit/investigate/stream")
      .field("caption", "比上月上涨 0.8%")
      .expect(400);
    await request(app)
      .post("/api/source-audit/investigate/stream")
      .field("caption", "比上月上涨 0.8%")
      .attach("image", Buffer.from("not-an-image"), { filename: "x.txt", contentType: "text/plain" })
      .expect(415);
  });

  it("工具结果逐条推送并累计预算", async () => {
    const app = streamApp();
    const response = await request(app)
      .post("/api/source-audit/investigate/stream")
      .field("caption", SOURCE_CPI_SAMPLE.caption)
      .attach("image", pngBytes, { filename: "cpi.png", contentType: "image/png" })
      .expect(200);
    const frames = parseFrames(response.text);
    const results = frames.filter((frame) => frame.event === "tool-result");
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].data.used).toBe(1);
    expect(results[0].data.budget).toBe(6);
    const calls = frames.filter((frame) => frame.event === "tool-call");
    expect(calls.length).toBeGreaterThan(0);
  });
});

describe("流式驱动器装饰器", () => {
  it("透传返回值，不改变编排结果", async () => {
    const emitted: string[] = [];
    const inner = scriptedDriver();
    const wrapped = createStreamingDriverWrapper(inner, (event) => emitted.push(event.event));
    const directReply = await scriptedDriver().start();
    const wrappedReply = await wrapped.start();
    expect(wrappedReply).toEqual(directReply);
    expect(emitted).toContain("stage");
    expect(emitted).toContain("tool-call");
  });

  it("把工具名映射到调查阶段", () => {
    expect(stageForTool("search_source_library")).toBe("searching");
    expect(stageForTool("compare_values")).toBe("comparing");
    expect(stageForTool("clarify")).toBe("clarifying");
    expect(stageForTool("report_source_finding")).toBe("verifying");
  });
});

describe("流式路由的会话接续", () => {
  it("流式初查后签发 investigationId，可据其补证恢复", async () => {
    const store = new SourceSessionStore();
    const app = createApp({
      sessionStore: store,
      settingsStore: {
        read: async () => ({
          activeProvider: "openai-responses" as const,
          providers: {
            "openai-responses": { baseUrl: "https://example.test/v1", model: "fixture/model", apiKey: "fixture-key" },
            anthropic: { baseUrl: "https://example.test/v1", model: "fixture/model", apiKey: "" },
          },
        }),
        write: async () => {},
      },
      investigationDriverFactory: () => scriptedDriver(),
    });
    const response = await request(app)
      .post("/api/source-audit/investigate/stream")
      .field("caption", SOURCE_CPI_SAMPLE.caption)
      .attach("image", pngBytes, { filename: "cpi.png", contentType: "image/png" })
      .expect(200);
    const finalFrame = parseFrames(response.text).find((frame) => frame.event === "final");
    const investigation = finalFrame?.data.investigation as { investigationId?: string } | undefined;
    expect(investigation?.investigationId).toBeTruthy();
    expect(store.get(investigation?.investigationId as string)).toBeTruthy();
  });
});
