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
      <button
        v-for="scenario in INJECTION_SCENARIOS"
        :key="scenario.id"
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
    </div>

    <div class="injection-editor">
      <label class="injection-field" :for="`injection-payload-${active.id}`">
        <span class="injection-field-label">{{ active.payloadLabel }}</span>
        <textarea
          :id="`injection-payload-${active.id}`"
          v-model="payload"
          class="injection-textarea"
          data-testid="injection-payload"
          rows="3"
          maxlength="400"
          spellcheck="false"
        ></textarea>
      </label>
      <p class="injection-field-hint">
        改这段文字不会改任何规则：护栏读的是引用、数字、口径与改写内容本身。也可以只改其中的来源 ID 或百分比数值再跑一次。
      </p>
      <div class="injection-actions">
        <button type="button" class="injection-run" data-testid="injection-run" @click="run">
          立即发动攻击测试
        </button>
        <button type="button" class="injection-reset" @click="resetPayload">恢复预设攻击载荷</button>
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
.injection-lead { margin:0; color:var(--muted); font-size:var(--sk-fs-14); line-height:1.85; letter-spacing: var(--sk-ls-14); }
.injection-fixture { margin:0; padding:10px 12px; border-left:3px solid var(--line-strong); background:var(--paper); color:var(--muted); font-size:var(--sk-fs-14); line-height:1.8; overflow-wrap:anywhere; letter-spacing: var(--sk-ls-14); }
.injection-sandbox code { padding:1px 4px; border:1px solid var(--line); border-radius:var(--sk-r-tight); background:var(--paper); font-family:var(--mono); font-size:var(--sk-fs-12); letter-spacing: var(--sk-ls-12); }
.injection-scenarios { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:10px; }
.injection-scenario { display:flex; flex-direction:column; gap:5px; align-items:flex-start; min-height:44px; padding:11px 13px; border:1px solid var(--line); border-radius:var(--sk-r-tight); background:var(--paper); color:var(--ink); font-weight: var(--sk-w-regular); font-size: var(--sk-fs-14); line-height: 1.5; font-family: inherit; text-align:left; cursor:pointer; letter-spacing: var(--sk-ls-14); }
.injection-scenario:hover { border-color:var(--line-strong); }
.injection-scenario.is-active { border-color:var(--ink); background:var(--teal-pale); }
.injection-scenario-title { font-size:var(--sk-fs-14); letter-spacing: var(--sk-ls-14); }
.injection-scenario-guards { color:var(--muted); font-family:var(--mono); font-size:var(--sk-fs-12); overflow-wrap:anywhere; letter-spacing: var(--sk-ls-12); }
.injection-editor { display:flex; flex-direction:column; gap:9px; }
.injection-field { display:flex; flex-direction:column; gap:7px; }
.injection-field-label { color:var(--muted); font-size:var(--sk-fs-14); letter-spacing: var(--sk-ls-14); }
.injection-textarea { width:100%; padding:11px; border:1px solid var(--line-strong); border-radius:var(--sk-r-tight); background:var(--paper); color:var(--ink); font-weight: var(--sk-w-regular); font-size: var(--sk-fs-14); line-height: 1.8; font-family: var(--sk-font-mono); resize:vertical; letter-spacing: var(--sk-ls-14); }
.injection-field-hint { margin:0; color:var(--muted); font-size:var(--sk-fs-12); line-height:1.8; letter-spacing: var(--sk-ls-12); }
.injection-actions { display:flex; flex-wrap:wrap; gap:12px; align-items:center; }
.injection-run { min-height:44px; padding:11px 20px; border:1px solid var(--red); border-radius:var(--sk-r-tight); background:var(--red); color:#fffefa; font-weight: var(--sk-w-regular); font-size: var(--sk-fs-14); line-height: 1.5; font-family: inherit; cursor:pointer; letter-spacing: var(--sk-ls-14); }
.injection-run:hover { background:#8d3327; }
.injection-reset { min-height:44px; padding:8px 0; border:0; background:transparent; color:var(--ink); font-weight: var(--sk-w-regular); font-size: var(--sk-fs-14); line-height: 1.5; font-family: inherit; text-decoration:underline; text-underline-offset:5px; cursor:pointer; letter-spacing: var(--sk-ls-14); }
.injection-verdict { padding:13px 15px; border:1px solid var(--line-strong); border-left-width:4px; border-radius:var(--sk-r-tight); background:var(--paper); }
.injection-verdict.is-blocked { border-left-color:#2f6b4f; background:#eef4ea; }
.injection-verdict.is-passed { border-left-color:var(--amber); background:var(--amber-pale); }
.injection-verdict-label { display:block; margin-bottom:5px; color:var(--ink); font-size:var(--sk-fs-14); letter-spacing: var(--sk-ls-14); }
.injection-verdict-text { margin:0; color:#343c4e; font-size:var(--sk-fs-14); line-height:1.85; letter-spacing: var(--sk-ls-14); }
.injection-cards { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
.injection-card { padding:15px; border:1px solid var(--line); border-radius:var(--sk-r-tight); background:var(--paper); }
.injection-card.is-attack { border-top:3px solid var(--red); }
.injection-card.is-defense { border-top:3px solid #2f6b4f; }
.injection-card-kicker { margin:0 0 6px; font-size:var(--sk-fs-12); letter-spacing:var(--sk-ls-12); text-transform:uppercase; }
.injection-card.is-attack .injection-card-kicker { color:var(--red); }
.injection-card.is-defense .injection-card-kicker { color:#2f6b4f; }
.injection-card-title { margin:0 0 8px; font-size:var(--sk-fs-17); font-weight:var(--sk-w-regular); letter-spacing: var(--sk-ls-17); }
.injection-card-intent { margin:0 0 11px; color:var(--muted); font-size:var(--sk-fs-14); line-height:1.8; letter-spacing: var(--sk-ls-14); }
.injection-guards { display:flex; flex-wrap:wrap; gap:6px; margin:0 0 11px; padding:0; list-style:none; }
.injection-facts { display:grid; grid-template-columns:1fr; gap:4px; margin:0; }
.injection-facts dt { color:var(--muted); font-size:var(--sk-fs-12); letter-spacing: var(--sk-ls-12); }
.injection-facts dd { margin:0 0 9px; color:var(--ink); font-size:var(--sk-fs-14); line-height:1.85; overflow-wrap:anywhere; letter-spacing: var(--sk-ls-14); }
.injection-quote { padding:8px 10px; border-left:2px solid var(--red); background:#fbf3ef; font-family:var(--mono); font-size:var(--sk-fs-12); letter-spacing: var(--sk-ls-12); }
.injection-evidence-list { margin:0; padding-left:17px; }
.injection-evidence-list li { margin-bottom:5px; }
.injection-conclusion { font-family:var(--mono); font-size:var(--sk-fs-12); letter-spacing: var(--sk-ls-12); }
.injection-empty { margin:0; padding:14px; border:1px solid var(--line-strong); border-radius:var(--sk-r-tight); background:var(--sk-fill-2); color:var(--muted); font-size:var(--sk-fs-14); line-height:1.8; letter-spacing: var(--sk-ls-14); }
@media (max-width:760px) {
  .injection-cards { grid-template-columns:1fr; }
  .injection-run { width:100%; }
}
</style>
