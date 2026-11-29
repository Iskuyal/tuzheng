import type { EdgeOcrResult } from "./types.js";

/** 端侧识别引擎的适配器接口：具体实现（wasm、webgpu、外部注入）都藏在它后面。 */
export interface EdgeOcrEngine {
  name: string;
  recognize(source: EdgeOcrImageSource, options?: { signal?: AbortSignal }): Promise<EdgeOcrResult>;
}

/** 送入端侧识别的图片：url / blob 二者其一即可，宽高由调用方给出以便换算坐标。 */
export interface EdgeOcrImageSource {
  url?: string;
  blob?: Blob;
  width: number;
  height: number;
  mimeType?: string;
}

/** 端侧能力探测结果。speechIndependent 恒为 true：本功能不依赖任何语音能力。 */
export type EdgeCapability = { webgpu: boolean; wasm: boolean; worker: boolean; speechIndependent: true };

const OFFLINE_MESSAGE = "端侧 OCR 引擎当前离线或未加载，已切回人工框选与文字摘录。";
const ABORTED_MESSAGE = "端侧识别已取消，已保留文字摘录。";
const LOAD_ABORTED_MESSAGE = "端侧 OCR 加载已取消，已保留文字摘录。";

type CapabilityProbe = { navigator?: unknown; WebAssembly?: unknown; Worker?: unknown };

function asProbe(target: unknown): CapabilityProbe | null {
  if (target === null || target === undefined) return null;
  const kind = typeof target;
  if (kind !== "object" && kind !== "function") return null;
  return target as CapabilityProbe;
}

function probeWebGpu(probe: CapabilityProbe | null): boolean {
  try {
    const navigatorLike = probe?.navigator;
    if (typeof navigatorLike !== "object" || navigatorLike === null) return false;
    const gpu = (navigatorLike as { gpu?: unknown }).gpu;
    return gpu !== null && gpu !== undefined;
  } catch {
    return false;
  }
}

function probeWasm(probe: CapabilityProbe | null): boolean {
  try {
    const wasm = probe?.WebAssembly;
    if (typeof wasm !== "object" || wasm === null) return false;
    return typeof (wasm as { instantiate?: unknown }).instantiate === "function";
  } catch {
    return false;
  }
}

function probeWorker(probe: CapabilityProbe | null): boolean {
  try {
    return typeof probe?.Worker === "function";
  } catch {
    return false;
  }
}

/**
 * 探测当前环境能不能端点侧识别。
 * 只用 typeof / try-catch 读全局对象，Node 环境下不会抛异常，缺失能力一律报 false。
 */
export function detectEdgeCapabilities(target: unknown = globalThis): EdgeCapability {
  const probe = asProbe(target);
  return {
    webgpu: probeWebGpu(probe),
    wasm: probeWasm(probe),
    worker: probeWorker(probe),
    speechIndependent: true,
  };
}

function createAbortError(): Error {
  const error = new Error("端侧识别已取消");
  error.name = "AbortError";
  return error;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || error.name === "Abort");
}

function describeError(error: unknown): string {
  const text = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const trimmed = text.trim();
  if (!trimmed) return "未知原因";
  return trimmed.length > 120 ? `${trimmed.slice(0, 120)}…` : trimmed;
}

/** 让 promise 与中止信号赛跑：中止后立即以 AbortError 结束，界面不会一直等下去。 */
function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(createAbortError());
      return;
    }
    let settled = false;
    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      reject(createAbortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

/** 把外部识别函数包成引擎适配器；它自己不会加载任何资源。 */
export function createInjectedEngine(
  recognizer: (source: EdgeOcrImageSource) => Promise<EdgeOcrResult>,
): EdgeOcrEngine {
  return {
    name: "injected",
    recognize(source, options) {
      if (options?.signal?.aborted) return Promise.reject(createAbortError());
      return recognizer(source);
    },
  };
}

/**
 * 加载端侧 OCR 引擎。
 *
 * 默认（没有注入 loader）不加载任何外部资源，直接返回 unavailable —— 这是产品默认态：
 * 安装包不内置模型文件，运行时也不去拉 CDN 或大模型。
 */
export async function loadEdgeOcrEngine(
  options: { loader?: () => Promise<EdgeOcrEngine | null>; signal?: AbortSignal } = {},
): Promise<{ engine: EdgeOcrEngine | null; status: "ready" | "unavailable" | "aborted"; message: string }> {
  const { loader, signal } = options;
  if (signal?.aborted) return { engine: null, status: "aborted", message: LOAD_ABORTED_MESSAGE };
  if (!loader) return { engine: null, status: "unavailable", message: OFFLINE_MESSAGE };
  try {
    const loaded = signal ? await raceWithAbort(loader(), signal) : await loader();
    if (signal?.aborted) return { engine: null, status: "aborted", message: LOAD_ABORTED_MESSAGE };
    if (!loaded) return { engine: null, status: "unavailable", message: OFFLINE_MESSAGE };
    return { engine: loaded, status: "ready", message: `端侧 OCR 引擎已就绪：${loaded.name}。` };
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      return { engine: null, status: "aborted", message: LOAD_ABORTED_MESSAGE };
    }
    return {
      engine: null,
      status: "unavailable",
      message: `端侧 OCR 引擎加载失败（${describeError(error)}），已切回人工框选与文字摘录。`,
    };
  }
}

/**
 * 在一张图上跑端侧识别。任何失败都收敛成 ok:false + 中文说明，不向外抛异常，
 * 保证界面永远能退回"人工框选 + 文字摘录"这条底线路径。
 */
export async function runEdgeOcrOnImage(
  source: EdgeOcrImageSource,
  options: {
    engine?: EdgeOcrEngine | null;
    loader?: () => Promise<EdgeOcrEngine | null>;
    signal?: AbortSignal;
  } = {},
): Promise<
  | { ok: true; result: EdgeOcrResult }
  | { ok: false; status: "unavailable" | "aborted" | "failed"; message: string }
> {
  const { engine = null, loader, signal } = options;
  if (signal?.aborted) return { ok: false, status: "aborted", message: ABORTED_MESSAGE };

  const ready = engine
    ? { engine, status: "ready" as const, message: "" }
    : await loadEdgeOcrEngine({ loader, signal });
  if (ready.status === "aborted") return { ok: false, status: "aborted", message: ready.message };
  if (!ready.engine) return { ok: false, status: "unavailable", message: ready.message };

  try {
    const pending = ready.engine.recognize(source, signal ? { signal } : undefined);
    const result = signal ? await raceWithAbort(pending, signal) : await pending;
    if (!result || !Array.isArray(result.tokens)) {
      return {
        ok: false,
        status: "failed",
        message: "端侧识别没有返回可用的识别框，已切回人工框选与文字摘录。",
      };
    }
    return { ok: true, result };
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      return { ok: false, status: "aborted", message: ABORTED_MESSAGE };
    }
    return {
      ok: false,
      status: "failed",
      message: `端侧识别失败（${describeError(error)}），已切回人工框选与文字摘录。`,
    };
  }
}
