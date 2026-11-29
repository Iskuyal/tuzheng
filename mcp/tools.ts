/**
 * 图证 MCP Server 的三个工具与一份清单资源。
 *
 * 全部走本地确定性规则：固定官方资料库 + 冻结的审计/轴风险实现，0 次模型调用、不抓网络。
 * 这里只做「把 shared 的能力翻译成 MCP 工具」——口径判定、结论措辞、修订复查都复用 shared，
 * 不另写一套规则，避免 MCP 与页面给出两份不同的结论。
 */
import { z } from "zod";
import { assessAxisRisk } from "../shared/axis-risk.js";
import type { AxisObservation } from "../shared/audit.js";
import { fnv1a64, SOURCE_LIBRARY, sourceFingerprint, verifySourceLibrary } from "../shared/source-library.js";
import {
  auditClaimsAgainstSources,
  claimQueryOf,
  compareValues,
  type ClaimSourceStatus,
  type ModelCitation,
  type SourceClaim,
  type SourceHit,
  type SourceQuery,
} from "../shared/source-audit.js";
import { paragraphOf, searchSourceLibraryForAudit, sourceRetrievalMode } from "../shared/source-retrieval.js";
import { InvalidParamsError, type McpResource, type McpTool, type McpToolResult } from "./protocol.js";

const CLAIM_STATUS_LABELS: Record<ClaimSourceStatus, string> = {
  "source-match": "与来源一致",
  "source-mismatch": "与来源不一致",
  "source-pending": "来源待核对",
  "inference-unsupported": "推断依据不足",
  "not-verifiable": "不支持核验",
};

/** 入参校验失败统一转成协议层的 -32602，并带上可照做的字段名。 */
function parseArgs<S extends z.ZodTypeAny>(schema: S, raw: unknown): z.infer<S> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new InvalidParamsError("工具入参必须是对象。");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "（根）"}：${issue.message}`)
      .join("；");
    throw new InvalidParamsError(`工具入参不合法：${details}`);
  }
  return parsed.data as z.infer<S>;
}

/** 结构化结果 + 一段白话：客户端不解析 JSON 也能直接读。 */
function toolResult(text: string, structured: unknown): McpToolResult {
  return { content: [{ type: "text", text }], structuredContent: structured };
}

function hitView(hit: SourceHit): Record<string, unknown> {
  const paragraph = paragraphOf(hit);
  return {
    id: hit.document.id,
    title: hit.document.title,
    publisher: hit.document.publisher,
    publishedAt: hit.document.publishedAt,
    url: hit.document.url,
    kind: hit.document.kind,
    basis: hit.document.basis,
    excerpt: hit.document.excerpt,
    fingerprint: hit.document.fingerprint,
    score: hit.score,
    matchReasons: hit.matchReasons,
    applicability: hit.applicability,
    paragraph: paragraph
      ? {
          index: paragraph.index,
          total: paragraph.total,
          text: paragraph.text,
          keywordScore: paragraph.keywordScore,
          vectorScore: paragraph.vectorScore,
        }
      : null,
    revision: hit.document.revision ?? null,
  };
}

const searchArgs = z
  .object({
    metric: z.string().nullable().default(null),
    period: z.string().nullable().default(null),
    scope: z.string().nullable().default(null),
    terms: z.array(z.string()).max(8).default([]),
    limit: z.number().int().min(1).max(10).default(5),
  })
  .strict();

export const searchOfficialSourcesTool: McpTool = {
  name: "search_official_sources",
  description:
    "在图证内置的固定官方资料库（国家统计局发布与术语解释页）里检索，返回标题、发布机构、发布日期、原始链接、"
    + "口径适用性与命中的摘录段落。只读本地资料，不联网、不调用模型。",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      metric: { type: ["string", "null"], description: "指标名，例如「全国居民消费价格」；留空表示不按指标筛选。" },
      period: { type: ["string", "null"], description: "适用月份，例如「2025-12」「2025年12月」；留空表示不按月筛选。" },
      scope: { type: ["string", "null"], description: "地域或人群，例如「全国」。" },
      terms: { type: "array", items: { type: "string" }, description: "额外自由词，最多 8 个。" },
      limit: { type: "integer", minimum: 1, maximum: 10, default: 5, description: "最多返回几条，默认 5。" },
    },
  },
  call(rawArguments: unknown): McpToolResult {
    const args = parseArgs(searchArgs, rawArguments);
    const query: SourceQuery = { metric: args.metric, period: args.period, scope: args.scope, terms: args.terms };
    const hits = searchSourceLibraryForAudit(query, SOURCE_LIBRARY, args.limit);
    const structured = {
      query,
      retrievalMode: sourceRetrievalMode(),
      librarySize: SOURCE_LIBRARY.length,
      hitCount: hits.length,
      hits: hits.map(hitView),
    };
    if (hits.length === 0) {
      return toolResult(
        "没有命中任何官方资料：本次查询在固定资料库里找不到口径相关的发布。"
        + "这不代表现实中没有数据，只说明库内没有可引用的材料，请改用库内的指标名或月份重试。",
        structured,
      );
    }
    const lines = hits.map((hit, index) => {
      const paragraph = paragraphOf(hit);
      const applicable = hit.applicability.applicableForValue ? "可作为数值依据" : "不作为数值依据";
      const location = paragraph ? `段落 ${paragraph.index}/${paragraph.total}「${paragraph.text}」` : "无段落定位";
      return `${index + 1}. 《${hit.document.title}》（${hit.document.publisher}，${hit.document.publishedAt}）`
        + `${applicable}；${location}；${hit.document.url}`;
    });
    return toolResult(`命中 ${hits.length} 份官方资料：\n${lines.join("\n")}`, structured);
  },
};

const verifyArgs = z
  .object({
    claimText: z.string().min(1).max(400),
    metric: z.string().nullable().default(null),
    period: z.string().nullable().default(null),
    scope: z.string().nullable().default(null),
    value: z.number().nullable().default(null),
    basis: z.enum(["year-on-year", "month-on-month"]).nullable().default(null),
    kind: z.enum(["direct", "inference", "opinion"]).default("direct"),
  })
  .strict();

export const verifyNumericClaimTool: McpTool = {
  name: "verify_numeric_claim",
  description:
    "核对一条统计口径主张是否与内置官方发布一致：先按口径检索来源，命中后把数值引用交给图证审计结论。"
    + "结论只有一致／不一致／推断依据不足／无适用来源待核对几种；库内没有对应来源时明确停止，不会编造来源。",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["claimText"],
    properties: {
      claimText: { type: "string", description: "要核对的主张原文，例如「2025年12月环比上涨0.8%」。" },
      metric: { type: ["string", "null"], description: "主张对应的指标名，例如「全国居民消费价格」。" },
      period: { type: ["string", "null"], description: "主张适用的月份，例如「2025-12」。" },
      scope: { type: ["string", "null"], description: "地域或人群，例如「全国」。" },
      value: { type: ["number", "null"], description: "主张里的数值（百分数只写数字，例如 0.8）。" },
      basis: {
        type: ["string", "null"],
        enum: ["year-on-year", "month-on-month", null],
        description: "比较方式：同比或环比；留空表示主张没写。",
      },
      kind: {
        type: "string",
        enum: ["direct", "inference", "opinion"],
        default: "direct",
        description: "主张类型：直接陈述／可检查推断／观点（观点不做真假判定）。",
      },
    },
  },
  call(rawArguments: unknown): McpToolResult {
    const args = parseArgs(verifyArgs, rawArguments);
    const claim: SourceClaim = {
      claimText: args.claimText,
      metric: args.metric,
      scope: args.scope,
      period: args.period,
      value: args.value,
      basis: args.basis,
      kind: args.kind,
      fromImage: false,
    };
    const query = claimQueryOf(claim);
    const hits = searchSourceLibraryForAudit(query, SOURCE_LIBRARY, 5);
    const retrieval = {
      mode: sourceRetrievalMode(),
      query,
      hitCount: hits.length,
      hits: hits.map((hit) => ({
        id: hit.document.id,
        title: hit.document.title,
        publishedAt: hit.document.publishedAt,
        url: hit.document.url,
        applicableForValue: hit.applicability.applicableForValue,
        applicability: hit.applicability,
        paragraph: paragraphOf(hit),
      })),
    };

    // 第一步就断：库内没有任何口径相关材料时直接停止，不进审计、不编来源。
    if (hits.length === 0) {
      const structured = {
        claim,
        verdict: "no-applicable-source",
        statusLabel: "无适用来源待核对",
        summary: "库内没有与该口径相关的官方材料，无法核对；这不等于该主张为假，只是现有资料库不能支持或否定它。",
        officialValue: null,
        difference: null,
        citedSources: [],
        excluded: [],
        retrieval,
      };
      return toolResult(
        `无适用来源待核对：内置资料库里没有与「${args.metric ?? "该口径"}」${args.period ? `（${args.period}）` : ""}相关的官方材料。`
        + "请核对指标名与月份，或换一条主张再试；程序不会为此编造来源。",
        structured,
      );
    }

    const applicableHits = hits.filter((hit) => hit.applicability.applicableForValue);
    const citations: ModelCitation[] = applicableHits.map((hit) => ({
      sourceId: hit.document.id,
      role: "value-basis",
      note: null,
    }));
    const excludedReason = applicableHits.length === 0
      ? `本次命中的 ${hits.length} 份材料口径与主张不一致（${hits
          .flatMap((hit) => [...hit.applicability.mismatchFields, ...hit.applicability.missingFields])
          .join("、") || "口径"}），没有可作为数值依据的来源。`
      : null;

    const outcome = auditClaimsAgainstSources({
      claims: [claim],
      citations,
      hits,
      noApplicableSourceReason: excludedReason,
    });
    const conclusion = outcome.conclusions[0];
    const citedSources = conclusion.citedSourceIds
      .map((id) => hits.find((hit) => hit.document.id === id)?.document)
      .filter((document): document is NonNullable<typeof document> => Boolean(document))
      .map((document) => ({
        id: document.id,
        title: document.title,
        publisher: document.publisher,
        publishedAt: document.publishedAt,
        url: document.url,
        excerpt: document.excerpt,
        fingerprint: document.fingerprint,
      }));
    const difference = args.value === null || conclusion.officialValue === null
      ? conclusion.difference
      : compareValues(args.value, conclusion.officialValue, " 个百分点").difference;

    const structured = {
      claim,
      verdict: conclusion.status,
      statusLabel: CLAIM_STATUS_LABELS[conclusion.status],
      summary: conclusion.summary,
      basisLabel: conclusion.basisLabel,
      claimValue: conclusion.claimValue,
      officialValue: conclusion.officialValue,
      difference,
      citedSources,
      excluded: outcome.excluded,
      citationsRejected: outcome.citationsRejected,
      reasons: conclusion.reasons,
      unresolved: conclusion.unresolved,
      revisionReview: conclusion.revisionReview ?? null,
      retrieval,
    };

    const head = `${CLAIM_STATUS_LABELS[conclusion.status]}：${conclusion.summary}`;
    const quotes = structured.citedSources.length > 0
      ? `\n可核查原文：${structured.citedSources.map((source) => `《${source.title}》${source.url}`).join("；")}`
      : "";
    const excludedNote = outcome.excluded.length > 0
      ? `\n已排除：${outcome.excluded.map((entry) => `《${entry.title}》——${entry.reason}`).join("；")}`
      : "";
    return toolResult(`${head}${quotes}${excludedNote}\n依据原句：${conclusion.reasons.join("；") || "无"}`, structured);
  },
};

const axisArgs = z
  .object({
    firstValue: z.number(),
    secondValue: z.number(),
    axisMin: z.number().nullable().default(null),
    axisMax: z.number().nullable().default(null),
    unit: z.string().max(16).nullable().default(null),
  })
  .strict();

export const checkAxisDistortionTool: McpTool = {
  name: "check_axis_distortion",
  description:
    "判断柱状图截断纵轴是否放大视觉差异：按原图轴范围与从零起点分别算两根柱子的高度，给出放大倍数与风险等级。"
    + "只看呈现方式，不认定作者动机。",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["firstValue", "secondValue"],
    properties: {
      firstValue: { type: "number", description: "第一根柱子（较早一期）的数值。" },
      secondValue: { type: "number", description: "第二根柱子（较后一期）的数值。" },
      axisMin: { type: ["number", "null"], description: "图上纵轴起点；读不清时留空，会停在需要确认。" },
      axisMax: { type: ["number", "null"], description: "图上纵轴上限；可选。" },
      unit: { type: ["string", "null"], description: "单位，例如「%」「亿元」。" },
    },
  },
  call(rawArguments: unknown): McpToolResult {
    const args = parseArgs(axisArgs, rawArguments);
    // 共享实现要的是整条轴观察对象，不是裸数字。
    const axis: AxisObservation = {
      label: null,
      min: args.axisMin,
      max: args.axisMax,
      unit: args.unit,
    };
    const assessment = assessAxisRisk(axis, [args.firstValue, args.secondValue]);
    const amplification = assessment.onAxisRatio !== null
      && assessment.fromZeroRatio !== null
      && assessment.fromZeroRatio > 0
      ? Number((assessment.onAxisRatio / assessment.fromZeroRatio).toFixed(2))
      : null;
    const structured = {
      level: assessment.level,
      levelLabel: assessment.level === "misleading-risk"
        ? "可能放大差异"
        : assessment.level === "needs-confirmation" ? "需要确认" : "没有放大",
      values: [args.firstValue, args.secondValue],
      axis: { min: assessment.axisMin, max: assessment.axisMax, unit: assessment.unit },
      heightsOnAxis: assessment.heightsOnAxis,
      heightsFromZero: assessment.heightsFromZero,
      fromZeroRatio: assessment.fromZeroRatio,
      onAxisRatio: assessment.onAxisRatio,
      amplification,
      summary: assessment.summary,
      reasons: assessment.reasons,
    };
    const ratioNote = amplification === null
      ? "无法计算放大倍数"
      : `从零起点看是 ${assessment.fromZeroRatio} 倍，按原图轴范围看是 ${assessment.onAxisRatio} 倍，视觉差被放大约 ${amplification} 倍`;
    return toolResult(`${structured.levelLabel}：${assessment.summary}\n${ratioNote}。`, structured);
  },
};

/**
 * 清单资源：把固定资料库的元数据、官方链接、发布日期与修订链一次交出去，
 * 客户端不必逐条检索就知道「图证现在能核对什么」。
 */
function libraryManifest(): Record<string, unknown> {
  const documents = SOURCE_LIBRARY.map((document) => ({
    id: document.id,
    kind: document.kind,
    title: document.title,
    publisher: document.publisher,
    url: document.url,
    publishedAt: document.publishedAt,
    basis: document.basis,
    metrics: document.measures.length,
    measurePeriods: document.measures
      .map((measure) => measure.period)
      .filter((period): period is string => typeof period === "string"),
    aliases: document.aliases,
    fingerprint: document.fingerprint,
    distractor: document.distractor ?? false,
    revision: document.revision ?? null,
    supersedes: document.revision?.supersedes ?? null,
  }));
  return {
    name: "图证官方资料库",
    description: "固定写死、附原始链接与发布日期的国家统计局材料；构建期收录，运行时不抓开放网络。",
    retrievalMode: sourceRetrievalMode(),
    documentCount: documents.length,
    /** 库级指纹：对全部资料 ID 与各自指纹再算一次，便于判断清单是否被改动。 */
    libraryFingerprint: fnv1a64(documents.map((document) => `${document.id}:${document.fingerprint}`).join("|")),
    integrity: {
      problems: verifySourceLibrary(SOURCE_LIBRARY),
      recomputedMatch: SOURCE_LIBRARY.every((document) => document.fingerprint === sourceFingerprint(document)),
    },
    revisionChains: SOURCE_LIBRARY
      .filter((document) => document.revision)
      .map((document) => ({
        supersedes: document.revision!.supersedes,
        supersededBy: document.id,
        revisedAt: document.revision!.revisedAt,
        statement: document.revision!.statement,
      })),
    documents,
  };
}

export const libraryManifestResource: McpResource = {
  uri: "tuzheng://library/manifest",
  name: "图证官方资料库清单",
  description: "内置固定资料库的全量元数据（标题、发布机构、发布日期、原始链接、口径、指纹、修订链）。",
  mimeType: "application/json",
  read(): unknown {
    return libraryManifest();
  },
};

export const MCP_TOOLS: readonly McpTool[] = [
  searchOfficialSourcesTool,
  verifyNumericClaimTool,
  checkAxisDistortionTool,
];

export const MCP_RESOURCES: readonly McpResource[] = [libraryManifestResource];
