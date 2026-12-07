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
.batch-lead { margin:0; color:var(--muted); font-size:var(--sk-fs-14); line-height:1.7; letter-spacing: var(--sk-ls-14); }
.batch-top-row { display:flex; flex-wrap:wrap; align-items:flex-end; gap:10px 14px; }
.batch-title-field { flex:1 1 220px; display:flex; flex-direction:column; gap:4px; font-size:var(--sk-fs-12); color:var(--muted); letter-spacing: var(--sk-ls-12); }
.batch-title-field input { min-height:38px; padding:6px 10px; border:1px solid var(--line-strong); border-radius:var(--sk-r-tight); background:#fffefa; color:var(--ink); font:inherit; font-size:var(--sk-fs-14); letter-spacing: var(--sk-ls-14); }
.batch-controls { display:flex; flex-wrap:wrap; gap:8px; }
.batch-btn { display:inline-flex; align-items:center; justify-content:center; min-height:38px; padding:7px 13px; border:1px solid var(--line-strong); border-radius:var(--sk-r-tight); background:var(--paper); color:var(--ink); font-weight: var(--sk-w-regular); font-size: var(--sk-fs-12); line-height: 1.4; font-family: inherit; cursor:pointer; letter-spacing: var(--sk-ls-12); }
.batch-btn.primary { border-color:var(--ink); background:var(--ink); color:#fffefa; }
.batch-btn:hover { background:var(--teal-pale); }
.batch-btn.primary:hover { background:#3b496c; }
.batch-stats { display:flex; flex-wrap:wrap; gap:8px 14px; padding:8px 12px; border:1px solid var(--line); border-radius:var(--sk-r-tight); background:var(--canvas); font-size:var(--sk-fs-12); color:var(--ink); letter-spacing: var(--sk-ls-12); }
.batch-stats .is-conflict { color:var(--red); font-weight:var(--sk-w-semibold); }
.batch-stats .is-warn { color:var(--amber); font-weight:var(--sk-w-semibold); }
.batch-list { display:flex; flex-direction:column; gap:10px; margin:0; padding:0; list-style:none; }
.batch-item { display:flex; gap:12px; padding:11px; border:1px solid var(--line); border-radius:var(--sk-r-tight); background:#fffefa; }
.batch-thumb { width:72px; height:54px; object-fit:contain; border:1px solid var(--line); border-radius:var(--sk-r-tight); background:var(--paper); flex:none; }
.batch-item-main { flex:1; min-width:0; display:flex; flex-direction:column; gap:6px; }
.batch-item-head { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; }
.batch-item-head strong { color:var(--ink); font-size:var(--sk-fs-14); overflow-wrap:anywhere; letter-spacing: var(--sk-ls-14); }
.batch-status-select { min-height:30px; padding:3px 8px; border:1px solid var(--line-strong); border-radius:var(--sk-r-tight); background:var(--paper); color:var(--ink); font-weight: var(--sk-w-regular); font-size: var(--sk-fs-12); line-height: 1.4; font-family: inherit; letter-spacing: var(--sk-ls-12); }
.batch-item-summary { margin:0; color:#343c4e; font-size:var(--sk-fs-12); line-height:1.55; letter-spacing: var(--sk-ls-12); }
.batch-item-formula { margin:0; padding:3px 7px; border-radius:var(--sk-r-tight); background:var(--teal-pale); color:var(--ink); font-weight: var(--sk-w-regular); font-size: var(--sk-fs-12); line-height: 1.5; font-family: var(--sk-font-mono); overflow-wrap:anywhere; letter-spacing: var(--sk-ls-12); }
.batch-note-input { width:100%; min-height:32px; padding:4px 8px; border:1px solid var(--line); border-radius:var(--sk-r-tight); background:var(--paper); color:var(--ink); font-weight: var(--sk-w-regular); font-size: var(--sk-fs-12); line-height: 1.4; font-family: inherit; letter-spacing: var(--sk-ls-12); }
.batch-item-actions { display:flex; flex-wrap:wrap; gap:8px; }
.batch-mini-btn { min-height:30px; padding:4px 10px; border:1px solid var(--line-strong); border-radius:var(--sk-r-tight); background:var(--paper); color:var(--ink); font-weight: var(--sk-w-regular); font-size: var(--sk-fs-12); line-height: 1.4; font-family: inherit; cursor:pointer; letter-spacing: var(--sk-ls-12); }
.batch-mini-btn.is-danger { border-color:var(--red); color:var(--red); }
.batch-export-row { display:flex; flex-wrap:wrap; gap:10px; }
.batch-notice { margin:0; padding:8px 11px; border-left:3px solid #2f6b4f; border-radius:var(--sk-r-tight); background:#eef4ea; color:#215b3f; font-size:var(--sk-fs-12); letter-spacing: var(--sk-ls-12); }
@media (max-width:520px) {
  .batch-item { flex-direction:column; }
  .batch-thumb { width:100%; height:90px; }
}
</style>
