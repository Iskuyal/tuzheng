// 浏览器实测全量页面的视觉契约：断言光学审片台令牌（web/apple-system.css 的 --sk-*）。
// 覆盖四路由 × 三视口（320/390/1440）× 浅/暗两主题共 24 组，以及展开面板的暗色/浅色逐文本节点对比度、
// 顶栏 position: relative、横向溢出、旧主题及禁绿残留色块与触控目标检查。只使用本机页面、假设置和网络替身。
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, join } from "node:path";
import { chromium } from "@playwright/test";

const baseURL = process.env.UI_BASE_URL ?? "http://127.0.0.1:5173";
const output = resolve(process.argv.find((arg) => arg.startsWith("--output="))?.slice(9) ?? "docs/evidence/optical-workbench-2026-12-08/current");
const routeSource = await readFile("web/router.ts", "utf8");
const names = { "/": "home", "/audit": "audit", "/source-audit": "source", "/settings": "settings" };
// 只测登记过的四个交付路由：实验性页面（例如本地未推送的 /beta 原型）不参与提交材料的视觉契约，
// 否则会对未登记路由生成前导横线的截图文件名（\"-beta-320.png\"），把原型混进提交证据里。
const routes = [...routeSource.matchAll(/path:\s*"([^"]+)"/g)].map((match) => match[1]).filter((path) => !path.includes(":") && path in names);
const untrackedRoutes = [...routeSource.matchAll(/path:\s*"([^"]+)"/g)].map((match) => match[1]).filter((path) => !path.includes(":") && !(path in names));
if (untrackedRoutes.length) console.log("跳过未登记路由（不参与视觉契约与提交材料）：" + untrackedRoutes.join("、"));
const queries = { "/audit": "?sample=multi-claims", "/source-audit": "?sample=cpi-2025-12" };
const fakeSettings = { settings: { activeProvider: "openai-responses", providers: {
  "openai-responses": { baseUrl: "https://ui-fixture.example/v1", model: "vision-ui-fixture", hasApiKey: true },
  anthropic: { baseUrl: "https://ui-fixture.example/v1", model: "vision-ui-fixture", hasApiKey: true },
} }, configuration: { source: "file", readOnly: false } };
// 旧主题代表色与禁用绿色系：只要出现在可见界面上，就说明仍有旧样式或绿色残留。
const legacyPaints = [
  "rgb(233, 226, 213)", // #e9e2d5 旧画布暖纸色
  "rgb(247, 241, 230)", // #f7f1e6 旧浅底暖纸色
  "rgb(43, 53, 81)", // #2b3551 旧靛蓝正文与主标题
  "rgb(174, 70, 52)", // #ae4634 旧砖红强调
  "rgb(41, 77, 89)", // #294d59 旧墨绿
  "rgb(230, 239, 240)", // #e6eff0 旧浅青底
  "rgb(16, 36, 58)", // #10243a 旧深蓝底
  "rgb(23, 47, 70)", // #172f46 旧深蓝次级底
  "rgb(201, 234, 112)", // #c9ea70 旧柠檬绿
  "rgb(54, 91, 230)", // #365be6 旧亮蓝
  "rgb(232, 235, 255)", // #e8ebff 旧淡蓝
  "rgb(20, 108, 46)", // #146c2e 禁用浅色绿
  "rgb(237, 247, 240)", // #edf7f0 禁用浅色绿底
  "rgb(50, 215, 75)", // #32d74b 禁用暗色绿
  "rgb(16, 38, 23)", // #102617 禁用暗色绿底
  "rgb(47, 107, 79)", // #2f6b4f 禁用旧审校绿
  "rgb(238, 244, 234)", // #eef4ea 禁用旧审校绿底
];
const records = [];
const themeAudits = [];
const panelAudits = [];
const pageErrors = [];
let unexpectedPosts = 0;
let stubConnectionRequests = 0;

async function runDomAudit(page, scheme) {
  return page.evaluate(({ legacyColors, colorScheme }) => {
    const parseColor = (raw) => {
      const m = raw && raw.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/);
      if (!m) return null;
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
    };
    const composite = (fg, bg) => {
      const a = fg.a + bg.a * (1 - fg.a);
      if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
      return {
        r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
        g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
        b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
        a,
      };
    };
    const relLum = (c) => [c.r, c.g, c.b].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    }).reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
    const contrastRatio = (c1, c2) => {
      const l1 = relLum(c1);
      const l2 = relLum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const isHidden = (el) => {
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const s = getComputedStyle(cur);
        if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return true;
        if (cur.classList && cur.classList.contains("sr-only")) return true;
        cur = cur.parentElement;
      }
      const rect = el.getBoundingClientRect();
      return rect.width < 1 || rect.height < 1;
    };
    const baseBg = { r: 44, g: 52, b: 66, a: 1 };
    const resolveBg = (el) => {
      const chain = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        chain.push(cur);
        cur = cur.parentElement;
      }
      let bg = baseBg;
      for (let i = chain.length - 1; i >= 0; i -= 1) {
        const c = parseColor(getComputedStyle(chain[i]).backgroundColor);
        if (c && c.a > 0) bg = composite(c, bg);
      }
      return bg;
    };
    const main = document.querySelector("main");
    let root = main?.parentElement ?? document.body;
    let canvas = "";
    while (root) {
      canvas = getComputedStyle(root).backgroundColor;
      if (canvas !== "rgba(0, 0, 0, 0)" && canvas !== "transparent") break;
      root = root.parentElement;
    }
    const header = document.querySelector(".room-header");
    const headerPosition = header ? getComputedStyle(header).position : null;
    const h1 = main?.querySelector("h1");
    const heading = h1 ? getComputedStyle(h1) : null;
    const paints = Array.from(document.querySelectorAll("main *")).flatMap((node) => {
      if (node.closest("svg") || ["IMG", "CANVAS"].includes(node.tagName)) return [];
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      if (box.width < 60 || box.height < 20 || style.display === "none") return [];
      return legacyColors.includes(style.backgroundColor) ? [{ element: node.tagName, className: String(node.className), background: style.backgroundColor }] : [];
    });
    const contrastFailures = [];
    let minContrast = 21;
    let checkedTextNodes = 0;
    const roots = [header, main].filter(Boolean);
    for (const container of roots) {
      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
      let textNode = walker.nextNode();
      while (textNode) {
        const text = textNode.textContent?.trim() ?? "";
        const el = textNode.parentElement;
        if (text && el && !isHidden(el) && !el.closest("svg")) {
          const style = getComputedStyle(el);
          const fgRaw = parseColor(style.color);
          if (fgRaw && fgRaw.a > 0) {
            const bg = resolveBg(el);
            const fg = fgRaw.a < 1 ? composite(fgRaw, bg) : fgRaw;
            const ratio = contrastRatio(fg, bg);
            const size = parseFloat(style.fontSize);
            const weight = parseFloat(style.fontWeight) || 400;
            const isLarge = size >= 24 || (size >= 18.67 && weight >= 600);
            const threshold = isLarge ? 3.0 : 4.5;
            checkedTextNodes += 1;
            if (ratio < minContrast) minContrast = ratio;
            if (ratio < threshold) {
              contrastFailures.push({
                tag: el.tagName,
                className: String(el.className || "").slice(0, 80),
                text: text.slice(0, 40),
                fg: style.color,
                bg: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
                ratio: Number(ratio.toFixed(2)),
                threshold,
              });
            }
          }
        }
        textNode = walker.nextNode();
      }
      for (const svgText of container.querySelectorAll("svg text")) {
        const text = svgText.textContent?.trim() ?? "";
        if (!text || isHidden(svgText)) continue;
        const style = getComputedStyle(svgText);
        const fgRaw = parseColor(style.fill);
        if (!fgRaw || fgRaw.a === 0) continue;
        const boxEl = svgText.closest(".evidence-flow-node")?.querySelector(".evidence-flow-box");
        const boxFill = boxEl ? parseColor(getComputedStyle(boxEl).fill) : null;
        const bg = boxFill && boxFill.a > 0 ? composite(boxFill, resolveBg(svgText.closest("svg"))) : resolveBg(svgText.closest("svg"));
        const fg = fgRaw.a < 1 ? composite(fgRaw, bg) : fgRaw;
        const ratio = contrastRatio(fg, bg);
        checkedTextNodes += 1;
        if (ratio < minContrast) minContrast = ratio;
        if (ratio < 4.5) {
          contrastFailures.push({
            tag: "SVG_TEXT",
            className: String(svgText.getAttribute("class") || ""),
            text: text.slice(0, 40),
            fg: style.fill,
            bg: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
            ratio: Number(ratio.toFixed(2)),
            threshold: 4.5,
          });
        }
      }
    }
    const touchViolations = [];
    for (const container of roots) {
      const selector = container === header
        ? "a, button, select, summary, input:not([type='hidden']):not([type='checkbox']):not([type='radio'])"
        : "button, select, summary, input:not([type='hidden']):not([type='checkbox']):not([type='radio'])";
      for (const control of container.querySelectorAll(selector)) {
        if (isHidden(control)) continue;
        const rect = control.getBoundingClientRect();
        if (rect.height < 43.5) {
          touchViolations.push({
            tag: control.tagName,
            className: String(control.className || "").slice(0, 80),
            text: (control.textContent || control.getAttribute("aria-label") || "").trim().slice(0, 30),
            height: Number(rect.height.toFixed(1)),
          });
        }
      }
    }
    return {
      canvas,
      headerPosition,
      headingFont: heading?.fontFamily ?? "",
      headingSize: heading ? parseFloat(heading.fontSize) : 0,
      headingColor: heading?.color ?? "",
      overflow: document.documentElement.scrollWidth - innerWidth,
      legacyPaints: paints,
      checkedTextNodes,
      minContrast: Number(minContrast.toFixed(2)),
      contrastFailures: contrastFailures.slice(0, 15),
      contrastFailureCount: contrastFailures.length,
      touchViolations: touchViolations.slice(0, 15),
      touchViolationCount: touchViolations.length,
    };
  }, { legacyColors: legacyPaints, colorScheme: scheme });
}

function collectThemeProblems(view, scheme, checkHeading = true) {
  const problems = [];
  // 全站晨雾板岩唯一主题：无论系统偏好浅色还是深色，画布与标题都必须落在晨雾板岩令牌上。
  const validCanvases = ["rgb(44, 52, 66)"];
  const expectedHeadingColor = "rgb(247, 249, 252)";
  if (!validCanvases.includes(view.canvas)) {
    problems.push(`页面画布不符合晨雾板岩令牌（scheme=${scheme}，实测 ${view.canvas}）`);
  }
  if (view.headerPosition && view.headerPosition !== "relative") {
    problems.push(`顶栏定位应为 relative（实测 ${view.headerPosition}）`);
  }
  if (checkHeading) {
    if (!view.headingFont.includes("SF Pro")) {
      problems.push(`主标题未使用 SF Pro 字族（实测 ${view.headingSize}px / ${view.headingFont}）`);
    }
    if (view.headingColor !== expectedHeadingColor) {
      problems.push(`主标题未使用晨雾板岩标题色 #f7f9fc（实测 ${view.headingColor}）`);
    }
  }
  if (view.overflow > 1) problems.push(`横向溢出 ${view.overflow}px`);
  if (view.legacyPaints.length) problems.push(`仍有 ${view.legacyPaints.length} 处旧主题大块背景`);
  if (view.contrastFailureCount > 0) problems.push(`逐节点对比度不足 ${view.contrastFailureCount} 处（最低 ${view.minContrast}:1）`);
  if (view.touchViolationCount > 0) problems.push(`交互控件高度低于 44px 共 ${view.touchViolationCount} 处`);
  return problems;
}

async function captureState(page, width, path, state, clip) {
  if (state.includes("fixture")) await page.evaluate(() => {
    if (document.getElementById("ui-theme-fixture-note")) return;
    const note = document.createElement("p");
    note.id = "ui-theme-fixture-note";
    note.textContent = "离线 UI 验证 · 假设置与替身连接响应 · 非真实模型实测";
    note.style.cssText = "padding:12px 14px;border:1px solid var(--sk-amber);border-radius:var(--sk-r-block);background:var(--sk-amber-fill);color:var(--sk-amber);font:600 14px/20px var(--sk-font-text)";
    document.querySelector("main").prepend(note);
  });
  await page.evaluate(() => document.activeElement?.blur());
  const file = `${names[path]}-${state}-${width}.png`;
  if (clip) await page.locator(clip).screenshot({ path: join(output, file) });
  else await page.screenshot({ path: join(output, file), fullPage: true });
  const view = await page.evaluate((oldPaints) => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    legacyPaints: Array.from(document.querySelectorAll("main *")).flatMap((node) => {
      if (node.closest("svg") || node.tagName === "IMG") return [];
      const rect = node.getBoundingClientRect();
      const background = getComputedStyle(node).backgroundColor;
      return rect.width >= 60 && rect.height >= 20 && oldPaints.includes(background) ? [{ className: node.className, background }] : [];
    }),
  }), legacyPaints);
  const problems = [];
  if (view.overflow > 1) problems.push(`横向溢出 ${view.overflow}px`);
  if (view.legacyPaints.length) problems.push(`仍有 ${view.legacyPaints.length} 处旧主题大块背景`);
  records.push({ route: path, state, width, file, clip: clip ?? null, ...view, problems, sha256: createHash("sha256").update(await readFile(join(output, file))).digest("hex"), identity: "实际页面；自制图或假配置；连接响应为替身" });
}

await mkdir(output, { recursive: true });
const widths = process.argv.includes("--wide-matrix") ? [320, 390, 768, 1280, 1440] : [320, 390, 1440];
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  for (const width of widths) {
    const context = await browser.newContext({ viewport: { width, height: width === 1440 ? 1000 : 844 }, serviceWorkers: "block" });
    const page = await context.newPage();
    let settingsProfile = fakeSettings;
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    await context.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() === "POST" && ["/api/audit/sample", "/api/audit/check", "/api/mcp/rpc"].includes(path)) await route.continue();
      else if (route.request().method() !== "GET") {
        unexpectedPosts += 1;
        await route.fulfill({ status: 503, json: { error: { message: "全站视觉检查不执行真实写入或模型调用。" } } });
      } else if (path === "/api/settings") await route.fulfill({ json: settingsProfile });
      else await route.continue();
    });
    for (const path of routes) {
      // 静态证据固定在首页第一步，避免截到两步交替时的淡出帧。
      await page.emulateMedia({ colorScheme: "light", reducedMotion: path === "/" ? "reduce" : "no-preference" });
      await page.goto(baseURL + path + (queries[path] ?? ""), { waitUntil: "networkidle" });
      await page.locator("main h1").waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => document.activeElement?.blur());
      const lightView = await runDomAudit(page, "light");
      const file = `${names[path] ?? path.replaceAll("/", "-")}-${width}.png`;
      await page.screenshot({ path: join(output, file), fullPage: true });
      const problems = collectThemeProblems(lightView, "light", true);
      records.push({ route: path, width, file, ...lightView, problems, sha256: createHash("sha256").update(await readFile(join(output, file))).digest("hex"), settingsIdentity: path === "/settings" ? "假设置，不是用户实际模型或密钥" : null });
      themeAudits.push({ route: path, width, scheme: "light", ...lightView, problems });

      await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
      await page.waitForTimeout(80);
      const darkView = await runDomAudit(page, "dark");
      if (process.argv.includes("--dark-shots")) {
        const darkFile = `${names[path] ?? path.replaceAll("/", "-")}-dark-${width}.png`;
        await page.screenshot({ path: join(output, darkFile), fullPage: true });
      }
      const darkProblems = collectThemeProblems(darkView, "dark", true);
      themeAudits.push({ route: path, width, scheme: "dark", ...darkView, problems: darkProblems });

      await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
      if (process.argv.includes("--text-200")) {
        await page.evaluate(() => {
          const nodes = [...document.querySelectorAll("body *")].filter((node) => [...node.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && child.textContent.trim()));
          const styles = nodes.map((node) => ({ node, size: parseFloat(getComputedStyle(node).fontSize), lineHeight: parseFloat(getComputedStyle(node).lineHeight) }));
          for (const item of styles) {
            item.node.style.fontSize = `${item.size * 2}px`;
            if (Number.isFinite(item.lineHeight)) item.node.style.lineHeight = `${item.lineHeight * 2}px`;
          }
        });
        const zoom = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth, offenders: [...document.querySelectorAll("main *")].filter((node) => { const rect = node.getBoundingClientRect(); return rect.width > 0 && rect.right > innerWidth + 1 && getComputedStyle(node).position !== "absolute"; }).slice(0, 5).map((node) => ({ tag: node.tagName, className: node.className })) }));
        records.at(-1).text200Percent = zoom;
        if (zoom.overflow > 1) problems.push(`计算字号和行高放大到200%后溢出 ${zoom.overflow}px`);
      }
    }
    if (process.argv.includes("--states")) {
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(baseURL + "/audit?sample=multi-claims", { waitUntil: "networkidle" });
      await page.locator(".claim-observation-card").first().getByRole("button", { name: "确认并计算此主张" }).click();
      await captureState(page, width, "/audit", "multi-result");
      await page.getByRole("button", { name: "放大查看", exact: true }).click();
      await captureState(page, width, "/audit", "image-viewer", "dialog[open]");
      await page.keyboard.press("Escape");
      await page.goto(baseURL + "/audit?sample=axis-truncated", { waitUntil: "networkidle" });
      await page.locator(".observation-form .confirm-button").click();
      await captureState(page, width, "/audit", "axis", ".axis-section");
      await page.goto(baseURL + "/audit?sample=cross-a-revenue", { waitUntil: "networkidle" });
      const cross = page.locator(".cross-section");
      await cross.getByRole("combobox").first().click();
      await page.locator('[data-glass-value="cross-b-conflict"]:visible').first().click();
      await cross.locator(".cross-side-note .cross-confirm-button").click();
      await page.locator(".observation-form .confirm-button").click();
      await page.locator(".cross-result").waitFor();
      await captureState(page, width, "/audit", "cross-result", ".cross-section");
      settingsProfile = { ...fakeSettings, configuration: { source: "env", readOnly: true } };
      await page.goto(baseURL + "/settings", { waitUntil: "networkidle" });
      await captureState(page, width, "/settings", "readonly-fixture");
      let connectionFails = false;
      await page.route("**/api/settings/test-connection", async (route) => {
        stubConnectionRequests += 1;
        await route.fulfill(connectionFails ? { status: 502, json: { error: { code: "MODEL_AUTH_FAILED", message: "离线替身：API Key 无效或没有访问此模型的权限。" } } } : { json: { connection: { model: "vision-ui-fixture", latencyMs: 10 } } });
      });
      await page.getByRole("button", { name: "测试连接", exact: true }).click();
      await page.locator(".success-feedback").waitFor();
      await captureState(page, width, "/settings", "connection-success-fixture");
      settingsProfile = fakeSettings;
      await page.goto(baseURL + "/settings", { waitUntil: "networkidle" });
      connectionFails = true;
      await page.getByRole("button", { name: "测试连接", exact: true }).click();
      await page.locator(".error-feedback").waitFor();
      await captureState(page, width, "/settings", "connection-error-fixture");
      await page.getByRole("button", { name: "清除已保存 Key" }).click();
      await captureState(page, width, "/settings", "clear-pending-fixture");
    }
    if (width === 1440) {
      // 展开主线新增面板与历史回放组件，覆盖暗色/浅色逐节点对比度与旧色块检查。
      await page.goto(baseURL + "/source-audit?replay=product-live-2026-10-13", { waitUntil: "networkidle" });
      await page.locator(".source-replay").waitFor();
      const labSummary = page.locator(".trust-lab-summary");
      await labSummary.click();
      const tabLocators = page.locator(".trust-lab-tab");
      const tabCount = await tabLocators.count();
      for (let i = 0; i < tabCount; i += 1) {
        const tab = tabLocators.nth(i);
        const tabName = (await tab.textContent())?.trim() || `tab-${i}`;
        await tab.click();
        await page.waitForTimeout(150);
        for (const scheme of ["light", "dark"]) {
          await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
          await page.waitForTimeout(60);
          const panelView = await runDomAudit(page, scheme);
          const panelProblems = collectThemeProblems(panelView, scheme, true);
          panelAudits.push({ route: "/source-audit", panel: `replay+trust-lab:${tabName}`, scheme, ...panelView, problems: panelProblems });
        }
      }
      await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
      await page.goto(baseURL + "/audit?sample=conflict&autocheck=1", { waitUntil: "networkidle" });
      await page.locator(".result-sheet").waitFor();
      for (const summary of await page.locator(".audit-extra-summary").all()) {
        await summary.click();
      }
      const ocrDemo = page.getByTestId("edge-anchor-demo-toggle");
      if (await ocrDemo.count()) await ocrDemo.check();
      for (const scheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await page.waitForTimeout(80);
        const panelView = await runDomAudit(page, scheme);
        const panelProblems = collectThemeProblems(panelView, scheme, true);
        panelAudits.push({ route: "/audit", panel: "conflict+extra-panels+edge-ocr", scheme, ...panelView, problems: panelProblems });
      }
      await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
    }
    await context.close();
  }
} finally { await browser.close(); }

async function filesIn(folder) {
  const entries = await readdir(folder, { withFileTypes: true });
  return (await Promise.all(entries.map((entry) => entry.isDirectory() ? filesIn(`${folder}/${entry.name}`) : `${folder}/${entry.name}`))).flat();
}
const sourceFiles = [...await filesIn("web"), "scripts/verify-ui-theme.mjs"].sort();
const sourceHashes = Object.fromEntries(await Promise.all(sourceFiles.map(async (file) => [file, createHash("sha256").update(await readFile(file)).digest("hex")])));
const failedScreens = records.filter((item) => item.problems.length).length;
const failedThemeAudits = themeAudits.filter((item) => item.problems.length).length;
const failedPanelAudits = panelAudits.filter((item) => item.problems.length).length;
const result = {
  routes,
  sourceHashes,
  version: createHash("sha256").update(JSON.stringify(sourceHashes)).digest("hex"),
  viewportCount: widths.length,
  records,
  themeAuditSummary: {
    groups: themeAudits.length,
    failedGroups: failedThemeAudits,
    minLightContrast: Math.min(...themeAudits.filter((item) => item.scheme === "light").map((item) => item.minContrast)),
    minDarkContrast: Math.min(...themeAudits.filter((item) => item.scheme === "dark").map((item) => item.minContrast)),
    totalContrastFailures: themeAudits.reduce((sum, item) => sum + item.contrastFailureCount, 0),
    totalTouchViolations: themeAudits.reduce((sum, item) => sum + item.touchViolationCount, 0),
  },
  themeAudits,
  panelAuditSummary: {
    panels: panelAudits.length,
    failedPanels: failedPanelAudits,
    totalContrastFailures: panelAudits.reduce((sum, item) => sum + item.contrastFailureCount, 0),
    totalTouchViolations: panelAudits.reduce((sum, item) => sum + item.touchViolationCount, 0),
  },
  panelAudits,
  pageErrors,
  unexpectedPosts,
  stubConnectionRequests,
  realModelRequests: 0,
  identity: "实际本机页面；设置为假配置，未运行模型",
  failedScreens,
};
await writeFile(join(output, "manifest.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  output,
  routes,
  screens: records.length,
  failedScreens,
  themeAuditSummary: result.themeAuditSummary,
  panelAuditSummary: result.panelAuditSummary,
  failures: [
    ...records.filter((item) => item.problems.length).map(({ route, width, state, problems }) => ({ kind: "screen", route, width, state, problems })),
    ...themeAudits.filter((item) => item.problems.length).map(({ route, width, scheme, problems, contrastFailures, touchViolations }) => ({ kind: "theme", route, width, scheme, problems, contrastFailures, touchViolations })),
    ...panelAudits.filter((item) => item.problems.length).map(({ route, panel, scheme, problems, contrastFailures, touchViolations }) => ({ kind: "panel", route, panel, scheme, problems, contrastFailures, touchViolations })),
  ],
  pageErrors,
  unexpectedPosts,
  stubConnectionRequests,
}, null, 2));
if (failedScreens || failedThemeAudits || failedPanelAudits || pageErrors.length || unexpectedPosts) process.exitCode = 1;
