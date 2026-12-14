<script setup lang="ts">
// 玻璃按钮的 Vue 薄包装：这里只做「Vue 属性 → React 元素」的翻译，
// DOM 里一个容器 + 一个 React root，视觉全部由 liquid-glass 的组件画。
// 图标传字符串键（见 icons.tsx），不传 React 元素。
import { createElement } from "react";
import { computed, normalizeClass, onBeforeUnmount, onMounted, ref, useAttrs, watchEffect } from "vue";
import { EnhancedGlassButton } from "./glass-controls";
import { ensureGlassThemeSync, inferButtonPreset, resolveGlassPreset, useDarkGlassScheme, type GlassPreset } from "./glass-optics";
import { createGlassIsland, type GlassIsland } from "./mount";
import { glassIcon } from "./icons";

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    label: string;
    /** icons.tsx 里的键：arrow-right / upload / menu / close / check / external */
    icon?: string;
    iconPosition?: "start" | "end";
    /** 只允许 lg(48) 或 xl(64)：全站触控目标 ≥ 44px。 */
    size?: "lg" | "xl";
    material?: "clear" | "tinted";
    /** 方案 D 光学预设档位；不传时按类名语义自动匹配。 */
    preset?: GlassPreset;
    tint?: number;
    blur?: number;
    /** 附加 className；原件里的 class / data-testid / role / aria-* 也从 attrs 原样透传。 */
    className?: string;
    disabled?: boolean;
    testid?: string;
    type?: "button" | "submit" | "reset";
  }>(),
  {
    icon: "",
    iconPosition: "end",
    size: "lg",
    material: "clear",
    className: "",
    disabled: false,
    testid: "",
    type: "button",
  },
);

const emit = defineEmits<{ click: [event: MouseEvent] }>();

const attrs = useAttrs();
const host = ref<HTMLElement | null>(null);
let island: GlassIsland | null = null;
// 挂载完成才允许渲染：watchEffect 第一次在 setup 里跑时 island 还是 null，
// 直接 return 会让它一个依赖都收集不到，之后 props 变了也不重渲染（曾导致按钮永久 disabled）。
const mounted = ref(false);
const isDark = useDarkGlassScheme();

const forwarded = computed(() => {
  const { class: klass, style, ...rest } = attrs as Record<string, unknown>;
  const className = normalizeClass([props.className, klass as string]);
  return { className, style: style as Record<string, unknown> | undefined, rest };
});

function build() {
  const { className, style, rest } = forwarded.value;
  const resolved = resolveGlassPreset(inferButtonPreset(props.preset, className, props.material), isDark.value);
  const extra: Record<string, unknown> = { ...rest };
  if (style) extra.style = style;
  if (props.testid) extra["data-testid"] = props.testid;
  return createElement(
    EnhancedGlassButton,
    {
      material: resolved.material,
      size: props.size,
      tint: props.tint ?? resolved.tint,
      blur: props.blur ?? resolved.blur,
      optics: resolved.optics,
      disabled: props.disabled,
      type: props.type,
      icon: glassIcon(props.icon),
      iconPosition: props.iconPosition,
      className,
      onClick: (event: MouseEvent) => emit("click", event),
      ...extra,
    } as never,
    props.label,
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

// props 与 attrs 任一变化都重渲染那棵小树；flush: post 保证在 DOM 更新之后。
watchEffect(() => {
  if (!mounted.value) return;
  paint();
}, { flush: "post" });

// 键盘可达性：调用方拿到的 ref 要能真的聚焦到 React 画出来的那个 <button>。
defineExpose({
  focus(options?: FocusOptions) {
    const el = host.value?.querySelector("button");
    el?.focus(options);
  },
});
</script>

<template>
  <!-- display: contents：容器不生成盒子，玻璃按钮直接当父级 flex/grid 的子项，布局不受影响。 -->
  <div ref="host" class="glass-island" style="display: contents"></div>
</template>
