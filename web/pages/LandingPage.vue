<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import SiteHeader from "../components/SiteHeader.vue";
import JudgeDemoBar from "../components/JudgeDemoBar.vue";
import { queueLandingUpload, requestLandingSourceSample } from "../upload-transfer.js";

interface SampleSummary {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
}

const router = useRouter();
const samples = ref<SampleSummary[]>([]);
const loadError = ref("");
const samplesLoading = ref(true);
const uploadError = ref("");

const samplePresentation: Record<string, { tone: string; kind: string }> = {
  conflict: { tone: "contradictory", kind: "图内矛盾" },
  consistent: { tone: "consistent", kind: "图内一致" },
  unclear: { tone: "needs-confirmation", kind: "需要确认" },
  "multi-claims": { tone: "grouped", kind: "多条主张" },
  "cross-a-revenue": { tone: "grouped", kind: "跨图基准" },
  "cross-b-consistent": { tone: "grouped", kind: "跨图对照" },
  "cross-b-conflict": { tone: "grouped", kind: "跨图对照" },
  "cross-b-scope-mismatch": { tone: "grouped", kind: "跨图对照" },
  "axis-zero-based": { tone: "grouped", kind: "纵轴对照" },
  "axis-truncated": { tone: "grouped", kind: "纵轴对照" },
  "axis-unknown-start": { tone: "grouped", kind: "纵轴对照" },
};

async function loadSamples(): Promise<void> {
  try {
    const response = await fetch("/api/samples");
    const payload = await response.json().catch(() => null) as { samples?: SampleSummary[] } | null;
    if (!response.ok || !payload?.samples) throw new Error("样例暂时无法载入。");
    samples.value = payload.samples;
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : "样例暂时无法载入。";
  } finally {
    samplesLoading.value = false;
  }
}

function openSample(id: string): void {
  void router.push({ name: "audit", query: { sample: id } });
}

function uploadScreenshot(event: Event, destination: "audit" | "source-audit" = "audit"): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;

  if (!new Set(["image/png", "image/jpeg", "image/webp"]).has(file.type)) {
    uploadError.value = "请上传 PNG、JPG 或 WebP 图片。";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    uploadError.value = "图片不能超过 5 MB。";
    return;
  }

  uploadError.value = "";
  queueLandingUpload(file, destination);
  void router.push({ name: destination });
}

function sampleKind(id: string): string {
  return samplePresentation[id]?.kind ?? "团队自制";
}

interface CapabilityCard {
  slug: string;
  title: string;
  what: string;
  note: string;
  to: string;
  requiresKey: boolean;
}

const capabilityCards: CapabilityCard[] = [
  {
    slug: "cross-anchor",
    title: "端云交叉锚定",
    what: "把图上数字与标题锚回原图坐标，标出读数分歧并局部放大。",
    note: "点开可试内置坐标演示；本机未装 OCR 权重时自动降级。",
    to: "/audit?sample=conflict",
    requiresKey: false,
  },
  {
    slug: "pixel-ruler",
    title: "像素级柱高标尺",
    what: "纵轴不从零起时，量出柱子真实高度，说清放大倍数。",
    note: "点开后展开标尺，点一次就量。",
    to: "/audit?sample=axis-truncated",
    requiresKey: false,
  },
  {
    slug: "live-trace",
    title: "活的调查现场",
    what: "检索、比对、下结论边跑边出现，中途看得见缺什么。",
    note: "要密钥；只看结果可先看回放。",
    to: "/source-audit",
    requiresKey: true,
  },
  {
    slug: "voice-readout",
    title: "把结论念给你听",
    what: "结果区一段白话稿，普通话慢念一遍，不想读字就听。",
    note: "要密钥；只念这次采用的来源。",
    to: "/source-audit",
    requiresKey: true,
  },
];

onMounted(loadSamples);
</script>

<template>
  <div class="landing-page evidence-room">
    <SiteHeader />
    <main class="room-container">
      <section class="room-hero">
        <div class="room-hero-copy">
          <h1>核对图表与配文，<br />让每条结论有据可查</h1>
          <p class="room-hero-description">把图表截图与配文放在一起，先查图内数字是否自洽、坐标轴是否放大差异，再对照适用公开来源逐条核验。</p>
          <div class="entry-workbench-card">
            <label class="room-upload" for="landing-source-upload">
              <span class="room-upload-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
              </span>
              <span>
                <strong>上传图表截图，进入来源核验</strong>
                <small>支持 PNG / JPG / WebP（最大 5 MB）· 选图后不自动调用模型</small>
              </span>
              <span class="room-upload-arrow" aria-hidden="true">→</span>
              <input id="landing-source-upload" type="file" accept="image/png,image/jpeg,image/webp" @change="uploadScreenshot($event, 'source-audit')" />
            </label>
            <div class="room-hero-actions">
              <RouterLink class="room-button" to="/source-audit?sample=cpi-2025-12" @click="event => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) requestLandingSourceSample(); }">试用 CPI 来源核验样例 <span aria-hidden="true">→</span></RouterLink>
              <RouterLink class="room-inline-link" data-testid="open-source-replay" to="/source-audit?replay=product-live-2026-10-13">看一份真实核验记录（历史回放） ↗</RouterLink>
              <RouterLink class="room-inline-link is-quiet" to="/audit">只有截图？先做图内检查 ↗</RouterLink>
            </div>
            <p class="room-coverage">当前收录 CPI、社会消费品零售等公开资料，不覆盖时保留待核对。<RouterLink to="/source-audit#source-library">查看资料库 ↗</RouterLink></p>
          </div>
          <p v-if="uploadError" class="landing-error" role="alert">{{ uploadError }}</p>
        </div>

        <div class="room-specimen" aria-label="静态来源示意，自制图，不是模型运行结果">
          <div class="room-specimen-top">
            <strong class="specimen-heading">校准对照示例 · CPI 口径混淆</strong>
            <span class="room-tag">界面预览 · 非运行结果</span>
          </div>
          <div class="optical-mat specimen-mat">
            <span class="optical-corner tl" aria-hidden="true"></span>
            <span class="optical-corner tr" aria-hidden="true"></span>
            <span class="optical-corner bl" aria-hidden="true"></span>
            <span class="optical-corner br" aria-hidden="true"></span>

            <div class="specimen-mini-chart">
              <div class="specimen-mini-meta">
                <span class="specimen-mini-label">图上标题与读数</span>
                <h2>2025 年 12 月全国 CPI 上涨 0.8%</h2>
                <span class="specimen-mini-warn">? 图上未标明比较基准（同比或环比）</span>
              </div>
              <div class="specimen-mini-value">
                <p class="room-big-number tabular-num">0.8<span>%</span></p>
                <span>团队自制示意图</span>
              </div>
            </div>

            <div class="room-specimen-claim">
              <div>
                <span class="specimen-claim-label">配文声称</span>
                <p>“<u>比上月</u>上涨 0.8%”</p>
              </div>
              <span class="room-tag conflict">× 比较方式有疑点</span>
            </div>

            <div class="diff-rail">
              <div class="diff-rail-head">
                <span>口径校准 · 2025-12 全国 CPI 环比</span>
                <span class="diff-delta-chip tabular-num">Δ +0.6 个百分点</span>
              </div>
              <div class="diff-rail-grid room-comparisons">
                <div class="diff-col">
                  <span class="diff-col-label">配文口径（环比）</span>
                  <strong class="diff-col-value is-mismatch tabular-num">0.8%</strong>
                  <span class="diff-col-meta">将同比数值误作环比</span>
                </div>
                <div class="diff-rail-divider" aria-hidden="true"></div>
                <div class="diff-col">
                  <span class="diff-col-label">统计局公报（环比）</span>
                  <strong class="diff-col-value tabular-num">0.2%</strong>
                  <span class="diff-col-meta">原文同比 0.8% · 环比 0.2%</span>
                </div>
              </div>
              <div class="diff-ruler-strip" aria-hidden="true">
                <div class="diff-bar-row">
                  <span>配文声称</span>
                  <div class="diff-bar-track"><div class="diff-bar-fill claim" style="width: 80%"></div></div>
                  <span class="diff-bar-num tabular-num">0.8%</span>
                </div>
                <div class="diff-bar-row">
                  <span>公开来源</span>
                  <div class="diff-bar-track"><div class="diff-bar-fill source" style="width: 20%"></div></div>
                  <span class="diff-bar-num tabular-num">0.2%</span>
                </div>
              </div>
            </div>
          </div>
          <div class="specimen-footer-row">
            <a class="room-specimen-source" href="https://www.stats.gov.cn/sj/zxfb/202601/t20260109_1962273.html" target="_blank" rel="noopener noreferrer">来源：国家统计局 · 2026-01-09 ↗</a>
            <RouterLink class="specimen-open-link" to="/source-audit?replay=product-live-2026-10-13">查看归档完整核验 →</RouterLink>
          </div>
        </div>
      </section>

      <section class="room-showcase-band" aria-label="免 Key 体验与新增能力">
        <JudgeDemoBar variant="landing" />
        <section class="landing-upgrade" aria-labelledby="landing-upgrade-title">
          <div class="landing-upgrade-head">
            <p class="landing-upgrade-kicker">本轮新增</p>
            <h2 id="landing-upgrade-title" class="landing-upgrade-title">这一轮多出来的四件事</h2>
            <p class="landing-upgrade-lead">点开即看，每张卡均标明是否需要配置模型密钥。</p>
          </div>
          <ul class="landing-capability-grid">
            <li v-for="card in capabilityCards" :key="card.slug" class="landing-capability-item">
              <RouterLink
                class="landing-capability"
                :to="card.to"
                :data-testid="`landing-capability-${card.slug}`"
                :aria-label="`${card.title}：${card.requiresKey ? '需要模型密钥' : '免 Key'}。${card.what}`"
              >
                <span class="landing-capability-title">{{ card.title }}</span>
                <span class="landing-capability-what">{{ card.what }}</span>
                <span class="landing-capability-note">{{ card.note }}</span>
                <span class="landing-capability-tag" :class="{ 'is-key': card.requiresKey }">
                  {{ card.requiresKey ? "需密钥" : "免 Key" }}
                </span>
              </RouterLink>
            </li>
          </ul>
          <p class="landing-paste">
            来源核验与图内检查页都能<strong>直接贴图</strong>：截好图按<span class="landing-paste-keys"><kbd class="landing-key">Ctrl</kbd><span aria-hidden="true">+</span><kbd class="landing-key">V</kbd></span>就进输入区。<span class="landing-paste-limit">只认图片（PNG / JPG / WebP，5 MB 内）；纯文字粘贴不会被拦下。</span>
          </p>
        </section>
      </section>

      <section id="how-it-works" class="room-how">
        <h2>核验流程与证据边界</h2>
        <ol>
          <li><span class="how-step-num tabular-num">1</span><div><h3>放入图表与配文</h3><p>一张截图就能开始。没有公开来源时，结论严格停留在图内检查。</p></div></li>
          <li><span class="how-step-num tabular-num">2</span><div><h3>逐条校准数值与依据</h3><p>把说法、读数与适用公开来源并置对照，区分矛盾、视觉风险与待核对项。</p></div></li>
          <li><span class="how-step-num tabular-num">3</span><div><h3>带着证据修正或补证</h3><p>人工确认修改建议或补充口径后重新核验，每一步留存可复查记录。</p></div></li>
        </ol>
      </section>

      <details id="sample-dock" class="room-samples">
        <summary>只有截图？浏览 {{ samples.length }} 个团队自制图内样例 <span aria-hidden="true">▾</span></summary>
        <p class="room-support">只检查截图内的关系，不将其当作来源核验。</p>
        <label class="room-button secondary" for="landing-upload">上传截图做图内检查<input id="landing-upload" class="room-file-input" type="file" accept="image/png,image/jpeg,image/webp" @change="uploadScreenshot($event)" /></label>
        <div v-if="loadError" class="landing-error" role="alert">{{ loadError }} <button type="button" @click="loadSamples">重新载入</button></div>
        <p v-else-if="samplesLoading" role="status">正在载入图内样例…</p>
        <div v-else class="room-sample-grid"><button v-for="item in samples" :key="item.id" type="button" class="room-sample" @click="openSample(item.id)"><img :src="item.imageUrl" :alt="item.name" loading="lazy" /><span class="room-tag">{{ sampleKind(item.id) }}</span><strong>{{ item.name }}</strong><span>{{ item.description }}</span></button></div>
      </details>

      <footer class="room-footer"><span>图证 · 无公开来源时结论仅限图内信息，不作真实世界定论</span><a href="#how-it-works">了解检查范围与用法 ↑</a></footer>
    </main>
  </div>
</template>
