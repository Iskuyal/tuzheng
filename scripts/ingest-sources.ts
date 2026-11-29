/**
 * 结构化公报入库的防幻觉流水线（国赛 W1-B）。
 *
 * 背景：模型从一份公报正文里抽结构化字段一定会出错——改写原句、把别处的数字安到这句上、
 * 编一个不存在的网址或日期。这里的做法不是「让模型更小心」，而是让**程序逐字复算**：
 * 模型只负责提出候选，能不能入库由三道护栏决定。
 *
 * 护栏 1｜原文子串强制：`excerpt` 与每条 `measure.excerpt` 去空白后必须是正文的逐字子串。
 * 护栏 2｜数值锚定强制：每条 `measure.value` 的绝对值必须真的出现在它自己的 `measure.excerpt` 里。
 * 护栏 3｜来源安全校验：`url` 必须 https、`publishedAt` 必须 `YYYY-MM-DD`、批次内 id 不得重复，
 *          通过后由 `sourceFingerprint` 写入指纹。
 *
 * 模型调用为 0：抽取步骤走可插拔适配器接口 `ArticleExtractionAdapter`，
 * 离线验证用 `createFixtureAdapter` 喂结构化样例输入。
 */
import { pathToFileURL } from "node:url";
import {
  fnv1a64,
  sourceFingerprint,
  verifySourceLibrary,
  type SourceDocument,
} from "../shared/source-library.js";
import {
  EXTENDED_ARTICLE_FIXTURES,
  EXTENDED_ONLY_DOCUMENTS,
  EXTENDED_SOURCE_LIBRARY,
} from "../shared/source-library-extended.js";

/** 待入库的候选：没有指纹，指纹由护栏 3 计算。 */
export type CandidateDocument = Omit<SourceDocument, "fingerprint">;

export type GuardName = "verbatim" | "value-anchor" | "source-safety";

export const GUARD_LABELS: Record<GuardName, string> = {
  verbatim: "护栏 1 原文子串强制",
  "value-anchor": "护栏 2 数值锚定强制",
  "source-safety": "护栏 3 来源安全校验",
};

/** 一条拦截记录：哪个护栏、哪个字段、为什么。 */
export interface GuardFinding {
  guard: GuardName;
  field: string;
  reason: string;
}

export interface IngestVerdict {
  ok: boolean;
  documentId: string;
  findings: GuardFinding[];
  /** 这次实际复算了多少处，用于报告里的分母。 */
  checked: { excerpts: number; measures: number };
  /** 通过后带指纹的标准资料；被拦截时为 null。 */
  document: SourceDocument | null;
}

/** 去掉全部空白并统一小写：逐字子串比较前先做这一步，避免换行与全半角空白造成假失败。 */
export function normalizeVerbatim(value: string): string {
  return value.replace(/\s+/g, "").toLocaleLowerCase();
}

/** 文本里的数值（按绝对值比较，`0.8` 与 `0.80` 视为同一个）。 */
function numbersIn(value: string): number[] {
  return (value.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

function sameNumber(left: number, right: number): boolean {
  return Math.abs(left - right) < 1e-9;
}

/**
 * 三道护栏的逐条判定。`duplicateIds` 由批次层传入（单条校验时为空集）。
 */
export function verifyIngestedCandidate(
  rawArticleText: string,
  candidate: CandidateDocument,
  options: { duplicateIds?: ReadonlySet<string> } = {},
): IngestVerdict {
  const findings: GuardFinding[] = [];
  const normalizedRaw = normalizeVerbatim(rawArticleText ?? "");
  let excerpts = 0;
  let measures = 0;

  // —— 护栏 1：原文子串强制 ——
  excerpts += 1;
  const excerpt = candidate.excerpt?.trim() ?? "";
  if (!excerpt) {
    findings.push({ guard: "verbatim", field: "excerpt", reason: "摘录为空，无法与正文逐字核对。" });
  } else if (!normalizedRaw.includes(normalizeVerbatim(excerpt))) {
    findings.push({
      guard: "verbatim",
      field: "excerpt",
      reason: "摘录不是正文的逐字子串（模型可能改写了原句或脑补了内容）。",
    });
  }
  for (const [index, measure] of candidate.measures.entries()) {
    excerpts += 1;
    const text = measure.excerpt?.trim() ?? "";
    const field = `measures[${index}].excerpt`;
    if (!text) {
      findings.push({ guard: "verbatim", field, reason: "数值摘录为空，无法与正文逐字核对。" });
    } else if (!normalizedRaw.includes(normalizeVerbatim(text))) {
      findings.push({
        guard: "verbatim",
        field,
        reason: "数值摘录不是正文的逐字子串（模型可能改写了原句或脑补了内容）。",
      });
    }
  }

  // —— 护栏 2：数值锚定强制 ——
  for (const [index, measure] of candidate.measures.entries()) {
    measures += 1;
    const field = `measures[${index}].value`;
    if (!Number.isFinite(measure.value)) {
      findings.push({ guard: "value-anchor", field, reason: `数值 ${String(measure.value)} 不是有限数。` });
      continue;
    }
    // 方向（上涨／下降）由摘录文字承担，这里只锚定量级：绝对值必须真的出现在同一条摘录里。
    const anchored = numbersIn(measure.excerpt ?? "").some((value) => sameNumber(value, Math.abs(measure.value)));
    if (!anchored) {
      findings.push({
        guard: "value-anchor",
        field,
        reason: `数值 ${measure.value} 没有出现在它自己的摘录里（张冠李戴或幻觉数字）。`,
      });
    }
    if (!measure.unit?.trim()) {
      findings.push({ guard: "value-anchor", field: `measures[${index}].unit`, reason: "数值缺少单位。" });
    }
  }

  // —— 护栏 3：来源安全校验 ——
  const url = candidate.url?.trim() ?? "";
  if (!/^https:\/\//.test(url)) {
    findings.push({ guard: "source-safety", field: "url", reason: "链接不是 https:// 开头。" });
  }
  const publishedAt = candidate.publishedAt?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publishedAt)) {
    findings.push({ guard: "source-safety", field: "publishedAt", reason: "发布日期不是 YYYY-MM-DD。" });
  }
  if (!candidate.id?.trim()) {
    findings.push({ guard: "source-safety", field: "id", reason: "资料 ID 为空。" });
  } else if (options.duplicateIds?.has(candidate.id)) {
    findings.push({ guard: "source-safety", field: "id", reason: `资料 ID ${candidate.id} 在本批次内重复。` });
  }
  if (candidate.kind === "data-release" && candidate.measures.length === 0) {
    findings.push({ guard: "source-safety", field: "measures", reason: "数据发布没有任何数值摘录。" });
  }
  if (candidate.revision && !candidate.revision.statement?.trim()) {
    findings.push({ guard: "source-safety", field: "revision.statement", reason: "修订声明为空。" });
  }

  const ok = findings.length === 0;
  return {
    ok,
    documentId: candidate.id ?? "",
    findings,
    checked: { excerpts, measures },
    document: ok ? { ...candidate, fingerprint: sourceFingerprint(candidate) } : null,
  };
}

/** 一篇文章的原始输入：`rawText` 必须是上游拿到（或本地重建）的正文，不是模型的复述。 */
export interface SourceArticleInput {
  articleId: string;
  rawText: string;
}

/**
 * 模型抽取步骤的插拔点：真实环境由模型实现，离线验证由 fixture 适配器实现。
 * 适配器只产出候选，能不能入库一律由 `verifyIngestedCandidate` 决定。
 */
export interface ArticleExtractionAdapter {
  readonly name: string;
  extract(article: SourceArticleInput): Promise<CandidateDocument[]>;
}

/** 离线结构化样例适配器：直接喂已经准备好的候选，不经过任何模型。 */
export function createFixtureAdapter(
  candidatesByArticle: Readonly<Record<string, readonly CandidateDocument[]>>,
): ArticleExtractionAdapter {
  return {
    name: "fixture",
    async extract(article) {
      return [...(candidatesByArticle[article.articleId] ?? [])];
    },
  };
}

export interface RejectedIngest {
  articleId: string;
  documentId: string;
  findings: GuardFinding[];
}

export interface IngestBatchResult {
  adapter: string;
  accepted: SourceDocument[];
  rejected: RejectedIngest[];
  verdicts: Array<IngestVerdict & { articleId: string }>;
  stats: {
    articles: number;
    candidates: number;
    accepted: number;
    rejected: number;
    findingsByGuard: Record<GuardName, number>;
  };
}

/** 批量入库：逐篇抽取 → 逐条过护栏 → 汇总拦截原因统计。被拦截的条目一律不进入结果。 */
export async function ingestDocuments(options: {
  adapter: ArticleExtractionAdapter;
  articles: readonly SourceArticleInput[];
}): Promise<IngestBatchResult> {
  const accepted: SourceDocument[] = [];
  const rejected: RejectedIngest[] = [];
  const verdicts: Array<IngestVerdict & { articleId: string }> = [];
  const findingsByGuard: Record<GuardName, number> = { verbatim: 0, "value-anchor": 0, "source-safety": 0 };
  const seenIds = new Set<string>();
  let candidates = 0;

  for (const article of options.articles) {
    const extracted = await options.adapter.extract(article);
    // 同批次内重复 ID 的判定要看「本篇之前已经收下的」，所以逐个累加。
    for (const candidate of extracted) {
      candidates += 1;
      const verdict = verifyIngestedCandidate(article.rawText, candidate, { duplicateIds: seenIds });
      verdicts.push({ ...verdict, articleId: article.articleId });
      if (verdict.ok && verdict.document) {
        seenIds.add(verdict.document.id);
        accepted.push(verdict.document);
        continue;
      }
      for (const finding of verdict.findings) findingsByGuard[finding.guard] += 1;
      rejected.push({ articleId: article.articleId, documentId: verdict.documentId, findings: verdict.findings });
    }
  }

  return {
    adapter: options.adapter.name,
    accepted,
    rejected,
    verdicts,
    stats: {
      articles: options.articles.length,
      candidates,
      accepted: accepted.length,
      rejected: rejected.length,
      findingsByGuard,
    },
  };
}

/** 扩展库的离线入库批次输入：正文用本地重建的 `EXTENDED_ARTICLE_FIXTURES`。 */
export function extendedLibraryArticles(): SourceArticleInput[] {
  return EXTENDED_SOURCE_LIBRARY.map((document) => ({
    articleId: document.id,
    rawText: EXTENDED_ARTICLE_FIXTURES[document.id] ?? "",
  }));
}

export interface NegativeProbe {
  name: string;
  sourceId: string;
  expectation: GuardName;
  verdict: IngestVerdict;
}

/** 从真实（本地重建）正文出发构造篡改候选，证明护栏真的会拦：库里 0 错误不等于护栏没工作。 */
export function negativeProbes(): NegativeProbe[] {
  const probes: NegativeProbe[] = [];
  const pick = (id: string): SourceDocument => {
    const document = EXTENDED_SOURCE_LIBRARY.find((entry) => entry.id === id);
    if (!document) throw new Error(`负例必须指向库内资料：${id}`);
    return document;
  };
  const rawOf = (id: string): string => EXTENDED_ARTICLE_FIXTURES[id] ?? "";
  const restate = ({ fingerprint: _fingerprint, ...rest }: SourceDocument): CandidateDocument => ({ ...rest });

  // 1) 模型改写原句：把「上涨」换成「走高」，语义没变但已不是逐字摘录。
  const cpi = pick("stats-cpi-2025-12");
  const rewritten = restate(cpi);
  rewritten.excerpt = cpi.excerpt.replace("同比上涨", "同比走高");
  probes.push({
    name: "改写摘录原句",
    sourceId: cpi.id,
    expectation: "verbatim",
    verdict: verifyIngestedCandidate(rawOf(cpi.id), rewritten),
  });

  // 2) 幻觉数字：摘录仍是原文（护栏 1 通过），但把同比数值改成 0.9% —— 只在护栏 2 上暴露。
  const hallucinated = restate(cpi);
  hallucinated.measures = [{ ...cpi.measures[0], value: 0.9 }, cpi.measures[1]];
  probes.push({
    name: "幻觉数值",
    sourceId: cpi.id,
    expectation: "value-anchor",
    verdict: verifyIngestedCandidate(rawOf(cpi.id), hallucinated),
  });

  // 3) 张冠李戴：摘录还是原文那句，但把环比 0.2 安到同比那一行。
  const mismatched = restate(cpi);
  mismatched.measures = [
    { ...cpi.measures[0], value: 0.2 },
    cpi.measures[1],
  ];
  probes.push({
    name: "数值与摘录错配",
    sourceId: cpi.id,
    expectation: "value-anchor",
    verdict: verifyIngestedCandidate(rawOf(cpi.id), mismatched),
  });

  // 4) 把别份资料的句子当成这篇的摘录。
  const another = pick("stats-ppi-2026-08");
  const transplanted = restate(cpi);
  transplanted.measures = [{ ...cpi.measures[0], excerpt: another.measures[0].excerpt }];
  probes.push({
    name: "跨资料搬句子",
    sourceId: cpi.id,
    expectation: "verbatim",
    verdict: verifyIngestedCandidate(rawOf(cpi.id), transplanted),
  });

  // 5) 非 https 链接。
  const insecure = restate(cpi);
  insecure.url = "http://fixture.tuzheng.test/stats/cpi/2025-12.html";
  probes.push({
    name: "非 https 链接",
    sourceId: cpi.id,
    expectation: "source-safety",
    verdict: verifyIngestedCandidate(rawOf(cpi.id), insecure),
  });

  // 6) 日期格式不合规。
  const badDate = restate(cpi);
  badDate.publishedAt = "2026/01/09";
  probes.push({
    name: "日期格式不合规",
    sourceId: cpi.id,
    expectation: "source-safety",
    verdict: verifyIngestedCandidate(rawOf(cpi.id), badDate),
  });

  // 7) 同批次重复 ID。
  probes.push({
    name: "批次内 ID 重复",
    sourceId: cpi.id,
    expectation: "source-safety",
    verdict: verifyIngestedCandidate(rawOf(cpi.id), restate(cpi), { duplicateIds: new Set([cpi.id]) }),
  });

  return probes;
}

export interface IngestGuardReport {
  schema: "tuzheng.ingest-guard.v1";
  generatedBy: "scripts/ingest-sources.ts";
  modelCalls: 0;
  execution: string;
  guards: Array<{ id: GuardName; label: string; rule: string }>;
  library: { documents: number; baseDocuments: number; extendedOnlyDocuments: number; problems: string[] };
  ingest: IngestBatchResult["stats"] & { adapter: string };
  rejected: RejectedIngest[];
  negativeProbes: {
    total: number;
    blocked: number;
    failed: string[];
    samples: Array<{ name: string; sourceId: string; expectedGuard: GuardName; blocked: boolean; findings: GuardFinding[] }>;
  };
  fingerprintDigest: string;
}

/** 组装报告。所有字段都由本次运行实际算出，不写时间戳，重复运行结果一致。 */
export async function buildIngestGuardReport(): Promise<IngestGuardReport> {
  const articles = extendedLibraryArticles();
  const candidatesByArticle = Object.fromEntries(
    EXTENDED_SOURCE_LIBRARY.map((document) => {
      const { fingerprint: _fingerprint, ...candidate } = document;
      return [document.id, [candidate]];
    }),
  );
  const batch = await ingestDocuments({ adapter: createFixtureAdapter(candidatesByArticle), articles });
  const probes = negativeProbes();
  const failed = probes
    .filter((probe) => probe.verdict.ok || !probe.verdict.findings.some((finding) => finding.guard === probe.expectation))
    .map((probe) => probe.name);

  const fingerprints = EXTENDED_SOURCE_LIBRARY.map((document) => `${document.id}:${document.fingerprint}`).join("\n");

  return {
    schema: "tuzheng.ingest-guard.v1",
    generatedBy: "scripts/ingest-sources.ts",
    modelCalls: 0,
    execution: "offline: rebuilt local article text + structured candidate samples; no network, no model",
    guards: [
      { id: "verbatim", label: GUARD_LABELS.verbatim, rule: "excerpt 与每条 measure.excerpt 去空白后必须是正文的逐字子串" },
      { id: "value-anchor", label: GUARD_LABELS["value-anchor"], rule: "measure.value 的绝对值必须出现在它自己的 measure.excerpt 里" },
      { id: "source-safety", label: GUARD_LABELS["source-safety"], rule: "url 为 https、publishedAt 为 YYYY-MM-DD、批次内 id 唯一，通过后写入指纹" },
    ],
    library: {
      documents: EXTENDED_SOURCE_LIBRARY.length,
      baseDocuments: EXTENDED_SOURCE_LIBRARY.length - EXTENDED_ONLY_DOCUMENTS.length,
      extendedOnlyDocuments: EXTENDED_ONLY_DOCUMENTS.length,
      problems: verifySourceLibrary(EXTENDED_SOURCE_LIBRARY),
    },
    ingest: { ...batch.stats, adapter: batch.adapter },
    rejected: batch.rejected,
    negativeProbes: {
      total: probes.length,
      blocked: probes.length - failed.length,
      failed,
      samples: probes.map((probe) => ({
        name: probe.name,
        sourceId: probe.sourceId,
        expectedGuard: probe.expectation,
        blocked: !probe.verdict.ok,
        findings: probe.verdict.findings,
      })),
    },
    fingerprintDigest: fnv1a64(fingerprints),
  };
}

// 只为了在报告里把「基础 5 条」与「扩展条目」分开数，避免再从库对象反推。

/** CLI：`tsx scripts/ingest-sources.ts --verify-extended`。被 import 时不执行。 */
async function main(argv: readonly string[]): Promise<void> {
  const wantsExtended = argv.includes("--verify-extended");
  const wantsJson = argv.includes("--json");
  if (!wantsExtended) {
    process.stdout.write(
      "用法：npx tsx scripts/ingest-sources.ts --verify-extended [--json]\n"
      + "校验扩展资料库的入库护栏（0 次模型调用、0 次网络请求），并自检负例是否被拦截。\n",
    );
    return;
  }

  const report = await buildIngestGuardReport();
  if (wantsJson) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  const lines = [
    "入库防幻觉护栏校验（离线，模型调用 0 次）",
    `扩展资料库：${report.library.documents} 条（基础 ${report.library.baseDocuments} + 构造 ${report.library.extendedOnlyDocuments}）`,
    `库内结构问题：${report.library.problems.length} 处${report.library.problems.length > 0 ? ` → ${report.library.problems.join("；")}` : ""}`,
    `入库：候选 ${report.ingest.candidates} 条 → 通过 ${report.ingest.accepted} 条，拦截 ${report.ingest.rejected} 条`,
    `拦截计数：护栏 1 ${report.ingest.findingsByGuard.verbatim} 次｜护栏 2 ${report.ingest.findingsByGuard["value-anchor"]} 次｜护栏 3 ${report.ingest.findingsByGuard["source-safety"]} 次`,
    `负例自检：${report.negativeProbes.total} 例，拦截 ${report.negativeProbes.blocked} 例，漏拦 ${report.negativeProbes.failed.length} 例${report.negativeProbes.failed.length > 0 ? ` → ${report.negativeProbes.failed.join("、")}` : ""}`,
    `指纹摘要：${report.fingerprintDigest}`,
  ];
  process.stdout.write(`${lines.join("\n")}\n`);

  const clean = report.library.problems.length === 0
    && report.ingest.rejected === 0
    && report.ingest.accepted === report.ingest.candidates
    && report.negativeProbes.failed.length === 0;
  if (!clean) process.exitCode = 1;
}

const invokedDirectly = process.argv[1] ? import.meta.url === pathToFileURL(process.argv[1]).href : false;
if (invokedDirectly) await main(process.argv.slice(2));
