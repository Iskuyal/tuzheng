import { expect, test, type Page } from "@playwright/test";
import { gotoSourceAudit, openSourceAuditWithSample } from "./navigation.js";

// 这一份只验证「实时过程 + 回放演播 + 粘贴 + 摘要条 + 白话稿」这条界面路径。
// 所有模型响应都是替身：0 次付费调用，也不依赖服务端是否已接线流式端点。

const RELEASE_DOCUMENT = {
  id: "stats-cpi-2025-12",
  kind: "data-release",
  title: "2025年12月份居民消费价格同比上涨0.8%",
  publisher: "国家统计局",
  url: "https://www.stats.gov.cn/sj/zxfb/202601/t20260109_1962273.html",
  publishedAt: "2026-01-09",
  basis: { metric: "全国居民消费价格", period: "2025-12", scope: "全国" },
  aliases: ["CPI"],
  excerpt: "2025年12月份，全国居民消费价格同比上涨0.8%。12月份，全国居民消费价格环比上涨0.2%。",
  measures: [
    { basis: "year-on-year", value: 0.8, unit: "%", excerpt: "2025年12月份，全国居民消费价格同比上涨0.8%。" },
    { basis: "month-on-month", value: 0.2, unit: "%", excerpt: "12月份，全国居民消费价格环比上涨0.2%。" },
  ],
  fingerprint: "8a7f3c1d2b9e4f60",
};

const DISTRACTOR_DOCUMENT = {
  ...RELEASE_DOCUMENT,
  id: "stats-cpi-2026-08",
  title: "2026年8月份居民消费价格同比上涨0.8%",
  url: "https://www.stats.gov.cn/sj/zxfb/202609/t20260909_1965263.html",
  publishedAt: "2026-09-09",
  basis: { metric: "全国居民消费价格", period: "2026-08", scope: "全国" },
  excerpt: "2026年8月份，全国居民消费价格同比上涨0.8%。8月份，全国居民消费价格环比上涨0.4%。",
  distractor: true,
};

const TERM_DOCUMENT = {
  ...RELEASE_DOCUMENT,
  id: "stats-term-yoy-mom",
  kind: "term-explanation",
  title: "同比与环比有何不同",
  basis: { metric: "统计术语：同比与环比", period: null, scope: null },
  measures: [],
};

function hit(document: unknown, applicable: boolean, matchReasons: string[]) {
  return {
    document,
    score: applicable ? 11.75 : 8.25,
    matchReasons,
    applicability: {
      applicableForValue: applicable,
      applicableForTerm: (document as { kind: string }).kind === "term-explanation",
      mismatchFields: applicable ? [] : ["period"],
      missingFields: [],
    },
  };
}

const IMAGE_CLAIM = {
  claimText: "2025 年 12 月全国 CPI 上涨 0.8%",
  metric: "全国居民消费价格",
  scope: "全国",
  period: "2025-12",
  value: 0.8,
  basis: null,
  kind: "direct",
  direction: null,
  fromImage: true,
  imageExcerpt: "2025 年 12 月全国 CPI 上涨 0.8%",
};

const CAPTION_CLAIM = {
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
};

function originTrace(claim: typeof IMAGE_CLAIM | typeof CAPTION_CLAIM) {
  return {
    fromImage: claim.fromImage,
    originText: claim.fromImage ? claim.imageExcerpt : "比上月上涨 0.8%。",
    traceable: true,
    coverage: 1,
    matchedRun: claim.claimText,
    note: null,
  };
}

const CAPTION_SUGGESTION = {
  caption: "比上月上涨 0.8%",
  suggestedCaption: "比上月上涨 0.2%",
  changes: [
    {
      claimText: CAPTION_CLAIM.claimText,
      original: "比上月上涨 0.8%",
      suggested: "比上月上涨 0.2%",
      kind: "replace-value",
      reason: "所引发布记载环比 0.2%，原文写 0.8%，建议改为 0.2%。",
      sourceIds: ["stats-cpi-2025-12"],
      status: "source-mismatch",
      origin: "model",
      rejectedReason: null,
      applied: true,
    },
  ],
  rejectedProposals: [],
  notes: [],
  fingerprint: "3f9c1d2a5b7e4c60",
};

const TRACE_EVENTS = [
  {
    round: 1,
    order: 1,
    detail: "先检索 2025 年 12 月的全国 CPI 材料。",
    status: "ok",
    tool: "search_source_library",
    inputSummary: '{"metric":"全国居民消费价格","period":"2025-12","scope":"全国"}',
    resultSummary: "命中 3 条：2025年12月份居民消费价格同比上涨0.8%（口径匹配）",
    durationMs: 4,
  },
  {
    round: 2,
    order: 1,
    detail: "模型调用工具。",
    status: "ok",
    tool: "compare_values",
    inputSummary: '{"left":0.8,"right":0.2,"unit":"%"}',
    resultSummary: "两个数值相差 0.6%（0.8% 与 0.2%）。",
    durationMs: 10,
  },
  {
    round: 2,
    order: 2,
    detail: "模型调用工具。",
    status: "rejected",
    tool: "search_source_library",
    inputSummary: '{"metric":"全国居民消费价格","period":"2025-12","scope":"全国"}',
    resultSummary: "本轮超过 3 次工具调用上限，本次调用未执行。",
    durationMs: 0,
  },
];

function buildInvestigation(overrides: Record<string, unknown> = {}) {
  return {
    model: "stub-source-model",
    latencyMs: 6787,
    rounds: 3,
    stopReason: "模型在看完工具结果后给出汇总。",
    trace: TRACE_EVENTS,
    claims: [IMAGE_CLAIM, CAPTION_CLAIM],
    conclusions: [
      {
        claimText: IMAGE_CLAIM.claimText,
        claimKind: "direct",
        fromImage: true,
        status: "source-pending",
        summary: "来源待核对：主张没有写明比较方式，无法与具体数值对照。",
        basisLabel: null,
        claimValue: 0.8,
        officialValue: null,
        difference: null,
        citedSourceIds: ["stats-cpi-2025-12"],
        reasons: ["主张未说明同比或环比；所引发布分别记载了不同比较方式，不能确定对应哪一个。"],
        unresolved: ["需要补充比较方式（同比／环比）才能继续核对。"],
        parts: [],
        origin: originTrace(IMAGE_CLAIM),
        periodNote: null,
        revisionReview: null,
        supplement: null,
      },
      {
        claimText: CAPTION_CLAIM.claimText,
        claimKind: "direct",
        fromImage: false,
        status: "source-mismatch",
        summary: "与所引国家统计局发布不一致：该发布记载环比 0.2%，主张写 0.8%，相差 0.6 个百分点。",
        basisLabel: "环比",
        claimValue: 0.8,
        officialValue: 0.2,
        difference: 0.6,
        citedSourceIds: ["stats-cpi-2025-12"],
        reasons: ["依据原句：12月份，全国居民消费价格环比上涨0.2%。"],
        unresolved: [],
        parts: [],
        origin: originTrace(CAPTION_CLAIM),
        periodNote: null,
        revisionReview: null,
        supplement: null,
      },
    ],
    citations: [{ sourceId: "stats-cpi-2025-12", role: "value-basis", note: null }],
    acceptedCitations: [{ sourceId: "stats-cpi-2025-12", role: "value-basis", note: null }],
    citationsRejected: [],
    hits: [
      hit(RELEASE_DOCUMENT, true, ["指标与资料口径匹配", "资料适用月份为 2025-12", "范围与资料一致（全国）"]),
      hit(DISTRACTOR_DOCUMENT, false, ["指标与资料口径匹配", "资料适用月份为 2026-08，与查询月份不同"]),
      hit(TERM_DOCUMENT, false, ["术语解释材料，可用于比较方式说明"]),
    ],
    excludedSources: [
      { sourceId: "stats-cpi-2026-08", title: DISTRACTOR_DOCUMENT.title, reason: "所引资料与主张口径不一致（月份），不作为数值依据。" },
      { sourceId: "stats-term-yoy-mom", title: TERM_DOCUMENT.title, reason: "术语解释页只用于说明同比与环比的差别，不能作为数值依据。" },
    ],
    unresolvedItems: ["图片卡片本身未标注比较基准（未写同比/环比）。"],
    noApplicableSourceReason: null,
    clarification: null,
    toolCallsUsed: 2,
    usage: { inputTokens: 157, outputTokens: 584 },
    omittedClaims: [],
    captionCoverage: 1,
    captionCoverageNote: null,
    supplement: null,
    conclusionChanges: null,
    captionSuggestion: CAPTION_SUGGESTION,
    investigationId: null,
    inputFingerprint: null,
    ...overrides,
  };
}

/** 真实帧格式：一行 data: + 空行分隔，页面按 text/event-stream 累积解析。 */
function sseFrames(events: Array<Record<string, unknown>>): string {
  return events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
}

const STREAM_TOOLS = [
  { round: 1, tool: "search_source_library" },
  { round: 1, tool: "compare_values" },
  { round: 2, tool: "search_source_library" },
  { round: 2, tool: "compare_values" },
  { round: 3, tool: "search_source_library" },
  { round: 3, tool: "compare_values" },
];

function buildStreamBody(investigation: Record<string, unknown>): string {
  const events: Array<Record<string, unknown>> = [
    { type: "stage", at: 0, stage: "planning", label: "规划中" },
    { type: "stage", at: 120, stage: "searching", label: "检索资料" },
  ];
  STREAM_TOOLS.forEach((entry, index) => {
    const used = index + 1;
    events.push({
      type: "tool-call",
      at: 300 + index * 400,
      round: entry.round,
      tool: entry.tool,
      used,
      budget: 6,
      inputSummary: '{"metric":"全国居民消费价格"}',
      detail: "模型调用工具。",
    });
    events.push({
      type: "tool-result",
      at: 380 + index * 400,
      round: entry.round,
      tool: entry.tool,
      ok: true,
      used,
      budget: 6,
      resultSummary: "工具返回一条可用结果。",
    });
  });
  events.push({ type: "stage", at: 3200, stage: "verifying", label: "核对证据" });
  events.push({ type: "final", at: 3600, investigation });
  return sseFrames(events);
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1);
}

function watchPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

test.beforeAll(async ({ request }) => {
  await expect
    .poll(async () => (await request.get("/api/source-audit/library")).status(), { timeout: 30_000 })
    .toBe(200);
});

test("实时流式：时间线逐条出现，预算走到 6/6，结果与摘要条同时落地", async ({ page }) => {
  const errors = watchPageErrors(page);
  const investigation = buildInvestigation({ latencyMs: 4200, toolCallsUsed: 6, rounds: 3 });
  let streamCalls = 0;
  let investigateCalls = 0;
  await page.route("**/api/source-audit/investigate/stream", async (route) => {
    streamCalls += 1;
    await route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store" },
      body: buildStreamBody(investigation),
    });
  });
  await page.route("**/api/source-audit/investigate", async (route) => {
    investigateCalls += 1;
    await route.fulfill({ status: 500, json: { error: { message: "本用例不该走到一次性接口" } } });
  });

  await openSourceAuditWithSample(page);
  await expect(page.locator(".source-image-stage img")).toBeVisible();
  await page.getByTestId("run-source-audit").click();

  const timeline = page.locator(".source-live-timeline");
  await expect(timeline).toBeVisible();
  await expect(timeline.locator(".live-timeline-head")).toContainText("核验过程");
  const budget = page.getByRole("progressbar", { name: "工具调用预算" });
  await expect(budget).toHaveAttribute("aria-valuenow", "6");
  await expect(budget).toHaveAttribute("aria-valuemax", "6");
  await expect(timeline).toContainText("已用 6 / 6 次工具调用");

  // 结果区与过程摘要条：工具调用 6/6 与结论条数都来自这份 investigation。
  await expect(page.getByTestId("source-overview")).toBeVisible();
  const summary = page.locator(".source-live-summary");
  await expect(summary).toContainText("工具调用 6/6");
  await expect(summary).toContainText("结论 2 条");
  await expect(summary).toContainText("用时 4.2 秒");
  await expect(summary).toHaveAttribute("aria-label", /本次过程摘要/);

  // 证据流向图与白话稿：结果一出现就在位，不靠读者再点。
  await expect(page.getByTestId("evidence-flow")).toBeVisible();
  const plain = page.getByTestId("plain-script");
  await expect(plain).toBeVisible();
  await expect(plain).toContainText("白话稿");
  const scriptText = await plain.locator(".source-live-plain-text").innerText();
  expect(Array.from(scriptText.replace(/\s/g, "")).length).toBeGreaterThanOrEqual(120);
  expect(Array.from(scriptText.replace(/\s/g, "")).length).toBeLessThanOrEqual(260);

  // 在浏览器内记录高亮，避免 CI 往返耗时超过 1.6 秒后错过整个状态。
  const focusedCard = page.locator(".source-claim-card.is-flow-focus");
  await expect(focusedCard).toHaveCount(0);
  const highlight = await page.evaluateHandle(() => {
    const ids: (string | null)[] = [];
    const observer = new MutationObserver(() => {
      const cards = document.querySelectorAll(".source-claim-card.is-flow-focus");
      if (!cards.length) return;
      ids.push(...Array.from(cards, card => card.getAttribute("data-claim-id")));
      observer.disconnect();
    });
    for (const card of document.querySelectorAll(".source-claim-card")) {
      observer.observe(card, { attributes: true, attributeFilter: ["class"] });
    }
    return ids;
  });
  await page.locator(".evidence-flow-node.is-claim").first().click();
  await expect.poll(() => highlight.jsonValue()).toEqual(["claim-0"]);
  await highlight.dispose();
  // 高亮是一次性的，不能残留常亮边框。
  await expect(focusedCard).toHaveCount(0, { timeout: 4_000 });

  expect(streamCalls).toBe(1);
  expect(investigateCalls).toBe(0);
  expect(errors).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("流式端点未接线（404）时静默回退到一次性接口，读者无感", async ({ page }) => {
  const errors = watchPageErrors(page);
  let streamCalls = 0;
  let investigateCalls = 0;
  await page.route("**/api/source-audit/investigate/stream", async (route) => {
    streamCalls += 1;
    await route.fulfill({ status: 404, json: { error: { code: "NOT_IMPLEMENTED", message: "这条通道还没接线" } } });
  });
  await page.route("**/api/source-audit/investigate", async (route) => {
    investigateCalls += 1;
    await route.fulfill({ json: { investigation: buildInvestigation() } });
  });

  await openSourceAuditWithSample(page);
  await page.getByTestId("run-source-audit").click();

  await expect(page.getByTestId("source-overview")).toBeVisible();
  await expect(page.getByTestId("stop-reason")).toContainText("汇总");
  await expect(page.getByTestId("tool-trace")).toContainText("检索");
  const summary = page.locator(".source-live-summary");
  await expect(summary).toContainText("工具调用 2/6");
  await expect(summary).toContainText("结论 2 条");
  await expect(page.getByTestId("evidence-flow")).toBeVisible();
  await expect(page.getByTestId("plain-script")).toBeVisible();
  // 回退路径不摆「核验过程」时间线，也不该出现任何错误提示。
  await expect(page.locator(".source-live-timeline")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);

  expect(streamCalls).toBe(1);
  expect(investigateCalls).toBe(1);
  expect(errors).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("流式进行中取消：回到可再试状态，不残留未捕获异常", async ({ page }) => {
  const errors = watchPageErrors(page);
  const releases: Array<() => void> = [];
  await page.route("**/api/source-audit/investigate/stream", async (route) => {
    await new Promise<void>((resolve) => { releases.push(resolve); });
    try {
      await route.fulfill({
        status: 200,
        headers: { "content-type": "text/event-stream; charset=utf-8" },
        body: sseFrames([{ type: "final", at: 10, investigation: buildInvestigation() }]),
      });
    } catch {
      // 客户端取消后浏览器已关闭这次请求。
    }
  });

  await openSourceAuditWithSample(page);
  const run = page.getByTestId("run-source-audit");
  await run.click();
  await expect(run).toBeDisabled();
  await expect.poll(() => releases.length, { timeout: 10_000 }).toBe(1);

  await page.getByRole("button", { name: /取消核验/ }).click();
  releases.shift()?.();

  await expect(run).toBeEnabled();
  await expect(page.getByRole("alert")).toContainText("已取消");
  await expect(page.locator(".source-result")).toHaveCount(0);
  await expect(page.locator(".source-live-timeline")).toHaveCount(0);
  await expect(page.locator(".source-live-replay-bar")).toHaveCount(0);
  expect(errors).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("历史回放：全貌立刻可见，演播可跳过并显示完成，且不触发模型请求", async ({ page }) => {
  const errors = watchPageErrors(page);
  let investigateCalls = 0;
  await page.route("**/api/source-audit/investigate**", (route) => {
    investigateCalls += 1;
    return route.abort();
  });

  // 固定页面时间，避免慢机在真实点击前已自然播完。下一条用例仍按真实时间播完。
  await page.clock.install({ time: new Date("2026-12-18T08:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-18T08:00:01Z"));
  await gotoSourceAudit(page, "/source-audit?replay=product-live-2026-10-13");
  await expect(page.getByTestId("source-replay-banner")).toContainText("历史回放，非本次模型调用");

  // 演播只是过程动效：既有的结果区块一个都不许延后出现。
  await expect(page.getByTestId("source-overview")).toBeVisible();
  await expect(page.getByTestId("stop-reason")).toBeVisible();
  // 轨迹区在 details 里默认折叠，按内容断言（与既有回放用例一致）。
  await expect(page.getByTestId("tool-trace")).toContainText("检索");
  await expect(page.locator(".source-live-summary")).toBeVisible();
  await expect(page.getByTestId("evidence-flow")).toBeVisible();
  await expect(page.getByTestId("plain-script")).toBeVisible();

  const bar = page.locator(".source-live-replay-bar");
  await expect(bar).toBeVisible();
  await expect(page.getByTestId("replay-status")).toContainText("步");
  const skip = page.getByTestId("replay-skip");
  await page.clock.runFor(650);
  await expect(page.getByTestId("replay-status")).toContainText("正在演播过程");
  await expect(skip).toBeEnabled();
  await skip.click();
  await expect(page.getByTestId("replay-status")).toContainText("演播完成");
  await expect(page.getByTestId("replay-skip")).toBeDisabled();
  await expect(page.getByTestId("replay-again")).toBeVisible();
  // 演播结束后时间线的预算也应走满，而不是停在 0。
  const replayTimeline = page.locator(".source-live-replay-timeline");
  await expect(replayTimeline).toBeVisible();
  await expect(replayTimeline.locator(".live-timeline-budget-text")).not.toContainText("已用 0 /");

  expect(investigateCalls).toBe(0);
  expect(errors).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("系统要求减少动效时，回放不自动演播，只留一个「开始演播」", async ({ page }) => {
  const errors = watchPageErrors(page);
  let investigateCalls = 0;
  await page.route("**/api/source-audit/investigate**", (route) => {
    investigateCalls += 1;
    return route.abort();
  });
  // 页面在模块初始化时读 matchMedia，必须在进入页面前开启。
  await page.emulateMedia({ reducedMotion: "reduce" });
  await gotoSourceAudit(page, "/source-audit?replay=product-live-2026-10-13");

  await expect(page.getByTestId("source-overview")).toBeVisible();
  const bar = page.locator(".source-live-replay-bar");
  await expect(bar).toBeVisible();
  await expect(page.getByTestId("replay-status")).toContainText("结果已全部显示");
  const start = page.getByTestId("replay-start");
  await expect(start).toBeVisible();
  await expect(page.getByTestId("replay-toggle")).toHaveCount(0);

  await start.click();
  await expect(page.getByTestId("replay-again")).toBeVisible();
  await expect(page.getByTestId("replay-skip")).toBeDisabled({ timeout: 20_000 });

  expect(investigateCalls).toBe(0);
  expect(errors).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("全局 Ctrl+V：图片接管并预览，纯文本粘贴原样放行", async ({ page }) => {
  const errors = watchPageErrors(page);
  await gotoSourceAudit(page);

  // 1) 纯文字：处理器必须放手（不 preventDefault、不弹提示）。
  const plain = await page.evaluate(() => {
    const textarea = document.querySelector<HTMLTextAreaElement>("#source-audit-caption");
    if (!textarea) throw new Error("找不到配文输入框");
    const data = new DataTransfer();
    data.setData("text/plain", "纯文本粘贴不该被接管");
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: data });
    textarea.dispatchEvent(event);
    return { prevented: event.defaultPrevented, value: textarea.value };
  });
  expect(plain.prevented).toBe(false);
  expect(plain.value).toBe("");
  await expect(page.locator(".source-live-paste-notice")).toHaveCount(0);

  // 2) 图片：接管、显示文件名与预览，并把焦点交给配文框。
  await page.evaluate(() => {
    const binary = atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==");
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    const file = new File([bytes], "clipboard-shot.png", { type: "image/png" });
    const data = new DataTransfer();
    data.items.add(file);
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: data });
    document.dispatchEvent(event);
  });

  await expect(page.locator(".source-live-paste-notice")).toContainText("已从剪贴板读取图片");
  await expect(page.locator(".source-file-name")).toContainText("clipboard-shot.png");
  await expect(page.locator(".source-image-stage img")).toBeVisible();
  await expect(page.locator("#source-audit-caption")).toBeFocused();
  expect(errors).toEqual([]);
  await expectNoHorizontalOverflow(page);
});
