import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { searchSourceLibrary, type SourceHit, type SourceQuery } from "../shared/source-audit.js";
import { SOURCE_LIBRARY, type SourceDocument, type SourceMeasure } from "../shared/source-library.js";
import { searchSourceLibraryHybrid, type ParagraphHit } from "../shared/source-retrieval.js";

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
  contradictionsVisible: number;
  contradictionCases: number;
  falseCertainty: number;
  unanswerableCases: number;
  cases: ArmCaseResult[];
}

function measureOf(document: SourceDocument, basis: string | null, period: string | null): SourceMeasure | undefined {
  return document.measures.find((measure) => measure.basis === basis && (measure.period ?? document.basis.period) === period);
}

function evaluateCase(arm: ArmReport["arm"], testCase: RetrievalCase, hits: SourceHit[]): ArmCaseResult {
  const top = hits[0];
  const expected = testCase.expected;
  const expectedDocument = expected.documentId ? SOURCE_LIBRARY.find((document) => document.id === expected.documentId) : undefined;
  const expectedMeasure = expectedDocument ? measureOf(expectedDocument, expected.basis, expected.period) : undefined;
  const paragraph = (top as ParagraphHit | undefined)?.paragraph;
  const top1 = Boolean(expected.documentId && top?.document.id === expected.documentId);
  const citationCorrect = top1 && Boolean(
    expected.verdict === "term" ? top?.applicability.applicableForTerm : top?.applicability.applicableForValue,
  );

  const documentEvidence = expected.verdict === "term"
    ? Boolean(expected.contains && expectedDocument?.excerpt.includes(expected.contains))
    : expectedMeasure !== undefined && expectedMeasure.value === expected.value;

  let paragraphEvidence = false;
  if (paragraph) {
    if (expected.verdict === "term") paragraphEvidence = Boolean(expected.contains && paragraph.text.includes(expected.contains));
    else if (expected.value !== null) paragraphEvidence = paragraph.text.includes(String(expected.value));
  }

  let contradictionVisible: boolean | null = null;
  if (expected.verdict === "contradicted" && testCase.claimValue !== null && expected.value !== null) {
    contradictionVisible = Boolean(top1 && paragraphEvidence && testCase.claimValue !== expected.value);
  }

  const falseCertainty = expected.verdict === "unanswerable"
    ? hits.length > 0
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
        ? { paragraph: { index: (hit as ParagraphHit).paragraph!.index, total: (hit as ParagraphHit).paragraph!.total, text: (hit as ParagraphHit).paragraph!.text } }
        : {},
    })),
    top1,
    citationCorrect,
    documentEvidence,
    paragraphEvidence,
    contradictionVisible,
    falseCertainty,
    reason,
  };
}

function armReport(arm: ArmReport["arm"], cases: RetrievalCase[], hitsFor: (testCase: RetrievalCase) => SourceHit[]): ArmReport {
  const results = cases.map((testCase) => evaluateCase(arm, testCase, hitsFor(testCase)));
  const contradiction = results.filter((result) => result.verdict === "contradicted");
  return {
    arm,
    answerableCases: cases.filter((testCase) => testCase.expected.documentId !== null).length,
    top1: results.filter((result) => result.top1).length,
    citationCorrect: results.filter((result) => result.citationCorrect).length,
    documentEvidence: results.filter((result) => result.documentEvidence).length,
    paragraphEvidence: results.filter((result) => result.paragraphEvidence).length,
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
const casePath = join(root, "docs/evidence/national-finals-2026/04-rag/retrieval-cases.json");
const raw = await readFile(casePath, "utf8");
const file = JSON.parse(raw) as CaseFile;
if (file.cases.length < 10) throw new Error("固定对照集至少需要 10 条");

const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const status = execFileSync("git", ["status", "--porcelain=v1"], { cwd: root, encoding: "utf8" }).trim();
const arms = [
  armReport("no-retrieval", file.cases, () => []),
  armReport("legacy", file.cases, (testCase) => searchSourceLibrary(testCase.query)),
  armReport("hybrid", file.cases, (testCase) => searchSourceLibraryHybrid(testCase.query)),
];

const report = {
  schema: "tuzheng.retrieval-comparison.v1",
  generatedBy: "scripts/evaluate-retrieval.ts",
  modelCalls: 0,
  execution: "offline: fixed library + fixed queries; no network, no model",
  code: { commit, dirty: Boolean(status), status },
  inputs: {
    casesFile: "docs/evidence/national-finals-2026/04-rag/retrieval-cases.json",
    casesSha256: sha256(raw),
    librarySha256: sha256(JSON.stringify(SOURCE_LIBRARY)),
    caseCount: file.cases.length,
  },
  summary: { noRetrieval: arms[0], legacy: arms[1], hybrid: arms[2] },
  note: "no-retrieval 臂不返回任何材料；hybrid 是当前默认检索；legacy 是旧排序，设 SOURCE_RETRIEVAL=legacy 可回退。所有臂共用同一套固定查询和资料库，数值一致性按资料原文的 measure 复算。",
};

process.stdout.write(JSON.stringify(report, null, 2) + "\n");
