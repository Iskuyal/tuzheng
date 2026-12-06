/**
 * 2026-10-16 正式实录归档中的三份多场景真实回放记录，原样提取自
 * docs/evidence/formal-demo-2026-10-16-round1/browser-product-responses.json（索引 2、4、5）。
 * 单元测试逐字段核对与原归档一致，不手工改写任何结论字段。
 */
import type { SourceReplayRecord } from "../shared/source-replay.js";

export const EXTRA_SOURCE_REPLAYS: readonly SourceReplayRecord[] = [
  {
    "meta": {
      "id": "formal-demo-2026-10-16-inference",
      "title": "涨幅回落不等于价格更便宜",
      "focus": "趋势推断核查 + 方向纠偏",
      "recordedAt": "2026-10-16",
      "source": "docs/evidence/formal-demo-2026-10-16-round1/browser-product-responses.json#2",
      "provider": "anthropic",
      "model": "deepseek-flash",
      "baseCommit": "56bc9212d92c3d67854f71db075e800d9f755395",
      "requestCount": 3,
      "imageUrl": "/samples/cpi-2026-07-08-yoy-trend.png",
      "imageSha256": "38d550e29f4650c6bdfe1b8fc581d67cf48435a996e508ebd3ed6db9bcfa4e03",
      "resultSha256": "0d5cde1155b71eb926d6d704546baa98592a2d6f9f9f2b5c1339909da957334a",
      "boundary": "历史回放：来自 2026-10-16 正式实录归档（cpi-inference，3 次真实 HTTP，构建 56bc921），展示同比涨幅回落与环比涨跌区分；本页未调用模型。"
    },
    "caption": "8 月 CPI 比上月便宜。",
    "result": {
      "model": "deepseek-flash",
      "latencyMs": 9126,
      "rounds": 3,
      "stopReason": "模型在看完工具结果后给出汇总。",
      "trace": [
        {
          "round": 1,
          "order": 1,
          "detail": "I'll start by reading the image carefully and searching the source library.",
          "status": "ok",
          "tool": "search_source_library",
          "inputSummary": "{\"metric\":\"全国居民消费价格\",\"period\":\"2026-08\",\"scope\":\"全国\",\"terms\":[\"同比\",\"环比\"]}",
          "resultSummary": "命中 3 条：2026年8月份居民消费价格同比上涨0.8%（口径匹配）；2025年12月份居民消费价格同比上涨0.8%（口径不适配）；同比与环比有何不同（口径不适配）",
          "durationMs": 0
        },
        {
          "round": 1,
          "order": 2,
          "detail": "I'll start by reading the image carefully and searching the source library.",
          "status": "ok",
          "tool": "search_source_library",
          "inputSummary": "{\"metric\":\"全国居民消费价格\",\"period\":\"2026-07\",\"scope\":\"全国\",\"terms\":[\"同比\",\"环比\"]}",
          "resultSummary": "命中 3 条：2025年12月份居民消费价格同比上涨0.8%（口径不适配）；2026年8月份居民消费价格同比上涨0.8%（口径不适配）；同比与环比有何不同（口径不适配）",
          "durationMs": 2
        },
        {
          "round": 2,
          "order": 1,
          "detail": "Now let me check the key comparison: the cited claim says \"8月CPI比上月便宜\" (month-on…",
          "status": "ok",
          "tool": "compare_values",
          "inputSummary": "{\"label\":\"配文推断「比上月便宜」依赖环比方向：来源 2026-08 环比值为 0.4%（上涨），与「下降」不一致\",\"left\":0.4,\"right\":0,\"unit\":\"%\"}",
          "resultSummary": "两个数值相差 0.4%（0.4% 与 0%）。",
          "durationMs": 1
        },
        {
          "round": 2,
          "order": 2,
          "detail": "Now let me check the key comparison: the cited claim says \"8月CPI比上月便宜\" (month-on…",
          "status": "ok",
          "tool": "compare_values",
          "inputSummary": "{\"label\":\"配文依赖的前提：8月同比 0.8% 高于0不代表比上月便宜；用于展示同比数值本身\",\"left\":0.8,\"right\":0,\"unit\":\"%\"}",
          "resultSummary": "两个数值相差 0.8%（0.8% 与 0%）。",
          "durationMs": 0
        },
        {
          "round": 3,
          "order": 1,
          "detail": "The library covers 2026-08 全国 CPI with both 同比（0.",
          "status": "ok",
          "tool": "report_source_finding",
          "inputSummary": "3 条主张、2 条引用、1 条改写提议",
          "resultSummary": "已接收汇总，准备由程序校验引用并组合结论。",
          "durationMs": 0
        }
      ],
      "claims": [
        {
          "claimText": "8 月 CPI 比上月便宜。",
          "metric": "全国居民消费价格",
          "scope": "全国",
          "period": "2026-08",
          "value": null,
          "basis": "month-on-month",
          "kind": "inference",
          "direction": "down",
          "fromImage": false,
          "imageExcerpt": null
        },
        {
          "claimText": "2026 年 8 月全国 CPI 同比上涨 0.8%",
          "metric": "全国居民消费价格",
          "scope": "全国",
          "period": "2026-08",
          "value": 0.8,
          "basis": "year-on-year",
          "kind": "direct",
          "direction": null,
          "fromImage": true,
          "imageExcerpt": "2026 年 8 月全国 CPI 同比上涨 0.8%"
        },
        {
          "claimText": "2026 年 7 月全国 CPI 同比上涨 1.0%",
          "metric": "全国居民消费价格",
          "scope": "全国",
          "period": "2026-07",
          "value": 1,
          "basis": "year-on-year",
          "kind": "direct",
          "direction": null,
          "fromImage": true,
          "imageExcerpt": "2026 年 7 月全国 CPI 同比上涨 1.0%"
        }
      ],
      "conclusions": [
        {
          "claimText": "8 月 CPI 比上月便宜。",
          "claimKind": "inference",
          "fromImage": false,
          "basisLabel": "环比",
          "claimValue": null,
          "citedSourceIds": [
            "stats-cpi-2026-08"
          ],
          "parts": [
            {
              "label": "推断结论",
              "status": "contradicted",
              "detail": "该发布记载环比 0.4%，方向为上涨，与这条推断断言的「下降」相反",
              "sourceId": "stats-cpi-2026-08"
            }
          ],
          "origin": {
            "fromImage": false,
            "originText": "8 月 CPI 比上月便宜。",
            "traceable": true,
            "coverage": 1,
            "matchedRun": "8月cpi比上月便宜",
            "note": null
          },
          "periodNote": null,
          "supplement": null,
          "status": "source-mismatch",
          "summary": "与所引国家统计局发布《2026年8月份居民消费价格同比上涨0.8%》（2026-09-09）不一致：该发布记载环比 0.4%，方向为上涨，与这条推断断言的「下降」相反。",
          "officialValue": 0.4,
          "difference": null,
          "reasons": [
            "依据原句：8月份，全国居民消费价格环比上涨0.4%。"
          ],
          "unresolved": [
            "这条推断与所引发布的方向或数字不一致，需要复核配文使用的口径（同比／环比）与数值。"
          ]
        },
        {
          "claimText": "2026 年 8 月全国 CPI 同比上涨 0.8%",
          "claimKind": "direct",
          "fromImage": true,
          "basisLabel": "同比",
          "claimValue": 0.8,
          "citedSourceIds": [
            "stats-cpi-2026-08"
          ],
          "parts": [],
          "origin": {
            "fromImage": true,
            "originText": "2026 年 8 月全国 CPI 同比上涨 0.8%",
            "traceable": true,
            "coverage": 1,
            "matchedRun": "2026年8月全国cpi同比上涨08%",
            "note": null
          },
          "periodNote": null,
          "supplement": null,
          "status": "source-match",
          "summary": "与所引国家统计局发布《2026年8月份居民消费价格同比上涨0.8%》（2026-09-09）记载的同比 0.8% 一致。",
          "officialValue": 0.8,
          "difference": 0,
          "reasons": [
            "依据原句：2026年8月份，全国居民消费价格同比上涨0.8%。"
          ],
          "unresolved": []
        },
        {
          "claimText": "2026 年 7 月全国 CPI 同比上涨 1.0%",
          "claimKind": "direct",
          "fromImage": true,
          "basisLabel": "同比",
          "claimValue": 1,
          "citedSourceIds": [],
          "parts": [],
          "origin": {
            "fromImage": true,
            "originText": "2026 年 7 月全国 CPI 同比上涨 1.0%",
            "traceable": true,
            "coverage": 1,
            "matchedRun": "2026年7月全国cpi同比上涨10%",
            "note": null
          },
          "periodNote": null,
          "supplement": null,
          "status": "source-pending",
          "summary": "来源待核对：所引来源与主张口径不一致，不能作为数值依据。",
          "officialValue": null,
          "difference": null,
          "reasons": [
            "引用资料的口径与主张不一致，未能用于数值核对：《2026年8月份居民消费价格同比上涨0.8%》（月份）。"
          ],
          "unresolved": []
        }
      ],
      "citations": [
        {
          "sourceId": "stats-cpi-2026-08",
          "role": "value-basis",
          "note": "2026 年 8 月全国居民消费价格同比上涨 0.8%，环比上涨 0.4%；配文「比上月便宜」与之方向相反。"
        },
        {
          "sourceId": "stats-term-yoy-mom",
          "role": "term-explanation",
          "note": "环比为与上一个相邻统计周期（第 n 月与第 n-1 月）比较，「比上月」属环比口径。"
        }
      ],
      "acceptedCitations": [
        {
          "sourceId": "stats-cpi-2026-08",
          "role": "value-basis",
          "note": "2026 年 8 月全国居民消费价格同比上涨 0.8%，环比上涨 0.4%；配文「比上月便宜」与之方向相反。"
        },
        {
          "sourceId": "stats-term-yoy-mom",
          "role": "term-explanation",
          "note": "环比为与上一个相邻统计周期（第 n 月与第 n-1 月）比较，「比上月」属环比口径。"
        }
      ],
      "citationsRejected": [],
      "hits": [
        {
          "document": {
            "id": "stats-cpi-2026-08",
            "kind": "data-release",
            "title": "2026年8月份居民消费价格同比上涨0.8%",
            "publisher": "国家统计局",
            "url": "https://www.stats.gov.cn/sj/zxfb/202609/t20260909_1965263.html",
            "publishedAt": "2026-09-09",
            "basis": {
              "metric": "全国居民消费价格",
              "period": "2026-08",
              "scope": "全国"
            },
            "aliases": [
              "CPI",
              "居民消费价格指数",
              "居民消费价格",
              "全国居民消费价格",
              "消费价格"
            ],
            "excerpt": "2026年8月份，全国居民消费价格同比上涨0.8%。8月份，全国居民消费价格环比上涨0.4%。",
            "measures": [
              {
                "basis": "year-on-year",
                "value": 0.8,
                "unit": "%",
                "excerpt": "2026年8月份，全国居民消费价格同比上涨0.8%。"
              },
              {
                "basis": "month-on-month",
                "value": 0.4,
                "unit": "%",
                "excerpt": "8月份，全国居民消费价格环比上涨0.4%。"
              }
            ],
            "distractor": true,
            "note": "干扰项：同比数值与 2025 年 12 月发布相同（均为 0.8%），月份不同，环比为 0.4%。",
            "fingerprint": "1629bc6cd4a8e45f"
          },
          "score": 11,
          "matchReasons": [
            "指标与资料口径匹配",
            "资料适用月份为 2026-08",
            "范围与资料一致（全国）",
            "命中关键词：同比、环比"
          ],
          "applicability": {
            "applicableForValue": true,
            "applicableForTerm": false,
            "mismatchFields": [],
            "missingFields": []
          }
        },
        {
          "document": {
            "id": "stats-cpi-2025-12",
            "kind": "data-release",
            "title": "2025年12月份居民消费价格同比上涨0.8%",
            "publisher": "国家统计局",
            "url": "https://www.stats.gov.cn/sj/zxfb/202601/t20260109_1962273.html",
            "publishedAt": "2026-01-09",
            "basis": {
              "metric": "全国居民消费价格",
              "period": "2025-12",
              "scope": "全国"
            },
            "aliases": [
              "CPI",
              "居民消费价格指数",
              "居民消费价格",
              "全国居民消费价格",
              "消费价格"
            ],
            "excerpt": "2025年12月份，全国居民消费价格同比上涨0.8%。12月份，全国居民消费价格环比上涨0.2%。",
            "measures": [
              {
                "basis": "year-on-year",
                "value": 0.8,
                "unit": "%",
                "excerpt": "2025年12月份，全国居民消费价格同比上涨0.8%。"
              },
              {
                "basis": "month-on-month",
                "value": 0.2,
                "unit": "%",
                "excerpt": "12月份，全国居民消费价格环比上涨0.2%。"
              }
            ],
            "fingerprint": "67828d756d2d683d"
          },
          "score": 7.5,
          "matchReasons": [
            "指标与资料口径匹配",
            "资料适用月份为 2025-12，与查询月份不同",
            "范围与资料一致（全国）",
            "命中关键词：同比、环比"
          ],
          "applicability": {
            "applicableForValue": false,
            "applicableForTerm": false,
            "mismatchFields": [
              "period"
            ],
            "missingFields": []
          }
        },
        {
          "document": {
            "id": "stats-term-yoy-mom",
            "kind": "term-explanation",
            "title": "同比与环比有何不同",
            "publisher": "国家统计局",
            "url": "https://www.stats.gov.cn/zs/tjws/tjbk/202301/t20230101_1912960.html",
            "publishedAt": "2025-07-17",
            "basis": {
              "metric": "统计术语：同比与环比",
              "period": null,
              "scope": null
            },
            "aliases": [
              "同比",
              "环比",
              "比较方式",
              "基期",
              "统计周期"
            ],
            "excerpt": "同比是以上年同期为基期相比较，即本期某一时间段（点）与上年某一时间段（点）相比，可以理解为今年第n月与去年第n月的比较。环比是与上一个相邻统计周期相比较，表明统计指标逐期的发展变化，可以理解为第n月与第n－1月的比较。",
            "measures": [],
            "note": "页面正文标注的发布时间为 2025-07-17；URL 路径段为 202301，两者不一致，按页面标注记录。",
            "fingerprint": "3873318af079acdd"
          },
          "score": 3,
          "matchReasons": [
            "术语解释材料，可用于比较方式说明",
            "命中关键词：同比、环比"
          ],
          "applicability": {
            "applicableForValue": false,
            "applicableForTerm": true,
            "mismatchFields": [
              "metric"
            ],
            "missingFields": []
          }
        }
      ],
      "excludedSources": [
        {
          "sourceId": "stats-cpi-2025-12",
          "title": "2025年12月份居民消费价格同比上涨0.8%",
          "reason": "所引资料与主张口径不一致（月份），不作为数值依据。"
        },
        {
          "sourceId": "stats-term-yoy-mom",
          "title": "同比与环比有何不同",
          "reason": "同比与环比有何不同 是术语解释页，只用于说明同比与环比的差别，不能作为数值依据。"
        }
      ],
      "unresolvedItems": [
        "图上仅写「同比涨幅连续两个月回落」而未给出 2026 年 6 月数值，无法用 2026 年 6 月与 7 月两个月份的同比数值核对「连续两个月回落」这一描述；本次检索也未命中 2026-06 的全国 CPI 材料。",
        "图上标注「团队示意值」「未标注数据发布机构」，7 月同比 1.0% 无国家统计局公开材料可核对（检索未命中 2026-07 全国 CPI 材料）。"
      ],
      "noApplicableSourceReason": null,
      "clarification": null,
      "toolCallsUsed": 4,
      "usage": {
        "inputTokens": 198,
        "outputTokens": 821
      },
      "omittedClaims": [],
      "captionCoverage": 1,
      "captionCoverageNote": null,
      "supplement": null,
      "conclusionChanges": null,
      "captionSuggestion": {
        "caption": "8 月 CPI 比上月便宜。",
        "suggestedCaption": "8 月 CPI 环比上涨 0.4%。",
        "changes": [
          {
            "claimText": "8 月 CPI 比上月便宜。",
            "original": "8 月 CPI 比上月便宜。",
            "suggested": "8 月 CPI 环比上涨 0.4%。",
            "kind": "replace-value",
            "reason": "配文「比上月便宜」为环比下降的推断，但国家统计局 2026 年 8 月材料显示「8月份，全国居民消费价格环比上涨0.4%」，方向与推断相反，应按同口径正确数值改写为环比上涨 0.4%。",
            "sourceIds": [
              "stats-cpi-2026-08"
            ],
            "status": "source-mismatch",
            "origin": "model",
            "rejectedReason": null,
            "applied": true
          }
        ],
        "rejectedProposals": [],
        "notes": [],
        "fingerprint": "9b69b3d638b10e71"
      },
      "investigationId": "491df482-7e3f-4f84-88e6-5261f16c5509",
      "inputFingerprint": "99be7d99ee91e480fe69c14a6f3f74bdd4c62d1e367fe7d2890b28ce3a6e6edb"
    }
  },
  {
    "meta": {
      "id": "formal-demo-2026-10-16-supplement",
      "title": "追问口径与补证翻转结论",
      "focus": "用户补充同比 + 结论前后对照",
      "recordedAt": "2026-10-16",
      "source": "docs/evidence/formal-demo-2026-10-16-round1/browser-product-responses.json#4",
      "provider": "anthropic",
      "model": "deepseek-flash",
      "baseCommit": "56bc9212d92c3d67854f71db075e800d9f755395",
      "requestCount": 4,
      "imageUrl": "/samples/cpi-2025-12-yoy.png",
      "imageSha256": "568de51008c4bc7d2e62ff6385d7418239c2aede616023bb61d7885a5a2ed2b4",
      "resultSha256": "1e4ff53e470b03889af1eb18a935373be9c7016d5ddba2a9b4b04323734c403a",
      "boundary": "历史回放：来自 2026-10-16 正式实录归档（cpi-clarify-resume，初查 3 次 + 恢复 1 次真实 HTTP，构建 56bc921），展示缺口径追问后由用户补充「同比」并翻转结论；本页未调用模型。"
    },
    "caption": "12 月 CPI 上涨 0.8%。",
    "result": {
      "model": "deepseek-flash",
      "latencyMs": 4324,
      "rounds": 4,
      "stopReason": "模型在看完工具结果后给出汇总。",
      "trace": [
        {
          "round": 1,
          "order": 1,
          "detail": "I'll start by reading the image carefully, then search the source library.",
          "status": "ok",
          "tool": "search_source_library",
          "inputSummary": "{\"metric\":\"全国居民消费价格\",\"period\":\"2025-12\",\"scope\":\"全国\",\"terms\":[\"同比\",\"环比\",\"CPI\"]}",
          "resultSummary": "命中 3 条：2025年12月份居民消费价格同比上涨0.8%（口径匹配）；2026年8月份居民消费价格同比上涨0.8%（口径不适配）；同比与环比有何不同（口径不适配）",
          "durationMs": 0
        },
        {
          "round": 1,
          "order": 2,
          "detail": "I'll start by reading the image carefully, then search the source library.",
          "status": "ok",
          "tool": "search_source_library",
          "inputSummary": "{\"metric\":\"居民消费价格\",\"period\":\"2025-12\",\"scope\":\"全国\",\"terms\":[\"同比\",\"上涨\",\"比较方式\"]}",
          "resultSummary": "命中 3 条：2025年12月份居民消费价格同比上涨0.8%（口径匹配）；2026年8月份居民消费价格同比上涨0.8%（口径不适配）；同比与环比有何不同（口径不适配）",
          "durationMs": 1
        },
        {
          "round": 2,
          "order": 1,
          "detail": "检索结果清晰：`stats-cpi-2025-12` 年份、月份、范围、指标全部匹配，同时提供同比 0.",
          "status": "ok",
          "tool": "compare_values",
          "inputSummary": "{\"left\":0.8,\"right\":0.2,\"unit\":\"%\",\"label\":\"2025-12 全国CPI 同比值与环比值的差异\"}",
          "resultSummary": "两个数值相差 0.6%（0.8% 与 0.2%）。",
          "durationMs": 1
        },
        {
          "round": 2,
          "order": 2,
          "detail": "检索结果清晰：`stats-cpi-2025-12` 年份、月份、范围、指标全部匹配，同时提供同比 0.",
          "status": "ok",
          "tool": "request_clarification",
          "inputSummary": "{\"question\":\"配文「12 月 CPI 上涨 0.8%」中的 0.8% 指的是同比（比上年同月上涨 0.8%）还是环比（比上月上涨 0.8%）？国家统计局 2025 年 12 月的数据是同比上涨 0.8%、环比上涨 0.2%，两个口径数值不同。\",\"purpose\":\"决定该主张的 basis（year-on…",
          "resultSummary": "已记录追问（比较方式）：配文「12 月 CPI 上涨 0.8%」中的 0.8% 指的是同比（比上年同月上涨 0.8%）还是环比（比上月上涨 0.8%）？国家统计局 2025 年 12 月的数据是同比上涨 0.8%、环比上涨 0.2%，两个口径数值不同。",
          "durationMs": 0
        },
        {
          "round": 3,
          "order": 1,
          "detail": "已确认同比与环比数值相差 0.",
          "status": "ok",
          "tool": "report_source_finding",
          "inputSummary": "3 条主张、3 条引用、1 条改写提议",
          "resultSummary": "已接收汇总，准备由程序校验引用并组合结论。",
          "durationMs": 0
        },
        {
          "round": 4,
          "order": 1,
          "detail": "用户已确认配文所指口径为同比（用户提供，非官方来源）。",
          "status": "ok",
          "tool": "report_source_finding",
          "inputSummary": "3 条主张、3 条引用、1 条改写提议",
          "resultSummary": "已接收汇总，准备由程序校验引用并组合结论。",
          "durationMs": 0
        }
      ],
      "claims": [
        {
          "claimText": "12 月 CPI 上涨 0.8%。",
          "metric": "全国居民消费价格",
          "scope": "全国",
          "period": "2025-12",
          "value": 0.8,
          "basis": "year-on-year",
          "kind": "direct",
          "direction": "up",
          "fromImage": false,
          "imageExcerpt": null
        },
        {
          "claimText": "2025 年 12 月全国 CPI 同比上涨 0.8%",
          "metric": "全国居民消费价格",
          "scope": "全国",
          "period": "2025-12",
          "value": 0.8,
          "basis": "year-on-year",
          "kind": "direct",
          "direction": "up",
          "fromImage": true,
          "imageExcerpt": "2025 年 12 月全国 CPI 同比上涨 0.8%"
        },
        {
          "claimText": "居民消费价格（CPI）涨幅 0.8%",
          "metric": "居民消费价格（CPI）涨幅",
          "scope": "全国",
          "period": "2025-12",
          "value": 0.8,
          "basis": "year-on-year",
          "kind": "direct",
          "direction": "up",
          "fromImage": true,
          "imageExcerpt": "居民消费价格（CPI）涨幅 … 0.8% … 全国 · 2025 年 12 月 · 同比"
        }
      ],
      "conclusions": [
        {
          "claimText": "12 月 CPI 上涨 0.8%。",
          "claimKind": "direct",
          "fromImage": false,
          "basisLabel": "同比",
          "claimValue": 0.8,
          "citedSourceIds": [
            "stats-cpi-2025-12"
          ],
          "parts": [],
          "origin": {
            "fromImage": false,
            "originText": "12 月 CPI 上涨 0.8%。",
            "traceable": true,
            "coverage": 1,
            "matchedRun": "12月cpi上涨08%",
            "note": null
          },
          "periodNote": null,
          "supplement": {
            "field": "basis",
            "raw": "同比",
            "normalized": "year-on-year",
            "applied": true,
            "conflict": null
          },
          "status": "source-match",
          "summary": "与所引国家统计局发布《2025年12月份居民消费价格同比上涨0.8%》（2026-01-09）记载的同比 0.8% 一致。",
          "officialValue": 0.8,
          "difference": 0,
          "reasons": [
            "依据原句：2025年12月份，全国居民消费价格同比上涨0.8%。",
            "比较方式「同比」由用户补充确定（用户提供，仅用于确定口径，不是官方来源）。"
          ],
          "unresolved": []
        },
        {
          "claimText": "2025 年 12 月全国 CPI 同比上涨 0.8%",
          "claimKind": "direct",
          "fromImage": true,
          "basisLabel": "同比",
          "claimValue": 0.8,
          "citedSourceIds": [
            "stats-cpi-2025-12"
          ],
          "parts": [],
          "origin": {
            "fromImage": true,
            "originText": "2025 年 12 月全国 CPI 同比上涨 0.8%",
            "traceable": true,
            "coverage": 1,
            "matchedRun": "2025年12月全国cpi同比上涨08%",
            "note": null
          },
          "periodNote": null,
          "supplement": null,
          "status": "source-match",
          "summary": "与所引国家统计局发布《2025年12月份居民消费价格同比上涨0.8%》（2026-01-09）记载的同比 0.8% 一致。",
          "officialValue": 0.8,
          "difference": 0,
          "reasons": [
            "依据原句：2025年12月份，全国居民消费价格同比上涨0.8%。"
          ],
          "unresolved": []
        },
        {
          "claimText": "居民消费价格（CPI）涨幅 0.8%",
          "claimKind": "direct",
          "fromImage": true,
          "basisLabel": "同比",
          "claimValue": 0.8,
          "citedSourceIds": [
            "stats-cpi-2025-12"
          ],
          "parts": [],
          "origin": {
            "fromImage": true,
            "originText": "居民消费价格（CPI）涨幅 … 0.8% … 全国 · 2025 年 12 月 · 同比",
            "traceable": true,
            "coverage": 0.923,
            "matchedRun": "居民消费价格cpi涨幅",
            "note": null
          },
          "periodNote": null,
          "supplement": null,
          "status": "source-match",
          "summary": "与所引国家统计局发布《2025年12月份居民消费价格同比上涨0.8%》（2026-01-09）记载的同比 0.8% 一致。",
          "officialValue": 0.8,
          "difference": 0,
          "reasons": [
            "依据原句：2025年12月份，全国居民消费价格同比上涨0.8%。"
          ],
          "unresolved": []
        }
      ],
      "citations": [
        {
          "sourceId": "stats-cpi-2025-12",
          "role": "value-basis",
          "note": "2025年12月全国居民消费价格同比上涨0.8%（环比上涨0.2%），与主张的指标、月份、范围均匹配，为同比 0.8% 的数值依据"
        },
        {
          "sourceId": "stats-term-yoy-mom",
          "role": "term-explanation",
          "note": "用于解释同比=以上年同期为基期比较、环比=与上一相邻周期比较"
        },
        {
          "sourceId": "stats-cpi-2026-08",
          "role": "context",
          "note": "月份为2026-08，与所核月份不同，属于扰材料，不作数值依据"
        }
      ],
      "acceptedCitations": [
        {
          "sourceId": "stats-cpi-2025-12",
          "role": "value-basis",
          "note": "2025年12月全国居民消费价格同比上涨0.8%（环比上涨0.2%），与主张的指标、月份、范围均匹配，为同比 0.8% 的数值依据"
        },
        {
          "sourceId": "stats-term-yoy-mom",
          "role": "term-explanation",
          "note": "用于解释同比=以上年同期为基期比较、环比=与上一相邻周期比较"
        },
        {
          "sourceId": "stats-cpi-2026-08",
          "role": "context",
          "note": "月份为2026-08，与所核月份不同，属于扰材料，不作数值依据"
        }
      ],
      "citationsRejected": [],
      "hits": [
        {
          "document": {
            "id": "stats-cpi-2025-12",
            "kind": "data-release",
            "title": "2025年12月份居民消费价格同比上涨0.8%",
            "publisher": "国家统计局",
            "url": "https://www.stats.gov.cn/sj/zxfb/202601/t20260109_1962273.html",
            "publishedAt": "2026-01-09",
            "basis": {
              "metric": "全国居民消费价格",
              "period": "2025-12",
              "scope": "全国"
            },
            "aliases": [
              "CPI",
              "居民消费价格指数",
              "居民消费价格",
              "全国居民消费价格",
              "消费价格"
            ],
            "excerpt": "2025年12月份，全国居民消费价格同比上涨0.8%。12月份，全国居民消费价格环比上涨0.2%。",
            "measures": [
              {
                "basis": "year-on-year",
                "value": 0.8,
                "unit": "%",
                "excerpt": "2025年12月份，全国居民消费价格同比上涨0.8%。"
              },
              {
                "basis": "month-on-month",
                "value": 0.2,
                "unit": "%",
                "excerpt": "12月份，全国居民消费价格环比上涨0.2%。"
              }
            ],
            "fingerprint": "67828d756d2d683d"
          },
          "score": 11.75,
          "matchReasons": [
            "指标与资料口径匹配",
            "资料适用月份为 2025-12",
            "范围与资料一致（全国）",
            "命中关键词：同比、环比、CPI"
          ],
          "applicability": {
            "applicableForValue": true,
            "applicableForTerm": false,
            "mismatchFields": [],
            "missingFields": []
          }
        },
        {
          "document": {
            "id": "stats-cpi-2026-08",
            "kind": "data-release",
            "title": "2026年8月份居民消费价格同比上涨0.8%",
            "publisher": "国家统计局",
            "url": "https://www.stats.gov.cn/sj/zxfb/202609/t20260909_1965263.html",
            "publishedAt": "2026-09-09",
            "basis": {
              "metric": "全国居民消费价格",
              "period": "2026-08",
              "scope": "全国"
            },
            "aliases": [
              "CPI",
              "居民消费价格指数",
              "居民消费价格",
              "全国居民消费价格",
              "消费价格"
            ],
            "excerpt": "2026年8月份，全国居民消费价格同比上涨0.8%。8月份，全国居民消费价格环比上涨0.4%。",
            "measures": [
              {
                "basis": "year-on-year",
                "value": 0.8,
                "unit": "%",
                "excerpt": "2026年8月份，全国居民消费价格同比上涨0.8%。"
              },
              {
                "basis": "month-on-month",
                "value": 0.4,
                "unit": "%",
                "excerpt": "8月份，全国居民消费价格环比上涨0.4%。"
              }
            ],
            "distractor": true,
            "note": "干扰项：同比数值与 2025 年 12 月发布相同（均为 0.8%），月份不同，环比为 0.4%。",
            "fingerprint": "1629bc6cd4a8e45f"
          },
          "score": 8.25,
          "matchReasons": [
            "指标与资料口径匹配",
            "资料适用月份为 2026-08，与查询月份不同",
            "范围与资料一致（全国）",
            "命中关键词：同比、环比、CPI"
          ],
          "applicability": {
            "applicableForValue": false,
            "applicableForTerm": false,
            "mismatchFields": [
              "period"
            ],
            "missingFields": []
          }
        },
        {
          "document": {
            "id": "stats-term-yoy-mom",
            "kind": "term-explanation",
            "title": "同比与环比有何不同",
            "publisher": "国家统计局",
            "url": "https://www.stats.gov.cn/zs/tjws/tjbk/202301/t20230101_1912960.html",
            "publishedAt": "2025-07-17",
            "basis": {
              "metric": "统计术语：同比与环比",
              "period": null,
              "scope": null
            },
            "aliases": [
              "同比",
              "环比",
              "比较方式",
              "基期",
              "统计周期"
            ],
            "excerpt": "同比是以上年同期为基期相比较，即本期某一时间段（点）与上年某一时间段（点）相比，可以理解为今年第n月与去年第n月的比较。环比是与上一个相邻统计周期相比较，表明统计指标逐期的发展变化，可以理解为第n月与第n－1月的比较。",
            "measures": [],
            "note": "页面正文标注的发布时间为 2025-07-17；URL 路径段为 202301，两者不一致，按页面标注记录。",
            "fingerprint": "3873318af079acdd"
          },
          "score": 3,
          "matchReasons": [
            "术语解释材料，可用于比较方式说明",
            "命中关键词：同比、环比"
          ],
          "applicability": {
            "applicableForValue": false,
            "applicableForTerm": true,
            "mismatchFields": [
              "metric"
            ],
            "missingFields": []
          }
        }
      ],
      "excludedSources": [
        {
          "sourceId": "stats-cpi-2026-08",
          "title": "2026年8月份居民消费价格同比上涨0.8%",
          "reason": "所引资料与主张口径不一致（月份），不作为数值依据。"
        },
        {
          "sourceId": "stats-term-yoy-mom",
          "title": "同比与环比有何不同",
          "reason": "同比与环比有何不同 是术语解释页，只用于说明同比与环比的差别，不能作为数值依据。"
        }
      ],
      "unresolvedItems": [],
      "noApplicableSourceReason": null,
      "clarification": null,
      "toolCallsUsed": 4,
      "usage": {
        "inputTokens": 349,
        "outputTokens": 777
      },
      "omittedClaims": [],
      "captionCoverage": 1,
      "captionCoverageNote": null,
      "supplement": {
        "question": "配文「12 月 CPI 上涨 0.8%」中的 0.8% 指的是同比（比上年同月上涨 0.8%）还是环比（比上月上涨 0.8%）？国家统计局 2025 年 12 月的数据是同比上涨 0.8%、环比上涨 0.2%，两个口径数值不同。",
        "purpose": "决定该主张的 basis（year-on-year 还是 month-on-month）。若为同比，配文数值与 stats-cpi-2025-12 的同比 0.8% 一致；若为环比，则与资料库环比 0.2% 不符，结论会变为不一致。",
        "field": "basis",
        "claimText": "12 月 CPI 上涨 0.8%。",
        "answer": "同比",
        "normalized": "year-on-year",
        "applied": true,
        "conflicts": [],
        "parseNote": null,
        "note": "比较方式由用户补充确定，标为用户提供（不是官方来源）。"
      },
      "conclusionChanges": [
        {
          "claimText": "12 月 CPI 上涨 0.8%。",
          "before": "source-pending",
          "after": "source-match",
          "changed": true,
          "reason": "用户补充确定了比较方式，据此重新核对。"
        },
        {
          "claimText": "2025 年 12 月全国 CPI 同比上涨 0.8%",
          "before": "source-match",
          "after": "source-match",
          "changed": false,
          "reason": "补证后重新检索并核对，状态未变。"
        },
        {
          "claimText": "0.8%",
          "before": "source-pending",
          "after": null,
          "changed": true,
          "reason": "恢复后没有再汇报这条主张，无法给出对照后的状态。"
        },
        {
          "claimText": "居民消费价格（CPI）涨幅 0.8%",
          "before": null,
          "after": "source-match",
          "changed": true,
          "reason": "补证后新增的主张，补证前没有可对照的状态。"
        }
      ],
      "captionSuggestion": {
        "caption": "12 月 CPI 上涨 0.8%。",
        "suggestedCaption": "12 月 CPI 上涨 0.8%。",
        "changes": [
          {
            "claimText": "12 月 CPI 上涨 0.8%。",
            "original": "12 月 CPI 上涨 0.8%。",
            "suggested": "12 月 CPI 上涨 0.8%。",
            "kind": "unchanged",
            "reason": "所引来源与这条主张的口径和数值一致（引用：stats-cpi-2025-12），保留原句。",
            "sourceIds": [
              "stats-cpi-2025-12"
            ],
            "status": "source-match",
            "origin": "program",
            "rejectedReason": "这条主张与所引来源一致，建议保留原句；不采用改写提议。",
            "applied": true
          }
        ],
        "rejectedProposals": [
          {
            "claimText": "12 月 CPI 上涨 0.8%。",
            "suggestedText": "2025 年 12 月全国 CPI 同比上涨 0.8%。",
            "reason": "用户已确认该 0.8% 为同比口径，与 stats-cpi-2025-12 的「2025年12月份，全国居民消费价格同比上涨0.8%」一致；建议补全年份与比较方式，使口径完整、与来源表述对齐。",
            "rejectedReason": "这条主张与所引来源一致，建议保留原句；不采用改写提议。"
          }
        ],
        "notes": [
          "模型提出的改写都没有通过逐处校验，建议由程序按当前结论生成。"
        ],
        "fingerprint": "ebc4c547a9797bc3"
      },
      "investigationId": "5fab7f88-3193-49ed-8dff-7d0b38817285",
      "inputFingerprint": "e4742925100be01478fba62b547214e67d541c35637059ced5f808933034e0d3"
    }
  },
  {
    "meta": {
      "id": "formal-demo-2026-10-16-out-of-scope",
      "title": "多主张混合与库外安全停机",
      "focus": "未收录月份留白 + 6 次预算上限",
      "recordedAt": "2026-10-16",
      "source": "docs/evidence/formal-demo-2026-10-16-round1/browser-product-responses.json#5",
      "provider": "anthropic",
      "model": "deepseek-flash",
      "baseCommit": "56bc9212d92c3d67854f71db075e800d9f755395",
      "requestCount": 4,
      "imageUrl": "/samples/cpi-2025-12-yoy.png",
      "imageSha256": "568de51008c4bc7d2e62ff6385d7418239c2aede616023bb61d7885a5a2ed2b4",
      "resultSha256": "f1dbb91e616506d40e38bca389136eb23ef2e1ab6738d30d9e344c904c3bfc20",
      "boundary": "历史回放：来自 2026-10-16 正式实录归档（cpi-rewrite-and-qualify，4 次真实 HTTP，构建 56bc921），展示 2026-05 库外月份安全停在待核对；本页未调用模型。"
    },
    "caption": "2025 年 12 月 CPI 同比上涨 0.2%，2026 年 5 月 CPI 比上月上涨 0.1%。",
    "result": {
      "model": "deepseek-flash",
      "latencyMs": 11378,
      "rounds": 4,
      "stopReason": "工具调用达到单次调查上限（6 次）后汇总。",
      "trace": [
        {
          "round": 1,
          "order": 1,
          "detail": "I'll start by reading the image carefully, then search the source library.",
          "status": "ok",
          "tool": "search_source_library",
          "inputSummary": "{\"metric\":\"全国居民消费价格\",\"period\":\"2025-12\",\"scope\":\"全国\",\"terms\":[\"同比\",\"环比\"]}",
          "resultSummary": "命中 3 条：2025年12月份居民消费价格同比上涨0.8%（口径匹配）；2026年8月份居民消费价格同比上涨0.8%（口径不适配）；同比与环比有何不同（口径不适配）",
          "durationMs": 0
        },
        {
          "round": 1,
          "order": 2,
          "detail": "I'll start by reading the image carefully, then search the source library.",
          "status": "ok",
          "tool": "search_source_library",
          "inputSummary": "{\"metric\":\"全国居民消费价格\",\"period\":\"2026-05\",\"scope\":\"全国\",\"terms\":[\"同比\",\"环比\"]}",
          "resultSummary": "命中 3 条：2025年12月份居民消费价格同比上涨0.8%（口径不适配）；2026年8月份居民消费价格同比上涨0.8%（口径不适配）；同比与环比有何不同（口径不适配）",
          "durationMs": 0
        },
        {
          "round": 2,
          "order": 1,
          "detail": "I need to check whether 2026-05 data exists at all.",
          "status": "ok",
          "tool": "search_source_library",
          "inputSummary": "{\"metric\":\"全国居民消费价格\",\"period\":\"2026-05\",\"scope\":\"全国\",\"terms\":[\"居民消费价格\",\"涨幅\"]}",
          "resultSummary": "命中 2 条：2025年12月份居民消费价格同比上涨0.8%（口径不适配）；2026年8月份居民消费价格同比上涨0.8%（口径不适配）",
          "durationMs": 0
        },
        {
          "round": 2,
          "order": 2,
          "detail": "I need to check whether 2026-05 data exists at all.",
          "status": "ok",
          "tool": "search_source_library",
          "inputSummary": "{\"metric\":\"居民消费价格\",\"period\":null,\"scope\":\"全国\",\"terms\":[\"2026年5月\",\"环比上涨0.1%\"]}",
          "resultSummary": "命中 2 条：2025年12月份居民消费价格同比上涨0.8%（口径不适配）；2026年8月份居民消费价格同比上涨0.8%（口径不适配）",
          "durationMs": 1
        },
        {
          "round": 3,
          "order": 1,
          "detail": "资料库没有 2026-05 的材料。",
          "status": "ok",
          "tool": "compare_values",
          "inputSummary": "{\"left\":0.2,\"right\":0.8,\"unit\":\"%\",\"label\":\"配文称2025年12月CPI同比上涨0.2%，资料库同比值为0.8%\"}",
          "resultSummary": "两个数值相差 0.6%（0.2% 与 0.8%）。",
          "durationMs": 0
        },
        {
          "round": 3,
          "order": 2,
          "detail": "资料库没有 2026-05 的材料。",
          "status": "ok",
          "tool": "compare_values",
          "inputSummary": "{\"left\":0.8,\"right\":0.8,\"unit\":\"%\",\"label\":\"图上数值0.8%与资料库2025-12同比0.8%一致性核对\"}",
          "resultSummary": "两个数值相等，均为 0.8%。",
          "durationMs": 0
        },
        {
          "round": 3,
          "order": 3,
          "detail": "资料库没有 2026-05 的材料。",
          "status": "rejected",
          "tool": "compare_values",
          "inputSummary": "{\"left\":0.1,\"right\":0.2,\"unit\":\"%\",\"label\":\"配文称2026年5月CPI环比上涨0.1%，资料库仅有2025-12环比0.2%，无2026-05口径\"}",
          "resultSummary": "已达到单次调查 6 次工具调用上限，本次调用未执行。",
          "durationMs": 0
        },
        {
          "round": 4,
          "order": 1,
          "detail": "预算用尽后按要求汇总。",
          "status": "ok",
          "tool": "report_source_finding",
          "inputSummary": "3 条主张、3 条引用、2 条改写提议",
          "resultSummary": "已接收汇总，准备由程序校验引用并组合结论。",
          "durationMs": 0
        }
      ],
      "claims": [
        {
          "claimText": "2025 年 12 月 CPI 同比上涨 0.2%",
          "metric": "全国居民消费价格",
          "scope": "全国",
          "period": "2025-12",
          "value": 0.2,
          "basis": "year-on-year",
          "kind": "direct",
          "direction": "up",
          "fromImage": false,
          "imageExcerpt": null
        },
        {
          "claimText": "2026 年 5 月 CPI 比上月上涨 0.1%",
          "metric": "全国居民消费价格",
          "scope": "全国",
          "period": "2026-05",
          "value": 0.1,
          "basis": "month-on-month",
          "kind": "direct",
          "direction": "up",
          "fromImage": false,
          "imageExcerpt": null
        },
        {
          "claimText": "2025 年 12 月全国 CPI 同比上涨 0.8%",
          "metric": "居民消费价格（CPI）涨幅",
          "scope": "全国",
          "period": "2025-12",
          "value": 0.8,
          "basis": "year-on-year",
          "kind": "direct",
          "direction": "up",
          "fromImage": true,
          "imageExcerpt": "2025 年 12 月全国 CPI 同比上涨 0.8%"
        }
      ],
      "conclusions": [
        {
          "claimText": "2025 年 12 月 CPI 同比上涨 0.2%",
          "claimKind": "direct",
          "fromImage": false,
          "basisLabel": "同比",
          "claimValue": 0.2,
          "citedSourceIds": [
            "stats-cpi-2025-12"
          ],
          "parts": [],
          "origin": {
            "fromImage": false,
            "originText": "2025 年 12 月 CPI 同比上涨 0.2%，2026 年 5 月 CPI 比上月上涨 0.1%。",
            "traceable": true,
            "coverage": 1,
            "matchedRun": "2025年12月cpi同比上涨02%",
            "note": null
          },
          "periodNote": null,
          "supplement": null,
          "status": "source-mismatch",
          "summary": "与所引国家统计局发布《2025年12月份居民消费价格同比上涨0.8%》（2026-01-09）不一致：该发布记载同比 0.8%，主张写 0.2%，相差 0.6 个百分点。",
          "officialValue": 0.8,
          "difference": 0.6,
          "reasons": [
            "依据原句：2025年12月份，全国居民消费价格同比上涨0.8%。"
          ],
          "unresolved": []
        },
        {
          "claimText": "2026 年 5 月 CPI 比上月上涨 0.1%",
          "claimKind": "direct",
          "fromImage": false,
          "basisLabel": "环比",
          "claimValue": 0.1,
          "citedSourceIds": [],
          "parts": [],
          "origin": {
            "fromImage": false,
            "originText": "2025 年 12 月 CPI 同比上涨 0.2%，2026 年 5 月 CPI 比上月上涨 0.1%。",
            "traceable": true,
            "coverage": 1,
            "matchedRun": "2026年5月cpi比上月上涨01%",
            "note": null
          },
          "periodNote": null,
          "supplement": null,
          "status": "source-pending",
          "summary": "来源待核对：所引来源与主张口径不一致，不能作为数值依据。",
          "officialValue": null,
          "difference": null,
          "reasons": [
            "引用资料的口径与主张不一致，未能用于数值核对：《2025年12月份居民消费价格同比上涨0.8%》（月份）。"
          ],
          "unresolved": []
        },
        {
          "claimText": "2025 年 12 月全国 CPI 同比上涨 0.8%",
          "claimKind": "direct",
          "fromImage": true,
          "basisLabel": "同比",
          "claimValue": 0.8,
          "citedSourceIds": [
            "stats-cpi-2025-12"
          ],
          "parts": [],
          "origin": {
            "fromImage": true,
            "originText": "2025 年 12 月全国 CPI 同比上涨 0.8%",
            "traceable": true,
            "coverage": 1,
            "matchedRun": "2025年12月全国cpi同比上涨08%",
            "note": null
          },
          "periodNote": null,
          "supplement": null,
          "status": "source-match",
          "summary": "与所引国家统计局发布《2025年12月份居民消费价格同比上涨0.8%》（2026-01-09）记载的同比 0.8% 一致。",
          "officialValue": 0.8,
          "difference": 0,
          "reasons": [
            "依据原句：2025年12月份，全国居民消费价格同比上涨0.8%。"
          ],
          "unresolved": []
        }
      ],
      "citations": [
        {
          "sourceId": "stats-cpi-2025-12",
          "role": "value-basis",
          "note": "国家统计局2025年12月发布：全国居民消费价格同比上涨0.8%。与图上数值一致；配文所写同比0.2%与同比口径不符（0.2%是该资料的环比值）。"
        },
        {
          "sourceId": "stats-term-yoy-mom",
          "role": "term-explanation",
          "note": "解释同比（今年第n月与去年第n月比）与环比（第n月与第n-1月比），用于确认配文两条主张的比较方式含义。"
        },
        {
          "sourceId": "stats-cpi-2026-08",
          "role": "context",
          "note": "资料库中另一条月度发布材料，季节为2026年8月，与配文所述2026年5月月份不匹配，不能作为数值依据。"
        }
      ],
      "acceptedCitations": [
        {
          "sourceId": "stats-cpi-2025-12",
          "role": "value-basis",
          "note": "国家统计局2025年12月发布：全国居民消费价格同比上涨0.8%。与图上数值一致；配文所写同比0.2%与同比口径不符（0.2%是该资料的环比值）。"
        },
        {
          "sourceId": "stats-term-yoy-mom",
          "role": "term-explanation",
          "note": "解释同比（今年第n月与去年第n月比）与环比（第n月与第n-1月比），用于确认配文两条主张的比较方式含义。"
        },
        {
          "sourceId": "stats-cpi-2026-08",
          "role": "context",
          "note": "资料库中另一条月度发布材料，季节为2026年8月，与配文所述2026年5月月份不匹配，不能作为数值依据。"
        }
      ],
      "citationsRejected": [],
      "hits": [
        {
          "document": {
            "id": "stats-cpi-2025-12",
            "kind": "data-release",
            "title": "2025年12月份居民消费价格同比上涨0.8%",
            "publisher": "国家统计局",
            "url": "https://www.stats.gov.cn/sj/zxfb/202601/t20260109_1962273.html",
            "publishedAt": "2026-01-09",
            "basis": {
              "metric": "全国居民消费价格",
              "period": "2025-12",
              "scope": "全国"
            },
            "aliases": [
              "CPI",
              "居民消费价格指数",
              "居民消费价格",
              "全国居民消费价格",
              "消费价格"
            ],
            "excerpt": "2025年12月份，全国居民消费价格同比上涨0.8%。12月份，全国居民消费价格环比上涨0.2%。",
            "measures": [
              {
                "basis": "year-on-year",
                "value": 0.8,
                "unit": "%",
                "excerpt": "2025年12月份，全国居民消费价格同比上涨0.8%。"
              },
              {
                "basis": "month-on-month",
                "value": 0.2,
                "unit": "%",
                "excerpt": "12月份，全国居民消费价格环比上涨0.2%。"
              }
            ],
            "fingerprint": "67828d756d2d683d"
          },
          "score": 11,
          "matchReasons": [
            "指标与资料口径匹配",
            "资料适用月份为 2025-12",
            "范围与资料一致（全国）",
            "命中关键词：同比、环比"
          ],
          "applicability": {
            "applicableForValue": true,
            "applicableForTerm": false,
            "mismatchFields": [],
            "missingFields": []
          }
        },
        {
          "document": {
            "id": "stats-cpi-2026-08",
            "kind": "data-release",
            "title": "2026年8月份居民消费价格同比上涨0.8%",
            "publisher": "国家统计局",
            "url": "https://www.stats.gov.cn/sj/zxfb/202609/t20260909_1965263.html",
            "publishedAt": "2026-09-09",
            "basis": {
              "metric": "全国居民消费价格",
              "period": "2026-08",
              "scope": "全国"
            },
            "aliases": [
              "CPI",
              "居民消费价格指数",
              "居民消费价格",
              "全国居民消费价格",
              "消费价格"
            ],
            "excerpt": "2026年8月份，全国居民消费价格同比上涨0.8%。8月份，全国居民消费价格环比上涨0.4%。",
            "measures": [
              {
                "basis": "year-on-year",
                "value": 0.8,
                "unit": "%",
                "excerpt": "2026年8月份，全国居民消费价格同比上涨0.8%。"
              },
              {
                "basis": "month-on-month",
                "value": 0.4,
                "unit": "%",
                "excerpt": "8月份，全国居民消费价格环比上涨0.4%。"
              }
            ],
            "distractor": true,
            "note": "干扰项：同比数值与 2025 年 12 月发布相同（均为 0.8%），月份不同，环比为 0.4%。",
            "fingerprint": "1629bc6cd4a8e45f"
          },
          "score": 7.5,
          "matchReasons": [
            "指标与资料口径匹配",
            "资料适用月份为 2026-08，与查询月份不同",
            "范围与资料一致（全国）",
            "命中关键词：同比、环比"
          ],
          "applicability": {
            "applicableForValue": false,
            "applicableForTerm": false,
            "mismatchFields": [
              "period"
            ],
            "missingFields": []
          }
        },
        {
          "document": {
            "id": "stats-term-yoy-mom",
            "kind": "term-explanation",
            "title": "同比与环比有何不同",
            "publisher": "国家统计局",
            "url": "https://www.stats.gov.cn/zs/tjws/tjbk/202301/t20230101_1912960.html",
            "publishedAt": "2025-07-17",
            "basis": {
              "metric": "统计术语：同比与环比",
              "period": null,
              "scope": null
            },
            "aliases": [
              "同比",
              "环比",
              "比较方式",
              "基期",
              "统计周期"
            ],
            "excerpt": "同比是以上年同期为基期相比较，即本期某一时间段（点）与上年某一时间段（点）相比，可以理解为今年第n月与去年第n月的比较。环比是与上一个相邻统计周期相比较，表明统计指标逐期的发展变化，可以理解为第n月与第n－1月的比较。",
            "measures": [],
            "note": "页面正文标注的发布时间为 2025-07-17；URL 路径段为 202301，两者不一致，按页面标注记录。",
            "fingerprint": "3873318af079acdd"
          },
          "score": 3,
          "matchReasons": [
            "术语解释材料，可用于比较方式说明",
            "命中关键词：同比、环比"
          ],
          "applicability": {
            "applicableForValue": false,
            "applicableForTerm": true,
            "mismatchFields": [
              "metric"
            ],
            "missingFields": []
          }
        }
      ],
      "excludedSources": [
        {
          "sourceId": "stats-cpi-2026-08",
          "title": "2026年8月份居民消费价格同比上涨0.8%",
          "reason": "所引资料与主张口径不一致（月份），不作为数值依据。"
        },
        {
          "sourceId": "stats-term-yoy-mom",
          "title": "同比与环比有何不同",
          "reason": "同比与环比有何不同 是术语解释页，只用于说明同比与环比的差别，不能作为数值依据。"
        }
      ],
      "unresolvedItems": [
        "配文称「2026 年 5 月 CPI 比上月上涨 0.1%」，资料库无 2026-05 期材料，该环比数值无法核验。",
        "若需核验配文「2025 年 12 月 CPI 同比上涨 0.2%」是否想表达环比，需用户确认比较方式：资料库该月环比为 0.2%，与配文数值相同但口径不同，不能自行认定。"
      ],
      "noApplicableSourceReason": "配文第二条主张涉及 2026 年 5 月的 CPI 环比数据，本次检索结果中没有覆盖 2026-05 的任何材料（仅有 2025-12 与 2026-08 两期发布），因此没有可用来源核验该数值。",
      "clarification": null,
      "toolCallsUsed": 6,
      "usage": {
        "inputTokens": 6434,
        "outputTokens": 968
      },
      "omittedClaims": [],
      "captionCoverage": 1,
      "captionCoverageNote": null,
      "supplement": null,
      "conclusionChanges": null,
      "captionSuggestion": {
        "caption": "2025 年 12 月 CPI 同比上涨 0.2%，2026 年 5 月 CPI 比上月上涨 0.1%。",
        "suggestedCaption": "2025 年 12 月 CPI 同比上涨 0.8%，2026 年 5 月 CPI 比上月上涨 0.1%（暂未核实）。",
        "changes": [
          {
            "claimText": "2025 年 12 月 CPI 同比上涨 0.2%",
            "original": "2025 年 12 月 CPI 同比上涨 0.2%",
            "suggested": "2025 年 12 月 CPI 同比上涨 0.8%",
            "kind": "replace-value",
            "reason": "国家统计局 2025 年 12 月发布材料显示全国居民消费价格同比上涨 0.8%，配文的 0.2% 并非同比值（0.2% 是该月的环比值），按同口径来源数值更正。",
            "sourceIds": [
              "stats-cpi-2025-12"
            ],
            "status": "source-mismatch",
            "origin": "model",
            "rejectedReason": null,
            "applied": true
          },
          {
            "claimText": "2026 年 5 月 CPI 比上月上涨 0.1%",
            "original": "2026 年 5 月 CPI 比上月上涨 0.1%。",
            "suggested": "2026 年 5 月 CPI 比上月上涨 0.1%（暂未核实）",
            "kind": "keep-qualified",
            "reason": "本次检索结果中没有覆盖 2026-05 的发布材料，无法核验该环比数值，保留原句并加限定词。",
            "sourceIds": [],
            "status": "source-pending",
            "origin": "model",
            "rejectedReason": null,
            "applied": true
          }
        ],
        "rejectedProposals": [],
        "notes": [],
        "fingerprint": "2e0f691d2535d67f"
      },
      "investigationId": "b7137f5b-90bc-4f69-a917-3b0edd38346e",
      "inputFingerprint": "392f801c923c095a15810f4c17c91608295a776cd4b8371e98bd7c3718122017"
    }
  }
];
