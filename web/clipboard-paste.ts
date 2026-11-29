/**
 * 全局 `Ctrl+V` 贴图。
 *
 * 刻意不引用 DOM 全局类型：本仓库的 server tsconfig 不含 DOM 库，而 tests 会直接导入这个模块
 * （与 `web/source-share-image.ts` 同样的做法）。这里只用最小结构化类型描述真正用到的那几个字段，
 * 浏览器里的真实 `ClipboardEvent` / `Document` 天然满足它们。
 */

/** 可直接贴图的三类图片；其余剪贴板内容一律放行，不拦截文本粘贴。 */
export const PASTE_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const PASTE_MAX_BYTES = 5 * 1024 * 1024;

/** 剪贴板条目里真正用到的三件事。 */
export interface PasteItemLike {
  kind: string;
  type: string;
  getAsFile(): File | null;
}

/** `paste` 事件里真正用到的两件事。 */
export interface PasteEventLike {
  clipboardData?: { items?: ArrayLike<PasteItemLike> | null } | null;
  preventDefault?: () => void;
}

/** 挂监听的目标（浏览器里是 `Document`）。 */
export interface PasteTargetLike {
  addEventListener(type: string, listener: (event: Event) => void, capture?: boolean): void;
  removeEventListener(type: string, listener: (event: Event) => void, capture?: boolean): void;
}

export interface PasteImageResult {
  ok: true;
  file: File;
}

export interface PasteImageRejection {
  ok: false;
  /** 剪贴板里没有图片：这不是错误，调用方应静默放行。 */
  reason: "no-image" | "unsupported-type" | "too-large";
  message: string;
}

/**
 * 从一次 `paste` 事件里取出图片。只有剪贴板真的带图片时才返回文件，
 * 纯文本粘贴一律走 `no-image`——在输入框里粘贴文字绝不能被拦截。
 */
export function extractPastedImage(event: PasteEventLike): PasteImageResult | PasteImageRejection {
  const items = Array.from(event.clipboardData?.items ?? []);
  const imageItem = items.find((item) => item.kind === "file" && item.type.startsWith("image/"));
  if (!imageItem) return { ok: false, reason: "no-image", message: "" };
  if (!PASTE_IMAGE_TYPES.includes(imageItem.type as (typeof PASTE_IMAGE_TYPES)[number])) {
    return { ok: false, reason: "unsupported-type", message: "剪贴板里的图片格式不支持，请使用 PNG、JPG 或 WebP。" };
  }
  const file = imageItem.getAsFile();
  if (!file) return { ok: false, reason: "no-image", message: "" };
  if (file.size > PASTE_MAX_BYTES) {
    return { ok: false, reason: "too-large", message: "剪贴板图片超过 5 MB，请压缩后再粘贴。" };
  }
  return { ok: true, file };
}

/**
 * 挂上全局 `Ctrl+V` 贴图：返回卸载函数。
 * 监听挂在捕获阶段且只在真的取到图片时才 `preventDefault`，
 * 因此输入框里的普通文本粘贴保持浏览器默认行为。
 */
export function installClipboardPaste(
  target: PasteTargetLike,
  onImage: (file: File) => void,
  onReject: (message: string) => void = () => {},
): () => void {
  const handler = (event: Event): void => {
    const paste = event as unknown as PasteEventLike;
    if (!paste.clipboardData) return;
    const outcome = extractPastedImage(paste);
    if (outcome.ok) {
      paste.preventDefault?.();
      onImage(outcome.file);
      return;
    }
    if (outcome.reason === "no-image") return;
    paste.preventDefault?.();
    onReject(outcome.message);
  };
  target.addEventListener("paste", handler, true);
  return () => target.removeEventListener("paste", handler, true);
}
