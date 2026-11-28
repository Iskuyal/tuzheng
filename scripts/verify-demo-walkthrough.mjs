#!/usr/bin/env node
/**
 * 演示路径计时走查：按固定顺序走一遍「无密钥历史回放」，逐步记录耗时，写出可复查的证据。
 *
 * 视口：默认跑三档 320×640、390×844、1280×900，与 config/playwright.config.ts 的 projects 一一对应
 * （那里也是这三档，不在这里自创第四档）。每档独立建浏览器上下文、独立跑完 7 步、独立记录
 * steps / startedAtMs / durationMs / ok / note；顶层 allPassed 要三档全部通过才是 true。
 * 只排查一档时用 --viewport=390 或 VIEWPORT=390x844（也可写 320x640 这种全称）。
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
// 三档视口与 config/playwright.config.ts 的 projects 同源：两档窄屏 + 一档桌面回归。
// 桌面档同时是基准档：顶层的 viewport / steps / totalMs 都取它，保证与切三档前的旧字段同义。
const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
];
const BASELINE_VIEWPORT = { width: 1280, height: 900 };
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
const viewportLabel = (viewport) => viewport.width + "x" + viewport.height;

function usageError(message) {
  console.error(message);
  console.error(
    "可用视口：" + VIEWPORTS.map(viewportLabel).join("、") + "；不传参数时三档全跑，例如 --viewport=390 或 VIEWPORT=390x844。",
  );
  process.exit(2);
}

/** 视口选择：默认三档全跑；--viewport / VIEWPORT 只跑一档，便于排查。 */
function selectViewports() {
  const raw =
    process.argv.find((arg) => arg.startsWith("--viewport="))?.slice("--viewport=".length) ?? process.env.VIEWPORT;
  if (raw === undefined) return { requested: null, picked: VIEWPORTS };
  const spec = String(raw).trim().toLowerCase();
  const match = /^(\d+)(?:x(\d+))?$/.exec(spec);
  if (!match) usageError("视口参数无法识别：「" + raw + "」。");
  const width = Number(match[1]);
  const height = match[2] === undefined ? null : Number(match[2]);
  const picked = VIEWPORTS.filter(
    (viewport) => viewport.width === width && (height === null || viewport.height === height),
  );
  if (picked.length === 0) usageError("不在三档视口内：「" + raw + "」。");
  return { requested: spec, picked };
}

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

const textOf = (locator) => locator.evaluate((node) => (node.textContent ?? "").replace(/\s+/g, " ").trim());
const countOf = (locator) => locator.count();

/**
 * 7 步固定顺序；每档视口都新建一份，闭包绑到那一档的 page 与 state 上。
 * state.replayResponses / state.investigateCalls 是该档自己的计数，不能共用模块级变量。
 */
const buildSteps = (page, state) => [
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
      await page.waitForURL(
        (current) => current.pathname === "/source-audit" && current.searchParams.get("replay") === REPLAY_ID,
      );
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
      const okResponses = state.replayResponses.filter((entry) => entry.status === 200);
      assert(okResponses.length >= 1, "没有观察到 200 的 /api/source-audit/replay 响应：" + JSON.stringify(state.replayResponses));
      assert(state.investigateCalls() === 0, "回放路径触发了 " + state.investigateCalls() + " 次 /api/source-audit/investigate");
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
        return {
          testid: element && element.getAttribute ? element.getAttribute("data-testid") : null,
          tag: element ? element.tagName : null,
        };
      });
      assert(
        active.testid === "open-share",
        "Escape 后焦点落在 " + active.tag + "[data-testid=" + active.testid + "]，未回到「分享这次核验」按钮",
      );
      return "Escape 关闭弹层，焦点回到「分享这次核验」按钮";
    },
  },
];

/** 跑一档视口：独立上下文、独立计数、独立 7 步。 */
async function runViewport(browser, viewport, allowedHosts) {
  const steps = [];
  const failures = [];
  const blockedExternalRequests = [];
  const replayResponses = [];
  let investigateCalls = 0;
  let pageErrors = 0;
  const viewportStart = nowMs();

  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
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
  const state = { replayResponses, investigateCalls: () => investigateCalls };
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

  let haltedBy = null;
  for (const entry of buildSteps(page, state)) {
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

  const totalMs = nowMs() - viewportStart;
  await context.close();
  return {
    record: {
      viewport: { width: viewport.width, height: viewport.height },
      steps,
      totalMs,
      allPassed: failures.length === 0,
      failures,
    },
    investigateRequests: investigateCalls,
    replayResponses,
    blockedExternalRequests,
    pageErrors,
  };
}

const preflight = await probe(BASE_URL);
if (!preflight.reachable) {
  console.error("演示地址不可达：" + BASE_URL + "（" + preflight.reason + "）");
  console.error("请先运行 npm run dev（API 默认 3001 / Web 5173），或用 BASE_URL 指向已启动的网页端口。");
  process.exit(2);
}

const selection = selectViewports();
await mkdir(OUT_DIR, { recursive: true });
const date = localDate();
const startedAt = new Date().toISOString();
const gitHead = await readGitHead();
const allowedHosts = new Set([new URL(BASE_URL).hostname, "127.0.0.1", "localhost"]);

const browser = await chromium.launch({ channel: "msedge", headless: true });
const browserVersion = browser.version();
const runs = [];
for (const viewport of selection.picked) {
  console.log("视口 " + viewportLabel(viewport) + " 开跑…");
  runs.push(await runViewport(browser, viewport, allowedHosts));
}
await browser.close();

const viewports = runs.map((run) => run.record);
const baselineRun =
  runs.find(
    (run) => run.record.viewport.width === BASELINE_VIEWPORT.width && run.record.viewport.height === BASELINE_VIEWPORT.height,
  ) ?? runs[0];
const isBaselineViewport =
  baselineRun.record.viewport.width === BASELINE_VIEWPORT.width &&
  baselineRun.record.viewport.height === BASELINE_VIEWPORT.height;
const viewportsTotalMs = viewports.reduce((sum, entry) => sum + entry.totalMs, 0);
const slowestRun = runs.reduce((slowest, run) => (run.record.totalMs > slowest.record.totalMs ? run : slowest), runs[0]);
const failures = runs.flatMap((run) =>
  run.record.failures.map((entry) => ({
    viewport: viewportLabel(run.record.viewport),
    step: entry.step,
    message: entry.message,
  })),
);
const allPassed = viewports.every((entry) => entry.allPassed);
const baselineTotalMs = baselineRun.record.totalMs;
const withinTarget = baselineTotalMs >= TARGET_RANGE_SECONDS[0] * 1000 && baselineTotalMs <= TARGET_RANGE_SECONDS[1] * 1000;
const coversAllViewports =
  selection.picked.length === VIEWPORTS.length &&
  VIEWPORTS.every((viewport) =>
    selection.picked.some((picked) => picked.width === viewport.width && picked.height === viewport.height),
  );

const report = {
  kind: "demo-walkthrough",
  scenario:
    "无密钥历史回放（replay=" + REPLAY_ID + "），" +
    (coversAllViewports
      ? "三档视口各走一遍"
      : "只跑 " + selection.picked.map(viewportLabel).join("、") + " 一档（--viewport 排查模式）"),
  startedAt,
  baseUrl: BASE_URL,
  gitHead,
  // 以下 viewport / browser / steps / totalMs / totalSeconds / withinTarget 与切三档前的旧字段同义：
  // 都取基准档（1280×900）那一档，单档语义不变；三档的完整数据在 viewports[]，累计值见 viewportsTotalMs。
  // 只跑一档时没有 1280×900，baselineRun 退化为 runs[0]，下面 baselineViewportIsBaseline 会标成 false。
  viewport: { width: baselineRun.record.viewport.width, height: baselineRun.record.viewport.height, deviceScaleFactor: 1 },
  baselineViewportIsBaseline: isBaselineViewport,
  browser: { channel: "msedge", version: browserVersion },
  viewportSelection: {
    requested: selection.requested,
    picked: selection.picked.map(viewportLabel),
    allViewportsCovered: coversAllViewports,
  },
  steps: baselineRun.record.steps,
  totalMs: baselineTotalMs,
  totalSeconds: Number((baselineTotalMs / 1000).toFixed(2)),
  totalMsSemantics: {
    totalMs: "基准档单档耗时，与旧字段同义",
    viewportsTotalMs: coversAllViewports
      ? "三档累计（三档串行跑，相加即总墙上时间）"
      : "所选档累计（只跑一档时等于该档耗时）",
    slowestViewportMs: "单档最长耗时，取三档中最大的一档",
  },
  viewportsTotalMs,
  slowestViewport: viewportLabel(slowestRun.record.viewport),
  slowestViewportMs: slowestRun.record.totalMs,
  targetRangeSeconds: TARGET_RANGE_SECONDS,
  withinTarget,
  allPassed,
  failures,
  viewports,
  investigateRequests: runs.reduce((sum, run) => sum + run.investigateRequests, 0),
  replayResponses: runs.flatMap((run) =>
    run.replayResponses.map((entry) => ({ ...entry, viewport: viewportLabel(run.record.viewport) })),
  ),
  blockedExternalRequests: runs.flatMap((run) => run.blockedExternalRequests),
  pageErrors: runs.reduce((sum, run) => sum + run.pageErrors, 0),
  boundary:
    "耗时是机器操作与页面渲染的实测值，不是人讲稿的耗时；" +
    "totalMs 是基准档（1280×900）单档耗时，viewportsTotalMs 是三档累计，slowestViewportMs 是单档最长，三者互不替代；" +
    "300–480 秒的目标针对台上讲解，本脚本量到的秒数不能替代彩排掐表。",
};

const jsonName = coversAllViewports
  ? "walkthrough-" + date + "-three-viewports.json"
  : "walkthrough-" + date + "-viewport-" + viewports.map((entry) => viewportLabel(entry.viewport)).join("+") + ".json";
await writeFile(join(OUT_DIR, jsonName), JSON.stringify(report, null, 2) + "\n", "utf8");

const viewportSections = viewports
  .map((entry) => {
    const rows = entry.steps
      .map(
        (step) =>
          "| " + step.name + " | " + step.durationMs + " | " + (step.ok ? "通过" : "失败") + " | " + step.note.replace(/\|/g, "\\|") + " |",
      )
      .join("\n");
    return [
      "### " + viewportLabel(entry.viewport) + "（" + (entry.allPassed ? "全步通过" : "有失败步骤") + "）",
      "",
      "| 步骤 | 耗时 ms | 结果 | 说明 |",
      "| --- | --- | --- | --- |",
      rows,
      "",
      "本档总耗时 " + entry.totalMs + " ms（" + (entry.totalMs / 1000).toFixed(2) + " 秒）。",
      "",
    ].join("\n");
  })
  .join("\n");

const readme = [
  "# 06 演示路径计时走查",
  "",
  "由 `scripts/verify-demo-walkthrough.mjs` 生成；最后一次运行 " + startedAt + "。",
  "",
  "## 这个脚本测什么",
  "",
  "它用 Playwright（channel `msedge`、deviceScaleFactor 1）" +
    (coversAllViewports
      ? "**按三档视口各走一遍**同一段**无密钥历史回放**路径：" + VIEWPORTS.map(viewportLabel).join("、") +
        "。三档与 `config/playwright.config.ts` 的 projects 一一对应，不另加第四档。"
      : "在 **" + selection.picked.map(viewportLabel).join("、") + "** 一档上走一遍**无密钥历史回放**路径（本次是 `--viewport` 排查运行，不是三档全跑）。") +
    "每档都按固定顺序跑下面 7 步，逐步记录耗时，并断言每一步真的渲染出来了：",
  "",
  "1. 打开首页 " + BASE_URL + "/，等首屏标题可见。",
  "2. 从首页入口「看一份真实核验记录（历史回放）」进入 " + BASE_URL + REPLAY_PATH + "，先校验 href 再点击。",
  "3. 等回放结果区渲染完成：样例按钮与 `#source-process` 可见，横幅写明「历史回放，非本次模型调用」「未调用模型」，且 `/api/source-audit/replay` 返回 200、`investigate` 0 次。",
  "4. 展开 `#source-process`，断言恰好 " + EXPECTED_TOOL_EVENTS + " 条工具事件，每条都有类别与状态徽标。",
  "5. 在引用区断言至少 1 条「本次引用」，其来源卡片带原始链接与发布信息。",
  "6. 点「分享这次核验」，断言弹层打开且能取到文字摘要。",
  "7. 按 Escape 关闭弹层，断言弹层收起且焦点回到触发按钮。",
  "",
  "## 三档视口的口径",
  "",
  "- 每档各建一个独立的浏览器上下文、各跑一遍上面 7 步；`viewports[]` 每一项是 `{ viewport, steps, totalMs, allPassed, failures }`，其中的 `steps`、`startedAtMs`、`durationMs`、`ok`、`note` 只属于那一档，不跨档合并。",
  "- 顶层 `allPassed` 要三档全部通过才是 `true`。哪一档失败，失败项进 `failures` 并带 `viewport` 标签（形如 `390x844`），脚本退出码 1。",
  "- 耗时字段分开写清、互不替代：顶层 `totalMs` / `totalSeconds` 是**基准档（1280×900）单档**耗时，与切三档之前的旧字段同义；`viewportsTotalMs` 是**三档累计**（三档串行跑，相加即总墙上时间）；`slowestViewportMs` 配 `slowestViewport` 是**单档最长**。三者在 JSON 的 `totalMsSemantics` 里也各有一句话说明。",
  "- `withinTarget` 沿用旧定义：只看基准档单档耗时是否落在 " + TARGET_RANGE_SECONDS[0] + "–" + TARGET_RANGE_SECONDS[1] + " 秒区间；三档累计值不参与这条判定。",
  "- 顶层的 `steps`、`viewport`、`investigateRequests`、`replayResponses`、`blockedExternalRequests`、`pageErrors` 保留旧字段名：前两个取基准档，后四个是三档合计（`replayResponses` 每条带 `viewport` 标签），便于沿用旧的读取方式。",
  "- **这仍然只是机器路径耗时，不是台上讲解时长。** 导航、等待渲染、点折叠面板、开弹层的机器时间都在里面，讲解词、停顿、看观众的时间都不在。三档全绿只说明这条路径在三种宽度下都通畅，替代不了上台前的掐表彩排。",
  "",
  "## 怎么跑",
  "",
  "```bash",
  "npm run dev          # 另开一个终端：API 默认 3001（PORT 可覆盖）/ Web 5173",
  "node scripts/verify-demo-walkthrough.mjs            # 默认三档全跑",
  "node scripts/verify-demo-walkthrough.mjs --viewport=390   # 只跑 390x844，排查用",
  "```",
  "",
  "- 只跑一档也可以用环境变量：`VIEWPORT=390x844 node scripts/verify-demo-walkthrough.mjs`（写宽度 `390` 等价于 `390x844`，全称 `320x640` 也可）。视口不在三档内或写法认不出时退出码 2 并列出可用值。",
  "- 端口不是默认值时：`BASE_URL=http://127.0.0.1:5322 node scripts/verify-demo-walkthrough.mjs`（配合 `PORT` / `WEB_PORT`）。",
  "- 换输出目录：`node scripts/verify-demo-walkthrough.mjs --output=<目录>`，默认就是本目录。",
  "- 产物：三档全跑时写 `walkthrough-<日期>-three-viewports.json`；只跑部分档时写 `walkthrough-<日期>-viewport-<档位>.json`，不会覆盖此前单档的历史文件。README 每次运行都按本次结果重写。",
  "- 退出码：0 全档全步通过；1 有断言失败（失败档位、步骤名与错误写进 JSON 的 `failures`）；2 演示地址不可达或视口参数无法识别，提示先起 `npm run dev`。",
  "- 脚本不自带 dev server，也不联网：非 127.0.0.1 的请求在路由层直接 abort 并记入 `blockedExternalRequests`；`POST /api/source-audit/investigate` 同样拦截并计数，用来证明这次走查没有触发模型调用。",
  "",
  "## 它量的是什么",
  "",
  "`durationMs` 是**机器操作 + 页面渲染**的实测耗时：导航、等待渲染、点击折叠面板、打开弹层。它**不是**人讲稿的耗时——讲解词、停顿、看观众的时间不在其中。赛事计划里「演示路径 5–8 分钟走完」的目标针对台上讲解，本脚本只能证明这条路径在机器上确实通畅，秒数不能替代上台前的掐表彩排。",
  "",
  "## 最近一次运行",
  "",
  "运行时间 " + startedAt + "，视口 " + viewports.map((entry) => viewportLabel(entry.viewport)).join("、") +
    "，全部通过：" + (allPassed ? "**是**" : "**否**") + "。浏览器 msedge " + browserVersion + "，基线提交 `" + (gitHead ?? "未读到") + "`。完整数据见 [" + jsonName + "](" + jsonName + ")。",
  "",
  viewportSections,
  "耗时汇总：" + (isBaselineViewport ? "基准档（" : "本次基准档（") + viewportLabel(baselineRun.record.viewport) + "）单档 " + baselineTotalMs + " ms（" + (baselineTotalMs / 1000).toFixed(2) +
    " 秒，是否落在 " + TARGET_RANGE_SECONDS[0] + "–" + TARGET_RANGE_SECONDS[1] + " 秒区间：**" + (withinTarget ? "是" : "否") + "**）；" +
    (coversAllViewports ? "三档累计 " : "所选档累计 ") + viewportsTotalMs +
    " ms（" + (viewportsTotalMs / 1000).toFixed(2) + " 秒）；单档最长 " + slowestRun.record.totalMs + " ms（" + viewportLabel(slowestRun.record.viewport) + "）。",
  "",
  "## 不覆盖什么",
  "",
  "- **不验证模型**：只走归档回放，0 次真实模型调用；当前构建下的真实延迟、费用、连接状态都没测。",
  "- **不验证讲稿**：没有朗读、没有计时彩排，300–480 秒的讲解目标仍未由本脚本证明。",
  "- **只覆盖一份回放记录**：" + REPLAY_ID + " 一份归档、一条 CPI 样例；其他样例、非法 replay id、超时分支都不在走查范围内。",
  "- **只覆盖三种宽度**：" + VIEWPORTS.map(viewportLabel).join("、") + "；中间宽度、横屏、系统缩放比与真机浏览器都没测。窄屏回归仍由 `e2e/` 的同一组视口项目负责，本脚本不替代它。",
  "- **选择器依赖现有结构**：`data-testid` 与 `#source-process`、`#source-citations` 等钩子若改名，脚本会失败而不是放宽断言。",
  "- **回放接口失败时的表现**：第 3 步会因横幅或接口断言失败而停下，该档后续步骤标记为「未执行」，退出码 1；它不会退回成一次真实核验，也不会跳过这一档继续报通过。",
  "",
].join("\n");
await writeFile(join(OUT_DIR, "README.md"), readme, "utf8");

console.log("演示路径计时走查（" + viewports.map((entry) => viewportLabel(entry.viewport)).join("、") + "）");
for (const run of runs) {
  console.log("视口 " + viewportLabel(run.record.viewport) + "：" + (run.record.allPassed ? "全部通过" : "有失败") + "，" + run.record.totalMs + " ms");
  for (const step of run.record.steps) {
    console.log("  " + (step.ok ? "✓" : "✗") + " " + step.name + "  " + step.durationMs + " ms  " + step.note);
  }
}
console.log(
  "耗时：基准档 " + baselineTotalMs + " ms（" + (baselineTotalMs / 1000).toFixed(2) + " 秒）；三档累计 " + viewportsTotalMs +
    " ms（" + (viewportsTotalMs / 1000).toFixed(2) + " 秒）；单档最长 " + slowestRun.record.totalMs + " ms（" + viewportLabel(slowestRun.record.viewport) + "）；" +
    TARGET_RANGE_SECONDS[0] + "–" + TARGET_RANGE_SECONDS[1] + " 秒区间：" + (withinTarget ? "是" : "否"),
);
console.log(
  "investigate 调用 " + report.investigateRequests + " 次；外部请求拦截 " + report.blockedExternalRequests.length + " 次；页面错误 " + report.pageErrors + " 次",
);
console.log("产物：" + join(OUT_DIR, jsonName) + "、" + join(OUT_DIR, "README.md"));
if (!allPassed) {
  console.error("走查未通过：" + failures.map((entry) => entry.viewport + "/" + entry.step).join("、"));
  process.exitCode = 1;
}
