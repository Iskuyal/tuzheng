/**
 * 图证 MCP Server 的协议层：JSON-RPC 2.0 编解码 + 方法分发。
 *
 * 读入时自动判别两种封装：
 * 1. NDJSON：一行一条 JSON-RPC 消息（MCP 官方 stdio 传输）；
 * 2. Content-Length 帧：`Content-Length: N\r\n\r\n{...}`（LSP 风格，手写脚本与部分客户端会用）。
 * 输出统一单行 NDJSON：process.stdout 上每一行都是一条可 JSON.parse 的消息。
 *
 * 这里只有协议，没有业务判断；三个工具与清单资源在 ./tools.ts。
 */

export const MCP_PROTOCOL_VERSION = "2024-11-05";
export const MCP_SERVER_NAME = "tuzheng-mcp";
export const MCP_SERVER_VERSION = "0.1.0";

/** JSON-RPC 2.0 与 MCP 用到的错误码。 */
export const JSON_RPC_ERROR_CODES = {
  parseError: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internalError: -32603,
} as const;

export type JsonRpcId = string | number | null;

export interface JsonRpcErrorObject {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: JsonRpcId;
  result?: unknown;
  error?: JsonRpcErrorObject;
}

export interface McpTextContent {
  type: "text";
  text: string;
}

/** tools/call 的返回体：content 至少一条文本；工具内部失败时 isError 为 true。 */
export interface McpToolResult {
  content: McpTextContent[];
  isError?: boolean;
  /** 同一份结果的机器可读版本，愿意解析结构的客户端可以直读。 */
  structuredContent?: unknown;
}

export interface McpTool {
  name: string;
  description: string;
  /** JSON Schema 子集，字段与 zod 校验保持一致。 */
  inputSchema: Record<string, unknown>;
  /** 自己校验入参；入参问题抛 InvalidParamsError（协议层转 -32602）。 */
  call(rawArguments: unknown): McpToolResult | Promise<McpToolResult>;
}

export interface McpResource {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
  /** 返回可 JSON 序列化的负载；协议层负责序列化成文本。 */
  read(): unknown | Promise<unknown>;
}

export interface McpServerInfo {
  name: string;
  version: string;
}

/** 入参非法：协议层回 -32602，不进入业务分支。 */
export class InvalidParamsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidParamsError";
  }
}

export interface MessageParseError {
  /** 无法解析的原始帧，便于客户端定位。 */
  raw: string;
  message: string;
}

export interface ParsedMessages {
  messages: unknown[];
  errors: MessageParseError[];
  /** 还没收全的尾部（帧不完整时留在缓冲区，等下一次输入）。 */
  rest: string;
}

const CONTENT_LENGTH_LINE = /^\s*content-length\s*:\s*(\d+)\s*$/i;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function describeJsonError(error: unknown): string {
  return `不是合法 JSON：${messageOf(error)}`;
}

/**
 * 从缓冲区里取出所有完整消息。两种封装自动判别：
 * 帧首行是 Content-Length: N 就按 UTF-8 字节长度切；否则按换行切 NDJSON。
 * 没读完的帧留在 rest；读完了但解析失败的帧进 errors，其余消息照常返回。
 */
export function parseMessages(input: string): ParsedMessages {
  const messages: unknown[] = [];
  const errors: MessageParseError[] = [];
  let rest = input;

  for (;;) {
    // 帧之间的空白（NDJSON 换行、CRLF 帧尾）不算消息。
    const leading = /^[\r\n\t ]+/.exec(rest);
    if (leading) rest = rest.slice(leading[0].length);
    if (!rest) break;

    const lineBreak = rest.search(/[\r\n]/);
    const firstLine = lineBreak === -1 ? rest : rest.slice(0, lineBreak);
    const header = CONTENT_LENGTH_LINE.exec(firstLine);

    if (header) {
      const crlfEnd = rest.indexOf("\r\n\r\n");
      const lfEnd = rest.indexOf("\n\n");
      const headerEnd = crlfEnd >= 0 ? crlfEnd : lfEnd;
      const bodyStart = crlfEnd >= 0 ? crlfEnd + 4 : lfEnd + 2;
      if (headerEnd < 0) break; // 头部还没读完

      const declaredBytes = Number(header[1]);
      const remainder = rest.slice(bodyStart);
      const buffer = Buffer.from(remainder, "utf8");
      if (buffer.length < declaredBytes) break; // 帧体还没收全

      const text = buffer.subarray(0, declaredBytes).toString("utf8");
      // 按字节切出来的长度换算回字符偏移，避免把后续帧吃掉。
      rest = remainder.slice(text.length);
      if (!text.trim()) {
        errors.push({ raw: text, message: "Content-Length 帧体为空。" });
        continue;
      }
      try {
        messages.push(JSON.parse(text));
      } catch (error) {
        errors.push({ raw: text, message: describeJsonError(error) });
      }
      continue;
    }

    // NDJSON：一行一条消息；没有换行说明这一行还没收全。
    if (lineBreak < 0) break;
    const line = rest.slice(0, lineBreak);
    rest = rest.slice(lineBreak + 1);
    if (!line.trim()) continue;
    try {
      messages.push(JSON.parse(line));
    } catch (error) {
      errors.push({ raw: line, message: describeJsonError(error) });
    }
  }

  return { messages, errors, rest };
}

/** 输出一律单行 NDJSON：多行会把只按换行切分的客户端喂坏。 */
export function encodeMessage(message: unknown): string {
  const text = JSON.stringify(message);
  if (text === undefined) throw new TypeError("JSON-RPC 消息必须是可序列化的对象。");
  return `${text}\n`;
}

export function errorResponse(id: JsonRpcId, code: number, message: string, data?: unknown): JsonRpcResponse {
  return {
    jsonrpc: "2.0",
    id,
    error: { code, message, ...(data === undefined ? {} : { data }) },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function idOf(message: Record<string, unknown>): JsonRpcId | undefined {
  const id = message.id;
  if (id === undefined) return undefined;
  if (typeof id === "string" || typeof id === "number" || id === null) return id;
  return null;
}

export interface McpDispatcherOptions {
  tools: readonly McpTool[];
  resources: readonly McpResource[];
  serverInfo?: McpServerInfo;
  protocolVersion?: string;
  /** 调试信息只允许走 stderr；默认写 process.stderr。 */
  log?: (line: string) => void;
}

export interface McpDispatcher {
  /** 返回 null 表示这条消息不需要回包（notification）。 */
  handle(raw: unknown): Promise<JsonRpcResponse | null>;
}

export interface McpHandshake {
  protocolVersion: string;
  capabilities: { tools: Record<string, unknown>; resources: Record<string, unknown> };
  serverInfo: McpServerInfo;
}

type DispatchOutcome =
  | { kind: "result"; result: unknown }
  | { kind: "response"; response: JsonRpcResponse | null }
  | { kind: "unknown-method" };

/**
 * 方法分发表：initialize / notifications/initialized / ping / tools/* / resources/*。
 * 未知方法回 -32601，入参非法回 -32602，工具内部抛错回 isError 结果体（不是协议错误）。
 */
export function createMcpDispatcher(options: McpDispatcherOptions): McpDispatcher {
  const log = options.log ?? ((line: string) => process.stderr.write(`[tuzheng-mcp] ${line}\n`));
  const serverInfo = options.serverInfo ?? { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION };
  const protocolVersion = options.protocolVersion ?? MCP_PROTOCOL_VERSION;
  const tools = new Map(options.tools.map((tool) => [tool.name, tool]));
  const resources = new Map(options.resources.map((resource) => [resource.uri, resource]));

  const handshake: McpHandshake = {
    protocolVersion,
    capabilities: { tools: {}, resources: {} },
    serverInfo,
  };

  async function callTool(params: unknown): Promise<JsonRpcResponse | null> {
    if (!isRecord(params) || typeof params.name !== "string") {
      return errorResponse(null, JSON_RPC_ERROR_CODES.invalidParams, "tools/call 需要 params.name（工具名）与可选 params.arguments。");
    }
    const tool = tools.get(params.name);
    if (!tool) {
      return errorResponse(null, JSON_RPC_ERROR_CODES.invalidParams, `未知工具「${params.name}」；可用工具见 tools/list。`);
    }
    try {
      const result = await tool.call(params.arguments ?? {});
      return { jsonrpc: "2.0", id: null, result };
    } catch (error) {
      if (error instanceof InvalidParamsError) {
        return errorResponse(null, JSON_RPC_ERROR_CODES.invalidParams, error.message);
      }
      const detail = messageOf(error);
      log(`工具 ${tool.name} 执行失败：${detail}`);
      return {
        jsonrpc: "2.0",
        id: null,
        result: {
          isError: true,
          content: [{ type: "text", text: `工具 ${tool.name} 执行失败：${detail}` }],
        },
      };
    }
  }

  async function readResource(params: unknown): Promise<JsonRpcResponse | null> {
    if (!isRecord(params) || typeof params.uri !== "string") {
      return errorResponse(null, JSON_RPC_ERROR_CODES.invalidParams, "resources/read 需要 params.uri。");
    }
    const resource = resources.get(params.uri);
    if (!resource) {
      return errorResponse(null, JSON_RPC_ERROR_CODES.invalidParams, `未知资源「${params.uri}」；可用资源见 resources/list。`);
    }
    const payload = await resource.read();
    return {
      jsonrpc: "2.0",
      id: null,
      result: {
        contents: [{ uri: resource.uri, mimeType: resource.mimeType, text: JSON.stringify(payload, null, 2) }],
      },
    };
  }

  async function dispatch(method: string, params: unknown): Promise<DispatchOutcome> {
    switch (method) {
      case "initialize":
        return { kind: "result", result: handshake };
      case "ping":
        return { kind: "result", result: {} };
      case "tools/list":
        return {
          kind: "result",
          result: {
            tools: options.tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              inputSchema: tool.inputSchema,
            })),
          },
        };
      case "resources/list":
        return {
          kind: "result",
          result: {
            resources: options.resources.map((resource) => ({
              uri: resource.uri,
              name: resource.name,
              description: resource.description,
              mimeType: resource.mimeType,
            })),
          },
        };
      case "tools/call":
        return { kind: "response", response: await callTool(params) };
      case "resources/read":
        return { kind: "response", response: await readResource(params) };
      default:
        return { kind: "unknown-method" };
    }
  }

  return {
    async handle(raw: unknown): Promise<JsonRpcResponse | null> {
      if (!isRecord(raw)) {
        return errorResponse(null, JSON_RPC_ERROR_CODES.invalidRequest, "JSON-RPC 消息必须是对象。");
      }
      const id = idOf(raw);
      if (raw.jsonrpc !== "2.0") {
        return errorResponse(id ?? null, JSON_RPC_ERROR_CODES.invalidRequest, 'jsonrpc 字段必须是 "2.0"。');
      }
      if (typeof raw.method !== "string" || !raw.method) {
        return errorResponse(id ?? null, JSON_RPC_ERROR_CODES.invalidRequest, "缺少 method。");
      }
      const method = raw.method;

      // notification：没有 id 就不回包（notifications/initialized 走这里）。
      if (id === undefined) return null;

      let outcome: DispatchOutcome;
      try {
        outcome = await dispatch(method, raw.params);
      } catch (error) {
        return errorResponse(id, JSON_RPC_ERROR_CODES.internalError, `内部错误：${messageOf(error)}`);
      }

      if (outcome.kind === "unknown-method") {
        return errorResponse(id, JSON_RPC_ERROR_CODES.methodNotFound, `未知方法「${method}」。`);
      }
      if (outcome.kind === "response") {
        if (!outcome.response) return null;
        return { ...outcome.response, id };
      }
      return { jsonrpc: "2.0", id, result: outcome.result };
    },
  };
}

/** 把一行输入变成回包文本；解析失败的帧合成一条 -32700 回包，保证客户端能看见错误。 */
export async function handleInputChunk(
  dispatcher: McpDispatcher,
  chunk: string,
): Promise<{ output: string; rest: string }> {
  const parsed = parseMessages(chunk);
  const lines: string[] = [];
  for (const error of parsed.errors) {
    lines.push(encodeMessage(errorResponse(null, JSON_RPC_ERROR_CODES.parseError, `${error.message}（原始帧：${error.raw.slice(0, 200)}）`)));
  }
  for (const message of parsed.messages) {
    const response = await dispatcher.handle(message);
    if (response) lines.push(encodeMessage(response));
  }
  return { output: lines.join(""), rest: parsed.rest };
}
