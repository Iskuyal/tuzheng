import express, { type Express, type Request, type RequestHandler, type Response } from "express";
import path from "node:path";
import { sourceRetrievalMode } from "../shared/source-retrieval.js";

/**
 * 公网在线演示的生产托管层：静态产物、SPA 回退、按 IP 的滑动窗口限流、
 * 以及按 Asia/Shanghai 日期边界的全站付费模型配额。
 *
 * 这里的每个工厂都只做一件事，且全部可注入时钟——限流和配额的行为可以在
 * 不发起任何真实模型请求的前提下被完整验证。
 */

/** 高成本路径：每一条都会真正调用一次付费模型（或一次付费连通性探测）。 */
export const DEMO_MODEL_PATHS = [
  "/api/audit/image",
  "/api/source-audit/investigate",
  "/api/source-audit/resume",
  "/api/source-audit/investigate/stream",
  "/api/settings/test-connection",
] as const;

/**
 * 只读与图内确定性路径：回放、内置样例、纯算术核验。
 * 这些路径永远不消耗配额，即使配额已耗尽或配额为 0 也必须可用。
 */
export const DEMO_FREE_PATHS = [
  "/api/health",
  "/api/samples",
  "/api/audit/sample",
  "/api/audit/check",
  "/api/source-audit/library",
  "/api/source-audit/sample",
  "/api/source-audit/replay",
  "/api/source-audit/replays",
] as const;

/** 配额耗尽时对外承诺的降级入口：真实归档过的历史核验记录。 */
export const DEMO_FALLBACK_REPLAY_ID = "product-live-2026-10-13";

export const DEFAULT_DEMO_WINDOW_MS = 10 * 60 * 1000;
export const DEFAULT_DEMO_RATE_LIMIT = 12;
export const DEFAULT_DEMO_DAILY_QUOTA = 120;

const SHANGHAI_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** 当日日期键（Asia/Shanghai）；配额按这个键跨日重置。 */
export function shanghaiDateKey(timestamp: number): string {
  const parts = SHANGHAI_DATE.formatToParts(new Date(timestamp));
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

function normalizePathname(request: Request): string {
  const pathname = request.path || "/";
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.replace(/\/+$/, "") : pathname;
}

/**
 * 客户端 IP：默认只看 TCP 对端地址。
 * 只有运维显式声明自己在可信反向代理后面（TRUST_PROXY=true）时才读
 * X-Forwarded-For 首段，否则任何人都能靠伪造这个头把自己的桶换成新的。
 */
export function clientIpForDemo(request: Request, trustProxy: boolean): string {
  if (trustProxy) {
    const forwarded = request.headers["x-forwarded-for"];
    const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    const first = raw?.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.socket.remoteAddress || "unknown";
}

export interface RateLimiterOptions {
  /** 窗口长度，默认 10 分钟。 */
  windowMs?: number;
  /** 窗口内允许的高成本请求数，默认 12。 */
  max?: number;
  /** 计入限流的路径；默认 DEMO_MODEL_PATHS。 */
  paths?: readonly string[];
  /** 是否信任 X-Forwarded-For；默认读 TRUST_PROXY。 */
  trustProxy?: boolean;
  /** 可注入时钟，测试用它把窗口推到边界。 */
  now?: () => number;
}

/**
 * 按客户端 IP 的滑动窗口限流。
 * 只拦高成本路径：回放、样例、图内核验这些免费路径不占窗口额度。
 */
export function createDemoRateLimiter(options: RateLimiterOptions = {}): RequestHandler {
  const windowMs = options.windowMs ?? DEFAULT_DEMO_WINDOW_MS;
  const max = options.max ?? DEFAULT_DEMO_RATE_LIMIT;
  const paths = new Set<string>(options.paths ?? DEMO_MODEL_PATHS);
  const trustProxy = options.trustProxy ?? process.env.TRUST_PROXY?.trim() === "true";
  const now = options.now ?? Date.now;
  const hits = new Map<string, number[]>();

  return (request, response, next) => {
    if (!paths.has(normalizePathname(request))) {
      next();
      return;
    }

    const timestamp = now();
    const ip = clientIpForDemo(request, trustProxy);
    const windowStart = timestamp - windowMs;
    const recent = (hits.get(ip) ?? []).filter((at) => at > windowStart);

    if (recent.length >= max) {
      // 桶不推进：超额请求不刷新窗口，否则持续打点会让 Retry-After 永远推后。
      hits.set(ip, recent);
      const retryAfterMs = recent[0] + windowMs - timestamp;
      const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
      response.setHeader("Retry-After", String(retryAfterSeconds));
      response.status(429).json({
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: `同一个来源每 ${Math.round(windowMs / 60000)} 分钟最多体验 ${max} 次在线核验，请稍后再试，或直接查看已归档的真实核验回放。`,
        },
      });
      return;
    }

    recent.push(timestamp);
    hits.set(ip, recent);
    next();
  };
}

export interface DailyQuotaGuardOptions {
  /** 当日全站付费调用上限；0 表示纯静态演示。默认读 PUBLIC_DEMO_DAILY_QUOTA，再次回落 120。 */
  quota?: number;
  /** 可注入时钟，测试用它跨过上海时间的午夜。 */
  now?: () => number;
  /** 计入配额的路径；默认 DEMO_MODEL_PATHS。 */
  modelPaths?: readonly string[];
  /** 永不计额、永不放行的豁免路径；默认 DEMO_FREE_PATHS。 */
  freePaths?: readonly string[];
}

export interface DailyQuotaGuard {
  /** 挂在模型接口之前。 */
  middleware: RequestHandler;
  /** 剩余可用次数；配额为 0 时为 0。健康检查用它，不暴露任何配置细节。 */
  remaining(): number;
  /** 当日配额上限；0 表示纯静态演示模式。 */
  limit(): number;
  /** 当日已用次数。 */
  used(): number;
  /** 当日日期键。 */
  dateKey(): string;
  /** 清零当日计数（运维手动放开额度时用）。 */
  reset(): void;
}

function parseQuota(raw: string | undefined, fallback: number): number {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 0) return fallback;
  return value;
}

/**
 * 当日全站配额：内存计数，跨日（Asia/Shanghai）自动清零。
 * 耗尽后模型接口一律 429 并给出降级回放入口，免费路径完全不受影响。
 */
export function createDailyQuotaGuard(options: DailyQuotaGuardOptions = {}): DailyQuotaGuard {
  const quota = options.quota ?? parseQuota(process.env.PUBLIC_DEMO_DAILY_QUOTA, DEFAULT_DEMO_DAILY_QUOTA);
  const now = options.now ?? Date.now;
  const modelPaths = new Set<string>(options.modelPaths ?? DEMO_MODEL_PATHS);
  const freePaths = new Set<string>(options.freePaths ?? DEMO_FREE_PATHS);

  let trackedDay = shanghaiDateKey(now());
  let usedToday = 0;

  function syncDay(): void {
    const today = shanghaiDateKey(now());
    if (today !== trackedDay) {
      trackedDay = today;
      usedToday = 0;
    }
  }

  const middleware: RequestHandler = (request, response, next) => {
    const pathname = normalizePathname(request);
    // 读完只读路径一律直通——配额耗尽时评委仍然能看回放、样例与图内核验。
    if (freePaths.has(pathname) || !modelPaths.has(pathname)) {
      next();
      return;
    }

    syncDay();
    if (usedToday >= quota) {
      response.status(429).json({
        error: {
          code: "DEMO_QUOTA_EXCEEDED",
          message: "今日公网在线体验额度已用完，系统已为您保留免费的历史真实核验回放与图内确定性核验。",
          fallbackReplayId: DEMO_FALLBACK_REPLAY_ID,
        },
      });
      return;
    }

    usedToday += 1;
    next();
  };

  return {
    middleware,
    remaining: () => {
      syncDay();
      return Math.max(0, quota - usedToday);
    },
    limit: () => quota,
    used: () => {
      syncDay();
      return usedToday;
    },
    dateKey: () => {
      syncDay();
      return trackedDay;
    },
    reset: () => {
      trackedDay = shanghaiDateKey(now());
      usedToday = 0;
    },
  };
}

const API_NOT_FOUND = { error: { code: "NOT_FOUND", message: "接口不存在。" } } as const;

function sendApiNotFound(response: Response): void {
  response.status(404).json(API_NOT_FOUND);
}

/**
 * 托管 Vite 产物并接管前端路由。
 * - /assets/*：文件名带内容哈希，可以 immutable 长缓存。
 * - index.html：no-cache，保证评委刷新就能拿到新的资源引用。
 * - 其余非 /api 的 GET：回退到 index.html，/source-audit、/audit 刷新不会 404。
 * - /api/*：绝不回退成 HTML，接口 404 必须还是接口 404。
 */
export function mountStaticClient(app: Express, distClientDir: string): void {
  const root = path.resolve(distClientDir);
  const indexFile = path.join(root, "index.html");

  app.use(
    "/assets",
    express.static(path.join(root, "assets"), {
      index: false,
      setHeaders(response) {
        response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      },
    }),
  );

  app.get(/.*/, (request, response, next) => {
    const pathname = request.path || "/";
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      sendApiNotFound(response);
      return;
    }
    if (pathname === "/assets" || pathname.startsWith("/assets/")) {
      // 缺失的静态资源不能用 index.html 顶替：那会让浏览器把 HTML 当 JS 缓存一年。
      response.status(404).type("text/plain; charset=utf-8").send("静态资源不存在。");
      return;
    }
    response.setHeader("Cache-Control", "no-cache");
    response.sendFile(indexFile, (error) => {
      if (error) next(error);
    });
  });
}

export type DemoMode = "public-demo" | "local";

export interface HealthStatus {
  /** 剩余额度；不开放配额统计时为 null。 */
  quotaRemaining: number | null;
  /** 演示模式；省略时按 PUBLIC_DEMO_MODE 判定。 */
  mode?: DemoMode;
}

export type HealthStatusProvider = () => HealthStatus;

/**
 * GET /api/health：只回答「活着吗、什么模式、走哪条检索、还剩几次、能不能看回放」。
 * 响应里没有任何环境变量、密钥、主机名或内网路径。
 */
export function registerHealthEndpoint(app: Express, statusProvider: HealthStatusProvider = () => ({ quotaRemaining: null })): void {
  app.get("/api/health", (_request, response) => {
    const status = statusProvider();
    const mode: DemoMode = status.mode ?? (process.env.PUBLIC_DEMO_MODE?.trim() === "true" ? "public-demo" : "local");
    response.setHeader("Cache-Control", "no-store");
    response.json({
      ok: true,
      mode,
      retrieval: sourceRetrievalMode(),
      quotaRemaining: status.quotaRemaining,
      replayAvailable: true,
    });
  });
}
