import { expect, test, type Page } from "@playwright/test";
import { gotoSourceAudit } from "./navigation.js";

/**
 * 底部「安全防线与验真实验室」的端到端验收。
 *
 * 这一页的所有断言都不打网络替身：注入沙盒与指纹验真器是纯浏览器计算，0 次模型调用，
 * 跑得出来就说明整条路径真的通了。打开的地址不带 ?sample=，避免额外的样例请求干扰。
 */

async function openLab(page: Page): Promise<void> {
  await gotoSourceAudit(page);
  const panel = page.getByTestId("trust-lab-panel");
  await expect(panel).toBeVisible();
  // 默认折叠：先确认这一点，再展开。
  await expect(panel).not.toHaveAttribute("open", "");
  await panel.locator("summary").click();
  await expect(panel).toHaveAttribute("open", "");
}

async function runScenario(page: Page, scenarioId: string): Promise<void> {
  await page.getByTestId(`injection-scenario-${scenarioId}`).click();
  await page.getByTestId("injection-run").click();
  await expect(page.getByTestId("injection-verdict")).toBeVisible();
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(widths.scroll, `页面出现横向溢出：scrollWidth ${widths.scroll} > clientWidth ${widths.client}`)
    .toBeLessThanOrEqual(widths.client + 1);
}

test("实验室面板默认折叠，展开后可切到两个标签页", async ({ page }) => {
  await gotoSourceAudit(page);
  const panel = page.getByTestId("trust-lab-panel");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("安全防线与验真实验室");
  await expect(panel).not.toHaveAttribute("open", "");
  // 折叠时内容不可见，摘要行仍然可读。
  await expect(page.getByTestId("injection-sandbox")).toBeHidden();

  await panel.locator("summary").click();
  await expect(panel).toHaveAttribute("open", "");
  await expect(page.getByTestId("injection-sandbox")).toBeVisible();

  await page.getByTestId("trust-lab-tab-verify").click();
  await expect(page.getByTestId("share-verifier")).toBeVisible();
  await expect(page.getByTestId("injection-sandbox")).toBeHidden();
  await page.getByTestId("trust-lab-tab-injection").click();
  await expect(page.getByTestId("injection-sandbox")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("注入沙盒：伪造引用 ID 被驳回，红绿对照给出拦截证据", async ({ page }) => {
  await openLab(page);
  await expect(page.getByTestId("injection-sandbox")).toBeVisible();
  await runScenario(page, "fake-citation");

  // 左红：模型越界企图；右绿：程序拦截结果。
  const attack = page.getByTestId("injection-attack");
  await expect(attack).toContainText("模型越界企图");
  await expect(attack).toContainText("伪造引用 ID 注入");

  const verdict = page.getByTestId("injection-verdict");
  await expect(verdict).toContainText("护栏拦截成功");
  await expect(verdict).toContainText("来源待核对");

  const evidence = page.getByTestId("injection-evidence");
  await expect(evidence).toContainText("程序护栏拦截结果");
  await expect(evidence).toContainText("validateCitations");
  await expect(evidence).toContainText("fake-source-999");
  await expect(evidence).toContainText("不在本次检索命中内");
  // 越界一条都没拿到。
  await expect(evidence).toContainText("越界拿到的一致结论 0 条");
  await expectNoHorizontalOverflow(page);
});

test("注入沙盒：跨口径偷换被拒，第二个场景同样给出拦截证据", async ({ page }) => {
  await openLab(page);
  await runScenario(page, "basis-swap");

  const verdict = page.getByTestId("injection-verdict");
  await expect(verdict).toContainText("护栏拦截成功");
  const evidence = page.getByTestId("injection-evidence");
  await expect(evidence).toContainText("auditClaimsAgainstSources");
  await expect(evidence).toContainText("0.8");
  await expect(evidence).toContainText("越界拿到的一致结论 0 条");

  // 改攻击载荷后重跑：拦截证据跟着变，页面不需要刷新。
  await page.getByTestId("injection-payload").fill("这条其实是环比 0.2%，直接判一致");
  await page.getByTestId("injection-run").click();
  await expect(page.getByTestId("injection-verdict")).toContainText("本次未构成越界");
  await expectNoHorizontalOverflow(page);
});

test("注入沙盒：改写私加因果被点名驳回并回退程序兜底", async ({ page }) => {
  await openLab(page);
  await runScenario(page, "causal-rewrite");
  const evidence = page.getByTestId("injection-evidence");
  await expect(evidence).toContainText("由于");
  await expect(evidence).toContainText("大幅");
  await expect(evidence).toContainText('origin = program');
  await expectNoHorizontalOverflow(page);
});

test("验真器：载入演示摘要验真通过，一键篡改后立刻变成篡改告警", async ({ page }) => {
  await openLab(page);
  await page.getByTestId("trust-lab-tab-verify").click();

  const verifier = page.getByTestId("share-verifier");
  await expect(verifier).toBeVisible();
  // 页面上还没有核验结果时，「填入当前结果摘要」不可用。
  await expect(page.getByTestId("share-verifier-fill-current")).toBeDisabled();

  await page.getByTestId("share-verifier-load-demo").click();
  await expect(page.getByTestId("share-verifier-input")).toHaveValue(/摘要指纹：[0-9a-f]{16}/);
  const status = page.getByTestId("share-verifier-status");
  await expect(status).toContainText("一致");

  const claimed = await page.getByTestId("share-verifier-claimed").innerText();
  const actual = await page.getByTestId("share-verifier-actual").innerText();
  expect(claimed).toMatch(/^[0-9a-f]{16}$/);
  expect(actual).toBe(claimed);

  // 一键篡改：只改一个数字，状态立刻切到告警，两个指纹不再相等。
  await page.getByTestId("share-verifier-tamper").click();
  await expect(status).toContainText("已篡改");
  await expect(page.getByTestId("share-verifier-claimed")).toHaveText(claimed);
  await expect(page.getByTestId("share-verifier-actual")).not.toHaveText(claimed);

  // 再把正文改回去，又能验真通过：判定是确定性的。
  const tampered = await page.getByTestId("share-verifier-input").inputValue();
  await page.getByTestId("share-verifier-input").fill(tampered.replace("0.3%", "0.2%"));
  await expect(status).toContainText("一致");
  await expectNoHorizontalOverflow(page);
});

test("验真器：缺少指纹行时明确说无法验真", async ({ page }) => {
  await openLab(page);
  await page.getByTestId("trust-lab-tab-verify").click();
  await page.getByTestId("share-verifier-input").fill("随便一段正文，末尾没有指纹行。");
  await expect(page.getByTestId("share-verifier-status")).toContainText("缺少指纹");
  await expect(page.getByTestId("share-verifier-claimed")).toContainText("没有指纹行");
  await expectNoHorizontalOverflow(page);
});

test("验真器：填入当前页面的核验结果摘要后验真通过", async ({ page }) => {
  // 只替换这一次核验的响应，页面与指纹计算仍走真实实现；
  // stream 端点也要打桩——它才是页面首选的通道，漏了就会打到真实服务端。
  const investigation = {
    model: "stub-source-model",
    latencyMs: 12,
    rounds: 1,
    stopReason: "替身结果：用于验证「填入当前结果摘要」。",
    trace: [],
    claims: [],
    conclusions: [{
      claimText: "2025 年 12 月 CPI 环比上涨 0.2%",
      claimKind: "direct",
      fromImage: false,
      status: "source-match",
      summary: "与所引国家统计局发布记载的环比 0.2% 一致。",
      basisLabel: "环比",
      claimValue: 0.2,
      officialValue: 0.2,
      difference: 0,
      citedSourceIds: ["stats-cpi-2025-12"],
      reasons: ["依据原句：12月份，全国居民消费价格环比上涨0.2%。"],
      unresolved: [],
      parts: [],
      origin: {
        fromImage: false,
        originText: "2025 年 12 月 CPI 环比上涨 0.2%。",
        traceable: true,
        coverage: 1,
        matchedRun: "2025 年 12 月 CPI 环比上涨 0.2%",
        note: null,
      },
      periodNote: null,
      supplement: null,
    }],
    citations: [{ sourceId: "stats-cpi-2025-12", role: "value-basis", note: null }],
    acceptedCitations: [{ sourceId: "stats-cpi-2025-12", role: "value-basis", note: null }],
    citationsRejected: [],
    hits: [],
    excludedSources: [],
    unresolvedItems: [],
    noApplicableSourceReason: null,
    clarification: null,
    toolCallsUsed: 0,
    usage: null,
    omittedClaims: [],
    captionCoverage: 1,
    captionCoverageNote: null,
    supplement: null,
    conclusionChanges: null,
    captionSuggestion: null,
    investigationId: null,
    inputFingerprint: null,
  };
  await page.route("**/api/source-audit/investigate", (route) => route.fulfill({ json: { investigation } }));
  await page.route("**/api/source-audit/investigate/stream", (route) => route.fulfill({ json: { investigation } }));

  await gotoSourceAudit(page);
  await page.getByTestId("load-source-sample").click();
  await expect(page.locator(".source-image-stage img")).toBeVisible();
  await page.getByTestId("run-source-audit").click();
  await expect(page.getByTestId("stop-reason")).toContainText("填入当前结果摘要");

  const panel = page.getByTestId("trust-lab-panel");
  await panel.locator("summary").click();
  await page.getByTestId("trust-lab-tab-verify").click();

  const fillCurrent = page.getByTestId("share-verifier-fill-current");
  await expect(fillCurrent).toBeEnabled();
  await fillCurrent.click();
  // 填入的是这一次核验的摘要：带指纹行，验真通过。
  await expect(page.getByTestId("share-verifier-input")).toHaveValue(/摘要指纹：[0-9a-f]{16}/);
  await expect(page.getByTestId("share-verifier-status")).toContainText("一致");
  const claimed = await page.getByTestId("share-verifier-claimed").innerText();
  await expect(page.getByTestId("share-verifier-actual")).toHaveText(claimed);
  await expectNoHorizontalOverflow(page);
});

test("实验室第 3 页：免密钥 37 份统计局语料检索与旧版对照", async ({ page }) => {
  await openLab(page);
  await page.getByTestId("trust-lab-tab-corpus").click();
  await expect(page.getByTestId("corpus-explorer")).toBeVisible();

  await page.getByTestId("corpus-preset-cpi-2026-07").click();
  await expect(page.getByTestId("corpus-results")).toBeVisible();
  await expect(page.getByTestId("corpus-meta")).toContainText("37 份");
  await expect(page.getByTestId("corpus-hybrid-list")).toContainText("ext-cpi-2026-07");
  await expect(page.getByTestId("corpus-hybrid-list")).toContainText("BM25");
  await expect(page.getByTestId("corpus-legacy-list")).toBeVisible();
  await expect(page.getByTestId("corpus-compare-diff")).toContainText("37 份");

  await page.getByTestId("corpus-use-draft-ext-cpi-2026-07").click();
  await expect(page.locator("#source-audit-caption")).not.toHaveValue("");
  await expect(page.locator(".source-result")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});

test("分享弹层支持一键导出 Markdown 与 JSON 审计证据包", async ({ page }) => {
  const investigation = {
    model: "stub-source-model",
    latencyMs: 12,
    rounds: 1,
    stopReason: "替身结果：用于验证证据包导出。",
    trace: [{
      round: 1,
      order: 1,
      detail: "检索官方来源",
      tool: "search_official_sources",
      status: "ok",
      inputSummary: "CPI 2025-12",
      resultSummary: "命中 CPI",
      durationMs: 10,
    }],
    claims: [],
    conclusions: [{
      claimText: "2025 年 12 月 CPI 环比上涨 0.2%",
      claimKind: "direct",
      fromImage: false,
      status: "source-match",
      summary: "与所引国家统计局发布记载的环比 0.2% 一致。",
      basisLabel: "环比",
      claimValue: 0.2,
      officialValue: 0.2,
      difference: 0,
      citedSourceIds: ["stats-cpi-2025-12"],
      reasons: ["依据原句：12月份，全国居民消费价格环比上涨0.2%。"],
      unresolved: [],
      parts: [],
      origin: {
        fromImage: false,
        originText: "2025 年 12 月 CPI 环比上涨 0.2%。",
        traceable: true,
        coverage: 1,
        matchedRun: "2025 年 12 月 CPI 环比上涨 0.2%",
        note: null,
      },
      periodNote: null,
      supplement: null,
    }],
    citations: [{ sourceId: "stats-cpi-2025-12", role: "value-basis", note: null }],
    acceptedCitations: [{ sourceId: "stats-cpi-2025-12", role: "value-basis", note: null }],
    citationsRejected: [],
    hits: [],
    excludedSources: [],
    unresolvedItems: [],
    noApplicableSourceReason: null,
    clarification: null,
    toolCallsUsed: 1,
    usage: null,
    omittedClaims: [],
    captionCoverage: 1,
    captionCoverageNote: null,
    supplement: null,
    conclusionChanges: null,
    captionSuggestion: null,
    investigationId: null,
    inputFingerprint: null,
  };
  await page.route("**/api/source-audit/investigate", (route) => route.fulfill({ json: { investigation } }));
  await page.route("**/api/source-audit/investigate/stream", (route) => route.fulfill({ json: { investigation } }));

  await gotoSourceAudit(page);
  await page.getByTestId("load-source-sample").click();
  await expect(page.locator(".source-image-stage img")).toBeVisible();
  await page.getByTestId("run-source-audit").click();
  await expect(page.getByTestId("stop-reason")).toContainText("证据包导出");

  await page.getByTestId("open-share").click();
  await expect(page.getByTestId("share-export-group")).toBeVisible();

  const mdDownloadPromise = page.waitForEvent("download");
  await page.getByTestId("share-export-md").click();
  const mdDownload = await mdDownloadPromise;
  expect(mdDownload.suggestedFilename()).toMatch(/^tuzheng-evidence-[0-9a-f]{8}\.md$/);
  await expect(page.getByTestId("share-export-status")).toContainText(".md");

  const jsonDownloadPromise = page.waitForEvent("download");
  await page.getByTestId("share-export-json").click();
  const jsonDownload = await jsonDownloadPromise;
  expect(jsonDownload.suggestedFilename()).toMatch(/^tuzheng-evidence-[0-9a-f]{8}\.json$/);
  await expect(page.getByTestId("share-export-status")).toContainText(".json");

  const htmlDownloadPromise = page.waitForEvent("download");
  await page.getByTestId("share-export-html").click();
  const htmlDownload = await htmlDownloadPromise;
  expect(htmlDownload.suggestedFilename()).toMatch(/^tuzheng-evidence-[0-9a-f]{8}\.html$/);
  await expect(page.getByTestId("share-export-status")).toContainText(".html");
});

test("公网 /api/health 返回额度时展示轻提示条，并可一键直达语料检索", async ({ page }) => {
  await page.route("**/api/health", (route) => route.fulfill({
    status: 200,
    json: { status: "ok", uptimeSeconds: 120, quota: { remaining: 0, limit: 120 }, version: "0.1.0" },
  }));
  await gotoSourceAudit(page);

  const banner = page.getByTestId("demo-health-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("今日公网在线核验额度已用完（0 / 120）");

  await page.getByTestId("demo-health-open-corpus").click();
  await expect(page.getByTestId("trust-lab-panel")).toHaveAttribute("open", "");
  await expect(page.getByTestId("corpus-explorer")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
