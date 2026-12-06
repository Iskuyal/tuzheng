<script setup lang="ts">
/**
 * 像素级柱高标尺（面板）：把「柱高看起来更悬殊」从靠眼估变成可量、可复现的判定。
 *
 * 三条本地测量路径，都不联网、不调模型：
 * 1. canvas 路：把图片（有框选时优先用框选区域）画进离屏 canvas，读 RGBA 像素，交给 measureBars 量柱高；
 * 2. SVG 路：canvas 拿不到像素（跨域、SVG 未带尺寸、浏览器不支持）时，fetch 源文本交给 measureBarsFromSvg；
 * 3. 手动校准路：复杂截图自动分离失败或只量到一根柱时，用户标出基线与两根柱顶，按 buildManualBars 换算柱高并复用 compareBars。
 */
import { computed, ref, watch } from "vue";
import {
  buildManualBars,
  compareBars,
  measureBars,
  measureBarsFromSvg,
  type BarComparison,
  type BarMeasurement,
} from "../pixel-measure.js";

const props = defineProps<{
  imageUrl: string;
  cropImageUrl?: string;
  caption?: string;
  olderValue?: number | null;
  newerValue?: number | null;
}>();

const emit = defineEmits<{
  measure: [{ bars: BarMeasurement[]; comparison: BarComparison | null; source: "canvas" | "svg" | "manual" | "none" }];
  apply: [string];
}>();

const MAX_CANVAS_EDGE = 1600;
const FAILURE_TEXT = "这张图暂时量不出来，可以手动框选或用文字说明";
const SINGLE_BAR_NOTE = "只量到一根可用柱（另一根可能被画成贴基线或被裁掉），量不出两根之间的比值";

type RulerStatus = "idle" | "busy" | "done" | "failed";
type ManualTarget = "baseline" | "bar1" | "bar2";

const status = ref<RulerStatus>("idle");
const bars = ref<BarMeasurement[]>([]);
const comparison = ref<BarComparison | null>(null);
const measuredBy = ref<"canvas" | "svg" | "manual" | "none">("none");
const frame = ref({ width: 0, height: 0 });
const applied = ref("");
const useCrop = ref(true);

const manualOpen = ref(false);
const manualTarget = ref<ManualTarget>("baseline");
const baselinePct = ref(82);
const bar1TopPct = ref(56);
const bar2TopPct = ref(28);
const manualFrame = ref({ width: 600, height: 400 });

const hasCrop = computed(() => Boolean(props.cropImageUrl));
const usingCrop = computed(() => Boolean(props.cropImageUrl && useCrop.value));
const activeImageUrl = computed(() => (usingCrop.value ? (props.cropImageUrl as string) : props.imageUrl));

const busy = computed(() => status.value === "busy");
const singleBar = computed(() => status.value === "done" && bars.value.length < 2);

const VERDICT_LABEL: Record<BarComparison["verdict"], string> = {
  faithful: "柱高与数值对得上",
  exaggerated: "柱高放大了差距",
  understated: "柱高缩小了差距",
  undecidable: "量不出可判的比值",
};

const verdictLabel = computed(() => (comparison.value ? VERDICT_LABEL[comparison.value.verdict] : ""));
const verdictSentence = computed(() => comparison.value?.note ?? "");
const sourceLabel = computed(() => (
  measuredBy.value === "svg"
    ? "（按 SVG 源文本量的）"
    : measuredBy.value === "canvas"
      ? usingCrop.value
        ? "（按框选区域像素量的）"
        : "（按图片像素量的）"
      : measuredBy.value === "manual"
        ? "（按手动标线换算的）"
        : ""
));

/** 图上两条高度参考线：用百分比定位，图缩放时仍对齐柱顶。 */
const overlayLines = computed(() =>
  bars.value.map((bar) => ({
    index: bar.index,
    topPct: frame.value.height > 0 ? (bar.top / frame.value.height) * 100 : 0,
    bottomPct: frame.value.height > 0 ? (bar.bottom / frame.value.height) * 100 : 0,
  })),
);

const numbers = computed(() => {
  const current = comparison.value;
  if (!current) return [];
  const rows: Array<{ key: string; label: string; text: string }> = [];
  if (Number.isFinite(current.pixelRatio)) rows.push({ key: "pixel", label: "图上柱高比", text: current.pixelRatio.toFixed(2) });
  if (Number.isFinite(current.claimedRatio)) rows.push({ key: "claimed", label: "数值比例", text: current.claimedRatio.toFixed(2) });
  if (Number.isFinite(current.factor)) rows.push({ key: "factor", label: "视觉放大倍数", text: current.factor.toFixed(2) });
  return rows;
});

function reset(): void {
  status.value = "idle";
  bars.value = [];
  comparison.value = null;
  measuredBy.value = "none";
  frame.value = { width: 0, height: 0 };
  applied.value = "";
}

watch(() => props.cropImageUrl, (next) => {
  if (next) useCrop.value = true;
});

watch(activeImageUrl, () => {
  reset();
  manualOpen.value = false;
});

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image-load-failed"));
    image.src = url;
  });
}

/** canvas 路：结果按原图尺寸换算回真实像素，避免缩图后柱高被算小。 */
async function measureFromCanvas(url: string): Promise<{ bars: BarMeasurement[]; frame: { width: number; height: number } }> {
  if (typeof document === "undefined") return { bars: [], frame: { width: 0, height: 0 } };
  const image = await loadImage(url);
  const naturalWidth = image.naturalWidth || image.width;
  const naturalHeight = image.naturalHeight || image.height;
  if (!naturalWidth || !naturalHeight) return { bars: [], frame: { width: 0, height: 0 } };
  const scale = Math.min(1, MAX_CANVAS_EDGE / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return { bars: [], frame: { width: 0, height: 0 } };
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height);
  const measured = measureBars({ data: pixels.data, width, height });
  const ratio = naturalWidth / width;
  const scaled = measured.map((bar) => ({
    index: bar.index,
    x: Math.round(bar.x * ratio),
    width: Math.round(bar.width * ratio),
    top: Math.round(bar.top * ratio),
    bottom: Math.round(bar.bottom * ratio),
    height: Math.round(bar.height * ratio),
  }));
  return { bars: scaled, frame: { width: naturalWidth, height: naturalHeight } };
}

/** SVG 路：只解析源文本，不渲染，也不依赖 canvas。 */
async function measureFromSvg(url: string): Promise<{ bars: BarMeasurement[]; frame: { width: number; height: number } }> {
  const response = await fetch(url);
  if (!response.ok) return { bars: [], frame: { width: 0, height: 0 } };
  const text = await response.text();
  if (!/<rect\b/i.test(text)) return { bars: [], frame: { width: 0, height: 0 } };
  const match = /viewBox\s*=\s*"([^"]*)"/.exec(text);
  const parts = match ? match[1].trim().split(/[\s,]+/).map((part) => Number.parseFloat(part)) : [];
  const box = parts.length === 4 && parts.every((part) => Number.isFinite(part)) ? { width: parts[2], height: parts[3] } : { width: 0, height: 0 };
  return { bars: measureBarsFromSvg(text), frame: box };
}

function decideComparison(measured: BarMeasurement[]): BarComparison | null {
  const olderValue = props.olderValue;
  const newerValue = props.newerValue;
  if (measured.length < 2) {
    return { pixelRatio: Number.NaN, claimedRatio: Number.NaN, verdict: "undecidable", factor: Number.NaN, note: SINGLE_BAR_NOTE };
  }
  const first = measured[0];
  const second = measured[1];
  if (typeof olderValue !== "number" || typeof newerValue !== "number") {
    return {
      pixelRatio: second.height / first.height,
      claimedRatio: Number.NaN,
      verdict: "undecidable",
      factor: Number.NaN,
      note: "没有可对照的两个数值，这里只报柱高，不判倍数",
    };
  }
  return compareBars(first, second, olderValue, newerValue);
}

async function run(): Promise<void> {
  const targetUrl = activeImageUrl.value;
  if (!targetUrl) {
    status.value = "failed";
    return;
  }
  status.value = "busy";
  applied.value = "";
  let canvasResult: { bars: BarMeasurement[]; frame: { width: number; height: number } } = { bars: [], frame: { width: 0, height: 0 } };
  let svgResult: { bars: BarMeasurement[]; frame: { width: number; height: number } } = { bars: [], frame: { width: 0, height: 0 } };
  try {
    canvasResult = await measureFromCanvas(targetUrl);
  } catch {
    canvasResult = { bars: [], frame: { width: 0, height: 0 } };
  }
  if (canvasResult.bars.length < 2 && !usingCrop.value) {
    try {
      svgResult = await measureFromSvg(targetUrl);
    } catch {
      svgResult = { bars: [], frame: { width: 0, height: 0 } };
    }
  }
  // 根数相同时优先用 SVG 源文本：它是矢量坐标，比把图光栅化再量像素更准（canvas 那条路在 PNG 截图时才不得不走）。
  const useSvg = svgResult.bars.length > 0 && svgResult.bars.length >= canvasResult.bars.length;
  const chosen = useSvg ? svgResult.bars : canvasResult.bars;
  const chosenFrame = useSvg ? svgResult.frame : canvasResult.frame;
  const source: "canvas" | "svg" | "none" = chosen.length === 0 ? "none" : useSvg ? "svg" : "canvas";
  bars.value = chosen;
  frame.value = chosenFrame;
  if (chosenFrame.width > 0 && chosenFrame.height > 0) {
    manualFrame.value = { ...chosenFrame };
  }
  measuredBy.value = source;
  comparison.value = chosen.length === 0 ? null : decideComparison(chosen);
  status.value = chosen.length === 0 ? "failed" : "done";
  emit("measure", { bars: bars.value, comparison: comparison.value, source });
}

function onManualImageLoad(event: Event): void {
  const image = event.target as HTMLImageElement | null;
  if (!image) return;
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (width > 0 && height > 0) {
    manualFrame.value = { width, height };
  }
}

function onManualStageClick(event: MouseEvent): void {
  const stage = event.currentTarget as HTMLElement | null;
  if (!stage) return;
  const rect = stage.getBoundingClientRect();
  if (rect.height <= 0) return;
  const pct = Math.max(0, Math.min(100, Math.round(((event.clientY - rect.top) / rect.height) * 100)));
  if (manualTarget.value === "baseline") {
    baselinePct.value = pct;
    manualTarget.value = "bar1";
  } else if (manualTarget.value === "bar1") {
    bar1TopPct.value = pct;
    manualTarget.value = "bar2";
  } else {
    bar2TopPct.value = pct;
  }
}

function applyManualCalibration(): void {
  const measured = buildManualBars({
    frameWidth: manualFrame.value.width,
    frameHeight: manualFrame.value.height,
    baselinePct: baselinePct.value,
    bar1TopPct: bar1TopPct.value,
    bar2TopPct: bar2TopPct.value,
  });
  bars.value = measured;
  frame.value = { ...manualFrame.value };
  measuredBy.value = "manual";
  applied.value = "";
  comparison.value = decideComparison(measured);
  status.value = "done";
  emit("measure", { bars: bars.value, comparison: comparison.value, source: "manual" });
}

function applyConclusion(): void {
  const sentence = verdictSentence.value;
  if (!sentence) return;
  applied.value = sentence;
  emit("apply", sentence);
}
</script>

<template>
  <section class="pixel-ruler" aria-labelledby="pixel-ruler-title" data-testid="pixel-ruler">
    <div class="pixel-ruler-head">
      <div class="pixel-ruler-heading">
        <p class="pixel-ruler-kicker">本地像素测量 · 0 次模型调用</p>
        <h2 id="pixel-ruler-title" class="pixel-ruler-title">量一量柱高</h2>
        <p class="pixel-ruler-lead">
          读一遍图上的真实像素高度，和你填的两个数值比，算出视觉放大倍数。纵轴被截断时，柱高的差距会比数值大，这里直接给你倍数。
        </p>
      </div>
      <div class="pixel-ruler-head-actions">
        <button
          type="button"
          class="pixel-ruler-start"
          data-testid="pixel-ruler-start"
          :disabled="busy || !activeImageUrl"
          @click="run"
        >
          {{ busy ? "正在量…" : status === "done" ? "再量一次" : "量一量柱高" }}
        </button>
        <button
          type="button"
          class="pixel-ruler-manual-toggle"
          data-testid="pixel-ruler-manual-toggle"
          :aria-expanded="manualOpen"
          :disabled="!activeImageUrl"
          @click="manualOpen = !manualOpen"
        >
          {{ manualOpen ? "收起手动标线" : "手动标基线与柱顶" }}
        </button>
      </div>
    </div>

    <div v-if="hasCrop" class="pixel-ruler-crop-bar" data-testid="pixel-ruler-crop-bar">
      <span>{{ usingCrop ? "基于你框选的证据区域测量（排除外围水印与标题干扰）" : "当前测量整张原图" }}</span>
      <button type="button" class="pixel-ruler-crop-switch" @click="useCrop = !useCrop">
        {{ usingCrop ? "改测整张原图" : "改测框选区域" }}
      </button>
    </div>

    <p v-if="caption" class="pixel-ruler-caption">{{ caption }}</p>

    <p v-if="status === 'failed'" class="pixel-ruler-fallback" role="alert" data-testid="pixel-ruler-fallback">
      {{ FAILURE_TEXT }}
    </p>

    <div v-if="manualOpen" class="pixel-ruler-manual" data-testid="pixel-ruler-manual">
      <p class="pixel-ruler-manual-lead">
        复杂截图自动分离受背景干扰时，点图或拖滑块标出基线与两根柱顶位置，即可按同一公式算出视觉放大倍数。
      </p>
      <div class="pixel-ruler-manual-targets" role="group" aria-label="点击图片时定位的参考线">
        <button
          type="button"
          class="pixel-ruler-target-btn"
          :class="{ 'is-active': manualTarget === 'baseline' }"
          @click="manualTarget = 'baseline'"
        >1. 定基线（{{ baselinePct }}%）</button>
        <button
          type="button"
          class="pixel-ruler-target-btn"
          :class="{ 'is-active': manualTarget === 'bar1' }"
          @click="manualTarget = 'bar1'"
        >2. 定第 1 根柱顶（{{ bar1TopPct }}%）</button>
        <button
          type="button"
          class="pixel-ruler-target-btn"
          :class="{ 'is-active': manualTarget === 'bar2' }"
          @click="manualTarget = 'bar2'"
        >3. 定第 2 根柱顶（{{ bar2TopPct }}%）</button>
      </div>

      <div class="pixel-ruler-manual-stage" @click="onManualStageClick">
        <img :src="activeImageUrl" alt="手动标线参考图" @load="onManualImageLoad" />
        <svg class="pixel-ruler-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" :y1="baselinePct" x2="100" :y2="baselinePct" class="pixel-ruler-manual-line is-base" />
          <line x1="0" :y1="bar1TopPct" x2="100" :y2="bar1TopPct" class="pixel-ruler-manual-line is-bar1" />
          <line x1="0" :y1="bar2TopPct" x2="100" :y2="bar2TopPct" class="pixel-ruler-manual-line is-bar2" />
        </svg>
      </div>

      <div class="pixel-ruler-manual-sliders">
        <label>
          <span>基线位置（距顶部 {{ baselinePct }}%）</span>
          <input v-model.number="baselinePct" type="range" min="10" max="98" step="1" data-testid="manual-baseline-range" />
        </label>
        <label>
          <span>第 1 根柱顶（距顶部 {{ bar1TopPct }}%）</span>
          <input v-model.number="bar1TopPct" type="range" min="2" max="95" step="1" data-testid="manual-bar1-range" />
        </label>
        <label>
          <span>第 2 根柱顶（距顶部 {{ bar2TopPct }}%）</span>
          <input v-model.number="bar2TopPct" type="range" min="2" max="95" step="1" data-testid="manual-bar2-range" />
        </label>
      </div>

      <div class="pixel-ruler-manual-actions">
        <button
          type="button"
          class="pixel-ruler-start"
          data-testid="pixel-ruler-manual-apply"
          @click="applyManualCalibration"
        >
          按手动标线计算柱高
        </button>
      </div>
    </div>

    <div v-if="status === 'done'" class="pixel-ruler-body">
      <table class="pixel-ruler-bars">
        <caption>量到的柱高{{ sourceLabel }}</caption>
        <thead>
          <tr><th scope="col">柱</th><th scope="col">高度</th><th scope="col">柱顶</th></tr>
        </thead>
        <tbody>
          <tr v-for="bar in bars" :key="bar.index" data-testid="pixel-ruler-bar" :data-index="bar.index" :data-height="bar.height">
            <th scope="row">第 {{ bar.index + 1 }} 根</th>
            <td>{{ bar.height }} px</td>
            <td>y {{ bar.top }}</td>
          </tr>
        </tbody>
      </table>

      <figure class="pixel-ruler-figure">
        <div class="pixel-ruler-frame">
          <img :src="activeImageUrl" alt="" aria-hidden="true" />
          <svg class="pixel-ruler-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <line
              v-for="line in overlayLines"
              :key="line.index"
              x1="0"
              :y1="line.topPct"
              x2="100"
              :y2="line.topPct"
              class="pixel-ruler-line"
            />
          </svg>
        </div>
        <figcaption>两条虚线标出量到的柱顶高度，只做参考，不改动原图。</figcaption>
      </figure>
    </div>

    <div v-if="status === 'done' && comparison" class="pixel-ruler-verdict-row">
      <span
        class="pixel-ruler-verdict"
        :class="`is-${comparison.verdict}`"
        data-testid="pixel-ruler-verdict"
        :data-verdict="comparison.verdict"
        role="status"
        aria-live="polite"
      >{{ verdictLabel }}</span>
      <span v-if="singleBar" class="pixel-ruler-single" data-testid="pixel-ruler-single">只量到一根柱，不判倍数</span>
      <dl v-if="numbers.length > 0" class="pixel-ruler-numbers">
        <div v-for="row in numbers" :key="row.key">
          <dt>{{ row.label }}</dt>
          <dd>{{ row.text }}</dd>
        </div>
      </dl>
    </div>

    <p v-if="status === 'done' && comparison" class="pixel-ruler-note">{{ comparison.note }}</p>

    <div v-if="status === 'done' && comparison" class="pixel-ruler-actions">
      <button type="button" class="pixel-ruler-apply" data-testid="pixel-ruler-apply" @click="applyConclusion">
        把结论带进核验说明
      </button>
      <span v-if="applied" class="pixel-ruler-applied" role="status">已带到下方核验说明</span>
    </div>
  </section>
</template>

<style scoped>
.pixel-ruler-head-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.pixel-ruler-manual-toggle {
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
}

.pixel-ruler-manual-toggle:hover:not(:disabled) {
  background: var(--sk-fill-2);
}

.pixel-ruler-manual-toggle:focus-visible,
.pixel-ruler-crop-switch:focus-visible,
.pixel-ruler-target-btn:focus-visible {
  outline: 2px solid var(--sk-focus);
  outline-offset: 3px;
}

.pixel-ruler-crop-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 10px;
  padding: 10px 14px;
  border-left: 3px solid var(--sk-line-strong);
  border-radius: var(--sk-r-block);
  background: var(--sk-fill-2);
  color: var(--sk-text-primary);
  font-size: 14px;
  line-height: 20px;
  letter-spacing: -0.224px;
}

.pixel-ruler-crop-switch {
  min-height: var(--sk-touch);
  padding: 8px 14px;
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
}

.pixel-ruler-manual {
  margin-top: 14px;
  padding: 16px;
  border: 1px solid var(--sk-line);
  border-radius: var(--sk-r-block);
  background: var(--sk-fill-2);
}

.pixel-ruler-manual-lead {
  margin: 0 0 10px;
  color: var(--sk-text-secondary);
  font-size: 14px;
  line-height: 20px;
  letter-spacing: -0.224px;
}

.pixel-ruler-manual-targets {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.pixel-ruler-target-btn {
  min-height: var(--sk-touch);
  padding: 8px 14px;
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
}

.pixel-ruler-target-btn.is-active {
  border-color: var(--sk-invert-bg);
  background: var(--sk-invert-bg);
  color: var(--sk-invert-text);
}

.pixel-ruler-manual-stage {
  position: relative;
  border: 1px solid var(--sk-line-strong);
  border-radius: var(--sk-r-media);
  overflow: hidden;
  background: var(--sk-bg);
  cursor: crosshair;
}

.pixel-ruler-manual-stage img {
  display: block;
  width: 100%;
  height: auto;
  user-select: none;
}

.pixel-ruler-manual-line {
  vector-effect: non-scaling-stroke;
  stroke-width: 2px;
}

.pixel-ruler-manual-line.is-base {
  stroke: var(--sk-amber);
}

.pixel-ruler-manual-line.is-bar1 {
  stroke: var(--sk-red);
  stroke-dasharray: 4 3;
}

.pixel-ruler-manual-line.is-bar2 {
  stroke: var(--sk-link);
  stroke-dasharray: 4 3;
}

.pixel-ruler-manual-sliders {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-top: 12px;
}

.pixel-ruler-manual-sliders label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  color: var(--sk-text-primary);
}

.pixel-ruler-manual-sliders input[type="range"] {
  width: 100%;
  min-height: var(--sk-touch);
  accent-color: var(--sk-link);
}

.pixel-ruler-manual-actions {
  margin-top: 12px;
}

@media (max-width: 640px) {
  .pixel-ruler-manual-sliders {
    grid-template-columns: 1fr;
  }
}
</style>
