"use strict";

/**
 * 图证 · 右键核验（MV3 service worker）
 *
 * 职责只有三件：
 * 1. onInstalled / onStartup 时注册右键菜单「用图证核验这张图」（contexts: ["image"]）。
 * 2. 点击后把图片取成字节，POST 到本地服务端 POST /api/audit/image，表单字段名必须是 image。
 * 3. 把结果或失败交给 content.js 的卡片渲染。
 *
 * 意图边界（有意为之，别当成漏做）：
 * - manifest 只申请 127.0.0.1 两个端口的 host 权限，不申请 <all_urls>。跨站图片在 service
 *   worker 里 fetch 会被 CORS 拒掉，此时回退到页面内 fetch；仍然不行就明确告诉用户
 *   「该图来自受限站点，可先另存再上传」，不静默失败。
 * - 卡片里的结论永远不自己算。/api/audit/image 只返回读数不返回结论，结论必须在
 *   /audit 里由用户点「确认并计算」生成；扩展只负责把读数摆到眼前。
 */

const MENU_ID = "tuzheng-verify";
const AUDIT_IMAGE_PATH = "/api/audit/image";
const WORKBENCH_PATH = "/audit";
const SETTINGS_PATH = "/settings";

// <tuzheng-contract:messages>
const MESSAGES = Object.freeze({
  grabImage: "tuzheng:grab-image",
  fetchInPage: "tuzheng:fetch-in-page",
  showLoading: "tuzheng:show-loading",
  showResult: "tuzheng:show-result",
  showError: "tuzheng:show-error",
  openTab: "tuzheng:open-tab",
  ping: "tuzheng:ping",
});
// </tuzheng-contract:messages>

// <tuzheng-contract:limits>
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const DEFAULT_API_BASE = "http://127.0.0.1:3001";
const DEFAULT_APP_BASE = "http://127.0.0.1:5173";
// </tuzheng-contract:limits>

// <tuzheng-contract:server-errors>
// 与 server/app.ts 的 POST /api/audit/image 分支逐条对应：每个 code 绑定一个 HTTP 状态码。
const SERVER_ERRORS = Object.freeze({
  IMAGE_REQUIRED: {
    status: 400,
    text: "没有取到图片内容（400）。请把右键点在图片上，或先另存再在图证工作台手动上传。",
  },
  UNSUPPORTED_IMAGE: {
    status: 415,
    text: "这张图不是 PNG、JPG 或 WebP（415）。请另存成受支持的格式再试。",
  },
  MODEL_NOT_CONFIGURED: {
    status: 503,
    text: "服务端未配置模型密钥：请先在设置页填写，或改用内置样例。",
  },
  VISION_TIMEOUT: {
    status: 504,
    text: "服务端读图超时（504）。换一张更小或更清晰的图片再试。",
  },
  INVALID_MODEL_OUTPUT: {
    status: 502,
    text: "模型返回的内容无法安全使用（502）。请重试，或改在图证工作台里手动校对读数。",
  },
  VISION_REQUEST_FAILED: {
    status: 502,
    text: "服务端暂时无法读图（502）。请稍后重试。",
  },
});
// </tuzheng-contract:server-errors>

// <tuzheng-contract:client-errors>
// 扩展自己就能判定的失败：取图失败、太大、断网、响应不可解析。
const CLIENT_ERRORS = Object.freeze({
  IMAGE_TOO_LARGE: "图片超过 5 MB。请先压缩，或另存后在图证工作台手动上传。",
  IMAGE_NOT_FOUND: "没找到要核验的图片。请把右键点在图片上再试。",
  IMAGE_FETCH_BLOCKED: "该图来自受限站点，可先另存再上传。",
  IMAGE_FETCH_FAILED: "取不到这张图的内容（可能已失效或需要登录）。可先另存再上传。",
  NETWORK_FAILED: "连不上图证服务端。请确认本地服务在跑（npm run dev）。",
  BAD_RESPONSE: "服务端返回了无法解析的内容。请在图证工作台里手动上传这张图。",
  UNKNOWN: "核验失败，请稍后重试。",
});
// </tuzheng-contract:client-errors>

// <tuzheng-contract:status-fallback>
// 服务端给了没见过的错误码时，至少按 HTTP 状态码说人话。
const STATUS_TEXT = Object.freeze({
  400: "服务端认为这次请求不完整（400）。请改在图证工作台里手动上传。",
  415: "服务端不支持这张图的格式（415）。请另存成 PNG、JPG 或 WebP 再试。",
  502: "服务端读图失败（502）。请稍后重试。",
  503: "服务端还没配置模型密钥（503）。请先在设置页填写。",
  504: "服务端读图超时（504）。换一张更小或更清晰的图片再试。",
});
// </tuzheng-contract:status-fallback>

/** 带错误码的失败，供 describeError 统一翻译成中文。 */
class VerificationError extends Error {
  constructor(code) {
    super(code);
    this.name = "VerificationError";
    this.code = code;
    this.httpStatus = 0;
  }
}

/* ---------------------------------------------------------------- 右键菜单 */

function createMenu() {
  chrome.contextMenus.create(
    {
      id: MENU_ID,
      title: "用图证核验这张图",
      contexts: ["image"],
    },
    () => {
      // 菜单已存在时会报 duplicate id；重装或重载扩展时属于正常现象，不打扰用户。
      void chrome.runtime.lastError;
    },
  );
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => createMenu());
});

chrome.runtime.onStartup.addListener(() => {
  chrome.contextMenus.removeAll(() => createMenu());
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab || typeof tab.id !== "number") return;
  void verifyImageInTab(tab.id, typeof info.srcUrl === "string" ? info.srcUrl : "");
});

/* ---------------------------------------------------------------- 主流程 */

async function verifyImageInTab(tabId, menuSrcUrl) {
  const ready = await pingTab(tabId);
  if (!ready) {
    const injected = await injectContentScript(tabId);
    // chrome:// 、扩展商店等受限页面注入不了，也就没有地方画卡片，直接放弃而不是空转。
    if (!injected) return;
  }

  let srcUrl = menuSrcUrl;
  if (!srcUrl) {
    const reply = await sendToTab(tabId, { type: MESSAGES.grabImage });
    srcUrl = reply && typeof reply.srcUrl === "string" ? reply.srcUrl : "";
  }
  if (!srcUrl) {
    await sendError(tabId, new VerificationError("IMAGE_NOT_FOUND"));
    return;
  }

  await sendToTab(tabId, { type: MESSAGES.showLoading, srcUrl });

  try {
    if (srcUrl.indexOf("data:") === 0 && srcUrl.length > MAX_IMAGE_BYTES * 2) {
      throw new VerificationError("IMAGE_TOO_LARGE");
    }
    const image = await loadImage(tabId, srcUrl);
    if (image.bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new VerificationError("IMAGE_TOO_LARGE");
    }
    const settings = await readSettings();
    const payload = await requestAudit(settings.apiBase, image);
    await sendToTab(tabId, {
      type: MESSAGES.showResult,
      payload: payload,
      appBase: settings.appBase,
    });
  } catch (error) {
    await sendError(tabId, error);
  }
}

async function sendError(tabId, error) {
  const settings = await readSettings().catch(() => ({
    apiBase: DEFAULT_API_BASE,
    appBase: DEFAULT_APP_BASE,
  }));
  const described = describeError(error, settings.appBase);
  await sendToTab(tabId, {
    type: MESSAGES.showError,
    code: described.code,
    httpStatus: described.httpStatus,
    text: described.text,
    appBase: described.appBase,
    showSettingsLink: described.showSettingsLink,
  });
}

/** 把任意失败翻译成卡片要显示的四件事：错误码、HTTP 状态、中文文案、是否给设置页入口。 */
function describeError(error, appBase) {
  const code = error instanceof VerificationError ? error.code : "UNKNOWN";
  const httpStatus = error && typeof error.httpStatus === "number" ? error.httpStatus : 0;
  const known = SERVER_ERRORS[code];
  const fallback = CLIENT_ERRORS[code] || STATUS_TEXT[httpStatus] || CLIENT_ERRORS.UNKNOWN;
  return {
    code: code,
    httpStatus: httpStatus,
    text: known ? known.text : fallback,
    appBase: appBase,
    showSettingsLink: code === "MODEL_NOT_CONFIGURED",
  };
}

/* ---------------------------------------------------------------- 取图 */

/**
 * 把一张网页图片取成字节。
 * 优先 service worker 直接 fetch（同源或后端允许 CORS 时最快）；
 * data: 就地解码；blob: 与跨站图片交给页面内 fetch 兜底。
 */
async function loadImage(tabId, srcUrl) {
  if (srcUrl.indexOf("data:") === 0) {
    return decodeDataUrl(srcUrl);
  }

  if (srcUrl.indexOf("blob:") !== 0) {
    try {
      const response = await fetch(srcUrl, { credentials: "omit", cache: "force-cache" });
      if (response.ok) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        return { bytes: bytes, mimeType: sniffMime(bytes) || "application/octet-stream" };
      }
    } catch {
      // 预期内：没有该站点的 host 权限，fetch 被 CORS 拒绝，落到页面内兜底。
    }
  }

  const reply = await sendToTab(tabId, { type: MESSAGES.fetchInPage, srcUrl: srcUrl });
  if (reply && reply.ok === true) {
    if (typeof reply.size === "number" && reply.size > MAX_IMAGE_BYTES) {
      throw new VerificationError("IMAGE_TOO_LARGE");
    }
    if (typeof reply.dataUrl === "string" && reply.dataUrl) {
      return decodeDataUrl(reply.dataUrl);
    }
  }
  throw new VerificationError(reply && reply.blocked ? "IMAGE_FETCH_BLOCKED" : "IMAGE_FETCH_FAILED");
}

function decodeDataUrl(dataUrl) {
  const match = /^data:([^;,]*)(;base64)?,/i.exec(dataUrl);
  if (!match) throw new VerificationError("IMAGE_FETCH_FAILED");
  const declared = match[1] || "application/octet-stream";
  const payload = dataUrl.slice(match[0].length);
  const bytes = match[2] ? base64ToBytes(payload) : new TextEncoder().encode(decodeURIComponent(payload));
  const sniffed = sniffMime(bytes);
  const mimeType = sniffed || (declared.indexOf("image/") === 0 ? declared : "application/octet-stream");
  return { bytes: bytes, mimeType: mimeType };
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** 只认服务端也认的三种格式：PNG / JPEG / WebP。认不出就交给服务端回 415。 */
function sniffMime(bytes) {
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length >= 12 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return "image/webp";
  }
  return "";
}

function fileNameFor(mimeType) {
  if (mimeType === "image/png") return "tuzheng-image.png";
  if (mimeType === "image/jpeg") return "tuzheng-image.jpg";
  if (mimeType === "image/webp") return "tuzheng-image.webp";
  return "tuzheng-image.bin";
}

/* -------------------------------------------------------------- 请求服务端 */

async function requestAudit(apiBase, image) {
  const form = new FormData();
  // 字段名必须与 server/app.ts 的 upload.single("image") 逐字一致，否则服务端回 400 IMAGE_REQUIRED。
  form.append("image", new Blob([image.bytes], { type: image.mimeType }), fileNameFor(image.mimeType));

  let response;
  try {
    response = await fetch(apiBase + AUDIT_IMAGE_PATH, { method: "POST", body: form });
  } catch {
    throw new VerificationError("NETWORK_FAILED");
  }

  if (!response.ok) {
    throw serverError(await readErrorBody(response), response.status);
  }

  const payload = await response.json().catch(() => null);
  if (!payload || typeof payload !== "object" || !payload.observation) {
    throw new VerificationError("BAD_RESPONSE");
  }
  return payload;
}

function serverError(body, status) {
  const code = body && typeof body.code === "string" && body.code ? body.code : "HTTP_" + status;
  const error = new VerificationError(code);
  error.httpStatus = status;
  return error;
}

async function readErrorBody(response) {
  const payload = await response.json().catch(() => null);
  return payload && payload.error && typeof payload.error === "object" ? payload.error : null;
}

/* ------------------------------------------------------------- 设置与消息 */

async function readSettings() {
  const stored = await chrome.storage.sync.get({
    apiBase: DEFAULT_API_BASE,
    appBase: DEFAULT_APP_BASE,
  });
  return {
    apiBase: normalizeBase(stored && stored.apiBase, DEFAULT_API_BASE),
    appBase: normalizeBase(stored && stored.appBase, DEFAULT_APP_BASE),
  };
}

/** 允许在 chrome.storage 里改端口，但不接受空串或带尾斜杠的地址。 */
function normalizeBase(raw, fallback) {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed || fallback;
}

async function pingTab(tabId) {
  const reply = await sendToTab(tabId, { type: MESSAGES.ping });
  return Boolean(reply && reply.ok === true);
}

/** 装扩展时页面早就开着的情形：菜单点击拿到的 activeTab 授权允许临时补注入一次。 */
async function injectContentScript(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tabId }, files: ["content.js"] });
    return true;
  } catch {
    return false;
  }
}

async function sendToTab(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    // 标签页已关闭、或页面被跳走：卡片本来就无处可画，静默即可。
    return null;
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== MESSAGES.openTab) return false;
  const target = typeof message.url === "string" ? message.url : "";
  void openAppTab(target).then((ok) => sendResponse({ ok: ok }));
  return true;
});

/** 只放行应用自己的两个路径；content script 跑在第三方页面里，别把任意 URL 变成可控跳转。 */
async function openAppTab(url) {
  const settings = await readSettings();
  const appBase = settings.appBase;
  const path = url.indexOf(appBase) === 0 ? url.slice(appBase.length) : "";
  if (path !== WORKBENCH_PATH && path !== SETTINGS_PATH) return false;
  try {
    await chrome.tabs.create({ url: appBase + path, active: true });
    return true;
  } catch {
    return false;
  }
}
