/**
 * 免 Key 37 份统计局语料 RAG 2.0 互动检索台前端工具与类型。
 *
 * 只读对接服务端 GET /api/source-audit/search（免额度、0 次模型调用）：
 * 负责预设样例定义、查询 URL 构造与混合/旧版消融对照统计。
 */
import type { ComparisonBasis, SourceDocument } from "../shared/source-library.js";
import type { SourceApplicability, SourceQuery } from "../shared/source-audit.js";
import type { ParagraphSelection } from "../shared/source-retrieval.js";

export type CorpusLibraryMode = "extended" | "baseline";

export interface CorpusExplorerHit {
  id: string;
  title: string;
  publisher: string;
  publishedAt: string;
  url: string;
  kind: SourceDocument["kind"];
  basis: {
    metric: string;
    period: string | null;
    scope: string | null;
  };
  score: number;
  matchReasons: string[];
  applicability: SourceApplicability;
  paragraph: ParagraphSelection | null;
  revision: {
    supersedes: string;
    revisedAt: string;
    statement: string;
  } | null;
}

export interface CorpusExplorerPayload {
  query: SourceQuery;
  libraryMode: CorpusLibraryMode;
  librarySize: number;
  retrievalMode: "legacy" | "hybrid";
  durationMs: number;
  compare: boolean;
  hits: CorpusExplorerHit[];
  legacy: CorpusExplorerHit[] | null;
}

export interface CorpusSearchParams {
  metric: string;
  period: string;
  scope: string;
  terms: string;
  limit: number;
  library: CorpusLibraryMode;
  compare: boolean;
}

export interface CorpusPreset {
  id: string;
  label: string;
  description: string;
  metric: string;
  period: string;
  scope: string;
  terms: string;
}

export const CORPUS_PRESETS: readonly CorpusPreset[] = [
  {
    id: "cpi-2026-07",
    label: "2026 年 7 月 CPI 同比",
    description: "命中扩展库 2026 年 7 月居民消费价格发布与段落打分",
    metric: "全国居民消费价格",
    period: "2026-07",
    scope: "全国",
    terms: "同比",
  },
  {
    id: "retail-2026-08",
    label: "2026 年 8 月社零修订",
    description: "触发跨期修订声明检索与版本复查链",
    metric: "社会消费品零售总额",
    period: "2026-08",
    scope: "全国",
    terms: "修订",
  },
  {
    id: "gdp-2026-h1",
    label: "2026 年上半年 GDP",
    description: "检索扩展库季度 GDP 资料与同比增长段落",
    metric: "国内生产总值",
    period: "",
    scope: "全国",
    terms: "GDP,同比增长",
  },
  {
    id: "cpi-2025-12",
    label: "2025 年 12 月 CPI 环比",
    description: "检索基线核心 CPI 发布与环比 0.2% 段落",
    metric: "全国居民消费价格",
    period: "2025-12",
    scope: "全国",
    terms: "环比",
  },
];

export const BASIS_TEXT: Record<ComparisonBasis, string> = {
  "year-on-year": "同比",
  "month-on-month": "环比",
};

/** 拼接 GET /api/source-audit/search 查询串，仅附带非空项。 */
export function buildCorpusSearchUrl(params: CorpusSearchParams): string {
  const query = new URLSearchParams();
  if (params.metric.trim()) query.set("metric", params.metric.trim());
  if (params.period.trim()) query.set("period", params.period.trim());
  if (params.scope.trim()) query.set("scope", params.scope.trim());
  if (params.terms.trim()) query.set("terms", params.terms.trim());
  query.set("limit", String(Math.min(10, Math.max(1, Math.round(params.limit || 5)))));
  query.set("library", params.library);
  query.set("compare", params.compare ? "true" : "false");
  return `/api/source-audit/search?${query.toString()}`;
}

export interface CompareDiffSummary {
  hybridCount: number;
  legacyCount: number;
  paragraphLocatedCount: number;
  topBm25Score: number | null;
  topVectorScore: number | null;
  hybridOnlyIds: string[];
  legacyOnlyIds: string[];
  orderChanged: boolean;
  headline: string;
}

/** 计算混合检索（BM25 + TF-IDF）与旧版检索（legacy）的消融差异摘要。 */
export function summarizeCompareDiff(payload: CorpusExplorerPayload): CompareDiffSummary {
  const hybridIds = payload.hits.map((hit) => hit.id);
  const legacyList = payload.legacy ?? [];
  const legacyIds = legacyList.map((hit) => hit.id);
  const hybridSet = new Set(hybridIds);
  const legacySet = new Set(legacyIds);

  const hybridOnlyIds = hybridIds.filter((id) => !legacySet.has(id));
  const legacyOnlyIds = legacyIds.filter((id) => !hybridSet.has(id));
  const orderChanged = payload.compare && (
    hybridIds.length !== legacyIds.length || hybridIds.some((id, idx) => id !== legacyIds[idx])
  );
  const paragraphLocatedCount = payload.hits.filter((hit) => hit.paragraph !== null).length;
  const topParagraph = payload.hits[0]?.paragraph ?? null;

  let headline = `混合检索命中 ${hybridIds.length} 条，其中 ${paragraphLocatedCount} 条给出具体段落与双路分数。`;
  if (payload.compare) {
    if (hybridOnlyIds.length > 0 || legacyOnlyIds.length > 0) {
      headline = `同一批 ${payload.librarySize} 份官方材料下，混合检索与旧版命中集合不同（仅混合多命中 ${hybridOnlyIds.length} 条、旧版排前 ${legacyOnlyIds.length} 条），且混合检索精确落到句子段落。`;
    } else if (orderChanged) {
      headline = `同一批命中下，混合检索按段落 BM25 + TF-IDF 重排后顺序发生变化，且每条都附带精确句段证据。`;
    } else {
      headline = `当前查询下两版 Top-${hybridIds.length} 顺序一致，但混合检索额外提供了精确句段、BM25 与 TF-IDF 双路打分。`;
    }
  }

  return {
    hybridCount: hybridIds.length,
    legacyCount: legacyIds.length,
    paragraphLocatedCount,
    topBm25Score: topParagraph ? Number(topParagraph.keywordScore.toFixed(3)) : null,
    topVectorScore: topParagraph ? Number(topParagraph.vectorScore.toFixed(3)) : null,
    hybridOnlyIds,
    legacyOnlyIds,
    orderChanged,
    headline,
  };
}
