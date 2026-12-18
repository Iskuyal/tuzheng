import { createHash } from "node:crypto";

export const sha256 = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export function verifyFrozenPair(svg: string, png: Uint8Array, frozen?: { svgSha256: string; pngSha256: string }) {
  // 与固定评测保持相同行尾规则，避免 Windows 检出导致 SVG 指纹误报。
  const svgSha256 = sha256(svg.replace(/\r\n/g, "\n"));
  const pngSha256 = sha256(png);
  const frozenPair = svgSha256 === frozen?.svgSha256 && pngSha256 === frozen?.pngSha256;
  return { svgSha256, pngSha256, frozenPair };
}

export function compareRender(ratio: number, sameEnv: boolean, size: readonly number[]) {
  if (size.length !== 4 || size[0] !== size[2] || size[1] !== size[3]) {
    return { verdict: "fail", reason: "渲染尺寸与提交图片不一致" };
  }
  if (!Number.isFinite(ratio) || ratio < 0 || ratio > 1) {
    return { verdict: "fail", reason: "像素差异比例无效" };
  }
  if (ratio <= 0.003) return { verdict: "warn", reason: "字节不同，像素差异不超过 0.3%" };
  if (ratio >= 0.25) return { verdict: "fail", reason: "像素差异达到 25% 上限" };
  if (sameEnv) return { verdict: "fail", reason: "相同环境下像素差异超过 0.3%" };
  return { verdict: "skip", reason: "渲染环境不同，像素同源未核对" };
}
