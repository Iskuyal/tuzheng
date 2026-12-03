import { describe, expect, it } from "vitest";
import {
  ARTICLE_BATCH_BOUNDARY,
  articleBatchFileName,
  buildArticleBatchHtml,
  buildArticleBatchMarkdown,
  summarizeBatchStats,
  type BatchExportItem,
} from "../web/article-batch.js";

const ITEMS: BatchExportItem[] = [
  {
    id: "1",
    name: "图 1：营收增长图",
    status: "contradictory",
    summary: "标题声称增长 40%，按确认数值应为 25%。",
    formula: "(100 - 80) / 80 × 100% = 25%",
    note: "需向编辑核实标题写法",
  },
  {
    id: "2",
    name: "图 2：纵轴截断柱图",
    status: "misleading-risk",
    summary: "纵轴从 80 开始放大视觉差。",
    formula: null,
    note: "建议补充零起点对照",
  },
  {
    id: "3",
    name: "图 3：待核查截图",
    status: "pending",
    summary: "",
    formula: null,
    note: "",
  },
];

describe("单篇文章多图核查清单与汇总导出", () => {
  it("准确统计各状态数量并生成确定性 Markdown 与文件名", () => {
    const stats = summarizeBatchStats(ITEMS);
    expect(stats).toEqual({
      total: 3,
      checked: 2,
      pending: 1,
      consistent: 0,
      contradictory: 1,
      misleadingRisk: 1,
      needsConfirmation: 0,
    });

    const md1 = buildArticleBatchMarkdown("年度消费分析推文", ITEMS);
    const md2 = buildArticleBatchMarkdown("年度消费分析推文", ITEMS);
    expect(md1).toBe(md2);
    expect(md1).toContain("年度消费分析推文");
    expect(md1).toContain(ARTICLE_BATCH_BOUNDARY);
    expect(md1).toContain("图内矛盾 1");
    expect(md1).toContain("(100 - 80) / 80 × 100% = 25%");
    expect(md1).toMatch(/总表指纹：[0-9a-f]{16}\n$/);

    const mdName = articleBatchFileName("年度消费分析推文", ITEMS, "md");
    const htmlName = articleBatchFileName("年度消费分析推文", ITEMS, "html");
    expect(mdName).toMatch(/^tuzheng-article-audit-[0-9a-f]{8}\.md$/);
    expect(htmlName).toBe(mdName.replace(/\.md$/, ".html"));
  });

  it("生成可打印离线 HTML 体检总表并严格转义潜在脚本注入", () => {
    const html = buildArticleBatchHtml("<script>alert(1)</script> 行业报告", ITEMS);
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("@media print");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain(ARTICLE_BATCH_BOUNDARY);
  });
});
