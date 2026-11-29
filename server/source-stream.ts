import type { Express, Request, Response } from "express";
import multer, { MulterError } from "multer";
import {
  SourceInvestigationError,
  runSourceInvestigation,
  type SourceInvestigationDriver,
  type ToolLoopReply,
  type ToolResultPayload,
} from "./source-investigation.js";
import { SourceSessionStore, inputFingerprint } from "./source-sessions.js";
import { SOURCE_INVESTIGATION_PROMPT } from "./source-prompt.js";
import type { SourceHit, SourceInvestigationResult, ToolTraceEvent } from "../shared/source-audit.js";
import type { UploadedChartImage } from "./app.js";

/** 调查阶段：与前端时间线的胶囊一一对应，顺序即演播顺序。 */
export type StreamStage = "planning" | "searching" | "comparing" | "clarifying" | "verifying" | "done" | "error";

/** 一次 SSE 事件的载荷；`event` 字段同时是 EventSource 的事件名。 */
export interface StreamEvent {
  event: "stage" | "tool-call" | "tool-result" | "final" | "error";
  stage?: StreamStage;
  round?: number;
  order?: number;
  tool?: string;
  detail?: string;
  inputSummary?: string;
  resultSummary?: string;
  status?: ToolTraceEvent["status"];
  used?: number;
  budget?: number;
  investigation?: SourceInvestigationResult;
  code?: string;
  message?: string;
}

/** 工具名到调查阶段的映射：让「检索 → 比对 → 追问」在时间线上各自成段。 */
export function stageForTool(tool: string): StreamStage {
  if (tool === "search_source_library") return "searching";
  if (tool === "compare_values") return "comparing";
  if (tool === "clarify") return "clarifying";
  return "verifying";
}

/**
 * SSE 写出器：一次性把 `data: {...}\n\n` 刷给客户端。
 * 不缓冲、不合并事件——评委看到的就是编排器真实推进的每一步。
 */
export function createStreamEmitter(response: Response, options: { onDisconnected?: () => boolean } = {}) {
  const disconnected = options.onDisconnected ?? (() => response.writableEnded);
  return (event: StreamEvent): boolean => {
    if (disconnected()) return false;
    response.write(`event: ${event.event}\ndata: ${JSON.stringify(event)}\n\n`);
    return true;
  };
}

/**
 * 驱动器装饰器：包住真实驱动器，在每次模型调用与工具执行前后发出事件。
 * 只读透传，不改变返回值——装饰前后编排结果必须逐字节一致。
 */
export function createStreamingDriverWrapper(
  innerDriver: SourceInvestigationDriver,
  emit: (event: StreamEvent) => void,
  options: { budget?: number } = {},
): SourceInvestigationDriver {
  const budget = options.budget ?? 6;
  let used = 0;
  const emitReply = (reply: ToolLoopReply, phase: StreamStage, announceStage = true): ToolLoopReply => {
    if (announceStage) emit({ event: "stage", stage: phase });
    for (const call of reply.calls) {
      emit({
        event: "tool-call",
        round: undefined,
        tool: call.name,
        detail: reply.text ?? "",
        inputSummary: summarize(call.input),
      });
    }
    return reply;
  };
  return {
    get model() { return innerDriver.model; },
    get requestRecords() { return innerDriver.requestRecords; },
    async start() {
      // 规划阶段由这里宣告一次；回复本身不再重复宣告同一个 stage。
      emit({ event: "stage", stage: "planning" });
      return emitReply(await innerDriver.start(), "planning", false);
    },
    async resume(message: string) {
      emit({ event: "stage", stage: "clarifying" });
      return emitReply(await innerDriver.resume(message), "searching");
    },
    async continue(results: ToolResultPayload[]) {
      for (const result of results) {
        used += 1;
        emit({
          event: "tool-result",
          tool: result.name,
          status: result.isError ? "failed" : "ok",
          resultSummary: summarize(result.output),
          used,
          budget,
        });
      }
      return emitReply(await innerDriver.continue(results), "verifying");
    },
    async finalize(reason: string) {
      emit({ event: "stage", stage: "verifying" });
      return innerDriver.finalize(reason);
    },
  };
}

function summarize(value: unknown, maxLength = 160): string {
  if (value === null || value === undefined) return "（无参数）";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

/** 失败映射与 `POST /api/source-audit/investigate` 完全一致，只是改成走 SSE 的 error 事件。 */
function streamErrorEvent(error: unknown): StreamEvent {
  if (error instanceof SourceInvestigationError && error.kind === "timeout") {
    return { event: "error", code: "SOURCE_INVESTIGATION_TIMEOUT", message: "来源调查超时。请稍后重试或换用更小的图片。" };
  }
  if (error instanceof SourceInvestigationError && error.kind === "invalid-output") {
    return { event: "error", code: "SOURCE_INVESTIGATION_INVALID", message: "模型返回的调查结果无法安全使用。请重试。" };
  }
  return { event: "error", code: "SOURCE_INVESTIGATION_FAILED", message: "暂时无法完成来源调查，请稍后重试。" };
}

function detectImageMime(buffer: Buffer): "image/png" | "image/jpeg" | "image/webp" | null {
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

/** 与 `runSourceInvestigation` 的 `search` 选项同签名，由调用方决定走基础库还是扩展库。 */
export type StreamSearch = (query: {
  metric: string | null;
  period: string | null;
  scope: string | null;
  terms?: string[];
}) => SourceHit[];

export interface SourceStreamDeps {
  /** 与 JSON 路由共用同一个会话存储：流式初查后仍需能按 investigationId 补证恢复。 */
  sessionStore: SourceSessionStore;
  /** 取驱动器；与 JSON 路由使用同一工厂，保证流式与非流式是同一条编排路径。 */
  createDriver: (context: {
    image: UploadedChartImage;
    caption: string;
  }) => SourceInvestigationDriver | Promise<SourceInvestigationDriver>;
  /** 检索实现；缺省时由 runSourceInvestigation 用内置资料库检索。 */
  search?: StreamSearch;
  budget?: number;
}

/**
 * 注册 `POST /api/source-audit/investigate/stream`：与 JSON 初查同输入、同校验、同编排，
 * 只是把每一步用 SSE 推给前端。客户端断开即停写，不残留半个结论。
 */
export function registerSourceStreamRoute(app: Express, deps: SourceStreamDeps): void {
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

  app.post("/api/source-audit/investigate/stream", upload.single("image"), async (request: Request, response: Response) => {
    const caption = typeof request.body?.caption === "string" ? request.body.caption.trim() : "";
    const fail = (status: number, code: string, message: string) => {
      response.status(status).json({ error: { code, message } });
    };
    if (!caption) return fail(400, "CAPTION_REQUIRED", "请填写要核对的配文，至少一句话。");
    if (caption.length > 400) return fail(400, "CAPTION_TOO_LONG", "配文请控制在 400 字以内。");
    if (!request.file) return fail(400, "IMAGE_REQUIRED", "请选择一张 PNG、JPG 或 WebP 图片。");
    const mimeType = detectImageMime(request.file.buffer);
    if (!mimeType) return fail(415, "UNSUPPORTED_IMAGE", "图片内容无法识别，请使用 PNG、JPG 或 WebP。");

    response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    response.setHeader("Cache-Control", "no-cache, no-transform");
    response.setHeader("Connection", "keep-alive");
    // 反向代理（nginx / Vite proxy）默认会缓冲 SSE，必须显式关闭。
    response.setHeader("X-Accel-Buffering", "no");
    response.flushHeaders();

    let closed = false;
    // 断连判定挂在响应上：`request.on("close")` 在本进程里会随请求体读完就触发，
    // 那会把正常请求误判成已断开、一个事件都写不出去。
    response.on("close", () => { closed = true; });
    const emit = createStreamEmitter(response, { onDisconnected: () => closed || response.writableEnded });

    const image = { buffer: request.file.buffer, mimeType };
    try {
      const driver = await deps.createDriver({ image, caption });
      const streamingDriver = createStreamingDriverWrapper(driver, emit, { budget: deps.budget });
      const investigation = await runSourceInvestigation(streamingDriver, {
        caption,
        search: deps.search,
      });
      if (closed) return;
      const fingerprint = inputFingerprint(image.buffer, caption);
      const investigationId = deps.sessionStore.create({ fingerprint, driver, result: investigation });
      investigation.investigationId = investigationId;
      investigation.inputFingerprint = fingerprint;
      emit({ event: "stage", stage: "done" });
      emit({ event: "final", investigation, used: investigation.toolCallsUsed, budget: deps.budget });
    } catch (error) {
      if (error instanceof MulterError) throw error;
      if (closed) return;
      emit(streamErrorEvent(error));
    } finally {
      if (!response.writableEnded) response.end();
    }
  });
}

export { SOURCE_INVESTIGATION_PROMPT };
