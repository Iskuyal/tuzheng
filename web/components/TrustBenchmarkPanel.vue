<script setup lang="ts">
/**
 * 评测与护栏可信度可视化看板：直接读取服务端提供的仓库真实归档评测数据（0 次模型调用）。
 *
 * 严格区分三类证据：
 * 1. 37 份统计局扩展库 30 题离线 RAG 2.0 三臂消融（已完成、可逐题对照）；
 * 2. 37 份资料入库防幻觉三道门禁（已完成、32/32 校验通过）；
 * 3. 12 题独立冻结预留集完整性锁与诚实状态声明（在线整组付费评测待授权，不混用）。
 */
import { computed, onMounted, ref } from "vue";

interface RagArmMetric {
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

interface RagCaseArmOutcome {
  top1: boolean;
  hitCount: number;
  paragraphEvidence: boolean;
  paragraphAligned: boolean;
  contradictionVisible: boolean | null;
  falseCertainty: boolean;
  reason: string;
}

interface RagCaseComparison {
  id: string;
  question: string;
  verdict: "supported" | "contradicted" | "unanswerable" | "term";
  note: string;
  expectedDocId: string | null;
  legacy: RagCaseArmOutcome;
  hybrid: RagCaseArmOutcome;
}

interface TrustBenchmarkSummary {
  schema: string;
  modelCalls: number;
  ragAblation: {
    sourceFile: string;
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
    library: { documents: number; baseDocuments: number; extendedOnlyDocuments: number; snapshots: number };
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

type CaseFilter = "all" | "hybrid-wins" | "contradicted" | "unanswerable";

const loading = ref(true);
const errorMessage = ref("");
const data = ref<TrustBenchmarkSummary | null>(null);
const filter = ref<CaseFilter>("hybrid-wins");

const ARM_LABELS: Record<RagArmMetric["arm"], string> = {
  "no-retrieval": "无检索对照",
  legacy: "旧版口径检索",
  hybrid: "BM25 + TF-IDF 混合检索",
};

const VERDICT_LABELS: Record<RagCaseComparison["verdict"], string> = {
  supported: "来源支持",
  contradicted: "口径冲突",
  unanswerable: "应留空负例",
  term: "术语解释",
};

interface MetricChartRow {
  key: string;
  label: string;
  denominator: number;
  lowerIsBetter?: boolean;
  values: Array<{ arm: RagArmMetric["arm"]; label: string; value: number; pct: number }>;
}

const chartRows = computed<MetricChartRow[]>(() => {
  const arms = data.value?.ragAblation.arms ?? [];
  if (!arms.length) return [];
  const sample = arms[0];
  const makeRow = (
    key: string,
    label: string,
    denominator: number,
    pick: (arm: RagArmMetric) => number,
    lowerIsBetter = false,
  ): MetricChartRow => ({
    key,
    label,
    denominator,
    lowerIsBetter,
    values: arms.map((arm) => {
      const value = pick(arm);
      const pct = denominator > 0 ? Math.min(100, Math.round((value / denominator) * 100)) : 0;
      return { arm: arm.arm, label: ARM_LABELS[arm.arm], value, pct };
    }),
  });
  return [
    makeRow("top1", "Top-1 官方公报命中", sample.answerableCases, (arm) => arm.top1),
    makeRow("para", "段落级原文证据覆盖", sample.answerableCases, (arm) => arm.paragraphEvidence),
    makeRow("conflict", "口径冲突段落可见", sample.contradictionCases, (arm) => arm.contradictionsVisible),
    makeRow("neg", "库外负例正确留空", sample.unanswerableCases, (arm) => arm.negativeCorrectEmpty),
    makeRow("false", "错误确定性结论（越低越好）", sample.unanswerableCases, (arm) => arm.falseCertainty, true),
  ];
});

function isHybridBetter(item: RagCaseComparison): boolean {
  if (item.hybrid.paragraphEvidence && !item.legacy.paragraphEvidence) return true;
  if (item.legacy.falseCertainty && !item.hybrid.falseCertainty) return true;
  if (item.verdict === "unanswerable" && item.hybrid.hitCount === 0 && item.legacy.hitCount > 0) return true;
  if (item.hybrid.contradictionVisible && !item.legacy.contradictionVisible) return true;
  return false;
}

const filteredCases = computed(() => {
  const cases = data.value?.ragAblation.cases ?? [];
  if (filter.value === "hybrid-wins") return cases.filter(isHybridBetter);
  if (filter.value === "contradicted") return cases.filter((item) => item.verdict === "contradicted");
  if (filter.value === "unanswerable") return cases.filter((item) => item.verdict === "unanswerable");
  return cases;
});

function describeArmCase(item: RagCaseComparison, arm: RagCaseArmOutcome): string {
  if (item.verdict === "unanswerable") {
    if (arm.hitCount === 0) return "正确留空（0 噪声）";
    return arm.falseCertainty ? `召回 ${arm.hitCount} 条噪声并误下确定性结论` : `召回 ${arm.hitCount} 条噪声材料`;
  }
  const parts: string[] = [arm.top1 ? "Top-1 命中" : "未中 Top-1"];
  if (arm.paragraphEvidence) parts.push(arm.paragraphAligned ? "段落精确对齐" : "带段落证据");
  else parts.push("仅整篇无段落");
  if (item.verdict === "contradicted" && arm.contradictionVisible) parts.push("冲突段落可见");
  return parts.join(" · ");
}

onMounted(async () => {
  loading.value = true;
  errorMessage.value = "";
  try {
    const response = await fetch("/api/benchmarks/summary");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    data.value = await response.json() as TrustBenchmarkSummary;
  } catch {
    errorMessage.value = "评测看板数据暂时无法读取，请确认服务端正在运行。";
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div class="bench-panel" data-testid="trust-benchmarks">
    <p class="bench-lead">
      所有指标直接来自仓库已归档的真实评测文件，<strong>0 次模型调用、零手工修饰</strong>；离线检索消融与未执行的在线付费评测明确分栏展示。
    </p>

    <p v-if="loading" class="bench-status" role="status">正在载入归档评测数据…</p>
    <p v-else-if="errorMessage" class="bench-error" role="alert">{{ errorMessage }}</p>

    <template v-else-if="data">
      <section class="bench-section" aria-labelledby="bench-rag-title">
        <div class="bench-section-head">
          <h3 id="bench-rag-title">一、37 份统计局语料 RAG 2.0 三臂消融实测（{{ data.ragAblation.caseCount }} 题）</h3>
          <span class="bench-hash">题集指纹 {{ data.ragAblation.casesSha256.slice(0, 12) }} · 语料指纹 {{ data.ragAblation.librarySha256.slice(0, 12) }}</span>
        </div>

        <div class="bench-bars" data-testid="bench-rag-bars">
          <div v-for="row in chartRows" :key="row.key" class="bench-metric-card">
            <p class="bench-metric-title">{{ row.label }}</p>
            <div v-for="bar in row.values" :key="bar.arm" class="bench-bar-row">
              <span class="bench-bar-label">{{ bar.label }}</span>
              <div class="bench-bar-track" aria-hidden="true">
                <div
                  class="bench-bar-fill"
                  :class="[`is-${bar.arm}`, { 'is-alert': row.lowerIsBetter && bar.value > 0 }]"
                  :style="{ width: `${bar.pct}%` }"
                ></div>
              </div>
              <span class="bench-bar-value">{{ bar.value }} / {{ row.denominator }}</span>
            </div>
          </div>
        </div>

        <div class="bench-case-controls" role="group" aria-label="筛选 30 道消融对照题">
          <button type="button" class="bench-filter" :class="{ 'is-active': filter === 'hybrid-wins' }" data-testid="bench-filter-wins" @click="filter = 'hybrid-wins'">
            仅看混合检索胜出项
          </button>
          <button type="button" class="bench-filter" :class="{ 'is-active': filter === 'contradicted' }" data-testid="bench-filter-contradicted" @click="filter = 'contradicted'">
            口径冲突题（5）
          </button>
          <button type="button" class="bench-filter" :class="{ 'is-active': filter === 'unanswerable' }" data-testid="bench-filter-unanswerable" @click="filter = 'unanswerable'">
            库外应留空负例（5）
          </button>
          <button type="button" class="bench-filter" :class="{ 'is-active': filter === 'all' }" data-testid="bench-filter-all" @click="filter = 'all'">
            全部 {{ data.ragAblation.caseCount }} 题
          </button>
        </div>

        <div class="bench-table-wrap">
          <table class="bench-table" data-testid="bench-case-table">
            <thead>
              <tr>
                <th scope="col">题号与核对句</th>
                <th scope="col">类别</th>
                <th scope="col">旧版检索（Legacy）</th>
                <th scope="col">混合检索（Hybrid）</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in filteredCases" :key="item.id">
                <td>
                  <strong>{{ item.question }}</strong>
                  <span class="bench-case-id">{{ item.id }}</span>
                </td>
                <td><span class="bench-tag" :class="`is-${item.verdict}`">{{ VERDICT_LABELS[item.verdict] }}</span></td>
                <td>{{ describeArmCase(item, item.legacy) }}</td>
                <td class="is-hybrid-cell">{{ describeArmCase(item, item.hybrid) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="bench-section" aria-labelledby="bench-ingest-title">
        <div class="bench-section-head">
          <h3 id="bench-ingest-title">二、入库防幻觉三道门禁（{{ data.ingestGuard.candidates.verified }} / {{ data.ingestGuard.candidates.total }} 校验通过）</h3>
          <span class="bench-hash">收录 {{ data.ingestGuard.library.documents }} 份公报 · {{ data.ingestGuard.library.snapshots }} 份原始快照 · 拦截 {{ data.ingestGuard.candidates.blocked }} 条</span>
        </div>
        <div class="bench-guards">
          <article v-for="guard in data.ingestGuard.guards" :key="guard.id" class="bench-guard-card">
            <h4>{{ guard.label }}</h4>
            <p>{{ guard.rule }}</p>
          </article>
        </div>
      </section>

      <section class="bench-section bench-holdout" data-testid="bench-holdout-card" aria-labelledby="bench-holdout-title">
        <div class="bench-section-head">
          <h3 id="bench-holdout-title">三、独立冻结预留集（{{ data.holdoutIntegrity.version }}）与诚实边界声明</h3>
          <span class="bench-hash">清单指纹 {{ data.holdoutIntegrity.manifestSha256.slice(0, 12) }} · 冻结日期 {{ data.holdoutIntegrity.frozenAt }}</span>
        </div>
        <p class="bench-holdout-meta">
          锁定核心运行文件 <strong>{{ data.holdoutIntegrity.frozenRuntimeCount }}</strong> 个、冻结输入文件 <strong>{{ data.holdoutIntegrity.frozenInputCount }}</strong> 个；
          预留题共 <strong>{{ data.holdoutIntegrity.questionCount }}</strong> 题（代理核验通过 {{ data.holdoutIntegrity.agentPassedQuestions }} 题，待补信息 {{ data.holdoutIntegrity.needsInfoQuestions.join("、") || "无" }}；人工负责人签字状态：{{ data.holdoutIntegrity.ownerReview }}）。
        </p>
        <p class="bench-holdout-boundary">{{ data.holdoutIntegrity.paidEvaluationStatus }}</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.bench-panel { display:flex; flex-direction:column; gap:18px; }
.bench-lead { margin:0; color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.bench-status { margin:0; color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.bench-error { margin:0; padding:12px 14px; border-left:3px solid var(--sk-red); border-radius:var(--sk-r-block); background:var(--sk-red-fill); color:var(--sk-red); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.bench-section { padding:18px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-fill-2); }
.bench-section-head { display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between; gap:6px 14px; margin-bottom:14px; }
.bench-section-head h3 { margin:0; color:var(--sk-text-primary); font-size:17px; font-weight:600; line-height:25px; letter-spacing:-0.374px; }
.bench-hash { color:var(--sk-text-secondary); font-size:12px; font-family:var(--sk-font-mono); }
.bench-bars { display:grid; grid-template-columns:repeat(auto-fit,minmax(250px,1fr)); gap:12px; margin-bottom:14px; }
.bench-metric-card { padding:14px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-bg); }
.bench-metric-title { margin:0 0 10px; color:var(--sk-text-primary); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; }
.bench-bar-row { display:grid; grid-template-columns:112px minmax(0,1fr) 54px; align-items:center; gap:8px; margin-bottom:8px; font-size:12px; }
.bench-bar-row:last-child { margin-bottom:0; }
.bench-bar-label { color:var(--sk-text-secondary); overflow-wrap:anywhere; }
.bench-bar-track { height:10px; border-radius:var(--sk-r-pill); background:var(--sk-fill-3); overflow:hidden; }
.bench-bar-fill { height:100%; border-radius:var(--sk-r-pill); background:var(--sk-line-strong); }
.bench-bar-fill.is-legacy { background:var(--sk-amber); }
.bench-bar-fill.is-hybrid { background:var(--sk-link); }
.bench-bar-fill.is-alert { background:var(--sk-red); }
.bench-bar-value { text-align:right; color:var(--sk-text-primary); font-family:var(--sk-font-mono); font-size:12px; }
.bench-case-controls { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:12px; }
.bench-filter { min-height:var(--sk-touch); padding:8px 14px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-pill); background:var(--sk-bg); color:var(--sk-text-primary); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; cursor:pointer; }
.bench-filter.is-active { border-color:var(--sk-invert-bg); background:var(--sk-invert-bg); color:var(--sk-invert-text); }
.bench-table-wrap { overflow-x:auto; }
.bench-table { width:100%; border-collapse:collapse; font-size:14px; line-height:20px; letter-spacing:-0.224px; color:var(--sk-text-primary); }
.bench-table th, .bench-table td { padding:10px 12px; border:1px solid var(--sk-line); text-align:left; vertical-align:top; overflow-wrap:anywhere; }
.bench-table th { background:var(--sk-bg); color:var(--sk-text-primary); font-weight:600; }
.bench-case-id { display:block; margin-top:2px; color:var(--sk-text-secondary); font-family:var(--sk-font-mono); font-size:12px; }
.bench-tag { display:inline-block; padding:3px 9px; border-radius:var(--sk-r-tight); font-size:12px; font-weight:600; line-height:16px; white-space:nowrap; }
.bench-tag.is-supported { background:var(--sk-green-fill); color:var(--sk-green); }
.bench-tag.is-contradicted { background:var(--sk-red-fill); color:var(--sk-red); }
.bench-tag.is-unanswerable { background:var(--sk-amber-fill); color:var(--sk-amber); }
.bench-tag.is-term { background:var(--sk-fill-3); color:var(--sk-text-primary); }
.is-hybrid-cell { color:var(--sk-text-primary); font-weight:600; }
.bench-guards { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; }
.bench-guard-card { padding:14px; border:1px solid var(--sk-line); border-left:3px solid var(--sk-green); border-radius:var(--sk-r-block); background:var(--sk-green-fill); }
.bench-guard-card h4 { margin:0 0 6px; color:var(--sk-green); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; }
.bench-guard-card p { margin:0; color:var(--sk-text-primary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.bench-holdout { border-left:3px solid var(--sk-amber); background:var(--sk-amber-fill); }
.bench-holdout-meta { margin:0 0 8px; color:var(--sk-text-primary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.bench-holdout-boundary { margin:0; color:var(--sk-amber); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; }
@media (max-width:760px) {
  .bench-guards { grid-template-columns:minmax(0,1fr); }
  .bench-bar-row { grid-template-columns:92px minmax(0,1fr) 48px; }
}
</style>
