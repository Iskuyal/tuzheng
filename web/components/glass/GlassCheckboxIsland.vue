<script setup lang="ts">
// 玻璃复选框（Checkbox）的 Vue 薄包装：模块级稳定宿主负责把 data-testid 落在真正的 role=checkbox 上，
// 确保 Playwright .check() 与辅助功能定位不断，且不改动 liquid-glass 原件。
import { createElement, useLayoutEffect, useRef } from "react";
import { normalizeClass, onBeforeUnmount, onMounted, ref, useAttrs, watchEffect } from "vue";
import { Checkbox, type CheckboxProps } from "../liquid-glass/controls/Checkbox";
import { createGlassIsland, type GlassIsland } from "./mount";

function CheckboxHost(props: {
  checkboxProps: CheckboxProps;
  className: string;
  testid: string;
}) {
  const wrap = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const control = wrap.current?.querySelector<HTMLElement>('[role="checkbox"]');
    if (!control) return;
    if (props.testid) control.setAttribute("data-testid", props.testid);
    else control.removeAttribute("data-testid");
  }, [props.testid]);
  return createElement(
    "div",
    { ref: wrap, className: props.className || undefined, style: { display: "inline-flex", alignItems: "center" } },
    createElement(Checkbox, props.checkboxProps),
  );
}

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
    testid?: string;
    className?: string;
  }>(),
  { description: "", disabled: false, size: "md", shape: "rounded", name: "", color: undefined, testid: "", className: "" },
);

const emit = defineEmits<{ "update:checked": [checked: boolean] }>();
const attrs = useAttrs();
const host = ref<HTMLElement | null>(null);
let island: GlassIsland | null = null;
const mounted = ref(false);

function build() {
  const { class: klass, "data-testid": attrTestid } = attrs as Record<string, unknown>;
  const className = normalizeClass([props.className, klass as string]);
  const testid = props.testid || (typeof attrTestid === "string" ? attrTestid : "");
  return createElement(CheckboxHost, {
    className,
    testid,
    checkboxProps: {
      checked: props.checked,
      onChange: (next: boolean) => emit("update:checked", next),
      label: props.label,
      description: props.description || undefined,
      disabled: props.disabled,
      size: props.size,
      shape: props.shape,
      name: props.name || undefined,
      color: props.color,
    },
  });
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
  <span ref="host" class="glass-island" style="display: contents"></span>
</template>
