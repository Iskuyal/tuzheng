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
export function evidenceFileName(summaryOrBody: string, ext: "json" | "md" | "html"): string {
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHttpUrl(url: string): string {
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : "#";
}

function statusBadgeClass(status: string): string {
  if (status === "source-match") return "is-match";
  if (status === "source-mismatch") return "is-mismatch";
  return "is-pending";
}

/**
 * 生成可离线打开、可打印存档（Ctrl+P）的独立可视化 HTML 核稿卡。
 *
 * 零外部字体、零外部脚本、不含时间戳或随机值：同一份结果与配文永远生成逐字节相同的 HTML 文件，
 * 所有文本与链接均经过严格转义与协议白名单校验。
 */
export function buildAuditEvidenceHtml(input: AuditEvidenceExportInput): string {
  const { fingerprint } = resolveBodyAndFingerprint(input);
  const { result, caption } = input;
  const hitById = new Map(result.hits.map((hit) => [hit.document.id, hit.document]));
  const safeCaption = escapeHtml(caption.trim() || "（未提供）");

  const conclusionCards = result.conclusions.length
    ? result.conclusions.map((conclusion, index) => {
        const statusLabel = CLAIM_STATUS_LABELS[conclusion.status];
        const valueBlock = conclusion.officialValue !== null
          ? `<div class="value-grid"><div><span>配文／图上主张</span><strong>${escapeHtml(conclusion.claimValue === null ? "—" : `${conclusion.claimValue}%`)}</strong></div><div><span>收录来源记载${conclusion.basisLabel ? `（${escapeHtml(conclusion.basisLabel)}）` : ""}</span><strong>${escapeHtml(`${conclusion.officialValue}%`)}</strong></div></div>`
          : "";
        const revisionBlock = conclusion.revisionReview
          ? `<p class="revision-note">版本复查：《${escapeHtml(conclusion.revisionReview.fromTitle)}》${escapeHtml(String(conclusion.revisionReview.fromValue))}% 已被《${escapeHtml(conclusion.revisionReview.toTitle)}》修订为 ${escapeHtml(String(conclusion.revisionReview.toValue))}%。</p>`
          : "";
        const reasonItems = conclusion.reasons.length
          ? `<ul class="reason-list">${conclusion.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>`
          : "";
        const sourceItems = conclusion.citedSourceIds.length
          ? `<ul class="source-list">${conclusion.citedSourceIds.map((id) => {
              const doc = hitById.get(id);
              if (!doc) return `<li>来源 ID：${escapeHtml(id)}</li>`;
              const href = escapeHtml(safeHttpUrl(doc.url));
              return `<li><a href="${href}" target="_blank" rel="noreferrer noopener">${escapeHtml(doc.title)}</a><span>${escapeHtml(doc.publisher)} · ${escapeHtml(doc.publishedAt)}</span></li>`;
            }).join("")}</ul>`
          : "";
        return [
          `<article class="card">`,
          `<div class="card-head"><h3>${index + 1}. ${escapeHtml(conclusion.claimText)}</h3><span class="pill ${statusBadgeClass(conclusion.status)}">${escapeHtml(statusLabel)}</span></div>`,
          `<p class="summary">${escapeHtml(conclusion.summary)}</p>`,
          valueBlock,
          revisionBlock,
          reasonItems,
          sourceItems,
          `</article>`,
        ].filter(Boolean).join("");
      }).join("")
    : `<article class="card"><p class="summary">本次没有形成可用结论。${result.noApplicableSourceReason ? `原因：${escapeHtml(result.noApplicableSourceReason)}` : ""}</p></article>`;

  const guardItems = [
    ...result.citationsRejected.map((item) => `<li><strong>引用驳回 ${escapeHtml(item.sourceId)}</strong>：${escapeHtml(item.reason)}</li>`),
    ...result.excludedSources.map((item) => `<li><strong>排除资料 ${escapeHtml(item.title)}</strong>：${escapeHtml(item.reason)}</li>`),
  ];
  const guardSection = guardItems.length
    ? `<section class="section"><h2>被驳回引用与已排除资料</h2><ul class="guard-list">${guardItems.join("")}</ul></section>`
    : "";

  const suggestionSection = result.captionSuggestion
    ? `<section class="section suggestion-box"><h2>配文修改建议（参考，未自动替换）</h2><div class="suggestion-pair"><div><span>原配文</span><p>${escapeHtml(result.captionSuggestion.caption)}</p></div><div><span>建议配文</span><p class="suggested">${escapeHtml(result.captionSuggestion.suggestedCaption)}</p></div></div>${
      result.captionSuggestion.changes.length
        ? `<ul class="reason-list">${result.captionSuggestion.changes.map((change) => `<li>${escapeHtml(change.original ?? "（原句未定位）")} → ${escapeHtml(change.suggested ?? "（建议删除）")}：${escapeHtml(change.reason)}</li>`).join("")}</ul>`
        : ""
    }</section>`
    : "";

  const traceRows = result.trace.length
    ? `<table><thead><tr><th>轮次</th><th>工具</th><th>状态</th><th>摘要</th></tr></thead><tbody>${result.trace.map((event) => {
        const label = TOOL_LABELS[event.tool] ?? event.tool;
        const summaryText = event.resultSummary || event.detail || "—";
        return `<tr><td>第 ${event.round} 轮</td><td>${escapeHtml(label)}</td><td>${escapeHtml(event.status)}</td><td>${escapeHtml(summaryText)}</td></tr>`;
      }).join("")}</tbody></table>`
    : `<p class="muted">本次无工具调用轨迹记录。</p>`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(SHARE_TITLE)} · 可视化核稿卡</title>
<style>
:root{--ink:#2b3551;--muted:#596174;--paper:#f7f1e6;--canvas:#e9e2d5;--line:#c1c4ce;--line-strong:#7c8194;--teal-pale:#dfe2eb;--red:#a33e2e;--red-pale:#f2dfd1;--amber:#79551f;--amber-pale:#ecdfbf;}
*{box-sizing:border-box;}
body{margin:0;padding:28px 16px;background:var(--canvas);color:#343c4e;font:15px/1.75 "Noto Sans SC","Microsoft YaHei",system-ui,sans-serif;}
.sheet{max-width:860px;margin:0 auto;padding:28px 30px;background:var(--paper);border:1px solid var(--line-strong);border-radius:6px;}
.eyebrow{margin:0 0 6px;color:var(--muted);font-size:12px;letter-spacing:.1em;}
h1{margin:0 0 12px;color:var(--ink);font:600 26px/1.4 "Noto Serif SC",SimSun,serif;}
h2{margin:0 0 12px;color:var(--ink);font:600 18px/1.45 "Noto Serif SC",SimSun,serif;}
h3{margin:0;color:var(--ink);font-size:17px;line-height:1.5;}
.boundary{margin:0 0 16px;padding:12px 14px;border-left:3px solid var(--amber);background:var(--amber-pale);color:var(--ink);font-size:13.5px;}
.meta-row{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 20px;}
.chip{padding:4px 10px;border:1px solid var(--line);border-radius:3px;background:#fffcf7;font-size:12px;color:var(--ink);}
.chip.fp{border-color:var(--ink);background:var(--teal-pale);font-family:ui-monospace,Consolas,monospace;}
.caption-box{margin:0 0 22px;padding:14px 16px;border:1px solid var(--line);border-radius:4px;background:#fffcf7;}
.caption-box span{display:block;color:var(--muted);font-size:12px;margin-bottom:4px;}
.caption-box p{margin:0;color:var(--ink);font-size:16px;}
.section{margin:24px 0 0;padding-top:18px;border-top:1px solid var(--line);}
.card{margin:0 0 14px;padding:16px 18px;border:1px solid var(--line);border-radius:4px;background:#fffcf7;break-inside:avoid;}
.card-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:8px;}
.pill{padding:3px 10px;border-radius:3px;font-size:12px;font-weight:600;white-space:nowrap;}
.pill.is-match{background:var(--teal-pale);color:var(--ink);}
.pill.is-mismatch{background:var(--red-pale);color:var(--red);}
.pill.is-pending{background:var(--amber-pale);color:var(--amber);}
.summary{margin:0 0 10px;}
.value-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:10px 0 12px;}
.value-grid>div{padding:10px 12px;border:1px solid var(--line);border-radius:3px;background:var(--paper);}
.value-grid span{display:block;color:var(--muted);font-size:12px;}
.value-grid strong{display:block;margin-top:4px;color:var(--ink);font:600 22px/1.3 Georgia,serif;}
.revision-note{margin:8px 0;padding:8px 11px;border-left:3px solid var(--amber);background:var(--amber-pale);font-size:13px;}
.reason-list,.source-list,.guard-list{margin:8px 0 0;padding-left:20px;font-size:13.5px;}
.source-list li span{margin-left:8px;color:var(--muted);font-size:12px;}
.source-list a{color:var(--ink);}
.suggestion-box{padding:18px;border:1px solid var(--line);border-radius:4px;background:var(--teal-pale);break-inside:avoid;}
.suggestion-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:10px;}
.suggestion-pair>div{padding:12px;border-radius:3px;background:var(--paper);}
.suggestion-pair span{display:block;color:var(--muted);font-size:12px;margin-bottom:4px;}
.suggestion-pair p{margin:0;}
.suggestion-pair p.suggested{color:var(--ink);font-weight:600;}
table{width:100%;border-collapse:collapse;font-size:13px;background:#fffcf7;}
th,td{padding:8px 10px;border:1px solid var(--line);text-align:left;vertical-align:top;overflow-wrap:anywhere;}
th{background:var(--teal-pale);color:var(--ink);}
.muted{color:var(--muted);font-size:13px;}
.foot{margin-top:26px;padding-top:14px;border-top:1px solid var(--line);color:var(--muted);font-size:12px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;}
@media (max-width:640px){.sheet{padding:18px 16px;}.value-grid,.suggestion-pair{grid-template-columns:1fr;}}
@media print{body{background:#fff;padding:0;}.sheet{border:0;max-width:none;padding:0;background:#fff;}}
</style>
</head>
<body>
<main class="sheet">
<p class="eyebrow">图证 · 图表证据审计台</p>
<h1>${escapeHtml(SHARE_TITLE)} · 可视化核稿卡</h1>
<p class="boundary">${escapeHtml(SHARE_BOUNDARY)}</p>
<div class="meta-row">
<span class="chip fp">摘要指纹：${escapeHtml(fingerprint)}</span>
<span class="chip">模型：${escapeHtml(result.model)}</span>
<span class="chip">轮数：${result.rounds} 轮</span>
<span class="chip">工具调用：${result.toolCallsUsed} 次</span>
<span class="chip">停止原因：${escapeHtml(result.stopReason)}</span>
</div>
<div class="caption-box"><span>核对配文</span><p>${safeCaption}</p></div>
<section class="section"><h2>逐条结论（${result.conclusions.length} 条）</h2>${conclusionCards}</section>
${guardSection}
${suggestionSection}
<section class="section"><h2>工具调用轨迹（${result.trace.length} 条）</h2>${traceRows}</section>
<footer class="foot"><span>摘要指纹：${escapeHtml(fingerprint)}（仅证明正文字节完整，不证明现实世界真伪）</span><span>打印存档：Ctrl+P · 可用图证「摘要指纹验真器」复核</span></footer>
</main>
</body>
</html>
`;
}
