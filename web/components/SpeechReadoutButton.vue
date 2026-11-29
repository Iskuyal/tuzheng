<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import type { SourceInvestigationResult } from "../../shared/source-audit.js";
import { buildPlainLanguageScript, speakScript, speechSynthesisAvailable, type SpeechHandle } from "../speech-readout.js";

/** 长辈友好的语音播报入口：环境不支持语音合成时降级为可展开的白话文稿。 */
const props = defineProps<{
  result: SourceInvestigationResult;
  caption: string;
}>();

const speaking = ref(false);
const showScript = ref(false);
const note = ref("");
let handle: SpeechHandle | null = null;

const script = computed(() => buildPlainLanguageScript(props.result, props.caption));
const supported = computed(() => speechSynthesisAvailable());

function stop(): void {
  handle?.stop();
  handle = null;
  speaking.value = false;
}

function toggle(): void {
  if (speaking.value) {
    stop();
    return;
  }
  note.value = "";
  handle = speakScript(script.value.text, {
    onEnd: () => { speaking.value = false; handle = null; },
    onError: () => {
      note.value = "这台设备的语音播放被系统拦下了，可以直接阅读下面的白话文稿。";
      speaking.value = false;
      handle = null;
      showScript.value = true;
    },
  });
  if (!handle) {
    note.value = "当前浏览器不支持语音合成，已展开白话文稿供直接阅读。";
    showScript.value = true;
    return;
  }
  speaking.value = true;
}

onBeforeUnmount(stop);
</script>

<template>
  <div class="source-readout" data-testid="speech-readout">
    <div class="source-readout-actions">
      <button
        v-if="supported"
        type="button"
        class="room-button secondary"
        data-testid="speech-play"
        @click="toggle"
      >
        {{ speaking ? "停止朗读" : "语音听懂这条核验" }}
      </button>
      <button type="button" class="room-button secondary" data-testid="speech-script-toggle" @click="showScript = !showScript">
        {{ showScript ? "收起白话文稿" : "查看白话文稿" }}
      </button>
      <span class="source-readout-hint">普通话语速已放慢，适合长辈读者。</span>
    </div>
    <p v-if="note" class="source-readout-note" role="status">{{ note }}</p>
    <div v-if="showScript" class="source-readout-script" data-testid="speech-script">
      <p>{{ script.text }}</p>
      <p v-if="script.boundaries.length" class="source-readout-boundary">
        还需核对：{{ script.boundaries.join("；") }}
      </p>
    </div>
  </div>
</template>
