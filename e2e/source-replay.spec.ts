import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { tabTo } from "./keyboard.js";
import { gotoLanding, gotoSourceAudit } from "./navigation.js";

test("从首页打开无密钥历史回放，完整结果不触发模型请求", async ({ page }) => {
  let investigateCalls = 0;
  await page.route("**/api/source-audit/investigate**", (route) => {
    investigateCalls += 1;
    return route.abort();
  });

  await gotoLanding(page);
  const entry = page.getByTestId("open-source-replay");
  await expect(entry).toHaveAttribute("href", "/source-audit?replay=product-live-2026-10-13");
  await tabTo(page, entry);
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/source-audit\?replay=product-live-2026-10-13/);
  const banner = page.getByTestId("source-replay-banner");
  await expect(banner).toContainText("历史回放，非本次模型调用");
  await expect(banner).toContainText("2026-10-13");
  await expect(banner).toContainText("8a89374");
  await expect(banner).toContainText("未调用模型");

  await expect(page.getByTestId("source-overview")).toContainText("配文");
  await expect(page.getByTestId("stop-reason")).toContainText("汇总");
  await expect(page.getByTestId("tool-trace")).toContainText("检索");
  await expect(page.getByTestId("unresolved-items")).toBeVisible();
  await expect(page.getByTestId("cited-badge").first()).toContainText("本次引用");

  expect(investigateCalls).toBe(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  if (process.env.CAPTURE_REPLAY === "1") {
    const directory = resolve("docs/evidence/national-finals-2026/02-replay");
    await mkdir(directory, { recursive: true });
    await page.screenshot({
      path: resolve(directory, `replay-${test.info().project.name}.png`),
      fullPage: true,
    });
  }
});
test("非法回放 id 明确失败，不触发模型请求", async ({ page }) => {
  let investigateCalls = 0;
  await page.route("**/api/source-audit/investigate**", (route) => {
    investigateCalls += 1;
    return route.abort();
  });

  await gotoSourceAudit(page, "/source-audit?replay=not-a-real-replay");
  await expect(page.getByRole("alert")).toContainText("不存在");
  await expect(page.getByTestId("source-replay-banner")).toHaveCount(0);
  await expect(page.getByTestId("source-overview")).toHaveCount(0);
  expect(investigateCalls).toBe(0);
});

test("回放载入超时后明确失败，不残留回放结果", async ({ page }) => {
  test.skip(test.info().project.name !== "320px", "超时行为只需在一个视口验证");
  await page.route("**/api/source-audit/replay**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 10_000));
    await route.abort().catch(() => undefined);
  });

  await gotoSourceAudit(page, "/source-audit?replay=product-live-2026-10-13");
  await expect(page.getByRole("alert")).toContainText("载入超时", { timeout: 12_000 });
  await expect(page.getByTestId("source-replay-banner")).toHaveCount(0);
  await expect(page.getByTestId("source-overview")).toHaveCount(0);
});

test("改动配文或切换样例立即退出回放，不残留旧结论", async ({ page }) => {
  let investigateCalls = 0;
  await page.route("**/api/source-audit/investigate**", (route) => {
    investigateCalls += 1;
    return route.abort();
  });

  await gotoSourceAudit(page, "/source-audit?replay=product-live-2026-10-13");
  await expect(page.getByTestId("source-replay-banner")).toBeVisible();
  await expect(page.getByTestId("source-overview")).toBeVisible();

  await page.getByLabel("要核对的配文（用户提供，可能与来源不一致）").fill("比上月上涨 0.3%");
  await expect(page.getByTestId("source-replay-banner")).toHaveCount(0);
  await expect(page.getByTestId("source-overview")).toHaveCount(0);

  const loadSample = page.getByTestId("load-source-sample");
  await expect(loadSample).toBeEnabled();
  await loadSample.click();
  await expect(page.getByTestId("source-replay-banner")).toHaveCount(0);
  await expect(page.getByTestId("source-overview")).toHaveCount(0);
  expect(investigateCalls).toBe(0);
});
