<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import SiteHeader from "../components/SiteHeader.vue";
import GlassButtonIsland from "../components/glass/GlassButtonIsland.vue";
import GlassLinkIsland from "../components/glass/GlassLinkIsland.vue";
import { queueLandingUpload } from "../upload-transfer.js";
import { SOURCE_CPI_SAMPLE } from "../../shared/cpi-sample.js";

const router = useRouter();

const stageEl = ref<HTMLElement | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);

// 滚动推进到第几帧（1–3）。三帧叠在同一格里，只切换可见的那一帧，卡片高度全程不变。
const frameStep = ref(1);
const pickError = ref("");

const sparkBars = [0.34, 0.42, 0.38, 0.47, 0.5, 0.45, 0.53, 0.52, 0.58, 0.61, 0.59, 0.66];

const steps = [
  { title: "放入图表与配文", text: "把截图和它上面那句话一起放进来。" },
  { title: "逐条看清依据", text: "图上能算的先算，缺的那句话直接指出来。" },
  { title: "带着依据继续", text: "结论旁边留着出处，可以原样带走。" }
];

const demos = [
  {
    key: "conflict",
    title: "图内矛盾",
    rule: "图上 80 万改成 100 万，标题写增长 40%。",
    result: "按图上数字算是 25%，差 15 个点。",
    note: "两根柱标 80 与 100，按图算是 25%；配文写的 40% 在图上找不到。",
    keyed: false
  },
  {
    key: "axis",
    title: "纵轴截断",
    rule: "纵轴从 80 起，柱子只画差值那一段。",
    result: "80 到 100 的 25%，被画成了一眼的陡增。",
    note: "轴底从 80 起，82 与 100 差 20 个单位，占满整幅纵轴。",
    keyed: false
  },
  {
    key: "claims",
    title: "多条主张分组核对",
    rule: "收入、利润、用户数挤在同一条配文里。",
    result: "拆成三条，各自对上图上的位置。",
    note: "一句话带了三条主张，只有收入能在图上找到对应柱，另两条是空的。",
    keyed: false
  },
  {
    key: "source",
    title: "来源核验",
    rule: "公开来源写的是同比 0.8%、环比 0.2%。",
    result: "配文把同比说成了环比。",
    note: "0.8% 是同比、0.2% 是环比；「比上月」对应的是短的那条 0.2%。",
    keyed: true
  }
];

const stats = [
  { value: "5", label: "条冻结基线" },
  { value: "37", label: "份扩展方志库" },
  { value: "18", label: "张图，来自 4 份真实归档" }
];

const openDemo = ref<string | null>(null);

function toggleDemo(key: string): void {
  openDemo.value = openDemo.value === key ? null : key;
}

let revealObserver: IntersectionObserver | null = null;
let ticking = false;
let listening = false;

function reduced(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// 进度 = 首屏那段 220vh 里已经滚过多少。滚回则原样倒退，不留播放记忆。
function syncProgress(): void {
  const stage = stageEl.value;
  if (!stage) return;
  if (reduced()) {
    frameStep.value = 3;
    return;
  }
  const span = stage.offsetHeight - window.innerHeight;
  if (span <= 0) {
    frameStep.value = 3;
    return;
  }
  const passed = -stage.getBoundingClientRect().top;
  const p = Math.min(1, Math.max(0, passed / span));
  frameStep.value = p < 0.24 ? 1 : p < 0.52 ? 2 : 3;
}

function scheduleProgress(): void {
  if (ticking) return;
  ticking = true;
  window.requestAnimationFrame(() => {
    ticking = false;
    syncProgress();
  });
}

// 主按钮进工作台，就地不动画：这一步是「去做事」，不是「看演示」。
function onValidate(): void {
  void router.push({ path: "/source-audit", query: { sample: SOURCE_CPI_SAMPLE.id } });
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

function setupReveal(): void {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
  if (nodes.length === 0) return;
  // 「默认压暗、滚到再点亮」只在 JS 真的跑起来之后才生效：
  // 无 JS、整页截图、打印时内容保持原样可见，不会变成一片空白。
  document.documentElement.classList.add("beta-reveal");
  if (reduced()) {
    for (const node of nodes) node.dataset.lit = "1";
    return;
  }
  revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          (entry.target as HTMLElement).dataset.lit = "1";
          revealObserver?.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.25, rootMargin: "0px 0px -8% 0px" }
  );
  for (const node of nodes) revealObserver.observe(node);
}

onMounted(() => {
  void nextTick(() => {
    syncProgress();
    window.addEventListener("scroll", scheduleProgress, { passive: true });
    window.addEventListener("resize", scheduleProgress);
    listening = true;
    setupReveal();
  });
});

onBeforeUnmount(() => {
  if (listening) {
    window.removeEventListener("scroll", scheduleProgress);
    window.removeEventListener("resize", scheduleProgress);
    listening = false;
  }
  document.documentElement.classList.remove("beta-reveal");
  revealObserver?.disconnect();
});
</script>

<template>
  <div class="beta-page evidence-room">
    <SiteHeader />
    <main class="beta-main">
      <section ref="stageEl" class="beta-stage" aria-labelledby="beta-title">
        <div class="beta-stage-pin">
          <div class="beta-col beta-hero-inner">
            <div class="beta-hero-grid">
              <div class="beta-hero-head">
                <h1 id="beta-title" class="beta-h1">
                  <span class="beta-h1-line">核对图表与配文</span>
                  <span class="beta-h1-line">找出对不上的地方</span>
                </h1>
                <p class="beta-lead">一张截图就能开始：先查读数与口径，再对照公开来源。</p>
                <p class="beta-cue-line">往下滚，这条配文会被一步步核对</p>
              </div>

              <div class="beta-hero-side">
                <div ref="cardEl" class="beta-card" role="group" aria-labelledby="beta-claim">
                  <p class="beta-badge">免 Key 示例</p>

                  <div class="beta-card-top">
                    <div class="beta-thumb">
                      <svg viewBox="0 0 56 56" role="img" aria-label="极简柱状图，两根柱子，右边那根明显偏矮">
                        <rect class="beta-thumb-frame" x="0" y="0" width="56" height="56" rx="6" />
                        <rect class="beta-thumb-bar" x="14" y="18" width="10" height="24" rx="2" />
                        <rect class="beta-thumb-bar is-short" x="32" y="31" width="10" height="11" rx="2" />
                        <rect class="beta-thumb-base" x="12" y="43" width="32" height="1" />
                      </svg>
                      <span class="beta-thumb-note">团队自制</span>
                    </div>

                    <div class="beta-copy">
                      <p id="beta-claim" class="beta-claim">“比上月上涨 0.8%”</p>
                      <p class="beta-read">图上读数：2025 年 12 月 · 全国 CPI，0.8%</p>
                      <p class="beta-src">来源 国家统计局 · 2026-01-09</p>
                    </div>
                  </div>

                  <div class="beta-actions">
                    <GlassButtonIsland
                      class="glass-cta glass-cta-primary glass-solid"
                      label="核对这一条"
                      icon="arrow-right"
                      size="lg"
                      preset="solid"
                      @click="onValidate"
                    />
                    <GlassButtonIsland
                      class="beta-link glass-cta glass-cta-secondary"
                      label="换成我的图"
                      icon="upload"
                      icon-position="start"
                      size="lg"
                      preset="control"
                      @click="onSwap"
                    />
                    <input
                      ref="fileInput"
                      class="beta-file"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      @change="onPickFile"
                    />
                  </div>
                  <p v-if="pickError" class="beta-error">{{ pickError }}</p>

                  <div class="beta-body">
                    <div class="beta-body-inner">
                      <ol class="beta-frames">
                        <li class="beta-frame" :class="{ 'is-in': frameStep === 1 }">
                          <p class="beta-frame-head"><span class="beta-frame-num">1</span>读出图上唯一的数字</p>
                          <div class="beta-readout">
                            <p class="beta-readout-num">0.8<span class="beta-readout-unit">%</span></p>
                            <svg class="beta-spark" viewBox="0 0 132 48" role="img" aria-label="十二个月的柱子，最后一个月最高">
                              <rect v-for="(bar, i) in sparkBars" :key="i" class="beta-spark-bar" :class="{ 'is-mark': i === sparkBars.length - 1 }" :x="i * 11" :y="48 - bar * 48" width="6" :height="bar * 48" rx="1" />
                            </svg>
                          </div>
                        </li>
                        <li class="beta-frame" :class="{ 'is-in': frameStep === 2 }">
                          <p class="beta-frame-head"><span class="beta-frame-num">2</span>找图上缺的那一句</p>
                          <p class="beta-ring">比上月上涨 0.8%</p>
                          <span class="beta-annot">图上没有标明跟什么时候比</span>
                        </li>
                        <li class="beta-frame" :class="{ 'is-in': frameStep === 3 }">
                          <p class="beta-frame-head"><span class="beta-frame-num">3</span>把两个口径并排放</p>
                          <div class="beta-cmp">
                            <div class="beta-cmp-row is-claim">
                              <span class="beta-cmp-key">同比</span>
                              <span class="beta-cmp-bar"><i style="width: 80%" /></span>
                              <span class="beta-cmp-value">0.8%</span>
                            </div>
                            <div class="beta-cmp-row">
                              <span class="beta-cmp-key">环比</span>
                              <span class="beta-cmp-bar"><i style="width: 20%" /></span>
                              <span class="beta-cmp-value">0.2%</span>
                            </div>
                          </div>
                          <p class="beta-cmp-note">公开来源里「比上月」的是 0.2%</p>
                        </li>
                      </ol>
                    </div>
                  </div>

                  <div class="beta-verdict" :class="{ 'is-on': frameStep >= 3 }">
                    <p class="beta-verdict-text">图上把同比说成了环比。</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="beta-section" aria-labelledby="beta-steps-title">
        <div class="beta-col">
          <p class="beta-kicker">三步</p>
          <h2 id="beta-steps-title" class="beta-h2">从一张截图到一条能查的结论</h2>
          <ol class="beta-steps">
            <li v-for="(step, i) in steps" :key="step.title" class="beta-step" data-reveal>
              <span class="beta-step-num">{{ i + 1 }}</span>
              <p class="beta-step-title">{{ step.title }}</p>
              <p class="beta-step-text">{{ step.text }}</p>
              <svg v-if="i === 0" class="beta-step-figure" viewBox="0 0 360 156" role="img" aria-label="一张图与一句配文一起放进来">
                <rect class="dv-card" x="16" y="18" width="156" height="120" rx="8" />
                <text class="dv-t" x="34" y="46">图</text>
                <line class="dv-rule" x1="34" y1="118" x2="154" y2="118" />
                <rect class="dv-bar" x="46" y="76" width="26" height="42" rx="2" />
                <rect class="dv-bar" x="88" y="62" width="26" height="56" rx="2" />
                <rect class="dv-bar" x="130" y="88" width="18" height="30" rx="2" />
                <line class="dv-link" x1="180" y1="78" x2="208" y2="78" />
                <rect class="dv-card" x="216" y="34" width="128" height="88" rx="8" />
                <text class="dv-t" x="234" y="62">文</text>
                <line class="dv-rule" x1="234" y1="80" x2="326" y2="80" />
                <line class="dv-rule" x1="234" y1="98" x2="298" y2="98" />
              </svg>
              <svg v-else-if="i === 1" class="beta-step-figure" viewBox="0 0 360 156" role="img" aria-label="逐条对上看在图上">
                <line class="dv-rule" x1="16" y1="52" x2="344" y2="52" />
                <line class="dv-rule" x1="16" y1="96" x2="344" y2="96" />
                <line class="dv-rule" x1="16" y1="140" x2="344" y2="140" />
                <circle class="dv-mark" cx="30" cy="26" r="8" />
                <text class="dv-t" x="27" y="31" text-anchor="middle">1</text>
                <line class="dv-ink" x1="56" y1="26" x2="248" y2="26" />
                <rect class="dv-miss" x="268" y="18" width="18" height="18" rx="3" />
                <circle class="dv-mark" cx="30" cy="70" r="8" />
                <text class="dv-t" x="27" y="75" text-anchor="middle">2</text>
                <line class="dv-ink" x1="56" y1="70" x2="214" y2="70" />
                <rect class="dv-found" x="268" y="62" width="18" height="18" rx="3" />
                <circle class="dv-mark" cx="30" cy="114" r="8" />
                <text class="dv-t" x="27" y="119" text-anchor="middle">3</text>
                <line class="dv-ink" x1="56" y1="114" x2="178" y2="114" />
                <rect class="dv-found" x="268" y="106" width="18" height="18" rx="3" />
              </svg>
              <svg v-else class="beta-step-figure" viewBox="0 0 360 156" role="img" aria-label="结论旁边留着出处">
                <rect class="dv-card" x="16" y="18" width="284" height="120" rx="8" />
                <rect class="dv-found" x="36" y="38" width="16" height="16" rx="3" />
                <line class="dv-ink" x1="62" y1="46" x2="272" y2="46" />
                <line class="dv-rule" x1="36" y1="76" x2="230" y2="76" />
                <line class="dv-rule" x1="36" y1="96" x2="196" y2="96" />
                <line class="dv-rule" x1="36" y1="116" x2="276" y2="116" />
                <line class="dv-link" x1="310" y1="76" x2="344" y2="76" />
              </svg>
            </li>
          </ol>
        </div>
      </section>

      <section class="beta-section" aria-labelledby="beta-demos-title">
        <div class="beta-col">
          <p class="beta-kicker">四个示范</p>
          <h2 id="beta-demos-title" class="beta-h2">每一类都能自己动手验一遍</h2>
          <ul class="beta-demos">
            <li
              v-for="demo in demos"
              :key="demo.key"
              class="beta-demo"
              :class="{ 'is-open': openDemo === demo.key }"
              data-reveal
            >
              <button
                type="button"
                class="beta-demo-btn"
                :aria-expanded="openDemo === demo.key"
                :aria-controls="`beta-demo-panel-${demo.key}`"
                @click="toggleDemo(demo.key)"
              >
                <span class="beta-demo-head">
                  <span class="beta-demo-title">{{ demo.title }}</span>
                  <span class="beta-demo-tags">
                    <span class="room-tag" :class="{ 'needs-key': demo.keyed }">{{ demo.keyed ? "需密钥" : "免 Key" }}</span>
                    <span class="beta-demo-chev" aria-hidden="true"></span>
                  </span>
                </span>
                <span class="beta-demo-rule">{{ demo.rule }}</span>
                <span class="beta-demo-result">{{ demo.result }}</span>
              </button>
              <div class="beta-demo-panel-wrap" :class="{ 'is-open': openDemo === demo.key }">
                <div :id="`beta-demo-panel-${demo.key}`" class="beta-demo-panel" :aria-hidden="openDemo !== demo.key">
                  <div class="beta-demo-figure">
                    <svg class="beta-demo-svg" viewBox="0 0 560 140" role="img" :aria-label="`${demo.title}的示意`">
                      <g v-if="demo.key === 'conflict'">
                        <line class="dv-rule" x1="48" y1="116" x2="520" y2="116" />
                        <rect class="dv-bar" x="88" y="52" width="64" height="64" rx="2" />
                        <rect class="dv-bar" x="184" y="36" width="64" height="80" rx="2" />
                        <text class="dv-t-strong" x="120" y="44" text-anchor="middle">80</text>
                        <text class="dv-t-strong" x="216" y="28" text-anchor="middle">100</text>
                        <text class="dv-t" x="88" y="132">同一刻度上的两根柱</text>
                        <path class="dv-red-dash" d="M250 42 L286 54" />
                        <rect class="dv-red-chip" x="292" y="34" width="196" height="30" rx="6" />
                        <text class="dv-red-t" x="306" y="54">配文写：增长 40%</text>
                        <text class="dv-t-strong" x="306" y="88">按图上算 (100−80)/80 = 25%</text>
                        <text class="dv-t" x="306" y="110">差的 15 个点，图里找不到</text>
                      </g>
                      <g v-else-if="demo.key === 'axis'">
                        <line class="dv-rule" x1="64" y1="116" x2="500" y2="116" />
                        <line class="dv-axis" x1="64" y1="20" x2="64" y2="116" />
                        <path class="dv-break" d="M56 106 L70 100 L56 94 L70 88" />
                        <text class="dv-t" x="46" y="40" text-anchor="end">100</text>
                        <text class="dv-t" x="46" y="80" text-anchor="end">90</text>
                        <text class="dv-t" x="46" y="120" text-anchor="end">80</text>
                        <rect class="dv-bar" x="96" y="108" width="64" height="8" rx="2" />
                        <rect class="dv-bar" x="192" y="36" width="64" height="80" rx="2" />
                        <text class="dv-t-strong" x="128" y="100" text-anchor="middle">82</text>
                        <text class="dv-t-strong" x="224" y="28" text-anchor="middle">100</text>
                        <line class="dv-red-dash" x1="272" y1="36" x2="272" y2="108" />
                        <rect class="dv-amber-chip" x="300" y="30" width="196" height="28" rx="6" />
                        <text class="dv-amber-t" x="314" y="49">纵轴从 80 起，不是 0</text>
                        <text class="dv-t-strong" x="300" y="80">82 与 100 只差 20 个单位</text>
                        <text class="dv-t" x="300" y="102">却占满整幅纵轴</text>
                      </g>
                      <g v-else-if="demo.key === 'claims'">
                        <rect class="dv-card" x="20" y="26" width="190" height="92" rx="8" />
                        <text class="dv-t-strong" x="38" y="58">一句话</text>
                        <text class="dv-t" x="38" y="84">收入 · 利润 · 用户数</text>
                        <text class="dv-t" x="38" y="104">三处数字挨在一起</text>
                        <line class="dv-rule" x1="228" y1="20" x2="228" y2="132" />
                        <text class="dv-t-strong" x="248" y="46">收入</text>
                        <rect class="dv-found" x="428" y="32" width="18" height="18" rx="3" />
                        <text class="dv-t" x="458" y="46">图上有一根柱</text>
                        <text class="dv-t-strong" x="248" y="86">利润</text>
                        <rect class="dv-miss" x="428" y="72" width="18" height="18" rx="3" />
                        <path class="dv-miss-x" d="M432 76 l10 10 M442 76 l-10 10" />
                        <text class="dv-miss-t" x="458" y="86">图上没有</text>
                        <text class="dv-t-strong" x="248" y="126">用户数</text>
                        <rect class="dv-miss" x="428" y="112" width="18" height="18" rx="3" />
                        <path class="dv-miss-x" d="M432 116 l10 10 M442 116 l-10 10" />
                        <text class="dv-miss-t" x="458" y="126">图上没有</text>
                      </g>
                      <g v-else>
                        <text class="dv-t" x="20" y="42">同比</text>
                        <rect class="dv-track" x="88" y="26" width="300" height="22" rx="4" />
                        <rect class="dv-fill" x="88" y="26" width="300" height="22" rx="4" />
                        <text class="dv-t-strong" x="400" y="42">0.8%</text>
                        <text class="dv-t" x="20" y="94">环比</text>
                        <rect class="dv-track" x="88" y="78" width="300" height="22" rx="4" />
                        <rect class="dv-fill-short" x="88" y="78" width="75" height="22" rx="4" />
                        <text class="dv-t-strong" x="175" y="94">0.2%</text>
                        <path class="dv-amber-tip" d="M120 112 L132 112 L126 120 Z" />
                        <text class="dv-amber-t" x="142" y="124">「比上月」指的是这条短的</text>
                        <text class="dv-red-t" x="400" y="94">配文说反了</text>
                      </g>
                    </svg>
                    <p class="beta-demo-note">{{ demo.note }}</p>
                  </div>
                </div>
              </div>
            </li>
          </ul>
        </div>
      </section>

      <section class="beta-section" aria-labelledby="beta-assets-title">
        <div class="beta-col">
          <p class="beta-kicker">依据与边界</p>
          <h2 id="beta-assets-title" class="beta-h2">能拿出来对的是这些</h2>
          <dl class="beta-stats">
            <div v-for="stat in stats" :key="stat.label" class="beta-stat" data-reveal>
              <dt class="beta-stat-label">{{ stat.label }}</dt>
              <dd class="beta-stat-value">{{ stat.value }}</dd>
              <svg class="beta-stat-dots" viewBox="0 0 250 114" role="img" :aria-label="`${stat.value} 个格子里填了这一格数的量`">
                <rect
                  v-for="i in 40"
                  :key="i"
                  :class="i <= Number(stat.value) ? 'dv-dot-on' : 'dv-dot-off'"
                  :x="((i - 1) % 8) * 32"
                  :y="Math.floor((i - 1) / 8) * 24"
                  width="26"
                  height="18"
                  rx="3"
                />
              </svg>
            </div>
          </dl>
          <div class="beta-boundary" data-reveal>
            <svg class="beta-boundary-figure" viewBox="0 0 720 84" role="img" aria-label="图内检查能走完的一段，止于来源核验之前">
              <rect class="dv-card" x="0" y="0" width="424" height="84" rx="8" />
              <text class="dv-t" x="20" y="30">图内检查</text>
              <line class="dv-ink" x1="20" y1="52" x2="380" y2="52" />
              <line class="dv-ink" x1="20" y1="68" x2="300" y2="68" />
              <line class="dv-link" x1="424" y1="42" x2="476" y2="42" />
              <rect class="dv-card" x="476" y="0" width="244" height="84" rx="8" />
              <text class="dv-t" x="496" y="30">来源核验</text>
              <line class="dv-miss" x1="496" y1="52" x2="700" y2="52" />
              <line class="dv-miss" x1="496" y1="68" x2="640" y2="68" />
            </svg>
            <p class="beta-boundary-text">没有原始来源时，只做图内检查，不说成事实核验。</p>
          </div>
        </div>
      </section>

      <section class="beta-tail" aria-labelledby="beta-tail-title">
        <div class="beta-col">
          <h2 id="beta-tail-title" class="beta-h2 beta-tail-title" data-reveal>手里有一张图，就从它开始。</h2>
          <svg
            class="beta-tail-figure"
            viewBox="0 0 720 220"
            role="img"
            aria-label="从放入一张图，到逐条对依据、带走出处，最后交出一条能查的结论"
            data-reveal
          >
            <rect class="dv-card" x="8" y="34" width="150" height="112" rx="10" />
            <line class="dv-rule" x1="28" y1="120" x2="138" y2="120" />
            <rect class="dv-bar" x="38" y="80" width="26" height="40" rx="2" />
            <rect class="dv-bar" x="78" y="66" width="26" height="54" rx="2" />
            <rect class="dv-bar" x="118" y="92" width="18" height="28" rx="2" />
            <text class="dv-t" x="28" y="60">图</text>

            <line class="dv-link" x1="170" y1="90" x2="200" y2="90" />

            <rect class="dv-card" x="212" y="34" width="150" height="112" rx="10" />
            <text class="dv-t" x="232" y="60">依据</text>
            <circle class="dv-mark" cx="240" cy="82" r="6" />
            <line class="dv-ink" x1="258" y1="82" x2="342" y2="82" />
            <circle class="dv-mark" cx="240" cy="104" r="6" />
            <line class="dv-ink" x1="258" y1="104" x2="322" y2="104" />
            <circle class="dv-mark" cx="240" cy="126" r="6" />
            <line class="dv-ink" x1="258" y1="126" x2="332" y2="126" />

            <line class="dv-link" x1="374" y1="90" x2="404" y2="90" />

            <rect class="dv-card" x="416" y="34" width="150" height="112" rx="10" />
            <text class="dv-t" x="436" y="60">出处</text>
            <line class="dv-rule" x1="436" y1="84" x2="546" y2="84" />
            <line class="dv-rule" x1="436" y1="102" x2="512" y2="102" />
            <line class="dv-link" x1="436" y1="126" x2="500" y2="126" />

            <line class="dv-link" x1="578" y1="90" x2="608" y2="90" />

            <rect class="dv-found" x="620" y="46" width="18" height="18" rx="4" />
            <text class="dv-t-strong" x="620" y="88">结论</text>
            <line class="dv-rule" x1="620" y1="102" x2="712" y2="102" />
            <line class="dv-rule" x1="620" y1="118" x2="688" y2="118" />
          </svg>
          <div class="beta-tail-actions">
            <GlassLinkIsland
              class="beta-tail-primary glass-solid"
              href="/source-audit"
              label="带来源核验一条"
              icon="arrow-right"
              size="lg"
              preset="solid"
              @navigate="router.push"
            />
            <GlassLinkIsland
              class="beta-tail-secondary"
              href="/audit"
              label="先只做图内检查"
              size="lg"
              preset="control"
              @navigate="router.push"
            />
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

.beta-col {
  width: min(var(--sk-content-max), calc(100% - 48px));
  margin: 0 auto;
}

.beta-hero-inner {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  justify-content: flex-start;
}

/* 首屏挂在一段 220vh 的滚动区间里：卡在区间内 sticky 停住，
   滚过多少就亮到第几帧，滚回来原样倒退。 */
.beta-stage {
  position: relative;
  height: 220vh;
}

.beta-stage-pin {
  position: sticky;
  top: 0;
  display: grid;
  align-content: center;
  min-height: 100svh;
  padding: 48px 0 56px;
}

.beta-hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 32px;
  align-items: start;
}

.beta-hero-head {
  max-width: 32em;
}

/* H1 拆成可换行的两行 + 一个分隔点：宽屏并排，窄屏/演示态折行。 */
.beta-h1-line {
  display: block;
}



.beta-h1,
.beta-h2,
.beta-claim,
.beta-step-title,
.beta-readout-num,
.beta-stat-value,
.beta-tail-title {
  font-family: var(--sk-font-display);
  color: var(--sk-text-primary);
}

.beta-h1 {
  font-size: var(--sk-fs-34);
  line-height: var(--sk-lh-34);
  letter-spacing: var(--sk-ls-34);
  font-weight: var(--sk-w-semibold);
}

.beta-h2 {
  margin-top: 16px;
  font-size: var(--sk-fs-34);
  line-height: var(--sk-lh-34);
  letter-spacing: var(--sk-ls-34);
  font-weight: var(--sk-w-semibold);
}

.beta-lead {
  margin-top: 16px;
  max-width: 26em;
  font-size: var(--sk-fs-17);
  line-height: var(--sk-lh-17);
  color: var(--sk-text-secondary);
}

.beta-cue-line {
  margin-top: 24px;
  font-size: var(--sk-fs-14);
  line-height: var(--sk-lh-14);
  color: var(--sk-text-secondary);
}

.beta-cue-line::before {
  content: "";
  display: inline-block;
  width: 24px;
  height: 1px;
  margin-right: 8px;
  vertical-align: middle;
  background: var(--sk-line-strong);
}

.beta-kicker {
  font-size: var(--sk-fs-14);
  line-height: var(--sk-lh-14);
  letter-spacing: 0.06em;
  color: var(--sk-text-secondary);
}

/* ---------- 核验卡 ---------- */
.beta-hero-side {
  min-width: 0;
}

.beta-card {
  position: relative;
  width: 100%;
  max-width: 560px;
  padding: 24px;
  border: 1px solid var(--sk-glass-rim-border);
  border-radius: var(--sk-r-card);
  background-color: var(--sk-glass-panel-bg);
  background-image: var(--sk-glass-panel-sheen);
  -webkit-backdrop-filter: var(--sk-glass-blur-panel);
  backdrop-filter: var(--sk-glass-blur-panel);
  box-shadow: var(--sk-glass-panel-shadow);
  transition: border-color var(--sk-dur-color) var(--sk-ease), box-shadow var(--sk-dur-color) var(--sk-ease);
}

.beta-badge {
  display: inline-flex;
  align-items: center;
  height: 24px;
  margin-bottom: 16px;
  padding: 0 8px;
  border: 1px solid var(--sk-line);
  border-radius: var(--sk-r-tight);
  background: var(--sk-fill-2);
  color: var(--sk-text-secondary);
  font-size: var(--sk-fs-12);
  line-height: 1;
  white-space: nowrap;
}

.beta-card-top {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.beta-thumb {
  flex: 0 0 auto;
}

.beta-thumb svg {
  display: block;
  width: 56px;
  height: 56px;
}

.beta-thumb-frame {
  fill: var(--sk-fill-3);
}

.beta-thumb-base {
  fill: var(--sk-line-strong);
}

.beta-thumb-bar {
  fill: var(--sk-text-secondary);
}

.beta-thumb-bar.is-short {
  fill: var(--sk-amber);
}

.beta-thumb-note {
  display: block;
  margin-top: 8px;
  font-size: var(--sk-fs-12);
  line-height: var(--sk-lh-12);
  color: var(--sk-text-secondary);
  white-space: nowrap;
}

.beta-copy {
  flex: 1 1 168px;
  min-width: 0;
}

.beta-claim {
  font-size: var(--sk-fs-21);
  line-height: var(--sk-lh-21);
  letter-spacing: var(--sk-ls-21);
  font-weight: var(--sk-w-semibold);
}

.beta-read {
  margin-top: 8px;
  font-size: var(--sk-fs-14);
  line-height: var(--sk-lh-14);
  color: var(--sk-text-secondary);
}

.beta-src {
  margin-top: 8px;
  font-size: var(--sk-fs-12);
  line-height: var(--sk-lh-12);
  color: var(--sk-text-secondary);
}

.beta-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 24px;
  margin-top: 24px;
}

.beta-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--sk-touch);
  padding: 8px 24px;
  border: 1px solid var(--sk-button-solid);
  border-radius: var(--sk-r-pill);
  background: var(--sk-button-solid);
  color: var(--sk-on-accent);
  font-family: var(--sk-font-text);
  font-size: var(--sk-fs-17);
  line-height: var(--sk-lh-17);
  font-weight: var(--sk-w-regular);
  text-decoration: none;
  cursor: pointer;
  transition: background-color var(--sk-dur-color) var(--sk-ease), border-color var(--sk-dur-color) var(--sk-ease);
}

.beta-primary:hover {
  background: var(--sk-button-solid-hover);
  border-color: var(--sk-button-solid-hover);
}

.beta-link {
  display: inline-flex;
  align-items: center;
  min-height: var(--sk-touch);
  padding: 8px 0;
  border: 0;
  background: none;
  color: var(--sk-link);
  font-family: var(--sk-font-text);
  font-size: var(--sk-fs-14);
  line-height: var(--sk-lh-14);
  text-decoration: none;
  cursor: pointer;
  transition: var(--sk-t-color);
}

.beta-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* ---------- Liquid Glass：hero 的两个动作 ----------
   玻璃只做在控件上。host 自己的底色是给 tinted 取色用的，视觉由 canvas 画出来；
   verify 的对比度按祖先合成底色算（看不见 canvas），所以这里用「浅底深字」而不是「蓝底白字」。 */
.beta-actions :deep(.glass-cta) {
  padding: 0 24px;
}

/* 玻璃自己画形状，这里只提供「取色用」的底色与可读的文字色：
   tinted 材料会临时摘掉 data-glass-ready 读 host 的 background-color，
   verify 的对比度也按这个底色算 —— 所以浅底配深字，不写渐变。 */
.beta-actions :deep(.glass-cta-primary) {
  background: var(--sk-button-solid);
  color: var(--sk-on-accent);
}

.beta-actions :deep(.glass-cta-primary:hover) {
  background: var(--sk-button-solid);
  color: var(--sk-on-accent);
}

.beta-actions :deep(.glass-cta-secondary) {
  border: 1px solid var(--sk-line);
  background: var(--sk-bg);
  color: var(--sk-link);
}

.beta-actions :deep(.glass-cta-secondary:hover) {
  border-color: var(--sk-link);
  background: var(--sk-bg);
  color: var(--sk-link);
  text-decoration: none;
}

.beta-file {
  display: none;
}

.beta-error {
  margin-top: 16px;
  font-size: var(--sk-fs-14);
  line-height: var(--sk-lh-14);
  color: var(--sk-red);
}

/* ---------- 展开体与三帧 ---------- */
.beta-body {
  overflow: hidden;
}

.beta-body-inner {
  padding-top: 8px;
}

/* 三帧叠在同一格里：格子高度取最高的一帧，换帧时卡片高度不动。 */
.beta-frames {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.beta-frame {
  grid-area: 1 / 1;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--sk-line-soft);
  opacity: 0;
  transform: translateY(6px);
  transition: opacity 0.32s var(--sk-ease), transform 0.32s var(--sk-ease);
}

.beta-frame.is-in {
  opacity: 1;
  transform: none;
}

.beta-frame-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--sk-fs-12);
  line-height: var(--sk-lh-12);
  color: var(--sk-text-secondary);
}

.beta-frame-num {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border: 1px solid var(--sk-line-strong);
  border-radius: var(--sk-r-round);
  color: var(--sk-text-secondary);
  font-size: var(--sk-fs-12);
  line-height: 1;
}

.beta-readout {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  margin-top: 16px;
}

.beta-readout-num {
  font-size: var(--sk-fs-80);
  line-height: 1;
  letter-spacing: var(--sk-ls-80);
  font-weight: var(--sk-w-semibold);
}

.beta-readout-unit {
  margin-left: 8px;
  font-size: var(--sk-fs-28);
  letter-spacing: var(--sk-ls-17);
  color: var(--sk-text-secondary);
}

.beta-spark {
  flex: 0 0 auto;
  width: 132px;
  height: 48px;
}

.beta-spark-bar {
  fill: var(--sk-line);
}

.beta-spark-bar.is-mark {
  fill: var(--sk-text-strong);
}

.beta-ring {
  display: inline-block;
  margin-top: 16px;
  padding: 8px 16px;
  border: 1px dashed var(--sk-red);
  border-radius: var(--sk-r-pill);
  font-size: var(--sk-fs-17);
  line-height: var(--sk-lh-17);
  color: var(--sk-text-primary);
}

.beta-annot {
  display: block;
  margin-top: 8px;
  font-size: var(--sk-fs-14);
  line-height: var(--sk-lh-14);
  color: var(--sk-red);
}

.beta-annot::before {
  content: "";
  display: inline-block;
  width: 24px;
  height: 1px;
  margin-right: 8px;
  vertical-align: middle;
  background: var(--sk-red);
}

.beta-cmp {
  display: grid;
  gap: 16px;
  max-width: 280px;
  margin-top: 16px;
}

.beta-cmp-row {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) 56px;
  align-items: center;
  gap: 16px;
}

.beta-cmp-key {
  font-size: var(--sk-fs-14);
  line-height: var(--sk-lh-14);
  color: var(--sk-text-secondary);
}

.beta-cmp-bar {
  display: block;
  height: 8px;
  border-radius: var(--sk-r-round);
  background: var(--sk-fill-3);
  overflow: hidden;
}

.beta-cmp-bar > i {
  display: block;
  height: 100%;
  border-radius: var(--sk-r-round);
  background: var(--sk-line-strong);
}

.beta-cmp-row.is-claim .beta-cmp-bar > i {
  background: var(--sk-red);
}

.beta-cmp-value {
  font-size: var(--sk-fs-17);
  line-height: var(--sk-lh-17);
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
  text-align: right;
}

.beta-cmp-note {
  margin-top: 8px;
  font-size: var(--sk-fs-14);
  line-height: var(--sk-lh-14);
  color: var(--sk-red);
}

/* 结论行的高度一直占着，最后一帧亮起来时不再把卡片顶高。 */
.beta-verdict {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 24px;
  min-height: 44px;
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid var(--sk-line);
  opacity: 0;
  transition: opacity 0.32s var(--sk-ease);
}

.beta-verdict.is-on {
  opacity: 1;
}

.beta-verdict-text {
  font-family: var(--sk-font-display);
  font-size: var(--sk-fs-17);
  line-height: var(--sk-lh-17);
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
}

.beta-cue {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: auto;
  padding-top: 24px;
  border-top: 1px solid var(--sk-line-soft);
  font-size: var(--sk-fs-12);
  line-height: var(--sk-lh-12);
  color: var(--sk-text-secondary);
}

.beta-cue-rule {
  display: inline-block;
  width: 1px;
  height: 24px;
  background: var(--sk-line-strong);
}

/* ---------- 2–5 屏 ---------- */
/* 高度由内容决定，用 clamp 的上下留白控节奏：
   上一段刚读完，下一段的 kicker/标题已经在底部露头。
   68svh 只是下限（避免短内容段落塌成一条），不再强行占满一屏。 */
.beta-section {
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  min-height: 68svh;
  padding: clamp(72px, 7vw, 96px) 0;
  border-top: 1px solid var(--sk-line-soft);
}

.beta-steps {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 32px;
  margin: 32px 0 0;
  padding: 0;
  list-style: none;
}

.beta-step {
  padding-top: 24px;
  border-top: 1px solid var(--sk-line);
  transition: opacity 0.5s var(--sk-ease);
}

/* 只有 JS 挂载后加了 html.beta-reveal 才压暗未点亮的内容：
   脚本没跑、整页截图、打印时，2–5 屏照常可见。 */
.beta-reveal .beta-step:not([data-lit]) {
  opacity: 0.8;
}

.beta-step-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--sk-line-strong);
  border-radius: var(--sk-r-round);
  color: var(--sk-text-secondary);
  font-size: var(--sk-fs-14);
  line-height: 1;
}

.beta-step-title {
  margin-top: 24px;
  font-size: var(--sk-fs-34);
  line-height: var(--sk-lh-34);
  font-weight: var(--sk-w-semibold);
  letter-spacing: var(--sk-ls-34);
}

.beta-step-text {
  margin-top: 16px;
  max-width: 20em;
  font-size: var(--sk-fs-17);
  line-height: var(--sk-lh-17);
  color: var(--sk-text-secondary);
}

/* 每步配一张示意，方案 D Tier 2 轻透嵌套玻璃承载。 */
.beta-step-figure {
  display: block;
  width: 100%;
  margin-top: 32px;
  padding: 16px;
  border: 1px solid var(--sk-glass-rim-border);
  border-radius: var(--sk-r-card);
  background-color: var(--sk-glass-nested-bg);
  background-image: var(--sk-glass-nested-sheen);
  -webkit-backdrop-filter: blur(14px) saturate(165%);
  backdrop-filter: blur(14px) saturate(165%);
  box-shadow: var(--sk-glass-nested-shadow);
}

.beta-demos {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
  margin: 56px 0 0;
  padding: 0;
  list-style: none;
}

.beta-demo {
  border: 1px solid var(--sk-line);
  border-radius: var(--sk-r-card);
  background: var(--sk-bg);
  transition: opacity 0.5s var(--sk-ease), border-color var(--sk-dur-color) var(--sk-ease);
}

.beta-reveal .beta-demo:not([data-lit]) {
  opacity: 0.8;
}

/* 打印时一律按已点亮处理：纸上不该出现半透明的一段。 */
@media print {
  .beta-step,
  .beta-demo {
    opacity: 1 !important;
  }
}

.beta-demo.is-open {
  border-color: var(--sk-line-strong);
}

/* 卡片本身就是开关：整块可点、可 Tab、可 Enter/Space。 */
/* 卡片自己不画边框与底色：交给玻璃底板（tinted 会读这里的 background-color 上色）。 */
.beta-demo {
  border: 0;
  background: transparent;
}

/* 页尾两个 CTA 是链接不是按钮：玻璃当底板，role=link 与跳转不变。 */
.beta-tail-actions :deep(.beta-tail-surface) {
  display: inline-flex;
  align-items: center;
  height: 48px;
  padding: 0 22px;
  border-radius: 999px;
}

.beta-tail-actions :deep(.beta-tail-primary) {
  background: var(--sk-button-solid);
  color: var(--sk-on-accent);
}

.beta-tail-actions :deep(.beta-tail-primary) {
  background: var(--sk-button-solid);
  color: var(--sk-on-accent);
}

.beta-tail-actions :deep(.beta-tail-primary:hover) {
  background: var(--sk-button-solid);
  color: var(--sk-on-accent);
}

.beta-tail-actions :deep(.beta-tail-secondary) {
  color: var(--sk-text-primary);
}

.beta-demo-btn {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  width: 100%;
  padding: 32px;
  border: 1px solid var(--sk-glass-rim-border);
  border-radius: var(--sk-r-card);
  background-color: var(--sk-glass-panel-bg);
  background-image: var(--sk-glass-panel-sheen);
  -webkit-backdrop-filter: var(--sk-glass-blur-panel);
  backdrop-filter: var(--sk-glass-blur-panel);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  appearance: none;
  box-shadow: var(--sk-glass-panel-shadow);
  transition: var(--sk-t-color), border-color var(--sk-dur-color) var(--sk-ease), box-shadow var(--sk-dur-color) var(--sk-ease);
}

.beta-demo-btn:hover {
  border-color: var(--sk-line-strong);
  background: var(--sk-bg-surface);
}

.beta-demo-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.beta-demo-title {
  font-family: var(--sk-font-display);
  font-size: var(--sk-fs-21);
  line-height: var(--sk-lh-21);
  font-weight: var(--sk-w-semibold);
  color: var(--sk-text-primary);
}

.room-tag.needs-key {
  border-color: var(--sk-amber-border);
  background: var(--sk-amber-fill);
  color: var(--sk-amber);
}

.beta-demo-tags {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  flex: 0 0 auto;
}

.beta-demo-chev {
  position: relative;
  display: block;
  width: 9px;
  height: 9px;
  border-right: 1.5px solid var(--sk-text-secondary);
  border-bottom: 1.5px solid var(--sk-text-secondary);
  transform: rotate(45deg);
  transition: transform var(--sk-dur-color) var(--sk-ease);
}

.beta-demo.is-open .beta-demo-chev {
  transform: rotate(225deg);
}

.beta-demo-rule {
  display: block;
  margin-top: 24px;
  font-size: var(--sk-fs-17);
  line-height: var(--sk-lh-17);
  color: var(--sk-text-primary);
}

.beta-demo-result {
  display: block;
  margin-top: 8px;
  font-size: var(--sk-fs-17);
  line-height: var(--sk-lh-17);
  color: var(--sk-text-secondary);
}

/* 就地展开：外框高度过渡，内容用 transform + opacity 进场。 */
.beta-demo-panel-wrap {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.34s var(--sk-ease);
}

.beta-demo-panel-wrap.is-open {
  grid-template-rows: 1fr;
}

.beta-demo-panel {
  overflow: hidden;
  min-height: 0;
}

.beta-demo-figure {
  padding: 0 32px 32px;
  opacity: 0;
  transform: translateY(-8px);
  transition: opacity 0.34s var(--sk-ease), transform 0.34s var(--sk-ease);
}

.beta-demo-panel-wrap.is-open .beta-demo-figure {
  opacity: 1;
  transform: none;
}

.beta-demo-svg {
  display: block;
  width: 100%;
  height: auto;
}

.beta-demo-note {
  margin-top: 16px;
  font-size: var(--sk-fs-17);
  line-height: var(--sk-lh-17);
  color: var(--sk-text-secondary);
}

/* 图形配色全部走令牌，暗色自动成立。 */
.beta-demo-svg text {
  font-family: var(--sk-font-text);
}

.dv-t {
  fill: var(--sk-text-secondary);
  font-size: 13px;
}

.dv-t-strong {
  fill: var(--sk-text-primary);
  font-size: 13px;
  font-weight: var(--sk-w-semibold);
}

.dv-rule {
  stroke: var(--sk-line);
  stroke-width: 1;
}

.dv-axis {
  stroke: var(--sk-line-strong);
  stroke-width: 1;
}

.dv-bar {
  fill: var(--sk-fill-3);
  stroke: var(--sk-line-strong);
  stroke-width: 1;
}

.dv-card {
  fill: var(--sk-fill-2);
  stroke: var(--sk-line);
  stroke-width: 1;
}

.dv-found {
  fill: var(--sk-fill-3);
  stroke: var(--sk-line-strong);
  stroke-width: 1;
}

.dv-miss {
  fill: none;
  stroke: var(--sk-red-border);
  stroke-width: 1;
}

.dv-miss-x {
  stroke: var(--sk-red);
  stroke-width: 1.6;
}

.dv-miss-t {
  fill: var(--sk-red);
  font-size: 13px;
}

.dv-track {
  fill: var(--sk-fill-3);
}

.dv-fill {
  fill: var(--sk-line-strong);
}

.dv-fill-short {
  fill: var(--sk-amber);
}

.dv-red-chip {
  fill: var(--sk-red-fill);
  stroke: var(--sk-red-border);
  stroke-width: 1;
}

.dv-red-t {
  fill: var(--sk-red);
  font-size: 13px;
}

.dv-red-dash {
  stroke: var(--sk-red);
  stroke-width: 1.2;
  stroke-dasharray: 3 3;
}

.dv-amber-chip {
  fill: var(--sk-amber-fill);
  stroke: var(--sk-amber-border);
  stroke-width: 1;
}

.dv-amber-t {
  fill: var(--sk-amber);
  font-size: 13px;
}

.dv-amber-tip {
  fill: var(--sk-amber);
}

.dv-break {
  fill: none;
  stroke: var(--sk-line-strong);
  stroke-width: 1.4;
}

.dv-link {
  stroke: var(--sk-line-strong);
  stroke-width: 1;
  stroke-dasharray: 3 3;
}

.dv-mark {
  fill: none;
  stroke: var(--sk-line-strong);
  stroke-width: 1;
}

.dv-ink {
  stroke: var(--sk-line-strong);
  stroke-width: 1.4;
}

.beta-stats {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 32px;
  margin: 40px 0 0;
}

.beta-stat {
  display: flex;
  flex-direction: column-reverse;
  gap: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--sk-line);
}

.beta-stat-dots {
  display: block;
  width: 100%;
  max-width: 250px;
  margin-top: 8px;
}

.dv-dot-on {
  fill: var(--sk-line-strong);
}

.dv-dot-off {
  fill: var(--sk-fill-3);
}

.beta-stat-value {
  font-size: var(--sk-fs-96);
  line-height: var(--sk-lh-96);
  letter-spacing: var(--sk-ls-96);
  font-weight: var(--sk-w-semibold);
}

.beta-stat-label {
  font-size: var(--sk-fs-17);
  line-height: var(--sk-lh-17);
  color: var(--sk-text-secondary);
}

.beta-boundary {
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin-top: 40px;
  padding-top: 20px;
  border-top: 1px solid var(--sk-line);
}

.beta-boundary-figure {
  display: block;
  width: 100%;
  max-width: 720px;
}

.beta-boundary-text {
  max-width: 34em;
  font-size: var(--sk-fs-17);
  line-height: var(--sk-lh-17);
  color: var(--sk-text-secondary);
}

.beta-tail {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 68svh;
  padding: clamp(48px, 5vw, 72px) 0 clamp(96px, 9vw, 136px);
  border-top: 1px solid var(--sk-line-soft);
}

.beta-tail-title {
  max-width: 16em;
  font-size: var(--sk-fs-48);
  line-height: var(--sk-lh-48);
  letter-spacing: var(--sk-ls-48);
  font-weight: var(--sk-w-semibold);
}

.beta-tail-figure {
  display: block;
  width: 100%;
  max-width: 1040px;
  margin-top: 40px;
}

.beta-tail-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 24px;
  margin-top: 40px;
}

/* ---------- 断点 ---------- */

@media (min-width: 640px) {
  .beta-h1 {
    font-size: var(--sk-fs-40);
    line-height: var(--sk-lh-40);
    letter-spacing: var(--sk-ls-40);
  }

  .beta-steps {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .beta-stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .beta-demos {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

/* 641–1023 单列档：卡铺满内容宽，右侧不再留一条空带；
   更高档位（≥1081）由下面的两列栅格把卡收回 560，不受影响。 */
@media (min-width: 641px) and (max-width: 1080px) {
  .beta-card {
    max-width: none;
  }
}

/* 矮视口（≤760 高）：只收紧首屏的上下留白、标题与卡片的间距，
   让「页头 + hero」至少比视口矮 48px，下一段露出头来。
   1440×900 / 1280×720 这类高视口不进入这一档，回归不受影响。 */
@media (max-height: 760px) and (max-width: 1080px) {
  .beta-stage {
    height: 190vh;
  }

  .beta-stage-pin {
    align-content: start;
    padding: 12px 0;
  }

  .beta-hero-grid {
    gap: 12px;
  }

  .beta-kicker {
    margin-bottom: 10px;
  }

  .beta-lead {
    margin-top: 8px;
    margin-bottom: 10px;
  }

  .beta-card {
    padding: 16px 18px;
  }

  .beta-actions {
    margin-top: 12px;
  }

  /* 581 高这类窗口放不下 80px 大标题 + 整张卡：标题降到 34，三帧区收紧，
     整块内容压进一屏，滚动时卡内不再被裁。 */
  .beta-h1 {
    font-size: var(--sk-fs-28);
    line-height: var(--sk-lh-28);
    letter-spacing: var(--sk-ls-28);
  }

  /* 581 高的窗口里，说明行只会把卡片顶出屏幕，直接让位给内容。 */
  .beta-lead {
    display: none;
  }

  .beta-cue-line {
    display: none;
  }

  .beta-readout-num {
    font-size: var(--sk-fs-56);
  }

  .beta-frame {
    margin-top: 12px;
    padding-top: 10px;
  }

  .beta-verdict {
    margin-top: 12px;
    padding-top: 10px;
    min-height: 36px;
  }
}

@media (min-width: 1081px) {
  .beta-stage-pin {
    padding: 56px 0;
  }

  .beta-hero-grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 560px);
    gap: 40px 64px;
    align-items: start;
  }

  .beta-h1 {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 16px;
    font-size: var(--sk-fs-80);
    line-height: var(--sk-lh-80);
    letter-spacing: var(--sk-ls-80);
    transition: font-size 0.2s var(--sk-ease);
  }

  .beta-h1-line {
    display: inline;
    white-space: nowrap;
  }

  .beta-lead {
    margin-top: 24px;
  }

  .beta-card {
    display: flex;
    flex-direction: column;
    padding: 40px;
    transition: max-width 0.2s var(--sk-ease), border-color var(--sk-dur-color) var(--sk-ease), box-shadow var(--sk-dur-color) var(--sk-ease);
  }

  .beta-badge {
    align-self: flex-start;
  }

  .beta-card > .beta-actions {
    margin-top: 40px;
  }

  .beta-thumb svg {
    width: 72px;
    height: 72px;
  }

  .beta-claim {
    font-size: var(--sk-fs-24);
    line-height: var(--sk-lh-24);
    letter-spacing: var(--sk-ls-24);
  }

  .beta-read {
    margin-top: 16px;
    font-size: var(--sk-fs-17);
    line-height: var(--sk-lh-17);
  }

  .beta-src {
    margin-top: 8px;
    font-size: var(--sk-fs-14);
    line-height: var(--sk-lh-14);
  }

  .beta-section {
    padding: 96px 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  /* 不做滚动跟随：三帧一次摊开，结论行直接可见。 */
  .beta-stage {
    height: auto;
  }

  .beta-stage-pin {
    position: static;
    min-height: 0;
  }

  .beta-frames {
    display: block;
  }

  .beta-frame {
    grid-area: auto;
    opacity: 1;
    transform: none;
  }

  .beta-verdict {
    min-height: 0;
    opacity: 1;
  }

  .beta-body,
  .beta-frame,
  .beta-verdict,
  .beta-card,
  .beta-step,
  .beta-demo,
  .beta-demo-panel-wrap,
  .beta-demo-figure,
  .beta-demo-chev {
    transition: none;
  }

  .beta-frame {
    transform: none;
  }

  /* 展开/收起直接切换，不做位移。 */
  .beta-demo .beta-demo-figure {
    transform: none;
  }

  /* 静态堆叠时收紧纵向节奏，让三帧与结论行同时落在首屏内。 */
  .beta-body-inner {
    padding-top: 0;
  }

  .beta-frame {
    margin-top: 8px;
    padding-top: 8px;
  }

  .beta-readout {
    margin-top: 8px;
  }

  .beta-readout-num {
    font-size: var(--sk-fs-34);
    line-height: var(--sk-lh-34);
    letter-spacing: var(--sk-ls-34);
  }

  .beta-readout-unit {
    font-size: var(--sk-fs-21);
  }

  .beta-spark {
    width: 104px;
    height: 36px;
  }

  .beta-ring {
    margin-top: 8px;
    padding: 8px 16px;
  }

  .beta-cmp,
  .beta-annot {
    margin-top: 8px;
  }

  .beta-cmp {
    gap: 8px;
  }

  .beta-verdict.is-on {
    margin-top: 16px;
    padding-top: 8px;
  }
}
</style>