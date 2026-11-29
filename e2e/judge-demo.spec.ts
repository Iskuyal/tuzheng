import { expect, test, type Page } from "@playwright/test";
import { gotoLanding, gotoSourceAudit } from "./navigation.js";

/**
 * 免 Key 评委体验条：四张一键卡片。
 *
 * 这里不 mock 任何接口——/api/audit/sample 与 /api/audit/check 本来就是确定性路由，
 * 真跑一遍既验证了「点开就出结果」，也顺带证明整条路径没碰模型。
 */

interface AuditCalls {
  image: number;
  sample: number;
  check: number;
}

function watchAuditRequests(page: Page): AuditCalls {
  const calls: AuditCalls = { image: 0, sample: 0, check: 0 };
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/audit/image") calls.image += 1;
    if (url.pathname === "/api/audit/sample") calls.sample += 1;
    if (url.pathname === "/api/audit/check") calls.check += 1;
  });
  return calls;
}

function watchPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(widths.scroll, `页面出现横向溢出：scrollWidth ${widths.scroll} > clientWidth ${widths.client}`).toBeLessThanOrEqual(widths.client + 1);
}

const LANDING_CARDS = [
  { testId: "judge-demo-card-conflict", title: "图内矛盾" },
  { testId: "judge-demo-card-axis-truncated", title: "纵轴被截断" },
  { testId: "judge-demo-card-multi-claims", title: "多条主张分组核对" },
  { testId: "judge-demo-card-source-sample", title: "来源核验样例" },
];

test("评委体验条：首页四张卡都在，前三张写明免 Key，第四张写明要密钥", async ({ page }) => {
  const errors = watchPageErrors(page);
  await gotoLanding(page);

  const bar = page.locator(".judge-demo").first();
  await expect(bar).toBeVisible();
  await expect(bar).toContainText("评委 3 分钟体验");

  for (const card of LANDING_CARDS) {
    const locator = page.getByTestId(card.testId);
    await expect(locator, `${card.testId} 应可见`).toBeVisible();
    await expect(locator).toContainText(card.title);
  }

  // 前三张：标签与可达名都必须说清「免 Key」。
  for (const id of ["conflict", "axis-truncated", "multi-claims"]) {
    const locator = page.getByTestId(`judge-demo-card-${id}`);
    await expect(locator).toContainText("0 次模型调用");
    await expect(locator).toHaveAttribute("aria-label", /免 Key/);
  }

  // 第四张：不许伪装成免 Key。
  const sourceCard = page.getByTestId("judge-demo-card-source-sample");
  await expect(sourceCard).toContainText("此卡需要模型密钥");
  await expect(sourceCard).not.toContainText("0 次模型调用");
  await expect(sourceCard).toHaveAttribute("aria-label", /需要模型密钥/);

  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test("评委体验条：图内矛盾卡点开即出结论，全程不请求 /api/audit/image", async ({ page }) => {
  const calls = watchAuditRequests(page);
  const errors = watchPageErrors(page);
  await gotoLanding(page);

  await page.getByTestId("judge-demo-card-conflict").click();
  await expect(page).toHaveURL(/\/audit\?sample=conflict&autocheck=1/);
  await expect(page.locator(".judge-demo-note")).toContainText("免 Key 演示");

  const status = page.locator(".result-sheet .result-status").first();
  await expect(status).toBeVisible({ timeout: 3000 });
  await expect(status).toContainText("图内矛盾");

  expect(calls.image, "免 Key 路径不应调用要密钥的读图接口").toBe(0);
  expect(calls.sample).toBeGreaterThan(0);
  expect(calls.check).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("评委体验条：纵轴截断卡与多主张卡都能一键得出图内结论", async ({ page }) => {
  const calls = watchAuditRequests(page);
  const errors = watchPageErrors(page);
  await gotoLanding(page);

  await page.getByTestId("judge-demo-card-axis-truncated").click();
  await expect(page).toHaveURL(/sample=axis-truncated/);
  await expect(page.locator(".result-sheet .result-status").first()).toBeVisible({ timeout: 3000 });

  await gotoLanding(page);
  await page.getByTestId("judge-demo-card-multi-claims").click();
  await expect(page).toHaveURL(/sample=multi-claims/);
  // 三条主张里两条数值齐全，逐条各出一份结果；缺数值的那条留给人工补。
  await expect(page.locator(".claim-result-sheet .result-status").first()).toBeVisible({ timeout: 3000 });
  await expect.poll(async () => page.locator(".claim-result-sheet").count()).toBeGreaterThanOrEqual(2);

  expect(calls.image).toBe(0);
  expect(errors).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("评委体验条：来源核验卡如实要密钥，进页后一键载入样例", async ({ page }) => {
  const errors = watchPageErrors(page);
  await gotoLanding(page);

  await page.getByTestId("judge-demo-card-source-sample").click();
  await expect(page).toHaveURL(/\/source-audit\?sample=cpi-2025-12/);

  const bar = page.locator(".judge-demo-source");
  await expect(bar).toBeVisible();
  await expect(bar).toContainText("来源核验要模型密钥");

  await expect(page.locator(".source-file-name")).toContainText("CPI", { timeout: 5000 });
  await expect(page.locator("#source-audit-caption")).toHaveValue("比上月上涨 0.8%");
  // 只是载入材料，不该自己跑起来。
  await expect(page.locator(".source-result")).toHaveCount(0);

  expect(errors).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("评委体验条：来源核验页的卡片按钮点一下就载入团队样例", async ({ page }) => {
  const errors = watchPageErrors(page);
  await gotoSourceAudit(page);

  const button = page.getByTestId("judge-demo-card-source-sample");
  await expect(button).toBeVisible();
  await expect(button).toContainText("此卡需要模型密钥");
  await button.click();

  await expect(page.locator("#source-audit-caption")).toHaveValue("比上月上涨 0.8%", { timeout: 5000 });
  await expect(page.locator(".source-file-name")).toContainText("CPI");
  expect(errors).toEqual([]);
});

test("评委体验条：深链不带 autocheck 时只提示免 Key、不自动核对", async ({ page }) => {
  const calls = watchAuditRequests(page);
  const errors = watchPageErrors(page);
  await page.goto("/audit?sample=conflict");

  await expect(page.locator(".judge-demo-note")).toContainText("免 Key 演示");
  // 挂载与样例清单都要先稳定下来，才能确认「没有自己跑起来」。
  await expect(page.locator("#page-title")).toBeVisible({ timeout: 10_000 });
  await page.waitForLoadState("networkidle");
  // 手动路径的老行为：没有确认就没有结论。
  await page.waitForTimeout(800);
  await expect(page.locator(".result-sheet .result-status")).toHaveCount(0);
  expect(calls.check).toBe(0);
  expect(calls.image).toBe(0);
  expect(errors).toEqual([]);
});

test("评委体验条：键盘 Tab 到卡片后回车同样能进结果", async ({ page }) => {
  const errors = watchPageErrors(page);
  await gotoLanding(page);

  const card = page.getByTestId("judge-demo-card-conflict");
  await card.focus();
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/sample=conflict/);
  await expect(page.locator(".result-sheet .result-status").first()).toBeVisible({ timeout: 3000 });
  expect(errors).toEqual([]);
});
