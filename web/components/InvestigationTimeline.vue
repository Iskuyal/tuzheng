<script setup lang="ts">
/**
 * 核验过程时间线：一支组件两种用法。
 * - 实时：服务端每发一条事件，这里就多一行，正在做的那一步带脉动。
 * - 回放：只吃已经发生完的事件，靠「逐步演播」把过程重放一遍，不发任何请求。
 *
 * 无障碍：整个列表是 role="log" + aria-live="polite"，但脉动与进度条都用文字兜底，
 * 关掉动画（prefers-reduced-motion）也读得懂。
 */
import { computed, onBeforeUnmount, ref, watch } from "vue";
import GlassButtonIsland from "./glass/GlassButtonIsland.vue";

import {
  STAGE_LABELS,
  STAGE_METER_LABELS,
  STAGE_ORDER,
  type StreamEvent,
  type TimelineState,
  buildTimelineSummary,
  stageMeterIndex,
} from "../investigation-events.js";

const props = withDefaults(
  defineProps<{
    /** live 吃实时事件；replay 吃已经收完的事件。 */
    mode?: "live" | "replay";
    state: TimelineState;
    /** 实时态：正在等模型，脉动与取消按钮才出现。 */
    busy?: boolean;
    /**
     * 是否允许取消。不传就跟着 busy 走（正在核验才给取消）；
     * 页面要自己控制（例如已经拿到流、但服务端说不能再中断）时可以显式传 false。
     */
    canCancel?: boolean;
    /** 回放态：用户还没点演播时显示「逐步演播过程」。 */
    replayEvents?: StreamEvent[];
    replayFinished?: boolean;
    /**
     * 核验结束后是否允许把步骤明细收成一条摘要。
     * 页面要「结论下面只留一条摘要，点开才看全过程」时传 true；默认展开，谁也不必猜。
     */
    collapsible?: boolean;
  }>(),
  {
    mode: "live",
    busy: false,
    canCancel: undefined,
    replayEvents: () => [],
    replayFinished: false,
    collapsible: false,
  },
);

const emit = defineEmits<{ cancel: [] }>();

const PLAY_INTERVAL_MS = 600;

const playing = ref(false);
const playedCount = ref(0);
const timer = ref<ReturnType<typeof setInterval> | null>(null);

/**
 * 演播的计量单位是「步」，不是「事件」：一条工具调用会带来 call、result 两条事件，
 * 若按事件走，读者眼里会一次跳两行、演播也提前结束。
 */
const replaySteps = computed(() => props.state.steps.length);
const visibleCount = computed(() => {
  if (props.mode !== "replay") return Number.POSITIVE_INFINITY;
  // 回放态先什么都不铺，等读者自己按下演播；否则「从 3 行变 1 行」像是内容丢了。
  return Math.min(playedCount.value, replaySteps.value);
});
const playingDone = computed(
  () => props.mode === "replay" && replaySteps.value > 0 && playedCount.value >= replaySteps.value,
);
/** 还没开始演播：回放态需要一句引导，而不是「还没有开始核验」。 */
const awaitingPlay = computed(
  () => props.mode === "replay" && replaySteps.value > 0 && !playing.value && playedCount.value === 0,
);

function clearTimer(): void {
  if (timer.value !== null) {
    clearInterval(timer.value);
    timer.value = null;
  }
}

function stopPlay(): void {
  clearTimer();
  playing.value = false;
}

function startPlay(): void {
  if (replaySteps.value === 0) return;
  // 演播必须先看得见明细，否则按钮点了、画面却仍是收起的摘要。
  collapsed.value = false;
  clearTimer();
  // 从头演；已经演完再点一次就是重播。
  playedCount.value = 0;
  playing.value = true;
  timer.value = setInterval(() => {
    if (playedCount.value >= replaySteps.value) {
      clearTimer();
      playing.value = false;
      return;
    }
    playedCount.value += 1;
  }, PLAY_INTERVAL_MS);
}

function togglePlay(): void {
  if (playing.value) {
    stopPlay();
    return;
  }
  startPlay();
}

function replayAll(): void {
  stopPlay();
  collapsed.value = false;
  playedCount.value = replaySteps.value;
}

onBeforeUnmount(clearTimer);
watch(
  () => props.mode,
  () => {
    stopPlay();
    playedCount.value = 0;
  },
);

const meterIndex = computed(() => stageMeterIndex(props.state.stage));
const budgetPercent = computed(() => {
  const { used, total } = visibleBudget.value;
  if (!total) return 0;
  return Math.min(100, Math.round((used / total) * 100));
});
const summary = computed(() => buildTimelineSummary(props.state));
const isError = computed(() => props.state.stage === "error" || props.state.error !== null);
const showCancel = computed(() => props.canCancel ?? props.busy);
const isEmpty = computed(() => props.state.steps.length === 0);

/** 结束后收起明细：默认展开，只有页面显式要求可收起、且确实跑完了，才把开关摆出来。 */
const collapsed = ref(false);
const canCollapse = computed(() => props.collapsible && props.state.final !== null && !props.busy);
watch(
  () => props.state.final,
  (final) => {
    if (final && props.collapsible) collapsed.value = true;
  },
  // 打开页面时结果可能已经在手上（历史回放、刷新后恢复），这时也要先收起明细。
  { immediate: true },
);

const steps = computed(() => {
  if (!Number.isFinite(visibleCount.value)) return props.state.steps;
  return props.state.steps.slice(0, visibleCount.value);
});
/** 演播时预算要跟着演，不能一上来就显示「已用 6 / 6」。 */
const visibleBudget = computed(() => {
  if (!Number.isFinite(visibleCount.value)) return props.state.budget;
  const calls = props.state.steps
    .slice(0, visibleCount.value)
    .filter((step) => step.kind === "tool-call").length;
  return { used: Math.min(props.state.budget.total, calls), total: props.state.budget.total };
});

function formatOffset(at: number): string {
  if (!Number.isFinite(at) || at < 0) return "0.0 秒";
  return (at / 1000).toFixed(1) + " 秒";
}

function formatDuration(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "";
  if (ms < 1000) return Math.max(1, Math.round(ms)) + " 毫秒";
  return (ms / 1000).toFixed(1) + " 秒";
}

function stepStatusLabel(status: string): string {
  if (status === "done") return "已完成";
  if (status === "error") return "未成功";
  return "进行中";
}

const stageAriaLabel = computed(() => {
  if (props.state.error) return "核验出错：" + props.state.error.message;
  if (props.state.final) return "核验已完成";
  if (props.state.stage) return "当前阶段：" + props.state.stageLabel;
  return "还没有开始核验";
});

const replayButtonLabel = computed(() => {
  if (playing.value) return "暂停演播";
  if (playingDone.value) return "重播过程";
  if (playedCount.value > 0) return "继续演播过程";
  return "逐步演播过程（0.6 秒 / 步）";
});
</script>

<template>
  <section class="live-timeline" :class="{ 'is-busy': busy, 'is-error': isError }" aria-labelledby="live-timeline-heading">
    <header class="live-timeline-head">
      <div class="live-timeline-titles">
        <p class="live-timeline-kicker">核验过程</p>
        <h3 id="live-timeline-heading" class="live-timeline-title">{{ stageAriaLabel }}</h3>
      </div>
      <p class="live-timeline-budget-text">
        已用 {{ visibleBudget.used }} / {{ visibleBudget.total }} 次工具调用
      </p>
    </header>

    <div
      class="live-timeline-budget"
      role="progressbar"
      aria-label="工具调用预算"
      aria-valuemin="0"
      :aria-valuemax="visibleBudget.total"
      :aria-valuenow="visibleBudget.used"
      :aria-valuetext="'已用 ' + visibleBudget.used + ' / ' + visibleBudget.total + ' 次工具调用'"
    >
      <span class="live-timeline-budget-fill" :style="{ width: budgetPercent + '%' }" />
    </div>

    <ol class="live-timeline-stages" aria-label="核验阶段">
      <li
        v-for="(stage, index) in STAGE_ORDER"
        :key="stage"
        class="live-timeline-stage"
        :class="{
          'is-current': meterIndex === index,
          'is-past': meterIndex > index,
          'is-error': isError && meterIndex === index,
        }"
      >
        <span class="live-timeline-stage-label">{{ STAGE_METER_LABELS[stage] }}</span>
      </li>
    </ol>

    <p v-if="mode === 'replay' && replaySteps > 0" class="live-timeline-replay-actions">
      <GlassButtonIsland
        class="live-timeline-button"
        material="tinted"
        :label="replayButtonLabel"
        size="lg"
        @click="togglePlay"
      />
      <GlassButtonIsland
        class="live-timeline-button secondary"
        :disabled="playingDone && !playing"
        label="立即展示全貌"
        size="lg"
        @click="replayAll"
      />
      <span v-if="playingDone && !playing" class="live-timeline-replay-note" role="status">演播完毕</span>
      <span v-else-if="playing" class="live-timeline-replay-note" role="status">
        正在演播，{{ playedCount }} / {{ replaySteps }} 步
      </span>
    </p>

    <div
      v-if="!(canCollapse && collapsed)"
      class="live-timeline-log"
      role="log"
      aria-live="polite"
      aria-atomic="false"
      :aria-label="'核验步骤记录，共 ' + state.steps.length + ' 条'"
    >
      <p v-if="isEmpty" class="live-timeline-empty">还没有开始核验</p>
      <p v-else-if="awaitingPlay" class="live-timeline-empty">
        这次核验已经结束。按下面的「逐步演播过程」，可以一步步看它当初怎么查的。
      </p>
      <ol v-else class="live-timeline-steps">
        <li
          v-for="step in steps"
          :key="step.id"
          class="live-timeline-step"
          :class="'is-' + step.status"
        >
          <span class="live-timeline-dot" aria-hidden="true">
            <span v-if="step.status === 'done'" class="live-timeline-check">✓</span>
            <span v-else-if="step.status === 'error'" class="live-timeline-cross">!</span>
          </span>
          <div class="live-timeline-step-body">
            <p class="live-timeline-step-head">
              <span class="live-timeline-step-label">{{ step.label }}</span>
              <span class="sr-only">，{{ stepStatusLabel(step.status) }}</span>
              <span class="live-timeline-step-time">{{ formatOffset(step.at) }}</span>
            </p>
            <p v-if="step.detail" class="live-timeline-step-detail">{{ step.detail }}</p>
            <p v-if="step.durationMs !== null" class="live-timeline-step-duration">
              用时 {{ formatDuration(step.durationMs) }}
            </p>
          </div>
        </li>
      </ol>
    </div>

    <p v-if="state.error" class="live-timeline-error" role="alert">
      {{ state.error.message }}
      <span class="live-timeline-error-code">（{{ state.error.code }}）</span>
    </p>

    <footer class="live-timeline-foot">
      <div v-if="state.final" class="live-timeline-foot-summary">
        <p class="live-timeline-summary">{{ summary }}</p>
        <GlassButtonIsland
          v-if="canCollapse"
          class="live-timeline-link"
          :label="collapsed ? '展开完整过程' : '收起过程明细'"
          size="lg"
          @click="collapsed = !collapsed"
        />
      </div>
      <GlassButtonIsland
        v-if="showCancel"
        class="live-timeline-button secondary"
        label="取消这次核验"
        size="lg"
        @click="emit('cancel')"
      />
    </footer>
  </section>
</template>

<style scoped>
.live-timeline {
  --lt-ink: var(--sk-text-primary);
  --lt-muted: var(--sk-text-secondary);
  --lt-line: var(--sk-line);
  --lt-paper: var(--sk-bg);
  --lt-red: var(--sk-red);
  --lt-teal-pale: var(--sk-fill-2);
  display: grid;
  gap: 12px;
  padding: 20px 22px;
  border: 1px solid var(--lt-line);
  border-radius: var(--sk-r-card);
  background: var(--lt-paper);
  color: var(--lt-ink);
  font-size: 14px;
  line-height: 20px;
  letter-spacing: -0.224px;
}

.live-timeline-head {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  align-items: baseline;
  justify-content: space-between;
}
.live-timeline-titles { display: grid; gap: 2px; min-width: 0; }
.live-timeline-kicker {
  margin: 0;
  color: var(--lt-muted);
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
}
.live-timeline-title {
  margin: 0;
  color: var(--lt-ink);
  font-size: 17px;
  font-weight: 600;
  line-height: 25px;
  letter-spacing: -0.374px;
  overflow-wrap: anywhere;
}
.live-timeline-budget-text {
  margin: 0;
  color: var(--lt-muted);
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  white-space: nowrap;
}
.live-timeline.is-busy .live-timeline-title { color: var(--lt-ink); }

.live-timeline-budget {
  position: relative;
  height: 6px;
  border-radius: var(--sk-r-pill);
  background: var(--sk-fill-3);
  overflow: hidden;
}
.live-timeline-budget-fill {
  display: block;
  height: 100%;
  border-radius: var(--sk-r-pill);
  background: var(--sk-link);
}

.live-timeline-stages {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.live-timeline-stage {
  position: relative;
  padding: 5px 4px 5px 14px;
  color: var(--lt-muted);
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  white-space: nowrap;
}
.live-timeline-stage::before {
  content: "";
  position: absolute;
  left: 0;
  top: 50%;
  width: 6px;
  height: 6px;
  margin-top: -3px;
  border: 1px solid var(--sk-line-strong);
  border-radius: var(--sk-r-round);
  background: transparent;
}
.live-timeline-stage.is-past { color: var(--lt-ink); }
.live-timeline-stage.is-past::before { border-color: var(--lt-ink); background: var(--lt-ink); }
.live-timeline-stage.is-current { color: var(--lt-ink); font-weight: var(--sk-w-semibold); }
.live-timeline-stage.is-current::before { border-color: var(--lt-ink); background: var(--lt-ink); }
.live-timeline-stage.is-error { color: var(--lt-red); }
.live-timeline-stage.is-error::before { border-color: var(--lt-red); background: var(--lt-red); }

.live-timeline-replay-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  margin: 0;
}
.live-timeline-button {
  min-height: var(--sk-touch);
  padding: 9px 18px;
  border: 1px solid var(--sk-invert-bg);
  border-radius: var(--sk-r-pill);
  background: var(--sk-invert-bg);
  color: var(--sk-invert-text);
  font-family: var(--sk-font-text);
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  letter-spacing: -0.224px;
  cursor: pointer;
  transition: var(--sk-t-color), var(--sk-t-opacity);
}
.live-timeline-button:hover { opacity: 0.84; }
.live-timeline-button.secondary {
  border-color: var(--sk-line-strong);
  background: var(--sk-bg);
  color: var(--lt-ink);
}
.live-timeline-button.secondary:hover { opacity: 1; background: var(--lt-teal-pale); }
.live-timeline-button:focus-visible { outline: 2px solid var(--sk-focus); outline-offset: 3px; }
.live-timeline-replay-note { color: var(--lt-muted); font-size: 12px; line-height: 16px; letter-spacing: -0.12px; }

.live-timeline-log { min-height: 0; }
.live-timeline-empty {
  margin: 0;
  padding: 10px 0;
  color: var(--lt-muted);
  font-size: 14px;
  line-height: 20px;
  letter-spacing: -0.224px;
}
.live-timeline-steps {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.live-timeline-step {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  gap: 10px;
  padding: 8px 0;
  border-top: 1px solid var(--lt-line);
}
.live-timeline-step:first-child { border-top: 0; }

.live-timeline-dot {
  position: relative;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  margin-top: 2px;
  border: 1.5px solid var(--sk-line-strong);
  border-radius: var(--sk-r-round);
  color: var(--sk-invert-text);
  font-size: 12px;
  line-height: 1;
}
.live-timeline-step.is-done .live-timeline-dot { border-color: var(--sk-invert-bg); background: var(--sk-invert-bg); color: var(--sk-invert-text); }
.live-timeline-step.is-error .live-timeline-dot { border-color: var(--lt-red); background: var(--sk-red-fill); color: var(--lt-red); }
.live-timeline-step.is-active .live-timeline-dot { border-color: var(--lt-ink); }
.live-timeline-step.is-active .live-timeline-dot::after {
  content: "";
  position: absolute;
  inset: -4px;
  border: 1.5px solid var(--lt-ink);
  border-radius: var(--sk-r-round);
  opacity: 0.5;
  animation: live-timeline-pulse 1.6s ease-out infinite;
}
.live-timeline-check, .live-timeline-cross { display: block; }

.live-timeline-step-body { display: grid; gap: 2px; min-width: 0; }
.live-timeline-step-head {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  align-items: baseline;
  margin: 0;
}
.live-timeline-step-label { color: var(--lt-ink); font-size: 14px; font-weight: 600; line-height: 20px; letter-spacing: -0.224px; overflow-wrap: anywhere; }
.live-timeline-step-time { color: var(--lt-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.live-timeline-step-detail {
  margin: 0;
  color: var(--lt-muted);
  font-size: 14px;
  line-height: 20px;
  letter-spacing: -0.224px;
  overflow-wrap: anywhere;
}
.live-timeline-step-duration { margin: 0; color: var(--lt-muted); font-size: 12px; line-height: 16px; letter-spacing: -0.12px; }

.live-timeline-error {
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--sk-red-border);
  border-radius: var(--sk-r-block);
  background: var(--sk-red-fill);
  color: var(--lt-red);
  font-size: 14px;
  line-height: 20px;
}
.live-timeline-error-code { color: var(--lt-muted); font-size: 12px; }

.live-timeline-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
}
.live-timeline-foot-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  min-width: 0;
}
.live-timeline-summary {
  margin: 0;
  padding: 6px 12px;
  border: 1px solid var(--lt-line);
  border-radius: var(--sk-r-pill);
  color: var(--lt-ink);
  font-size: 12px;
  line-height: 16px;
  letter-spacing: -0.12px;
  overflow-wrap: anywhere;
}
.live-timeline-link {
  min-height: var(--sk-touch);
  padding: 0 4px;
  border: 0;
  background: none;
  color: var(--sk-link);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 4px;
  cursor: pointer;
}
.live-timeline-link:hover { color: var(--lt-ink); }
.live-timeline-link:focus-visible {
  outline: 2px solid var(--sk-focus);
  outline-offset: 2px;
  border-radius: var(--sk-r-tight);
}

@keyframes live-timeline-pulse {
  0% { transform: scale(0.8); opacity: 0.55; }
  100% { transform: scale(1.5); opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .live-timeline-step.is-active .live-timeline-dot::after { animation: none; opacity: 0.35; }
}

@media (max-width: 479px) {
  .live-timeline { padding: 16px 14px; }
  .live-timeline-stages { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 2px; }
  .live-timeline-stage { font-size: 12px; padding-left: 12px; }
  .live-timeline-button { width: 100%; }
}
</style>
