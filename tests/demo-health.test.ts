import { describe, expect, it } from "vitest";
import { fetchDemoHealth, parseDemoHealth } from "../web/demo-health.js";

describe("公网演示额度解析与 /api/health 探测", () => {
  it("parseDemoHealth 解析有效响应，保留整数额度与版本号", () => {
    const parsed = parseDemoHealth({
      status: "ok",
      uptimeSeconds: 42.9,
      quota: { remaining: 98, limit: 120 },
      version: "0.1.0",
    });
    expect(parsed).toEqual({
      status: "ok",
      uptimeSeconds: 42,
      quota: { remaining: 98, limit: 120 },
      version: "0.1.0",
    });
  });

  it("额度耗尽时（remaining=0）依然有效，缺项或异常值一律返回 null", () => {
    expect(parseDemoHealth({ status: "ok", quota: { remaining: 0, limit: 120 }, version: "0.1.0" })?.quota.remaining).toBe(0);
    for (const invalid of [
      null,
      {},
      { status: "down", quota: { remaining: 1, limit: 10 }, version: "0.1.0" },
      { status: "ok", quota: { remaining: -1, limit: 10 }, version: "0.1.0" },
      { status: "ok", quota: { remaining: 1, limit: 0 }, version: "0.1.0" },
      { status: "ok", quota: { remaining: 1, limit: 10 }, version: "   " },
    ]) {
      expect(parseDemoHealth(invalid)).toBeNull();
    }
  });

  it("fetchDemoHealth 在 404 或断网时静默返回 null，不向页面抛错", async () => {
    const notFound = await fetchDemoHealth((async () =>
      new Response(JSON.stringify({ error: { code: "API_NOT_FOUND" } }), { status: 404 })) as unknown as typeof fetch);
    expect(notFound).toBeNull();

    const networkError = await fetchDemoHealth((async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch);
    expect(networkError).toBeNull();

    const ok = await fetchDemoHealth((async () =>
      new Response(JSON.stringify({ status: "ok", uptimeSeconds: 5, quota: { remaining: 15, limit: 120 }, version: "0.1.0" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch);
    expect(ok?.quota.remaining).toBe(15);
  });
});
