#!/usr/bin/env node
/**
 * 图证 MCP Server 的 stdio 入口。
 *
 * 启动方式：`npx tsx mcp/server.ts`（详见 mcp/README.md）。
 * 铁律：stdout 只承载 JSON-RPC，所有日志走 stderr；
 * 不主动 process.exit，由 stdin 关闭决定进程何时结束，避免被 spawn 后立刻早退。
 */
import process from "node:process";
import { attachStdioServer, createProtocolHandler } from "./protocol.js";
import { mcpResources, mcpTools } from "./tools.js";

function log(line: string): void {
  process.stderr.write(`[tuzheng-mcp] ${line}\n`);
}

const handler = createProtocolHandler({
  tools: mcpTools,
  resources: mcpResources,
  log,
});

attachStdioServer(handler, { input: process.stdin, output: process.stdout }, { log });

log(
  `已启动：tools=${handler.toolNames.join(",")}；resources=${handler.resourceUris.join(",")}`
  + "；纯本地确定性规则，无模型调用、无外部 HTTP",
);

process.stdin.on("end", () => {
  // stdin 关闭意味着客户端已断开，此时再退出是正常收尾而不是早退。
  log("客户端已断开，正常退出");
});
