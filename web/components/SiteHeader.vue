<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import GlassButtonIsland from "./glass/GlassButtonIsland.vue";
import GlassLinkIsland from "./glass/GlassLinkIsland.vue";

const menuOpen = ref(false);
const menuButton = ref<{ focus: (options?: FocusOptions) => void } | null>(null);
const route = useRoute();
const router = useRouter();

const links = [
  { href: "/", label: "首页" },
  { href: "/audit", label: "审计工作台" },
  { href: "/source-audit", label: "来源核验" },
] as const;
const settingsLink = { href: "/settings", label: "模型设置" } as const;

function active(href: string): boolean {
  return href === "/" ? route.path === "/" : route.path === href || route.path.startsWith(href + "/");
}

function closeMenu(): void {
  menuOpen.value = false;
}

function go(href: string): void {
  closeMenu();
  if (route.path !== href) void router.push(href);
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
      <div class="site-nav-main">
      <GlassLinkIsland
        v-for="link in links"
        :key="link.href"
        class="site-nav-link"
        :href="link.href"
        :label="link.label"
        size="lg"
        :material="active(link.href) ? 'tinted' : 'clear'"
        :class-name="active(link.href) ? 'site-nav-link bg-white text-neutral-900' : 'site-nav-link'"
        :aria-current="active(link.href) ? 'page' : undefined"
        @navigate="go"
      />
      </div>
      <GlassLinkIsland
        class="site-nav-link site-nav-settings"
        :href="settingsLink.href"
        :label="settingsLink.label"
        size="lg"
        :material="active(settingsLink.href) ? 'tinted' : 'clear'"
        :class-name="active(settingsLink.href) ? 'site-nav-link site-nav-settings bg-white text-neutral-900' : 'site-nav-link site-nav-settings'"
        :aria-current="active(settingsLink.href) ? 'page' : undefined"
        @navigate="go"
      />
    </nav>
  </header>
</template>
