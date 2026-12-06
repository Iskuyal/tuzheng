/**
 * 单篇文章多图核查清单（纯逻辑 + 汇总导出，0 次模型调用，0 外部依赖）。
 *
 * 面向审阅长文推文或行业研报的媒体编辑与普通读者：在一次会话里管理多张图表截图，
 * 逐张跟踪核查状态、公式与备注，最终一键导出整篇文章的「图文体检总表」（Markdown / 离线可打印 HTML）。
 */

export const ARTICLE_BATCH_MAX = 12;
export const ARTICLE_BATCH_BOUNDARY =
  "本总表汇总单次会话中多张截图的图内自洽与呈现方式核对记录，不核实现实数据真伪，也不替代官方原始资料核验。";

export type BatchItemStatus =
  | "pending"
  | "consistent"
  | "contradictory"
  | "misleading-risk"
  | "needs-confirmation";

export const BATCH_STATUS_LABELS: Record<BatchItemStatus, string> = {
  pending: "待核查",
  consistent: "图内一致",
  contradictory: "图内矛盾",
  "misleading-risk": "视觉风险",
  "needs-confirmation": "待确认",
};

export interface BatchExportItem {
  id: string;
  name: string;
  status: BatchItemStatus;
  summary: string;
  formula: string | null;
  note: string;
}

export interface BatchStats {
  total: number;
  checked: number;
  pending: number;
  consistent: number;
  contradictory: number;
  misleadingRisk: number;
  needsConfirmation: number;
}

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

export function summarizeBatchStats(items: readonly BatchExportItem[]): BatchStats {
  const stats: BatchStats = {
    total: items.length,
    checked: 0,
    pending: 0,
    consistent: 0,
    contradictory: 0,
    misleadingRisk: 0,
    needsConfirmation: 0,
  };
  for (const item of items) {
    if (item.status === "pending") {
      stats.pending += 1;
      continue;
    }
    stats.checked += 1;
    if (item.status === "consistent") stats.consistent += 1;
    else if (item.status === "contradictory") stats.contradictory += 1;
    else if (item.status === "misleading-risk") stats.misleadingRisk += 1;
    else stats.needsConfirmation += 1;
  }
  return stats;
}

export function buildArticleBatchMarkdown(articleTitle: string, items: readonly BatchExportItem[]): string {
  const title = articleTitle.trim() || "未命名文章／报告";
  const stats = summarizeBatchStats(items);
  const lines: string[] = [
    `# 图证 · 多图核查体检总表：${title}`,
    "",
    `> ${ARTICLE_BATCH_BOUNDARY}`,
    "",
    `- 收录图表：${stats.total} 张（已核查 ${stats.checked} 张 · 待核查 ${stats.pending} 张）`,
    `- 分布统计：图内矛盾 ${stats.contradictory} · 视觉风险 ${stats.misleadingRisk} · 待确认 ${stats.needsConfirmation} · 图内一致 ${stats.consistent}`,
    "",
    "## 逐图核查明细",
    "",
  ];

  if (!items.length) {
    lines.push("清单暂无图表记录。", "");
  } else {
    lines.push("| 序号 | 图表名称 | 状态 | 结论与公式 | 备注 |", "| --- | --- | --- | --- | --- |");
    items.forEach((item, index) => {
      const clean = (text: string) => text.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim() || "—";
      const detail = [item.summary.trim(), item.formula?.trim() ? `公式：${item.formula.trim()}` : ""]
        .filter(Boolean)
        .join("；");
      lines.push(
        `| ${index + 1} | ${clean(item.name)} | ${BATCH_STATUS_LABELS[item.status]} | ${clean(detail)} | ${clean(item.note)} |`,
      );
    });
    lines.push("");
  }

  const body = lines.join("\n");
  const fingerprint = fnv1a64Hex(body);
  return `${body}---\n\n总表指纹：${fingerprint}\n`;
}

export function articleBatchFileName(
  articleTitle: string,
  items: readonly BatchExportItem[],
  ext: "md" | "html",
): string {
  const shortHash = fnv1a64Hex(buildArticleBatchMarkdown(articleTitle, items)).slice(0, 8);
  return `tuzheng-article-audit-${shortHash}.${ext}`;
}

function statusPillClass(status: BatchItemStatus): string {
  if (status === "consistent") return "is-ok";
  if (status === "contradictory") return "is-conflict";
  if (status === "misleading-risk" || status === "needs-confirmation") return "is-warn";
  return "is-pending";
}

export function buildArticleBatchHtml(articleTitle: string, items: readonly BatchExportItem[]): string {
  const title = articleTitle.trim() || "未命名文章／报告";
  const stats = summarizeBatchStats(items);
  const fingerprint = fnv1a64Hex(buildArticleBatchMarkdown(articleTitle, items));

  const rowsHtml = items.length
    ? items.map((item, index) => `<tr>
<td>${index + 1}</td>
<td><strong>${escapeHtml(item.name)}</strong></td>
<td><span class="pill ${statusPillClass(item.status)}">${escapeHtml(BATCH_STATUS_LABELS[item.status])}</span></td>
<td>${escapeHtml(item.summary || "尚未填写核查结论")}${item.formula ? `<div class="formula">${escapeHtml(item.formula)}</div>` : ""}</td>
<td>${escapeHtml(item.note || "—")}</td>
</tr>`).join("")
    : `<tr><td colspan="5">清单暂无图表记录。</td></tr>`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>图证 · 多图核查体检总表</title>
<style>
:root{--ink:#2b3551;--muted:#596174;--paper:#f7f1e6;--canvas:#e9e2d5;--line:#c1c4ce;--line-strong:#7c8194;--teal-pale:#dfe2eb;--red:#a33e2e;--red-pale:#f2dfd1;--amber:#79551f;--amber-pale:#ecdfbf;}
*{box-sizing:border-box;}
body{margin:0;padding:28px 16px;background:var(--canvas);color:#343c4e;font:15px/1.75 "Noto Sans SC","Microsoft YaHei",system-ui,sans-serif;}
.sheet{max-width:920px;margin:0 auto;padding:28px 30px;background:var(--paper);border:1px solid var(--line-strong);border-radius:6px;}
.eyebrow{margin:0 0 6px;color:var(--muted);font-size:12px;letter-spacing:.1em;}
h1{margin:0 0 12px;color:var(--ink);font:600 25px/1.4 "Noto Serif SC",SimSun,serif;}
.boundary{margin:0 0 18px;padding:12px 14px;border-left:3px solid var(--amber);background:var(--amber-pale);color:var(--ink);font-size:13.5px;}
.stats{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 18px;}
.chip{padding:4px 10px;border:1px solid var(--line);border-radius:3px;background:#fffcf7;font-size:12.5px;color:var(--ink);}
.chip.conflict{border-color:var(--red);background:var(--red-pale);color:var(--red);}
.chip.warn{border-color:var(--amber);background:var(--amber-pale);color:var(--amber);}
table{width:100%;border-collapse:collapse;background:#fffcf7;font-size:13.5px;}
th,td{padding:10px 11px;border:1px solid var(--line);text-align:left;vertical-align:top;overflow-wrap:anywhere;}
th{background:var(--teal-pale);color:var(--ink);}
.pill{display:inline-block;padding:2px 8px;border-radius:3px;font-size:12px;font-weight:600;white-space:nowrap;}
.pill.is-ok{background:var(--teal-pale);color:var(--ink);}
.pill.is-conflict{background:var(--red-pale);color:var(--red);}
.pill.is-warn{background:var(--amber-pale);color:var(--amber);}
.pill.is-pending{background:var(--canvas);color:var(--muted);}
.formula{margin-top:6px;padding:4px 8px;border-radius:3px;background:var(--teal-pale);font-family:ui-monospace,Consolas,monospace;font-size:12px;color:var(--ink);}
.foot{margin-top:22px;padding-top:14px;border-top:1px solid var(--line);color:var(--muted);font-size:12px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;}
@media print{body{background:#fff;padding:0;}.sheet{border:0;max-width:none;padding:0;background:#fff;}}
</style>
</head>
<body>
<main class="sheet">
<p class="eyebrow">图证 · 长文多图核查汇总</p>
<h1>${escapeHtml(title)}</h1>
<p class="boundary">${escapeHtml(ARTICLE_BATCH_BOUNDARY)}</p>
<div class="stats">
<span class="chip">共 ${stats.total} 张图表</span>
<span class="chip">已核查 ${stats.checked} / 待核查 ${stats.pending}</span>
<span class="chip conflict">图内矛盾 ${stats.contradictory}</span>
<span class="chip warn">视觉风险 ${stats.misleadingRisk} · 待确认 ${stats.needsConfirmation}</span>
<span class="chip">图内一致 ${stats.consistent}</span>
</div>
<table>
<thead><tr><th>#</th><th>图表</th><th>状态</th><th>核查结论与公式</th><th>人工备注</th></tr></thead>
<tbody>${rowsHtml}</tbody>
</table>
<footer class="foot"><span>总表指纹：${escapeHtml(fingerprint)}</span><span>打印存档：Ctrl+P · 仅代表本组截图图内自洽检查汇总</span></footer>
</main>
</body>
</html>
`;
}
