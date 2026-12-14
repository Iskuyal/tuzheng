<script setup lang="ts">
// 玻璃下拉选择（GlassSelect）的 Vue 薄包装：label、options、value 与选中回调一一映射。
import { createElement } from "react";
import { normalizeClass, onBeforeUnmount, onMounted, ref, useAttrs, watchEffect } from "vue";
import { EnhancedGlassSelect } from "./glass-controls";
import { ensureGlassThemeSync, resolveGlassPreset, useDarkGlassScheme } from "./glass-optics";
import { createGlassIsland, type GlassIsland } from "./mount";

defineOptions({ inheritAttrs: false });

export type GlassSelectOptionItem = { value: string; label: string; disabled?: boolean };

const props = withDefaults(
  defineProps<{
    label: string;
    options: GlassSelectOptionItem[];
    modelValue?: string | null;
    placeholder?: string;
    disabled?: boolean;
    name?: string;
    className?: string;
  }>(),
  { modelValue: null, placeholder: "", disabled: false, name: "", className: "" },
);

const emit = defineEmits<{ "update:modelValue": [value: string | null] }>();
const attrs = useAttrs();
const host = ref<HTMLElement | null>(null);
let island: GlassIsland | null = null;
const mounted = ref(false);
const isDark = useDarkGlassScheme();

function build() {
  const field = resolveGlassPreset("field", isDark.value);
  const { class: klass, ...rest } = attrs as Record<string, unknown>;
  const className = normalizeClass([props.className, klass as string]);
  return createElement(EnhancedGlassSelect, {
    label: props.label,
    options: props.options.map((option) => ({
      ...option,
      label: createElement("span", { "data-glass-value": option.value }, option.label),
    })),
    value: props.modelValue ?? null,
    placeholder: props.placeholder || undefined,
    disabled: props.disabled,
    name: props.name || undefined,
    tint: field.tint,
    blur: field.blur,
    optics: field.optics,
    className,
    onValueChange: (next: string | null) => emit("update:modelValue", next),
    ...rest,
  } as never);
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
  island?.render(build());
}, { flush: "post" });
</script>

<template>
  <span ref="host" class="glass-island" style="display: contents"></span>
</template>
