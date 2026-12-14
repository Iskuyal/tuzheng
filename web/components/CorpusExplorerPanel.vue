<script setup lang="ts">
/**
 * 免 Key 37 份统计局语料 RAG 2.0 互动检索台。
 * 接通服务端 GET /api/source-audit/search：免额度、0 次模型调用，公网限流与额度耗尽时仍全天候可用。
 */
import { computed, ref } from "vue";
import GlassButtonIsland from "./glass/GlassButtonIsland.vue";
import GlassInputIsland from "./glass/GlassInputIsland.vue";
import GlassSurfaceIsland from "./glass/GlassSurfaceIsland.vue";
import GlassSelectIsland from "./glass/GlassSelectIsland.vue";
import GlassCheckboxIsland from "./glass/GlassCheckboxIsland.vue";
import {
  CORPUS_PRESETS,
  buildCorpusSearchUrl,
  summarizeCompareDiff,
  type CorpusExplorerHit,
  type CorpusExplorerPayload,
  type CorpusLibraryMode,
  type CorpusPreset,
} from "../corpus-explorer.js";

const emit = defineEmits<{
  "use-draft": [payload: { caption: string; note: string }];
}>();

const metric = ref(CORPUS_PRESETS[0].metric);
const period = ref(CORPUS_PRESETS[0].period);
const scope = ref(CORPUS_PRESETS[0].scope);
const terms = ref(CORPUS_PRESETS[0].terms);
const limit = ref(5);
const library = ref<CorpusLibraryMode>("extended");
const compare = ref(true);
const libraryOptions = [
  { value: "extended", label: "扩展官方库（37 份）" },
  { value: "baseline", label: "冻结基线库（5 份）" },
];
const limitOptions = [3, 5, 8, 10].map((value) => ({ value: String(value), label: `${value} 条` }));
const limitValue = computed(() => String(limit.value));
function pickLibrary(next: string | null): void {
  if (next === "extended" || next === "baseline") library.value = next;
}
function pickLimit(next: string | null): void {
  const parsed = Number(next);
  if ([3, 5, 8, 10].includes(parsed)) limit.value = parsed;
}

const loading = ref(false);
const errorMessage = ref("");
const actionNotice = ref("");
const payload = ref<CorpusExplorerPayload | null>(null);

const diff = computed(() => (payload.value ? summarizeCompareDiff(payload.value) : null));

function hitBasisBadge(hit: CorpusExplorerHit): string {
  if (hit.applicability.applicableForValue) return "可作数值依据";
  if (hit.applicability.applicableForTerm) return "仅作术语解释";
  return "仅作口径背景";
}

function hitBadgeTone(hit: CorpusExplorerHit): string {
  if (hit.applicability.applicableForValue) return "is-value";
  if (hit.applicability.applicableForTerm) return "is-term";
  return "is-bg";
}

async function runSearch(): Promise<void> {
  loading.value = true;
  errorMessage.value = "";
  const url = buildCorpusSearchUrl({
    metric: metric.value,
    period: period.value,
    scope: scope.value,
    terms: terms.value,
    limit: limit.value,
    library: library.value,
    compare: compare.value,
  });
  try {
    const response = await fetch(url, { method: "GET" });
    const data = (await response.json().catch(() => null)) as
      | (CorpusExplorerPayload & { error?: { message?: string } })
      | null;
    if (!response.ok || !data || !Array.isArray(data.hits)) {
      errorMessage.value = data?.error?.message ?? `检索失败（HTTP ${response.status}），请检查查询参数后重试。`;
      return;
    }
    payload.value = data;
  } catch {
    errorMessage.value = "连不上检索接口，请确认图证服务端正在运行后重试。";
  } finally {
    loading.value = false;
  }
}

function applyPreset(preset: CorpusPreset): void {
  metric.value = preset.metric;
  period.value = preset.period;
  scope.value = preset.scope;
  terms.value = preset.terms;
  void runSearch();
}

function draftCaptionForHit(hit: CorpusExplorerHit): string {
  const sourceText = hit.paragraph?.text?.trim();
  if (sourceText) {
    const firstSentence = sourceText.split(/[。！？]/)[0]?.trim() || sourceText;
    const base = firstSentence.length >= 10 ? `${firstSentence}。` : sourceText;
    return base.slice(0, 220);
  }
  const prefix = hit.basis.period ? `${hit.basis.period} ` : "";
  return `${prefix}${hit.basis.metric}：${hit.title}`.slice(0, 220);
}

function sendHitToDraft(hit: CorpusExplorerHit): void {
  const draft = draftCaptionForHit(hit);
  emit("use-draft", {
    caption: draft,
    note: `已从语料检索台填入《${hit.title}》的口径草稿，未开始核验。请按实际配文修改后点击「运行来源核验」。`,
  });
  actionNotice.value = `已将《${hit.title}》的口径草稿送入上方配文输入框。`;
}

async function copyHitParagraph(hit: CorpusExplorerHit): Promise<void> {
  const text = hit.paragraph?.text?.trim() || hit.title;
  try {
    if (!navigator.clipboard?.writeText) throw new Error("clipboard-unavailable");
    await navigator.clipboard.writeText(`${hit.title}（${hit.publishedAt}）：${text}`);
    actionNotice.value = `已复制《${hit.title}》命中段落。`;
  } catch {
    actionNotice.value = "当前环境限制剪贴板写入，可直接使用「引用口径到配文草稿」。";
  }
}
</script>

<template>
  <div class="corpus-explorer" data-testid="corpus-explorer">
    <p class="corpus-lead">
      直接检索图证内置的 <code>37</code> 份国家统计局公开发布原文与口径条目（也可切回 <code>5</code> 份冻结基线对照）。
      接口走纯本地 BM25 + TF-IDF 混合检索与旧版检索消融对照，<strong>0 次模型调用</strong>，公网额度耗尽仍全天候开放。
    </p>

    <div class="corpus-presets" role="group" aria-label="快捷检索预设">
      <GlassSurfaceIsland
        v-for="preset in CORPUS_PRESETS"
        :key="preset.id"
        class="glass-preset"
        material="tinted"
        :tint="0.55"
        swell
      >
        <button
          type="button"
          class="corpus-preset"
          :data-testid="`corpus-preset-${preset.id}`"
          :title="preset.description"
          @click="applyPreset(preset)"
        >
          <span class="corpus-preset-label">{{ preset.label }}</span>
          <span class="corpus-preset-desc">{{ preset.description }}</span>
        </button>
      </GlassSurfaceIsland>
    </div>

    <form class="corpus-form" @submit.prevent="runSearch">
      <div class="corpus-fields">
        <label class="corpus-field">
          <span>指标名</span>
          <GlassInputIsland
            v-model="metric"
            type="text"
            size="lg"
            :clearable="false"
            placeholder="例如：全国居民消费价格"
            data-testid="corpus-input-metric"
          />
        </label>
        <label class="corpus-field">
          <span>适用月份</span>
          <GlassInputIsland
            v-model="period"
            type="text"
            size="lg"
            :clearable="false"
            placeholder="例如：2026-07（可留空）"
            data-testid="corpus-input-period"
          />
        </label>
        <label class="corpus-field">
          <span>地域或范围</span>
          <GlassInputIsland
            v-model="scope"
            type="text"
            size="lg"
            :clearable="false"
            placeholder="例如：全国"
            data-testid="corpus-input-scope"
          />
        </label>
        <label class="corpus-field">
          <span>自由词（逗号分隔，最多 8 个）</span>
          <GlassInputIsland
            v-model="terms"
            type="text"
            size="lg"
            :clearable="false"
            placeholder="例如：同比,核心CPI"
            data-testid="corpus-input-terms"
          />
        </label>
      </div>

      <div class="corpus-controls">
        <GlassSelectIsland
          class="corpus-inline"
          label="语料库"
          class-name="w-full!"
          :options="libraryOptions"
          :model-value="library"
          @update:model-value="pickLibrary"
        />
        <GlassSelectIsland
          class="corpus-inline"
          label="最多条数"
          class-name="w-full!"
          :options="limitOptions"
          :model-value="limitValue"
          @update:model-value="pickLimit"
        />
        <GlassCheckboxIsland
          class="corpus-checkbox"
          v-model:checked="compare"
          label="同时对比旧版检索（消融对照）"
          size="lg"
        />
        <GlassButtonIsland
          type="submit"
          class="corpus-submit"
          data-testid="corpus-search-submit"
          :label="loading ? '正在检索…' : '免 Key 实时检索语料'"
          material="tinted"
          :disabled="loading"
        />
      </div>
    </form>

    <p v-if="errorMessage" class="corpus-error" role="alert" data-testid="corpus-error">{{ errorMessage }}</p>

    <div v-if="payload" class="corpus-results" data-testid="corpus-results">
      <div class="corpus-meta" data-testid="corpus-meta">
        <span>语料规模：<strong>{{ payload.librarySize }}</strong> 份（{{ payload.libraryMode }}）</span>
        <span>检索模式：<code>{{ payload.retrievalMode }}</code></span>
        <span>实算耗时：<code>{{ payload.durationMs }} ms</code></span>
        <span>命中：{{ payload.hits.length }} 条</span>
      </div>

      <p v-if="diff" class="corpus-diff" data-testid="corpus-compare-diff">{{ diff.headline }}</p>

      <div class="corpus-columns" :class="{ 'has-compare': payload.compare && payload.legacy }">
        <section class="corpus-column" aria-label="混合检索命中">
          <h3 class="corpus-column-title">段落级混合检索（BM25 + TF-IDF）</h3>
          <p v-if="!payload.hits.length" class="corpus-empty">本次查询没有命中任何官方资料。</p>
          <ol v-else class="corpus-hit-list" data-testid="corpus-hybrid-list">
            <li v-for="hit in payload.hits" :key="hit.id" class="corpus-hit">
              <div class="corpus-hit-head">
                <span class="corpus-hit-badge" :class="hitBadgeTone(hit)">{{ hitBasisBadge(hit) }}</span>
                <code class="corpus-hit-id">{{ hit.id }}</code>
                <span class="corpus-hit-score">综合分 {{ hit.score.toFixed(2) }}</span>
              </div>
              <a class="corpus-hit-title" :href="hit.url" target="_blank" rel="noopener noreferrer">{{ hit.title }}</a>
              <p class="corpus-hit-pub">{{ hit.publisher }} · {{ hit.publishedAt }} · 指标：{{ hit.basis.metric }}</p>
              <blockquote v-if="hit.paragraph" class="corpus-hit-paragraph">
                <p class="corpus-paragraph-text">段落 {{ hit.paragraph.index }}/{{ hit.paragraph.total }}：{{ hit.paragraph.text }}</p>
                <p class="corpus-paragraph-scores">
                  BM25 {{ hit.paragraph.keywordScore.toFixed(3) }} · TF-IDF {{ hit.paragraph.vectorScore.toFixed(3) }}
                </p>
              </blockquote>
              <p v-if="hit.revision" class="corpus-hit-revision">
                修订链：本发布于 {{ hit.revision.revisedAt }} 修订了 {{ hit.revision.supersedes }} —— {{ hit.revision.statement }}
              </p>
              <p class="corpus-hit-reasons">{{ hit.matchReasons.join(" · ") }}</p>
              <div class="corpus-hit-actions">
                <GlassButtonIsland
                  class="corpus-hit-button"
                  :data-testid="`corpus-use-draft-${hit.id}`"
                  label="引用口径到配文草稿"
                  @click="sendHitToDraft(hit)"
                />
                <GlassButtonIsland
                  v-if="hit.paragraph"
                  class="corpus-hit-button secondary"
                  label="复制命中段落"
                  @click="copyHitParagraph(hit)"
                />
              </div>
            </li>
          </ol>
          <p v-if="actionNotice" class="corpus-action-notice" role="status" data-testid="corpus-action-notice">{{ actionNotice }}</p>
        </section>

        <section v-if="payload.compare && payload.legacy" class="corpus-column is-legacy" aria-label="旧版检索对照">
          <h3 class="corpus-column-title">旧版口径检索对照（Legacy · 无段落定位）</h3>
          <p v-if="!payload.legacy.length" class="corpus-empty">旧版检索未命中任何资料。</p>
          <ol v-else class="corpus-hit-list" data-testid="corpus-legacy-list">
            <li v-for="hit in payload.legacy" :key="hit.id" class="corpus-hit">
              <div class="corpus-hit-head">
                <span class="corpus-hit-badge" :class="hitBadgeTone(hit)">{{ hitBasisBadge(hit) }}</span>
                <code class="corpus-hit-id">{{ hit.id }}</code>
                <span class="corpus-hit-score">旧分 {{ hit.score.toFixed(2) }}</span>
              </div>
              <a class="corpus-hit-title" :href="hit.url" target="_blank" rel="noopener noreferrer">{{ hit.title }}</a>
              <p class="corpus-hit-pub">{{ hit.publisher }} · {{ hit.publishedAt }} · 无句段级打分</p>
              <p class="corpus-hit-reasons">{{ hit.matchReasons.join(" · ") }}</p>
            </li>
          </ol>
        </section>
      </div>
    </div>

    <p v-else-if="!loading && !errorMessage" class="corpus-empty-hint" role="status">
      点上方任意预设按钮，或改好查询条件点「免 Key 实时检索语料」，即可现场查 37 份统计局语料并对比混合与旧版检索差异。
    </p>
  </div>
</template>

<style scoped>
.corpus-explorer { display:flex; flex-direction:column; gap:15px; }
.corpus-lead { margin:0; color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.corpus-explorer code { padding:2px 6px; border:1px solid var(--sk-line); border-radius:var(--sk-r-tight); background:var(--sk-fill-2); color:var(--sk-text-primary); font-family:var(--sk-font-mono); font-size:12px; }
.corpus-presets { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:10px; }
.corpus-preset { display:flex; flex-direction:column; gap:4px; align-items:flex-start; width:100%; min-height:var(--sk-touch); padding:13px 16px; border:0; background:transparent; color:var(--sk-text-primary); text-align:left; cursor:pointer; transition:var(--sk-t-color); }
.corpus-preset:hover { background:transparent; color:var(--sk-text-primary); }
.corpus-preset-label { font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; }
.corpus-preset-desc { color:var(--sk-text-secondary); font-size:12px; line-height:16px; letter-spacing:-0.12px; }
.corpus-form { display:flex; flex-direction:column; gap:12px; padding:16px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-fill-2); }
.corpus-fields { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:10px; }
.corpus-field { display:flex; flex-direction:column; gap:5px; font-size:12px; line-height:16px; letter-spacing:-0.12px; color:var(--sk-text-secondary); }
.corpus-inline select { min-height:var(--sk-touch); padding:8px 12px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-tight); background:var(--sk-bg); color:var(--sk-text-primary); font:inherit; font-size:14px; line-height:20px; letter-spacing:-0.224px; }
/* 玻璃输入框：里层原生 input 不再自画边框与底色，形状交给 kit */
.corpus-field :deep(.glass-field input) { min-height:0; height:100%; width:100%; padding:0; border:0; border-radius:0; background:transparent; box-shadow:none; color:var(--sk-text-primary); font:inherit; font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.corpus-field :deep(.glass-field input::placeholder) { color:var(--sk-text-tertiary); }
.corpus-field :deep(.glass-field input:focus-visible) { outline:none; }
.corpus-field :deep(.glass-field:has(input:focus-visible)) { outline:2px solid var(--sk-focus); outline-offset:2px; }
.corpus-controls { display:flex; flex-wrap:wrap; gap:12px; align-items:center; }
.corpus-inline { display:flex; align-items:center; gap:7px; font-size:12px; color:var(--sk-text-secondary); }
.corpus-checkbox { display:flex; align-items:center; gap:6px; min-height:var(--sk-touch); font-size:14px; color:var(--sk-text-primary); cursor:pointer; }
.corpus-checkbox input { accent-color:var(--sk-link); }
.corpus-submit { margin-left:auto; background:var(--sk-invert-bg); color:var(--sk-invert-text); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; transition:var(--sk-t-opacity); }
.corpus-submit:hover:not(:disabled) { opacity:0.84; }
.corpus-submit:disabled { opacity:0.5; cursor:not-allowed; }
.corpus-error { margin:0; padding:11px 14px; border:1px solid var(--sk-red-border); border-radius:var(--sk-r-block); background:var(--sk-red-fill); color:var(--sk-red); font-size:14px; line-height:20px; }
.corpus-results { display:flex; flex-direction:column; gap:14px; }
.corpus-meta { display:flex; flex-wrap:wrap; gap:10px 18px; padding:12px 14px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-fill-2); font-size:14px; line-height:20px; letter-spacing:-0.224px; color:var(--sk-text-primary); }
.corpus-diff { margin:0; padding:12px 14px; border:1px solid var(--sk-verified-border); border-radius:var(--sk-r-block); background:var(--sk-verified-fill); color:var(--sk-text-primary); font-size:14px; line-height:20px; }
.corpus-columns { display:grid; grid-template-columns:1fr; gap:14px; }
.corpus-columns.has-compare { grid-template-columns:1fr 1fr; }
.corpus-column { display:flex; flex-direction:column; gap:10px; padding:16px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-bg); min-width:0; }
.corpus-column.is-legacy { background:var(--sk-fill-2); }
.corpus-column-title { margin:0; font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; color:var(--sk-text-primary); }
.corpus-hit-list { display:flex; flex-direction:column; gap:12px; margin:0; padding-left:18px; }
.corpus-hit { padding-bottom:10px; border-bottom:1px solid var(--sk-line); overflow-wrap:anywhere; }
.corpus-hit:last-child { padding-bottom:0; border-bottom:0; }
.corpus-hit-head { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-bottom:4px; }
.corpus-hit-badge { padding:3px 9px; border-radius:var(--sk-r-tight); font-size:12px; font-weight:600; line-height:16px; letter-spacing:-0.12px; }
.corpus-hit-badge.is-value { background:var(--sk-green-fill); color:var(--sk-green); }
.corpus-hit-badge.is-term { background:var(--sk-fill-3); color:var(--sk-text-primary); }
.corpus-hit-badge.is-bg { background:var(--sk-amber-fill); color:var(--sk-amber); }
.corpus-hit-score { margin-left:auto; font-family:var(--sk-font-mono); font-size:12px; color:var(--sk-text-secondary); }
.corpus-hit-title { display:inline-block; color:var(--sk-link); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; text-decoration:underline; text-underline-offset:4px; }
.corpus-hit-pub, .corpus-hit-reasons { margin:4px 0 0; color:var(--sk-text-secondary); font-size:12px; line-height:16px; letter-spacing:-0.12px; }
.corpus-hit-paragraph { margin:8px 0 0; padding:10px 12px; border:1px solid var(--sk-line); border-radius:var(--sk-r-tight); background:var(--sk-fill-2); }
.corpus-paragraph-text { margin:0; color:var(--sk-text-primary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.corpus-paragraph-scores { margin:4px 0 0; font-family:var(--sk-font-mono); font-size:12px; color:var(--sk-green); }
.corpus-hit-revision { margin:8px 0 0; padding:8px 12px; border:1px solid var(--sk-amber-border); border-radius:var(--sk-r-tight); background:var(--sk-amber-fill); font-size:12px; color:var(--sk-text-primary); line-height:18px; }
.corpus-hit-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; }
.corpus-hit-button { color:var(--sk-text-primary); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; }
.corpus-hit-button.secondary { color:var(--sk-text-secondary); }
.corpus-action-notice { margin:8px 0 0; padding:10px 12px; border:1px solid var(--sk-verified-border); border-radius:var(--sk-r-block); background:var(--sk-verified-fill); color:var(--sk-verified); font-size:12px; line-height:18px; }
.corpus-empty, .corpus-empty-hint { margin:0; padding:14px; border:1px dashed var(--sk-line-strong); border-radius:var(--sk-r-block); color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
/* —— 玻璃：预设底板 / 输入 / 下拉 / 按钮 —— */
:deep(.glass-preset) { border-radius:var(--sk-r-block); background:var(--sk-bg); }
.corpus-field :deep(.glass-field) { width:100%; min-width:0; }
.corpus-inline :deep(.glass-select) { display:block; height:44px; min-width:180px; border-radius:var(--sk-r-tight); background:var(--sk-control-bg); color:var(--sk-text-primary); }
.corpus-inline :deep(.glass-select select) { width:100%; height:100%; min-height:0; padding:0 12px; border:0; border-radius:inherit; background:transparent; color:inherit; font:inherit; font-size:14px; line-height:20px; letter-spacing:-0.224px; cursor:pointer; }
.corpus-inline :deep(.glass-select select:focus-visible) { outline:none; }
.corpus-inline :deep(.glass-select:has(select:focus-visible)) { outline:2px solid var(--sk-focus); outline-offset:2px; }
.corpus-hit-actions { gap:8px; }

@media (max-width:760px) {
  .corpus-columns.has-compare { grid-template-columns:1fr; }
  .corpus-submit { width:100%; margin-left:0; }
}
</style>
