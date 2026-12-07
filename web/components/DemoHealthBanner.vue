<script setup lang="ts">
/**
 * 公网演示额度轻提示条。
 * 仅在服务端挂载 /api/health（公网演示模式）时展示，本机开发环境返回 404 则完全隐藏。
 */
import { computed, onMounted, ref } from "vue";
import { fetchDemoHealth, type DemoHealthStatus } from "../demo-health.js";

const emit = defineEmits<{
  "open-replay": [];
  "open-corpus": [];
}>();

const health = ref<DemoHealthStatus | null>(null);
const exhausted = computed(() => Boolean(health.value && health.value.quota.remaining === 0));

onMounted(async () => {
  health.value = await fetchDemoHealth();
});
</script>

<template>
  <aside
    v-if="health"
    class="demo-health-banner"
    :class="{ 'is-exhausted': exhausted }"
    data-testid="demo-health-banner"
    aria-label="公网演示额度提示"
  >
    <div class="demo-health-copy">
      <p class="demo-health-title">
        <template v-if="exhausted">今日公网在线核验额度已用完（0 / {{ health.quota.limit }}）</template>
        <template v-else>公网演示在线 · 今日剩余在线核验 {{ health.quota.remaining }} / {{ health.quota.limit }} 次</template>
      </p>
      <p class="demo-health-note">
        历史真实核验回放、37 份统计局语料检索、提示词注入攻防沙盒与摘要指纹验真全部免密钥、不限额度（v{{ health.version }}）。
      </p>
    </div>
    <div class="demo-health-actions">
      <button
        type="button"
        class="demo-health-button"
        data-testid="demo-health-open-corpus"
        @click="emit('open-corpus')"
      >
        体验 37 份语料检索
      </button>
      <button
        type="button"
        class="demo-health-button secondary"
        data-testid="demo-health-open-replay"
        @click="emit('open-replay')"
      >
        看历史真实回放
      </button>
    </div>
  </aside>
</template>

<style scoped>
.demo-health-banner { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px 18px; margin:0 0 18px; padding:12px 16px; border:1px solid var(--line-strong); border-left:4px solid #2f6b4f; border-radius:var(--sk-r-tight); background:#eef4ea; }
.demo-health-banner.is-exhausted { border-left-color:var(--amber); background:var(--amber-pale); }
.demo-health-copy { display:flex; flex-direction:column; gap:3px; min-width:0; }
.demo-health-title { margin:0; color:var(--ink); font-size:var(--sk-fs-14); font-weight:var(--sk-w-semibold); letter-spacing: var(--sk-ls-14); }
.demo-health-note { margin:0; color:var(--muted); font-size:var(--sk-fs-12); line-height:1.65; letter-spacing: var(--sk-ls-12); }
.demo-health-actions { display:flex; flex-wrap:wrap; gap:8px; }
.demo-health-button { min-height:38px; padding:7px 14px; border:1px solid var(--ink); border-radius:var(--sk-r-tight); background:var(--ink); color:#fffefa; font-weight: var(--sk-w-regular); font-size: var(--sk-fs-12); line-height: 1.5; font-family: inherit; cursor:pointer; letter-spacing: var(--sk-ls-12); }
.demo-health-button:hover { background:#3b496c; }
.demo-health-button.secondary { background:var(--paper); color:var(--ink); border-color:var(--line-strong); }
.demo-health-button.secondary:hover { background:var(--teal-pale); }
@media (max-width:760px) {
  .demo-health-actions { width:100%; }
  .demo-health-button { flex:1 1 auto; }
}
</style>
