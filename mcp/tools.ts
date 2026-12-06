/**
 * 图证 MCP Server 的五个工具与两份清单资源。
 *
 * 全部走本地确定性规则：固定官方资料库 + 冻结的审计/轴风险实现，0 次模型调用、不抓网络。
 * 这里只做「把 shared 的能力翻译成 MCP 工具」——口径判定、结论措辞、修订复查都复用 shared，
 * 不另写一套规则，避免 MCP 与页面给出两份不同的结论。
 *
 * 语料库选址：默认启用扩展库（37 份），可用 TUZHENG_MCP_LIBRARY=baseline 或
 * SOURCE_LIBRARY_MODE=baseline 退回冻结基线（5 份）；也可以按次传 library 参数覆盖。
 */
import { z } from "zod";
import { assessAxisRisk } from "../shared/axis-risk.js";
import {
  evaluateGrowth,
  toDataPointObservation,
  type AuditObservation,
  type AxisObservation,
} from "../shared/audit.js";
import { fnv1a64, SOURCE_LIBRARY, sourceFingerprint, verifySourceLibrary } from "../shared/source-library.js";
import type { SourceDocument } from "../shared/source-library.js";
import { EXTENDED_SOURCE_LIBRARY, searchExtendedLibraryForAudit } from "../shared/source-library-extended.js";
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

/** 当前启用的语料库：扩展库 37 份，或冻结基线 5 份。 */
export type McpLibraryMode = "extended" | "baseline";

/**
 * 语料库选址：TUZHENG_MCP_LIBRARY 认 extended／baseline；
 * 取值不认识或没设置时再看 SOURCE_LIBRARY_MODE 是否为 baseline；仍无结论则默认扩展库。
 * 每次调用都重新读 process.env，方便测试用 vi.stubEnv 切换。
 */
export function resolveMcpLibraryMode(): McpLibraryMode {
  const explicit = process.env.TUZHENG_MCP_LIBRARY?.trim();
  if (explicit === "baseline") return "baseline";
  if (explicit === "extended") return "extended";
  if (process.env.SOURCE_LIBRARY_MODE?.trim() === "baseline") return "baseline";
  return "extended";
}

function libraryOf(mode: McpLibraryMode): readonly SourceDocument[] {
  return mode === "extended" ? EXTENDED_SOURCE_LIBRARY : SOURCE_LIBRARY;
}

/** 按启用库走对应的审计检索：扩展库用组合出来的同签名函数，基线用原始函数。 */
function searchForAudit(query: SourceQuery, mode: McpLibraryMode, limit: number): SourceHit[] {
  return mode === "extended"
    ? searchExtendedLibraryForAudit(query, limit)
    : searchSourceLibraryForAudit(query, SOURCE_LIBRARY, limit);
}

const LIBRARY_MODE_LABELS: Record<McpLibraryMode, string> = {
  extended: "扩展库（37 份）",
  baseline: "冻结基线（5 份）",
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

const libraryArg = z.enum(["extended", "baseline"]).optional();

const libraryInputSchema = {
  type: "string",
  enum: ["extended", "baseline"],
  description: "本次使用的语料库：extended（37 份，默认）或 baseline（冻结 5 份）；留空跟随环境变量。",
};

const searchArgs = z
  .object({
    metric: z.string().nullable().default(null),
    period: z.string().nullable().default(null),
    scope: z.string().nullable().default(null),
    terms: z.array(z.string()).max(8).default([]),
    limit: z.number().int().min(1).max(10).default(5),
    library: libraryArg,
  })
  .strict();

export const searchOfficialSourcesTool: McpTool = {
  name: "search_official_sources",
  description:
    "在图证内置的固定官方资料库（国家统计局发布与术语解释页，默认扩展库 37 份）里检索，返回标题、发布机构、发布日期、"
    + "原始链接、口径适用性与命中的摘录段落。只读本地资料，不联网、不调用模型。",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      metric: { type: ["string", "null"], description: "指标名，例如「全国居民消费价格」；留空表示不按指标筛选。" },
      period: { type: ["string", "null"], description: "适用月份，例如「2025-12」「2025年12月」；留空表示不按月筛选。" },
      scope: { type: ["string", "null"], description: "地域或人群，例如「全国」。" },
      terms: { type: "array", items: { type: "string" }, description: "额外自由词，最多 8 个。" },
      limit: { type: "integer", minimum: 1, maximum: 10, default: 5, description: "最多返回几条，默认 5。" },
      library: libraryInputSchema,
    },
  },
  call(rawArguments: unknown): McpToolResult {
    const args = parseArgs(searchArgs, rawArguments);
    const query: SourceQuery = { metric: args.metric, period: args.period, scope: args.scope, terms: args.terms };
    const mode = args.library ?? resolveMcpLibraryMode();
    const library = libraryOf(mode);
    const hits = searchForAudit(query, mode, args.limit);
    const structured = {
      query,
      libraryMode: mode,
      libraryModeLabel: LIBRARY_MODE_LABELS[mode],
      retrievalMode: sourceRetrievalMode(),
      librarySize: library.length,
      hitCount: hits.length,
      hits: hits.map(hitView),
    };
    if (hits.length === 0) {
      return toolResult(
        `没有命中任何官方资料：本次查询在${LIBRARY_MODE_LABELS[mode]}里找不到口径相关的发布。`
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
    return toolResult(
      `在${LIBRARY_MODE_LABELS[mode]}里命中 ${hits.length} 份官方资料：\n${lines.join("\n")}`,
      structured,
    );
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
    library: libraryArg,
  })
  .strict();

export const verifyNumericClaimTool: McpTool = {
  name: "verify_numeric_claim",
  description:
    "核对一条统计口径主张是否与内置官方发布一致：先按口径检索来源（默认扩展库 37 份），命中后把数值引用交给图证审计结论。"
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
      library: libraryInputSchema,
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
    const mode = args.library ?? resolveMcpLibraryMode();
    const library = libraryOf(mode);
    const query = claimQueryOf(claim);
    const hits = searchForAudit(query, mode, 5);
    const retrieval = {
      mode: sourceRetrievalMode(),
      libraryMode: mode,
      librarySize: library.length,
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
        libraryMode: mode,
        librarySize: library.length,
        verdict: "no-applicable-source",
        statusLabel: "无适用来源待核对",
        summary: `${LIBRARY_MODE_LABELS[mode]}里没有与该口径相关的官方材料，无法核对；这不等于该主张为假，只是现有资料库不能支持或否定它。`,
        officialValue: null,
        difference: null,
        citedSources: [],
        excluded: [],
        retrieval,
      };
      return toolResult(
        `无适用来源待核对：${LIBRARY_MODE_LABELS[mode]}里没有与「${args.metric ?? "该口径"}」${args.period ? `（${args.period}）` : ""}相关的官方材料。`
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
      libraryMode: mode,
      librarySize: library.length,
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

const GROWTH_STATUS_LABELS = {
  consistent: "一致",
  contradictory: "不一致",
  "needs-confirmation": "需要确认",
} as const;

const dataPointArgs = z
  .object({
    period: z.string(),
    value: z.number().nullable().default(null),
    unit: z.string(),
    evidenceText: z.string(),
  })
  .strict();

const growthArgs = z
  .object({
    titleOriginal: z.string(),
    claimedGrowthPercent: z.number().nullable().default(null),
    older: dataPointArgs,
    newer: dataPointArgs,
    confirmed: z.boolean().default(true),
  })
  .strict();

export const auditGrowthClaimTool: McpTool = {
  name: "audit_growth_claim",
  description:
    "核对图表标题里的增长率主张：按已确认的前后两期数值重算增长率，与标题写的数字比对，"
    + "得出与标题一致／不一致／需要确认，并给出算式。只看图内数字，不联网、不调用模型。",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["titleOriginal", "older", "newer"],
    properties: {
      titleOriginal: { type: "string", description: "标题原文，例如「同比增长25%」；没有增长率主张时传空串。" },
      claimedGrowthPercent: {
        type: ["number", "null"],
        default: null,
        description: "标题里写的增长率（百分数只写数字，例如 25）；留空表示标题没写。",
      },
      older: {
        type: "object",
        additionalProperties: false,
        required: ["period", "unit", "evidenceText"],
        properties: {
          period: { type: "string", description: "较早一期的期间标签，例如「2025年12月」。" },
          value: { type: ["number", "null"], description: "该期数值；读不清时留空。" },
          unit: { type: "string", description: "单位，两期必须一致，例如「亿元」「%」。" },
          evidenceText: { type: "string", description: "图内读到这个数值的原文依据。" },
        },
      },
      newer: {
        type: "object",
        additionalProperties: false,
        required: ["period", "unit", "evidenceText"],
        properties: {
          period: { type: "string", description: "较后一期的期间标签，例如「2026年12月」。" },
          value: { type: ["number", "null"], description: "该期数值；读不清时留空。" },
          unit: { type: "string", description: "单位，两期必须一致。" },
          evidenceText: { type: "string", description: "图内读到这个数值的原文依据。" },
        },
      },
      confirmed: {
        type: "boolean",
        default: true,
        description: "观察值是否已由用户确认；false 时停在需要确认，不做判定。",
      },
    },
  },
  call(rawArguments: unknown): McpToolResult {
    const args = parseArgs(growthArgs, rawArguments);
    // 显式补齐四个字段：共享实现要的是完整观察值，缺项按「读不清」处理而不是靠类型断言。
    const rawPoint = (point: z.infer<typeof dataPointArgs>) => ({
      period: point.period ?? null,
      value: point.value ?? null,
      unit: point.unit ?? "",
      evidenceText: point.evidenceText ?? "",
    });
    const observation: AuditObservation = {
      titleOriginal: args.titleOriginal,
      claimedGrowthPercent: args.claimedGrowthPercent ?? null,
      older: toDataPointObservation("preset-example", rawPoint(args.older)),
      newer: toDataPointObservation("preset-example", rawPoint(args.newer)),
      unreadableItems: [],
      confirmed: args.confirmed,
      source: "preset-example",
    };
    const result = evaluateGrowth(observation);
    const statusLabel = GROWTH_STATUS_LABELS[result.status];
    const structured = {
      status: result.status,
      statusLabel,
      titleOriginal: args.titleOriginal,
      claimedGrowthPercent: args.claimedGrowthPercent,
      calculatedGrowthPercent: result.calculatedGrowthPercent,
      formula: result.formula,
      summary: result.summary,
      reasons: result.reasons,
      confirmed: args.confirmed,
    };
    const formulaLine = result.formula ? `\n公式：${result.formula}` : "";
    return toolResult(`${statusLabel}：${result.summary}${formulaLine}`, structured);
  },
};

const SHARE_MARKER = "\n\n摘要指纹：";

const SHARE_STATUS_LABELS = {
  valid: "指纹一致",
  tampered: "正文与指纹不符",
  "missing-fingerprint": "没有找到摘要指纹",
} as const;

export type ShareFingerprintStatus = keyof typeof SHARE_STATUS_LABELS;

/** 指纹只能证明这段正文没被改动；结论正确性与发布者身份都不在它的证明范围内。 */
const SHARE_DISCLAIMER = "指纹只证明这段正文没被改动，不证明内容正确，也不证明发布者身份。";

const shareArgs = z.object({ summaryText: z.string().min(1).max(20000) }).strict();

export const verifyShareFingerprintTool: McpTool = {
  name: "verify_share_fingerprint",
  description:
    "核对一段图证分享摘要有没有被改动：从正文末尾取「摘要指纹」，用同一算法重算并比对。"
    + "只比对正文完整性，不判断结论对错，也不验证发布者身份。",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["summaryText"],
    properties: {
      summaryText: {
        type: "string",
        description: "整段分享摘要原文（含末尾的「摘要指纹：」一行），最多 20000 字符。",
      },
    },
  },
  call(rawArguments: unknown): McpToolResult {
    const args = parseArgs(shareArgs, rawArguments);
    // 先归一换行（CRLF 与纯 CR 统一为 LF），避免跨平台客户端把正文与指纹拆成不同字节。
    const normalized = args.summaryText.replace(/\r\n?/g, "\n");
    const markerIndex = normalized.lastIndexOf(SHARE_MARKER);
    const body = markerIndex === -1 ? normalized : normalized.slice(0, markerIndex);
    const afterMarker = markerIndex === -1 ? "" : normalized.slice(markerIndex + SHARE_MARKER.length);
    const firstLine = afterMarker.split("\n", 1)[0] ?? "";
    const claimed = markerIndex === -1
      ? null
      : (/^\s*([0-9a-fA-F]{16})\s*$/.exec(firstLine)?.[1].toLowerCase() ?? null);
    const actualFingerprint = claimed === null ? null : fnv1a64(body);
    const status: ShareFingerprintStatus = claimed === null
      ? "missing-fingerprint"
      : actualFingerprint === claimed ? "valid" : "tampered";
    const structured = {
      status,
      statusLabel: SHARE_STATUS_LABELS[status],
      claimedFingerprint: claimed,
      actualFingerprint,
      bodyLength: body.length,
      disclaimer: SHARE_DISCLAIMER,
    };
    if (status === "missing-fingerprint") {
      return toolResult(
        `没有找到摘要指纹：这一段文字里没有「摘要指纹：」加 16 位十六进制的标记行，无法比对。${SHARE_DISCLAIMER}`,
        structured,
      );
    }
    if (status === "valid") {
      return toolResult(
        `指纹一致：正文 ${body.length} 个字符，指纹 ${actualFingerprint}。${SHARE_DISCLAIMER}`,
        structured,
      );
    }
    return toolResult(
      `正文与指纹不符：声明 ${claimed}，按当前正文重算得 ${actualFingerprint}；`
      + `正文 ${body.length} 个字符。${SHARE_DISCLAIMER}`,
      structured,
    );
  },
};

/**
 * 清单资源：把某个语料库的元数据、官方链接、发布日期与修订链一次交出去，
 * 客户端不必逐条检索就知道「图证现在能核对什么」。
 */
function libraryManifest(documents: readonly SourceDocument[], mode: McpLibraryMode): Record<string, unknown> {
  const views = documents.map((document) => ({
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
    name: mode === "extended" ? "图证官方资料库（扩展库）" : "图证官方资料库",
    description: "固定写死、附原始链接与发布日期的国家统计局材料；构建期收录，运行时不抓开放网络。",
    libraryMode: mode,
    libraryModeLabel: LIBRARY_MODE_LABELS[mode],
    retrievalMode: sourceRetrievalMode(),
    documentCount: views.length,
    /** 库级指纹：对全部资料 ID 与各自指纹再算一次，便于判断清单是否被改动。 */
    libraryFingerprint: fnv1a64(views.map((document) => `${document.id}:${document.fingerprint}`).join("|")),
    integrity: {
      problems: verifySourceLibrary(documents),
      recomputedMatch: documents.every((document) => document.fingerprint === sourceFingerprint(document)),
    },
    revisionChains: documents
      .filter((document) => document.revision)
      .map((document) => ({
        supersedes: document.revision!.supersedes,
        supersededBy: document.id,
        revisedAt: document.revision!.revisedAt,
        statement: document.revision!.statement,
      })),
    documents: views,
  };
}

export const libraryManifestResource: McpResource = {
  uri: "tuzheng://library/manifest",
  name: "图证官方资料库清单",
  description: "当前启用资料库的全量元数据（标题、发布机构、发布日期、原始链接、口径、指纹、修订链）。",
  mimeType: "application/json",
  read(): unknown {
    const mode = resolveMcpLibraryMode();
    return libraryManifest(libraryOf(mode), mode);
  },
};

export const extendedLibraryManifestResource: McpResource = {
  uri: "tuzheng://library/extended",
  name: `图证扩展资料库清单（${EXTENDED_SOURCE_LIBRARY.length} 份）`,
  description: "扩展资料库固定全量元数据：不论环境变量如何，恒列 37 份扩展库材料。",
  mimeType: "application/json",
  read(): unknown {
    // 固定读扩展库，不受 TUZHENG_MCP_LIBRARY 影响，便于客户端对照两套口径。
    return libraryManifest(EXTENDED_SOURCE_LIBRARY, "extended");
  },
};

export const MCP_TOOLS: readonly McpTool[] = [
  searchOfficialSourcesTool,
  verifyNumericClaimTool,
  checkAxisDistortionTool,
  auditGrowthClaimTool,
  verifyShareFingerprintTool,
];

export const MCP_RESOURCES: readonly McpResource[] = [libraryManifestResource, extendedLibraryManifestResource];
