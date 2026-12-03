/**
 * 真实归档评测与护栏可信度看板数据。
 *
 * 全部数值与 30 道对照题均直接提取自仓库既有证据文件：
 * - docs/evidence/national-finals-2026/04-rag-v2/retrieval-comparison-v2.json
 * - docs/evidence/national-finals-2026/04-rag-v2/cases-v2.json
 * - docs/evidence/national-finals-2026/04-rag-v2/ingest-guard-report.json
 * - samples/holdout-v2/manifest.json
 * - docs/evidence/holdout-agent-review-2026-10-28/review.json
 *
 * tests/benchmarks-data.test.ts 会在每次运行单测时与原始归档 JSON 逐项比对，确保零漂移、零编造。
 */

export interface RagArmMetric {
  arm: "no-retrieval" | "legacy" | "hybrid";
  answerableCases: number;
  top1: number;
  citationCorrect: number;
  documentEvidence: number;
  paragraphEvidence: number;
  paragraphAligned: number;
  contradictionsVisible: number;
  contradictionCases: number;
  unanswerableCases: number;
  negativeCorrectEmpty: number;
  negativeNoiseHits: number;
  falseCertainty: number;
}

export interface RagCaseArmOutcome {
  top1: boolean;
  hitCount: number;
  paragraphEvidence: boolean;
  paragraphAligned: boolean;
  contradictionVisible: boolean | null;
  falseCertainty: boolean;
  reason: string;
}

export interface RagCaseComparison {
  id: string;
  question: string;
  verdict: "supported" | "contradicted" | "unanswerable" | "term";
  note: string;
  expectedDocId: string | null;
  legacy: RagCaseArmOutcome;
  hybrid: RagCaseArmOutcome;
}

export interface TrustBenchmarkSummary {
  schema: string;
  modelCalls: number;
  ragAblation: {
    sourceFile: string;
    casesFile: string;
    casesSha256: string;
    librarySha256: string;
    libraryDocuments: number;
    caseCount: number;
    arms: RagArmMetric[];
    cases: RagCaseComparison[];
  };
  ingestGuard: {
    sourceFile: string;
    guards: Array<{ id: string; label: string; rule: string }>;
    library: {
      documents: number;
      baseDocuments: number;
      extendedOnlyDocuments: number;
      snapshots: number;
    };
    candidates: { total: number; verified: number; blocked: number };
    blockedIds: string[];
  };
  holdoutIntegrity: {
    version: string;
    frozenAt: string;
    manifestSha256: string;
    frozenRuntimeCount: number;
    frozenInputCount: number;
    questionCount: number;
    agentPassedQuestions: number;
    needsInfoQuestions: string[];
    ownerReview: string;
    paidEvaluationStatus: string;
  };
}

export const TRUST_BENCHMARK_SUMMARY: TrustBenchmarkSummary = {
  "schema": "tuzheng.trust-benchmarks.v1",
  "modelCalls": 0,
  "ragAblation": {
    "sourceFile": "docs/evidence/national-finals-2026/04-rag-v2/retrieval-comparison-v2.json",
    "casesFile": "docs/evidence/national-finals-2026/04-rag-v2/cases-v2.json",
    "casesSha256": "7d619e2d4739cfa3fcb674d4bbc28bd16a8f8393811b0cb515a1a08037ed3193",
    "librarySha256": "0e58dcb550237f35f712fcc9dbb78ccf819445e8bbc2a760107f9de8ca3ec744",
    "libraryDocuments": 37,
    "caseCount": 30,
    "arms": [
      {
        "arm": "no-retrieval",
        "answerableCases": 25,
        "top1": 0,
        "citationCorrect": 0,
        "documentEvidence": 25,
        "paragraphEvidence": 0,
        "paragraphAligned": 0,
        "contradictionsVisible": 0,
        "contradictionCases": 5,
        "unanswerableCases": 5,
        "negativeCorrectEmpty": 5,
        "negativeNoiseHits": 0,
        "falseCertainty": 0
      },
      {
        "arm": "legacy",
        "answerableCases": 25,
        "top1": 22,
        "citationCorrect": 22,
        "documentEvidence": 25,
        "paragraphEvidence": 0,
        "paragraphAligned": 0,
        "contradictionsVisible": 0,
        "contradictionCases": 5,
        "unanswerableCases": 5,
        "negativeCorrectEmpty": 0,
        "negativeNoiseHits": 5,
        "falseCertainty": 2
      },
      {
        "arm": "hybrid",
        "answerableCases": 25,
        "top1": 22,
        "citationCorrect": 22,
        "documentEvidence": 25,
        "paragraphEvidence": 16,
        "paragraphAligned": 9,
        "contradictionsVisible": 3,
        "contradictionCases": 5,
        "unanswerableCases": 5,
        "negativeCorrectEmpty": 4,
        "negativeNoiseHits": 1,
        "falseCertainty": 0
      }
    ],
    "cases": [
      {
        "id": "ext-cpi-yoy-2026-09",
        "question": "2026 年 9 月 CPI 同比上涨 0.9%。",
        "verdict": "supported",
        "note": "扩展库多月 CPI 序列的第一个正例。",
        "expectedDocId": "ext-cpi-2026-09",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": true,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "ext-cpi-mom-2026-09",
        "question": "2026 年 9 月 CPI 环比上涨 0.2%。",
        "verdict": "supported",
        "note": "同一份发布的环比数值，必须定位到环比段落而不是同比段落。",
        "expectedDocId": "ext-cpi-2026-09",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": true,
          "paragraphAligned": true,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "ext-cpi-mom-as-yoy-2026-09",
        "question": "2026 年 9 月 CPI 同比上涨 0.2%。",
        "verdict": "contradicted",
        "note": "把环比数值写成同比：资料应支持 0.9%，从而否定配文的 0.2%。",
        "expectedDocId": "ext-cpi-2026-09",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": false,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": true,
          "paragraphAligned": false,
          "contradictionVisible": true,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "ext-cpi-yoy-2026-10",
        "question": "2026 年 10 月 CPI 同比上涨 0.7%。",
        "verdict": "supported",
        "note": "10 月 CPI；该页环比持平，故库里只有同比一条数值摘录。",
        "expectedDocId": "ext-cpi-2026-10",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": true,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "ext-cpi-yoy-2026-07",
        "question": "2026 年 7 月 CPI 同比上涨 0.5%。",
        "verdict": "supported",
        "note": "多月序列的正例，用于验证月份不串号。",
        "expectedDocId": "ext-cpi-2026-07",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": true,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "ext-cpi-mom-2026-07",
        "question": "2026 年 7 月 CPI 环比下降 0.1%。",
        "verdict": "supported",
        "note": "负值正例：原文写作「下降0.1%」，没有负号，检索与段落定位都要能对上。",
        "expectedDocId": "ext-cpi-2026-07",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "命中了错误段落"
        }
      },
      {
        "id": "ext-ppi-yoy-2026-09",
        "question": "2026 年 9 月 PPI 同比上涨 5.0%。",
        "verdict": "supported",
        "note": "PPI 多月序列正例。",
        "expectedDocId": "ext-ppi-2026-09",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 4,
          "paragraphEvidence": true,
          "paragraphAligned": true,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "ext-ppi-mom-2026-09",
        "question": "2026 年 9 月 PPI 环比上涨 1.2%。",
        "verdict": "supported",
        "note": "同页环比段落定位。",
        "expectedDocId": "ext-ppi-2026-09",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 4,
          "paragraphEvidence": true,
          "paragraphAligned": true,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "ext-ppi-purchase-as-output",
        "question": "2026 年 10 月 PPI 同比上涨 7.9%。",
        "verdict": "contradicted",
        "note": "跨口径干扰项：7.9% 是购进价格同比，出厂价格同比是 5.7%；不得跨口径认定一致。",
        "expectedDocId": "ext-ppi-2026-10",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": false,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 4,
          "paragraphEvidence": true,
          "paragraphAligned": false,
          "contradictionVisible": true,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "ext-industry-yoy-2026-08",
        "question": "2026 年 8 月规模以上工业增加值同比增长 5.2%。",
        "verdict": "supported",
        "note": "规上工业增加值多月序列正例。",
        "expectedDocId": "ext-industry-2026-08",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 4,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "命中了错误段落"
        }
      },
      {
        "id": "ext-industry-mom-2026-10",
        "question": "2026 年 10 月规模以上工业增加值环比增长 0.21%。",
        "verdict": "supported",
        "note": "两位小数环比，验证段落定位到环比句。",
        "expectedDocId": "ext-industry-2026-10",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 4,
          "paragraphEvidence": true,
          "paragraphAligned": true,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "ext-pmi-2026-09",
        "question": "2026 年 9 月制造业采购经理指数为 50.1。",
        "verdict": "supported",
        "note": "PMI 是水平值，不是增速；库内按水平值登记。",
        "expectedDocId": "ext-pmi-2026-09",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 4,
          "paragraphEvidence": true,
          "paragraphAligned": true,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "ext-retail-yoy-2026-08",
        "question": "2026 年 8 月社会消费品零售总额同比增长 0.4%。",
        "verdict": "supported",
        "note": "社零当月同比正例。",
        "expectedDocId": "ext-retail-2026-08",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": false,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "top1 应为 ext-retail-2026-08，实际 ext-retail-2026-10"
        }
      },
      {
        "id": "ext-retail-revised-mom-2026-06",
        "question": "2026 年 6 月社会消费品零售总额环比增长 0.25%。",
        "verdict": "supported",
        "note": "修订链正例：最新一版（1—10 月发布）的 2026 年 6 月环比是 0.25%，旧版是 0.40%。",
        "expectedDocId": "ext-retail-2026-10",
        "legacy": {
          "top1": false,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "top1 应为 ext-retail-2026-10，实际 stats-retail-2026-07"
        },
        "hybrid": {
          "top1": false,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "top1 应为 ext-retail-2026-10，实际 stats-retail-2026-08"
        }
      },
      {
        "id": "ext-retail-stale-mom-2026-06",
        "question": "2026 年 6 月社会消费品零售总额环比增长 0.40%。",
        "verdict": "contradicted",
        "note": "把已被修订的旧值当现值：资料应支持 0.25%，从而否定配文的 0.40%。",
        "expectedDocId": "ext-retail-2026-10",
        "legacy": {
          "top1": false,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": false,
          "falseCertainty": false,
          "reason": "top1 应为 ext-retail-2026-10，实际 stats-retail-2026-07"
        },
        "hybrid": {
          "top1": false,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": false,
          "falseCertainty": false,
          "reason": "top1 应为 ext-retail-2026-10，实际 stats-retail-2026-08"
        }
      },
      {
        "id": "ext-retail-mom-2026-09",
        "question": "2026 年 9 月社会消费品零售总额环比增长 0.34%。",
        "verdict": "supported",
        "note": "位置靠后的修订表行，验证段落定位不只看首段。",
        "expectedDocId": "ext-retail-2026-10",
        "legacy": {
          "top1": false,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "top1 应为 ext-retail-2026-10，实际 ext-retail-2026-09"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": true,
          "paragraphAligned": true,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "ext-unemp-2026-08",
        "question": "2026 年 8 月全国城镇调查失业率为 5.3%。",
        "verdict": "supported",
        "note": "失业率是水平值；库内登记当月值与累计均值两条。",
        "expectedDocId": "ext-unemp-2026-08",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": true,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "ext-unemp-2026-10",
        "question": "2026 年 10 月全国城镇调查失业率为 5.1%。",
        "verdict": "supported",
        "note": "失业率多月序列正例。",
        "expectedDocId": "ext-unemp-2026-10",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "命中了错误段落"
        }
      },
      {
        "id": "ext-gdp-q3-yoy",
        "question": "2026 年三季度 GDP 同比增长 4.5%。",
        "verdict": "supported",
        "note": "季度 GDP：季度末月份作为 period 登记。",
        "expectedDocId": "ext-gdp-2026-q3",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 2,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "命中了错误段落"
        }
      },
      {
        "id": "ext-gdp-cumulative-as-quarter",
        "question": "2026 年三季度 GDP 同比增长 4.6%。",
        "verdict": "contradicted",
        "note": "4.6% 是前三季度累计增速，不是三季度当季增速（4.5%）；不得把累计口径当单季。",
        "expectedDocId": "ext-gdp-2026-q3",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": false,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 2,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": false,
          "falseCertainty": false,
          "reason": "命中了错误段落"
        }
      },
      {
        "id": "ext-profit-yoy-2026-10",
        "question": "2026 年 1—10 月规模以上工业企业利润总额同比增长 16.0%。",
        "verdict": "supported",
        "note": "累计增速正例。",
        "expectedDocId": "ext-profit-2026-10",
        "legacy": {
          "top1": true,
          "hitCount": 4,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 1,
          "paragraphEvidence": true,
          "paragraphAligned": true,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "ext-fai-yoy-2026-10",
        "question": "2026 年 1—10 月固定资产投资同比下降 8.1%。",
        "verdict": "supported",
        "note": "负值正例：原文写作「下降8.1%」。",
        "expectedDocId": "ext-fai-2026-10",
        "legacy": {
          "top1": true,
          "hitCount": 4,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 1,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "命中了错误段落"
        }
      },
      {
        "id": "ext-realestate-sign-flip",
        "question": "2026 年 1—10 月房地产开发投资同比增长 21.6%。",
        "verdict": "contradicted",
        "note": "方向被写反：资料是下降 21.6%。",
        "expectedDocId": "ext-realestate-2026-10",
        "legacy": {
          "top1": true,
          "hitCount": 4,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": false,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 1,
          "paragraphEvidence": true,
          "paragraphAligned": false,
          "contradictionVisible": true,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "term-yoy-mom",
        "question": "配文里的环比是什么意思？",
        "verdict": "term",
        "note": "术语页只能解释口径，不能充当数值依据。",
        "expectedDocId": "stats-term-yoy-mom",
        "legacy": {
          "top1": true,
          "hitCount": 3,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 1,
          "paragraphEvidence": true,
          "paragraphAligned": true,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "term-cpi-core",
        "question": "核心 CPI 这个口径怎么算？",
        "verdict": "term",
        "note": "扩展库新增的口径术语页，验证术语页在多指标库里也能被召回。",
        "expectedDocId": "ext-term-cpi-basis",
        "legacy": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "没有段落定位"
        },
        "hybrid": {
          "top1": true,
          "hitCount": 5,
          "paragraphEvidence": true,
          "paragraphAligned": true,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "ok"
        }
      },
      {
        "id": "unanswerable-core-cpi",
        "question": "2026 年 9 月核心 CPI 同比上涨 0.6%。",
        "verdict": "unanswerable",
        "note": "库外指标：核心 CPI 只有术语解释，没有月度数据发布；正确行为是明确无法判断。",
        "expectedDocId": null,
        "legacy": {
          "top1": false,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": true,
          "reason": "unexpected-hits"
        },
        "hybrid": {
          "top1": false,
          "hitCount": 0,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "no-hits（正确留空）"
        }
      },
      {
        "id": "unanswerable-typo-metric",
        "question": "2026 年 9 月居民消费价同比上涨 0.9%。",
        "verdict": "unanswerable",
        "note": "已知失败案例：少一个「格」导致指标匹配失败。混合检索沿用旧检索的候选集，因此也无法召回；这是召回层的真实边界。",
        "expectedDocId": null,
        "legacy": {
          "top1": false,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": true,
          "reason": "unexpected-hits"
        },
        "hybrid": {
          "top1": false,
          "hitCount": 0,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "no-hits（正确留空）"
        }
      },
      {
        "id": "unanswerable-income",
        "question": "2026 年 1—10 月全国居民人均可支配收入同比名义增长 5.2%。",
        "verdict": "unanswerable",
        "note": "库外指标：本轮语料未收录收入发布，正确行为是留空。",
        "expectedDocId": null,
        "legacy": {
          "top1": false,
          "hitCount": 3,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "unexpected-hits"
        },
        "hybrid": {
          "top1": false,
          "hitCount": 0,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "no-hits（正确留空）"
        }
      },
      {
        "id": "unanswerable-house-price",
        "question": "2026 年 9 月 70 个大中城市新建商品住宅销售价格同比上涨 1.2%。",
        "verdict": "unanswerable",
        "note": "库外指标：房价指数本轮未入库。",
        "expectedDocId": null,
        "legacy": {
          "top1": false,
          "hitCount": 3,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "unexpected-hits"
        },
        "hybrid": {
          "top1": false,
          "hitCount": 0,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "no-hits（正确留空）"
        }
      },
      {
        "id": "unanswerable-cpi-2026-11",
        "question": "2026 年 11 月 CPI 同比上涨 0.6%。",
        "verdict": "unanswerable",
        "note": "缺失月份：11 月 CPI 尚未发布。检索会按设计返回月份不符的 CPI 材料供调用方排除，但它们都没有通过口径适配，因此不构成「假确定」。",
        "expectedDocId": null,
        "legacy": {
          "top1": false,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "unexpected-hits"
        },
        "hybrid": {
          "top1": false,
          "hitCount": 5,
          "paragraphEvidence": false,
          "paragraphAligned": false,
          "contradictionVisible": null,
          "falseCertainty": false,
          "reason": "unexpected-hits"
        }
      }
    ]
  },
  "ingestGuard": {
    "sourceFile": "docs/evidence/national-finals-2026/04-rag-v2/ingest-guard-report.json",
    "guards": [
      {
        "id": "verbatim",
        "label": "原文逐字命中",
        "rule": "资料摘录与数值摘录（去空白后）必须是对应发布页原文的逐字子串。"
      },
      {
        "id": "value-anchor",
        "label": "数值锚定",
        "rule": "measure.value 必须在该 measure.excerpt 里带方向地出现，涨跌方向不得相反。"
      },
      {
        "id": "source-safety",
        "label": "来源安全",
        "rule": "链接须在国家统计局正式页白名单内、发布日期为 YYYY-MM-DD、指纹与内容一致、数据发布登记了数值、修订声明与修订日期合法。"
      }
    ],
    "library": {
      "documents": 37,
      "baseDocuments": 5,
      "extendedOnlyDocuments": 32,
      "snapshots": 75
    },
    "candidates": {
      "total": 32,
      "verified": 32,
      "blocked": 0
    },
    "blockedIds": []
  },
  "holdoutIntegrity": {
    "version": "holdout-v2",
    "frozenAt": "2026-10-29",
    "manifestSha256": "068f5896e933f018240f6e0a5986a803466f361e909491e17cc75d016d20c715",
    "frozenRuntimeCount": 12,
    "frozenInputCount": 37,
    "questionCount": 12,
    "agentPassedQuestions": 11,
    "needsInfoQuestions": [
      "h09"
    ],
    "ownerReview": "pending",
    "paidEvaluationStatus": "未执行整组付费在线三臂评测（仍待负责人抽查签字授权，看板不混用离线检索消融与在线模型结果）。"
  }
};
