<script setup lang="ts">
/**
 * 「语音听懂这条核验」按钮 + 白话文稿。
 *
 * 设计要点：能念就念，念不了就把话交回给文字稿——按钮永远不报错，
 * 也永远不因为设备不支持就把用户堵在一条走不通的路上。
 *
 * 三个动作都是玻璃按钮（朗读 / 停止 / 复制文稿）。玻璃 host 由 React 渲染，
 * 拿不到 Vue 的 scoped 属性，所以取色样式一律写在 :deep() 里。
 */
import { computed, onBeforeUnmount, ref } from "vue";

import { createSpeechReadout, isSupported, type SpeechReadoutStatus } from "../speech-readout.js";
import GlassButtonIsland from "./glass/GlassButtonIsland.vue";

const props = withDefaults(defineProps<{ script: string; supported?: boolean }>(), {
  supported: undefined,
});

const supportedEnv = ref(props.supported ?? isSupported());
const status = ref<SpeechReadoutStatus>("idle");
const copyState = ref<"idle" | "done" | "failed">("idle");

const controller = supportedEnv.value ? createSpeechReadout() : null;
if (controller) {
  controller.subscribe((next) => {
    status.value = next;
  });
}

const canSpeak = computed(() => controller !== null && supportedEnv.value);
const isSpeaking = computed(() => status.value === "speaking");
const isPaused = computed(() => status.value === "paused");
const hasScript = computed(() => (props.script ?? "").trim().length > 0);

const playLabel = computed(() => {
  if (isSpeaking.value) return "暂停";
  if (isPaused.value) return "继续朗读";
  return "朗读解读";
});

function togglePlay(): void {
  if (!controller) return;
  if (isSpeaking.value) {
    controller.pause();
    return;
  }
  if (isPaused.value) {
    controller.resume();
    return;
  }
  const started = controller.play(props.script ?? "");
  if (!started) {
    // 念不出来就退回文字稿，而不是留一个「点了没反应」的按钮。
    supportedEnv.value = false;
  }
}

function stop(): void {
  controller?.stop();
  status.value = "idle";
}

async function copyScript(): Promise<void> {
  const text = props.script ?? "";
  const clipboard = (globalThis as unknown as { navigator?: { clipboard?: { writeText?: (value: string) => Promise<void> } } })
    .navigator?.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    copyState.value = "failed";
    return;
  }
  try {
    await clipboard.writeText(text);
    copyState.value = "done";
  } catch {
    // 复制失败也不提示错误，用户还能自己选中文字。
    copyState.value = "failed";
  }
}

onBeforeUnmount(() => {
  controller?.stop();
});
</script>

<template>
  <section class="speech-readout" aria-labelledby="speech-readout-heading">
    <h3 id="speech-readout-heading" class="speech-readout-title">语音听懂这条核验</h3>

    <template v-if="canSpeak">
      <p class="speech-readout-hint">一段一百多字的白话，慢速念一遍，听完就明白这条核验说了什么。</p>
      <div class="speech-readout-actions">
        <GlassButtonIsland
          class="speech-readout-button"
          type="button"
          :label="playLabel"
          :aria-label="playLabel + '这条核验的白话解读'"
          size="lg"
          material="tinted"
          @click="togglePlay"
        />
        <GlassButtonIsland
          v-if="isSpeaking || isPaused"
          class="speech-readout-button secondary"
          type="button"
          label="停止"
          aria-label="停止朗读"
          size="lg"
          material="tinted"
          @click="stop"
        />
      </div>
      <p v-if="isSpeaking" class="speech-readout-state" role="status">正在朗读，可以随时暂停。</p>
      <p v-else-if="isPaused" class="speech-readout-state" role="status">已暂停，点「继续朗读」接着听。</p>
    </template>

    <template v-else>
      <p class="speech-readout-hint speech-readout-fallback">本设备不支持语音朗读，这是文字稿。</p>
      <p v-if="!hasScript" class="speech-readout-hint">这次没有可朗读的白话稿。</p>
      <div v-else class="speech-readout-script">
        <p>{{ script }}</p>
      </div>
      <div v-if="hasScript" class="speech-readout-actions">
        <GlassButtonIsland
          class="speech-readout-button secondary"
          type="button"
          label="复制文稿"
          size="lg"
          material="tinted"
          @click="copyScript"
        />
        <span v-if="copyState === 'done'" class="speech-readout-state" role="status">已复制</span>
      </div>
    </template>
  </section>
</template>

<style scoped>
.speech-readout {
  --sr-ink: var(--sk-text-primary);
  --sr-muted: var(--sk-text-secondary);
  --sr-line: var(--sk-line);
  --sr-paper: var(--sk-bg);
  --sr-teal-pale: var(--sk-fill-2);
  display: grid;
  gap: 10px;
  padding: 18px 20px;
  border: 1px solid var(--sr-line);
  border-radius: var(--sk-r-card);
  background: var(--sr-paper);
  color: var(--sr-ink);
  font-size: 14px;
  line-height: 20px;
  letter-spacing: -0.224px;
}
.speech-readout-title { margin: 0; color: var(--sr-ink); font-size: 17px; font-weight: 600; line-height: 25px; letter-spacing: -0.374px; }
.speech-readout-hint { margin: 0; color: var(--sr-muted); font-size: 14px; line-height: 20px; letter-spacing: -0.224px; }
.speech-readout-fallback { color: var(--sr-ink); }

.speech-readout-actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }

/* 玻璃自己画形状与光影；这里只交代「取色底色 + 可读文字色」。
   tinted 材料会临时摘掉 data-glass-ready 读 host 的 background-color，
   所以底色写在这两个类上；不写渐变、不设圆角与高度。 */
.speech-readout-actions :deep(.speech-readout-button) {
  background: var(--sk-button-solid);
  color: var(--sk-on-accent);
  font-family: var(--sk-font-text);
  font-size: 14px;
  font-weight: 600;
  padding: 0 20px;
}
.speech-readout-actions :deep(.speech-readout-button:hover) {
  background: var(--sk-button-solid);
  color: var(--sk-on-accent);
}
.speech-readout-actions :deep(.speech-readout-button.secondary) {
  background: var(--sk-bg);
  color: var(--sk-text-primary);
  padding: 0 18px;
}
.speech-readout-actions :deep(.speech-readout-button.secondary:hover) {
  background: var(--sk-bg);
  color: var(--sk-text-primary);
}

.speech-readout-state { margin: 0; color: var(--sr-muted); font-size: 12px; line-height: 16px; letter-spacing: -0.12px; }
.speech-readout-script {
  padding: 12px 14px;
  border: 1px solid var(--sk-line);
  border-radius: var(--sk-r-block);
  background: var(--sk-fill-2);
}
.speech-readout-script p { margin: 0; color: var(--sr-ink); font-size: 17px; line-height: 25px; letter-spacing: -0.374px; }

@media (max-width: 480px) {
  .speech-readout { padding: 16px 14px; }
  .speech-readout-actions { width: 100%; }
  .speech-readout-actions :deep(.speech-readout-button) { width: 100%; }
}
</style>
