<script setup lang="ts">
// 玻璃基础岛：全页只挂一次（GlassStyles 注入玻璃需要的 CSS；不挂 GlassToaster，理由见 glass-shell.tsx）。
// 容器自身 0 尺寸、不参与布局，玻璃只画在被标记的控件上。
import { onBeforeUnmount, onMounted, ref } from "vue";
import { createGlassIsland, type GlassIsland } from "./components/glass/mount";
import { glassShellElement } from "./components/glass/glass-shell";

const shellEl = ref<HTMLElement | null>(null);
let shellIsland: GlassIsland | null = null;

onMounted(() => {
  if (!shellEl.value) return;
  shellIsland = createGlassIsland(shellEl.value);
  shellIsland.render(glassShellElement());
});

onBeforeUnmount(() => {
  shellIsland?.unmount();
  shellIsland = null;
});
</script>

<template>
  <div ref="shellEl" class="glass-shell" style="display: contents"></div>
  <RouterView v-slot="{ Component }">
    <KeepAlive include="SourceAuditPage">
      <component :is="Component" />
    </KeepAlive>
  </RouterView>
</template>
