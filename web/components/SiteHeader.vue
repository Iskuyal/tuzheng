<script setup lang="ts">
import { ref } from "vue";
import GlassButtonIsland from "./glass/GlassButtonIsland.vue";
import GlassSurfaceIsland from "./glass/GlassSurfaceIsland.vue";

const menuOpen = ref(false);
const menuButton = ref<{ focus: (options?: FocusOptions) => void } | null>(null);

function closeMenu(): void {
  menuOpen.value = false;
}

function closeMenuWithEscape(): void {
  if (!menuOpen.value) return;
  closeMenu();
  menuButton.value?.focus();
}
</script>

<template>
  <header class="topbar site-topbar room-header" :class="{ 'menu-open': menuOpen }" @keydown.esc="closeMenuWithEscape">
    <RouterLink class="brand" to="/" aria-label="图证首页">
      <span class="brand-icon" aria-hidden="true">
        <svg class="room-brand-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round">
          <path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4" />
          <path d="M9 15v-3M12 15V9M15 15v-5" />
        </svg>
      </span>
      <span class="brand-name">图证</span>
    </RouterLink>
    <GlassButtonIsland
      ref="menuButton"
      class="mobile-menu-button"
      :label="menuOpen ? '关闭' : '菜单'"
      :icon="menuOpen ? 'close' : 'menu'"
      size="lg"
      material="tinted"
      type="button"
      :aria-expanded="menuOpen"
      aria-controls="site-navigation"
      :aria-label="menuOpen ? '关闭导航菜单' : '打开导航菜单'"
      @click="menuOpen = !menuOpen"
    />
    <nav id="site-navigation" class="site-nav" :class="{ open: menuOpen }" aria-label="主导航">
      <!-- 导航是链接不是按钮：用玻璃底板托住，role=link 与 active-class 保持不变。 -->
      <GlassSurfaceIsland class="site-nav-glass" material="clear" :tint="0.55">
        <div class="site-nav-segmented">
          <RouterLink class="site-nav-link" active-class="active" exact-active-class="active" to="/" @click="closeMenu">首页</RouterLink>
          <RouterLink class="site-nav-link" active-class="active" to="/audit" @click="closeMenu">审计工作台</RouterLink>
          <RouterLink class="site-nav-link" active-class="active" to="/source-audit" @click="closeMenu">来源核验</RouterLink>
        </div>
      </GlassSurfaceIsland>
      <GlassSurfaceIsland class="site-nav-settings-glass" material="clear" :tint="0.55">
        <RouterLink class="site-nav-link site-nav-settings" active-class="active" to="/settings" @click="closeMenu">模型设置</RouterLink>
      </GlassSurfaceIsland>
    </nav>
  </header>
</template>
<style scoped>
/* 玻璃只做底板：host 提供尺寸与圆角，里面的链接与 active 药丸保持原样式。
   导航是 <a>（role=link 必需），不受 44px 触控门禁约束，底板做 44px 与右边设置入口齐平。 */
.site-nav :deep(.site-nav-glass),
.site-nav :deep(.site-nav-settings-glass) {
  display: inline-flex;
  align-items: center;
  height: 44px;
  border-radius: 999px;
  background: transparent;
}

.site-nav :deep(.site-nav-glass) {
  margin: 0 auto;
  padding: 0 4px;
}

.site-nav :deep(.site-nav-settings-glass) {
  padding: 0 12px;
}

/* 旧的灰色药丸托盘交给玻璃画，这里只留排布。 */
.site-nav :deep(.site-nav-glass .site-nav-segmented) {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0;
  margin: 0;
  border-radius: 999px;
  background: transparent;
}

.site-nav :deep(.site-nav-link) {
  border-radius: 999px;
}

.site-nav :deep(.site-nav-settings) {
  border-radius: 999px;
  background: transparent;
}

.site-nav :deep(.site-nav-settings:hover) {
  background: transparent;
}
</style>
