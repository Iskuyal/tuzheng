<script setup lang="ts">
import { ref } from "vue";

const menuOpen = ref(false);
const menuButton = ref<HTMLButtonElement | null>(null);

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
    <button
      ref="menuButton"
      class="mobile-menu-button"
      type="button"
      :aria-expanded="menuOpen"
      aria-controls="site-navigation"
      :aria-label="menuOpen ? '关闭导航菜单' : '打开导航菜单'"
      @click="menuOpen = !menuOpen"
    >
      <span>菜单</span><span class="menu-glyph" :class="{ open: menuOpen }" aria-hidden="true"><i></i><i></i><i></i></span>
    </button>
    <nav id="site-navigation" class="site-nav" :class="{ open: menuOpen }" aria-label="主导航">
      <div class="site-nav-segmented">
        <RouterLink class="site-nav-link" active-class="active" exact-active-class="active" to="/" @click="closeMenu">首页</RouterLink>
        <RouterLink class="site-nav-link" active-class="active" to="/audit" @click="closeMenu">审计工作台</RouterLink>
        <RouterLink class="site-nav-link" active-class="active" to="/source-audit" @click="closeMenu">来源核验</RouterLink>
      </div>
      <RouterLink class="site-nav-link site-nav-settings" active-class="active" to="/settings" @click="closeMenu">
        <span class="nav-settings-pip" aria-hidden="true"></span>
        <span>模型设置</span>
      </RouterLink>
    </nav>
  </header>
</template>
