/**
 * RAG 验收（第 2 版判定口径）：核对引用 URL、发布日期、引用段落与结论是否真正对应。
 * 全部离线：只读仓库内资料库、原文快照与冻结问题集，不联网、不调用模型。
 *
 * 相对第 1 版的修正：
 * 1. 引用值按 (basis, period) 取 measure（第 1 版按 basis 取第一条，导致社零修订表误取 2025-10 的 0.11）。
 * 2. 应留空类（expected.documentId=null）判据改为“没有引用”，不再判 docMatch=false。
 * 3. 术语类（expected.value=null）改用 contains 判据，不再拿数值比。
 * 4. contradicted 判据要求“引用值==期望值 且 配文值!=期望值”。
 * 5. 新增 paragraphVerbatim：引用段落是否能在该 URL 的原文快照中逐字命中（真验证，而不是比对两个同源字段）。
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { SOURCE_LIBRARY, type SourceDocument, type SourceMeasure } from "../../../../shared/source-library.js";
import { EXTENDED_SOURCE_LIBRARY } from "../../../../shared/source-library-extended.js";
import { searchSourceLibraryHybrid, type ParagraphHit } from "../../../../shared/source-retrieval.js";
import { searchSourceLibrary, type SourceQuery } from "../../../../shared/source-audit.js";

const V2 = "docs/evidence/national-finals-2026/04-rag-v2";
const V1 = "docs/evidence/national-finals-2026/04-rag";

const sha = (v: unknown) => createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex");
const norm = (s: string) => s.replace(/[\s\u00a0\u3000\u00ad]/g, "");
const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;

interface ManifestEntry { url: string; ok: boolean; date?: string; size?: number }
const manifest: ManifestEntry[] = JSON.parse(readFileSync(V2 + "/snapshots/manifest.json", "utf8"));
const snapByUrl = new Map(manifest.map((m) => [m.url, m]));
const snapText = new Map<string, string | null>();
function snapshotFor(url: string): string | null {
  if (snapText.has(url)) return snapText.get(url)!;
  const rel = url.replace("https://www.stats.gov.cn/sj/zxfb/", "").replace(/\.html$/, "").replace("/", "_");
  let value: string | null = null;
  try { value = readFileSync(V2 + "/snapshots/text/" + rel + ".txt", "utf8"); } catch { value = null; }
  snapText.set(url, value);
  return value;
}

/** 数值在中文发布里的写法（负增长写作「下降0.1%」，整数写作 5）。与评测脚本同口径。 */
function valueForms(value: number): string[] {
  const forms = new Set<string>();
  const magnitudes = value < 0 ? [Math.abs(value)] : [value];
  for (const magnitude of magnitudes) {
    forms.add(magnitude.toFixed(2));
    forms.add(magnitude.toFixed(1));
    forms.add(String(magnitude));
    if (value < 0) {
      for (const m of [magnitude.toFixed(2), magnitude.toFixed(1), String(magnitude)]) {
        forms.add("下降" + m);
        forms.add("减少" + m);
      }
    }
  }
  return [...forms].filter((f) => f !== "" && f !== "-0");
}

function measureOf(doc: SourceDocument | null, basis: string | null, period: string | null): SourceMeasure | undefined {
  if (!doc || !basis) return undefined;
  return doc.measures.find((m) => m.basis === basis && (m.period ?? doc.basis.period) === period);
}

interface Row {
  id: string;
  kind: string;
  expectedDoc: string;
  citedDoc: string | null;
  docMatch: boolean;
  /** 引用文档 URL 是否是国家统计局 https 页面。 */
  urlOk: boolean;
  /** 引用文档发布日期是否 YYYY-MM-DD，且与快照 manifest 记录的页面日期一致。 */
  dateOk: boolean;
  dateNote: string | null;
  /** 引用段落能否在该 URL 的原文快照里逐字命中。 */
  paragraphVerbatim: boolean | null;
  /** 引用段落里是否出现了期望数值（或术语关键词）。 */
  paragraphHasValue: boolean;
  /** 结论方向是否与期望一致（unanswerable 用 relaxed 口径，见下）。 */
  verdictMatch: boolean;
  /** unanswerable 严格口径：完全没有 hit 才算通过；非 unanswerable 题为 null。 */
  unanswerableStrict: boolean | null;
  citedValue: number | null;
  expectedValue: number | null;
  claimValue: number | null;
  url: string | null;
  publishedAt: string | null;
  paragraphText: string | null;
  why: string;
}

function auditArm(cases: any[], library: readonly SourceDocument[], arm: "hybrid" | "legacy"): Row[] {
  return cases.map((c) => {
    const query = c.query as SourceQuery;
    const hits = arm === "hybrid"
      ? searchSourceLibraryHybrid(query, library, 5)
      : searchSourceLibrary(query, library as any, 5);
    const top = hits[0] as ParagraphHit | undefined;
    const expected = c.expected;
    const citedDoc = (top?.document ?? null) as SourceDocument | null;
    const paragraphText: string | null = top?.paragraph?.text ?? citedDoc?.excerpt ?? null;
    const expectedDoc = expected.documentId ? library.find((d) => d.id === expected.documentId) ?? null : null;
    const citedValue = measureOf(citedDoc, expected.basis, expected.period)?.value ?? null;
    const claimValue = typeof c.claimValue === "number" ? c.claimValue : null;

    const docMatch = expected.documentId ? citedDoc?.id === expected.documentId : citedDoc === null;
    const urlOk = citedDoc ? citedDoc.url.startsWith("https://www.stats.gov.cn/") : expected.documentId === null;
    const dateOk0 = citedDoc ? /^\d{4}-\d{2}-\d{2}$/.test(citedDoc.publishedAt) : true;
    const entry = citedDoc ? snapByUrl.get(citedDoc.url) : undefined;
    const dateNote = citedDoc && !entry ? "no-snapshot" : citedDoc && entry && entry.date !== citedDoc.publishedAt ? "manifest=" + entry.date : null;
    const dateOk = dateOk0 && (dateNote === null || dateNote === "no-snapshot");

    const snap = citedDoc ? snapshotFor(citedDoc.url) : null;
    const paragraphVerbatim = citedDoc ? (snap === null ? null : norm(snap).includes(norm(paragraphText ?? ""))) : null;

    const paragraphHasValue = expected.value !== null && expected.value !== undefined
      ? paragraphText !== null && valueForms(expected.value).map(norm).some((f) => norm(paragraphText).includes(f))
      : expected.contains
        ? paragraphText !== null && norm(paragraphText).includes(norm(expected.contains))
        : true;

    let verdictMatch = false;
    let unanswerableStrict: boolean | null = null;
    let why = "";
    if (expected.verdict === "unanswerable") {
      // relaxed 口径：与 scripts/evaluate-retrieval-v2.ts:146-148 一致——
      // 只有「返回了材料并且该材料对本条主张的数值口径适用」才算把未核实说成已核实；
      // 术语页这类 applicableForValue=false 的噪声命中不算假确定。
      const noHit = hits.length === 0;
      const topNotApplicable = top ? top.applicability.applicableForValue === false : true;
      verdictMatch = noHit || topNotApplicable;
      // strict 口径：一条材料都不返回才算通过。
      unanswerableStrict = noHit;
      why = noHit
        ? "未返回任何资料（两口径均通过）"
        : topNotApplicable
          ? "返回了材料但口径不适用（relaxed 通过 / strict 不通过）：" + citedDoc?.id
          : "应留空却引用了适用材料 " + citedDoc?.id;
    } else if (expected.verdict === "term") {
      verdictMatch = !!paragraphText && !!expected.contains && norm(paragraphText).includes(norm(expected.contains));
      why = verdictMatch ? "引用段落解释了口径" : "引用段落未解释口径";
    } else if (expected.verdict === "supported") {
      verdictMatch = citedValue !== null && same(citedValue, expected.value);
      why = verdictMatch ? "引用值=" + citedValue : "引用值 " + citedValue + " != 期望 " + expected.value;
    } else {
      const showsTruth = citedValue !== null && same(citedValue, expected.value);
      const claimWrong = claimValue !== null && !same(claimValue, expected.value);
      verdictMatch = showsTruth && claimWrong;
      why = !showsTruth
        ? "引用值 " + citedValue + " 没有呈现真实值 " + expected.value
        : claimWrong ? "引用值呈现真实值，可否定配文" : "配文值与真实值相同，无法构成矛盾";
    }

    return {
      id: c.id, kind: expected.verdict, expectedDoc: expected.documentId ?? "(留空)",
      citedDoc: citedDoc?.id ?? null, docMatch, urlOk, dateOk, dateNote,
      paragraphVerbatim, paragraphHasValue, verdictMatch, unanswerableStrict,
      citedValue, expectedValue: expected.value ?? null, claimValue,
      url: citedDoc?.url ?? null, publishedAt: citedDoc?.publishedAt ?? null,
      paragraphText: paragraphText ? paragraphText.slice(0, 140) : null, why,
    };
  });
}

const libIssues: string[] = [];
function auditLibrary(label: string, docs: readonly SourceDocument[]) {
  for (const doc of docs) {
    if (!doc.url.startsWith("https://www.stats.gov.cn/")) libIssues.push(label + ":host " + doc.id);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(doc.publishedAt)) libIssues.push(label + ":dateFormat " + doc.id);
    const entry = snapByUrl.get(doc.url);
    if (!entry) { libIssues.push(label + ":noSnapshot " + doc.id); continue; }
    if (entry.date !== doc.publishedAt) libIssues.push(label + ":dateMismatch " + doc.id + " lib=" + doc.publishedAt + " page=" + entry.date);
    const snap = snapshotFor(doc.url);
    if (snap === null) { libIssues.push(label + ":noText " + doc.id); continue; }
    if (!norm(snap).includes(norm(doc.excerpt))) libIssues.push(label + ":excerptNotVerbatim " + doc.id);
    for (const m of doc.measures) {
      if (!norm(snap).includes(norm(m.excerpt))) libIssues.push(label + ":measureNotVerbatim " + doc.id + " " + m.basis + " " + (m.period ?? "") + " " + m.value);
    }
  }
}
/**
 * 扩展分支只审计「扩展部分」，不再把冻结基线的同一批问题重复记一遍。
 * 先核对 EXTENDED_SOURCE_LIBRARY 的前 5 条 id 与 SOURCE_LIBRARY 完全一致；一致就用 slice(5)，
 * 不一致（顺序或内容被改动）就退化为按 id 差集过滤，并把所用过滤方式记进输出。
 */
const baseIds = SOURCE_LIBRARY.map((doc) => doc.id);
const extendedHeadIds = EXTENDED_SOURCE_LIBRARY.slice(0, SOURCE_LIBRARY.length).map((doc) => doc.id);
const headMatchesBase = baseIds.length === extendedHeadIds.length && baseIds.every((id, i) => id === extendedHeadIds[i]);
const extendedOnly: readonly SourceDocument[] = headMatchesBase
  ? EXTENDED_SOURCE_LIBRARY.slice(SOURCE_LIBRARY.length)
  : EXTENDED_SOURCE_LIBRARY.filter((doc) => !baseIds.includes(doc.id));
const extendedScope = {
  method: headMatchesBase ? "slice(" + SOURCE_LIBRARY.length + ")" : "id-difference",
  headMatchesBase,
  extendedAuditedIds: extendedOnly.map((doc) => doc.id),
};

auditLibrary("base", SOURCE_LIBRARY);
auditLibrary("extended", extendedOnly);

const v1 = JSON.parse(readFileSync(V1 + "/retrieval-cases.json", "utf8"));
const v2 = JSON.parse(readFileSync(V2 + "/cases-v2.json", "utf8"));

const report: any = {
  generatedBy: "docs/evidence/national-finals-2026/04-rag-acceptance/verify-citations.ts",
  modelCalls: 0, network: false,
  library: {
    baseDocs: SOURCE_LIBRARY.length, baseSha256: sha(SOURCE_LIBRARY),
    extendedDocs: EXTENDED_SOURCE_LIBRARY.length, extendedSha256: sha(EXTENDED_SOURCE_LIBRARY),
    snapshots: manifest.length,
  },
  casesSha: { v1: sha(readFileSync(V1 + "/retrieval-cases.json", "utf8")), v2: sha(readFileSync(V2 + "/cases-v2.json", "utf8")) },
};

for (const [name, cases, library] of [["v1", v1.cases, SOURCE_LIBRARY], ["v2", v2.cases, EXTENDED_SOURCE_LIBRARY]] as const) {
  for (const arm of ["hybrid", "legacy"] as const) {
    const rows = auditArm(cases as any[], library as any, arm);
    const flags: (keyof Row)[] = ["docMatch", "urlOk", "dateOk", "paragraphVerbatim", "paragraphHasValue", "verdictMatch"];
    const counts: Record<string, number> = { cases: rows.length };
    for (const f of flags) counts[f] = rows.filter((r) => r[f] === true).length;
    counts.paragraphVerbatimNull = rows.filter((r) => r.paragraphVerbatim === null).length;
    const failureRows = rows.filter((r) => !r.docMatch || !r.urlOk || !r.dateOk || r.paragraphVerbatim === false || !r.paragraphHasValue || !r.verdictMatch);
    (report.summary ??= {})[name + "." + arm] = {
      cases: rows.length,
      docMatch: counts.docMatch,
      urlOk: counts.urlOk,
      dateOk: counts.dateOk,
      paragraphVerbatim: counts.paragraphVerbatim,
      paragraphVerbatimNull: counts.paragraphVerbatimNull,
      paragraphHasValue: counts.paragraphHasValue,
      verdictMatch: counts.verdictMatch,
      unanswerableStrict: rows.filter((r) => r.unanswerableStrict === true).length,
      unanswerableCases: rows.filter((r) => r.kind === "unanswerable").length,
      failures: failureRows.length,
    };
    (report[name] ??= {})[arm] = {
      ...counts,
      failures: failureRows
        .map((r) => ({ id: r.id, kind: r.kind, expectedDoc: r.expectedDoc, citedDoc: r.citedDoc, docMatch: r.docMatch, paragraphHasValue: r.paragraphHasValue, paragraphVerbatim: r.paragraphVerbatim, verdictMatch: r.verdictMatch, citedValue: r.citedValue, expectedValue: r.expectedValue, claimValue: r.claimValue, why: r.why, paragraphText: r.paragraphText })),
      rows,
    };
  }
}
report.library.extendedScope = extendedScope;
report.libraryIssues = libIssues;
report.libraryIssuesByPrefix = libIssues.reduce<Record<string, number>>((acc, issue) => {
  const prefix = issue.split(":")[0];
  acc[prefix] = (acc[prefix] ?? 0) + 1;
  return acc;
}, {});
console.log(JSON.stringify(report, null, 2));
