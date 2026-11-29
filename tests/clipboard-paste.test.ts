import { describe, expect, it, vi } from "vitest";

import {
  attachPasteListener,
  createPasteHandler,
  PASTE_MAX_BYTES,
  PASTE_NOTICE_TEXT,
  PASTE_TOO_LARGE_NOTICE_TEXT,
} from "../web/clipboard-paste.js";

import type { PasteEventLike } from "../web/clipboard-paste.js";

function makeFile(name: string, type: string, size: number): File {
  const file = new File([new Uint8Array(1)], name, { type });
  // File 的 size 只读，这里按需伪造一个同形状对象即可，处理器只读 name/size/type。
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function makePasteEvent(clipboardData: unknown, target: unknown = null): PasteEventLike & {
  preventDefault: ReturnType<typeof vi.fn>;
  defaultPrevented: boolean;
} {
  const preventDefault = vi.fn(() => {
    event.defaultPrevented = true;
  });
  const event = {
    clipboardData,
    target,
    preventDefault,
    defaultPrevented: false,
  } as unknown as PasteEventLike & { preventDefault: ReturnType<typeof vi.fn>; defaultPrevented: boolean };
  return event;
}

describe("createPasteHandler", () => {
  it("纯文本不拦截、不回调", () => {
    const onImage = vi.fn();
    const onRejected = vi.fn();
    const handler = createPasteHandler({ onImage, onRejected });
    const event = makePasteEvent({ files: [], items: [], types: ["text/plain"], getData: () => "一段文字" });

    const handled = handler(event);

    expect(handled).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(onImage).not.toHaveBeenCalled();
    expect(onRejected).not.toHaveBeenCalled();
  });

  it("剪贴板里是 PNG 图片时拦截并回调预览", () => {
    const onImage = vi.fn();
    const handler = createPasteHandler({ onImage, createPreview: () => "blob:preview" });
    const file = makeFile("shot.png", "image/png", 2048);
    const event = makePasteEvent({ files: [file], items: [], types: ["Files"] });

    const handled = handler(event);

    expect(handled).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(onImage).toHaveBeenCalledTimes(1);
    expect(onImage.mock.calls[0][0]).toEqual({ file, previewUrl: "blob:preview" });
    expect(PASTE_NOTICE_TEXT).toBe("已从剪贴板粘贴图片");
  });

  it("超过 5MB 的图片按 too-large 拒绝，仍然拦住浏览器默认行为", () => {
    const onImage = vi.fn();
    const onRejected = vi.fn();
    const handler = createPasteHandler({ onImage, onRejected });
    const file = makeFile("huge.png", "image/png", PASTE_MAX_BYTES + 1);
    const event = makePasteEvent({ files: [file], items: [], types: ["Files"] });

    const handled = handler(event);

    expect(handled).toBe(true);
    expect(onImage).not.toHaveBeenCalled();
    expect(onRejected).toHaveBeenCalledTimes(1);
    expect(onRejected.mock.calls[0][0]).toBe("too-large");
    expect(onRejected.mock.calls[0][1]).toBe(PASTE_TOO_LARGE_NOTICE_TEXT);
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it("不支持的图片格式按 not-image 拒绝", () => {
    const onRejected = vi.fn();
    const handler = createPasteHandler({ onRejected });
    const file = makeFile("scan.tiff", "image/tiff", 1024);
    const event = makePasteEvent({ files: [file], items: [], types: ["Files"] });

    expect(handler(event)).toBe(true);
    expect(onRejected.mock.calls[0][0]).toBe("not-image");
  });

  it("files 为空但 items 里带图片项时也能取到", () => {
    const onImage = vi.fn();
    const handler = createPasteHandler({ onImage, createPreview: () => "" });
    const file = makeFile("paste.png", "image/png", 512);
    const getAsFile = vi.fn(() => file);
    const event = makePasteEvent({
      files: [],
      items: [{ kind: "file", type: "image/png", getAsFile }],
      types: ["Files"],
    });

    expect(handler(event)).toBe(true);
    expect(getAsFile).toHaveBeenCalled();
    expect(onImage.mock.calls[0][0].file).toBe(file);
  });

  it("没有 clipboardData 时安全返回 false", () => {
    const handler = createPasteHandler({ onImage: vi.fn() });

    expect(handler(makePasteEvent(null))).toBe(false);
  });

  it("预览生成抛错时仍然返回图片，只是预览地址为空", () => {
    const onImage = vi.fn();
    const handler = createPasteHandler({
      onImage,
      createPreview: () => {
        throw new Error("blob 不可用");
      },
    });
    const file = makeFile("shot.png", "image/png", 1024);

    expect(handler(makePasteEvent({ files: [file], items: [], types: ["Files"] }))).toBe(true);
    expect(onImage.mock.calls[0][0].previewUrl).toBe("");
  });
});

describe("attachPasteListener", () => {
  it("挂载后可卸载，卸载会把监听移除干净", () => {
    const target = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    const handler = createPasteHandler({ onImage: vi.fn() });

    const dispose = attachPasteListener(target, handler);

    expect(target.addEventListener).toHaveBeenCalledTimes(1);
    expect(target.addEventListener.mock.calls[0][0]).toBe("paste");

    dispose();

    expect(target.removeEventListener).toHaveBeenCalledTimes(1);
    expect(target.removeEventListener.mock.calls[0][0]).toBe("paste");

    // 重复 dispose 不应该再动监听，避免与其他监听器互相踩。
    dispose();
    expect(target.removeEventListener).toHaveBeenCalledTimes(1);
  });
});
