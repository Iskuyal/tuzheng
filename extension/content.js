"use strict";

/**
 * 图证 · 右键核验（content script）
 *
 * 两件事：
 * 1. 回答 background 的询问：右键点在哪张图上、页面内能不能替它把图片取回来。
 * 2. 在页面右下角画一张 shadow DOM 卡片，渲染 loading / 结果 / 失败三种状态。
 *
 * 样式内联在 shadow root 里，所以不建 panel.css：宿主页面的选择器进不来，
 * 我们的 .card 也污染不到宿主页面。宿主只有一个空 div，靠 :host 兜住继承样式。
 */

const HOST_ID = "tuzheng-verify-host";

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

// <tuzheng-contract:status-labels>
// 与 shared/audit.ts 的 AuditStatus 三值一一对应；文案与 web/audit-record-rows.ts
// 的 auditStatusLabel 逐字一致，tests/extension-contract.test.ts 会比对两边。
const STATUS_LABELS = Object.freeze({
  consistent: "图内一致",
  contradictory: "图内矛盾",
  "needs-confirmation": "需要确认",
});
// </tuzheng-contract:status-labels>

// <tuzheng-contract:content-limits>
const MAX_IN_PAGE_BYTES = 5 * 1024 * 1024;
const DEFAULT_APP_BASE = "http://127.0.0.1:5173";
// </tuzheng-contract:content-limits>

const CARD_STYLE = `
:host { all: initial; }
.card {
  box-sizing: border-box;
  width: min(360px, calc(100vw - 32px));
  max-height: min(72vh, 560px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid #c1c4ce;
  border-radius: 6px;
  background: #f7f1e6;
  color: #2b3551;
  font: 14px/1.65 "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif;
  box-shadow: 0 12px 32px rgba(43, 53, 81, 0.24);
}
.card__head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: #2b3551; color: #f7f1e6; }
.card__title { font: 500 14px/1.4 "Noto Serif SC", SimSun, serif; }
.card__tag { padding: 2px 7px; border: 1px solid #73809b; border-radius: 3px; font-size: 11px; color: #cdd2e2; }
.card__close { margin-left: auto; width: 28px; height: 28px; border: 0; border-radius: 4px; background: transparent; color: #f7f1e6; font-size: 18px; line-height: 1; cursor: pointer; }
.card__close:hover { background: #3b496c; }
.card__body { padding: 12px; overflow: auto; }
.card__foot { display: flex; flex-wrap: wrap; gap: 8px; padding: 0 12px 12px; }
.card__status { display: inline-flex; padding: 3px 10px; border-radius: 3px; font-size: 12px; font-weight: 500; background: #ecdfbf; color: #79551f; }
.card__status--consistent { background: #dfe2eb; color: #2b3551; }
.card__status--contradictory { background: #f2dfd1; color: #a33e2e; }
.card__note { margin: 9px 0 0; font-size: 13px; color: #596174; }
.card__hint { margin: 9px 0 0; font-size: 12px; line-height: 1.7; color: #596174; }
.card__error { margin: 9px 0 0; font-size: 14px; color: #a33e2e; }
.card__code { margin: 7px 0 0; font-size: 11px; color: #7c8194; word-break: break-all; }
.card__claims { margin: 10px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 10px; }
.card__claim { padding: 9px 10px; border-left: 3px solid #c1c4ce; background: #fffdf8; }
.card__claim-title { margin: 0; font-size: 13px; font-weight: 500; }
.card__claim-values { margin: 5px 0 0; font-size: 12px; color: #343c4e; }
.card__evidence { margin: 5px 0 0; font-size: 12px; color: #596174; }
.card__warn { margin: 5px 0 0; font-size: 12px; color: #79551f; }
.card__row { display: flex; gap: 10px; align-items: flex-start; }
.card__thumb { width: 52px; height: 52px; object-fit: cover; border: 1px solid #c1c4ce; border-radius: 3px; background: #e3dac9; flex: none; }
.card__button { min-height: 36px; padding: 7px 14px; border: 1px solid #2b3551; border-radius: 4px; background: #2b3551; color: #fffefa; font: 500 13px/1.4 "Noto Sans SC", "Microsoft YaHei", sans-serif; cursor: pointer; }
.card__button:hover { background: #3b496c; }
.card__button--quiet { background: #f7f1e6; color: #2b3551; border-color: #7c8194; }
.card__button--quiet:hover { background: #dfe2eb; }
.card button:focus-visible { outline: 3px solid #a33e2e; outline-offset: 2px; }
.card__live { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

let host = null;
let shadow = null;
let card = null;
let lastImageSrc = "";

/* ---------------------------------------------------------------- 右键跟踪 */

document.addEventListener(
  "contextmenu",
  (event) => {
    const node = findImageNode(event);
    lastImageSrc = node ? node.currentSrc || node.src || "" : "";
  },
  true,
);

function findImageNode(event) {
  const path = typeof event.composedPath === "function" ? event.composedPath() : [event.target];
  for (const node of path) {
    if (node instanceof HTMLImageElement && (node.currentSrc || node.src)) return node;
  }
  return null;
}

/* ---------------------------------------------------------------- 消息 */

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const type = message ? message.type : "";
  if (type === MESSAGES.ping) {
    sendResponse({ ok: true });
    return false;
  }
  if (type === MESSAGES.grabImage) {
    sendResponse({ srcUrl: lastImageSrc });
    return false;
  }
  if (type === MESSAGES.fetchInPage) {
    fetchInPage(message.srcUrl).then(
      (reply) => sendResponse(reply),
      () => sendResponse({ ok: false, blocked: false }),
    );
    return true;
  }
  if (type === MESSAGES.showLoading) {
    renderLoading(message.srcUrl);
    sendResponse({ ok: true });
    return false;
  }
  if (type === MESSAGES.showResult) {
    renderResult(message.payload, message.appBase);
    sendResponse({ ok: true });
    return false;
  }
  if (type === MESSAGES.showError) {
    renderError(message);
    sendResponse({ ok: true });
    return false;
  }
  return false;
});

/**
 * 页面内取图：图片与网页同源时，页面自己的 fetch 不受扩展 host 权限限制。
 * 被 CORS 拒绝会抛 TypeError，标记 blocked=true，让卡片说「该图来自受限站点」。
 */
async function fetchInPage(srcUrl) {
  if (typeof srcUrl !== "string" || !srcUrl) return { ok: false, blocked: false };
  let response;
  try {
    response = await fetch(srcUrl, { credentials: "include" });
  } catch {
    return { ok: false, blocked: true };
  }
  if (!response.ok) return { ok: false, blocked: false };
  const blob = await response.blob();
  if (blob.size > MAX_IN_PAGE_BYTES) return { ok: true, dataUrl: "", size: blob.size };
  return { ok: true, dataUrl: await blobToDataUrl(blob), size: blob.size };
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/* ---------------------------------------------------------------- 卡片骨架 */

function ensureRoot() {
  if (shadow) return shadow;
  host = document.createElement("div");
  host.id = HOST_ID;
  host.setAttribute("data-tuzheng", "verify");
  host.style.cssText = "all: initial; position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;";
  shadow = host.attachShadow({ mode: "closed" });

  const style = document.createElement("style");
  style.textContent = CARD_STYLE;

  card = el("section", "card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "false");
  card.setAttribute("aria-label", "图证核验结果");

  shadow.append(style, card);
  document.documentElement.append(host);
  return shadow;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(className, label, onClick) {
  const node = el("button", className, label);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

function closeCard() {
  if (!host) return;
  host.remove();
  host = null;
  shadow = null;
  card = null;
}

document.addEventListener(
  "keydown",
  (event) => {
    if (event.key !== "Escape" || !host) return;
    closeCard();
  },
  true,
);

/** 三种状态共用同一个骨架；返回可填充的三块区域。 */
function renderShell() {
  ensureRoot();
  card.replaceChildren();

  const head = el("div", "card__head");
  const title = el("span", "card__title", "图证 · 图内检查");
  const tag = el("span", "card__tag", "原型");
  const close = button("card__close", "\u00d7", closeCard);
  close.setAttribute("aria-label", "关闭图证卡片");
  head.append(title, tag, close);

  const body = el("div", "card__body");
  const foot = el("div", "card__foot");
  const live = el("p", "card__live");
  live.setAttribute("role", "status");
  live.setAttribute("aria-live", "polite");

  card.append(head, body, foot, live);
  return { body: body, foot: foot, live: live };
}

/* ---------------------------------------------------------------- 三种状态 */

function renderLoading(srcUrl) {
  const shell = renderShell();
  card.dataset.state = "loading";

  const row = el("div", "card__row");
  const thumb = el("img", "card__thumb");
  thumb.alt = "";
  if (isPreviewable(srcUrl)) thumb.src = srcUrl;
  row.append(thumb, el("p", "card__note", "正在请图证服务端读取这张图…"));
  shell.body.append(row);

  shell.foot.append(button("card__button card__button--quiet", "关闭", closeCard));
  shell.live.textContent = "正在读取图片，请稍候。";
}

function renderResult(payload, appBase) {
  const shell = renderShell();
  card.dataset.state = "result";

  const status = resolveStatus(payload);
  shell.body.append(el("span", "card__status card__status--" + status.key, status.label));

  const claims = payload && payload.observation && Array.isArray(payload.observation.claims)
    ? payload.observation.claims
    : [];
  if (claims.length === 0) {
    shell.body.append(el("p", "card__note", "模型没有读回任何增长主张。请在图证工作台里打开这张图手动确认。"));
  } else {
    shell.body.append(el("p", "card__note", "读到 " + claims.length + " 条增长主张；读数还没确认，结论尚未生成。"));
    const list = el("ol", "card__claims");
    claims.forEach((claim, index) => list.append(renderClaim(claim, index)));
    shell.body.append(list);
  }

  shell.body.append(el("p", "card__hint", "读数由模型读出。结论要在工作台里点「确认并计算」才算数。"));

  shell.foot.append(
    button("card__button", "在图证工作台打开", () => openApp(appBase, "/audit")),
    button("card__button card__button--quiet", "关闭", closeCard),
  );
  shell.live.textContent = "图证核验完成：" + status.label + "，读到 " + claims.length + " 条主张。";
}

function renderError(info) {
  const shell = renderShell();
  card.dataset.state = "error";

  shell.body.append(el("span", "card__status card__status--contradictory", "未能完成核验"));
  shell.body.append(el("p", "card__error", info.text || "核验失败，请稍后重试。"));

  const codeLine = "错误码：" + (info.code || "UNKNOWN") + (info.httpStatus ? " / HTTP " + info.httpStatus : "");
  shell.body.append(el("p", "card__code", codeLine));

  if (info.showSettingsLink) {
    shell.foot.append(button("card__button", "打开图证设置页", () => openApp(info.appBase, "/settings")));
  }
  shell.foot.append(
    button("card__button card__button--quiet", "在图证工作台打开", () => openApp(info.appBase, "/audit")),
    button("card__button card__button--quiet", "关闭", closeCard),
  );
  shell.live.textContent = "图证核验失败：" + (info.text || "未知原因");
}

function renderClaim(claim, index) {
  const item = el("li", "card__claim");
  item.append(el("p", "card__claim-title", "主张 " + (index + 1) + claimTitleSuffix(claim)));
  item.append(
    el(
      "p",
      "card__claim-values",
      "较早 " + formatPoint(claim ? claim.older : null) + " → 较新 " + formatPoint(claim ? claim.newer : null),
    ),
  );

  const olderEvidence = readEvidence(claim ? claim.older : null);
  const newerEvidence = readEvidence(claim ? claim.newer : null);
  if (olderEvidence) item.append(el("p", "card__evidence", "较早的图内文字：「" + olderEvidence + "」"));
  if (newerEvidence) item.append(el("p", "card__evidence", "较新的图内文字：「" + newerEvidence + "」"));

  const unreadable = claim && Array.isArray(claim.unreadableItems) ? claim.unreadableItems : [];
  if (unreadable.length) item.append(el("p", "card__warn", "读不清：" + unreadable.join("、")));
  return item;
}

function claimTitleSuffix(claim) {
  const claimText = claim && typeof claim.claimText === "string" ? claim.claimText.trim() : "";
  if (claimText) return " · " + claimText;
  const metric = claim && typeof claim.metric === "string" && claim.metric.trim() ? claim.metric.trim() : "指标未读";
  const scope = claim && typeof claim.scope === "string" && claim.scope.trim() ? claim.scope.trim() : "范围未读";
  return " · " + metric + " / " + scope;
}

function formatPoint(point) {
  if (!point || typeof point !== "object") return "未读";
  const period = typeof point.period === "string" && point.period.trim() ? point.period.trim() : "时间未读";
  const value = typeof point.value === "number" ? String(point.value) : "数值未读";
  const unit = typeof point.unit === "string" && point.unit.trim() ? point.unit.trim() : "";
  return period + " " + value + unit;
}

function readEvidence(point) {
  return point && typeof point.evidenceText === "string" ? point.evidenceText.trim() : "";
}

/**
 * 结论只能来自服务端的 result.status。POST /api/audit/image 目前只返回 observation（读数），
 * 不返回结论，所以这里落到「需要确认」——这是真实状态，不是占位文案。
 */
function resolveStatus(payload) {
  const raw = payload && payload.result ? payload.result.status : null;
  if (typeof raw === "string" && Object.prototype.hasOwnProperty.call(STATUS_LABELS, raw)) {
    return { key: raw, label: STATUS_LABELS[raw] };
  }
  return { key: "needs-confirmation", label: STATUS_LABELS["needs-confirmation"] };
}

function isPreviewable(srcUrl) {
  return typeof srcUrl === "string" && srcUrl.length > 0 && srcUrl.length < 200000 && /^(https?:|data:|blob:)/i.test(srcUrl);
}

/** 打开图证自己的页面；background 会再校验一次，只放行 /audit 与 /settings。 */
function openApp(appBase, path) {
  const base = typeof appBase === "string" && appBase ? appBase.replace(/\/+$/, "") : DEFAULT_APP_BASE;
  void chrome.runtime.sendMessage({ type: MESSAGES.openTab, url: base + path });
}
