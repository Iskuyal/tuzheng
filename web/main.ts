import { createApp } from "vue";
import App from "./App.vue";
import router from "./router";
// 玻璃的 Tailwind 层必须排在自建令牌层之前：它只有 theme 与 utilities，没有 preflight。
import "./glass.css";
import "./apple-system.css";
import "./style.css";
import "./apple-system.css";
import "./evidence-room.css";
import "./evidence-room-workspaces.css";

createApp(App).use(router).mount("#app");

// 系统主题切换时，屏幕外的玻璃宿主不会立即重绘，旧的 data-glass-tone 会把
// 文字颜色锁在上一套配色里（浅色底上残留白字）。先清掉旧色调，屏幕内的宿主
// 会在引擎下一帧重绘时写回新色调，屏幕外的宿主走 dark: 兜底类名。
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  document.querySelectorAll("[data-glass-host][data-glass-tone]").forEach((host) => {
    host.removeAttribute("data-glass-tone");
  });
});
