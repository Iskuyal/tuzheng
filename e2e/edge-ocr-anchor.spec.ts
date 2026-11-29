import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// 端侧 OCR 交叉校对只使用页面内联的演示坐标，不读取模型、不需要 API Key，
// 也不发出任何网络请求（端侧引擎在当前环境一律以 unavailable 结束）。

const FIELD_TESTID = /^field-/;

async function readCount(page: Page, testId: string): Promise<number> {
  const text = await page.getByTestId(testId).innerText();
  const digits = text.match(/\d+/);
  return digits === null ? Number.NaN : Number(digits[0]);
}

/** 打开图内工作台并展开端侧校对区；返回本页累计的 pageerror 消息。 */
async function openAnchorSection(page: Page): Promise<string[]> {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });
  await page.goto("/audit?sample=conflict");
  const toggle = page.getByTestId("edge-anchor-toggle");
  // 首次进入要等开发服务器与按需加载的校对模块就绪，给足时间。
  await expect(toggle).toBeVisible({ timeout: 30_000 });
  await expect(toggle).toBeEnabled({ timeout: 30_000 });
  await toggle.click();
  await expect(page.getByTestId("edge-anchor-summary")).toBeVisible({ timeout: 30_000 });
  return pageErrors;
}

test.beforeAll(async ({ request }) => {
  await expect
    .poll(async () => (await request.get("/api/samples")).status(), { timeout: 30_000 })
    .toBe(200);
});

test("展开端侧校对后概览三项之和等于条目总数", async ({ page }) => {
  const pageErrors = await openAnchorSection(page);

  const total = await readCount(page, "edge-anchor-total");
  const matched = await readCount(page, "edge-anchor-matched");
  const conflict = await readCount(page, "edge-anchor-conflict");
  const unanchored = await readCount(page, "edge-anchor-unanchored");

  expect(total).toBeGreaterThan(0);
  expect(matched + conflict + unanchored).toBe(total);

  // 本环境没有注入端侧加载器：明确降级，而不是假造识别结果。
  await expect(page.getByTestId("edge-anchor-notice")).toContainText("端侧 OCR 引擎当前离线或未加载");
  // 端侧能力小字仍然如实显示三项。
  const caps = page.getByTestId("edge-anchor-caps");
  await expect(caps).toContainText("WebGPU");
  await expect(caps).toContainText("WASM");
  await expect(caps).toContainText("Worker");

  expect(pageErrors).toEqual([]);
});

test("打开内置样例坐标演示后能看到一致框与分歧框", async ({ page }) => {
  const pageErrors = await openAnchorSection(page);

  await page.getByTestId("edge-anchor-demo-toggle").check();
  await expect(page.getByTestId("anchor-canvas")).toBeVisible();

  const matchedFrames = page.locator('[data-testid^="anchor-frame-"][data-kind="matched"]');
  const conflictFrames = page.locator('[data-testid^="anchor-frame-"][data-kind="conflict"]');
  await expect(matchedFrames.first()).toBeVisible();
  await expect(conflictFrames.first()).toBeVisible();
  expect(await matchedFrames.count()).toBeGreaterThanOrEqual(1);
  expect(await conflictFrames.count()).toBeGreaterThanOrEqual(1);

  // 分歧框要同时给出双方读数，读者才知道差在哪。
  await expect(page.locator('[data-testid^="anchor-frame-"][data-kind="conflict"]').first()).toHaveAttribute(
    "aria-label",
    /记录.*图内/,
  );

  const total = await readCount(page, "edge-anchor-total");
  const matched = await readCount(page, "edge-anchor-matched");
  const conflict = await readCount(page, "edge-anchor-conflict");
  const unanchored = await readCount(page, "edge-anchor-unanchored");
  expect(matched + conflict + unanchored).toBe(total);
  expect(conflict).toBeGreaterThanOrEqual(1);

  expect(pageErrors).toEqual([]);
});

test("点分歧条目会聚焦对应输入框并显示局部放大", async ({ page }) => {
  const pageErrors = await openAnchorSection(page);

  await page.getByTestId("edge-anchor-demo-toggle").check();
  await expect(page.getByTestId("anchor-magnifier")).toBeVisible();

  const conflictButton = page.locator('li[data-kind="conflict"] button').first();
  await expect(conflictButton).toBeVisible();
  const conflictId = (await conflictButton.getAttribute("data-testid"))!.replace("anchor-item-", "");
  await conflictButton.click();

  // 焦点落到页面已有的数值输入框上，沿用原有编辑链路。
  const focusedField = page.locator("input:focus, textarea:focus");
  await expect(focusedField).toHaveCount(1);
  await expect(focusedField).toHaveAttribute("data-testid", FIELD_TESTID);

  // 该条目在列表里进入选中态，画布上的对应框高亮。
  await expect(conflictButton).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId(`anchor-frame-${conflictId}`)).toHaveAttribute("data-active", "true");

  // 放大窗用同一张图做 background-position 裁切，不额外取图。
  const magnifier = page.locator('[data-testid="anchor-magnifier"] .aoc-magnifier-window');
  const background = await magnifier.evaluate((element) => {
    const style = getComputedStyle(element);
    return { image: style.backgroundImage, size: style.backgroundSize, position: style.backgroundPosition };
  });
  expect(background.image).toContain("url(");
  expect(background.size).not.toBe("auto");
  expect(background.position).not.toBe("0% 0%");

  expect(pageErrors).toEqual([]);
});

test("键盘 Enter 也能定位，并尊重系统减少动效设置", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const pageErrors = await openAnchorSection(page);
  await page.getByTestId("edge-anchor-demo-toggle").check();
  await expect(page.getByTestId("anchor-canvas")).toBeVisible();

  // 框本身是可聚焦按钮，Enter 触发与点击同一路径。
  const frame = page.locator('[data-testid^="anchor-frame-"][data-kind="conflict"]').first();
  await frame.focus();
  await expect(frame).toBeFocused();
  await frame.press("Enter");

  const focusedField = page.locator("input:focus, textarea:focus");
  await expect(focusedField).toHaveCount(1);
  await expect(focusedField).toHaveAttribute("data-testid", FIELD_TESTID);
  await expect(frame).toHaveAttribute("data-active", "true");

  // 减少动效下只做静态加粗，不再脉冲。
  const motion = await frame.evaluate((element) => {
    const fill = element.querySelector(".aoc-frame-fill");
    const ring = element.querySelector(".aoc-frame-ring");
    return {
      animation: fill ? getComputedStyle(fill).animationName : null,
      strokeWidth: ring ? getComputedStyle(ring).strokeWidth : null,
    };
  });
  expect(motion.animation === "none" || motion.animation === "").toBe(true);
  expect(motion.strokeWidth).toBe("3.5px");

  expect(pageErrors).toEqual([]);
});

test("展开端侧校对后三视口都没有横向溢出", async ({ page }) => {
  const pageErrors = await openAnchorSection(page);
  await page.getByTestId("edge-anchor-demo-toggle").check();
  await expect(page.getByTestId("anchor-canvas")).toBeVisible();

  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth };
  });
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);

  const sectionOverflow = await page.getByTestId("edge-anchor").evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(sectionOverflow.scrollWidth).toBeLessThanOrEqual(sectionOverflow.clientWidth + 1);

  expect(pageErrors).toEqual([]);
});
