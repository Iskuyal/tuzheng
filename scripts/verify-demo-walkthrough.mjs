#!/usr/bin/env node
/**
 * 演示路径计时走查：按固定顺序走一遍「无密钥历史回放」，逐步记录耗时，写出可复查的证据。
 *
 * 为什么不自带 dev server：npm run dev 同时拉起 API(默认 3001，PORT 可覆盖) 与 Web(5173)，端口预检、
 * strictPort 与 tsx watch 的生命周期不归本脚本管；在这里 spawn 一份会和开发者手里的
 * 实例抢端口，也会把冷启动编译时间掺进测量值。脚本只探测、不启动，未就绪退出码 2。
 *
 * 只访问 127.0.0.1：非本机主机的请求在路由层直接 abort 并记入 blockedExternalRequests；
 * POST /api/source-audit/investigate 同样拦截并计数，用来证明这次走查没有触发模型调用。
 */
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";

const BASE_URL = (process.env.BASE_URL ?? "http://127.0.0.1:5173").replace(/\/+$/, "");
const REPLAY_ID = "product-live-2026-10-13";
const REPLAY_PATH = "/source-audit?replay=" + REPLAY_ID;
const EXPECTED_TOOL_EVENTS = 5;
const TARGET_RANGE_SECONDS = [300, 480];
const VIEWPORT = { width: 1280, height: 900 };
const OUT_DIR = resolve(
  process.argv.find((arg) => arg.startsWith("--output="))?.slice("--output=".length) ??
    "docs/evidence/national-finals-2026/06-demo-walkthrough",
);
const STEP_TIMEOUT_MS = 20_000;

const scriptStart = performance.now();
const nowMs = () => Math.round(performance.now() - scriptStart);
const localDate = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/** 前置探测：只判断地址是否有人应答，不启动任何东西。 */
async function probe(baseURL) {
  try {
    const response = await fetch(baseURL + "/", { signal: AbortSignal.timeout(3000), redirect: "manual" });
    return { reachable: true, status: response.status };
  } catch (error) {
    return { reachable: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

function readGitHead() {
  return new Promise((done) => {
    execFile("git", ["rev-parse", "--short", "HEAD"], { timeout: 5000 }, (error, stdout) => {
      if (error) done(null);
      else done(stdout.trim() || null);
    });
  });
}

const preflight = await probe(BASE_URL);
if (!preflight.reachable) {
  console.error("演示地址不可达：" + BASE_URL + "（" + preflight.reason + "）");
  console.error("请先运行 npm run dev（API 默认 3001 / Web 5173），或用 BASE_URL 指向已启动的网页端口。");
  process.exit(2);
}

await mkdir(OUT_DIR, { recursive: true });
const date = localDate();
const startedAt = new Date().toISOString();
const gitHead = await readGitHead();

const allowedHosts = new Set([new URL(BASE_URL).hostname, "127.0.0.1", "localhost"]);
const steps = [];
const failures = [];
const blockedExternalRequests = [];
const replayResponses = [];
let investigateCalls = 0;
let pageErrors = 0;

const browser = await chromium.launch({ channel: "msedge", headless: true });
const browserVersion = browser.version();
const context = await browser.newContext({
  viewport: VIEWPORT,
  deviceScaleFactor: 1,
  serviceWorkers: "block",
  locale: "zh-CN",
});

await context.route("**/*", async (route) => {
  let url;
  try {
    url = new URL(route.request().url());
  } catch {
    return route.abort();
  }
  if (!allowedHosts.has(url.hostname)) {
    blockedExternalRequests.push(url.href);
    return route.abort();
  }
  if (url.pathname === "/api/source-audit/investigate") {
    investigateCalls += 1;
    return route.abort();
  }
  return route.continue();
});

const page = await context.newPage();
page.setDefaultTimeout(STEP_TIMEOUT_MS);
page.on("pageerror", () => {
  pageErrors += 1;
});
page.on("response", (response) => {
  if (response.url().includes("/api/source-audit/replay")) {
    replayResponses.push({ url: response.url(), status: response.status() });
  }
});

const textOf = (locator) => locator.evaluate((node) => (node.textContent ?? "").replace(/\s+/g, " ").trim());
const countOf = (locator) => locator.count();

const ordered = [
  {
    name: "首页首屏",
    async run() {
      const response = await page.goto(BASE_URL + "/", { waitUntil: "domcontentloaded" });
      assert(response !== null, "首页导航没有返回响应");
      const heading = page.locator("main h1");
      await heading.waitFor({ state: "visible" });
      const headingText = await textOf(heading);
      assert(headingText.length > 0, "首页 h1 没有文字");
      return "首屏标题「" + headingText + "」可见";
    },
  },
  {
    name: "首页进入历史回放入口",
    async run() {
      const entry = page.locator('[data-testid="open-source-replay"]');
      await entry.waitFor({ state: "visible" });
      const href = await entry.getAttribute("href");
      assert(href === REPLAY_PATH, "入口 href 期望 " + REPLAY_PATH + "，实际 " + href);
      const entryText = await textOf(entry);
      assert(entryText.includes("历史回放"), "入口文案不含「历史回放」：" + entryText);
      await entry.click();
      await page.waitForURL((current) => current.pathname === "/source-audit" && current.searchParams.get("replay") === REPLAY_ID);
      const arrived = new URL(page.url());
      return "入口「" + entryText + "」→ " + arrived.pathname + arrived.search;
    },
  },
  {
    name: "回放结果区渲染完成",
    async run() {
      const current = new URL(page.url());
      assert(current.pathname === "/source-audit", "当前路径不是 /source-audit：" + current.pathname);
      assert(current.searchParams.get("replay") === REPLAY_ID, "replay 参数不对：" + current.searchParams.get("replay"));
      const sampleButton = page.locator('[data-testid="load-source-sample"]');
      await sampleButton.waitFor({ state: "visible" });
      await page.locator("#source-process").waitFor({ state: "visible" });
      const banner = page.locator('[data-testid="source-replay-banner"]');
      await banner.waitFor({ state: "visible" });
      const bannerText = await textOf(banner);
      assert(bannerText.includes("历史回放，非本次模型调用"), "回放横幅缺少「历史回放，非本次模型调用」：" + bannerText.slice(0, 80));
      assert(bannerText.includes("未调用模型"), "回放横幅缺少「未调用模型」");
      const okResponses = replayResponses.filter((entry) => entry.status === 200);
      assert(okResponses.length >= 1, "没有观察到 200 的 /api/source-audit/replay 响应：" + JSON.stringify(replayResponses));
      assert(investigateCalls === 0, "回放路径触发了 " + investigateCalls + " 次 /api/source-audit/investigate");
      return "样例按钮与 #source-process 可见；replay 接口 " + okResponses.length + " 次 200；investigate 0 次";
    },
  },
  {
    name: "展开工具轨迹",
    async run() {
      const details = page.locator("#source-process");
      const openBefore = await details.evaluate((node) => node.open);
      assert(openBefore === false, "#source-process 默认应为折叠状态");
      await details.locator("summary").first().click();
      const openAfter = await details.evaluate((node) => node.open);
      assert(openAfter === true, "#source-process 点击后仍未展开");
      const items = page.locator('[data-testid="tool-trace"] > li');
      await items.first().waitFor({ state: "visible" });
      const total = await countOf(items);
      assert(total === EXPECTED_TOOL_EVENTS, "工具事件期望 " + EXPECTED_TOOL_EVENTS + " 条，实际 " + total + " 条");
      const rows = [];
      for (let index = 0; index < total; index += 1) {
        const item = items.nth(index);
        const category = await textOf(item.locator('[data-testid="trace-category"]'));
        const status = await textOf(item.locator('[data-testid="trace-status"]'));
        assert(category.length > 0, "第 " + (index + 1) + " 条工具事件没有类别徽标");
        assert(status.length > 0, "第 " + (index + 1) + " 条工具事件没有状态徽标");
        rows.push(category + "/" + status);
      }
      return total + " 条工具事件，类别与状态齐全：" + rows.join("、");
    },
  },
  {
    name: "引用与主张",
    async run() {
      const badges = page.locator('#source-citations [data-testid="cited-badge"]');
      await badges.first().waitFor({ state: "visible" });
      const cited = await countOf(badges);
      assert(cited >= 1, "引用区没有出现「本次引用」徽标");
      const citedCards = page.locator("#source-citations .source-document-card.is-cited");
      const cards = await countOf(citedCards);
      assert(cards >= 1, "没有被标记为本次引用的来源卡片");
      const first = citedCards.first();
      const title = await textOf(first.locator("h3"));
      const href = await first.locator("a.source-document-link").getAttribute("href");
      assert(typeof href === "string" && href.length > 0, "来源「" + title + "」没有原始链接");
      const meta = await textOf(first.locator(".source-document-meta"));
      assert(meta.includes("发布"), "来源「" + title + "」缺少发布信息：" + meta);
      const claims = await countOf(page.locator("#source-claims article"));
      assert(claims >= 1, "配文主张区没有渲染任何主张卡片");
      return cited + " 条「本次引用」，来源「" + title + "」带原始链接与发布信息；主张卡片 " + claims + " 张";
    },
  },
  {
    name: "打开分享弹层",
    async run() {
      const trigger = page.locator('[data-testid="open-share"]');
      await trigger.waitFor({ state: "visible" });
      await trigger.click();
      const dialog = page.locator("dialog.room-share-dialog");
      await dialog.waitFor({ state: "visible" });
      const isOpen = await dialog.evaluate((node) => node.open);
      assert(isOpen === true, "分享弹层未进入 open 状态");
      const field = page.locator('[data-testid="share-summary-text"]');
      await field.waitFor({ state: "visible" });
      const summary = await field.inputValue();
      assert(summary.trim().length >= 20, "摘要过短，只有 " + summary.trim().length + " 字");
      assert(summary.includes("核验") || summary.includes("来源"), "摘要里没有核验/来源字样");
      return "弹层已打开，文字摘要 " + summary.trim().length + " 字";
    },
  },
  {
    name: "关闭弹层并还焦",
    async run() {
      const dialog = page.locator("dialog.room-share-dialog");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      const isOpen = await dialog.evaluate((node) => node.open);
      assert(isOpen === false, "按 Escape 后弹层仍是 open 状态");
      const active = await page.evaluate(() => {
        const element = document.activeElement;
        return { testid: element && element.getAttribute ? element.getAttribute("data-testid") : null, tag: element ? element.tagName : null };
      });
      assert(active.testid === "open-share", "Escape 后焦点落在 " + active.tag + "[data-testid=" + active.testid + "]，未回到「分享这次核验」按钮");
      return "Escape 关闭弹层，焦点回到「分享这次核验」按钮";
    },
  },
];

let haltedBy = null;
for (const entry of ordered) {
  const record = { name: entry.name, startedAtMs: nowMs(), durationMs: 0, ok: false, note: "" };
  if (haltedBy) {
    record.note = "未执行：第「" + haltedBy + "」步失败后停止";
    steps.push(record);
    continue;
  }
  const stepStart = performance.now();
  try {
    record.note = await entry.run();
    record.ok = true;
  } catch (error) {
    record.note = error instanceof Error ? error.message : String(error);
    haltedBy = entry.name;
    failures.push({ step: entry.name, message: record.note });
  } finally {
    record.durationMs = Math.round(performance.now() - stepStart);
    steps.push(record);
  }
}

const totalMs = nowMs();
await context.close();
await browser.close();

const withinTarget = totalMs >= TARGET_RANGE_SECONDS[0] * 1000 && totalMs <= TARGET_RANGE_SECONDS[1] * 1000;
const allPassed = failures.length === 0;
const report = {
  kind: "demo-walkthrough",
  scenario: "无密钥历史回放（replay=" + REPLAY_ID + "）",
  startedAt,
  baseUrl: BASE_URL,
  gitHead,
  viewport: { width: VIEWPORT.width, height: VIEWPORT.height, deviceScaleFactor: 1 },
  browser: { channel: "msedge", version: browserVersion },
  steps,
  totalMs,
  totalSeconds: Number((totalMs / 1000).toFixed(2)),
  targetRangeSeconds: TARGET_RANGE_SECONDS,
  withinTarget,
  allPassed,
  failures,
  investigateRequests: investigateCalls,
  replayResponses,
  blockedExternalRequests,
  pageErrors,
  boundary:
    "耗时是机器操作与页面渲染的实测值，不是人讲稿的耗时；300–480 秒的目标针对台上讲解，本脚本量到的秒数不能替代彩排掐表。",
};
const jsonName = "walkthrough-" + date + ".json";
await writeFile(join(OUT_DIR, jsonName), JSON.stringify(report, null, 2) + "\n", "utf8");

const stepRows = steps
  .map((step) => "| " + step.name + " | " + step.durationMs + " | " + (step.ok ? "通过" : "失败") + " | " + step.note.replace(/\|/g, "\\|") + " |")
  .join("\n");
const readme = [
  "# 06 演示路径计时走查",
  "",
  "由 \`scripts/verify-demo-walkthrough.mjs\` 生成；最后一次运行 " + startedAt + "。",
  "",
  "## 这个脚本测什么",
  "",
  "它用 Playwright（channel \`msedge\`，视口 1280×900、deviceScaleFactor 1）按固定顺序走一遍**无密钥历史回放**路径，逐步记录耗时，并断言每一步真的渲染出来了：",
  "",
  "1. 打开首页 " + BASE_URL + "/，等首屏标题可见。",
  "2. 从首页入口「看一份真实核验记录（历史回放）」进入 " + BASE_URL + REPLAY_PATH + "，先校验 href 再点击。",
  "3. 等回放结果区渲染完成：样例按钮与 \`#source-process\` 可见，横幅写明「历史回放，非本次模型调用」「未调用模型」，且 \`/api/source-audit/replay\` 返回 200、\`investigate\` 0 次。",
  "4. 展开 \`#source-process\`，断言恰好 " + EXPECTED_TOOL_EVENTS + " 条工具事件，每条都有类别与状态徽标。",
  "5. 在引用区断言至少 1 条「本次引用」，其来源卡片带原始链接与发布信息。",
  "6. 点「分享这次核验」，断言弹层打开且能取到文字摘要。",
  "7. 按 Escape 关闭弹层，断言弹层收起且焦点回到触发按钮。",
  "",
  "## 怎么跑",
  "",
  "\`\`\`bash",
  "npm run dev          # 另开一个终端：API 默认 3001（PORT 可覆盖）/ Web 5173",
  "node scripts/verify-demo-walkthrough.mjs",
  "\`\`\`",
  "",
  "- 端口不是默认值时：\`BASE_URL=http://127.0.0.1:5322 node scripts/verify-demo-walkthrough.mjs\`（配合 \`PORT\` / \`WEB_PORT\`）。",
  "- 换输出目录：\`node scripts/verify-demo-walkthrough.mjs --output=<目录>\`，默认就是本目录。",
  "- 退出码：0 全步通过；1 有断言失败（失败步骤名与错误写进 JSON 的 \`failures\`）；2 演示地址不可达，提示先起 \`npm run dev\`。",
  "- 脚本不自带 dev server，也不联网：非 127.0.0.1 的请求在路由层直接 abort 并记入 \`blockedExternalRequests\`；\`POST /api/source-audit/investigate\` 同样拦截并计数，用来证明这次走查没有触发模型调用。",
  "",
  "## 它量的是什么",
  "",
  "\`durationMs\` 是**机器操作 + 页面渲染**的实测耗时：导航、等待渲染、点击折叠面板、打开弹层。它**不是**人讲稿的耗时——讲解词、停顿、看观众的时间不在其中。赛事计划里「演示路径 5–8 分钟走完」的目标针对台上讲解，本脚本只能证明这条路径在机器上确实通畅，秒数不能替代上台前的掐表彩排。",
  "",
  "## 最近一次运行",
  "",
  "| 步骤 | 耗时 ms | 结果 | 说明 |",
  "| --- | --- | --- | --- |",
  stepRows,
  "",
  "总耗时 " + totalMs + " ms（" + (totalMs / 1000).toFixed(2) + " 秒），是否落在 " + TARGET_RANGE_SECONDS[0] + "–" + TARGET_RANGE_SECONDS[1] + " 秒区间：**" + (withinTarget ? "是" : "否") + "**。浏览器 msedge " + browserVersion + "，基线提交 \`" + (gitHead ?? "未读到") + "\`。完整数据见 [" + jsonName + "](" + jsonName + ")。",
  "",
  "## 不覆盖什么",
  "",
  "- **不验证模型**：只走归档回放，0 次真实模型调用；当前构建下的真实延迟、费用、连接状态都没测。",
  "- **不验证讲稿**：没有朗读、没有计时彩排，300–480 秒的讲解目标仍未由本脚本证明。",
  "- **只覆盖一份回放记录**：" + REPLAY_ID + " 一份归档、一条 CPI 样例；其他样例、非法 replay id、超时分支都不在走查范围内。",
  "- **选择器依赖现有结构**：\`data-testid\` 与 \`#source-process\`、\`#source-citations\` 等钩子若改名，脚本会失败而不是放宽断言。",
  "- **回放接口失败时的表现**：第 3 步会因横幅或接口断言失败而停下，后续步骤标记为「未执行」，退出码 1；它不会退回成一次真实核验。",
  "- **不覆盖多个视口**：只跑 1280×900；320/390 的窄屏回归由 \`e2e/\` 负责。",
  "",
].join("\n");
await writeFile(join(OUT_DIR, "README.md"), readme, "utf8");

console.log("演示路径计时走查");
for (const step of steps) {
  console.log("  " + (step.ok ? "✓" : "✗") + " " + step.name + "  " + step.durationMs + " ms  " + step.note);
}
console.log(
  "总耗时 " + totalMs + " ms（" + (totalMs / 1000).toFixed(2) + " 秒）；300–480 秒区间：" + (withinTarget ? "是" : "否") +
    "；investigate 调用 " + investigateCalls + " 次；外部请求拦截 " + blockedExternalRequests.length + " 次",
);
console.log("产物：" + join(OUT_DIR, jsonName) + "、" + join(OUT_DIR, "README.md"));
if (!allPassed) {
  console.error("走查未通过：" + failures.map((entry) => entry.step).join("、"));
  process.exitCode = 1;
}
