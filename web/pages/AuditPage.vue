<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import SiteHeader from "../components/SiteHeader.vue";
import AuditRecordList from "../components/AuditRecordList.vue";
import AuditSessionBar from "../components/AuditSessionBar.vue";
import GlassButtonIsland from "../components/glass/GlassButtonIsland.vue";
import GlassSelectIsland from "../components/glass/GlassSelectIsland.vue";
import GlassCheckboxIsland from "../components/glass/GlassCheckboxIsland.vue";
import GlassSurfaceIsland from "../components/glass/GlassSurfaceIsland.vue";
import { attachPasteListener, createPasteHandler } from "../clipboard-paste.js";
import { assessAxisRisk } from "../../shared/axis-risk.js";
import { axisBarPercent, axisRangeText as rangeTextOf, crossStateLabel } from "../cross-image-view.js";
import {
  confirmedAuditObservation,
  claimScopeView,
  compareClaimScopes,
  compareCrossGrowth,
  pickReferenceClaimId,
  type ClaimScopeView,
  type CrossElementKey,
  type CrossImageComparison,
} from "../../shared/cross-image.js";
import { auditStatusLabel, formatEventTime, groupClaimAuditRows, buildClaimAuditRows, type ClaimAuditRow } from "../audit-record-rows.js";
import { queueSourceUpgrade, takeLandingUpload } from "../upload-transfer.js";
import {
  auditReportFileName,
  buildAuditReportHtml,
  buildAuditReportMarkdown,
  buildAuditReportText,
  type AuditReportExportInput,
} from "../audit-report-export.js";
import type { BatchItemStatus } from "../article-batch.js";
import { initialValueSource, toAuditObservation, type AuditObservation, type AuditResult, type ChartObservation, type DataPointObservation, type GrowthClaimObservation, type ModelReadTrace, type ObservationSource } from "../../shared/audit.js";
import {
  applyClaimEdit,
  completeClaimReview,
  createClaimWorkspace,
  recordCorrection,
  recordReview,
  resetClaimWorkspace,
  toClaimAuditSubmission,
  updateClaimDraft,
  valuesFromObservation,
  type ClaimAuditChange,
  type ClaimAuditLog,
  type ClaimWorkspace,
  type ClaimWorkspaceEdit,
  type ClaimWorkspaceEntry,
} from "../../shared/claim-workspace.js";
import type { AnchorObservation, AnchorObservationInput, EdgeOcrToken } from "../edge-ocr/types.js";
import type { EdgeCapability } from "../edge-ocr/engine.js";

interface SampleSummary {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
}

interface CropSelection {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface CrossScopeConfirmationEvent {
  id: number;
  at: string;
  elementLabel: string;
  currentImageLabel: string;
  referenceImageLabel: string;
  currentClaimId: string;
  referenceClaimId: string;
  currentClaimText: string;
  referenceClaimText: string;
  leftValue: string | null;
  rightValue: string | null;
  originalLeftValue: string | null;
  originalRightValue: string | null;
}

const samples = ref<SampleSummary[]>([]);
const evaluationSample = ref<SampleSummary | null>(null);
const activeSampleId = ref<string | null>(null);
const chartObservation = ref<ChartObservation | null>(null);
const claimWorkspace = ref<ClaimWorkspace | null>(null);
const claimErrors = ref<Record<string, string>>({});
const busyClaimId = ref<string | null>(null);
const resetNotice = ref("");
const observation = ref<AuditObservation | null>(null);
const result = ref<AuditResult | null>(null);
const imageUrl = ref("");
const imageAlt = ref("图表预览");
const selectedFileName = ref("");
const pendingUpload = ref<File | null>(null);
const errorMessage = ref("");
const uploadErrorCode = ref("");
const busyMessage = ref("");
// 主图（重新）载入或模型读取在途。载入成功会走 setChartObservation → resetCrossImageSession，
// 把跨图会话连同在途的对照图请求一起清掉；这段时间里跨图区会开始或改变配对的操作会被静默丢弃，
// 因此跨图区据此禁用并给出说明（见 docs/adr/0001-disable-cross-picker-while-main-image-loads.md）。
const mainImageLoading = ref(false);
const modelRead = ref<ModelReadTrace | null>(null);
const modelReadRegion = ref<"crop" | "full">("full");
// 单主张路径（阶段一样例、或模型只读到一条主张）用自己的记录与会话快照，
// 规则与多主张共用 shared 里的 recordCorrection / recordReview。
const singleClaimLog = ref<ClaimAuditLog>([]);
const singleClaimId = ref("");
// 对照图：独立于当前图的观察值、确认状态与记录，移除或替换它都不影响当前图。
const referenceObservation = ref<ChartObservation | null>(null);
const referenceImageUrl = ref("");
const referenceLabel = ref("");
const referenceSampleId = ref<string | null>(null);
const referenceWorkspace = ref<ClaimWorkspace | null>(null);
const referenceClaimId = ref<string | null>(null);
const referenceFile = ref<File | null>(null);
const referenceError = ref("");
const referenceErrorCode = ref("");
const referenceBusy = ref(false);
const crossCurrentClaimId = ref<string | null>(null);
const crossConfirmedElements = ref<CrossElementKey[]>([]);
const crossScopeEvents = ref<CrossScopeConfirmationEvent[]>([]);
// 纵轴核对：轴起点可以由图上手填；覆盖值只在本次会话有效。
const axisMinOverride = ref<number | null>(null);
const axisMinInput = ref("");
const singleClaimRevision = ref(0);
const initialObservation = ref<AuditObservation | null>(null);
const cropMode = ref(false);
const cropSelection = ref<CropSelection | null>(null);
const cropPreview = ref("");
const cropError = ref("");
const previewImage = ref<HTMLImageElement | null>(null);
const imageStage = ref<HTMLElement | null>(null);
const imageViewer = ref<HTMLDialogElement | null>(null);
const imageViewerStage = ref<HTMLDivElement | null>(null);
const imageZoom = ref(1);
const imageViewerStageHeight = ref<number | null>(null);
const imageViewerHeight = ref<number | null>(null);
const isNarrowViewport = ref(false);
const evidenceLedger = ref<HTMLDetailsElement | null>(null);
const activeAuditStep = ref<"image" | "review" | "result">("image");
let dragOrigin: { x: number; y: number } | null = null;
let objectUrl: string | null = null;
let auditStepFrame: number | undefined;
let referenceRequest: AbortController | null = null;
let detachAuditPaste: (() => void) | null = null;
let auditPasteTimer: number | null = null;
const auditPasteNotice = ref("");
const upgradingToSource = ref(false);
const route = useRoute();
const router = useRouter();

// ---------------------------------------------------------------------------
// 端侧 OCR 交叉校对（可选、默认关闭）
//
// 设计取舍：
// 1. 组件与 edge-ocr 模块都用动态 import，首屏不下载任何识别相关代码；
// 2. 本环境没有注入 loader，runEdgeOcrOnImage 会立即返回 unavailable，界面据此给出降级条，
//    人工框选与文字摘录这条底线路径完全不受影响；
// 3. 「使用内置样例坐标演示」的 token 是本文件内的常量，只用来展示锚定与放大效果，绝不联网。
// ---------------------------------------------------------------------------
const AnchoredCanvas = defineAsyncComponent(() => import("../components/AnchoredImageCanvas.vue"));
// 像素级柱高标尺：同样懒加载，默认不测量；只有用户点「量一量柱高」才会下载并跑本地像素计算。
const PixelRulerPanel = defineAsyncComponent(() => import("../components/PixelRulerPanel.vue"));
// 离线图表失真体检工具箱与多图核查清单：默认折叠按需挂载，不增加首屏体积。
const ChartDistortionToolbox = defineAsyncComponent(() => import("../components/ChartDistortionToolbox.vue"));
const ArticleBatchDrawer = defineAsyncComponent(() => import("../components/ArticleBatchDrawer.vue"));

const distortionMounted = ref(false);
const batchMounted = ref(false);

function onDistortionToggle(event: Event): void {
  if ((event.target as HTMLDetailsElement | null)?.open) distortionMounted.value = true;
}

function onBatchToggle(event: Event): void {
  if ((event.target as HTMLDetailsElement | null)?.open) batchMounted.value = true;
}

const currentBatchStatus = computed<BatchItemStatus>(() => {
  if (result.value) return result.value.status;
  if (axisRisk.value?.level === "misleading-risk") return "misleading-risk";
  return "pending";
});

const currentBatchSummary = computed(() => {
  if (result.value) return result.value.summary;
  if (pixelRulerConclusion.value) return pixelRulerConclusion.value;
  if (axisRisk.value) return axisRisk.value.summary;
  return "";
});

/** 把本次会话的柱高结论留在页面上，随重置一起清空。 */
const pixelRulerConclusion = ref("");

/**
 * 柱高标尺要对照的两个数值：只有两根数据点都有数字、且单位一致时才传下去，
 * 否则传 null，让面板只报柱高、不判倍数——避免把「万元」和「%」硬比出个倍数来。
 */
const pixelRulerValues = computed<{ older: number | null; newer: number | null }>(() => {
  const current = observation.value;
  const older = current?.older;
  const newer = current?.newer;
  const olderNumber = typeof older?.value === "number" && Number.isFinite(older.value) ? older.value : null;
  const newerNumber = typeof newer?.value === "number" && Number.isFinite(newer.value) ? newer.value : null;
  const olderUnit = typeof older?.unit === "string" && older.unit.trim().length > 0 ? older.unit.trim() : null;
  const newerUnit = typeof newer?.unit === "string" && newer.unit.trim().length > 0 ? newer.unit.trim() : null;
  if (olderNumber === null || newerNumber === null || olderUnit === null || olderUnit !== newerUnit) {
    return { older: null, newer: null };
  }
  return { older: olderNumber, newer: newerNumber };
});

type EdgeAnchorModules = {
  cross: typeof import("../edge-ocr/cross-check.js");
  engine: typeof import("../edge-ocr/engine.js");
};

/** 按「增长说法对不上」样例图（960 × 640）标注的演示坐标，归一化到 0..1。 */
const EDGE_DEMO_TOKENS: EdgeOcrToken[] = [
  { text: "年营业收入增长 40%", bbox: { x: 0.056, y: 0.14, width: 0.57, height: 0.055 }, confidence: 0.94 },
  { text: "80", bbox: { x: 0.349, y: 0.55, width: 0.052, height: 0.045 }, confidence: 0.9 },
  // 这条故意读错：它紧贴在「80」右侧，用来演示「端侧读数和记录不一致」时界面怎么提示。
  { text: "88", bbox: { x: 0.405, y: 0.55, width: 0.052, height: 0.045 }, confidence: 0.66 },
  { text: "100", bbox: { x: 0.647, y: 0.506, width: 0.0625, height: 0.045 }, confidence: 0.88 },
];

const edgeModules = shallowRef<EdgeAnchorModules | null>(null);
const edgeAnchorEnabled = ref(false);
const edgeAnchorBusy = ref(false);
const edgeAnchorCapabilities = ref<EdgeCapability | null>(null);
const edgeAnchorNotice = ref("");
const edgeAnchorStatus = ref<"" | "ready" | "unavailable" | "aborted" | "failed">("");
const edgeAnchorTokens = ref<EdgeOcrToken[]>([]);
const edgeDemoMode = ref(false);
const edgeActiveId = ref<string | null>(null);
const edgeAnchorImageSize = ref({ width: 0, height: 0 });

const claimedGrowthInput = ref<HTMLInputElement | null>(null);
const olderValueInput = ref<HTMLInputElement | null>(null);
const newerValueInput = ref<HTMLInputElement | null>(null);
const titleOriginalInput = ref<HTMLTextAreaElement | null>(null);

/** 把当前主张字段摊成端侧校对输入；id 直接用字段路径，方便回跳聚焦。 */
function buildAnchorInputs(): AnchorObservationInput[] {
  const current = observation.value;
  if (!current) return [];
  const inputs: AnchorObservationInput[] = [];
  const push = (id: string, label: string, values: Array<string | null>): void => {
    const cleaned = values
      .map((value) => (value === null || value === undefined ? "" : String(value).trim()))
      .filter((value) => value.length > 0);
    if (cleaned.length > 0) inputs.push({ id, label, values: cleaned });
  };
  const percent = current.claimedGrowthPercent;
  push("titleOriginal", "图表标题原文", [current.titleOriginal]);
  push("claimedGrowthPercent", "标题声称增长", [
    percent === null ? null : `${percent}%`,
    percent === null ? null : String(percent),
  ]);
  push("older.period", "较早年份 / 类别", [current.older.period]);
  push("older.value", "较早数值", [
    current.older.value === null ? null : String(current.older.value),
    current.older.evidenceText,
  ]);
  push("newer.period", "较晚年份 / 类别", [current.newer.period]);
  push("newer.value", "较晚数值", [
    current.newer.value === null ? null : String(current.newer.value),
    current.newer.evidenceText,
  ]);
  return inputs;
}

const edgeAnchorObservations = computed<AnchorObservation[]>(() => {
  const modules = edgeModules.value;
  if (!edgeAnchorEnabled.value || !modules) return [];
  const inputs = buildAnchorInputs();
  if (inputs.length === 0) return [];
  const tokens = edgeDemoMode.value ? EDGE_DEMO_TOKENS : edgeAnchorTokens.value;
  return modules.cross.crossCheckObservations(inputs, tokens);
});

const edgeAnchorSummary = computed(() => {
  const modules = edgeModules.value;
  const empty = { matched: 0, conflict: 0, unanchored: 0, total: 0 };
  if (!modules) return empty;
  return modules.cross.summarizeObservations(edgeAnchorObservations.value);
});

function syncAnchorImageSize(): void {
  const image = previewImage.value;
  const width = image?.naturalWidth ?? 0;
  const height = image?.naturalHeight ?? 0;
  edgeAnchorImageSize.value = { width, height };
}

/** 端侧识别结果只保存在内存里，与图片一起失效。 */
function resetEdgeAnchor(): void {
  edgeAnchorEnabled.value = false;
  edgeAnchorBusy.value = false;
  edgeAnchorCapabilities.value = null;
  edgeAnchorNotice.value = "";
  edgeAnchorStatus.value = "";
  edgeAnchorTokens.value = [];
  edgeDemoMode.value = false;
  edgeActiveId.value = null;
  edgeAnchorImageSize.value = { width: 0, height: 0 };
}

async function toggleEdgeAnchor(): Promise<void> {
  if (edgeAnchorEnabled.value) {
    edgeAnchorEnabled.value = false;
    edgeDemoMode.value = false;
    edgeActiveId.value = null;
    return;
  }
  if (mainImageLoading.value || !chartObservation.value) return;
  if (!observation.value) {
    edgeAnchorNotice.value = "这张图有多条主张，请先在下方选一条主张，再回来做端侧校对。";
    edgeAnchorStatus.value = "failed";
    edgeAnchorEnabled.value = true;
    return;
  }
  const currentChart = chartObservation.value;
  edgeAnchorBusy.value = true;
  edgeAnchorNotice.value = "";
  edgeAnchorStatus.value = "";
  try {
    if (!edgeModules.value) {
      const [cross, engine] = await Promise.all([
        import("../edge-ocr/cross-check.js"),
        import("../edge-ocr/engine.js"),
      ]);
      edgeModules.value = { cross, engine };
    }
    if (chartObservation.value !== currentChart) return;
    const { engine } = edgeModules.value;
    edgeAnchorCapabilities.value = engine.detectEdgeCapabilities();
    syncAnchorImageSize();
    const image = previewImage.value;
    const outcome = await engine.runEdgeOcrOnImage({
      url: imageUrl.value,
      width: image?.naturalWidth ?? 0,
      height: image?.naturalHeight ?? 0,
    });
    if (chartObservation.value !== currentChart) return;
    if (outcome.ok) {
      edgeAnchorTokens.value = outcome.result.tokens;
      edgeAnchorStatus.value = "ready";
      edgeAnchorNotice.value = `端侧 OCR 已识别 ${outcome.result.tokens.length} 处文字（${outcome.result.engine}）。`;
    } else {
      edgeAnchorTokens.value = [];
      edgeAnchorStatus.value = outcome.status;
      edgeAnchorNotice.value = outcome.message;
    }
    edgeAnchorEnabled.value = true;
    const first = edgeAnchorObservations.value.find((item) => item.kind === "conflict");
    edgeActiveId.value = first?.id ?? null;
  } finally {
    if (chartObservation.value === currentChart) edgeAnchorBusy.value = false;
  }
}

function toggleEdgeDemo(checked: boolean): void {
  edgeDemoMode.value = checked;
  syncAnchorImageSize();
  if (checked) {
    const conflict = edgeAnchorObservations.value.find((item) => item.kind === "conflict");
    edgeActiveId.value = conflict?.id ?? edgeActiveId.value;
  } else {
    edgeActiveId.value = null;
  }
}

/** 点条目后用页面已有的输入框承接焦点，沿用原有 @input 编辑链路。 */
function focusAnchorField(id: string): void {
  const targets: Record<string, HTMLElement | null> = {
    titleOriginal: titleOriginalInput.value,
    claimedGrowthPercent: claimedGrowthInput.value,
    "older.value": olderValueInput.value,
    "newer.value": newerValueInput.value,
  };
  const target = targets[id];
  if (target) target.focus();
}

function selectAnchorItem(id: string): void {
  edgeActiveId.value = id;
  focusAnchorField(id);
}

watch([imageUrl, chartObservation], () => {
  resetEdgeAnchor();
});

const activeSample = computed(
  () => samples.value.find(({ id }) => id === activeSampleId.value)
    ?? (evaluationSample.value?.id === activeSampleId.value ? evaluationSample.value : null),
);
const hasMultipleClaims = computed(() => (chartObservation.value?.claims.length ?? 0) > 1);
const hasNoClaims = computed(() => chartObservation.value?.claims.length === 0);
const hasAnyAuditResult = computed(() => Boolean(result.value) || Boolean(claimWorkspace.value?.claims.some((claim) => claim.result)));
const claimAuditRows = computed<Record<string, ClaimAuditRow[]>>(
  () => groupClaimAuditRows(claimWorkspace.value?.events ?? []),
);
const singleClaimAuditRows = computed<ClaimAuditRow[]>(() => buildClaimAuditRows(singleClaimLog.value));
const hasManualTranscript = computed(() => {
  const draft = observation.value;
  return draft?.source === "manual" && Boolean(draft.titleOriginal || draft.older.evidenceText || draft.newer.evidenceText);
});
const hasCrossSessionChanges = computed(() => Boolean(
  referenceObservation.value || referenceFile.value || referenceImageUrl.value ||
  referenceBusy.value ||
  crossConfirmedElements.value.length || crossScopeEvents.value.length ||
  axisMinOverride.value !== null || axisMinInput.value.trim(),
));
const cropSelectionStyle = computed(() => {
  const selection = cropSelection.value;
  const image = previewImage.value;
  if (!selection || !image || !image.naturalWidth || !image.naturalHeight) return {};

  const bounds = image.getBoundingClientRect();
  const imageRatio = image.naturalWidth / image.naturalHeight;
  let contentLeft = 0;
  let contentTop = 0;
  let contentWidth = bounds.width;
  let contentHeight = bounds.height;
  if (bounds.width / bounds.height > imageRatio) {
    contentWidth = bounds.height * imageRatio;
    contentLeft = (bounds.width - contentWidth) / 2;
  } else {
    contentHeight = bounds.width / imageRatio;
    contentTop = (bounds.height - contentHeight) / 2;
  }

  return {
    left: `${((contentLeft + (selection.left / 100) * contentWidth) / bounds.width) * 100}%`,
    top: `${((contentTop + (selection.top / 100) * contentHeight) / bounds.height) * 100}%`,
    width: `${((selection.width / 100) * contentWidth / bounds.width) * 100}%`,
    height: `${((selection.height / 100) * contentHeight / bounds.height) * 100}%`,
  };
});
const sourceLabel = computed(() => {
  if (chartObservation.value?.source === "manual") return "手动录入";
  if (chartObservation.value?.source === "vision-model") return "模型读取";
  if (chartObservation.value?.source === "preset-example") return "预置示例";
  return "等待图片";
});
const confirmationLabel = computed(() => {
  if (observation.value?.source === "preset-example") {
    return observation.value.confirmed ? "示例值已确认" : "请核对示例值";
  }
  return observation.value?.confirmed ? "你已确认" : "待你确认";
});
const resultLabel = computed(() => {
  if (result.value?.status === "consistent") return "图内一致";
  if (result.value?.status === "contradictory") return "图内矛盾";
  return "需要确认";
});

function forgetObjectUrl(): void {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = null;
}

function clearCrop(): void {
  cropMode.value = false;
  cropSelection.value = null;
  cropPreview.value = "";
  cropError.value = "";
  dragOrigin = null;
}

function openImageViewer(): void {
  if (!imageUrl.value || !imageViewer.value) return;
  imageZoom.value = window.matchMedia("(max-width: 620px)").matches ? 1.5 : 1;
  imageViewer.value.showModal();
  window.requestAnimationFrame(updateImageViewerStageHeight);
}

function closeImageViewer(): void {
  imageViewer.value?.close();
}

function resetImageViewer(): void {
  imageZoom.value = 1;
  imageViewerStageHeight.value = null;
  imageViewerHeight.value = null;
}

function updateImageViewerStageHeight(): void {
  const stage = imageViewerStage.value;
  const header = imageViewer.value?.querySelector<HTMLElement>(".image-viewer-header");
  const image = stage?.querySelector<HTMLImageElement>("img");
  if (!stage || !header || !image?.naturalWidth || !image.naturalHeight) return;

  const contentWidth = Math.max(0, stage.clientWidth - 20);
  const scaledImageHeight = (contentWidth * imageZoom.value * image.naturalHeight) / image.naturalWidth + 20;
  const availableHeight = Math.max(180, window.innerHeight - header.offsetHeight - 64);
  imageViewerStageHeight.value = Math.round(Math.min(scaledImageHeight, availableHeight));
  imageViewerHeight.value = window.matchMedia("(max-width: 620px)").matches
    ? Math.min(window.innerHeight - 16, header.offsetHeight + imageViewerStageHeight.value + 4)
    : null;
}

function updateViewportMode(): void {
  isNarrowViewport.value = window.matchMedia("(max-width: 780px)").matches;
  updateImageViewerStageHeight();
  scheduleActiveAuditStep();
}

function updateActiveAuditStep(): void {
  const stepTargets: Array<{ step: "image" | "review" | "result"; id: string }> = [
    { step: "image", id: "audit-image" },
    { step: "review", id: "audit-review" },
    ...(hasAnyAuditResult.value
      ? [{ step: "result" as const, id: result.value ? "audit-result" : "audit-claim-results" }]
      : []),
  ];
  let active: "image" | "review" | "result" = "image";
  const stepLine = window.innerHeight * 0.45;
  for (const target of stepTargets) {
    const element = document.getElementById(target.id);
    if (element && element.getBoundingClientRect().top <= stepLine) active = target.step;
  }
  activeAuditStep.value = active;
}

function scheduleActiveAuditStep(): void {
  if (auditStepFrame !== undefined) return;
  auditStepFrame = window.requestAnimationFrame(() => {
    auditStepFrame = undefined;
    updateActiveAuditStep();
  });
}

watch(result, scheduleActiveAuditStep);
watch(claimWorkspace, scheduleActiveAuditStep);

function changeImageZoom(amount: number): void {
  imageZoom.value = Math.min(3, Math.max(1, imageZoom.value + amount));
  window.requestAnimationFrame(updateImageViewerStageHeight);
}

function panImageViewer(direction: -1 | 1): void {
  const stage = imageViewerStage.value;
  if (!stage) return;
  stage.scrollBy({ left: stage.clientWidth * 0.75 * direction, behavior: "smooth" });
}

function closeViewerOnBackdrop(event: MouseEvent): void {
  if (event.target === imageViewer.value) closeImageViewer();
}

function returnToImage(): void {
  imageStage.value?.scrollIntoView({ behavior: "smooth", block: "start" });
}

const auditMobileStepOptions = computed(() => [
  { value: "image", label: "01 · 图表" },
  { value: "review", label: "02 · 核对" },
  hasAnyAuditResult.value
    ? { value: "result", label: "03 · 结论" }
    : { value: "result", label: "03 · 计算后查看", disabled: true },
]);
const sampleOptions = computed(() => samples.value.map((sample) => ({ value: sample.id, label: sample.name })));
const currentClaimOptions = computed(() => (chartObservation.value?.claims ?? []).map((claim) => ({ value: claim.id, label: claim.claimText || claim.id })));
const referenceClaimOptions = computed(() => (referenceObservation.value?.claims ?? []).map((claim) => ({ value: claim.id, label: claim.claimText || claim.id })));

function jumpToAuditStep(value: string | null): void {
  const step = value as typeof activeAuditStep.value;
  if (!step) return;
  if (step === "result" && !hasAnyAuditResult.value) return;
  const targetId = step === "image"
    ? "audit-image"
    : step === "review"
      ? "audit-review"
      : result.value ? "audit-result" : "audit-claim-results";
  document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function updateErrorFrom(response: Response, payload: { error?: { message?: string } } | null): string {
  if (payload?.error?.message) return payload.error.message;
  return `请求失败（${response.status}）。请重试。`;
}

let imageRequest: AbortController | null = null;
let imageRevision = 0;

function cancelImageRequest(): void {
  imageRevision += 1;
  imageRequest?.abort();
  imageRequest = null;
  busyMessage.value = "";
  // 唯一的解锁点：换图、重新框选、取消读取、离开页面都经过这里。
  mainImageLoading.value = false;
}

function beginImageRequest(): AbortController {
  cancelImageRequest();
  const request = new AbortController();
  imageRequest = request;
  return request;
}

function cancelUploadRead(): void {
  if (!imageRequest || !pendingUpload.value) return;
  cancelImageRequest();
  uploadErrorCode.value = "READ_CANCELLED";
  errorMessage.value = "已取消这次读取。可以重新读取当前图片，或选择自制样例。";
}

function clearCurrentAudit(): void {
  resetCrossImageSession();
  chartObservation.value = null;
  claimWorkspace.value = null;
  claimErrors.value = {};
  busyClaimId.value = null;
  observation.value = null;
  initialObservation.value = null;
  singleClaimId.value = "";
  singleClaimLog.value = [];
  singleClaimRevision.value += 1;
  result.value = null;
  modelRead.value = null;
  resetNotice.value = "";
}

function setChartObservation(value: ChartObservation): void {
  resetCrossImageSession();
  chartObservation.value = value;
  claimWorkspace.value = value.claims.length > 1 ? createClaimWorkspace(value) : null;
  claimErrors.value = {};
  busyClaimId.value = null;
  resetNotice.value = "";
  const [claim] = value.claims;
  const single = value.claims.length === 1 && claim ? toAuditObservation(value, claim) : null;
  observation.value = single;
  initialObservation.value = single ? copyAuditObservation(single) : null;
  singleClaimId.value = single ? claim.id : "";
  singleClaimLog.value = [];
  singleClaimRevision.value += 1;
  result.value = null;
  crossCurrentClaimId.value = value.claims[0]?.id ?? null;
}

function copyAuditObservation(value: AuditObservation): AuditObservation {
  return {
    ...value,
    older: { ...value.older },
    newer: { ...value.newer },
    unreadableItems: [...value.unreadableItems],
  };
}

function applySingleEdit(edit: ClaimWorkspaceEdit): void {
  const current = observation.value;
  if (!current) return;

  const applied = applyClaimEdit(valuesFromObservation(current), edit);
  // 与多主张路径同一规则：数值没变就不记事件、不清结论、不动来源标记。
  if (!applied.changed) return;

  current.claimedGrowthPercent = applied.values.claimedGrowthPercent;
  current.older = { ...applied.values.older };
  current.newer = { ...applied.values.newer };
  singleClaimLog.value = recordCorrection(
    singleClaimLog.value,
    { claimId: singleClaimId.value, claimText: current.titleOriginal },
    applied.change,
  );
  singleClaimRevision.value += 1;
  resetNotice.value = "";
  invalidateResult();
}

async function loadSample(id: string): Promise<boolean> {
  const request = beginImageRequest();
  mainImageLoading.value = true;
  busyMessage.value = "正在载入预置示例…";
  errorMessage.value = "";
  uploadErrorCode.value = "";
  result.value = null;
  try {
    const response = await fetch("/api/audit/sample", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
      signal: request.signal,
    });
    const payload = await response.json().catch(() => null) as {
      observation?: ChartObservation;
      sample?: SampleSummary;
      error?: { message?: string };
    } | null;
    if (!response.ok || !payload?.observation) {
      throw new Error(updateErrorFrom(response, payload));
    }
    if (imageRequest !== request) return false;

    const sample = samples.value.find((candidate) => candidate.id === id) ?? payload.sample;
    if (!sample) throw new Error("找不到这个样例。");
    evaluationSample.value = samples.value.some((candidate) => candidate.id === id) ? null : sample;
    forgetObjectUrl();
    clearCrop();
    pendingUpload.value = null;
    imageUrl.value = sample.imageUrl;
    imageAlt.value = `${sample.name}，团队自制图表示例`;
    selectedFileName.value = "";
    activeSampleId.value = id;
    modelRead.value = null;
    setChartObservation(payload.observation);
    return true;
  } catch (error) {
    if (imageRequest === request && !request.signal.aborted) {
      errorMessage.value = error instanceof Error ? error.message : "样例载入失败，请重试。";
    }
    return false;
  } finally {
    if (imageRequest === request) {
      imageRequest = null;
      busyMessage.value = "";
      mainImageLoading.value = false;
    }
  }
}

async function loadSamples(): Promise<void> {
  const initialRevision = imageRevision;
  try {
    const response = await fetch("/api/samples");
    const payload = await response.json().catch(() => null) as { samples?: SampleSummary[] } | null;
    if (!response.ok || !payload?.samples?.length) {
      throw new Error("样例清单无法载入。请确认前后端服务已启动。");
    }
    samples.value = payload.samples;
    if (imageRevision !== initialRevision || pendingUpload.value || activeSampleId.value) return;
    const requestedId = typeof route.query.sample === "string" ? route.query.sample : null;
    if (!requestedId || !(await loadSample(requestedId))) {
      if (requestedId && imageRevision !== initialRevision + 1) return;
      await loadSample(payload.samples[0].id);
    }
  } catch (error) {
    if (imageRevision === initialRevision) {
      errorMessage.value = error instanceof Error ? error.message : "服务暂时不可用。";
    }
  }
}

function selectSample(id: string | null): void {
  if (id) void loadSample(id);
}

function prepareUpload(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  prepareUploadFile(file);
}

const modelReady = ref<boolean | null>(null);
const checkingModel = ref(false);
let statusRevision = 0;

async function checkModelAvailability(file: File): Promise<void> {
  const revision = ++statusRevision;
  checkingModel.value = true;
  try {
    const response = await fetch("/api/runtime-status", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) return;
    const status = await response.json();
    if (revision === statusRevision && pendingUpload.value === file && typeof status.modelConfigured === "boolean") {
      modelReady.value = status.modelConfigured;
    }
  } catch {
    // 诊断接口不可用时仍可手动录入或显式尝试读取。
  } finally {
    if (revision === statusRevision) checkingModel.value = false;
  }
}

// 玻璃容器在 React 挂载后才接收 Vue 的输入框，等实际节点可用再移动焦点。
watch(titleOriginalInput, input => {
  if (observation.value?.source === "manual") input?.focus();
}, { flush: "post" });

async function startManualEntry(): Promise<void> {
  if (!pendingUpload.value || busyMessage.value) return;
  if (observation.value?.source !== "manual") {
    const blank = { period: null, value: null, unit: null, evidenceText: null };
    clearCurrentAudit();
    errorMessage.value = "";
    uploadErrorCode.value = "";
    setChartObservation({
      source: "manual",
      claims: [{
        id: "manual-growth", claimText: null, metric: null, scope: null,
        claimedGrowthPercent: null, older: { ...blank }, newer: { ...blank }, unreadableItems: [],
      }],
    });
  }
  await nextTick();
  titleOriginalInput.value?.focus();
}

function editTranscript(field: "title" | "older" | "newer", event: Event): void {
  const current = observation.value;
  if (current?.source !== "manual") return;
  const text = (event.target as HTMLInputElement).value || null;
  if (field === "title") current.titleOriginal = text;
  else current[field].evidenceText = text;
  singleClaimRevision.value++;
  resetNotice.value = "";
  invalidateResult();
}

function prepareUploadFile(file: File): void {
  cancelImageRequest();
  if (file.size > 5 * 1024 * 1024) {
    uploadErrorCode.value = "IMAGE_TOO_LARGE";
    errorMessage.value = "图片不能超过 5 MB。";
    return;
  }
  if (!new Set(["image/png", "image/jpeg", "image/webp"]).has(file.type)) {
    uploadErrorCode.value = "UNSUPPORTED_IMAGE";
    errorMessage.value = "请上传 PNG、JPG 或 WebP 图片。";
    return;
  }

  forgetObjectUrl();
  clearCrop();
  objectUrl = URL.createObjectURL(file);
  imageUrl.value = objectUrl;
  imageAlt.value = `上传图片预览：${file.name}`;
  selectedFileName.value = file.name;
  pendingUpload.value = file;
  modelReady.value = null;
  void checkModelAvailability(file);
  activeSampleId.value = null;
  evaluationSample.value = null;
  clearCurrentAudit();
  errorMessage.value = "";
  uploadErrorCode.value = "";
  busyMessage.value = "";
}

async function analyzePendingUpload(): Promise<void> {
  if (!pendingUpload.value || cropMode.value || checkingModel.value || modelReady.value === false) return;
  const file = pendingUpload.value;
  const crop = cropPreview.value;
  const request = beginImageRequest();
  const sentRegion: "crop" | "full" = crop ? "crop" : "full";
  mainImageLoading.value = true;
  // 手动草稿和当前截图仍匹配。只有成功返回且用户未继续编辑时才替换。
  const manualDraft = observation.value?.source === "manual";
  const draftRevision = singleClaimRevision.value;
  if (!manualDraft) clearCurrentAudit();
  errorMessage.value = "";
  uploadErrorCode.value = "";
  busyMessage.value = "正在请求模型读取图表文字…";
  try {
    const form = new FormData();
    if (crop) {
      const cropBlob = await (await fetch(crop)).blob();
      if (imageRequest !== request) return;
      form.append("image", cropBlob, "chart-crop.png");
    } else {
      form.append("image", file);
    }

    const response = await fetch("/api/audit/image", { method: "POST", body: form, signal: request.signal });
    const payload = await response.json().catch(() => null) as {
      observation?: ChartObservation;
      modelRead?: ModelReadTrace;
      error?: { code?: string; message?: string };
    } | null;
    if (imageRequest !== request) return;
    if (!response.ok || !payload?.observation) {
      uploadErrorCode.value = payload?.error?.code ?? "VISION_REQUEST_FAILED";
      throw new Error(updateErrorFrom(response, payload));
    }
    if (manualDraft && draftRevision !== singleClaimRevision.value) {
      errorMessage.value = "读取期间你修改了手动记录，已保留最新填写的内容。";
      return;
    }
    modelRead.value = payload.modelRead ?? null;
    modelReadRegion.value = sentRegion;
    setChartObservation(payload.observation);
  } catch (error) {
    if (imageRequest === request && !request.signal.aborted) {
      modelRead.value = null;
      uploadErrorCode.value ||= "VISION_REQUEST_FAILED";
      errorMessage.value = error instanceof Error ? error.message : "图片读取失败，请重试。";
    }
  } finally {
    if (imageRequest === request) {
      imageRequest = null;
      busyMessage.value = "";
      mainImageLoading.value = false;
    }
  }
}

function toggleCropMode(): void {
  if (!imageUrl.value) return;
  // 拖动中的矩形与已生效的预览分开。取消或框选失败时仍能使用上次的预览。
  dragOrigin = null;
  cropSelection.value = null;
  cropError.value = "";
  cropMode.value = !cropMode.value;
}

// 布局变化后工具栏可能可见、画布却仍在视口之外；进入框选时把操作对象带入视口。
watch(cropMode, (active) => {
  if (active) imageStage.value?.querySelector(".crop-overlay")?.scrollIntoView({ block: "center", behavior: "instant" });
}, { flush: "post" });

function cropPoint(event: PointerEvent): { x: number; y: number } | null {
  const image = previewImage.value;
  const overlay = event.currentTarget as HTMLDivElement | null;
  if (!image || !overlay || !image.naturalWidth || !image.naturalHeight) return null;
  const bounds = overlay.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return null;
  const imageRatio = image.naturalWidth / image.naturalHeight;
  let contentLeft = 0;
  let contentTop = 0;
  let contentWidth = bounds.width;
  let contentHeight = bounds.height;
  if (bounds.width / bounds.height > imageRatio) {
    contentWidth = bounds.height * imageRatio;
    contentLeft = (bounds.width - contentWidth) / 2;
  } else {
    contentHeight = bounds.width / imageRatio;
    contentTop = (bounds.height - contentHeight) / 2;
  }
  return {
    x: Math.min(100, Math.max(0, ((event.clientX - bounds.left - contentLeft) / contentWidth) * 100)),
    y: Math.min(100, Math.max(0, ((event.clientY - bounds.top - contentTop) / contentHeight) * 100)),
  };
}

function updateCropSelection(event: PointerEvent): void {
  if (!dragOrigin) return;
  const point = cropPoint(event);
  if (!point) return;
  cropSelection.value = {
    left: Math.min(dragOrigin.x, point.x),
    top: Math.min(dragOrigin.y, point.y),
    width: Math.abs(point.x - dragOrigin.x),
    height: Math.abs(point.y - dragOrigin.y),
  };
}

function beginCrop(event: PointerEvent): void {
  if (!cropMode.value) return;
  const point = cropPoint(event);
  if (!point) return;
  dragOrigin = point;
  cropSelection.value = { left: point.x, top: point.y, width: 0, height: 0 };
  cropError.value = "";
  (event.currentTarget as HTMLDivElement).setPointerCapture(event.pointerId);
}

function finishCrop(event: PointerEvent): void {
  if (!dragOrigin) return;
  updateCropSelection(event);
  const selection = cropSelection.value;
  const image = previewImage.value;
  dragOrigin = null;
  if (!selection || !image || selection.width < 3 || selection.height < 3) {
    cropError.value = "请拖动并框住一块文字或数字区域。";
    return;
  }

  const sourceX = Math.round((selection.left / 100) * image.naturalWidth);
  const sourceY = Math.round((selection.top / 100) * image.naturalHeight);
  const sourceWidth = Math.max(1, Math.round((selection.width / 100) * image.naturalWidth));
  const sourceHeight = Math.max(1, Math.round((selection.height / 100) * image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = sourceWidth;
  canvas.height = sourceHeight;
  const context = canvas.getContext("2d");
  if (!context) {
    cropError.value = "无法生成选区预览，请重试。";
    return;
  }
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, sourceWidth, sourceHeight);
  const preview = canvas.toDataURL("image/png");
  if (!preview.startsWith("data:image/png")) {
    cropError.value = "无法生成选区预览，请缩小选区后重试。";
    return;
  }
  if (pendingUpload.value) {
    cancelImageRequest();
    if (observation.value?.source !== "manual") clearCurrentAudit();
    errorMessage.value = "";
    uploadErrorCode.value = "";
  }
  cropPreview.value = preview;
  cropMode.value = false;
  cropError.value = "";
}

function invalidateResult(): void {
  if (!observation.value) return;
  observation.value.confirmed = false;
  result.value = null;
  errorMessage.value = "";
}

function editClaim(event: Event): void {
  const raw = (event.target as HTMLInputElement).value;
  applySingleEdit({ kind: "growth-percent", value: raw === "" ? null : Number(raw) });
}

function editPoint(
  pointName: "older" | "newer",
  field: "period" | "value" | "unit",
  event: Event,
): void {
  const input = event.target as HTMLInputElement | HTMLTextAreaElement;
  if (field === "value") {
    applySingleEdit({ kind: "value", point: pointName, value: input.value === "" ? null : Number(input.value) });
    return;
  }
  applySingleEdit({ kind: field, point: pointName, value: input.value || null });
}

async function confirmAndCalculate(): Promise<void> {
  if (!observation.value) return;
  const wasConfirmed = observation.value.confirmed;
  const recordedObservation = observation.value;
  const revisionAtStart = singleClaimRevision.value;
  observation.value.confirmed = true;
  resetNotice.value = "";
  busyMessage.value = "正在用已确认数字计算…";
  errorMessage.value = "";
  result.value = null;
  try {
    const response = await fetch("/api/audit/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(observation.value),
    });
    const payload = await response.json().catch(() => null) as {
      result?: AuditResult;
      error?: { message?: string };
    } | null;
    if (!response.ok || !payload?.result) {
      throw new Error(updateErrorFrom(response, payload));
    }
    // 计算期间换图、重置或继续编辑都算会话已换，迟到的响应不写回。
    if (singleClaimRevision.value !== revisionAtStart || observation.value !== recordedObservation) return;
    result.value = payload.result;
    singleClaimLog.value = recordReview(
      singleClaimLog.value,
      { claimId: singleClaimId.value, claimText: recordedObservation.titleOriginal },
      {
        action: wasConfirmed ? "recompute" : "confirm",
        result: { status: payload.result.status, summary: payload.result.summary },
      },
    );
    if (recordedObservation.source === "manual") {
      // 先收起计算状态，再按最终布局定位，避免结果标题被滚出视口。
      busyMessage.value = "";
      await nextTick();
      if (singleClaimRevision.value === revisionAtStart && observation.value === recordedObservation && result.value) {
        const sheet = document.getElementById("audit-result");
        sheet?.focus({ preventScroll: true });
        sheet?.scrollIntoView({ block: "start" });
      }
    }
  } catch (error) {
    if (singleClaimRevision.value !== revisionAtStart || observation.value !== recordedObservation) return;
    recordedObservation.confirmed = false;
    errorMessage.value = error instanceof Error ? error.message : "计算失败，请重试。";
  } finally {
    busyMessage.value = "";
  }
}

function editWorkspaceClaim(claimId: string, edit: ClaimWorkspaceEdit): void {
  const workspace = claimWorkspace.value;
  if (!workspace) return;
  claimWorkspace.value = updateClaimDraft(workspace, claimId, edit);
  const errors = { ...claimErrors.value };
  delete errors[claimId];
  claimErrors.value = errors;
  resetNotice.value = "";
}

function editWorkspaceGrowth(event: Event, claimId: string): void {
  const input = event.target as HTMLInputElement;
  const value = input.value === "" ? null : Number(input.value);
  editWorkspaceClaim(claimId, { kind: "growth-percent", value });
}

function editWorkspacePoint(
  claimId: string,
  point: "older" | "newer",
  field: "period" | "value" | "unit",
  event: Event,
): void {
  const input = event.target as HTMLInputElement;
  if (field === "value") {
    const value = input.value === "" ? null : Number(input.value);
    editWorkspaceClaim(claimId, { kind: "value", point, value });
    return;
  }
  editWorkspaceClaim(claimId, {
    kind: field,
    point,
    value: input.value || null,
  });
}

function isProfitExercise(claimId: string): boolean {
  return activeSampleId.value === "multi-claims" && claimId === "profit-growth";
}

async function confirmWorkspaceClaim(claimId: string): Promise<void> {
  const workspace = claimWorkspace.value;
  const submission = workspace ? toClaimAuditSubmission(workspace, claimId) : null;
  if (!workspace || !submission || busyClaimId.value) return;

  // 只校验内置纠错题的已知原文，不根据标题反推真实上传图片的数值。
  if (isProfitExercise(claimId) && submission.newer.value !== 100) {
    claimErrors.value = {
      ...claimErrors.value,
      [claimId]: "2025 年利润与原图摘录不符，请对照原图中的 100 万元更正较新数值。",
    };
    return;
  }
  busyClaimId.value = claimId;
  resetNotice.value = "";
  const errors = { ...claimErrors.value };
  delete errors[claimId];
  claimErrors.value = errors;
  try {
    const response = await fetch("/api/audit/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(submission),
    });
    const payload = await response.json().catch(() => null) as {
      result?: AuditResult;
      error?: { message?: string };
    } | null;
    if (!response.ok || !payload?.result) {
      throw new Error(updateErrorFrom(response, payload));
    }
    if (claimWorkspace.value === workspace) {
      claimWorkspace.value = completeClaimReview(workspace, claimId, payload.result);
    }
  } catch (error) {
    if (claimWorkspace.value === workspace) {
      claimErrors.value = {
        ...claimErrors.value,
        [claimId]: error instanceof Error ? error.message : "计算失败，请重试。",
      };
    }
  } finally {
    if (busyClaimId.value === claimId) busyClaimId.value = null;
  }
}

const autoCheckSampleId = computed(() => {
  if (route.query.autocheck !== "1") return "";
  return typeof route.query.sample === "string" ? route.query.sample : "";
});

const judgeNoteVisible = computed(() => typeof route.query.sample === "string" && !pendingUpload.value);

// 只看 URL 决定「进来就核对一次」；重复渲染、改主张、重算都不再自动触发。
let autoCheckedSampleId = "";

async function runAutoCheck(): Promise<void> {
  const target = autoCheckSampleId.value;
  if (!target || autoCheckedSampleId === target) return;
  // 样例没载入成功就不自动核对，免得替用户对另一张图下结论。
  if (activeSampleId.value !== target) return;
  autoCheckedSampleId = target;
  const workspace = claimWorkspace.value;
  if (workspace) {
    for (const entry of workspace.claims) {
      // 纠错练习故意把原图利润 100 万元预填为 70，不能代读者确认。
      if (isProfitExercise(entry.observation.id)) continue;
      const { older, newer } = entry.draftValues;
      // 缺一个数值的主张交给人工补，自动核对不去猜。
      if (typeof older.value !== "number" || typeof newer.value !== "number") continue;
      await confirmWorkspaceClaim(entry.observation.id);
    }
    return;
  }
  await confirmAndCalculate();
}

function resetSingleClaim(): void {
  const initial = initialObservation.value;
  if (!initial || !observation.value || busyMessage.value) return;

  observation.value = copyAuditObservation(initial);
  result.value = null;
  singleClaimLog.value = [];
  singleClaimRevision.value += 1;
  resetCrossImageSession();
  errorMessage.value = "";
  resetNotice.value = "已重置本次会话：读数回到最初载入的值，确认状态、结果和审计记录已清空。";
}

function sideView(source: "current" | "reference", claimId: string | null): ClaimScopeView | null {
  if (!claimId) return null;

  if (source === "reference") {
    const chart = referenceObservation.value;
    if (!chart) return null;
    const entry = referenceWorkspace.value?.claims.find((item) => item.observation.id === claimId);
    return claimScopeView(chart, claimId, entry?.confirmedValues);
  }

  const chart = chartObservation.value;
  if (!chart) return null;
  const entry = claimWorkspace.value?.claims.find((item) => item.observation.id === claimId);
  if (entry) return claimScopeView(chart, claimId, entry.confirmedValues);
  // 单主张路径的确认状态在表单那份观察值上
  const single = observation.value;
  return claimScopeView(chart, claimId, single?.confirmed ? valuesFromObservation(single) : null);
}

const crossComparison = computed<CrossImageComparison | null>(() => {
  const left = sideView("current", crossCurrentClaimId.value);
  const right = sideView("reference", referenceClaimId.value);
  if (!left || !right) return null;
  return compareClaimScopes(left, right, crossConfirmedElements.value);
});

const referenceEntry = computed(() => {
  if (!referenceClaimId.value) return null;
  return referenceWorkspace.value?.claims.find((item) => item.observation.id === referenceClaimId.value) ?? null;
});

const referenceConfirmed = computed(() => referenceEntry.value?.confirmationState === "confirmed");

function resetPairing(): void {
  crossConfirmedElements.value = [];
  crossCurrentClaimId.value = chartObservation.value?.claims[0]?.id ?? null;
  const currentClaim = chartObservation.value?.claims.find((claim) => claim.id === crossCurrentClaimId.value);
  const reference = referenceObservation.value;
  referenceClaimId.value = reference && currentClaim
    ? pickReferenceClaimId(currentClaim, reference)
    : null;
}

function beginReferenceRequest(): AbortController {
  referenceRequest?.abort();
  const request = new AbortController();
  referenceRequest = request;
  referenceBusy.value = true;
  return request;
}

function finishReferenceRequest(request: AbortController): void {
  if (referenceRequest !== request) return;
  referenceRequest = null;
  referenceBusy.value = false;
}

function cancelReferenceRequest(): void {
  referenceRequest?.abort();
  referenceRequest = null;
  referenceBusy.value = false;
}

async function selectReferenceSample(id: string | null): Promise<void> {
  if (!id) return;
  const request = beginReferenceRequest();
  referenceError.value = "";
  referenceErrorCode.value = "";
  referenceFile.value = null;
  referenceObservation.value = null;
  referenceWorkspace.value = null;
  referenceClaimId.value = null;
  referenceSampleId.value = null;
  referenceLabel.value = "";
  crossConfirmedElements.value = [];
  releaseReferenceImageUrl();
  referenceImageUrl.value = "";
  try {
    const response = await fetch("/api/audit/sample", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
      signal: request.signal,
    });
    const payload = await response.json().catch(() => null) as { observation?: ChartObservation } | null;
    if (referenceRequest !== request) return;
    if (!response.ok || !payload?.observation) throw new Error("对照图样例无法载入。");

    const sample = samples.value.find((candidate) => candidate.id === id);
    releaseReferenceImageUrl();
    referenceObservation.value = payload.observation;
    referenceWorkspace.value = createClaimWorkspace(payload.observation);
    referenceImageUrl.value = sample?.imageUrl ?? "";
    referenceLabel.value = sample?.name ?? id;
    referenceSampleId.value = id;
    resetPairing();
  } catch (error) {
    if (referenceRequest === request && !request.signal.aborted) {
      referenceError.value = error instanceof Error ? error.message : "对照图载入失败。";
    }
  } finally {
    finishReferenceRequest(request);
  }
}

function prepareReferenceUpload(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  cancelReferenceRequest();
  if (file.size > 5 * 1024 * 1024) {
    referenceErrorCode.value = "IMAGE_TOO_LARGE";
    referenceError.value = "图片不能超过 5 MB。";
    return;
  }
  if (!new Set(["image/png", "image/jpeg", "image/webp"]).has(file.type)) {
    referenceErrorCode.value = "UNSUPPORTED_IMAGE";
    referenceError.value = "请上传 PNG、JPG 或 WebP 图片。";
    return;
  }

  releaseReferenceImageUrl();
  referenceError.value = "";
  referenceErrorCode.value = "";
  referenceFile.value = file;
  referenceObservation.value = null;
  referenceWorkspace.value = null;
  referenceClaimId.value = null;
  referenceSampleId.value = null;
  referenceLabel.value = file.name;
  referenceImageUrl.value = URL.createObjectURL(file);
}

async function readReferenceImage(): Promise<void> {
  if (!referenceFile.value || referenceBusy.value) return;
  const file = referenceFile.value;
  const request = beginReferenceRequest();
  referenceError.value = "";
  referenceErrorCode.value = "";
  try {
    const form = new FormData();
    form.append("image", file);
    const response = await fetch("/api/audit/image", { method: "POST", body: form, signal: request.signal });
    const payload = await response.json().catch(() => null) as {
      observation?: ChartObservation;
      error?: { code?: string; message?: string };
    } | null;
    if (referenceRequest !== request) return;
    if (!response.ok || !payload?.observation) {
      referenceErrorCode.value = payload?.error?.code ?? "VISION_REQUEST_FAILED";
      throw new Error(updateErrorFrom(response, payload));
    }
    referenceObservation.value = payload.observation;
    referenceWorkspace.value = createClaimWorkspace(payload.observation);
    referenceFile.value = null;
    resetPairing();
  } catch (error) {
    if (referenceRequest === request && !request.signal.aborted) {
      referenceErrorCode.value ||= "VISION_REQUEST_FAILED";
      referenceError.value = error instanceof Error ? error.message : "对照图读取失败，请重试。";
    }
  } finally {
    finishReferenceRequest(request);
  }
}

function removeReference(): void {
  cancelReferenceRequest();
  referenceObservation.value = null;
  referenceWorkspace.value = null;
  referenceClaimId.value = null;
  referenceSampleId.value = null;
  referenceLabel.value = "";
  referenceFile.value = null;
  referenceError.value = "";
  referenceErrorCode.value = "";
  crossConfirmedElements.value = [];
  releaseReferenceImageUrl();
  referenceImageUrl.value = "";
}

// 跨图层的状态同样只属于本次会话：重置时连同对照图一起清掉。
function resetCrossImageSession(): void {
  crossConfirmedElements.value = [];
  crossScopeEvents.value = [];
  axisMinOverride.value = null;
  axisMinInput.value = "";
  removeReference();
}

function releaseReferenceImageUrl(): void {
  if (referenceImageUrl.value.startsWith("blob:")) URL.revokeObjectURL(referenceImageUrl.value);
}

function confirmCrossElement(key: CrossElementKey): void {
  const element = crossComparison.value?.elements.find((candidate) => candidate.key === key);
  const currentClaimId = crossCurrentClaimId.value;
  const selectedReferenceClaimId = referenceClaimId.value;
  const currentChart = chartObservation.value;
  const selectedReferenceChart = referenceObservation.value;
  const currentClaim = currentChart?.claims.find((claim) => claim.id === currentClaimId);
  const selectedReferenceClaim = selectedReferenceChart?.claims.find((claim) => claim.id === selectedReferenceClaimId);
  if (element?.state !== "missing" || !currentClaimId || !selectedReferenceClaimId || !currentChart || !selectedReferenceChart || !currentClaim || !selectedReferenceClaim) return;
  const originalCurrent = claimScopeView(currentChart, currentClaimId);
  const originalReference = claimScopeView(selectedReferenceChart, selectedReferenceClaimId);
  if (!originalCurrent || !originalReference) return;
  const originalElement = compareClaimScopes(originalCurrent, originalReference, []).elements.find((candidate) => candidate.key === key);
  if (!originalElement) return;

  crossConfirmedElements.value = [...crossConfirmedElements.value, key];
  crossScopeEvents.value = [...crossScopeEvents.value, {
    id: crossScopeEvents.value.length + 1,
    at: new Date().toISOString(),
    elementLabel: element.label,
    currentImageLabel: activeSample.value?.name || selectedFileName.value || "你的截图",
    referenceImageLabel: referenceLabel.value,
    currentClaimId,
    referenceClaimId: selectedReferenceClaimId,
    currentClaimText: currentClaim.claimText || currentClaimId,
    referenceClaimText: selectedReferenceClaim.claimText || selectedReferenceClaimId,
    leftValue: element.left,
    rightValue: element.right,
    originalLeftValue: originalElement.left,
    originalRightValue: originalElement.right,
  }];
}

async function confirmReferenceClaim(): Promise<void> {
  const workspace = referenceWorkspace.value;
  const claimId = referenceClaimId.value;
  if (!workspace || !claimId || referenceBusy.value) return;

  const submission = toClaimAuditSubmission(workspace, claimId);
  if (!submission) return;

  const request = beginReferenceRequest();
  referenceError.value = "";
  try {
    const response = await fetch("/api/audit/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(submission),
      signal: request.signal,
    });
    const payload = await response.json().catch(() => null) as { result?: AuditResult } | null;
    if (referenceRequest !== request) return;
    if (!response.ok || !payload?.result) throw new Error("对照图计算失败，请重试。");
    if (referenceWorkspace.value === workspace) {
      referenceWorkspace.value = completeClaimReview(workspace, claimId, payload.result);
    }
  } catch (error) {
    if (referenceRequest === request && !request.signal.aborted) {
      referenceError.value = error instanceof Error ? error.message : "对照图计算失败，请重试。";
    }
  } finally {
    finishReferenceRequest(request);
  }
}

function confirmedValuesOf(source: "current" | "reference", claimId: string | null) {
  if (!claimId) return null;

  if (source === "reference") {
    return referenceEntry.value?.confirmedValues ?? null;
  }

  const entry = claimWorkspace.value?.claims.find((item) => item.observation.id === claimId);
  if (entry) return entry.confirmedValues;
  // 单主张路径：表单那份观察值本身就是用户确认过的值
  return observation.value?.confirmed ? valuesFromObservation(observation.value) : null;
}

const crossVerdict = computed(() => {
  const comparison = crossComparison.value;
  if (!comparison?.ready) return null;

  const currentChart = chartObservation.value;
  const referenceChart = referenceObservation.value;
  const currentValues = confirmedValuesOf("current", crossCurrentClaimId.value);
  const referenceValues = confirmedValuesOf("reference", referenceClaimId.value);
  if (!currentChart || !referenceChart || !currentValues || !referenceValues) return null;

  const left = confirmedAuditObservation(currentChart, crossCurrentClaimId.value ?? "", currentValues);
  const right = confirmedAuditObservation(referenceChart, referenceClaimId.value ?? "", referenceValues);
  if (!left || !right) return null;

  return compareCrossGrowth(left, right);
});

const crossStatusLabel = computed(() => {
  const status = crossVerdict.value?.status;
  if (status === "consistent") return "数值一致";
  if (status === "contradictory") return "数值冲突";
  return "待核对";
});

function evidenceExcerpt(chart: ChartObservation | null, claimId: string | null): string {
  const claim = chart?.claims.find((item) => item.id === claimId);
  if (!claim) return "缺少图中文字依据";
  const parts = [claim.older.evidenceText, claim.newer.evidenceText].filter((text) => Boolean(text?.trim()));
  return parts.length ? parts.join("；") : "缺少图中文字依据";
}

const axisRiskValues = computed<[number, number] | null>(() => {
  const chart = chartObservation.value;
  if (!chart) return null;
  for (const claim of chart.claims) {
    const values = confirmedValuesOf("current", claim.id);
    if (values && values.older.value !== null && values.newer.value !== null) {
      return [values.older.value, values.newer.value];
    }
  }
  return null;
});

const axisRisk = computed(() => {
  const axis = chartObservation.value?.axis;
  // 有柱状图轴对象才显示纵轴核对；对象内部的 null 表示该柱状图轴刻度没读清。
  if (!axis) return null;
  const values = axisRiskValues.value;
  if (!values) return null;
  return assessAxisRisk(axis, values, axisMinOverride.value);
});

const originalAxisScaleHeight = computed(() => {
  const risk = axisRisk.value;
  return risk && risk.axisMin !== null && risk.axisMax !== null
    ? risk.axisMax - risk.axisMin
    : null;
});
const zeroAxisScaleHeight = computed(() => axisRisk.value?.axisMax ?? null);
const originalAxisCaption = computed(() => {
  const risk = axisRisk.value;
  return risk && risk.axisMin !== null && risk.axisMax === null && risk.heightsOnAxis
    ? "按已知起点示意"
    : "原图轴范围";
});

const axisRiskLabel = computed(() => {
  const level = axisRisk.value?.level;
  if (level === "misleading-risk") return "可能误读";
  if (level === "ok") return "从零起点差异不大";
  return "需要确认轴范围";
});

const axisRangeText = computed(() => (axisRisk.value ? rangeTextOf(axisRisk.value) : ""));

function clearAxisMin(): void {
  axisMinOverride.value = null;
  axisMinInput.value = "";
}

const auditReportStatus = ref("");
watch(result, () => {
  auditReportStatus.value = "";
});

function currentAuditReportInput(): AuditReportExportInput | null {
  if (!result.value || !observation.value) return null;
  return {
    imageName: activeSample.value?.name ?? (selectedFileName.value || "用户上传截图"),
    observation: observation.value,
    result: result.value,
    axisRisk: axisRisk.value,
    pixelRulerConclusion: pixelRulerConclusion.value || null,
    crossVerdict: crossVerdict.value,
    referenceName: referenceLabel.value || null,
  };
}

async function copyAuditSummary(): Promise<void> {
  const input = currentAuditReportInput();
  if (!input) return;
  const text = buildAuditReportText(input);
  try {
    if (!navigator.clipboard?.writeText) throw new Error("clipboard-unavailable");
    await navigator.clipboard.writeText(text);
    auditReportStatus.value = "已复制图内核对摘要到剪贴板。";
  } catch {
    auditReportStatus.value = "当前环境限制剪贴板写入，请改用右侧导出 Markdown 或 HTML。";
  }
}

function downloadAuditReport(ext: "md" | "html"): void {
  const input = currentAuditReportInput();
  if (!input) return;
  const content = ext === "md" ? buildAuditReportMarkdown(input) : buildAuditReportHtml(input);
  const fileName = auditReportFileName(input, ext);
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
  auditReportStatus.value = `已导出 ${fileName}。`;
}

function applyAxisMin(): void {
  const value = axisMinInput.value === "" ? null : Number(axisMinInput.value);
  axisMinOverride.value = value !== null && Number.isFinite(value) ? value : null;
}

function selectCurrentClaim(value: string | null): void {
  crossCurrentClaimId.value = value ?? "";
  crossConfirmedElements.value = [];
}

function selectReferenceClaim(value: string | null): void {
  referenceClaimId.value = value ?? "";
  crossConfirmedElements.value = [];
}

const crossGateMessage = computed(() => {
  const comparison = crossComparison.value;
  if (!comparison) return "";
  if (comparison.blockers.length) {
    const names = comparison.blockers.map(
      (key) => comparison.elements.find((element) => element.key === key)?.label ?? key,
    );
    return `还差 ${names.join("、")}：不一致或图上没读到，跨图结论保持「待核对」。`;
  }
  return "两侧读数都确认后，才会给出跨图结论。";
});

function resetWorkspace(): void {
  const workspace = claimWorkspace.value;
  if (!workspace || (!workspace.events.length && !hasCrossSessionChanges.value) || busyClaimId.value) return;

  claimWorkspace.value = resetClaimWorkspace(workspace);
  claimErrors.value = {};
  resetCrossImageSession();
  resetNotice.value = "已重置本次会话：读数回到最初载入的值，确认状态、结果和审计记录已清空。";
}

function formatValue(value: number | null, unit: string | null): string {
  if (value === null) return "尚未读清";
  const formatted = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(value);
  return unit === "%" ? `${formatted}%` : `${formatted}${unit ? ` ${unit}` : ""}`;
}

function formatDuration(milliseconds: number): string {
  if (milliseconds < 1000) return `${milliseconds} 毫秒`;
  return `${(milliseconds / 1000).toFixed(1)} 秒`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
}

function formatTokenCount(value: number | null): string {
  if (value === null) return "未返回";
  return new Intl.NumberFormat("zh-CN").format(value);
}

function formatClaimPointValue(point: GrowthClaimObservation["older"]): string {
  if (point.value === null) return point.evidenceText?.trim() ? "尚未读清" : "缺少图内依据";
  return formatValue(point.value, point.unit);
}

function isPointCorrected(entry: ClaimWorkspaceEntry, point: "older" | "newer"): boolean {
  const draft = entry.draftValues[point];
  const observed = entry.observation[point];
  return draft.value !== observed.value || draft.period !== observed.period || draft.unit !== observed.unit;
}

// 标签与原始读数行的「（已更正）」用同一判据，避免出现「标签说已更正、读数行说没改」这类矛盾。
function pointSourceLabel(
  entry: ClaimWorkspaceEntry,
  point: "older" | "newer",
  source: ObservationSource,
): string {
  if (isPointCorrected(entry, point)) return valueSourceLabel("user");
  return valueSourceLabel(initialValueSource(source, entry.observation[point]));
}

function valueSourceLabel(source: DataPointObservation["valueSource"]): string {
  if (source === "model") return "模型读取 · 待确认";
  if (source === "user") return observation.value?.source === "manual" ? "用户手动录入" : "用户手动更正";
  if (source === "unreadable") return "图上暂不可读";
  return "预置示例值";
}

function noteAuditPaste(message: string): void {
  auditPasteNotice.value = message;
  if (auditPasteTimer !== null) window.clearTimeout(auditPasteTimer);
  auditPasteTimer = window.setTimeout(() => {
    auditPasteNotice.value = "";
    auditPasteTimer = null;
  }, 6000);
}

/** 图内工作台同样支持全局 Ctrl+V 粘贴截图；纯文字粘贴原样交给输入框。 */
const handleAuditPaste = createPasteHandler({
  onImage(image) {
    const file = image.file as unknown as File;
    prepareUploadFile(file);
    noteAuditPaste("已从剪贴板读取图表截图，点击「读取整张图片」或先框选后再读取。");
  },
  onRejected(reason, message) {
    if (reason === "too-large") {
      uploadErrorCode.value = "IMAGE_TOO_LARGE";
      errorMessage.value = `${message}（上限 5 MB）`;
    }
  },
});

async function resolveUpgradeImageFile(): Promise<File | null> {
  if (cropPreview.value) {
    const response = await fetch(cropPreview.value);
    if (response.ok) {
      const blob = await response.blob();
      return new File([blob], "audit-crop.png", { type: "image/png" });
    }
  }
  if (pendingUpload.value) return pendingUpload.value;
  if (!imageUrl.value) return null;
  const candidateUrl = imageUrl.value.replace(/\.svg$/i, ".png");
  const response = await fetch(candidateUrl);
  if (!response.ok) return null;
  const blob = await response.blob();
  const baseName = activeSampleId.value || "audit-chart";
  return new File([blob], `${baseName}.png`, { type: blob.type || "image/png" });
}

/**
 * 逐级核验闭环：从图内工作台带着当前图片与已确认说法进入来源核验页。
 * 只预填材料，绝不自动发起模型调用，由用户在来源页确认配文后再点运行。
 */
async function upgradeToSourceAudit(explicitClaim?: string | null): Promise<void> {
  if (upgradingToSource.value) return;
  upgradingToSource.value = true;
  try {
    const file = await resolveUpgradeImageFile();
    if (!file) {
      errorMessage.value = "当前图表暂时无法带入来源核验，请先上传图片或重试。";
      return;
    }
    const rawCaption = (explicitClaim ?? observation.value?.titleOriginal ?? result.value?.summary ?? "").trim();
    const captionText = rawCaption.slice(0, 400);
    queueSourceUpgrade({
      file,
      caption: captionText,
      note: "已从图内工作台带入图表与主张，未开始核验。请核对或补充配文后再点击「运行来源核验」。",
    });
    await router.push({ name: "source-audit" });
  } catch {
    errorMessage.value = "带入来源核验失败，请稍后重试。";
  } finally {
    upgradingToSource.value = false;
  }
}

function refreshUploadAvailability(): void {
  if (pendingUpload.value) void checkModelAvailability(pendingUpload.value);
}

onMounted(() => {
  window.addEventListener("focus", refreshUploadAvailability);
  const landingFile = takeLandingUpload();
  updateViewportMode();
  detachAuditPaste = attachPasteListener(document, handleAuditPaste);
  window.addEventListener("scroll", scheduleActiveAuditStep, { passive: true });
  if (landingFile) prepareUploadFile(landingFile);
  void loadSamples().then(async () => {
    scheduleActiveAuditStep();
    await runAutoCheck();
  });
  window.addEventListener("resize", updateViewportMode);
});
onBeforeUnmount(() => {
  cancelImageRequest();
  forgetObjectUrl();
  cancelReferenceRequest();
  releaseReferenceImageUrl();
  detachAuditPaste?.();
  detachAuditPaste = null;
  if (auditPasteTimer !== null) window.clearTimeout(auditPasteTimer);
  window.removeEventListener("focus", refreshUploadAvailability);
  window.removeEventListener("resize", updateViewportMode);
  window.removeEventListener("scroll", scheduleActiveAuditStep);
  if (auditStepFrame !== undefined) window.cancelAnimationFrame(auditStepFrame);
});
</script>

<template>
  <div class="app-shell evidence-room">
    <SiteHeader />

    <main id="top" class="page-shell room-audit">
      <section class="intro" aria-labelledby="page-title">
        <div>
          <p v-if="!pendingUpload" class="eyebrow">图表截图自检</p>
          <h1 id="page-title">{{ pendingUpload ? "核对截图中的数字" : "选择一张图，核对标题与数字" }}</h1>
          <p v-if="pendingUpload" class="intro-copy">这一步只检查图内数字，核实事实还需要来源。</p>
          <p v-else class="intro-copy">只比较图片里看得到的内容。没有原始来源时，我们不会把图内检查说成事实核验。</p>
        </div>
        <div class="scope-stamp" aria-label="当前检查范围：一张图片">
          <span class="scope-stamp-mark" aria-hidden="true">图</span>
          <span>检查范围<br /><strong>一张图 · 多条图内主张</strong></span>
        </div>
      </section>

      <p v-if="judgeNoteVisible" class="judge-demo-note" role="note">
        免 Key 演示：本卡使用内置样例与确定性规则，未调用任何模型。
        <span v-if="activeSampleId === 'multi-claims'">请展开第二条主张，核对利润预填值。用户数缺少第二期读数。</span>
      </p>

      <nav class="audit-step-nav" aria-label="页面内跳转：图表、核对、结论">
        <span class="audit-step-nav-label">
          <span class="audit-mobile-current-label" aria-hidden="true">当前图：</span>
          <strong>{{ activeSample?.name ?? (selectedFileName || "未选择图表") }}</strong>
          <small>· 页内跳转</small>
        </span>
        <a href="#audit-image" :class="{ active: activeAuditStep === 'image' }" :aria-current="activeAuditStep === 'image' ? 'location' : undefined"><span>01</span> 图表</a>
        <a href="#audit-review" :class="{ active: activeAuditStep === 'review' }" :aria-current="activeAuditStep === 'review' ? 'location' : undefined"><span>02</span> 核对</a>
          <a v-if="hasAnyAuditResult" :href="result ? '#audit-result' : '#audit-claim-results'" :class="{ active: activeAuditStep === 'result' }" :aria-current="activeAuditStep === 'result' ? 'location' : undefined"><span>03</span> 结论</a>
          <span v-else aria-disabled="true"><span>03</span> 待计算</span>
        <GlassSelectIsland
          class="audit-mobile-step-picker"
          label="当前步骤"
          class-name="w-full!"
          :options="auditMobileStepOptions"
          :model-value="activeAuditStep"
          @update:model-value="jumpToAuditStep"
        />
      </nav>

      <details class="audit-extra-panel audit-batch-panel" data-testid="article-batch-panel" @toggle="onBatchToggle">
        <summary class="audit-extra-summary">
          <span>整篇文章多图核查清单</span>
          <small v-if="!pendingUpload">一次管理多张图表截图并导出汇总 Markdown / HTML 体检表 · 0 次自动调用</small>
        </summary>
        <ArticleBatchDrawer
          v-if="batchMounted"
          :current-image-url="imageUrl"
          :current-name="activeSample?.name ?? (selectedFileName || '未命名图表')"
          :current-sample-id="activeSampleId"
          :current-file="pendingUpload"
          :current-status="currentBatchStatus"
          :current-summary="currentBatchSummary"
          :current-formula="result?.formula ?? null"
          @select-sample="id => void loadSample(id)"
          @select-upload="prepareUploadFile"
        />
      </details>

      <div class="workspace-grid">
        <section id="audit-image" class="image-column" aria-labelledby="image-section-title">
          <div class="section-heading">
            <div>
              <p class="eyebrow">选择检查对象</p>
              <h2 id="image-section-title">图表截图</h2>
            </div>
            <GlassSurfaceIsland class="upload-glass" material="tinted" :tint="0.7">
              <label class="upload-button" for="chart-upload">
                <span aria-hidden="true">＋</span> 上传我的截图
                <input
                  id="chart-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  @change="prepareUpload"
                />
              </label>
            </GlassSurfaceIsland>
          </div>

          <div v-if="cropPreview && pendingUpload" class="pending-crop-preview">
            <img :src="cropPreview" alt="准备发送给视觉模型的手动选区" />
            <span>当前选区预览 · 读取时只发送此区域</span>
          </div>
          <div v-if="pendingUpload" class="upload-read-action">
            <span v-if="!checkingModel && modelReady === false" role="status">
              尚未配置模型。可直接手动录入，或<RouterLink to="/settings" target="_blank" rel="noopener">在新标签页配置模型</RouterLink>后回来读取。
            </span>
            <GlassButtonIsland type="button" label="手动录入 · 免密钥" class="read-image-button"
              :disabled="Boolean(busyMessage)" @click="startManualEntry" />
            <GlassButtonIsland
              class="read-image-button"
              :label="(uploadErrorCode ? '重试读取' : '读取') + (cropPreview ? '选中区域' : '整张图片')"
              :disabled="Boolean(busyMessage) || cropMode || checkingModel || modelReady === false"
              @click="analyzePendingUpload"
            />
            <GlassButtonIsland v-if="busyMessage === '正在请求模型读取图表文字…'" type="button" class="read-cancel-button" label="取消读取" @click="cancelUploadRead" />
            <span v-if="observation?.source === 'manual' && modelReady === true">读取成功后将替换手动记录，失败或取消会保留草稿。</span>
            <span v-if="checkingModel" role="status">正在检查模型配置…</span>
            <span v-else-if="modelReady !== false">{{ modelReady === true ? "已配置模型。" : "配置状态暂时未知。" }}{{ cropPreview ? "只会把框选区域发送给已配置的模型服务。" : "点击后把图片发送给已配置的模型服务读取。" }}</span>
          </div>
          <div class="sample-list" aria-label="团队自制样例">
            <GlassSurfaceIsland
              v-for="sample in samples"
              :key="sample.id"
              class="sample-pill"
              :class="{ 'is-active': activeSampleId === sample.id }"
              material="tinted"
              :tint="0.7"
            >
              <button
                class="sample-button"
                :class="{ active: activeSampleId === sample.id }"
                :aria-pressed="activeSampleId === sample.id"
                :title="sample.description"
                @click="loadSample(sample.id)"
              >
                <span class="sample-button-name">{{ sample.name }}</span>
                <span class="sample-button-detail">{{ sample.description }}</span>
              </button>
            </GlassSurfaceIsland>
          </div>

          <div v-if="samples.length" class="mobile-sample-picker">
            <div class="mobile-sample-current">
              <small>当前检查对象</small>
              <strong>{{ activeSample?.name ?? (selectedFileName ? "你的截图" : "尚未选择") }}</strong>
            </div>
            <GlassSelectIsland
              label="切换自制样例"
              class-name="w-full!"
              placeholder="选择一张样例"
              :options="sampleOptions"
              :model-value="activeSampleId"
              @update:model-value="selectSample"
            />
          </div>

          <figure ref="imageStage" class="image-stage">
            <div class="image-stage-head">
              <span class="image-label"><span class="image-label-dot"></span>原图预览</span>
              <span v-if="activeSample" class="image-filename">来源：团队自制样例</span>
              <span v-else-if="selectedFileName" class="image-filename">{{ selectedFileName }}</span>
              <span v-else class="image-filename">PNG · JPG · WebP，最大 5 MB</span>
              <GlassButtonIsland
                class="crop-toggle"
                type="button"
                :label="cropMode ? '取消框选' : cropPreview ? '重新框选' : '框选证据区域'"
                :disabled="!imageUrl"
                :aria-pressed="cropMode"
                @click="toggleCropMode"
              />
              <GlassButtonIsland v-if="imageUrl" class="zoom-image-button" type="button" label="放大查看" @click="openImageViewer" />
            </div>
            <div v-if="imageUrl" class="chart-frame">
              <div class="chart-image-wrap">
                <img ref="previewImage" :src="imageUrl" :alt="imageAlt" />
                <div
                  v-if="cropMode"
                  class="crop-overlay"
                  aria-label="拖动以框选证据区域"
                  @pointerdown="beginCrop"
                  @pointermove="updateCropSelection"
                  @pointerup="finishCrop"
                  @pointercancel="toggleCropMode"
                ></div>
                <div
                  v-if="cropMode && cropSelection"
                  class="crop-selection"
                  :style="cropSelectionStyle"
                  aria-hidden="true"
                ></div>
                <span v-if="cropMode" class="crop-instruction">拖动框住标题或数字</span>
              </div>
            </div>
            <div v-else class="image-empty">
              <div class="empty-grid" aria-hidden="true"><span></span><span></span><span></span></div>
              <strong>先选一个样例，或上传图表截图</strong>
              <span>支持清晰数字标注的柱状图与折线图</span>
            </div>
            <figcaption v-if="activeSample" class="sample-caption">
              <span>团队自制</span>
              <span>没有对应的真实业务数据</span>
            </figcaption>
          </figure>

          <details class="audit-extra-panel" :open="!pendingUpload">
            <summary class="audit-extra-summary"><span>柱高测量与手动校准</span></summary>
            <!-- 像素级柱高标尺：懒加载组件，默认不跑测量；点按钮才读像素、给确定性判定，不调用模型。 -->
            <PixelRulerPanel
              v-if="imageUrl"
              :image-url="imageUrl"
              :crop-image-url="cropPreview ?? undefined"
              :caption="activeSample ? '团队自制样例：纵轴刻度以图上标注为准' : undefined"
              :older-value="pixelRulerValues.older"
              :newer-value="pixelRulerValues.newer"
              @apply="pixelRulerConclusion = $event"
            />
            <p v-if="pixelRulerConclusion" class="pixel-ruler-conclusion" data-testid="pixel-ruler-conclusion" role="status">
              <span>本次核验说明</span>
              {{ pixelRulerConclusion }}
            </p>
          </details>

          <details class="audit-extra-panel" data-testid="distortion-toolbox" @toggle="onDistortionToggle">
            <summary class="audit-extra-summary">
              <span>更多离线图表失真体检（饼图 / 多柱 / 折线）</span>
              <small>0 次模型调用 · 检查占比加总、多柱截断与折线坡度</small>
            </summary>
            <ChartDistortionToolbox v-if="distortionMounted" @apply="pixelRulerConclusion = $event" />
          </details>

          <dialog
            ref="imageViewer"
            class="image-viewer"
            :style="imageViewerHeight ? { height: `${imageViewerHeight}px` } : undefined"
            aria-labelledby="image-viewer-title"
            @click="closeViewerOnBackdrop"
            @close="resetImageViewer"
          >
            <div class="image-viewer-header">
              <div>
                <h2 id="image-viewer-title">放大核对图表</h2>
                <p>放大后可左右滚动查看两侧，也可用方向按钮移动。</p>
              </div>
              <GlassButtonIsland type="button" class="image-viewer-close" material="tinted" label="关闭" @click="closeImageViewer" />
              <div class="image-viewer-controls">
                <div class="image-viewer-control-group" role="group" aria-label="图表缩放">
                  <GlassButtonIsland type="button" class="image-viewer-zoom" material="tinted" aria-label="缩小图表" label="−" :disabled="imageZoom <= 1" @click="changeImageZoom(-0.5)" />
                  <output>{{ Math.round(imageZoom * 100) }}%</output>
                  <GlassButtonIsland type="button" class="image-viewer-zoom" material="tinted" aria-label="放大图表" label="＋" :disabled="imageZoom >= 3" @click="changeImageZoom(0.5)" />
                </div>
                <div v-if="imageZoom > 1" class="image-viewer-control-group" role="group" aria-label="移动图表">
                  <GlassButtonIsland type="button" class="image-viewer-zoom" material="tinted" aria-label="向左查看图表" label="←" @click="panImageViewer(-1)" />
                  <GlassButtonIsland type="button" class="image-viewer-zoom" material="tinted" aria-label="向右查看图表" label="→" @click="panImageViewer(1)" />
                </div>
              </div>
            </div>
            <div
              ref="imageViewerStage"
              class="image-viewer-stage"
              :style="imageViewerStageHeight ? { height: `${imageViewerStageHeight}px` } : undefined"
            >
              <img :src="imageUrl" :alt="imageAlt" :style="{ width: `${imageZoom * 100}%` }" @load="updateImageViewerStageHeight" />
            </div>
          </dialog>

          <p v-if="cropError" class="crop-error" role="alert">{{ cropError }}</p>
          <p v-if="auditPasteNotice" class="audit-paste-notice" role="status" data-testid="audit-paste-notice">{{ auditPasteNotice }}</p>
          <p class="privacy-note">
            预置示例使用本地观察值。上传图片（或直接按 Ctrl+V 粘贴截图）仅在点击读取时发送给你在设置页配置的模型服务；可先框选需要检查的区域。
          </p>

          <!-- 端侧 OCR 交叉校对：默认关闭，点开后才按需加载组件与识别模块，不影响上面的原图与框选流程。 -->
          <section class="edge-anchor" data-testid="edge-anchor" aria-labelledby="edge-anchor-title">
            <div class="edge-anchor-head">
              <div class="edge-anchor-heading">
                <h2 id="edge-anchor-title">端侧 OCR 交叉校对</h2>
                <p>对照图上位置检查读数。需先取得读数，未加载离线识别引擎时可用样例演示。</p>
              </div>
              <GlassButtonIsland
                type="button"
                class="edge-anchor-toggle"
                testid="edge-anchor-toggle"
                :label="edgeAnchorEnabled ? '收起端侧校对' : '端侧 OCR 交叉校对与坐标定位'"
                :aria-pressed="edgeAnchorEnabled"
                :disabled="edgeAnchorBusy || mainImageLoading || !chartObservation"
                @click="toggleEdgeAnchor"
              />
            </div>

            <p v-if="edgeAnchorCapabilities" class="edge-anchor-caps" data-testid="edge-anchor-caps">
              <span>端侧能力</span>
              <span :class="{ on: edgeAnchorCapabilities.webgpu }">WebGPU {{ edgeAnchorCapabilities.webgpu ? "可用" : "不可用" }}</span>
              <span :class="{ on: edgeAnchorCapabilities.wasm }">WASM {{ edgeAnchorCapabilities.wasm ? "可用" : "不可用" }}</span>
              <span :class="{ on: edgeAnchorCapabilities.worker }">Worker {{ edgeAnchorCapabilities.worker ? "可用" : "不可用" }}</span>
            </p>

            <p
              v-if="edgeAnchorNotice"
              class="edge-anchor-notice"
              :class="{ warn: edgeAnchorStatus !== 'ready', busy: edgeAnchorBusy }"
              data-testid="edge-anchor-notice"
              role="status"
            >
              {{ edgeAnchorBusy ? "正在检查端侧识别能力…" : edgeAnchorNotice }}
            </p>

            <div v-if="edgeAnchorEnabled && edgeModules" class="edge-anchor-body">
              <div class="edge-anchor-summary" data-testid="edge-anchor-summary">
                <span class="edge-anchor-summary-total" data-testid="edge-anchor-total">共 {{ edgeAnchorSummary.total }} 项</span>
                <span class="edge-anchor-chip is-matched" data-testid="edge-anchor-matched">端云一致 {{ edgeAnchorSummary.matched }} 项</span>
                <span class="edge-anchor-chip is-conflict" data-testid="edge-anchor-conflict">分歧 {{ edgeAnchorSummary.conflict }} 项</span>
                <span class="edge-anchor-chip is-unanchored" data-testid="edge-anchor-unanchored">未锚定 {{ edgeAnchorSummary.unanchored }} 项</span>
              </div>

              <div class="edge-anchor-demo">
                <GlassCheckboxIsland
                  data-testid="edge-anchor-demo-toggle"
                  label="使用内置样例坐标演示"
                  description="坐标写在本页里，只用来演示锚定与放大效果，不联网、不读取你的图片。"
                  :checked="edgeDemoMode"
                  @update:checked="toggleEdgeDemo"
                />
              </div>

              <AnchoredCanvas
                :image-url="imageUrl"
                :natural-width="edgeAnchorImageSize.width"
                :natural-height="edgeAnchorImageSize.height"
                :observations="edgeAnchorObservations"
                :active-id="edgeActiveId"
                :show-demo-hint="edgeDemoMode"
                @select="selectAnchorItem"
              />

              <p v-if="!edgeDemoMode && edgeAnchorStatus !== 'ready'" class="edge-anchor-fallback">
                端侧识别为空时，条目会全部落在「未锚定」，原图位置仍需你自己框选；打开上面的演示开关可以看到完整的锚定与放大效果。
              </p>
            </div>
          </section>
        </section>

        <section id="audit-review" class="review-column" aria-labelledby="observation-title">
          <div class="section-heading review-heading">
            <div>
              <p class="eyebrow">{{ observation?.source === "manual" ? "对照原图填写两期读数和单位" : "先检查识别结果" }}</p>
              <h2 id="observation-title">图中主张与观察</h2>
            </div>
          <div v-if="chartObservation" class="observation-meta">
              <span class="source-badge" :class="chartObservation.source">{{ sourceLabel }}</span>
              <span v-if="observation" class="confirmation-state" :class="{ confirmed: observation.confirmed }">{{ confirmationLabel }}</span>
              <span v-else-if="hasMultipleClaims" class="confirmation-state informational">各项主张可独立核对</span>
              <span v-else-if="hasNoClaims" class="confirmation-state">未发现可核对主张</span>
            </div>
          </div>

          <section v-if="modelRead" class="model-read" aria-label="模型读取过程">
            <div class="model-read-head">
              <span class="model-read-kicker">模型读取过程</span>
              <span class="model-read-facts">
                <span class="model-read-model">{{ modelRead.model }}</span>
                <span>耗时 {{ formatDuration(modelRead.latencyMs) }}</span>
                <span>发送{{ modelReadRegion === "crop" ? "框选区域" : "整张图片" }}（{{ formatBytes(modelRead.imageBytes) }}）</span>
                <span v-if="modelRead.usage">
                  用量 输入 {{ formatTokenCount(modelRead.usage.inputTokens) }} / 输出 {{ formatTokenCount(modelRead.usage.outputTokens) }} tokens
                </span>
              </span>
            </div>
            <details class="model-read-raw">
              <summary>模型原始返回（未经校验）</summary>
              <pre>{{ modelRead.rawText }}</pre>
              <p class="model-read-note">
                以上是模型直接返回的文本。它通过结构校验后才生成下方核对表里的观察值与来源标记；模型不返回确认状态、计算值或结论。
                <span v-if="modelRead.requestId" class="model-read-request">响应 id：{{ modelRead.requestId }}</span>
              </p>
            </details>
          </section>

          <AuditSessionBar
            v-if="hasMultipleClaims && chartObservation && claimWorkspace"
            :disabled="(!claimWorkspace.events.length && !hasCrossSessionChanges) || busyClaimId !== null"
            :notice="resetNotice"
            @reset="resetWorkspace"
          />
          <div v-if="hasMultipleClaims && chartObservation && claimWorkspace" id="audit-claim-results" class="claim-observation-list" aria-label="图内主张和证据">
            <details v-for="(entry, index) in claimWorkspace.claims" :key="entry.observation.id" class="claim-observation-card" :open="index === 0">
              <summary class="claim-observation-summary">
                <span class="claim-observation-number">主张 {{ index + 1 }}</span>
                <span class="confirmation-state" :class="{ confirmed: entry.confirmationState === 'confirmed' }">{{ entry.confirmationState === "confirmed" ? "输入已确认" : "待核对" }}</span>
                <strong class="claim-observation-title">{{ entry.observation.claimText || "主张原文尚未读清" }}</strong>
                <span class="claim-observation-toggle"><span class="claim-toggle-closed">查看证据</span><span class="claim-toggle-open">收起证据</span></span>
              </summary>
              <div class="claim-observation-body">
                <p v-if="isProfitExercise(entry.observation.id) && !entry.result"
                  class="confirm-hint">这是读数纠错练习。请对照原图的 2025 年利润，核对预填值后再计算。</p>
                <label class="field-block claim-workspace-growth">
                  <span class="field-label">标题声称增长</span>
                  <span class="input-with-suffix">
                    <GlassSurfaceIsland class="glass-plate glass-number" material="tinted" :tint="0.72">
                      <input
                        :value="entry.draftValues.claimedGrowthPercent ?? ''"
                        type="number"
                        step="any"
                        :disabled="busyClaimId === entry.observation.id"
                        @input="editWorkspaceGrowth($event, entry.observation.id)"
                      />
                    </GlassSurfaceIsland>
                    <span>%</span>
                  </span>
                  <small>图上原文：{{ entry.observation.claimText || "尚未读清" }}</small>
                </label>
                <div class="claim-observation-points">
                  <section class="claim-observation-point">
                    <div class="claim-point-head">
                      <span class="field-label">较早观察</span>
                      <span class="value-source">{{ pointSourceLabel(entry, 'older', claimWorkspace.source) }}</span>
                    </div>
                    <p class="claim-raw-observation">
                      图上原始读数：{{ entry.observation.older.period || "时间未读取" }} · {{ formatClaimPointValue(entry.observation.older) }}
                      <span v-if="isPointCorrected(entry, 'older')" class="claim-raw-corrected">（已更正）</span>
                    </p>
                    <div class="claim-workspace-point-fields">
                      <label class="field-block">
                        <span class="field-label">核对时间</span>
                        <GlassSurfaceIsland class="glass-plate" material="tinted" :tint="0.72">
                          <input :value="entry.draftValues.older.period ?? ''" maxlength="80" :disabled="busyClaimId === entry.observation.id" @input="editWorkspacePoint(entry.observation.id, 'older', 'period', $event)" />
                        </GlassSurfaceIsland>
                      </label>
                      <label class="field-block">
                        <span class="field-label">核对数值</span>
                        <GlassSurfaceIsland class="glass-plate" material="tinted" :tint="0.72">
                          <input :value="entry.draftValues.older.value ?? ''" type="number" step="any" :disabled="busyClaimId === entry.observation.id" @input="editWorkspacePoint(entry.observation.id, 'older', 'value', $event)" />
                        </GlassSurfaceIsland>
                      </label>
                      <label class="field-block">
                        <span class="field-label">单位</span>
                        <GlassSurfaceIsland class="glass-plate" material="tinted" :tint="0.72">
                          <input :value="entry.draftValues.older.unit ?? ''" maxlength="40" :disabled="busyClaimId === entry.observation.id" @input="editWorkspacePoint(entry.observation.id, 'older', 'unit', $event)" />
                        </GlassSurfaceIsland>
                      </label>
                    </div>
                    <blockquote><span class="claim-evidence-label">图内证据</span>{{ entry.observation.older.evidenceText || "缺少图中文字依据" }}</blockquote>
                  </section>
                  <section class="claim-observation-point">
                    <div class="claim-point-head">
                      <span class="field-label">较新观察</span>
                      <span class="value-source">{{ pointSourceLabel(entry, 'newer', claimWorkspace.source) }}</span>
                    </div>
                    <p class="claim-raw-observation">
                      {{ isProfitExercise(entry.observation.id) ? "练习预填值" : "图上原始读数" }}：{{ entry.observation.newer.period || "时间未读取" }} · {{ formatClaimPointValue(entry.observation.newer) }}
                      <span v-if="isPointCorrected(entry, 'newer')" class="claim-raw-corrected">（已更正）</span>
                    </p>
                    <div class="claim-workspace-point-fields">
                      <label class="field-block">
                        <span class="field-label">核对时间</span>
                        <GlassSurfaceIsland class="glass-plate" material="tinted" :tint="0.72">
                          <input :value="entry.draftValues.newer.period ?? ''" maxlength="80" :disabled="busyClaimId === entry.observation.id" @input="editWorkspacePoint(entry.observation.id, 'newer', 'period', $event)" />
                        </GlassSurfaceIsland>
                      </label>
                      <label class="field-block">
                        <span class="field-label">核对数值</span>
                        <GlassSurfaceIsland class="glass-plate" material="tinted" :tint="0.72">
                          <input :value="entry.draftValues.newer.value ?? ''" type="number" step="any" :disabled="busyClaimId === entry.observation.id" @input="editWorkspacePoint(entry.observation.id, 'newer', 'value', $event)" />
                        </GlassSurfaceIsland>
                      </label>
                      <label class="field-block">
                        <span class="field-label">单位</span>
                        <GlassSurfaceIsland class="glass-plate" material="tinted" :tint="0.72">
                          <input :value="entry.draftValues.newer.unit ?? ''" maxlength="40" :disabled="busyClaimId === entry.observation.id" @input="editWorkspacePoint(entry.observation.id, 'newer', 'unit', $event)" />
                        </GlassSurfaceIsland>
                      </label>
                    </div>
                    <blockquote><span class="claim-evidence-label">图内证据</span>{{ entry.observation.newer.evidenceText || "缺少图中文字依据" }}</blockquote>
                  </section>
                </div>
                <ul v-if="entry.observation.unreadableItems.length" class="unreadable-list" aria-label="无法辨认内容">
                  <li v-for="item in entry.observation.unreadableItems" :key="item">暂时无法辨认：{{ item }}</li>
                </ul>
                <GlassButtonIsland
                  class="confirm-button"
                  :label="busyClaimId === entry.observation.id ? '正在计算…' : entry.confirmationState === 'confirmed' ? '重新计算此主张' : '确认并计算此主张'"
                  :disabled="busyClaimId !== null"
                  @click="confirmWorkspaceClaim(entry.observation.id)"
                />
                <p class="confirm-hint">此操作只更新当前主张；其他主张的确认状态与结果保持不变。</p>
                <div v-if="claimErrors[entry.observation.id]" class="error-message" role="alert">{{ claimErrors[entry.observation.id] }}</div>
                <section v-if="entry.result" class="result-sheet claim-result-sheet" :aria-label="`${entry.observation.claimText || '主张'}的图内结果`">
                  <div class="result-sheet-top">
                    <span class="result-kicker">当前主张的图内结果</span>
                    <span class="result-status" :class="entry.result.status">
                      <span class="result-status-mark" aria-hidden="true"></span>
                      {{ auditStatusLabel(entry.result.status) }}
                    </span>
                  </div>
                  <h4 class="result-title">{{ entry.result.summary }}</h4>
                  <p v-if="entry.result.formula" class="formula-line"><span>公式</span><code>{{ entry.result.formula }}</code></p>
                  <ul v-if="entry.result.reasons.length" class="result-reasons">
                    <li v-for="reason in entry.result.reasons" :key="reason">{{ reason }}</li>
                  </ul>
                  <p class="result-boundary">这只说明已确认的图内观察与主张是否一致，不代表现实数据已核实。</p>
                  <GlassButtonIsland
                    type="button"
                    class="upgrade-source-button"
                    :label="upgradingToSource ? '正在带入来源核验…' : '带此主张与图表去查官方来源 →'"
                    :disabled="upgradingToSource"
                    @click="upgradeToSourceAudit(entry.observation.claimText)"
                  />
                </section>
                <AuditRecordList
                  v-if="claimAuditRows[entry.observation.id]?.length"
                  :rows="claimAuditRows[entry.observation.id]"
                />
              </div>
            </details>
          </div>

          <div v-else-if="observation" class="observation-form">
            <AuditSessionBar
              :disabled="(!singleClaimAuditRows.length && !hasManualTranscript && !hasCrossSessionChanges) || Boolean(busyMessage)"
              :notice="resetNotice"
              @reset="resetSingleClaim"
            />

            <label class="field-block title-field">
              <span class="field-label">{{ observation.source === "manual" ? "照图填写标题或增长说法" : "图表标题 · 原图摘录 · 只读" }}</span>
              <GlassSurfaceIsland class="glass-plate glass-textarea" material="tinted" :tint="0.72">
                <textarea
                  ref="titleOriginalInput"
                  data-testid="field-titleOriginal"
                  :value="observation.titleOriginal ?? ''"
                  rows="2"
                  maxlength="240"
                  :placeholder="observation.source === 'manual' ? '如：年营业收入增长 40%' : '图片中的标题尚未读清'"
                  :readonly="observation.source !== 'manual'"
                  @input="editTranscript('title', $event)"
                ></textarea>
              </GlassSurfaceIsland>
            </label>

            <label class="field-block claim-field">
              <span class="field-label">标题声称增长</span>
              <span class="input-with-suffix">
                <GlassSurfaceIsland class="glass-plate glass-number" material="tinted" :tint="0.72">
                  <input
                    ref="claimedGrowthInput"
                    data-testid="field-claimedGrowthPercent"
                    :value="observation.claimedGrowthPercent ?? ''"
                    type="number"
                    step="any"
                    placeholder="未提取"
                    @input="editClaim"
                  />
                </GlassSurfaceIsland>
                <span>%</span>
              </span>
            </label>

            <div class="point-editor">
              <div class="point-editor-head">
                <div><span class="field-label">较早数值</span><span class="period-hint">时间顺序以标签为准</span></div>
                <span class="value-source">{{ valueSourceLabel(observation.older.valueSource) }}</span>
              </div>
              <div class="point-fields">
                <label class="field-block period-field">
                  <span class="field-label">年份 / 类别</span>
                  <GlassSurfaceIsland class="glass-plate" material="tinted" :tint="0.72">
                    <input
                      :value="observation.older.period ?? ''"
                      maxlength="80"
                      placeholder="如：2024 年"
                      @input="editPoint('older', 'period', $event)"
                    />
                  </GlassSurfaceIsland>
                </label>
                <label class="field-block number-field">
                    <span class="field-label">数值 · 可核对</span>
                  <GlassSurfaceIsland class="glass-plate glass-number" material="tinted" :tint="0.72">
                    <input
                      ref="olderValueInput"
                      data-testid="field-older-value"
                      :value="observation.older.value ?? ''"
                      type="number"
                      step="any"
                      placeholder="未读清"
                      @input="editPoint('older', 'value', $event)"
                    />
                  </GlassSurfaceIsland>
                </label>
                <label class="field-block unit-field">
                  <span class="field-label">单位</span>
                  <GlassSurfaceIsland class="glass-plate" material="tinted" :tint="0.72">
                    <input
                      :value="observation.older.unit ?? ''"
                      maxlength="40"
                      placeholder="如：万元"
                      @input="editPoint('older', 'unit', $event)"
                    />
                  </GlassSurfaceIsland>
                </label>
              </div>
              <div class="field-block evidence-field">
                <div class="evidence-field-head">
                  <label class="field-label" for="older-evidence">{{ observation.source === "manual" ? "照抄原图数字及单位" : "原图上的数字 · 只读" }}</label>
                  <GlassButtonIsland class="evidence-locate-button" type="button" aria-label="回到原图核对较早数值" label="回看原图" @click="returnToImage" />
                </div>
                <GlassSurfaceIsland class="glass-plate glass-readonly" material="tinted" :tint="0.72">
                  <input
                    id="older-evidence"
                    maxlength="240"
                    :value="observation.older.evidenceText ?? ''"
                    :readonly="observation.source !== 'manual'"
                    @input="editTranscript('older', $event)"
                  />
                </GlassSurfaceIsland>
              </div>
            </div>

            <div class="point-editor newer-editor">
              <div class="point-editor-head">
                <div><span class="field-label">较新数值</span><span class="period-hint">较早之后的观察值</span></div>
                <span class="value-source">{{ valueSourceLabel(observation.newer.valueSource) }}</span>
              </div>
              <div class="point-fields">
                <label class="field-block period-field">
                  <span class="field-label">年份 / 类别</span>
                  <GlassSurfaceIsland class="glass-plate" material="tinted" :tint="0.72">
                    <input
                      :value="observation.newer.period ?? ''"
                      maxlength="80"
                      placeholder="如：2025 年"
                      @input="editPoint('newer', 'period', $event)"
                    />
                  </GlassSurfaceIsland>
                </label>
                <label class="field-block number-field">
                    <span class="field-label">数值 · 可核对</span>
                  <GlassSurfaceIsland class="glass-plate glass-number" material="tinted" :tint="0.72">
                    <input
                      ref="newerValueInput"
                      data-testid="field-newer-value"
                      :value="observation.newer.value ?? ''"
                      type="number"
                      step="any"
                      placeholder="未读清"
                      @input="editPoint('newer', 'value', $event)"
                    />
                  </GlassSurfaceIsland>
                </label>
                <label class="field-block unit-field">
                  <span class="field-label">单位</span>
                  <GlassSurfaceIsland class="glass-plate" material="tinted" :tint="0.72">
                    <input
                      :value="observation.newer.unit ?? ''"
                      maxlength="40"
                      placeholder="如：万元"
                      @input="editPoint('newer', 'unit', $event)"
                    />
                  </GlassSurfaceIsland>
                </label>
              </div>
              <div class="field-block evidence-field">
                <div class="evidence-field-head">
                  <label class="field-label" for="newer-evidence">{{ observation.source === "manual" ? "照抄原图数字及单位" : "原图上的数字 · 只读" }}</label>
                  <GlassButtonIsland class="evidence-locate-button" type="button" aria-label="回到原图核对较新数值" label="回看原图" @click="returnToImage" />
                </div>
                <GlassSurfaceIsland class="glass-plate glass-readonly" material="tinted" :tint="0.72">
                  <input
                    id="newer-evidence"
                    maxlength="240"
                    :value="observation.newer.evidenceText ?? ''"
                    :readonly="observation.source !== 'manual'"
                    @input="editTranscript('newer', $event)"
                  />
                </GlassSurfaceIsland>
              </div>
            </div>

            <ul v-if="observation.unreadableItems.length" class="unreadable-list" aria-label="无法辨认内容">
              <li v-for="item in observation.unreadableItems" :key="item">暂时无法辨认：{{ item }}</li>
            </ul>

            <GlassButtonIsland
              class="confirm-button"
              :label="observation.confirmed ? '确认读数并重新计算' : '确认读数并计算'"
              :disabled="Boolean(busyMessage)"
              @click="confirmAndCalculate"
            />
            <p class="confirm-hint">
              {{ observation.confirmed ? "读数已确认；更改任一字段后，需要重新确认并更新结论。" : "确认前不输出确定的数值结论，请先核对图中读数。" }}
            </p>
          </div>

          <div v-else-if="hasNoClaims" class="review-empty">
            <span class="review-empty-mark" aria-hidden="true">?</span>
            <strong>没有发现可核对的增长率主张</strong>
            <p>当前图片没有返回可核对的主张，因此不会生成图内结论。</p>
          </div>

          <div v-else class="review-empty">
            <span class="review-empty-mark" aria-hidden="true">?</span>
            <strong>{{ pendingUpload ? "图片已就绪，可手动录入或用模型读取" : "读取后，先由你核对每个数字" }}</strong>
            <p>{{ pendingUpload ? "可以先在左侧框选图表区域，再读取标题、数值和单位。" : "如果模型看错了年份、数值或单位，可以直接在这里更正。" }}</p>
          </div>

          <div v-if="busyMessage" class="busy-message" role="status" aria-live="polite">
            <span class="spinner" aria-hidden="true"></span>{{ busyMessage }}
          </div>
          <div v-if="errorMessage" class="error-message" role="alert">
            {{ errorMessage }}
            <span v-if="uploadErrorCode === 'MODEL_NOT_CONFIGURED'"> <RouterLink to="/settings">前往模型设置并测试连接</RouterLink>，保存后返回重试。</span>
            <span v-else-if="uploadErrorCode === 'VISION_TIMEOUT'">可缩小图片或框选图表区域，再点击重试读取。</span>
            <span v-else-if="uploadErrorCode === 'INVALID_MODEL_OUTPUT'">这次输出未用于计算；请重试读取或选用明确标记的预置示例。</span>
            <span v-else-if="uploadErrorCode === 'VISION_REQUEST_FAILED'">请检查服务连接后重试，或选用预置示例。</span>
            <span v-else-if="uploadErrorCode === 'UNSUPPORTED_IMAGE' || uploadErrorCode === 'IMAGE_TOO_LARGE'">请选择符合要求的另一张图片。</span>
          </div>

          <section v-if="result && observation" id="audit-result" class="result-sheet" tabindex="-1" aria-live="polite" aria-labelledby="result-title">
            <div class="result-sheet-top">
              <span class="result-kicker">图内结论</span>
              <span class="result-status" :class="result.status">
                <span class="result-status-mark" aria-hidden="true"></span>
                {{ resultLabel }}
              </span>
            </div>
            <h3 id="result-title" class="result-title">{{ result.summary }}</h3>
            <p v-if="result.formula" class="formula-line">
              <span>公式</span>
              <code>{{ result.formula }}</code>
            </p>
            <p v-else class="formula-line formula-missing">
              补全并确认两个数值、单位和时间后，才会代入增长率公式。
            </p>
            <ul v-if="result.reasons.length" class="result-reasons">
              <li v-for="reason in result.reasons" :key="reason">{{ reason }}</li>
            </ul>
            <p class="result-boundary">这只说明标题与已确认的图中文字是否一致；没有原始数据来源，不能核实真实数据。</p>
            <div class="result-next-actions">
              <a class="evidence-jump" href="#evidence-details">查看完整证据摘录</a>
              <GlassButtonIsland
                type="button"
                class="upgrade-source-button"
                testid="upgrade-to-source-audit"
                :label="upgradingToSource ? '正在带入来源核验…' : '有配文或想查官方口径？带图进入来源核验 →'"
                :disabled="upgradingToSource"
                @click="upgradeToSourceAudit(observation.titleOriginal)"
              />
            </div>
            <div class="audit-report-actions" data-testid="audit-report-actions">
              <GlassButtonIsland type="button" class="audit-export-button" testid="audit-copy-summary" label="复制图内核对摘要" @click="copyAuditSummary" />
              <GlassButtonIsland type="button" class="audit-export-button" testid="audit-export-md" label="导出 Markdown 核对单" @click="downloadAuditReport('md')" />
              <GlassButtonIsland type="button" class="audit-export-button" testid="audit-export-html" label="导出可视化 HTML 核稿卡" @click="downloadAuditReport('html')" />
              <span v-if="auditReportStatus" class="audit-export-status" role="status" data-testid="audit-export-status">{{ auditReportStatus }}</span>
            </div>
          </section>

          <AuditRecordList v-if="singleClaimAuditRows.length" :rows="singleClaimAuditRows" />

          <section v-if="axisRisk" class="axis-section" aria-labelledby="axis-title">
            <div class="section-heading cross-heading">
              <div>
                <p class="eyebrow">柱状图呈现方式</p>
                <h3 id="axis-title" class="cross-title">纵轴核对</h3>
              </div>
              <span class="result-status" :class="axisRisk.level === 'misleading-risk' ? 'contradictory' : axisRisk.level === 'ok' ? 'consistent' : 'needs-confirmation'">
                <span class="result-status-mark" aria-hidden="true"></span>
                {{ axisRiskLabel }}
              </span>
            </div>

            <p class="axis-summary">{{ axisRisk.summary }}</p>
            <ul v-if="axisRisk.reasons.length" class="result-reasons">
              <li v-for="reason in axisRisk.reasons" :key="reason">{{ reason }}</li>
            </ul>

            <div class="axis-compare">
              <figure class="axis-panel">
                <figcaption>{{ originalAxisCaption }}{{ axisRangeText }}</figcaption>
                <div class="axis-bars" :aria-label="`${originalAxisCaption}下的柱高：${axisRisk.heightsOnAxis?.join('、') ?? '未读到'}`">
                  <span class="axis-bar" :style="{ height: `${axisBarPercent(axisRisk.heightsOnAxis, 0, originalAxisScaleHeight)}%` }"></span>
                  <span class="axis-bar" :style="{ height: `${axisBarPercent(axisRisk.heightsOnAxis, 1, originalAxisScaleHeight)}%` }"></span>
                </div>
                <span class="axis-panel-note">{{ axisRisk.heightsOnAxis ? axisRisk.heightsOnAxis.join(" / ") : "未读到" }}</span>
                <small v-if="axisRisk.axisMin !== null && axisRisk.axisMax === null && axisRisk.heightsOnAxis" class="axis-panel-note">轴上限未读到；柱高以较高的已确认数值为顶端，仅供示意。</small>
              </figure>
              <figure class="axis-panel">
                <figcaption>从零起点</figcaption>
                <div class="axis-bars" :aria-label="`从零起点重画的柱高：${axisRisk.heightsFromZero.join('、')}`">
                  <span class="axis-bar" :style="{ height: `${axisBarPercent(axisRisk.heightsFromZero, 0, zeroAxisScaleHeight)}%` }"></span>
                  <span class="axis-bar" :style="{ height: `${axisBarPercent(axisRisk.heightsFromZero, 1, zeroAxisScaleHeight)}%` }"></span>
                </div>
                <span class="axis-panel-note">
                  {{ axisRisk.heightsFromZero.join(" / ") }}{{ axisRisk.unit ? ` ${axisRisk.unit}` : "" }}
                  <template v-if="axisRisk.fromZeroRatio !== null">· 高度比 1 : {{ axisRisk.fromZeroRatio }}</template>
                </span>
              </figure>
            </div>

            <div class="axis-input">
              <label>
                <span>纵轴最小值{{ axisRisk.axisMin === null ? "" : `（当前 ${axisRisk.axisMin}）` }}</span>
                <GlassSurfaceIsland class="glass-plate glass-number glass-axis" material="tinted" :tint="0.72">
                  <input v-model="axisMinInput" type="number" step="any" placeholder="如：80" />
                </GlassSurfaceIsland>
              </label>
              <GlassButtonIsland class="cross-confirm-button" type="button" label="按这个起点重新判断" @click="applyAxisMin" />
              <GlassButtonIsland v-if="axisMinOverride !== null" class="cross-confirm-button" type="button" label="恢复图上读数" @click="clearAxisMin" />
            </div>

            <p class="result-boundary">「可能误读」说的是呈现方式，不是造假判断；这张图也可能只是排版选择。对照图按已确认的读数重画，不经过模型。</p>
          </section>

          <section id="audit-cross" class="cross-section" aria-labelledby="cross-title">
            <div class="section-heading cross-heading">
              <div>
                <p class="eyebrow">两张图对照</p>
                <h3 id="cross-title" class="cross-title">跨图核对</h3>
              </div>
              <span v-if="referenceLabel" class="cross-reference-label">对照图：{{ referenceLabel }}</span>
            </div>

            <p v-if="mainImageLoading" class="cross-lock-note" role="status">
              主图还在载入，跨图区暂时不能操作；载入完成后才能选择或更换对照图。
            </p>

            <div v-if="!referenceObservation" class="cross-empty">
              <p>放一张对照图，核对两张图对同一指标的说法是否一致。只有指标、时间、单位和范围都对齐的主张才会进入比较。</p>
              <div class="cross-picker-row">
                <GlassSelectIsland
                  class="cross-picker"
                  label="选择对照图"
                  class-name="w-full!"
                  placeholder="选一张样例"
                  :options="sampleOptions"
                  :model-value="referenceSampleId"
                  :disabled="mainImageLoading"
                  @update:model-value="selectReferenceSample"
                />
                <label class="cross-picker cross-upload">
                  <span>或上传一张</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" :disabled="mainImageLoading" @change="prepareReferenceUpload" />
                </label>
              </div>
              <div v-if="referenceFile" class="cross-read-action">
                <span>{{ referenceFile.name }}</span>
                <GlassButtonIsland
                  class="read-image-button"
                  :label="referenceBusy ? '正在读取…' : referenceErrorCode ? '重试读取这张对照图' : '读取这张对照图'"
                  :disabled="referenceBusy || mainImageLoading"
                  @click="readReferenceImage"
                />
              </div>
            </div>

            <div v-else class="cross-body">
              <figure v-if="referenceImageUrl" class="cross-thumb">
                <img :src="referenceImageUrl" :alt="`对照图：${referenceLabel}`" />
                <figcaption>{{ referenceLabel }}</figcaption>
              </figure>

              <div class="cross-picker-row">
                <GlassSelectIsland
                  class="cross-picker"
                  label="当前图主张"
                  class-name="w-full!"
                  :options="currentClaimOptions"
                  :model-value="crossCurrentClaimId"
                  :disabled="mainImageLoading"
                  @update:model-value="selectCurrentClaim"
                />
                <GlassSelectIsland
                  class="cross-picker"
                  label="对照图主张"
                  class-name="w-full!"
                  placeholder="选择要比较的主张"
                  :options="referenceClaimOptions"
                  :model-value="referenceClaimId"
                  :disabled="mainImageLoading"
                  @update:model-value="selectReferenceClaim"
                />
              </div>

              <p v-if="!referenceClaimId" class="cross-side-note">
                两张图里没有指标名相同的主张。请手动选一条对照主张，或先确认两张图的指标是不是同一口径。
              </p>

              <p v-else class="cross-side-note">
                <template v-if="!referenceConfirmed">
                  对照图的读数还没确认；未确认的读数不参与比较。
                  <GlassButtonIsland
                    class="cross-confirm-button"
                    type="button"
                    :label="referenceBusy ? '正在计算…' : '确认对照图读数'"
                    :disabled="referenceBusy || mainImageLoading"
                    @click="confirmReferenceClaim"
                  />
                </template>
                <template v-else-if="referenceEntry?.result">
                  对照图读数已确认，其图内结论为 <strong>{{ auditStatusLabel(referenceEntry.result.status) }}</strong>。
                </template>
              </p>

              <div v-if="crossComparison" class="cross-elements" aria-label="口径四要素">
                <div class="cross-elements-head">
                  <span>要素</span><span>当前图</span><span>对照图</span><span>比对</span><span></span>
                </div>
                <div
                  v-for="element in crossComparison.elements"
                  :key="element.key"
                  class="cross-element"
                  :class="element.state"
                >
                  <span class="cross-element-label">{{ element.label }}</span>
                  <span class="cross-element-value">{{ element.left ?? "未读到" }}</span>
                  <span class="cross-element-value">{{ element.right ?? "未读到" }}</span>
                  <span class="cross-element-state">{{ crossStateLabel(element.state) }}</span>
                  <GlassButtonIsland
                    v-if="element.state === 'missing'"
                    class="cross-confirm-button"
                    type="button"
                    label="确认一致"
                    :disabled="mainImageLoading"
                    @click="confirmCrossElement(element.key)"
                  />
                  <span v-else></span>
                </div>
              </div>

              <p v-if="crossComparison" class="cross-gate" :class="{ ready: crossComparison.ready }">
                {{ crossComparison.ready ? "口径四要素一致、两侧读数都已确认，可以比较。" : crossGateMessage }}
              </p>

              <section v-if="crossVerdict" class="result-sheet cross-result" aria-live="polite">
                <div class="result-sheet-top">
                  <span class="result-kicker">跨图结论</span>
                  <span class="result-status" :class="crossVerdict.status">
                    <span class="result-status-mark" aria-hidden="true"></span>
                    {{ crossStatusLabel }}
                  </span>
                </div>
                <h4 class="result-title">{{ crossVerdict.summary }}</h4>
                <ul v-if="crossVerdict.reasons.length" class="result-reasons">
                  <li v-for="reason in crossVerdict.reasons" :key="reason">{{ reason }}</li>
                </ul>
                <div class="cross-evidence">
                  <article>
                    <span class="cross-evidence-label">当前图 · {{ activeSample?.name ?? (selectedFileName || "你的截图") }}</span>
                    <blockquote>{{ evidenceExcerpt(chartObservation, crossCurrentClaimId) }}</blockquote>
                    <span class="ledger-source">{{ chartObservation?.source === "manual" ? "用户手动录入" : chartObservation?.source === "vision-model" ? "来自模型读取" : "团队自制样例中的预置观察值" }}</span>
                  </article>
                  <article>
                    <span class="cross-evidence-label">对照图 · {{ referenceLabel }}</span>
                    <blockquote>{{ evidenceExcerpt(referenceObservation, referenceClaimId) }}</blockquote>
                    <span class="ledger-source">{{ referenceObservation?.source === "vision-model" ? "来自模型读取" : "团队自制样例中的预置观察值" }}</span>
                  </article>
                </div>
                <p class="result-boundary">这只比较两张图彼此是否自洽，不代表现实数据真伪，也不判断任何一方的动机。</p>
              </section>

              <div class="cross-actions">
                <GlassSelectIsland
                  class="cross-picker cross-swap"
                  label="更换对照图"
                  class-name="w-full!"
                  placeholder="选一张样例"
                  :options="sampleOptions"
                  :model-value="referenceSampleId"
                  :disabled="mainImageLoading"
                  @update:model-value="selectReferenceSample"
                />
                <GlassButtonIsland class="cross-remove" type="button" label="移除对照图" @click="removeReference" />
              </div>
            </div>
            <p v-if="referenceError" class="error-message" role="alert">
              {{ referenceError }}
              <span v-if="referenceErrorCode === 'MODEL_NOT_CONFIGURED'"> <RouterLink to="/settings">前往模型设置并测试连接</RouterLink>，保存后返回重试。</span>
              <span v-else-if="referenceErrorCode === 'VISION_TIMEOUT'">可换用更小的图片后重试。</span>
              <span v-else-if="referenceErrorCode === 'INVALID_MODEL_OUTPUT'">这次输出未用于比较；请重试或选择预置示例。</span>
              <span v-else-if="referenceErrorCode === 'VISION_REQUEST_FAILED'">请检查服务连接后重试，或选择预置示例。</span>
              <span v-else-if="referenceErrorCode === 'UNSUPPORTED_IMAGE' || referenceErrorCode === 'IMAGE_TOO_LARGE'">请选择符合要求的另一张图片。</span>
            </p>
            <section v-if="crossScopeEvents.length" class="cross-history" aria-label="本次会话的口径确认记录">
              <h4>本次会话的口径确认记录</h4>
              <ol>
                <li v-for="event in crossScopeEvents" :key="event.id">
                  <time :datetime="event.at">{{ formatEventTime(event.at) }}</time>
                  <strong>{{ event.elementLabel }} · 已确认一致</strong>
                  <span>{{ event.currentImageLabel }}「{{ event.currentClaimText }}」与 {{ event.referenceImageLabel }}「{{ event.referenceClaimText }}」</span>
                  <small>图上原始观察：{{ event.originalLeftValue ?? "未读到" }} / {{ event.originalRightValue ?? "未读到" }}</small>
                  <small>确认时采用的口径：{{ event.leftValue ?? "未填写" }} / {{ event.rightValue ?? "未填写" }}</small>
                </li>
              </ol>
            </section>
          </section>
        </section>
      </div>

      <details
        v-if="observation"
        id="evidence-details"
        ref="evidenceLedger"
        class="evidence-ledger"
        :open="!isNarrowViewport"
        aria-labelledby="evidence-title"
      >
        <summary class="ledger-summary">
          <span class="ledger-summary-copy">
            <span class="eyebrow">可回到原图检查</span>
            <span id="evidence-title" class="ledger-title" role="heading" aria-level="2">证据摘录</span>
          </span>
          <span class="ledger-summary-note">图中文字与用户确认值分开显示。</span>
          <span class="ledger-summary-cue" aria-hidden="true"></span>
        </summary>
        <div class="ledger-body">
        <div v-if="cropPreview" class="crop-evidence-row">
          <figure class="crop-evidence-image">
            <img :src="cropPreview" alt="用户从原图框选的证据区域" />
            <figcaption>原图中的手动选区</figcaption>
          </figure>
          <div class="crop-evidence-text">
            <p><span>标题原文</span><strong>{{ observation.titleOriginal || "尚未读清" }}</strong></p>
            <p><span>较早标注</span><strong>{{ observation.older.evidenceText || "缺少图中文字依据" }}</strong></p>
            <p><span>较新标注</span><strong>{{ observation.newer.evidenceText || "缺少图中文字依据" }}</strong></p>
            <small>选区用于回看定位；请以原图确认摘录文字。</small>
          </div>
        </div>
        <div class="ledger-grid">
          <article class="ledger-entry title-entry">
            <span class="ledger-label">标题原文</span>
            <blockquote>{{ observation.titleOriginal || "标题尚未读清" }}</blockquote>
            <span class="ledger-source">{{ observation.source === "manual" ? "用户手动录入" : observation.source === "vision-model" ? "来自模型读取，待用户确认" : "团队自制样例中的预置观察值" }}</span>
          </article>
          <article class="ledger-entry">
            <span class="ledger-label">较早标注</span>
            <strong>{{ observation.older.period || "时间未读取" }} · {{ formatValue(observation.older.value, observation.older.unit) }}</strong>
            <blockquote>{{ observation.older.evidenceText || "缺少图中文字依据" }}</blockquote>
            <span class="ledger-source">{{ valueSourceLabel(observation.older.valueSource) }}</span>
          </article>
          <article class="ledger-entry">
            <span class="ledger-label">较新标注</span>
            <strong>{{ observation.newer.period || "时间未读取" }} · {{ formatValue(observation.newer.value, observation.newer.unit) }}</strong>
            <blockquote>{{ observation.newer.evidenceText || "缺少图中文字依据" }}</blockquote>
            <span class="ledger-source">{{ valueSourceLabel(observation.newer.valueSource) }}</span>
          </article>
        </div>
        </div>
      </details>

      <footer class="page-footer">
        <span>图证 / 单图图内审计</span>
        <span>判断范围止于这张截图</span>
      </footer>
    </main>
  </div>
</template>

<style scoped>
/* 端侧 OCR 交叉校对与图内增强区：全部使用 apple-system.css 的语义令牌。 */
.edge-anchor {
  margin-top: 18px;
  padding: 18px 20px;
  border: 1px solid var(--sk-line);
  border-radius: var(--sk-r-card);
  background: var(--sk-bg);
  box-shadow: var(--sk-shadow-sm);
}

.edge-anchor-head {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
}

.edge-anchor-heading {
  min-width: 0;
  flex: 1 1 240px;
}

.edge-anchor-heading h2 {
  margin: 0 0 5px;
  font-family: var(--sk-font-text);
  font-size: 17px;
  font-weight: 600;
  line-height: 25px;
  letter-spacing: -0.374px;
  color: var(--sk-text-primary);
}

.edge-anchor-heading p {
  margin: 0;
  max-width: 46em;
  font-size: 14px;
  line-height: 20px;
  letter-spacing: -0.224px;
  color: var(--sk-text-secondary);
}

.edge-anchor-toggle {
  flex: 0 0 auto;
  min-height: var(--sk-touch);
  padding: 8px 17px;
  border: 1px solid var(--sk-line-strong);
  border-radius: var(--sk-r-pill);
  background: var(--sk-bg);
  color: var(--sk-text-primary);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.224px;
  cursor: pointer;
  transition: var(--sk-t-color), border-color var(--sk-dur-color) var(--sk-ease);
}

.edge-anchor-toggle:hover:not(:disabled) {
  background: var(--sk-fill-2);
  border-color: var(--sk-text-secondary);
}

.edge-anchor-toggle:focus-visible {
  outline: 2px solid var(--sk-focus);
  outline-offset: 3px;
}

.edge-anchor-toggle[aria-pressed="true"] {
  background: var(--sk-invert-bg);
  border-color: var(--sk-invert-bg);
  color: var(--sk-invert-text);
}

.edge-anchor-toggle:disabled {
  cursor: progress;
  opacity: 0.68;
}

.edge-anchor-caps {
  display: flex;
  flex-wrap: wrap;
  gap: 5px 12px;
  margin: 12px 0 0;
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  color: var(--sk-text-secondary);
}

.edge-anchor-caps > span:first-child {
  font-weight: 600;
  color: var(--sk-text-primary);
}

.edge-anchor-caps .on {
  color: var(--sk-link);
}

.edge-anchor-notice {
  margin: 12px 0 0;
  padding: 10px 14px;
  border: 1px solid var(--sk-line);
  border-radius: var(--sk-r-block);
  background: var(--sk-fill-2);
  font-size: 14px;
  line-height: 20px;
  color: var(--sk-text-primary);
}

.edge-anchor-notice.warn {
  border-color: var(--sk-amber-border);
  background: var(--sk-amber-fill);
  color: var(--sk-text-primary);
}

.edge-anchor-notice.busy {
  border-color: var(--sk-accent-border);
  background: var(--sk-accent-soft);
  color: var(--sk-text-primary);
}

.edge-anchor-body {
  margin-top: 16px;
}

.edge-anchor-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  color: var(--sk-text-secondary);
}

.edge-anchor-summary-total {
  font-weight: 600;
  color: var(--sk-text-primary);
}

.edge-anchor-chip {
  padding: 3px 11px;
  border: 1px solid var(--sk-line);
  border-radius: var(--sk-r-pill);
  background: var(--sk-bg);
  color: var(--sk-text-secondary);
  white-space: nowrap;
}

.edge-anchor-chip.is-matched {
  border-color: var(--sk-line-strong);
  background: var(--sk-bg);
  color: var(--sk-text-primary);
}

.edge-anchor-chip.is-conflict {
  border-color: var(--sk-amber);
  background: var(--sk-amber-fill);
  color: var(--sk-amber);
}

.edge-anchor-chip.is-unanchored {
  border-color: var(--sk-line);
  background: var(--sk-fill-2);
  color: var(--sk-text-secondary);
}

.edge-anchor-demo {
  display: flex;
  flex-wrap: wrap;
  gap: 5px 8px;
  align-items: baseline;
  margin-top: 12px;
  font-size: 14px;
  line-height: 20px;
  letter-spacing: -0.224px;
  color: var(--sk-text-primary);
  cursor: pointer;
}

.edge-anchor-demo input {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--sk-link);
  cursor: pointer;
}

.edge-anchor-demo input:focus-visible {
  outline: 2px solid var(--sk-focus);
  outline-offset: 3px;
}

.edge-anchor-demo small {
  flex: 1 1 100%;
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  color: var(--sk-text-secondary);
}

.edge-anchor-fallback {
  margin: 12px 0 0;
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  color: var(--sk-text-secondary);
}

@media (max-width: 520px) {
  .edge-anchor {
    padding: 16px;
    border-radius: var(--sk-r-card);
  }

  .edge-anchor-toggle {
    flex: 1 1 100%;
    min-height: var(--sk-touch);
  }
}

/* 合并 main 新增区块（粘贴提示、升级来源、报告导出、批量核查）统一到 apple-system 令牌。 */
.audit-paste-notice {
  margin: 12px 0 0;
  padding: 10px 14px;
  border: 1px solid var(--sk-accent-border);
  border-radius: var(--sk-r-block);
  background: var(--sk-accent-soft);
  color: var(--sk-text-primary);
  font-size: 14px;
  line-height: 20px;
}

.result-next-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 17px;
  align-items: center;
  margin-top: 12px;
}

.upgrade-source-button {
  min-height: var(--sk-touch);
  margin-top: 8px;
  padding: 8px 18px;
  border: 1px solid var(--sk-line-strong);
  border-radius: var(--sk-r-pill);
  background: var(--sk-bg);
  color: var(--sk-text-primary);
  font-family: var(--sk-font-text);
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  letter-spacing: -0.224px;
  cursor: pointer;
  transition: var(--sk-t-color), border-color var(--sk-dur-color) var(--sk-ease);
}

.result-next-actions .upgrade-source-button { margin-top: 0; }

.upgrade-source-button:hover:not(:disabled) {
  background: var(--sk-fill-2);
  border-color: var(--sk-text-secondary);
}

.upgrade-source-button:focus-visible {
  outline: 2px solid var(--sk-focus);
  outline-offset: 3px;
}


.upgrade-source-button:disabled {
  color: var(--sk-text-tertiary);
  cursor: wait;
}

.audit-report-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: center;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--sk-line);
}

.audit-export-button {
  min-height: var(--sk-touch);
  padding: 8px 16px;
  border: 1px solid var(--sk-line-strong);
  border-radius: var(--sk-r-pill);
  background: var(--sk-bg);
  color: var(--sk-text-primary);
  font-family: var(--sk-font-text);
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  letter-spacing: -0.224px;
  cursor: pointer;
  transition: var(--sk-t-color), border-color var(--sk-dur-color) var(--sk-ease);
}

.audit-export-button:hover {
  background: var(--sk-fill-2);
  border-color: var(--sk-text-secondary);
}

.audit-export-button:focus-visible {
  outline: 2px solid var(--sk-focus);
  outline-offset: 3px;
}

.audit-export-status {
  color: var(--sk-text-secondary);
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
}

.audit-extra-panel {
  margin: 16px 0 0;
  padding: 12px 18px;
  border: 1px solid var(--sk-line);
  border-radius: var(--sk-r-card);
  background: var(--sk-bg);
  box-shadow: var(--sk-shadow-sm);
}

.audit-batch-panel { margin: 0 0 18px; }

.audit-extra-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  min-height: var(--sk-touch);
  list-style: none;
  color: var(--sk-text-primary);
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  cursor: pointer;
}

.audit-extra-summary::-webkit-details-marker {
  display: none;
}

.audit-extra-summary::after {
  content: "›";
  margin-left: auto;
  color: var(--sk-text-secondary);
  font-size: 18px;
  font-weight: 400;
  line-height: 1;
  transition: transform var(--sk-dur-color) var(--sk-ease);
}

.audit-extra-panel[open] > .audit-extra-summary::after {
  transform: rotate(90deg);
}

.audit-extra-summary small {
  color: var(--sk-text-secondary);
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
}

/* —— 玻璃控件（liquid glass）：只做在按钮／输入／下拉／文本域上，面板与卡片保持普通元素 —— */
.room-audit :deep(.glass-plate) {
  display: block;
  width: 100%;
  height: 48px;
  padding: 0 14px;
  border-radius: var(--sk-r-pill);
  background: var(--sk-control-bg);
  color: var(--sk-text-primary);
}

.room-audit :deep(.glass-plate.glass-textarea) {
  height: auto;
  min-height: 78px;
  padding: 10px 14px;
  border-radius: var(--sk-r-field);
}

.room-audit :deep(.glass-plate.glass-textarea textarea) {
  border-radius: var(--sk-r-field);
}

.room-audit .glass-plate :deep(input),
.room-audit .glass-plate :deep(textarea),
.room-audit .glass-plate :deep(select) {
  width: 100%;
  max-width: 100%;
  height: 100%;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  color: inherit;
  font-size: 14.5px;
  line-height: 22px;
}

.room-audit .glass-plate :deep(input),
.room-audit .glass-plate :deep(textarea) {
  font-family: var(--sk-font-mono);
  font-variant-numeric: tabular-nums;
}

.room-audit .glass-plate :deep(select) {
  font-family: var(--sk-font-text);
  appearance: auto;
  cursor: pointer;
}

.room-audit .glass-plate :deep(textarea) {
  resize: vertical;
  line-height: 21px;
  letter-spacing: -0.224px;
}

.room-audit .glass-plate :deep(input::placeholder),
.room-audit .glass-plate :deep(textarea::placeholder) {
  color: var(--sk-text-secondary);
}

.room-audit .glass-plate :deep(:read-only) {
  color: var(--sk-text-secondary);
}

.room-audit .glass-plate :deep(input:focus-visible),
.room-audit .glass-plate :deep(textarea:focus-visible),
.room-audit .glass-plate :deep(select:focus-visible) {
  outline: none;
  background: transparent;
}

.room-audit :deep(.glass-plate:has(:focus-visible)) {
  outline: 2px solid var(--sk-focus);
  outline-offset: 2px;
}

/* 带 % 后缀的数字框：给后缀让出位置 */
.room-audit .input-with-suffix :deep(.glass-plate) {
  padding-right: 32px;
}

/* 宽度由上下文决定的两处 */
.room-audit .axis-input :deep(.glass-plate) {
  width: 132px;
}

.room-audit .audit-mobile-step-picker :deep(.glass-plate) {
  width: 140px;
  flex: 0 0 auto;
}

/* 玻璃 host 自带的 1px 描边压成透明：绘制前不再露出一圈方框，宽度保留不影响画布判定 */
.room-audit :deep(button[data-glass-host]) {
  border-color: transparent;
}

/* 玻璃按钮：形状与圆角交给 kit，这里只把配色收进 --sk-* 令牌 */
.room-audit :deep(.crop-toggle),
.room-audit :deep(.zoom-image-button),
.room-audit :deep(.read-cancel-button),
.room-audit :deep(.edge-anchor-toggle),
.room-audit :deep(.image-viewer-close),
.room-audit :deep(.image-viewer-zoom),
.room-audit :deep(.evidence-locate-button),
.room-audit :deep(.upgrade-source-button),
.room-audit :deep(.audit-export-button),
.room-audit :deep(.cross-confirm-button) {
  background: var(--sk-bg);
  color: var(--sk-text-primary);
  font-family: var(--sk-font-text);
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: -0.224px;
}

.room-audit :deep(.confirm-button),
.room-audit :deep(.read-image-button) {
  background: var(--sk-button-solid);
  color: var(--sk-on-accent);
  font-family: var(--sk-font-text);
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.224px;
}

.room-audit :deep(.cross-remove) {
  background: var(--sk-red-fill);
  color: var(--sk-red);
  font-family: var(--sk-font-text);
  font-size: 14px;
  font-weight: 600;
}

/* 紧凑的图标/文字按钮：高度仍是 kit 的 lg 档 48px，只收窄左右内边距 */
.room-audit :deep(.image-viewer-zoom),
.room-audit :deep(.evidence-locate-button) {
  padding: 0 18px;
  font-size: 15px;
}

.room-audit :deep(.edge-anchor-toggle) {
  flex-shrink: 1;
  min-width: 0;
  max-width: 100%;
  height: auto;
  min-height: 48px;
  padding: 8px 20px;
  white-space: normal;
  overflow-wrap: anywhere;
}

.room-audit :deep(.crop-toggle),
.room-audit :deep(.zoom-image-button),
.room-audit :deep(.read-cancel-button),
.room-audit :deep(.cross-confirm-button),
.room-audit :deep(.audit-export-button),
.room-audit :deep(.upgrade-source-button) {
  padding: 0 18px;
}

/* 长文案的升级按钮在窄屏内换行，避免 320px 下横向溢出 */
.room-audit :deep(.upgrade-source-button) {
  flex-shrink: 1;
  max-width: 100%;
  height: auto;
  min-height: var(--sk-touch);
  padding: 8px 18px;
  white-space: normal;
  text-align: center;
  line-height: 20px;
}

/* 样例胶囊：玻璃当底板，内层仍是原来的 <button>（aria-pressed / title / 点击全不动） */
.room-audit .sample-list :deep(.sample-pill) {
  display: inline-flex;
  align-items: center;
  height: 48px;
  padding: 0 14px;
  border-radius: 999px;
  background: var(--sk-bg);
  color: var(--sk-text-secondary);
}

.room-audit .sample-list :deep(.sample-pill.is-active) {
  background: var(--sk-accent-soft);
  color: var(--sk-accent-ink);
}

.room-audit .sample-list :deep(.sample-pill .sample-button) {
  min-height: 0;
  height: 100%;
  padding: 0;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: inherit;
  box-shadow: none;
}

.room-audit .sample-list :deep(.sample-pill .sample-button:hover) {
  background: transparent;
  color: inherit;
}

.room-audit .sample-list :deep(.sample-pill:has(.sample-button:focus-visible)) {
  outline: 2px solid var(--sk-focus);
  outline-offset: 2px;
}

.room-audit .sample-list :deep(.sample-pill .sample-button:focus-visible) {
  outline: none;
}

/* 上传按钮：<label for> 语义与隐藏 input 原样保留，玻璃只做底板 */
.room-audit :deep(.upload-glass) {
  display: inline-flex;
  align-items: center;
  height: 48px;
  padding: 0 18px;
  border-radius: var(--sk-r-pill);
  background: var(--sk-bg);
  color: var(--sk-text-primary);
}

.room-audit :deep(.upload-glass .upload-button) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 0;
  height: 100%;
  padding: 0;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: inherit;
  box-shadow: none;
  font-size: 14.5px;
  font-weight: 600;
  cursor: pointer;
}

/* 玻璃按钮之间的最小间距 ≥ 8px */
.room-audit :deep(.image-viewer-control-group) { gap: 8px; }
.room-audit .upload-read-action { gap: 8px 12px; }
.room-audit .cross-actions { gap: 10px 12px; }
.room-audit .result-next-actions { gap: 10px 12px; }
.room-audit .axis-input { gap: 9px 12px; }
.room-audit .audit-report-actions { gap: 8px 12px; }
</style>
