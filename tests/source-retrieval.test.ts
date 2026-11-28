import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../server/app.js";
import { DEFAULT_PROVIDER_CONFIGS, type ModelSettings, type ModelSettingsStore } from "../server/model-settings.js";
import { SOURCE_LIBRARY } from "../shared/source-library.js";
import { searchSourceLibrary, type SourceHit } from "../shared/source-audit.js";
import { paragraphsOf, searchSourceLibraryHybrid, type ParagraphHit } from "../shared/source-retrieval.js";

const CPI_QUERY = {
  metric: "全国居民消费价格",
  period: "2025-12",
  scope: "全国",
  terms: ["同比", "环比"],
};

function hitById(hits: SourceHit[], id: string): SourceHit {
  const hit = hits.find((candidate) => candidate.document.id === id);
  if (!hit) throw new Error(`缺少命中：${id}`);
  return hit;
}

describe("段落级混合检索", () => {
  it("把长摘录切成句子，并为逐月数值补出独立段落", () => {
    const cpi = SOURCE_LIBRARY.find((document) => document.id === "stats-cpi-2025-12");
    const retail = SOURCE_LIBRARY.find((document) => document.id === "stats-retail-2026-07");
    if (!cpi || !retail) throw new Error("缺少测试资料");

    const cpiParagraphs = paragraphsOf(cpi);
    expect(cpiParagraphs.map((paragraph) => paragraph.text)).toEqual([
      "2025年12月份，全国居民消费价格同比上涨0.8%。",
      "12月份，全国居民消费价格环比上涨0.2%。",
    ]);

    const retailParagraphs = paragraphsOf(retail);
    expect(retailParagraphs.filter((paragraph) => paragraph.measure?.period === "2026-06")).toHaveLength(1);
    expect(retailParagraphs.filter((paragraph) => paragraph.measure?.period === "2026-06")[0]?.text).toContain("0.35");
  });

  it("保留旧检索的候选、文档指纹和适用性，并给出命中的具体段落", () => {
    const legacy = searchSourceLibrary(CPI_QUERY);
    const hybrid = searchSourceLibraryHybrid(CPI_QUERY);
    const metricCandidates = legacy.filter((hit) => hit.document.basis.metric === CPI_QUERY.metric);
    expect(hybrid.map((hit) => hit.document.id)).toEqual(metricCandidates.map((hit) => hit.document.id));

    const hit = hitById(hybrid, "stats-cpi-2025-12") as ParagraphHit;
    expect(hit.document.fingerprint).toBe(SOURCE_LIBRARY.find((document) => document.id === "stats-cpi-2025-12")?.fingerprint);
    expect(hit.paragraph?.index).toBeGreaterThanOrEqual(1);
    expect(hit.paragraph?.total).toBeGreaterThanOrEqual(2);
    expect(hit.paragraph?.text.length).toBeGreaterThan(0);
    expect(hit.matchReasons.some((reason) => reason.startsWith("段落"))).toBe(true);
  });

  it("月份完全一致的资料排在只有同指标、不同月份的资料之前", () => {
    const hits = searchSourceLibraryHybrid(CPI_QUERY);
    expect(hits[0]?.document.id).toBe("stats-cpi-2025-12");
    const distractor = hitById(hits, "stats-cpi-2026-08");
    expect(distractor.applicability.mismatchFields).toContain("period");
  });

  it("同一指标存在修订时，修订后的发布排在旧发布前面", () => {
    const hits = searchSourceLibraryHybrid({
      metric: "社会消费品零售总额",
      period: "2026-06",
      scope: "全国",
      terms: ["环比"],
    });
    expect(hits[0]?.document.id).toBe("stats-retail-2026-08");
    const old = hitById(hits, "stats-retail-2026-07");
    expect(old.matchReasons.some((reason) => reason.includes("修订替代"))).toBe(true);
  });

  it("资料库里没有的指标不会因为公共词凭空命中", () => {
    expect(searchSourceLibraryHybrid({ metric: "营业收入", period: "2025-12", scope: "全国", terms: [] })).toEqual([]);
  });

  it("按月比较的社零数据会选中查询月份对应的段落", () => {
    const hits = searchSourceLibraryHybrid({
      metric: "社会消费品零售总额",
      period: "2026-06",
      scope: "全国",
      terms: ["环比"],
    });
    const hit = hitById(hits, "stats-retail-2026-08") as ParagraphHit;
    expect(hit.paragraph?.text).toContain("2026年 6月");
    expect(hit.paragraph?.text).toContain("0.4");
  });

  it("指标名不存在或只差一个字时不会退化为公共词命中", () => {
    const core = searchSourceLibraryHybrid({
      metric: "核心CPI",
      period: "2025-12",
      scope: "全国",
      terms: ["同比"],
    });
    const typo = searchSourceLibraryHybrid({
      metric: "居民消费价",
      period: "2025-12",
      scope: "全国",
      terms: ["同比"],
    });
    expect(core).toEqual([]);
    expect(typo).toEqual([]);
  });
});

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** 只给「默认走哪条检索」这两条用例用的最小设置源，避免读写本机配置。 */
function stubSettingsStore(): ModelSettingsStore {
  let current: ModelSettings = {
    activeProvider: "anthropic",
    providers: {
      "openai-responses": { ...DEFAULT_PROVIDER_CONFIGS["openai-responses"] },
      anthropic: { ...DEFAULT_PROVIDER_CONFIGS.anthropic, apiKey: "sk-test" },
    },
  };
  return {
    read: async () => current,
    write: async (settings) => { current = settings; },
  };
}

/** 先检索再汇总的脚本化驱动器：只为拿到 investigation.hits。 */
function searchThenReportDriver() {
  const replies = [
    {
      model: "stub-source-model",
      usage: { inputTokens: 120, outputTokens: 40 },
      text: null,
      calls: [{
        id: "s1",
        name: "search_source_library",
        input: { metric: "全国居民消费价格", period: "2025-12", scope: "全国", terms: ["同比", "环比"] },
      }],
      truncated: false,
    },
    {
      model: "stub-source-model",
      usage: { inputTokens: 120, outputTokens: 40 },
      text: null,
      calls: [{
        id: "r1",
        name: "report_source_finding",
        input: {
          claims: [{
            claimText: "比上月上涨 0.8%",
            metric: "全国居民消费价格",
            scope: "全国",
            period: "2025-12",
            value: 0.8,
            basis: "month-on-month",
            kind: "direct",
            direction: null,
            fromImage: false,
            imageExcerpt: null,
          }],
          citations: [],
          noApplicableSourceReason: "仅作检索路径对照。",
          unresolvedItems: [],
          omittedClaims: [],
        },
      }],
      truncated: false,
    },
  ];
  let index = 0;
  const next = () => replies[index++] ?? { ...replies[1], calls: [] };
  return {
    model: "stub-source-model",
    async start() { return next(); },
    async resume() { return next(); },
    async continue() { return next(); },
    async finalize() { return next(); },
  };
}

/** 进程内装配，不起真实端口；返回本次调查的命中数组。 */
async function investigateHits() {
  const driver = searchThenReportDriver();
  const app = createApp({
    settingsStore: stubSettingsStore(),
    investigationDriverFactory: () => driver,
  });
  const response = await request(app)
    .post("/api/source-audit/investigate")
    .field("caption", "比上月上涨 0.8%")
    .attach("image", PNG_HEADER, { filename: "cpi.png", contentType: "image/png" })
    .expect(200);
  return response.body.investigation.hits as Array<{ document: { id: string }; paragraph?: { index: number; total: number; text: string } }>;
}

describe("来源检索的默认模式", () => {
  const original = process.env.SOURCE_RETRIEVAL;
  afterEach(() => {
    // 用例内改过的环境变量必须还原，避免污染同一进程里的其它用例。
    if (original === undefined) delete process.env.SOURCE_RETRIEVAL;
    else process.env.SOURCE_RETRIEVAL = original;
  });

  it("不设 SOURCE_RETRIEVAL 时服务端默认走混合检索，命中带段落定位", async () => {
    delete process.env.SOURCE_RETRIEVAL;
    const hits = await investigateHits();
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((hit) => hit.document.id === "stats-cpi-2025-12")).toBe(true);
    // 段落字段只有段落级混合检索才会附加，用它区分默认走的是哪条路径：
    // 数值依据必须带段落定位；术语解释页是按旧口径补回来的，不参与段落选择，因此可以没有段落字段。
    const valueHits = hits.filter((hit) => hit.document.id !== "stats-term-yoy-mom");
    expect(valueHits.length).toBeGreaterThan(0);
    expect(valueHits.every((hit) => hit.paragraph !== undefined)).toBe(true);
    expect(hits[0]?.document.id).toBe("stats-cpi-2025-12");
  });

  it("设 SOURCE_RETRIEVAL=legacy 时回退旧排序，命中不再带段落定位", async () => {
    process.env.SOURCE_RETRIEVAL = "legacy";
    const hits = await investigateHits();
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((hit) => hit.document.id === "stats-cpi-2025-12")).toBe(true);
    expect(hits.some((hit) => hit.paragraph !== undefined)).toBe(false);
  });
});
