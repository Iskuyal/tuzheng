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
import { createMcpDispatcher, encodeMessage, errorResponse, JSON_RPC_ERROR_CODES, parseMessages } from "./protocol.js";
import { MCP_RESOURCES, MCP_TOOLS } from "./tools.js";

const MAX_STDIN_BUFFER_BYTES = 10 * 1024 * 1024;
const dispatcher = createMcpDispatcher({ tools: MCP_TOOLS, resources: MCP_RESOURCES });

function log(line: string): void {
  process.stderr.write(`[tuzheng-mcp] ${line}\n`);
}

function writeAll(text: string): Promise<void> {
  if (!text) return Promise.resolve();
  return new Promise((resolve) => {
    const flushed = process.stdout.write(text, () => resolve());
    if (flushed) resolve();
  });
}

let buffer = "";
let closed = false;
let queue: Promise<void> = Promise.resolve();

function enqueue(task: () => Promise<void>): void {
  queue = queue.then(task).catch((error: unknown) => {
    log(`处理输入失败：${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    return writeAll(encodeMessage(errorResponse(null, JSON_RPC_ERROR_CODES.internalError, "服务端处理失败，详见 stderr。")));
  });
}

async function shutdown(reason: string, code = 0): Promise<void> {
  if (closed) return;
  closed = true;
  log(`退出：${reason}`);
  // 等待所有已入队帧处理并写完 stdout 再检查残帧并退出，避免截断在途回包。
  await queue;
  if (buffer.trim()) {
    await writeAll(encodeMessage(errorResponse(null, JSON_RPC_ERROR_CODES.parseError, `输入结束时仍有未完整的消息：${buffer.slice(0, 200)}`)));
    buffer = "";
  }
  process.exit(code);
}

process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  if (closed) return;
  buffer += chunk;
  if (Buffer.byteLength(buffer, "utf8") > MAX_STDIN_BUFFER_BYTES) {
    buffer = "";
    enqueue(() => writeAll(encodeMessage(errorResponse(null, JSON_RPC_ERROR_CODES.invalidRequest, "单条消息超过 10 MB 上限，已清空缓冲区。"))));
    return;
  }
  // 同步切帧并立刻更新 buffer，避免后续 chunk 到达时与在途异步工具产生竞态或重复解析。
  const parsed = parseMessages(buffer);
  buffer = parsed.rest;
  if (parsed.errors.length === 0 && parsed.messages.length === 0) return;
  enqueue(async () => {
    const lines: string[] = [];
    for (const error of parsed.errors) {
      lines.push(encodeMessage(errorResponse(null, JSON_RPC_ERROR_CODES.parseError, `${error.message}（原始帧：${error.raw.slice(0, 200)}）`)));
    }
    for (const message of parsed.messages) {
      const response = await dispatcher.handle(message);
      if (response) lines.push(encodeMessage(response));
    }
    await writeAll(lines.join(""));
  });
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
