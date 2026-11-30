/**
 * 公网演示健康探针与当日额度解析（对接 server/public-demo.ts 的 GET /api/health）。
 *
 * 本地开发环境没有挂载 /api/health，返回 404 时静默返回 null，组件不渲染任何提示；
 * 公网演示环境返回 200 时展示当日剩余额度，并在耗尽时高亮提示所有免 Key 能力仍可用。
 */

export interface DemoHealthStatus {
  status: "ok";
  uptimeSeconds: number;
  quota: {
    remaining: number;
    limit: number;
  };
  version: string;
}

/** 严格解析 /api/health JSON：任何缺项、类型错误或非 ok 状态一律返回 null。 */
export function parseDemoHealth(payload: unknown): DemoHealthStatus | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  if (record.status !== "ok") return null;
  if (typeof record.version !== "string" || !record.version.trim()) return null;

  const quota = record.quota;
  if (!quota || typeof quota !== "object" || Array.isArray(quota)) return null;
  const q = quota as Record<string, unknown>;
  if (typeof q.remaining !== "number" || !Number.isFinite(q.remaining) || q.remaining < 0) return null;
  if (typeof q.limit !== "number" || !Number.isFinite(q.limit) || q.limit <= 0) return null;

  const uptimeSeconds = typeof record.uptimeSeconds === "number" && Number.isFinite(record.uptimeSeconds) && record.uptimeSeconds >= 0
    ? Math.floor(record.uptimeSeconds)
    : 0;

  return {
    status: "ok",
    uptimeSeconds,
    quota: {
      remaining: Math.floor(q.remaining),
      limit: Math.floor(q.limit),
    },
    version: record.version.trim(),
  };
}

/** 读取 /api/health；本地 dev 返回 404 或断网时静默返回 null，不向页面抛错。 */
export async function fetchDemoHealth(fetchImpl: typeof fetch = fetch): Promise<DemoHealthStatus | null> {
  try {
    const response = await fetchImpl("/api/health", { method: "GET", cache: "no-store" });
    if (!response.ok) return null;
    const payload = await response.json().catch(() => null);
    return parseDemoHealth(payload);
  } catch {
    return null;
  }
}
