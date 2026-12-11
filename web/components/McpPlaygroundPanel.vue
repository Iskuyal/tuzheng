<script setup lang="ts">
/**
 * MCP 2.0 协议交互式试跑台：直接调用服务端标准 JSON-RPC 2.0 调度器（mcp/protocol.ts + mcp/tools.ts）。
 * 0 次模型调用、不抓开放网络，让评委在浏览器里直观看到 5 个工具与 2 份清单资源的真实协议报文。
 */
import { computed, onMounted, ref } from "vue";
import { createSampleShareSummary } from "../share-verify.js";
import GlassButtonIsland from "./glass/GlassButtonIsland.vue";
import GlassSurfaceIsland from "./glass/GlassSurfaceIsland.vue";

interface McpPreset {
  id: string;
  label: string;
  method: string;
  description: string;
  payload: Record<string, unknown>;
}

interface McpInfoPayload {
  protocolVersion: string;
  serverInfo: { name: string; version: string };
  tools: Array<{ name: string; description: string }>;
  resources: Array<{ uri: string; name: string; description: string }>;
}

interface McpRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: {
    content?: Array<{ type: string; text: string }>;
    structuredContent?: unknown;
    [key: string]: unknown;
  };
  error?: { code: number; message: string };
}

const PRESETS: McpPreset[] = [
  {
    id: "initialize",
    label: "initialize 握手",
    method: "initialize",
    description: "协商 MCP 协议版本与能力声明（tools + resources）",
    payload: {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "tuzheng-web-playground", version: "0.1.0" },
      },
    },
  },
  {
    id: "tools-list",
    label: "tools/list 发现 5 工具",
    method: "tools/list",
    description: "返回 5 个本地确定性工具的 JSON Schema 定义",
    payload: { jsonrpc: "2.0", id: 2, method: "tools/list" },
  },
  {
    id: "search-official",
    label: "search_official_sources",
    method: "tools/call",
    description: "检索 37 份统计局扩展库中 2026 年 7 月全国 CPI 段落",
    payload: {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "search_official_sources",
        arguments: { metric: "全国居民消费价格", period: "2026-07", scope: "全国", limit: 3, library: "extended" },
      },
    },
  },
  {
    id: "verify-numeric",
    label: "verify_numeric_claim",
    method: "tools/call",
    description: "核验「2025年12月环比上涨0.8%」与官方环比 0.2% 的冲突",
    payload: {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "verify_numeric_claim",
        arguments: {
          claimText: "2025年12月全国CPI环比上涨0.8%",
          metric: "全国居民消费价格",
          period: "2025-12",
          scope: "全国",
          value: 0.8,
          basis: "month-on-month",
          kind: "direct",
          library: "extended",
        },
      },
    },
  },
  {
    id: "check-axis",
    label: "check_axis_distortion",
    method: "tools/call",
    description: "计算纵轴从 75 起（80 涨到 100）时的视觉放大倍数",
    payload: {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: {
        name: "check_axis_distortion",
        arguments: { firstValue: 80, secondValue: 100, axisMin: 75, axisMax: 105, unit: "万元" },
      },
    },
  },
  {
    id: "audit-growth",
    label: "audit_growth_claim",
    method: "tools/call",
    description: "算术核对「80 万元涨到 100 万元，标题声称增长 40%」",
    payload: {
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: {
        name: "audit_growth_claim",
        arguments: {
          titleOriginal: "年度营收大涨 40%",
          claimedGrowthPercent: 40,
          older: { period: "2024年", value: 80, unit: "万元", evidenceText: "2024年 80万元" },
          newer: { period: "2025年", value: 100, unit: "万元", evidenceText: "2025年 100万元" },
          confirmed: true,
        },
      },
    },
  },
  {
    id: "verify-fingerprint",
    label: "verify_share_fingerprint",
    method: "tools/call",
    description: "用 MCP 工具校验一段真实核验摘要的 FNV-1a 64 防篡改指纹",
    payload: {
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: {
        name: "verify_share_fingerprint",
        arguments: { summaryText: createSampleShareSummary() },
      },
    },
  },
  {
    id: "read-manifest",
    label: "resources/read 清单",
    method: "resources/read",
    description: "读取 tuzheng://library/extended 官方资料库元数据与修订链",
    payload: {
      jsonrpc: "2.0",
      id: 8,
      method: "resources/read",
      params: { uri: "tuzheng://library/extended" },
    },
  },
];

const info = ref<McpInfoPayload | null>(null);
const selectedPresetId = ref(PRESETS[2].id);
const requestText = ref(JSON.stringify(PRESETS[2].payload, null, 2));
const busy = ref(false);
const errorMessage = ref("");
const durationMs = ref<number | null>(null);
const rpcResponse = ref<McpRpcResponse | null>(null);

const responseText = computed(() => (rpcResponse.value ? JSON.stringify(rpcResponse.value, null, 2) : ""));
const textSummary = computed(() => {
  const items = rpcResponse.value?.result?.content;
  if (!Array.isArray(items)) return "";
  return items.map((entry) => entry.text).filter(Boolean).join("\n");
});

function selectPreset(preset: McpPreset): void {
  selectedPresetId.value = preset.id;
  requestText.value = JSON.stringify(preset.payload, null, 2);
  errorMessage.value = "";
  void sendRpc();
}

async function sendRpc(): Promise<void> {
  errorMessage.value = "";
  let parsed: unknown;
  try {
    parsed = JSON.parse(requestText.value);
  } catch {
    errorMessage.value = "请求体不是合法 JSON，请检查括号与引号后重试。";
    return;
  }

  busy.value = true;
  try {
    const response = await fetch("/api/mcp/rpc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed),
    });
    const body = await response.json().catch(() => null) as {
      response?: McpRpcResponse | null;
      durationMs?: number;
      error?: { message?: string };
    } | null;
    if (!response.ok || !body) {
      errorMessage.value = body?.error?.message ?? `MCP 调用失败（HTTP ${response.status}）。`;
      return;
    }
    rpcResponse.value = body.response ?? null;
    durationMs.value = typeof body.durationMs === "number" ? body.durationMs : null;
  } catch {
    errorMessage.value = "无法连接图证 MCP 桥接路由，请确认本机服务正在运行。";
  } finally {
    busy.value = false;
  }
}

onMounted(async () => {
  try {
    const response = await fetch("/api/mcp/info");
    if (response.ok) {
      info.value = await response.json() as McpInfoPayload;
    }
  } catch {
    // 信息卡读取失败时仍可直接发 JSON-RPC 测试。
  }
});
</script>

<template>
  <div class="mcp-playground" data-testid="mcp-playground">
    <p class="mcp-lead">
      直接向图证标准 <code>MCP 2.0</code> 协议调度器发送真实 <code>JSON-RPC 2.0</code> 请求，体验与 stdio 服务端完全一致的
      <strong>5 个本地确定性工具</strong>与 <strong>2 份官方资料库资源</strong>。全程 0 次模型调用、不连外网。
    </p>

    <div v-if="info" class="mcp-meta" data-testid="mcp-meta">
      <span>协议版本：<code>{{ info.protocolVersion }}</code></span>
      <span>服务标识：<code>{{ info.serverInfo.name }} v{{ info.serverInfo.version }}</code></span>
      <span>已注册工具：<strong>{{ info.tools.length }}</strong> 个</span>
      <span>已注册资源：<strong>{{ info.resources.length }}</strong> 份</span>
    </div>

    <div class="mcp-presets" role="group" aria-label="MCP JSON-RPC 快捷预设">
      <GlassSurfaceIsland
        v-for="preset in PRESETS"
        :key="preset.id"
        class="glass-preset"
        :class="{ 'is-active': selectedPresetId === preset.id }"
        material="tinted"
        :tint="0.55"
        swell
      >
        <button
          type="button"
          class="mcp-preset"
          :data-testid="`mcp-preset-${preset.id}`"
          @click="selectPreset(preset)"
        >
          <strong>{{ preset.label }}</strong>
          <span>{{ preset.description }}</span>
        </button>
      </GlassSurfaceIsland>
    </div>

    <div class="mcp-grid">
      <div class="mcp-pane">
        <div class="mcp-pane-head">
          <label for="mcp-request-editor">JSON-RPC 2.0 请求报文（可自由编辑）</label>
          <GlassButtonIsland
            class="mcp-send"
            data-testid="mcp-send"
            :label="busy ? '正在调用…' : '发送 JSON-RPC 请求'"
            material="tinted"
            :disabled="busy"
            @click="sendRpc"
          />
        </div>
        <GlassSurfaceIsland class="glass-textarea" material="tinted" :tint="0.5">
          <textarea
            id="mcp-request-editor"
            v-model="requestText"
            class="mcp-editor"
            data-testid="mcp-request-editor"
            rows="13"
            spellcheck="false"
          ></textarea>
        </GlassSurfaceIsland>
      </div>

      <div class="mcp-pane">
        <div class="mcp-pane-head">
          <span>服务端真实 JSON-RPC 2.0 响应</span>
          <span v-if="durationMs !== null" class="mcp-latency" data-testid="mcp-latency">实算耗时 {{ durationMs }} ms</span>
        </div>
        <p v-if="errorMessage" class="mcp-error" role="alert" data-testid="mcp-error">{{ errorMessage }}</p>
        <div v-if="textSummary" class="mcp-summary" data-testid="mcp-summary">
          <strong>工具可读结论（content[0].text）</strong>
          <pre>{{ textSummary }}</pre>
        </div>
        <pre v-if="responseText" class="mcp-output" data-testid="mcp-response">{{ responseText }}</pre>
        <p v-else class="mcp-empty">点击上方任意预设或右侧「发送 JSON-RPC 请求」，即可实时查看标准 MCP 协议响应。</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mcp-playground { display:flex; flex-direction:column; gap:14px; }
.mcp-lead { margin:0; color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
.mcp-playground code { padding:2px 6px; border:1px solid var(--sk-line); border-radius:var(--sk-r-tight); background:var(--sk-fill-2); color:var(--sk-text-primary); font-family:var(--sk-font-mono); font-size:12px; }
.mcp-meta { display:flex; flex-wrap:wrap; gap:8px 16px; padding:12px 14px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-fill-2); font-size:14px; line-height:20px; letter-spacing:-0.224px; color:var(--sk-text-primary); }
.mcp-presets { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:10px; }
.mcp-preset { display:flex; flex-direction:column; gap:4px; align-items:flex-start; width:100%; min-height:var(--sk-touch); padding:11px 16px; border:0; background:transparent; color:var(--sk-text-primary); text-align:left; cursor:pointer; transition:var(--sk-t-color); }
.mcp-preset:hover { background:transparent; color:var(--sk-text-primary); }
.mcp-preset strong { font-size:12px; font-weight:600; font-family:var(--sk-font-mono); }
.mcp-preset span { color:var(--sk-text-secondary); font-size:12px; line-height:16px; letter-spacing:-0.12px; }
.mcp-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
.mcp-pane { display:flex; flex-direction:column; gap:10px; padding:16px; border:1px solid var(--sk-line); border-radius:var(--sk-r-block); background:var(--sk-fill-2); min-width:0; }
.mcp-pane-head { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; color:var(--sk-text-primary); }
.mcp-send { background:var(--sk-invert-bg); color:var(--sk-invert-text); font-family:var(--sk-font-text); font-size:14px; font-weight:600; line-height:20px; letter-spacing:-0.224px; transition:var(--sk-t-opacity); }
.mcp-send:hover:not(:disabled) { opacity:0.84; }
.mcp-send:disabled { opacity:0.5; cursor:not-allowed; }
.mcp-latency { padding:3px 9px; border-radius:var(--sk-r-tight); background:var(--sk-green-fill); color:var(--sk-green); font-size:12px; font-family:var(--sk-font-mono); }
.mcp-output { width:100%; min-height:240px; max-height:360px; margin:0; padding:12px 14px; border:1px solid var(--sk-line-strong); border-radius:var(--sk-r-block); background:var(--sk-bg); color:var(--sk-text-primary); font:12px/18px var(--sk-font-mono); overflow:auto; }

/* —— 玻璃：预设底板 / 编辑器 / 发送按钮 —— */
:deep(.glass-preset) { border-radius:var(--sk-r-block); background:var(--sk-bg); }
:deep(.glass-preset.is-active) { box-shadow:inset 0 0 0 2px var(--sk-button-solid); }
:deep(.glass-textarea) { display:block; width:100%; border-radius:var(--sk-r-block); background:var(--sk-control-bg); }
:deep(.glass-textarea textarea) { width:100%; min-height:240px; max-height:360px; margin:0; padding:12px 14px; border:0; border-radius:inherit; background:transparent; color:var(--sk-text-primary); font:12px/18px var(--sk-font-mono); overflow:auto; box-shadow:none; }
:deep(.glass-textarea textarea:focus-visible) { outline:none; }
:deep(.glass-textarea:has(textarea:focus-visible)) { outline:2px solid var(--sk-focus); outline-offset:2px; }
.mcp-output { white-space:pre-wrap; overflow-wrap:anywhere; }
.mcp-summary { padding:12px 14px; border:1px solid var(--sk-verified-border); border-radius:var(--sk-r-block); background:var(--sk-verified-fill); color:var(--sk-text-primary); font-size:14px; line-height:20px; }
.mcp-summary strong { display:block; margin-bottom:5px; color:var(--sk-verified); font-weight:600; }
.mcp-summary pre { margin:0; white-space:pre-wrap; overflow-wrap:anywhere; font:inherit; line-height:20px; }
.mcp-error { margin:0; padding:10px 14px; border:1px solid var(--sk-red-border); border-radius:var(--sk-r-block); background:var(--sk-red-fill); color:var(--sk-red); font-size:14px; line-height:20px; }
.mcp-empty { margin:0; padding:18px 14px; border:1px dashed var(--sk-line-strong); border-radius:var(--sk-r-block); color:var(--sk-text-secondary); font-size:14px; line-height:20px; letter-spacing:-0.224px; }
@media (max-width:760px) {
  .mcp-grid { grid-template-columns:minmax(0,1fr); }
  .mcp-send { width:100%; }
}
</style>
