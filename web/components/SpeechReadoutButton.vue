<script setup lang="ts">
/**
 * 「语音听懂这条核验」按钮 + 白话文稿。
 *
 * 设计要点：能念就念，念不了就把话交回给文字稿——按钮永远不报错，
 * 也永远不因为设备不支持就把用户堵在一条走不通的路上。
 */
import { computed, onBeforeUnmount, ref } from "vue";

import { createSpeechReadout, isSupported, type SpeechReadoutStatus } from "../speech-readout.js";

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
        <button
          type="button"
          class="speech-readout-button"
          :aria-label="playLabel + '这条核验的白话解读'"
          @click="togglePlay"
        >
          <span class="speech-readout-icon" aria-hidden="true">{{ isSpeaking ? "❚❚" : "▶" }}</span>
          <span>{{ playLabel }}</span>
        </button>
        <button
          v-if="isSpeaking || isPaused"
          type="button"
          class="speech-readout-button secondary"
          aria-label="停止朗读"
          @click="stop"
        >
          <span class="speech-readout-icon" aria-hidden="true">■</span>
          <span>停止</span>
        </button>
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
        <button type="button" class="speech-readout-button secondary" @click="copyScript">
          <span class="speech-readout-icon" aria-hidden="true">⧉</span>
          <span>复制文稿</span>
        </button>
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
.speech-readout-button {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  justify-content: center;
  min-height: var(--sk-touch);
  padding: 10px 18px;
  border: 1px solid var(--sk-invert-bg);
  border-radius: var(--sk-r-pill);
  background: var(--sk-invert-bg);
  color: var(--sk-invert-text);
  font-family: var(--sk-font-text);
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  letter-spacing: -0.224px;
  cursor: pointer;
  transition: var(--sk-t-color), var(--sk-t-opacity);
}
.speech-readout-button:hover { opacity: 0.84; }
.speech-readout-button.secondary {
  border-color: var(--sk-line-strong);
  background: var(--sk-bg);
  color: var(--sr-ink);
}
.speech-readout-button.secondary:hover { opacity: 1; background: var(--sr-teal-pale); }
.speech-readout-button:focus-visible { outline: 2px solid var(--sk-focus); outline-offset: 3px; }
.speech-readout-icon { font-size: 14px; line-height: 1; }

.speech-readout-state { margin: 0; color: var(--sr-muted); font-size: 12px; line-height: 16px; letter-spacing: -0.12px; }
.speech-readout-script {
  padding: 12px 14px;
  border-left: 3px solid var(--sk-line-strong);
  border-radius: var(--sk-r-block);
  background: var(--sk-fill-2);
}
.speech-readout-script p { margin: 0; color: var(--sr-ink); font-size: 17px; line-height: 25px; letter-spacing: -0.374px; }

@media (max-width: 480px) {
  .speech-readout { padding: 16px 14px; }
  .speech-readout-actions { width: 100%; }
  .speech-readout-button { width: 100%; }
}
</style>
