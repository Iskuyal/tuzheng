/**
 * 图内检查报告导出（纯文本摘要、Markdown、可打印离线 HTML 核稿卡）。
 *
 * 面向只有截图的普通读者：把已确认的图内算术结论、纵轴误读评估、像素柱高标尺结论
 * 与跨图一致性对照整理成可复制、可归档的确定性报告，始终明确保留「仅限图内检查」边界。
 */
import type { AuditObservation, AuditResult, AuditStatus } from "../shared/audit.js";
import type { AxisRiskAssessment } from "../shared/axis-risk.js";
import type { CrossImageVerdict } from "../shared/cross-image.js";

export const AUDIT_REPORT_BOUNDARY =
  "判断范围止于本张截图：仅核对标题声称与已确认的图中数字是否自洽，不核实现实数据真伪，也不推断制作者动机。";

export interface AuditReportExportInput {
  imageName: string;
  observation: AuditObservation;
  result: AuditResult;
  axisRisk?: AxisRiskAssessment | null;
  pixelRulerConclusion?: string | null;
  crossVerdict?: CrossImageVerdict | null;
  referenceName?: string | null;
}

const STATUS_LABELS: Record<AuditStatus, string> = {
  consistent: "图内一致",
  contradictory: "图内矛盾",
  "needs-confirmation": "仍待确认",
};

const AXIS_LABELS: Record<AxisRiskAssessment["level"], string> = {
  ok: "从零起点差异不大",
  "misleading-risk": "可能误读（纵轴截断或放大）",
  "needs-confirmation": "需要确认轴范围",
};

const CROSS_LABELS: Record<CrossImageVerdict["status"], string> = {
  consistent: "跨图一致",
  contradictory: "跨图矛盾",
  "needs-confirmation": "跨图待确认",
};

function fnv1a64Hex(text: string): string {
  const bytes = new TextEncoder().encode(text.replace(/\r\n?/g, "\n"));
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatPointLine(label: string, point: AuditObservation["older"]): string {
  const period = point.period?.trim() || "时间未读清";
  const value = point.value === null ? "未读清" : `${point.value}${point.unit ? ` ${point.unit}` : ""}`;
  return `${label}：${period} · ${value}`;
}

function manualExcerpts(observation: AuditObservation): string[] {
  if (observation.source !== "manual") return [];
  return [
    `较早读数原图摘录：${observation.older.evidenceText?.trim() || "未填写"}`,
    `较新读数原图摘录：${observation.newer.evidenceText?.trim() || "未填写"}`,
  ];
}

export function buildAuditReportText(input: AuditReportExportInput): string {
  const { imageName, observation, result, axisRisk, pixelRulerConclusion, crossVerdict, referenceName } = input;
  const lines: string[] = [
    `图证 · 图内核对摘要（${STATUS_LABELS[result.status]}）`,
    `对象：${imageName.trim() || "用户上传截图"}`,
    `标题原文：${observation.titleOriginal?.trim() || "未读清"}`,
    `图内结论：${result.summary}`,
  ];
  if (observation.source === "manual") lines.push("读数来源：用户手动录入并确认");
  if (result.formula) lines.push(`验算公式：${result.formula}`);
  lines.push(formatPointLine("较早数值", observation.older));
  lines.push(formatPointLine("较新数值", observation.newer));
  lines.push(...manualExcerpts(observation));
  for (const reason of result.reasons) lines.push(`依据：${reason}`);
  if (axisRisk) lines.push(`纵轴评估（${AXIS_LABELS[axisRisk.level]}）：${axisRisk.summary}`);
  if (pixelRulerConclusion?.trim()) lines.push(`像素柱高标尺：${pixelRulerConclusion.trim()}`);
  if (crossVerdict) {
    const refText = referenceName?.trim() ? `（对照 ${referenceName.trim()}）` : "";
    lines.push(`跨图核对${refText}：${CROSS_LABELS[crossVerdict.status]} · ${crossVerdict.summary}`);
  }
  lines.push(`使用边界：${AUDIT_REPORT_BOUNDARY}`);
  const body = lines.join("\n");
  return `${body}\n核对指纹：${fnv1a64Hex(body)}`;
}

export function auditReportFileName(input: AuditReportExportInput, ext: "md" | "html"): string {
  const shortHash = fnv1a64Hex(buildAuditReportText(input)).slice(0, 8);
  return `tuzheng-audit-${shortHash}.${ext}`;
}

export function buildAuditReportMarkdown(input: AuditReportExportInput): string {
  const { imageName, observation, result, axisRisk, pixelRulerConclusion, crossVerdict, referenceName } = input;
  const fingerprint = fnv1a64Hex(buildAuditReportText(input));
  const lines: string[] = [
    `# 图证 · 图内核对报告（${STATUS_LABELS[result.status]}）`,
    "",
    `> ${AUDIT_REPORT_BOUNDARY}`,
    "",
    `- 核对对象：${imageName.trim() || "用户上传截图"}`,
    `- 读数来源：${observation.source === "manual" ? "用户手动录入并确认" : observation.source === "vision-model" ? "模型读取后经用户确认" : "团队自制预置样例"}`,
    `- 标题原文：${observation.titleOriginal?.trim() || "未读清"}`,
    `- 图内结论：${result.summary}`,
  ];
  if (result.formula) lines.push(`- 验算公式：${result.formula}`);
  lines.push(`- ${formatPointLine("较早数值", observation.older)}`);
  lines.push(`- ${formatPointLine("较新数值", observation.newer)}`);
  for (const excerpt of manualExcerpts(observation)) lines.push(`- ${escapeHtml(excerpt)}`);
  lines.push("");

  if (result.reasons.length) {
    lines.push("## 判定说明", "");
    for (const reason of result.reasons) lines.push(`- ${reason}`);
    lines.push("");
  }

  if (axisRisk) {
    lines.push("## 纵轴呈现方式评估", "", `- 风险等级：${AXIS_LABELS[axisRisk.level]}`, `- 说明：${axisRisk.summary}`);
    for (const reason of axisRisk.reasons) lines.push(`- 细节：${reason}`);
    lines.push("");
  }

  if (pixelRulerConclusion?.trim()) {
    lines.push("## 像素级柱高标尺", "", `- ${pixelRulerConclusion.trim()}`, "");
  }

  if (crossVerdict) {
    lines.push("## 跨图一致性对照", "");
    if (referenceName?.trim()) lines.push(`- 对照图：${referenceName.trim()}`);
    lines.push(`- 结论：${CROSS_LABELS[crossVerdict.status]} · ${crossVerdict.summary}`);
    for (const reason of crossVerdict.reasons) lines.push(`- 说明：${reason}`);
    lines.push("");
  }

  lines.push("---", "", `核对指纹：${fingerprint}`, "");
  return lines.join("\n");
}

function badgeClass(status: AuditStatus): string {
  if (status === "consistent") return "is-ok";
  if (status === "contradictory") return "is-conflict";
  return "is-pending";
}

export function buildAuditReportHtml(input: AuditReportExportInput): string {
  const { imageName, observation, result, axisRisk, pixelRulerConclusion, crossVerdict, referenceName } = input;
  const fingerprint = fnv1a64Hex(buildAuditReportText(input));
  const titleText = observation.titleOriginal?.trim() || "未读清";
  const reasonsHtml = result.reasons.length
    ? `<ul class="list">${result.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>`
    : "";
  const axisSection = axisRisk
    ? `<section class="section"><h2>纵轴呈现方式评估</h2><p><strong>${escapeHtml(AXIS_LABELS[axisRisk.level])}</strong>：${escapeHtml(axisRisk.summary)}</p>${
      axisRisk.reasons.length ? `<ul class="list">${axisRisk.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>` : ""
    }</section>`
    : "";
  const pixelSection = pixelRulerConclusion?.trim()
    ? `<section class="section"><h2>像素级柱高标尺</h2><p>${escapeHtml(pixelRulerConclusion.trim())}</p></section>`
    : "";
  const crossSection = crossVerdict
    ? `<section class="section"><h2>跨图一致性对照${referenceName?.trim() ? `（对照 ${escapeHtml(referenceName.trim())}）` : ""}</h2><p><strong>${escapeHtml(CROSS_LABELS[crossVerdict.status])}</strong>：${escapeHtml(crossVerdict.summary)}</p>${
      crossVerdict.reasons.length ? `<ul class="list">${crossVerdict.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>` : ""
    }</section>`
    : "";

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>图证 · 图内核对卡</title>
<style>
:root{--ink:#2b3551;--muted:#596174;--paper:#f7f1e6;--canvas:#e9e2d5;--line:#c1c4ce;--line-strong:#7c8194;--teal-pale:#dfe2eb;--red:#a33e2e;--red-pale:#f2dfd1;--amber:#79551f;--amber-pale:#ecdfbf;}
*{box-sizing:border-box;}
body{margin:0;padding:28px 16px;background:var(--canvas);color:#343c4e;font:15px/1.75 "Noto Sans SC","Microsoft YaHei",system-ui,sans-serif;}
.sheet{max-width:780px;margin:0 auto;padding:28px 30px;background:var(--paper);border:1px solid var(--line-strong);border-radius:6px;}
.eyebrow{margin:0 0 6px;color:var(--muted);font-size:12px;letter-spacing:.1em;}
.head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px;}
h1{margin:0;color:var(--ink);font:600 25px/1.4 "Noto Serif SC",SimSun,serif;}
h2{margin:0 0 10px;color:var(--ink);font:600 17px/1.45 "Noto Serif SC",SimSun,serif;}
.pill{padding:4px 12px;border-radius:3px;font-size:13px;font-weight:600;white-space:nowrap;}
.pill.is-ok{background:var(--teal-pale);color:var(--ink);}
.pill.is-conflict{background:var(--red-pale);color:var(--red);}
.pill.is-pending{background:var(--amber-pale);color:var(--amber);}
.boundary{margin:0 0 18px;padding:12px 14px;border-left:3px solid var(--amber);background:var(--amber-pale);color:var(--ink);font-size:13.5px;}
.summary-card{padding:16px 18px;border:1px solid var(--line);border-radius:4px;background:#fffcf7;}
.summary-title{margin:0 0 10px;color:var(--ink);font-size:18px;font-weight:600;}
.formula{margin:10px 0;padding:10px 12px;border-radius:3px;background:var(--teal-pale);color:var(--ink);font-family:ui-monospace,Consolas,monospace;font-size:13.5px;overflow-wrap:anywhere;}
.points{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:14px;}
.points>div{padding:11px 13px;border:1px solid var(--line);border-radius:3px;background:var(--paper);}
.points span{display:block;color:var(--muted);font-size:12px;}
.points strong{display:block;margin-top:4px;color:var(--ink);font-size:17px;}
.section{margin-top:20px;padding-top:16px;border-top:1px solid var(--line);break-inside:avoid;}
.list{margin:8px 0 0;padding-left:20px;font-size:14px;}
.foot{margin-top:24px;padding-top:14px;border-top:1px solid var(--line);color:var(--muted);font-size:12px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;}
@media (max-width:600px){.sheet{padding:18px 16px;}.points{grid-template-columns:1fr;}}
@media print{body{background:#fff;padding:0;}.sheet{border:0;max-width:none;padding:0;background:#fff;}}
</style>
</head>
<body>
<main class="sheet">
<p class="eyebrow">图证 · 单图图内审计卡</p>
<div class="head">
<h1>${escapeHtml(imageName.trim() || "用户上传截图")}</h1>
<span class="pill ${badgeClass(result.status)}">${escapeHtml(STATUS_LABELS[result.status])}</span>
</div>
<p class="boundary">${escapeHtml(AUDIT_REPORT_BOUNDARY)}</p>
${observation.source === "manual" ? "<p>读数来源：用户手动录入并确认</p>" : ""}
<section class="summary-card">
<p class="eyebrow">图上标题原文</p>
<p class="summary-title">${escapeHtml(titleText)}</p>
<p>${escapeHtml(result.summary)}</p>
${result.formula ? `<p class="formula">验算公式：${escapeHtml(result.formula)}</p>` : ""}
<div class="points">
<div><span>较早数值（已确认）</span><strong>${escapeHtml(formatPointLine("读数", observation.older).replace(/^读数：/, ""))}</strong></div>
<div><span>较新数值（已确认）</span><strong>${escapeHtml(formatPointLine("读数", observation.newer).replace(/^读数：/, ""))}</strong></div>
</div>
${manualExcerpts(observation).map(line => `<p>${escapeHtml(line)}</p>`).join("")}
${reasonsHtml}
</section>
${axisSection}
${pixelSection}
${crossSection}
<footer class="foot"><span>核对指纹：${escapeHtml(fingerprint)}</span><span>打印存档：Ctrl+P · 仅代表本张截图图内自洽核对</span></footer>
</main>
</body>
</html>
`;
}
