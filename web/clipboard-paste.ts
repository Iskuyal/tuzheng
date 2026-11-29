/**
 * 剪贴板贴图：让「截图后直接 Ctrl+V」这条路走通。
 *
 * 两条不能碰的红线：
 * 1. 用户在没有图片的输入框里粘纯文字，绝不拦截——不 preventDefault、不回调。
 * 2. 任何异常都不许冒到页面上；判定不出来就当成「没有图片」放手。
 *
 * 这里不引 DOM 类型（tests/** 在无 DOM lib 的 tsconfig 下编译），
 * 只用最小结构类型描述要用到的那几个成员。
 */

/** 与服务端一致的单图上限：5 MB。 */
export const PASTE_MAX_BYTES = 5 * 1024 * 1024;

/** 只接受这三种位图；GIF/HEIC 之类明确拒绝并说清原因。 */
export const PASTE_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export type PasteImageType = (typeof PASTE_IMAGE_TYPES)[number];

export type PasteRejectReason = "not-image" | "too-large" | "no-image";

export interface PasteFileLike {
  name: string;
  size: number;
  type: string;
}

export interface PasteImage {
  file: PasteFileLike;
  /** 预览地址；环境不支持 object URL 时是空串，调用方自行降级。 */
  previewUrl: string;
}

export interface PasteClipboardItemLike {
  kind?: string;
  type?: string;
  getAsFile?: () => PasteFileLike | null;
}

export interface PasteClipboardDataLike {
  files?: ArrayLike<PasteFileLike> | null;
  items?: ArrayLike<PasteClipboardItemLike> | null;
  types?: readonly string[] | null;
  getData?: (format: string) => string;
}

export interface PasteEventLike {
  clipboardData?: PasteClipboardDataLike | null;
  target?: unknown;
  preventDefault?: () => void;
  defaultPrevented?: boolean;
}

export interface PasteHandlerOptions {
  onImage?: (image: PasteImage) => void;
  onRejected?: (reason: PasteRejectReason, message: string) => void;
  maxBytes?: number;
  /** 预览地址工厂，便于测试注入；默认用 URL.createObjectURL。 */
  createPreview?: (file: PasteFileLike) => string;
}

export type PasteHandler<EventLike extends PasteEventLike = PasteEventLike> = (event: EventLike) => boolean;

export interface PasteListenerTarget<EventLike> {
  addEventListener: (type: "paste", listener: (event: EventLike) => void) => void;
  removeEventListener: (type: "paste", listener: (event: EventLike) => void) => void;
}

export const PASTE_NOTICE_TEXT = "已从剪贴板粘贴图片";
export const PASTE_UNSUPPORTED_NOTICE_TEXT = "这张图片格式不支持，请用 PNG、JPEG 或 WebP。";
export const PASTE_TOO_LARGE_NOTICE_TEXT = "图片超过 5 MB，请压缩后再试。";

/** 拒绝提示直接复用页面常量，避免同一句话在模块里出现两个版本。 */
const REJECT_MESSAGES: Record<PasteRejectReason, string> = {
  "not-image": PASTE_UNSUPPORTED_NOTICE_TEXT,
  "too-large": PASTE_TOO_LARGE_NOTICE_TEXT,
  "no-image": "剪贴板里没有图片。",
};

function isRegisteredImageType(type: string): boolean {
  return (PASTE_IMAGE_TYPES as readonly string[]).includes(type.toLowerCase());
}

function isAnyImage(type: string): boolean {
  return type.toLowerCase().startsWith("image/");
}

function defaultCreatePreview(file: PasteFileLike): string {
  const scope = globalThis as unknown as {
    URL?: { createObjectURL?: (value: unknown) => string };
  };
  const factory = scope.URL?.createObjectURL;
  if (typeof factory !== "function" || !scope.URL) return "";
  try {
    return factory.call(scope.URL, file);
  } catch {
    return "";
  }
}

function collectImageFiles(data: PasteClipboardDataLike | null | undefined): PasteFileLike[] {
  if (!data) return [];
  const found: PasteFileLike[] = [];

  const files = data.files;
  if (files && typeof files.length === "number") {
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      if (file && typeof file.type === "string" && isAnyImage(file.type)) found.push(file);
    }
  }
  if (found.length > 0) return found;

  // 有些浏览器 files 为空，图片只在 items 里；这时按 file 项取。
  const items = data.items;
  if (items && typeof items.length === "number") {
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      if (!item || item.kind !== "file") continue;
      if (typeof item.type !== "string" || !isAnyImage(item.type)) continue;
      if (typeof item.getAsFile !== "function") continue;
      try {
        const file = item.getAsFile();
        if (file) found.push(file);
      } catch {
        // 取文件失败就当这一项不存在。
      }
    }
  }

  return found;
}

/**
 * 造一个 paste 处理器。返回 true 表示「这次粘贴被我们接管了」，
 * 返回 false 表示「跟图片无关，页面照常处理」。
 */
export function createPasteHandler<EventLike extends PasteEventLike = PasteEventLike>(
  options: PasteHandlerOptions = {},
): PasteHandler<EventLike> {
  const maxBytes = typeof options.maxBytes === "number" && options.maxBytes > 0 ? options.maxBytes : PASTE_MAX_BYTES;
  const createPreview = options.createPreview ?? defaultCreatePreview;

  return (event: EventLike): boolean => {
    try {
      const data = event?.clipboardData;
      if (!data) return false;

      const images = collectImageFiles(data);
      if (images.length === 0) return false;

      // 确有图片才接管这次粘贴，纯文本粘贴不会走到这里。
      try {
        event.preventDefault?.();
      } catch {
        // 合成事件可能没有实现 preventDefault，忽略即可。
      }

      const file = images[0];
      if (!isRegisteredImageType(file.type)) {
        options.onRejected?.("not-image", REJECT_MESSAGES["not-image"]);
        return true;
      }
      if (typeof file.size === "number" && file.size > maxBytes) {
        options.onRejected?.("too-large", REJECT_MESSAGES["too-large"]);
        return true;
      }

      let previewUrl = "";
      try {
        previewUrl = createPreview(file) || "";
      } catch {
        previewUrl = "";
      }

      options.onImage?.({ file, previewUrl });
      return true;
    } catch {
      // 任何意外都退回「不接管」，让浏览器自己处理这次粘贴。
      return false;
    }
  };
}

/** 挂到 document 上监听；返回值必须调用，否则监听会一直留着。 */
export function attachPasteListener<EventLike extends PasteEventLike = PasteEventLike>(
  target: PasteListenerTarget<EventLike>,
  handler: PasteHandler<EventLike>,
): () => void {
  const listener = (event: EventLike): void => {
    handler(event);
  };
  target.addEventListener("paste", listener);
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    target.removeEventListener("paste", listener);
  };
}
