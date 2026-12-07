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
        <span class="demo-health-dot" aria-hidden="true"></span>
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
        class="demo-health-button secondary"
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
.demo-health-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 18px;
  margin: 0 0 12px;
  padding: 12px 16px;
  border: 1px solid var(--sk-line);
  border-radius: var(--sk-r-card);
  background: var(--sk-bg);
  color: var(--sk-text-primary);
  box-shadow: var(--sk-shadow-sm);
}
.demo-health-banner.is-exhausted {
  border-color: var(--sk-amber-border);
  background: var(--sk-amber-fill);
}
.demo-health-copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.demo-health-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--sk-text-primary);
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
}
.demo-health-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--sk-verified);
  flex: none;
}
.demo-health-banner.is-exhausted .demo-health-dot { background: var(--sk-amber); }
.demo-health-note { margin: 0; color: var(--sk-text-secondary); font-size: 12px; line-height: 18px; }
.demo-health-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.demo-health-button {
  min-height: var(--sk-touch);
  padding: 8px 14px;
  border: 1px solid var(--sk-line-strong);
  border-radius: var(--sk-r-pill);
  background: var(--sk-bg);
  color: var(--sk-text-primary);
  font-family: var(--sk-font-text);
  font-size: 13px;
  font-weight: 600;
  line-height: 18px;
  cursor: pointer;
  transition: var(--sk-t-color);
}
.demo-health-button:hover { background: var(--sk-fill-2); border-color: var(--sk-text-secondary); }
@media (max-width: 760px) {
  .demo-health-actions { width: 100%; }
  .demo-health-button { flex: 1 1 auto; }
}
</style>
