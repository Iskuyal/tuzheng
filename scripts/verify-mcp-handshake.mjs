#!/usr/bin/env node
/**
 * 图证 MCP stdio 握手验证：真起一个子进程，按固定顺序发 JSON-RPC，逐项断言，最后确认进程退出。
 *
 * 为什么用 spawn 而不是直接 import 实现：这里要验证的是传输层事实——stdin 一帧一进、
 * stdout 一行一出、EOF 或 kill 之后进程真的走掉。只有真起子进程才验证得到 NDJSON 分帧、
 * stdout 无杂音、按 id 配对这几件事。全程只走本机 stdio：不联网、不调用模型、不读模型配置。
 *
 * 用法：
 *   node scripts/verify-mcp-handshake.mjs            逐项 PASS/FAIL + 结尾汇总行
 *   node scripts/verify-mcp-handshake.mjs --json     机器可读摘要（stdout 只有一份 JSON）
 *   node scripts/verify-mcp-handshake.mjs --help     参数说明
 *
 * 环境变量：
 *   MCP_SERVER_ENTRY        服务端入口，相对仓库根，默认 mcp/server.ts
 *   MCP_TIMEOUT_MS          每条请求的回包超时，默认 20000
 *   MCP_OVERALL_TIMEOUT_MS  整轮验证的总超时，默认 MCP_TIMEOUT_MS 的 3 倍
 *
 * 退出码：0 全项通过；1 有失败项；2 参数或启动环境有问题。
 */
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** 期望值写死在脚本里：服务端改名或增减工具时，这里必须跟着改，否则断言就该红。 */
const EXPECTED_PROTOCOL_VERSION = "2024-11-05";
const EXPECTED_SERVER_NAME = "tuzheng-mcp";
const EXPECTED_SERVER_VERSION = "0.1.0";
const EXPECTED_TOOLS = [
  "search_official_sources",
  "verify_numeric_claim",
  "check_axis_distortion",
  "audit_growth_claim",
  "verify_share_fingerprint",
];
const EXPECTED_RESOURCES = ["tuzheng://library/manifest", "tuzheng://library/extended"];
const EXPECTED_LIBRARY_SIZE = 37;
const EXIT_TIMEOUT_MS = 5000;

function positiveNumber(raw, fallback) {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : fallback;
}

const ENTRY = resolve(REPO_ROOT, process.env.MCP_SERVER_ENTRY?.trim() || "mcp/server.ts");
const REQUEST_TIMEOUT_MS = positiveNumber(process.env.MCP_TIMEOUT_MS, 20_000);
const OVERALL_TIMEOUT_MS = positiveNumber(process.env.MCP_OVERALL_TIMEOUT_MS, REQUEST_TIMEOUT_MS * 3);

const scriptStart = performance.now();
const checks = [];
const observed = {
  server: null,
  tools: [],
  resources: [],
  calls: {},
  errorCodes: {},
  librarySizes: [],
  unsolicited: 0,
};

function record(name, ok, detail) {
  checks.push({ name, ok, detail: String(detail ?? "") });
  return ok;
}

/** 每项检查独立兜错：一项炸掉不带走后面的证据。 */
async function guard(name, run) {
  try {
    const detail = await run();
    return record(name, true, detail);
  } catch (error) {
    return record(name, false, error instanceof Error ? error.message : String(error));
  }
}

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function short(value, limit = 180) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (text === undefined) return String(value);
  return text.length > limit ? text.slice(0, limit) + "…" : text;
}

/**
 * stdio 客户端：写一行 NDJSON，按 id 收一条回包。
 * 等待表按 id 配对，超时立刻失败而不是挂着等；进程提前退出时把在等的请求全部打掉。
 */
function startServer() {
  const child = spawn(process.execPath, ["--import", "tsx", ENTRY], {
    cwd: REPO_ROOT,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });

  const state = {
    buffer: "",
    nextId: 0,
    pending: new Map(),
    stray: [],
    stderr: [],
    spawnError: null,
    exit: null,
  };

  function rejectAll(error) {
    for (const [id, waiter] of state.pending) {
      state.pending.delete(id);
      waiter.reject(error);
    }
  }

  function handleLine(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      state.stray.push({ kind: "unparsable", text: line.slice(0, 200) });
      return;
    }
    const waiter = message && typeof message === "object" ? state.pending.get(message.id) : undefined;
    if (waiter) {
      state.pending.delete(message.id);
      waiter.resolve(message);
      return;
    }
    state.stray.push(message);
  }

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    state.buffer += chunk;
    for (;;) {
      const index = state.buffer.indexOf("\n");
      if (index === -1) break;
      const line = state.buffer.slice(0, index);
      state.buffer = state.buffer.slice(index + 1);
      if (line.trim()) handleLine(line);
    }
  });

  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    for (const line of chunk.split("\n")) {
      if (line.trim()) state.stderr.push(line.trim());
    }
    // 只留尾部若干行：这里是为了失败时能贴证据，不是日志归档。
    if (state.stderr.length > 40) state.stderr.splice(0, state.stderr.length - 40);
  });

  child.on("error", (error) => {
    state.spawnError = error;
    rejectAll(new Error("无法启动服务端：" + error.message));
  });

  child.on("exit", (code, signal) => {
    state.exit = { code, signal };
    rejectAll(new Error("服务端进程已退出（code=" + code + ", signal=" + signal + "）"));
  });

  // 服务端提前关管道时，写入会 EPIPE；记下来交给收尾检查，不要让脚本自己崩。
  child.stdin.on("error", () => {});

  function writeMessage(message) {
    if (!child.stdin.writable) throw new Error("服务端 stdin 已关闭，无法写入 " + message.method + "。");
    child.stdin.write(JSON.stringify(message) + "\n");
  }

  function request(method, params) {
    const id = ++state.nextId;
    const payload = { jsonrpc: "2.0", id, method };
    if (params !== undefined) payload.params = params;
    return new Promise((resolvePromise, rejectPromise) => {
      const timer = setTimeout(() => {
        state.pending.delete(id);
        rejectPromise(new Error(method + "（id=" + id + "）在 " + REQUEST_TIMEOUT_MS + "ms 内没有回包。"));
      }, REQUEST_TIMEOUT_MS);
      state.pending.set(id, {
        resolve(message) {
          clearTimeout(timer);
          resolvePromise(message);
        },
        reject(error) {
          clearTimeout(timer);
          rejectPromise(error);
        },
      });
      try {
        writeMessage(payload);
      } catch (error) {
        clearTimeout(timer);
        state.pending.delete(id);
        rejectPromise(error);
      }
    });
  }

  /** notification 没有 id，服务端按协议不回包；写完就走，不等。 */
  function notify(method, params) {
    const payload = { jsonrpc: "2.0", method };
    if (params !== undefined) payload.params = params;
    writeMessage(payload);
  }

  function waitForExit(ms) {
    if (state.exit) return Promise.resolve(state.exit);
    return new Promise((resolvePromise) => {
      const timer = setTimeout(() => {
        child.removeListener("exit", onExit);
        resolvePromise(null);
      }, ms);
      function onExit() {
        clearTimeout(timer);
        resolvePromise(state.exit);
      }
      child.once("exit", onExit);
    });
  }

  /** 收尾：先 kill，等它退；超时再补一刀并如实记下来。 */
  async function close() {
    const firstKill = state.exit ? false : child.kill();
    let exit = await waitForExit(EXIT_TIMEOUT_MS);
    let forced = false;
    if (!exit) {
      forced = true;
      child.kill("SIGKILL");
      exit = await waitForExit(2000);
    }
    try {
      child.stdin.destroy();
    } catch {
      // 已经关了，收尾时不必再抛。
    }
    child.stdout.destroy();
    child.stderr.destroy();
    return { firstKill, forced, exit };
  }

  return { child, state, request, notify, close };
}

function listEquals(actual, expected) {
  return actual.length === expected.length && expected.every((item, index) => actual[index] === item);
}

const SEARCH_HIT_ARGS = { metric: "居民消费价格", period: "2025-12" };
const SEARCH_MISS_ARGS = { metric: "火星土豆产量" };
const VERIFY_CPI_ARGS = {
  claimText: "2025年12月居民消费价格同比上涨0.8%",
  metric: "居民消费价格",
  period: "2025-12",
  value: 0.8,
};
const VERIFY_NO_SOURCE_ARGS = { claimText: "2025年火星土豆产量同比上涨3%", metric: "火星土豆" };
const GROWTH_BASE = {
  older: { period: "2025年", value: 100, unit: "亿元", evidenceText: "2025 年柱标注 100" },
  newer: { period: "2026年", value: 112, unit: "亿元", evidenceText: "2026 年柱标注 112" },
};

async function callTool(client, name, args) {
  const response = await client.request("tools/call", { name, arguments: args });
  ensure(!response.error, "tools/call " + name + " 回了协议错误：" + short(response.error));
  const result = response.result ?? {};
  observed.calls[name] = observed.calls[name] ?? [];
  observed.calls[name].push(result);
  ensure(result.isError !== true, "tools/call " + name + " 的 result.isError 为 true：" + short(result.content));
  const structured = result.structuredContent ?? {};
  if (typeof structured.librarySize === "number") observed.librarySizes.push(structured.librarySize);
  return { result, structured, text: result.content?.[0]?.text ?? "" };
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log("用法：node scripts/verify-mcp-handshake.mjs [--json] [--help]");
    console.log("环境变量：MCP_SERVER_ENTRY、MCP_TIMEOUT_MS、MCP_OVERALL_TIMEOUT_MS。");
    return 0;
  }
  const unknownArgs = argv.filter((arg) => arg !== "--json");
  if (unknownArgs.length > 0) {
    console.error("无法识别的参数：" + unknownArgs.join(" ") + "；可用 --json 或 --help。");
    return 2;
  }
  const asJson = argv.includes("--json");

  const client = startServer();
  let overall = null;
  const overallTimer = setTimeout(() => {
    overall = "整轮验证超过 " + OVERALL_TIMEOUT_MS + "ms 未完成。";
    try {
      client.child.kill();
    } catch {
      // 收尾阶段统一再确认一次退出状态。
    }
  }, OVERALL_TIMEOUT_MS);
  overallTimer.unref?.();

  /** 一帧握手 + 一次工具调用失败时，后面的请求也应当独立记录，而不是整轮静默。 */
  await guard("initialize 握手", async () => {
    const response = await client.request("initialize", {
      protocolVersion: EXPECTED_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "tuzheng-verify-mcp", version: "0.1.0" },
    });
    ensure(!response.error, "initialize 回了错误：" + short(response.error));
    const result = response.result ?? {};
    observed.server = {
      protocolVersion: result.protocolVersion ?? null,
      name: result.serverInfo?.name ?? null,
      version: result.serverInfo?.version ?? null,
      capabilities: Object.keys(result.capabilities ?? {}).sort(),
    };
    ensure(result.protocolVersion === EXPECTED_PROTOCOL_VERSION, "protocolVersion 期望 " + EXPECTED_PROTOCOL_VERSION + "，实际 " + result.protocolVersion);
    ensure(result.serverInfo?.name === EXPECTED_SERVER_NAME, "serverInfo.name 期望 " + EXPECTED_SERVER_NAME + "，实际 " + result.serverInfo?.name);
    ensure(result.serverInfo?.version === EXPECTED_SERVER_VERSION, "serverInfo.version 期望 " + EXPECTED_SERVER_VERSION + "，实际 " + result.serverInfo?.version);
    return "serverInfo=" + result.serverInfo.name + "@" + result.serverInfo.version + "，协议 " + result.protocolVersion + "，能力 " + observed.server.capabilities.join("/");
  });

  await guard("notifications/initialized 已发送（通知不回包）", async () => {
    client.notify("notifications/initialized");
    return "已写入 stdin；按协议通知不回包，因此这里只断言写入本身";
  });

  await guard("tools/list 恰好 5 个工具", async () => {
    const response = await client.request("tools/list", {});
    ensure(!response.error, "tools/list 回了错误：" + short(response.error));
    const tools = response.result?.tools ?? [];
    observed.tools = tools.map((tool) => tool.name);
    ensure(listEquals(observed.tools, EXPECTED_TOOLS), "工具清单不符：期望 " + EXPECTED_TOOLS.join(",") + "，实际 " + observed.tools.join(","));
    const noSchema = tools.filter((tool) => tool.inputSchema?.type !== "object").map((tool) => tool.name);
    ensure(noSchema.length === 0, "这些工具没有 object 型 inputSchema：" + noSchema.join(","));
    return observed.tools.length + " 个：" + observed.tools.join("、");
  });

  await guard("resources/list 含两份清单资源", async () => {
    const response = await client.request("resources/list", {});
    ensure(!response.error, "resources/list 回了错误：" + short(response.error));
    const resources = response.result?.resources ?? [];
    observed.resources = resources.map((resource) => resource.uri);
    const missing = EXPECTED_RESOURCES.filter((uri) => !observed.resources.includes(uri));
    ensure(missing.length === 0, "缺少资源：" + missing.join(",") + "；实际 " + observed.resources.join(","));
    ensure(observed.resources.length === EXPECTED_RESOURCES.length, "资源数量期望 " + EXPECTED_RESOURCES.length + "，实际 " + observed.resources.length);
    return observed.resources.length + " 份：" + observed.resources.join("、");
  });

  await guard("tools/call 检索命中（扩展库 37 份）", async () => {
    const { structured, text } = await callTool(client, "search_official_sources", SEARCH_HIT_ARGS);
    ensure(structured.libraryMode === "extended", "libraryMode 期望 extended，实际 " + structured.libraryMode);
    ensure(structured.librarySize === EXPECTED_LIBRARY_SIZE, "librarySize 期望 " + EXPECTED_LIBRARY_SIZE + "，实际 " + structured.librarySize);
    ensure(structured.hitCount >= 1, "命中数应至少 1，实际 " + structured.hitCount);
    ensure((structured.hits ?? []).every((hit) => typeof hit.url === "string" && hit.url.startsWith("https://")), "命中项缺少 https 原始链接");
    return "命中 " + structured.hitCount + " 份；libraryMode=" + structured.libraryMode + "，librarySize=" + structured.librarySize + "；" + short(text.split("\n")[0], 90);
  });

  await guard("tools/call 检索空命中", async () => {
    const { structured, text } = await callTool(client, "search_official_sources", SEARCH_MISS_ARGS);
    ensure(structured.hitCount === 0, "空命中场景期望 hitCount 0，实际 " + structured.hitCount);
    ensure(text.includes("没有命中任何官方资料"), "空命中文案不符：" + short(text, 120));
    return "hitCount=0，librarySize=" + structured.librarySize + "；" + short(text.split("\n")[0], 90);
  });

  await guard("tools/call 数值核验停在 source-pending", async () => {
    const { structured } = await callTool(client, "verify_numeric_claim", VERIFY_CPI_ARGS);
    observed.calls.verdicts = observed.calls.verdicts ?? {};
    observed.calls.verdicts.verifyCpi = structured.verdict;
    ensure(structured.verdict === "source-pending", "verdict 期望 source-pending，实际 " + structured.verdict);
    ensure(structured.statusLabel === "来源待核对", "statusLabel 期望「来源待核对」，实际 " + structured.statusLabel);
    // 断言落在「没有做数值判定」这一事实上：口径含糊时 officialValue / difference 必须为空，
    // 并且 unresolved 与 reasons 要点出缺的是比较方式。命中来源可以有，但那不等于已核对通过。
    ensure(structured.officialValue === null, "source-pending 时 officialValue 应为 null，实际 " + structured.officialValue);
    ensure(structured.difference === null, "source-pending 时 difference 应为 null，实际 " + structured.difference);
    ensure((structured.unresolved ?? []).length >= 1, "source-pending 时 unresolved 不能为空");
    ensure(
      (structured.reasons ?? []).some((reason) => reason.includes("同比") && reason.includes("环比")),
      "reasons 没点出同比／环比口径未定：" + short(structured.reasons),
    );
    return "verdict=" + structured.verdict + "（" + structured.statusLabel + "）；officialValue=null，命中来源 "
      + (structured.citedSources?.length ?? 0) + " 份但未作数值判定";
  });

  await guard("tools/call 无适用来源不编造来源", async () => {
    const { structured, text } = await callTool(client, "verify_numeric_claim", VERIFY_NO_SOURCE_ARGS);
    ensure(structured.verdict === "no-applicable-source", "verdict 期望 no-applicable-source，实际 " + structured.verdict);
    ensure(text.includes("程序不会为此编造来源"), "缺少「程序不会为此编造来源」：" + short(text, 120));
    return "verdict=" + structured.verdict + "（" + structured.statusLabel + "）";
  });

  await guard("tools/call 轴刻度未读清停在需要确认", async () => {
    const { structured } = await callTool(client, "check_axis_distortion", { firstValue: 91.2, secondValue: 97.8 });
    ensure(structured.level === "needs-confirmation", "level 期望 needs-confirmation，实际 " + structured.level);
    return "level=" + structured.level + "（" + structured.levelLabel + "）";
  });

  await guard("tools/call 增长率一致", async () => {
    const { structured } = await callTool(client, "audit_growth_claim", { ...GROWTH_BASE, titleOriginal: "同比增长12%", claimedGrowthPercent: 12 });
    ensure(structured.status === "consistent", "status 期望 consistent，实际 " + structured.status);
    ensure(structured.calculatedGrowthPercent === 12, "重算增长率期望 12，实际 " + structured.calculatedGrowthPercent);
    return "100→112 重算 " + structured.calculatedGrowthPercent + "%，标题 12% → " + structured.statusLabel;
  });

  await guard("tools/call 增长率不一致", async () => {
    const { structured, text } = await callTool(client, "audit_growth_claim", { ...GROWTH_BASE, titleOriginal: "同比增长30%", claimedGrowthPercent: 30 });
    ensure(structured.status === "contradictory", "status 期望 contradictory，实际 " + structured.status);
    ensure(text.includes("18 个百分点"), "差值应写 18 个百分点：" + short(text, 120));
    return "100→112 重算 " + structured.calculatedGrowthPercent + "%，标题 30% → " + structured.statusLabel + "：" + short(text.split("\n")[0], 100);
  });

  await guard("tools/call 指纹缺失", async () => {
    const { structured } = await callTool(client, "verify_share_fingerprint", { summaryText: "图证分享摘要：纵轴从 90 起，柱高差被放大。没有末尾指纹行。" });
    ensure(structured.status === "missing-fingerprint", "status 期望 missing-fingerprint，实际 " + structured.status);
    ensure(structured.claimedFingerprint === null, "缺指纹时 claimedFingerprint 应为 null");
    return "status=" + structured.status + "（" + structured.statusLabel + "）";
  });

  await guard("tools/call 全部 result.isError 不为 true", async () => {
    const all = Object.values(observed.calls).flat().filter((entry) => entry && typeof entry === "object" && "content" in entry);
    ensure(all.length >= 6, "收集到的 tools/call 结果只有 " + all.length + " 条，少于预期");
    const errored = all.filter((result) => result.isError === true);
    ensure(errored.length === 0, errored.length + " 条 tools/call 返回 isError=true");
    return all.length + " 条 tools/call 结果，isError 均不为 true";
  });

  await guard("structuredContent.librarySize 全部为 37", async () => {
    ensure(observed.librarySizes.length >= 3, "带 librarySize 的结果只有 " + observed.librarySizes.length + " 条");
    const wrong = observed.librarySizes.filter((size) => size !== EXPECTED_LIBRARY_SIZE);
    ensure(wrong.length === 0, "出现非 " + EXPECTED_LIBRARY_SIZE + " 的 librarySize：" + wrong.join(","));
    return observed.librarySizes.length + " 条结果均为 " + EXPECTED_LIBRARY_SIZE;
  });

  await guard("错误分支 非法入参 → -32602", async () => {
    const response = await client.request("tools/call", {
      name: "search_official_sources",
      arguments: { metric: "居民消费价格", unknownKey: 1 },
    });
    ensure(Boolean(response.error), "非法入参没有回 error 对象");
    observed.errorCodes.invalidParams = response.error.code;
    ensure(response.error.code === -32602, "错误码期望 -32602，实际 " + response.error.code);
    ensure(/不合法|Unrecognized|Required/.test(response.error.message), "message 没点出字段问题：" + short(response.error.message));
    return "-32602；" + short(response.error.message, 110);
  });

  await guard("错误分支 未知工具 → -32602", async () => {
    const response = await client.request("tools/call", { name: "no_such_tool", arguments: {} });
    ensure(Boolean(response.error), "未知工具没有回 error 对象");
    observed.errorCodes.unknownTool = response.error.code;
    ensure(response.error.code === -32602, "错误码期望 -32602，实际 " + response.error.code);
    ensure(response.error.message.includes("未知工具"), "message 没写「未知工具」：" + short(response.error.message));
    return "-32602；" + short(response.error.message, 110);
  });

  await guard("错误分支 未知方法 → -32601", async () => {
    const response = await client.request("no/such-method", {});
    ensure(Boolean(response.error), "未知方法没有回 error 对象");
    observed.errorCodes.unknownMethod = response.error.code;
    ensure(response.error.code === -32601, "错误码期望 -32601，实际 " + response.error.code);
    return "-32601；" + short(response.error.message, 110);
  });

  await guard("stdout 只有按 id 配对的回包", async () => {
    observed.unsolicited = client.state.stray.length;
    ensure(client.state.stray.length === 0, "出现 " + client.state.stray.length + " 条无法配对的 stdout 行：" + short(client.state.stray.slice(0, 2)));
    return "0 条杂音";
  });

  await guard("服务端进程已在 child.kill 后退出", async () => {
    const closed = await client.close();
    const detail = "exit=" + short(closed.exit) + "，首发 kill=" + closed.firstKill + "，强制 kill=" + closed.forced;
    ensure(closed.exit !== null, "kill 之后 " + (EXIT_TIMEOUT_MS + 2000) + "ms 内进程仍未退出");
    return detail;
  });

  clearTimeout(overallTimer);
  if (overall) record("整轮超时", false, overall);

  const passed = checks.filter((check) => check.ok).length;
  const failed = checks.length - passed;
  const summary = {
    ok: failed === 0,
    script: "scripts/verify-mcp-handshake.mjs",
    generatedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - scriptStart),
    total: checks.length,
    passed,
    failed,
    checks,
    server: observed.server,
    tools: observed.tools,
    resources: observed.resources,
    librarySizes: observed.librarySizes,
    errorCodes: observed.errorCodes,
    unsolicitedLines: observed.unsolicited,
    environment: {
      node: process.version,
      platform: process.platform + "-" + process.arch,
      repoRoot: REPO_ROOT,
      entry: ENTRY,
      requestTimeoutMs: REQUEST_TIMEOUT_MS,
      overallTimeoutMs: OVERALL_TIMEOUT_MS,
      modelCalls: 0,
      network: "none",
    },
    serverStderrTail: client.state.stderr.slice(-6),
  };

  if (asJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    for (const check of checks) {
      console.log((check.ok ? "PASS  " : "FAIL  ") + check.name + "：" + check.detail);
    }
    console.log("");
    console.log("MCP 握手验证：" + passed + " 项通过，" + failed + " 项失败。");
    if (failed > 0) {
      console.log("失败项：" + checks.filter((check) => !check.ok).map((check) => check.name).join("；"));
      console.log("服务端 stderr 尾部：" + (client.state.stderr.slice(-3).join(" | ") || "（空）"));
    }
    console.log("耗时 " + summary.durationMs + "ms；0 次模型调用，不联网，只走本机 stdio。");
  }

  return failed === 0 ? 0 : 1;
}

const exitCode = await main();
process.exit(exitCode);
