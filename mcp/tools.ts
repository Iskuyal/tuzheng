/**
 * 图证 MCP 暴露的三个工具与一个资源。
 *
 * 全部能力来自本地冻结的 `shared/` 资料库与确定性规则：不调用模型、不发起任何外部 HTTP，
 * 因此同一入参永远得到同一结论，答辩现场断网也能演示。
 *
 * 结论只针对「资料库里有没有这份口径的发布、数值对不对得上」，
 * 没有适用来源时明确停在「无适用来源」，不编造来源、不回落任何硬编码答案。
 */
import { z } from "zod";
import {
  BASIS_LABELS,
  CLAIM_KIND_LABELS,
  CLAIM_STATUS_LABELS,
  auditClaimsAgainstSources,
  claimQueryOf,
  evaluateApplicability,
  normalizeSourcePeriod,
  type ClaimSourceConclusion,
  type ModelCitation,
  type SourceClaim,
} from "../shared/source-audit.js";
import {
  SOURCE_LIBRARY,
  type SourceDocument,
} from "../shared/source-library.js";
import {
  paragraphOf,
  searchSourceLibraryForAudit,
  type ParagraphHit,
} from "../shared/source-retrieval.js";
import { assessAxisRisk } from "../shared/axis-risk.js";
import type { AxisObservation } from "../shared/audit.js";
import {
  InvalidParamsError,
  type ResourceDefinition,
  type ToolDefinition,
  type ToolResult,
} from "./protocol.js";

const NO_APPLICABLE_SOURCE_NOTE = "无适用来源，停止结论。";

function zodParse<T>(schema: z.ZodType<T>, raw: unknown, toolName: string): T {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const issues = parsed.error.issues.map((issue) => ({
    path: issue.path.join(".") || "(root)",
    message: issue.message,
  }));
  throw new InvalidParamsError(`${toolName} 参数不合法：${issues.map((i) => `${i.path} ${i.message}`).join("；")}`, {
    issues,
  });
}

/** 两个内容块：人读的中文摘要 + 机读的 JSON。 */
function twoBlocks(summary: string, payload: unknown): ToolResult {
  return {
    content: [
      { type: "text", text: summary },
      { type: "text", text: JSON.stringify(payload, null, 2) },
    ],
  };
}

function failed(text: string, payload?: unknown): ToolResult {
  return {
    isError: true,
    content: [
      { type: "text", text },
      ...(payload === undefined ? [] : [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }]),
    ],
  };
}

function measurementLines(document: SourceDocument): string[] {
  return document.measures.map((measure) => {
    const scope = measure.period ? `${measure.period} ` : "";
    return `${scope}${BASIS_LABELS[measure.basis]} ${measure.value}${measure.unit}`;
  });
}

const searchInput = z.object({
  metric: z.string().nullable().default(null),
  period: z.string().nullable().default(null),
  scope: z.string().nullable().default(null),
  terms: z.array(z.string()).default([]),
  limit: z.number().int().min(1).max(10).default(5),
});

export type SearchOfficialSourcesInput = z.infer<typeof searchInput>;

interface SearchHitPayload {
  sourceId: string;
  title: string;
  publisher: string;
  publishedAt: string;
  url: string;
  kind: SourceDocument["kind"];
  score: number;
  applicableForValue: boolean;
  applicableForTerm: boolean;
  mismatchFields: string[];
  missingFields: string[];
  measures: string[];
  fingerprint: string;
  paragraph: { index: number; total: number; text: string; keywordScore: number; vectorScore: number } | null;
  matchReasons: string[];
}

function hitPayload(hit: ParagraphHit): SearchHitPayload {
  const paragraph = paragraphOf(hit);
  const { document } = hit;
  return {
    sourceId: document.id,
    title: document.title,
    publisher: document.publisher,
    publishedAt: document.publishedAt,
    url: document.url,
    kind: document.kind,
    score: hit.score,
    applicableForValue: hit.applicability.applicableForValue,
    applicableForTerm: hit.applicability.applicableForTerm,
    mismatchFields: [...hit.applicability.mismatchFields],
    missingFields: [...hit.applicability.missingFields],
    measures: measurementLines(document),
    fingerprint: document.fingerprint,
    paragraph: paragraph
      ? {
          index: paragraph.index,
          total: paragraph.total,
          text: paragraph.text,
          keywordScore: paragraph.keywordScore,
          vectorScore: paragraph.vectorScore,
        }
      : null,
    matchReasons: [...hit.matchReasons],
  };
}

export function runSearchOfficialSources(input: SearchOfficialSourcesInput): ToolResult {
  const period = normalizeSourcePeriod(input.period) ?? input.period;
  const query = { metric: input.metric, period, scope: input.scope, terms: [...input.terms] };
  const hits = searchSourceLibraryForAudit(query, SOURCE_LIBRARY, input.limit);

  if (hits.length === 0) {
    return twoBlocks(
      [
        "资料库检索结果：0 条命中。",
        `查询口径：指标「${input.metric ?? "未给出"}」／月份「${period ?? "未给出"}」／范围「${input.scope ?? "未给出"}」。`,
        "本库只收录国家统计局已发布并可公开引用的材料；没有命中就是没有可用来源，" + NO_APPLICABLE_SOURCE_NOTE,
      ].join("\n"),
      { query, total: 0, hits: [] },
    );
  }

  const payloads = hits.map(hitPayload);
  const lines: string[] = [
    `资料库检索结果：${hits.length} 条命中（指标「${input.metric ?? "未给出"}」／月份「${period ?? "未给出"}」／范围「${input.scope ?? "未给出"}」）。`,
  ];
  for (const [index, payload] of payloads.entries()) {
    const usable = payload.applicableForValue ? "可作数值依据" : payload.applicableForTerm ? "仅可解释术语" : "口径不适配";
    lines.push(
      `${index + 1}. ${payload.title}｜${payload.publisher}｜${payload.publishedAt}｜${payload.url}｜${usable}`,
    );
    if (payload.measures.length > 0) lines.push(`   数值：${payload.measures.join("；")}`);
    if (payload.paragraph) {
      lines.push(`   段落 ${payload.paragraph.index}/${payload.paragraph.total}：「${payload.paragraph.text}」`);
    } else {
      lines.push("   段落定位：无（本次未选出具体段落）");
    }
    if (payload.mismatchFields.length > 0) lines.push(`   口径不一致字段：${payload.mismatchFields.join("、")}`);
    if (payload.missingFields.length > 0) lines.push(`   口径缺失字段：${payload.missingFields.join("、")}`);
    lines.push(`   指纹：${payload.fingerprint}`);
  }
  return twoBlocks(lines.join("\n"), { query, total: hits.length, hits: payloads });
}

const verifyInput = z.object({
  claimText: z.string().min(1),
  metric: z.string().nullable().default(null),
  period: z.string().nullable().default(null),
  scope: z.string().nullable().default(null),
  value: z.number().nullable().default(null),
  basis: z.enum(["year-on-year", "month-on-month"]).nullable().default(null),
  kind: z.enum(["direct", "inference", "opinion"]).default("direct"),
});

export type VerifyNumericClaimInput = z.infer<typeof verifyInput>;

interface VerifyPayload {
  claim: SourceClaim & { status: string; statusLabel: string };
  status: string;
  statusLabel: string;
  conclusion: ClaimSourceConclusion | null;
  hits: Array<{ sourceId: string; title: string; url: string; publishedAt: string; applicableForValue: boolean }>;
  excluded: Array<{ sourceId: string; title: string; reason: string }>;
  citationsRejected: Array<{ sourceId: string; reason: string }>;
  noApplicableSource: boolean;
}

export function runVerifyNumericClaim(input: VerifyNumericClaimInput): ToolResult {
  const claim: SourceClaim = {
    claimText: input.claimText,
    metric: input.metric,
    scope: input.scope,
    period: normalizeSourcePeriod(input.period) ?? input.period,
    value: input.value,
    basis: input.basis,
    kind: input.kind,
    fromImage: false,
  };
  const query = claimQueryOf(claim);
  const hits = searchSourceLibraryForAudit(query, SOURCE_LIBRARY, 5);

  // 只为「本次命中且口径适配」的材料生成数值依据引用；不适配的一律不引用。
  const citations: ModelCitation[] = hits
    .filter((hit) => hit.document.kind === "data-release")
    .filter((hit) => evaluateApplicability(query, hit.document).applicableForValue)
    .map((hit) => ({ sourceId: hit.document.id, role: "value-basis" as const, note: null }));

  const noApplicableSource = citations.length === 0;
  const noApplicableSourceReason = noApplicableSource
    ? hits.length === 0
      ? `资料库中没有与「${claim.metric ?? "该指标"}」匹配的发布（本次检索 0 条命中），${NO_APPLICABLE_SOURCE_NOTE}`
      : `本次命中的 ${hits.length} 份材料口径都与该主张不一致，${NO_APPLICABLE_SOURCE_NOTE}`
    : undefined;

  const outcome = auditClaimsAgainstSources({
    claims: [claim],
    citations,
    hits,
    ...(noApplicableSourceReason === undefined ? {} : { noApplicableSourceReason }),
  });
  const conclusion = outcome.conclusions[0] ?? null;
  const status = conclusion?.status ?? "source-pending";
  const statusLabel = CLAIM_STATUS_LABELS[status];
  const cited = new Set(conclusion?.citedSourceIds ?? []);

  const lines: string[] = [];
  lines.push(`主张：「${claim.claimText}」`);
  lines.push(
    `口径：指标 ${claim.metric ?? "未给出"}／月份 ${claim.period ?? "未给出"}／范围 ${claim.scope ?? "未给出"}／`
      + `${claim.basis ? BASIS_LABELS[claim.basis] : "比较方式未给出"}／主张值 ${claim.value === null ? "未给出" : `${claim.value}%`}`
      + `／类型 ${CLAIM_KIND_LABELS[claim.kind]}`,
  );
  lines.push(`结论状态：${status}（${statusLabel}）`);

  if (noApplicableSource) {
    lines.push(`检索：0 条适用来源（命中 ${hits.length} 次，全部口径不适配或不适用）。${NO_APPLICABLE_SOURCE_NOTE}`);
  }
  if (conclusion) {
    lines.push(`判断：${conclusion.summary}`);
    if (conclusion.officialValue !== null) {
      lines.push(
        `官方值 ${conclusion.officialValue}%／主张值 ${conclusion.claimValue === null ? "未给出" : `${conclusion.claimValue}%`}／`
          + `差值 ${conclusion.difference === null ? "无法比较" : `${conclusion.difference} 个百分点`}`,
      );
    }
    for (const reason of conclusion.reasons) lines.push(`依据：${reason}`);
    for (const item of conclusion.unresolved) lines.push(`待补：${item}`);
    if (conclusion.revisionReview) {
      const review = conclusion.revisionReview;
      lines.push(
        `版本复查：${review.fromSourceId} ${review.fromValue}% → ${review.toSourceId} ${review.toValue}%（${review.revisedAt} 官方修订声明：${review.statement}）`,
      );
    }
  }
  for (const hit of outcome.hits) {
    if (!cited.has(hit.document.id)) continue;
    lines.push(`可核查原文：${hit.document.title}（${hit.document.publisher}，${hit.document.publishedAt}）${hit.document.url}`);
  }
  for (const entry of outcome.excluded) lines.push(`已排除：${entry.title}——${entry.reason}`);
  for (const entry of outcome.citationsRejected) lines.push(`引用被拒：${entry.sourceId}——${entry.reason}`);

  const payload: VerifyPayload = {
    claim: { ...claim, status, statusLabel },
    status,
    statusLabel,
    conclusion,
    hits: outcome.hits.map((hit) => ({
      sourceId: hit.document.id,
      title: hit.document.title,
      url: hit.document.url,
      publishedAt: hit.document.publishedAt,
      applicableForValue: evaluateApplicability(query, hit.document).applicableForValue,
    })),
    excluded: outcome.excluded,
    citationsRejected: outcome.citationsRejected,
    noApplicableSource,
  };

  // 口径本身就缺字段（没写比较方式/月份）时，这是入参不足而不是服务失败：正常返回待核对结论。
  return twoBlocks(lines.join("\n"), payload);
}

const axisInput = z.object({
  firstValue: z.number(),
  secondValue: z.number(),
  axisMin: z.number().nullable().default(null),
  axisMax: z.number().nullable().default(null),
  unit: z.string().nullable().default(null),
  axisLabel: z.string().nullable().default(null),
});

export type CheckAxisDistortionInput = z.infer<typeof axisInput>;

export function runCheckAxisDistortion(input: CheckAxisDistortionInput): ToolResult {
  const axis: AxisObservation | null = input.axisMin === null && input.axisMax === null && input.unit === null
    ? null
    : { label: input.axisLabel, min: input.axisMin, max: input.axisMax, unit: input.unit };
  const values: [number, number] = [input.firstValue, input.secondValue];
  const assessment = assessAxisRisk(axis, values, input.axisMin);

  const amplification = assessment.onAxisRatio !== null
    && assessment.fromZeroRatio !== null
    && assessment.fromZeroRatio > 0
    ? Number((assessment.onAxisRatio / assessment.fromZeroRatio).toFixed(2))
    : null;

  const lines: string[] = [
    `纵轴判断：${assessment.level}`,
    `两根柱子：${input.firstValue}${input.unit ?? ""} 与 ${input.secondValue}${input.unit ?? ""}；`
      + `纵轴起点 ${assessment.axisMin === null ? "未知" : assessment.axisMin}，上限 ${assessment.axisMax === null ? "未知" : assessment.axisMax}`,
    `从零起点看高度比 ${assessment.fromZeroRatio === null ? "无法计算" : assessment.fromZeroRatio}；`
      + `按原图轴范围看高度比 ${assessment.onAxisRatio === null ? "较矮的一根贴住基线，无法计算" : assessment.onAxisRatio}；`
      + `视觉放大倍数 ${amplification === null ? "无法计算" : `${amplification} 倍`}`,
    `白话：${assessment.summary}`,
    ...assessment.reasons.map((reason) => `提示：${reason}`),
  ];

  const isError = assessment.level === "needs-confirmation";
  const summary = lines.join("\n");
  const payload = {
    level: assessment.level,
    fromZeroRatio: assessment.fromZeroRatio,
    onAxisRatio: assessment.onAxisRatio,
    amplification,
    heightsOnAxis: assessment.heightsOnAxis,
    heightsFromZero: assessment.heightsFromZero,
    axisMin: assessment.axisMin,
    axisMax: assessment.axisMax,
    unit: assessment.unit,
    summary: assessment.summary,
    reasons: assessment.reasons,
  };

  if (isError) return failed(`${summary}\n需要补充纵轴起点后才能判断。`, payload);
  return twoBlocks(summary, payload);
}

export const searchOfficialSourcesTool: ToolDefinition = {
  name: "search_official_sources",
  title: "检索国家统计局资料库",
  description:
    "在本地冻结的国家统计局资料库里按指标、月份、范围与自由词检索，返回官方链接、发布日期、"
    + "口径适用性（可否作数值依据）、命中的具体段落与内容指纹。不联网、不调用模型。",
  inputSchema: {
    type: "object",
    properties: {
      metric: { type: ["string", "null"], description: "指标全称或常见简称，例如 全国居民消费价格、CPI、社会消费品零售总额" },
      period: { type: ["string", "null"], description: "适用月份，例如 2025-12 或 2025年12月" },
      scope: { type: ["string", "null"], description: "地域或人群，例如 全国" },
      terms: { type: "array", items: { type: "string" }, description: "额外自由词，例如 同比、环比" },
      limit: { type: "number", minimum: 1, maximum: 10, default: 5, description: "返回条数上限" },
    },
    required: [],
    additionalProperties: false,
  },
  parse(raw) {
    return zodParse(searchInput, raw, "search_official_sources");
  },
  call(input) {
    return runSearchOfficialSources(input as SearchOfficialSourcesInput);
  },
};

export const verifyNumericClaimTool: ToolDefinition = {
  name: "verify_numeric_claim",
  title: "核验数值主张",
  description:
    "把一条数值主张（指标＋月份＋范围＋比较方式＋数值）与资料库里的官方发布逐项对照，"
    + "输出一致／不一致／推断依据不足／来源待核对，并给出差值与可核查的官方原文引用。"
    + "缺适用来源时明确停在「无适用来源」，不编造来源。",
  inputSchema: {
    type: "object",
    properties: {
      claimText: { type: "string", description: "主张原文" },
      metric: { type: ["string", "null"], description: "主张声称的指标" },
      period: { type: ["string", "null"], description: "主张声称的月份" },
      scope: { type: ["string", "null"], description: "主张声称的地域或人群" },
      value: { type: ["number", "null"], description: "主张里的数值（百分数点，例如 0.8 表示 0.8%）" },
      basis: {
        type: ["string", "null"],
        enum: ["year-on-year", "month-on-month", null],
        description: "比较方式：year-on-year 同比，month-on-month 环比",
      },
      kind: { type: "string", enum: ["direct", "inference", "opinion"], default: "direct", description: "主张类型" },
    },
    required: ["claimText"],
    additionalProperties: false,
  },
  parse(raw) {
    return zodParse(verifyInput, raw, "verify_numeric_claim");
  },
  call(input) {
    return runVerifyNumericClaim(input as VerifyNumericClaimInput);
  },
};

export const checkAxisDistortionTool: ToolDefinition = {
  name: "check_axis_distortion",
  title: "检查柱状图纵轴是否放大差异",
  description:
    "给定两根柱子的数值与纵轴起点，判断纵轴不从零开始是否放大了视觉差异。"
    + "只提示呈现方式的风险，不判断作者动机，也不据此认定造假。",
  inputSchema: {
    type: "object",
    properties: {
      firstValue: { type: "number", description: "第一根柱子的数值" },
      secondValue: { type: "number", description: "第二根柱子的数值" },
      axisMin: { type: ["number", "null"], description: "纵轴最小值；读不清时留空" },
      axisMax: { type: ["number", "null"], description: "纵轴最大值" },
      unit: { type: ["string", "null"], description: "数值单位，例如 %" },
      axisLabel: { type: ["string", "null"], description: "纵轴标签" },
    },
    required: ["firstValue", "secondValue"],
    additionalProperties: false,
  },
  parse(raw) {
    return zodParse(axisInput, raw, "check_axis_distortion");
  },
  call(input) {
    return runCheckAxisDistortion(input as CheckAxisDistortionInput);
  },
};

export interface LibraryManifestEntry {
  sourceId: string;
  kind: SourceDocument["kind"];
  title: string;
  publisher: string;
  url: string;
  publishedAt: string;
  basis: SourceDocument["basis"];
  aliases: string[];
  measures: Array<{ basis: string; value: number; unit: string; period: string | null; excerpt: string }>;
  fingerprint: string;
  distractor: boolean;
  note: string | null;
  revision: { supersedes: string; revisedAt: string; statement: string } | null;
  supersededBy: { sourceId: string; title: string; publishedAt: string; revisedAt: string } | null;
}

export function buildLibraryManifest(): {
  server: string;
  protocolVersion: string;
  generatedFrom: string;
  sourceCount: number;
  entries: LibraryManifestEntry[];
} {
  const entries = SOURCE_LIBRARY.map((document): LibraryManifestEntry => {
    const superseding = SOURCE_LIBRARY.find((candidate) => candidate.revision?.supersedes === document.id);
    return {
      sourceId: document.id,
      kind: document.kind,
      title: document.title,
      publisher: document.publisher,
      url: document.url,
      publishedAt: document.publishedAt,
      basis: { ...document.basis },
      aliases: [...document.aliases],
      measures: document.measures.map((measure) => ({
        basis: measure.basis,
        value: measure.value,
        unit: measure.unit,
        period: measure.period ?? null,
        excerpt: measure.excerpt,
      })),
      fingerprint: document.fingerprint,
      distractor: document.distractor === true,
      note: document.note ?? null,
      revision: document.revision
        ? { supersedes: document.revision.supersedes, revisedAt: document.revision.revisedAt, statement: document.revision.statement }
        : null,
      supersededBy: superseding?.revision
        ? {
            sourceId: superseding.id,
            title: superseding.title,
            publishedAt: superseding.publishedAt,
            revisedAt: superseding.revision.revisedAt,
          }
        : null,
    };
  });
  return {
    server: "tuzheng-mcp",
    protocolVersion: "2024-11-05",
    generatedFrom: "shared/source-library.ts",
    sourceCount: entries.length,
    entries,
  };
}

export const libraryManifestResource: ResourceDefinition = {
  uri: "tuzheng://library/manifest",
  name: "library-manifest",
  title: "国家统计局资料库清单",
  description:
    "图证资料库全部条目的元数据：官方链接、发布日期、口径、逐月数值、内容指纹，以及官方修订链关系。"
    + "用于确认某条结论引用的到底是哪一份发布。",
  mimeType: "application/json",
  read() {
    return JSON.stringify(buildLibraryManifest(), null, 2);
  },
};

export const mcpTools: readonly ToolDefinition[] = [
  searchOfficialSourcesTool,
  verifyNumericClaimTool,
  checkAxisDistortionTool,
];

export const mcpResources: readonly ResourceDefinition[] = [libraryManifestResource];
