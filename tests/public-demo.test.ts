import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../server/app.js";
import {
  DEMO_FALLBACK_REPLAY_ID,
  clientIpForDemo,
  createDailyQuotaGuard,
  createDemoRateLimiter,
  mountStaticClient,
  registerHealthEndpoint,
  shanghaiDateKey,
} from "../server/public-demo.js";
import type { Express, Request } from "express";

const indexHtml = "<!doctype html><html><body><div id=\"app\">图证</div></body></html>";
const assetBody = "console.log('图证产物');";

let distClientDir = "";

beforeAll(() => {
  distClientDir = mkdtempSync(path.join(tmpdir(), "tuzheng-dist-"));
  const assetsDir = path.join(distClientDir, "assets");
  mkdirSync(assetsDir, { recursive: true });
  writeFileSync(path.join(distClientDir, "index.html"), indexHtml, "utf8");
  writeFileSync(path.join(assetsDir, "app.abcdef.js"), assetBody, "utf8");
});

afterAll(() => {
  if (distClientDir) rmSync(distClientDir, { recursive: true, force: true });
});

/** 只装静态托管的最小应用，用来单独验证产物与 SPA 回退。 */
function staticOnlyApp(): Express {
  const app = express();
  mountStaticClient(app, distClientDir);
  return app;
}

/** 生产形态：健康检查 + 演示防护 + 全部 API + 静态托管，与 serve-prod.ts 同序。 */
function demoApp(options: {
  quota?: number;
  rateMax?: number;
  now?: () => number;
  statusProvider?: () => { quotaRemaining: number | null; mode?: "public-demo" | "local" };
}): Express {
  const app = express();
  const guard = createDailyQuotaGuard({ quota: options.quota ?? 120, now: options.now });
  registerHealthEndpoint(app, options.statusProvider ?? (() => ({ quotaRemaining: guard.remaining(), mode: "public-demo" })));
  app.use(createDemoRateLimiter({ max: options.rateMax ?? 12, windowMs: 60_000, trustProxy: false, now: options.now }));
  app.use(guard.middleware);
  app.use(createApp());
  mountStaticClient(app, distClientDir);
  return app;
}

describe("公网演示静态托管与 SPA 回退", () => {
  it("给内容哈希资源加上 immutable 长缓存", async () => {
    const response = await request(staticOnlyApp()).get("/assets/app.abcdef.js").expect(200);

    expect(response.text).toBe(assetBody);
    expect(response.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  it("index.html 使用 no-cache，刷新能拿到新的资源引用", async () => {
    const response = await request(staticOnlyApp()).get("/").expect(200);

    expect(response.text).toContain("图证");
    expect(response.headers["cache-control"]).toBe("no-cache");
    expect(response.headers["content-type"]).toContain("text/html");
  });

  it("评委刷新前端路由不会 404：/source-audit 与 /audit 都回退到 index.html", async () => {
    for (const route of ["/source-audit", "/audit", "/source-audit/deep/link"]) {
      const response = await request(staticOnlyApp()).get(route).expect(200);
      expect(response.text).toContain("图证");
      expect(response.headers["cache-control"]).toBe("no-cache");
    }
  });

  it("缺失的接口仍然是接口 404，不会被吞成 HTML", async () => {
    const response = await request(demoApp({})).get("/api/missing").expect(404);

    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(response.text).not.toContain("<!doctype html>");
  });

  it("缺失的静态资源返回 404，而不是回退成 index.html", async () => {
    const response = await request(staticOnlyApp()).get("/assets/app.missing.js").expect(404);

    expect(response.text).not.toContain("图证");
  });
});

describe("按 IP 的滑动窗口限流", () => {
  it("超过窗口阈值返回 429 RATE_LIMIT_EXCEEDED 并带 Retry-After", async () => {
    const app = demoApp({ rateMax: 3, now: () => 1_700_000_000_000 });

    for (let index = 0; index < 3; index += 1) {
      // 高成本路径即使业务上 400（缺配文）也算一次体验，且不会被限流拦下。
      const allowed = await request(app).post("/api/source-audit/investigate");
      expect(allowed.status).toBe(400);
    }

    const blocked = await request(app).post("/api/source-audit/investigate");
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(blocked.body.error.message).toContain("回放");
    const retryAfter = Number(blocked.headers["retry-after"]);
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(60);
  });

  it("同窗口过期后重新放行，窗口不泄漏到下一个周期", async () => {
    let clock = 1_700_000_000_000;
    const app = demoApp({ rateMax: 1, now: () => clock });

    await request(app).post("/api/audit/image").expect(400);
    await request(app).post("/api/audit/image").expect(429);

    clock += 61_000;
    await request(app).post("/api/audit/image").expect(400);
  });

  it("免费路径不消耗限流额度", async () => {
    const app = demoApp({ rateMax: 1, now: () => 1_700_000_000_000 });

    for (let index = 0; index < 5; index += 1) {
      await request(app).get("/api/source-audit/replay").expect(200);
    }
    await request(app).post("/api/audit/check").send({}).expect(400);
    await request(app).post("/api/audit/image").expect(400);
    await request(app).post("/api/audit/image").expect(429);
  });

  it("默认只看 socket 对端地址，伪造 X-Forwarded-For 换不来新桶", () => {
    const fake = (forwarded: string) =>
      ({
        headers: { "x-forwarded-for": forwarded },
        socket: { remoteAddress: "203.0.113.9" },
      }) as unknown as Request;

    expect(clientIpForDemo(fake("198.51.100.1"), false)).toBe("203.0.113.9");
    expect(clientIpForDemo(fake("198.51.100.1"), true)).toBe("198.51.100.1");
  });
});

describe("每日配额耗尽降级", () => {
  it("配额耗尽后模型接口 429 并给出降级回放入口", async () => {
    const app = demoApp({ quota: 1, statusProvider: () => ({ quotaRemaining: 0, mode: "public-demo" }) });

    // 第一次消耗掉唯一额度（业务上缺配文返回 400，但额度已计）。
    await request(app).post("/api/source-audit/investigate").expect(400);

    const blocked = await request(app).post("/api/source-audit/investigate").expect(429);
    expect(blocked.body.error.code).toBe("DEMO_QUOTA_EXCEEDED");
    expect(blocked.body.error.message).toContain("今日公网在线体验额度已用完");
    expect(blocked.body.error.fallbackReplayId).toBe(DEMO_FALLBACK_REPLAY_ID);
  });

  it("配额耗尽时回放、样例与图内确定性核验仍然可用", async () => {
    const app = demoApp({ quota: 0 });

    const health = await request(app).get("/api/health").expect(200);
    expect(health.body).toMatchObject({ ok: true, mode: "public-demo", replayAvailable: true });

    const replay = await request(app).get("/api/source-audit/replay").expect(200);
    expect(replay.body.replay.meta.id).toBe(DEMO_FALLBACK_REPLAY_ID);

    await request(app).get("/api/source-audit/replays").expect(200);
    await request(app).get("/api/source-audit/sample").expect(200);
    await request(app).get("/api/source-audit/library").expect(200);
    await request(app).get("/api/samples").expect(200);

    await request(app).post("/api/audit/sample").send({ id: "conflict" }).expect(200);
    const check = await request(app)
      .post("/api/audit/check")
      .send({
        titleOriginal: "2025 年收入增长 40%",
        claimedGrowthPercent: 40,
        older: { period: "2024 年", value: 80, unit: "万元", evidenceText: "2024 年 80 万元", valueSource: "preset" },
        newer: { period: "2025 年", value: 100, unit: "万元", evidenceText: "2025 年 100 万元", valueSource: "preset" },
        unreadableItems: [],
        confirmed: true,
        source: "preset-example",
      })
      .expect(200);
    expect(check.body.result.calculatedGrowthPercent).toBe(25);
  });

  it("配额为 0 即纯静态演示：模型接口立即降级", async () => {
    const app = demoApp({ quota: 0 });

    const blocked = await request(app).post("/api/audit/image").expect(429);
    expect(blocked.body.error.code).toBe("DEMO_QUOTA_EXCEEDED");
  });

  it("跨过上海时间午夜后配额自动清零", () => {
    // 2026-11-28 15:59:30Z = 2026-11-28 23:59:30 +08:00
    let clock = Date.UTC(2026, 10, 28, 15, 59, 30);
    const guard = createDailyQuotaGuard({ quota: 1, now: () => clock });

    expect(guard.dateKey()).toBe("2026-11-28");
    guard.middleware({ path: "/api/audit/image", socket: {} } as unknown as Request, {} as never, () => {});
    expect(guard.remaining()).toBe(0);

    clock = Date.UTC(2026, 10, 28, 16, 0, 30); // 2026-11-29 00:00:30 +08:00
    expect(guard.dateKey()).toBe("2026-11-29");
    expect(guard.remaining()).toBe(1);
  });

  it("上海日期键按 Asia/Shanghai 结算，而不是 UTC", () => {
    expect(shanghaiDateKey(Date.UTC(2026, 10, 28, 15, 59, 0))).toBe("2026-11-28");
    expect(shanghaiDateKey(Date.UTC(2026, 10, 28, 16, 1, 0))).toBe("2026-11-29");
  });
});

describe("健康检查不泄漏任何配置", () => {
  it("响应体只含模式、检索路径、剩余额度与回放可用性", async () => {
    const app = demoApp({ quota: 120, statusProvider: () => ({ quotaRemaining: 87, mode: "public-demo" }) });

    const response = await request(app).get("/api/health").expect(200);
    expect(response.body).toEqual({
      ok: true,
      mode: "public-demo",
      retrieval: expect.stringMatching(/^(hybrid|legacy)$/),
      quotaRemaining: 87,
      replayAvailable: true,
    });
    expect(Object.keys(response.body).sort()).toEqual(
      ["mode", "ok", "quotaRemaining", "replayAvailable", "retrieval"].sort(),
    );
  });

  it("响应原文不含 apiKey、sk- 前缀或任何环境变量名与内网路径", async () => {
    process.env.MODEL_API_KEY = "sk-live-should-never-appear";
    process.env.MODEL_BASE_URL = "https://vision.internal.example/v1";
    try {
      const response = await request(demoApp({})).get("/api/health").expect(200);
      const text = response.text;

      expect(text).not.toContain("apiKey");
      expect(text).not.toMatch(/sk-/);
      expect(text).not.toContain("MODEL_API_KEY");
      expect(text).not.toContain("MODEL_BASE_URL");
      expect(text).not.toContain("sk-live-should-never-appear");
      expect(text).not.toContain("vision.internal.example");
      expect(text).not.toContain("127.0.0.1");
      expect(text).not.toContain("C:\\");
    } finally {
      delete process.env.MODEL_API_KEY;
      delete process.env.MODEL_BASE_URL;
    }
  });
});
