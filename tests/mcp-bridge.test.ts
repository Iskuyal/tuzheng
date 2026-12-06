import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../server/app.js";
import { createDemoApp } from "../server/public-demo.js";
import { createDefaultModelSettings, type ModelSettings, type ModelSettingsStore } from "../server/model-settings.js";

function memoryStore(initial: ModelSettings): ModelSettingsStore {
  let state = initial;
  return {
    async read() { return state; },
    async write(next) { state = next; },
  };
}

describe("MCP 2.0 本地 HTTP 桥接接口", () => {
  const app = createApp({ settingsStore: memoryStore(createDefaultModelSettings()) });

  it("GET /api/mcp/info 返回协议版本、5 个工具与 2 份清单资源", async () => {
    const response = await request(app).get("/api/mcp/info");
    expect(response.status).toBe(200);
    expect(response.body.protocolVersion).toBe("2024-11-05");
    expect(response.body.modelCalls).toBe(0);
    expect(response.body.tools).toHaveLength(5);
    expect(response.body.resources).toHaveLength(2);
  });

  it("POST /api/mcp/rpc 可执行 initialize、tools/list、tools/call 与 resources/read", async () => {
    const init = await request(app)
      .post("/api/mcp/rpc")
      .send({ jsonrpc: "2.0", id: 1, method: "initialize" });
    expect(init.status).toBe(200);
    expect(init.body.response.result.serverInfo.name).toBe("tuzheng-mcp");

    const list = await request(app)
      .post("/api/mcp/rpc")
      .send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    expect(list.status).toBe(200);
    expect(list.body.response.result.tools).toHaveLength(5);

    const growth = await request(app)
      .post("/api/mcp/rpc")
      .send({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "audit_growth_claim",
          arguments: {
            titleOriginal: "年度营收大涨 40%",
            claimedGrowthPercent: 40,
            older: { period: "2024年", value: 80, unit: "万元", evidenceText: "2024年 80万元" },
            newer: { period: "2025年", value: 100, unit: "万元", evidenceText: "2025年 100万元" },
            confirmed: true,
          },
        },
      });
    expect(growth.status).toBe(200);
    expect(growth.body.response.result.structuredContent.status).toBe("contradictory");
    expect(growth.body.response.result.structuredContent.calculatedGrowthPercent).toBe(25);

    const verify = await request(app)
      .post("/api/mcp/rpc")
      .send({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "verify_numeric_claim",
          arguments: {
            claimText: "2025年12月全国CPI环比上涨0.8%",
            metric: "全国居民消费价格",
            period: "2025-12",
            scope: "全国",
            value: 0.8,
            basis: "month-on-month",
            library: "extended",
          },
        },
      });
    expect(verify.status).toBe(200);
    expect(verify.body.response.result.structuredContent.verdict).toBe("source-mismatch");

    const resource = await request(app)
      .post("/api/mcp/rpc")
      .send({ jsonrpc: "2.0", id: 5, method: "resources/read", params: { uri: "tuzheng://library/extended" } });
    expect(resource.status).toBe(200);
    expect(resource.body.response.result.contents[0].text).toContain("37");
  });

  it("非法请求返回规范错误码，公网演示额度耗尽后仍放行 MCP 试跑台", async () => {
    const badArray = await request(app).post("/api/mcp/rpc").send([]);
    expect(badArray.status).toBe(400);

    const unknownTool = await request(app)
      .post("/api/mcp/rpc")
      .send({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "does_not_exist" } });
    expect(unknownTool.status).toBe(200);
    expect(unknownTool.body.response.error.code).toBe(-32602);

    const demoApp = createDemoApp({
      quota: { limit: 0 },
      appOptions: { settingsStore: memoryStore(createDefaultModelSettings()) },
    });
    const infoRes = await request(demoApp).get("/api/mcp/info");
    expect(infoRes.status).toBe(200);
    const rpcRes = await request(demoApp)
      .post("/api/mcp/rpc")
      .send({ jsonrpc: "2.0", id: 10, method: "ping" });
    expect(rpcRes.status).toBe(200);
    expect(rpcRes.body.response.result).toEqual({});
  });
});
