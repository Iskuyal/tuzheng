// React 侧的图标注册表：Vue 只传字符串键（icon="arrow-right"），不传 React 元素，
// 所以 .vue 文件不必 import 任何 React。1.5px 描边、currentColor、aria-hidden。
import type { ReactNode } from "react";

function glyph(children: ReactNode): ReactNode {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const GLASS_ICONS = {
  "arrow-right": glyph(
    <>
      <path d="M4 12h15" />
      <path d="m13 5.5 6.5 6.5-6.5 6.5" />
    </>,
  ),
  upload: glyph(
    <>
      <path d="M12 16.5V4.5" />
      <path d="m7 9.5 5-5 5 5" />
      <path d="M4.5 15.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3" />
    </>,
  ),
  menu: glyph(
    <>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </>,
  ),
  close: glyph(
    <>
      <path d="m6 6 12 12" />
      <path d="m18 6-12 12" />
    </>,
  ),
  check: glyph(<path d="m5 12.5 4.5 4.5L19 7.5" />),
  external: glyph(
    <>
      <path d="M14 4.5h5.5V10" />
      <path d="m19 5-8 8" />
      <path d="M18.5 14v4a2 2 0 0 1-2 2h-10a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2H10" />
    </>,
  ),
} satisfies Record<string, ReactNode>;

export type GlassIconKey = keyof typeof GLASS_ICONS;

const registry: Record<string, ReactNode> = GLASS_ICONS;

/** 未知键返回 undefined：按钮就只显示文字，不抛错。 */
export function glassIcon(key: string | undefined): ReactNode {
  if (!key) return undefined;
  return registry[key];
}
