import { beginModelWork } from "./model-admission.js";
import OpenAI from "openai";
import multer, { MulterError } from "multer";
import type { Express, NextFunction, Request, Response } from "express";
import { createAnthropicMessagesRequester } from "./anthropic-messages.js";
import {
  AnthropicSourceInvestigationDriver,
  REQUEST_TIMEOUT_MS,
  ResponsesSourceInvestigationDriver,
  SourceInvestigationError,
  runSourceInvestigation,
  type ResponsesRequester,
  type SourceInvestigationDriver,
  type ToolLoopReply,
  type ToolResultPayload,
} from "./source-investigation.js";
import { SOURCE_INVESTIGATION_PROMPT } from "./source-prompt.js";
import { COMPARE_TOOL_NAME, CLARIFY_TOOL_NAME, REPORT_TOOL_NAME, SEARCH_TOOL_NAME } from "./source-tools.js";
import { activeProviderConfig, createModelSettingsStore } from "./model-settings.js";
import { SourceSessionStore, inputFingerprint } from "./source-sessions.js";
import { createAuditSourceSearch } from "./source-library-config.js";
import {
  TOOL_CALLS_PER_INVESTIGATION,
  TOOL_CALLS_PER_ROUND,
  TOOL_LABELS,
  type SourceInvestigationResult,
} from "../shared/source-audit.js";
import type { AppOptions, UploadedChartImage } from "./app.js";

/** 调查过程中的阶段：前端据此显示「正在做什么」，不承载任何结论。 */
export type SourceStreamStage =
  | "planning"
  | "searching"
  | "comparing"
  | "clarifying"
  | "verifying"
  | "done"
  | "error";

export interface SourceStreamEventBase {
  type: string;
  /** 事件产生时刻（毫秒时间戳），用于前端排序与显示耗时。 */
  at: number;
}

export interface SourceStreamStageEvent extends SourceStreamEventBase {
  type: "stage";
  stage: SourceStreamStage;
  round: number;
  label: string;
}

export interface SourceStreamToolCallEvent extends SourceStreamEventBase {
  type: "tool-call";
  round: number;
  order: number;
  id: string;
  name: string;
  /**
   * 与 name 同值的别名：前端解析器（web/investigation-events.ts）按 record.tool 取工具名，
   * 缺了它整条调用会被丢弃。name 保留给排障用，两个字段一起发。
   */
  tool: string;
  label: string;
  /** 输入摘要：单行、最多 120 字符；空输入是空串。 */
  inputSummary: string;
  /** 行动理由：模型为什么调这个工具，用固定文案说明，不让模型自由发挥。 */
  detail: string;
  /** 发出这次调用时已经完成的工具调用次数。 */
  used: number;
  /** 单次调查的工具调用上限，供前端画预算条。 */
  budget: number;
}

export interface SourceStreamToolResultEvent extends SourceStreamEventBase {
  type: "tool-result";
  round: number;
  order: number;
  id: string;
  name: string;
  /** 与 name 同值：前端解析器按 record.tool 取工具名，缺了它整条结果会被丢弃。 */
  tool: string;
  label: string;
  status: "ok" | "rejected" | "failed";
  /** 成功与否的布尔口径：前端按 record.ok !== false 判断步骤是否完成。 */
  ok: boolean;
  resultSummary: string;
  durationMs: number;
  used: number;
  /** 与 budget 同值，保留旧字段名不改前端已有的消费方。 */
  total: number;
  /** 单次调查的工具调用上限，供前端画预算条。 */
  budget: number;
}

export interface SourceStreamFinalEvent extends SourceStreamEventBase {
  type: "final";
  investigation: SourceInvestigationResult;
}

export interface SourceStreamErrorEvent extends SourceStreamEventBase {
  type: "error";
  code: string;
  message: string;
}

export type SourceStreamEvent =
  | SourceStreamStageEvent
  | SourceStreamToolCallEvent
  | SourceStreamToolResultEvent
  | SourceStreamFinalEvent
  | SourceStreamErrorEvent;

const STAGE_LABELS: Record<SourceStreamStage, string> = {
  planning: "正在计划要核对的材料",
  searching: "正在检索资料库",
  comparing: "正在比较数值",
  clarifying: "正在向你确认口径",
  verifying: "正在核对结论",
  done: "调查完成",
  error: "调查中断",
};

/** 工具失败时区分「没被执行」和「执行中出错」：前者是拒绝，后者是失败。 */
const REJECTION_MARKERS = ["未执行", "不符合要求", "预算", "上限"];

/**
 * 每个工具固定一句「模型为什么调它」。行动理由是界面文案，不让模型自由生成：
 * 模型自己写的话不可控，也可能把内部推理或提示词细节带进界面。
 */
const TOOL_REASON_LABELS: Record<string, string> = {
  [SEARCH_TOOL_NAME]: "模型要在收录资料库里找与主张相关的来源。",
  [COMPARE_TOOL_NAME]: "模型要把主张和资料里的数值放在一起比较。",
  [CLARIFY_TOOL_NAME]: "模型需要你先确认口径才能继续。",
  [REPORT_TOOL_NAME]: "模型准备汇总结论。",
};
const DEFAULT_TOOL_REASON = "模型调用工具。";

/** 输入摘要最多这么长：时间线一行放得下，再长就没人看。 */
const INPUT_SUMMARY_MAX_LENGTH = 120;

function toolLabel(name: string): string {
  return TOOL_LABELS[name] ?? name;
}

function toolReason(name: string): string {
  return TOOL_REASON_LABELS[name] ?? DEFAULT_TOOL_REASON;
}

/**
 * 把工具入参压成单行短摘要。非字符串入参走 JSON.stringify（可能抛，循环引用时兜底），
 * 空入参给空串而不是「未提供」之类的噪声文案。
 */
function summarizeToolInput(input: unknown): string {
  let text = "";
  if (typeof input === "string") {
    text = input;
  } else if (input === null || input === undefined) {
    text = "";
  } else {
    try {
      text = JSON.stringify(input) ?? "";
    } catch {
      // 循环引用等无法序列化的入参：摘要缺失不影响事件本身。
      text = "";
    }
  }
  const singleLine = text.replace(/\s+/g, " ").trim();
  if (!singleLine) return "";
  return singleLine.length > INPUT_SUMMARY_MAX_LENGTH
    ? singleLine.slice(0, INPUT_SUMMARY_MAX_LENGTH) + "…"
    : singleLine;
}

function resultStatus(result: ToolResultPayload): "ok" | "rejected" | "failed" {
  if (!result.isError) return "ok";
  return REJECTION_MARKERS.some((marker) => result.output.includes(marker)) ? "rejected" : "failed";
}

/**
 * 工具输出可能是一整段 JSON（检索命中、数值比较），直接进事件会把整份材料塞给前端。
 * 这里只保留能让人看懂的短摘要；原始内容留在调查结果里。
 */
function summarizeToolOutput(output: string): string {
  const text = output.trim();
  if (!text) return "工具没有返回内容。";
  if (text.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) {
        return parsed.length === 0 ? "没有命中任何资料。" : `命中 ${parsed.length} 条资料。`;
      }
    } catch {
      // 不是完整 JSON 时按文本摘要处理，避免因为摘要失败而中断调查。
    }
  }
  const firstLine = (text.split("\n")[0] ?? "").trim();
  return firstLine.length > 140 ? `${firstLine.slice(0, 140)}…` : firstLine;
}

interface PendingToolCall {
  round: number;
  order: number;
  name: string;
  startedAt: number;
}

/**
 * 把既有驱动器包一层：每次模型调用前后补发阶段、工具调用与工具结果事件。
 * 只做观察，不改动回复内容与调用顺序，因此调查行为与不包一层完全一致。
 */
export function createStreamingDriverWrapper(
  inner: SourceInvestigationDriver,
  emit: (event: SourceStreamEvent) => void,
  signal?: AbortSignal,
): SourceInvestigationDriver {
  const pending = new Map<string, PendingToolCall>();
  let used = 0;
  let round = 0;

  function emitStage(stage: SourceStreamStage, roundValue: number): void {
    emit({ type: "stage", at: Date.now(), stage, round: roundValue, label: STAGE_LABELS[stage] });
  }

  function noteReply(reply: ToolLoopReply): void {
    round += 1;
    const executed = reply.calls.filter((call) => call.name !== REPORT_TOOL_NAME).slice(0, TOOL_CALLS_PER_ROUND);
    // 先报阶段再报调用：前端看到「正在检索」就知道下面的调用在干什么。
    if (executed.some((call) => call.name === SEARCH_TOOL_NAME)) emitStage("searching", round);
    if (executed.some((call) => call.name === COMPARE_TOOL_NAME)) emitStage("comparing", round);
    if (executed.some((call) => call.name === CLARIFY_TOOL_NAME)) emitStage("clarifying", round);
    reply.calls.forEach((call, index) => {
      if (call.name === REPORT_TOOL_NAME) return;
      const order = index + 1;
      pending.set(call.id, { round, order, name: call.name, startedAt: Date.now() });
      emit({
        type: "tool-call",
        at: Date.now(),
        round,
        order,
        id: call.id,
        name: call.name,
        tool: call.name,
        label: toolLabel(call.name),
        inputSummary: summarizeToolInput(call.input),
        detail: toolReason(call.name),
        // 调用还没执行，这里的 used 是「发调用时已完成几次」，结果帧才把它推进。
        used,
        budget: TOOL_CALLS_PER_INVESTIGATION,
      });
    });
  }

  function noteResults(results: ToolResultPayload[]): void {
    results.forEach((result, index) => {
      const record = pending.get(result.id);
      if (record) pending.delete(result.id);
      used = Math.min(TOOL_CALLS_PER_INVESTIGATION, used + 1);
      const status = resultStatus(result);
      emit({
        type: "tool-result",
        at: Date.now(),
        round: record?.round ?? round,
        order: record?.order ?? index + 1,
        id: result.id,
        name: result.name,
        tool: result.name,
        label: toolLabel(result.name),
        status,
        ok: status === "ok",
        resultSummary: summarizeToolOutput(result.output),
        durationMs: record ? Math.max(0, Date.now() - record.startedAt) : 0,
        used,
        total: TOOL_CALLS_PER_INVESTIGATION,
        budget: TOOL_CALLS_PER_INVESTIGATION,
      });
    });
  }

  const ensureActive = (): void => {
    if (signal?.aborted) {
      throw new SourceInvestigationError("timeout", { cause: signal.reason });
    }
  };

  return {
    get model(): string {
      return inner.model;
    },
    get requestRecords() {
      return inner.requestRecords;
    },
    async start(): Promise<ToolLoopReply> {
      ensureActive();
      round = 0;
      emitStage("planning", 0);
      const reply = await inner.start();
      noteReply(reply);
      return reply;
    },
    async resume(message: string): Promise<ToolLoopReply> {
      ensureActive();
      emitStage("clarifying", round + 1);
      const reply = await inner.resume(message);
      noteReply(reply);
      return reply;
    },
    async continue(results: ToolResultPayload[]): Promise<ToolLoopReply> {
      ensureActive();
      noteResults(results);
      const reply = await inner.continue(results);
      noteReply(reply);
      return reply;
    },
    async finalize(reason: string): Promise<ToolLoopReply> {
      ensureActive();
      emitStage("verifying", round + 1);
      const reply = await inner.finalize(reason);
      noteReply(reply);
      return reply;
    },
  };
}

export interface SourceStreamDeps {
  settingsStore?: AppOptions["settingsStore"];
  investigationDriverFactory?: AppOptions["investigationDriverFactory"];
  sessionStore?: SourceSessionStore;
}

export const SOURCE_STREAM_PATH = "/api/source-audit/investigate/stream";

const CAPTION_MAX_LENGTH = 400;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MODEL_NOT_CONFIGURED_MESSAGE =
  "来源核验需要调用模型选择工具。请前往模型设置页填写地址、模型名和 API Key。";

/** 与 server/app.ts 保持一致：只看文件头部的魔数，不信上传声明的 content-type。 */
function detectImageMime(buffer: Buffer): UploadedChartImage["mimeType"] | null {
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return "image/png";
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  return null;
}

/** 与 server/app.ts 共用同一份资料库与检索模式判定，防止流式主路径漏接 37 份扩展库。 */
function sourceSearch() {
  return createAuditSourceSearch();
}

function describeFailure(error: unknown): { code: string; message: string } {
  if (error instanceof SourceInvestigationError && error.kind === "timeout") {
    return { code: "SOURCE_INVESTIGATION_TIMEOUT", message: "来源调查超时。请稍后重试或换用更小的图片。" };
  }
  if (error instanceof SourceInvestigationError && error.kind === "invalid-output") {
    return { code: "SOURCE_INVESTIGATION_INVALID", message: "模型返回的调查结果无法安全使用。请重试。" };
  }
  return { code: "SOURCE_INVESTIGATION_FAILED", message: "暂时无法完成来源调查，请稍后重试。" };
}

/** SSE 帧：event 行给 EventSource 分流，data 行只放单行 JSON（字符串内不带换行）。 */
function frameOf(event: SourceStreamEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

/**
 * 注册流式调查路由。
 *
 * 只做「怎么把同一份调查过程边跑边播出去」，不改变调查本身的判定：
 * 驱动器仍由既有工厂或既有默认实现构造，runSourceInvestigation 仍是唯一编排入口。
 * 校验失败（配文/图片/密钥）在开流之前就以普通 JSON 返回，前端好按状态码提示。
 */
export function registerSourceStreamRoute(app: Express, deps: SourceStreamDeps = {}): void {
  const settingsStore = deps.settingsStore ?? createModelSettingsStore();
  const sessionStore = deps.sessionStore ?? new SourceSessionStore();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  });

  // 上传错误就地处理成与既有接口一致的 JSON，不把 multer 错误推进全站错误中间件。
  function uploadSingle(request: Request, response: Response, next: NextFunction): void {
    upload.single("image")(request, response, (error: unknown) => {
      if (!error) {
        next();
        return;
      }
      if (error instanceof MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
          response.status(413).json({ error: { code: "IMAGE_TOO_LARGE", message: "图片不能超过 5 MB。" } });
          return;
        }
        response.status(400).json({ error: { code: "INVALID_UPLOAD", message: "图片上传没有完成，请重试。" } });
        return;
      }
      next(error);
    });
  }

  app.post(SOURCE_STREAM_PATH, uploadSingle, async (request: Request, response: Response) => {
    const caption = typeof request.body?.caption === "string" ? request.body.caption.trim() : "";
    if (!caption) {
      response.status(400).json({ error: { code: "CAPTION_REQUIRED", message: "请填写要核对的配文，至少一句话。" } });
      return;
    }
    if (caption.length > CAPTION_MAX_LENGTH) {
      response.status(400).json({ error: { code: "CAPTION_TOO_LONG", message: "配文请控制在 400 字以内。" } });
      return;
    }
    if (!request.file) {
      response.status(400).json({ error: { code: "IMAGE_REQUIRED", message: "请选择一张 PNG、JPG 或 WebP 图片。" } });
      return;
    }
    const mimeType = detectImageMime(request.file.buffer);
    if (!mimeType) {
      response.status(415).json({
        error: { code: "UNSUPPORTED_IMAGE", message: "图片内容无法识别，请使用 PNG、JPG 或 WebP。" },
      });
      return;
    }

    const image: UploadedChartImage = { buffer: request.file.buffer, mimeType };
    let settings;
    try {
      settings = await settingsStore.read();
    } catch {
      // 设置读不出来等同于没配置：给出可操作的提示，不开流也不调用模型。
      response.status(503).json({ error: { code: "MODEL_NOT_CONFIGURED", message: MODEL_NOT_CONFIGURED_MESSAGE } });
      return;
    }
    const { provider, config } = activeProviderConfig(settings);
    if (!config.apiKey.trim()) {
      response.status(503).json({ error: { code: "MODEL_NOT_CONFIGURED", message: MODEL_NOT_CONFIGURED_MESSAGE } });
      return;
    }

    let closed = false;
    const abortController = new AbortController();
    // Node 18+/24 下 request.close 在请求体读完即触发；必须监听 response.close 并区分是否已正常结束。
    response.on("close", () => {
      if (!response.writableEnded) {
        closed = true;
        abortController.abort(new Error("client-disconnected"));
      }
    });

    if (!beginModelWork(response)) return;
    response.status(200);
    response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    response.setHeader("Cache-Control", "no-cache, no-transform");
    response.setHeader("Connection", "keep-alive");
    response.setHeader("X-Accel-Buffering", "no");
    response.flushHeaders();

    // 客户端走了就闭嘴：不再写响应、不再发错误事件，也不让写盘异常变成未捕获异常。
    const emit = (event: SourceStreamEvent): void => {
      if (closed || response.writableEnded) return;
      try {
        response.write(frameOf(event));
      } catch {
        closed = true;
        abortController.abort(new Error("response-write-failed"));
      }
    };

    let streamSignal: AbortSignal | undefined = abortController.signal;
    try {
      const createAbortableAnthropic = () => (body: Parameters<ReturnType<typeof createAnthropicMessagesRequester>>[0]) =>
        createAnthropicMessagesRequester(config, {
          timeoutMs: REQUEST_TIMEOUT_MS,
          fetchImpl: (input, init) => {
            const signal = streamSignal && init?.signal
              ? AbortSignal.any([init.signal, streamSignal])
              : (streamSignal ?? init?.signal);
            return fetch(input, { ...init, redirect: "error", signal });
          },
        })(body);
      const createAbortableResponses = (): ResponsesRequester => {
        const client = new OpenAI({
          apiKey: config.apiKey,
          baseURL: config.baseUrl,
          timeout: REQUEST_TIMEOUT_MS,
          maxRetries: 0,
        });
        return (parameters) => client.responses.create(
          parameters,
          streamSignal ? { signal: streamSignal } : undefined,
        );
      };
      const baseDriver: SourceInvestigationDriver = deps.investigationDriverFactory
        ? deps.investigationDriverFactory(settings, image, caption)
        : provider === "anthropic"
          ? new AnthropicSourceInvestigationDriver(
            config,
            image,
            caption,
            SOURCE_INVESTIGATION_PROMPT,
            createAbortableAnthropic(),
          )
          : new ResponsesSourceInvestigationDriver(
            config,
            image,
            caption,
            SOURCE_INVESTIGATION_PROMPT,
            createAbortableResponses(),
          );
      const driver = createStreamingDriverWrapper(baseDriver, emit, abortController.signal);

      const investigation: SourceInvestigationResult = await runSourceInvestigation(driver, {
        caption,
        search: sourceSearch(),
      });

      // 会话只保存无响应闭包的 baseDriver，防止已关闭 HTTP Response 滞留内存 30 分钟。
      const fingerprint = inputFingerprint(image.buffer, caption);
      const investigationId = sessionStore.create({ fingerprint, driver: baseDriver, result: investigation });
      investigation.investigationId = investigationId;
      investigation.inputFingerprint = fingerprint;

      const finalEvent: SourceStreamFinalEvent = { type: "final", at: Date.now(), investigation };
      emit({
        type: "stage",
        at: Date.now(),
        stage: "done",
        round: investigation.rounds,
        label: STAGE_LABELS.done,
      });
      emit(finalEvent);
    } catch (error) {
      if (closed || response.writableEnded) return;
      console.warn("流式来源调查失败。");
      const failure = describeFailure(error);
      emit({ type: "error", at: Date.now(), code: failure.code, message: failure.message });
    } finally {
      streamSignal = undefined;
      if (!response.writableEnded) response.end();
    }
  });
}
