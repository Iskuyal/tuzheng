import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";

const useBuild = process.env.E2E_BUILT === "1";
const baseURL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:5173";

/**
 * 隔离本机 Windows LocalAppData 与外部环境变量，确保 E2E 启动的服务端处于无密钥安全态，
 * 既防止测试意外打到真实收费模型，也让 /api/source-audit/investigate/stream 稳定回退到打桩端点。
 */
const isolatedWebServerEnv: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) {
  if (typeof value === "string") isolatedWebServerEnv[key] = value;
}
isolatedWebServerEnv.LOCALAPPDATA = resolve(process.cwd(), ".cache/playwright/isolated-localappdata");
isolatedWebServerEnv.MODEL_CONFIG_SOURCE = "file";

export default defineConfig({
  testDir: "../e2e",
  outputDir: "../.cache/playwright/test-results",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  // CI 的 Windows runner 单 worker 全量 e2e 超过 20 分钟作业上限；各用例只通过页面路由打桩、不写共享设置，按 3 worker 并行。
  workers: process.env.CI ? 3 : 1,
  reporter: [["list"]],
  use: {
    baseURL,
    // 使用系统自带 Edge，避免额外下载浏览器；没有 Edge 时可用 npx playwright install chromium 并去掉这一行。
    channel: "msedge",
    trace: "retain-on-failure",
    // CI 的 windows-latest 无硬件 GPU，headless Edge 会回落到软件 WebGL2（SwiftShader/WARP），
    // 多岛液态玻璃着色器与 dom-snapshot 会拖慢每次页面加载至 30–120 秒并导致 20 分钟超时。
    // CI 下禁用 WebGL，使 liquid-glass/engine.ts 按既定设计回退为纯 CSS 玻璃样式，DOM、排版与交互断言保持不变。
    launchOptions: process.env.CI
      ? { args: ["--disable-gpu", "--disable-webgl", "--disable-webgl2"] }
      : undefined,
  },
  projects: [
    { name: "320px", use: { viewport: { width: 320, height: 640 } } },
    { name: "390px", use: { viewport: { width: 390, height: 844 } } },
    // 桌面宽度不在本任务的窄屏验收范围内，但它正是操作区重叠缺陷出现的宽度，保留一条回归防线。
    { name: "1280px", use: { viewport: { width: 1280, height: 900 } } },
  ],
  webServer: {
    cwd: process.cwd(),
    // CI 已完成构建，直接使用产物，避免三个 worker 同时触发 Vite 冷编译。
    command: useBuild ? "node scripts/serve-e2e.mjs" : "npm run dev",
    url: useBuild ? "http://127.0.0.1:5173/api/samples" : "http://127.0.0.1:5173",
    reuseExistingServer: !useBuild,
    timeout: 120_000,
    env: isolatedWebServerEnv,
  },
});
