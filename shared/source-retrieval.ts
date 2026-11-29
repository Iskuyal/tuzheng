/**
 * 段落级混合检索：在旧的关键词/口径检索之上，把资料摘录切成句子，
 * 用 BM25 关键词分与 TF-IDF 向量余弦共同定位具体段落，再按口径适用性重排。
 * 不修改冻结的 shared/source-audit.ts；返回的 document 仍是资料库原对象。
 */
import {
  evaluateApplicability,
  searchSourceLibrary,
  type SourceHit,
  type SourceQuery,
} from "./source-audit.js";
import { SOURCE_LIBRARY, type SourceDocument, type SourceMeasure } from "./source-library.js";

export interface RetrievalParagraph {
  /** 1 起的段落在资料内的序号。 */
  index: number;
  text: string;
  source: "excerpt" | "measure";
  measure?: Pick<SourceMeasure, "basis" | "value" | "unit" | "period">;
}

export interface ParagraphSelection {
  index: number;
  total: number;
  text: string;
  /** 该段落的 BM25 关键词分（原始值）。 */
  keywordScore: number;
  /** 该段落与查询的 TF-IDF 余弦相似度。 */
  vectorScore: number;
}

/** SourceHit 的运行时扩展：不改变共享类型，只给调用方与界面额外定位信息。 */
export type ParagraphHit = SourceHit & { paragraph?: ParagraphSelection };

function normalizeForMatch(value: string): string {
  return value.replace(/\s+/g, "").toLocaleLowerCase();
}

function splitSentences(text: string): string[] {
  return (text.match(/[^。！？；;]+[。！？；;]?/g) ?? [text])
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

/**
 * 把一份资料拆成可引用的最小段落：先按句子切摘录，再补上摘录里没有的逐行数值。
 * 同一句话既在摘录里又是 measure.excerpt 时只保留一次，避免重复占位。
 */
export function paragraphsOf(document: SourceDocument): RetrievalParagraph[] {
  const paragraphs: RetrievalParagraph[] = [];
  const seen = new Set<string>();
  for (const sentence of splitSentences(document.excerpt)) {
    const key = normalizeForMatch(sentence);
    if (seen.has(key)) continue;
    seen.add(key);
    paragraphs.push({ index: paragraphs.length + 1, text: sentence, source: "excerpt" });
  }
  for (const measure of document.measures) {
    const key = normalizeForMatch(measure.excerpt);
    const metadata = {
      basis: measure.basis,
      value: measure.value,
      unit: measure.unit,
      ...(measure.period === undefined ? {} : { period: measure.period }),
    };
    const existing = paragraphs.find((paragraph) => normalizeForMatch(paragraph.text) === key);
    if (existing) {
      existing.measure = metadata;
      continue;
    }
    seen.add(key);
    paragraphs.push({
      index: paragraphs.length + 1,
      text: measure.excerpt,
      source: "measure",
      measure: metadata,
    });
  }
  return paragraphs;
}

function tokensOf(text: string): string[] {
  const cleaned = text
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[^\p{Script=Han}\p{L}\p{N}]+/gu, " ");
  const tokens: string[] = [];
  for (const match of cleaned.matchAll(/[a-z0-9]+|[\u4e00-\u9fff]+/g)) {
    const run = match[0];
    if (/^[a-z0-9]+$/.test(run)) {
      tokens.push(run);
      continue;
    }
    if (run.length === 1) {
      tokens.push(run);
      continue;
    }
    for (let index = 0; index < run.length - 1; index += 1) {
      tokens.push(run.slice(index, index + 2));
    }
  }
  return tokens;
}

function termFrequency(tokens: readonly string[]): Map<string, number> {
  const frequencies = new Map<string, number>();
  for (const token of tokens) frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
  return frequencies;
}

interface ScoredParagraph {
  document: SourceDocument;
  paragraph: RetrievalParagraph;
  keywordScore: number;
  vectorScore: number;
  relevance: number;
  /** 1 表示段落月份与查询月份完全一致；用于在关键词分数接近时优先选中正确月份。 */
  periodScore: number;
}

/**
 * 实际排序。候选集合沿用旧检索（避免把不相关材料放进来），
 * 但每个候选的资料内段落由关键词 + 向量混合分重新选择，资料之间再按口径适用性重排。
 */
export function searchSourceLibraryHybrid(
  query: SourceQuery,
  library: readonly SourceDocument[] = SOURCE_LIBRARY,
  limit = 5,
): ParagraphHit[] {
  const metricCandidates = query.metric
    ? library.filter((document) => {
        const metric = normalizeForMatch(query.metric ?? "");
        return [document.basis.metric, ...document.aliases]
          .some((candidate) => normalizeForMatch(candidate) === metric);
      })
    : library;
  if (metricCandidates.length === 0) return [];

  const legacy = searchSourceLibrary(query, metricCandidates, metricCandidates.length);
  if (legacy.length === 0) return [];

  const paragraphsByDoc = new Map<string, RetrievalParagraph[]>();
  for (const hit of legacy) {
    paragraphsByDoc.set(hit.document.id, paragraphsOf(hit.document));
  }

  const allParagraphs = legacy.flatMap((hit) =>
    (paragraphsByDoc.get(hit.document.id) ?? []).map((paragraph) => ({
      document: hit.document,
      paragraph,
      searchText: [
        paragraph.text,
        hit.document.title,
        hit.document.basis.metric,
        ...hit.document.aliases,
      ].join(" "),
    })),
  );

  const queryText = [query.metric ?? "", query.scope ?? "", ...query.terms].filter(Boolean).join(" ");
  const queryTokens = tokensOf(queryText);
  const documentTokens = allParagraphs.map((entry) => tokensOf(entry.searchText));
  const documentFrequencies = new Map<string, number>();
  for (const tokens of documentTokens) {
    for (const token of new Set(tokens)) {
      documentFrequencies.set(token, (documentFrequencies.get(token) ?? 0) + 1);
    }
  }
  const total = documentTokens.length;
  const averageLength = total === 0 ? 1 : documentTokens.reduce((sum, tokens) => sum + tokens.length, 0) / total;
  const k1 = 1.2;
  const b = 0.75;

  const inverseDocumentFrequency = (token: string): number =>
    Math.log((total + 1) / ((documentFrequencies.get(token) ?? 0) + 1)) + 1;

  const queryFrequency = termFrequency(queryTokens);
  const queryVector = new Map<string, number>();
  for (const [token, frequency] of queryFrequency) {
    queryVector.set(token, frequency * inverseDocumentFrequency(token));
  }
  const queryNorm = Math.sqrt([...queryVector.values()].reduce((sum, value) => sum + value * value, 0));

  const scored: ScoredParagraph[] = allParagraphs.map((entry, index) => {
    const tokens = documentTokens[index] ?? [];
    const frequencies = termFrequency(tokens);
    let keywordScore = 0;
    for (const [token, frequency] of frequencies) {
      const qFreq = queryFrequency.get(token);
      if (!qFreq) continue;
      const denominator = frequency + k1 * (1 - b + (b * tokens.length) / averageLength);
      keywordScore += qFreq * inverseDocumentFrequency(token) * ((frequency * (k1 + 1)) / denominator);
    }

    let docNormSquared = 0;
    let dot = 0;
    for (const [token, frequency] of frequencies) {
      const weight = frequency * inverseDocumentFrequency(token);
      docNormSquared += weight * weight;
      const queryWeight = queryVector.get(token);
      if (queryWeight !== undefined) dot += weight * queryWeight;
    }
    const documentNorm = Math.sqrt(docNormSquared);
    const vectorScore = queryNorm === 0 || documentNorm === 0 ? 0 : dot / (queryNorm * documentNorm);

    return {
      document: entry.document,
      paragraph: entry.paragraph,
      keywordScore,
      vectorScore,
      relevance: 0,
      periodScore: query.period
        && (entry.paragraph.measure?.period ?? entry.document.basis.period) === query.period
        ? 1
        : 0,
    };
  });

  const maxKeyword = Math.max(0, ...scored.map((entry) => entry.keywordScore));
  for (const entry of scored) {
    const normalizedKeyword = maxKeyword === 0 ? 0 : entry.keywordScore / maxKeyword;
    entry.relevance = Number((0.65 * normalizedKeyword + 0.35 * entry.vectorScore).toFixed(4));
  }

  const bestByDocument = new Map<string, ScoredParagraph>();
  for (const entry of scored) {
    const current = bestByDocument.get(entry.document.id);
    const entryScore = entry.relevance + entry.periodScore * 0.5;
    const currentScore = current ? current.relevance + current.periodScore * 0.5 : Number.NEGATIVE_INFINITY;
    if (
      !current
      || entryScore > currentScore
      || (entryScore === currentScore && entry.keywordScore > current.keywordScore)
    ) {
      bestByDocument.set(entry.document.id, entry);
    }
  }

  const results: ParagraphHit[] = legacy.map((hit) => {
    const best = bestByDocument.get(hit.document.id);
    const paragraph = best?.paragraph;
    const applicable = hit.applicability.applicableForValue
      ? 2
      : hit.applicability.applicableForTerm
        ? 1
        : 0;
    const supersededBy = library.find((document) => document.revision?.supersedes === hit.document.id);
    const revisionBoost = (hit.document.revision ? 0.75 : 0) - (supersededBy ? 1.5 : 0);
    const rank = (best?.relevance ?? 0) * 3 + (best?.periodScore ?? 0) * 2 + applicable + hit.score * 0.05 + revisionBoost;
    const reasons = [...hit.matchReasons];
    if (supersededBy) reasons.push(`该发布已被 ${supersededBy.id} 修订替代，排序时降权`);
    if (paragraph) {
      const totalParagraphs = paragraphsByDoc.get(hit.document.id)?.length || 1;
      const label = paragraph.source === "measure" && paragraph.measure?.period
        ? `逐月数值段落（${paragraph.measure.period}）`
        : "摘录段落";
      reasons.push(
        `段落 ${paragraph.index}/${totalParagraphs}（${label}）：「${paragraph.text}」`,
      );
      reasons.push(
        `混合检索：关键词 ${(best?.keywordScore ?? 0).toFixed(2)}／语义 ${(best?.vectorScore ?? 0).toFixed(2)}`,
      );
    }
    return {
      document: hit.document,
      score: Number(rank.toFixed(2)),
      matchReasons: reasons,
      applicability: hit.applicability,
      ...(paragraph
        ? {
            paragraph: {
              index: paragraph.index,
              total: paragraphsByDoc.get(hit.document.id)?.length || 1,
              text: paragraph.text,
              keywordScore: Number((best?.keywordScore ?? 0).toFixed(4)),
              vectorScore: Number((best?.vectorScore ?? 0).toFixed(4)),
            },
          }
        : {}),
    };
  });

  return results
    .sort((left, right) => right.score - left.score || left.document.id.localeCompare(right.document.id))
    .slice(0, limit);
}

/**
 * 审计路径的混合检索入口：段落级混合检索 + 按旧检索口径补齐术语解释页。
 *
 * 旧检索（searchSourceLibrary）只要术语页与查询相关就给它加分，因而它总会进 hits；
 * 混合检索的候选是指标「精确相等」的资料，而术语页的指标写的是「统计术语：同比与环比」，
 * 永远不可能与「全国居民消费价格」这类数据发布指标精确相等。默认切到混合检索后命中会少这一条，
 * auditClaimsAgainstSources 从 hits 派生的 excludedSources 也就少一条排除原因——而「环比」这类比较方式
 * 恰恰只能靠术语页解释。这里按旧口径把术语页补回，使两条路径对 excludedSources 的语义保持一致。
 *
 * 相关性判定刻意复用冻结实现，不另写一套规则：直接用同一个 query 跑全库 searchSourceLibrary，
 * 它只在 relatedToQuery 成立时才给术语页加分，因此「结果里出现 kind === "term-explanation"」就等于旧检索判定的「相关」。
 * 由此得到三条约束：
 * 1. 术语页只在旧检索本就会命中时才补，不让无关指标把它拉进来；
 * 2. 数值依据一个都不少，术语页一律追加在它们之后，不改动它们之间的排序；
 * 3. 名额上限仍是 limit，数值依据优先占位，术语页只用剩余名额。
 * 术语页的 applicableForValue 恒为 false（见 evaluateApplicability），所以它不会被当成数值依据，只用于解释比较方式。
 */
export function searchSourceLibraryForAudit(
  query: SourceQuery,
  library: readonly SourceDocument[] = SOURCE_LIBRARY,
  limit = 5,
): ParagraphHit[] {
  const valueHits = searchSourceLibraryHybrid(query, library, limit);
  // 一条数值依据都没有时不补术语页：本次确实没有可用来源，不能凭术语页凑出「有来源」。
  if (valueHits.length === 0) return valueHits;
  if (valueHits.some((hit) => hit.document.kind === "term-explanation")) return valueHits;
  const termHits = searchSourceLibrary(query, library, library.length).filter(
    (hit) => hit.document.kind === "term-explanation",
  );
  if (termHits.length === 0) return valueHits;
  const room = Math.max(0, limit - valueHits.length);
  return room === 0 ? valueHits : [...valueHits, ...termHits.slice(0, room)];
}

/** 给界面/分享文案用：只读取运行时附加段落，不依赖共享类型扩展。 */
export function paragraphOf(hit: SourceHit): ParagraphSelection | null {
  return (hit as ParagraphHit).paragraph ?? null;
}

/**
 * 查询是否应走混合检索：默认走段落级混合检索，只有显式设置 SOURCE_RETRIEVAL=legacy 才回退到旧排序。
 * 其余取值（含未设置、拼写错误）一律按 hybrid 处理，避免一个写错的环境变量把默认行为悄悄退回旧路径。
 */
export function sourceRetrievalMode(): "legacy" | "hybrid" {
  return process.env.SOURCE_RETRIEVAL === "legacy" ? "legacy" : "hybrid";
}

export { evaluateApplicability };
