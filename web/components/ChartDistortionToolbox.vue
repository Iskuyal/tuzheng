<script setup lang="ts">
/**
 * 离线图表失真体检工具箱 UI：饼图加总校验、多柱任选比对、折线坡度体检。
 * 全本地确定性计算，0 次模型调用，默认折叠按需挂载。
 */
import { computed, ref } from "vue";
import {
  checkLineAspectDistortion,
  checkMultiBarPair,
  checkPieChartSum,
  type NamedBarInput,
  type PieSliceInput,
} from "../chart-distortion.js";

const emit = defineEmits<{
  apply: [sentence: string];
}>();

type ToolTab = "pie" | "multi-bar" | "line";
const tab = ref<ToolTab>("pie");
const appliedNotice = ref("");

const pieSlices = ref<PieSliceInput[]>([
  { label: "一线城市", value: 42 },
  { label: "二线城市", value: 38 },
  { label: "三四线城市", value: 28 },
]);

const pieResult = computed(() => checkPieChartSum(pieSlices.value));

function loadPiePreset(kind: "over" | "ok"): void {
  appliedNotice.value = "";
  pieSlices.value = kind === "over"
    ? [
        { label: "选项 A", value: 42 },
        { label: "选项 B", value: 38 },
        { label: "选项 C", value: 28 },
      ]
    : [
        { label: "线上渠道", value: 52.4 },
        { label: "门店直营", value: 31.3 },
        { label: "其他渠道", value: 16.2 },
      ];
}

function addPieSlice(): void {
  if (pieSlices.value.length >= 8) return;
  pieSlices.value.push({ label: `扇区 ${pieSlices.value.length + 1}`, value: 0 });
}

function removePieSlice(index: number): void {
  if (pieSlices.value.length <= 2) return;
  pieSlices.value.splice(index, 1);
}

const multiBars = ref<NamedBarInput[]>([
  { label: "Q1", value: 92 },
  { label: "Q2", value: 96 },
  { label: "Q3", value: 100 },
  { label: "Q4", value: 108 },
]);
const multiAxisMin = ref<number | null>(90);
const firstBarIndex = ref(0);
const secondBarIndex = ref(3);

const multiBarResult = computed(() => checkMultiBarPair({
  bars: multiBars.value,
  firstIndex: firstBarIndex.value,
  secondIndex: secondBarIndex.value,
  axisMin: multiAxisMin.value,
}));

const lineStart = ref<number | null>(98);
const lineEnd = ref<number | null>(102);
const lineAxisMin = ref<number | null>(97);
const lineAxisMax = ref<number | null>(103);
const lineWidth = ref<number | null>(360);
const lineHeight = ref<number | null>(280);

const lineResult = computed(() => checkLineAspectDistortion({
  startValue: lineStart.value,
  endValue: lineEnd.value,
  axisMin: lineAxisMin.value,
  axisMax: lineAxisMax.value,
  plotWidthPx: lineWidth.value,
  plotHeightPx: lineHeight.value,
}));

const activeSentence = computed(() => (
  tab.value === "pie"
    ? pieResult.value.summary
    : tab.value === "multi-bar"
      ? multiBarResult.value.summary
      : lineResult.value.summary
));

function applyToNote(): void {
  emit("apply", activeSentence.value);
  appliedNotice.value = "已带入当前页核验说明。";
}
</script>

<template>
  <div class="dist-box" data-testid="distortion-toolbox-body">
    <div class="dist-tabs" role="tablist" aria-label="图表失真体检类型">
      <button type="button" role="tab" class="dist-tab" :class="{ 'is-active': tab === 'pie' }" :aria-selected="tab === 'pie'" data-testid="dist-tab-pie" @click="tab = 'pie'; appliedNotice = ''">
        饼图占比加总校验
      </button>
      <button type="button" role="tab" class="dist-tab" :class="{ 'is-active': tab === 'multi-bar' }" :aria-selected="tab === 'multi-bar'" data-testid="dist-tab-multibar" @click="tab = 'multi-bar'; appliedNotice = ''">
        多柱图任选双柱对比
      </button>
      <button type="button" role="tab" class="dist-tab" :class="{ 'is-active': tab === 'line' }" :aria-selected="tab === 'line'" data-testid="dist-tab-line" @click="tab = 'line'; appliedNotice = ''">
        折线图坡度与宽高比体检
      </button>
    </div>

    <div v-if="tab === 'pie'" class="dist-pane" data-testid="dist-pane-pie">
      <div class="dist-presets">
        <button type="button" class="dist-mini-btn" @click="loadPiePreset('over')">载入示例：加总 108% 误导饼图</button>
        <button type="button" class="dist-mini-btn" @click="loadPiePreset('ok')">载入示例：正常四舍五入 99.9%</button>
        <button type="button" class="dist-mini-btn" :disabled="pieSlices.length >= 8" @click="addPieSlice">＋ 添加扇区</button>
      </div>
      <div class="dist-rows">
        <div v-for="(slice, index) in pieSlices" :key="index" class="dist-row">
          <input v-model="slice.label" type="text" maxlength="24" :aria-label="`第 ${index + 1} 扇区名称`" />
          <label class="dist-num">
            <input v-model.number="slice.value" type="number" step="any" :aria-label="`第 ${index + 1} 扇区百分比`" :data-testid="`pie-value-${index}`" />
            <span>%</span>
          </label>
          <button v-if="pieSlices.length > 2" type="button" class="dist-remove" @click="removePieSlice(index)">删除</button>
        </div>
      </div>
      <p class="dist-verdict" :class="`is-${pieResult.verdict}`" role="status" data-testid="pie-verdict">{{ pieResult.summary }}</p>
      <p class="dist-boundary">{{ pieResult.boundary }}</p>
    </div>

    <div v-else-if="tab === 'multi-bar'" class="dist-pane" data-testid="dist-pane-multibar">
      <div class="dist-rows">
        <div v-for="(bar, index) in multiBars" :key="index" class="dist-row">
          <input v-model="bar.label" type="text" maxlength="20" :aria-label="`第 ${index + 1} 柱名称`" />
          <label class="dist-num">
            <input v-model.number="bar.value" type="number" step="any" :aria-label="`第 ${index + 1} 柱数值`" />
          </label>
        </div>
      </div>
      <div class="dist-select-grid">
        <label>
          <span>较矮／基准柱</span>
          <select v-model.number="firstBarIndex" data-testid="multibar-first">
            <option v-for="(bar, index) in multiBars" :key="index" :value="index">{{ bar.label || `第 ${index + 1} 柱` }}（{{ bar.value }}）</option>
          </select>
        </label>
        <label>
          <span>对比柱</span>
          <select v-model.number="secondBarIndex" data-testid="multibar-second">
            <option v-for="(bar, index) in multiBars" :key="index" :value="index">{{ bar.label || `第 ${index + 1} 柱` }}（{{ bar.value }}）</option>
          </select>
        </label>
        <label>
          <span>纵轴起点</span>
          <input v-model.number="multiAxisMin" type="number" step="any" data-testid="multibar-axis-min" />
        </label>
      </div>
      <p class="dist-verdict" :class="`is-${multiBarResult.verdict}`" role="status" data-testid="multibar-verdict">{{ multiBarResult.summary }}</p>
      <p class="dist-boundary">{{ multiBarResult.boundary }}</p>
    </div>

    <div v-else class="dist-pane" data-testid="dist-pane-line">
      <div class="dist-select-grid">
        <label><span>起始数值</span><input v-model.number="lineStart" type="number" step="any" data-testid="line-start" /></label>
        <label><span>终点数值</span><input v-model.number="lineEnd" type="number" step="any" data-testid="line-end" /></label>
        <label><span>纵轴下限</span><input v-model.number="lineAxisMin" type="number" step="any" data-testid="line-min" /></label>
        <label><span>纵轴上限</span><input v-model.number="lineAxisMax" type="number" step="any" data-testid="line-max" /></label>
        <label><span>图幅宽度（px）</span><input v-model.number="lineWidth" type="number" min="40" step="10" /></label>
        <label><span>图幅高度（px）</span><input v-model.number="lineHeight" type="number" min="40" step="10" /></label>
      </div>
      <p class="dist-verdict" :class="`is-${lineResult.verdict}`" role="status" data-testid="line-verdict">{{ lineResult.summary }}</p>
      <p class="dist-boundary">{{ lineResult.boundary }}</p>
    </div>

    <div class="dist-actions">
      <button type="button" class="dist-apply" data-testid="dist-apply" @click="applyToNote">把体检结论带进核验说明</button>
      <span v-if="appliedNotice" class="dist-applied" role="status">{{ appliedNotice }}</span>
    </div>
  </div>
</template>

<style scoped>
.dist-box { display:flex; flex-direction:column; gap:12px; padding-top:10px; }
.dist-tabs { display:flex; flex-wrap:wrap; gap:8px; }
.dist-tab { min-height:var(--sk-touch); padding:8px 16px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-pill); background:var(--sk-bg); color:var(--sk-text-primary); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; cursor:pointer; transition:var(--sk-t-color), border-color var(--sk-dur-color) var(--sk-ease); }
.dist-tab:hover { background:var(--sk-fill-2); }
.dist-tab.is-active { border-color:var(--sk-invert-bg); background:var(--sk-invert-bg); color:var(--sk-invert-text); }
.dist-pane { display:flex; flex-direction:column; gap:10px; }
.dist-presets { display:flex; flex-wrap:wrap; gap:8px; }
.dist-mini-btn { min-height:var(--sk-touch); padding:8px 14px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-pill); background:var(--sk-fill-2); color:var(--sk-text-primary); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; cursor:pointer; }
.dist-mini-btn:hover { background:var(--sk-fill-3); }
.dist-rows { display:flex; flex-direction:column; gap:8px; }
.dist-row { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.dist-row > input { flex:1 1 130px; min-height:var(--sk-touch); padding:8px 12px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-tight); background:var(--sk-bg); color:var(--sk-text-primary); font:inherit; font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.dist-num { display:inline-flex; align-items:center; gap:6px; color:var(--sk-text-secondary); font-size:14px; }
.dist-num input { width:96px; min-height:var(--sk-touch); padding:8px 10px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-tight); background:var(--sk-bg); color:var(--sk-text-primary); font:inherit; font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.dist-remove { min-height:var(--sk-touch); padding:8px 14px; border:1px solid var(--sk-red); border-radius:var(--sk-r-pill); background:var(--sk-red-fill); color:var(--sk-red); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; cursor:pointer; }
.dist-select-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(145px,1fr)); gap:10px; }
.dist-select-grid label { display:flex; flex-direction:column; gap:5px; font-size:12px; line-height:16px; letter-spacing:-0.12px; color:var(--sk-text-secondary); }
.dist-select-grid select, .dist-select-grid input { min-height:var(--sk-touch); padding:8px 10px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-tight); background:var(--sk-bg); color:var(--sk-text-primary); font:inherit; font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.dist-verdict { margin:0; padding:12px 14px; border-left:3px solid var(--sk-line-strong); border-radius:var(--sk-r-block); background:var(--sk-fill-2); color:var(--sk-text-primary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.dist-verdict.is-over-100, .dist-verdict.is-exaggerated, .dist-verdict.is-steepened { border-left-color:var(--sk-red); background:var(--sk-red-fill); color:var(--sk-red); }
.dist-verdict.is-under-100, .dist-verdict.is-flattened, .dist-verdict.is-needs-confirmation, .dist-verdict.is-undecidable, .dist-verdict.is-invalid { border-left-color:var(--sk-amber); background:var(--sk-amber-fill); color:var(--sk-amber); }
.dist-boundary { margin:0; color:var(--sk-text-secondary); font-size:12px; line-height:16px; letter-spacing:-0.12px; }
.dist-actions { display:flex; flex-wrap:wrap; align-items:center; gap:10px; }
.dist-apply { min-height:var(--sk-touch); padding:8px 18px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-pill); background:var(--sk-bg); color:var(--sk-text-primary); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; cursor:pointer; }
.dist-apply:hover { background:var(--sk-fill-2); }
.dist-applied { color:var(--sk-green); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
</style>
