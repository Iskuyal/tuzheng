import { describe, expect, it } from "vitest";
import { compareRender, sha256, verifyFrozenPair } from "../scripts/sample-render-check.js";

describe("样例图片配对与跨环境同源核对", () => {
  const size = [960, 640, 960, 640];
  it("只归一化 SVG 换行，缺少基准或任一文件漂移均阻断", () => {
    const png = Buffer.from([5, 10, 13]);
    const frozen = { svgSha256: sha256("图\n"), pngSha256: sha256(png) };
    expect(verifyFrozenPair("图\r\n", png, frozen).frozenPair).toBe(true);
    expect(verifyFrozenPair("图\n", png).frozenPair).toBe(false);
    expect(verifyFrozenPair("表\n", png, frozen).frozenPair).toBe(false);
    expect(verifyFrozenPair("图\n", png.subarray(0, 2), frozen).frozenPair).toBe(false);
  });

  it("跨环境只将中等差异列为未核对，保留两端阈值", () => {
    expect(compareRender(0.003, false, size).verdict).toBe("warn");
    expect(compareRender(0.00301, false, size).verdict).toBe("skip");
    expect(compareRender(0.00301, true, size).verdict).toBe("fail");
    expect(compareRender(0.25, false, size).verdict).toBe("fail");
  });

  it("即使渲染环境不同也拒绝尺寸变化和无效像素数据", () => {
    expect(compareRender(0, false, [960, 639, 960, 640]).verdict).toBe("fail");
    expect(compareRender(Number.NaN, false, size).verdict).toBe("fail");
  });
});
