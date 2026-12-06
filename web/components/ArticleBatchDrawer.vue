<script setup lang="ts">
/**
 * 单篇文章多图核查清单抽屉：一次管理同篇文章的多张图表截图、切图核查并导出汇总体检总表。
 * 纯本地会话管理，0 次自动模型调用。
 */
import { computed, onBeforeUnmount, ref } from "vue";
import {
  ARTICLE_BATCH_MAX,
  BATCH_STATUS_LABELS,
  articleBatchFileName,
  buildArticleBatchHtml,
  buildArticleBatchMarkdown,
  summarizeBatchStats,
  type BatchItemStatus,
} from "../article-batch.js";

interface QueueItem {
  id: string;
  name: string;
  sourceKind: "sample" | "upload";
  sampleId: string | null;
  file: File | null;
  previewUrl: string;
  ownsBlobUrl: boolean;
  status: BatchItemStatus;
  summary: string;
  formula: string | null;
  note: string;
}

const props = defineProps<{
  currentImageUrl: string;
  currentName: string;
  currentSampleId: string | null;
  currentFile: File | null;
  currentStatus: BatchItemStatus;
  currentSummary: string;
  currentFormula: string | null;
}>();

const emit = defineEmits<{
  "select-sample": [sampleId: string];
  "select-upload": [file: File];
}>();

const articleTitle = ref("");
const items = ref<QueueItem[]>([]);
const notice = ref("");
let nextId = 1;

const stats = computed(() => summarizeBatchStats(items.value));

function onMultiFilesSelected(event: Event): void {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = "";
  if (!files.length) return;
  const allowed = new Set(["image/png", "image/jpeg", "image/webp"]);
  let added = 0;
  for (const file of files) {
    if (items.value.length >= ARTICLE_BATCH_MAX) break;
    if (!allowed.has(file.type) || file.size > 5 * 1024 * 1024) continue;
    const previewUrl = URL.createObjectURL(file);
    items.value.push({
      id: `batch-${nextId++}`,
      name: file.name,
      sourceKind: "upload",
      sampleId: null,
      file,
      previewUrl,
      ownsBlobUrl: true,
      status: "pending",
      summary: "",
      formula: null,
      note: "",
    });
    added += 1;
  }
  notice.value = added > 0
    ? `已加入 ${added} 张图表到本篇文章核查清单（上限 ${ARTICLE_BATCH_MAX} 张），不会自动调用模型。`
    : "没有可加入的图片（仅支持 5 MB 内 PNG / JPG / WebP，单篇上限 12 张）。";
}

function captureCurrentChart(): void {
  if (!props.currentImageUrl) {
    notice.value = "当前工作台还没有载入图表，请先选样例或上传截图。";
    return;
  }
  const existing = items.value.find((entry) => (
    props.currentSampleId
      ? entry.sampleId === props.currentSampleId
      : Boolean(props.currentFile && entry.file === props.currentFile)
  ));
  if (existing) {
    existing.status = props.currentStatus;
    existing.summary = props.currentSummary;
    existing.formula = props.currentFormula;
    notice.value = `已将工作台最新核查结论同步到「${existing.name}」。`;
    return;
  }
  if (items.value.length >= ARTICLE_BATCH_MAX) {
    notice.value = `清单已达上限（${ARTICLE_BATCH_MAX} 张），请先移出不再需要的图表。`;
    return;
  }
  items.value.push({
    id: `batch-${nextId++}`,
    name: props.currentName || "当前图表",
    sourceKind: props.currentSampleId ? "sample" : "upload",
    sampleId: props.currentSampleId,
    file: props.currentFile,
    previewUrl: props.currentImageUrl,
    ownsBlobUrl: false,
    status: props.currentStatus,
    summary: props.currentSummary,
    formula: props.currentFormula,
    note: "",
  });
  notice.value = `已将「${props.currentName || "当前图表"}」收入文章核查清单。`;
}

function openItem(item: QueueItem): void {
  if (item.sourceKind === "sample" && item.sampleId) {
    emit("select-sample", item.sampleId);
    notice.value = `已切换工作台到「${item.name}」。`;
    return;
  }
  if (item.file) {
    emit("select-upload", item.file);
    notice.value = `已切换工作台到「${item.name}」（未自动调用模型）。`;
  }
}

function removeItem(id: string): void {
  const target = items.value.find((entry) => entry.id === id);
  if (target?.ownsBlobUrl && target.previewUrl.startsWith("blob:")) {
    URL.revokeObjectURL(target.previewUrl);
  }
  items.value = items.value.filter((entry) => entry.id !== id);
}

function exportBatch(ext: "md" | "html"): void {
  if (!items.value.length) return;
  const content = ext === "md"
    ? buildArticleBatchMarkdown(articleTitle.value, items.value)
    : buildArticleBatchHtml(articleTitle.value, items.value);
  const fileName = articleBatchFileName(articleTitle.value, items.value, ext);
  const mime = ext === "md" ? "text/markdown;charset=utf-8" : "text/html;charset=utf-8";
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  notice.value = `已导出多图汇总报告 ${fileName}。`;
}

onBeforeUnmount(() => {
  for (const item of items.value) {
    if (item.ownsBlobUrl && item.previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(item.previewUrl);
    }
  }
});
</script>

<template>
  <div class="batch-drawer" data-testid="article-batch-body">
    <p class="batch-lead">
      审阅一篇长文或研报里的多张图表时，可批量加入截图或将当前样例收入清单，逐张切换核对后一次性导出「多图体检总表」。全程 0 次自动模型调用。
    </p>

    <div class="batch-top-row">
      <label class="batch-title-field">
        <span>文章／报告标题（可选）</span>
        <input
          v-model="articleTitle"
          type="text"
          maxlength="120"
          placeholder="例如：2026 消费趋势推文核查"
          data-testid="batch-article-title"
        />
      </label>
      <div class="batch-controls">
        <button type="button" class="batch-btn primary" data-testid="batch-add-current" @click="captureCurrentChart">
          收入／同步当前图表
        </button>
        <label class="batch-btn">
          <span>批量选多张截图</span>
          <input type="file" multiple accept="image/png,image/jpeg,image/webp" class="sr-only" @change="onMultiFilesSelected" />
        </label>
      </div>
    </div>

    <div v-if="items.length" class="batch-stats" data-testid="batch-stats">
      <span>共 {{ stats.total }} 张</span>
      <span>已核查 {{ stats.checked }} · 待核查 {{ stats.pending }}</span>
      <span v-if="stats.contradictory" class="is-conflict">图内矛盾 {{ stats.contradictory }}</span>
      <span v-if="stats.misleadingRisk" class="is-warn">视觉风险 {{ stats.misleadingRisk }}</span>
    </div>

    <ul v-if="items.length" class="batch-list" data-testid="batch-list">
      <li v-for="(item, index) in items" :key="item.id" class="batch-item" :data-testid="`batch-item-${index}`">
        <img :src="item.previewUrl" :alt="item.name" class="batch-thumb" />
        <div class="batch-item-main">
          <div class="batch-item-head">
            <strong>{{ index + 1 }}. {{ item.name }}</strong>
            <select v-model="item.status" class="batch-status-select" :aria-label="`${item.name} 核查状态`">
              <option v-for="(label, key) in BATCH_STATUS_LABELS" :key="key" :value="key">{{ label }}</option>
            </select>
          </div>
          <p v-if="item.summary" class="batch-item-summary">{{ item.summary }}</p>
          <p v-if="item.formula" class="batch-item-formula">{{ item.formula }}</p>
          <input
            v-model="item.note"
            type="text"
            class="batch-note-input"
            maxlength="200"
            placeholder="补充人工核查备注（会写入汇总总表）"
            :aria-label="`${item.name} 备注`"
          />
          <div class="batch-item-actions">
            <button type="button" class="batch-mini-btn" @click="openItem(item)">切到工作台</button>
            <button type="button" class="batch-mini-btn is-danger" @click="removeItem(item.id)">移出</button>
          </div>
        </div>
      </li>
    </ul>

    <div v-if="items.length" class="batch-export-row">
      <button type="button" class="batch-btn" data-testid="batch-export-md" @click="exportBatch('md')">导出多图汇总 Markdown</button>
      <button type="button" class="batch-btn" data-testid="batch-export-html" @click="exportBatch('html')">导出可视化 HTML 体检总表</button>
    </div>

    <p v-if="notice" class="batch-notice" role="status" data-testid="batch-notice">{{ notice }}</p>
  </div>
</template>

<style scoped>
.batch-drawer { display:flex; flex-direction:column; gap:12px; padding-top:10px; }
.batch-lead { margin:0; color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.batch-top-row { display:flex; flex-wrap:wrap; align-items:flex-end; gap:10px 14px; }
.batch-title-field { flex:1 1 220px; display:flex; flex-direction:column; gap:5px; font-size:12px; line-height:16px; letter-spacing:-0.12px; color:var(--sk-text-secondary); }
.batch-title-field input { min-height:var(--sk-touch); padding:8px 12px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-tight); background:var(--sk-bg); color:var(--sk-text-primary); font:inherit; font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.batch-controls { display:flex; flex-wrap:wrap; gap:8px; }
.batch-btn { display:inline-flex; align-items:center; justify-content:center; min-height:var(--sk-touch); padding:8px 16px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-pill); background:var(--sk-bg); color:var(--sk-text-primary); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; cursor:pointer; transition:var(--sk-t-color), var(--sk-t-opacity); }
.batch-btn.primary { border-color:var(--sk-invert-bg); background:var(--sk-invert-bg); color:var(--sk-invert-text); }
.batch-btn:hover { background:var(--sk-fill-2); }
.batch-btn.primary:hover { background:var(--sk-invert-bg); opacity:0.84; }
.batch-stats { display:flex; flex-wrap:wrap; gap:8px 14px; padding:10px 14px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-fill-2); font-size:14px; line-height:20px; letter-spacing:-0.224px; color:var(--sk-text-primary); }
.batch-stats .is-conflict { color:var(--sk-red); font-weight:600; }
.batch-stats .is-warn { color:var(--sk-amber); font-weight:600; }
.batch-list { display:flex; flex-direction:column; gap:10px; margin:0; padding:0; list-style:none; }
.batch-item { display:flex; gap:12px; padding:14px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-bg); }
.batch-thumb { width:72px; height:54px; object-fit:contain; border:1px solid var(--sk-line); border-radius:var(--sk-r-tight); background:var(--sk-fill-2); flex:none; }
.batch-item-main { flex:1; min-width:0; display:flex; flex-direction:column; gap:8px; }
.batch-item-head { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; }
.batch-item-head strong { color:var(--sk-text-primary); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; overflow-wrap:anywhere; }
.batch-status-select { min-height:var(--sk-touch); padding:6px 10px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-tight); background:var(--sk-bg); color:var(--sk-text-primary); font:inherit; font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.batch-item-summary { margin:0; color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.batch-item-formula { margin:0; padding:6px 10px; border-radius:var(--sk-r-tight); background:var(--sk-fill-2); color:var(--sk-text-primary); font:12px/18px var(--sk-font-mono); overflow-wrap:anywhere; }
.batch-note-input { width:100%; min-height:var(--sk-touch); padding:8px 10px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-tight); background:var(--sk-bg); color:var(--sk-text-primary); font:inherit; font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.batch-item-actions { display:flex; flex-wrap:wrap; gap:8px; }
.batch-mini-btn { min-height:var(--sk-touch); padding:8px 14px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-pill); background:var(--sk-bg); color:var(--sk-text-primary); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; cursor:pointer; }
.batch-mini-btn:hover { background:var(--sk-fill-2); }
.batch-mini-btn.is-danger { border-color:var(--sk-red); background:var(--sk-red-fill); color:var(--sk-red); }
.batch-export-row { display:flex; flex-wrap:wrap; gap:10px; }
.batch-notice { margin:0; padding:10px 14px; border-left:3px solid var(--sk-green); border-radius:var(--sk-r-block); background:var(--sk-green-fill); color:var(--sk-green); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
@media (max-width:520px) {
  .batch-item { flex-direction:column; }
  .batch-thumb { width:100%; height:90px; }
}
</style>
