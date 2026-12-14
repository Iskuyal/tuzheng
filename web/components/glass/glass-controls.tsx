"use client";

// 方案 D 玻璃按钮桥接组件：与 liquid-glass/glass-button.tsx 保持完全一致的
// @ui-sdk/react Button、GlassLayer、GlassSwap 与全部弹簧/拉扯/融合/按压光物理行为，
// 仅向外暴露 optics 与 blur 透传，避免修改 web/components/liquid-glass/ 原件。
import { Button } from "@ui-sdk/react/button";
import { Select, SelectContent, SelectItem, SelectLabel, SelectList, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { Children, cloneElement, type ComponentProps, type CSSProperties, type ReactElement, type ReactNode } from "react";

import type { GlassTempo } from "../liquid-glass/engine";
import type { GlassButtonSize } from "../liquid-glass/glass-button";
import { GlassLayer, GlassSwap, type GlassMaterial, type GlassOptics } from "../liquid-glass/glass-layer";
import type { GlassSelectProps } from "../liquid-glass/glass-select";

export type EnhancedGlassButtonProps = {
  children?: ReactNode;
  material?: GlassMaterial;
  size?: GlassButtonSize;
  icon?: ReactNode;
  iconPosition?: "start" | "end";
  tint?: number;
  blur?: number;
  optics?: GlassOptics;
  pull?: boolean;
  asChild?: boolean;
  tempo?: GlassTempo;
  className?: string;
} & Omit<ComponentProps<typeof Button>, "children" | "className" | "render">;

const sizes: Record<GlassButtonSize, string> = {
  sm: "h-8 gap-1.5 px-4 text-[13px] [&_svg]:size-3.5",
  md: "h-10 gap-2 px-5 text-sm [&_svg]:size-4",
  lg: "h-12 gap-2 px-6 text-[15px] [&_svg]:size-[18px]",
  xl: "h-16 gap-2.5 px-8 text-lg [&_svg]:size-5",
};

const fallback: Record<GlassMaterial, string> = {
  clear:
    "border border-white/85 bg-white/65 text-neutral-900 shadow-sm backdrop-blur-md dark:border-white/22 dark:bg-white/10 dark:text-white",
  tinted: "",
};

export function EnhancedGlassButton({
  children,
  material = "clear",
  size = "md",
  icon,
  iconPosition = "end",
  tint,
  blur = 0,
  optics,
  pull = true,
  asChild = false,
  tempo,
  className = "",
  type = "button",
  ...rest
}: EnhancedGlassButtonProps) {
  const own = asChild
    ? `${(Children.only(children) as ReactElement<{ className?: string }>).props.className ?? ""} ${className}`
    : className;
  const corners = /(^|\s)!?rounded-/.test(own) ? "" : "rounded-full";
  const classes = `inline-flex shrink-0 cursor-pointer items-center justify-center ${corners} font-semibold whitespace-nowrap select-none outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:opacity-40 [&_svg]:shrink-0 ${sizes[size]} ${fallback[material]}`;

  const content = (label: ReactNode) => (
    <>
      <GlassLayer material={material} tint={tint} blur={blur} optics={optics} pull={pull} />
      {icon && iconPosition === "start" && <GlassSwap>{icon}</GlassSwap>}
      <GlassSwap>{label}</GlassSwap>
      {icon && iconPosition === "end" && <GlassSwap>{icon}</GlassSwap>}
    </>
  );

  if (asChild) {
    const child = Children.only(children) as ReactElement<{ className?: string; children?: ReactNode }>;
    return cloneElement(
      child,
      {
        ...rest,
        "data-glass-host": "",
        "data-glass-tempo": tempo,
        className: `${classes} ${child.props.className ?? ""} ${className}`,
      } as Record<string, unknown>,
      content(child.props.children),
    );
  }

  return (
    <Button data-glass-host="" data-glass-tempo={tempo} type={type} className={`${classes} ${className}`} {...rest}>
      {content(children)}
    </Button>
  );
}

export type EnhancedGlassSelectProps = GlassSelectProps & {
  tint?: number;
  blur?: number;
  optics?: GlassOptics;
};

/** 清透毛玻璃下拉选择器：触发器使用与输入框一致的无内暗边、无厚塑料倒角的 GlassLayer，下拉浮层使用同族高磨砂毛玻璃。 */
export function EnhancedGlassSelect({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder,
  disabled,
  name,
  tint,
  blur,
  optics,
  className = "",
}: EnhancedGlassSelectProps) {
  const controlled = value !== undefined ? { value } : {};
  const initial = defaultValue !== undefined ? { defaultValue } : {};

  return (
    <Select
      {...controlled}
      {...initial}
      onValueChange={(next: unknown) => onValueChange?.((next as string | null) ?? null)}
      placeholder={placeholder}
      disabled={disabled}
      name={name}
    >
      <div className={`flex w-64 flex-col gap-2 ${className}`}>
        <SelectLabel className="text-sm font-medium text-neutral-900 dark:text-white">{label}</SelectLabel>
        <SelectTrigger
          data-glass-host=""
          className="glass-field glass-select-trigger relative flex h-12 w-full cursor-pointer items-center justify-between rounded-full border border-white/85 bg-white/55 pr-4 pl-5 text-[15px] font-medium text-neutral-900 outline-none select-none focus-visible:ring-2 focus-visible:ring-[#3291FF] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/15 dark:bg-white/10 dark:text-white data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900"
        >
          <GlassLayer material="clear" tint={tint} blur={blur} optics={optics} swell={false} pull={false} />
          <SelectValue />
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4 shrink-0 opacity-60"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </SelectTrigger>
      </div>
      <SelectContent
        data-glass-popup=""
        data-glass-skip=""
        sideOffset={8}
        className="glass-select-popover rounded-[26px] p-1.5 text-[15px] text-neutral-900 outline-none dark:text-white"
      >
        <SelectList className="max-h-72 overflow-y-auto rounded-[20px] outline-none">
          {options.map((o, i) => (
            <SelectItem
              key={o.value}
              value={o.value}
              disabled={o.disabled}
              style={{ "--glass-i": i } as CSSProperties}
              className="relative flex h-11 cursor-pointer items-center rounded-full px-4 font-medium outline-none select-none transition-colors data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40 data-[highlighted]:bg-black/8 data-[selected]:font-semibold dark:data-[highlighted]:bg-white/12"
            >
              {o.label}
            </SelectItem>
          ))}
        </SelectList>
      </SelectContent>
    </Select>
  );
}

export default EnhancedGlassButton;
