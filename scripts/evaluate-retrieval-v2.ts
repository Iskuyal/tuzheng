/**
 * 扩展资料库（30—50 条）上的三臂离线消融：no-retrieval / legacy / hybrid。
 *
 * 与 04-rag 的旧版（`scripts/evaluate-retrieval.ts`）差别：
 * 1. 资料库换成 `EXTENDED_SOURCE_LIBRARY`，legacy 与 hybrid 两臂都跑扩展库；
 * 2. `falseCertainty` 的含义收紧为「用错了来源还给出可作数值依据的结论」——
 *    只在命中里出现口径不适配的材料不算错误确定性结论（那只是候选噪声，另记 `noisyHits`）；
 * 3. 报告里不写 commit／dirty／时间戳，只写固定的 `generatedAt` 与输入摘要，重复运行逐字节一致。
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { searchSourceLibrary, type SourceHit, type SourceQuery } from "../shared/source-audit.js";
import type { ComparisonBasis, SourceDocument, SourceMeasure } from "../shared/source-library.js";
import { searchSourceLibraryHybrid, type ParagraphHit } from "../shared/source-retrieval.js";
import {
  EXTENDED_ONLY_DOCUMENTS,
  EXTENDED_SOURCE_LIBRARY,
} from "../shared/source-library-extended.js";

type Verdict = "supported" | "contradicted" | "term" | "unanswerable";

interface CaseExpected {
  documentId: string | null;
  basis: ComparisonBasis | null;
  period: string | null;
  value: number | null;
  verdict: Verdict;
  contains?: string;
}

interface RetrievalCase {
  id: string;
  question: string;
  claimValue: number | null;
  query: SourceQuery;
  expected: CaseExpected;
  failure?: string;
  note: string;
}

interface CaseFile {
  version: number;
  frozenAt: string;
  description: string;
  cases: RetrievalCase[];
}

type Arm = "no-retrieval" | "legacy" | "hybrid";

interface ArmCaseResult {
  id: string;
  verdict: Verdict;
  hitIds: string[];
  topId: string | null;
  top1: boolean;
  citationCorrect: boolean;
  documentEvidence: boolean;
  paragraphEvidence: boolean;
  paragraph: { index: number; total: number; text: string } | null;
  contradictionVisible: boolean | null;
  /** 给出了可作数值依据、但用错来源的结论。 */
  falseCertainty: boolean;
  /** 负例上仍召回了口径不适配的候选材料（噪声，不是确定性结论）。 */
  noisyHits: boolean;
  reason: string;
}

interface ArmReport {
  arm: Arm;
  answerableCases: number;
  top1: number;
  citationCorrect: number;
  documentEvidence: number;
  paragraphEvidence: number;
  contradictionsVisible: number;
  contradictionCases: number;
  falseCertainty: number;
  noisyHits: number;
  unanswerableCases: number;
  unanswerableLeftBlank: number;
  cases: ArmCaseResult[];
}

function measureOf(document: SourceDocument, basis: string | null, period: string | null): SourceMeasure | undefined {
  return document.measures.find(
    (measure) => measure.basis === basis && (measure.period ?? document.basis.period) === period,
  );
}

function paragraphOf(hit: SourceHit): ParagraphHit["paragraph"] {
  return (hit as ParagraphHit).paragraph;
}

function evaluateCase(arm: Arm, testCase: RetrievalCase, hits: SourceHit[]): ArmCaseResult {
  const top = hits[0];
  const expected = testCase.expected;
  const expectedDocument = expected.documentId
    ? EXTENDED_SOURCE_LIBRARY.find((document) => document.id === expected.documentId)
    : undefined;
  const expectedMeasure = expectedDocument ? measureOf(expectedDocument, expected.basis, expected.period) : undefined;
  const paragraph = top ? paragraphOf(top) ?? null : null;
  const top1 = Boolean(expected.documentId && top?.document.id === expected.documentId);
  const citationCorrect = top1 && Boolean(
    expected.verdict === "term" ? top?.applicability.applicableForTerm : top?.applicability.applicableForValue,
  );

  // 证据项按「期望资料里是否真有这个值」判定，与臂无关：它检查的是问题集与资料库的自洽。
  const documentEvidence = expected.verdict === "term"
    ? Boolean(expected.contains && expectedDocument?.excerpt.includes(expected.contains))
    : expectedMeasure !== undefined && expectedMeasure.value === expected.value;
  const paragraphEvidence = Boolean(paragraph) && (expected.verdict === "term"
    ? Boolean(expected.contains && paragraph!.text.includes(expected.contains))
    : expected.value !== null && paragraph!.text.includes(String(Math.abs(expected.value))));

  let contradictionVisible: boolean | null = null;
  if (expected.verdict === "contradicted" && testCase.claimValue !== null && expected.value !== null) {
    contradictionVisible = Boolean(top1 && paragraphEvidence && testCase.claimValue !== expected.value);
  }

  // 「错误确定性结论」只算这一种：给了可作数值依据的命中，但那份材料不是本题该用的。
  const valueApplicableHits = hits.filter((hit) => hit.applicability.applicableForValue);
  const falseCertainty = expected.verdict === "unanswerable"
    ? valueApplicableHits.length > 0
    : Boolean(top && top.applicability.applicableForValue && !top1);
  const noisyHits = expected.verdict === "unanswerable" && hits.length > 0;

  let reason = "ok";
  if (expected.verdict === "unanswerable") {
    reason = hits.length === 0
      ? "no-hits（正确留空）"
      : falseCertainty
        ? "wrong-certainty（拿不适配材料给出数值依据）"
        : "noisy-hits（召回噪声，但未给出数值依据）";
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
    hitIds: hits.map((hit) => hit.document.id),
    topId: top?.document.id ?? null,
    top1,
    citationCorrect,
    documentEvidence,
    paragraphEvidence,
    paragraph: paragraph
      ? { index: paragraph.index, total: paragraph.total, text: paragraph.text }
      : null,
    contradictionVisible,
    falseCertainty,
    noisyHits,
    reason,
  };
}

function armReport(arm: Arm, cases: RetrievalCase[], hitsFor: (testCase: RetrievalCase) => SourceHit[]): ArmReport {
  const results = cases.map((testCase) => evaluateCase(arm, testCase, hitsFor(testCase)));
  const contradictions = results.filter((result) => result.verdict === "contradicted");
  const unanswerable = results.filter((result) => result.verdict === "unanswerable");
  return {
    arm,
    answerableCases: cases.filter((testCase) => testCase.expected.documentId !== null).length,
    top1: results.filter((result) => result.top1).length,
    citationCorrect: results.filter((result) => result.citationCorrect).length,
    documentEvidence: results.filter((result) => result.documentEvidence).length,
    paragraphEvidence: results.filter((result) => result.paragraphEvidence).length,
    contradictionsVisible: contradictions.filter((result) => result.contradictionVisible).length,
    contradictionCases: contradictions.length,
    falseCertainty: results.filter((result) => result.falseCertainty).length,
    noisyHits: results.filter((result) => result.noisyHits).length,
    unanswerableCases: unanswerable.length,
    unanswerableLeftBlank: unanswerable.filter((result) => result.hitIds.length === 0).length,
    cases: results,
  };
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function rate(part: number, total: number): string {
  return total === 0 ? "0/0" : `${part}/${total}（${Math.round((part / total) * 100)}%）`;
}

function renderTable(arms: ArmReport[], caseCount: number): string {
  const [noRetrieval, legacy, hybrid] = arms;
  const row = (label: string, pick: (arm: ArmReport) => string): string =>
    `| ${label} | ${pick(noRetrieval)} | ${pick(legacy)} | ${pick(hybrid)} |`;
  return [
    "| 指标 | no-retrieval | legacy | hybrid |",
    "| --- | --- | --- | --- |",
    row("可回答题数", (arm) => String(arm.answerableCases)),
    row("Top-1 命中", (arm) => rate(arm.top1, caseCount - arm.unanswerableCases)),
    row("引用口径正确", (arm) => rate(arm.citationCorrect, caseCount - arm.unanswerableCases)),
    row("段落级证据", (arm) => rate(arm.paragraphEvidence, caseCount - arm.unanswerableCases)),
    row("口径冲突可见", (arm) => rate(arm.contradictionsVisible, arm.contradictionCases)),
    row("负例正确留空（零命中）", (arm) => rate(arm.unanswerableLeftBlank, arm.unanswerableCases)),
    row("负例召回到噪声材料", (arm) => rate(arm.noisyHits, arm.unanswerableCases)),
    row("**错误确定性结论**", (arm) => String(arm.falseCertainty)),
  ].join("\n");
}

const root = process.cwd();
const caseRelative = "docs/evidence/national-finals-2026/04-rag-v2/cases-v2.json";
const reportRelative = "docs/evidence/national-finals-2026/04-rag-v2/retrieval-comparison-v2.json";
const tableRelative = "docs/evidence/national-finals-2026/04-rag-v2/retrieval-table-v2.md";

const raw = await readFile(join(root, caseRelative), "utf8");
const file = JSON.parse(raw) as CaseFile;
if (file.cases.length < 25) throw new Error(`扩展对照集至少需要 25 条，当前 ${file.cases.length} 条`);
const unanswerableCount = file.cases.filter((testCase) => testCase.expected.verdict === "unanswerable").length;
if (unanswerableCount < 5) throw new Error(`负例至少需要 5 条，当前 ${unanswerableCount} 条`);

const arms = [
  armReport("no-retrieval", file.cases, () => []),
  armReport("legacy", file.cases, (testCase) => searchSourceLibrary(testCase.query, EXTENDED_SOURCE_LIBRARY, 5)),
  armReport("hybrid", file.cases, (testCase) => searchSourceLibraryHybrid(testCase.query, EXTENDED_SOURCE_LIBRARY, 5)),
];

const libraryDigest = sha256(
  EXTENDED_SOURCE_LIBRARY.map((document) => `${document.id}:${document.fingerprint}`).join("\n"),
);

const report = {
  schema: "tuzheng.retrieval-comparison.v2",
  generatedBy: "scripts/evaluate-retrieval-v2.ts",
  generatedAt: "2026-11-28",
  modelCalls: 0,
  execution: "offline: extended fixed library + fixed queries; no network, no model",
  inputs: {
    casesFile: caseRelative,
    casesSha256: sha256(raw),
    caseCount: file.cases.length,
    unanswerableCount,
    libraryFile: "shared/source-library-extended.ts",
    libraryDocuments: EXTENDED_SOURCE_LIBRARY.length,
    baseDocuments: EXTENDED_SOURCE_LIBRARY.length - EXTENDED_ONLY_DOCUMENTS.length,
    constructedDocuments: EXTENDED_ONLY_DOCUMENTS.length,
    libraryDigest,
  },
  summary: { noRetrieval: arms[0], legacy: arms[1], hybrid: arms[2] },
  note:
    "falseCertainty 只统计「给出可作数值依据的命中、但用错了来源」；负例上仅召回到口径不适配的材料记为 noisyHits，"
    + "不算确定性结论。legacy 是旧排序（整篇文档级），hybrid 是段落级 BM25 + TF-IDF 混合检索与重排。"
    + "构造条目全部为配合测试构造的语料（fixture.tuzheng.test 测试域），不是统计局页面抓取。",
};

const table = [
  "# 扩展资料库三臂消融（自动生成，勿手改）",
  "",
  `- 生成脚本：\`scripts/evaluate-retrieval-v2.ts\`｜固定日期 \`${report.generatedAt}\`｜模型调用 \`0\` 次`,
  `- 问题集：\`${caseRelative}\`｜${file.cases.length} 条（${file.cases.length - unanswerableCount} 条可回答 + ${unanswerableCount} 条负例）｜SHA-256 \`${report.inputs.casesSha256}\``,
  `- 资料库：\`${report.inputs.libraryFile}\`｜${report.inputs.libraryDocuments} 条（基础 ${report.inputs.baseDocuments} + 构造 ${report.inputs.constructedDocuments}）｜指纹摘要 \`${libraryDigest}\``,
  "",
  renderTable(arms, file.cases.length),
  "",
  `hybrid 的 Top-1 命中率：${rate(arms[2].top1, file.cases.length - arms[2].unanswerableCases)}；`
    + `段落到数值句：${rate(arms[2].paragraphEvidence, file.cases.length - arms[2].unanswerableCases)}；`
    + `错误确定性结论 ${arms[2].falseCertainty} 次。`,
  "",
  "## 逐题偏差（legacy / hybrid 的非 ok 用例）",
  "",
  "no-retrieval 臂在全部 25 道可回答题上都记 `zero-hits`、在 5 道负例上都正确留空，故不逐题列出。",
  "",
  ...arms.filter((arm) => arm.arm !== "no-retrieval").flatMap((arm) => arm.cases
    .filter((result) => result.reason !== "ok")
    .map((result) => `- \`${arm.arm}\` / \`${result.id}\`：${result.reason}（top1: ${result.topId ?? "无"}）`)),
  "",
].join("\n");

await writeFile(join(root, reportRelative), `${JSON.stringify(report, null, 2)}\n`, "utf8");
await writeFile(join(root, tableRelative), table, "utf8");

process.stdout.write(`${JSON.stringify({ summary: report.summary, inputs: report.inputs }, null, 2)}\n`);
process.stdout.write(`\n写入：${reportRelative}\n写入：${tableRelative}\n`);
