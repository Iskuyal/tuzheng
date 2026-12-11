// 全页只挂一次的基础岛：只注入玻璃要的 CSS，不包头、不参与布局。
//
// 不挂 <GlassToaster />：它会顺带把 @ui-sdk 的两个无障碍播报区（role="status" 与 role="alert"）
// 注入 body。本项目不需要玻璃 toast（反馈走页面自己的 .settings-feedback 等），
// 而多出来的 role="alert" 会让既有 E2E 的 getByRole("alert") 变成多元素严格模式失败。
import { GlassStyles } from "../liquid-glass/glass-layer";

export function GlassShell() {
  return <GlassStyles />;
}

/** 给 Vue 的 App.vue：直接给一棵 React 元素，省掉 Vue 的 h() 类型摩擦。 */
export function glassShellElement() {
  return <GlassShell />;
}
