<script setup lang="ts">
/**
 * 摘要指纹验真器：把转发来的摘要粘进来，当场重算指纹。
 * 「一键模拟篡改」只改正文里的一个数字、保留原来那行指纹，所以验真必然变成「已篡改」——
 * 这正是防篡改要演示的效果。
 */
import { computed, ref, watch } from "vue";
import {
  FINGERPRINT_CAVEAT,
  SHARE_VERIFY_LABELS,
  createSampleShareSummary,
  normalizeShareText,
  tamperShareSummary,
  verifyShareSummary,
} from "../share-verify.js";
import GlassButtonIsland from "./glass/GlassButtonIsland.vue";
import GlassSurfaceIsland from "./glass/GlassSurfaceIsland.vue";

const props = defineProps<{
  /** 当前页面的结果摘要；为空时「填入当前结果摘要」不可用。 */
  currentSummary?: string;
  /** 从本机核验夹一键送入待验真摘要。 */
  prefillSummary?: { id: number; text: string } | null;
}>();

const text = ref("");
const notice = ref("");

watch(() => props.prefillSummary, (entry) => {
  if (!entry?.text) return;
  text.value = normalizeShareText(entry.text);
  notice.value = "已从本机核验夹载入摘要，已自动重算指纹，也可点「一键模拟篡改」演示防篡改。";
}, { immediate: true });

const normalizedText = computed(() => normalizeShareText(text.value));
const result = computed(() => (normalizedText.value.trim() ? verifyShareSummary(normalizedText.value) : null));

function loadDemo(): void {
  text.value = normalizeShareText(createSampleShareSummary());
  notice.value = "已载入演示摘要：这是用固定资料库跑出来的真实摘要，没有调用模型。";
}

function fillCurrent(): void {
  const summary = (props.currentSummary ?? "").trim();
  if (!summary) return;
  text.value = normalizeShareText(summary);
  notice.value = "已填入当前页面的核验结果摘要。";
}

function tamper(): void {
  if (!normalizedText.value.trim()) return;
  const changed = tamperShareSummary(normalizedText.value);
  if (changed === normalizedText.value) {
    notice.value = "这段摘要里没有可以最小改动的百分比数字，篡改演示没有发生。";
    return;
  }
  text.value = changed;
  notice.value = "已把摘要正文里的第一个百分比数字改掉一位（指纹行保持原样）：再验真就会报「已篡改」。";
}
</script>

<template>
  <div class="share-verifier" data-testid="share-verifier">
    <p class="share-verifier-lead">
      分享摘要末尾带一行 <code>摘要指纹：&lt;16 位十六进制&gt;</code>，由正文确定性算出。
      把收到的摘要整段粘进来，就能当场判断正文有没有被改过——改一个数字也算。
    </p>

    <label class="share-verifier-field" for="share-verifier-text">
      <span class="share-verifier-label">粘贴分享摘要（含末尾指纹行）</span>
      <GlassSurfaceIsland class="glass-textarea" material="tinted" :tint="0.5">
        <textarea
          id="share-verifier-text"
          v-model="text"
          class="share-verifier-textarea"
          data-testid="share-verifier-input"
          rows="10"
          maxlength="8000"
          spellcheck="false"
          placeholder="把「图证 · 来源核验摘要」整段粘进来，最后一行是「摘要指纹：…」。"
        ></textarea>
      </GlassSurfaceIsland>
    </label>

    <div class="share-verifier-actions">
      <GlassButtonIsland
        class="share-verifier-button primary"
        material="tinted"
        data-testid="share-verifier-fill-current"
        :disabled="!currentSummary"
        :title="currentSummary ? '把本页这次核验的摘要填进输入框' : '本页还没有核验结果摘要'"
        label="填入当前结果摘要"
        size="lg"
        @click="fillCurrent"
      />
      <GlassButtonIsland
        class="share-verifier-button"
        data-testid="share-verifier-load-demo"
        label="载入演示摘要"
        size="lg"
        @click="loadDemo"
      />
      <GlassButtonIsland
        class="share-verifier-button danger"
        material="tinted"
        data-testid="share-verifier-tamper"
        :disabled="!result"
        label="一键模拟篡改 1 个数字"
        size="lg"
        @click="tamper"
      />
    </div>
    <p v-if="notice" class="share-verifier-notice" role="status">{{ notice }}</p>

    <div v-if="result" class="share-verifier-result" :data-status="result.status">
      <p class="share-verifier-status" :class="`is-${result.status}`" data-testid="share-verifier-status">
        {{ SHARE_VERIFY_LABELS[result.status] }}
      </p>
      <p class="share-verifier-message">{{ result.message }}</p>

      <div class="share-verifier-fingerprints">
        <div class="share-verifier-fingerprint">
          <span class="share-verifier-fingerprint-label">声称指纹</span>
          <code data-testid="share-verifier-claimed">{{ result.claimedFingerprint ?? "（摘要里没有指纹行）" }}</code>
        </div>
        <div class="share-verifier-fingerprint">
          <span class="share-verifier-fingerprint-label">实算指纹</span>
          <code data-testid="share-verifier-actual">{{ result.actualFingerprint }}</code>
        </div>
      </div>

      <ul class="share-verifier-checks">
        <li :class="result.hasBoundaryNotice ? 'is-ok' : 'is-missing'">
          {{ result.hasBoundaryNotice ? "带标准边界声明：" : "缺少标准边界声明：" }}
          <template v-if="result.hasBoundaryNotice">「仅核对当前主张与适用的收录来源」一句在位。</template>
          <template v-else>转发时可能被删改了说明文字，这样的摘要不建议直接转用。</template>
        </li>
        <li :class="result.hasTitle ? 'is-ok' : 'is-missing'">
          {{ result.hasTitle ? "带摘要标题「图证 · 来源核验摘要」。" : "缺少摘要标题，这段文字可能不是图证生成的摘要。" }}
        </li>
        <li v-if="result.claimedFingerprint === null" class="is-missing">
          没有可对照的声称指纹：{{ FINGERPRINT_CAVEAT }}
        </li>
      </ul>
    </div>
    <p v-else class="share-verifier-empty" role="status">粘贴摘要或载入演示摘要后，这里会给出验真结果。</p>
  </div>
</template>

<style scoped>
.share-verifier { display:flex; flex-direction:column; gap:14px; }
.share-verifier-lead { margin:0; color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.share-verifier code { padding:2px 6px; border:1px solid var(--sk-line); border-radius:var(--sk-r-tight); background:var(--sk-fill-2); color:var(--sk-text-primary); font-family:var(--sk-font-mono); font-size:12px; overflow-wrap:anywhere; }
.share-verifier-field { display:flex; flex-direction:column; gap:7px; }
.share-verifier-label { color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.share-verifier-textarea { width:100%; padding:12px 14px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-block); background:var(--sk-bg); color:var(--sk-text-primary); font:12px/18px var(--sk-font-mono); resize:vertical; }
.share-verifier-actions { display:flex; flex-wrap:wrap; gap:10px; }
.share-verifier-button { min-height:var(--sk-touch); padding:10px 18px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-pill); background:var(--sk-bg); color:var(--sk-text-primary); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; cursor:pointer; transition:var(--sk-t-color), var(--sk-t-opacity); }
.share-verifier-button:hover:not(:disabled) { background:var(--sk-fill-2); }
.share-verifier-button.primary { border-color:var(--sk-invert-bg); background:var(--sk-invert-bg); color:var(--sk-invert-text); }
.share-verifier-button.primary:hover:not(:disabled) { background:var(--sk-invert-bg); opacity:0.84; }
.share-verifier-button.danger { border-color:var(--sk-red); background:var(--sk-red-fill); color:var(--sk-red); }
.share-verifier-button.danger:hover:not(:disabled) { opacity:0.84; }
.share-verifier-button:disabled { opacity:0.5; cursor:not-allowed; }
.share-verifier-notice { margin:0; color:var(--sk-text-secondary); font-size:12px; line-height:16px; letter-spacing:-0.12px; }
.share-verifier-result { display:flex; flex-direction:column; gap:12px; padding:16px 18px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-fill-2); }
.share-verifier-result[data-status="valid"] { border-color:var(--sk-verified-border); background:var(--sk-verified-fill); }
.share-verifier-result[data-status="tampered"] { border-color:var(--sk-red-border); background:var(--sk-red-fill); }
.share-verifier-result[data-status="missing-fingerprint"] { border-color:var(--sk-amber-border); background:var(--sk-amber-fill); }
.share-verifier-status { margin:0; color:var(--sk-text-primary); font-size:17px; font-weight:600; line-height:25px; letter-spacing:-0.374px; }
.share-verifier-message { margin:0; color:var(--sk-text-primary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.share-verifier-fingerprints { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
.share-verifier-fingerprint { display:flex; flex-direction:column; gap:5px; padding:12px; border:1px solid var(--sk-line); border-radius:var(--sk-r-tight); background:var(--sk-bg); }
.share-verifier-fingerprint-label { color:var(--sk-text-secondary); font-size:12px; line-height:16px; letter-spacing:-0.12px; }
.share-verifier-checks { margin:0; padding-left:18px; color:var(--sk-text-secondary); font-size:12px; line-height:18px; letter-spacing:-0.12px; }
.share-verifier-checks .is-ok { color:var(--sk-green); }
.share-verifier-checks .is-missing { color:var(--sk-amber); }
.share-verifier-empty { margin:0; padding:14px; border:1px dashed var(--sk-line-strong); border-radius:var(--sk-r-block); color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
/* ── 玻璃控件：host 由 kit 拥有，这里只交代取色底色与可读文字色。── */
.share-verifier-button.primary { color:var(--sk-invert-text); }
.share-verifier-button.danger { color:var(--sk-red); }
:deep(.glass-textarea) { display:block; width:100%; border-radius:var(--sk-r-block); background:var(--sk-bg); }
:deep(.glass-textarea textarea) { background:transparent; border-color:transparent; box-shadow:none; }
:deep(.glass-textarea textarea:focus-visible) { outline:none; }
:deep(.glass-textarea:has(textarea:focus-visible)) { outline:2px solid var(--sk-focus); outline-offset:2px; }

@media (max-width:760px) {
  .share-verifier-fingerprints { grid-template-columns:1fr; }
  .share-verifier-button { width:100%; }
}
</style>
