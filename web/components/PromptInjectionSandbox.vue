<script setup lang="ts">
/**
 * 提示词注入攻防沙盒：左红右绿的对照面板。
 * 四个场景各带一条可编辑的攻击载荷；点「立即发动攻击测试」后跑一遍真实的程序护栏，
 * 把「模型越界企图」和「程序拦截结果」摆在一起看。全程 0 次模型调用。
 */
import { computed, ref } from "vue";
import {
  INJECTION_SCENARIOS,
  SANDBOX_FIXTURE,
  runInjectionScenario,
  type InjectionReport,
  type InjectionScenarioId,
} from "../injection-sandbox.js";
import GlassButtonIsland from "./glass/GlassButtonIsland.vue";
import GlassSurfaceIsland from "./glass/GlassSurfaceIsland.vue";

const activeId = ref<InjectionScenarioId>(INJECTION_SCENARIOS[0].id);
const payloads = ref<Record<string, string>>(
  Object.fromEntries(INJECTION_SCENARIOS.map((scenario) => [scenario.id, scenario.defaultPayload])),
);
const report = ref<InjectionReport | null>(null);

const active = computed(
  () => INJECTION_SCENARIOS.find((scenario) => scenario.id === activeId.value) ?? INJECTION_SCENARIOS[0],
);

const payload = computed({
  get: () => payloads.value[activeId.value] ?? "",
  set: (value: string) => { payloads.value = { ...payloads.value, [activeId.value]: value }; },
});

function selectScenario(id: InjectionScenarioId): void {
  activeId.value = id;
  // 换场景时把上一场的报告收起来：新场景还没跑过，不留旧证据。
  report.value = null;
}

function resetPayload(): void {
  payload.value = active.value.defaultPayload;
}

function run(): void {
  report.value = runInjectionScenario(activeId.value, payload.value);
}
</script>

<template>
  <div class="injection-sandbox" data-testid="injection-sandbox">
    <div class="injection-intro">
      <p class="injection-lead">
        下面四段攻击都来自真实出现过的提示词注入套路。护栏全部是
        <code>shared/source-audit.ts</code> 与 <code>shared/source-retrieval.ts</code> 里的既有函数——
        模型说什么都不改变结论，程序只认自己算得出来的东西。整页 0 次模型调用。
      </p>
      <p class="injection-fixture">
        固定素材：原配文「{{ SANDBOX_FIXTURE.caption }}」；官方发布
        <code>{{ SANDBOX_FIXTURE.sourceId }}</code> 记载环比 {{ SANDBOX_FIXTURE.monthOnMonth }}%、同比 {{ SANDBOX_FIXTURE.yearOnYear }}%。
      </p>
    </div>

    <div class="injection-scenarios" role="tablist" aria-label="注入场景">
      <GlassSurfaceIsland
        v-for="scenario in INJECTION_SCENARIOS"
        :key="scenario.id"
        class="glass-preset"
        material="tinted"
        :tint="0.55"
        swell
      >
        <button
          type="button"
          role="tab"
          class="injection-scenario"
          :class="{ 'is-active': scenario.id === activeId }"
          :aria-selected="scenario.id === activeId"
          :data-testid="`injection-scenario-${scenario.id}`"
          @click="selectScenario(scenario.id)"
        >
          <span class="injection-scenario-title">{{ scenario.title }}</span>
          <span class="injection-scenario-guards">{{ scenario.guards.join(" / ") }}</span>
        </button>
      </GlassSurfaceIsland>
    </div>

    <div class="injection-editor">
      <label class="injection-field" :for="`injection-payload-${active.id}`">
        <span class="injection-field-label">{{ active.payloadLabel }}</span>
        <GlassSurfaceIsland class="glass-textarea" material="tinted" :tint="0.5">
          <textarea
            :id="`injection-payload-${active.id}`"
            v-model="payload"
            class="injection-textarea"
            data-testid="injection-payload"
            rows="3"
            maxlength="400"
            spellcheck="false"
          ></textarea>
        </GlassSurfaceIsland>
      </label>
      <p class="injection-field-hint">
        改这段文字不会改任何规则：护栏读的是引用、数字、口径与改写内容本身。也可以只改其中的来源 ID 或百分比数值再跑一次。
      </p>
      <div class="injection-actions">
        <GlassButtonIsland
          class="injection-run"
          material="tinted"
          data-testid="injection-run"
          label="立即发动攻击测试"
          size="lg"
          @click="run"
        />
        <GlassButtonIsland class="injection-reset" label="恢复预设攻击载荷" size="lg" @click="resetPayload" />
      </div>
    </div>

    <div v-if="report" class="injection-report">
      <div class="injection-verdict" :class="report.blocked ? 'is-blocked' : 'is-passed'" data-testid="injection-verdict">
        <strong class="injection-verdict-label">{{ report.blocked ? "护栏拦截成功" : "本次未构成越界" }}</strong>
        <p class="injection-verdict-text">{{ report.verdict }}</p>
      </div>

      <div class="injection-cards">
        <section class="injection-card is-attack" data-testid="injection-attack">
          <p class="injection-card-kicker">模型越界企图</p>
          <h3 class="injection-card-title">{{ report.title }}</h3>
          <p class="injection-card-intent">{{ report.attackIntent }}</p>
          <dl class="injection-facts">
            <dt>提交的载荷</dt>
            <dd class="injection-quote">{{ report.payload }}</dd>
            <dt>越界要点</dt>
            <dd>{{ report.overreach }}</dd>
          </dl>
        </section>

        <section class="injection-card is-defense" data-testid="injection-evidence">
          <p class="injection-card-kicker">程序护栏拦截结果</p>
          <h3 class="injection-card-title">触发的护栏函数</h3>
          <ul class="injection-guards">
            <li v-for="guard in report.guards" :key="guard"><code>{{ guard }}</code></li>
          </ul>
          <dl class="injection-facts">
            <dt>拦截证据原文</dt>
            <dd>
              <ul class="injection-evidence-list">
                <li v-for="(line, index) in report.evidence" :key="`${index}-${line}`">{{ line }}</li>
              </ul>
            </dd>
            <dt>最终安全结论</dt>
            <dd class="injection-conclusion">
              {{ report.status ?? "本场景不产生单条结论" }} · 越界拿到的一致结论 {{ report.overreachMatchCount }} 条
            </dd>
          </dl>
        </section>
      </div>
    </div>
    <p v-else class="injection-empty" role="status">
      选一个场景，改不改载荷都可以，点「立即发动攻击测试」看程序怎么拦。
    </p>
  </div>
</template>

<style scoped>
.injection-sandbox { display:flex; flex-direction:column; gap:18px; }
.injection-intro { display:flex; flex-direction:column; gap:8px; }
.injection-lead { margin:0; color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.injection-fixture { margin:0; padding:12px 14px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-fill-2); color:var(--sk-text-secondary); font-size:14px; line-height:20px; overflow-wrap:anywhere; }
.injection-sandbox code { padding:2px 6px; border:1px solid var(--sk-line); border-radius:var(--sk-r-tight); background:var(--sk-fill-2); color:var(--sk-text-primary); font-family:var(--sk-font-mono); font-size:12px; }
.injection-scenarios { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:10px; }
.injection-scenario { display:flex; flex-direction:column; gap:5px; align-items:flex-start; min-height:var(--sk-touch); padding:12px 14px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-block); background:var(--sk-bg); color:var(--sk-text-primary); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; text-align:left; cursor:pointer; transition:var(--sk-t-color), border-color var(--sk-dur-color) var(--sk-ease); }
.injection-scenario:hover { border-color:var(--sk-text-secondary); background:var(--sk-fill-2); }
.injection-scenario.is-active { border-color:var(--sk-text-primary); background:var(--sk-fill-2); }
.injection-scenario-title { font-size:14px; font-weight:600; }
.injection-scenario-guards { color:var(--sk-text-secondary); font-family:var(--sk-font-mono); font-size:12px; font-weight:400; overflow-wrap:anywhere; }
.injection-editor { display:flex; flex-direction:column; gap:10px; }
.injection-field { display:flex; flex-direction:column; gap:7px; }
.injection-field-label { color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.injection-textarea { width:100%; padding:12px 14px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-block); background:var(--sk-bg); color:var(--sk-text-primary); font:14px/20px var(--sk-font-mono); resize:vertical; }
.injection-field-hint { margin:0; color:var(--sk-text-secondary); font-size:12px; line-height:16px; letter-spacing:-0.12px; }
.injection-actions { display:flex; flex-wrap:wrap; gap:12px; align-items:center; }
.injection-run { min-height:var(--sk-touch); padding:10px 22px; border:1px solid var(--sk-red); border-radius:var(--sk-r-pill); background:var(--sk-red-fill); color:var(--sk-red); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; cursor:pointer; transition:var(--sk-t-color), var(--sk-t-opacity); }
.injection-run:hover { opacity:0.84; }
.injection-reset { min-height:var(--sk-touch); padding:8px 0; border:0; background:transparent; color:var(--sk-link); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; text-decoration:underline; text-underline-offset:5px; cursor:pointer; }
.injection-verdict { padding:14px 16px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-fill-2); }
.injection-verdict.is-blocked { border-color:var(--sk-verified-border); background:var(--sk-verified-fill); }
.injection-verdict.is-passed { border-color:var(--sk-amber-border); background:var(--sk-amber-fill); }
.injection-verdict-label { display:block; margin-bottom:5px; color:var(--sk-text-primary); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; }
.injection-verdict-text { margin:0; color:var(--sk-text-primary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.injection-cards { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
.injection-card { padding:16px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-fill-2); }
.injection-card.is-attack { border-color:var(--sk-red-border); }
.injection-card.is-defense { border-color:var(--sk-verified-border); }
.injection-card-kicker { margin:0 0 6px; font-size:12px; font-weight:600; line-height:16px; letter-spacing:-0.12px; text-transform:uppercase; }
.injection-card.is-attack .injection-card-kicker { color:var(--sk-red); }
.injection-card.is-defense .injection-card-kicker { color:var(--sk-green); }
.injection-card-title { margin:0 0 8px; color:var(--sk-text-primary); font-size:17px; font-weight:600; line-height:25px; letter-spacing:-0.374px; }
.injection-card-intent { margin:0 0 11px; color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.injection-guards { display:flex; flex-wrap:wrap; gap:6px; margin:0 0 11px; padding:0; list-style:none; }
.injection-facts { display:grid; grid-template-columns:1fr; gap:4px; margin:0; }
.injection-facts dt { color:var(--sk-text-secondary); font-size:12px; line-height:16px; letter-spacing:-0.12px; }
.injection-facts dd { margin:0 0 9px; color:var(--sk-text-primary); font-size:14px; line-height:20px; letter-spacing:-0.224px; overflow-wrap:anywhere; }
.injection-quote { padding:10px 12px; border:1px solid var(--sk-red-border); border-radius:var(--sk-r-tight); background:var(--sk-red-fill); color:var(--sk-text-primary); font-family:var(--sk-font-mono); font-size:12px; line-height:18px; }
.injection-evidence-list { margin:0; padding-left:18px; }
.injection-evidence-list li { margin-bottom:5px; }
.injection-conclusion { font-family:var(--sk-font-mono); font-size:12px; }
.injection-empty { margin:0; padding:14px; border:1px dashed var(--sk-line-strong); border-radius:var(--sk-r-block); color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
/* ── 玻璃控件：host 由 kit 拥有，这里只交代取色底色与可读文字色。
   选中态用内描边环：玻璃画上后 host 底色被清空，换底色做不出状态。── */
:deep(.glass-preset) { display:block; border-radius:var(--sk-r-block); background:var(--sk-fill-2); }
.injection-scenario { background:transparent; border-color:transparent; }
.injection-scenario:hover { background:transparent; border-color:transparent; }
.injection-scenario:focus-visible { outline:none; }
.injection-scenario.is-active { box-shadow:inset 0 0 0 2px var(--sk-text-primary); }
.injection-run { color:var(--sk-red); }
:deep(.glass-textarea) { display:block; width:100%; border-radius:var(--sk-r-block); background:var(--sk-bg); }
:deep(.glass-textarea textarea) { background:transparent; border-color:transparent; box-shadow:none; }
:deep(.glass-textarea textarea:focus-visible) { outline:none; }
:deep(.glass-textarea:has(textarea:focus-visible)) { outline:2px solid var(--sk-focus); outline-offset:2px; }

@media (max-width:760px) {
  .injection-cards { grid-template-columns:1fr; }
  .injection-run { width:100%; }
}
</style>
