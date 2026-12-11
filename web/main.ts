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
