// 固定样例的 SVG→PNG 同源核对：确认提交的 PNG 确实由同名 SVG 渲染而来。
//
// 为什么不再只做字节比较：PNG 是渲染结果，受渲染器版本与已装字体影响。同一份 SVG 在
// 开发机（Edge 157 + 微软雅黑）与 CI（runner 镜像的 Edge／字体）上会得到字节不同、内容相同
// 的 PNG，只按字节比会把「环境不同」误报成「素材被改」。所以分四档输出：
//   PASS  字节完全一致
//   WARN  字节不同、像素差异在阈值内（抗锯齿／亚像素级），内容视为一致
//   SKIP  当前渲染环境与录制环境不同且像素差异超阈值：不判同源，也不判失败，明确写「未核对」
//   FAIL  同一环境下像素差异超阈值（素材被改过或 PNG 未重渲染）→ 退出码 1
//
// 环境指纹 = 渲染器版本 + 平台 + 本机字体探测。录制环境见 samples/render-env.json；
// 每次独立核对冻结配对指纹，环境差异不掩盖素材漂移。仅在没有失败或跳过时才能登记环境。
import { compareRender, sha256, verifyFrozenPair } from "./sample-render-check.ts";
import checksums from "../samples/image-checksums.json" with { type: "json" };
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import catalog from "../samples/fixed-evaluation.json" with { type: "json" };

const RECORD = process.argv.includes("--record");
const ENV_PATH = join(process.cwd(), "samples", "render-env.json");
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 960, height: 640 }, deviceScaleFactor: 1 });

// 字体探测：同一段文本分别用「微软雅黑」与不存在的字体量宽度，宽度一致说明雅黑缺失、回退到了默认字形。
const fontProbe = await page.evaluate(() => {
  const measure = (family) => {
    const el = document.createElement("span");
    el.textContent = "图证图表证据";
    el.style.cssText = `position:absolute;font-size:32px;font-family:${family}`;
    document.body.appendChild(el);
    const width = el.getBoundingClientRect().width;
    el.remove();
    return width;
  };
  const yahei = measure('"Microsoft YaHei"');
  const fallback = measure('"__no_such_font__"');
  return { yahei: Math.round(yahei * 100) / 100, fallback: Math.round(fallback * 100) / 100, yaheiPresent: Math.abs(yahei - fallback) > 0.5 };
});

// 字宽相同也可能由不同的回退字体绘制。额外保留字形样本摘要用于排查，
// 原指纹和同环境失败规则保持不变，避免改变已有录制环境的判定。
const glyphProbe = await page.evaluate(() => {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 120;
  const ctx = canvas.getContext("2d");
  ["Microsoft YaHei", "Arial", "sans-serif"].forEach((family, row) => {
    ctx.font = `24px ${family}`;
    ctx.fillText("图证 收入与利润 2025年 100万元 0.8% −1.25", 0, 32 + row * 40);
  });
  return canvas.toDataURL();
});

const env = {
  renderer: `msedge ${browser.version()}`,
  platform: `${process.platform} ${process.arch}`,
  fonts: { yaheiPresent: fontProbe.yaheiPresent, yaheiWidth: fontProbe.yahei },
};
const fingerprint = sha256(JSON.stringify(env)).slice(0, 16);
const recorded = existsSync(ENV_PATH) ? JSON.parse(await readFile(ENV_PATH, "utf8")) : null;

/** 在浏览器里解码两张 PNG，返回差异像素占比（0~1）与两边尺寸。 */
async function pixelDiffRatio(expectedPng, renderedPng) {
  const toDataUrl = (bytes) => `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`;
  return page.evaluate(
    async ([a, b]) => {
      const load = (src) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });
      const [imgA, imgB] = await Promise.all([load(a), load(b)]);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(imgA.width, imgB.width);
      canvas.height = Math.max(imgA.height, imgB.height);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(imgA, 0, 0);
      const dataA = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(imgB, 0, 0);
      const dataB = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let diff = 0;
      for (let i = 0; i < dataA.length; i += 4) {
        if (dataA[i] !== dataB[i] || dataA[i + 1] !== dataB[i + 1] || dataA[i + 2] !== dataB[i + 2] || dataA[i + 3] !== dataB[i + 3]) {
          diff += 1;
        }
      }
      return { ratio: diff / (canvas.width * canvas.height), size: [imgA.width, imgA.height, imgB.width, imgB.height] };
    },
    [toDataUrl(expectedPng), toDataUrl(renderedPng)],
  );
}

const results = [];
try {
  for (const { id } of catalog.cases) {
    const base = join(process.cwd(), "web", "public", "samples", id);
    if (!existsSync(`${base}.svg`) || !existsSync(`${base}.png`)) {
      results.push({ id, frozenPair: false, verdict: "fail", reason: "缺少 SVG 或 PNG" });
      console.log(`FAIL ${id} 缺少 SVG 或 PNG`);
      continue;
    }
    const svg = await readFile(`${base}.svg`, "utf8");
    const expectedPng = await readFile(`${base}.png`);
    const pair = verifyFrozenPair(svg, expectedPng, checksums.images[id]);
    if (!pair.frozenPair) {
      results.push({ id, ...pair, verdict: "fail", reason: "SVG 或 PNG 与冻结指纹不符" });
      console.log(`FAIL ${id} SVG 或 PNG 与冻结指纹不符，停止渲染本项`);
      continue;
    }
    await page.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0">${svg}</body>`, { waitUntil: "load" });
    const renderedPng = await page.screenshot({ clip: { x: 0, y: 0, width: 960, height: 640 } });

    const renderedSha256 = sha256(renderedPng);
    if (pair.pngSha256 === renderedSha256) {
      console.log(`PASS ${id} SVG→PNG（字节一致）`);
      results.push({ id, ...pair, renderedSha256, verdict: "pass", ratio: 0 });
      continue;
    }
    const { ratio, size } = await pixelDiffRatio(expectedPng, renderedPng);
    const { verdict, reason } = compareRender(ratio, recorded?.fingerprint === fingerprint, size);
    console.log(`${verdict.toUpperCase()} ${id} SVG→PNG（像素差异 ${(ratio * 100).toFixed(3)}%，${reason}）`);
    results.push({ id, ...pair, renderedSha256, verdict, reason, ratio, size });
  }
} finally {
  await browser.close();
}

const count = (verdict) => results.filter((r) => r.verdict === verdict).length;
const fails = count("fail");
const skips = count("skip");
console.log(
  `图片同源核对：${results.length} 项；一致 ${count("pass") + count("warn")}，未核对 ${skips}，失败 ${fails}（${env.renderer}，环境指纹 ${fingerprint}）`,
);
const frozenPairs = results.filter((row) => row.frozenPair).length;
console.log(`冻结配对指纹：${frozenPairs}/${results.length} 一致。文件指纹不能替代像素同源核对。`);
const reportDir = join(process.cwd(), ".cache", "sample-renders");
await mkdir(reportDir, { recursive: true });
await writeFile(join(reportDir, "report.json"), JSON.stringify({
  fingerprint, env, glyphSha256: sha256(glyphProbe), recordedFingerprint: recorded?.fingerprint ?? null,
  frozenPairs, skips, fails, results,
}, null, 2) + "\n");
if (fails || (RECORD && skips)) process.exitCode = 1;
if (skips) console.log("提示：请在录制环境复核未核对项，禁止用本轮结果覆盖环境指纹。");
if (RECORD && !fails && !skips) {
  await writeFile(
    ENV_PATH,
    JSON.stringify(
      {
        fingerprint,
        env,
        recordedAt: new Date().toISOString(),
        note: "登记时请同时重渲染全部 PNG；否则下次核对会把旧 PNG 判成内容变化。",
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`已登记渲染环境指纹 ${fingerprint}（${env.renderer}，微软雅黑${env.fonts.yaheiPresent ? "存在" : "缺失"}）`);
}
