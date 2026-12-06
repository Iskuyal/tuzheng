import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../server/app.js";
import { createDemoApp, createDemoAppHandle } from "../server/public-demo.js";
import { sourceRetrievalMode } from "../shared/source-retrieval.js";

const SEARCH_PATH = "/api/source-audit/search";
const CPI_METRIC = "全国居民消费价格";
const CPI_PERIOD = "2026-07";

/** 默认线程：免 Key 接口直接挂在 createApp() 上，单独起一个实例即可。 */
function explorerApp() {
  return createApp();
}

describe("免 Key 语料探索器 GET /api/source-audit/search", () => {
  it("默认使用扩展库（37 份），CPI 月份查询首条命中 ext-cpi-2026-07 且字段齐全", async () => {
    const response = await request(explorerApp())
      .get(SEARCH_PATH)
      .query({ metric: CPI_METRIC, period: CPI_PERIOD })
      .expect(200);

    expect(response.body.libraryMode).toBe("extended");
    expect(response.body.librarySize).toBe(37);
    // retrievalMode 读的是进程环境：默认 hybrid，显式 SOURCE_RETRIEVAL=legacy 时为 legacy。
    expect(response.body.retrievalMode).toBe(sourceRetrievalMode());
    expect(response.body.compare).toBe(false);
    expect(response.body.legacy).toBeNull();
    expect(typeof response.body.durationMs).toBe("number");
    expect(response.body.durationMs).toBeGreaterThanOrEqual(0);
    expect(response.body.query).toEqual({
      metric: CPI_METRIC,
      period: CPI_PERIOD,
      scope: null,
      terms: [],
    });

    expect(Array.isArray(response.body.hits)).toBe(true);
    expect(response.body.hits.length).toBeGreaterThanOrEqual(1);
    expect(response.body.hits[0].id).toBe("ext-cpi-2026-07");

    for (const hit of response.body.hits) {
      expect(typeof hit.title).toBe("string");
      expect(hit.title.length).toBeGreaterThan(0);
      expect(typeof hit.publisher).toBe("string");
      expect(hit.publisher.length).toBeGreaterThan(0);
      expect(hit.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(hit.url).toMatch(/^https:\/\//);
      expect(["data-release", "term-explanation"]).toContain(hit.kind);
      expect(typeof hit.basis.metric).toBe("string");
      expect(typeof hit.score).toBe("number");
      expect(Array.isArray(hit.matchReasons)).toBe(true);
      expect(typeof hit.applicability.applicableForValue).toBe("boolean");
      expect(typeof hit.applicability.applicableForTerm).toBe("boolean");
      expect(Array.isArray(hit.applicability.mismatchFields)).toBe(true);
      expect(Array.isArray(hit.applicability.missingFields)).toBe(true);
      expect(hit.revision === null || typeof hit.revision === "object").toBe(true);
    }

    // 混合检索会给出段落定位：首条命中必须带段落文本与两个分数。
    const paragraph = response.body.hits[0].paragraph;
    expect(paragraph).not.toBeNull();
    expect(typeof paragraph.index).toBe("number");
    expect(typeof paragraph.total).toBe("number");
    expect(paragraph.text.length).toBeGreaterThan(0);
    expect(typeof paragraph.keywordScore).toBe("number");
    expect(typeof paragraph.vectorScore).toBe("number");
  });

  it("library=baseline 时只看冻结基线（5 份）", async () => {
    const response = await request(explorerApp())
      .get(SEARCH_PATH)
      .query({ metric: CPI_METRIC, library: "baseline" })
      .expect(200);

    expect(response.body.libraryMode).toBe("baseline");
    expect(response.body.librarySize).toBe(5);
    expect(Array.isArray(response.body.hits)).toBe(true);
  });

  it("compare=true 时额外返回 legacy 命中，且与 hybrid 的 id 集合不完全相同", async () => {
    const response = await request(explorerApp())
      .get(SEARCH_PATH)
      .query({ metric: CPI_METRIC, period: CPI_PERIOD, compare: "true" })
      .expect(200);

    expect(response.body.compare).toBe(true);
    expect(Array.isArray(response.body.legacy)).toBe(true);
    expect(response.body.legacy.length).toBeGreaterThan(0);

    const hybridIds = response.body.hits.map((hit: { id: string }) => hit.id);
    const legacyIds = response.body.legacy.map((hit: { id: string }) => hit.id);
    // 两条路径共用同一批资料，但排序与末尾命中不同：这正是本轮要展示的消融对照。
    expect(hybridIds.slice().sort()).not.toEqual(legacyIds.slice().sort());
    // legacy 命中没有段落粒度，paragraph 必须显式给 null 而不是缺字段。
    for (const hit of response.body.legacy) {
      expect("paragraph" in hit).toBe(true);
    }
  });

  it("非法查询参数一律 400 INVALID_QUERY", async () => {
    const cases: Array<{ query: Record<string, string>; hint: string }> = [
      { query: { metric: CPI_METRIC, limit: "99" }, hint: "limit" },
      { query: { metric: CPI_METRIC, limit: "abc" }, hint: "limit" },
      { query: { metric: CPI_METRIC, library: "foo" }, hint: "library" },
      {
        query: { metric: CPI_METRIC, terms: "一,二,三,四,五,六,七,八,九" },
        hint: "terms",
      },
    ];

    for (const item of cases) {
      const response = await request(explorerApp()).get(SEARCH_PATH).query(item.query).expect(400);
      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.body.error.code).toBe("INVALID_QUERY");
      expect(typeof response.body.error.message).toBe("string");
      expect(response.body.error.message).toContain(item.hint);
    }
  });

  it("单个参数超过 120 字符时 400，并在文案里点名 metric", async () => {
    const response = await request(explorerApp())
      .get(SEARCH_PATH)
      .query({ metric: "长".repeat(200) })
      .expect(400);

    expect(response.body.error.code).toBe("INVALID_QUERY");
    expect(response.body.error.message).toContain("metric");
  });

  it("额度为 0 时高成本接口被拦，本接口仍可直连", async () => {
    const { app } = createDemoAppHandle({ staticDir: null, quota: { limit: 0 }, rateLimit: { limit: 120 } });

    // 先确认额度确实已经耗尽：高成本的调查接口直接被拦。
    const blocked = await request(app).post("/api/source-audit/investigate").send({});
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("DEMO_QUOTA_EXCEEDED");

    const response = await request(app).get(SEARCH_PATH).query({ metric: CPI_METRIC }).expect(200);
    expect(response.body.libraryMode).toBe("extended");
    expect(Array.isArray(response.body.hits)).toBe(true);
  });

  it("挂载没有吞掉 /api 404", async () => {
    const app = createDemoApp({ staticDir: null });
    const response = await request(app).get("/api/nope").expect(404);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.body.error.code).toBe("API_NOT_FOUND");
  });

  it("命中条数不超过 limit，limit 上限 10 时也照此执行", async () => {
    const response = await request(explorerApp())
      .get(SEARCH_PATH)
      .query({ metric: CPI_METRIC, limit: "10" })
      .expect(200);
    expect(response.body.hits.length).toBeLessThanOrEqual(10);
  });
});
