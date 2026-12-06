import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../server/app.js";
import { createDemoApp } from "../server/public-demo.js";
import { TRUST_BENCHMARK_SUMMARY } from "../server/benchmarks-data.js";
import { createDefaultModelSettings, type ModelSettings, type ModelSettingsStore } from "../server/model-settings.js";

function memoryStore(initial: ModelSettings): ModelSettingsStore {
  let state = initial;
  return {
    async read() { return state; },
    async write(next) { state = next; },
  };
}

describe("真实归档评测与护栏可信度看板数据", () => {
  it("与仓库真实归档 JSON 逐项对齐，零手工编造与零漂移", () => {
    const comparison = JSON.parse(
      readFileSync("docs/evidence/national-finals-2026/04-rag-v2/retrieval-comparison-v2.json", "utf8"),
    ) as {
      inputs: { casesSha256: string; librarySha256: string; libraryDocuments: number; caseCount: number };
      summary: {
        noRetrieval: { top1: number; falseCertainty: number };
        legacy: { top1: number; paragraphEvidence: number; falseCertainty: number };
        hybrid: { top1: number; paragraphEvidence: number; contradictionsVisible: number; falseCertainty: number };
      };
    };
    const ingest = JSON.parse(
      readFileSync("docs/evidence/national-finals-2026/04-rag-v2/ingest-guard-report.json", "utf8"),
    ) as {
      library: { documents: number; snapshots: number };
      candidates: { total: number; verified: number; blocked: number };
    };
    const manifestRaw = readFileSync("samples/holdout-v2/manifest.json", "utf8");
    const manifestHash = createHash("sha256").update(manifestRaw).digest("hex");

    expect(TRUST_BENCHMARK_SUMMARY.ragAblation.casesSha256).toBe(comparison.inputs.casesSha256);
    expect(TRUST_BENCHMARK_SUMMARY.ragAblation.librarySha256).toBe(comparison.inputs.librarySha256);
    expect(TRUST_BENCHMARK_SUMMARY.ragAblation.cases).toHaveLength(comparison.inputs.caseCount);

    const legacy = TRUST_BENCHMARK_SUMMARY.ragAblation.arms.find((arm) => arm.arm === "legacy");
    const hybrid = TRUST_BENCHMARK_SUMMARY.ragAblation.arms.find((arm) => arm.arm === "hybrid");
    expect(legacy?.top1).toBe(comparison.summary.legacy.top1);
    expect(legacy?.paragraphEvidence).toBe(comparison.summary.legacy.paragraphEvidence);
    expect(legacy?.falseCertainty).toBe(comparison.summary.legacy.falseCertainty);
    expect(hybrid?.top1).toBe(comparison.summary.hybrid.top1);
    expect(hybrid?.paragraphEvidence).toBe(comparison.summary.hybrid.paragraphEvidence);
    expect(hybrid?.contradictionsVisible).toBe(comparison.summary.hybrid.contradictionsVisible);
    expect(hybrid?.falseCertainty).toBe(comparison.summary.hybrid.falseCertainty);

    expect(TRUST_BENCHMARK_SUMMARY.ingestGuard.library.documents).toBe(ingest.library.documents);
    expect(TRUST_BENCHMARK_SUMMARY.ingestGuard.candidates).toEqual(ingest.candidates);
    expect(TRUST_BENCHMARK_SUMMARY.holdoutIntegrity.manifestSha256).toBe(manifestHash);
    expect(TRUST_BENCHMARK_SUMMARY.holdoutIntegrity.frozenRuntimeCount).toBe(12);
  });

  it("GET /api/benchmarks/summary 正常返回且公网额度耗尽时仍放行", async () => {
    const app = createApp({ settingsStore: memoryStore(createDefaultModelSettings()) });
    const res = await request(app).get("/api/benchmarks/summary");
    expect(res.status).toBe(200);
    expect(res.body.ragAblation.caseCount).toBe(30);

    const demoApp = createDemoApp({
      quota: { limit: 0 },
      appOptions: { settingsStore: memoryStore(createDefaultModelSettings()) },
    });
    const demoRes = await request(demoApp).get("/api/benchmarks/summary");
    expect(demoRes.status).toBe(200);
    expect(demoRes.body.ingestGuard.library.documents).toBe(37);
  });
});
