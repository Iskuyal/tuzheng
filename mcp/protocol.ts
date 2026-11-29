/**
 * 轻量 MCP（Model Context Protocol）stdio 传输与分发层。
 *
 * 分三层，便于分别测试：
 * 1. `createMessageParser`：增量状态机，把任意切分的字节流切成一条条 JSON 文本；
 * 2. `createProtocolHandler`：纯函数式的 JSON-RPC 分发，输入消息对象、输出响应对象；
 * 3. `attachStdioServer`：把上面的东西挂到一对流上（测试里可用内存流，运行时用 stdin/stdout）。
 *
 * stdio 通道有两个铁律：stdout 只写 JSON-RPC 响应，日志一律走 stderr；
 * 任何一次 data 事件都不保证等于一整条消息，所以解析必须是可续的状态机。
 */

/** MCP 协议版本：请求带版本号时回显，否则用这个。 */
export const MCP_PROTOCOL_VERSION = "2024-11-05";
export const SERVER_NAME = "tuzheng-mcp";
export const SERVER_VERSION = "0.1.0";

export const JSON_RPC_ERROR = {
  parseError: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internalError: -32603,
} as const;

export type RequestId = string | number | null;

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: RequestId;
  method: string;
  params?: unknown;
}

export interface JsonRpcSuccessResponse {
  jsonrpc: "2.0";
  id: RequestId;
  result: unknown;
}

export interface JsonRpcErrorResponse {
  jsonrpc: "2.0";
  id: RequestId;
  error: { code: number; message: string; data?: unknown };
}

export type JsonRpcResponse = JsonRpcSuccessResponse | JsonRpcErrorResponse;

export interface ToolContent {
  type: "text";
  text: string;
}

/** 工具结果：业务上的失败用 `isError` 表达，仍是一次成功的协议调用。 */
export interface ToolResult {
  content: ToolContent[];
  isError?: boolean;
}

/**
 * 工具定义：`inputSchema` 供 `tools/list` 公布，`parse` 做真实校验，
 * 两者都放在工具自己身上，协议层不需要知道任何业务字段。
 */
export interface ToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** 入参不合法时抛 `InvalidParamsError`，由协议层转成 -32602。 */
  parse(raw: unknown): unknown;
  call(input: unknown): ToolResult;
}

export interface ResourceDefinition {
  uri: string;
  name: string;
  title?: string;
  description: string;
  mimeType: string;
  /** 返回资源正文（文本）。读取失败时抛 `ProtocolError`。 */
  read(): string;
}

export class ProtocolError extends Error {
  readonly code: number;
  readonly data?: unknown;

  constructor(code: number, message: string, data?: unknown) {
    super(message);
    this.name = "ProtocolError";
    this.code = code;
    this.data = data;
  }
}

export class InvalidParamsError extends ProtocolError {
  constructor(message: string, data?: unknown) {
    super(JSON_RPC_ERROR.invalidParams, message, data);
    this.name = "InvalidParamsError";
  }
}

export interface ProtocolHandlerOptions {
  tools: readonly ToolDefinition[];
  resources?: readonly ResourceDefinition[];
  protocolVersion?: string;
  serverName?: string;
  serverVersion?: string;
  /** 调试日志出口；不得传入写 stdout 的函数。 */
  log?: (line: string) => void;
}

export interface ProtocolHandler {
  /** 处理一条已解析的消息；通知与空批量返回 null。 */
  handleMessage(message: unknown): JsonRpcResponse | JsonRpcResponse[] | null;
  readonly toolNames: readonly string[];
  readonly resourceUris: readonly string[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createProtocolHandler(options: ProtocolHandlerOptions): ProtocolHandler {
  const tools = options.tools;
  const resources = options.resources ?? [];
  const log = options.log ?? (() => {});
  const defaultVersion = options.protocolVersion ?? MCP_PROTOCOL_VERSION;
  const serverName = options.serverName ?? SERVER_NAME;
  const serverVersion = options.serverVersion ?? SERVER_VERSION;

  const success = (id: RequestId, result: unknown): JsonRpcSuccessResponse => ({ jsonrpc: "2.0", id, result });

  const failure = (id: RequestId, code: number, message: string, data?: unknown): JsonRpcErrorResponse => ({
    jsonrpc: "2.0",
    id,
    error: { code, message, ...(data === undefined ? {} : { data }) },
  });

  function dispatch(request: JsonRpcRequest): unknown {
    const params = isPlainObject(request.params) ? request.params : {};
    switch (request.method) {
      case "initialize": {
        const requested = typeof params.protocolVersion === "string" && params.protocolVersion.trim()
          ? params.protocolVersion.trim()
          : defaultVersion;
        log(`initialize：客户端协议版本 ${requested}`);
        return {
          protocolVersion: requested,
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: serverName, version: serverVersion },
        };
      }
      case "ping":
        return {};
      case "tools/list":
        return {
          tools: tools.map((tool) => ({
            name: tool.name,
            title: tool.title,
            description: tool.description,
            inputSchema: tool.inputSchema,
          })),
        };
      case "tools/call": {
        const name = params.name;
        if (typeof name !== "string" || !name.trim()) {
          throw new InvalidParamsError("tools/call 需要字符串参数 name。");
        }
        const tool = tools.find((candidate) => candidate.name === name);
        if (!tool) {
          throw new InvalidParamsError(`未知工具：${name}`, { availableTools: tools.map((entry) => entry.name) });
        }
        const rawArguments = params.arguments === undefined ? {} : params.arguments;
        const input = tool.parse(rawArguments);
        const result = tool.call(input);
        log(`tools/call ${name} 完成${result.isError ? "（业务失败，isError）" : ""}`);
        return result;
      }
      case "resources/list":
        return {
          resources: resources.map((resource) => ({
            uri: resource.uri,
            name: resource.name,
            ...(resource.title ? { title: resource.title } : {}),
            description: resource.description,
            mimeType: resource.mimeType,
          })),
        };
      case "resources/read": {
        const uri = params.uri;
        if (typeof uri !== "string" || !uri.trim()) {
          throw new InvalidParamsError("resources/read 需要字符串参数 uri。");
        }
        const resource = resources.find((candidate) => candidate.uri === uri);
        if (!resource) {
          throw new InvalidParamsError(`资源不存在：${uri}`, { availableResources: resources.map((entry) => entry.uri) });
        }
        return { contents: [{ uri: resource.uri, mimeType: resource.mimeType, text: resource.read() }] };
      }
      default:
        throw new ProtocolError(JSON_RPC_ERROR.methodNotFound, `不支持的方法：${request.method}`);
    }
  }

  function handleSingle(message: unknown): JsonRpcResponse | null {
    if (!isPlainObject(message)) {
      return failure(null, JSON_RPC_ERROR.invalidRequest, "消息必须是 JSON-RPC 对象。");
    }
    const request = message as unknown as JsonRpcRequest;
    const id = request.id === undefined ? null : (request.id as RequestId);
    if (typeof request.method !== "string" || !request.method.trim()) {
      return failure(id, JSON_RPC_ERROR.invalidRequest, "缺少字符串字段 method。");
    }
    // 通知没有 id：照常记录，但不产生响应（initialized/cancelled 等）。
    if (request.id === undefined) {
      log(`收到通知 ${request.method}，不回响应`);
      return null;
    }
    try {
      return success(id, dispatch(request));
    } catch (error) {
      if (error instanceof ProtocolError) {
        log(`请求 ${request.method} 失败：${error.code} ${error.message}`);
        return failure(id, error.code, error.message, error.data);
      }
      const detail = error instanceof Error ? error.message : String(error);
      log(`请求 ${request.method} 内部错误：${detail}`);
      return failure(id, JSON_RPC_ERROR.internalError, `服务内部错误：${detail}`);
    }
  }

  return {
    handleMessage(message) {
      if (Array.isArray(message)) {
        if (message.length === 0) {
          return failure(null, JSON_RPC_ERROR.invalidRequest, "空的 JSON-RPC 批量请求。");
        }
        const responses = message
          .map((entry) => handleSingle(entry))
          .filter((entry): entry is JsonRpcResponse => entry !== null);
        return responses.length === 0 ? null : responses;
      }
      return handleSingle(message);
    },
    toolNames: tools.map((tool) => tool.name),
    resourceUris: resources.map((resource) => resource.uri),
  };
}

const HEADER_PREFIX = "content-length:";
/** 单条消息上限，防止误接二进制流时无限增长。 */
const DEFAULT_MAX_MESSAGE_BYTES = 8 * 1024 * 1024;

export interface MessageParser {
  /** 喂入一段文本，返回本次能切分出来的完整 JSON 文本（可能为空）。 */
  feed(chunk: string): string[];
  /** 丢弃残余缓冲。 */
  reset(): void;
  /** 还没凑成整条消息的残余字节数。 */
  pendingBytes(): number;
}

/**
 * stdio 消息状态机，同时接受两种封装：
 * - MCP 规范的 NDJSON（一行一条 JSON，优先）；
 * - LSP 风格的 `Content-Length: N\r\n\r\n{...}`。
 * 不依赖 data 事件的边界；半条消息留到下一次 feed 继续拼。
 */
export function createMessageParser(options: { maxMessageBytes?: number } = {}): MessageParser {
  const maxBytes = options.maxMessageBytes ?? DEFAULT_MAX_MESSAGE_BYTES;
  let buffer = "";

  /** 从 `start` 起取 `bytes` 个 UTF-8 字节对应的字符结束位置；不够时返回 -1。 */
  const endIndexForBytes = (text: string, start: number, bytes: number): number => {
    let consumed = 0;
    let index = start;
    while (index < text.length && consumed < bytes) {
      const codePoint = text.codePointAt(index) ?? 0;
      const width = codePoint > 0xffff ? 4 : codePoint > 0x7ff ? 3 : codePoint > 0x7f ? 2 : 1;
      if (consumed + width > bytes) return -1;
      consumed += width;
      index += codePoint > 0xffff ? 2 : 1;
    }
    return consumed === bytes ? index : -1;
  };

  /** 头部只写了一半（例如只到 `Content-Len`）时不能当成 NDJSON 行处理。 */
  const looksLikePartialHeader = (text: string): boolean => text.includes("\n") ? false : HEADER_PREFIX.startsWith(text.trimStart().toLocaleLowerCase());

  function feed(chunk: string): string[] {
    buffer += chunk;
    const messages: string[] = [];
    for (;;) {
      if (buffer.length === 0) break;
      if (buffer.length > maxBytes) {
        throw new ProtocolError(JSON_RPC_ERROR.parseError, `单条消息超过 ${maxBytes} 字节上限。`);
      }
      if (looksLikePartialHeader(buffer)) break;

      const trimmed = buffer.trimStart();
      if (trimmed.toLocaleLowerCase().startsWith(HEADER_PREFIX)) {
        const offset = buffer.length - trimmed.length;
        const sep = /\r?\n\r?\n/.exec(trimmed);
        if (!sep) break;
        const headerText = trimmed.slice(0, sep.index);
        const bodyStart = offset + sep.index + sep[0].length;
        const lengthMatch = /content-length\s*:\s*(\d+)/i.exec(headerText);
        if (!lengthMatch) {
          // 头部残缺：丢掉这个头部块，避免缓冲卡死。
          buffer = buffer.slice(bodyStart);
          continue;
        }
        const bodyLength = Number(lengthMatch[1]);
        const bodyEnd = endIndexForBytes(buffer, bodyStart, bodyLength);
        if (bodyEnd < 0) break;
        const body = buffer.slice(bodyStart, bodyEnd);
        buffer = buffer.slice(bodyEnd);
        if (body.trim()) messages.push(body);
        continue;
      }

      const newline = buffer.indexOf("\n");
      if (newline < 0) break;
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) messages.push(line);
    }
    return messages;
  }

  return {
    feed,
    reset() {
      buffer = "";
    },
    pendingBytes() {
      return Buffer.byteLength(buffer, "utf8");
    },
  };
}

export type OutputMode = "ndjson" | "content-length";

export interface StdioServerStreams {
  input: NodeJS.ReadableStream;
  output: NodeJS.WritableStream;
}

export interface StdioServerOptions {
  /** 日志出口：默认写 stderr，绝不写 stdout。 */
  log?: (line: string) => void;
  outputMode?: OutputMode;
  maxMessageBytes?: number;
}

export interface AttachedServer {
  /** 把一段原始文本推进状态机；返回本次写出的响应条数。 */
  feedChunk(chunk: string): number;
  close(): void;
}

/**
 * 把协议处理器挂到一对流上。所有异常都在这里收敛成 JSON-RPC 错误，
 * 保证 stdin 关闭或出现坏消息时进程不会带病退出。
 */
export function attachStdioServer(
  handler: ProtocolHandler,
  streams: StdioServerStreams,
  options: StdioServerOptions = {},
): AttachedServer {
  const log = options.log ?? ((line: string) => process.stderr.write(`[tuzheng-mcp] ${line}\n`));
  const outputMode = options.outputMode ?? "ndjson";
  const parser = createMessageParser({ maxMessageBytes: options.maxMessageBytes });
  let closed = false;

  const writeResponse = (response: JsonRpcResponse): void => {
    const payload = JSON.stringify(response);
    if (outputMode === "content-length") {
      streams.output.write(`Content-Length: ${Buffer.byteLength(payload, "utf8")}\r\n\r\n${payload}`);
      return;
    }
    streams.output.write(`${payload}\n`);
  };

  const handleRawText = (text: string): number => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      log(`收到无法解析的 JSON：${detail}`);
      writeResponse({
        jsonrpc: "2.0",
        id: null,
        error: { code: JSON_RPC_ERROR.parseError, message: `JSON 解析失败：${detail}` },
      });
      return 1;
    }
    const response = handler.handleMessage(parsed);
    if (response === null) return 0;
    if (Array.isArray(response)) {
      for (const entry of response) writeResponse(entry);
      return response.length;
    }
    writeResponse(response);
    return 1;
  };

  const feedChunk = (chunk: string): number => {
    let messages: string[];
    try {
      messages = parser.feed(chunk);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      log(`消息切分失败：${detail}`);
      writeResponse({ jsonrpc: "2.0", id: null, error: { code: JSON_RPC_ERROR.parseError, message: detail } });
      return 1;
    }
    let written = 0;
    for (const message of messages) written += handleRawText(message);
    return written;
  };

  const onData = (chunk: unknown): void => {
    if (closed) return;
    const text = typeof chunk === "string" ? chunk : Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
    feedChunk(text);
  };

  const onEnd = (): void => {
    log("stdin 已关闭，服务退出");
  };

  const onOutputError = (error: unknown): void => {
    log(`输出流出错：${error instanceof Error ? error.message : String(error)}`);
  };

  streams.input.setEncoding?.("utf8");
  streams.input.on("data", onData);
  streams.input.on("end", onEnd);
  streams.input.on("error", onOutputError);

  return {
    feedChunk,
    close() {
      if (closed) return;
      closed = true;
      streams.input.removeListener("data", onData);
      streams.input.removeListener("end", onEnd);
      streams.input.removeListener("error", onOutputError);
      parser.reset();
    },
  };
}
