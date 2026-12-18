/**
 * 公网在线演示的服务端保护层。
 *
 * 这里只做「把一个本地演示实例安全地放到公网」需要的那几件事，不改变任何业务判定：
 * - IP 滑动窗口限流：只拦高成本的模型调用接口，超限 429 + Retry-After；
 * - 每日额度：按 Asia/Shanghai 日边界统计当日高成本请求，耗尽后统一降级到历史回放；
 * - /api/health 探活：只暴露额度与版本，绝不包含任何密钥、模型地址或模型名；
 * - 静态托管：/assets/* 长缓存、index.html no-cache、非 /api 的 GET 未命中回退到 SPA 入口。
 *
 * 业务路由一律复用 server/app.ts 的 createApp()，本文件不重复实现任何接口。
 */
import { registerModelAdmission } from "./model-admission.js";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { promises as fs } from "node:fs";
import path from "node:path";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { createApp, type AppOptions } from "./app.js";

/** 高成本路径（会真正打模型）：限流与额度都只统计这几条。 */
export const DEMO_HIGH_COST_PATHS: readonly string[] = [
  "/api/audit/image",
  "/api/settings/test-connection",
  "/api/source-audit/investigate",
  "/api/source-audit/investigate/stream",
  "/api/source-audit/resume",
];

/**
 * 只读与图内确定性路由：额度耗尽时也必须保持可用，
 * 否则公网体验会连「看历史回放」都做不了，降级就变成整站挂掉。
 * 免 Key 的语料探索器 /api/source-audit/search 只做本进程内的确定性检索，同样列入这里。
 */
export const DEMO_ALWAYS_ALLOWED_PATHS: readonly string[] = [
  "/api/health",
  "/api/runtime-status",
  "/api/mcp/info",
  "/api/mcp/rpc",
  "/api/benchmarks/summary",
  "/api/samples",
  "/api/audit/sample",
  "/api/audit/check",
  "/api/source-audit/library",
  "/api/source-audit/search",
  "/api/source-audit/sample",
  "/api/source-audit/replay",
  "/api/source-audit/replays",
];

export const PUBLIC_DEMO_HEALTH_PATH = "/api/health";
export const DEFAULT_DEMO_RATE_LIMIT = 12;
export const DEFAULT_DEMO_RATE_WINDOW_MS = 10 * 60 * 1000;
export const DEFAULT_PUBLIC_DEMO_DAILY_QUOTA = 120;
export const DEMO_FALLBACK_REPLAY_ID = "product-live-2026-10-13";
export const DEFAULT_DEMO_VERSION = "0.1.0";

const RATE_LIMIT_MESSAGE =
  "请求太频繁了。公网演示每个 IP 每 10 分钟最多 12 次在线核验，请稍后再试，或先看历史真实核验回放。";
const QUOTA_EXCEEDED_MESSAGE =
  "今日公网在线体验额度已用完，系统已为您保留免费的历史真实核验回放与图内确定性核验。";

/** 可注入的时钟：测试用假时钟，生产用 Date.now。 */
export interface DemoClock {
  now(): number;
}

export const systemDemoClock: DemoClock = { now: () => Date.now() };

export interface ManualClock extends DemoClock {
  advance(ms: number): void;
  set(ms: number): void;
}

/** 测试用假时钟：不依赖真实时间，跨窗口与跨日边界都能稳定复现。 */
export function createManualClock(start: number): ManualClock {
  let current = start;
  return {
    now: () => current,
    advance: (ms: number) => {
      current += ms;
    },
    set: (ms: number) => {
      current = ms;
    },
  };
}

/** 末尾多余斜杠的正则：Express 路由默认大小写不敏感，限流这边也得归一化。 */
const TRAILING_SLASHES = new RegExp("/+$");
const LEADING_DOT_SLASHES = new RegExp("^(\\\\./)+");
const LEADING_SLASHES = new RegExp("^/+");
const BACKSLASHES = new RegExp("\\\\", "g");
const NUL = String.fromCharCode(0);

export function normalizeDemoPath(rawPath: string): string {
  const lowered = (rawPath || "/").toLowerCase();
  if (lowered.length > 1 && lowered.endsWith("/")) return lowered.replace(TRAILING_SLASHES, "") || "/";
  return lowered;
}

const HIGH_COST_SET = new Set(DEMO_HIGH_COST_PATHS);
const ALWAYS_ALLOWED_SET = new Set(DEMO_ALWAYS_ALLOWED_PATHS);

export function isHighCostDemoPath(rawPath: string): boolean {
  return HIGH_COST_SET.has(normalizeDemoPath(rawPath));
}

export function isAlwaysAllowedDemoPath(rawPath: string): boolean {
  return ALWAYS_ALLOWED_SET.has(normalizeDemoPath(rawPath));
}

const MAX_RATE_LIMIT_BUCKETS = 2048;

function normalizeIpLiteral(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.startsWith("::ffff:")) return trimmed.slice(7);
  return trimmed;
}

/** 判定内网、回环或链路本地地址，便于在多跳内部反代后向右定位真实公网客户端 IP。 */
function isNonPublicProxyIp(raw: string): boolean {
  const ip = normalizeIpLiteral(raw);
  if (!ip) return true;
  if (ip === "::1" || ip === "localhost" || ip.startsWith("fe80:") || ip.startsWith("fc") || ip.startsWith("fd")) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!ipv4) return false;
  const a = Number(ipv4[1]);
  const b = Number(ipv4[2]);
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

/**
 * 客户端 IP：
 * - 只有显式 TRUST_PROXY=true 才看 X-Forwarded-For；从右向左跳过内网代理跳数，
 *   防止客户端在追加式反代前伪造最左侧首段绕过限流，同时兼容多跳内网反代；
 * - 其余情况一律用 socket 地址，避免客户端伪造头把限流桶打散；
 * - 拿不到地址时统一落入 "unknown" 桶——不能因为解析失败就整站放行。
 */
export function resolveClientIp(request: Request, trustProxy: boolean): string {
  if (trustProxy) {
    const header = request.headers["x-forwarded-for"];
    const raw = Array.isArray(header) ? header.join(",") : header;
    if (typeof raw === "string") {
      const hops = raw.split(",").map((entry) => entry.trim()).filter((entry) => entry.length > 0);
      if (hops.length > 0) {
        for (let i = hops.length - 1; i >= 0; i -= 1) {
          if (!isNonPublicProxyIp(hops[i])) return hops[i];
        }
        return hops[hops.length - 1];
      }
    }
  }
  const socketAddress = request.socket?.remoteAddress?.trim();
  return socketAddress && socketAddress.length > 0 ? socketAddress : "unknown";
}

export interface DemoRateLimiterOptions {
  /** 每个 IP 每个窗口内允许的高成本请求数，默认 12。 */
  limit?: number;
  /** 滑动窗口长度（毫秒），默认 10 分钟。 */
  windowMs?: number;
  /** 仅当为 true 时才信任 X-Forwarded-For，默认 false。 */
  trustProxy?: boolean;
  clock?: DemoClock;
}

export type DemoRateLimiter = ((
  request: Request,
  response: Response,
  next: NextFunction,
) => void) & {
  /** 只读快照：当前窗口内某个 IP 已用掉多少次（测试与排障用）。 */
  usedCount(ip: string): number;
};

export function createDemoRateLimiter(options: DemoRateLimiterOptions = {}): DemoRateLimiter {
  const limit = Math.max(0, Math.floor(options.limit ?? DEFAULT_DEMO_RATE_LIMIT));
  const windowMs = Math.max(1, Math.floor(options.windowMs ?? DEFAULT_DEMO_RATE_WINDOW_MS));
  const trustProxy = options.trustProxy ?? false;
  const clock = options.clock ?? systemDemoClock;
  const buckets = new Map<string, number[]>();

  function prune(ip: string, now: number): number[] {
    const stamps = buckets.get(ip);
    if (!stamps) return [];
    const kept = stamps.filter((stamp) => now - stamp < windowMs);
    if (kept.length === 0) buckets.delete(ip);
    else buckets.set(ip, kept);
    return kept;
  }

  function middleware(request: Request, response: Response, next: NextFunction): void {
    if (request.method && request.method.toUpperCase() !== "POST") {
      next();
      return;
    }
    if (!isHighCostDemoPath(request.path)) {
      next();
      return;
    }

    const now = clock.now();
    const ip = resolveClientIp(request, trustProxy);
    const stamps = prune(ip, now);
    const oldest = stamps.length > 0 ? stamps[0] : now;

    if (limit <= 0 || stamps.length >= limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      response.setHeader("Retry-After", String(retryAfterSeconds));
      response.status(429).json({
        error: { code: "RATE_LIMIT_EXCEEDED", message: RATE_LIMIT_MESSAGE },
      });
      return;
    }

    stamps.push(now);
    buckets.delete(ip);
    buckets.set(ip, stamps);
    // 长期运行或遭遇海量伪造来源时严格限制内存上限：先清理过期桶，仍超限时淘汰最久未活跃桶。
    if (buckets.size > MAX_RATE_LIMIT_BUCKETS) {
      for (const key of [...buckets.keys()]) prune(key, now);
      while (buckets.size > MAX_RATE_LIMIT_BUCKETS) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey === undefined) break;
        buckets.delete(oldestKey);
      }
    }
    next();
  }

  return Object.assign(middleware, {
    usedCount(ip: string): number {
      return prune(ip, clock.now()).length;
    },
  });
}

/** Asia/Shanghai 日期边界：交给 Intl 处理时区，不手算 UTC 偏移。 */
export function demoDayKey(timestamp: number, timeZone = "Asia/Shanghai"): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(timestamp));
}

export interface DemoQuotaStatus {
  /** 今日剩余额度；limit 为 0 时恒为 0。 */
  remaining: number;
  /** 今日额度上限。 */
  limit: number;
  /** 今日已用次数。 */
  used: number;
}

export interface DemoQuotaGuardOptions {
  /** 每日额度，默认取 PUBLIC_DEMO_DAILY_QUOTA，0 表示纯静态演示。 */
  limit?: number;
  clock?: DemoClock;
  /** 额度耗尽时给出的回放入口。 */
  fallbackReplayId?: string;
}

export type DemoQuotaGuard = ((
  request: Request,
  response: Response,
  next: NextFunction,
) => void) & {
  status(): DemoQuotaStatus;
  /** 测试与排障用：把当日计数清零。 */
  reset(): void;
};

export function createDailyQuotaGuard(options: DemoQuotaGuardOptions = {}): DemoQuotaGuard {
  // 显式传入优先；否则读 PUBLIC_DEMO_DAILY_QUOTA；再否则用默认值 120。
  const fromEnv = readDemoNonNegativeInt(process.env.PUBLIC_DEMO_DAILY_QUOTA, DEFAULT_PUBLIC_DEMO_DAILY_QUOTA);
  const limit = Math.max(0, Math.floor(options.limit ?? fromEnv));
  const clock = options.clock ?? systemDemoClock;
  const fallbackReplayId = options.fallbackReplayId ?? DEMO_FALLBACK_REPLAY_ID;
  let day = demoDayKey(clock.now());
  let used = 0;

  function rollIfNeeded(): void {
    const today = demoDayKey(clock.now());
    if (today !== day) {
      day = today;
      used = 0;
    }
  }

  function middleware(request: Request, response: Response, next: NextFunction): void {
    if (request.method && request.method.toUpperCase() !== "POST") {
      next();
      return;
    }
    const requestPath = normalizeDemoPath(request.path);
    if (!HIGH_COST_SET.has(requestPath)) {
      // 白名单与未知路径都不计入额度；白名单在额度耗尽后仍必须可用。
      next();
      return;
    }

    function available(): boolean {
      rollIfNeeded();
      if (used < limit) return true;
      response.status(429).json({
        error: { code: "DEMO_QUOTA_EXCEEDED", message: QUOTA_EXCEEDED_MESSAGE, fallbackReplayId },
      });
      return false;
    }

    if (!available()) return;
    registerModelAdmission(response, () => {
      if (!available()) return false;
      used += 1;
      return true;
    });
    next();
  }

  return Object.assign(middleware, {
    status(): DemoQuotaStatus {
      rollIfNeeded();
      return { remaining: Math.max(0, limit - used), limit, used };
    },
    reset(): void {
      day = demoDayKey(clock.now());
      used = 0;
    },
  });
}

export interface DemoHealthPayload {
  status: "ok";
  uptimeSeconds: number;
  quota: { remaining: number; limit: number };
  version: string;
}

export interface HealthEndpointOptions {
  quota?: () => DemoQuotaStatus;
  version?: string;
  /** 进程启动时间（毫秒），默认取注册时刻。 */
  startedAt?: number;
  clock?: DemoClock;
}

/**
 * 探活只回答「活着吗、额度还剩多少、什么版本」。
 * 明确不含密钥、模型地址、模型名、provider 与环境变量，避免探活变成信息泄漏面。
 */
export function registerHealthEndpoint(app: Express, options: HealthEndpointOptions = {}): void {
  const clock = options.clock ?? systemDemoClock;
  const startedAt = options.startedAt ?? clock.now();
  const version = options.version ?? DEFAULT_DEMO_VERSION;
  const quota = options.quota;

  app.get(PUBLIC_DEMO_HEALTH_PATH, (_request: Request, response: Response) => {
    const status = quota ? quota() : { remaining: 0, limit: 0, used: 0 };
    const payload: DemoHealthPayload = {
      status: "ok",
      uptimeSeconds: Math.max(0, Math.round((clock.now() - startedAt) / 1000)),
      quota: { remaining: Math.max(0, status.remaining), limit: status.limit },
      version,
    };
    response.status(200).json(payload);
  });
}

/** /api/* 未命中一律返回 JSON 404，不能被 SPA 回退吞成一份 HTML。 */
export function mountApiNotFound(app: Express): void {
  app.use((request: Request, response: Response, next: NextFunction) => {
    const requestPath = normalizeDemoPath(request.path);
    if (requestPath === "/api" || requestPath.startsWith("/api/")) {
      response.status(404).json({ error: { code: "API_NOT_FOUND", message: "这个接口不存在。" } });
      return;
    }
    next();
  });
}

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

/** 带构建 hash 的静态资源可以放心长缓存；换文件名即换内容。 */
export const ASSET_CACHE_CONTROL = "public, max-age=31536000, immutable";
/** 入口 HTML 必须每次回源，否则发版后浏览器仍用旧壳加载已删除的旧 chunk。 */
export const INDEX_CACHE_CONTROL = "no-cache";
export const DEFAULT_CACHE_CONTROL = "public, max-age=3600";

function contentTypeOf(filePath: string): string {
  return CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";
}

/** 把请求路径收敛成根目录内的相对路径；任何穿越尝试都视为不合法。 */
function safeRelativePath(rawPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  if (decoded.includes(NUL)) return null;
  const normalized = path.posix.normalize(decoded.replace(BACKSLASHES, "/")).replace(LEADING_DOT_SLASHES, "");
  const relative = normalized.replace(LEADING_SLASHES, "");
  if (relative.length === 0) return null;
  if (relative === ".." || relative.startsWith("../") || path.posix.isAbsolute(relative)) return null;
  return relative;
}

function cacheControlFor(relativePath: string): string {
  if (relativePath === "index.html") return INDEX_CACHE_CONTROL;
  if (relativePath.startsWith("assets/")) return ASSET_CACHE_CONTROL;
  return DEFAULT_CACHE_CONTROL;
}

const gzipAsset = promisify(gzip);

async function trySendFile(root: string, relativePath: string, response: Response): Promise<boolean> {
  const resolved = path.resolve(root, relativePath);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return false;
  let body: Buffer;
  try {
    body = await fs.readFile(resolved);
  } catch {
    return false;
  }
  response.setHeader("Cache-Control", cacheControlFor(relativePath));
  response.setHeader("Content-Type", contentTypeOf(resolved));
  response.setHeader("X-Content-Type-Options", "nosniff");
  // 仅压缩静态文本，流式 API 与图片原样传输。
  if (body.length >= 1024 && /[.](js|mjs|css|svg|html|json)$/i.test(relativePath)) {
    response.vary("Accept-Encoding");
    if (response.req.get("Accept-Encoding") && response.req.acceptsEncodings("gzip", "identity") === "gzip") {
      const compressed = await gzipAsset(body).catch(() => null);
      if (compressed && compressed.length < body.length) {
        response.setHeader("Content-Encoding", "gzip");
        body = compressed;
      }
    }
  }
  response.status(200).send(body);
  return true;
}

async function sendIndex(root: string, response: Response): Promise<void> {
  const sent = await trySendFile(root, "index.html", response);
  if (sent) return;
  response.status(503).json({
    error: {
      code: "CLIENT_NOT_BUILT",
      message: "前端产物 dist/client/index.html 不存在，请先运行 npm run build。",
    },
  });
}

/**
 * 托管 dist/client：
 * - assets/*（文件名带构建 hash）走 immutable 长缓存；
 * - index.html 必须 no-cache，否则发版后评委仍看到旧壳；
 * - 非 /api 的 GET 未命中静态文件时回退 index.html（History 路由直接刷新不会 404）；
 * - 缺失的 assets/* 返回 404，不回退 HTML——回退成 HTML 会让浏览器把 HTML 当模块解析。
 */
export function mountStaticClient(app: Express, distClientDir: string): void {
  const root = path.resolve(distClientDir);

  app.use((request: Request, response: Response, next: NextFunction) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      next();
      return;
    }
    const requestPath = request.path || "/";
    const normalized = normalizeDemoPath(requestPath);
    if (normalized === "/api" || normalized.startsWith("/api/")) {
      next();
      return;
    }

    const relative = safeRelativePath(requestPath);
    if (!relative) {
      void sendIndex(root, response);
      return;
    }

    void trySendFile(root, relative, response).then((sent) => {
      if (sent) return;
      if (relative.startsWith("assets/") || path.extname(relative) !== "") {
        response.status(404).json({ error: { code: "ASSET_NOT_FOUND", message: "这个静态资源不存在。" } });
        return;
      }
      return sendIndex(root, response);
    });
  });
}

export interface DemoAppOptions {
  /** 透传给 createApp() 的依赖（测试注入替身驱动器、内存设置存储等）。 */
  appOptions?: AppOptions;
  trustProxy?: boolean;
  rateLimit?: { limit?: number; windowMs?: number };
  quota?: { limit?: number; fallbackReplayId?: string };
  clock?: DemoClock;
  startedAt?: number;
  version?: string;
  /** 静态目录；传 null 表示只提供 API（单测默认值）。 */
  staticDir?: string | null;
  /**
   * 在业务 app 之后、/api 404 之前追加路由。
   * 供 serve-prod 接线流式调查等由其他模块注册的路由，本文件不直接依赖它们。
   */
  registerRoutes?: (app: Express) => void;
}

export interface DemoAppHandle {
  app: Express;
  quota: DemoQuotaGuard;
  limiter: DemoRateLimiter;
}

/**
 * 组装成品应用：探活 → 限流 → 额度 → 业务路由 → /api 404 → 静态托管。
 * 顺序本身就是约束：探活必须排在限流之前，否则额度一耗尽连探活都 429。
 */
export function createDemoAppHandle(options: DemoAppOptions = {}): DemoAppHandle {
  const clock = options.clock ?? systemDemoClock;
  const limiter = createDemoRateLimiter({
    limit: options.rateLimit?.limit,
    windowMs: options.rateLimit?.windowMs,
    trustProxy: options.trustProxy ?? false,
    clock,
  });
  const quota = createDailyQuotaGuard({
    limit: options.quota?.limit,
    clock,
    fallbackReplayId: options.quota?.fallbackReplayId,
  });

  const app = express();
  registerHealthEndpoint(app, {
    quota: () => quota.status(),
    version: options.version,
    startedAt: options.startedAt,
    clock,
  });
  app.use(limiter);
  app.use(quota);
  app.use(createApp(options.appOptions ?? {}));
  options.registerRoutes?.(app);
  mountApiNotFound(app);
  if (options.staticDir) mountStaticClient(app, options.staticDir);

  return { app, quota, limiter };
}

/** 只要 Express 实例时的便捷入口。 */
export function createDemoApp(options: DemoAppOptions = {}): Express {
  return createDemoAppHandle(options).app;
}

/** 环境变量读成非负整数；非法值直接落回默认值，避免演示站因一个错字起不来。 */
export function readDemoNonNegativeInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const trimmed = raw.trim();
  if (trimmed === "") return fallback;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 0) return fallback;
  return value;
}
