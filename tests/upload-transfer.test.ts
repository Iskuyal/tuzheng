import { describe, expect, it } from "vitest";
import { queueSourceUpgrade, takeSourceUpgrade } from "../web/upload-transfer.js";

describe("图内检查升级至来源核验的一次性交接", () => {
  it("queueSourceUpgrade 写入后只被 takeSourceUpgrade 消费一次", () => {
    const file = new File([new Uint8Array([137, 80, 78, 71])], "chart.png", { type: "image/png" });
    queueSourceUpgrade({
      file,
      caption: "2025年营收增长40%",
      note: "已带入图表与主张",
    });

    const first = takeSourceUpgrade();
    expect(first).not.toBeNull();
    expect(first?.file.name).toBe("chart.png");
    expect(first?.caption).toBe("2025年营收增长40%");
    expect(first?.note).toBe("已带入图表与主张");

    expect(takeSourceUpgrade()).toBeNull();
  });
});
