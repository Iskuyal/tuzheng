<script setup lang="ts">
import { computed } from "vue";
import type { SourceInvestigationResult } from "../../shared/source-audit.js";
import { CLAIM_STATUS_LABELS } from "../../shared/source-audit.js";

/**
 * 证据溯源流向图：纯 SVG 三列布局（主张 → 命中资料 → 结论），零图表库依赖。
 * 实线 = 已被结论采纳的引用；虚线 = 命中但未采用／被排除。
 */
const props = defineProps<{
  result: SourceInvestigationResult;
}>();

const MAX_CLAIMS = 3;
const NODE_H = 48;
const GAP = 14;
const COL_W = 200;
const WIDTH = 640;

interface Node {
  id: string;
  label: string;
  sub: string;
  column: 0 | 1 | 2;
  y: number;
}

const claims = computed(() => props.result.conclusions.slice(0, MAX_CLAIMS));
const adoptedIds = computed(() => new Set(props.result.acceptedCitations.map((citation) => citation.sourceId)));
const hits = computed(() => props.result.hits.slice(0, 6));

function height(count: number): number {
  return Math.max(1, count) * (NODE_H + GAP) + 16;
}
const graphHeight = computed(() =>
  Math.max(height(claims.value.length), height(hits.value.length), height(props.result.conclusions.length)) + 12,
);

function centerY(index: number, total: number): number {
  const columnHeight = total * (NODE_H + GAP) - GAP;
  const top = (graphHeight.value - columnHeight) / 2;
  return top + index * (NODE_H + GAP);
}

const claimNodes = computed<Node[]>(() =>
  claims.value.map((conclusion, index) => ({
    id: `claim-${index}`,
    label: conclusion.claimText.length > 22 ? `${conclusion.claimText.slice(0, 22)}…` : conclusion.claimText,
    sub: CLAIM_STATUS_LABELS[conclusion.status] ?? conclusion.status,
    column: 0 as const,
    y: centerY(index, claims.value.length),
  })),
);

const hitNodes = computed<Node[]>(() =>
  hits.value.map((hit, index) => ({
    id: `hit-${index}`,
    label: hit.document.title.length > 24 ? `${hit.document.title.slice(0, 24)}…` : hit.document.title,
    sub: adoptedIds.value.has(hit.document.id)
      ? "本次引用"
      : hit.applicability.applicableForValue ? "命中未采用" : "口径不适配",
    column: 1 as const,
    y: centerY(index, hits.value.length),
  })),
);

const conclusionNodes = computed<Node[]>(() =>
  props.result.conclusions.map((conclusion, index) => ({
    id: `conclusion-${index}`,
    label: CLAIM_STATUS_LABELS[conclusion.status] ?? conclusion.status,
    sub: conclusion.officialValue === null ? "无官方数值" : `官方 ${conclusion.officialValue}`,
    column: 2 as const,
    y: centerY(index, props.result.conclusions.length),
  })),
);

/** 折线路径：同类节点间取中点做两段折线，避免对角长线互相压叠。 */
function path(from: Node, to: Node): string {
  const x1 = from.column * COL_W + 60;
  const x2 = to.column * COL_W;
  const midX = (x1 + x2) / 2;
  return `M ${x1} ${from.y + NODE_H / 2} L ${midX} ${from.y + NODE_H / 2} L ${midX} ${to.y + NODE_H / 2} L ${x2} ${to.y + NODE_H / 2}`;
}

/** 一条主张会连向它的全部引用来源；没有引用就没有线（不画假的溯源）。 */
interface Edge { key: string; path: string; adopted: boolean; }
const edges = computed<Edge[]>(() => {
  const list: Edge[] = [];
  claims.value.forEach((conclusion, claimIndex) => {
    const from = claimNodes.value[claimIndex];
    if (!from) return;
    for (const sourceId of conclusion.citedSourceIds) {
      const hitIndex = hits.value.findIndex((hit) => hit.document.id === sourceId);
      if (hitIndex < 0) continue;
      const to = hitNodes.value[hitIndex];
      if (!to) continue;
      list.push({
        key: `${claimIndex}-${sourceId}`,
        path: path(from, to),
        adopted: adoptedIds.value.has(sourceId),
      });
    }
  });
  return list;
});

const excludedCount = computed(() => props.result.excludedSources.length);
</script>

<template>
  <figure class="source-flow" data-testid="evidence-flow-graph">
    <svg :viewBox="`0 0 ${WIDTH} ${graphHeight}`" role="img" aria-label="证据溯源流向图">
      <g class="source-flow-edges">
        <path
          v-for="edge in edges"
          :key="edge.key"
          :d="edge.path"
          :class="edge.adopted ? 'is-adopted' : 'is-skipped'"
        />
      </g>
      <g
        v-for="node in [...claimNodes, ...hitNodes, ...conclusionNodes]"
        :key="node.id"
        :transform="`translate(${node.column * COL_W}, ${node.y})`"
        class="source-flow-node"
        :class="`is-column-${node.column}`"
      >
        <rect width="176" height="48" rx="8" />
        <text x="12" y="20">{{ node.label }}</text>
        <text x="12" y="36" class="source-flow-sub">{{ node.sub }}</text>
      </g>
    </svg>
    <figcaption>
      左侧是要核对的主张，中间是本次命中的资料，右侧是程序给出的结论。
      实线为结论实际采纳的引用，虚线为命中但未采用的干扰项{{ excludedCount ? `（另排除 ${excludedCount} 条）` : "" }}。
    </figcaption>
  </figure>
</template>
