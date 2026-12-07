<script lang="ts">
/**
 * 每张图要一份独立的箭头 marker id，否则同页两张图会共用第一份 defs。
 * 计数器放在普通 script 块里才是模块级：写在 setup 里每个实例都会从 0 开始，等于没编号。
 */
let evidenceFlowInstanceCount = 0;
</script>

<script setup lang="ts">
/**
 * 证据流向图：一张纯 SVG 的三列图，说明「你说的这句话」怎么经过「官方资料」走到「结论」。
 *
 * 为什么手写 SVG 而不是引图表库：这条路径的节点数与层级都固定（主张 → 资料 → 结论），
 * 引一个图表库只会带来新依赖、外部字体和不可控的响应式；真正需要的是窄屏能换布局、键盘能走、
 * 每段线都能念出中文说明。自己画更快，也更可控。
 *
 * 数据全部来自 result（claims / conclusions / citations / acceptedCitations / hits / excludedSources），
 * 这里不推断任何结论，只把已有结论画成关系。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";

import {
  CLAIM_STATUS_LABELS,
  type ClaimSourceConclusion,
  type ClaimSourceStatus,
  type SourceInvestigationResult,
} from "../../shared/source-audit.js";

const props = defineProps<{ result: SourceInvestigationResult }>();
const emit = defineEmits<{ focus: [id: string] }>();

/**
 * 箭头 marker 的 id 必须每个实例唯一：同一页出现两张流向图时，
 * 写死 id 会让两张图共用第一份 defs，浏览器还可能把箭头指错。
 */
evidenceFlowInstanceCount += 1;
const markerId = "evidence-flow-arrow-" + evidenceFlowInstanceCount;

/** 主张最多画三条；其余用「还有 N 条未展开」交代，避免图变成面条。 */
const MAX_CLAIMS = 3;
const MAX_SOURCES = 4;

type NodeTone = "match" | "mismatch" | "pending" | "excluded" | "neutral";

interface GraphNode {
  id: string;
  kind: "claim" | "source" | "status";
  lines: string[];
  tone: NodeTone;
  title: string;
  /** 点击时滚到的页面锚点；没有就 null（安全降级为仅高亮）。 */
  anchorId: string | null;
}

interface GraphEdge {
  id: string;
  from: string;
  to: string;
  style: "solid" | "dashed";
  title: string;
}

/* ---------- 窄屏切换：320 时三列改三行，靠 matchMedia 而不是 CSS 硬顶 ---------- */

const COMPACT_QUERY = "(max-width: 560px)";
const compact = ref(
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(COMPACT_QUERY).matches
    : false,
);
const media = typeof window !== "undefined" && typeof window.matchMedia === "function"
  ? window.matchMedia(COMPACT_QUERY)
  : null;
const onMediaChange = (event: MediaQueryListEvent): void => {
  compact.value = event.matches;
};
if (media) {
  if (typeof media.addEventListener === "function") media.addEventListener("change", onMediaChange);
}
/* ---------- 容器实测宽度：SVG 只有按 1:1 画，字才不会被缩到看不清 ---------- */

const canvas = ref<HTMLElement | null>(null);
const canvasWidth = ref(320);
let observer: ResizeObserver | null = null;

function measure(): void {
  const element = canvas.value;
  if (!element || typeof element.getBoundingClientRect !== "function") return;
  const width = Math.round(element.getBoundingClientRect().width);
  // 宽度还没量出来（display:none、首帧 0）时保留上一次的，不要画成 0 宽。
  if (width > 0) canvasWidth.value = width;
}

onMounted(() => {
  measure();
  if (typeof ResizeObserver === "function" && canvas.value) {
    observer = new ResizeObserver(() => measure());
    observer.observe(canvas.value);
  }
});
watch(compact, () => measure());

onBeforeUnmount(() => {
  if (media && typeof media.removeEventListener === "function") media.removeEventListener("change", onMediaChange);
  observer?.disconnect();
  observer = null;
});

/* ---------- 数据 → 节点 ---------- */

const claims = computed(() => props.result.claims ?? []);
const conclusions = computed<ClaimSourceConclusion[]>(() => props.result.conclusions ?? []);
const accepted = computed(() => props.result.acceptedCitations ?? []);
const hits = computed(() => props.result.hits ?? []);
const excluded = computed(() => props.result.excludedSources ?? []);

const shownClaims = computed(() => claims.value.slice(0, MAX_CLAIMS));
const hiddenClaimCount = computed(() => Math.max(0, claims.value.length - shownClaims.value.length));

function truncate(text: string, max: number): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max) + "…";
}

/** 中文按每行字数硬切：SVG 没有自动换行，只能自己排。 */
function wrap(text: string, perLine: number, maxLines: number): string[] {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [""];
  const lines: string[] = [];
  for (let index = 0; index < clean.length && lines.length < maxLines; index += perLine) {
    lines.push(clean.slice(index, index + perLine));
  }
  if (lines.length === maxLines && clean.length > perLine * maxLines) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, Math.max(1, perLine - 1)) + "…";
  }
  return lines;
}

function conclusionFor(claimText: string): ClaimSourceConclusion | null {
  return conclusions.value.find((entry) => entry.claimText === claimText) ?? null;
}

const STATUS_TONE: Record<ClaimSourceStatus, NodeTone> = {
  "source-match": "match",
  "source-mismatch": "mismatch",
  "source-pending": "pending",
  "inference-unsupported": "pending",
  "not-verifiable": "neutral",
};

const claimNodes = computed<GraphNode[]>(() =>
  shownClaims.value.map((claim, index) => {
    const conclusion = conclusionFor(claim.claimText);
    return {
      id: "claim-" + index,
      kind: "claim" as const,
      lines: wrap(truncate(claim.claimText, 60), 13, 3),
      tone: conclusion ? STATUS_TONE[conclusion.status] : "neutral",
      title: "你说的话：" + truncate(claim.claimText, 80),
      anchorId: "source-claims",
    };
  }),
);

/** 中列顺序：被采纳引用到的资料优先，其次按相关度；被排除的单列虚线。 */
const sourceNodes = computed<GraphNode[]>(() => {
  const citedIds = new Set(accepted.value.map((citation) => citation.sourceId));
  const ordered = [...hits.value].sort((left, right) => {
    const leftCited = citedIds.has(left.document.id) ? 1 : 0;
    const rightCited = citedIds.has(right.document.id) ? 1 : 0;
    if (leftCited !== rightCited) return rightCited - leftCited;
    return right.score - left.score;
  });

  return ordered.slice(0, MAX_SOURCES).map((hit) => {
    const applicable = hit.applicability.applicableForValue || hit.applicability.applicableForTerm;
    return {
      id: "source-" + hit.document.id,
      kind: "source" as const,
      lines: wrap(truncate(hit.document.title, 44), 12, 3),
      tone: citedIds.has(hit.document.id) ? "match" : applicable ? "neutral" : "pending",
      title:
        hit.document.publisher +
        "《" +
        truncate(hit.document.title, 36) +
        "》" +
        (applicable ? "（口径匹配）" : "（口径不适配，仅供参考）"),
      anchorId: "source-document-" + hit.document.id,
    };
  });
});

const excludedNodes = computed<GraphNode[]>(() =>
  excluded.value.slice(0, MAX_SOURCES).map((entry, index) => ({
    id: "excluded-" + index,
    kind: "source" as const,
    lines: wrap(truncate(entry.title, 40), 12, 2),
    tone: "excluded" as const,
    title: "已排除《" + truncate(entry.title, 30) + "》：",
    anchorId: "source-document-" + entry.sourceId,
  })),
);

const statusNodes = computed<GraphNode[]>(() =>
  shownClaims.value.map((claim, index) => {
    const conclusion = conclusionFor(claim.claimText);
    const status = conclusion?.status ?? "not-verifiable";
    return {
      id: "status-" + index,
      kind: "status" as const,
      lines: wrap(CLAIM_STATUS_LABELS[status], 8, 2),
      tone: STATUS_TONE[status],
      title: "结论：" + CLAIM_STATUS_LABELS[status] + (conclusion?.summary ? "。" + truncate(conclusion.summary, 40) : ""),
      anchorId: null,
    };
  }),
);

/** 每条主张优先用第一条被它采纳的资料连到结论；一条资料都没有时直接连主张。 */
function primarySourceIdFor(claimText: string): string | null {
  const conclusion = conclusionFor(claimText);
  const cited = conclusion?.citedSourceIds ?? [];
  for (const node of sourceNodes.value) {
    if (cited.includes(node.id.slice("source-".length))) return node.id;
  }
  return null;
}

const edges = computed<GraphEdge[]>(() => {
  const list: GraphEdge[] = [];

  shownClaims.value.forEach((claim, index) => {
    const claimId = "claim-" + index;
    const conclusion = conclusionFor(claim.claimText);
    const citedIds = new Set(conclusion?.citedSourceIds ?? []);

    for (const node of sourceNodes.value) {
      const sourceId = node.id.slice("source-".length);
      const adopted =
        citedIds.has(sourceId) && accepted.value.some((item) => item.sourceId === sourceId);
      list.push({
        id: claimId + "->" + node.id,
        from: claimId,
        to: node.id,
        style: adopted ? "solid" : "dashed",
        title: adopted
          ? "这句话采纳了这条资料作为依据"
          : "这条资料参与了检索，但没有成为这句话的依据",
      });
    }

    const primary = primarySourceIdFor(claim.claimText);
    const statusId = "status-" + index;
    const strong = conclusion?.status === "source-match" || conclusion?.status === "source-mismatch";
    list.push({
      id: (primary ?? claimId) + "->" + statusId,
      from: primary ?? claimId,
      to: statusId,
      style: strong ? "solid" : "dashed",
      title: conclusion
        ? "结论「" + CLAIM_STATUS_LABELS[conclusion.status] + "」来自 " + (conclusion.citedSourceIds.length || 0) + " 条资料"
        : "这一条没有形成结论",
    });
  });

  return list;
});

const isEmpty = computed(
  () => claimNodes.value.length === 0 && sourceNodes.value.length === 0 && excludedNodes.value.length === 0,
);

/* ---------- 布局：横版三列 / 窄屏三行 ---------- */

const NODE_H = 62;
const ROW_GAP = 14;
const BAND_GAP = 34;
const TOP = 28;

const layout = computed(() => {
  if (compact.value) {
    // 窄屏按容器实际像素画，viewBox 与显示尺寸一致，字号就是屏幕上看到的字号。
    const width = Math.max(200, Math.min(560, canvasWidth.value));
    const pad = 10;
    const nodeW = width - pad * 2;
    const claimTop = TOP;
    const claimsHeight = claimNodes.value.length * (NODE_H + ROW_GAP);
    const sourceTop = claimTop + claimsHeight + BAND_GAP;
    const rowCount = sourceNodes.value.length + excludedNodes.value.length;
    const sourcesHeight = rowCount * (NODE_H + ROW_GAP);
    const statusTop = sourceTop + sourcesHeight + BAND_GAP;
    const height = statusTop + statusNodes.value.length * (NODE_H + ROW_GAP) + 8;
    return {
      width,
      height,
      claimX: pad,
      sourceX: pad,
      statusX: pad,
      nodeW,
      claimTop,
      sourceTop,
      statusTop,
      excludedOffset: sourceNodes.value.length,
      perLineClaim: Math.max(12, Math.floor((width - pad * 2 - 24) / 14)),
      perLineSource: Math.max(12, Math.floor((width - pad * 2 - 24) / 14)),
    };
  }

  const width = 700;
  const nodeW = 200;
  const sourceTop = TOP;
  const excludedOffset = sourceNodes.value.length;
  const rows = Math.max(
    claimNodes.value.length,
    sourceNodes.value.length + excludedNodes.value.length,
    statusNodes.value.length,
    1,
  );
  return {
    width,
    height: TOP + rows * (NODE_H + ROW_GAP) + 8,
    claimX: 12,
    sourceX: 250,
    statusX: 490,
    nodeW,
    claimTop: TOP,
    sourceTop,
    statusTop: TOP,
    excludedOffset,
    perLineClaim: 13,
    perLineSource: 13,
  };
});

type PlacedNode = { node: GraphNode; x: number; y: number; band: "claim" | "source" | "status" };

function rowY(top: number, index: number): number {
  return top + index * (NODE_H + ROW_GAP);
}

const placed = computed<PlacedNode[]>(() => {
  const box = layout.value;
  const list: PlacedNode[] = [];
  claimNodes.value.forEach((node, index) =>
    list.push({ node, x: box.claimX, y: rowY(box.claimTop, index), band: "claim" }),
  );
  sourceNodes.value.forEach((node, index) =>
    list.push({ node, x: box.sourceX, y: rowY(box.sourceTop, index), band: "source" }),
  );
  excludedNodes.value.forEach((node, index) =>
    list.push({
      node,
      x: box.sourceX,
      y: rowY(box.sourceTop, box.excludedOffset + index),
      band: "source",
    }),
  );
  statusNodes.value.forEach((node, index) =>
    list.push({ node, x: box.statusX, y: rowY(box.statusTop, index), band: "status" }),
  );
  return list;
});

const placedById = computed(() => {
  const map = new Map<string, PlacedNode>();
  placed.value.forEach((item) => map.set(item.node.id, item));
  return map;
});

/** 横版左右连、窄屏上下连：同一段语义，两套走线。 */
function edgePath(edge: GraphEdge): string {
  const box = layout.value;
  const from = placedById.value.get(edge.from);
  const to = placedById.value.get(edge.to);
  if (!from || !to) return "";

  if (compact.value) {
    const fromX = from.x + box.nodeW / 2;
    const fromY = from.y + NODE_H;
    const toX = to.x + box.nodeW / 2;
    const toY = to.y;
    const mid = (fromY + toY) / 2;
    return "M" + fromX + " " + fromY + " C" + fromX + " " + mid + " " + toX + " " + mid + " " + toX + " " + toY;
  }

  const fromX = from.x + box.nodeW;
  const fromY = from.y + NODE_H / 2;
  const toX = to.x;
  const toY = to.y + NODE_H / 2;
  const mid = (fromX + toX) / 2;
  return "M" + fromX + " " + fromY + " C" + mid + " " + fromY + " " + mid + " " + toY + " " + toX + " " + toY;
}

const activeId = ref<string | null>(null);

function isRelated(id: string): boolean {
  if (!activeId.value) return false;
  if (id === activeId.value) return true;
  return edges.value.some(
    (edge) => (edge.from === activeId.value && edge.to === id) || (edge.to === activeId.value && edge.from === id),
  );
}

function onNodeClick(node: GraphNode): void {
  activeId.value = node.id;
  emit("focus", node.id);
  // 页面里有对应锚点就滚过去；没有就只保留高亮，不给用户一个空跳转。
  if (typeof document === "undefined" || !node.anchorId) return;
  const target = document.getElementById(node.anchorId);
  if (target && typeof target.scrollIntoView === "function") {
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function onNodeKeydown(event: KeyboardEvent, node: GraphNode): void {
  if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") return;
  event.preventDefault?.();
  onNodeClick(node);
}
</script>

<template>
  <section class="evidence-flow" aria-labelledby="evidence-flow-heading">
    <header class="evidence-flow-head">
      <h3 id="evidence-flow-heading" class="evidence-flow-title">证据流向</h3>
      <p class="evidence-flow-caption">
        左列是你说的话，中列是查到的官方资料，右列是核验结论。实线表示资料被采纳为依据，虚线表示看过但没有采用。
      </p>
    </header>

    <p v-if="isEmpty" class="evidence-flow-empty">本次没有可展示的证据流向</p>

    <div v-else ref="canvas" class="evidence-flow-canvas">
      <svg
        class="evidence-flow-svg"
        :class="{ 'is-compact': compact }"
        :viewBox="'0 0 ' + layout.width + ' ' + layout.height"
        role="group"
        aria-label="证据流向图：左列是你的说法，中列是官方资料，右列是核验结论"
      >
        <title>证据流向图</title>
        <desc>
          每条说法可能对应若干条官方资料，再对应一个核验结论。实线表示这段关系已采纳，虚线表示看过但没有采用。
        </desc>

        <defs>
          <marker
            :id="markerId"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M0 0 L10 5 L0 10 z" class="evidence-flow-arrow-head" />
          </marker>
        </defs>

        <g class="evidence-flow-edges">
          <g
            v-for="edge in edges"
            :key="edge.id"
            class="evidence-flow-edge"
            :class="[
              'is-' + edge.style,
              { 'is-active': activeId !== null && (edge.from === activeId || edge.to === activeId) },
              { 'is-dimmed': activeId !== null && !(edge.from === activeId || edge.to === activeId) },
            ]"
          >
            <title>{{ edge.title }}</title>
            <path :d="edgePath(edge)" :marker-end="edge.style === 'solid' ? 'url(#' + markerId + ')' : undefined" />
          </g>
        </g>

        <g class="evidence-flow-nodes">
          <g
            v-for="item in placed"
            :key="item.node.id"
            class="evidence-flow-node"
            :class="[
              'is-' + item.node.kind,
              'tone-' + item.node.tone,
              { 'is-active': activeId === item.node.id },
              { 'is-dimmed': activeId !== null && !isRelated(item.node.id) },
            ]"
            :transform="'translate(' + item.x + ' ' + item.y + ')'"
            tabindex="0"
            role="button"
            :aria-label="item.node.title + '。按回车查看关联'"
            @mouseenter="activeId = item.node.id"
            @mouseleave="activeId = null"
            @focus="activeId = item.node.id"
            @blur="activeId = null"
            @click="onNodeClick(item.node)"
            @keydown="onNodeKeydown($event, item.node)"
          >
            <title>{{ item.node.title }}</title>
            <rect class="evidence-flow-box" :width="layout.nodeW" :height="NODE_H" rx="4" />
            <text class="evidence-flow-text" x="12" y="24">
              <tspan
                v-for="(line, lineIndex) in item.node.lines"
                :key="lineIndex"
                x="12"
                :dy="lineIndex === 0 ? 0 : 17"
              >{{ line }}</tspan>
            </text>
          </g>
        </g>
      </svg>
    </div>

    <p v-if="hiddenClaimCount > 0" class="evidence-flow-more">还有 {{ hiddenClaimCount }} 条未展开</p>
    <p v-if="excludedNodes.length > 0" class="evidence-flow-legend">
      灰色虚线框是看过但没有采用的资料：{{ excluded.map((entry) => entry.title).slice(0, MAX_SOURCES).join("；") }}
    </p>
  </section>
</template>

<style scoped>
.evidence-flow {
  --ef-ink: var(--ink);
  --ef-muted: var(--muted);
  --ef-line: var(--line);
  --ef-paper: var(--paper);
  --ef-red: var(--red);
  --ef-amber: var(--amber);
  display: grid;
  gap: 10px;
  padding: 20px 22px;
  border: 1px solid var(--ef-line);
  border-radius: var(--sk-r-tight);
  background: var(--ef-paper);
  color: #343c4e;
  font-size: var(--sk-fs-14);
  line-height: 1.7;
  min-width: 0;  letter-spacing: var(--sk-ls-14);
}
.evidence-flow-head { display: grid; gap: 2px; }
.evidence-flow-title { margin: 0; color: var(--ef-ink); font-size: var(--sk-fs-17); font-weight: var(--sk-w-semibold); letter-spacing: var(--sk-ls-17); }
.evidence-flow-caption { margin: 0; color: var(--ef-muted); font-size: var(--sk-fs-14); line-height: 1.65; letter-spacing: var(--sk-ls-14); }
.evidence-flow-empty { margin: 0; padding: 14px 0; color: var(--ef-muted); font-size: var(--sk-fs-14); letter-spacing: var(--sk-ls-14); }

.evidence-flow-canvas { width: 100%; min-width: 0; }
.evidence-flow-svg { display: block; width: 100%; height: auto; overflow: visible; }

.evidence-flow-edge path {
  fill: none;
  stroke: var(--ef-ink);
  stroke-width: 1.6;
  transition: opacity 160ms ease-out, stroke-width 160ms ease-out;
}
.evidence-flow-edge.is-dashed path {
  stroke: #858b9c;
  stroke-width: 1.3;
  stroke-dasharray: 5 5;
  opacity: 0.75;
}
.evidence-flow-edge.is-active path { stroke-width: 2.6; opacity: 1; }
.evidence-flow-edge.is-dimmed path { opacity: 0.16; }
.evidence-flow-arrow-head { fill: var(--ef-ink); }

.evidence-flow-node { cursor: pointer; }
.evidence-flow-box {
  fill: #fdfaf3;
  stroke: var(--ef-line);
  stroke-width: 1.4;
  transition: fill 160ms ease-out, stroke 160ms ease-out;
}
.evidence-flow-node.is-claim .evidence-flow-box { stroke: var(--ef-ink); }
.evidence-flow-node.tone-match .evidence-flow-box { stroke: #2f6b4f; }
.evidence-flow-node.tone-mismatch .evidence-flow-box { stroke: var(--ef-red); }
.evidence-flow-node.tone-pending .evidence-flow-box { stroke: var(--ef-amber); }
.evidence-flow-node.tone-excluded .evidence-flow-box {
  stroke: #858b9c;
  stroke-dasharray: 4 4;
  fill: #f2efe8;
}
.evidence-flow-node.is-active .evidence-flow-box { fill: #f3ecdd; stroke-width: 2.4; }
.evidence-flow-node.is-dimmed { opacity: 0.42; }
.evidence-flow-node:focus { outline: none; }
/* SVG 里的 outline 在部分浏览器不渲染，所以焦点态同时改描边：两层都到位才敢说看得见。 */
.evidence-flow-svg .evidence-flow-node:focus-visible .evidence-flow-box {


  stroke: #8a2f22;
  stroke-width: 3.2;
}

.evidence-flow-text {
  fill: #343c4e;
  font-family: var(--sk-font-text);
  /* 窄屏 viewBox 与容器等宽，13px 就是屏幕上的 13px；宽屏 700→714px 只放大 2%，同样安全。 */
  font-size: var(--sk-fs-14);  letter-spacing: var(--sk-ls-14);
}
.evidence-flow-node.is-status .evidence-flow-text { fill: var(--ef-ink); font-size: var(--sk-fs-14); font-weight: var(--sk-w-semibold); letter-spacing: var(--sk-ls-14); }

.evidence-flow-more { margin: 0; color: var(--ef-muted); font-size: var(--sk-fs-14); letter-spacing: var(--sk-ls-14); }
.evidence-flow-legend { margin: 0; color: var(--ef-muted); font-size: var(--sk-fs-14); line-height: 1.65; overflow-wrap: anywhere; letter-spacing: var(--sk-ls-14); }

@media (prefers-reduced-motion: reduce) {
  .evidence-flow-edge path,
  .evidence-flow-box { transition: none; }
}

@media (max-width: 560px) {
  .evidence-flow { padding: 16px 14px; }
}
</style>
