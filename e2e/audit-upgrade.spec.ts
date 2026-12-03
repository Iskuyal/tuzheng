import { expect, test } from "@playwright/test";

test("图内检查得出结论后可一键带图升级进入来源核验，不自动调用模型", async ({ page }) => {
  let investigateCalls = 0;
  await page.route("**/api/source-audit/investigate**", (route) => {
    investigateCalls += 1;
    return route.abort();
  });

  await page.goto("/audit?sample=conflict&autocheck=1");
  await expect(page.locator(".result-sheet .result-status").first()).toBeVisible({ timeout: 10_000 });

  const upgradeButton = page.getByTestId("upgrade-to-source-audit");
  await expect(upgradeButton).toBeVisible();
  await upgradeButton.click();

  await expect(page).toHaveURL(/\/source-audit$/);
  await expect(page.locator(".source-image-stage img")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator("#source-audit-caption")).not.toHaveValue("");
  await expect(page.locator(".source-result")).toHaveCount(0);
  expect(investigateCalls).toBe(0);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("图内检查页支持全局 Ctrl+V 贴图，贴入后不自动触发读图请求", async ({ page }) => {
  let imageCalls = 0;
  await page.route("**/api/audit/image", (route) => {
    imageCalls += 1;
    return route.abort();
  });

  await page.goto("/audit");
  await expect(page.locator("#page-title")).toBeVisible({ timeout: 15_000 });

  await page.evaluate(() => {
    const pngBytes = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
      0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13,
      73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 63, 0, 5, 254, 2, 254,
      167, 53, 129, 132, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
    ]);
    const file = new File([pngBytes], "pasted-chart.png", { type: "image/png" });
    const dt = new DataTransfer();
    dt.items.add(file);
    const event = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    document.dispatchEvent(event);
  });

  await expect(page.getByTestId("audit-paste-notice")).toContainText("已从剪贴板读取图表截图");
  expect(imageCalls).toBe(0);
});

test("图内检查结果支持导出 Markdown 核对单与可视化离线 HTML 核稿卡", async ({ page }) => {
  await page.goto("/audit?sample=conflict&autocheck=1");
  await expect(page.getByTestId("audit-report-actions")).toBeVisible({ timeout: 10_000 });

  const mdPromise = page.waitForEvent("download");
  await page.getByTestId("audit-export-md").click();
  const mdDownload = await mdPromise;
  expect(mdDownload.suggestedFilename()).toMatch(/^tuzheng-audit-[0-9a-f]{8}\.md$/);
  await expect(page.getByTestId("audit-export-status")).toContainText(".md");

  const htmlPromise = page.waitForEvent("download");
  await page.getByTestId("audit-export-html").click();
  const htmlDownload = await htmlPromise;
  expect(htmlDownload.suggestedFilename()).toMatch(/^tuzheng-audit-[0-9a-f]{8}\.html$/);
  await expect(page.getByTestId("audit-export-status")).toContainText(".html");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
