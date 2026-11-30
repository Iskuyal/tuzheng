/**
 * 一键导出结构化审计证据包（JSON 与 Markdown）。
 *
 * 复用 `web/source-share.ts` 与 `shared/source-audit.ts` 的既有标签与 FNV-1a 64 指纹，
 * 不含时间戳或随机数：同一份核验结果与配文永远生成逐字节相同的证据包文件，便于媒体核查与复核归档。
 */
import {
  CLAIM_STATUS_LABELS,
  TOOL_LABELS,
  type SourceInvestigationResult,
} from "../shared/source-audit.js";
import {
  SHARE_BOUNDARY,
  SHARE_TITLE,
  buildShareSummaryBody,
  shareSummaryFingerprint,
} from "./source-share.js";

export interface AuditEvidenceExportInput {
  result: SourceInvestigationResult;
  caption: string;
  /** 可选，已生成好的分享摘要全文；未传时内部用 buildShareSummaryBody 计算正文指纹。 */
  summary?: string;
}

function resolveBodyAndFingerprint(input: AuditEvidenceExportInput): { body: string; fingerprint: string } {
  if (input.summary) {
    const normalized = input.summary.replace(/\r\n?/g, "\n");
    const markerIndex = normalized.lastIndexOf("\n\n摘要指纹：");
    const body = (markerIndex >= 0 ? normalized.slice(0, markerIndex) : normalized).replace(/\n+$/, "");
    return { body, fingerprint: shareSummaryFingerprint(body) };
  }
  const body = buildShareSummaryBody({ result: input.result, caption: input.caption });
  return { body, fingerprint: shareSummaryFingerprint(body) };
}

/** 确定性导出文件名：`tuzheng-evidence-<8 位十六进制指纹>.<ext>`。 */
export function evidenceFileName(summaryOrBody: string, ext: "json" | "md"): string {
  const normalized = summaryOrBody.replace(/\r\n?/g, "\n");
  const markerIndex = normalized.lastIndexOf("\n\n摘要指纹：");
  const body = (markerIndex >= 0 ? normalized.slice(0, markerIndex) : normalized).replace(/\n+$/, "");
  const shortHash = shareSummaryFingerprint(body).slice(0, 8);
  return `tuzheng-evidence-${shortHash}.${ext}`;
}

/** 生成结构化 JSON 审计证据包，含边界声明、摘要指纹、结论、引用、被拒调用、轨迹与改写建议。 */
export function buildAuditEvidenceJson(input: AuditEvidenceExportInput): string {
  const { fingerprint } = resolveBodyAndFingerprint(input);
  const { result, caption } = input;
  const hitById = new Map(result.hits.map((hit) => [hit.document.id, hit.document]));

  const payload = {
    schemaVersion: 1,
    kind: "tuzheng-audit-evidence-pack",
    product: "图证 · 图表证据审计台",
    boundary: SHARE_BOUNDARY,
    summaryFingerprint: fingerprint,
    caption: caption.trim(),
    runMeta: {
      model: result.model,
      rounds: result.rounds,
      toolCallsUsed: result.toolCallsUsed,
      latencyMs: result.latencyMs,
      stopReason: result.stopReason,
      usage: result.usage,
      investigationId: result.investigationId,
      inputFingerprint: result.inputFingerprint,
    },
    conclusions: result.conclusions.map((conclusion) => ({
      claimText: conclusion.claimText,
      claimKind: conclusion.claimKind,
      fromImage: conclusion.fromImage,
      status: conclusion.status,
      statusLabel: CLAIM_STATUS_LABELS[conclusion.status],
      basisLabel: conclusion.basisLabel,
      claimValue: conclusion.claimValue,
      officialValue: conclusion.officialValue,
      difference: conclusion.difference,
      summary: conclusion.summary,
      reasons: conclusion.reasons,
      citedSources: conclusion.citedSourceIds.map((id) => {
        const doc = hitById.get(id);
        return doc
          ? {
              id: doc.id,
              title: doc.title,
              publisher: doc.publisher,
              publishedAt: doc.publishedAt,
              url: doc.url,
              fingerprint: doc.fingerprint,
            }
          : { id };
      }),
      revisionReview: conclusion.revisionReview ?? null,
      supplement: conclusion.supplement,
      unresolved: conclusion.unresolved,
    })),
    acceptedCitations: result.acceptedCitations,
    citationsRejected: result.citationsRejected,
    excludedSources: result.excludedSources,
    trace: result.trace.map((event) => ({
      round: event.round,
      order: event.order,
      tool: event.tool,
      toolLabel: TOOL_LABELS[event.tool] ?? event.tool,
      status: event.status,
      detail: event.detail,
      inputSummary: event.inputSummary,
      resultSummary: event.resultSummary,
      durationMs: event.durationMs,
    })),
    omittedClaims: result.omittedClaims,
    unresolvedItems: result.unresolvedItems,
    captionSuggestion: result.captionSuggestion,
  };

  return `${JSON.stringify(payload, null, 2)}\n`;
}

/** 生成适合人工审阅、新闻核查存档与附带提交的结构化 Markdown 审计证据包。 */
export function buildAuditEvidenceMarkdown(input: AuditEvidenceExportInput): string {
  const { fingerprint } = resolveBodyAndFingerprint(input);
  const { result, caption } = input;
  const hitById = new Map(result.hits.map((hit) => [hit.document.id, hit.document]));
  const lines: string[] = [
    `# ${SHARE_TITLE}（结构化证据包）`,
    "",
    `> ${SHARE_BOUNDARY}`,
    "",
    `- 摘要指纹：${fingerprint}`,
    `- 配文原文：${caption.trim() || "（未提供）"}`,
    `- 运行信息：模型 ${result.model} · ${result.rounds} 轮 · 工具调用 ${result.toolCallsUsed} 次`,
    `- 停止原因：${result.stopReason}`,
    "",
    `## 逐条结论（${result.conclusions.length} 条）`,
    "",
  ];

  if (!result.conclusions.length) {
    lines.push("本次没有形成可用结论。");
    if (result.noApplicableSourceReason) lines.push(`原因：${result.noApplicableSourceReason}`);
    lines.push("");
  }

  result.conclusions.forEach((conclusion, index) => {
    lines.push(`### ${index + 1}. ${conclusion.claimText}`);
    lines.push("");
    lines.push(`- 判定状态：${CLAIM_STATUS_LABELS[conclusion.status]}（${conclusion.status}）`);
    lines.push(`- 结论说明：${conclusion.summary}`);
    if (conclusion.officialValue !== null) {
      lines.push(
        `- 数值对照：主张 ${conclusion.claimValue ?? "—"}% vs 来源 ${conclusion.officialValue}%`
        + `${conclusion.basisLabel ? `（${conclusion.basisLabel}）` : ""}`,
      );
    }
    if (conclusion.revisionReview) {
      const review = conclusion.revisionReview;
      lines.push(`- 版本复查：《${review.fromTitle}》${review.fromValue}% 已被《${review.toTitle}》修订为 ${review.toValue}%`);
    }
    for (const reason of conclusion.reasons) lines.push(`- 依据：${reason}`);
    for (const sourceId of conclusion.citedSourceIds) {
      const doc = hitById.get(sourceId);
      if (doc) lines.push(`- 官方来源：${doc.title}（${doc.publisher}，${doc.publishedAt}） ${doc.url}`);
      else lines.push(`- 官方来源：${sourceId}`);
    }
    lines.push("");
  });

  if (result.citationsRejected.length || result.excludedSources.length) {
    lines.push("## 被驳回引用与已排除资料", "");
    for (const rejected of result.citationsRejected) {
      lines.push(`- 引用驳回 ${rejected.sourceId}：${rejected.reason}`);
    }
    for (const excluded of result.excludedSources) {
      lines.push(`- 排除资料 ${excluded.sourceId}（${excluded.title}）：${excluded.reason}`);
    }
    lines.push("");
  }

  lines.push(`## 工具调用轨迹（${result.trace.length} 条）`, "");
  if (!result.trace.length) {
    lines.push("本次无工具调用轨迹记录。", "");
  } else {
    lines.push("| 轮次 | 工具 | 状态 | 摘要 |", "| --- | --- | --- | --- |");
    for (const event of result.trace) {
      const toolName = TOOL_LABELS[event.tool] ?? event.tool;
      const summaryCell = (event.resultSummary || event.detail || "—").replace(/\|/g, "\\|").replace(/\s+/g, " ");
      lines.push(`| 第 ${event.round} 轮 | ${toolName} | ${event.status} | ${summaryCell} |`);
    }
    lines.push("");
  }

  if (result.captionSuggestion) {
    lines.push("## 配文修改建议（模型或程序参考，尚未采用）", "");
    lines.push(`- 建议配文：${result.captionSuggestion.suggestedCaption}`);
    for (const change of result.captionSuggestion.changes) {
      lines.push(`- ${change.original ?? "（原句未定位）"} → ${change.suggested ?? "（建议删除）"}：${change.reason}`);
    }
    lines.push("");
  }

  lines.push("---", "", `摘要指纹：${fingerprint}`, "（指纹只证明正文字节完整，不证明现实世界内容正确或转发者身份。）", "");
  return lines.join("\n");
}
