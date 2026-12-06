import { describe, expect, it } from "vitest";
import {
  RECENT_AUDITS_MAX,
  RECENT_AUDITS_STORAGE_KEY,
  clearRecentAudits,
  extractSummaryFingerprint,
  loadRecentAudits,
  removeRecentAudit,
  saveRecentAudit,
  type StorageLike,
} from "../web/recent-audits.js";

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
  };
}

function fakeSummary(hex: string, body = "图证摘要正文"): string {
  return `${body}\n\n摘要指纹：${hex}\n（指纹用于比对摘要正文，不证明内容正确或发布者身份。）`;
}

describe("本机核验夹存储 recent-audits", () => {
  it("按指纹去重、最新置顶且最多保留 8 条纯文本摘要", () => {
    const store = memoryStorage();
    for (let index = 0; index < RECENT_AUDITS_MAX + 3; index += 1) {
      const hex = index.toString(16).padStart(16, "0");
      saveRecentAudit({
        caption: `配文 ${index}`,
        primaryFinding: `发现 ${index}`,
        model: "stub-model",
        replayId: null,
        summaryText: fakeSummary(hex),
      }, store);
    }

    const loaded = loadRecentAudits(store);
    expect(loaded).toHaveLength(RECENT_AUDITS_MAX);
    expect(loaded[0].caption).toBe(`配文 ${RECENT_AUDITS_MAX + 2}`);

    const duplicateHex = (RECENT_AUDITS_MAX + 1).toString(16).padStart(16, "0");
    saveRecentAudit({
      caption: "更新后的配文",
      primaryFinding: "更新后的发现",
      model: "stub-model",
      replayId: "replay-1",
      summaryText: fakeSummary(duplicateHex),
    }, store);

    const deduped = loadRecentAudits(store);
    expect(deduped).toHaveLength(RECENT_AUDITS_MAX);
    expect(deduped[0].fingerprint).toBe(duplicateHex);
    expect(deduped[0].caption).toBe("更新后的配文");
  });

  it("支持按指纹删除、一键清空以及损坏 JSON 容错", () => {
    const store = memoryStorage();
    store.setItem(RECENT_AUDITS_STORAGE_KEY, "{not valid json");
    expect(loadRecentAudits(store)).toEqual([]);

    const hex = "0123456789abcdef";
    expect(extractSummaryFingerprint(fakeSummary(hex))).toBe(hex);
    saveRecentAudit({
      caption: "比上月上涨 0.8%",
      primaryFinding: "与来源不一致",
      model: "claude",
      replayId: "product-live-2026-10-13",
      summaryText: fakeSummary(hex),
    }, store);
    expect(loadRecentAudits(store)).toHaveLength(1);

    removeRecentAudit(hex, store);
    expect(loadRecentAudits(store)).toEqual([]);
    expect(store.getItem(RECENT_AUDITS_STORAGE_KEY)).toBeNull();

    saveRecentAudit({
      caption: "条目 2",
      primaryFinding: "结论 2",
      model: "claude",
      replayId: null,
      summaryText: fakeSummary("fedcba9876543210"),
    }, store);
    expect(clearRecentAudits(store)).toEqual([]);
    expect(loadRecentAudits(store)).toEqual([]);
  });
});
