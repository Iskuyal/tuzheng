// 清透毛玻璃光学预设与深浅主题响应式同步：
// 保持 web/components/liquid-glass/ 零修改，针对浅色与暗色分别精调
// GlassLayer 的 bezel 倒角折射、低遮盖磨砂透底、rimShine 棱光、内阴影与投影尺度，
// 同时避免浅色发灰气泡、暗色刺眼白线框与切主题灰化问题，完整保留原有弹簧与液滴动效。
import { ref, type Ref } from "vue";
import type { GlassMaterial, GlassOptics } from "../liquid-glass/glass-layer";

export type GlassPreset = "control" | "solid" | "active" | "chip" | "field" | "danger";

export type ResolvedGlassPreset = {
  material: GlassMaterial;
  tint: number;
  blur: number;
  optics: GlassOptics;
};

const DARK_CONTROL_FALLBACK = {
  tint: 0.28,
  tintColor: "#25314a",
  borderColor: "#dce6ff",
  borderAlpha: 0.14,
  outlineColor: "#000000",
  outlineAlpha: 0.34,
};

const DARK_CHIP_FALLBACK = {
  tint: 0.3,
  tintColor: "#232e45",
  borderColor: "#dce6ff",
  borderAlpha: 0.12,
  outlineColor: "#000000",
  outlineAlpha: 0.3,
};

const DARK_FIELD_FALLBACK = {
  tint: 0.46,
  tintColor: "#171f30",
  borderColor: "#c8d8ff",
  borderAlpha: 0.12,
  outlineColor: "#000000",
  outlineAlpha: 0.36,
};

/** 浅色模式光学预设：真实低遮盖磨砂透底 + 强倒角折射 + 无发灰内暗边与轻柔投影。 */
const LIGHT_PRESETS: Record<GlassPreset, ResolvedGlassPreset> = {
  control: {
    material: "clear",
    tint: 0.3,
    blur: 14,
    optics: {
      bendMode: "bezel",
      refraction: 1.9,
      bendDepth: 0.32,
      dispersion: 0.52,
      zoom: 1.025,
      rimShine: 0.56,
      saturation: 1.65,
      frostMix: 0.72,
      frostEdge: 0.9,
      rim: 0.46,
      rimWidth: 0.92,
      fresnel: 0.52,
      inner: 0.02,
      reflection: 0.02,
      caustic: 0.24,
      mirror: 1.1,
      shadow: 0.2,
      shadowSoftness: 0.56,
      shadowOffset: 0.36,
      shadowFlush: true,
      borderColor: "#ffffff",
      borderAlpha: 0.78,
      borderWidth: 1,
      outlineColor: "#1a2844",
      outlineAlpha: 0.1,
      outlineWidth: 0.7,
      dark: DARK_CONTROL_FALLBACK,
    },
  },
  solid: {
    material: "clear",
    tint: 0.82,
    blur: 12,
    optics: {
      bendMode: "bezel",
      refraction: 1.6,
      bendDepth: 0.3,
      dispersion: 0.34,
      zoom: 1.015,
      rimShine: 0.34,
      saturation: 1.32,
      frostMix: 0.84,
      rim: 0.38,
      rimWidth: 0.9,
      fresnel: 0.44,
      inner: 0.02,
      reflection: 0.03,
      caustic: 0.24,
      mirror: 0.65,
      shadow: 0.26,
      shadowSoftness: 0.6,
      shadowOffset: 0.42,
      shadowFlush: true,
      borderColor: "#ffffff",
      borderAlpha: 0.28,
      borderWidth: 0.9,
      outlineColor: "#0c256d",
      outlineAlpha: 0.14,
      outlineWidth: 0.65,
      dark: {
        tint: 0.82,
        borderColor: "#a8c7ff",
        borderAlpha: 0.18,
        outlineColor: "#000000",
        outlineAlpha: 0.32,
      },
    },
  },
  active: {
    material: "clear",
    tint: 0.54,
    blur: 13,
    optics: {
      bendMode: "bezel",
      refraction: 1.65,
      bendDepth: 0.28,
      dispersion: 0.4,
      zoom: 1.015,
      rimShine: 0.46,
      saturation: 1.5,
      frostMix: 0.78,
      rim: 0.36,
      rimWidth: 0.88,
      fresnel: 0.4,
      inner: 0.02,
      reflection: 0.02,
      caustic: 0.18,
      mirror: 0.85,
      shadow: 0.14,
      shadowSoftness: 0.52,
      shadowOffset: 0.32,
      shadowFlush: true,
      borderColor: "#ffffff",
      borderAlpha: 0.78,
      borderWidth: 0.95,
      outlineColor: "#1648d1",
      outlineAlpha: 0.24,
      outlineWidth: 0.8,
      dark: {
        tint: 0.56,
        borderColor: "#8eb4ff",
        borderAlpha: 0.24,
        outlineColor: "#000000",
        outlineAlpha: 0.32,
      },
    },
  },
  chip: {
    material: "clear",
    tint: 0.34,
    blur: 13,
    optics: {
      bendMode: "bezel",
      refraction: 1.55,
      bendDepth: 0.26,
      dispersion: 0.36,
      zoom: 1.015,
      rimShine: 0.42,
      saturation: 1.55,
      frostMix: 0.76,
      rim: 0.3,
      rimWidth: 0.84,
      fresnel: 0.34,
      inner: 0.015,
      reflection: 0.015,
      caustic: 0.14,
      mirror: 0.8,
      shadow: 0.09,
      shadowSoftness: 0.48,
      shadowOffset: 0.26,
      shadowFlush: true,
      borderColor: "#ffffff",
      borderAlpha: 0.82,
      borderWidth: 0.9,
      outlineColor: "#1a2844",
      outlineAlpha: 0.095,
      outlineWidth: 0.7,
      dark: DARK_CHIP_FALLBACK,
    },
  },
  field: {
    material: "clear",
    tint: 0.54,
    blur: 14,
    optics: {
      bendMode: "bezel",
      refraction: 1.0,
      bendDepth: 0.22,
      dispersion: 0.14,
      zoom: 1.0,
      rimShine: 0.24,
      saturation: 1.3,
      frostMix: 0.9,
      rim: 0.14,
      rimWidth: 0.8,
      fresnel: 0.18,
      inner: 0,
      reflection: 0,
      caustic: 0,
      mirror: 0.3,
      shadow: 0,
      shadowFlush: true,
      borderColor: "#ffffff",
      borderAlpha: 0.84,
      borderWidth: 0.85,
      outlineColor: "#1a2844",
      outlineAlpha: 0.12,
      outlineWidth: 0.8,
      dark: DARK_FIELD_FALLBACK,
    },
  },
  danger: {
    material: "clear",
    tint: 0.58,
    blur: 12,
    optics: {
      bendMode: "bezel",
      refraction: 1.5,
      bendDepth: 0.26,
      dispersion: 0.3,
      zoom: 1.015,
      rimShine: 0.36,
      saturation: 1.38,
      frostMix: 0.82,
      rim: 0.3,
      rimWidth: 0.86,
      fresnel: 0.34,
      inner: 0.02,
      reflection: 0.02,
      caustic: 0.14,
      mirror: 0.7,
      shadow: 0.12,
      shadowSoftness: 0.5,
      shadowOffset: 0.3,
      shadowFlush: true,
      borderColor: "#ffffff",
      borderAlpha: 0.72,
      borderWidth: 0.9,
      outlineColor: "#a61827",
      outlineAlpha: 0.22,
      outlineWidth: 0.75,
      dark: {
        tint: 0.62,
        borderColor: "#ff9ea8",
        borderAlpha: 0.22,
        outlineColor: "#000000",
        outlineAlpha: 0.32,
      },
    },
  },
};

/** 暗色模式光学预设：通透烟熏蓝灰磨砂 + 柔和微光棱线（无刺眼纯白线框）+ 轻柔阴影。 */
const DARK_PRESETS: Record<GlassPreset, ResolvedGlassPreset> = {
  control: {
    material: "clear",
    tint: 0.28,
    blur: 14,
    optics: {
      bendMode: "bezel",
      refraction: 1.85,
      bendDepth: 0.3,
      dispersion: 0.52,
      zoom: 1.02,
      rimShine: 0.22,
      saturation: 1.6,
      frostMix: 0.72,
      frostEdge: 0.9,
      rim: 0.22,
      rimWidth: 0.8,
      fresnel: 0.28,
      inner: 0.02,
      reflection: 0.02,
      caustic: 0.16,
      mirror: 0.24,
      shadow: 0.24,
      shadowSoftness: 0.58,
      shadowOffset: 0.38,
      shadowFlush: true,
      borderColor: "#dce6ff",
      borderAlpha: 0.14,
      borderWidth: 0.85,
      outlineColor: "#000000",
      outlineAlpha: 0.34,
      outlineWidth: 0.6,
      dark: DARK_CONTROL_FALLBACK,
    },
  },
  solid: {
    material: "clear",
    tint: 0.82,
    blur: 12,
    optics: {
      bendMode: "bezel",
      refraction: 1.55,
      bendDepth: 0.28,
      dispersion: 0.3,
      zoom: 1.015,
      rimShine: 0.16,
      saturation: 1.3,
      frostMix: 0.84,
      rim: 0.2,
      rimWidth: 0.8,
      fresnel: 0.26,
      inner: 0.02,
      reflection: 0.03,
      caustic: 0.18,
      mirror: 0.6,
      shadow: 0.28,
      shadowSoftness: 0.62,
      shadowOffset: 0.42,
      shadowFlush: true,
      borderColor: "#a8c7ff",
      borderAlpha: 0.18,
      borderWidth: 0.8,
      outlineColor: "#000000",
      outlineAlpha: 0.32,
      outlineWidth: 0.6,
      dark: {
        tint: 0.82,
        borderColor: "#a8c7ff",
        borderAlpha: 0.18,
        outlineColor: "#000000",
        outlineAlpha: 0.32,
      },
    },
  },
  active: {
    material: "clear",
    tint: 0.56,
    blur: 13,
    optics: {
      bendMode: "bezel",
      refraction: 1.55,
      bendDepth: 0.28,
      dispersion: 0.36,
      zoom: 1.015,
      rimShine: 0.18,
      saturation: 1.45,
      frostMix: 0.78,
      rim: 0.2,
      rimWidth: 0.8,
      fresnel: 0.25,
      inner: 0.02,
      reflection: 0.02,
      caustic: 0.14,
      mirror: 0.22,
      shadow: 0.16,
      shadowSoftness: 0.54,
      shadowOffset: 0.34,
      shadowFlush: true,
      borderColor: "#8eb4ff",
      borderAlpha: 0.24,
      borderWidth: 0.85,
      outlineColor: "#000000",
      outlineAlpha: 0.32,
      outlineWidth: 0.6,
      dark: {
        tint: 0.56,
        borderColor: "#8eb4ff",
        borderAlpha: 0.24,
        outlineColor: "#000000",
        outlineAlpha: 0.32,
      },
    },
  },
  chip: {
    material: "clear",
    tint: 0.3,
    blur: 13,
    optics: {
      bendMode: "bezel",
      refraction: 1.5,
      bendDepth: 0.25,
      dispersion: 0.36,
      zoom: 1.015,
      rimShine: 0.16,
      saturation: 1.5,
      frostMix: 0.76,
      rim: 0.16,
      rimWidth: 0.74,
      fresnel: 0.2,
      inner: 0.01,
      reflection: 0.01,
      caustic: 0.1,
      mirror: 0.18,
      shadow: 0.1,
      shadowSoftness: 0.48,
      shadowOffset: 0.28,
      shadowFlush: true,
      borderColor: "#dce6ff",
      borderAlpha: 0.12,
      borderWidth: 0.78,
      outlineColor: "#000000",
      outlineAlpha: 0.3,
      outlineWidth: 0.6,
      dark: DARK_CHIP_FALLBACK,
    },
  },
  field: {
    material: "clear",
    tint: 0.46,
    blur: 14,
    optics: {
      bendMode: "bezel",
      refraction: 0.9,
      bendDepth: 0.2,
      dispersion: 0.12,
      zoom: 1.0,
      rimShine: 0.1,
      saturation: 1.25,
      frostMix: 0.9,
      rim: 0.1,
      rimWidth: 0.72,
      fresnel: 0.12,
      inner: 0,
      reflection: 0,
      caustic: 0,
      mirror: 0.25,
      shadow: 0,
      shadowFlush: true,
      borderColor: "#c8d8ff",
      borderAlpha: 0.12,
      borderWidth: 0.75,
      outlineColor: "#000000",
      outlineAlpha: 0.36,
      outlineWidth: 0.7,
      dark: DARK_FIELD_FALLBACK,
    },
  },
  danger: {
    material: "clear",
    tint: 0.62,
    blur: 12,
    optics: {
      bendMode: "bezel",
      refraction: 1.4,
      bendDepth: 0.26,
      dispersion: 0.28,
      zoom: 1.015,
      rimShine: 0.16,
      saturation: 1.32,
      frostMix: 0.82,
      rim: 0.18,
      rimWidth: 0.78,
      fresnel: 0.22,
      inner: 0.01,
      reflection: 0.01,
      caustic: 0.12,
      mirror: 0.6,
      shadow: 0.14,
      shadowSoftness: 0.5,
      shadowOffset: 0.3,
      shadowFlush: true,
      borderColor: "#ff9ea8",
      borderAlpha: 0.22,
      borderWidth: 0.8,
      outlineColor: "#000000",
      outlineAlpha: 0.32,
      outlineWidth: 0.6,
      dark: {
        tint: 0.62,
        borderColor: "#ff9ea8",
        borderAlpha: 0.22,
        outlineColor: "#000000",
        outlineAlpha: 0.32,
      },
    },
  },
};

const SOLID_TOKENS = new Set([
  "glass-solid",
  "read-image-button",
  "confirm-button",
  "primary-action",
  "save-settings",
  "pixel-ruler-start",
  "beta-tail-primary",
  "glass-cta-primary",
  "batch-add-btn",
]);

const DANGER_TOKENS = new Set(["is-danger", "clear-key-button", "cross-remove"]);
const CHIP_TOKENS = new Set(["sample-pill", "upload-glass", "source-corpus-jump", "room-inline-button"]);

const darkSchemeRef = ref(
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)").matches
    : false,
);

/** 返回响应系统深浅模式的只读 ref，供各桥接组件在暗/浅切换时自动切换光学预设。 */
export function useDarkGlassScheme(): Readonly<Ref<boolean>> {
  ensureGlassThemeSync();
  return darkSchemeRef;
}

/** 根据显式预设或已有语义类名推断薄玻璃光学档位，保持全站调用零破坏升级。 */
export function inferButtonPreset(
  preset: GlassPreset | undefined,
  className: string,
  material: GlassMaterial,
): GlassPreset {
  if (preset) return preset;
  const tokens = className.split(/\s+/).filter(Boolean);
  const tokenSet = new Set(tokens);
  if (tokens.some((t) => DANGER_TOKENS.has(t))) return "danger";
  if (
    tokens.some((t) => SOLID_TOKENS.has(t)) ||
    (tokenSet.has("speech-readout-button") && !tokenSet.has("secondary"))
  ) {
    return "solid";
  }
  if (tokenSet.has("is-active") || tokenSet.has("active")) return "active";
  if (tokens.some((t) => CHIP_TOKENS.has(t))) return "chip";
  if (material === "tinted") return "control";
  return "control";
}

export function resolveGlassPreset(preset: GlassPreset, isDark = darkSchemeRef.value): ResolvedGlassPreset {
  return isDark ? DARK_PRESETS[preset] : LIGHT_PRESETS[preset];
}

let themeSyncInstalled = false;
let revealObserver: IntersectionObserver | null = null;

function ensureRevealObserver(): IntersectionObserver | null {
  if (revealObserver || typeof window === "undefined" || typeof IntersectionObserver === "undefined") {
    return revealObserver;
  }
  revealObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const target = entry.target;
      if (target instanceof HTMLElement && "glassOffscreen" in target.dataset) {
        delete target.dataset.glassOffscreen;
        target.dispatchEvent(new Event("glass-measure"));
        revealObserver?.unobserve(target);
      }
    }
  });
  return revealObserver;
}

/**
 * 监听系统深浅主题切换：
 * 1) 同步更新 darkSchemeRef，驱动各桥接岛切换浅/暗光学预设；
 * 2) 在首帧与 Vue 渲染完成后两次向屏内 [data-glass-host] 广播 glass-measure，确保暗/浅预设完整生效；
 * 3) 对屏外节点清空旧主题画布并挂 data-glass-offscreen（交由匹配的 CSS 薄玻璃回退接管），
 *    待其滚入视口时自动撤销回退并通知 WebGL 重绘，避免离屏残留或无边裸字。
 */
export function ensureGlassThemeSync(): void {
  if (themeSyncInstalled || typeof window === "undefined" || typeof window.matchMedia !== "function") return;
  themeSyncInstalled = true;
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  darkSchemeRef.value = media.matches;

  const broadcast = () => {
    const observer = ensureRevealObserver();
    // 触发 GlassLayer 的 capture scroll 监听（glass-layer.tsx:1282），
    // 将每个镜片缓存的旧主题 page.canvas 标记为 page.stale=true，避免动态切暗时底图残留浅色。
    document.documentElement.dispatchEvent(new Event("scroll"));
    document.querySelectorAll("[data-glass-host]").forEach((host) => {
      if (!(host instanceof HTMLElement)) return;
      const rect = host.getBoundingClientRect();
      const offscreen =
        rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth;
      if (offscreen) {
        const canvas = host.querySelector("canvas");
        if (canvas instanceof HTMLCanvasElement) {
          canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
        }
        host.dataset.glassOffscreen = "";
        observer?.observe(host);
      } else {
        delete host.dataset.glassOffscreen;
      }
      host.dispatchEvent(new Event("glass-measure"));
    });
  };

  const refresh = () => {
    darkSchemeRef.value = media.matches;
    broadcast();
    window.requestAnimationFrame(broadcast);
    window.setTimeout(broadcast, 40);
  };

  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", refresh);
  } else if (typeof media.addListener === "function") {
    media.addListener(refresh);
  }
}
