import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { afterAll, describe, expect, it } from "vitest";
import {
  createMcpDispatcher,
  encodeMessage,
  InvalidParamsError,
  parseMessages,
  type McpTool,
  type JsonRpcResponse,
} from "../mcp/protocol.js";
import { MCP_RESOURCES, MCP_TOOLS, checkAxisDistortionTool, searchOfficialSourcesTool, verifyNumericClaimTool } from "../mcp/tools.js";

const dispatcher = createMcpDispatcher({ tools: MCP_TOOLS, resources: MCP_RESOURCES });

async function call(id: number, method: string, params?: unknown): Promise<JsonRpcResponse> {
  const response = await dispatcher.handle({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) });
  if (!response) throw new Error(`${method} 没有回包`);
  return response;
}

interface ToolCallBody {
  isError?: boolean;
  content: Array<{ type: "text"; text: string }>;
  structuredContent: Record<string, unknown>;
}

async function callTool(name: string, args: unknown): Promise<ToolCallBody> {
  const response = await call(1, "tools/call", { name, arguments: args });
  if (response.error) throw new Error(`${name} 协议错误：${response.error.message}`);
  const result = response.result as ToolCallBody;
  if (result.isError) throw new Error(`${name} 执行失败：${result.content[0]?.text}`);
  return result;
}

describe("图证 MCP 协议层", () => {
  it("initialize 声明协议版本、能力与服务器信息，notifications/initialized 不回包", async () => {
    const response = await call(1, "initialize", { protocolVersion: "2024-11-05", capabilities: {} });
    expect(response.error).toBeUndefined();
    const result = response.result as {
      protocolVersion: string;
      capabilities: { tools: unknown; resources: unknown };
      serverInfo: { name: string; version: string };
    };
    expect(result.protocolVersion).toBe("2024-11-05");
    expect(result.capabilities.tools).toEqual({});
    expect(result.capabilities.resources).toEqual({});
    expect(result.serverInfo).toEqual({ name: "tuzheng-mcp", version: "0.1.0" });

    const notification = await dispatcher.handle({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(notification).toBeNull();
    const pong = await call(2, "ping");
    expect(pong.result).toEqual({});
  });

  it("tools/list 列出 3 个工具，resources/list 列出资料库清单", async () => {
    const tools = (await call(1, "tools/list")).result as { tools: Array<{ name: string; inputSchema: unknown }> };
    expect(tools.tools.map((tool) => tool.name)).toEqual([
      "search_official_sources",
      "verify_numeric_claim",
      "check_axis_distortion",
    ]);
    for (const tool of tools.tools) expect(tool.inputSchema).toBeTruthy();

    const resources = (await call(2, "resources/list")).result as {
      resources: Array<{ uri: string; mimeType: string }>;
    };
    expect(resources.resources).toHaveLength(1);
    expect(resources.resources[0]?.uri).toBe("tuzheng://library/manifest");
    expect(resources.resources[0]?.mimeType).toBe("application/json");
  });

  it("未知方法回 -32601，坏入参回 -32602，工具内部失败用 isError 结果体", async () => {
    const unknown = await call(1, "tools/nope");
    expect(unknown.error?.code).toBe(-32601);

    const badSchema = await call(2, "tools/call", { name: "search_official_sources", arguments: { limit: 99 } });
    expect(badSchema.error?.code).toBe(-32602);
    expect(badSchema.error?.message).toContain("limit");

    const notObject = await call(3, "tools/call", { name: "verify_numeric_claim", arguments: "不是对象" });
    expect(notObject.error?.code).toBe(-32602);

    const unknownTool = await call(4, "tools/call", { name: "no_such_tool", arguments: {} });
    expect(unknownTool.error?.code).toBe(-32602);

    const unknownResource = await call(5, "resources/read", { uri: "tuzheng://nope" });
    expect(unknownResource.error?.code).toBe(-32602);

    // 工具抛错走结果体，不污染协议层。
    const exploding: McpTool = {
      name: "boom",
      description: "故意抛错的替身工具",
      inputSchema: { type: "object" },
      call() {
        throw new Error("爆炸");
      },
    };
    const local = createMcpDispatcher({ tools: [exploding], resources: [] });
    const failed = await local.handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "boom", arguments: {} } });
    const failedBody = failed?.result as { isError: boolean; content: Array<{ text: string }> };
    expect(failedBody.isError).toBe(true);
    expect(failedBody.content[0]?.text).toContain("爆炸");

    // 入参校验错误由工具抛出 InvalidParamsError，协议层转 -32602。
    expect(() => (searchOfficialSourcesTool.call as (raw: unknown) => unknown)("x")).toThrow(InvalidParamsError);
  });

  it("parseMessages 同时接受 NDJSON 与 Content-Length 帧，残帧留在 rest", () => {
    const ndjson = '{"jsonrpc":"2.0","id":1,"method":"ping"}\n{"jsonrpc":"2.0","id":2,"method":"ping"}\n';
    const first = parseMessages(ndjson);
    expect(first.messages).toHaveLength(2);
    expect(first.errors).toHaveLength(0);
    expect(first.rest).toBe("");

    const body = '{"jsonrpc":"2.0","id":3,"method":"ping"}';
    const framed = `Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n${body}\n`;
    const second = parseMessages(framed);
    expect(second.messages).toEqual([{ jsonrpc: "2.0", id: 3, method: "ping" }]);

    const partial = parseMessages('{"jsonrpc":"2.0","id":4,"method":"pi');
    expect(partial.messages).toHaveLength(0);
    expect(partial.rest).toBe('{"jsonrpc":"2.0","id":4,"method":"pi');

    const broken = parseMessages("not json\n{\"jsonrpc\":\"2.0\",\"id\":5,\"method\":\"ping\"}\n");
    expect(broken.messages).toHaveLength(1);
    expect(broken.errors).toHaveLength(1);
    expect(broken.errors[0]?.message).toContain("不是合法 JSON");

    // 编码结果一眼就能分辨：单行、以换行收尾。
    const encoded = encodeMessage({ jsonrpc: "2.0", id: 6, result: {} });
    expect(encoded.endsWith("\n")).toBe(true);
    expect(encoded.trimEnd().includes("\n")).toBe(false);
  });
});

describe("图证 MCP 工具", () => {
  it("search_official_sources 查 2025-12 CPI：返回官方链接与段落定位", async () => {
    const result = await callTool("search_official_sources", {
      metric: "全国居民消费价格",
      period: "2025-12",
      scope: "全国",
      limit: 5,
    });
    const body = result.structuredContent as {
      hitCount: number;
      hits: Array<{
        id: string;
        title: string;
        publisher: string;
        publishedAt: string;
        url: string;
        applicability: { applicableForValue: boolean; mismatchFields: string[] };
        paragraph: { index: number; total: number; text: string } | null;
        fingerprint: string;
      }>;
    };
    expect(body.hitCount).toBeGreaterThan(0);
    const cpi = body.hits.find((hit) => hit.id === "stats-cpi-2025-12");
    expect(cpi).toBeTruthy();
    expect(cpi?.publisher).toBe("国家统计局");
    expect(cpi?.publishedAt).toBe("2026-01-09");
    expect(cpi?.url.startsWith("https://www.stats.gov.cn/")).toBe(true);
    expect(cpi?.applicability.applicableForValue).toBe(true);
    expect(cpi?.fingerprint).toMatch(/^[0-9a-f]{16}$/);
    expect(cpi?.paragraph?.text).toContain("居民消费价格");
    expect(cpi?.paragraph?.index).toBeGreaterThanOrEqual(1);
    expect(cpi?.paragraph?.total).toBeGreaterThanOrEqual(cpi?.paragraph?.index ?? 0);

    // 该月干扰项对照：命中但口径不可用，理由落到 mismatchFields。
    const distractor = body.hits.find((hit) => hit.id === "stats-cpi-2026-08");
    if (distractor) {
      expect(distractor.applicability.applicableForValue).toBe(false);
      expect(distractor.applicability.mismatchFields).toContain("period");
    }
    expect(result.content[0]?.text).toContain("https://www.stats.gov.cn/");
  });

  it("verify_numeric_claim 检出「环比上涨0.8%」与官方 0.2% 矛盾", async () => {
    const result = await callTool("verify_numeric_claim", {
      claimText: "2025年12月环比上涨0.8%",
      metric: "全国居民消费价格",
      period: "2025-12",
      scope: "全国",
      value: 0.8,
      basis: "month-on-month",
      kind: "direct",
    });
    const body = result.structuredContent as {
      verdict: string;
      statusLabel: string;
      officialValue: number | null;
      difference: number | null;
      summary: string;
      citedSources: Array<{ id: string; url: string; title: string }>;
      reasons: string[];
      revisionReview: unknown;
    };
    expect(body.verdict).toBe("source-mismatch");
    expect(body.statusLabel).toBe("与来源不一致");
    expect(body.officialValue).toBe(0.2);
    expect(body.difference).toBe(0.6);
    expect(body.summary).toContain("0.2%");
    expect(body.summary).toContain("相差 0.6 个百分点");
    expect(body.citedSources.map((source) => source.id)).toContain("stats-cpi-2025-12");
    expect(body.citedSources[0]?.url.startsWith("https://www.stats.gov.cn/")).toBe(true);
    // 可核查原文逐字引用官方原句。
    expect(body.reasons.join(" ")).toContain("12月份，全国居民消费价格环比上涨0.2%。");
    // 同一主张写 0.2 时应判为一致。
    const agree = await callTool("verify_numeric_claim", {
      claimText: "2025年12月环比上涨0.2%",
      metric: "全国居民消费价格",
      period: "2025-12",
      scope: "全国",
      value: 0.2,
      basis: "month-on-month",
    });
    expect((agree.structuredContent as { verdict: string }).verdict).toBe("source-match");
  });

  it("verify_numeric_claim 对库外指标明确停止，不返回「一致」", async () => {
    const result = await callTool("verify_numeric_claim", {
      claimText: "核心CPI同比上涨0.8%",
      metric: "核心CPI",
      period: "2025-12",
      scope: "全国",
      value: 0.8,
      basis: "year-on-year",
    });
    const body = result.structuredContent as {
      verdict: string;
      statusLabel: string;
      officialValue: number | null;
      citedSources: unknown[];
      retrieval: { hitCount: number };
    };
    expect(body.verdict).toBe("no-applicable-source");
    expect(body.statusLabel).toBe("无适用来源待核对");
    expect(body.officialValue).toBeNull();
    expect(body.citedSources).toHaveLength(0);
    expect(body.retrieval.hitCount).toBe(0);
    expect(result.content[0]?.text).toContain("不会为此编造来源");
  });

  it("check_axis_distortion 把 95 起步的截断纵轴判为可能放大差异", async () => {
    const result = await callTool("check_axis_distortion", {
      firstValue: 98,
      secondValue: 100,
      axisMin: 95,
      axisMax: 100,
      unit: "%",
    });
    const body = result.structuredContent as {
      level: string;
      levelLabel: string;
      onAxisRatio: number | null;
      fromZeroRatio: number | null;
      amplification: number | null;
      heightsOnAxis: [number, number];
      summary: string;
    };
    expect(body.level).toBe("misleading-risk");
    expect(body.levelLabel).toBe("可能放大差异");
    expect(body.heightsOnAxis).toEqual([3, 5]);
    expect(body.fromZeroRatio).toBe(1.02);
    expect(body.onAxisRatio).toBe(1.67);
    expect(body.amplification).toBe(1.64);
    expect(result.content[0]?.text).toContain("放大约 1.64 倍");

    // 从零开始时不报警；读不到轴起点时停在需要确认。
    const fromZero = await callTool("check_axis_distortion", { firstValue: 98, secondValue: 100, axisMin: 0, unit: "%" });
    expect((fromZero.structuredContent as { level: string }).level).toBe("ok");
    const unknown = await callTool("check_axis_distortion", { firstValue: 98, secondValue: 100 });
    expect((unknown.structuredContent as { level: string }).level).toBe("needs-confirmation");
  });

  it("resources/read 返回合法 JSON 清单，含逐条指纹与库级指纹", async () => {
    const response = await call(1, "resources/read", { uri: "tuzheng://library/manifest" });
    const contents = (response.result as { contents: Array<{ uri: string; mimeType: string; text: string }> }).contents;
    expect(contents).toHaveLength(1);
    expect(contents[0]?.mimeType).toBe("application/json");
    const manifest = JSON.parse(contents[0]!.text) as {
      documentCount: number;
      libraryFingerprint: string;
      integrity: { problems: string[]; recomputedMatch: boolean };
      documents: Array<{ id: string; url: string; publishedAt: string; fingerprint: string }>;
      revisionChains: Array<{ supersedes: string; supersededBy: string }>;
    };
    expect(manifest.documentCount).toBe(5);
    expect(manifest.documents).toHaveLength(5);
    expect(manifest.libraryFingerprint).toMatch(/^[0-9a-f]{16}$/);
    expect(manifest.integrity.problems).toEqual([]);
    expect(manifest.integrity.recomputedMatch).toBe(true);
    for (const document of manifest.documents) {
      expect(document.fingerprint).toMatch(/^[0-9a-f]{16}$/);
      expect(document.url.startsWith("https://")).toBe(true);
      expect(document.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(manifest.revisionChains).toEqual([
      expect.objectContaining({ supersedes: "stats-retail-2026-07", supersededBy: "stats-retail-2026-08" }),
    ]);
  });

  it("工具入参全部走 zod：多余字段、越界值、缺必填都拒绝", async () => {
    for (const bad of [
      { limit: 0 },
      { limit: 11 },
      { limit: 3.5 },
      { extra: true },
      { terms: ["a", "b", "c", "d", "e", "f", "g", "h", "i"] },
    ]) {
      await expect(callTool("search_official_sources", bad)).rejects.toThrow(/入参|协议错误/);
    }
    await expect(callTool("verify_numeric_claim", { metric: "全国居民消费价格" })).rejects.toThrow(/claimText/);
    await expect(callTool("check_axis_distortion", { firstValue: 1 })).rejects.toThrow(/secondValue/);
  });
});

describe("图证 MCP stdio 端到端", () => {
  let child: ChildProcessWithoutNullStreams | undefined;
  let stdout = "";
  let stderr = "";

  afterAll(() => {
    if (child && child.exitCode === null) child.kill("SIGKILL");
  });

  /** 起一个真实子进程，跑完约定数量的回包后关 stdin 等退出；子进程留在 child 上供 afterAll 兜底。 */
  function startServer(): ChildProcessWithoutNullStreams {
    const process_ = spawn(process.execPath, ["--import", "tsx", "mcp/server.ts"], {
      cwd: process.cwd(),
      stdio: ["pipe", "pipe", "pipe"],
    });
    child = process_;
    return process_;
  }

  async function waitForExit(server: ChildProcessWithoutNullStreams): Promise<void> {
    server.stdin.end();
    await new Promise<void>((resolve) => {
      if (server.exitCode !== null) {
        resolve();
        return;
      }
      server.once("exit", () => resolve());
    });
  }

  async function runServer(messages: unknown[]): Promise<{ responses: JsonRpcResponse[]; lines: string[] }> {
    const server = startServer();
    stdout = "";
    stderr = "";
    server.stdout.setEncoding("utf8");
    server.stderr.setEncoding("utf8");
    server.stdout.on("data", (chunk: string) => { stdout += chunk; });
    server.stderr.on("data", (chunk: string) => { stderr += chunk; });

    for (const message of messages) server.stdin.write(`${JSON.stringify(message)}\n`);

    // 只等真正需要回包的请求数（notification 没有 id，不回包）。
    const expected = messages.filter((message) => (message as { id?: unknown }).id !== undefined).length;
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      if (stdout.split("\n").filter((line) => line.trim()).length >= expected) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await waitForExit(server);

    const lines = stdout.split("\n").filter((line) => line.trim());
    return { responses: lines.map((line) => JSON.parse(line) as JsonRpcResponse), lines };
  }

  it("子进程握手 + 一次 tools/call：stdout 每行都是合法 JSON，日志只在 stderr", async () => {
    const { responses, lines } = await runServer([
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {} } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "verify_numeric_claim",
          arguments: { claimText: "2025年12月环比上涨0.8%", metric: "全国居民消费价格", period: "2025-12", value: 0.8, basis: "month-on-month" },
        },
      },
    ]);

    // 每一条输出行都能独立解析（这一步本身就是断言：JSON.parse 失败会抛错）。
    expect(lines).toHaveLength(3); // 三条带 id 的请求各一条回包，notification 不回包
    expect(responses.map((response) => response.id)).toEqual([1, 2, 3]);
    const initialize = responses[0]?.result as { serverInfo: { name: string } };
    expect(initialize.serverInfo.name).toBe("tuzheng-mcp");
    const called = responses[2]?.result as ToolCallBody;
    expect(called.structuredContent.verdict).toBe("source-mismatch");
    expect(called.structuredContent.officialValue).toBe(0.2);
    expect(stderr).toContain("[tuzheng-mcp]");
  }, 60_000);

  it("子进程接受 Content-Length 封装并正常退出", async () => {
    const server = startServer();
    let out = "";
    server.stdout.setEncoding("utf8");
    server.stdout.on("data", (chunk: string) => { out += chunk; });

    const body = JSON.stringify({ jsonrpc: "2.0", id: 9, method: "resources/read", params: { uri: "tuzheng://library/manifest" } });
    server.stdin.write(`Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n${body}`);

    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline && out.trim().split("\n").filter(Boolean).length === 0) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await waitForExit(server);

    const lines = out.split("\n").filter((line) => line.trim());
    expect(lines).toHaveLength(1);
    const response = JSON.parse(lines[0]!) as JsonRpcResponse;
    expect(response.id).toBe(9);
    const contents = (response.result as { contents: Array<{ text: string }> }).contents;
    const manifest = JSON.parse(contents[0]!.text) as { documentCount: number };
    expect(manifest.documentCount).toBe(5);
  }, 60_000);
});
