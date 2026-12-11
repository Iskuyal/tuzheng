import "dotenv/config";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { DEFAULT_API_PORT, DEFAULT_WEB_PORT, resolvePort } from "../shared/ports.js";

const apiPort = resolvePort(process.env.PORT, DEFAULT_API_PORT, "API 端口（PORT）");
if (!apiPort.ok) throw new Error(apiPort.message);
const webPort = resolvePort(process.env.WEB_PORT, DEFAULT_WEB_PORT, "网页端口（WEB_PORT）");
if (!webPort.ok) throw new Error(webPort.message);

export default defineConfig({
  root: "web",
  // Vue 是宿主；liquid-glass 的组件是逐字安装的 React 19 源码，所以同一个构建里也要有 React。
  // Tailwind 只为玻璃与 island 目录生成类名（见 web/glass.css 的 source(none) + @source）。
  plugins: [vue(), react(), tailwindcss()],
  resolve: {
    alias: {
      // liquid-glass 的组件按 @/components/liquid-glass/... 互相引用。
      "@": fileURLToPath(new URL("../web", import.meta.url)),
    },
  },
  server: {
    host: "127.0.0.1",
    port: webPort.port,
    // 端口固定：被占用时直接失败并提示，不再静默换到 5174——README、演示脚本与编辑器配置都写着 5173。
    strictPort: true,
    // 编辑器/自动化工具改文件时先写同目录下的 .*.tmpdir/*.tmp 再原子替换。
    // Windows 上 chokidar 监听到这些临时文件会抛 EBUSY，直接把整个 dev server 杀掉，
    // 表现为改到一半页面突然连不上。这里忽略它们，只监听真实产物。
    watch: {
      ignored: ["**/.*.tmpdir/**", "**/*.tmp"],
    },
    proxy: {
      "/api": `http://127.0.0.1:${apiPort.port}`,
    },
  },
  build: {
    outDir: "../dist/client",
    emptyOutDir: true,
  },
});
