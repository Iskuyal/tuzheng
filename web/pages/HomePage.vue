<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { sampleCases } from "../../shared/samples.js";
import { evaluateGrowth, toAuditObservation } from "../../shared/audit.js";
import SiteHeader from "../components/SiteHeader.vue";
import GlassButtonIsland from "../components/glass/GlassButtonIsland.vue";
import GlassLinkIsland from "../components/glass/GlassLinkIsland.vue";
import { queueLandingUpload, requestLandingSourceSample } from "../upload-transfer.js";
import { SOURCE_CPI_SAMPLE } from "../../shared/cpi-sample.js";

type StageId = 1 | 2 | 3;
type DemoCardKey = "conflict" | "axis" | "claims" | "source";

interface StageMetaItem {
  id: StageId;
  code: string;
  label: string;
  hint: string;
}

interface DemoCardItem {
  key: DemoCardKey;
  title: string;
  tag: string;
  needsKey: boolean;
  claim: string;
  verdict: string;
  route: string;
  imageUrl?: string;
}

interface CompareRow {
  label: string;
  value: string;
  widthPercent: string;
  tone: "err" | "amber";
}

const CYCLE_INTERVAL_MS = 3400;

const router = useRouter();
const fileInput = ref<HTMLInputElement | null>(null);
const statsEl = ref<HTMLElement | null>(null);
const pickError = ref("");

// 审片仪 3 阶段巡检：悬停或键盘聚焦暂停，点击或方向键切步即手动接管。
const stage = ref<StageId>(1);
const autoPlaying = ref(true);
const loupePaused = ref(false);
const reducedMotion = ref(false);
const progressRun = ref(0);
const readoutDisplay = ref("0.8");
const axisTruncated = ref(true);
const activeDemoKey = ref<DemoCardKey>("axis");
const statsLit = ref(false);
const statDisplays = ref([5, 37, 18]);

const sparkBars = [0.34, 0.42, 0.38, 0.47, 0.5, 0.45, 0.53, 0.52, 0.58, 0.61, 0.59, 0.88];

const stageMeta: StageMetaItem[] = [
  { id: 1, code: "01", label: "读取图上数字", hint: "光学扫读柱高与末月标注" },
  { id: 2, code: "02", label: "圈出配文缺口", hint: "核对「比上月」是否有口径依据" },
  { id: 3, code: "03", label: "对照公开来源", hint: "并排同比 0.8% 与环比 0.2%" }
];

const cpiCompareRows: CompareRow[] = [
  { label: "同比", value: "0.8%", widthPercent: "84%", tone: "err" },
  { label: "环比", value: "0.2%", widthPercent: "21%", tone: "amber" }
];

const conflict = sampleCases.find(sample => sample.id === "conflict")!;
const axis = sampleCases.find(sample => sample.id === "axis-truncated")!;
const conflictClaim = conflict.observation.claims[0]!;
const axisClaim = axis.observation.claims[0]!;
const axisResult = evaluateGrowth({ ...toAuditObservation(axis.observation, axisClaim), confirmed: true });
const conflictResult = evaluateGrowth({ ...toAuditObservation(conflict.observation, conflictClaim), confirmed: true });
const multi = sampleCases.find(sample => sample.id === "multi-claims")!;
const multiClaimRows = multi.observation.claims.map(claim => {
  const missing = [claim.older, claim.newer].filter(point => point.value === null);
  return {
    label: `${claim.metric} +${claim.claimedGrowthPercent}%`,
    status: claim.id === "profit-growth" ? "请核对 2025 年预填值" : missing.length ? `缺 ${missing.map(point => point.period).join("、")}数值` : "双值齐全",
    hit: !missing.length && claim.id !== "profit-growth",
  };
});

const demoCards: DemoCardItem[] = [
  {
    key: "conflict",
    imageUrl: conflict.imageUrl,
    title: "图内矛盾",
    tag: "免密钥",
    needsKey: false,
    claim: conflict.description,
    verdict: conflictResult.summary,
    route: "/audit?sample=conflict&autocheck=1"
  },
  {
    key: "axis",
    imageUrl: axis.imageUrl,
    title: "纵轴截断",
    tag: "免密钥 · 可切基线",
    needsKey: false,
    claim: "80 到 100 万元的增长被画成悬殊落差",
    verdict: `按图中读数验算，${axisResult.formula}。切换基线可查看柱高变化。`,
    route: "/audit?sample=axis-truncated&autocheck=1"
  },
  {
    key: "claims",
    imageUrl: multi.imageUrl,
    title: "多条主张分组核对",
    tag: "免密钥",
    needsKey: false,
    claim: "收入、利润、用户数挤在一张图里",
    verdict: multiClaimRows.map(row => row.label + " " + row.status).join("。"),
    route: "/audit?sample=multi-claims&autocheck=1"
  },
  {
    key: "source",
    title: "公开来源核验",
    tag: "需密钥",
    needsKey: true,
    claim: "配文写「比上月上涨 0.8%」",
    verdict: "对照国家统计局公报：同比 0.8%、环比 0.2%，口径说反。",
    route: `/source-audit?sample=${SOURCE_CPI_SAMPLE.id}`
  }
];

const statsMeta = [
  { target: 5, label: "条冻结基线" },
  { target: 37, label: "份统计局扩展库" },
  { target: 18, label: "张图 · 4 份真实归档" }
];

const isProgressRunning = computed(
  () => autoPlaying.value && !loupePaused.value && !reducedMotion.value
);

const playButtonLabel = computed(() => {
  if (reducedMotion.value) return "减少动效已暂停";
  return autoPlaying.value ? "暂停巡检" : "继续巡检";
});

let cycleTimeout: number | null = null;
let countCancel: (() => void) | null = null;
let statsCancel: (() => void) | null = null;
let statsObserver: IntersectionObserver | null = null;
let motionQuery: MediaQueryList | null = null;

function readReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function runCubicEase(durationMs: number, onStep: (eased: number) => void): () => void {
  if (reducedMotion.value) {
    onStep(1);
    return () => {};
  }
  let rafId: number | null = null;
  let cancelled = false;
  const start = performance.now();
  const tick = (now: number) => {
    if (cancelled) return;
    const t = Math.min(1, (now - start) / durationMs);
    const eased = 1 - Math.pow(1 - t, 3);
    onStep(eased);
    if (t < 1) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
    }
  };
  rafId = requestAnimationFrame(tick);
  return () => {
    cancelled = true;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
}

function animateReadout(): void {
  countCancel?.();
  countCancel = runCubicEase(520, (eased) => {
    readoutDisplay.value = (0.8 * eased).toFixed(1);
  });
}

function animateStats(): void {
  statsCancel?.();
  statsCancel = runCubicEase(760, (eased) => {
    statDisplays.value = statsMeta.map((s) => Math.round(s.target * eased));
  });
}

function clearCycle(): void {
  if (cycleTimeout !== null) {
    window.clearTimeout(cycleTimeout);
    cycleTimeout = null;
  }
}

function scheduleCycle(): void {
  clearCycle();
  if (!isProgressRunning.value) return;
  progressRun.value += 1;
  cycleTimeout = window.setTimeout(() => {
    cycleTimeout = null;
    if (!isProgressRunning.value) return;
    const next: StageId = stage.value === 3 ? 1 : ((stage.value + 1) as StageId);
    selectStage(next, false);
  }, CYCLE_INTERVAL_MS);
}

function selectStage(next: StageId, manual = true): void {
  stage.value = next;
  if (manual) {
    autoPlaying.value = false;
    clearCycle();
  } else {
    scheduleCycle();
  }
  if (next === 1) animateReadout();
}

function onStageKeydown(event: KeyboardEvent, current: StageId): void {
  let target: StageId | null = null;
  if (event.key === "ArrowRight" || event.key === "ArrowDown") {
    target = current === 3 ? 1 : ((current + 1) as StageId);
  } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
    target = current === 1 ? 3 : ((current - 1) as StageId);
  } else if (event.key === "Home") {
    target = 1;
  } else if (event.key === "End") {
    target = 3;
  }
  if (target === null) return;
  event.preventDefault();
  selectStage(target, true);
  const nextTab = document.getElementById(`va-tab-${target}`);
  nextTab?.focus();
}

function toggleAutoPlay(): void {
  if (reducedMotion.value) return;
  autoPlaying.value = !autoPlaying.value;
  if (autoPlaying.value) {
    scheduleCycle();
  } else {
    clearCycle();
  }
}

function setLoupePaused(paused: boolean): void {
  if (loupePaused.value === paused) return;
  loupePaused.value = paused;
  if (paused) {
    clearCycle();
  } else {
    scheduleCycle();
  }
}

function onLoupeFocusOut(event: FocusEvent): void {
  const current = event.currentTarget as HTMLElement | null;
  const next = event.relatedTarget as Node | null;
  if (current && next && current.contains(next)) return;
  setLoupePaused(false);
}

function handleMotionChange(event: MediaQueryListEvent): void {
  reducedMotion.value = event.matches;
  if (event.matches) {
    autoPlaying.value = false;
    clearCycle();
    countCancel?.();
    statsCancel?.();
    readoutDisplay.value = "0.8";
    statsLit.value = true;
    statDisplays.value = statsMeta.map((s) => s.target);
  }
}

// 主按钮进工作台，不自动调用模型。
function onValidate(): void {
  requestLandingSourceSample();
  void router.push({ path: "/source-audit", query: { sample: SOURCE_CPI_SAMPLE.id } });
}

function openDemoCard(card: DemoCardItem): void {
  if (card.key === "source") {
    requestLandingSourceSample();
  }
  void router.push(card.route);
}

function onSwap(): void {
  fileInput.value?.click();
}

function onPickFile(event: Event): void {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0] ?? null;
  pickError.value = "";
  if (!file) return;
  const type = file.type.toLowerCase();
  const okType = type === "image/png" || type === "image/jpeg" || type === "image/webp";
  if (!okType) {
    pickError.value = "只收 PNG、JPEG 或 WebP 截图。";
    if (input) input.value = "";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    pickError.value = "这张图超过 5 MB，请先裁掉空白再试。";
    if (input) input.value = "";
    return;
  }
  queueLandingUpload(file, "audit");
  void router.push({ name: "audit" });
}

onMounted(() => {
  reducedMotion.value = readReducedMotion();
  if (typeof window !== "undefined") {
    motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    motionQuery.addEventListener("change", handleMotionChange);
  }
  if (reducedMotion.value) {
    autoPlaying.value = false;
    readoutDisplay.value = "0.8";
    statsLit.value = true;
    statDisplays.value = statsMeta.map((s) => s.target);
    return;
  }
  animateReadout();
  scheduleCycle();
  if (statsEl.value) {
    statsObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !statsLit.value) {
          statsLit.value = true;
          animateStats();
          statsObserver?.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    statsObserver.observe(statsEl.value);
  }
});

onBeforeUnmount(() => {
  clearCycle();
  countCancel?.();
  statsCancel?.();
  statsObserver?.disconnect();
  motionQuery?.removeEventListener("change", handleMotionChange);
});
</script>

<template>
  <div class="beta-page evidence-room">
    <SiteHeader />
    <main class="beta-main">
      <!-- 首屏：光学审片工作台 -->
      <section class="va-hero" aria-labelledby="beta-title">
        <div class="va-hero-glow" :class="`is-s${stage}`" aria-hidden="true" />
        <div class="va-col va-hero-grid">
          <div class="va-hero-left">
            <p class="va-kicker">
              <span class="va-kicker-dot" aria-hidden="true" />
              光学审片工作台 · 截图即可开始
            </p>
            <h1 id="beta-title" class="va-h1">
              <span class="va-h1-line">核对图表与配文</span>
              <span class="va-h1-line">找出对不上的地方</span>
            </h1>
            <p class="va-lead">
              上传截图，手动核对数字和配文，无需密钥。有公开来源时，还可以进一步核验。
            </p>

            <div class="va-cta-row">
              <GlassButtonIsland
                class="glass-cta glass-cta-primary"
                label="换成我的图"
                icon="upload"
                icon-position="start"
                size="lg"
                material="clear"
                @click="onSwap"
              />
              <RouterLink class="va-replay" to="/source-audit?replay=product-live-2026-10-13">看完整回放 · 免密钥</RouterLink>
              <GlassButtonIsland
                class="glass-cta glass-cta-secondary"
                label="核对这一条 · 需密钥"
                icon="arrow-right"
                size="lg"
                material="tinted"
                @click="onValidate"
              />
              <input
                ref="fileInput"
                class="va-file"
                aria-label="选择自己的图表截图"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                @change="onPickFile"
              />
            </div>
            <p v-if="pickError" class="va-error" role="alert">{{ pickError }}</p>

            <!-- 交互式 3 步控制轨 -->
            <div class="va-track" role="tablist" aria-label="审片步骤切换">
              <button
                v-for="item in stageMeta"
                :id="`va-tab-${item.id}`"
                :key="item.id"
                type="button"
                role="tab"
                :aria-selected="stage === item.id"
                :aria-controls="`va-panel-${item.id}`"
                :tabindex="stage === item.id ? 0 : -1"
                class="va-track-item"
                :class="{ 'is-active': stage === item.id, 'is-passed': stage > item.id }"
                @click="selectStage(item.id, true)"
                @keydown="onStageKeydown($event, item.id)"
              >
                <span class="va-track-code tabular-num">{{ item.code }}</span>
                <span class="va-track-copy">
                  <strong>{{ item.label }}</strong>
                  <small>{{ item.hint }}</small>
                </span>
                <span class="va-track-bar" aria-hidden="true">
                  <i
                    :key="stage === item.id ? `fill-${item.id}-${progressRun}` : `idle-${item.id}`"
                    :class="{ 'is-filling': stage === item.id && isProgressRunning }"
                  />
                </span>
              </button>
            </div>
          </div>

          <!-- 右侧：光学审片仪画布 -->
          <div
            class="va-loupe optical-mat"
            :class="`is-s${stage}`"
            role="group"
            aria-labelledby="beta-claim"
            @mouseenter="setLoupePaused(true)"
            @mouseleave="setLoupePaused(false)"
            @focusin="setLoupePaused(true)"
            @focusout="onLoupeFocusOut"
          >
            <header class="va-loupe-head">
              <div class="va-loupe-meta">
                <span class="va-pill">团队自制示意图</span>
                <span class="va-loupe-src">2025年12月 全国CPI · 进页不自动调模型</span>
              </div>
              <GlassButtonIsland
                class="va-play-btn"
                :label="playButtonLabel"
                size="lg"
                material="clear"
                :disabled="reducedMotion"
                @click="toggleAutoPlay"
              />
            </header>

            <div class="va-claim-banner">
              <span class="va-claim-label">配文宣称</span>
              <p id="beta-claim" class="va-claim-quote">“比上月上涨 0.8%”</p>
            </div>

            <!-- 动态演进视窗 -->
            <div
              :id="`va-panel-${stage}`"
              class="va-viewport"
              role="tabpanel"
              :aria-labelledby="`va-tab-${stage}`"
            >
              <Transition name="va-slide" mode="out-in">
                <div v-if="stage === 1" key="s1" class="va-stage-pane">
                  <div class="va-stage-cap">
                    <span class="va-dot-blue" aria-hidden="true" />
                    步骤 01 · 从截图提取出唯一显著数字
                  </div>
                  <div class="va-readout-row">
                    <div class="va-big-num tabular-num">
                      {{ readoutDisplay }}<span>%</span>
                    </div>
                    <svg class="va-spark" viewBox="0 0 180 68" role="img" aria-label="示意柱形图，不代表逐月统计值">
                      <rect
                        v-for="(bar, idx) in sparkBars"
                        :key="idx"
                        class="va-spark-bar"
                        :class="{ 'is-peak': idx === sparkBars.length - 1 }"
                        :style="{ '--i': idx }"
                        :x="idx * 15"
                        :y="68 - bar * 62"
                        width="9"
                        :height="bar * 62"
                        rx="2.5"
                      />
                    </svg>
                  </div>
                  <p class="va-stage-foot">图上读数：2025 年 12 月全国 CPI 数值为 0.8%，图面未写明对比基期。</p>
                </div>

                <div v-else-if="stage === 2" key="s2" class="va-stage-pane">
                  <div class="va-stage-cap">
                    <span class="va-dot-amber" aria-hidden="true" />
                    步骤 02 · 定位配文中未经图面支撑的口径词
                  </div>
                  <div class="va-ring-box">
                    <svg class="va-ring-svg" viewBox="0 0 320 74" role="img" aria-label="红色实线圈出比上月">
                      <rect class="va-ring-path" x="8" y="10" width="132" height="46" rx="23" />
                      <text class="va-ring-hl" x="74" y="39" text-anchor="middle">比上月</text>
                      <text class="va-ring-rest" x="154" y="39">上涨 0.8%</text>
                    </svg>
                    <div class="va-gap-pill">
                      <span class="va-gap-dot" aria-hidden="true" />
                      缺口：图上没有标明“比上月（环比）”还是“比上年同月（同比）”
                    </div>
                  </div>
                </div>

                <div v-else key="s3" class="va-stage-pane">
                  <div class="va-stage-cap">
                    <span class="va-dot-red" aria-hidden="true" />
                    步骤 03 · 检索公开来源，并排两个口径
                  </div>
                  <div class="va-cmp-bars">
                    <div
                      v-for="row in cpiCompareRows"
                      :key="row.label"
                      class="va-cmp-row"
                      :class="row.tone === 'err' ? 'is-err' : 'is-true'"
                    >
                      <span class="va-cmp-k">{{ row.label }}</span>
                      <span class="va-cmp-track"><i :style="{ '--w': row.widthPercent }" /></span>
                      <span class="va-cmp-v tabular-num">{{ row.value }}</span>
                    </div>
                  </div>
                  <div class="va-verdict-stamp">
                    <strong>核验结论：</strong><span>配文把同比数据误作环比。</span>国家统计局 2026-01-09 公报环比实为 0.2%。
                  </div>
                </div>
              </Transition>
            </div>
          </div>
        </div>
      </section>

      <!-- 中段：四类现场动态对比卡 -->
      <section class="va-section" aria-labelledby="beta-demos-title">
        <div class="va-col">
          <div class="va-sec-head">
            <div>
              <p class="va-kicker">四个示范</p>
              <h2 id="beta-demos-title" class="va-h2">每一类都能自己动手验一遍</h2>
            </div>
            <p class="va-sec-sub">试着切换纵轴起点，或打开样例查看计算过程。</p>
          </div>

          <div class="va-demo-grid">
            <article
              v-for="card in demoCards"
              :key="card.key"
              class="va-demo-card"
              :aria-label="card.title"
              @focusin="activeDemoKey = card.key"
              :class="{ 'is-focus': activeDemoKey === card.key }"
              @mouseenter="activeDemoKey = card.key"
            >
              <div class="va-demo-top">
                <h3>{{ card.title }}</h3>
                <span class="va-tag" :class="{ 'is-amber': card.needsKey }">{{ card.tag }}</span>
              </div>
              <p class="va-demo-claim">{{ card.claim }}</p>

              <!-- 微缩互动示意区 -->
              <div class="va-mini-stage optical-mat">
                <div v-if="card.key === 'conflict'" class="va-mini-conflict">
                  <div class="va-mbar-group">
                    <div class="va-mbar" style="--h: 64%"><span>{{ conflictClaim.older.value }}</span></div>
                    <div class="va-mbar is-accent" style="--h: 80%"><span>{{ conflictClaim.newer.value }}</span></div>
                  </div>
                  <div class="va-mcalc">
                    <span class="va-mcalc-bad">标题：+{{ conflictClaim.claimedGrowthPercent }}%</span>
                    <span class="va-mcalc-ok">实算：+{{ conflictResult.calculatedGrowthPercent }}%</span>
                  </div>
                </div>

                <div v-else-if="card.key === 'axis'" class="va-mini-axis">
                  <div class="va-axis-bars" :class="{ 'is-zero': !axisTruncated }">
                    <div class="va-axis-y tabular-num">
                      <span>100</span>
                      <span>{{ axisTruncated ? "90" : "50" }}</span>
                      <span class="va-axis-base">{{ axisTruncated ? "80" : "0" }}</span>
                    </div>
                    <div class="va-axis-plot">
                      <div class="va-acol">
                        <span class="va-abar-val tabular-num">{{ axisClaim.older.value }}</span>
                        <div class="va-abar a1" :style="{ height: axisTruncated ? '0px' : '57.6px' }" />
                      </div>
                      <div class="va-acol">
                        <span class="va-abar-val tabular-num">{{ axisClaim.newer.value }}</span>
                        <div class="va-abar a2" style="height: 72px" />
                      </div>
                    </div>
                  </div>
                  <GlassButtonIsland
                    class="va-axis-toggle"
                    :label="axisTruncated ? '切回 0 基线对照' : '模拟 80 截断放大'"
                    size="lg"
                    material="tinted"
                    @click="axisTruncated = !axisTruncated"
                  />
                </div>

                <div v-else-if="card.key === 'claims'" class="va-mini-claims">
                  <div
                    v-for="item in multiClaimRows"
                    :key="item.label"
                    class="va-mc-row"
                    :class="item.hit ? 'is-hit' : 'is-miss'"
                  >
                    <span>{{ item.label }}</span>
                    <em>{{ item.status }}</em>
                  </div>
                </div>

                <div v-else class="va-mini-source">
                  <div
                    v-for="row in cpiCompareRows"
                    :key="row.label"
                    class="va-ms-line"
                    :class="{ 'is-amber': row.tone === 'amber' }"
                  >
                    <span>{{ row.label }}</span>
                    <div class="va-ms-bar"><i :style="{ width: row.widthPercent }" /></div>
                    <b class="tabular-num">{{ row.value }}</b>
                  </div>
                </div>
              </div>

              <details v-if="card.imageUrl" class="va-original">
                <summary>查看样例原图</summary>
                <img :src="card.imageUrl" :alt="card.title + '样例原图'" width="960" height="640" loading="lazy" />
              </details>
              <div class="va-demo-foot">
                <p>{{ card.verdict }}</p>
                <GlassButtonIsland
                  class="va-go-btn"
                  :label="card.needsKey ? '打开来源核验样例' : '用这张图核对'"
                  icon="arrow-right"
                  size="lg"
                  material="clear"
                  @click="openDemoCard(card)"
                />
              </div>
            </article>
          </div>
        </div>
      </section>

      <!-- 底段：证据清点矩阵与严格核验边界 -->
      <section ref="statsEl" class="va-section va-section-tail" aria-labelledby="beta-assets-title">
        <div class="va-col">
          <p class="va-kicker">依据与边界</p>
          <h2 id="beta-assets-title" class="va-h2">能拿出来对的是这些，没有来源时不越界</h2>

          <div class="va-stats-grid" :class="{ 'is-lit': statsLit }">
            <div v-for="(stat, sIdx) in statsMeta" :key="stat.label" class="va-stat-card">
              <div class="va-stat-num tabular-num">{{ statDisplays[sIdx] }}</div>
              <div class="va-stat-label">{{ stat.label }}</div>
              <div class="va-dot-matrix" aria-hidden="true">
                <span
                  v-for="i in 40"
                  :key="i"
                  class="va-dot"
                  :class="{ 'is-on': i <= stat.target }"
                  :style="{ '--d': `${(i % 8) * 28 + Math.floor(i / 8) * 36}ms` }"
                />
              </div>
            </div>
          </div>

          <div class="va-tail-bar">
            <div class="va-boundary-pill">
              <span class="va-b-seg is-in">图内检查：仅凭截图</span>
              <span class="va-b-flow" aria-hidden="true" />
              <span class="va-b-seg is-out">来源核验：需公开可溯出处</span>
            </div>
            <div class="va-tail-ctas">
              <GlassLinkIsland
                href="/source-audit"
                label="带来源核验一条"
                icon="arrow-right"
                size="lg"
                material="tinted"
                class-name="glass-cta glass-cta-primary"
                @navigate="router.push"
              />
              <GlassLinkIsland
                href="/audit"
                label="先只做图内检查"
                size="lg"
                material="clear"
                class-name="glass-cta glass-cta-secondary"
                @navigate="router.push"
              />
            </div>
          </div>
        </div>
      </section>
    </main>
  </div>
</template>

<style scoped>
.beta-page {
  min-height: 100vh;
}

.beta-main {
  display: block;
}

.va-col {
  width: min(var(--sk-content-max), calc(100% - 32px));
  margin: 0 auto;
}

@media (min-width: 640px) {
  .va-col {
    width: min(var(--sk-content-max), calc(100% - 48px));
  }
}

.va-hero {
  position: relative;
  overflow: hidden;
  padding: 32px 0 48px;
}

@media (min-width: 760px) {
  .va-hero {
    padding: 56px 0 72px;
  }
}

/* 随审片阶段切换的柔和光学径向光晕，全部取自语义令牌 */
.va-hero-glow {
  position: absolute;
  inset: -120px -10% auto;
  height: 520px;
  pointer-events: none;
  opacity: 0.42;
  transition: var(--sk-t-opacity);
  background: radial-gradient(48% 58% at 72% 38%, color-mix(in srgb, var(--sk-button-solid) 34%, transparent), transparent 72%);
}

.va-hero-glow.is-s2 {
  background: radial-gradient(48% 58% at 72% 38%, color-mix(in srgb, var(--sk-amber) 24%, transparent), transparent 72%);
}

.va-hero-glow.is-s3 {
  background: radial-gradient(48% 58% at 72% 38%, color-mix(in srgb, var(--sk-red) 26%, transparent), transparent 72%);
}

.va-hero-grid {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 32px;
  align-items: center;
}

@media (min-width: 1024px) {
  .va-hero-grid {
    grid-template-columns: minmax(0, 1.02fr) minmax(0, 1fr);
    gap: 48px;
  }
}

.va-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 14px;
  font-size: var(--sk-fs-14);
  line-height: var(--sk-lh-14);
  color: var(--sk-accent-ink);
  letter-spacing: 0.04em;
}

.va-kicker-dot {
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  border-radius: var(--sk-r-pill);
  background: var(--sk-accent-ink);
}

.va-h1 {
  margin: 0;
  font-family: var(--sk-font-display);
  font-size: var(--sk-fs-34);
  line-height: var(--sk-lh-34);
  letter-spacing: var(--sk-ls-34);
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
}

@media (min-width: 640px) {
  .va-h1 {
    font-size: var(--sk-fs-40);
    line-height: var(--sk-lh-40);
    letter-spacing: var(--sk-ls-40);
  }
}

@media (min-width: 1024px) {
  .va-h1 {
    font-size: var(--sk-fs-56);
    line-height: var(--sk-lh-56);
    letter-spacing: var(--sk-ls-56);
  }
}

.va-h1-line {
  display: block;
}

.va-lead {
  margin: 18px 0 0;
  max-width: 34em;
  font-size: var(--sk-fs-17);
  line-height: var(--sk-lh-17);
  color: var(--sk-text-secondary);
}

.va-replay {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  color: var(--sk-text-primary);
  text-underline-offset: 4px;
}

.va-cta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
  margin-top: 26px;
}

.va-cta-row :deep(.glass-cta),
.va-tail-ctas :deep(.glass-cta) {
  padding: 0 24px;
}

.va-cta-row :deep(.glass-cta-primary),
.va-tail-ctas :deep(.glass-cta-primary) {
  background: var(--sk-button-solid);
  color: var(--sk-on-accent);
  font-weight: var(--sk-w-semibold);
}

.va-cta-row :deep(.glass-cta-primary:hover),
.va-tail-ctas :deep(.glass-cta-primary:hover) {
  background: var(--sk-button-solid-hover);
  color: var(--sk-on-accent);
}

.va-cta-row :deep(.glass-cta-secondary),
.va-tail-ctas :deep(.glass-cta-secondary) {
  border: 1px solid var(--sk-line);
  background: var(--sk-bg);
  color: var(--sk-link);
}

.va-cta-row :deep(.glass-cta-secondary:hover),
.va-tail-ctas :deep(.glass-cta-secondary:hover) {
  border-color: var(--sk-link);
  background: var(--sk-bg);
  color: var(--sk-link);
  text-decoration: none;
}

.va-file {
  display: none;
}

.va-error {
  margin-top: 12px;
  color: var(--sk-red);
  font-size: var(--sk-fs-14);
}

/* 3 步交互轨道 */
.va-track {
  display: grid;
  gap: 10px;
  margin-top: 26px;
}

.va-track-item {
  position: relative;
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
  min-height: 54px;
  padding: 12px 14px 16px;
  border: 1px solid var(--sk-line);
  border-radius: var(--sk-r-block);
  background: var(--sk-bg);
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  transition: var(--sk-t-color), var(--sk-t-tap);
}

.va-track-item:hover {
  border-color: var(--sk-line-strong);
}

.va-track-item.is-active {
  border-color: var(--sk-accent-border);
  background: var(--sk-accent-soft);
}

.va-track-code {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--sk-r-pill);
  background: var(--sk-fill-3);
  color: var(--sk-text-primary);
  font-size: var(--sk-fs-12);
  font-weight: var(--sk-w-semibold);
}

.va-track-item.is-active .va-track-code {
  background: var(--sk-button-solid);
  color: var(--sk-on-accent);
}

.va-track-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.va-track-copy strong {
  font-size: var(--sk-fs-14);
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
}

.va-track-copy small {
  font-size: var(--sk-fs-12);
  color: var(--sk-text-secondary);
}

.va-track-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3px;
  background: var(--sk-glass-pill);
}

.va-track-bar > i {
  display: block;
  height: 100%;
  width: 0;
  background: var(--sk-accent-ink);
}

.va-track-item.is-passed .va-track-bar > i {
  width: 100%;
  opacity: 0.45;
}

.va-track-item.is-active .va-track-bar > i {
  width: 0;
}

.va-track-item.is-active .va-track-bar > i.is-filling {
  animation: vaFill 3.4s linear forwards;
}

@keyframes vaFill {
  from { width: 0%; }
  to { width: 100%; }
}

/* 右侧审片仪 */
.va-loupe {
  position: relative;
  overflow: hidden;
  padding: 20px;
  border-radius: var(--sk-r-card);
  border: 1px solid var(--sk-line);
  box-shadow: var(--sk-shadow-float);
  transition: var(--sk-t-color);
}

@media (min-width: 640px) {
  .va-loupe {
    padding: 24px;
  }
}

.va-loupe.is-s2 {
  border-color: var(--sk-amber-border);
}

.va-loupe.is-s3 {
  border-color: var(--sk-red-border);
}

.va-loupe-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.va-loupe-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.va-pill {
  padding: 4px 10px;
  border-radius: var(--sk-r-pill);
  background: var(--sk-accent-soft);
  border: 1px solid var(--sk-accent-border);
  color: var(--sk-accent-ink);
  font-size: var(--sk-fs-12);
  font-weight: var(--sk-w-semibold);
}

.va-loupe-src {
  font-size: var(--sk-fs-12);
  color: var(--sk-text-secondary);
}

.va-loupe-head :deep(.va-play-btn) {
  padding: 0 16px;
  border: 1px solid var(--sk-line);
  background: var(--sk-bg);
  color: var(--sk-text-primary);
  font-size: var(--sk-fs-12);
  font-weight: var(--sk-w-semibold);
}

.va-claim-banner {
  margin-top: 16px;
  padding: 14px 16px;
  border-radius: var(--sk-r-block);
  background: var(--sk-bg);
  border: 1px solid var(--sk-line);
}

.va-claim-label {
  font-size: var(--sk-fs-12);
  color: var(--sk-text-secondary);
}

.va-claim-quote {
  margin: 4px 0 0;
  font-family: var(--sk-font-display);
  font-size: var(--sk-fs-24);
  line-height: var(--sk-lh-24);
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
}

.va-viewport {
  margin-top: 16px;
  min-height: 224px;
  padding: 16px;
  border-radius: var(--sk-r-block);
  background: var(--sk-bg-alt);
  border: 1px solid var(--sk-line-soft);
}

.va-stage-cap {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--sk-fs-14);
  color: var(--sk-text-secondary);
}

.va-dot-blue,
.va-dot-amber,
.va-dot-red {
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  border-radius: var(--sk-r-pill);
}

.va-dot-blue { background: var(--sk-verified); }
.va-dot-amber { background: var(--sk-amber); }
.va-dot-red { background: var(--sk-red); }

.va-readout-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-top: 16px;
}

.va-big-num {
  font-family: var(--sk-font-display);
  font-size: var(--sk-fs-56);
  line-height: var(--sk-lh-56);
  letter-spacing: var(--sk-ls-56);
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
}

@media (min-width: 640px) {
  .va-big-num {
    font-size: var(--sk-fs-80);
    line-height: var(--sk-lh-80);
    letter-spacing: var(--sk-ls-80);
  }
}

.va-big-num span {
  font-size: var(--sk-fs-24);
  margin-left: 4px;
  color: var(--sk-text-secondary);
}

.va-spark {
  width: min(180px, 100%);
  height: 68px;
  overflow: visible;
}

.va-spark-bar {
  fill: var(--sk-fill-3);
  transform-box: fill-box;
  transform-origin: bottom;
  animation: vaBarGrow 0.45s var(--sk-ease) backwards;
  animation-delay: calc(var(--i) * 28ms);
}

.va-spark-bar.is-peak {
  fill: var(--sk-accent-ink);
}

@keyframes vaBarGrow {
  from { transform: scaleY(0.1); opacity: 0.2; }
  to { transform: scaleY(1); opacity: 1; }
}

.va-stage-foot {
  margin: 16px 0 0;
  font-size: var(--sk-fs-14);
  color: var(--sk-text-secondary);
}

.va-ring-box {
  margin-top: 16px;
}

.va-ring-svg {
  width: 100%;
  max-width: 320px;
  height: auto;
  display: block;
}

.va-ring-path {
  fill: var(--sk-red-fill);
  stroke: var(--sk-red);
  stroke-width: 2;
  stroke-dasharray: 360;
  stroke-dashoffset: 360;
  animation: vaDrawRing 0.55s var(--sk-ease) forwards;
}

@keyframes vaDrawRing {
  to { stroke-dashoffset: 0; }
}

.va-ring-hl {
  fill: var(--sk-red);
  font-size: var(--sk-fs-21);
  font-weight: var(--sk-w-semibold);
}

.va-ring-rest {
  fill: var(--sk-text-primary);
  font-size: var(--sk-fs-21);
  font-weight: var(--sk-w-semibold);
}

.va-gap-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
  padding: 8px 12px;
  border-radius: var(--sk-r-block);
  background: var(--sk-amber-fill);
  border: 1px solid var(--sk-amber-border);
  color: var(--sk-amber);
  font-size: var(--sk-fs-14);
}

.va-gap-dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  border-radius: var(--sk-r-pill);
  background: var(--sk-amber);
}

.va-cmp-bars {
  display: grid;
  gap: 14px;
  margin-top: 18px;
}

.va-cmp-row {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) 48px;
  gap: 10px;
  align-items: center;
}

.va-cmp-k {
  font-size: var(--sk-fs-14);
  color: var(--sk-text-secondary);
}

.va-cmp-v {
  font-size: var(--sk-fs-14);
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
  text-align: right;
}

.va-cmp-track {
  height: 12px;
  border-radius: var(--sk-r-pill);
  background: var(--sk-fill-3);
  overflow: hidden;
}

.va-cmp-track > i {
  display: block;
  height: 100%;
  width: var(--w);
  border-radius: var(--sk-r-pill);
  animation: vaBarW 0.55s var(--sk-ease) backwards;
}

.va-cmp-row.is-err .va-cmp-track > i {
  background: var(--sk-red);
}

.va-cmp-row.is-true .va-cmp-track > i {
  background: var(--sk-amber);
  animation-delay: 100ms;
}

@keyframes vaBarW {
  from { width: 0%; }
  to { width: var(--w); }
}

.va-verdict-stamp {
  margin-top: 18px;
  padding: 12px 14px;
  border-radius: var(--sk-r-block);
  background: var(--sk-red-fill);
  border: 1px solid var(--sk-red-border);
  color: var(--sk-text-primary);
  font-size: var(--sk-fs-14);
  animation: vaStamp 0.35s var(--sk-ease) 140ms backwards;
}

.va-verdict-stamp strong {
  font-weight: var(--sk-w-semibold);
}

@keyframes vaStamp {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: none; }
}

.va-slide-enter-active,
.va-slide-leave-active {
  transition: opacity 0.2s var(--sk-ease), transform 0.2s var(--sk-ease);
}

.va-slide-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

.va-slide-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

/* 中段四类对比卡 */
.va-section {
  padding: 48px 0;
  border-top: 1px solid var(--sk-line-soft);
}

@media (min-width: 760px) {
  .va-section {
    padding: 72px 0;
  }
}

.va-sec-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-end;
  gap: 14px;
}

.va-h2 {
  margin: 0;
  font-family: var(--sk-font-display);
  font-size: var(--sk-fs-28);
  line-height: var(--sk-lh-28);
  letter-spacing: var(--sk-ls-28);
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
}

@media (min-width: 760px) {
  .va-h2 {
    font-size: var(--sk-fs-34);
    line-height: var(--sk-lh-34);
    letter-spacing: var(--sk-ls-34);
  }
}

.va-sec-sub {
  margin: 0;
  font-size: var(--sk-fs-14);
  color: var(--sk-text-secondary);
}

.va-demo-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
  margin-top: 28px;
}

@media (min-width: 760px) {
  .va-demo-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.va-demo-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px;
  border-radius: var(--sk-r-card);
  border: 1px solid var(--sk-line);
  background: var(--sk-bg);
  transition: var(--sk-t-color), box-shadow var(--sk-dur-color) var(--sk-ease);
}

.va-demo-card:hover,
.va-demo-card.is-focus {
  border-color: var(--sk-accent-border);
  box-shadow: var(--sk-shadow-md);
}

.va-demo-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.va-demo-top h3 {
  margin: 0;
  font-size: var(--sk-fs-21);
  line-height: var(--sk-lh-21);
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
}

.va-tag {
  padding: 4px 10px;
  border-radius: var(--sk-r-pill);
  background: var(--sk-fill-2);
  border: 1px solid var(--sk-line);
  color: var(--sk-text-secondary);
  font-size: var(--sk-fs-12);
}

.va-tag.is-amber {
  background: var(--sk-amber-fill);
  border-color: var(--sk-amber-border);
  color: var(--sk-amber);
}

.va-demo-claim {
  margin: 0;
  font-size: var(--sk-fs-14);
  color: var(--sk-text-secondary);
}

.va-mini-stage {
  padding: 14px;
  min-height: 126px;
  border-radius: var(--sk-r-block);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}

.va-mini-conflict {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  width: 100%;
  gap: 12px;
}

.va-mbar-group {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  height: 86px;
}

.va-mbar {
  width: 42px;
  height: var(--h);
  border-radius: var(--sk-r-block) var(--sk-r-block) 0 0;
  background: var(--sk-fill-3);
  border: 1px solid var(--sk-line-strong);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 6px;
  font-size: var(--sk-fs-12);
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
}

.va-mbar.is-accent {
  background: var(--sk-accent-soft);
  border-color: var(--sk-accent-ink);
}

.va-mcalc {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.va-mcalc-bad {
  padding: 5px 12px;
  border-radius: var(--sk-r-pill);
  background: var(--sk-red-fill);
  color: var(--sk-red);
  font-size: var(--sk-fs-14);
  font-weight: var(--sk-w-semibold);
}

.va-mcalc-ok {
  padding: 5px 12px;
  border-radius: var(--sk-r-pill);
  background: var(--sk-accent-soft);
  color: var(--sk-accent-ink);
  font-size: var(--sk-fs-14);
  font-weight: var(--sk-w-semibold);
}

.va-mini-axis {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 12px;
}

.va-axis-bars {
  display: flex;
  align-items: stretch;
  gap: 8px;
  height: 96px;
}

.va-axis-y {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  font-size: var(--sk-fs-12);
  line-height: var(--sk-lh-12);
  color: var(--sk-text-secondary);
  text-align: right;
}

.va-axis-base {
  color: var(--sk-amber);
  font-weight: var(--sk-w-semibold);
}

.va-axis-plot {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  height: 96px;
  padding-left: 10px;
  border-left: 1.5px solid var(--sk-line-strong);
  border-bottom: 1.5px solid var(--sk-line-strong);
}

.va-acol {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  height: 100%;
}

.va-abar-val {
  font-size: var(--sk-fs-12);
  line-height: var(--sk-lh-12);
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
}

.va-abar {
  width: 34px;
  border-radius: var(--sk-r-block) var(--sk-r-block) 0 0;
  transition: height 0.45s var(--sk-ease);
}

.va-abar.a1 {
  background: var(--sk-amber-fill);
  /* 截断基线与首期数值相等时，描边也不能撑出额外柱高。 */
  box-shadow: inset 0 0 0 1px var(--sk-amber);
}

.va-abar.a2 {
  background: var(--sk-accent-soft);
  border: 1px solid var(--sk-accent-ink);
}

.va-mini-axis :deep(.va-axis-toggle) {
  padding: 0 16px;
  border: 1px solid var(--sk-amber-border);
  background: var(--sk-amber-fill);
  color: var(--sk-amber);
  font-size: var(--sk-fs-12);
  font-weight: var(--sk-w-semibold);
}

.va-mini-claims {
  display: grid;
  gap: 8px;
  width: 100%;
}

.va-mc-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 12px;
  border-radius: var(--sk-r-pill);
  font-size: var(--sk-fs-14);
}

.va-mc-row.is-hit {
  background: var(--sk-accent-soft);
  color: var(--sk-text-primary);
}

.va-mc-row.is-hit em {
  font-style: normal;
  font-weight: var(--sk-w-semibold);
  color: var(--sk-accent-ink);
}

.va-mc-row.is-miss {
  background: var(--sk-red-fill);
  color: var(--sk-text-primary);
}

.va-mc-row.is-miss em {
  font-style: normal;
  font-weight: var(--sk-w-semibold);
  color: var(--sk-red);
}

.va-mini-source {
  display: grid;
  gap: 12px;
  width: 100%;
}

.va-ms-line {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) 44px;
  align-items: center;
  gap: 10px;
  font-size: var(--sk-fs-14);
  color: var(--sk-text-secondary);
}

.va-ms-line b {
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
  text-align: right;
}

.va-ms-bar {
  height: 10px;
  border-radius: var(--sk-r-pill);
  background: var(--sk-fill-3);
  overflow: hidden;
}

.va-ms-bar > i {
  display: block;
  height: 100%;
  border-radius: var(--sk-r-pill);
  background: var(--sk-red);
}

.va-ms-line.is-amber .va-ms-bar > i {
  background: var(--sk-amber);
}

.va-original summary {
  display: flex;
  align-items: center;
  min-height: 44px;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 4px;
}
.va-original img { display: block; width: 100%; height: auto; }
.va-demo-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: auto;
}

.va-demo-foot p {
  margin: 0;
  flex: 1 1 180px;
  font-size: var(--sk-fs-14);
  color: var(--sk-text-secondary);
}

.va-demo-foot :deep(.va-go-btn) {
  padding: 0 16px;
  border: 1px solid var(--sk-line);
  background: var(--sk-fill-2);
  color: var(--sk-link);
  font-size: var(--sk-fs-14);
  font-weight: var(--sk-w-semibold);
}

/* 底部证据清点矩阵 */
.va-stats-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
  margin-top: 28px;
}

@media (min-width: 760px) {
  .va-stats-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.va-stat-card {
  padding: 22px;
  border-radius: var(--sk-r-card);
  border: 1px solid var(--sk-line);
  background: var(--sk-bg);
}

.va-stat-num {
  font-family: var(--sk-font-display);
  font-size: var(--sk-fs-48);
  line-height: var(--sk-lh-48);
  letter-spacing: var(--sk-ls-48);
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
}

.va-stat-label {
  margin-top: 6px;
  font-size: var(--sk-fs-14);
  color: var(--sk-text-secondary);
}

.va-dot-matrix {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 6px;
  margin-top: 16px;
}

.va-dot {
  height: 12px;
  border-radius: var(--sk-r-pill);
  background: var(--sk-fill-3);
}

.va-dot.is-on {
  background: var(--sk-accent-ink);
}

.va-stats-grid.is-lit .va-dot.is-on {
  animation: vaDotPop 0.42s var(--sk-ease) backwards;
  animation-delay: var(--d);
}

@keyframes vaDotPop {
  from { opacity: 0.25; transform: scale(0.8); }
  to { opacity: 1; transform: scale(1); }
}

.va-tail-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px 20px;
  margin-top: 32px;
  padding: 16px;
  border-radius: var(--sk-r-card);
  border: 1px solid var(--sk-line);
  background: var(--sk-bg);
}

@media (min-width: 640px) {
  .va-tail-bar {
    padding: 20px 24px;
  }
}

.va-boundary-pill {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.va-b-seg {
  padding: 6px 12px;
  border-radius: var(--sk-r-pill);
  font-size: var(--sk-fs-14);
}

.va-b-seg.is-in {
  background: var(--sk-accent-soft);
  color: var(--sk-accent-ink);
  border: 1px solid var(--sk-accent-border);
}

.va-b-seg.is-out {
  background: var(--sk-fill-2);
  color: var(--sk-text-secondary);
  border: 1px solid var(--sk-line);
}

.va-b-flow {
  width: 36px;
  height: 2px;
  background: repeating-linear-gradient(90deg, var(--sk-accent-ink) 0 6px, transparent 6px 12px);
}

.va-tail-ctas {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  max-width: 100%;
}

@media (prefers-reduced-motion: reduce) {
  .va-ring-path {
    stroke-dashoffset: 0;
  }
}
</style>
