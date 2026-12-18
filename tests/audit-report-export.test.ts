import { describe, expect, it } from "vitest";
import {
  AUDIT_REPORT_BOUNDARY,
  auditReportFileName,
  buildAuditReportHtml,
  buildAuditReportMarkdown,
  buildAuditReportText,
  type AuditReportExportInput,
} from "../web/audit-report-export.js";

function sampleInput(): AuditReportExportInput {
  return {
    imageName: "图内矛盾示例",
    observation: {
      titleOriginal: "年度营收大涨 40%",
      claimedGrowthPercent: 40,
      older: { period: "2024年", value: 80, unit: "万元", evidenceText: "2024年 80万元", valueSource: "preset" },
      newer: { period: "2025年", value: 100, unit: "万元", evidenceText: "2025年 100万元", valueSource: "preset" },
      unreadableItems: [],
      confirmed: true,
      source: "preset-example",
    },
    result: {
      status: "contradictory",
      calculatedGrowthPercent: 25,
      formula: "(100 - 80) / 80 × 100% = 25%",
      summary: "标题声称增长 40%，按已确认数值计算为增长 25%。",
      reasons: ["增长率差值为 15 个百分点，超过容差。"],
    },
    axisRisk: {
      level: "misleading-risk",
      axisMin: 80,
      axisMax: 100,
      unit: "万元",
      heightsOnAxis: [0, 20],
      heightsFromZero: [80, 100],
      fromZeroRatio: 1.25,
      onAxisRatio: null,
      summary: "纵轴起点为 80，不是从 0 开始。",
      reasons: ["非零起点会放大视觉差异。"],
    },
    pixelRulerConclusion: "图上柱高把视觉差距放大了。",
    crossVerdict: null,
    referenceName: null,
  };
}

describe("图内核对报告导出", () => {
  it("纯文本、Markdown 与文件名确定性一致，且包含公式、纵轴评估、标尺结论与边界声明", () => {
    const input = sampleInput();
    const text1 = buildAuditReportText(input);
    const text2 = buildAuditReportText(input);
    expect(text1).toBe(text2);
    expect(text1).toContain("图内矛盾");
    expect(text1).toContain("(100 - 80) / 80 × 100% = 25%");
    expect(text1).toContain("纵轴起点为 80");
    expect(text1).toContain("图上柱高把视觉差距放大了");
    expect(text1).toContain(AUDIT_REPORT_BOUNDARY);
    expect(text1).toMatch(/核对指纹：[0-9a-f]{16}$/);

    const md = buildAuditReportMarkdown(input);
    expect(md).toContain("# 图证 · 图内核对报告");
    expect(md).toContain("## 纵轴呈现方式评估");
    expect(md).toContain("## 像素级柱高标尺");

    const mdName = auditReportFileName(input, "md");
    const htmlName = auditReportFileName(input, "html");
    expect(mdName).toMatch(/^tuzheng-audit-[0-9a-f]{8}\.md$/);
    expect(htmlName).toBe(mdName.replace(/\.md$/, ".html"));
  });

  it("HTML 核稿卡确定性输出、含打印样式并严格转义特殊字符", () => {
    const input = sampleInput();
    input.observation.titleOriginal = "<script>alert('xss')</script> 营收暴涨";
    const html = buildAuditReportHtml(input);
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("@media print");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;");
    expect(html).toContain(AUDIT_REPORT_BOUNDARY);
  });
});

it("手动原图摘录随三种核对单导出，修订摘录后指纹随之变化", () => {
  const input = sampleInput();
  input.observation.source = "manual";
  input.observation.older.evidenceText = "原图 <80> 万元";
  const original = auditReportFileName(input, "md");
  expect(buildAuditReportText(input)).toContain("原图 <80> 万元");
  expect(buildAuditReportHtml(input)).toContain("原图 &lt;80&gt; 万元");
  expect(buildAuditReportMarkdown(input)).toContain("2025年 100万元");
  input.observation.older.evidenceText = "原图 80.0 万元";
  expect(auditReportFileName(input, "md")).not.toBe(original);
});
