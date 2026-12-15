import { expect, test, type Page } from "@playwright/test";
import { gotoSourceAudit } from "./navigation.js";

/**
 * 免 Key 评委体验条（来源核验页内）与深链行为。
 *
 * 旧首页的评委体验条与旧落地页已在下线（b177de7）；这里保留仍挂在来源核验页与 /audit 深链上的两条路径。
 * 不 mock 任何接口：/api/audit/sample 与 /api/audit/check 本来就是确定性路由。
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
  await expect(page.locator("#page-title")).toBeVisible({ timeout: 10_000 });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(800);
  await expect(page.locator(".result-sheet .result-status")).toHaveCount(0);
  expect(calls.check).toBe(0);
  expect(calls.image).toBe(0);
  expect(errors).toEqual([]);
});