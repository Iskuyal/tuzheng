import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../server/app.js";
import { createDemoApp } from "../server/public-demo.js";
import { createDefaultModelSettings, type ModelSettings, type ModelSettingsStore } from "../server/model-settings.js";
import { sampleCases } from "../shared/samples.js";

function memoryStore(initial: ModelSettings): ModelSettingsStore {
  let state = initial;
  return {
    async read() { return state; },
    async write(next) { state = next; },
  };
}

describe("只读运行态诊断接口 /api/runtime-status", () => {
  const originalLibraryMode = process.env.SOURCE_LIBRARY_MODE;
  const originalRetrieval = process.env.SOURCE_RETRIEVAL;

  afterEach(() => {
    if (originalLibraryMode === undefined) delete process.env.SOURCE_LIBRARY_MODE;
    else process.env.SOURCE_LIBRARY_MODE = originalLibraryMode;
    if (originalRetrieval === undefined) delete process.env.SOURCE_RETRIEVAL;
    else process.env.SOURCE_RETRIEVAL = originalRetrieval;
  });

  it("返回当前资料库规模、检索策略、归档数量且绝不泄露密钥或模型地址", async () => {
    const settings = createDefaultModelSettings();
    settings.providers["openai-responses"].apiKey = "sk-secret-do-not-expose-12345";
    settings.providers["openai-responses"].baseUrl = "https://private.example.com/v1";
    settings.providers["openai-responses"].model = "secret-model-name";

    delete process.env.SOURCE_LIBRARY_MODE;
    delete process.env.SOURCE_RETRIEVAL;

    const app = createApp({ settingsStore: memoryStore(settings) });
    const response = await request(app).get("/api/runtime-status");
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      libraryMode: "baseline",
      activeLibraryCount: 5,
      baselineLibraryCount: 5,
      extendedLibraryCount: 37,
      retrievalMode: "hybrid",
      replayCount: 4,
      sampleCount: sampleCases.length,
      mcpToolCount: 5,
      modelConfigured: true,
    });
    expect(Array.isArray(response.body.offlineCapabilities)).toBe(true);

    const raw = JSON.stringify(response.body);
    expect(raw).not.toContain("sk-secret-do-not-expose");
    expect(raw).not.toContain("private.example.com");
    expect(raw).not.toContain("secret-model-name");
  });

  it("显式切换扩展库与旧版检索后实时反映在运行态接口中", async () => {
    process.env.SOURCE_LIBRARY_MODE = "extended";
    process.env.SOURCE_RETRIEVAL = "legacy";

    const app = createApp({ settingsStore: memoryStore(createDefaultModelSettings()) });
    const response = await request(app).get("/api/runtime-status");
    expect(response.status).toBe(200);
    expect(response.body.libraryMode).toBe("extended");
    expect(response.body.activeLibraryCount).toBe(37);
    expect(response.body.retrievalMode).toBe("legacy");
    expect(response.body.modelConfigured).toBe(false);
  });

  it("公网演示额度耗尽后仍放行 /api/runtime-status", async () => {
    const app = createDemoApp({
      quota: { limit: 0 },
      appOptions: { settingsStore: memoryStore(createDefaultModelSettings()) },
    });
    const response = await request(app).get("/api/runtime-status");
    expect(response.status).toBe(200);
    expect(response.body.replayCount).toBe(4);
  });
});
