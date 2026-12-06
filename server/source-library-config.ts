/**
 * 服务端资料库与检索策略单一真相源。
 *
 * /api/source-audit/library、/investigate、/resume 与 /investigate/stream 必须读同一份判定：
 * 避免出现「非流式查 37 份扩展库、流式主路径却仍只查 5 份基线库」的行为分裂。
 */
import { searchSourceLibrary, type SourceHit } from "../shared/source-audit.js";
import { SOURCE_LIBRARY, type SourceDocument } from "../shared/source-library.js";
import {
  EXTENDED_SOURCE_LIBRARY,
  searchExtendedLibraryForAudit,
} from "../shared/source-library-extended.js";
import { searchSourceLibraryForAudit, sourceRetrievalMode } from "../shared/source-retrieval.js";

export type SourceLibraryMode = "baseline" | "extended";

export type AuditSourceSearchFn = (query: {
  metric: string | null;
  period: string | null;
  scope: string | null;
  terms?: string[];
}) => SourceHit[];

/**
 * 资料库档位开关：默认保持冻结基线（5 份）以兼容冻结评测与既有 API 断言；
 * 显式设置 SOURCE_LIBRARY_MODE=extended 时统一切到 37 份国家统计局扩展库。
 */
export function sourceLibraryMode(): SourceLibraryMode {
  return process.env.SOURCE_LIBRARY_MODE === "extended" ? "extended" : "baseline";
}

/** 当前生效的资料库清单：列表展示与实际检索共用这一份。 */
export function activeSourceLibrary(): readonly SourceDocument[] {
  return sourceLibraryMode() === "extended" ? EXTENDED_SOURCE_LIBRARY : SOURCE_LIBRARY;
}

/**
 * 构造 runSourceInvestigation 用的检索函数：
 * - baseline + legacy 返回 undefined，沿用冻结的内置旧排序；
 * - extended + legacy 按旧排序语义检索 37 份扩展库；
 * - hybrid（默认）按当前资料库档位执行段落级混合检索（含术语解释页补齐）。
 */
export function createAuditSourceSearch(): AuditSourceSearchFn | undefined {
  const libraryMode = sourceLibraryMode();
  if (sourceRetrievalMode() === "legacy") {
    if (libraryMode === "baseline") return undefined;
    return (query) =>
      searchSourceLibrary(
        { ...query, terms: query.terms ?? [] },
        EXTENDED_SOURCE_LIBRARY,
      );
  }
  const search = libraryMode === "extended" ? searchExtendedLibraryForAudit : searchSourceLibraryForAudit;
  return (query) => search({ ...query, terms: query.terms ?? [] });
}
