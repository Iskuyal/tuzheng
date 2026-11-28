#!/usr/bin/env node
/**
 * 答辩讲稿「字数—秒数」折算：把 5 分钟稿与 3 分钟稿的念读字数逐段量出来，按可配置语速折成秒数，
 * 与稿内写死的「（约 N 秒）」预算逐段对比，并把结果写成可复查的证据 JSON。
 *
 * 为什么不是实测：人声语速、停顿、看观众的时间没法用脚本量。本脚本只做两件能自动做的事——
 * 数出每段真正要念的字，按一个显式给出的语速常数折算。结论永远是估算，台上必须掐表；
 * 证据文件的 boundaries 段把这条边界写死，避免把估算读成实测。
 *
 * 只读仓库内两份 Markdown，不联网、不调模型、不改稿件。
 *
 * 用法：
 *   node scripts/verify-defense-script.mjs                  # 默认 3.9 字/秒，汉字口径
 *   node scripts/verify-defense-script.mjs --rate=3.0       # 改语速（字/秒）
 *   node scripts/verify-defense-script.mjs --count=spoken   # 汉字＋阿拉伯数字，数字每个按 1 字计
 *   node scripts/verify-defense-script.mjs --output=<路径>  # 换个证据输出位置
 *
 * 退出码：0 结构完好（是否越上限只写进输出与 JSON 的 verdict，那是折算不是实测）；
 *         1 段落结构漂移（缺段、段号断档或重复、标题改动、某段没有念读正文）或参数非法。
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_RATE = 3.9;
const DEFAULT_OUTPUT = "docs/evidence/national-finals-2026/06-demo-walkthrough/defense-timing-2026-11-28.json";

/** 两份稿的期望结构：段数、逐段标题、目标与上限秒数。标题改动即报，不做模糊匹配兜底。 */
const FILES = [
  {
    path: "docs/submission/national-finals-2026/defense-5min.md",
    label: "5 分钟主陈述稿",
    targetSeconds: 300,
    limitSeconds: 330,
    expectedTitles: ["问题与目标用户", "主线演示路径：来源核验全流程", "技术实现与边界", "验证与局限", "收尾"],
  },
  {
    path: "docs/submission/national-finals-2026/defense-3min.md",
    label: "3 分钟精简版",
    targetSeconds: 180,
    limitSeconds: 200,
    expectedTitles: ["问题与目标用户", "演示主线", "一个技术亮点：三臂离线对照", "一条边界", "收尾"],
  },
];

function argValue(name) {
  const hit = process.argv.slice(2).find((arg) => arg.startsWith("--" + name + "="));
  return hit === undefined ? undefined : hit.slice(name.length + 3);
}

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log("用法：node scripts/verify-defense-script.mjs [--rate=3.9] [--count=han|spoken] [--output=<路径>]");
  process.exit(0);
}

const rateRaw = argValue("rate");
const rate = rateRaw === undefined ? DEFAULT_RATE : Number(rateRaw);
if (!Number.isFinite(rate) || rate <= 0) {
  console.error("语速参数非法：--rate=" + rateRaw + "（必须是大于 0 的数，单位字/秒）");
  process.exit(1);
}

const counting = argValue("count") ?? "han";
if (counting !== "han" && counting !== "spoken") {
  console.error("口径参数非法：--count=" + counting + "（只能是 han 或 spoken）");
  process.exit(1);
}
const OUTPUT_PATH = argValue("output") ?? DEFAULT_OUTPUT;

/** 只把「> 引用行」当作要念的正文；依据、须知、表格、代码块都不念。 */
function parseSections(markdown) {
  const sections = [];
  let current = null;
  let inFence = false;
  markdown.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trimEnd();
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) {
      const matched = /^段\s*(\d+)\s*[｜|]\s*(.+)/.exec(heading[1]);
      if (!matched) {
        current = null;
        return;
      }
      const rawTitle = matched[2].trim();
      const budget = /（\s*约\s*(\d+(?:\.\d+)?)\s*秒\s*）\s*$/.exec(rawTitle);
      current = {
        index: Number(matched[1]),
        title: budget ? rawTitle.slice(0, budget.index).trim() : rawTitle,
        headingRaw: heading[1],
        plannedSeconds: budget ? Number(budget[1]) : null,
        line: index + 1,
        spokenLines: [],
      };
      sections.push(current);
      return;
    }
    if (!current) return;
    if (/^>/.test(line)) current.spokenLines.push(line.replace(/^>\s?/, ""));
  });
  return sections;
}

/** 去掉不念的内容：行内代码、链接地址（保留链接文字）、HTML 标签、括注说明、Markdown 标记。 */
function cleanSpoken(text) {
  return text
    .replace(/`[^`]*`/g, " ")
    .replace(/!?\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/<\/?[A-Za-z][^>]*>/g, " ")
    .replace(/[（(][^（()）]*[)）]/g, " ")
    .replace(/[*_~#]/g, "");
}

function countChars(text) {
  return {
    hanChars: (text.match(/[\u4e00-\u9fff]/g) ?? []).length,
    digitChars: (text.match(/[0-9]/g) ?? []).length,
    latinChars: (text.match(/[A-Za-z]/g) ?? []).length,
  };
}

/** 读稿内彩排记录表的合计行，拿稿件自己声称的秒数与字数来对照，不覆盖它。 */
function parseDocumentedTotal(markdown) {
  const row = markdown.split(/\r?\n/).find((line) => /^\|\s*合计\s*\|/.test(line.trim()));
  if (!row) return null;
  const seconds = /约?\s*(\d+(?:\.\d+)?)\s*秒/.exec(row);
  const chars = /(\d+)\s*字/.exec(row);
  return {
    seconds: seconds ? Number(seconds[1]) : null,
    chars: chars ? Number(chars[1]) : null,
    raw: row.trim(),
  };
}

const round1 = (value) => Math.round(value * 10) / 10;
const displayWidth = (text) =>
  [...String(text)].reduce((sum, ch) => sum + (/[\u2e80-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1), 0);
const pad = (text, size) => String(text) + " ".repeat(Math.max(0, size - displayWidth(text)));
const signed = (value) => (value === null ? "—" : value > 0 ? "+" + value : String(value));

const issues = [];
const fileResults = [];

for (const file of FILES) {
  const markdown = await readFile(resolve(ROOT, file.path), "utf8");
  const sections = parseSections(markdown);
  const fileIssues = [];

  if (sections.length !== file.expectedTitles.length) {
    fileIssues.push("段落数 " + sections.length + "，期望 " + file.expectedTitles.length + " 段");
  }
  const seen = new Set();
  for (const section of sections) {
    if (seen.has(section.index)) fileIssues.push("段号重复：段 " + section.index);
    seen.add(section.index);
    if (section.index < 1 || section.index > file.expectedTitles.length) {
      fileIssues.push("段号越界：段 " + section.index + "（第 " + section.line + " 行）");
    }
    const expected = file.expectedTitles[section.index - 1];
    if (expected !== undefined && section.title !== expected) {
      fileIssues.push("段 " + section.index + " 标题改动：「" + section.title + "」，期望「" + expected + "」");
    }
    if (section.spokenLines.length === 0) fileIssues.push("段 " + section.index + " 没有 > 引用正文，无法折算");
    if (section.plannedSeconds === null) fileIssues.push("段 " + section.index + " 标题里没有「（约 N 秒）」预算");
  }
  for (let index = 1; index <= file.expectedTitles.length; index += 1) {
    if (!seen.has(index)) fileIssues.push("缺段：段 " + index);
  }

  const paragraphs = sections.map((section) => {
    const counts = countChars(cleanSpoken(section.spokenLines.join("")));
    const spokenChars = counting === "spoken" ? counts.hanChars + counts.digitChars : counts.hanChars;
    const seconds = round1(spokenChars / rate);
    return {
      index: section.index,
      title: section.title,
      headingRaw: section.headingRaw,
      line: section.line,
      hanChars: counts.hanChars,
      digitChars: counts.digitChars,
      latinChars: counts.latinChars,
      spokenChars,
      seconds,
      plannedSeconds: section.plannedSeconds,
      deltaSeconds: section.plannedSeconds === null ? null : round1(seconds - section.plannedSeconds),
    };
  });

  const total = (key) => paragraphs.reduce((sum, item) => sum + (item[key] ?? 0), 0);
  const hanChars = total("hanChars");
  const digitChars = total("digitChars");
  const spokenChars = total("spokenChars");
  const seconds = round1(spokenChars / rate);
  const hanSeconds = round1(hanChars / rate);
  const spokenSeconds = round1((hanChars + digitChars) / rate);
  const plannedSeconds = paragraphs.every((item) => item.plannedSeconds !== null) ? total("plannedSeconds") : null;
  for (const item of paragraphs) {
    item.sharePercent = spokenChars === 0 ? 0 : round1((item.spokenChars / spokenChars) * 100);
  }

  const documented = parseDocumentedTotal(markdown);
  const verdict = seconds > file.limitSeconds ? "over" : "pass";
  const strictVerdict = spokenSeconds > file.limitSeconds ? "over" : "pass";

  fileResults.push({
    path: file.path,
    label: file.label,
    targetSeconds: file.targetSeconds,
    limitSeconds: file.limitSeconds,
    paragraphCount: paragraphs.length,
    expectedParagraphCount: file.expectedTitles.length,
    paragraphs,
    totals: { hanChars, digitChars, spokenChars, seconds, hanSeconds, spokenSeconds, plannedSeconds },
    documentedTotal: documented,
    documentedDelta:
      documented === null
        ? null
        : {
            seconds: documented.seconds === null ? null : round1(hanSeconds - documented.seconds),
            chars: documented.chars === null ? null : hanChars - documented.chars,
          },
    verdict,
    strictVerdict,
    marginSeconds: round1(file.limitSeconds - seconds),
    issues: fileIssues,
  });
  for (const issue of fileIssues) issues.push(file.path + ": " + issue);
}

// ---- 逐段表 ----
console.log(
  "语速 " + rate + " 字/秒（--rate= 可改）；口径 " +
    (counting === "han" ? "汉字（默认，与稿件现有折算一致）" : "汉字＋阿拉伯数字（数字每个按 1 字计）"),
);
console.log("按字数折算的估算，不是人声实测；台上必须掐表。\n");

for (const file of fileResults) {
  console.log("## " + file.label + "　" + file.path);
  console.log(
    "目标 " + file.targetSeconds + " 秒／上限 " + file.limitSeconds + " 秒　段数 " +
      file.paragraphCount + "/" + file.expectedParagraphCount,
  );
  console.log(
    pad("段", 4) + pad("标题", 34) + pad("汉字", 6) + pad("数字", 6) + pad("念读", 6) +
      pad("折算秒", 8) + pad("预算秒", 8) + pad("差", 8) + "占比",
  );
  for (const item of file.paragraphs) {
    console.log(
      pad(item.index, 4) + pad(item.title, 34) + pad(item.hanChars, 6) + pad(item.digitChars, 6) +
        pad(item.spokenChars, 6) + pad(item.seconds, 8) + pad(item.plannedSeconds ?? "—", 8) +
        pad(signed(item.deltaSeconds), 8) + item.sharePercent + "%",
    );
  }
  console.log(
    pad("合计", 4) + pad("", 34) + pad(file.totals.hanChars, 6) + pad(file.totals.digitChars, 6) +
      pad(file.totals.spokenChars, 6) + pad(file.totals.seconds, 8) + pad(file.totals.plannedSeconds ?? "—", 8),
  );
  console.log(
    "判定：" + file.verdict + "（" + file.totals.seconds + " 秒 " + (file.verdict === "pass" ? "≤" : ">") +
      " 上限 " + file.limitSeconds + " 秒，" +
      (file.verdict === "pass" ? "余 " + file.marginSeconds + " 秒" : "超 " + round1(-file.marginSeconds) + " 秒") +
      "；对目标 " + file.targetSeconds + " 秒" +
      (file.totals.seconds > file.targetSeconds ? "偏多 " : "偏少 ") +
      round1(Math.abs(file.totals.seconds - file.targetSeconds)) + " 秒）",
  );
  console.log(
    "严格口径（汉字＋数字 " + (file.totals.hanChars + file.totals.digitChars) + " 字）：" +
      file.totals.spokenSeconds + " 秒 → " + file.strictVerdict + "（上限 " + file.limitSeconds + " 秒）",
  );
  if (file.documentedTotal) {
    const doc = file.documentedTotal;
    console.log(
      "稿内合计对照：文档写「" + (doc.seconds ?? "?") + " 秒 / " + (doc.chars ?? "?") + " 字」，本次汉字口径 " +
        file.totals.hanSeconds + " 秒 / " + file.totals.hanChars + " 字（字数差 " +
        signed(file.documentedDelta?.chars ?? null) + "，秒数差 " + signed(file.documentedDelta?.seconds ?? null) + "）",
    );
    if (doc.seconds !== null && doc.chars !== null && doc.seconds > 0) {
      const impliedRate = round1((doc.chars / doc.seconds) * 10) / 10;
      const sameRate = Math.abs(doc.chars / doc.seconds - rate) < 0.05;
      console.log(
        "文档隐含语速：" + doc.chars + " 字 ÷ " + doc.seconds + " 秒 = " + (doc.chars / doc.seconds).toFixed(2) +
          " 字/秒，" + (sameRate ? "与本次 --rate=" + rate + " 一致 → 差异来自字数口径（文档只数汉字、不含数字，且改句后未重算）" : "与本次 --rate=" + rate + " 不同 → 差异同时含语速假设"),
      );
    }
  }
  if (file.issues.length) {
    console.log("结构问题：");
    for (const issue of file.issues) console.log("  - " + issue);
  } else {
    console.log("结构检查：" + file.expectedParagraphCount + " 段齐全，标题与期望一致");
  }
  console.log("");
}

const overallVerdict = fileResults.some((file) => file.verdict === "over") ? "over" : "pass";
const strictOverallVerdict = fileResults.some((file) => file.strictVerdict === "over") ? "over" : "pass";
console.log("总判定：" + overallVerdict + "（当前口径 " + counting + "）　严格口径：" + strictOverallVerdict);
if (issues.length) {
  console.log("结构问题 " + issues.length + " 处：");
  for (const issue of issues) console.log("  - " + issue);
}

// ---- 证据 JSON ----
let gitHead = null;
try {
  gitHead = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8", timeout: 5000 }).trim() || null;
} catch {
  gitHead = null;
}

const evidence = {
  kind: "defense-timing-estimate",
  measuredAt: new Date().toISOString(),
  gitHead,
  rate,
  countingRule: {
    mode: counting,
    spokenChars: counting === "han" ? "正文汉字数（不含标点、数字、英文）" : "正文汉字数 + 阿拉伯数字个数",
    cleanedAway: ["行内代码", "链接（整段去掉，链接文字也不念）", "HTML 标签", "全角/半角括注内的说明", "Markdown 标记 * _ ~ #"],
    countedFrom: "只取每段 ## 标题下以 > 开头的引用行；依据、须知、表格、代码块都不计",
  },
  output: OUTPUT_PATH,
  files: fileResults,
  totals: {
    seconds: round1(fileResults.reduce((sum, file) => sum + file.totals.seconds, 0)),
    hanChars: fileResults.reduce((sum, file) => sum + file.totals.hanChars, 0),
    digitChars: fileResults.reduce((sum, file) => sum + file.totals.digitChars, 0),
  },
  verdict: overallVerdict,
  strictVerdict: strictOverallVerdict,
  structuralIssues: issues,
  boundaries: [
    "本文件是按「字数 ÷ 语速」折算的估算，不是人声实测：没有录音、没有掐表、没有建模停顿。",
    "语速常数取 " + rate + " 字/秒，是稿件自己写的保守假设；真实语速因人、因紧张、因场地而异，同一份稿换个人念可能差 20–40 秒。",
    "口径只数正文汉字（或汉字＋数字，见 countingRule.mode），标点、英文、括注里的依据说明都不折算，属于低估念读量的一侧。",
    "逐段会不会超时，只能上台用秒表通读确认；本文件的 verdict 只说「按这个字速折算是否越过上限」，不等于彩排通过。",
    "稿内「（约 N 秒）」是写作时按当时字数算的预算，改句后不会自动更新；逐段差值为正不一定是稿子写长了，也可能只是预算没重算。",
    "稿内合计字数（合计行与开头「时长核对方法」）是写作时的快照，改稿后需人工重算；本脚本只报差值，不修改稿件。",
  ],
  howTo: {
    rerun: "npm run verify:defense",
    slower: "npm run verify:defense -- --rate=3.0",
    strict: "npm run verify:defense -- --count=spoken",
  },
};

const outputAbsolute = resolve(ROOT, OUTPUT_PATH);
await mkdir(dirname(outputAbsolute), { recursive: true });
await writeFile(outputAbsolute, JSON.stringify(evidence, null, 2) + "\n", "utf8");
console.log("\n证据写入 " + OUTPUT_PATH + "（gitHead " + (gitHead ?? "未知") + "）");

process.exitCode = issues.length ? 1 : 0;
