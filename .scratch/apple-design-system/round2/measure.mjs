import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";

const base = process.env.UI_BASE_URL ?? "http://127.0.0.1:5173";
const outDir = resolve(process.argv.find(a => a.startsWith("--out="))?.slice(6) ?? ".scratch/apple-design-system/round2/measure");
const routes = [["/", "home"], ["/audit", "audit"], ["/source-audit", "source"], ["/settings", "settings"]];
const queries = { "/audit": "?sample=multi-claims", "/source-audit": "?sample=cpi-2025-12" };
await mkdir(outDir, { recursive: true });
const errors = [];
const result = { widths: {}, nav: {}, routes: {} };

function lum(r, g, b) {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function parseRGB(s) {
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
  if (p.length < 3) return null;
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
}

const probe = () => {
  const INLINE = new Set(["svg","SVG","path","circle","rect","line","g","IMG","CANVAS","VIDEO","PICTURE"]);
  const out = { overflow: document.documentElement.scrollWidth - innerWidth, headings: [], dashed: [], smallTargets: [], brightBlocks: [], navLinks: [], navFold: null, voice: null, dashedSourceLevel: [] };

  // headings
  for (const h of document.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
    if (h.closest("svg")) continue;
    const cs = getComputedStyle(h);
    const r = h.getBoundingClientRect();
    if (cs.display === "none" || r.width === 0) continue;
    out.headings.push({ tag: h.tagName, size: Math.round(parseFloat(cs.fontSize) * 100) / 100, weight: cs.fontWeight, text: (h.textContent || "").trim().slice(0, 22), cls: typeof h.className === "string" ? h.className : "" });
  }
  // dashed / dotted borders
  for (const el of document.querySelectorAll("body *")) {
    if (INLINE.has(el.tagName)) continue;
    const cs = getComputedStyle(el);
    const styles = [cs.borderTopStyle, cs.borderRightStyle, cs.borderBottomStyle, cs.borderLeftStyle, cs.outlineStyle];
    if (styles.some(s => s === "dashed" || s === "dotted")) {
      const r = el.getBoundingClientRect();
      out.dashed.push({ tag: el.tagName, cls: typeof el.className === "string" ? el.className.slice(0, 60) : "", w: Math.round(r.width), h: Math.round(r.height), border: cs.border });
    }
  }
  // interactive targets
  const sel = "a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[tabindex]:not([tabindex='-1'])";
  for (const el of document.querySelectorAll(sel)) {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.height < 44 || r.width < 44) {
      out.smallTargets.push({ tag: el.tagName, cls: typeof el.className === "string" ? el.className.slice(0, 60) : "", id: el.id, w: Math.round(r.width * 100) / 100, h: Math.round(r.height * 100) / 100, text: (el.textContent || "").trim().slice(0, 18), inNav: !!el.closest(".site-nav,.site-topbar,.room-header") });
    }
  }
  // bright blocks on dark
  const rgb = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[,\s\/]+/).filter(Boolean).map(Number); return p.length < 3 ? null : { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const L = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  for (const el of document.querySelectorAll("body *")) {
    if (INLINE.has(el.tagName)) continue;
    const cs = getComputedStyle(el);
    const c = rgb(cs.backgroundColor);
    if (!c || c.a < 0.5) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 80 || r.height <= 40) continue;
    const l = L(c);
    if (l > 0.72) out.brightBlocks.push({ tag: el.tagName, cls: typeof el.className === "string" ? el.className.slice(0, 60) : "", w: Math.round(r.width), h: Math.round(r.height), bg: cs.backgroundColor, lum: Math.round(l * 1000) / 1000 });
  }
  // nav
  const nav = document.querySelector(".site-nav");
  const btn = document.querySelector(".mobile-menu-button");
  const links = [...document.querySelectorAll(".site-nav-link")];
  out.navFold = { navDisplay: nav ? getComputedStyle(nav).display : null, navOpenClass: nav ? nav.className : null, btnDisplay: btn ? getComputedStyle(btn).display : null, btnH: btn ? Math.round(btn.getBoundingClientRect().height) : null, headerH: Math.round(document.querySelector(".room-header")?.getBoundingClientRect().height ?? 0) };
  for (const a of links) {
    const cs = getComputedStyle(a);
    const r = a.getBoundingClientRect();
    const parentBg = getComputedStyle(a.closest(".room-header") || document.body).backgroundColor;
    out.navLinks.push({ text: (a.textContent || "").trim(), cls: a.className, visible: cs.display !== "none" && r.width > 0 && r.height > 0, w: Math.round(r.width), h: Math.round(r.height), color: cs.color, bg: cs.backgroundColor, border: cs.borderTopWidth + " " + cs.borderTopStyle + " " + cs.borderTopColor, weight: cs.fontWeight, headerBg: parentBg });
  }
  const voice = document.querySelector(".source-voice-button");
  if (voice) { const r = voice.getBoundingClientRect(); out.voice = { w: Math.round(r.width * 100) / 100, h: Math.round(r.height * 100) / 100 }; }
  return out;
};

const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  for (const scheme of ["light", "dark"]) {
    for (const width of [320, 390, 640, 641, 833, 1024, 1440]) {
      const ctx = await browser.newContext({ viewport: { width, height: width >= 1024 ? 1000 : 844 }, colorScheme: scheme, serviceWorkers: "block" });
      const page = await ctx.newPage();
      page.on("pageerror", e => errors.push({ scheme, width, err: String(e) }));
      page.on("console", m => { if (m.type() === "error") errors.push({ scheme, width, console: m.text().slice(0, 200) }); });
      for (const [path, name] of routes) {
        if (width !== 1440 && !["320", "390"].includes(String(width)) && path !== "/settings") { /* still measure all: need nav on all routes */ }
        await page.goto(base + path + (queries[path] ?? ""), { waitUntil: "networkidle", timeout: 45000 });
        await page.locator("main h1").first().waitFor({ timeout: 20000 });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(250);
        const v = await page.evaluate(probe);
        // open mobile menu when folded, to check current item distinguishability
        let vOpen = null;
        if (v.navFold && v.navFold.btnDisplay && v.navFold.btnDisplay !== "none") {
          try {
            await page.locator(".mobile-menu-button").click({ timeout: 3000 });
            await page.waitForTimeout(220);
            vOpen = await page.evaluate(() => {
              const links = [...document.querySelectorAll(".site-nav-link")];
              return links.map(a => { const cs = getComputedStyle(a); const r = a.getBoundingClientRect(); return { text: (a.textContent||"").trim(), cls: a.className, visible: cs.display !== "none" && r.width > 0 && r.height > 0, w: Math.round(r.width), h: Math.round(r.height), color: cs.color, bg: cs.backgroundColor, border: cs.borderTopWidth + " " + cs.borderTopStyle, weight: cs.fontWeight }; });
            });
            await page.keyboard.press("Escape");
            await page.waitForTimeout(120);
          } catch {}
        }
        const key = scheme + "@" + width + name;
        result.widths[key] = v;
        if (vOpen) result.widths[key + ":menu-open"] = vOpen;
        if (width === 1440) result.routes[name] = v;
        await page.evaluate(() => window.scrollTo(0, 0));
      }
      await ctx.close();
    }
  }
} finally { await browser.close(); }
await writeFile(join(outDir, "raw.json"), JSON.stringify(result, null, 1));
await writeFile(join(outDir, "errors.json"), JSON.stringify(errors, null, 1));
console.log("ERRORS", errors.length);
console.log(JSON.stringify(errors.slice(0, 6)));
console.log("KEYS", Object.keys(result.widths).length);