import type { Locator } from "@playwright/test";

/** 预置样例 id → 页面显示名（GlassSelect 的选项按显示名渲染）。 */
export const SAMPLE_NAMES: Record<string, string> = {
  conflict: "增长说法对不上",
  consistent: "标题与数字相符",
  unclear: "关键数字看不清",
  "multi-claims": "多项主张图内核对",
  "cross-a-revenue": "跨图基准：营业收入 25%",
  "cross-b-consistent": "跨图对照：说法对得上",
  "cross-b-conflict": "跨图对照：说法对不上",
  "cross-b-scope-mismatch": "跨图对照：范围不同",
  "axis-zero-based": "纵轴从零开始",
  "axis-truncated": "纵轴截断放大差异",
  "axis-unknown-start": "纵轴刻度看不清",
};

/** 打开 liquid-glass 的 GlassSelect 触发器（role=combobox），点选当前可见列表里文本完全一致的选项。 */
export async function pickGlassOption(trigger: Locator, label: string): Promise<void> {
  await trigger.click();
  await trigger.page().getByRole("option", { name: label, exact: true }).filter({ visible: true }).first().click();
}

/** 按预置样例 id 选择。 */
export async function pickSample(trigger: Locator, id: string): Promise<void> {
  await pickGlassOption(trigger, SAMPLE_NAMES[id] ?? id);
}

/** 按选项内部值（value）点选当前可见列表里的选项。 */
export async function pickGlassValue(trigger: Locator, value: string): Promise<void> {
  await trigger.click();
  await trigger.page().locator(`[data-glass-value="${value}"]:visible`).first().click();
}

/** 打开下拉，读出当前可见选项的显示文案，再按 Escape 收起。 */
export async function glassOptionTexts(trigger: Locator): Promise<string[]> {
  await trigger.click();
  const options = trigger.page().getByRole("option").filter({ visible: true });
  await options.first().waitFor();
  const texts = (await options.allInnerTexts()).map((text) => text.trim());
  await trigger.page().keyboard.press("Escape");
  return texts;
}

/** 打开下拉，按内部值读出该选项的显示文案，再按 Escape 收起。 */
export async function glassOptionLabelByValue(trigger: Locator, value: string): Promise<string> {
  await trigger.click();
  const option = trigger.page().locator(`[data-glass-value="${value}"]:visible`).first();
  const text = (await option.innerText()).trim();
  await trigger.page().keyboard.press("Escape");
  return text;
}
