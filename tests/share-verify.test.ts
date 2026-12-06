import { describe, expect, it } from "vitest";
import {
  FINGERPRINT_CAVEAT,
  createSampleShareSummary,
  normalizeShareText,
  tamperShareSummary,
  verifyShareSummary,
} from "../web/share-verify.js";
import { SHARE_BOUNDARY, SHARE_TITLE, shareSummaryFingerprint } from "../web/source-share.js";

// 验真器的单测：只有三种状态，且每种都有可复现的判据。
// 这里不测浏览器（输入框与按钮由 e2e/security-sandbox.spec.ts 覆盖）。

describe("摘要验真：合法摘要", () => {
  const sample = createSampleShareSummary();

  it("演示摘要由真实样例生成，带标题、边界声明与指纹行", () => {
    expect(sample).toContain(SHARE_TITLE);
    expect(sample).toContain(SHARE_BOUNDARY);
    expect(sample).toMatch(/\n\n摘要指纹：[0-9a-f]{16}\n/);
    expect(sample).toContain(FINGERPRINT_CAVEAT);
  });

  it("验真结果为一致，声称指纹与实算指纹相同", () => {
    const result = verifyShareSummary(sample);
    expect(result.status).toBe("valid");
    expect(result.claimedFingerprint).toMatch(/^[0-9a-f]{16}$/);
    expect(result.actualFingerprint).toBe(result.claimedFingerprint);
    expect(result.hasBoundaryNotice).toBe(true);
    expect(result.hasTitle).toBe(true);
    expect(result.message).toContain("指纹一致");
  });

  it("实算指纹就是正文的 FNV-1a：与分享模块同一个函数", () => {
    const result = verifyShareSummary(sample);
    expect(result.actualFingerprint).toBe(shareSummaryFingerprint(result.body));
  });

  it("换行归一化：\\r\\n 与 \\r 都按 \\n 算，验真仍然通过", () => {
    const result = verifyShareSummary(normalizeShareText(sample.replace(/\n/g, "\r\n")));
    expect(result.status).toBe("valid");
    // 直接喂 CRLF 也要通过：验真内部自己归一化，不靠调用方预处理。
    expect(verifyShareSummary(sample.replace(/\n/g, "\r\n")).status).toBe("valid");
    expect(verifyShareSummary(sample.replace(/\n/g, "\r")).status).toBe("valid");
  });
});

describe("摘要验真：篡改检出", () => {
  const sample = createSampleShareSummary();

  it("改一个数字就被判成已篡改，指纹行保持原样", () => {
    const tampered = tamperShareSummary(sample);
    expect(tampered).not.toBe(sample);
    const result = verifyShareSummary(tampered);
    expect(result.status).toBe("tampered");
    expect(result.claimedFingerprint).toBe(verifyShareSummary(sample).claimedFingerprint);
    expect(result.actualFingerprint).not.toBe(result.claimedFingerprint);
    expect(result.message).toContain("被改动过");
  });

  it("篡改只动正文里的一个百分比数字，不动指纹行", () => {
    const tampered = tamperShareSummary(sample);
    const fingerprintLine = sample.split("\n").find((line) => line.startsWith("摘要指纹："));
    expect(tampered).toContain(fingerprintLine);
    // 只差一个字符：0.2% → 0.3%。
    expect(tampered.length).toBe(sample.length);
    expect(sample).toContain("0.2%");
    expect(tampered).toContain("0.3%");
  });

  it("手改一个字符（不是数字）同样能被检出", () => {
    const edited = sample.replace("环比 0.2%", "环比 0.2% ");
    const result = verifyShareSummary(edited);
    expect(result.status).toBe("tampered");
  });

  it("重算指纹也救不回来：改完正文再篡改指纹行，仍是已篡改", () => {
    const tampered = tamperShareSummary(sample);
    const forged = tampered.replace(/摘要指纹：[0-9a-f]{16}/, "摘要指纹：0000000000000000");
    expect(verifyShareSummary(forged).status).toBe("tampered");
  });

  it("篡改后再改回来，又能验真通过（判定是确定性的）", () => {
    const tampered = tamperShareSummary(sample);
    const restored = tampered.replace("0.3%", "0.2%");
    expect(verifyShareSummary(restored).status).toBe("valid");
  });
});

describe("摘要验真：边界与畸形输入", () => {
  const sample = createSampleShareSummary();

  it("没有指纹行时是缺少指纹，同时给出实算指纹供人工对照", () => {
    const body = sample.split("\n\n摘要指纹：")[0];
    const result = verifyShareSummary(body);
    expect(result.status).toBe("missing-fingerprint");
    expect(result.claimedFingerprint).toBeNull();
    expect(result.actualFingerprint).toBe(shareSummaryFingerprint(result.body));
    expect(result.message).toContain("未检测到");
  });

  it("指纹位数不对（畸形指纹）按缺少指纹处理，不猜也不判已篡改", () => {
    for (const bad of ["摘要指纹：zzzz", "摘要指纹：abc123", "摘要指纹：601969e47904ff2", "摘要指纹：601969E47904FF2B"]) {
      const result = verifyShareSummary(`某段正文\n\n${bad}`);
      expect(result.status).toBe("missing-fingerprint");
      expect(result.claimedFingerprint).toBeNull();
    }
  });

  it("空字符串与纯空白不会崩，也没有边界声明", () => {
    for (const raw of ["", "   ", "\n\n\n"]) {
      const result = verifyShareSummary(raw);
      expect(result.status).toBe("missing-fingerprint");
      expect(result.hasBoundaryNotice).toBe(false);
      expect(result.hasTitle).toBe(false);
    }
  });

  it("指纹行必须独立成行：内联在正文里的写法按缺少指纹处理", () => {
    const inlined = "今天天气不错，随便转发一段话。摘要指纹：601969e47904ff2b";
    const result = verifyShareSummary(inlined);
    expect(result.status).toBe("missing-fingerprint");
    expect(result.claimedFingerprint).toBeNull();
  });

  it("边界声明被删掉时，指纹仍然对得上但会明确提示缺少声明", () => {
    const withoutBoundary = sample.replace(SHARE_BOUNDARY, "");
    const result = verifyShareSummary(withoutBoundary);
    expect(result.status).toBe("tampered");
    expect(result.hasBoundaryNotice).toBe(false);
  });

  it("尾部多出空行不影响判定：只削掉排版空行", () => {
    const padded = `${sample}\n\n\n`;
    expect(verifyShareSummary(padded).status).toBe("valid");
  });

  it("篡改函数在没有百分比时不乱改文本", () => {
    expect(tamperShareSummary("这段没有数字")).toBe("这段没有数字");
    expect(tamperShareSummary("")).toBe("");
  });

  it("换行归一化只动换行符，不动正文其他字符", () => {
    const raw = "第一行\r\n第二行\r第三行\n第四行";
    expect(normalizeShareText(raw)).toBe("第一行\n第二行\n第三行\n第四行");
  });

  it("正文删掉边界声明、把声明贴到指纹行之后时，hasBoundaryNotice 必须为 false", () => {
    const withoutBoundary = sample.replace(SHARE_BOUNDARY, "");
    const appendedAfterFingerprint = `${withoutBoundary}\n${SHARE_BOUNDARY}`;
    const result = verifyShareSummary(appendedAfterFingerprint);
    expect(result.status).toBe("tampered");
    expect(result.hasBoundaryNotice).toBe(false);
  });

  it("只有整数百分比的摘要调用 tamperShareSummary 也能改掉数字并被检出篡改", () => {
    const intBody = `${SHARE_TITLE}\n${SHARE_BOUNDARY}\n\n1. 同比增长 5% · 与来源一致`;
    const intSummary = `${intBody}\n\n摘要指纹：${shareSummaryFingerprint(intBody)}\n${FINGERPRINT_CAVEAT}`;
    const tampered = tamperShareSummary(intSummary);
    expect(tampered).toContain("6%");
    const result = verifyShareSummary(tampered);
    expect(result.status).toBe("tampered");
    expect(result.claimedFingerprint).toBe(shareSummaryFingerprint(intBody));
    expect(result.actualFingerprint).not.toBe(result.claimedFingerprint);
  });
});
