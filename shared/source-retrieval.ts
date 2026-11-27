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

  const allParagraphs = legacy.flatMap((hit) =>
    paragraphsOf(hit.document).map((paragraph) => ({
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
      if (!queryFrequency.has(token)) continue;
      const denominator = frequency + k1 * (1 - b + (b * tokens.length) / averageLength);
      keywordScore += inverseDocumentFrequency(token) * ((frequency * (k1 + 1)) / denominator);
    }

    const documentVector = new Map<string, number>();
    for (const [token, frequency] of frequencies) {
      if (!queryVector.has(token)) continue;
      documentVector.set(token, frequency * inverseDocumentFrequency(token));
    }
    const documentNorm = Math.sqrt([...documentVector.values()].reduce((sum, value) => sum + value * value, 0));
    let dot = 0;
    for (const [token, value] of documentVector) dot += value * (queryVector.get(token) ?? 0);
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
      const label = paragraph.source === "measure" && paragraph.measure?.period
        ? `逐月数值段落（${paragraph.measure.period}）`
        : "摘录段落";
      reasons.push(
        `段落 ${paragraph.index}/${paragraphsOf(hit.document).length || 1}（${label}）：「${paragraph.text}」`,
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
              total: paragraphsOf(hit.document).length || 1,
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

/** 给界面/分享文案用：只读取运行时附加段落，不依赖共享类型扩展。 */
export function paragraphOf(hit: SourceHit): ParagraphSelection | null {
  return (hit as ParagraphHit).paragraph ?? null;
}

/** 查询是否应走混合检索；默认保持旧路径，显式设置 SOURCE_RETRIEVAL=hybrid 才切换。 */
export function sourceRetrievalMode(): "legacy" | "hybrid" {
  return process.env.SOURCE_RETRIEVAL === "hybrid" ? "hybrid" : "legacy";
}

export { evaluateApplicability };
