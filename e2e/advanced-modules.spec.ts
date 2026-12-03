import { expect, test, type Page } from "@playwright/test";
import { gotoSourceAudit } from "./navigation.js";

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(widths.scroll, `页面出现横向溢出：scrollWidth ${widths.scroll} > clientWidth ${widths.client}`)
    .toBeLessThanOrEqual(widths.client + 1);
}

test("实验室第 4 页：MCP 2.0 协议试跑台可执行 tools/list 与确定性工具调用，0 次模型调用", async ({ page }) => {
  await gotoSourceAudit(page);
  const lab = page.getByTestId("trust-lab-panel");
  await lab.locator("summary").click();

  await page.getByTestId("trust-lab-tab-mcp").click();
  await expect(page.getByTestId("mcp-playground")).toBeVisible();
  await expect(page.getByTestId("mcp-meta")).toContainText("2024-11-05");
  await expect(page.getByTestId("mcp-meta")).toContainText("5");

  await page.getByTestId("mcp-preset-audit-growth").click();
  await expect(page.getByTestId("mcp-summary")).toContainText("不一致");
  await expect(page.getByTestId("mcp-response")).toContainText('"calculatedGrowthPercent": 25');

  await page.getByTestId("mcp-preset-verify-numeric").click();
  await expect(page.getByTestId("mcp-response")).toContainText('"verdict": "source-mismatch"');
  await expectNoHorizontalOverflow(page);
});

test("实验室第 5 页：真实归档评测与护栏可信度看板展示 30 题消融、入库门禁与诚实声明", async ({ page }) => {
  await gotoSourceAudit(page);
  const lab = page.getByTestId("trust-lab-panel");
  await lab.locator("summary").click();

  await page.getByTestId("trust-lab-tab-benchmarks").click();
  await expect(page.getByTestId("trust-benchmarks")).toBeVisible();
  await expect(page.getByTestId("bench-rag-bars")).toContainText("16 / 25");
  await expect(page.getByTestId("bench-holdout-card")).toContainText("holdout-v2");
  await expect(page.getByTestId("bench-holdout-card")).toContainText("未执行整组付费在线三臂评测");

  await page.getByTestId("bench-filter-unanswerable").click();
  await expect(page.getByTestId("bench-case-table").locator("tbody tr")).toHaveCount(5);
  await expectNoHorizontalOverflow(page);
});

test("离线图表失真体检工具箱：支持饼图加总、多柱截断与折线坡度体检并带入核验说明", async ({ page }) => {
  await page.goto("/audit?sample=conflict");
  await expect(page.locator("#page-title")).toBeVisible({ timeout: 15_000 });

  const toolbox = page.getByTestId("distortion-toolbox");
  await toolbox.locator("summary").click();
  await expect(page.getByTestId("pie-verdict")).toContainText("108%");

  await page.getByTestId("dist-tab-multibar").click();
  await expect(page.getByTestId("multibar-verdict")).toContainText("放大约");

  await page.getByTestId("dist-tab-line").click();
  await expect(page.getByTestId("line-verdict")).toContainText("拉陡");

  await page.getByTestId("dist-apply").click();
  await expect(page.getByTestId("pixel-ruler-conclusion")).toContainText("拉陡");
  await expectNoHorizontalOverflow(page);
});

test("单篇文章多图核查清单：收入已核对图表并导出汇总 Markdown 与 HTML 体检总表", async ({ page }) => {
  await page.goto("/audit?sample=conflict&autocheck=1");
  await expect(page.locator(".result-sheet .result-status").first()).toBeVisible({ timeout: 10_000 });

  const panel = page.getByTestId("article-batch-panel");
  await panel.locator("summary").click();
  await expect(page.getByTestId("article-batch-body")).toBeVisible();

  await page.getByTestId("batch-article-title").fill("季度经济推文多图核查");
  await page.getByTestId("batch-add-current").click();
  await expect(page.getByTestId("batch-stats")).toContainText("共 1 张");
  await expect(page.getByTestId("batch-stats")).toContainText("图内矛盾 1");

  const mdPromise = page.waitForEvent("download");
  await page.getByTestId("batch-export-md").click();
  const mdDownload = await mdPromise;
  expect(mdDownload.suggestedFilename()).toMatch(/^tuzheng-article-audit-[0-9a-f]{8}\.md$/);

  const htmlPromise = page.waitForEvent("download");
  await page.getByTestId("batch-export-html").click();
  const htmlDownload = await htmlPromise;
  expect(htmlDownload.suggestedFilename()).toMatch(/^tuzheng-article-audit-[0-9a-f]{8}\.html$/);
  await expectNoHorizontalOverflow(page);
});
