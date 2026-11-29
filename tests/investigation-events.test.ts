import { describe, expect, it } from "vitest";

import {
  buildTimelineSummary,
  createTimelineState,
  DEFAULT_TOOL_BUDGET,
  extractSseData,
  isTimelineFinished,
  parseSseBuffer,
  parseStreamEvent,
  readSseFrames,
  reduceTimeline,
  stageMeterIndex,
  STAGE_LABELS,
  STAGE_ORDER,
} from "../web/investigation-events.js";

/** 一条最小可用的 final 事件载荷：连接层只关心它是不是对象。 */
const FINAL_PAYLOAD = { claims: [], conclusions: [] } as unknown as Record<string, unknown>;

describe("parseStreamEvent", () => {
  it("解析阶段事件并补上中文标签", () => {
    const event = parseStreamEvent(JSON.stringify({ type: "stage", stage: "searching", at: 120 }));

    expect(event).not.toBeNull();
    expect(event?.type).toBe("stage");
    if (event?.type === "stage") {
      expect(event.stage).toBe("searching");
      expect(event.label).toBe(STAGE_LABELS.searching);
      expect(event.at).toBe(120);
    }
  });

  it("解析工具调用事件，缺省预算按 6 次算", () => {
    const event = parseStreamEvent(
      JSON.stringify({ type: "tool-call", round: 2, tool: "search_source_library", inputSummary: "居民消费价格" }),
    );

    expect(event?.type).toBe("tool-call");
    if (event?.type === "tool-call") {
      expect(event.round).toBe(2);
      expect(event.budget).toBe(DEFAULT_TOOL_BUDGET);
      // 服务端没给 label 时用 TOOL_LABELS 的中文名兜底，绝不把英文工具名露给读者。
      expect(event.label.length).toBeGreaterThan(0);
      expect(event.label).toBe("检索资料库");
    }
  });

  it("非法 JSON、非对象、未知类型一律返回 null 而不抛", () => {
    expect(parseStreamEvent("{")).toBeNull();
    expect(parseStreamEvent("")).toBeNull();
    expect(parseStreamEvent("null")).toBeNull();
    expect(parseStreamEvent("[]")).toBeNull();
    expect(parseStreamEvent(JSON.stringify({ type: "heartbeat" }))).toBeNull();
  });

  it("阶段值不在白名单里时返回 null", () => {
    expect(parseStreamEvent(JSON.stringify({ type: "stage", stage: "thinking" }))).toBeNull();
  });

  it("tool-call 缺工具名时返回 null，避免时间线上出现空步骤", () => {
    expect(parseStreamEvent(JSON.stringify({ type: "tool-call", round: 1 }))).toBeNull();
    expect(parseStreamEvent(JSON.stringify({ type: "tool-call", round: 1, tool: "" }))).toBeNull();
  });

  it("final 事件保留 investigation 对象", () => {
    const event = parseStreamEvent(JSON.stringify({ type: "final", at: 900, investigation: FINAL_PAYLOAD }));

    expect(event?.type).toBe("final");
    if (event?.type === "final") {
      expect(event.investigation).toStrictEqual(FINAL_PAYLOAD);
    }
  });

  it("error 事件宽松读取错误码与文案", () => {
    const event = parseStreamEvent(
      JSON.stringify({ type: "error", code: "SOURCE_INVESTIGATION_TIMEOUT", message: "超时了", httpStatus: 504 }),
    );

    expect(event?.type).toBe("error");
    if (event?.type === "error") {
      expect(event.code).toBe("SOURCE_INVESTIGATION_TIMEOUT");
      expect(event.message).toBe("超时了");
      expect(event.httpStatus).toBe(504);
    }
  });
});

describe("readSseFrames", () => {
  it("按空行切分并把半截帧留在 rest 里", () => {
    const chunk = 'data: {"type":"stage","stage":"planning"}\n\ndata: {"type":"stage","sta';

    const first = readSseFrames(chunk);

    expect(first.frames).toHaveLength(1);
    expect(first.frames[0]).toContain("planning");
    expect(first.rest).toBe('data: {"type":"stage","sta');
  });

  it("把上一个 rest 拼到下一块开头，跨块的事件不丢", () => {
    const pending = 'data: {"type":"stage","sta';
    const rest = 'ge":"searching"}\n\n';

    const joined = readSseFrames(pending + rest);

    expect(joined.frames).toHaveLength(1);
    expect(joined.rest).toBe("");
    const event = parseStreamEvent(extractSseData(joined.frames[0]) ?? "");
    expect(event?.type).toBe("stage");
    if (event?.type === "stage") expect(event.stage).toBe("searching");
  });

  it("兼容 CRLF 分隔符", () => {
    const result = readSseFrames('data: {"type":"stage","stage":"done"}\r\n\r\n');

    expect(result.frames).toHaveLength(1);
    expect(result.rest).toBe("");
  });
});

describe("extractSseData", () => {
  it("跳过注释行并去掉 data: 后的一个空格", () => {
    expect(extractSseData(': keep-alive\ndata: {"type":"stage"}')).toBe('{"type":"stage"}');
  });

  it("没有 data 行时返回 null", () => {
    expect(extractSseData(": ping")).toBeNull();
  });
});

describe("parseSseBuffer", () => {
  it("一次解析多条完整事件，并把残帧交回调用方", () => {
    const buffer =
      'data: {"type":"stage","stage":"planning"}\n\n' +
      'data: {"type":"tool-call","round":1,"tool":"search_library"}\n\n' +
      'data: {"type":"stage","stage":"sea';

    const { events, rest } = parseSseBuffer(buffer);

    expect(events).toHaveLength(2);
    expect(events[0]?.type).toBe("stage");
    expect(events[1]?.type).toBe("tool-call");
    expect(rest.startsWith("data: ")).toBe(true);
  });
});

describe("reduceTimeline", () => {
  it("初始状态是空的规划阶段，预算取默认 6 次", () => {
    const state = createTimelineState();

    expect(state.stage).toBe("planning");
    expect(state.steps).toHaveLength(0);
    expect(state.budget).toEqual({ used: 0, total: DEFAULT_TOOL_BUDGET });
    expect(state.final).toBeNull();
    expect(state.error).toBeNull();
    expect(state.finishedAt).toBeNull();
  });

  it("阶段事件推进当前阶段且不改动原状态", () => {
    const before = createTimelineState();
    const event = parseStreamEvent(JSON.stringify({ type: "stage", stage: "comparing", at: 200 }));

    const after = reduceTimeline(before, event as NonNullable<typeof event>);

    expect(before.stage).toBe("planning");
    expect(after.stage).toBe("comparing");
    expect(after.stageLabel).toBe(STAGE_LABELS.comparing);
    // 折叠返回新对象，旧状态一个字段都不该被改写。
    expect(after).not.toBe(before);
    expect(before.stage).toBe("planning");
    expect(before.stageLabel).toBe(STAGE_LABELS.planning);
    expect(before.steps).toHaveLength(0);
  });

  it("工具调用与返回合成同一个步骤，并累积预算", () => {
    const call = parseStreamEvent(
      JSON.stringify({
        type: "tool-call",
        round: 1,
        tool: "search_library",
        label: "检索资料库",
        inputSummary: "全国居民消费价格",
        at: 100,
        used: 1,
      }),
    );
    const result = parseStreamEvent(
      JSON.stringify({ type: "tool-result", round: 1, tool: "search_library", ok: true, resultSummary: "命中 3 条", at: 420, used: 1 }),
    );

    const afterCall = reduceTimeline(createTimelineState(), call as NonNullable<typeof call>);
    expect(afterCall.steps).toHaveLength(1);
    expect(afterCall.steps[0]?.status).toBe("active");
    expect(afterCall.budget.used).toBe(1);

    const afterResult = reduceTimeline(afterCall, result as NonNullable<typeof result>);
    expect(afterResult.steps).toHaveLength(1);
    expect(afterResult.steps[0]?.status).toBe("done");
    expect(afterResult.steps[0]?.detail).toBe("命中 3 条");
    expect(afterResult.steps[0]?.durationMs).toBe(320);
  });

  it("失败的工工具返回标成 error", () => {
    const call = parseStreamEvent(JSON.stringify({ type: "tool-call", round: 3, tool: "compare_measures", at: 10 }));
    const failed = parseStreamEvent(
      JSON.stringify({ type: "tool-result", round: 3, tool: "compare_measures", ok: false, resultSummary: "没有找到对应口径", at: 60 }),
    );

    const state = reduceTimeline(
      reduceTimeline(createTimelineState(), call as NonNullable<typeof call>),
      failed as NonNullable<typeof failed>,
    );

    expect(state.steps[0]?.status).toBe("error");
  });

  it("缺失配对返回时补一条独立步骤，时间线不留空洞", () => {
    const stray = parseStreamEvent(
      JSON.stringify({ type: "tool-result", round: 2, tool: "read_source", ok: true, resultSummary: "已读取原文", at: 300 }),
    );

    const state = reduceTimeline(createTimelineState(), stray as NonNullable<typeof stray>);

    expect(state.steps).toHaveLength(1);
    expect(state.steps[0]?.kind).toBe("tool-result");
    expect(state.steps[0]?.status).toBe("done");
    expect(state.steps[0]?.durationMs).toBe(0);
  });

  it("final 事件收敛为完成态并记录结束时间", () => {
    const call = parseStreamEvent(JSON.stringify({ type: "tool-call", round: 1, tool: "search_library", at: 10 }));
    const pending = reduceTimeline(createTimelineState(), call as NonNullable<typeof call>);
    const done = parseStreamEvent(
      JSON.stringify({ type: "final", at: 1200, investigation: { ...FINAL_PAYLOAD, toolCallsUsed: 4 } }),
    );

    const state = reduceTimeline(pending, done as NonNullable<typeof done>);

    expect(state.stage).toBe("done");
    expect(state.final).not.toBeNull();
    expect(state.budget.used).toBe(4);
    expect(state.finishedAt).toBe(1200);
    expect(state.steps.every((step) => step.status !== "active")).toBe(true);
    expect(isTimelineFinished(state)).toBe(true);
  });

  it("error 事件写成错误态并保留错误码", () => {
    const event = parseStreamEvent(
      JSON.stringify({
        type: "error",
        code: "SOURCE_INVESTIGATION_FAILED",
        message: "调查没有完成",
        httpStatus: 500,
        at: 800,
      }),
    );

    const state = reduceTimeline(createTimelineState(), event as NonNullable<typeof event>);

    expect(state.stage).toBe("error");
    expect(state.error?.code).toBe("SOURCE_INVESTIGATION_FAILED");
    expect(state.error?.message).toBe("调查没有完成");
    expect(state.finishedAt).toBe(800);
    expect(isTimelineFinished(state)).toBe(true);
  });
});

describe("阶段刻度与摘要", () => {
  it("五个刻度按规划到完成排列，请求确认归入比对", () => {
    expect(STAGE_ORDER).toEqual(["planning", "searching", "comparing", "verifying", "done"]);
    expect(stageMeterIndex("planning")).toBe(0);
    expect(stageMeterIndex("clarifying")).toBe(stageMeterIndex("comparing"));
    expect(stageMeterIndex("verifying")).toBe(3);
  });

  it("摘要条把过程压成一行中文", () => {
    const withSearch = reduceTimeline(
      createTimelineState(),
      parseStreamEvent(JSON.stringify({ type: "tool-call", round: 1, tool: "search_source_library", at: 10 })) as never,
    );

    expect(buildTimelineSummary(withSearch)).toContain("1 次检索");
    expect(buildTimelineSummary(createTimelineState())).toBe("这次没有工具调用记录");
  });
});
