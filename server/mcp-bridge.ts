/**
 * MCP 2.0 本地只读 HTTP 桥接层：把仓库已实现的标准 JSON-RPC 2.0 调度器（mcp/protocol.ts + mcp/tools.ts）
 * 直接暴露给浏览器实验室做交互式协议试跑，0 次模型调用、不抓开放网络、不泄露任何密钥。
 */
import type { Express, Request, Response } from "express";
import {
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  createMcpDispatcher,
} from "../mcp/protocol.js";
import { MCP_RESOURCES, MCP_TOOLS } from "../mcp/tools.js";

export const MCP_INFO_ROUTE = "/api/mcp/info";
export const MCP_RPC_ROUTE = "/api/mcp/rpc";

export function registerMcpBridgeRoutes(app: Express): void {
  const dispatcher = createMcpDispatcher({
    tools: MCP_TOOLS,
    resources: MCP_RESOURCES,
  });

  app.get(MCP_INFO_ROUTE, (_request: Request, response: Response) => {
    response.json({
      protocolVersion: MCP_PROTOCOL_VERSION,
      serverInfo: { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
      transport: "stdio + local-http-bridge",
      modelCalls: 0,
      tools: MCP_TOOLS.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      })),
      resources: MCP_RESOURCES.map((resource) => ({
        uri: resource.uri,
        name: resource.name,
        description: resource.description,
        mimeType: resource.mimeType,
      })),
    });
  });

  app.post(MCP_RPC_ROUTE, async (request: Request, response: Response) => {
    const body = request.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      response.status(400).json({
        error: { code: "INVALID_JSON_RPC", message: "请求体必须是单条 JSON-RPC 2.0 对象。" },
      });
      return;
    }

    const startedAt = performance.now();
    const rpcResponse = await dispatcher.handle(body);
    const durationMs = Math.round((performance.now() - startedAt) * 10) / 10;

    response.json({
      request: body,
      response: rpcResponse,
      durationMs,
    });
  });
}
