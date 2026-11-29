import "dotenv/config";
import express from "express";
import path from "node:path";
import { DEFAULT_API_PORT, portInUseHint, resolvePort } from "../shared/ports.js";
import { createApp } from "./app.js";
import {
  createDailyQuotaGuard,
  createDemoRateLimiter,
  mountStaticClient,
  registerHealthEndpoint,
} from "./public-demo.js";

/**
 * 公网在线演示的生产入口。
 *
 * 与 server/index.ts 的差别只有三处：可绑定非回环地址、前面多了演示防护中间件、
 * 后面多了静态产物托管。API 路由本身仍然原样复用 createApp()。
 */

const resolved = resolvePort(process.env.PORT, DEFAULT_API_PORT, "API 端口（PORT）");
if (!resolved.ok) {
  console.error(`[serve-prod] ${resolved.message}`);
  process.exit(1);
}

const port = resolved.port;
const host = process.env.HOST?.trim() || "127.0.0.1";
const publicDemo = process.env.PUBLIC_DEMO_MODE?.trim() === "true";
const configSource = process.env.MODEL_CONFIG_SOURCE?.trim() || "file";

function isLoopbackBind(value: string): boolean {
  const normalized = value.toLowerCase();
  return (
    normalized === "localhost" ||
    normalized === "::1" ||
    normalized === "[::1]" ||
    normalized === "127.0.0.1" ||
    normalized.startsWith("127.")
  );
}

const loopbackOnly = isLoopbackBind(host);

// 密钥安全铁律：一旦绑到公网地址，配置必须来自只读环境变量。
// 否则任何访问者都能打开设置页替换模型地址与密钥，站点会变成一台公共网关。
if (!loopbackOnly && configSource !== "env") {
  console.warn(
    `[serve-prod] 警告：正在监听 ${host}（非回环地址），但 MODEL_CONFIG_SOURCE=${configSource}。` +
      "公网演示必须设置 MODEL_CONFIG_SOURCE=env，让模型配置从只读环境变量读取；" +
      "当前配置含有可写的本机设置页入口，请不要在这个状态下对外暴露。",
  );
} else if (publicDemo && configSource !== "env") {
  console.warn(
    "[serve-prod] 警告：PUBLIC_DEMO_MODE=true 但 MODEL_CONFIG_SOURCE 不是 env。" +
      "公网演示依赖只读的环境模型配置，请设置 MODEL_CONFIG_SOURCE=env 并补齐 MODEL_PROVIDER / MODEL_BASE_URL / MODEL_NAME / MODEL_API_KEY。",
  );
}

const quotaGuard = createDailyQuotaGuard();

const app = express();
app.disable("x-powered-by");

// 1. 健康检查最先注册：它是唯一必须在任何防护之前就可达的接口。
registerHealthEndpoint(app, () => ({
  quotaRemaining: publicDemo ? quotaGuard.remaining() : null,
  mode: publicDemo ? "public-demo" : "local",
}));

// 2. 演示防护：先按 IP 限流，再按全站日配额，两者都只拦高成本模型路径。
if (publicDemo) {
  app.use(createDemoRateLimiter());
  app.use(quotaGuard.middleware);
}

// 3. 复用全部既有 API 路由；createApp() 返回的是完整的 express() 应用，可直接当中间件挂载。
app.use(createApp());

// 4. 最后托管前端产物与 SPA 回退（内部保证 /api/* 不会被吞成 HTML）。
mountStaticClient(app, path.resolve("dist/client"));

// 不要用 app.listen 的回调写启动日志：Express 5 会把该回调同时注册成 error 处理器，
// 端口被占用时也会执行，于是打印「已启动」却并没有在监听。改监听 http.Server 事件。
const server = app.listen(port, host);

server.on("listening", () => {
  console.log(`图证服务端已启动：http://${host}:${port}`);
  console.log(`运行模式：${publicDemo ? "public-demo（公网演示防护已启用）" : "local（本机）"}`);
  console.log(`模型配置来源：${configSource === "env" ? "env（只读环境变量）" : "file（本机设置文件）"}`);
  if (publicDemo) {
    const limit = quotaGuard.limit();
    const quotaLabel = limit === 0 ? "0（纯静态演示：仅回放与图内确定性核验）" : String(limit);
    console.log(`今日剩余额度：${quotaGuard.remaining()}/${quotaLabel}；日期边界：Asia/Shanghai（${quotaGuard.dateKey()}）`);
  }
});

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(`[serve-prod] ${portInUseHint("API 端口", port)}`);
    process.exit(1);
  }
  console.error(`[serve-prod] 服务端启动失败：${error.message}`);
  process.exit(1);
});
