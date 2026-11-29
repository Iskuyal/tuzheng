/**
 * 端侧 OCR（离线识别）的数据契约。
 *
 * 这里只描述"识别出什么"，不涉及任何具体引擎：引擎由 engine.ts 的适配器注入，
 * 默认不加载任何外部 CDN 或大模型文件。所有坐标都相对原图宽高归一化到 0..1，
 * 这样同一份识别结果可以直接叠加到任意缩放的画布上，不依赖图片的实际像素尺寸。
 */

/** 端侧识别的文字框：四边都按原图宽高归一化到 0..1。 */
export interface OcrBBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 一段被识别的文字，附带它在上图中的位置与可信度（0..1）。 */
export interface EdgeOcrToken {
  text: string;
  bbox: OcrBBox;
  confidence: number;
}

/** 一次端侧识别的完整结果。 */
export interface EdgeOcrResult {
  tokens: EdgeOcrToken[];
  engine: string;
  durationMs: number;
  width: number;
  height: number;
}

/**
 * 一条记录（主张／字段）与端侧识别的对照结论。
 * - matched：端侧在原图上读到了这个值，可信度足够，可以给出高亮框；
 * - conflict：端侧在邻近位置读到了另一个数，和当前记录不一致，需要人工核对原图；
 * - unanchored：端侧没有可信地读到这个值，退回文字摘录，不给框。
 */
export type AnchorMatchKind = "matched" | "conflict" | "unanchored";

/** 送入对照的输入：一条记录可以有多个候选写法（如 "0.8%"、"0.8"、整句摘录）。 */
export interface AnchorObservationInput {
  /** 主张／字段的稳定 id。 */
  id: string;
  /** 中文标签，例如「2026 年 8 月同比」「标题原文」。 */
  label: string;
  /** 待锚定的数值或文字，例如 ["0.8%", "0.8", "居民消费价格同比上涨 0.8%"]。 */
  values: string[];
}

/** 对照结论。bbox 只在真的有识别框时才给，绝不按数值推测位置。 */
export interface AnchorObservation {
  id: string;
  label: string;
  kind: AnchorMatchKind;
  matchedText: string | null;
  bbox: OcrBBox | null;
  confidence: number | null;
  /** conflict 时当前记录里的读数。 */
  cloudValue: string | null;
  /** conflict 时端侧读到的另一个读数。 */
  edgeValue: string | null;
  /** 中文说明：告诉普通读者这一条到底发生了什么、该不该自己看一眼原图。 */
  note: string;
}
