#!/usr/bin/env node
/**
 * 图证 MCP Server 的 stdio 入口。
 *
 * 启动：`npx tsx mcp/server.ts`（也可 `node --import tsx mcp/server.ts`）。
 * 协议：stdin 读 JSON-RPC（NDJSON 或 Content-Length 帧），stdout 只写单行 NDJSON，
 * 日志与异常一律走 stderr —— 客户端会按行解析 stdout，任何杂音都会喂坏握手。
 *
 * 本文件只做接线：解析、分发、退出。方法实现见 ./protocol.ts，工具见 ./tools.ts。
 */
import { handleInputChunk, createMcpDispatcher, encodeMessage, errorResponse, JSON_RPC_ERROR_CODES } from "./protocol.js";
import { MCP_RESOURCES, MCP_TOOLS } from "./tools.js";

const dispatcher = createMcpDispatcher({ tools: MCP_TOOLS, resources: MCP_RESOURCES });

function log(line: string): void {
  process.stderr.write(`[tuzheng-mcp] ${line}\n`);
}

function writeAll(text: string): void {
  if (!text) return;
  process.stdout.write(text);
}

let buffer = "";
let closed = false;

async function shutdown(reason: string, code = 0): Promise<void> {
  if (closed) return;
  closed = true;
  log(`退出：${reason}`);
  // 未回包的错误不能吞掉：EOF 时若缓冲区里有残帧，至少让客户端看到一条 -32700。
  if (buffer.trim()) {
    writeAll(encodeMessage(errorResponse(null, JSON_RPC_ERROR_CODES.parseError, `输入结束时仍有未完整的消息：${buffer.slice(0, 200)}`)));
    buffer = "";
  }
  process.exit(code);
}

process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  buffer += chunk;
  void (async () => {
    try {
      const { output, rest } = await handleInputChunk(dispatcher, buffer);
      buffer = rest;
      writeAll(output);
    } catch (error) {
      log(`处理输入失败：${error instanceof Error ? error.stack ?? error.message : String(error)}`);
      writeAll(encodeMessage(errorResponse(null, JSON_RPC_ERROR_CODES.internalError, "服务端处理失败，详见 stderr。")));
    }
  })();
});

process.stdin.on("end", () => {
  void shutdown("stdin 结束");
});
process.stdin.on("error", (error: Error) => {
  log(`stdin 出错：${error.message}`);
  void shutdown("stdin 出错", 1);
});

process.on("SIGINT", () => {
  void shutdown("收到 SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("收到 SIGTERM");
});
// 客户端提前关管道时不要抛 EPIPE 打断收尾。
process.stdout.on("error", (error: Error) => {
  log(`stdout 出错：${error.message}`);
});

log(`已启动（${MCP_TOOLS.length} 个工具，${MCP_RESOURCES.length} 个资源）；等待 JSON-RPC 输入。`);
