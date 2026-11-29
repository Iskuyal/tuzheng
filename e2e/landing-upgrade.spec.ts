import { expect, test, type Page } from "@playwright/test";
import { tabTo } from "./keyboard.js";
import { gotoLanding } from "./navigation.js";

/**
 * 首屏「本轮新增能力」证据条。
 *
 * 四张卡都在首页里，不 mock 任何接口：卡片自身是纯链接，点开才发生跳转。
 * 这里验的是评委在 10 秒内能不能看见「这轮新增了什么」——所以断言卡在不在、
 * 去向对不对、免不免 Key 写没写清、键盘能不能到、320px 会不会横向溢出。
 */

interface Capability {
  slug: string;
  title: string;
  href: string;
  requiresKey: boolean;
}

const CAPABILITIES: Capability[] = [
  { slug: "cross-anchor", title: "端云交叉锚定", href: "/audit?sample=cross-b-conflict", requiresKey: false },
  { slug: "pixel-ruler", title: "像素级柱高标尺", href: "/audit?sample=axis-truncated", requiresKey: false },
  { slug: "live-trace", title: "活的调查现场", href: "/source-audit", requiresKey: true },
  { slug: "voice-readout", title: "把结论念给你听", href: "/source-audit", requiresKey: true },
];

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
  expect(
    widths.scroll,
    `页面出现横向溢出：scrollWidth ${widths.scroll} 大于 clientWidth ${widths.client}`,
  ).toBeLessThanOrEqual(widths.client + 1);
}

test("能力证据条：四张卡都在，标题与去向正确，免 Key 与需密钥各自写明", async ({ page }) => {
  const errors = watchPageErrors(page);
  await gotoLanding(page);

  const strip = page.locator(".landing-upgrade");
  await expect(strip).toBeVisible();
  await expect(strip).toContainText("本轮新增");

  for (const card of CAPABILITIES) {
    const locator = page.getByTestId(`landing-capability-${card.slug}`);
    await expect(locator, `landing-capability-${card.slug} 应可见`).toBeVisible();
    await expect(locator).toContainText(card.title);
    await expect(locator).toHaveAttribute("href", card.href);
    // 每张卡都必须自己说明免不免 Key，不能靠读者猜。
    await expect(locator).toContainText(card.requiresKey ? "需密钥" : "免 Key");
    await expect(locator).toHaveAttribute("aria-label", card.requiresKey ? /需要模型密钥/ : /免 Key/);
  }

  // 两张免 Key 的卡不许混进「需密钥」标注，两张要密钥的也不许自称免 Key。
  for (const card of CAPABILITIES.filter((item) => item.requiresKey)) {
    const locator = page.getByTestId(`landing-capability-${card.slug}`);
    await expect(locator).not.toContainText("免 Key");
  }

  // 四张卡都是真实链接元素，不是 div 假按钮。
  await expect(strip.locator("a.landing-capability")).toHaveCount(CAPABILITIES.length);

  expect(errors).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("能力证据条：原有首屏入口一个都没被动过", async ({ page }) => {
  await gotoLanding(page);

  await expect(page.getByTestId("open-source-replay")).toHaveAttribute(
    "href",
    "/source-audit?replay=product-live-2026-10-13",
  );
  await expect(page.locator("#landing-source-upload")).toBeAttached();
  await expect(page.locator(".room-hero-actions a")).toHaveCount(3);
  await expect(page.locator(".room-hero-actions")).toContainText("试用 CPI 来源核验样例");
  await expect(page.locator(".room-hero-actions")).toContainText("只有截图？先做图内检查");
  await expect(page.getByTestId("judge-demo-card-conflict")).toBeVisible();
  await expect(page.getByTestId("judge-demo-card-source-sample")).toBeVisible();
});

test("能力证据条：四张卡都能用键盘 Tab 到达", async ({ page }) => {
  await gotoLanding(page);

  for (const card of CAPABILITIES) {
    const locator = page.getByTestId(`landing-capability-${card.slug}`);
    await tabTo(page, locator);
    await expect(locator).toBeFocused();
  }
});

test("能力证据条：回车打开像素标尺卡后能看到标尺面板", async ({ page }) => {
  const errors = watchPageErrors(page);
  await gotoLanding(page);

  const card = page.getByTestId("landing-capability-pixel-ruler");
  await tabTo(page, card);
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/audit\?sample=axis-truncated/);
  await expect(page.locator("#page-title")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("pixel-ruler")).toBeVisible({ timeout: 30_000 });

  expect(errors).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("Ctrl+V 引导：写着可以直接贴图，只说图片，不承诺任何内容都能贴", async ({ page }) => {
  const errors = watchPageErrors(page);
  await gotoLanding(page);

  const guide = page.locator(".landing-paste");
  await expect(guide).toBeVisible();
  await expect(guide).toContainText("直接贴图");
  await expect(guide).toContainText("只认图片");
  await expect(guide.locator("kbd")).toHaveCount(2);
  await expect(guide).toContainText("Ctrl");
  await expect(guide).toContainText("V");
  // 产品真实行为：纯文本不会被拦下，文案里不能写成「任何内容都能贴」。
  await expect(guide).toContainText("纯文字粘贴不会被拦下");
  await expect(guide).not.toContainText("任何内容");

  expect(errors).toEqual([]);
});

test("能力证据条：窄屏下卡片单列排布，页面没有横向溢出", async ({ page }) => {
  await gotoLanding(page);

  const columns = await page.locator(".landing-capability-grid").evaluate((grid) => {
    const style = getComputedStyle(grid);
    return style.gridTemplateColumns.split(" ").filter(Boolean).length;
  });
  const viewport = page.viewportSize();
  if (viewport !== null && viewport.width <= 768) {
    expect(columns, "≤768px 应排成单列").toBe(1);
  }

  for (const card of CAPABILITIES) {
    const box = await page.getByTestId(`landing-capability-${card.slug}`).boundingBox();
    expect(box, `landing-capability-${card.slug} 应有尺寸`).not.toBeNull();
    if (box !== null && viewport !== null) {
      expect(box.x, "卡片左边界不应越过视口").toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, "卡片右边界不应超出视口").toBeLessThanOrEqual(viewport.width + 1);
    }
  }

  await expectNoHorizontalOverflow(page);
});
