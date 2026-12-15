<script setup lang="ts">
// 玻璃复选框（Checkbox）的 Vue 薄包装。
import { createElement } from "react";
import { computed, onBeforeUnmount, onMounted, ref, useAttrs, watchEffect } from "vue";
import { Checkbox } from "../liquid-glass/controls/Checkbox";
import { createGlassIsland, type GlassIsland } from "./mount";

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    checked: boolean;
    label: string;
    description?: string;
    disabled?: boolean;
    size?: "sm" | "md" | "lg";
    shape?: "rounded" | "circle";
    name?: string;
    color?: string;
  }>(),
  { description: "", disabled: false, size: "md", shape: "rounded", name: "", color: undefined },
);

const emit = defineEmits<{ "update:checked": [checked: boolean] }>();
const attrs = useAttrs();
// data-testid 属于真正的按钮控件，不留在外层 display:contents 包装上。
const wrapperAttrs = computed(() => {
  const { "data-testid": _testid, ...rest } = attrs as Record<string, unknown>;
  return rest;
});
const host = ref<HTMLElement | null>(null);
let island: GlassIsland | null = null;
const mounted = ref(false);

function build() {
  const { class: _klass, "data-testid": testid, ...rest } = attrs as Record<string, unknown>;
  return createElement(Checkbox, {
    testid: typeof testid === "string" ? testid : undefined,
    checked: props.checked,
    onChange: (next: boolean) => emit("update:checked", next),
    label: props.label,
    description: props.description || undefined,
    disabled: props.disabled,
    size: props.size,
    shape: props.shape,
    name: props.name || undefined,
    color: props.color,
    ...rest,
  } as never);
}

onMounted(() => {
  if (!host.value) return;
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
  <span class="glass-island" style="display: contents" v-bind="wrapperAttrs"><span ref="host" style="display: contents"></span></span>
</template>
