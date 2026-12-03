import { describe, expect, it } from "vitest";
import type { SourceInvestigationResult } from "../shared/source-audit.js";
import { SOURCE_LIBRARY } from "../shared/source-library.js";
import { buildShareSummary, SHARE_BOUNDARY, shareSummaryFingerprint } from "../web/source-share.js";
import {
  buildAuditEvidenceHtml,
  buildAuditEvidenceJson,
  buildAuditEvidenceMarkdown,
  evidenceFileName,
} from "../web/audit-evidence-export.js";

function sampleResult(): SourceInvestigationResult {
  const doc = SOURCE_LIBRARY.find((entry) => entry.id === "stats-cpi-2025-12")!;
  return {
    model: "stub-audit-model",
    latencyMs: 320,
    rounds: 2,
    stopReason: "完成逐条核对。",
    trace: [
      {
        round: 1,
        order: 1,
        detail: "检索 CPI 依据",
        tool: "search_official_sources",
        status: "ok",
        inputSummary: "全国居民消费价格 2025-12",
        resultSummary: "命中 CPI 2025-12",
        durationMs: 12,
      },
      {
        round: 2,
        order: 2,
        detail: "汇总结论",
        tool: "report_source_audit",
        status: "ok",
        inputSummary: "1 条主张",
        resultSummary: "汇总 1 条结论",
        durationMs: 8,
      },
    ],
    claims: [],
    conclusions: [{
      claimText: "2025 年 12 月 CPI 环比上涨 0.8%",
      claimKind: "direct",
      fromImage: false,
      status: "source-mismatch",
      summary: "配文写环比 0.8%，官方记载为 0.2%。",
      basisLabel: "环比",
      claimValue: 0.8,
      officialValue: 0.2,
      difference: 0.6,
      citedSourceIds: [doc.id],
      reasons: ["12月份，全国居民消费价格环比上涨0.2%。"],
      unresolved: [],
      parts: [],
      origin: {
        fromImage: false,
        originText: "2025 年 12 月 CPI 环比上涨 0.8%。",
        traceable: true,
        coverage: 1,
        matchedRun: "2025 年 12 月 CPI 环比上涨 0.8%",
        note: null,
      },
      periodNote: null,
      supplement: null,
    }],
    citations: [{ sourceId: doc.id, role: "value-basis", note: "环比数值核对" }],
    acceptedCitations: [{ sourceId: doc.id, role: "value-basis", note: "环比数值核对" }],
    citationsRejected: [{ sourceId: "fake-source-999", reason: "不在本次检索命中内" }],
    hits: [{
      document: doc,
      score: 9.2,
      matchReasons: ["指标匹配"],
      applicability: { applicableForValue: true, applicableForTerm: false, mismatchFields: [], missingFields: [] },
    }],
    excludedSources: [],
    unresolvedItems: [],
    noApplicableSourceReason: null,
    clarification: null,
    toolCallsUsed: 2,
    usage: { inputTokens: 120, outputTokens: 80 },
    omittedClaims: [],
    captionCoverage: 1,
    captionCoverageNote: null,
    supplement: null,
    conclusionChanges: null,
    captionSuggestion: {
      caption: "2025 年 12 月 CPI 环比上涨 0.8%。",
      suggestedCaption: "2025 年 12 月 CPI 环比上涨 0.2%。",
      changes: [{
        claimText: "2025 年 12 月 CPI 环比上涨 0.8%",
        original: "0.8%",
        suggested: "0.2%",
        kind: "replace-value",
        reason: "对照国家统计局发布改为环比 0.2%",
        sourceIds: [doc.id],
        status: "source-mismatch",
        origin: "program",
        applied: true,
        rejectedReason: null,
      }],
      rejectedProposals: [],
      notes: [],
      fingerprint: "abcdef0123456789",
    },
    investigationId: "inv-test-1",
    inputFingerprint: "in-fp-1",
  };
}

describe("结构化审计证据包导出", () => {
  const result = sampleResult();
  const caption = "2025 年 12 月 CPI 环比上涨 0.8%。";
  const summary = buildShareSummary({ result, caption });

  it("evidenceFileName 确定性抽取摘要正文前 8 位指纹", () => {
    const mdName = evidenceFileName(summary, "md");
    const jsonName = evidenceFileName(summary, "json");
    expect(mdName).toMatch(/^tuzheng-evidence-[0-9a-f]{8}\.md$/);
    expect(jsonName).toBe(mdName.replace(/\.md$/, ".json"));
    expect(evidenceFileName(summary, "md")).toBe(mdName);
  });

  it("buildAuditEvidenceJson 输出合法且确定性的 JSON，含边界、结论、官方链接、被驳回引用与轨迹", () => {
    const first = buildAuditEvidenceJson({ result, caption, summary });
    const second = buildAuditEvidenceJson({ result, caption, summary });
    expect(first).toBe(second);

    const parsed = JSON.parse(first) as {
      schemaVersion: number;
      boundary: string;
      summaryFingerprint: string;
      conclusions: Array<{ status: string; citedSources: Array<{ url?: string }> }>;
      citationsRejected: Array<{ sourceId: string }>;
      trace: Array<{ tool: string; toolLabel: string }>;
    };
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.boundary).toBe(SHARE_BOUNDARY);
    expect(parsed.summaryFingerprint).toMatch(/^[0-9a-f]{16}$/);
    expect(parsed.conclusions[0].status).toBe("source-mismatch");
    expect(parsed.conclusions[0].citedSources[0].url).toContain("https://www.stats.gov.cn/");
    expect(parsed.citationsRejected[0].sourceId).toBe("fake-source-999");
    expect(parsed.trace).toHaveLength(2);
  });

  it("buildAuditEvidenceMarkdown 包含标题、边界声明、数值对照、轨迹表与一致的摘要指纹", () => {
    const md = buildAuditEvidenceMarkdown({ result, caption, summary });
    const body = summary.split("\n\n摘要指纹：")[0];
    const fp = shareSummaryFingerprint(body);
    expect(md).toContain("结构化证据包");
    expect(md).toContain(SHARE_BOUNDARY);
    expect(md).toContain(`摘要指纹：${fp}`);
    expect(md).toContain("https://www.stats.gov.cn/");
    expect(md).toContain("fake-source-999");
    expect(md).toContain("| 第 1 轮 |");
    expect(md).toContain("2025 年 12 月 CPI 环比上涨 0.2%。");
  });

  it("buildAuditEvidenceHtml 生成确定性离线核稿卡，并严格转义 HTML 与危险链接协议", () => {
    const htmlName = evidenceFileName(summary, "html");
    expect(htmlName).toMatch(/^tuzheng-evidence-[0-9a-f]{8}\.html$/);

    const first = buildAuditEvidenceHtml({ result, caption, summary });
    const second = buildAuditEvidenceHtml({ result, caption, summary });
    expect(first).toBe(second);

    const body = summary.split("\n\n摘要指纹：")[0];
    const fp = shareSummaryFingerprint(body);
    expect(first).toContain("<!doctype html>");
    expect(first).toContain("@media print");
    expect(first).toContain(SHARE_BOUNDARY);
    expect(first).toContain(`摘要指纹：${fp}`);
    expect(first).toContain("https://www.stats.gov.cn/");
    expect(first).toContain("fake-source-999");

    const xssResult = sampleResult();
    xssResult.hits[0].document = { ...xssResult.hits[0].document, url: "javascript:alert(1)" };
    const xssHtml = buildAuditEvidenceHtml({
      result: xssResult,
      caption: "<script>alert('xss')</script>",
    });
    expect(xssHtml).not.toContain("<script>");
    expect(xssHtml).toContain("&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;");
    expect(xssHtml).not.toContain("javascript:alert");
    expect(xssHtml).toContain('href="#"');
  });
});
