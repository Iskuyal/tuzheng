import { expect, test } from "@playwright/test";

test("首页使用真实样例，区分配文、免密钥回放和实时核验", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/source-audit/investigate**", route => { calls++; return route.abort(); });
  await page.goto("/");
  await page.getByRole("tab", { name: /读取图上数字/ }).press("End");
  await expect(page.getByRole("tab", { name: /对照公开来源/ })).toBeFocused();
  await expect(page.getByText("配文把同比数据误作环比。", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /核对这一条.*需密钥/ })).toBeVisible();
  await expect(page.getByRole("article", { name: "图内矛盾" })).toContainText("相差 15 个百分点");
  const axis = page.getByRole("article", { name: "纵轴截断" });
  await axis.getByText("查看样例原图").click();
  await expect(axis.locator("img")).toHaveAttribute("src", "/samples/axis-truncated.svg");
  await expect.poll(() => axis.locator("img").evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await axis.getByRole("button", { name: /切回 0 基线/ }).click();
  await expect(axis.locator(".va-axis-base")).toHaveText("0");
  await expect(axis).toContainText("(100 - 80) / 80 × 100 = 25%");
  const claims = page.getByRole("article", { name: "多条主张分组核对" });
  await expect(claims.locator(".va-mc-row").filter({ hasText: "利润" })).toContainText("请核对 2025 年预填值");
  await page.getByRole("link", { name: "看完整回放 · 免密钥" }).click();
  await expect(page.getByTestId("replay-status")).toBeVisible();
  expect(calls).toBe(0);
});

test("首页上传后可免密钥手动核对，改动摘录立即撤销结论", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/audit/image", route => { calls++; return route.abort(); });
  await page.route("**/api/source-audit/investigate**", route => { calls++; return route.abort(); });
  await page.route("**/api/runtime-status", route => route.fulfill({ json: { modelConfigured: false } }));
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "换成我的图" }).click();
  await (await chooser).setFiles({ name: "chart.png", mimeType: "image/png", buffer: await page.screenshot() });
  await expect(page.getByText(/尚未配置模型。可直接手动录入/)).toBeVisible();
  await expect(page.getByRole("button", { name: "读取整张图片" })).toBeDisabled();
  const manual = page.getByRole("button", { name: "手动录入 · 免密钥" });
  await expect(manual).toBeInViewport();
  await manual.click();
  await expect(page.getByTestId("field-titleOriginal")).toBeFocused();
  await page.getByTestId("field-titleOriginal").fill("收入增长40%");
  await page.getByTestId("field-claimedGrowthPercent").fill("40");
  for (const [i, key] of ["older", "newer"].entries()) {
    const editor = page.locator(".point-editor").nth(i);
    await editor.locator(".period-field input").fill(String(2024 + i));
    await editor.locator(".unit-field input").fill("万元");
    await page.getByTestId("field-" + key + "-value").fill(i ? "100" : "80");
    await page.locator("#" + key + "-evidence").fill(i ? "100 万元" : "80 万元");
  }
  await page.getByRole("button", { name: "确认读数并计算" }).click();
  await expect(page.locator("#audit-result")).toContainText("相差 15 个百分点");
  await expect(page.locator("#audit-result")).toBeFocused();
  await expect.poll(() => page.evaluate(() => {
    const nav = document.querySelector(".audit-step-nav")!.getBoundingClientRect();
    const title = document.querySelector("#audit-result .result-status")!.getBoundingClientRect();
    return title.top >= Math.max(0, nav.bottom) && title.bottom <= innerHeight;
  })).toBe(true);
  await expect(page.locator(".source-badge.manual")).toHaveText("手动录入");
  await page.getByRole("button", { name: "框选证据区域" }).click();
  await page.getByRole("button", { name: "取消框选" }).click();
  await expect(page.locator("#audit-result")).toContainText("相差 15 个百分点");
  const download = page.waitForEvent("download");
  await page.getByTestId("audit-export-md").click();
  const report = await (await download).createReadStream();
  let markdown = "";
  for await (const bytes of report) markdown += bytes.toString();
  expect(markdown).toContain("用户手动录入并确认");
  expect(markdown).toContain("较早读数原图摘录：80 万元");
  expect(markdown).toContain("较新读数原图摘录：100 万元");
  await page.locator("#older-evidence").fill("待复核");
  await expect(page.locator("#audit-result")).toHaveCount(0);
  await page.locator("#older-evidence").fill("80 万元");
  await page.getByRole("button", { name: "确认读数并计算" }).click();
  await page.getByTestId("upgrade-to-source-audit").click();
  await expect(page.locator("#source-audit-caption")).toHaveValue("收入增长40%");
  await expect(page.locator(".source-image-stage img")).toBeVisible();
  expect(calls).toBe(0);
});

test("样例尚在加载时不能提前展开空白 OCR 面板", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/audit/sample", async route => {
    await gate;
    await route.continue();
  });
  const loading = page.waitForRequest("**/api/audit/sample");
  await page.goto("/audit?sample=conflict");
  await loading;
  const toggle = page.getByTestId("edge-anchor-toggle");
  try {
    await expect(toggle).toBeDisabled({ timeout: 3000 });
  } finally {
    release();
  }
  await toggle.click();
  await expect(page.getByTestId("edge-anchor-summary")).toBeVisible();
});

test("只填标题也能重置，模型读取失败或取消后保留手动草稿", async ({ page }) => {
  await page.route("**/api/runtime-status", route => route.fulfill({ json: { modelConfigured: true } }));
  await page.goto("/audit");
  await page.locator("#chart-upload").setInputFiles("web/public/samples/conflict.png");
  await page.getByRole("button", { name: "手动录入 · 免密钥" }).click();
  const title = page.getByTestId("field-titleOriginal");
  const reset = page.getByRole("button", { name: "重置本次审计" });
  await title.fill("原图标题");
  await expect(reset).toBeEnabled({ timeout: 2500 });
  await reset.click();
  await expect(title).toHaveValue("");
  await title.fill("收入增长 40%");
  await page.locator("#older-evidence").fill("80 万元");
  await expect(page.locator(".reset-notice")).toHaveCount(0);
  await page.route("**/api/audit/image", route => route.fulfill({
    status: 504, json: { error: { code: "VISION_TIMEOUT", message: "读取超时" } },
  }));
  await page.getByRole("button", { name: "读取整张图片" }).click();
  await expect(page.locator(".review-column .error-message")).toContainText("读取超时");
  await expect(title).toHaveValue("收入增长 40%");
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/audit/image", async route => { await gate; await route.abort(); });
  try {
    await page.getByRole("button", { name: "重试读取整张图片" }).click();
    await page.getByRole("button", { name: "取消读取" }).click();
  } finally {
    release();
  }
  await expect(title).toHaveValue("收入增长 40%");
  await expect(page.locator("#older-evidence")).toHaveValue("80 万元");

  const sample = await page.request.post("/api/audit/sample", { data: { id: "consistent" } });
  const { observation } = await sample.json();
  const responseGate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/audit/image", async route => {
    await responseGate;
    await route.fulfill({ json: { observation: { ...observation, source: "vision-model" } } });
  });
  try {
    await page.getByRole("button", { name: "重试读取整张图片" }).click();
    await expect(page.getByRole("button", { name: "取消读取" })).toBeVisible();
    await title.fill("收入增长 42%");
  } finally {
    release();
  }
  await expect(page.locator(".review-column .error-message")).toContainText("已保留最新填写的内容");
  await expect(title).toHaveValue("收入增长 42%");
  await expect(page.locator(".source-badge.manual")).toHaveText("手动录入");
  await page.getByRole("button", { name: "读取整张图片" }).click();
  await expect(page.locator(".source-badge")).toHaveText("模型读取");
  await expect(page.getByTestId("field-titleOriginal")).toHaveAttribute("readonly", "");
});

test("多主张演示只自动核对收入，利润更正后才能得到正确的矛盾结论", async ({ page }) => {
  const checked: number[] = [];
  page.on("request", request => {
    if (request.url().endsWith("/api/audit/check")) checked.push(request.postDataJSON().newer.value);
  });
  await page.goto("/");
  await page.getByRole("article", { name: "多条主张分组核对" }).getByRole("button", { name: "用这张图核对" }).click();
  const cards = page.locator(".claim-observation-card");
  await expect(cards.nth(0).locator(".claim-result-sheet .result-status")).toHaveText("图内一致");
  await expect(cards.nth(1).locator(".confirmation-state")).toHaveText("待核对");
  await expect(cards.nth(2).locator(".confirmation-state")).toHaveText("待核对");
  const profit = cards.nth(1);
  await profit.locator(".claim-observation-summary").click();
  await expect(profit).toContainText("读数纠错练习");
  await expect(profit.locator(".claim-result-sheet")).toHaveCount(0);
  expect(checked).toEqual([100]);
  const newer = profit.locator(".claim-observation-point").nth(1);
  const value = newer.getByLabel("核对数值");
  const confirm = profit.getByRole("button", { name: "确认并计算此主张" });
  await expect(newer.locator(".claim-raw-observation")).toContainText("练习预填值");
  for (const wrong of ["70", "75"]) {
    await value.fill(wrong);
    await confirm.click();
    await expect(profit.getByRole("alert")).toContainText("与原图摘录不符");
    await expect(profit.locator(".claim-result-sheet")).toHaveCount(0);
    expect(checked).toEqual([100]);
  }
  await value.fill("100");
  await expect(profit.getByRole("alert")).toHaveCount(0);
  await profit.getByRole("button", { name: "确认并计算此主张" }).click();
  await expect(profit.locator(".claim-result-sheet")).toContainText("相差 60 个百分点");
  await expect(profit.locator(".claim-result-sheet .result-status")).toHaveText("图内矛盾");
  expect(checked).toEqual([100, 100]);
  await page.getByRole("button", { name: "重置本次审计" }).click();
  if (!(await value.isVisible())) await profit.locator(".claim-observation-summary").click();
  await expect(value).toHaveValue("70");
  await confirm.click();
  await expect(profit.getByRole("alert")).toContainText("与原图摘录不符");
  expect(checked).toEqual([100, 100]);
});

test("取消、重画及无效框选保留手动记录和最后一次有效选区", async ({ page }) => {
  await page.goto("/audit");
  await page.locator("#chart-upload").setInputFiles("web/public/samples/consistent.png");
  await page.getByRole("button", { name: "手动录入 · 免密钥" }).click();
  const title = page.getByTestId("field-titleOriginal");
  const older = page.getByTestId("field-older-value");
  await title.fill("收入增长40%");
  await older.fill("123");
  const start = page.getByRole("button", { name: "框选证据区域" });
  const cancel = page.getByRole("button", { name: "取消框选" });
  await start.click();
  await cancel.click();
  await expect(title).toHaveValue("收入增长40%");
  await expect(older).toHaveValue("123");
  await start.click();
  const overlay = page.locator(".crop-overlay");
  await overlay.scrollIntoViewIfNeeded();
  const box = (await overlay.boundingBox())!;
  await page.mouse.move(box.x + box.width * .2, box.y + box.height * .25);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .7, box.y + box.height * .75);
  await page.mouse.up();
  const preview = page.locator(".pending-crop-preview img");
  await expect(preview).toBeVisible();
  const src = await preview.getAttribute("src");
  await page.getByRole("button", { name: "重新框选" }).click();
  await overlay.click();
  await expect(page.getByText("请拖动并框住一块文字或数字区域。")).toBeVisible();
  await cancel.click();
  await expect(preview).toHaveAttribute("src", src!);
  await expect(older).toHaveValue("123");
  await expect(title).toHaveValue("收入增长40%");
});
