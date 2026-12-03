import request from "supertest";
import { describe, expect, it } from "vitest";
import archived from "../docs/evidence/product-live-demo-2026-10-13/source-result.json" with { type: "json" };
import archivedOct16 from "../docs/evidence/formal-demo-2026-10-16-round1/browser-product-responses.json" with { type: "json" };
import { createApp } from "../server/app.js";

describe("来源核验历史回放", () => {
  it("不读取模型配置也能返回完整归档结果", async () => {
    let settingsReads = 0;
    const app = createApp({
      settingsStore: {
        read: async () => {
          settingsReads += 1;
          throw new Error("历史回放不应读取模型配置");
        },
        write: async () => {},
      },
    });

    const response = await request(app).get("/api/source-audit/replay").expect(200);
    expect(settingsReads).toBe(0);

    const replay = response.body.replay;
    expect(replay.meta).toMatchObject({
      id: "product-live-2026-10-13",
      recordedAt: "2026-10-13",
      baseCommit: "8a89374ada8a78ab8088c8fc9ccf09d05faebc07",
      model: "deepseek/deepseek-v4.1-flash",
      requestCount: 4,
      imageUrl: "/samples/cpi-2025-12.png",
    });
    expect(replay.meta.resultSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(replay.caption).toBe("比上月上涨 0.8%");
    expect(replay.result.model).toBe("deepseek/deepseek-v4.1-flash");
    expect(replay.result.claims).toHaveLength(3);
    expect(replay.result.trace).toHaveLength(5);
    expect(replay.result.unresolvedItems.length).toBeGreaterThan(0);
    expect(replay.result.stopReason).toContain("汇总");
    // 内置回放必须与归档逐字段一致，避免手工转写漂移。
    expect(replay.result).toEqual(archived.investigation);
  });

  it("未知回放编号返回 404，不读取模型配置", async () => {
    let settingsReads = 0;
    const app = createApp({
      settingsStore: {
        read: async () => {
          settingsReads += 1;
          throw new Error("历史回放不应读取模型配置");
        },
        write: async () => {},
      },
    });

    const response = await request(app).get("/api/source-audit/replay?id=missing").expect(404);
    expect(response.body.error.code).toBe("REPLAY_NOT_FOUND");
    expect(settingsReads).toBe(0);
  });

  it("回放清单接口返回全部归档元数据，不读取模型配置", async () => {
    let settingsReads = 0;
    const app = createApp({
      settingsStore: {
        read: async () => {
          settingsReads += 1;
          throw new Error("历史回放清单不应读取模型配置");
        },
        write: async () => {},
      },
    });

    const response = await request(app).get("/api/source-audit/replays").expect(200);
    expect(settingsReads).toBe(0);
    expect(Array.isArray(response.body.replays)).toBe(true);
    expect(response.body.replays).toHaveLength(4);
    expect(response.body.replays[0]).toMatchObject({
      id: "product-live-2026-10-13",
      imageUrl: "/samples/cpi-2025-12.png",
      resultSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(response.body.replays.map((item: { id: string }) => item.id)).toEqual([
      "product-live-2026-10-13",
      "formal-demo-2026-10-16-inference",
      "formal-demo-2026-10-16-supplement",
      "formal-demo-2026-10-16-out-of-scope",
    ]);
  });

  it("三份 2026-10-16 多场景历史回放与原归档逐字段一致且不读模型配置", async () => {
    let settingsReads = 0;
    const app = createApp({
      settingsStore: {
        read: async () => {
          settingsReads += 1;
          throw new Error("历史回放不应读取模型配置");
        },
        write: async () => {},
      },
    });

    const cases = [
      { id: "formal-demo-2026-10-16-inference", archiveIndex: 2 },
      { id: "formal-demo-2026-10-16-supplement", archiveIndex: 4 },
      { id: "formal-demo-2026-10-16-out-of-scope", archiveIndex: 5 },
    ] as const;

    for (const entry of cases) {
      const response = await request(app).get(`/api/source-audit/replay?id=${entry.id}`).expect(200);
      expect(response.body.replay.meta.id).toBe(entry.id);
      expect(response.body.replay.result).toEqual(archivedOct16[entry.archiveIndex].body.investigation);
    }
    expect(settingsReads).toBe(0);
  });
});
