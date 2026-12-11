/**
 * 实时核验事件流：把服务端 SSE 的 data 帧解析成结构化事件，再折叠成时间线状态。
 *
 * 三条边界写在这里，不靠调用方记得：
 * 1. 解析永不抛：坏帧、半帧、未知字段都返回 null 或安全默认值，页面照常跑。
 * 2. 折叠是纯函数：reduceTimeline 不改旧状态，返回新对象，Vue 的响应式才不会丢事件。
 * 3. 不碰 DOM、不发请求：服务端测试（无 DOM lib）可以直接 import 这个模块。
 */
import { TOOL_LABELS, type SourceInvestigationResult } from "../shared/source-audit.js";

/** 单次核验的工具调用预算，与服务端一致。 */
export const DEFAULT_TOOL_BUDGET = 6;

/** 服务端会发的阶段值，顺序即页面刻度的顺序（error 是终点异常分支）。 */
export type SourceStreamStage =
  | "planning"
  | "searching"
  | "comparing"
  | "clarifying"
  | "verifying"
  | "done"
  | "error";

export const STAGE_LABELS: Record<SourceStreamStage, string> = {
  planning: "规划中",
  searching: "检索资料",
  comparing: "比对数值",
  clarifying: "请求确认",
  verifying: "核对证据",
  done: "已完成",
  error: "出错",
};

/** 页面刻度用的主线阶段：请求确认只是比对过程中的一次追问，不单独占格。 */
export const STAGE_ORDER: SourceStreamStage[] = ["planning", "searching", "comparing", "verifying", "done"];

export const STAGE_METER_LABELS: Record<string, string> = {
  planning: "规划",
  searching: "检索",
  comparing: "比对",
  verifying: "校验",
  done: "完成",
};

export interface StageStreamEvent {
  type: "stage";
  at: number;
  stage: SourceStreamStage;
  label: string;
}

export interface ToolCallStreamEvent {
  type: "tool-call";
  at: number;
  round: number;
  tool: string;
  label: string;
  inputSummary: string;
  detail: string;
  used: number;
  budget: number;
}

export interface ToolResultStreamEvent {
  type: "tool-result";
  at: number;
  round: number;
  tool: string;
  ok: boolean;
  resultSummary: string;
  used: number;
  budget: number;
}

export interface FinalStreamEvent {
  type: "final";
  at: number;
  investigation: SourceInvestigationResult;
}

/** 失败前一条调用的结局：ok 已执行 / rejected 未执行 / failed 工具报错 / interrupted 我方已发出但没等到结果。 */
export type StreamTraceStatus = "ok" | "rejected" | "failed" | "interrupted";

/**
 * 失败前已经发出的工具调用，字段与服务端 SourceStreamTraceItem 逐字对齐。
 *
 * 这里刻意不复用 shared 的 ToolTraceEvent：那个是成功结果里的轨迹（有 stopReason 语义、
 * 耗时必有值），而失败前的调用可能根本没等到结果，durationMs 为 null 才是真实情况。
 */
export interface StreamTraceItem {
  round: number;
  order: number;
  tool: string;
  label: string;
  inputSummary: string;
  detail: string;
  status: StreamTraceStatus;
  resultSummary: string;
  /** 没等到结果时为 null：中断的调用没有耗时可言。 */
  durationMs: number | null;
}

export interface ErrorStreamEvent {
  type: "error";
  at: number;
  code: string;
  message: string;
  httpStatus: number;
  /** 中断时最后观测到的阶段；一次 stage 都没发过时为 null。 */
  phase: SourceStreamStage | null;
  /** 失败前已经发出的调用，按发出顺序；没有就是空数组（字段不省略）。 */
  trace: StreamTraceItem[];
}

export type StreamEvent =
  | StageStreamEvent
  | ToolCallStreamEvent
  | ToolResultStreamEvent
  | FinalStreamEvent
  | ErrorStreamEvent;

export type StreamEventType = StreamEvent["type"];

const STREAM_EVENT_TYPES: StreamEventType[] = ["stage", "tool-call", "tool-result", "final", "error"];

function isStage(value: unknown): value is SourceStreamStage {
  return (
    value === "planning" ||
    value === "searching" ||
    value === "comparing" ||
    value === "clarifying" ||
    value === "verifying" ||
    value === "done" ||
    value === "error"
  );
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asBudget(value: unknown): number {
  const parsed = asNumber(value, DEFAULT_TOOL_BUDGET);
  return parsed > 0 ? Math.round(parsed) : DEFAULT_TOOL_BUDGET;
}

function asTraceStatus(value: unknown): StreamTraceStatus | null {
  return value === "ok" || value === "rejected" || value === "failed" || value === "interrupted" ? value : null;
}

/** 阶段不认识就当没观测到：编一个阶段比留空更容易误导。 */
function asPhase(value: unknown): SourceStreamStage | null {
  return isStage(value) ? value : null;
}

/**
 * 解析一条失败前的调用。tool 缺失或状态写了非法值就整条丢掉（宁可少一条，也不猜）；
 * 状态字段干脆没给时按 interrupted——对方没等到结果，我方也不许说它成功。
 */
function asTraceItem(value: unknown): StreamTraceItem | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const tool = asString(record.tool);
  if (!tool) return null;
  const declared = record.status;
  if (declared !== undefined && declared !== null && asTraceStatus(declared) === null) return null;
  return {
    round: Math.max(0, Math.round(asNumber(record.round, 0))),
    order: Math.max(0, Math.round(asNumber(record.order, 0))),
    tool,
    label: asString(record.label) || TOOL_LABELS[tool] || tool,
    inputSummary: asString(record.inputSummary),
    detail: asString(record.detail),
    status: asTraceStatus(declared) ?? "interrupted",
    resultSummary: asString(record.resultSummary),
    durationMs: typeof record.durationMs === "number" && Number.isFinite(record.durationMs) ? record.durationMs : null,
  };
}

/** trace 永远拿到数组：非数组（含字段缺失）当空。 */
function asTraceList(value: unknown): StreamTraceItem[] {
  if (!Array.isArray(value)) return [];
  const items: StreamTraceItem[] = [];
  for (const entry of value) {
    const item = asTraceItem(entry);
    if (item) items.push(item);
  }
  return items;
}

/**
 * 解析一条 data 帧里的 JSON。任何不认识的东西都返回 null，
 * 调用方据此跳过——一条坏事件不该让整场核验的界面停住。
 */
export function parseStreamEvent(raw: string): StreamEvent | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;

  const record = parsed as Record<string, unknown>;
  const type = record.type;
  if (typeof type !== "string" || !STREAM_EVENT_TYPES.includes(type as StreamEventType)) return null;
  const at = Math.max(0, asNumber(record.at, 0));

  if (type === "stage") {
    if (!isStage(record.stage)) return null;
    const label = asString(record.label) || STAGE_LABELS[record.stage];
    return { type: "stage", at, stage: record.stage, label };
  }

  if (type === "tool-call") {
    const tool = asString(record.tool);
    if (!tool) return null;
    return {
      type: "tool-call",
      at,
      round: Math.max(0, Math.round(asNumber(record.round, 0))),
      tool,
      label: asString(record.label) || TOOL_LABELS[tool] || tool,
      inputSummary: asString(record.inputSummary),
      detail: asString(record.detail),
      used: Math.max(0, Math.round(asNumber(record.used, 0))),
      budget: asBudget(record.budget),
    };
  }

  if (type === "tool-result") {
    const tool = asString(record.tool);
    if (!tool) return null;
    return {
      type: "tool-result",
      at,
      round: Math.max(0, Math.round(asNumber(record.round, 0))),
      tool,
      ok: record.ok !== false,
      resultSummary: asString(record.resultSummary),
      used: Math.max(0, Math.round(asNumber(record.used, 0))),
      budget: asBudget(record.budget),
    };
  }

  if (type === "final") {
    const investigation = record.investigation;
    if (!investigation || typeof investigation !== "object") return null;
    return { type: "final", at, investigation: investigation as SourceInvestigationResult };
  }

  // 逐字段重建：漏掉哪个字段，它就会在这里静默消失，服务端和单测都发现不了。
  return {
    type: "error",
    at,
    code: asString(record.code) || "SOURCE_INVESTIGATION_FAILED",
    message: asString(record.message) || "这次核验没有完成。",
    httpStatus: Math.round(asNumber(record.httpStatus, 500)),
    phase: asPhase(record.phase),
    trace: asTraceList(record.trace),
  };
}

const FRAME_SEPARATOR = /\r?\n\r?\n/;

/**
 * 按空行切帧，返回完整的帧和还没收全的尾巴。
 * 尾部残段必须留在 rest 里等下一个 chunk，否则跨块的事件会丢。
 */
export function readSseFrames(buffer: string): { frames: string[]; rest: string } {
  if (typeof buffer !== "string" || buffer.length === 0) return { frames: [], rest: "" };
  const frames: string[] = [];
  let cursor = 0;

  while (cursor < buffer.length) {
    const slice = buffer.slice(cursor);
    const match = FRAME_SEPARATOR.exec(slice);
    if (!match || typeof match.index !== "number") break;
    frames.push(slice.slice(0, match.index));
    cursor += match.index + match[0].length;
  }

  return { frames, rest: buffer.slice(cursor) };
}

/** 从一帧里取 data: 行的内容（不写 event: 行，统一用 data 里的 type）。 */
export function extractSseData(frame: string): string | null {
  if (typeof frame !== "string" || !frame) return null;
  const parts: string[] = [];
  for (const line of frame.split(/\r?\n/)) {
    if (!line || line.startsWith(":")) continue;
    if (!line.startsWith("data:")) continue;
    const value = line.slice(5);
    parts.push(value.startsWith(" ") ? value.slice(1) : value);
  }
  if (parts.length === 0) return null;
  const joined = parts.join("\n").trim();
  return joined ? joined : null;
}

/** 一次把缓冲里的完整帧解析成事件，顺手把残段交回去。 */
export function parseSseBuffer(buffer: string): { events: StreamEvent[]; rest: string } {
  const { frames, rest } = readSseFrames(buffer);
  const events: StreamEvent[] = [];
  for (const frame of frames) {
    const data = extractSseData(frame);
    if (!data) continue;
    const event = parseStreamEvent(data);
    if (event) events.push(event);
  }
  return { events, rest };
}

export type TimelineStepKind = "tool-call" | "tool-result" | "stage";
export type TimelineStepStatus = "active" | "done" | "error";

export interface TimelineStep {
  /** 同一轮同一工具调用与结果合并成一步，id 稳定，列表不会跳。 */
  id: string;
  kind: TimelineStepKind;
  label: string;
  detail: string;
  status: TimelineStepStatus;
  /** 相对请求开始的时间偏移（毫秒）。 */
  at: number;
  /** 有结果时才有耗时。 */
  durationMs: number | null;
  tool: string | null;
  round: number | null;
}

export interface TimelineBudget {
  used: number;
  total: number;
}

export interface TimelineError {
  code: string;
  message: string;
  httpStatus: number;
  /** 中断时最后观测到的阶段；服务端没给就是 null。 */
  phase: SourceStreamStage | null;
  /** 失败前已经发出的调用；服务端没给这一项时是空数组。 */
  trace: StreamTraceItem[];
}

export interface TimelineState {
  stage: SourceStreamStage | null;
  stageLabel: string;
  round: number;
  steps: TimelineStep[];
  budget: TimelineBudget;
  final: SourceInvestigationResult | null;
  error: TimelineError | null;
  startedAt: number | null;
  finishedAt: number | null;
}

export function createTimelineState(total: number = DEFAULT_TOOL_BUDGET): TimelineState {
  return {
    // 初始就站在「规划中」：页面一打开读者就该看到流程从哪一步开始，而不是一片空白。
    stage: "planning",
    stageLabel: STAGE_LABELS.planning,
    round: 0,
    steps: [],
    budget: { used: 0, total: total > 0 ? total : DEFAULT_TOOL_BUDGET },
    final: null,
    error: null,
    startedAt: null,
    finishedAt: null,
  };
}

function stepId(round: number, tool: string): string {
  return round + ":" + tool;
}

function withBudget(state: TimelineState, used: number, total: number): TimelineBudget {
  return {
    used: Math.max(state.budget.used, Math.max(0, used)),
    total: total > 0 ? total : state.budget.total,
  };
}

function finishOpenSteps(steps: TimelineStep[], status: TimelineStepStatus, at: number): TimelineStep[] {
  let changed = false;
  const next = steps.map((step) => {
    if (step.status !== "active") return step;
    changed = true;
    return { ...step, status, durationMs: step.durationMs ?? Math.max(0, at - step.at) };
  });
  return changed ? next : steps;
}

/**
 * 把一条事件折叠进时间线。永远返回新对象，旧状态一个字段都不动。
 */
export function reduceTimeline(state: TimelineState, event: StreamEvent): TimelineState {
  const startedAt = state.startedAt ?? event.at;

  if (event.type === "stage") {
    const terminal = event.stage === "done" || event.stage === "error";
    return {
      ...state,
      stage: event.stage,
      stageLabel: event.label,
      startedAt,
      finishedAt: terminal ? (state.finishedAt ?? event.at) : state.finishedAt,
      steps:
        event.stage === "done"
          ? finishOpenSteps(state.steps, "done", event.at)
          : event.stage === "error"
            ? finishOpenSteps(state.steps, "error", event.at)
            : state.steps,
    };
  }

  if (event.type === "tool-call") {
    const id = stepId(event.round, event.tool);
    const existing = state.steps.findIndex((step) => step.id === id);
    const step: TimelineStep = {
      id,
      kind: "tool-call",
      label: event.label,
      detail: event.detail || event.inputSummary,
      status: "active",
      at: event.at,
      durationMs: null,
      tool: event.tool,
      round: event.round,
    };
    const steps = existing >= 0 ? state.steps.map((item, index) => (index === existing ? step : item)) : [...state.steps, step];
    return {
      ...state,
      round: Math.max(state.round, event.round),
      steps,
      budget: withBudget(state, event.used, event.budget),
      startedAt,
    };
  }

  if (event.type === "tool-result") {
    const id = stepId(event.round, event.tool);
    const existing = state.steps.findIndex((step) => step.id === id);
    const status: TimelineStepStatus = event.ok ? "done" : "error";
    const label = TOOL_LABELS[event.tool] || event.tool;

    if (existing >= 0) {
      const steps = state.steps.map((item, index) =>
        index === existing
          ? {
              ...item,
              status,
              detail: event.resultSummary || item.detail,
              durationMs: Math.max(0, event.at - item.at),
            }
          : item,
      );
      return {
        ...state,
        round: Math.max(state.round, event.round),
        steps,
        budget: withBudget(state, event.used, event.budget),
        startedAt,
      };
    }

    // 只收到结果没收到调用（例如页面中途接入）：补一条已完成步骤，别让过程断档。
    const step: TimelineStep = {
      id,
      kind: "tool-result",
      label,
      detail: event.resultSummary,
      status,
      at: event.at,
      durationMs: 0,
      tool: event.tool,
      round: event.round,
    };
    return {
      ...state,
      round: Math.max(state.round, event.round),
      steps: [...state.steps, step],
      budget: withBudget(state, event.used, event.budget),
      startedAt,
    };
  }

  if (event.type === "final") {
    return {
      ...state,
      stage: state.stage === "error" ? state.stage : "done",
      stageLabel: state.stage === "error" ? state.stageLabel : STAGE_LABELS.done,
      final: event.investigation,
      steps: finishOpenSteps(state.steps, "done", event.at),
      budget: {
        used: Math.max(state.budget.used, event.investigation.toolCallsUsed ?? 0),
        total: state.budget.total,
      },
      startedAt,
      finishedAt: state.finishedAt ?? event.at,
    };
  }

  return {
    ...state,
    stage: "error",
    stageLabel: STAGE_LABELS.error,
    error: {
      code: event.code,
      message: event.message,
      httpStatus: event.httpStatus,
      phase: event.phase,
      trace: event.trace,
    },
    steps: finishOpenSteps(state.steps, "error", event.at),
    startedAt,
    finishedAt: state.finishedAt ?? event.at,
  };
}

/** 事件流是否已到终点（拿到结果或出错）。 */
export function isTimelineFinished(state: TimelineState): boolean {
  return state.final !== null || state.error !== null;
}

/** 主线阶段在刻度里的位置；请求确认归到「比对」这一格。 */
export function stageMeterIndex(stage: SourceStreamStage | null): number {
  if (!stage) return -1;
  if (stage === "clarifying") return STAGE_ORDER.indexOf("comparing");
  return STAGE_ORDER.indexOf(stage);
}

/** 服务端工具名，只有这两个会在摘要里分别计数。 */
const SEARCH_TOOL = "search_source_library";
const COMPARE_TOOL = "compare_values";

/** 结束后的一行摘要：「3 次检索 · 1 次比对 · 已校验 2 条引用」。 */
export function buildTimelineSummary(state: TimelineState): string {
  const calls = state.steps.filter((step) => step.kind === "tool-call");
  const searches = calls.filter((step) => step.tool === SEARCH_TOOL).length;
  const comparisons = calls.filter((step) => step.tool === COMPARE_TOOL).length;
  const citations = state.final?.acceptedCitations?.length ?? 0;

  if (calls.length === 0 && citations === 0) return "这次没有工具调用记录";

  const parts: string[] = [];
  if (searches > 0) parts.push(searches + " 次检索");
  if (comparisons > 0) parts.push(comparisons + " 次比对");
  if (citations > 0) parts.push("已校验 " + citations + " 条引用");
  if (parts.length === 0) parts.push(calls.length + " 次工具调用");
  return parts.join(" · ");
}
