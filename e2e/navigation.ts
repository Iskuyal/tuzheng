import { expect, type Page } from "@playwright/test";

/**
 * 来源核验页的挂载确认与重载兜底。
 *
 * CI 上出现过一次样式表请求失败（GET /evidence-room.css 返回 net::ERR_NO_BUFFER_SPACE）：
 * web/main.ts 的样式导入属于模块图，有一条取不回来时应用不会挂载完成，用例只能等到
 * 定位样例按钮超时。这里把「页面没挂载」当成可重试的环境抖动处理：确认挂载失败就重载再确认，
 * 页面脚本、断言口径和超时预算都不改。trace 仍由 playwright.config 的 retain-on-failure 记录，
 * 重载次数用尽后照旧把最后一次断言错误抛出去，失败信息不被吞掉。
 */
const MOUNT_TIMEOUT = 15_000;
/** 最多重载两次：加上首次加载，一共三次机会。 */
const MOUNT_RETRIES = 2;

/**
 * 打开来源核验页并确认应用已挂载。
 *
 * 查询串（?sample= / ?replay=）也走同一个挂载判据：样例按钮与深链提示都是页面固有元素，
 * 挂载完成前同样不会出现，因此重载兜底对带查询串的地址一样成立。
 * 路径与查询串原样交给 page.goto；page.reload() 天然保留当前 URL，不需要额外拼接。
 */
export async function gotoSourceAudit(page: Page, path = "/source-audit"): Promise<void> {
  await page.goto(path);
  for (let attempt = 0; ; attempt += 1) {
    try {
      // try 里只有这一句可见性断言：能进 catch 就说明是「等了 15 秒按钮还没出现」。
      await expect(page.getByTestId("load-source-sample")).toBeVisible({ timeout: MOUNT_TIMEOUT });
      return;
    } catch (error) {
      if (attempt >= MOUNT_RETRIES) throw error;
      await page.reload();
    }
  }
}

/**
 * 打开首页并确认应用已挂载。
 *
 * 与来源核验页同理：首页标题组件渲染后才存在，样式表没取回来时整页不挂载。
 * 旧落地页已在 b177de7 下线，挂载判据改为当前首页的标题（.beta-page h1）。
 */
export async function gotoLanding(page: Page, path = "/"): Promise<void> {
  await page.goto(path);
  for (let attempt = 0; ; attempt += 1) {
    try {
      await expect(page.locator(".beta-page h1")).toBeVisible({ timeout: MOUNT_TIMEOUT });
      return;
    } catch (error) {
      if (attempt >= MOUNT_RETRIES) throw error;
      await page.reload();
    }
  }
}

/** 打开设置页并确认应用已挂载（与来源核验页共享 CI 样式加载抖动重载兜底）。 */
export async function gotoSettings(page: Page, path = "/settings"): Promise<void> {
  await page.goto(path);
  for (let attempt = 0; ; attempt += 1) {
    try {
      await expect(page.locator("main h1")).toBeVisible({ timeout: MOUNT_TIMEOUT });
      return;
    } catch (error) {
      if (attempt >= MOUNT_RETRIES) throw error;
      await page.reload();
    }
  }
}

/** 打开来源核验页并载入团队自制样例，让各用例从同一起点开始。 */
export async function openSourceAuditWithSample(page: Page): Promise<void> {
  await gotoSourceAudit(page);
  await page.getByTestId("load-source-sample").click();
  await expect(page.locator("#source-audit-caption")).toHaveValue(/.+/);
}
