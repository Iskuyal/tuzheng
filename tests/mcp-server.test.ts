import { spawn } from "node:child_process";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  InvalidParamsError,
  attachStdioServer,
  createMessageParser,
  createProtocolHandler,
  type JsonRpcResponse,
  type ToolDefinition,
} from "../mcp/protocol.js";
import {
  buildLibraryManifest,
  checkAxisDistortionTool,
  mcpResources,
  mcpTools,
  searchOfficialSourcesTool,
  verifyNumericClaimTool,
} from "../mcp/tools.js";
import { SOURCE_LIBRARY } from "../shared/source-library.js";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SERVER_ENTRY = join(REPO_ROOT, "mcp", "server.ts");
const SUBPROCESS_TIMEOUT = 30_000;

interface ServerRun {
  stdout: string;
  stderr: string;
  responses: JsonRpcResponse[];
}

/** 端到端：把若干条 JSON-RPC 消息按 NDJSON 喂给真实子进程，收集 stdout/stderr。 */
function runServer(messages: unknown[]): Promise<ServerRun> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", "tsx", SERVER_ENTRY], {
      cwd: REPO_ROOT,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`子进程超时（${SUBPROCESS_TIMEOUT}ms 未结束）`));
    }, SUBPROCESS_TIMEOUT);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", () => {
      clearTimeout(timer);
      const responses = stdout
        .split("\n")
        .filter((line) => line.trim().length > 0)
        .map((line) => JSON.parse(line) as JsonRpcResponse);
      resolve({ stdout, stderr, responses });
    });

    for (const message of messages) child.stdin.write(`${JSON.stringify(message)}\n`);
    child.stdin.end();
  });
}

function resultOf(response: JsonRpcResponse | undefined): Record<string, unknown> {
  if (!response) throw new Error("缺少响应");
  if ("error" in response) throw new Error(`响应是错误：${JSON.stringify(response.error)}`);
  return response.result as Record<string, unknown>;
}

function contentTexts(response: JsonRpcResponse | undefined): string[] {
  const result = resultOf(response);
  const content = result.content;
  if (!Array.isArray(content)) throw new Error("结果里没有 content");
  return content.map((entry) => (entry as { text: string }).text);
}

/** 内存流版：逐段喂入任意切分的字节，验证状态机能拼出完整消息。 */
function runInMemory(chunks: string[]): { responses: JsonRpcResponse[]; written: string } {
  const input = new PassThrough();
  const output = new PassThrough();
  let written = "";
  output.setEncoding("utf8");
  output.on("data", (chunk: string) => {
    written += chunk;
  });
  const handler = createProtocolHandler({ tools: mcpTools, resources: mcpResources });
  const attached = attachStdioServer(handler, { input, output }, { log: () => {} });
  for (const chunk of chunks) attached.feedChunk(chunk);
  attached.close();
  const responses = written
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as JsonRpcResponse);
  return { responses, written };
}

describe("MCP 协议层（纯函数）", () => {
  const handler = createProtocolHandler({ tools: mcpTools, resources: mcpResources, log: () => {} });

  it("initialize 回显协议版本并公布 tools 与 resources 能力", () => {
    const response = resultOf(
      handler.handleMessage({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "0" } },
      }) as JsonRpcResponse,
    );
    expect(response.protocolVersion).toBe("2024-11-05");
    expect(response.capabilities).toEqual({ tools: {}, resources: {} });
    expect(response.serverInfo).toEqual({ name: "tuzheng-mcp", version: "0.1.0" });

    const echoed = resultOf(
      handler.handleMessage({
        jsonrpc: "2.0",
        id: 2,
        method: "initialize",
        params: { protocolVersion: "2025-06-18" },
      }) as JsonRpcResponse,
    );
    expect(echoed.protocolVersion).toBe("2025-06-18");
  });

  it("tools/list 给 3 个工具，resources/list 给语料清单资源", () => {
    const tools = resultOf(
      handler.handleMessage({ jsonrpc: "2.0", id: 3, method: "tools/list" }) as JsonRpcResponse,
    ).tools as Array<{ name: string }>;
    expect(tools.map((tool) => tool.name)).toEqual([
      "search_official_sources",
      "verify_numeric_claim",
      "check_axis_distortion",
    ]);

    const resources = resultOf(
      handler.handleMessage({ jsonrpc: "2.0", id: 4, method: "resources/list" }) as JsonRpcResponse,
    ).resources as Array<{ uri: string; mimeType: string }>;
    expect(resources.map((resource) => resource.uri)).toEqual(["tuzheng://library/manifest"]);
    expect(resources[0]?.mimeType).toBe("application/json");
  });

  it("通知不回响应，ping 回空对象", () => {
    expect(handler.handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
    const pong = resultOf(handler.handleMessage({ jsonrpc: "2.0", id: 5, method: "ping" }) as JsonRpcResponse);
    expect(pong).toEqual({});
  });

  it("未知方法 -32601、参数非法 -32602、坏 JSON 由传输层 -32700", () => {
    const unknown = handler.handleMessage({ jsonrpc: "2.0", id: 6, method: "no/such/method" }) as JsonRpcResponse;
    expect("error" in unknown && unknown.error.code).toBe(-32601);

    const badParams = handler.handleMessage({
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: { name: "search_official_sources", arguments: { limit: 99 } },
    }) as JsonRpcResponse;
    expect("error" in badParams && badParams.error.code).toBe(-32602);

    const unknownTool = handler.handleMessage({
      jsonrpc: "2.0",
      id: 8,
      method: "tools/call",
      params: { name: "nope", arguments: {} },
    }) as JsonRpcResponse;
    expect("error" in unknownTool && unknownTool.error.code).toBe(-32602);

    const { responses } = runInMemory(["{not json\n"]);
    expect(responses).toHaveLength(1);
    expect(responses[0] && "error" in responses[0] && responses[0].error.code).toBe(-32700);
  });

  it("工具内部业务失败走结果级 isError，而不是协议错误", () => {
    const response = handler.handleMessage({
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: { name: "check_axis_distortion", arguments: { firstValue: 98, secondValue: 100 } },
    }) as JsonRpcResponse;
    const result = resultOf(response);
    expect(result.isError).toBe(true);
    expect(Array.isArray(result.content)).toBe(true);
  });
});

describe("stdio 状态机", () => {
  it("半条消息留在缓冲中，下一次 feed 才完成", () => {
    const parser = createMessageParser();
    expect(parser.feed('{"jsonrpc":"2.0","id":1,"meth')).toEqual([]);
    expect(parser.pendingBytes()).toBeGreaterThan(0);
    expect(parser.feed('od":"ping"}\n')).toEqual(['{"jsonrpc":"2.0","id":1,"method":"ping"}']);
    expect(parser.pendingBytes()).toBe(0);
  });

  it("支持 Content-Length 封装，且按字节而不是字符切分中文正文", () => {
    const body = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "search_official_sources", arguments: { metric: "全国居民消费价格", period: "2025-12" } },
    });
    const frame = `Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n${body}`;
    const parser = createMessageParser();
    // 切成大量小片，确保不依赖 data 事件边界，也不会把多字节字符切错。
    const pieces = frame.match(/[\s\S]{1,7}/g) ?? [];
    const collected = pieces.flatMap((piece) => parser.feed(piece));
    expect(collected).toEqual([body]);
  });

  it("NDJSON 与 Content-Length 混流仍能逐条切出", () => {
    const flat = '{"jsonrpc":"2.0","id":1,"method":"ping"}\n';
    const body = '{"jsonrpc":"2.0","id":2,"method":"ping"}';
    const framed = `Content-Length: ${body.length}\r\n\r\n${body}`;
    const parser = createMessageParser();
    const messages = parser.feed(flat + framed + flat);
    expect(messages).toHaveLength(3);
    expect(messages[1]).toBe(body);
  });

  it("内存流挂载后可处理请求，日志不写输出流", () => {
    const { responses, written } = runInMemory([
      '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\n',
      '{"jsonrpc":"2.0","method":"notifications/initialized"}\n',
      '{"jsonrpc":"2.0","id":2,"method":"ping"}\n',
    ]);
    expect(responses).toHaveLength(2);
    expect(written).not.toContain("[tuzheng-mcp]");
  });
});

describe("MCP Server 端到端（子进程）", () => {
  it("initialize → tools/list → resources/list，且 stdout 只有合法 JSON-RPC", async () => {
    const run = await runServer([
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {} } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { jsonrpc: "2.0", id: 3, method: "resources/list" },
      { jsonrpc: "2.0", id: 4, method: "ping" },
    ]);

    // 通知不产生响应：5 条输入只得 4 条输出。
    expect(run.responses).toHaveLength(4);
    for (const line of run.stdout.split("\n").filter((entry) => entry.trim())) {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      expect(parsed.jsonrpc).toBe("2.0");
      expect(typeof parsed.id).toBe("number");
      expect("result" in parsed || "error" in parsed).toBe(true);
    }

    const tools = resultOf(run.responses[1]).tools as Array<{ name: string }>;
    expect(tools.map((tool) => tool.name)).toHaveLength(3);
    const resources = resultOf(run.responses[2]).resources as Array<{ uri: string }>;
    expect(resources[0]?.uri).toBe("tuzheng://library/manifest");

    // 日志只允许出现在 stderr。
    expect(run.stderr).toContain("tuzheng-mcp");
    expect(run.stdout).not.toContain("[tuzheng-mcp]");
  });

  it("search_official_sources 查 CPI 2025-12：含段落定位与 stats.gov.cn 官方链接", async () => {
    const run = await runServer([
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "search_official_sources",
          arguments: { metric: "全国居民消费价格", period: "2025-12", scope: "全国", terms: ["同比", "环比"] },
        },
      },
    ]);
    const response = run.responses[0];
    expect(response && "error" in response).toBe(false);
    const texts = contentTexts(response);
    expect(texts[0]).toContain("https://www.stats.gov.cn/");
    expect(texts[0]).toMatch(/段落 \d+\/\d+/);

    const payload = JSON.parse(texts[1] ?? "{}") as {
      hits: Array<{ sourceId: string; paragraph: { index: number; total: number; text: string } | null; fingerprint: string }>;
    };
    const cpi = payload.hits.find((hit) => hit.sourceId === "stats-cpi-2025-12");
    if (!cpi) throw new Error("缺少 stats-cpi-2025-12 命中");
    expect(cpi.paragraph?.index).toBeGreaterThanOrEqual(1);
    expect(cpi.paragraph?.total).toBeGreaterThanOrEqual(2);
    expect(cpi.fingerprint).toMatch(/^[0-9a-f]{16}$/);
  });

  it("verify_numeric_claim 检出「2025年12月环比上涨0.8%」与官方 0.2% 矛盾", async () => {
    const run = await runServer([
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "verify_numeric_claim",
          arguments: {
            claimText: "2025年12月，居民消费价格环比上涨0.8%",
            metric: "全国居民消费价格",
            period: "2025-12",
            scope: "全国",
            value: 0.8,
            basis: "month-on-month",
          },
        },
      },
    ]);
    const texts = contentTexts(run.responses[0]);
    expect(texts[0]).toContain("source-mismatch");
    expect(texts[0]).toContain("0.2%");
    expect(texts[0]).toContain("相差 0.6 个百分点");
    expect(texts[0]).toContain("https://www.stats.gov.cn/");

    const payload = JSON.parse(texts[1] ?? "{}") as {
      status: string;
      conclusion: { officialValue: number | null; difference: number | null };
      noApplicableSource: boolean;
    };
    expect(payload.status).toBe("source-mismatch");
    expect(payload.conclusion.officialValue).toBe(0.2);
    expect(payload.conclusion.difference).toBe(0.6);
    expect(payload.noApplicableSource).toBe(false);
  });

  it("verify_numeric_claim 对库外指标「核心CPI」明确停在无适用来源，不给出一致", async () => {
    const run = await runServer([
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "verify_numeric_claim",
          arguments: {
            claimText: "2025年12月，核心CPI同比上涨0.8%",
            metric: "核心CPI",
            period: "2025-12",
            scope: "全国",
            value: 0.8,
            basis: "year-on-year",
          },
        },
      },
    ]);
    const texts = contentTexts(run.responses[0]);
    expect(texts[0]).toContain("无适用来源，停止结论");
    expect(texts[0]).toContain("source-pending");
    expect(texts[0]).not.toContain("source-match");

    const payload = JSON.parse(texts[1] ?? "{}") as { status: string; noApplicableSource: boolean; hits: unknown[] };
    expect(payload.status).toBe("source-pending");
    expect(payload.noApplicableSource).toBe(true);
    expect(payload.hits).toHaveLength(0);
  });

  it("check_axis_distortion 对 98／100 且轴起点 95 判定 misleading-risk", async () => {
    const run = await runServer([
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "check_axis_distortion",
          arguments: { firstValue: 98, secondValue: 100, axisMin: 95, unit: "%" },
        },
      },
    ]);
    const texts = contentTexts(run.responses[0]);
    expect(texts[0]).toContain("misleading-risk");
    const payload = JSON.parse(texts[1] ?? "{}") as {
      level: string;
      fromZeroRatio: number | null;
      onAxisRatio: number | null;
      amplification: number | null;
      summary: string;
    };
    expect(payload.level).toBe("misleading-risk");
    expect(payload.fromZeroRatio).toBe(1.02);
    expect(payload.onAxisRatio).toBe(1.67);
    expect(payload.amplification).toBe(1.64);
    expect(payload.summary.length).toBeGreaterThan(0);
  });

  it("resources/read 读语料清单：合法 JSON 且每条都有 fingerprint", async () => {
    const run = await runServer([
      { jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri: "tuzheng://library/manifest" } },
    ]);
    const contents = resultOf(run.responses[0]).contents as Array<{ uri: string; mimeType: string; text: string }>;
    expect(contents).toHaveLength(1);
    expect(contents[0]?.mimeType).toBe("application/json");
    const manifest = JSON.parse(contents[0]?.text ?? "{}") as {
      sourceCount: number;
      entries: Array<{ sourceId: string; fingerprint: string; url: string; supersededBy: unknown }>;
    };
    expect(manifest.sourceCount).toBe(SOURCE_LIBRARY.length);
    expect(manifest.entries).toHaveLength(SOURCE_LIBRARY.length);
    for (const entry of manifest.entries) {
      expect(entry.fingerprint).toMatch(/^[0-9a-f]{16}$/);
      expect(entry.url.startsWith("https://www.stats.gov.cn/")).toBe(true);
    }
    const retail = manifest.entries.find((entry) => entry.sourceId === "stats-retail-2026-07");
    expect(retail?.supersededBy).not.toBeNull();
  });
});

describe("工具层直接调用（不经协议）", () => {
  it("三个工具名与资源 URI 与协议层公布的一致", () => {
    expect(mcpTools.map((tool) => tool.name)).toEqual([
      "search_official_sources",
      "verify_numeric_claim",
      "check_axis_distortion",
    ]);
    expect(mcpResources.map((resource) => resource.uri)).toEqual(["tuzheng://library/manifest"]);
  });

  it("参数校验失败抛 InvalidParamsError（会被协议层转成 -32602）", () => {
    expect(() => searchOfficialSourcesTool.parse({ limit: 0 })).toThrow(InvalidParamsError);
    expect(() => verifyNumericClaimTool.parse({})).toThrow(InvalidParamsError);
    expect(() => checkAxisDistortionTool.parse({ firstValue: "98", secondValue: 100 })).toThrow(InvalidParamsError);
  });

  it("清单与资料库逐条对齐（ID、指纹、修订链）", () => {
    const manifest = buildLibraryManifest();
    expect(manifest.entries.map((entry) => entry.sourceId)).toEqual(SOURCE_LIBRARY.map((document) => document.id));
    expect(manifest.entries.map((entry) => entry.fingerprint)).toEqual(
      SOURCE_LIBRARY.map((document) => document.fingerprint),
    );
  });

  it("工具定义本身可被 tools/list 公布（含 inputSchema）", () => {
    for (const tool of mcpTools as ToolDefinition[]) {
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.description.length).toBeGreaterThan(10);
    }
  });
});
