<script setup lang="ts">
// 链接样式的玻璃按钮（GlassButton asChild）：Vue 路由链接用 <a href> 保留 role=link 与可打开新标签页的能力，
// 点击交给 Vue Router 处理（Ctrl/Meta/中键等修饰点击不拦截）。
import { createElement } from "react";
import { normalizeClass, onBeforeUnmount, onMounted, ref, useAttrs, watchEffect } from "vue";
import { EnhancedGlassButton } from "./glass-controls";
import { ensureGlassThemeSync, inferButtonPreset, resolveGlassPreset, useDarkGlassScheme, type GlassPreset } from "./glass-optics";
import { createGlassIsland, type GlassIsland } from "./mount";
import { glassIcon } from "./icons";

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    href: string;
    label: string;
    icon?: string;
    iconPosition?: "start" | "end";
    size?: "lg" | "xl";
    material?: "clear" | "tinted";
    preset?: GlassPreset;
    tint?: number;
    blur?: number;
    className?: string;
    testid?: string;
    ariaLabel?: string;
    ariaCurrent?: "page" | undefined;
  }>(),
  {
    icon: "",
    iconPosition: "end",
    size: "lg",
    material: "clear",
    className: "",
    testid: "",
    ariaLabel: "",
    ariaCurrent: undefined,
  },
);

const emit = defineEmits<{ navigate: [href: string] }>();
const attrs = useAttrs();
const host = ref<HTMLElement | null>(null);
let island: GlassIsland | null = null;
const mounted = ref(false);
const isDark = useDarkGlassScheme();

function build() {
  const { class: klass, ...rest } = attrs as Record<string, unknown>;
  const className = normalizeClass([props.className, klass as string]);
  const resolved = resolveGlassPreset(inferButtonPreset(props.preset, className, props.material), isDark.value);
  return createElement(
    EnhancedGlassButton,
    {
      asChild: true,
      material: resolved.material,
      size: props.size,
      tint: props.tint ?? resolved.tint,
      blur: props.blur ?? resolved.blur,
      optics: resolved.optics,
      icon: glassIcon(props.icon),
      iconPosition: props.iconPosition,
      className,
      ...rest,
    } as never,
    createElement(
      "a",
      {
        href: props.href,
        "data-testid": props.testid || undefined,
        "aria-label": props.ariaLabel || undefined,
        "aria-current": props.ariaCurrent,
        onClick: (event: MouseEvent) => {
          if (event.defaultPrevented) return;
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          emit("navigate", props.href);
        },
      },
      props.label,
    ),
  );
}

function paint(): void {
  island?.render(build());
}

onMounted(() => {
  if (!host.value) return;
  ensureGlassThemeSync();
  island = createGlassIsland(host.value);
  mounted.value = true;
});

onBeforeUnmount(() => {
  island?.unmount();
  island = null;
});

watchEffect(() => {
  if (!mounted.value) return;
  paint();
}, { flush: "post" });

defineExpose({
  focus(options?: FocusOptions) {
    host.value?.querySelector("a")?.focus(options);
  },
});
</script>

<template>
  <div ref="host" class="glass-island" style="display: contents"></div>
</template>
