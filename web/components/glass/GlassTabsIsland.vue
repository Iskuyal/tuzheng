<script setup lang="ts">
// 玻璃分段控件（GlassTabs）的 Vue 薄包装：选项文本由调用方给出，选中值双向同步。
import { createElement } from "react";
import { normalizeClass, onBeforeUnmount, onMounted, ref, useAttrs, watchEffect } from "vue";
import { GlassTabs } from "../liquid-glass/glass-tabs";
import { ensureGlassThemeSync } from "./glass-optics";
import { createGlassIsland, type GlassIsland } from "./mount";

defineOptions({ inheritAttrs: false });

export type GlassTabItem = { value: string; label: string; testid?: string; itemClass?: string };

const props = withDefaults(
  defineProps<{
    options: GlassTabItem[];
    modelValue: string | null;
    ariaLabel: string;
    size?: "sm" | "md" | "lg";
    orientation?: "horizontal" | "vertical";
    name?: string;
    className?: string;
  }>(),
  { size: "lg", orientation: "horizontal", name: "", className: "" },
);

const emit = defineEmits<{ "update:modelValue": [value: string] }>();
const attrs = useAttrs();
const host = ref<HTMLElement | null>(null);
let island: GlassIsland | null = null;
const mounted = ref(false);

function build() {
  const { class: klass, ...rest } = attrs as Record<string, unknown>;
  const className = normalizeClass(["glass-tabs-track", props.className, klass as string]);
  return createElement(GlassTabs, {
    options: props.options.map((option) => (
      option.testid || option.itemClass
        ? {
            value: option.value,
            label: createElement(
              "span",
              {
                "data-testid": option.testid || undefined,
                className: option.itemClass || undefined,
              },
              option.label,
            ),
          }
        : { value: option.value, label: option.label }
    )),
    value: props.modelValue,
    onValueChange: (next: string) => emit("update:modelValue", next),
    "aria-label": props.ariaLabel,
    size: props.size,
    orientation: props.orientation,
    name: props.name || undefined,
    highlightClassName: "bg-white/90 shadow-sm dark:bg-white/18",
    className,
    ...rest,
  } as never);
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
</script>

<template>
  <div ref="host" class="glass-island" style="display: contents"></div>
</template>
