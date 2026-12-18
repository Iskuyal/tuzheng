<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import SiteHeader from "../components/SiteHeader.vue";
import { takeLandingUpload, takeLandingSourceSampleRequest, takeSourceUpgrade } from "../upload-transfer.js";
import JudgeDemoBar from "../components/JudgeDemoBar.vue";
import SourceClaimCard from "../components/SourceClaimCard.vue";
import { buildShareSummary } from "../source-share.js";
import {
  CAPTION_CHANGE_LABELS,
  CLAIM_STATUS_LABELS,
  CLARIFICATION_FIELD_LABELS,
  TOOL_LABELS,
  type ClaimSourceStatus,
  type PublicSourceLibraryEntry,
  type SourceClaim,
  type SourceHit,
  type SourceInvestigationResult,
} from "../../shared/source-audit.js";
import type { SourceReplayMeta, SourceReplayRecord } from "../../shared/source-replay.js";
import type { ParagraphHit } from "../../shared/source-retrieval.js";
import InvestigationTimeline from "../components/InvestigationTimeline.vue";
import SpeechReadoutButton from "../components/SpeechReadoutButton.vue";
import GlassButtonIsland from "../components/glass/GlassButtonIsland.vue";
import GlassInputIsland from "../components/glass/GlassInputIsland.vue";
import GlassSurfaceIsland from "../components/glass/GlassSurfaceIsland.vue";
import {
  DEFAULT_TOOL_BUDGET,
  STAGE_LABELS,
  createTimelineState,
  parseSseBuffer,
  reduceTimeline,
  type SourceStreamStage,
  type StreamTraceItem,
  type StreamTraceStatus,
  type TimelineState,
} from "../investigation-events.js";
import { createPasteHandler, attachPasteListener } from "../clipboard-paste.js";
import { buildPlainLanguageScript } from "../speech-readout.js";
import { createSpeechInputController, type SpeechInputController } from "../speech-input.js";
import {
  clearRecentAudits,
  loadRecentAudits,
  removeRecentAudit,
  saveRecentAudit,
  type RecentAuditRecord,
} from "../recent-audits.js";
import DemoHealthBanner from "../components/DemoHealthBanner.vue";
import {
  INVESTIGATION_FAILURE_CODES,
  TOOL_CATEGORY_ORDER,
  resolveErrorGuide,
  toolCategoryLabel,
  traceReason,
  traceStatusLabel,
  type ErrorGuide,
} from "../source-audit-meta.js";

const OriginalImageViewer = defineAsyncComponent(() => import("../components/OriginalImageViewer.vue"));
const SourceShareDialog = defineAsyncComponent(() => import("../components/SourceShareDialog.vue"));
const EvidenceFlowGraph = defineAsyncComponent(() => import("../components/EvidenceFlowGraph.vue"));
const PromptInjectionSandbox = defineAsyncComponent(() => import("../components/PromptInjectionSandbox.vue"));
const ShareCardVerifier = defineAsyncComponent(() => import("../components/ShareCardVerifier.vue"));
const CorpusExplorerPanel = defineAsyncComponent(() => import("../components/CorpusExplorerPanel.vue"));
const McpPlaygroundPanel = defineAsyncComponent(() => import("../components/McpPlaygroundPanel.vue"));
const TrustBenchmarkPanel = defineAsyncComponent(() => import("../components/TrustBenchmarkPanel.vue"));

interface SourceAuditSample {
  id: string;
  name: string;
  imageUrl: string;
  caption: string;
  imageText: string;
  note: string;
}

interface ClaimRow {
  claim: SourceClaim;
  conclusion: SourceInvestigationResult["conclusions"][number] | null;
  index: number;
}

/** 被顶替或失效的历史结论；只作历史展示，不能当作当前结果。 */
interface HistoryEntry {
  result: SourceInvestigationResult;
  reason: string;
  /** 这条历史结果是被用户「采用建议」顶替的：历史里据此标明已采用。 */
  adopted?: boolean;
}

const route = useRoute();
const imageViewerOpen = ref(false);
const imageViewerMounted = ref(false);
const shareOpen = ref(false);
const shareMounted = ref(false);
const clarificationDeferred = ref(false);
const settingsLocation = computed(() => ({ name: "settings", query: { returnTo: route.fullPath.split("#")[0] } }));

function openImageViewer(): void {
  imageViewerMounted.value = true;
  imageViewerOpen.value = true;
}

function focusMaterials(): void {
  const input = document.getElementById("source-audit-caption");
  input?.scrollIntoView({ block: "center", behavior: "instant" });
  input?.focus({ preventScroll: true });
}
function navigateSection(id: string): void {
  const target = document.getElementById(id);
  if (target instanceof HTMLDetailsElement) {
    target.open = true;
    if (id === "trust-lab") {
      trustLabOpen.value = true;
      visitedTrustTabs.value[trustLabTab.value] = true;
    }
    target.querySelector("summary")?.focus({ preventScroll: true });
  }
  target?.scrollIntoView({ block: "start", behavior: "instant" });
  target?.focus({ preventScroll: true });
}

function applySourceUpgrade(): boolean {
  const upgrade = takeSourceUpgrade();
  if (!upgrade) return false;
  invalidateCurrentResult("已从图内工作台带入新图表，旧结果已失效");
  applyingReplay.value = true;
  caption.value = upgrade.caption;
  applyingReplay.value = false;
  setPendingImage(upgrade.file, upgrade.file.name);
  inputNotice.value = upgrade.note || "已从图内工作台带入图表与主张，未开始核验。请核对配文后点击「运行来源核验」。";
  errorMessage.value = "";
  errorCode.value = "";
  fallbackReplayId.value = "";
  adoptedNotice.value = "";
  return true;
}

onActivated(() => {
  if (applySourceUpgrade()) return;
  const file = takeLandingUpload("source-audit");
  const sampleRequested = takeLandingSourceSampleRequest();
  if (!file) {
    if (sampleRequested && sample.value) void loadSampleImage();
    return;
  }
  invalidateCurrentResult("已更换图片，旧结果已失效");
  setPendingImage(file, file.name);
  caption.value = "";
  errorMessage.value = "";
  errorCode.value = "";
});
onDeactivated(() => {
  if (busy.value) cancelRun();
  imageViewerOpen.value = false;
  speechInput.stop();
});
const library = ref<PublicSourceLibraryEntry[]>([]);
const libraryMode = ref<"baseline" | "extended">("baseline");
const extendedLibraryCount = ref<number>(37);
const sampleLoading = ref(true);
const inputNotice = ref("");
const sampleController = new AbortController();
const sample = ref<SourceAuditSample | null>(null);
const caption = ref("");
const selectedFileName = ref("");
const pendingFile = ref<File | null>(null);
const previewUrl = ref("");
const busy = ref(false);
const elapsedSeconds = ref(0);
const errorMessage = ref("");
const errorCode = ref("");
const fallbackReplayId = ref("");
const adoptedNotice = ref("");
const result = ref<SourceInvestigationResult | null>(null);
const history = ref<HistoryEntry[]>([]);
/** 历史回放的来源说明；非空时页面处于回放态，结果不是本次模型调用。 */
const replayMeta = ref<SourceReplayMeta | null>(null);
const replayCatalog = ref<SourceReplayMeta[]>([]);
const replayLoading = ref(false);
/** 回放写入配文时短暂为真，避免 watch(caption) 把刚载入的回放结果判成输入改动。 */
const applyingReplay = ref(false);
const clarificationAnswer = ref("");
const libraryOpen = ref(false);
/** 实时流式核验的时间线：流式端点可用时由 SSE 事件推进，断线或未接线时只作占位。 */
const timelineState = ref<TimelineState>(createTimelineState());
/** 真的拿到了 text/event-stream 才显示实时时间线；回退到一次性接口时收起，避免空时间线晃眼。 */
const streaming = ref(false);
/**
 * 流式失败时服务端在 error 事件里带回的现场：走的哪条通道、最后观测到的阶段、失败前已经发出的调用。
 *
 * 档位由这份数据决定，不由错误码猜：有调用就列调用，没有调用就说清「一次都没发出」，
 * 一次性回退通道则老实承认它不回传记录。没有这份数据时这里是 null，页面上不出现任何轨迹说明。
 */
interface FailureDetail {
  channel: "stream" | "fallback";
  code: string;
  message: string;
  phase: SourceStreamStage | null;
  trace: StreamTraceItem[];
  /** 失败时页面上已经渲染过的步骤数：服务端没回传 trace 时，用它避免「一次调用都没有」的错误说法。 */
  stepsSeen: number;
}
const failureDetail = ref<FailureDetail | null>(null);
/** 剪贴板贴图后的提示；纯文字粘贴永远不会写它。 */
const pasteNotice = ref("");
/** 浏览器原生语音输入配文状态；不支持或未授权时静默降级为手动输入。 */
const voiceListening = ref(false);
const voiceNotice = ref("");
const speechInput: SpeechInputController = createSpeechInputController({
  lang: "zh-CN",
  onTranscript(text) {
    const merged = caption.value.trim() ? `${caption.value.trim()} ${text}` : text;
    caption.value = merged.slice(0, 400);
    voiceNotice.value = "已填入语音识别文字，请核对配文后再运行核验。";
  },
  onStateChange(state) {
    voiceListening.value = state === "listening";
    if (state === "listening") voiceNotice.value = "正在听写普通话配文，说完自动填入…";
  },
  onError(message) {
    voiceNotice.value = message;
  },
});
const voiceSupported = speechInput.supported;

function toggleVoiceInput(): void {
  if (voiceListening.value) {
    speechInput.stop();
    voiceNotice.value = "已停止语音输入。";
    return;
  }
  voiceNotice.value = "";
  speechInput.start();
}
/** 窄屏结果态把图片区折起来，只留一行「修改输入」。 */
const inputsCollapsed = ref(false);
/** 演播：把归档结果的工具轨迹逐条放出来。 */
const replayTimeline = ref<TimelineState>(createTimelineState());
const replayProgress = ref(0);
const replayPlaying = ref(false);
const replayFinished = ref(false);
/** 流向图点节点后的一次性高亮。 */
const focusedClaimIndex = ref<number | null>(null);
/** 底部「安全防线与验真实验室」的五个标签页；面板默认折叠，打开后按需挂载并保留已访问分栏状态。 */
type TrustLabTab = "injection" | "verify" | "corpus" | "mcp" | "benchmarks";
const trustLabTab = ref<TrustLabTab>("injection");
const trustLabOpen = ref(false);
const visitedTrustTabs = ref<Record<TrustLabTab, boolean>>({
  injection: false,
  verify: false,
  corpus: false,
  mcp: false,
  benchmarks: false,
});

function selectTrustLabTab(tab: TrustLabTab): void {
  trustLabTab.value = tab;
  visitedTrustTabs.value[tab] = true;
}

function onTrustLabToggle(event: Event): void {
  const panel = event.target as HTMLDetailsElement | null;
  const open = Boolean(panel?.open);
  trustLabOpen.value = open;
  if (open) visitedTrustTabs.value[trustLabTab.value] = true;
}

function openCorpusExplorer(): void {
  trustLabOpen.value = true;
  selectTrustLabTab("corpus");
  const panel = document.getElementById("trust-lab") as HTMLDetailsElement | null;
  if (panel) {
    panel.open = true;
    panel.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
  }
}

const recentAudits = ref<RecentAuditRecord[]>([]);
const recentAuditNotice = ref("");
const verifierPrefill = ref<{ id: number; text: string } | null>(null);
let verifierPrefillSeq = 0;

function saveCurrentToRecent(manual = false): void {
  const current = result.value;
  if (!current || !shareSummary.value) return;
  recentAudits.value = saveRecentAudit({
    caption: caption.value,
    primaryFinding: primaryFinding.value,
    model: current.model,
    replayId: replayMeta.value?.id ?? null,
    summaryText: shareSummary.value,
  });
  if (manual) recentAuditNotice.value = "已收藏到本机核验夹（仅存当前浏览器纯文本摘要）。";
}

function sendRecentToVerifier(record: RecentAuditRecord): void {
  verifierPrefill.value = { id: ++verifierPrefillSeq, text: record.summaryText };
  trustLabOpen.value = true;
  selectTrustLabTab("verify");
  const panel = document.getElementById("trust-lab") as HTMLDetailsElement | null;
  if (panel) {
    panel.open = true;
    panel.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
  }
}

async function copyRecentSummary(record: RecentAuditRecord): Promise<void> {
  try {
    if (!navigator.clipboard?.writeText) throw new Error("clipboard-unavailable");
    await navigator.clipboard.writeText(record.summaryText);
    recentAuditNotice.value = `已复制指纹 ${record.fingerprint.slice(0, 8)} 的摘要。`;
  } catch {
    recentAuditNotice.value = "当前环境限制剪贴板写入，可点击「送入指纹验真器」查看全文。";
  }
}

function deleteRecentRecord(fingerprint: string): void {
  recentAudits.value = removeRecentAudit(fingerprint);
}

function clearAllRecentRecords(): void {
  recentAudits.value = clearRecentAudits();
  recentAuditNotice.value = "已清空本机核验夹。";
}

function applyCorpusDraft(payload: { caption: string; note: string }): void {
  caption.value = payload.caption.slice(0, 400);
  inputNotice.value = payload.note;
  errorMessage.value = "";
  errorCode.value = "";
  fallbackReplayId.value = "";
  adoptedNotice.value = "";
  void nextTick(() => focusMaterials());
}
let replayTimer: number | null = null;
let focusFlashTimer: number | null = null;
let pasteNoticeTimer: number | null = null;
let detachPaste: (() => void) | null = null;
/** 一秒都不演播会不会更好？遵守系统「减少动态效果」：不自动演播，只留「开始演播」。 */
const prefersReducedMotion = typeof window !== "undefined"
  && typeof window.matchMedia === "function"
  && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** 演播节奏：一步 0.6 秒，够慢到看清每一步，又不至于让人等。 */
const REPLAY_STEP_MS = 600;
watch(() => route.hash, (hash) => {
  if (route.name === "source-audit" && hash === "#source-library") libraryOpen.value = true;
}, { immediate: true });
let timer: number | null = null;
let controller: AbortController | null = null;
/** 请求序号：输入改动或取消时递增，在途响应若序号过期直接丢弃，不写回旧结论。 */
let requestSeq = 0;

function fieldLabel(field: string): string {
  return CLARIFICATION_FIELD_LABELS[field as keyof typeof CLARIFICATION_FIELD_LABELS] ?? field;
}

function statusClass(status: ClaimSourceStatus): string {
  return status === "source-match" ? "source-state-ok"
    : status === "source-mismatch" ? "source-state-conflict"
      : status === "not-verifiable" ? "source-state-out-of-scope"
        : "source-state-pending";
}

/** 引用只显示标题；找不到（理论上不该发生）时退回资料 ID。 */
function paragraphOf(hit: SourceHit) {
  return (hit as ParagraphHit).paragraph ?? null;
}

function sourceTitle(sourceId: string): string {
  return result.value?.hits.find((hit) => hit.document.id === sourceId)?.document.title ?? sourceId;
}

/** 资料库条目标题；修订声明里指向的那份发布也用它显示。 */
function libraryTitle(sourceId: string): string {
  return library.value.find((entry) => entry.id === sourceId)?.title ?? sourceId;
}

/** 在历史条目的对照里按主张原文找补证前状态；配不上对或本来就没有对照时返回 null。 */
function changeBefore(
  changes: SourceInvestigationResult["conclusionChanges"],
  claimText: string,
): ClaimSourceStatus | null {
  return changes?.find((change) => change.claimText === claimText)?.before ?? null;
}

/** 把当前结论顶进历史并标记原因；历史只作展示，不参与当前判断。 */
function retireCurrentResult(reason: string, adopted = false): void {
  // 历史回放不是本页产生的结论：输入一改就退出回放，不能混进“历史结论”。
  if (replayMeta.value) {
    stopReplay();
    replayMeta.value = null;
    result.value = null;
    history.value = [];
    clarificationAnswer.value = "";
    clarificationDeferred.value = false;
    return;
  }
  if (!result.value) return;
  history.value.unshift({ result: result.value, reason, adopted });
  result.value = null;
  clarificationAnswer.value = "";
  clarificationDeferred.value = false;
}

/**
 * 输入（图片或配文）改动即失效：当前结论移入历史、在途请求作废、迟到响应被序号挡住。
 * 依赖旧输入的证据与结论不能继续冒充当前结果——即使此刻还没有展示中的结论，
 * 在途请求也必须作废，否则迟到响应会把旧输入的结论写回来。
 */
function invalidateCurrentResult(reason: string): void {
  // 演播依赖的那份结果一旦作废，演播本身也没有意义了。
  if (replayTimer !== null) pauseReplay();
  // 过程记录跟着这次结果走：结果作废后留着旧时间线，读者会以为还在核验。
  timelineState.value = createTimelineState();
  streaming.value = false;
  requestSeq += 1;
  controller?.abort();
  controller = null;
  if (busy.value) {
    busy.value = false;
    stopTimer();
  }
  retireCurrentResult(reason);
}

function startTimer(): void {
  stopTimer();
  elapsedSeconds.value = 0;
  timer = window.setInterval(() => { elapsedSeconds.value += 1; }, 1000);
}

function stopTimer(): void {
  if (timer !== null) {
    window.clearInterval(timer);
    timer = null;
  }
}

onBeforeUnmount(() => {
  stopTimer();
  controller?.abort();
  sampleController.abort();
  if (previewUrl.value.startsWith("blob:")) URL.revokeObjectURL(previewUrl.value);
  pauseReplay();
  if (focusFlashTimer !== null) window.clearTimeout(focusFlashTimer);
  if (pasteNoticeTimer !== null) window.clearTimeout(pasteNoticeTimer);
  detachPaste?.();
  detachPaste = null;
  speechInput.dispose();
});

// 配文一改动（含月份、范围、比较方式这些写在配文里的口径），旧结论立即失效。
// 无条件作废：即便当前没有展示中的结论，在途请求也必须被挡掉。
watch(caption, () => {
  if (applyingReplay.value) return;
  invalidateCurrentResult("配文已改动，结论已失效");
});

/** 窄屏结果一出来就把输入区收成一行：读者先看结论，要改的时候再展开。 */
function isNarrowScreen(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(max-width: 768px)").matches
    : false;
}
watch(result, (current) => {
  inputsCollapsed.value = Boolean(current) && isNarrowScreen();
  recentAuditNotice.value = "";
});

onMounted(async () => {
  // 全局 Ctrl+V：截图后不必先找上传按钮；纯文字粘贴原样交给浏览器，我们不插一手。
  detachPaste = attachPasteListener(document, handlePaste);
  recentAudits.value = loadRecentAudits();
  applySourceUpgrade();
  try {
    const response = await fetch("/api/source-audit/library");
    if (response.ok) {
      const body = await response.json() as {
        library: PublicSourceLibraryEntry[];
        libraryMode?: "baseline" | "extended";
        extendedCount?: number;
      };
      library.value = body.library;
      if (body.libraryMode === "baseline" || body.libraryMode === "extended") {
        libraryMode.value = body.libraryMode;
      }
      if (typeof body.extendedCount === "number" && body.extendedCount > 0) {
        extendedLibraryCount.value = body.extendedCount;
      }
    }
  } catch {
    // 资料库清单只用于展示，取不到时不影响核验路径。
  }
  // 回放目录异步载入且带独立超时，避免阻塞指定回放或首屏样例的加载与超时反馈。
  void fetch("/api/source-audit/replays", {
    signal: AbortSignal.any([sampleController.signal, AbortSignal.timeout(5000)]),
  })
    .then(async (response) => {
      if (!response.ok) return;
      const body = await response.json() as { replays?: SourceReplayMeta[] };
      if (Array.isArray(body.replays)) replayCatalog.value = body.replays;
    })
    .catch(() => {
      // 回放清单只用于多场景切换，取不到时不影响主流程。
    });
  const replayId = typeof route.query.replay === "string" ? route.query.replay : "";
  if (replayId) await loadReplay(replayId);
  try {
    const response = await fetch("/api/source-audit/sample", { signal: sampleController.signal });
    if (!response.ok) throw new Error("sample-unavailable");
    const body = await response.json() as { sample: SourceAuditSample };
    sample.value = body.sample;
    if (route.query.sample === sample.value.id && !pendingFile.value && !caption.value) await loadSampleImage();
  } catch {
    if (!sampleController.signal.aborted) errorMessage.value = "CPI 样例暂时无法载入，请刷新重试或手动上传图片并填写配文。";
  } finally {
    sampleLoading.value = false;
  }
});

const claimsWithConclusions = computed<ClaimRow[]>(() => {
  const investigation = result.value;
  if (!investigation) return [];
  return investigation.claims.map((claim, index) => ({
    claim,
    conclusion: investigation.conclusions[index] ?? null,
    index,
  }));
});

const imageClaims = computed(() => claimsWithConclusions.value.filter((row) => row.claim.fromImage));
const captionClaims = computed(() => claimsWithConclusions.value.filter((row) => !row.claim.fromImage));
function summarizeClaims(label: string, rows: ClaimRow[]): string {
  if (!rows.length) return `${label}：本次未拆出可核验主张。`;
  const counts = new Map<ClaimSourceStatus, number>();
  for (const row of rows) {
    const status = row.conclusion?.status ?? "source-pending";
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  return `${label}：${Array.from(counts, ([status, count]) => `${count} 条${CLAIM_STATUS_LABELS[status]}`).join("；")}。`;
}
const resultOverview = computed(() => [summarizeClaims("配文", captionClaims.value), summarizeClaims("图内观察", imageClaims.value)]);
const primaryFinding = computed(() => {
  if (result.value?.clarification) return result.value.clarification.question;
  const rows = captionClaims.value;
  const row = rows.find((entry) => entry.conclusion?.status !== "source-match") ?? rows[0] ?? imageClaims.value[0];
  return row?.conclusion
    ? `${row.claim.fromImage ? "图上" : "配文"}「${row.claim.claimText}」：${CLAIM_STATUS_LABELS[row.conclusion.status]}。`
    : "本次没有形成可用结论，请查看停止原因和工具记录。";
});
/** 只检查附注的可见引文，不把字面匹配当成语义或来源核验。 */
const unmatchedNoteQuotes = computed(() => {
  const current = caption.value.replace(/\s/g, "");
  const proposed = result.value?.captionSuggestion?.suggestedCaption.replace(/\s/g, "") ?? "";
  const quotes = (result.value?.captionSuggestion?.notes ?? []).flatMap((note) => Array.from(note.matchAll(/「([^」]+)」/g), (match) => match[1]));
  return [...new Set(quotes.filter((quote) => !current.includes(quote.replace(/\s/g, "")) && !proposed.includes(quote.replace(/\s/g, ""))))];
});
const unmatchedSuggestionNotes = computed(() => (result.value?.captionSuggestion?.notes ?? []).filter((note) => unmatchedNoteQuotes.value.some((quote) => note.includes(`「${quote}」`))));
const matchedSuggestionNotes = computed(() => (result.value?.captionSuggestion?.notes ?? []).filter((note) => !unmatchedSuggestionNotes.value.includes(note)));

const citedSourceIds = computed(() => new Set(
  (result.value?.acceptedCitations ?? []).map((citation) => citation.sourceId),
));

/** 分享的是当前这一次结果：结果一被顶替或作废就整段重算，不留旧摘要。 */
const shareSummary = computed(() => {
  const investigation = result.value;
  if (!investigation) return "";
  return buildShareSummary({ result: investigation, caption: caption.value });
});

function openShare(): void {
  if (!result.value) return;
  shareMounted.value = true;
  shareOpen.value = true;
}

function toolLabel(tool: string): string {
  return TOOL_LABELS[tool] ?? tool;
}

/** 折叠摘要用的计数：已执行／未执行／失败，外加按类别的一句概览。 */
const traceCounts = computed(() => {
  const events = result.value?.trace ?? [];
  const counts = { total: events.length, ok: 0, rejected: 0, failed: 0 };
  const categories = new Map<string, number>();
  for (const event of events) {
    counts[event.status] += 1;
    const label = toolCategoryLabel(event.tool);
    categories.set(label, (categories.get(label) ?? 0) + 1);
  }
  return { ...counts, categories };
});
const traceCategoryText = computed(() => {
  const parts = TOOL_CATEGORY_ORDER
    .map((label) => ({ label, count: traceCounts.value.categories.get(label) ?? 0 }))
    .filter((entry) => entry.count > 0)
    .map((entry) => `${entry.label} ${entry.count} 次`);
  return parts.length ? parts.join(" · ") : "暂无工具事件";
});
const traceNeedsAttention = computed(() => traceCounts.value.rejected + traceCounts.value.failed > 0);
const failureTraceNote = computed(
  () => Boolean(errorCode.value) && INVESTIGATION_FAILURE_CODES.includes(errorCode.value),
);
const errorGuide = computed<ErrorGuide | null>(() => resolveErrorGuide(errorCode.value));
/**
 * 只有「这份现场确实属于当前这次失败」时才认它：流式通道还要求错误文案逐字一致，
 * 避免上一次失败的调用记录贴到这一次的提示旁边。
 */
const activeFailure = computed<FailureDetail | null>(() => {
  const detail = failureDetail.value;
  if (!detail || !errorMessage.value) return null;
  if (detail.channel === "stream") return detail.message === errorMessage.value ? detail : null;
  return detail;
});
const failureChannel = computed<"" | "stream" | "fallback">(() => activeFailure.value?.channel ?? "");
const failureTraceList = computed<StreamTraceItem[]>(() => activeFailure.value?.trace ?? []);
const failureTraceCount = computed(() => failureTraceList.value.length);
const failureStepsSeen = computed(() => activeFailure.value?.stepsSeen ?? 0);
/** 服务端确实回传了调用：如实列出来，并说明它们是失败之前真实发生过的。 */
const failureTraceVisible = computed(() => failureTraceCount.value > 0);
/** 流式通道一条都没回传，界面上也没出现过步骤：才能说「在发出任何调用之前就中断了」。 */
const failureTraceEmpty = computed(
  () => failureChannel.value === "stream" && failureTraceCount.value === 0 && failureStepsSeen.value === 0,
);
/** 界面上出现过步骤、服务端却没回传明细：只描述看到的事实，不解释成「一次都没调用」。 */
const failureTraceGap = computed(
  () => failureChannel.value === "stream" && failureTraceCount.value === 0 && failureStepsSeen.value > 0,
);
/** 一次性回退通道的失败响应体里没有调用记录：这是通道限制，不是这次没调用过工具。 */
const failureTraceChannelLimit = computed(
  () => failureTraceNote.value && failureChannel.value === "fallback" && failureTraceCount.value === 0,
);
const failurePhaseLabel = computed(() => {
  const phase = activeFailure.value?.phase ?? null;
  return phase ? STAGE_LABELS[phase] : "";
});

function formatDuration(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} 秒` : `${ms} 毫秒`;
}

/**
 * 失败前调用的状态徽标。既有 traceStatusLabel 只有三种结局（成功结果才有三种），
 * 这里把「中断」单列：那是我方发出后没等到结果，不是工具报错，两者不能混成一句「失败」。
 */
function failureTraceStatusLabel(status: StreamTraceStatus): string {
  if (status === "ok") return "已执行";
  if (status === "rejected") return "未执行";
  if (status === "interrupted") return "中断";
  return "工具报错";
}

/** 没等到结果的调用没有耗时可言，返回空串让模板整块省掉。 */
function failureTraceDuration(item: StreamTraceItem): string {
  return typeof item.durationMs === "number" ? formatDuration(item.durationMs) : "";
}

/** 引用角色决定这份材料能支持哪一类判断，复查时要看得到。 */
function citationRoleLabel(sourceId: string): string {
  const citation = result.value?.acceptedCitations.find((entry) => entry.sourceId === sourceId);
  if (!citation) return "";
  return citation.role === "value-basis" ? "用作数值依据"
    : citation.role === "term-explanation" ? "只用于解释术语"
      : "仅作背景";
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;
  if (!file) return;
  errorMessage.value = "";
  errorCode.value = "";
  fallbackReplayId.value = "";
  adoptedNotice.value = "";
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    errorMessage.value = "请上传 PNG、JPG 或 WebP 图片。";
    input.value = "";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    errorMessage.value = "图片不能超过 5 MB。";
    input.value = "";
    return;
  }
  invalidateCurrentResult("图片已改动，结论已失效");
  setPendingImage(file, file.name);
  input.value = "";
}

function setPendingImage(file: File, name: string): void {
  pendingFile.value = file;
  selectedFileName.value = name;
  if (previewUrl.value.startsWith("blob:")) URL.revokeObjectURL(previewUrl.value);
  previewUrl.value = URL.createObjectURL(file);
  inputNotice.value = "图片已载入，未开始核验。请核对配文后点击「运行来源核验」。";
}

async function loadSampleImage(): Promise<void> {
  if (!sample.value) return;
  errorMessage.value = "";
  errorCode.value = "";
  fallbackReplayId.value = "";
  adoptedNotice.value = "";
  invalidateCurrentResult("已载入样例图片，旧结论已失效");
  const inputSeq = requestSeq;
  try {
    const response = await fetch(sample.value.imageUrl, { signal: sampleController.signal });
    if (!response.ok) throw new Error("sample-unavailable");
    const blob = await response.blob();
    // 下载期间的用户输入优先；迟到的样例不能覆盖新图片或配文。
    if (inputSeq !== requestSeq || sampleController.signal.aborted) return;
    setPendingImage(new File([blob], `${sample.value.id}.png`, { type: "image/png" }), sample.value.name);
    caption.value = sample.value.caption;
  } catch {
    if (inputSeq === requestSeq && !sampleController.signal.aborted) errorMessage.value = "样例图片暂时取不到，请改用手动上传。";
  }
}

/**
 * 载入一份内置历史回放：结果、配文和图片都来自归档，pendingFile 保持空，
 * 因此页面没有任何“当前上传”可提交，也不会自动发起模型请求。
 */
async function loadReplay(id: string): Promise<void> {
  replayLoading.value = true;
  errorMessage.value = "";
  errorCode.value = "";
  fallbackReplayId.value = "";
  adoptedNotice.value = "";
  const timeoutSignal = AbortSignal.timeout(8000);
  try {
    const response = await fetch(`/api/source-audit/replay?id=${encodeURIComponent(id)}`, {
      signal: AbortSignal.any([sampleController.signal, timeoutSignal]),
    });
    const body = await response.json().catch(() => null) as
      | { replay?: SourceReplayRecord; error?: { message?: string } }
      | null;
    if (!response.ok || !body?.replay) {
      errorMessage.value = body?.error?.message ?? "历史回放暂时无法载入，请稍后重试。";
      return;
    }
    const replay = body.replay;
    applyingReplay.value = true;
    requestSeq += 1;
    controller?.abort();
    controller = null;
    if (busy.value) {
      busy.value = false;
      stopTimer();
    }
    if (previewUrl.value.startsWith("blob:")) URL.revokeObjectURL(previewUrl.value);
    replayMeta.value = replay.meta;
    result.value = replay.result;
    history.value = [];
    caption.value = replay.caption;
    previewUrl.value = replay.meta.imageUrl;
    const archiveFileName = replay.meta.imageUrl.split("/").pop() || "archive.png";
    selectedFileName.value = `${archiveFileName}（历史归档）`;
    pendingFile.value = null;
    inputNotice.value = "";
    clarificationAnswer.value = "";
    clarificationDeferred.value = false;
    inputsCollapsed.value = false;
    // 结果全貌立刻在位：演播只是把过程逐条放出来，任何既有区块都不会被延迟。
    startReplay(replay.result);
    await nextTick();
    document.getElementById("source-result-title")?.focus();
  } catch {
    if (timeoutSignal.aborted && !sampleController.signal.aborted) {
      errorMessage.value = "历史回放载入超时，请检查服务端后重试。";
    } else if (!sampleController.signal.aborted) {
      errorMessage.value = "历史回放暂时无法载入，请稍后重试。";
    }
  } finally {
    applyingReplay.value = false;
    replayLoading.value = false;
  }
}

/** 退出回放：清掉归档结果与图片，回到需要重新上传/载入样例的初始状态。 */
function exitReplay(): void {
  stopReplay();
  replayMeta.value = null;
  result.value = null;
  history.value = [];
  caption.value = "";
  previewUrl.value = "";
  selectedFileName.value = "";
  pendingFile.value = null;
  inputNotice.value = "已退出历史回放；请上传图表或载入团队样例，再运行来源核验。";
  errorMessage.value = "";
  errorCode.value = "";
  document.getElementById("source-audit-upload")?.focus();
}

function cancelRun(): void {
  requestSeq += 1;
  controller?.abort();
  controller = null;
  busy.value = false;
  streaming.value = false;
  timelineState.value = createTimelineState();
  stopTimer();
  errorMessage.value = "已取消这次来源核验。";
  void nextTick(() => document.querySelector<HTMLButtonElement>('[data-testid="run-source-audit"]')?.focus());
}

type PostOutcome =
  | { kind: "ok"; investigation: SourceInvestigationResult }
  | { kind: "error"; code: string; message: string; fallbackReplayId?: string }
  | { kind: "aborted"; message: string }
  | { kind: "stale" };

/**
 * 初查与补证恢复共用的提交：请求序号令牌 + AbortController 实现在途隔离——
 * 输入改动或取消会递增令牌，迟到响应即使到达也被丢弃，不写回旧结论。
 */
async function postInvestigation(path: string, form: FormData, cancelMessage: string): Promise<PostOutcome> {
  const seq = ++requestSeq;
  failureDetail.value = null;
  busy.value = true;
  startTimer();
  controller = new AbortController();
  try {
    const response = await fetch(path, { method: "POST", body: form, signal: controller.signal });
    const body = await response.json().catch(() => null) as
      | { investigation: SourceInvestigationResult }
      | { error: { code: string; message: string; fallbackReplayId?: string } }
      | null;
    if (seq !== requestSeq) return { kind: "stale" };
    if (!response.ok) {
      const failure = body && "error" in body ? body.error : null;
      return {
        kind: "error",
        code: failure?.code ?? "",
        message: failure?.message ?? "来源核验没有完成，请稍后重试。",
        fallbackReplayId: failure?.fallbackReplayId,
      };
    }
    if (!body || !("investigation" in body)) {
      return { kind: "error", code: "", message: "服务端返回内容无法识别，请重试。" };
    }
    return { kind: "ok", investigation: body.investigation };
  } catch (error) {
    if (seq !== requestSeq) return { kind: "stale" };
    if (error instanceof Error && error.name === "AbortError") {
      return { kind: "aborted", message: cancelMessage };
    }
    return { kind: "error", code: "", message: "无法连接本机服务端，请确认开发服务正在运行。" };
  } finally {
    if (seq === requestSeq) {
      busy.value = false;
      stopTimer();
      controller = null;
    }
  }
}

function applyOutcome(outcome: PostOutcome): boolean {
  if (outcome.kind === "stale") return false;
  if (outcome.kind === "aborted") {
    errorMessage.value = outcome.message;
    fallbackReplayId.value = "";
    return false;
  }
  if (outcome.kind === "error") {
    errorCode.value = outcome.code;
    errorMessage.value = outcome.message;
    fallbackReplayId.value = outcome.fallbackReplayId ?? "";
    // 一次性回退通道的响应体里没有调用记录：记下通道本身，文案才敢说「这是通道限制」。
    if (!failureDetail.value) {
      failureDetail.value = {
        channel: "fallback",
        code: outcome.code,
        message: outcome.message,
        phase: null,
        trace: [],
        stepsSeen: 0,
      };
    }
    return false;
  }
  return true;
}

function buildAuditForm(): FormData {
  const form = new FormData();
  form.append("image", pendingFile.value as File);
  form.append("caption", caption.value.trim());
  return form;
}

/** 流式核验端点：本分支服务端尚未接线时会返回 404／非事件流，据此回退到一次性接口。 */
const STREAM_PATH = "/api/source-audit/investigate/stream";
const FALLBACK_PATH = "/api/source-audit/investigate";

type StreamOutcome = PostOutcome | { kind: "fallback" };

/**
 * 先试流式：真的拿到 text/event-stream 才认为这条路可用。
 * 判定与回退都收在这里——HTTP 404、content-type 不含 text/event-stream、或一帧事件都没读到，
 * 一律回退，页面上不出现任何错误提示，读者感觉不到换过通道。
 */
async function streamInvestigation(form: FormData, cancelMessage: string): Promise<StreamOutcome> {
  const seq = ++requestSeq;
  busy.value = true;
  startTimer();
  timelineState.value = createTimelineState();
  failureDetail.value = null;
  // 先不摆面板：确认拿到事件流后才显示，回退路径上不会闪一下又收起。
  streaming.value = false;
  controller = new AbortController();
  let sawEvent = false;
  let keepBusy = false;
  try {
    const response = await fetch(STREAM_PATH, {
      method: "POST",
      body: form,
      signal: controller.signal,
      headers: { Accept: "text/event-stream" },
    });
    if (seq !== requestSeq) return { kind: "stale" };
    const contentType = response.headers.get("content-type") ?? "";
    if (response.status === 429) {
      const body = await response.json().catch(() => null) as
        | { error?: { code?: string; message?: string; fallbackReplayId?: string } }
        | null;
      if (seq !== requestSeq) return { kind: "stale" };
      return {
        kind: "error",
        code: body?.error?.code ?? "RATE_LIMIT_EXCEEDED",
        message: body?.error?.message ?? "当前请求过于频繁或公网额度已用完，请稍后重试或查看历史真实回放。",
        fallbackReplayId: body?.error?.fallbackReplayId,
      };
    }
    if (response.status === 404 || !contentType.includes("text/event-stream") || !response.body || !response.ok) {
      keepBusy = true;
      return { kind: "fallback" };
    }

    streaming.value = true;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let streamed: SourceInvestigationResult | null = null;
    let failure: { code: string; message: string; phase: SourceStreamStage | null; trace: StreamTraceItem[] } | null = null;

    while (streamed === null && failure === null) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const parsed = parseSseBuffer(buffer);
      buffer = parsed.rest;
      for (const event of parsed.events) {
        if (seq !== requestSeq) {
          void reader.cancel().catch(() => undefined);
          return { kind: "stale" };
        }
        sawEvent = true;
        timelineState.value = reduceTimeline(timelineState.value, event);
        if (event.type === "final") streamed = event.investigation;
        if (event.type === "error") {
          failure = { code: event.code, message: event.message, phase: event.phase, trace: event.trace };
          // 现场就地记下：之后无论谁读 errorMessage，都能对上这一次的调用记录。
          failureDetail.value = {
            channel: "stream",
            code: event.code,
            message: event.message,
            phase: event.phase,
            trace: event.trace,
            stepsSeen: timelineState.value.steps.length,
          };
        }
      }
    }
    if (seq !== requestSeq) return { kind: "stale" };
    if (failure) return { kind: "error", code: failure.code, message: failure.message };
    // 读到的是事件流，但一帧可用事件都没有：按未接线处理，静默回退。
    if (!sawEvent || !streamed) {
      timelineState.value = createTimelineState();
      streaming.value = false;
      keepBusy = true;
      return { kind: "fallback" };
    }
    return { kind: "ok", investigation: streamed };
  } catch (error) {
    if (seq !== requestSeq) return { kind: "stale" };
    if (error instanceof Error && error.name === "AbortError") {
      return { kind: "aborted", message: cancelMessage };
    }
    // 连不上流式端点时也静默回退，不让读者看到一次本可以避免的失败。
    if (!sawEvent) {
      timelineState.value = createTimelineState();
      streaming.value = false;
      keepBusy = true;
      return { kind: "fallback" };
    }
    return { kind: "error", code: "", message: "无法连接本机服务端，请确认开发服务正在运行。" };
  } finally {
    if (seq === requestSeq && !keepBusy) {
      busy.value = false;
      stopTimer();
      controller = null;
      streaming.value = false;
    }
  }
}

/** 时间线自带的「取消这次核验」：用户主动收手不是错误，界面直接回到可再试状态。 */
function cancelInvestigation(): void {
  requestSeq += 1;
  controller?.abort();
  controller = null;
  busy.value = false;
  streaming.value = false;
  stopTimer();
  timelineState.value = createTimelineState();
  failureDetail.value = null;
  errorMessage.value = "";
  errorCode.value = "";
  void nextTick(() => document.querySelector<HTMLButtonElement>('[data-testid="run-source-audit"]')?.focus());
}

/** 是否展示核验过程：真的有流、或者已经读到了事件就不再收起。 */
const showTimeline = computed(
  () => streaming.value || timelineState.value.steps.length > 0 || timelineState.value.final !== null,
);
/** 过程摘要条：一行讲清这次花了多久、几轮、用了几次工具、留下几条结论。 */
const processSummary = computed(() => {
  const current = result.value;
  if (!current) return "";
  const seconds = Math.max(0, Math.round(current.latencyMs / 100) / 10);
  return `用时 ${seconds} 秒 · ${current.rounds} 轮 · 工具调用 ${current.toolCallsUsed}/${DEFAULT_TOOL_BUDGET} · 结论 ${current.conclusions.length} 条`;
});
/** 白话稿走既有构造函数，页面不另写一份措辞。 */
const plainScript = computed(() => buildPlainLanguageScript(result.value, caption.value));

/** 归档结果按工具轨迹折成时间线，供演播逐条放出。 */
function buildReplayTimeline(investigation: SourceInvestigationResult): TimelineState {
  let state = createTimelineState(DEFAULT_TOOL_BUDGET);
  let clock = 0;
  state = reduceTimeline(state, { type: "stage", at: clock, stage: "planning", label: "规划中" });
  clock += REPLAY_STEP_MS;
  state = reduceTimeline(state, { type: "stage", at: clock, stage: "searching", label: "检索资料" });
  let used = 0;
  for (const event of investigation.trace) {
    clock += REPLAY_STEP_MS;
    state = reduceTimeline(state, {
      type: "tool-call",
      at: clock,
      round: event.round,
      tool: event.tool,
      label: TOOL_LABELS[event.tool] ?? event.tool,
      inputSummary: event.inputSummary,
      detail: event.detail,
      used: ++used,
      budget: DEFAULT_TOOL_BUDGET,
    });
    clock += REPLAY_STEP_MS;
    state = reduceTimeline(state, {
      type: "tool-result",
      at: clock,
      round: event.round,
      tool: event.tool,
      ok: event.status === "ok",
      resultSummary: event.resultSummary ?? "",
      used,
      budget: DEFAULT_TOOL_BUDGET,
    });
  }
  clock += REPLAY_STEP_MS;
  state = reduceTimeline(state, { type: "stage", at: clock, stage: "verifying", label: "核对证据" });
  clock += REPLAY_STEP_MS;
  state = reduceTimeline(state, { type: "final", at: clock, investigation });
  return state;
}

/** 演播只看得到前 progress 步，预算跟着可见调用数走。 */
const replayVisibleState = computed<TimelineState>(() => {
  const full = replayTimeline.value;
  const steps = full.steps.slice(0, replayProgress.value);
  const used = steps.filter((step) => step.kind === "tool-call").length;
  return { ...full, steps, budget: { ...full.budget, used } };
});
const replayTotal = computed(() => replayTimeline.value.steps.length);
const replayDone = computed(() => replayTotal.value > 0 && replayProgress.value >= replayTotal.value);

function pauseReplay(): void {
  replayPlaying.value = false;
  if (replayTimer !== null) {
    window.clearInterval(replayTimer);
    replayTimer = null;
  }
}
function tickReplay(): void {
  if (replayProgress.value >= replayTotal.value) {
    pauseReplay();
    replayFinished.value = true;
    return;
  }
  replayProgress.value += 1;
  if (replayProgress.value >= replayTotal.value) {
    pauseReplay();
    replayFinished.value = true;
  }
}
function playReplay(): void {
  if (!replayTotal.value) return;
  if (replayProgress.value >= replayTotal.value) replayProgress.value = 0;
  replayFinished.value = false;
  replayPlaying.value = true;
  if (replayTimer === null) replayTimer = window.setInterval(tickReplay, REPLAY_STEP_MS);
}
function skipReplay(): void {
  pauseReplay();
  replayProgress.value = replayTotal.value;
  replayFinished.value = true;
}
function startReplay(investigation: SourceInvestigationResult): void {
  pauseReplay();
  replayTimeline.value = buildReplayTimeline(investigation);
  replayProgress.value = 0;
  replayFinished.value = false;
  // 系统里关掉了动效的读者，不自动播放，只留「开始演播」。
  if (prefersReducedMotion) {
    replayPlaying.value = false;
    return;
  }
  playReplay();
}
function stopReplay(): void {
  pauseReplay();
  replayTimeline.value = createTimelineState(DEFAULT_TOOL_BUDGET);
  replayProgress.value = 0;
  replayFinished.value = false;
}

/** 图上的点按一下就落到对应主张卡片；优先用卡片自带的 data-claim-id，找不到再按文案与索引兜底。 */
function focusEvidence(id: string): void {
  const index = /^claim-(\d+)$/.exec(id);
  const claimText = index ? result.value?.claims[Number(index[1])]?.claimText ?? "" : "";
  const tagged = id ? document.querySelector<HTMLElement>(`.source-claim-card[data-claim-id="${id}"]`) : null;
  const cards = Array.from(document.querySelectorAll<HTMLElement>(".source-claim-card"));
  const target = tagged
    ?? (claimText ? cards.find((card) => card.textContent?.includes(claimText)) : null)
    ?? (index ? cards[Number(index[1])] : null)
    ?? null;
  if (!target) return;
  for (const card of cards) card.classList.remove("is-flow-focus");
  target.classList.add("is-flow-focus");
  // 流向图自身会先滚到区块锚点，卡片再用一帧把位置抢回来，落在视野中央。
  const scroll = () => target.scrollIntoView({ block: "center", behavior: prefersReducedMotion ? "auto" : "smooth" });
  if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(scroll);
  } else {
    scroll();
  }
  if (focusFlashTimer !== null) window.clearTimeout(focusFlashTimer);
  focusFlashTimer = window.setTimeout(() => {
    target.classList.remove("is-flow-focus");
    focusFlashTimer = null;
  }, 1600);
}

function notePaste(message: string): void {
  pasteNotice.value = message;
  if (pasteNoticeTimer !== null) window.clearTimeout(pasteNoticeTimer);
  pasteNoticeTimer = window.setTimeout(() => {
    pasteNotice.value = "";
    pasteNoticeTimer = null;
  }, 6000);
}

/** 剪贴板贴图：拿到图片才接管，纯文字粘贴原样交给浏览器。 */
const handlePaste = createPasteHandler({
  onImage(image) {
    const file = image.file as unknown as File;
    errorMessage.value = "";
    errorCode.value = "";
    adoptedNotice.value = "";
    invalidateCurrentResult("已从剪贴板换图，旧结论已失效");
    setPendingImage(file, file.name || "剪贴板图片.png");
    notePaste("已从剪贴板读取图片");
    void nextTick(() => {
      const input = document.getElementById("source-audit-caption");
      input?.scrollIntoView({ block: "center", behavior: prefersReducedMotion ? "auto" : "smooth" });
      input?.focus({ preventScroll: true });
    });
  },
  onRejected(reason, message) {
    if (reason === "too-large") errorMessage.value = `${message}（上限 5 MB）`;
  },
});

async function runInvestigation(): Promise<void> {
  if (replayMeta.value) {
    exitReplay();
    errorMessage.value = "当前是历史回放，不是本次模型调用；请先上传图片或载入团队样例，再运行核验。";
    return;
  }
  errorMessage.value = "";
  errorCode.value = "";
  fallbackReplayId.value = "";
  adoptedNotice.value = "";
  // 重新核验会顶替当前结果；旧结论进历史，即使本次失败也不复活。
  retireCurrentResult("重新核验，上一份结论已转为历史");
  if (!pendingFile.value) {
    errorMessage.value = "请先上传图表图片，或载入团队自制 CPI 样例。";
    document.getElementById("source-audit-upload")?.focus();
    return;
  }
  if (!caption.value.trim()) {
    errorMessage.value = "请填写要核对的配文，至少一句话。";
    document.getElementById("source-audit-caption")?.focus();
    return;
  }

  // 先走实时流：服务端接线后读者能看着过程走；没接线时静默回退，行为与以前完全一致。
  const form = buildAuditForm();
  const streamed = await streamInvestigation(form, "已取消这次来源核验。");
  let outcome: PostOutcome;
  if (streamed.kind === "fallback") {
    timelineState.value = createTimelineState();
    outcome = await postInvestigation(FALLBACK_PATH, form, "已取消这次来源核验。");
  } else {
    outcome = streamed;
  }
  if (!applyOutcome(outcome) || outcome.kind !== "ok") return;
  streaming.value = false;
  result.value = outcome.investigation;
  saveCurrentToRecent(false);
  await nextTick();
  document.getElementById("source-result-title")?.focus();
}

/** 提交对追问的回答，沿同一段对话恢复调查；旧结果在成功后转为历史。 */
async function submitClarification(): Promise<void> {
  errorMessage.value = "";
  errorCode.value = "";
  const current = result.value;
  if (!current?.clarification || !current.investigationId) return;
  if (!clarificationAnswer.value.trim()) {
    errorMessage.value = "请先填写对追问的回答。";
    document.getElementById("source-clarification-answer")?.focus();
    return;
  }
  if (!pendingFile.value) {
    errorMessage.value = "图片已丢失，请重新发起核验。";
    return;
  }

  const form = buildAuditForm();
  form.append("answer", clarificationAnswer.value.trim());
  form.append("investigationId", current.investigationId);

  const outcome = await postInvestigation("/api/source-audit/resume", form, "已取消这次补充恢复。");
  if (!applyOutcome(outcome) || outcome.kind !== "ok") return;
  // 同一条记录的前后两段：补证前的结论转为历史，恢复段成为当前结果。
  retireCurrentResult("已由补证结果接续，本段转为历史");
  result.value = outcome.investigation;
  await nextTick();
  document.getElementById("source-result-title")?.focus();
}

/**
 * 采用修改建议：只把建议文本写进配文输入框，不自动替换。
 * 输入一改，旧结论与旧建议随即撤回并转入历史；采用记录留在历史里，提示重新核验。
 */
function adoptSuggestion(): void {
  const suggestion = result.value?.captionSuggestion;
  if (!suggestion) return;
  retireCurrentResult("已采用修改建议：配文输入框改为建议文本，旧结论与旧建议撤回", true);
  errorMessage.value = "";
  errorCode.value = "";
  caption.value = suggestion.suggestedCaption;
  adoptedNotice.value = "已采用修改建议：建议文本已写入配文输入框，请重新核验后再使用。";
  document.getElementById("source-audit-caption")?.focus();
}
</script>

<template>
  <div class="app-shell evidence-room">
    <SiteHeader />
    <main class="page-shell source-audit-page room-source" :class="{ 'has-result': result }">
      <section class="room-intro">
        <p class="room-breadcrumb"><RouterLink to="/">开始</RouterLink> / 来源核验 <span v-if="result"> / 阅读结果</span></p>
        <h1><template v-if="result">每一项判断，<br class="room-mobile-break" />都回到依据。</template><template v-else>先把图表与配文<br class="room-mobile-break" />放在一起。</template></h1>
        <p>逐条核对说法，把适用来源和仍待确认的部分分开。</p>
        <GlassButtonIsland v-if="result" class="room-button secondary room-back" label="← 回到材料" size="lg" @click="focusMaterials" />
      </section>
      <DemoHealthBanner @open-corpus="openCorpusExplorer" @open-replay="loadReplay('product-live-2026-10-13')" />
      <JudgeDemoBar v-if="!result" variant="source" @load-sample="loadSampleImage" />
      <details v-if="!result && !replayMeta && replayCatalog.length > 0" class="source-replay-shelf" data-testid="replay-shelf">
        <summary class="source-replay-shelf-summary">
          <span>免 Key 浏览 {{ replayCatalog.length }} 份真实归档核验记录</span>
          <span class="source-replay-shelf-note">0 次模型调用 · 含口径纠错、推论辨析、补证翻转与库外停机</span>
        </summary>
        <div class="source-replay-switcher-grid">
          <GlassSurfaceIsland
            v-for="item in replayCatalog"
            :key="item.id"
            class="glass-pill"
            swell
          >
            <button
              type="button"
              class="source-replay-pill"
              :data-testid="`replay-shelf-${item.id}`"
              :disabled="replayLoading"
              @click="loadReplay(item.id)"
            >
              <strong>{{ item.title || item.id }}</strong>
              <span v-if="item.focus">{{ item.focus }}</span>
            </button>
          </GlassSurfaceIsland>
        </div>
      </details>
      <aside v-if="errorMessage || adoptedNotice" class="room-state-overview" :class="{ 'is-error': errorMessage }" aria-label="当前任务状态">
        <strong>{{ adoptedNotice ? "配文已更新，等待重新核验。" : "本次未形成新结论，材料已保留。" }}</strong>
        <GlassButtonIsland class="room-inline-button" :label="adoptedNotice ? '查看配文并重新核验 ↓' : '返回材料，重试或编辑 ↓'" size="lg" @click="focusMaterials" />
      </aside>
      <ol v-if="!result" class="room-steps" aria-label="核验步骤"><li aria-current="step"><span>01</span> 整理材料</li><li><span>02</span> 核验主张</li><li><span>03</span> 阅读依据</li></ol>

      <details class="source-mechanism">
        <summary>查看核验机制与使用边界</summary>
        <p>模型识别图文主张，自行选择检索、比较数值或请求确认等受限工具；程序校验工具名、参数、预算与引用。每轮最多 3 次工具调用，单次调查最多 6 次，仅一次补证机会。</p>
        <p>资料库在构建期固定，运行时不抓取开放网络。检索命中仍需匹配指标、月份、范围与比较方式；用户补充不等于官方证据，术语页不能作为数值依据。结果只说明与所引来源的关系。</p>
        <p>图片和配文仅在点击「运行来源核验」后发送到所配模型服务。流式通道可用时实时推进五阶段与工具进度，不可用时自动回退为响应返回后统一展示轨迹。</p>
      </details>

      <div class="room-source-layout">
      <section id="source-materials" class="source-input-grid" :class="{ 'is-inputs-collapsed': result && inputsCollapsed }" aria-label="核验输入">
        <div v-if="result" class="source-live-compact-bar">
          <p class="source-live-compact-note">
            <span class="source-live-compact-label">本次结果已出</span>
            <span class="source-live-compact-file">{{ selectedFileName || "尚未选择图片" }}</span>
          </p>
          <GlassButtonIsland
            class="source-live-compact-toggle"
            :label="inputsCollapsed ? '修改输入' : '收起输入'"
            :aria-expanded="!inputsCollapsed"
            aria-controls="source-materials"
            size="lg"
            @click="inputsCollapsed = !inputsCollapsed"
          />
        </div>
        <div class="source-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">第一步</p>
              <h2>图表图片</h2>
            </div>
            <label class="upload-button">
              <span aria-hidden="true">＋</span> 选择图片
              <input
                id="source-audit-upload"
                aria-label="选择图表图片"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                @change="onFileChange"
              />
            </label>
          </div>
          <div class="source-image-stage optical-mat">
            <span class="optical-corner tl" aria-hidden="true"></span>
            <span class="optical-corner tr" aria-hidden="true"></span>
            <span class="optical-corner bl" aria-hidden="true"></span>
            <span class="optical-corner br" aria-hidden="true"></span>
            <img v-if="previewUrl" :src="previewUrl" alt="待核验的图表预览" />
            <div v-else class="source-image-empty">
              <strong>还没有图表图片</strong>
              <span>上传自制图表截图，或载入团队自制 CPI 样例。</span>
            </div>
          </div>
          <div class="room-file-row"><p class="source-file-name">当前图片：{{ selectedFileName || "尚未选择" }}</p><GlassButtonIsland v-if="previewUrl" class="room-inline-button" label="放大查看原图" size="lg" @click="openImageViewer" /></div>
          <div class="source-sample-row">
            <GlassButtonIsland
              class="ghost-button"
              data-testid="load-source-sample"
              :disabled="sampleLoading || !sample"
              :label="sampleLoading ? '正在载入 CPI 样例…' : '载入团队自制 CPI 样例'"
              size="lg"
              @click="loadSampleImage"
            />
            <span class="source-sample-note">团队自制示意图，不是国家统计局原图。用于展示口径核对；与公开来源的关系须运行后查看。</span>
          </div>
        </div>

        <div class="source-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">第二步</p>
              <h2>配文</h2>
            </div>
            <GlassButtonIsland
              class="ghost-button source-voice-button"
              :class="{ 'is-listening': voiceListening }"
              data-testid="caption-voice-input"
              :disabled="!voiceSupported || busy"
              :aria-pressed="voiceListening"
              :title="voiceSupported ? '用浏览器原生语音识别听写普通话配文' : '当前浏览器不支持原生语音识别，请直接输入或粘贴配文'"
              :label="voiceListening ? '停止听写' : voiceSupported ? '语音输入配文' : '语音输入（当前浏览器不支持）'"
              size="lg"
              @click="toggleVoiceInput"
            />
          </div>
          <p v-if="voiceNotice" class="source-voice-notice" role="status" data-testid="caption-voice-notice">{{ voiceNotice }}</p>
          <label class="source-caption-field" for="source-audit-caption">
            <span>要核对的配文（用户提供，可能与来源不一致）</span>
            <GlassSurfaceIsland class="glass-textarea">
              <textarea
                id="source-audit-caption"
                v-model="caption"
                rows="4"
                maxlength="400"
                placeholder="例如：比上月上涨 0.8%"
                aria-describedby="source-caption-hint"
              ></textarea>
            </GlassSurfaceIsland>
          </label>
          <p class="room-field-note">用户提供 · 点击运行后才向所配模型发送图片与配文。</p>
          <p id="source-caption-hint" class="source-caption-hint">
            比较方式、月份或范围不清楚时会保留待核对项；只有适用来源才能支持结论。
          </p>
          <p v-if="!busy && !result && !errorMessage && !adoptedNotice" class="source-input-notice" role="status">{{ inputNotice || "尚未开始核验。请先选择图片并填写配文。" }}</p>
          <p v-if="errorMessage" class="error-message room-error" role="alert">
            {{ errorMessage }}
            <RouterLink v-if="errorCode === 'MODEL_NOT_CONFIGURED'" class="source-settings-link" :to="settingsLocation">
              前往模型设置并测试连接
            </RouterLink>
          </p>
          <div
            v-if="errorMessage && errorGuide"
            class="error-guide"
            :data-tone="errorGuide.tone"
            :data-error-code="errorCode"
            data-testid="error-guide"
          >
            <div class="error-guide-head">
              <p class="error-guide-title" data-testid="error-guide-title">{{ errorGuide.title }}</p>
              <span class="error-guide-code">错误码 {{ errorCode }}</span>
            </div>
            <p class="error-guide-hint" data-testid="error-guide-hint">{{ errorGuide.hint }}</p>
            <p class="error-guide-action" data-testid="error-guide-action">下一步：{{ errorGuide.action }}</p>
            <GlassButtonIsland
              v-if="errorCode === 'DEMO_QUOTA_EXCEEDED' || errorCode === 'RATE_LIMIT_EXCEEDED'"
              class="room-button secondary"
              data-testid="fallback-replay-button"
              label="改看历史真实核验回放（免费）"
              size="lg"
              @click="loadReplay(fallbackReplayId || 'product-live-2026-10-13')"
            />
          </div>
          <!-- 失败现场三档：有调用就列调用；一条都没有就说清没发出过；回退通道则承认它不回传。档位看数据，不看错误码。 -->
          <section
            v-if="failureTraceVisible"
            class="failure-trace-summary"
            data-testid="failure-trace-summary"
            :data-trace-count="failureTraceCount"
            aria-label="失败前已发生的工具调用"
          >
            <div class="failure-trace-head">
              <p class="failure-trace-title" data-testid="failure-trace-title">失败前已发生的工具调用（{{ failureTraceCount }} 次）</p>
              <span v-if="failurePhaseLabel" class="failure-trace-phase" data-testid="failure-trace-phase">最后阶段：{{ failurePhaseLabel }}</span>
            </div>
            <p class="failure-trace-boundary">以下是失败之前真实发生过的调用，不代表模型主动结束核验。</p>
            <ol class="source-trace failure-trace-list">
              <li
                v-for="(item, index) in failureTraceList"
                :key="`${item.round}-${item.order}-${index}`"
                :class="`trace-${item.status}`"
                :data-trace-status="item.status"
                :data-trace-category="toolCategoryLabel(item.tool)"
              >
                <div class="trace-head">
                  <span class="trace-round">第 {{ item.round }} 轮 · {{ item.order }}</span>
                  <span class="trace-category">{{ toolCategoryLabel(item.tool) }}</span>
                  <span class="trace-tool">{{ toolLabel(item.tool) }}</span>
                  <span class="trace-status" data-testid="failure-trace-status">{{ failureTraceStatusLabel(item.status) }}</span>
                  <span v-if="failureTraceDuration(item)" class="trace-duration">{{ failureTraceDuration(item) }}</span>
                </div>
                <p v-if="item.detail" class="trace-detail">{{ item.detail }}</p>
                <p class="trace-io">输入：{{ item.inputSummary }}</p>
                <p v-if="item.resultSummary" class="trace-io">结果：{{ item.resultSummary }}</p>
                <p v-if="item.status === 'interrupted'" class="failure-trace-note">未等到结果：中断发生在工具返回之前，这条调用的结果未知。</p>
                <p v-else-if="item.status === 'failed'" class="failure-trace-note is-failed">这条调用拿到了错误结果：工具本身执行失败，不是被中断。</p>
                <p v-else-if="item.status === 'rejected'" class="failure-trace-note">这条调用没有执行。</p>
              </li>
            </ol>
            <p class="failure-trace-retry">重试将重新开始，本次的调用记录不保留。</p>
          </section>
          <p v-else-if="failureTraceEmpty" class="source-trace-empty" data-testid="trace-empty-failure">
            本次调查在发出任何工具调用之前就中断了：没有可展示的工具事件，也没有可展开的调用详情。重试将重新开始，本次的调用记录不保留。
          </p>
          <p v-else-if="failureTraceGap" class="source-trace-empty" data-testid="trace-empty-failure">
            这次核验在中断前界面上出现过 {{ failureStepsSeen }} 步过程，但失败的响应里没有带回工具调用明细：没有可展示的工具事件可列。重试将重新开始，本次的调用记录不保留。
          </p>
          <p v-else-if="failureTraceChannelLimit" class="source-trace-empty" data-testid="trace-empty-failure">
            这次核验走的是回退通道：这条回退通道在失败时不回传工具调用记录，所以这里没有可展示的工具事件可列——这是通道限制，不代表本次没有调用过工具。重试将重新开始，本次的调用记录不保留。
          </p>
          <div v-if="errorMessage" class="room-recovery"><GlassButtonIsland class="room-inline-button" label="返回材料，继续编辑" size="lg" @click="focusMaterials" /><span>材料已保留；可修改后再运行。</span></div>
          <div v-if="adoptedNotice" class="source-adopted-notice" role="status" data-testid="adopted-notice"><strong>当前结果已失效</strong><p>{{ adoptedNotice }}</p><p>当前配文：{{ caption }}</p><a href="#source-history" @click.prevent="navigateSection('source-history')">查看上次结果（历史） ↓</a></div>
          <InvestigationTimeline
            v-if="showTimeline"
            class="source-live-timeline"
            :state="timelineState"
            :busy="busy"
            :can-cancel="busy"
            collapsible
            @cancel="cancelInvestigation"
          />
          <p v-if="pasteNotice" class="source-live-paste-notice" role="status">{{ pasteNotice }}</p>
          <div class="source-run-row">
            <GlassButtonIsland
              class="read-image-button"
              material="tinted"
              data-testid="run-source-audit"
              :disabled="busy"
              :label="busy ? `正在核验（${elapsedSeconds} 秒）` : errorMessage ? '重试核验' : adoptedNotice ? '重新核验' : '运行来源核验'"
              size="lg"
              @click="runInvestigation"
            />
            <GlassButtonIsland v-if="busy" class="read-cancel-button" label="取消核验" size="lg" @click="cancelRun" />
            <span v-if="busy" class="source-run-note">{{ streaming ? "正在实时接收工具进度，期间可以取消。" : "工具记录在结果返回后展示，期间可以取消。" }}</span>
          </div>
          <p class="sr-only" role="status">{{ busy ? "正在等待模型核验，可取消。工具记录在响应返回后显示。" : result ? "核验已返回，请查看逐条结论与未解决项。" : "" }}</p>


          <RouterLink class="source-settings-link room-settings-link" data-testid="source-model-settings" :to="settingsLocation">前往模型设置并检查连接 ↗</RouterLink>

        </div>
      </section>

      <p v-if="replayLoading" class="source-replay-loading" role="status" data-testid="source-replay-loading">正在载入历史回放…</p>

      <section v-if="replayMeta" class="source-replay" data-testid="source-replay-banner" aria-label="历史回放说明">
        <p class="eyebrow">历史回放，非本次模型调用</p>
        <h2>{{ replayMeta.recordedAt }} 的一次真实核验记录<template v-if="replayMeta.title"> · {{ replayMeta.title }}</template></h2>
        <p>{{ replayMeta.boundary }}</p>
        <div class="source-replay-meta">
          <span>记录日期：{{ replayMeta.recordedAt }}</span>
          <span>归档构建：{{ replayMeta.baseCommit.slice(0, 7) }}</span>
          <span>模型：{{ replayMeta.model }}</span>
          <span>归档请求：{{ replayMeta.requestCount }} 次</span>
          <span class="source-replay-source">来源：{{ replayMeta.source }}</span>
          <span :title="replayMeta.resultSha256">结果指纹：{{ replayMeta.resultSha256.slice(0, 12) }}…</span>
          <span :title="replayMeta.imageSha256">图片指纹：{{ replayMeta.imageSha256.slice(0, 12) }}…</span>
        </div>
        <div v-if="replayCatalog.length > 1" class="source-replay-switcher" data-testid="replay-switcher" role="group" aria-label="切换多场景真实历史回放">
          <p class="source-replay-switcher-label">切换其他真实归档场景（共 {{ replayCatalog.length }} 份 · 0 次模型调用）：</p>
          <div class="source-replay-switcher-grid">
            <GlassSurfaceIsland
              v-for="item in replayCatalog"
              :key="item.id"
              class="glass-pill"
              swell
            >
              <button
                type="button"
                class="source-replay-pill"
                :class="{ 'is-active': item.id === replayMeta.id }"
                :aria-pressed="item.id === replayMeta.id"
                :data-testid="`replay-switch-${item.id}`"
                :disabled="replayLoading"
                @click="loadReplay(item.id)"
              >
                <strong>{{ item.title || item.id }}</strong>
                <span v-if="item.focus">{{ item.focus }}</span>
              </button>
            </GlassSurfaceIsland>
          </div>
        </div>
        <p>图片与配文来自归档；本页未调用模型，也没有产生新的核验结论。修改配文或图片会退出回放。</p>
        <div class="source-replay-actions">
          <GlassButtonIsland class="room-button secondary" data-testid="exit-source-replay" label="退出回放，自己核验" size="lg" @click="exitReplay" />
          <span>退出后需要重新上传图片或载入团队样例。</span>
        </div>
      </section>

      <section v-if="result" class="source-result" aria-label="核验结果">
        <h2 id="source-result-title" tabindex="-1">{{ replayMeta ? "历史回放结果" : "本次核验结果" }}</h2>
        <p class="room-result-boundary">仅核对当前主张与适用的收录来源；未确认整张图、原始数据或制作过程的真实性。</p>
        <nav class="room-result-directory" aria-label="本页结果目录"><span>接下来</span><a href="#source-claims">查看依据 ↓</a><a href="#source-citations">引用来源 ↓</a><a v-if="result.captionSuggestion" href="#source-suggestions">查看修改建议 ↓</a><a v-if="result.clarification && !clarificationDeferred" href="#source-clarification">补充回答 ↓</a><a href="#source-process" @click.prevent="navigateSection('source-process')">核验过程 ↓</a></nav>
        <div class="room-share-entry">
          <GlassButtonIsland class="room-button secondary" data-testid="open-share" label="分享这次核验" size="lg" @click="openShare" />
          <GlassButtonIsland class="room-button secondary" data-testid="save-recent-audit" label="收藏到本机核验夹" size="lg" @click="saveCurrentToRecent(true)" />
          <span>可用文字、图片或离线 HTML 分享；收藏仅存当前浏览器纯文本摘要。</span>
          <span v-if="recentAuditNotice" class="recent-audit-feedback" role="status" data-testid="recent-audit-notice">{{ recentAuditNotice }}</span>
        </div>
        <div class="source-overview" data-testid="source-overview">
          <p class="room-primary-finding">{{ primaryFinding }}</p>
          <p v-for="line in resultOverview" :key="line">{{ line }}</p>
        </div>
        <p class="source-live-summary" :aria-label="'本次过程摘要：' + processSummary">{{ processSummary }}</p>
        <EvidenceFlowGraph
          v-if="result.claims.length"
          class="source-flow-graph"
          data-testid="evidence-flow"
          :result="result"
          @focus="focusEvidence"
        />
        <div v-if="replayMeta && replayTotal > 0" class="source-live-replay-bar" aria-label="过程演播">
          <p class="source-live-replay-status" role="status" data-testid="replay-status">
            {{ replayPlaying ? "正在演播过程…" : replayFinished ? "演播完成" : replayProgress > 0 ? "演播已暂停" : "结果已全部显示" }}
            <span class="source-live-replay-count">{{ replayProgress }} / {{ replayTotal }} 步</span>
          </p>
          <div class="source-live-replay-actions">
            <GlassButtonIsland
              v-if="replayProgress === 0 && !replayPlaying"
              class="room-button secondary source-live-replay-button"
              data-testid="replay-start"
              label="开始演播"
              size="lg"
              @click="playReplay"
            />
            <GlassButtonIsland
              v-else-if="!replayFinished"
              class="room-button secondary source-live-replay-button"
              data-testid="replay-toggle"
              :label="replayPlaying ? '暂停演播' : '继续演播'"
              size="lg"
              @click="replayPlaying ? pauseReplay() : playReplay()"
            />
            <GlassButtonIsland
              class="room-button secondary source-live-replay-button"
              data-testid="replay-skip"
              :disabled="replayFinished"
              label="跳过演播"
              size="lg"
              @click="skipReplay"
            />
            <GlassButtonIsland
              class="room-button secondary source-live-replay-button"
              data-testid="replay-again"
              label="重播"
              size="lg"
              @click="playReplay"
            />
          </div>
        </div>
        <InvestigationTimeline
          v-if="replayMeta && replayTotal > 0"
          class="source-live-replay-timeline"
          :state="replayVisibleState"
        />
        <details class="source-run-details">
          <summary>查看模型与运行统计</summary>
          <div class="source-run-summary">
          <span class="source-run-chip">模型：{{ result.model }}</span>
          <span class="source-run-chip">耗时：{{ formatDuration(result.latencyMs) }}</span>
          <span class="source-run-chip">轮数：{{ result.rounds }}</span>
          <span class="source-run-chip">工具调用：{{ result.toolCallsUsed }} / 6</span>
          <span v-if="result.usage" class="source-run-chip">
            tokens：输入 {{ result.usage.inputTokens ?? "—" }} · 输出 {{ result.usage.outputTokens ?? "—" }}
          </span>
          </div>
        </details>
        <p class="source-stop-reason" data-testid="stop-reason">停止原因：{{ result.stopReason }}</p>

        <p v-if="!result.claims.length" class="source-no-finding" data-testid="no-finding">
          模型没有给出可用的汇总，本次没有生成任何来源结论；上面的停止原因与工具轨迹记录了实际发生的事。
        </p>

        <div v-if="result.clarification && !clarificationDeferred" id="source-clarification" class="source-clarification" data-testid="clarification-block">
          <p class="eyebrow">再确认一项信息</p>
          <p class="source-clarification-question">{{ result.clarification.question }}</p>
          <p class="source-clarification-purpose">用途：{{ result.clarification.purpose }}</p>
          <p v-if="result.clarification.claimText" class="source-clarification-claim">
            影响的主张：「{{ result.clarification.claimText }}」（{{ fieldLabel(result.clarification.field) }}）
          </p>
          <label class="source-answer-field" for="source-clarification-answer">
            <span>补充回答（标为「用户提供」，只用于确定口径，不是官方来源）</span>
            <GlassSurfaceIsland class="glass-textarea">
              <textarea
                id="source-clarification-answer"
                v-model="clarificationAnswer"
                rows="2"
                maxlength="400"
                :placeholder="`例如：${fieldLabel(result.clarification.field)}`"
                data-testid="clarification-answer"
              ></textarea>
            </GlassSurfaceIsland>
          </label>
          <GlassButtonIsland
            class="read-image-button"
            material="tinted"
            data-testid="submit-clarification"
            :disabled="busy"
            :label="busy ? `正在恢复（${elapsedSeconds} 秒）` : '提交补充，继续核验'"
            size="lg"
            @click="submitClarification"
          /><GlassButtonIsland class="room-inline-button room-defer" :disabled="busy" label="暂不补充，保留待核对" size="lg" @click="clarificationDeferred = true" />
        </div>

        <p v-if="result.clarification && clarificationDeferred" class="room-deferred" role="status">尚未补充，结论保持待核对。<GlassButtonIsland class="room-inline-button" label="继续补充" size="lg" @click="clarificationDeferred = false" /></p>

        <div v-if="result.supplement" class="source-supplement" data-testid="supplement-block">
          <p class="eyebrow">补证记录</p>
          <p class="source-supplement-item">
            追问：{{ result.supplement.question }}
            <template v-if="result.supplement.claimText">（影响主张：「{{ result.supplement.claimText }}」）</template>
          </p>
          <p class="source-supplement-item">
            用户回答（用户提供）：{{ result.supplement.answer }}
            <strong v-if="result.supplement.normalized" class="source-supplement-normalized">
              → 解析为 {{ result.supplement.normalized }}
            </strong>
          </p>
          <p class="source-supplement-note" data-testid="supplement-note">{{ result.supplement.note }}</p>
          <ul v-if="result.supplement.conflicts.length" class="source-supplement-conflicts">
            <li v-for="conflict in result.supplement.conflicts" :key="conflict.claimText">
              「{{ conflict.claimText }}」：图文写明 {{ conflict.fromImage }}，用户补充 {{ conflict.fromUser }}——双方都保留，请更正补充或确认以原文为准。
            </li>
          </ul>
        </div>

        <div v-if="result.conclusionChanges?.length" class="source-section" data-testid="conclusion-changes">
          <div class="section-heading">
            <div>
              <p class="eyebrow">补证前后</p>
              <h2>结论变化</h2>
            </div>
          </div>
          <p class="source-section-note">同一条主张在补充前后的状态对照，说明结论为什么改变；配不上对的主张也单列，不静默丢弃。</p>
          <ul class="source-change-list">
            <li v-for="change in result.conclusionChanges" :key="change.claimText" :class="{ 'is-changed': change.changed }">
              <span class="source-change-claim">「{{ change.claimText }}」</span>
              <span class="source-change-before">{{ change.before ? CLAIM_STATUS_LABELS[change.before] : "补证前无对照" }}</span>
              <span aria-hidden="true">→</span>
              <span class="source-change-after">{{ change.after ? CLAIM_STATUS_LABELS[change.after] : "恢复后未再汇报" }}</span>
              <span class="source-change-reason">{{ change.reason }}</span>
            </li>
          </ul>
        </div>

        <div id="source-claims" class="source-section room-caption-claims">
          <div class="section-heading">
            <div>
              <p class="eyebrow">结果</p>
              <h2>配文主张</h2>
            </div>
          </div>
          <p v-if="!captionClaims.length" class="source-section-note">模型没有从配文中拆出可核查主张。</p>
          <SourceClaimCard
            v-for="row in captionClaims"
            :key="`cap-${row.index}`"
            :data-claim-id="`claim-${row.index}`"
            :claim="row.claim"
            :conclusion="row.conclusion"
            :hits="result.hits"
            :accepted-citations="result.acceptedCitations"
          />
        </div>

        <div class="source-section">
          <div class="section-heading">
            <div>
              <p class="eyebrow">结果</p>
              <h2>图内观察</h2>
            </div>
          </div>
          <p class="source-section-note">只列模型从图上读到的文字，不代表已确认。</p>
          <SourceClaimCard
            v-for="row in imageClaims"
            :key="`img-${row.index}`"
            :data-claim-id="`claim-${row.index}`"
            :claim="row.claim"
            :conclusion="row.conclusion"
            :hits="result.hits"
            :accepted-citations="result.acceptedCitations"
          />
        </div>

        <div id="source-citations" class="source-section room-citations">
          <div class="section-heading">
            <div>
              <p class="eyebrow">证据</p>
              <h2>引用与检索命中</h2>
            </div>
          </div>
          <p class="source-section-note">
            本次命中 {{ result.hits.length }} 条；被结论引用的标为「本次引用」，其余标为「未采用」。
            只有本次命中的材料可以被引用；被引用的材料标明原始链接与发布日期。
          </p>
          <component
            :is="citedSourceIds.has(hit.document.id) ? 'article' : 'details'"
            v-for="hit in result.hits"
            :key="hit.document.id"
            :id="`source-document-${hit.document.id}`"
            :tabindex="citedSourceIds.has(hit.document.id) ? -1 : undefined"
            class="source-document-card"
            :class="{ 'is-cited': citedSourceIds.has(hit.document.id) }"
          >
            <summary v-if="!citedSourceIds.has(hit.document.id)" class="room-uncited-summary">未采用：{{ hit.document.title }}（未被本次结论引用）</summary>
            <div class="source-document-head">
              <h3>{{ hit.document.title }}</h3>
              <span v-if="citedSourceIds.has(hit.document.id)" class="source-cited-badge" data-testid="cited-badge">
                本次引用 · {{ citationRoleLabel(hit.document.id) }}
              </span>
              <span v-else class="source-excluded-badge">未采用</span>
            </div>
            <p class="source-document-meta">
              {{ hit.document.publisher }} · 发布 {{ hit.document.publishedAt }} ·
              {{ hit.document.kind === "data-release" ? "数据发布" : "术语解释" }}
              <template v-if="hit.document.basis.period"> · 适用 {{ hit.document.basis.period }}</template>
            </p>
            <p class="source-document-excerpt">{{ hit.document.excerpt }}</p>
            <p v-if="paragraphOf(hit)" class="source-document-paragraph" data-testid="hit-paragraph">
              <span>命中段落 {{ paragraphOf(hit)?.index }}/{{ paragraphOf(hit)?.total }}</span>
              {{ paragraphOf(hit)?.text }}
            </p>
            <details class="room-source-proof">
            <summary>适用性与内容指纹</summary>
            <ul class="source-reason-list">
              <li v-for="reason in hit.matchReasons" :key="reason">{{ reason }}</li>
            </ul>
            <p class="source-document-fingerprint">内容指纹 {{ hit.document.fingerprint }}</p>
            </details>
            <a class="source-document-link" :href="hit.document.url" target="_blank" rel="noreferrer noopener">
              查看原始链接
            </a>
          </component>
          <details v-if="result.excludedSources.length" class="source-excluded" data-testid="excluded-sources">
            <summary>查看被排除材料及原因（{{ result.excludedSources.length }}）</summary>
            <h3>本次排除的材料及原因</h3>
            <ul>
              <li v-for="excluded in result.excludedSources" :key="excluded.sourceId">
                <strong>{{ excluded.title }}</strong>：{{ excluded.reason }}
              </li>
            </ul>
          </details>
          <div v-if="result.citationsRejected.length" class="source-excluded" data-testid="rejected-citations">
            <h3>被拒绝的引用</h3>
            <ul>
              <li v-for="(rejected, index) in result.citationsRejected" :key="`${rejected.sourceId}-${index}`">
                <strong>{{ rejected.sourceId }}</strong>：{{ rejected.reason }}
              </li>
            </ul>
          </div>
        </div>

        <div v-if="result.captionSuggestion" id="source-suggestions" class="source-section source-suggestion" data-testid="caption-suggestion">
          <div class="section-heading">
            <div>
              <p class="eyebrow">建议</p>
              <h2>修改建议（不自动替换原配文）</h2>
            </div>
          </div>
          <p class="source-section-note">
            每一处改动都关联原句、修改内容、理由与当前有效引用：与所引来源一致的保留原句，不一致的用所引来源里的正确数值改正，
            没有适用来源或依据不足的保留限定或建议删除。采用前请逐处核对；采用后配文输入框会改动，需要重新核验。
          </p>
          <div class="source-suggestion-block">
            <p class="source-suggestion-label">原配文</p>
            <p class="source-suggestion-caption">{{ result.captionSuggestion.caption }}</p>
            <p class="source-suggestion-label">建议配文</p>
            <p class="source-suggestion-caption is-suggested" data-testid="suggested-caption">
              {{ result.captionSuggestion.suggestedCaption }}
            </p>
          </div>
          <details class="room-suggestion-details">
          <summary>逐处查看改动、理由与引用</summary>
          <ul class="source-suggestion-changes" data-testid="suggestion-changes">
            <li v-for="(change, index) in result.captionSuggestion.changes" :key="`${change.claimText}-${index}`">
              <div class="source-suggestion-head">
                <span class="source-suggestion-kind">{{ CAPTION_CHANGE_LABELS[change.kind] }}</span>
                <span class="source-state-pill" :class="statusClass(change.status)">{{ CLAIM_STATUS_LABELS[change.status] }}</span>
                <span class="source-suggestion-origin">
                  {{ change.origin === "model" ? "模型提议（已通过程序校验）" : "程序按结论生成" }}
                </span>
              </div>
              <p class="source-suggestion-line">原句：{{ change.original ?? change.claimText }}</p>
              <p class="source-suggestion-line">建议：{{ change.suggested || "（删除这句）" }}</p>
              <p class="source-suggestion-line">理由：{{ change.reason }}</p>
              <p v-if="change.sourceIds.length" class="source-suggestion-line">
                引用：{{ change.sourceIds.map(sourceTitle).join("、") }}
              </p>
              <p v-if="!change.applied" class="source-suggestion-line is-warning">
                这处改动没有并入建议配文，请按原句自行修改。
              </p>
            </li>
          </ul>
          <div
            v-if="result.captionSuggestion.rejectedProposals.length"
            class="source-suggestion-rejected"
            data-testid="suggestion-rejected"
          >
            <h3>模型提议但未通过校验（不采用）</h3>
            <ul>
              <li v-for="(proposal, index) in result.captionSuggestion.rejectedProposals" :key="`${proposal.claimText}-${index}`">
                「{{ proposal.claimText }}」→「{{ proposal.suggestedText || "（删除这句）" }}」：{{ proposal.rejectedReason }}
              </li>
            </ul>
          </div>
          </details>
          <div
            v-if="result.captionSuggestion.notes.length"
            class="source-suggestion-notes"
            data-testid="suggestion-notes"
          >
            <ul v-if="matchedSuggestionNotes.length"><li v-for="note in matchedSuggestionNotes" :key="note">{{ note }}</li></ul>
            <div v-if="unmatchedSuggestionNotes.length" class="room-note-warning">
              <strong>未匹配到当前配文的附注（{{ unmatchedSuggestionNotes.length }}）</strong>
              <p data-testid="suggestion-note-unmatched">「{{ unmatchedNoteQuotes.join("」、「") }}」未在当前配文中找到，也未出现在建议配文中；不计入当前配文的未核验项。</p>
              <details><summary>查看未对齐附注原记录</summary><ul><li v-for="note in unmatchedSuggestionNotes" :key="note">{{ note }}</li></ul><p>原记录保留供复查，不作为当前配文的说明。</p></details>
            </div>
          </div>
          <details class="room-suggestion-fingerprint"><summary>查看建议依据快照</summary><p class="source-suggestion-fingerprint">
            依据快照指纹 {{ result.captionSuggestion.fingerprint }}：输入、补证或引用一变，这条建议即失效并转入历史。
          </p></details>
          <GlassButtonIsland
            class="read-image-button"
            material="tinted"
            data-testid="adopt-suggestion"
            label="采用这条建议（写入配文输入框）"
            size="lg"
            @click="adoptSuggestion"
          /><p class="room-adopt-explainer">仅更新配文，旧结果转入历史；须再次主动运行，才有新结论。</p>
        </div>

        <div
          v-if="result.omittedClaims.length || result.captionCoverageNote"
          class="source-section source-omitted"
          data-testid="omitted-claims"
        >
          <div class="section-heading">
            <div>
              <p class="eyebrow">边界</p>
              <h2>本次没有核验的内容</h2>
            </div>
          </div>
          <p class="source-section-note">
            单次最多核验三条主张。没有展开的内容在这里逐条保留原文，避免缩小范围前被默认成「已经查过」。
          </p>
          <ul class="source-omitted-list">
            <li v-for="omitted in result.omittedClaims" :key="omitted.claimText">
              <strong>「{{ omitted.claimText }}」</strong>
              <span class="source-omitted-source">
                {{ omitted.source === "caption" ? "配文未展开" : "图上说明／其他声明" }}
              </span>
              ：{{ omitted.reason }}
            </li>
          </ul>
          <p v-if="result.captionCoverageNote" class="source-omitted-note">{{ result.captionCoverageNote }}</p>
          <p v-if="result.captionCoverage !== null" class="source-section-note">
            已展开主张覆盖配文约 {{ Math.round((result.captionCoverage ?? 0) * 100) }}%。
          </p>
        </div>



        <details id="source-process" class="source-section source-tool-details">
          <summary class="source-tool-summary">
            <span class="trace-summary-line">
              <span class="trace-summary-title">查看工具轨迹与调用预算</span>
              <span class="trace-summary-counts" data-testid="trace-summary">
                <span class="trace-count is-ok" :class="{ 'is-zero': !traceCounts.ok }">已执行 {{ traceCounts.ok }}</span>
                <span class="trace-count is-rejected" :class="{ 'is-zero': !traceCounts.rejected }">未执行 {{ traceCounts.rejected }}</span>
                <span class="trace-count is-failed" :class="{ 'is-zero': !traceCounts.failed }">失败 {{ traceCounts.failed }}</span>
              </span>
            </span>
            <span class="trace-summary-cats" data-testid="trace-categories">类别概览：{{ traceCategoryText }}</span>
            <span v-if="traceNeedsAttention" class="trace-summary-alert" data-testid="trace-summary-alert">
              有 {{ traceCounts.rejected + traceCounts.failed }} 次调用没有执行成功，展开可看具体原因。
            </span>
          </summary>
          <p class="source-section-note">
            每轮最多 3 次工具调用，单次调查共 6 次；检索、比较与追问计入预算，汇总不计入。
          </p>
          <p v-if="!result.trace.length" class="source-trace-empty" data-testid="trace-empty">
            本次调查在停止前没有可展示的工具事件：没有工具调用被执行，也没有调用被拒绝。下面的停止原因记录了它为什么停下。
          </p>
          <ol v-else class="source-trace" data-testid="tool-trace">
            <li
              v-for="(event, index) in result.trace"
              :key="`${event.round}-${event.order}-${index}`"
              :class="`trace-${event.status}`"
              :data-trace-status="event.status"
              :data-trace-category="toolCategoryLabel(event.tool)"
            >
              <div class="trace-head">
                <span class="trace-round">第 {{ event.round }} 轮 · {{ event.order }}</span>
                <span class="trace-category" data-testid="trace-category">{{ toolCategoryLabel(event.tool) }}</span>
                <span class="trace-tool">{{ toolLabel(event.tool) }}</span>
                <span class="trace-status" data-testid="trace-status">{{ traceStatusLabel(event.status) }}</span>
                <span class="trace-duration">{{ formatDuration(event.durationMs) }}</span>
              </div>
              <p class="trace-detail">{{ event.detail }}</p>
              <p class="trace-io">输入：{{ event.inputSummary }}</p>
              <p v-if="event.status === 'ok'" class="trace-io">结果：{{ event.resultSummary }}</p>
              <div v-else class="trace-reason" :class="`is-${event.status}`" data-testid="trace-reason">
                <span class="trace-reason-label">{{ event.status === "rejected" ? "未执行原因" : "失败原因" }}</span>
                <p class="trace-reason-text" data-testid="trace-skip-reason" :title="traceReason(event)">{{ traceReason(event) }}</p>
              </div>
            </li>
          </ol>
        </details>

        <div v-if="result.unresolvedItems.length || result.noApplicableSourceReason" class="source-section">
          <div class="section-heading">
            <div>
              <p class="eyebrow">边界</p>
              <h2>未解决项</h2>
            </div>
          </div>
          <ul class="source-unresolved-list" data-testid="unresolved-items">
            <li v-for="item in result.unresolvedItems" :key="item">{{ item }}</li>
          </ul>
          <p v-if="result.noApplicableSourceReason" class="source-section-note">
            没有适用来源的原因：{{ result.noApplicableSourceReason }}
          </p>
        </div>

        <div class="source-section source-live-plain" aria-labelledby="source-live-plain-title" data-testid="plain-script">
          <div class="section-heading">
            <div>
              <p class="eyebrow">听懂这一条</p>
              <h2 id="source-live-plain-title">白话稿</h2>
            </div>
          </div>
          <p class="source-section-note">
            把上面的结论改写成一句一句的日常说法；只引用这次真正采用的来源，不补充任何数字。
          </p>
          <p class="source-live-plain-text">{{ plainScript }}</p>
          <SpeechReadoutButton :script="plainScript" />
        </div>
      </section>

      </div>

      <section v-if="history.length" id="source-history" tabindex="-1" class="source-history" aria-label="历史结论" data-testid="history-section">
        <div class="section-heading">
          <div>
            <p class="eyebrow">历史</p>
            <h2>历史结论（仅作历史展示）</h2>
          </div>
        </div>
        <p class="source-section-note">
          下列结论与修改建议依赖的输入已改动或已被补证接续，只作历史查看，不代表当前结果；旧建议已随之撤回。
        </p>
        <details
          v-for="(entry, index) in history"
          :key="`${entry.result.investigationId ?? 'entry'}-${index}`"
          class="source-history-entry"
          :data-testid="`history-entry-${index}`"
        >
          <summary>
            <span class="source-history-badge">历史</span>
            <span v-if="entry.adopted" class="source-history-badge is-adopted" data-testid="history-adopted">已采用建议</span>
            <span class="source-history-reason">{{ entry.reason }}</span>
            <span class="source-history-meta">模型：{{ entry.result.model }} · 停止原因：{{ entry.result.stopReason }}</span>
          </summary>
          <ul class="source-history-claims">
            <li v-for="(conclusion, conclusionIndex) in entry.result.conclusions" :key="conclusionIndex">
              「{{ conclusion.claimText }}」——{{ CLAIM_STATUS_LABELS[conclusion.status] }}
              <span
                v-if="changeBefore(entry.result.conclusionChanges, conclusion.claimText)"
                class="source-history-change"
              >
                （补证前：{{ CLAIM_STATUS_LABELS[changeBefore(entry.result.conclusionChanges, conclusion.claimText)!] }}）
              </span>
            </li>
          </ul>
          <p v-if="entry.result.supplement" class="source-history-supplement">
            补证：{{ entry.result.supplement.answer }}（用户提供）——{{ entry.result.supplement.note }}
          </p>
          <p v-if="entry.result.captionSuggestion" class="source-history-suggestion" data-testid="history-suggestion">
            历史建议配文：{{ entry.result.captionSuggestion.suggestedCaption }}
            <span class="source-history-suggestion-note">（依据快照 {{ entry.result.captionSuggestion.fingerprint }}，不代表当前结果）</span>
          </p>
        </details>
      </section>

      <details v-if="recentAudits.length" id="recent-audits" class="recent-audits" data-testid="recent-audits-panel">
        <summary class="recent-audits-summary">
          <span class="recent-audits-title">本机核验夹（{{ recentAudits.length }} 条）</span>
          <span class="recent-audits-note">仅存当前浏览器纯文本摘要，不保存图片与 API 密钥，刷新不丢失</span>
        </summary>
        <div class="recent-audits-body">
          <ul class="recent-audits-list">
            <li v-for="item in recentAudits" :key="item.fingerprint" class="recent-audit-item" :data-testid="`recent-audit-${item.fingerprint}`">
              <div class="recent-audit-head">
                <strong>{{ item.caption || "未命名配文" }}</strong>
                <span class="recent-audit-meta">{{ item.savedAt }} · 指纹 {{ item.fingerprint.slice(0, 8) }}</span>
              </div>
              <p class="recent-audit-finding">{{ item.primaryFinding }}</p>
              <div class="recent-audit-actions">
                <GlassButtonIsland class="recent-audit-btn" :data-testid="`recent-verify-${item.fingerprint}`" label="送入指纹验真器" size="lg" @click="sendRecentToVerifier(item)" />
                <GlassButtonIsland class="recent-audit-btn" label="复制摘要" size="lg" @click="copyRecentSummary(item)" />
                <GlassButtonIsland v-if="item.replayId" class="recent-audit-btn" label="打开对应回放" size="lg" @click="loadReplay(item.replayId)" />
                <GlassButtonIsland class="recent-audit-btn is-danger" material="tinted" label="删除" size="lg" @click="deleteRecentRecord(item.fingerprint)" />
              </div>
            </li>
          </ul>
          <div class="recent-audits-footer">
            <GlassButtonIsland class="recent-audit-btn is-danger" material="tinted" data-testid="clear-recent-audits" label="清空本机核验夹" size="lg" @click="clearAllRecentRecords" />
          </div>
        </div>
      </details>

      <details id="trust-lab" class="trust-lab" data-testid="trust-lab-panel" @toggle="onTrustLabToggle">
        <summary class="trust-lab-summary">
          <span class="trust-lab-title">安全防线与验真实验室</span>
          <span class="trust-lab-note">现场攻一次、验一次；0 次模型调用</span>
        </summary>
        <p class="trust-lab-intro">
          五件可以当场动手验证的事：现场攻防提示词注入护栏、用指纹校验转发摘要防篡改、
          免密钥检索 37 份统计局公报并对比混合检索差异、直连试跑 5 个标准 MCP 2.0 工具报文、
          以及查看 30 题离线三臂消融与入库防幻觉门禁实测看板。全部 0 次模型调用。
        </p>
        <div class="trust-lab-tabs" role="tablist" aria-label="实验室分页">
          <GlassButtonIsland
            role="tab"
            class="trust-lab-tab"
            :class="{ 'is-active': trustLabTab === 'injection' }"
            :aria-selected="trustLabTab === 'injection'"
            data-testid="trust-lab-tab-injection"
            label="提示词注入攻防沙盒"
            size="lg"
            @click="selectTrustLabTab('injection')"
          />
          <GlassButtonIsland
            role="tab"
            class="trust-lab-tab"
            :class="{ 'is-active': trustLabTab === 'verify' }"
            :aria-selected="trustLabTab === 'verify'"
            data-testid="trust-lab-tab-verify"
            label="摘要指纹验真器"
            size="lg"
            @click="selectTrustLabTab('verify')"
          />
          <GlassButtonIsland
            role="tab"
            class="trust-lab-tab"
            :class="{ 'is-active': trustLabTab === 'corpus' }"
            :aria-selected="trustLabTab === 'corpus'"
            data-testid="trust-lab-tab-corpus"
            label="37 份统计局语料检索"
            size="lg"
            @click="selectTrustLabTab('corpus')"
          />
          <GlassButtonIsland
            role="tab"
            class="trust-lab-tab"
            :class="{ 'is-active': trustLabTab === 'mcp' }"
            :aria-selected="trustLabTab === 'mcp'"
            data-testid="trust-lab-tab-mcp"
            label="MCP 2.0 协议试跑台"
            size="lg"
            @click="selectTrustLabTab('mcp')"
          />
          <GlassButtonIsland
            role="tab"
            class="trust-lab-tab"
            :class="{ 'is-active': trustLabTab === 'benchmarks' }"
            :aria-selected="trustLabTab === 'benchmarks'"
            data-testid="trust-lab-tab-benchmarks"
            label="评测与护栏可信度看板"
            size="lg"
            @click="selectTrustLabTab('benchmarks')"
          />
        </div>
        <div v-show="trustLabTab === 'injection'" class="trust-lab-pane" role="tabpanel" aria-label="提示词注入攻防沙盒">
          <PromptInjectionSandbox v-if="trustLabOpen && visitedTrustTabs.injection" />
        </div>
        <div v-show="trustLabTab === 'verify'" class="trust-lab-pane" role="tabpanel" aria-label="摘要指纹验真器">
          <ShareCardVerifier v-if="trustLabOpen && visitedTrustTabs.verify" :current-summary="shareSummary" :prefill-summary="verifierPrefill" />
        </div>
        <div v-show="trustLabTab === 'corpus'" class="trust-lab-pane" role="tabpanel" aria-label="37 份统计局语料检索">
          <CorpusExplorerPanel v-if="trustLabOpen && visitedTrustTabs.corpus" @use-draft="applyCorpusDraft" />
        </div>
        <div v-show="trustLabTab === 'mcp'" class="trust-lab-pane" role="tabpanel" aria-label="MCP 2.0 协议试跑台">
          <McpPlaygroundPanel v-if="trustLabOpen && visitedTrustTabs.mcp" />
        </div>
        <div v-show="trustLabTab === 'benchmarks'" class="trust-lab-pane" role="tabpanel" aria-label="评测与护栏可信度看板">
          <TrustBenchmarkPanel v-if="trustLabOpen && visitedTrustTabs.benchmarks" />
        </div>
      </details>

      <section id="source-library" class="source-library" aria-label="固定资料库">
        <div class="section-heading">
          <div>
            <p class="eyebrow">可复查</p>
            <h2>固定资料库（{{ library.length }} 条{{ libraryMode === "extended" ? " · 扩展模式" : " · 冻结基线" }}）</h2>
          </div>
          <GlassButtonIsland
            class="ghost-button"
            :aria-expanded="libraryOpen"
            :disabled="!library.length"
            :label="libraryOpen ? '收起资料库' : '展开资料库'"
            size="lg"
            @click="libraryOpen = !libraryOpen"
          />
        </div>
        <p v-if="library.length && libraryMode === 'baseline'" class="source-section-note" data-testid="library-mode-note">
          当前核验默认启用 {{ library.length }} 份冻结基线库（用于稳定复现核心评测）；扩展官方库共收录 {{ extendedLibraryCount }} 份国家统计局公报，可在上方实验室免 Key 检索，或在服务端启用扩展模式。
          <GlassButtonIsland class="room-inline-button" :label="`打开 ${extendedLibraryCount} 份语料检索台 ↑`" size="lg" @click="openCorpusExplorer" />
        </p>
        <p v-if="!library.length" class="source-section-note" role="status">{{ sampleLoading ? "正在载入资料库范围…" : "资料库清单暂不可用，核验时仍须有适用来源才能给出结论。" }}</p>
        <ul v-if="libraryOpen && library.length" class="source-library-list">
          <li v-for="entry in library" :key="entry.id">
            <a :href="entry.url" target="_blank" rel="noreferrer noopener">{{ entry.title }}</a>
            <span class="source-library-meta">
              {{ entry.publisher }} · {{ entry.publishedAt }} ·
              {{ entry.kind === "data-release" ? "数据发布" : "术语解释" }} · {{ entry.basis.metric }}
              <template v-if="entry.basis.period"> · 适用 {{ entry.basis.period }}</template>
              <template v-else-if="entry.kind === 'data-release'"> · 逐月 {{ entry.measureCount }} 行</template>
              <template v-if="entry.distractor"> · 干扰项</template>
            </span>
            <span v-if="entry.revision" class="source-library-revision" data-testid="library-revision">
              本发布修订了《{{ libraryTitle(entry.revision.supersedes) }}》（{{ entry.revision.revisedAt }}）：{{ entry.revision.statement }}
            </span>
            <span class="source-library-fingerprint">指纹 {{ entry.fingerprint }}</span>
          </li>
        </ul>
      </section>
      <footer class="room-footer"><span>图证 · 每一项判断，都留下依据。</span><RouterLink to="/audit">仅核对截图：图内检查 ↗</RouterLink></footer>
      <OriginalImageViewer v-if="imageViewerMounted" v-model:open="imageViewerOpen" :src="previewUrl" :name="selectedFileName" />
      <SourceShareDialog v-if="shareMounted" v-model:open="shareOpen" :summary="shareSummary" :result="result" :caption="caption" />
    </main>
  </div>
</template>

<style scoped>
/* 多场景真实历史归档切换器、语音输入、本机核验夹与底部实验室：光学审片台令牌。 */
.source-replay-shelf { margin: 0 0 12px; border: 1px solid var(--sk-line); border-radius: var(--sk-r-card); background: var(--sk-bg); box-shadow: var(--sk-shadow-sm); }
.source-replay-shelf-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; min-height: var(--sk-touch); padding: 11px 16px; list-style: none; color: var(--sk-text-primary); font-size: 14px; font-weight: 600; line-height: 20px; cursor: pointer; }
.source-replay-shelf-summary::-webkit-details-marker { display: none; }
.source-replay-shelf-summary::after { content: "›"; margin-left: auto; color: var(--sk-text-secondary); font-size: 18px; font-weight: 400; line-height: 1; transition: transform var(--sk-dur-color) var(--sk-ease); }
.source-replay-shelf[open] > .source-replay-shelf-summary::after { transform: rotate(90deg); }
.source-replay-shelf-summary:hover { background: var(--sk-fill-2); border-radius: var(--sk-r-card); }
.source-replay-shelf-note { color: var(--sk-text-secondary); font-size: 12px; font-weight: 400; line-height: 18px; }
.source-replay-shelf .source-replay-switcher-grid { padding: 0 16px 16px; }
.source-replay-switcher { margin: 14px 0 10px; padding-top: 12px; border-top: 1px solid var(--sk-line-soft); }
.source-replay-switcher-label { margin: 0 0 10px; color: var(--sk-text-primary); font-size: 13px; font-weight: 600; line-height: 20px; }
.source-replay-switcher-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.source-replay-pill { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; width: 100%; min-height: 48px; padding: 11px 14px; border: 1px solid var(--sk-line); border-radius: var(--sk-r-block); background: var(--sk-fill-2); color: var(--sk-text-primary); text-align: left; font: inherit; cursor: pointer; transition: var(--sk-t-color); }
.source-replay-pill:hover { border-color: var(--sk-line-strong); background: var(--sk-bg); }
.source-replay-pill:focus-visible { outline: 2px solid var(--sk-focus); outline-offset: 2px; }
.source-replay-pill.is-active { border-color: var(--sk-accent-border); background: var(--sk-accent-soft); }
.source-replay-pill strong { font-size: 14px; font-weight: 600; line-height: 20px; }
.source-replay-pill span { color: var(--sk-text-secondary); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.source-voice-button { font-size: 13px; min-height: var(--sk-touch); padding: 8px 14px; }
.source-voice-button.is-listening { border-color: var(--sk-red-border); background: var(--sk-red-fill); color: var(--sk-red); }
.source-voice-notice { margin: 0 0 12px; padding: 10px 14px; border: 1px solid var(--sk-accent-border); border-radius: var(--sk-r-block); background: var(--sk-accent-soft); color: var(--sk-text-primary); font-size: 14px; line-height: 20px; }
.recent-audit-feedback { flex: 1 1 100%; color: var(--sk-verified); font-size: 14px; line-height: 20px; }
.recent-audits { margin: 22px 0 0; border: 1px solid var(--sk-line); border-radius: var(--sk-r-card); background: var(--sk-bg); box-shadow: var(--sk-shadow-sm); }
.recent-audits-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; min-height: 48px; padding: 12px 18px; list-style: none; cursor: pointer; }
.recent-audits-summary::-webkit-details-marker { display: none; }
.recent-audits-summary::after { content: "›"; margin-left: auto; color: var(--sk-text-secondary); font-size: 18px; font-weight: 400; line-height: 1; transition: transform var(--sk-dur-color) var(--sk-ease); }
.recent-audits[open] > .recent-audits-summary::after { transform: rotate(90deg); }
.recent-audits-summary:hover { background: var(--sk-fill-2); border-radius: var(--sk-r-card); }
.recent-audits-title { color: var(--sk-text-primary); font-size: 15px; font-weight: 600; line-height: 22px; }
.recent-audits-note { color: var(--sk-text-secondary); font-size: 12px; line-height: 18px; }
.recent-audits-body { padding: 0 18px 18px; }
.recent-audits-list { display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 0; list-style: none; }
.recent-audit-item { padding: 14px 16px; border: 1px solid var(--sk-line); border-radius: var(--sk-r-block); background: var(--sk-fill-2); }
.recent-audit-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 12px; align-items: baseline; }
.recent-audit-head strong { color: var(--sk-text-primary); font-size: 14px; font-weight: 600; line-height: 20px; overflow-wrap: anywhere; }
.recent-audit-meta { color: var(--sk-text-secondary); font-size: 12px; line-height: 18px; font-family: var(--sk-font-mono); font-variant-numeric: tabular-nums; }
.recent-audit-finding { margin: 6px 0 10px; color: var(--sk-text-primary); font-size: 14px; line-height: 20px; overflow-wrap: anywhere; }
.recent-audit-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.recent-audit-btn { min-height: var(--sk-touch); padding: 8px 14px; border: 1px solid var(--sk-line-strong); border-radius: var(--sk-r-pill); background: var(--sk-bg); color: var(--sk-text-primary); font-family: var(--sk-font-text); font-size: 13px; font-weight: 600; line-height: 18px; cursor: pointer; transition: var(--sk-t-color); }
.recent-audit-btn:hover { background: var(--sk-fill-2); border-color: var(--sk-text-secondary); }
.recent-audit-btn.is-danger { color: var(--sk-red); border-color: var(--sk-red-border); background: var(--sk-red-fill); }
.recent-audit-btn.is-danger:hover { opacity: 0.88; }
.recent-audits-footer { margin-top: 12px; }
.trust-lab { margin: 28px 0 0; border: 1px solid var(--sk-line); border-radius: var(--sk-r-card); background: var(--sk-bg); box-shadow: var(--sk-shadow-sm); }
.trust-lab-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; min-height: 48px; padding: 13px 18px; list-style: none; cursor: pointer; }
.trust-lab-summary::-webkit-details-marker { display: none; }
.trust-lab-summary::after { content: "›"; margin-left: auto; color: var(--sk-text-secondary); font-size: 18px; font-weight: 400; line-height: 1; transition: transform var(--sk-dur-color) var(--sk-ease); }
.trust-lab[open] > .trust-lab-summary::after { transform: rotate(90deg); }
.trust-lab-summary:hover { background: var(--sk-fill-2); border-radius: var(--sk-r-card); }
.trust-lab-title { color: var(--sk-text-primary); font-size: 15px; font-weight: 600; line-height: 22px; }
.trust-lab-note { color: var(--sk-text-secondary); font-size: 12px; line-height: 18px; }
.trust-lab-intro { margin: 0; padding: 0 18px; color: var(--sk-text-secondary); font-size: 14px; line-height: 20px; }
.trust-lab-tabs { display: flex; flex-wrap: wrap; gap: 8px; padding: 14px 18px 0; }
.trust-lab-tab { min-height: var(--sk-touch); padding: 9px 14px; border: 1px solid var(--sk-line); border-radius: var(--sk-r-pill); background: var(--sk-fill-2); color: var(--sk-text-secondary); font-family: var(--sk-font-text); font-size: 13.5px; font-weight: 600; line-height: 18px; cursor: pointer; transition: var(--sk-t-color); }
.trust-lab-tab:hover { border-color: var(--sk-line-strong); color: var(--sk-text-primary); background: var(--sk-bg); }
.trust-lab-tab.is-active { border-color: var(--sk-button-solid); background: var(--sk-button-solid); color: var(--sk-on-accent); }
.trust-lab-pane { padding: 16px 18px 20px; }
/* ── 玻璃控件：host 由 kit 拥有，这里只交代取色底色与可读文字色。
   不写渐变、不设圆角与高度；选中态用内描边环（玻璃画上后 host 底色会被清空，
   换底色做不出状态，环与文字色才是稳的）。── */
.trust-lab-tab { background: var(--sk-bg); color: var(--sk-text-primary); }
.trust-lab-tab:hover { background: var(--sk-bg); color: var(--sk-text-primary); }
.trust-lab-tab.is-active { color: var(--sk-text-primary); box-shadow: inset 0 0 0 2px var(--sk-button-solid); }
.recent-audit-btn.is-danger { color: var(--sk-red); }
.recent-audit-btn.is-danger:hover { color: var(--sk-red); }

/* 配文/补充回答的 textarea：原生控件保语义，玻璃只做底板。 */
:deep(.glass-textarea) { display: block; width: 100%; border-radius: var(--sk-r-field); background: var(--sk-control-bg); }
:deep(.glass-textarea textarea) { background: transparent; border-color: transparent; box-shadow: none; border-radius: var(--sk-r-field); }
:deep(.glass-textarea textarea:focus-visible) { outline: none; }
:deep(.glass-textarea:has(textarea:focus-visible)) { outline: 2px solid var(--sk-focus); outline-offset: 2px; }

/* 两行内容的回放胶囊：内容两行不能进玻璃按钮的 label（单行 nowrap 会横向溢出），
   所以原生按钮留着、玻璃做底板，按钮自己透明。 */
:deep(.glass-pill) { display: block; width: 100%; border-radius: var(--sk-r-block); background: var(--sk-fill-2); }
.source-replay-pill { background: transparent; border-color: transparent; }
.source-replay-pill:hover { background: transparent; border-color: transparent; }
.source-replay-pill:focus-visible { outline: none; }
.source-replay-pill.is-active { box-shadow: inset 0 0 0 2px var(--sk-accent-border); }

@media (max-width: 760px) {
  .source-replay-switcher-grid { grid-template-columns: minmax(0, 1fr); }
  .source-replay-shelf-summary { padding: 11px 14px; }
  .source-replay-shelf .source-replay-switcher-grid { padding: 0 14px 14px; }
  .trust-lab { margin-top: 22px; }
  .trust-lab-summary { padding: 12px 14px; }
  .trust-lab-intro { padding: 0 14px; }
  .trust-lab-tabs { padding: 12px 14px 0; }
  .trust-lab-tab { width: 100%; }
  .trust-lab-pane { padding: 14px 14px 18px; }
}
</style>
