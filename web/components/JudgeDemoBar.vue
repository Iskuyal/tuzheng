<script setup lang="ts">
/**
 * 评委 3 分钟体验条：四张一键卡片。
 *
 * 前三张走 POST /api/audit/sample 与 POST /api/audit/check —— 两条都是确定性路由，
 * 不碰模型、不要密钥，所以卡上就写「0 次模型调用」。
 * 第四张进来源核验，确实要模型密钥，卡上照实标注，不能让人以为它也免 Key。
 */
import { computed } from "vue";

type DemoCard = {
  id: string;
  title: string;
  what: string;
  to: string;
  requiresKey: boolean;
};

const props = defineProps<{ variant: "landing" | "source" }>();
const emit = defineEmits<{ "load-sample": [] }>();

const CARDS: DemoCard[] = [
  {
    id: "conflict",
    title: "图内矛盾",
    what: "80 万元涨到 100 万元，标题写增长 40%；规则当场算给你看，应为 25%。",
    to: "/audit?sample=conflict&autocheck=1",
    requiresKey: false,
  },
  {
    id: "axis-truncated",
    title: "纵轴被截断",
    what: "纵轴从 80 起，2024 年那根柱子高度是 0，差值被放大成「陡增」。",
    to: "/audit?sample=axis-truncated&autocheck=1",
    requiresKey: false,
  },
  {
    id: "multi-claims",
    title: "多条主张分组核对",
    what: "一张图三条主张，逐条给出各自的图内结论，不互相顶替。",
    to: "/audit?sample=multi-claims&autocheck=1",
    requiresKey: false,
  },
  {
    id: "source-sample",
    title: "来源核验样例",
    what: "CPI 图文，把「比上月上涨 0.8%」接到收录资料上，逐条落到依据。",
    to: "/source-audit?sample=cpi-2025-12",
    requiresKey: true,
  },
];

const cards = computed(() => (props.variant === "landing" ? CARDS : CARDS.filter((card) => card.requiresKey)));

function tagOf(card: DemoCard): string {
  return card.requiresKey ? "此卡需要模型密钥" : "0 次模型调用";
}

function ariaOf(card: DemoCard): string {
  return card.requiresKey
    ? `来源核验样例：此卡需要模型密钥，进入后先载入 CPI 样例再运行核验。`
    : `免 Key 演示：${card.title}，点开即用内置样例与确定性规则给出结果，不调用模型。`;
}

const sourceCard = CARDS[CARDS.length - 1] as DemoCard;
</script>

<template>
  <section v-if="variant === 'landing'" class="judge-demo" aria-labelledby="judge-demo-title">
    <div class="judge-demo-head">
      <p class="judge-demo-kicker">评委 3 分钟体验</p>
      <h2 id="judge-demo-title" class="judge-demo-title">点一张卡，直接看结论</h2>
      <p class="judge-demo-lead">
        前三张用内置样例与确定性规则，点进去就自动核对，不联网、不调用模型。第四张是来源核验，需要模型密钥。
      </p>
    </div>
    <ul class="judge-demo-grid">
      <li v-for="card in cards" :key="card.id" class="judge-demo-item">
        <RouterLink
          class="judge-demo-card"
          :to="card.to"
          :data-testid="`judge-demo-card-${card.id}`"
          :aria-label="ariaOf(card)"
        >
          <span class="judge-demo-card-title">{{ card.title }}</span>
          <span class="judge-demo-card-what">{{ card.what }}</span>
          <span class="judge-demo-card-tag" :class="{ 'is-key': card.requiresKey }">{{ tagOf(card) }}</span>
        </RouterLink>
      </li>
    </ul>
  </section>

  <aside v-else class="judge-demo judge-demo-source" aria-labelledby="judge-demo-source-title">
    <div class="judge-demo-head">
      <p class="judge-demo-kicker">这一条不免 Key</p>
      <h2 id="judge-demo-source-title" class="judge-demo-title">来源核验要模型密钥</h2>
      <p class="judge-demo-lead">
        这张卡会把图文接到收录资料上，运行前先调用模型读图与解析主张。没有密钥时请先在设置页配置；只想看结果，可以回首页看历史回放。
      </p>
    </div>
    <button
      type="button"
      class="judge-demo-card judge-demo-card-button"
      data-testid="judge-demo-card-source-sample"
      :aria-label="ariaOf(sourceCard)"
      @click="emit('load-sample')"
    >
      <span class="judge-demo-card-title">{{ sourceCard.title }}</span>
      <span class="judge-demo-card-what">{{ sourceCard.what }}</span>
      <span class="judge-demo-card-tag is-key">此卡需要模型密钥 · 点此载入样例</span>
    </button>
  </aside>
</template>
