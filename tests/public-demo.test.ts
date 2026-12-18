import { beginModelWork } from "../server/model-admission.js";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import {
  ASSET_CACHE_CONTROL,
  DEFAULT_DEMO_RATE_LIMIT,
  DEFAULT_DEMO_RATE_WINDOW_MS,
  DEMO_FALLBACK_REPLAY_ID,
  INDEX_CACHE_CONTROL,
  createDailyQuotaGuard,
  createDemoAppHandle,
  createDemoRateLimiter,
  createManualClock,
  demoDayKey,
  mountStaticClient,
  readDemoNonNegativeInt,
  resolveClientIp,
  type DemoAppOptions,
} from "../server/public-demo.js";
import { DEFAULT_API_PORT } from "../shared/ports.js";
import { DEFAULT_PROVIDER_CONFIGS, type ModelSettings, type ModelSettingsStore } from "../server/model-settings.js";
import { createModelSettingsStore, settingsSource } from "../server/model-settings.js";

/** 内存配置源：测试不落盘、不读真实环境变量。 */
function memorySettingsStore(): ModelSettingsStore {
  const current: ModelSettings = {
    activeProvider: "openai-responses",
    providers: {
      "openai-responses": { ...DEFAULT_PROVIDER_CONFIGS["openai-responses"] },
      anthropic: { ...DEFAULT_PROVIDER_CONFIGS.anthropic },
    },
  };
  return { read: async () => current, write: async () => {} };
}

/** 测试用的固定起点：2026-10-13 10:00:00 +08:00。 */
const BASE_TIME = Date.parse("2026-10-13T02:00:00.000Z");

function demoApp(options: DemoAppOptions = {}) {
  return createDemoAppHandle({
    appOptions: { settingsStore: memorySettingsStore() },
    quota: { limit: 2 },
    ...options,
  });
}

/** 一次高成本请求：为了让额度内也能看到业务响应，用非法 body 让它可预测地失败。 */
function hitHighCost(app: DemoAppOptions, ip = "203.0.113.9") {
  return request(createDemoAppHandle(app).app)
    .post("/api/source-audit/investigate")
    .set("X-Forwarded-For", ip)
    .send({});
}

describe("公网演示限流", () => {
  it("默认上限是每 IP 每 10 分钟 12 次", () => {
    expect(DEFAULT_DEMO_RATE_LIMIT).toBe(12);
    expect(DEFAULT_DEMO_RATE_WINDOW_MS).toBe(10 * 60 * 1000);
  });

  it("同一 IP 第 13 次返回 429 并带 Retry-After", async () => {
    const clock = createManualClock(BASE_TIME);
    const { app } = demoApp({ clock, quota: { limit: 120 }, trustProxy: true });
    const statuses: number[] = [];
    for (let i = 0; i < 13; i += 1) {
      const response = await request(app)
        .post("/api/source-audit/investigate")
        .set("X-Forwarded-For", "198.51.100.7")
        .send({});
      statuses.push(response.status);
      if (i === 12) {
        expect(response.status).toBe(429);
        expect(response.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
        const retryAfter = Number(response.headers["retry-after"]);
        expect(Number.isInteger(retryAfter)).toBe(true);
        expect(retryAfter).toBeGreaterThan(0);
        expect(retryAfter).toBeLessThanOrEqual(DEFAULT_DEMO_RATE_WINDOW_MS / 1000);
      }
    }
    expect(statuses.slice(0, 12).every((status) => status !== 429)).toBe(true);
    expect(statuses[12]).toBe(429);
  });

  it("窗口滑过后额度恢复", async () => {
    const clock = createManualClock(BASE_TIME);
    const limiter = createDemoRateLimiter({ limit: 1, trustProxy: true, clock });
    const { app } = demoApp({ clock, rateLimit: { limit: 1 }, quota: { limit: 120 }, trustProxy: true });
    const first = await request(app).post("/api/source-audit/investigate").set("X-Forwarded-For", "198.51.100.8").send({});
    const blocked = await request(app).post("/api/source-audit/investigate").set("X-Forwarded-For", "198.51.100.8").send({});
    clock.advance(DEFAULT_DEMO_RATE_WINDOW_MS);
    const recovered = await request(app).post("/api/source-audit/investigate").set("X-Forwarded-For", "198.51.100.8").send({});
    expect(first.status).not.toBe(429);
    expect(blocked.status).toBe(429);
    expect(recovered.status).not.toBe(429);
    expect(limiter.usedCount("198.51.100.8")).toBe(0);
  });

  it("不同 IP 互不影响", async () => {
    const clock = createManualClock(BASE_TIME);
    const { app } = demoApp({ clock, rateLimit: { limit: 1 }, quota: { limit: 120 }, trustProxy: true });
    const a1 = await request(app).post("/api/source-audit/investigate").set("X-Forwarded-For", "198.51.100.1").send({});
    const b1 = await request(app).post("/api/source-audit/investigate").set("X-Forwarded-For", "198.51.100.2").send({});
    const a2 = await request(app).post("/api/source-audit/investigate").set("X-Forwarded-For", "198.51.100.1").send({});
    expect(a1.status).not.toBe(429);
    expect(b1.status).not.toBe(429);
    expect(a2.status).toBe(429);
  });

  it("关闭 TRUST_PROXY 时不认 X-Forwarded-For（防伪造）", async () => {
    const clock = createManualClock(BASE_TIME);
    const { app } = demoApp({ clock, rateLimit: { limit: 1 }, quota: { limit: 120 }, trustProxy: false });
    const first = await request(app).post("/api/source-audit/investigate").set("X-Forwarded-For", "1.2.3.4").send({});
    const second = await request(app).post("/api/source-audit/investigate").set("X-Forwarded-For", "5.6.7.8").send({});
    expect(first.status).not.toBe(429);
    // 换一个伪造头不该换来新额度：连接地址是同一个。
    expect(second.status).toBe(429);
  });

  it("开启 TRUST_PROXY 时跳过内网代理跳数取真实公网 IP 并防首段伪造", () => {
    const multiInternalProxy = {
      headers: { "x-forwarded-for": "  203.0.113.5 , 10.0.0.1, 10.0.0.2" },
      socket: { remoteAddress: "127.0.0.1" },
    } as never;
    expect(resolveClientIp(multiInternalProxy, true)).toBe("203.0.113.5");

    const spoofedLeftmost = {
      headers: { "x-forwarded-for": "1.1.1.1, 198.51.100.99" },
      socket: { remoteAddress: "127.0.0.1" },
    } as never;
    expect(resolveClientIp(spoofedLeftmost, true)).toBe("198.51.100.99");

    const spoofedWithInternalHop = {
      headers: { "x-forwarded-for": "1.1.1.1, 198.51.100.99, 10.0.0.1" },
      socket: { remoteAddress: "127.0.0.1" },
    } as never;
    expect(resolveClientIp(spoofedWithInternalHop, true)).toBe("198.51.100.99");
  });

  it("非 POST 请求不消耗限流与每日额度", async () => {
    const clock = createManualClock(BASE_TIME);
    const { app, quota } = demoApp({ clock, quota: { limit: 1 }, rateLimit: { limit: 1 } });
    await request(app).get("/api/source-audit/investigate");
    await request(app).get("/api/settings/test-connection");
    expect(quota.status()).toEqual({ remaining: 1, limit: 1, used: 0 });
  });

  it("公网测连接口 /api/settings/test-connection 受限流与每日额度约束", async () => {
    const clock = createManualClock(BASE_TIME);
    const { app } = demoApp({ clock, quota: { limit: 0 } });
    const blocked = await request(app).post("/api/settings/test-connection").send({});
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("DEMO_QUOTA_EXCEEDED");
  });

  it("海量不同 IP 访问时限流桶受上限约束不会无限膨胀", () => {
    const clock = createManualClock(BASE_TIME);
    const limiter = createDemoRateLimiter({ limit: 5, trustProxy: true, clock });
    const response = { setHeader: () => {}, status: () => ({ json: () => {} }), json: () => {} };
    for (let i = 0; i < 2105; i += 1) {
      const fakeRequest = {
        method: "POST",
        path: "/api/audit/image",
        headers: { "x-forwarded-for": `198.51.${Math.floor(i / 256)}.${i % 256}` },
        socket: { remoteAddress: "127.0.0.1" },
      };
      limiter(fakeRequest as never, response as never, () => {});
    }
    // 最早期入桶的键应已被容量上限淘汰，当前窗口最近插入的键仍保留计数。
    expect(limiter.usedCount("198.51.0.0")).toBe(0);
    expect(limiter.usedCount("198.51.8.56")).toBe(1);
  });

  it("拿不到地址时落 unknown 桶而不是全放行", async () => {
    const requestLike = { headers: {}, socket: {} } as never;
    expect(resolveClientIp(requestLike, false)).toBe("unknown");
    const clock = createManualClock(BASE_TIME);
    const limiter = createDemoRateLimiter({ limit: 1, clock });
    let last = 0;
    const fakeRequest = { path: "/api/audit/image", headers: {}, socket: {} };
    for (let i = 0; i < 2; i += 1) {
      const response = {
        setHeader: () => {},
        status: (code: number) => {
          last = code;
          return { json: () => {} };
        },
        json: () => {},
      };
      let called = false;
      limiter(fakeRequest as never, response as never, () => {
        called = true;
      });
      if (i === 1) expect(called).toBe(false);
    }
    expect(last).toBe(429);
  });
});

describe("每日额度", () => {
  const png = Buffer.from("89504e470d0a1a0a", "hex");

  it("输入无效或没有密钥时不消耗每日模型额度，仍执行 IP 限流", async () => {
    const { app, quota } = demoApp({ rateLimit: { limit: 3 } });
    await request(app).post("/api/audit/image").send({}).expect(400);
    await request(app).post("/api/audit/image").attach("image", png, "chart.png").expect(503);
    await request(app).post("/api/source-audit/investigate/stream").field("caption", "测试").attach("image", png, "chart.png").expect(503);
    expect(quota.status().used).toBe(0);
    await request(app).post("/api/audit/image").send({}).expect(429);
  });

  it("并发请求仅一个能进入最后一次模型调用，上游失败也计一次", async () => {
    let calls = 0;
    const { app, quota } = demoApp({
      quota: { limit: 1 },
      appOptions: { visionAdapter: { extract: async () => { calls++; throw new Error("offline"); } } },
    });
    const responses = await Promise.all([1, 2].map(() => request(app).post("/api/audit/image").attach("image", png, "chart.png")));
    expect(calls).toBe(1);
    expect(responses.filter(r => r.status === 429)).toHaveLength(1);
    expect(quota.status().used).toBe(1);
  });

  it("额度耗尽后返回 DEMO_QUOTA_EXCEEDED 并给出回放入口", async () => {
    const clock = createManualClock(BASE_TIME);
    const { app, quota } = demoApp({
      clock, quota: { limit: 1 }, rateLimit: { limit: 120 }, trustProxy: false,
      appOptions: { visionAdapter: { extract: async () => { throw new Error("offline"); } } },
    });
    const ok = await request(app).post("/api/audit/image").attach("image", png, "chart.png");
    const blocked = await request(app).post("/api/source-audit/investigate").send({});
    expect(ok.status).not.toBe(429);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("DEMO_QUOTA_EXCEEDED");
    expect(blocked.body.error.fallbackReplayId).toBe(DEMO_FALLBACK_REPLAY_ID);
    expect(quota.status()).toEqual({ remaining: 0, limit: 1, used: 1 });
  });

  it("额度 0 表示纯静态演示：高成本路由一律 429", async () => {
    const clock = createManualClock(BASE_TIME);
    const { app } = demoApp({ clock, quota: { limit: 0 } });
    for (const route of ["/api/source-audit/investigate", "/api/audit/image", "/api/source-audit/resume"]) {
      const response = await request(app).post(route).send({});
      expect(response.status).toBe(429);
      expect(response.body.error.code).toBe("DEMO_QUOTA_EXCEEDED");
    }
  });

  it("跨日（Asia/Shanghai 边界）自动重置额度", async () => {
    // 2026-10-13 23:30 +08:00 → 距离次日只有半小时。
    const clock = createManualClock(Date.parse("2026-10-13T15:30:00.000Z"));
    const guard = createDailyQuotaGuard({ limit: 1, clock });
    const run = () => {
      let status = 0;
      let called = false;
      const response = { status: (code: number) => { status = code; return { json: () => {} }; }, json: () => {} };
      guard({ path: "/api/audit/image" } as never, response as never, () => { called = beginModelWork(response as never); });
      return { status, called };
    };
    expect(demoDayKey(clock.now())).toBe("2026-10-13");
    expect(run()).toEqual({ status: 0, called: true });
    expect(run()).toEqual({ status: 429, called: false });
    clock.advance(60 * 60 * 1000);
    expect(demoDayKey(clock.now())).toBe("2026-10-14");
    expect(run()).toEqual({ status: 0, called: true });
  });

  it("白名单路径永不被额度拦下", async () => {
    const clock = createManualClock(BASE_TIME);
    const guard = createDailyQuotaGuard({ limit: 0, clock });
    for (const route of [
      "/api/health",
      "/api/samples",
      "/api/audit/sample",
      "/api/audit/check",
      "/api/source-audit/library",
      "/api/source-audit/sample",
      "/api/source-audit/replay",
      "/api/source-audit/replays",
    ]) {
      let called = false;
      const response = { status: () => ({ json: () => {} }), json: () => {} };
      guard({ path: route } as never, response as never, () => { called = true; });
      expect(called).toBe(true);
    }
  });
});

describe("探活", () => {
  it("限流与额度都触发后 /api/health 仍返回 200", async () => {
    const clock = createManualClock(BASE_TIME);
    const { app } = demoApp({ clock, quota: { limit: 0 }, rateLimit: { limit: 1 } });
    await request(app).post("/api/source-audit/investigate").send({});
    await request(app).post("/api/source-audit/investigate").send({});
    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body.status).toBe("ok");
    expect(typeof health.body.uptimeSeconds).toBe("number");
    expect(typeof health.body.version).toBe("string");
    expect(health.body.quota).toEqual({ remaining: 0, limit: 0 });
  });

  it("探活响应不含任何密钥字段", async () => {
    const clock = createManualClock(BASE_TIME);
    const { app } = demoApp({ clock });
    const health = await request(app).get("/api/health");
    const text = JSON.stringify(health.body).toLowerCase();
    expect(text).not.toContain("apikey");
    expect(text).not.toContain("api_key");
    expect(text).not.toContain("key");
    expect(text).not.toContain("sk-");
    expect(text).not.toContain("provider");
    expect(text).not.toContain("base_url");
    expect(text).not.toContain("model");
    expect(Object.keys(health.body).sort()).toEqual(["quota", "status", "uptimeSeconds", "version"]);
  });
});

describe("静态托管", () => {
  it("按客户端支持压缩脚本，保留原文、缓存和未压缩访问", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "tuzheng-assets-"));
    const content = "console.log('图证');".repeat(500);
    await mkdir(path.join(root, "assets"));
    await writeFile(path.join(root, "assets", "bundle.js"), content);
    const { app } = demoApp({ clock: createManualClock(BASE_TIME), staticDir: root });
    const compressed = await request(app).get("/assets/bundle.js").set("Accept-Encoding", "gzip");
    expect(compressed.text).toBe(content);
    expect(compressed.headers["content-encoding"]).toBe("gzip");
    expect(compressed.headers.vary).toContain("Accept-Encoding");
    expect(compressed.headers["cache-control"]).toContain("immutable");
    const plain = await request(app).get("/assets/bundle.js").set("Accept-Encoding", "gzip;q=0, identity");
    expect(plain.headers["content-encoding"]).toBeUndefined();
    expect(plain.headers.vary).toContain("Accept-Encoding");
    expect(plain.text).toBe(content);
    expect(Number(compressed.headers["content-length"])).toBeLessThan(Number(plain.headers["content-length"]));
  });

  it("SPA 回退命中 index.html，/api 未命中是 JSON 404", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "tuzheng-demo-"));
    await mkdir(path.join(root, "assets"), { recursive: true });
    await writeFile(path.join(root, "index.html"), "<!doctype html><title>图证</title>");
    await writeFile(path.join(root, "assets", "app-abc123.js"), "console.log(1);");

    const clock = createManualClock(BASE_TIME);
    const { app } = demoApp({ clock, staticDir: root });

    const home = await request(app).get("/");
    expect(home.status).toBe(200);
    expect(home.headers["cache-control"]).toBe(INDEX_CACHE_CONTROL);
    expect(home.text).toContain("图证");

    const deepLink = await request(app).get("/source-audit");
    expect(deepLink.status).toBe(200);
    expect(deepLink.headers["cache-control"]).toBe(INDEX_CACHE_CONTROL);
    expect(deepLink.text).toContain("图证");

    const asset = await request(app).get("/assets/app-abc123.js");
    expect(asset.status).toBe(200);
    expect(asset.headers["cache-control"]).toBe(ASSET_CACHE_CONTROL);
    expect(asset.headers["cache-control"]).toContain("immutable");

    const missingAsset = await request(app).get("/assets/missing.js");
    expect(missingAsset.status).toBe(404);
    expect(missingAsset.body.error.code).toBe("ASSET_NOT_FOUND");

    const missingApi = await request(app).get("/api/nope");
    expect(missingApi.status).toBe(404);
    expect(missingApi.headers["content-type"]).toContain("application/json");
    expect(missingApi.body.error.code).toBe("API_NOT_FOUND");
  });

  it("静态目录缺失时回退 503 而不是白屏", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "tuzheng-demo-empty-"));
    const { app } = demoApp({ clock: createManualClock(BASE_TIME), staticDir: root });
    const home = await request(app).get("/");
    expect(home.status).toBe(503);
    expect(home.body.error.code).toBe("CLIENT_NOT_BUILT");
  });

  it("路径穿越被收敛到根目录内，绝不会读出仓库里的真实文件", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "tuzheng-demo-safe-"));
    await writeFile(path.join(root, "index.html"), "<!doctype html><title>图证</title>");
    const clock = createManualClock(BASE_TIME);
    const { app } = demoApp({ clock, staticDir: root });
    // "/../package.json" 在 posix 归一化后落在根目录内，找不到就是静态资源 404，
    // 关键是绝不能把仓库根目录的 package.json 内容吐出来。
    for (const target of ["/%2e%2e%2fpackage.json", "/..%2f..%2fpackage.json"]) {
      const traversal = await request(app).get(target);
      expect(traversal.status).toBe(404);
      expect(traversal.body.error.code).toBe("ASSET_NOT_FOUND");
      expect(traversal.text).not.toContain("\"name\":");
      expect(traversal.text).not.toContain("tuzheng-deploy");
    }
  });
});

describe("环境变量解析", () => {
  it("端口与环境变量的默认值符合约定", () => {
    expect(DEFAULT_API_PORT).toBe(3001);
    expect(readDemoNonNegativeInt(undefined, 120)).toBe(120);
    expect(readDemoNonNegativeInt("", 120)).toBe(120);
    expect(readDemoNonNegativeInt("0", 120)).toBe(0);
    expect(readDemoNonNegativeInt("-1", 120)).toBe(120);
    expect(readDemoNonNegativeInt("abc", 120)).toBe(120);
    expect(readDemoNonNegativeInt(" 30 ", 120)).toBe(30);
  });

  it("环境配置源缺模型四件套时报错而不是静默降级", async () => {
    const store = createModelSettingsStore({ MODEL_CONFIG_SOURCE: "env" });
    expect(settingsSource(store)).toEqual({ source: "env", readOnly: true });
    await expect(store.read()).rejects.toThrow();
  });

  it("MODEL_CONFIG_SOURCE 非法时报错", () => {
    expect(() => createModelSettingsStore({ MODEL_CONFIG_SOURCE: "cloud" })).toThrow();
  });
});

afterEach(() => {
  // 每个用例各自建实例；这里只保证测试不会把真实时间写进共享状态。
});
