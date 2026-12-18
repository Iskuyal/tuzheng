// Playwright 提供隔离的 LOCALAPPDATA。沿用本机 API 语义，不引入公网额度和限流。
import { resolve } from "node:path";
import { accessSync } from "node:fs";
import { createApp } from "../dist/server/server/app.js";
import { mountStaticClient } from "../dist/server/server/public-demo.js";

if (process.env.MODEL_CONFIG_SOURCE !== "file"
    || process.env.LOCALAPPDATA !== resolve(".cache/playwright/isolated-localappdata")) {
  throw new Error("请通过 Playwright 使用隔离配置启动测试服务。");
}
accessSync("dist/client/index.html");
const app = createApp();
mountStaticClient(app, "dist/client");
app.listen(5173, "127.0.0.1");
