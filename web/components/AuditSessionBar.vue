<script setup lang="ts">
import GlassButtonIsland from "./glass/GlassButtonIsland.vue";

defineProps<{
  disabled: boolean;
  notice?: string;
}>();

defineEmits<{ reset: [] }>();
</script>

<template>
  <div class="audit-session">
    <div class="claim-audit-bar">
      <span>记录只保留在本次会话；刷新、切换图片或重置后清空。</span>
      <GlassButtonIsland
        class="reset-audit-glass"
        label="重置本次审计"
        size="lg"
        material="tinted"
        type="button"
        :disabled="disabled"
        @click="$emit('reset')"
      />
    </div>
    <p v-if="notice" class="reset-notice" role="status">{{ notice }}</p>
  </div>
</template>

<style scoped>
/* 玻璃 host 由 React 渲染，拿不到 scoped 属性，配色与内距一律走 :deep()。 */
.audit-session :deep(.reset-audit-glass) {
  background: var(--sk-bg);
  color: var(--sk-text-primary);
  padding: 0 18px;
  font-family: var(--sk-font-text);
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: -0.224px;
}
</style>
