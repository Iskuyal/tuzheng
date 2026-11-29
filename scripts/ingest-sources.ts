/**
 * 扩展语料入库与三护栏校验（W1-B RAG 2.0）。
 *
 * 护栏只做一件事：让「资料库里的每一条数值」都能在抓取到的统计局原文里逐字找到。
 * 1) 原文子串：excerpt / measure.excerpt 去空白后必须是原文的逐字子串；
 * 2) 数值锚定：measure.value 必须在该 measure.excerpt 里带方向地出现；
 * 3) 来源安全：https://www.stats.gov.cn/ 正式页面、发布日期 YYYY-MM-DD、指纹复用冻结实现。
 *
 * 本脚本离线运行：只读 docs/evidence/national-finals-2026/04-rag-v2/snapshots/text/ 下的纯文本，
 * 不联网、不调用模型。
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SOURCE_LIBRARY,
  sourceFingerprint,
  type SourceDocument,
  type SourceMeasure,
} from "../shared/source-library.js";
import {
  EXTENDED_SOURCE_LIBRARY,
  EXTENDED_ONLY_DOCUMENTS,
} from "../shared/source-library-extended.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..");
const TEXT_DIR = join(REPO_ROOT, "docs/evidence/national-finals-2026/04-rag-v2/snapshots/text");
const REPORT_RELATIVE = "docs/evidence/national-finals-2026/04-rag-v2/ingest-guard-report.json";
const REPORT_PATH = join(REPO_ROOT, REPORT_RELATIVE);

/** 三护栏的机器可读名目，与 verifyIngestedCandidate 的三段检查一一对应。 */
const GUARDS = [
  {
    id: "verbatim",
    label: "原文逐字命中",
    rule: "资料摘录与数值摘录（去空白后）必须是对应发布页原文的逐字子串。",
  },
  {
    id: "value-anchor",
    label: "数值锚定",
    rule: "measure.value 必须在该 measure.excerpt 里带方向地出现，涨跌方向不得相反。",
  },
  {
    id: "source-safety",
    label: "来源安全",
    rule: "链接须在国家统计局正式页白名单内、发布日期为 YYYY-MM-DD、指纹与内容一致、数据发布登记了数值、修订声明与修订日期合法。",
  },
] as const;

/** 资料来源白名单：只认国家统计局正式发布页。 */
const SOURCE_ORIGIN = "https://www.stats.gov.cn/";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** 去掉全部空白与常见的排版差异字符，只留可比对的文字骨架。 */
export function normalizeForSubstring(text: string): string {
  return text.replace(/[\s\u00a0\u3000\u00ad]+/g, "");
}

/** 数值在中文发布文里的书写形式（截掉无意义的小数零）。 */
function numberForms(value: number): string[] {
  const forms = new Set<string>();
  const fixed = (digits: number): string => {
    const text = value.toFixed(digits);
    return text.includes(".") ? text.replace(/0+$/, "").replace(/\.$/, "") : text;
  };
  forms.add(fixed(2));
  forms.add(fixed(1));
  forms.add(String(value));
  // 中文发布文里负增长写成「下降0.1%」，没有负号，所以绝对值形式也必须比对。
  for (const magnitude of [Math.abs(value)]) {
    const text = magnitude.toFixed(2);
    forms.add(text.includes(".") ? text.replace(/0+$/, "").replace(/\.$/, "") : text);
    forms.add(String(magnitude));
  }
  return [...forms].filter((form) => form !== "" && form !== "-0");
}

const UP_WORDS = ["上涨", "增长", "上升", "提高", "增加", "为", "达"];
const DOWN_WORDS = ["下降", "减少", "回落", "缩小", "降低", "负增长", "-"];

/**
 * 护栏 2 的核心：数值必须在这个摘录里出现，而且方向词不能反。
 * 摘录里若没有任何方向词（例如纯表格行），只要求数值出现。
 */
export function valueAnchored(measure: SourceMeasure): boolean {
  const forms = numberForms(measure.value);
  const hit = forms.some((form) => measure.excerpt.includes(form));
  if (!hit) return false;
  const hasUp = UP_WORDS.some((word) => measure.excerpt.includes(word));
  const hasDown = DOWN_WORDS.some((word) => measure.excerpt.includes(word));
  if (!hasUp && !hasDown) return true;
  if (measure.value < 0) return hasDown;
  return hasUp;
}

/**
 * 三护栏校验。返回空数组表示这条候选可以入库，否则返回人话错误列表。
 * rawArticleText 是抓取到的发布页纯文本（未做任何改写）。
 */
export function verifyIngestedCandidate(
  rawArticleText: string,
  candidate: SourceDocument,
): string[] {
  const errors: string[] = [];
  const raw = normalizeForSubstring(rawArticleText);

  if (raw.length === 0) {
    errors.push(`原文为空，无法校验：${candidate.id}`);
    return errors;
  }

  // ── 护栏 1：原文子串 ────────────────────────────────────────────────
  if (candidate.excerpt.trim().length === 0) {
    errors.push(`资料摘录为空：${candidate.id}`);
  } else if (!raw.includes(normalizeForSubstring(candidate.excerpt))) {
    errors.push(`资料摘录不是原文的逐字子串：${candidate.id}`);
  }
  for (const measure of candidate.measures) {
    if (!raw.includes(normalizeForSubstring(measure.excerpt))) {
      errors.push(
        `数值摘录不是原文的逐字子串：${candidate.id}（${measure.basis}${measure.period === undefined ? "" : ` ${measure.period}`}）`,
      );
    }
  }

  // ── 护栏 2：数值锚定 ────────────────────────────────────────────────
  for (const measure of candidate.measures) {
    if (!valueAnchored(measure)) {
      errors.push(
        `数值没有在摘录里带方向地出现：${candidate.id} → ${measure.value}${measure.unit}`,
      );
    }
  }

  // ── 护栏 3：来源安全 ────────────────────────────────────────────────
  if (!candidate.url.startsWith(SOURCE_ORIGIN)) {
    errors.push(`资料链接不在国家统计局正式页白名单内：${candidate.id}`);
  }
  if (!DATE_PATTERN.test(candidate.publishedAt)) {
    errors.push(`资料发布日期格式不正确：${candidate.id}`);
  }
  if (candidate.fingerprint !== sourceFingerprint(candidate)) {
    errors.push(`资料指纹与内容不匹配（内容被手改过？）：${candidate.id}`);
  }
  if (candidate.kind === "data-release" && candidate.measures.length === 0) {
    errors.push(`数据发布没有登记任何数值：${candidate.id}`);
  }
  if (candidate.revision !== undefined) {
    if (candidate.revision.statement.trim().length === 0) {
      errors.push(`修订声明为空：${candidate.id}`);
    }
    if (!DATE_PATTERN.test(candidate.revision.revisedAt)) {
      errors.push(`修订日期格式不正确：${candidate.id}`);
    }
  }
  return errors;
}

/** 发布页链接 → snapshots/text 下的纯文本文件名。 */
export function textFileNameOfUrl(url: string): string {
  const segments = url.replace(/\/+$/, "").split("/");
  const page = (segments.pop() ?? "").replace(/\.html?$/i, "");
  const month = segments.pop() ?? "";
  return /^\d{6}$/.test(month) ? `${month}_${page}.txt` : `${page}.txt`;
}

export interface IngestReport {
  documents: SourceDocument[];
  verified: number;
  blocked: { id: string; errors: string[] }[];
}

/**
 * 批量入库：逐条跑三护栏，通过的留下，不通过的连同原因一起报告。
 * rawTextOf 由调用方提供（离线时读 snapshots/text，测试时用字面量）。
 */
export function ingestDocuments(
  candidates: readonly SourceDocument[],
  rawTextOf: (document: SourceDocument) => string | null,
): IngestReport {
  const documents: SourceDocument[] = [];
  const blocked: { id: string; errors: string[] }[] = [];
  for (const candidate of candidates) {
    const raw = rawTextOf(candidate);
    if (raw === null) {
      blocked.push({ id: candidate.id, errors: ["找不到对应的原文快照。"] });
      continue;
    }
    const errors = verifyIngestedCandidate(raw, candidate);
    if (errors.length === 0) documents.push(candidate);
    else blocked.push({ id: candidate.id, errors });
  }
  return { documents, verified: documents.length, blocked };
}

function readTextSnapshots(): Map<string, string> {
  const snapshots = new Map<string, string>();
  for (const name of readdirSync(TEXT_DIR)) {
    if (!name.endsWith(".txt")) continue;
    snapshots.set(name, readFileSync(join(TEXT_DIR, name), "utf8"));
  }
  return snapshots;
}

/**
 * 落盘对象只保留每次都稳定的事实：库规模、快照数、三护栏结论与被拦截条目 id。
 * 不写时间戳、commit、dirty 状态或绝对路径，同一提交同一工作区重跑逐字节一致。
 */
function writeIngestGuardReport(report: IngestReport, snapshotCount: number): void {
  const artifact = {
    schema: "tuzheng.ingest-guard.v1",
    generatedBy: "scripts/ingest-sources.ts",
    modelCalls: 0,
    execution: "offline: local article text + structured candidate samples; no network, no model",
    guards: GUARDS.map((guard) => ({ id: guard.id, label: guard.label, rule: guard.rule })),
    library: {
      documents: EXTENDED_SOURCE_LIBRARY.length,
      baseDocuments: SOURCE_LIBRARY.length,
      extendedOnlyDocuments: EXTENDED_ONLY_DOCUMENTS.length,
      snapshots: snapshotCount,
    },
    candidates: {
      total: EXTENDED_ONLY_DOCUMENTS.length,
      verified: report.verified,
      blocked: report.blocked.length,
    },
    blockedIds: report.blocked.map((item) => item.id),
  };
  writeFileSync(REPORT_PATH, JSON.stringify(artifact, null, 2) + "\n", "utf8");
}

function main(): void {
  const args = process.argv.slice(2);
  const snapshots = readTextSnapshots();
  const report = ingestDocuments(EXTENDED_ONLY_DOCUMENTS, (document) =>
    snapshots.get(textFileNameOfUrl(document.url)) ?? null,
  );

  const whisper = (line: string): void => {
    process.stdout.write(line + "\n");
  };

  if (args.includes("--json")) {
    whisper(
      JSON.stringify(
        {
          schema: "tuzheng.ingest-report.v1",
          candidateCount: EXTENDED_ONLY_DOCUMENTS.length,
          verified: report.verified,
          blocked: report.blocked,
        },
        null,
        2,
      ),
    );
    if (report.blocked.length > 0) process.exitCode = 1;
    return;
  }

  if (args.includes("--verify-extended")) {
    writeIngestGuardReport(report, snapshots.size);
    whisper(`写入：${REPORT_RELATIVE}`);
  }

  whisper(`扩展条目：${EXTENDED_ONLY_DOCUMENTS.length} 条；通过三护栏：${report.verified} 条。`);
  whisper(`扩展库合计：${EXTENDED_SOURCE_LIBRARY.length} 条（含冻结基线 5 条）。`);
  whisper(`原文快照：${snapshots.size} 份（${TEXT_DIR}）。`);
  if (report.blocked.length > 0) {
    whisper(`被拦截：${report.blocked.length} 条`);
    for (const item of report.blocked) {
      whisper(` - ${item.id}`);
      for (const error of item.errors) whisper(`   * ${error}`);
    }
    process.exitCode = 1;
    return;
  }
  whisper("三护栏全部通过：0 条被拦截。");
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) main();
