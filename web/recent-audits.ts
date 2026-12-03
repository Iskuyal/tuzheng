/**
 * 本机核验夹（仅存当前浏览器 localStorage 的纯文本摘要，不保存图片字节与任何 API 密钥）。
 *
 * 用于帮助媒体编辑与普通读者在刷新页面后仍能回看、复制或送入「摘要指纹验真器」复核最近核验过的条目。
 */

export const RECENT_AUDITS_STORAGE_KEY = "tuzheng.recent-source-audits.v1";
export const RECENT_AUDITS_MAX = 8;
const MAX_SUMMARY_LENGTH = 8000;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface RecentAuditRecord {
  fingerprint: string;
  savedAt: string;
  caption: string;
  primaryFinding: string;
  model: string;
  replayId: string | null;
  summaryText: string;
}

function defaultStorage(): StorageLike | null {
  try {
    const host = globalThis as { localStorage?: StorageLike };
    return host.localStorage ?? null;
  } catch {
    return null;
  }
}

export function extractSummaryFingerprint(summaryText: string): string {
  const normalized = summaryText.replace(/\r\n?/g, "\n");
  const matches = Array.from(normalized.matchAll(/^摘要指纹：([0-9a-f]{16})\s*$/gim));
  const last = matches[matches.length - 1];
  return last ? last[1].toLowerCase() : "";
}

function isValidRecord(entry: unknown): entry is RecentAuditRecord {
  if (!entry || typeof entry !== "object") return false;
  const record = entry as Record<string, unknown>;
  return (
    typeof record.fingerprint === "string"
    && /^[0-9a-f]{16}$/i.test(record.fingerprint)
    && typeof record.savedAt === "string"
    && typeof record.caption === "string"
    && typeof record.primaryFinding === "string"
    && typeof record.model === "string"
    && (record.replayId === null || typeof record.replayId === "string")
    && typeof record.summaryText === "string"
    && record.summaryText.length > 0
    && record.summaryText.length <= MAX_SUMMARY_LENGTH
  );
}

export function loadRecentAudits(storage: StorageLike | null = defaultStorage()): RecentAuditRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_AUDITS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidRecord).slice(0, RECENT_AUDITS_MAX);
  } catch {
    return [];
  }
}

export function saveRecentAudit(
  record: Omit<RecentAuditRecord, "fingerprint" | "savedAt"> & { fingerprint?: string; savedAt?: string },
  storage: StorageLike | null = defaultStorage(),
): RecentAuditRecord[] {
  const fingerprint = (record.fingerprint || extractSummaryFingerprint(record.summaryText)).toLowerCase();
  const existing = loadRecentAudits(storage);
  if (!/^[0-9a-f]{16}$/.test(fingerprint) || !record.summaryText.trim()) return existing;

  const entry: RecentAuditRecord = {
    fingerprint,
    savedAt: record.savedAt ?? new Date().toISOString().slice(0, 16).replace("T", " "),
    caption: record.caption.trim().slice(0, 400),
    primaryFinding: record.primaryFinding.trim().slice(0, 260),
    model: record.model.trim().slice(0, 120),
    replayId: record.replayId,
    summaryText: record.summaryText.slice(0, MAX_SUMMARY_LENGTH),
  };

  const next = [entry, ...existing.filter((item) => item.fingerprint !== fingerprint)].slice(0, RECENT_AUDITS_MAX);
  if (storage) {
    try {
      storage.setItem(RECENT_AUDITS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // 隐私模式或配额不足时静默保留内存列表，不中断主流程。
    }
  }
  return next;
}

export function removeRecentAudit(
  fingerprint: string,
  storage: StorageLike | null = defaultStorage(),
): RecentAuditRecord[] {
  const next = loadRecentAudits(storage).filter((item) => item.fingerprint !== fingerprint);
  if (storage) {
    try {
      if (next.length === 0) storage.removeItem(RECENT_AUDITS_STORAGE_KEY);
      else storage.setItem(RECENT_AUDITS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // 忽略只读存储异常。
    }
  }
  return next;
}

export function clearRecentAudits(storage: StorageLike | null = defaultStorage()): RecentAuditRecord[] {
  if (storage) {
    try {
      storage.removeItem(RECENT_AUDITS_STORAGE_KEY);
    } catch {
      // 忽略只读存储异常。
    }
  }
  return [];
}
