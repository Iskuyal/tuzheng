<script setup lang="ts">
/**
 * 离线图表失真体检工具箱 UI：饼图加总校验、多柱任选比对、折线坡度体检。
 * 全本地确定性计算，0 次模型调用，默认折叠按需挂载。
 */
import { computed, ref } from "vue";
import GlassButtonIsland from "./glass/GlassButtonIsland.vue";
import GlassInputIsland from "./glass/GlassInputIsland.vue";
import GlassSelectIsland from "./glass/GlassSelectIsland.vue";
import GlassTabsIsland from "./glass/GlassTabsIsland.vue";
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

const tabOptions = [
  { value: "pie", label: "饼图加总", "aria-label": "饼图占比加总校验", testid: "dist-tab-pie" },
  { value: "multi-bar", label: "多柱对比", "aria-label": "多柱图任选双柱对比", testid: "dist-tab-multibar" },
  { value: "line", label: "折线坡度", "aria-label": "折线图坡度与宽高比体检", testid: "dist-tab-line" },
];
function pickTab(value: string): void {
  tab.value = value as ToolTab;
  appliedNotice.value = "";
}
function toNum(value: string): number {
  return value === "" ? 0 : Number(value);
}
const barOptions = computed(() => multiBars.value.map((bar, index) => ({
  value: String(index),
  label: `${bar.label || `第 ${index + 1} 柱`}（${bar.value}）`,
})));
function pickBar(which: "first" | "second", value: string | null): void {
  const index = Number(value);
  if (!Number.isInteger(index)) return;
  if (which === "first") firstBarIndex.value = index; else secondBarIndex.value = index;
}

const lineFields = [
  { key: "start", label: "起始数值", testid: "line-start", get: () => lineStart.value === null ? "" : String(lineStart.value), set: (v: number | null) => { lineStart.value = v; } },
  { key: "end", label: "终点数值", testid: "line-end", get: () => lineEnd.value === null ? "" : String(lineEnd.value), set: (v: number | null) => { lineEnd.value = v; } },
  { key: "min", label: "纵轴下限", testid: "line-min", get: () => lineAxisMin.value === null ? "" : String(lineAxisMin.value), set: (v: number | null) => { lineAxisMin.value = v; } },
  { key: "max", label: "纵轴上限", testid: "line-max", get: () => lineAxisMax.value === null ? "" : String(lineAxisMax.value), set: (v: number | null) => { lineAxisMax.value = v; } },
  { key: "width", label: "图幅宽度（px）", testid: "line-width", get: () => lineWidth.value === null ? "" : String(lineWidth.value), set: (v: number | null) => { lineWidth.value = v; } },
  { key: "height", label: "图幅高度（px）", testid: "line-height", get: () => lineHeight.value === null ? "" : String(lineHeight.value), set: (v: number | null) => { lineHeight.value = v; } },
];

function applyToNote(): void {
  emit("apply", activeSentence.value);
  appliedNotice.value = "已带入当前页核验说明。";
}
</script>

<template>
  <div class="dist-box" data-testid="distortion-toolbox-body">
    <GlassTabsIsland
      class="dist-tabs"
      aria-label="图表失真体检类型"
      ariaLabel="图表失真体检类型"
      :options="tabOptions"
      :model-value="tab"
      @update:model-value="pickTab"
    />

    <div v-if="tab === 'pie'" class="dist-pane" data-testid="dist-pane-pie">
      <div class="dist-presets">
        <GlassButtonIsland label="载入示例：加总 108% 误导饼图" @click="loadPiePreset('over')" />
        <GlassButtonIsland label="载入示例：正常四舍五入 99.9%" @click="loadPiePreset('ok')" />
        <GlassButtonIsland label="＋ 添加扇区" :disabled="pieSlices.length >= 8" @click="addPieSlice" />
      </div>
      <div class="dist-rows">
        <div v-for="(slice, index) in pieSlices" :key="index" class="dist-row">
          <GlassInputIsland v-model="slice.label" :aria-label="`第 ${index + 1} 扇区名称`" maxlength="24" class-name="w-40!" />
          <GlassInputIsland
            :model-value="String(slice.value)"
            @update:model-value="(value) => { slice.value = toNum(value); }"
            inputmode="numeric"
            :aria-label="`第 ${index + 1} 扇区百分比`"
            :testid="`pie-value-${index}`"
            class-name="w-28!"
          />
          <GlassButtonIsland v-if="pieSlices.length > 2" label="删除" @click="removePieSlice(index)" />
        </div>
      </div>
      <p class="dist-verdict" :class="`is-${pieResult.verdict}`" role="status" data-testid="pie-verdict">{{ pieResult.summary }}</p>
      <p class="dist-boundary">{{ pieResult.boundary }}</p>
    </div>

    <div v-else-if="tab === 'multi-bar'" class="dist-pane" data-testid="dist-pane-multibar">
      <div class="dist-rows">
        <div v-for="(bar, index) in multiBars" :key="index" class="dist-row">
          <GlassInputIsland v-model="bar.label" :aria-label="`第 ${index + 1} 柱名称`" maxlength="20" class-name="w-40!" />
          <GlassInputIsland
            :model-value="String(bar.value)"
            @update:model-value="(value) => { bar.value = toNum(value); }"
            inputmode="numeric"
            :aria-label="`第 ${index + 1} 柱数值`"
            class-name="w-28!"
          />
        </div>
      </div>
      <div class="dist-select-grid">
        <GlassSelectIsland
          label="较矮／基准柱"
          class-name="w-full!"
          :options="barOptions"
          :model-value="String(firstBarIndex)"
          @update:model-value="(value) => pickBar('first', value)"
        />
        <GlassSelectIsland
          label="对比柱"
          class-name="w-full!"
          :options="barOptions"
          :model-value="String(secondBarIndex)"
          @update:model-value="(value) => pickBar('second', value)"
        />
        <div class="settings-field">
          <span>纵轴起点</span>
          <GlassInputIsland
            :model-value="multiAxisMin === null ? '' : String(multiAxisMin)"
            @update:model-value="(value) => { multiAxisMin = value === '' ? null : Number(value); }"
            inputmode="numeric"
            aria-label="纵轴起点"
            testid="multibar-axis-min"
            class-name="w-full!"
          />
        </div>
      </div>
      <p class="dist-verdict" :class="`is-${multiBarResult.verdict}`" role="status" data-testid="multibar-verdict">{{ multiBarResult.summary }}</p>
      <p class="dist-boundary">{{ multiBarResult.boundary }}</p>
    </div>

    <div v-else class="dist-pane" data-testid="dist-pane-line">
      <div class="dist-select-grid">
        <div v-for="field in lineFields" :key="field.key" class="settings-field">
          <span>{{ field.label }}</span>
          <GlassInputIsland
            :model-value="field.get()"
            @update:model-value="(value) => field.set(value === '' ? null : Number(value))"
            inputmode="numeric"
            :aria-label="field.label"
            :testid="field.testid"
            class-name="w-full!"
          />
        </div>
      </div>
      <p class="dist-verdict" :class="`is-${lineResult.verdict}`" role="status" data-testid="line-verdict">{{ lineResult.summary }}</p>
      <p class="dist-boundary">{{ lineResult.boundary }}</p>
    </div>

    <div class="dist-actions">
      <GlassButtonIsland label="把体检结论带进核验说明" material="tinted" testid="dist-apply" @click="applyToNote" />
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
.dist-verdict { margin:0; padding:12px 14px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-fill-2); color:var(--sk-text-primary); font-size:14px; line-height:20px; }
.dist-verdict.is-over-100, .dist-verdict.is-exaggerated, .dist-verdict.is-steepened { border-color:var(--sk-red-border); background:var(--sk-red-fill); color:var(--sk-red); }
.dist-verdict.is-under-100, .dist-verdict.is-flattened, .dist-verdict.is-needs-confirmation, .dist-verdict.is-undecidable, .dist-verdict.is-invalid { border-color:var(--sk-amber-border); background:var(--sk-amber-fill); color:var(--sk-amber); }
.dist-boundary { margin:0; color:var(--sk-text-secondary); font-size:12px; line-height:16px; letter-spacing:-0.12px; }
.dist-actions { display:flex; flex-wrap:wrap; align-items:center; gap:10px; }
.dist-apply { min-height:var(--sk-touch); padding:8px 18px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-pill); background:var(--sk-bg); color:var(--sk-text-primary); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; cursor:pointer; }
.dist-apply:hover { background:var(--sk-fill-2); }
.dist-applied { color:var(--sk-green); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
</style>
