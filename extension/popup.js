"use strict";

/**
 * 图证 · 右键核验的设置弹窗。
 *
 * 只做三件事：改两个地址、保存（必要时向用户申请一次站点权限）、测一下接口通不通。
 * 不读图、不算结论、不往第三方发请求；地址校验函数与 background.js 共用同一份实现。
 */

const DEFAULT_API_BASE = "http://127.0.0.1:3001";
const DEFAULT_APP_BASE = "http://127.0.0.1:5173";
const HEALTH_PATH = "/api/health";
const STORAGE_AREA = "local";

// <tuzheng-contract:base-validation>
/** http 只允许本机回环地址；hostname 对 IPv6 带方括号，所以逐字列出三种写法。 */
// 这一整块在 popup.js 与 background.js 各存一份，由契约测试逐字比对，别只改一边。
const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "[::1]"];

/** 去掉首尾空白与结尾斜杠；空值回落到缺省地址。 */
function normalizeBase(raw, fallback) {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed || fallback;
}

/** 返回中文问题描述；空串表示这个地址可用。 */
function baseProblem(raw) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return "请填写地址，例如 http://127.0.0.1:3001。";
  let url;
  try {
    url = new URL(value);
  } catch {
    return "这不是合法地址，需要带 http:// 或 https://，例如 http://127.0.0.1:3001。";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "只支持 http:// 与 https:// 两种协议。";
  }
  if (url.protocol === "http:" && LOOPBACK_HOSTS.indexOf(url.hostname) === -1) {
    return "http 只允许本机回环地址（127.0.0.1、localhost、[::1]）；公网站点请用 https。";
  }
  if (!url.hostname) return "地址缺少主机名。";
  if (url.pathname !== "/" || url.search || url.hash) {
    return "地址只填到端口，不要带路径、参数或锚点。";
  }
  return "";
}

function isAllowedBase(raw) {
  return baseProblem(raw) === "";
}
// </tuzheng-contract:base-validation>

/** 把地址变成 chrome.permissions 需要的 origin 匹配式。 */
function originPattern(base) {
  return base + "/*";
}

const els = {
  appBase: document.getElementById("app-base"),
  apiBase: document.getElementById("api-base"),
  save: document.getElementById("save"),
  reset: document.getElementById("reset"),
  test: document.getElementById("test"),
  status: document.getElementById("popup-status"),
};

function setStatus(text, tone) {
  const node = els.status;
  if (!node) return;
  node.textContent = text;
  node.classList.remove("is-ok", "is-error");
  if (tone === "ok") node.classList.add("is-ok");
  if (tone === "error") node.classList.add("is-error");
}

/** 弹窗自己的读取顺序：local（新）→ sync（老版本）→ 缺省。 */
async function readStored() {
  const local = await chrome.storage.local.get({ apiBase: "", appBase: "" });
  const legacy = await chrome.storage.sync.get({ apiBase: "", appBase: "" });
  const appBaseRaw = (local && local.appBase) || (legacy && legacy.appBase);
  const apiBaseRaw = (local && local.apiBase) || (legacy && legacy.apiBase);
  return {
    appBase: normalizeBase(appBaseRaw, DEFAULT_APP_BASE),
    apiBase: normalizeBase(apiBaseRaw, DEFAULT_API_BASE),
  };
}

/**
 * 逐个确认权限。host_permissions 里的本机两个端口装扩展时就给了，这里一次都问不到；
 * 只有保存公网 https 地址时才会弹一次浏览器授权框。
 */
async function ensureOrigins(bases) {
  const unique = bases.filter((item, index) => bases.indexOf(item) === index);
  const missing = [];
  for (const base of unique) {
    const granted = await chrome.permissions.contains({ origins: [originPattern(base)] });
    if (!granted) missing.push(originPattern(base));
  }
  if (missing.length === 0) return true;
  return Boolean(await chrome.permissions.request({ origins: missing }));
}

async function onSave() {
  const appBase = normalizeBase(els.appBase.value, DEFAULT_APP_BASE);
  const apiBase = normalizeBase(els.apiBase.value, DEFAULT_API_BASE);
  const problem = baseProblem(appBase) || baseProblem(apiBase);
  if (problem) {
    setStatus(problem, "error");
    return;
  }
  if (!isAllowedBase(appBase) || !isAllowedBase(apiBase)) {
    setStatus("地址没有通过校验，未保存。", "error");
    return;
  }

  let granted = false;
  try {
    granted = await ensureOrigins([appBase, apiBase]);
  } catch {
    granted = false;
  }
  if (!granted) {
    setStatus("没拿到这两个站点的访问权限，地址未保存（浏览器只在点按钮时才会问）。", "error");
    return;
  }

  await chrome.storage.local.set({ appBase: appBase, apiBase: apiBase });
  // 老版本把地址写在 sync 里；留着会让 background 的回落逻辑读到旧值，一并清掉。
  await chrome.storage.sync.remove(["appBase", "apiBase"]).catch(() => undefined);
  els.appBase.value = appBase;
  els.apiBase.value = apiBase;
  setStatus("已保存。前端 " + appBase + " ｜ 接口 " + apiBase, "ok");
}

async function onReset() {
  await chrome.storage.local.remove(["appBase", "apiBase"]);
  await chrome.storage.sync.remove(["appBase", "apiBase"]).catch(() => undefined);
  els.appBase.value = DEFAULT_APP_BASE;
  els.apiBase.value = DEFAULT_API_BASE;
  setStatus("已恢复本机默认地址：" + DEFAULT_APP_BASE + " ｜ " + DEFAULT_API_BASE, "ok");
}

async function onTest() {
  const apiBase = normalizeBase(els.apiBase.value, DEFAULT_API_BASE);
  const problem = baseProblem(apiBase);
  if (problem) {
    setStatus(problem, "error");
    return;
  }

  const granted = await chrome.permissions
    .contains({ origins: [originPattern(apiBase)] })
    .catch(() => false);
  if (!granted) {
    setStatus("还没拿到 " + apiBase + " 的访问权限：先点「保存」，浏览器会弹一次授权。", "error");
    return;
  }

  setStatus("正在连 " + apiBase + " …", "");
  let response;
  try {
    response = await fetch(apiBase + HEALTH_PATH, { method: "GET", cache: "no-store" });
  } catch {
    setStatus("连不上 " + apiBase + "。确认服务端在跑（npm run dev），以及地址与端口是否写对。", "error");
    return;
  }

  if (response.ok) {
    const payload = await response.json().catch(() => null);
    const version = payload && typeof payload.version === "string" ? "，版本 " + payload.version : "";
    setStatus("接口连通（HTTP " + response.status + version + "）。", "ok");
    return;
  }
  if (response.status === 404) {
    setStatus(
      "有响应，但站上没有 " + HEALTH_PATH + "（HTTP 404）。本机开发环境默认如此，右键核验照常可用；只有公网演示站才挂了这个探针。",
      "error",
    );
    return;
  }
  setStatus(
    "服务端返回 HTTP " + response.status + "。确认这个地址真的是图证服务端，而不是别的程序占着端口。",
    "error",
  );
}

async function boot() {
  const stored = await readStored().catch(() => ({
    appBase: DEFAULT_APP_BASE,
    apiBase: DEFAULT_API_BASE,
  }));
  els.appBase.value = stored.appBase;
  els.apiBase.value = stored.apiBase;

  const saved = await chrome.storage.local.get({ apiBase: "", appBase: "" }).catch(() => null);
  if (saved && (saved.apiBase || saved.appBase)) {
    setStatus("当前使用已保存的地址。", "");
  } else {
    setStatus("尚未保存过，当前按本机默认地址工作。", "");
  }
}

els.save.addEventListener("click", () => {
  void onSave();
});
els.reset.addEventListener("click", () => {
  void onReset();
});
els.test.addEventListener("click", () => {
  void onTest();
});

void boot();