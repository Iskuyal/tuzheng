<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import type { SourceInvestigationResult, ToolTraceEvent } from "../../shared/source-audit.js";

/**
 * 调查时间线：把编排器真实推进的每一步按阶段摊开。
 * 实时态显示流式事件与工具预算；回放态支持 0.6s/步 的逐步演播，零模型调用。
 */
const props = defineProps<{
  /** 已完成的结果；为空表示正在实时调查。 */
  result?: SourceInvestigationResult | null;
  /** 实时阶段的胶囊；没有流式事件时为空。 */
  liveStage?: string | null;
  /** 实时事件（tool-call / tool-result），由页面从 SSE 收集。 */
  liveEvents?: ToolTraceEvent[];
  /** 当前已用工具次数与预算。 */
  used?: number;
  budget?: number;
  /** 是否处于历史回放态。 */
  replay?: boolean;
  busy?: boolean;
}>();

const PLAY_STEP_MS = 600;
const STAGE_ORDER = ["planning", "searching", "comparing", "clarifying", "verifying", "done"] as const;
const STAGE_LABELS: Record<string, string> = {
  planning: "规划主张",
  searching: "检索资料",
  comparing: "比对数值口径",
  clarifying: "请求补充",
  verifying: "校验引用",
  done: "完成",
  error: "失败",
};

const playing = ref(false);
const revealed = ref<number | null>(null);
let timer: number | null = null;

const events = computed<ToolTraceEvent[]>(() => props.liveEvents?.length ? props.liveEvents : props.result?.trace ?? []);
const visibleCount = computed(() => revealed.value === null ? events.value.length : Math.min(revealed.value, events.value.length));
const visibleEvents = computed(() => events.value.slice(0, visibleCount.value));
const canPlay = computed(() => !props.busy && events.value.length > 0);
const playDone = computed(() => revealed.value !== null && revealed.value >= events.value.length);
const currentStage = computed(() => {
  if (props.liveStage) return props.liveStage;
  if (props.busy) return "planning";
  if (props.result) return "done";
  return null;
});
const finalUsed = computed(() => props.result?.toolCallsUsed ?? props.used ?? 0);
const budget = computed(() => props.budget ?? 6);

function stopTimer(): void {
  if (timer !== null) {
    window.clearInterval(timer);
    timer = null;
  }
  playing.value = false;
}

/** 逐步演播：每 0.6 秒放出一条轨迹，不触发任何模型调用。 */
function play(): void {
  if (!canPlay.value) return;
  stopTimer();
  playing.value = true;
  revealed.value = 0;
  timer = window.setInterval(() => {
    const next = (revealed.value ?? 0) + 1;
    revealed.value = next;
    if (next >= events.value.length) stopTimer();
  }, PLAY_STEP_MS);
}

function showAll(): void {
  stopTimer();
  revealed.value = null;
}

onBeforeUnmount(stopTimer);
watch(() => props.busy, (busy) => { if (busy) stopTimer(); });
</script>

<template>
  <section class="source-timeline" aria-label="调查过程时间线" data-testid="investigation-timeline">
    <header class="source-timeline-head">
      <h3>调查过程</h3>
      <p class="source-timeline-budget" data-testid="timeline-budget">
        已用工具 <strong>{{ finalUsed }}</strong> / {{ budget }} 次
      </p>
    </header>

    <ol class="source-timeline-stages" aria-label="阶段进度">
      <li
        v-for="stage in STAGE_ORDER"
        :key="stage"
        :class="{ 'is-done': currentStage === 'done' || STAGE_ORDER.indexOf(currentStage as never) > STAGE_ORDER.indexOf(stage), 'is-current': currentStage === stage }"
      >
        {{ STAGE_LABELS[stage] }}
      </li>
    </ol>

    <div v-if="canPlay" class="source-timeline-controls">
      <button type="button" class="room-button secondary" data-testid="timeline-play" @click="play" :disabled="playing">
        {{ playing ? "演播中…" : "逐步演播过程" }}
      </button>
      <button type="button" class="room-button secondary" data-testid="timeline-show-all" @click="showAll">
        立即展示全貌
      </button>
      <span v-if="playDone" class="source-timeline-note" role="status">演播完成（每步 0.6 秒，未调用模型）</span>
    </div>

    <ol v-if="visibleEvents.length" class="source-timeline-events" data-testid="timeline-events">
      <li v-for="(event, index) in visibleEvents" :key="`${event.round}-${event.order}-${index}`">
        <span class="source-timeline-round">第 {{ event.round }} 轮</span>
        <strong>{{ event.tool }}</strong>
        <span class="source-timeline-status" :class="`is-${event.status}`">{{ event.status === "ok" ? "完成" : event.status === "rejected" ? "未执行" : "失败" }}</span>
        <p class="source-timeline-detail">{{ event.detail }}</p>
        <p v-if="event.resultSummary" class="source-timeline-result">结果：{{ event.resultSummary }}</p>
      </li>
    </ol>
    <p v-else class="source-timeline-empty" role="status">
      {{ busy ? "正在等待模型返回第一步…" : "这次核验没有留下工具轨迹。" }}
    </p>
  </section>
</template>
