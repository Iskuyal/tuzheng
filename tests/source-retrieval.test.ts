import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../server/app.js";
import { DEFAULT_PROVIDER_CONFIGS, type ModelSettings, type ModelSettingsStore } from "../server/model-settings.js";
import { SOURCE_LIBRARY, sourceFingerprint, type SourceDocument } from "../shared/source-library.js";
import { searchSourceLibrary, type SourceHit } from "../shared/source-audit.js";
import {
  paragraphsOf,
  searchSourceLibraryForAudit,
  searchSourceLibraryHybrid,
  sourceRetrievalMode,
  type ParagraphHit,
} from "../shared/source-retrieval.js";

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

  it("完整段落向量模长会惩罚无关长噪音段落，不让长文本蹭词虚高", () => {
    const template = SOURCE_LIBRARY.find((document) => document.id === "stats-cpi-2025-12");
    if (!template) throw new Error("缺少 CPI 模板资料");

    const conciseDocRaw = {
      ...template,
      id: "concise-cpi",
      excerpt: "2025年12月份，全国居民消费价格同比上涨0.8%。",
      measures: [{ ...template.measures[0], excerpt: "2025年12月份，全国居民消费价格同比上涨0.8%。" }],
    };
    const noisyDocRaw = {
      ...template,
      id: "noisy-cpi",
      excerpt:
        "2025年12月份，全国居民消费价格同比上涨0.8%，同时涵盖机械制造冶金化工能源物流建筑纺织印刷包装农业林木畜牧渔业水电燃气交通通信餐饮住宿文化娱乐教育体育卫生社保等大量无关扩展词条记录。",
      measures: [
        {
          ...template.measures[0],
          excerpt:
            "2025年12月份，全国居民消费价格同比上涨0.8%，同时涵盖机械制造冶金化工能源物流建筑纺织印刷包装农业林木畜牧渔业水电燃气交通通信餐饮住宿文化娱乐教育体育卫生社保等大量无关扩展词条记录。",
        },
      ],
    };

    const library: SourceDocument[] = [
      { ...conciseDocRaw, fingerprint: sourceFingerprint(conciseDocRaw) },
      { ...noisyDocRaw, fingerprint: sourceFingerprint(noisyDocRaw) },
    ];

    const hits = searchSourceLibraryHybrid(CPI_QUERY, library, 5);
    const conciseHit = hitById(hits, "concise-cpi") as ParagraphHit;
    const noisyHit = hitById(hits, "noisy-cpi") as ParagraphHit;
    expect(conciseHit.paragraph?.vectorScore).toBeGreaterThan(noisyHit.paragraph?.vectorScore ?? 1);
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

// ── 以下三条用例锁住默认切到混合检索后必须保持的不变式 ──────────────────────────

/** 真实库里同指标只有 2 条发布（含一条不同月份的干扰项），造不出「名额被数值依据占满」的局面，
 *  因此克隆同一份真实发布：除 id 外字段沿用，指纹按克隆后的内容重算，其它一律不新编。 */
function cloneCpi(id: string): SourceDocument {
  const template = SOURCE_LIBRARY.find((document) => document.id === "stats-cpi-2025-12");
  if (!template) throw new Error("缺少 CPI 模板资料");
  const clone = { ...template, id };
  return { ...clone, fingerprint: sourceFingerprint(clone) };
}

function termDocument(): SourceDocument {
  const term = SOURCE_LIBRARY.find((document) => document.kind === "term-explanation");
  if (!term) throw new Error("缺少术语解释页");
  return term;
}

describe("审计检索的名额边界", () => {
  const QUERY = { metric: "全国居民消费价格", period: "2025-12", scope: "全国", terms: ["环比"] };

  it("数值依据占满名额时不追加术语页，返回条数不超过 limit", () => {
    const library = [1, 2, 3, 4, 5].map((index) => cloneCpi(`fake-cpi-${index}`)).concat(termDocument());
    const hits = searchSourceLibraryForAudit(QUERY, library, 5);

    // 这是把 legacy 的边界语义原样搬到审计入口：名额上限仍是 limit，数值依据优先占位，
    // 术语页只用剩余名额。名额为 0 时它就不出现，不是这次切到混合检索引入的新行为。
    expect(hits.length).toBeLessThanOrEqual(5);
    expect(hits).toHaveLength(5);
    expect(hits.every((hit) => hit.document.kind === "data-release")).toBe(true);
    expect(hits.some((hit) => hit.document.id === "stats-term-yoy-mom")).toBe(false);
  });

  it("数值依据没占满名额时术语页补在最后，不改动数值依据之间的顺序", () => {
    const library = [1, 2, 3, 4].map((index) => cloneCpi(`fake-cpi-${index}`)).concat(termDocument());
    const hits = searchSourceLibraryForAudit(QUERY, library, 5);

    expect(hits).toHaveLength(5);
    expect(hits[4]?.document.id).toBe("stats-term-yoy-mom");
    expect(hits.slice(0, 4).map((hit) => hit.document.kind)).toEqual([
      "data-release",
      "data-release",
      "data-release",
      "data-release",
    ]);
    // 数值依据与不带自定义库时的排序一致：同一批克隆资料按 id 稳定排列，术语页不会插到中间。
    expect(hits.slice(0, 4).map((hit) => hit.document.id)).toEqual([
      "fake-cpi-1",
      "fake-cpi-2",
      "fake-cpi-3",
      "fake-cpi-4",
    ]);
  });
});

describe("来源检索模式的环境变量解析", () => {
  const original = process.env.SOURCE_RETRIEVAL;
  afterEach(() => {
    if (original === undefined) delete process.env.SOURCE_RETRIEVAL;
    else process.env.SOURCE_RETRIEVAL = original;
  });

  it.each(["Hybrid", "LEGACY", "x", "", "  legacy  "])("SOURCE_RETRIEVAL=%j 时仍走 hybrid，拼错不会悄悄退回旧路径", (value) => {
    process.env.SOURCE_RETRIEVAL = value;
    expect(sourceRetrievalMode()).toBe("hybrid");
  });

  it("只有精确的小写 legacy 才回退旧排序", () => {
    process.env.SOURCE_RETRIEVAL = "legacy";
    expect(sourceRetrievalMode()).toBe("legacy");
  });
});

describe("默认 hybrid 下跨轮命中的段落一致", () => {
  const CAPTION = "12 月 CPI 上涨 0.8%";
  const SEARCH_CALL = {
    id: "s1",
    name: "search_source_library",
    input: { metric: "全国居民消费价格", period: "2025-12", scope: "全国", terms: ["同比", "环比"] },
  };
  const CLARIFY_CALL = {
    id: "c1",
    name: "request_clarification",
    input: {
      question: "配文没有写比较方式，0.8% 是同比还是环比？",
      purpose: "比较方式决定用同比 0.8% 还是环比 0.2% 核对，结论会不同。",
      field: "basis",
      claimText: CAPTION,
    },
  };
  const REPORT_CALL = {
    id: "r1",
    name: "report_source_finding",
    input: {
      claims: [{
        claimText: CAPTION,
        metric: "全国居民消费价格",
        scope: "全国",
        period: "2025-12",
        value: 0.8,
        basis: null,
        kind: "direct",
        direction: null,
        fromImage: false,
        imageExcerpt: null,
      }],
      citations: [{ sourceId: "stats-cpi-2025-12", role: "value-basis", note: null }],
      noApplicableSourceReason: null,
      unresolvedItems: ["需要确认比较方式才能继续核对。"],
      omittedClaims: [],
    },
  };

  function reply(calls: Array<{ id: string; name: string; input: unknown }>) {
    return { model: "stub-source-model", usage: { inputTokens: 120, outputTokens: 40 }, text: null, calls, truncated: false };
  }

  /** 剧本化驱动器：首轮检索 + 追问 → 汇总；恢复段再检索一次 + 汇总，用来对照两轮的段落定位。 */
  function crossRoundDriver() {
    const replies = [reply([SEARCH_CALL, CLARIFY_CALL]), reply([REPORT_CALL])];
    let index = 0;
    const next = () => replies[index++] ?? reply([]);
    return {
      model: "stub-source-model",
      replies,
      async start() { return next(); },
      async resume() { return next(); },
      async continue() { return next(); },
      async finalize() { return next(); },
    };
  }

  type Hit = { document: { id: string; kind: string }; paragraph?: { index: number; total: number; text: string } };

  it("恢复轮沿用首轮的段落定位，数值命中都带 paragraph", async () => {
    const driver = crossRoundDriver();
    const app = createApp({
      settingsStore: stubSettingsStore(),
      investigationDriverFactory: () => driver,
    });

    const initial = await request(app)
      .post("/api/source-audit/investigate")
      .field("caption", CAPTION)
      .attach("image", PNG_HEADER, { filename: "cpi.png", contentType: "image/png" })
      .expect(200);

    const firstHits = initial.body.investigation.hits as Hit[];
    expect(initial.body.investigation.clarification).toMatchObject({ field: "basis" });

    // 恢复段再检索一次同一条件：hitsById（server/source-investigation.ts:203-207、:277-279）
    // 先到先得，已有的 id 不会被第二次检索覆盖，所以两轮的段落定位必须逐字相同。
    driver.replies.push(reply([SEARCH_CALL]));
    driver.replies.push(reply([REPORT_CALL]));

    const resumed = await request(app)
      .post("/api/source-audit/resume")
      .field("caption", CAPTION)
      .field("answer", "同比")
      .field("investigationId", initial.body.investigation.investigationId)
      .attach("image", PNG_HEADER, { filename: "cpi.png", contentType: "image/png" })
      .expect(200);

    const resumedHits = resumed.body.investigation.hits as Hit[];
    // 恢复段确实又检索了一次，不是靠首轮结果空转。
    expect(
      (resumed.body.investigation.trace as Array<{ tool: string }>).filter((event) => event.tool === "search_source_library"),
    ).toHaveLength(2);

    const resumedById = new Map(resumedHits.map((hit) => [hit.document.id, hit]));
    const shared = firstHits.filter((hit) => resumedById.has(hit.document.id));
    expect(shared.length).toBeGreaterThanOrEqual(1);

    for (const hit of shared) {
      const again = resumedById.get(hit.document.id);
      expect(again?.paragraph?.index).toBe(hit.paragraph?.index);
      expect(again?.paragraph?.total).toBe(hit.paragraph?.total);
      expect(again?.paragraph?.text).toBe(hit.paragraph?.text);
    }

    // 数值依据必须带段落定位；术语页按旧口径补回，不参与段落选择，可以没有 paragraph。
    const valueHits = resumedHits.filter((hit) => hit.document.id !== "stats-term-yoy-mom");
    expect(valueHits.length).toBeGreaterThan(0);
    expect(valueHits.every((hit) => hit.paragraph !== undefined)).toBe(true);
    expect(firstHits.some((hit) => hit.document.id === "stats-cpi-2025-12")).toBe(true);
  });
});
