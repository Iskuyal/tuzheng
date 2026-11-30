/**
 * 免 Key 语料探索器只读接口：GET /api/source-audit/search。
 *
 * 这是一个纯本地确定性接口：只在本进程内对内置资料库做检索，不读模型设置、不发起模型请求、不联网，
 * 因而可以放在公网演示的免额度白名单里（见 server/public-demo.ts 的 DEMO_ALWAYS_ALLOWED_PATHS）。
 *
 * 它同时把两条检索路径摆在一起：默认返回段落级混合检索（hybrid）的命中，
 * compare=true 时额外返回旧口径检索（legacy）的命中，用真实数据展示两者的差别，不人为制造差异。
 *
 * 资料库选择由查询参数决定，不复用 server/app.ts 里以环境变量为准的私有判定：
 * 探索器默认 extended（37 份），显式 library=baseline 才看冻结基线（5 份）。
 */
import type { Express, Request, Response } from "express";
import {
  searchSourceLibrary,
  type SourceApplicability,
  type SourceHit,
  type SourceQuery,
} from "../shared/source-audit.js";
import { SOURCE_LIBRARY, type SourceDocument } from "../shared/source-library.js";
import { EXTENDED_SOURCE_LIBRARY, searchExtendedLibraryForAudit } from "../shared/source-library-extended.js";
import {
  paragraphOf,
  searchSourceLibraryForAudit,
  sourceRetrievalMode,
  type ParagraphSelection,
} from "../shared/source-retrieval.js";

export const CORPUS_EXPLORER_ROUTE = "/api/source-audit/search";
/** 单次查询最多允许的自由词个数，超过直接 400，避免拿接口当批量爬取入口。 */
export const CORPUS_EXPLORER_MAX_TERMS = 8;
/** 任意单个查询参数的长度上限（字符），超过直接 400。 */
export const CORPUS_EXPLORER_MAX_PARAM_LENGTH = 120;
export const CORPUS_EXPLORER_DEFAULT_LIMIT = 5;
export const CORPUS_EXPLORER_MAX_LIMIT = 10;

export type CorpusLibraryMode = "baseline" | "extended";

/** 一条命中：把共享检索结果摊平成只读 JSON，附带可展示的口径判定与段落定位。 */
export interface CorpusExplorerHit {
  id: string;
  title: string;
  publisher: string;
  publishedAt: string;
  url: string;
  kind: SourceDocument["kind"];
  basis: SourceDocument["basis"];
  score: number;
  matchReasons: string[];
  applicability: SourceApplicability;
  /** 混合检索给出的段落定位；旧口径检索没有段落粒度，这里为 null。 */
  paragraph: ParagraphSelection | null;
  revision: SourceDocument["revision"] | null;
}

export interface CorpusExplorerPayload {
  query: SourceQuery;
  libraryMode: CorpusLibraryMode;
  librarySize: number;
  retrievalMode: "legacy" | "hybrid";
  /** 实算耗时（毫秒，保留 1 位小数）。 */
  durationMs: number;
  compare: boolean;
  hits: CorpusExplorerHit[];
  /** compare=true 时是同一次查询的旧口径命中；否则为 null。 */
  legacy: CorpusExplorerHit[] | null;
}

export interface CorpusExplorerQuery {
  query: SourceQuery;
  libraryMode: CorpusLibraryMode;
  limit: number;
  compare: boolean;
}

type ParsedParam = { ok: true; value: string | undefined } | { ok: false; message: string };

/**
 * 取一个文本查询参数：
 * - 缺省返回 undefined；网址里重复出现同一个参数（数组）视为非法，不去猜调用方想要哪一个；
 * - 任何参数超过长度上限都直接判非法，再把具体参数名写进错误文案。
 */
function readStringParam(request: Request, name: string): ParsedParam {
  const raw = request.query[name];
  if (raw === undefined) return { ok: true, value: undefined };
  if (typeof raw !== "string") {
    return { ok: false, message: `参数 ${name} 只能出现一次，且必须是文本。` };
  }
  if (raw.length > CORPUS_EXPLORER_MAX_PARAM_LENGTH) {
    return {
      ok: false,
      message: `参数 ${name} 过长（${raw.length} 字符），单个参数最多 ${CORPUS_EXPLORER_MAX_PARAM_LENGTH} 字符。`,
    };
  }
  return { ok: true, value: raw };
}

/** 空串与纯空白一视同仁地视为「没给」。 */
function normalizeOptionalText(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * 解析并校验查询串。任何一条不满足都返回中文原因，由路由统一包成 400 INVALID_QUERY，
 * 与既有接口的错误形状保持一致（不抛异常、不落到 500）。
 */
export function parseCorpusExplorerQuery(
  request: Request,
): { ok: true; value: CorpusExplorerQuery } | { ok: false; message: string } {
  for (const name of ["metric", "period", "scope", "terms", "limit", "library", "compare"]) {
    const param = readStringParam(request, name);
    if (!param.ok) return param;
  }

  const metric = normalizeOptionalText(request.query.metric as string | undefined);
  const period = normalizeOptionalText(request.query.period as string | undefined);
  const scope = normalizeOptionalText(request.query.scope as string | undefined);

  const rawTerms = typeof request.query.terms === "string" ? request.query.terms : undefined;
  const terms = (rawTerms ?? "")
    .split(",")
    .map((term) => term.trim())
    .filter((term) => term !== "");
  if (terms.length > CORPUS_EXPLORER_MAX_TERMS) {
    return {
      ok: false,
      message: `参数 terms 最多 ${CORPUS_EXPLORER_MAX_TERMS} 个自由词，收到 ${terms.length} 个。`,
    };
  }

  const rawLimit = typeof request.query.limit === "string" ? request.query.limit.trim() : undefined;
  let limit = CORPUS_EXPLORER_DEFAULT_LIMIT;
  if (rawLimit !== undefined && rawLimit !== "") {
    // 只认十进制整数：1.5、1e1、10abc 一律拒绝，不做宽松解析。
    if (!/^\d+$/.test(rawLimit)) {
      return { ok: false, message: `参数 limit 必须是整数，收到「${rawLimit}」。` };
    }
    limit = Number(rawLimit);
    if (limit < 1 || limit > CORPUS_EXPLORER_MAX_LIMIT) {
      return {
        ok: false,
        message: `参数 limit 必须在 1 到 ${CORPUS_EXPLORER_MAX_LIMIT} 之间，收到 ${limit}。`,
      };
    }
  }

  const rawLibrary = normalizeOptionalText(
    typeof request.query.library === "string" ? request.query.library : undefined,
  );
  if (rawLibrary !== null && rawLibrary !== "extended" && rawLibrary !== "baseline") {
    return { ok: false, message: `参数 library 只能是 extended 或 baseline，收到「${rawLibrary}」。` };
  }
  const libraryMode: CorpusLibraryMode = rawLibrary === "baseline" ? "baseline" : "extended";

  const rawCompare = normalizeOptionalText(
    typeof request.query.compare === "string" ? request.query.compare : undefined,
  );
  if (rawCompare !== null && rawCompare !== "true" && rawCompare !== "false") {
    return { ok: false, message: `参数 compare 只能是 true 或 false，收到「${rawCompare}」。` };
  }

  return {
    ok: true,
    value: { query: { metric, period, scope, terms }, libraryMode, limit, compare: rawCompare === "true" },
  };
}

/** 保留 1 位小数，避免把浮动噪声写进响应体。 */
function roundDuration(value: number): number {
  return Math.round(Math.max(0, value) * 10) / 10;
}

function toExplorerHit(hit: SourceHit): CorpusExplorerHit {
  return {
    id: hit.document.id,
    title: hit.document.title,
    publisher: hit.document.publisher,
    publishedAt: hit.document.publishedAt,
    url: hit.document.url,
    kind: hit.document.kind,
    basis: hit.document.basis,
    score: hit.score,
    matchReasons: hit.matchReasons,
    applicability: hit.applicability,
    paragraph: paragraphOf(hit),
    revision: hit.document.revision ?? null,
  };
}

/**
 * 按资料库跑混合检索。扩展库走 shared/source-library-extended.ts 提供的组合入口，
 * 基线库直接把冻结资料库传给段落级检索，两条路径用的是同一份混合检索实现。
 */
function hybridSearch(query: SourceQuery, libraryMode: CorpusLibraryMode, limit: number): SourceHit[] {
  return libraryMode === "extended"
    ? searchExtendedLibraryForAudit(query, limit)
    : searchSourceLibraryForAudit(query, SOURCE_LIBRARY, limit);
}

/** 旧口径检索：只按指标/月份/范围/自由词打分，不切段落。 */
function legacySearch(query: SourceQuery, libraryMode: CorpusLibraryMode, limit: number): SourceHit[] {
  const library = libraryMode === "extended" ? EXTENDED_SOURCE_LIBRARY : SOURCE_LIBRARY;
  return searchSourceLibrary(query, library, limit);
}

/**
 * 组装一次只读查询的结果。抽成纯函数便于测试直接比对，也保证路由里只剩校验与写响应。
 */
export function runCorpusExplorerQuery(input: CorpusExplorerQuery): CorpusExplorerPayload {
  const started = performance.now();
  const librarySize =
    input.libraryMode === "extended" ? EXTENDED_SOURCE_LIBRARY.length : SOURCE_LIBRARY.length;
  const hits = hybridSearch(input.query, input.libraryMode, input.limit).map(toExplorerHit);
  const legacy = input.compare
    ? legacySearch(input.query, input.libraryMode, input.limit).map(toExplorerHit)
    : null;
  return {
    query: input.query,
    libraryMode: input.libraryMode,
    librarySize,
    retrievalMode: sourceRetrievalMode(),
    durationMs: roundDuration(performance.now() - started),
    compare: input.compare,
    hits,
    legacy,
  };
}

/** 挂载只读探索器路由；调用方必须在 /api 404 与错误中间件之前调用。 */
export function registerCorpusExplorerRoutes(app: Express): void {
  app.get(CORPUS_EXPLORER_ROUTE, (request: Request, response: Response) => {
    const parsed = parseCorpusExplorerQuery(request);
    if (!parsed.ok) {
      response.status(400).json({
        error: { code: "INVALID_QUERY", message: parsed.message },
      });
      return;
    }
    response.json(runCorpusExplorerQuery(parsed.value));
  });
}
