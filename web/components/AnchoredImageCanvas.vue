<!--
  端侧 OCR 锚定画布：把 AnchorObservation 的归一化 bbox 画在原图上，并提供局部放大与逐条定位。
  只在「端侧 OCR 交叉校对与坐标定位」被打开后渲染；图片仍由调用方的样例 URL / object URL 提供。
-->
<script setup lang="ts">
import { computed } from "vue";
import type { AnchorObservation } from "../edge-ocr/types.js";

const props = withDefaults(
  defineProps<{
    imageUrl: string;
    naturalWidth: number;
    naturalHeight: number;
    observations: AnchorObservation[];
    activeId: string | null;
    zoom?: number;
    showDemoHint?: boolean;
  }>(),
  { zoom: 2.5, showDemoHint: false },
);

const emit = defineEmits<{ (event: "select", id: string): void }>();

const items = computed<AnchorObservation[]>(() =>
  Array.isArray(props.observations) ? props.observations.filter(Boolean) : [],
);

function hasBox(item: AnchorObservation): boolean {
  const box = item.bbox;
  if (!box) return false;
  return [box.x, box.y, box.width, box.height].every((value) => typeof value === "number" && Number.isFinite(value));
}

const framedItems = computed<AnchorObservation[]>(() => items.value.filter(hasBox));

function percent(value: number): string {
  return `${value * 100}`;
}

const zoomValue = computed(() => {
  const raw = Number(props.zoom);
  return Number.isFinite(raw) && raw > 1 ? Math.min(raw, 6) : 2.5;
});

const zoomLabel = computed(() => `${zoomValue.value.toFixed(1).replace(/\.0$/, "")} 倍`);

const kindLabels: Record<string, string> = {
  matched: "端云一致",
  conflict: "分歧",
  unanchored: "未锚定",
};

function kindLabel(kind: AnchorObservation["kind"]): string {
  return kindLabels[kind] ?? "未锚定";
}

function readingText(item: AnchorObservation): string {
  if (item.kind === "conflict") return `记录 ${item.cloudValue ?? "—"} / 图内 ${item.edgeValue ?? "—"}`;
  if (item.kind === "matched") return item.matchedText ? `图内 ${item.matchedText}` : "";
  return "";
}

function bubbleText(item: AnchorObservation): string {
  return readingText(item);
}

function frameLabel(item: AnchorObservation): string {
  const reading = readingText(item);
  return `${kindLabel(item.kind)}：${item.label}${reading ? `，${reading}` : ""}。按 Enter 定位到对应输入框。`;
}

function bubbleStyle(item: AnchorObservation): Record<string, string> | undefined {
  const box = item.bbox;
  if (!box) return undefined;
  const left = Math.min(100, Math.max(0, (box.x + box.width / 2) * 100));
  const top = Math.min(100, Math.max(0, (box.y + box.height) * 100));
  return { left: `${left}%`, top: `${top}%` };
}

/** 冲突框与当前选中项的读数气泡；同一位置只留一个气泡，避免坐标重合时互相压住。 */
const bubbleItems = computed<AnchorObservation[]>(() => {
  const picked: AnchorObservation[] = [];
  const seen = new Set<string>();
  const push = (item: AnchorObservation): void => {
    const box = item.bbox;
    if (!box) return;
    const signature = [box.x, box.y, box.width, box.height].map((value) => value.toFixed(3)).join("|");
    if (seen.has(signature)) return;
    seen.add(signature);
    picked.push(item);
  };
  for (const item of framedItems.value) {
    if (item.kind === "conflict") push(item);
  }
  const active = framedItems.value.find((item) => item.id === props.activeId);
  if (active) push(active);
  return picked;
});

const focusItem = computed<AnchorObservation | null>(() => {
  const active = framedItems.value.find((item) => item.id === props.activeId);
  if (active) return active;
  return framedItems.value.find((item) => item.kind === "conflict") ?? framedItems.value[0] ?? null;
});

/**
 * 局部放大不额外取图：同一张图作为 background-image，按 zoom 倍缩放，
 * 再把 bbox 中心对到窗口中心（百分比定位，与容器尺寸无关）。
 */
const magnifierStyle = computed<Record<string, string> | undefined>(() => {
  const item = focusItem.value;
  const box = item?.bbox;
  if (!box || !props.imageUrl) return undefined;
  const zoom = zoomValue.value;
  const denominator = 1 - zoom;
  const clamp = (value: number): number => Math.min(1, Math.max(0, value));
  const positionX = clamp((0.5 - (box.x + box.width / 2) * zoom) / denominator);
  const positionY = clamp((0.5 - (box.y + box.height / 2) * zoom) / denominator);
  return {
    backgroundImage: `url("${props.imageUrl}")`,
    backgroundSize: `${zoom * 100}% ${zoom * 100}%`,
    backgroundPosition: `${positionX * 100}% ${positionY * 100}%`,
  };
});

const magnifierNote = computed(() => {
  const item = focusItem.value;
  if (!item || !magnifierStyle.value) return "选中一条可定位的记录，这里会放大显示它在原图上的位置。";
  const reading = readingText(item);
  return reading ? `${item.label} · ${reading}` : item.label;
});

const imageSizeNote = computed(() => {
  const width = Number(props.naturalWidth);
  const height = Number(props.naturalHeight);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return "";
  return `原图 ${Math.round(width)} × ${Math.round(height)} 像素`;
});

function emitSelect(id: string): void {
  emit("select", id);
}
</script>

<template>
  <section class="aoc" data-testid="anchor-canvas-root" aria-labelledby="aoc-title">
    <header class="aoc-head">
      <p id="aoc-title" class="aoc-kicker">端侧识别位置</p>
      <p class="aoc-hint">点条目或用 Tab 选中框，Enter 可定位到对应输入框。</p>
    </header>

    <div v-if="!items.length" class="aoc-empty" data-testid="anchor-empty">
      <span class="aoc-empty-mark" aria-hidden="true">◎</span>
      <strong>尚未进行端侧校对</strong>
      <span>打开「端侧 OCR 交叉校对与坐标定位」后，这里会标出每条记录在原图上的位置。</span>
    </div>

    <template v-else>
      <div class="aoc-grid">
        <figure class="aoc-canvas" data-testid="anchor-canvas">
          <div class="aoc-canvas-frame">
            <img class="aoc-image" :src="imageUrl" alt="原图，用于核对端侧识别位置" />
            <svg class="aoc-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" role="group" aria-label="端侧识别位置">
              <g
                v-for="item in framedItems"
                :key="item.id"
                class="aoc-frame"
                :class="[`is-${item.kind}`, { 'is-active': item.id === activeId }]"
                :data-testid="`anchor-frame-${item.id}`"
                :data-kind="item.kind"
                :data-active="item.id === activeId ? 'true' : 'false'"
                role="button"
                tabindex="0"
                :aria-label="frameLabel(item)"
                @click="emitSelect(item.id)"
                @keydown.enter.prevent="emitSelect(item.id)"
                @keydown.space.prevent="emitSelect(item.id)"
              >
                <rect
                  class="aoc-frame-fill"
                  :x="percent(item.bbox!.x)"
                  :y="percent(item.bbox!.y)"
                  :width="percent(item.bbox!.width)"
                  :height="percent(item.bbox!.height)"
                />
                <rect
                  class="aoc-frame-ring"
                  :x="percent(item.bbox!.x)"
                  :y="percent(item.bbox!.y)"
                  :width="percent(item.bbox!.width)"
                  :height="percent(item.bbox!.height)"
                  vector-effect="non-scaling-stroke"
                />
              </g>
            </svg>
            <div class="aoc-bubbles" aria-hidden="true">
              <span
                v-for="item in bubbleItems"
                :key="`bubble-${item.id}`"
                class="aoc-bubble"
                :class="`is-${item.kind}`"
                :style="bubbleStyle(item)"
                >{{ bubbleText(item) }}</span
              >
            </div>
          </div>
          <figcaption class="aoc-canvas-caption">
            <span v-if="imageSizeNote">{{ imageSizeNote }}</span>
            <span v-if="showDemoHint" class="aoc-demo-hint">演示坐标按「增长说法对不上」样例图标注，换成其它图片会明显错位。</span>
          </figcaption>
        </figure>

        <aside class="aoc-magnifier" data-testid="anchor-magnifier" aria-label="局部放大">
          <p class="aoc-magnifier-head">局部放大 · {{ zoomLabel }}</p>
          <div class="aoc-magnifier-window" :class="{ 'is-empty': !magnifierStyle }" :style="magnifierStyle">
            <span v-if="!magnifierStyle" class="aoc-magnifier-empty">这里显示选中位置</span>
          </div>
          <p class="aoc-magnifier-note">{{ magnifierNote }}</p>
        </aside>
      </div>

      <ul class="aoc-list" aria-label="端侧校对条目">
        <li
          v-for="item in items"
          :key="item.id"
          class="aoc-item"
          :class="[`is-${item.kind}`, { 'is-active': item.id === activeId }]"
          :data-kind="item.kind"
        >
          <button
            type="button"
            class="aoc-item-button"
            :data-testid="`anchor-item-${item.id}`"
            :aria-pressed="item.id === activeId"
            @click="emitSelect(item.id)"
          >
            <span class="aoc-item-badge">{{ kindLabel(item.kind) }}</span>
            <span class="aoc-item-label">{{ item.label }}</span>
            <span v-if="readingText(item)" class="aoc-item-reading">{{ readingText(item) }}</span>
            <span class="aoc-item-note">{{ item.note }}</span>
          </button>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.aoc {
  --aoc-ink: var(--sk-text-primary);
  --aoc-muted: var(--sk-text-secondary);
  --aoc-line: var(--sk-line);
  --aoc-surface: var(--sk-bg);
  --aoc-surface-sunken: var(--sk-fill-2);
  --aoc-match: var(--sk-green);
  --aoc-match-fill: color-mix(in srgb, var(--sk-green) 14%, transparent);
  --aoc-match-surface: var(--sk-green-fill);
  --aoc-match-ink: var(--sk-green);
  --aoc-conflict: var(--sk-amber);
  --aoc-conflict-fill: color-mix(in srgb, var(--sk-amber) 16%, transparent);
  --aoc-conflict-surface: var(--sk-amber-fill);
  --aoc-conflict-ink: var(--sk-amber);
  --aoc-quiet: var(--sk-text-secondary);
  display: grid;
  gap: 12px;
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--aoc-line);
  border-radius: var(--sk-r-card);
  background: var(--aoc-surface);
  color: var(--aoc-ink);
  box-sizing: border-box;
}

.aoc-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  min-width: 0;
}

.aoc-kicker {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  letter-spacing: -0.224px;
  color: var(--aoc-ink);
}

.aoc-hint {
  margin: 0;
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  color: var(--aoc-quiet);
}

.aoc-empty {
  display: grid;
  gap: 6px;
  padding: 18px 14px;
  border: 1px dashed var(--aoc-line);
  border-radius: var(--sk-r-block);
  background: var(--aoc-surface-sunken);
  font-size: 14px;
  line-height: 20px;
  letter-spacing: -0.224px;
  color: var(--aoc-muted);
  min-width: 0;  letter-spacing: var(--sk-ls-14);
}

.aoc-empty strong {
  font-size: 14px;
  font-weight: 600;
  color: var(--aoc-ink);
}

.aoc-empty-mark {
  font-size: 21px;
  line-height: 1;
  color: var(--aoc-match);  letter-spacing: var(--sk-ls-17);
}

.aoc-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(150px, 30%, 184px);
  gap: 10px;
  align-items: start;
  min-width: 0;
}

.aoc-canvas {
  margin: 0;
  display: grid;
  gap: 6px;
  min-width: 0;
}

.aoc-canvas-frame {
  position: relative;
  overflow: hidden;
  border: 1px solid var(--aoc-line);
  border-radius: var(--sk-r-media);
  background: var(--sk-bg);
  line-height: 0;
}

.aoc-image {
  display: block;
  width: 100%;
  height: auto;
}

.aoc-overlay {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.aoc-frame {
  cursor: pointer;
  outline: none;
}

.aoc-frame-fill {
  fill: transparent;
  stroke: none;
}

.aoc-frame-ring {
  fill: none;
  stroke-width: 2px;
  stroke-linejoin: miter;
}

.aoc-frame.is-matched .aoc-frame-fill {
  fill: var(--aoc-match-fill);
}

.aoc-frame.is-matched .aoc-frame-ring {
  stroke: var(--aoc-match);
  stroke-dasharray: 6 4;
}

.aoc-frame.is-conflict .aoc-frame-fill {
  fill: var(--aoc-conflict-fill);
}

.aoc-frame.is-conflict .aoc-frame-ring {
  stroke: var(--aoc-conflict);
}

.aoc-frame.is-active .aoc-frame-ring {
  stroke-width: 3px;
}

.aoc-frame.is-active .aoc-frame-fill {
  animation: aoc-pulse 1.6s ease-in-out infinite;
}

.aoc-frame:focus-visible .aoc-frame-ring {
  stroke: var(--sk-focus);
  stroke-width: 3px;
}

@keyframes aoc-pulse {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .aoc-frame.is-active .aoc-frame-fill {
    animation: none;
    opacity: 1;
  }

  .aoc-frame.is-active .aoc-frame-ring {
    stroke-width: 3.5px;
  }
}

.aoc-bubbles {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.aoc-bubble {
  position: absolute;
  transform: translate(-50%, 6px);
  max-width: 80%;
  padding: 3px 8px;
  border-radius: var(--sk-r-tight);
  border: 1px solid;
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.aoc-bubble.is-matched {
  background: var(--aoc-match-surface);
  border-color: var(--aoc-match);
  color: var(--aoc-match-ink);
}

.aoc-bubble.is-conflict {
  background: var(--aoc-conflict-surface);
  border-color: var(--aoc-conflict);
  color: var(--aoc-conflict-ink);
}

.aoc-canvas-caption {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  color: var(--aoc-quiet);
}

.aoc-demo-hint {
  color: var(--aoc-conflict-ink);
}

.aoc-magnifier {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.aoc-magnifier-head {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  letter-spacing: -0.12px;
  color: var(--aoc-muted);
}

.aoc-magnifier-window {
  height: 150px;
  border: 1px solid var(--aoc-line);
  border-radius: var(--sk-r-block);
  background-color: var(--sk-bg);
  background-repeat: no-repeat;
  display: grid;
  place-items: center;
  overflow: hidden;
}

.aoc-magnifier-window.is-empty {
  background-image: repeating-linear-gradient(135deg, var(--sk-fill-2) 0 8px, var(--sk-bg) 8px 16px);
}

.aoc-magnifier-empty {
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  color: var(--aoc-quiet);
  padding: 0 8px;
  text-align: center;  letter-spacing: var(--sk-ls-12);
}

.aoc-magnifier-note {
  margin: 0;
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  color: var(--aoc-quiet);
  overflow-wrap: anywhere;  letter-spacing: var(--sk-ls-12);
}

.aoc-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 8px;
  min-width: 0;
}

.aoc-item {
  min-width: 0;
}

.aoc-item-button {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 4px 8px;
  width: 100%;
  min-height: var(--sk-touch);
  padding: 10px 12px;
  border: 1px solid var(--aoc-line);
  border-left-width: 3px;
  border-radius: var(--sk-r-block);
  background: var(--sk-bg);
  color: var(--aoc-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  box-sizing: border-box;
  transition: var(--sk-t-color), border-color var(--sk-dur-color) var(--sk-ease);
}

.aoc-item.is-matched .aoc-item-button {
  border-left-color: var(--aoc-match);
}

.aoc-item.is-conflict .aoc-item-button {
  border-left-color: var(--aoc-conflict);
}

.aoc-item.is-unanchored .aoc-item-button {
  border-left-color: var(--aoc-line);
  background: var(--aoc-surface-sunken);
}

.aoc-item.is-active .aoc-item-button {
  border-color: var(--aoc-ink);
  box-shadow: inset 0 0 0 1px var(--aoc-ink);
}

.aoc-item-button:focus-visible {
  outline: 2px solid var(--sk-focus);
  outline-offset: 2px;
}

.aoc-item-badge {
  grid-row: span 2;
  align-self: start;
  padding: 3px 8px;
  border-radius: var(--sk-r-pill);
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  letter-spacing: -0.12px;
  white-space: nowrap;
}

.aoc-item.is-matched .aoc-item-badge {
  background: var(--aoc-match-surface);
  color: var(--aoc-match-ink);
}

.aoc-item.is-conflict .aoc-item-badge {
  background: var(--aoc-conflict-surface);
  color: var(--aoc-conflict-ink);
}

.aoc-item.is-unanchored .aoc-item-badge {
  background: var(--sk-fill-2);
  color: var(--aoc-muted);
}

.aoc-item-label {
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  letter-spacing: -0.224px;
  overflow-wrap: anywhere;
}

.aoc-item-reading {
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  letter-spacing: -0.12px;
  color: var(--aoc-muted);
  overflow-wrap: anywhere;  letter-spacing: var(--sk-ls-12);
}

.aoc-item-note {
  grid-column: 2;
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  color: var(--aoc-quiet);
  overflow-wrap: anywhere;  letter-spacing: var(--sk-ls-12);
}

@media (min-width: 900px) {
  .aoc-magnifier-window {
    height: 156px;
  }
}

@media (max-width: 768px) {
  .aoc-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .aoc-magnifier-window {
    height: 116px;
  }
}
</style>
