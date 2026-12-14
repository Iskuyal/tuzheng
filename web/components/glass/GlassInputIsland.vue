<script setup lang="ts">
// 玻璃输入框的 Vue 薄包装：只做「Vue 属性 → React 元素」的翻译，
// 视觉全部由 liquid-glass 的 GlassInput 画；原生 <input> 仍在 DOM 里（type/required/autocomplete 照传），
// 所以 <label> 包裹、getByLabel、input[type=url] 这些既有依赖都不断。
import { createElement } from "react";
import { computed, normalizeClass, onBeforeUnmount, onMounted, ref, useAttrs, watchEffect } from "vue";
import { GlassInput } from "../liquid-glass/glass-input";
import { ensureGlassThemeSync, resolveGlassPreset, useDarkGlassScheme } from "./glass-optics";
import { createGlassIsland, type GlassIsland } from "./mount";

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    modelValue: string;
    type?: string;
    placeholder?: string;
    disabled?: boolean;
    required?: boolean;
    autocomplete?: string;
    inputmode?: "text" | "url" | "email" | "numeric" | "tel" | "search";
    /** 原件三档 32/40/48；全站触控目标 ≥ 44px，只允许 lg。 */
    size?: "lg";
    material?: "clear" | "tinted";
    /** 清除按钮的可读名（中文）。 */
    clearLabel?: string;
    /** 是否带清除液滴。密码框默认关掉，避免遮挡。 */
    clearable?: boolean;
    className?: string;
    testid?: string;
  }>(),
  {
    type: "text",
    placeholder: "",
    disabled: false,
    required: false,
    autocomplete: "",
    inputmode: "text",
    size: "lg",
    material: "clear",
    clearLabel: "清除",
    clearable: true,
    className: "",
    testid: "",
  },
);

const emit = defineEmits<{ "update:modelValue": [value: string]; input: [event: Event] }>();

const attrs = useAttrs();
const host = ref<HTMLElement | null>(null);
let island: GlassIsland | null = null;
// 同 GlassButtonIsland：挂载后首次运行才收集依赖，否则 props 变化不会重渲染。
const mounted = ref(false);
const isDark = useDarkGlassScheme();

const forwarded = computed(() => {
  const { class: klass, style, ...rest } = attrs as Record<string, unknown>;
  const className = normalizeClass([props.className, "glass-field", klass as string]);
  return { className, style: style as Record<string, unknown> | undefined, rest };
});

function build() {
  const { className, style, rest } = forwarded.value;
  const field = resolveGlassPreset("field", isDark.value);
  const extra: Record<string, unknown> = { ...rest };
  if (style) extra.style = style;
  if (props.testid) extra["data-testid"] = props.testid;
  return createElement(GlassInput, {
    size: props.size,
    material: props.material,
    tint: field.tint,
    blur: field.blur,
    optics: field.optics,
    clearable: props.clearable,
    clearLabel: props.clearLabel,
    className,
    type: props.type,
    placeholder: props.placeholder,
    disabled: props.disabled,
    required: props.required,
    autoComplete: props.autocomplete || undefined,
    inputMode: props.inputmode,
    value: props.modelValue,
    onValueChange: (next: string, details?: Event) => {
      emit("update:modelValue", next);
      if (details) emit("input", details);
    },
    ...extra,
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

defineExpose({
  focus(options?: FocusOptions) {
    host.value?.querySelector("input")?.focus(options);
  },
});
</script>

<template>
  <div ref="host" class="glass-island" style="display: contents"></div>
</template>
