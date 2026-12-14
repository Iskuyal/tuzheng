<script setup lang="ts">
// 玻璃底板（GlassLayer 的 Vue 薄包装）。原件文档写明 GlassLayer 就是给「你自己的元素」用的：
// host 带 data-glass-host，GlassLayer 必须是 host 的第一个子节点，其余内容照常放在里面。
//
// 这里反过来让 React 拥有 host 与内容槽，Vue 用 Teleport 把自己的内容投进去 ——
// 这样原生 <select>/<textarea>/分段控件都能保留原语义与定位符（getByRole/selectOption 不受影响），
// 而形状、折射、高光、悬停/按下的弹簧全部由 kit 画。
import { createElement, useEffect, useRef } from "react";
import { computed, normalizeClass, onBeforeUnmount, onMounted, ref, useAttrs, watchEffect } from "vue";
import { GlassLayer, type GlassOptics } from "../liquid-glass/glass-layer";
import { ensureGlassThemeSync, resolveGlassPreset, useDarkGlassScheme, type GlassPreset } from "./glass-optics";
import { createGlassIsland, type GlassIsland } from "./mount";

// host 组件必须是**模块级稳定引用**：每次渲染新建函数组件会让 React 整棵卸载重建，
// GlassLayer 的 effect 反复销毁，玻璃永远画不出来（canvas 停在 300×150）。
function GlassHost(props: {
  className?: string;
  style?: Record<string, unknown>;
  material: "clear" | "tinted";
  tint: number;
  blur: number;
  optics?: GlassOptics;
  swell: boolean;
  pull: boolean;
  onContent: (el: HTMLElement | null) => void;
  rest: Record<string, unknown>;
}) {
  const content = useRef<HTMLElement | null>(null);
  useEffect(() => {
    props.onContent(content.current);
  });
  return createElement(
    "div",
    { "data-glass-host": "", className: props.className, style: props.style, ...props.rest },
    createElement(GlassLayer, {
      material: props.material,
      tint: props.tint,
      blur: props.blur,
      optics: props.optics,
      swell: props.swell,
      pull: props.pull,
    } as never),
    createElement("div", { ref: content, className: "contents" }),
  );
}

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    material?: "clear" | "tinted";
    /** 方案 D 光学预设档位（chip / field / active / control / solid）。 */
    preset?: GlassPreset;
    tint?: number;
    blur?: number;
    optics?: GlassOptics;
    /** 悬停膨胀/按下生长。静止的容器面板用 false。 */
    swell?: boolean;
    /** 按住拖动时跟随指针（按钮类才需要）。 */
    pull?: boolean;
    /** 附加类名，落在 host 上（尺寸、圆角、底色都靠它）。 */
    className?: string;
  }>(),
  {
    material: "clear",
    swell: false,
    pull: false,
    className: "",
  },
);

const attrs = useAttrs();
const outer = ref<HTMLElement | null>(null);
const contentHost = ref<HTMLElement | null>(null);
let island: GlassIsland | null = null;
const mounted = ref(false);
const isDark = useDarkGlassScheme();

const forwarded = computed(() => {
  const { class: klass, style, ...rest } = attrs as Record<string, unknown>;
  return { className: normalizeClass([props.className, klass as string]), style, rest };
});

function build() {
  const { className, style, rest } = forwarded.value;
  const preset = props.preset
    ? resolveGlassPreset(props.preset, isDark.value)
    : props.material === "clear"
      ? resolveGlassPreset("chip", isDark.value)
      : null;
  const material = props.preset ? preset!.material : props.material;
  const tint = props.tint ?? preset?.tint ?? 0.6;
  const blur = props.blur ?? preset?.blur ?? 0;
  const optics = props.optics ?? preset?.optics;
  return createElement(GlassHost, {
    className,
    style: style as Record<string, unknown> | undefined,
    material,
    tint,
    blur,
    optics,
    swell: props.swell,
    pull: props.pull,
    onContent: (el: HTMLElement | null) => {
      if (contentHost.value !== el) contentHost.value = el;
    },
    rest,
  } as never);
}

function paint(): void {
  island?.render(build());
}

onMounted(() => {
  if (!outer.value) return;
  ensureGlassThemeSync();
  island = createGlassIsland(outer.value);
  mounted.value = true;
});

onBeforeUnmount(() => {
  island?.unmount();
  island = null;
  contentHost.value = null;
});

watchEffect(() => {
  if (!mounted.value) return;
  paint();
}, { flush: "post" });
</script>

<template>
  <div ref="outer" class="glass-surface" style="display: contents"></div>
  <Teleport v-if="contentHost" :to="contentHost">
    <slot />
  </Teleport>
</template>