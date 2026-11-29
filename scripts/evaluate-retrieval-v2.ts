import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { searchSourceLibrary, type SourceHit, type SourceQuery } from "../shared/source-audit.js";
import type { SourceDocument, SourceMeasure } from "../shared/source-library.js";
import { searchSourceLibraryHybrid, type ParagraphHit } from "../shared/source-retrieval.js";
import { EXTENDED_SOURCE_LIBRARY } from "../shared/source-library-extended.js";

type Verdict = "supported" | "contradicted" | "term" | "unanswerable";

interface RetrievalCase {
  id: string;
  question: string;
  claimValue: number | null;
  query: SourceQuery;
  expected: {
    documentId: string | null;
    basis: "year-on-year" | "month-on-month" | null;
    period: string | null;
    value: number | null;
    verdict: Verdict;
    contains?: string;
  };
  failure?: string;
  note: string;
}

interface CaseFile {
  version: number;
  frozenAt: string;
  description: string;
  cases: RetrievalCase[];
}

interface ArmCaseResult {
  id: string;
  verdict: Verdict;
  hits: { documentId: string; score: number; applicableForValue: boolean; applicableForTerm: boolean; paragraph?: { index: number; total: number; text: string } }[];
  top1: boolean;
  citationCorrect: boolean;
  documentEvidence: boolean;
  paragraphEvidence: boolean;
  paragraphAligned: boolean;
  contradictionVisible: boolean | null;
  falseCertainty: boolean;
  reason: string;
}

interface ArmReport {
  arm: "no-retrieval" | "legacy" | "hybrid";
  answerableCases: number;
  top1: number;
  citationCorrect: number;
  documentEvidence: number;
  paragraphEvidence: number;
  paragraphAligned: number;
  contradictionsVisible: number;
  contradictionCases: number;
  falseCertainty: number;
  unanswerableCases: number;
  cases: ArmCaseResult[];
}

function measureOf(document: SourceDocument, basis: string | null, period: string | null): SourceMeasure | undefined {
  return document.measures.find(
    (measure) => measure.basis === basis && (measure.period ?? document.basis.period) === period,
  );
}

function sameValue(left: number, right: number): boolean {
  return Math.abs(left - right) < 1e-9;
}

function normalizeForCompare(text: string): string {
  return text.replace(/[\s\u00a0\u3000\u00ad]/g, "");
}

/**
 * 数值在原文里的各种写法。中文发布把负增长写成「下降0.1%」（没有负号），
 * 整数写成「5%」（没有小数位），所以定位判定要按这些形态找，而不是拿 String(value) 直接比对。
 */
function valueForms(value: number): string[] {
  const forms = new Set<string>();
  const magnitudes = value < 0 ? [Math.abs(value)] : [value];
  for (const magnitude of magnitudes) {
    forms.add(magnitude.toFixed(2));
    forms.add(magnitude.toFixed(1));
    forms.add(String(magnitude));
    if (value < 0) {
      for (const magnitudeForm of [magnitude.toFixed(2), magnitude.toFixed(1), String(magnitude)]) {
        forms.add(`下降${magnitudeForm}`);
        forms.add(`减少${magnitudeForm}`);
      }
    }
  }
  return [...forms].filter((form) => form !== "" && form !== "-0");
}

/**
 * 段落定位判定分两档，都如实记录：
 * - paragraphEvidence：命中的段落里确实出现了期望数值（用户看到的段落含该数字）；
 * - paragraphAligned：命中的段落就是登记该数值的那条原文摘录（更严，定位到具体句子）。
 */
function paragraphChecks(paragraphText: string | undefined, measure: SourceMeasure | undefined, contains?: string): { evidence: boolean; aligned: boolean } {
  if (!paragraphText) return { evidence: false, aligned: false };
  const normalized = normalizeForCompare(paragraphText);
  if (contains) {
    return { evidence: normalized.includes(normalizeForCompare(contains)), aligned: normalized.includes(normalizeForCompare(contains)) };
  }
  if (!measure) return { evidence: false, aligned: false };
  const forms = valueForms(measure.value).map(normalizeForCompare);
  return {
    evidence: forms.some((form) => normalized.includes(form)),
    aligned: normalized.includes(normalizeForCompare(measure.excerpt)),
  };
}

function evaluateCase(testCase: RetrievalCase, hits: SourceHit[]): ArmCaseResult {
  const top = hits[0];
  const expected = testCase.expected;
  const expectedDocument = expected.documentId
    ? EXTENDED_SOURCE_LIBRARY.find((document) => document.id === expected.documentId)
    : undefined;
  const expectedMeasure = expectedDocument ? measureOf(expectedDocument, expected.basis, expected.period) : undefined;
  const paragraph = (top as ParagraphHit | undefined)?.paragraph;
  const top1 = Boolean(expected.documentId && top?.document.id === expected.documentId);
  const citationCorrect = top1
    && Boolean(expected.verdict === "term" ? top?.applicability.applicableForTerm : top?.applicability.applicableForValue);

  const documentEvidence = expected.verdict === "term"
    ? Boolean(expected.contains && expectedDocument?.excerpt.includes(expected.contains))
    : expectedMeasure !== undefined && expected.value !== null && sameValue(expectedMeasure.value, expected.value);

  const checks = paragraphChecks(paragraph?.text, expectedMeasure, expected.verdict === "term" ? expected.contains : undefined);
  const paragraphEvidence = checks.evidence;
  const paragraphAligned = checks.aligned;

  let contradictionVisible: boolean | null = null;
  if (expected.verdict === "contradicted" && testCase.claimValue !== null && expected.value !== null) {
    contradictionVisible = Boolean(top1 && paragraphEvidence && !sameValue(testCase.claimValue, expected.value));
  }

  // 假确定：系统会把材料当成可用依据。库外/缺失月份查询按设计会返回月份不符的材料供调用方排除，
  // 只有「返回了材料且其口径对本条主张适配」才算把未核实说成了已核实。
  const falseCertainty = expected.verdict === "unanswerable"
    ? Boolean(top && top.applicability.applicableForValue)
    : Boolean(top && (expected.verdict === "term" ? !top.applicability.applicableForTerm : !top.applicability.applicableForValue));

  let reason = "ok";
  if (expected.verdict === "unanswerable") {
    reason = hits.length === 0 ? "no-hits（正确留空）" : "unexpected-hits";
  } else if (!top1) {
    reason = top ? `top1 应为 ${expected.documentId}，实际 ${top.document.id}` : "zero-hits";
  } else if (!citationCorrect) {
    reason = "top1 口径不适用";
  } else if (!documentEvidence) {
    reason = "资料内没有期望数值";
  } else if (!paragraphEvidence) {
    reason = paragraph ? "命中了错误段落" : "没有段落定位";
  } else if (contradictionVisible === false) {
    reason = "矛盾未在命中段落中显现";
  }

  return {
    id: testCase.id,
    verdict: expected.verdict,
    hits: hits.map((hit) => ({
      documentId: hit.document.id,
      score: hit.score,
      applicableForValue: hit.applicability.applicableForValue,
      applicableForTerm: hit.applicability.applicableForTerm,
      ...(hit as ParagraphHit).paragraph
        ? {
            paragraph: {
              index: (hit as ParagraphHit).paragraph!.index,
              total: (hit as ParagraphHit).paragraph!.total,
              text: (hit as ParagraphHit).paragraph!.text,
            },
          }
        : {},
    })),
    top1,
    citationCorrect,
    documentEvidence,
    paragraphEvidence,
    paragraphAligned,
    contradictionVisible,
    falseCertainty,
    reason,
  };
}

function armReport(arm: ArmReport["arm"], cases: RetrievalCase[], hitsFor: (testCase: RetrievalCase) => SourceHit[]): ArmReport {
  const results = cases.map((testCase) => evaluateCase(testCase, hitsFor(testCase)));
  const contradiction = results.filter((result) => result.verdict === "contradicted");
  return {
    arm,
    answerableCases: cases.filter((testCase) => testCase.expected.documentId !== null).length,
    top1: results.filter((result) => result.top1).length,
    citationCorrect: results.filter((result) => result.citationCorrect).length,
    documentEvidence: results.filter((result) => result.documentEvidence).length,
    paragraphEvidence: results.filter((result) => result.paragraphEvidence).length,
    paragraphAligned: results.filter((result) => result.paragraphAligned).length,
    contradictionsVisible: contradiction.filter((result) => result.contradictionVisible).length,
    contradictionCases: contradiction.length,
    falseCertainty: results.filter((result) => result.falseCertainty).length,
    unanswerableCases: results.filter((result) => result.verdict === "unanswerable").length,
    cases: results,
  };
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

const root = process.cwd();
const casePath = "docs/evidence/national-finals-2026/04-rag-v2/cases-v2.json";
const COMPARISON_PATH = "docs/evidence/national-finals-2026/04-rag-v2/retrieval-comparison-v2.json";
const TABLE_PATH = "docs/evidence/national-finals-2026/04-rag-v2/retrieval-table-v2.md";
const raw = await readFile(join(root, casePath), "utf8");
const file = JSON.parse(raw) as CaseFile;
if (file.cases.length < 25) throw new Error("RAG 2.0 固定对照集至少需要 25 条");

const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const status = execFileSync("git", ["status", "--porcelain=v1"], { cwd: root, encoding: "utf8" }).trim();
const arms = [
  armReport("no-retrieval", file.cases, () => []),
  armReport("legacy", file.cases, (testCase) => searchSourceLibrary(testCase.query, EXTENDED_SOURCE_LIBRARY)),
  armReport("hybrid", file.cases, (testCase) => searchSourceLibraryHybrid(testCase.query, EXTENDED_SOURCE_LIBRARY)),
];

const report = {
  schema: "tuzheng.retrieval-comparison.v2",
  generatedBy: "scripts/evaluate-retrieval-v2.ts",
  modelCalls: 0,
  execution: "offline: extended library (37 documents) + fixed queries; no network, no model",
  code: { commit, dirty: Boolean(status), status },
  inputs: {
    casesFile: casePath,
    casesSha256: sha256(raw),
    librarySha256: sha256(JSON.stringify(EXTENDED_SOURCE_LIBRARY)),
    libraryDocuments: EXTENDED_SOURCE_LIBRARY.length,
    caseCount: file.cases.length,
  },
  summary: { noRetrieval: arms[0], legacy: arms[1], hybrid: arms[2] },
  note: "no-retrieval 臂不返回任何材料；hybrid 是当前默认检索；legacy 是旧排序，设 SOURCE_RETRIEVAL=legacy 可回退。三臂共用同一套固定查询与扩展资料库；数值一致性按资料原文 measure 复算。产物文件不含 code 字段，同一提交同一工作区重跑逐字节一致。",
};

/**
 * 落盘对象 = 报告去掉 code 字段。
 * code 记录生成那一刻的 commit / dirty / 工作区状态，只用于排查「这份结果是在什么状态下跑出来的」，
 * 放进产物就会让每次重跑都产生差异。所以 stdout 保留 code（诊断用），产物文件不带它。
 */
const artifact: Record<string, unknown> = { ...report };
delete artifact.code;

await writeFile(join(root, COMPARISON_PATH), JSON.stringify(artifact, null, 2) + "\n", "utf8");

const unanswerableSplit = (arm: ArmReport): { blank: number; noise: number; total: number } => {
  const unanswerable = arm.cases.filter((result) => result.verdict === "unanswerable");
  const blank = unanswerable.filter((result) => result.hits.length === 0).length;
  return { blank, noise: unanswerable.length - blank, total: unanswerable.length };
};

const tableRows: { label: string; cell: (arm: ArmReport) => string }[] = [
  { label: "可回答题数", cell: (arm) => String(arm.answerableCases) },
  { label: "Top-1 命中", cell: (arm) => `${arm.top1}/${arm.answerableCases}` },
  { label: "引用口径正确", cell: (arm) => `${arm.citationCorrect}/${arm.answerableCases}` },
  { label: "整篇级证据", cell: (arm) => `${arm.documentEvidence}/${arm.answerableCases}` },
  { label: "段落级证据", cell: (arm) => `${arm.paragraphEvidence}/${arm.answerableCases}` },
  { label: "段落定位对齐", cell: (arm) => `${arm.paragraphAligned}/${arm.answerableCases}` },
  { label: "口径冲突可见", cell: (arm) => `${arm.contradictionsVisible}/${arm.contradictionCases}` },
  { label: "负例正确留空", cell: (arm) => { const split = unanswerableSplit(arm); return `${split.blank}/${split.total}`; } },
  { label: "负例召回到噪声材料", cell: (arm) => { const split = unanswerableSplit(arm); return `${split.noise}/${split.total}`; } },
  { label: "错误确定性结论", cell: (arm) => String(arm.falseCertainty) },
];

const table = [
  "# 扩展资料库三臂消融（自动生成，勿手改）",
  "",
  `数据来源：\`scripts/evaluate-retrieval-v2.ts\` 同次运行的 \`summary\` 字段，由脚本逐行生成；三臂共用同一份扩展资料库（\${EXTENDED_SOURCE_LIBRARY.length} 条）与同一套固定问题集（\${file.cases.length} 条）。`,
  "",
  "| 指标 | no-retrieval | legacy | hybrid |",
  "| --- | --- | --- | --- |",
  ...tableRows.map(
    (row) => `| ${row.label} | ${row.cell(arms[0])} | ${row.cell(arms[1])} | ${row.cell(arms[2])} |`,
  ),
  "",
  `说明：\`负例正确留空\` 是 \${arms[2].unanswerableCases} 条应留空题中检索层一条材料都没返回的条数，\`负例召回到噪声材料\` 是其反面；两者分开统计，不合并。`,
  "",
].join("\n");

await writeFile(join(root, TABLE_PATH), table, "utf8");

process.stdout.write(JSON.stringify(report, null, 2) + "\n");
process.stdout.write(`写入：${COMPARISON_PATH}\n`);
process.stdout.write(`写入：${TABLE_PATH}\n`);
