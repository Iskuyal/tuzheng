/**
 * 公网演示进程入口：把 dist/client 与受保护的服务端挂到同一个端口上。
 *
 * 与 server/index.ts 的分工：index.ts 是本地开发入口（只监听 127.0.0.1、不托管前端、不设额度），
 * 本文件才是「放到公网」的入口——静态托管 + 限流 + 每日额度 + /api/health 探活。
 */
import "dotenv/config";
import path from "node:path";
import { DEFAULT_API_PORT, portInUseHint, resolvePort } from "../shared/ports.js";
import { createModelSettingsStore, settingsSource, type ModelSettingsStore } from "./model-settings.js";
import { createDemoAppHandle } from "./public-demo.js";
import { SourceSessionStore } from "./source-sessions.js";

const DEFAULT_PUBLIC_HOST = "0.0.0.0";
const STATIC_DIR_NAME = "dist/client";

function resolvePortOrExit(): number {
  // 公网演示优先用 PUBLIC_DEMO_PORT，其次沿用 API_PORT，最后回落到默认端口。
  const raw = process.env.PUBLIC_DEMO_PORT ?? process.env.API_PORT ?? process.env.PORT;
  const resolved = resolvePort(raw, DEFAULT_API_PORT, "公网演示端口（PUBLIC_DEMO_PORT / API_PORT）");
  if (!resolved.ok) {
    console.error(`[public-demo] ${resolved.message}`);
    process.exit(1);
  }
  return resolved.port;
}

function isLoopbackBindHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (normalized === "localhost" || normalized === "::1" || normalized === "::ffff:127.0.0.1") return true;
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(normalized);
}

/** 配置源只在启动时判定一次：非回环监听且非 env 默认拒绝启动，避免暴露本机可写密钥配置。 */
function resolveSettingsStore(host: string): ModelSettingsStore {
  const requested = process.env.MODEL_CONFIG_SOURCE?.trim() || "file";
  const allowUnsafeFile = process.env.PUBLIC_DEMO_ALLOW_FILE_CONFIG?.trim().toLowerCase() === "true";
  let store: ModelSettingsStore;
  try {
    store = createModelSettingsStore();
  } catch (error) {
    console.error(`[public-demo] 模型配置源初始化失败：${(error as Error).message}`);
    process.exit(1);
  }
  const { source } = settingsSource(store);
  if (source !== "env") {
    if (!isLoopbackBindHost(host) && !allowUnsafeFile) {
      console.error("[public-demo] 拒绝启动：非回环地址（" + host + "）禁止使用可写文件配置源（" + source + "）。");
      console.error("  请设置 MODEL_CONFIG_SOURCE=env 并通过环境变量提供模型四件套，");
      console.error("  或仅监听 127.0.0.1 进行本机预演（详见 docs/DEPLOY-PUBLIC-DEMO.md）。");
      process.exit(1);
    }
    console.warn("=========================================================");
    console.warn("  [public-demo] 警告：MODEL_CONFIG_SOURCE 不是 env，当前模型配置来源是「" + source + "」。");
    console.warn("  公网部署必须设置 MODEL_CONFIG_SOURCE=env，并只用环境变量提供");
    console.warn("  MODEL_PROVIDER / MODEL_BASE_URL / MODEL_NAME / MODEL_API_KEY，");
    console.warn("  否则 API Key 会落在本机配置文件里。详见 docs/DEPLOY-PUBLIC-DEMO.md。");
    console.warn("=========================================================");
  }
  if (requested !== "env") {
    console.warn("[public-demo] 提醒：MODEL_CONFIG_SOURCE 建议显式写成 env，当前值是「" + requested + "」。");
  }
  return store;
}

const port = resolvePortOrExit();
const host = process.env.PUBLIC_DEMO_HOST?.trim() || DEFAULT_PUBLIC_HOST;
// dist/client 由 vite 产出：启动目录必须是仓库根，与 npm run build 的工作目录一致。
const staticDir = process.env.PUBLIC_DEMO_STATIC_DIR?.trim() || path.resolve(process.cwd(), STATIC_DIR_NAME);
const trustProxy = process.env.TRUST_PROXY?.trim().toLowerCase() === "true";

const settingsStore = resolveSettingsStore(host);
const sessionStore = new SourceSessionStore();

// 流式调查路由已由 createApp() 自己挂载（server/app.ts）；这里再挂一次会让同一路由注册两次。
const handle = createDemoAppHandle({
  appOptions: { settingsStore, sessionStore },
  trustProxy,
  staticDir,
});

// 不要把启动日志写进 app.listen 的回调：Express 5 会把回调注册成 error 处理器，
// 端口被占用时也会执行，于是出现「打印了已启动、实际没在监听」的僵尸进程。
const server = handle.app.listen(port, host);

server.on("listening", () => {
  console.log(`图证公网演示已启动：http://${host}:${port}`);
  console.log(`静态目录：${staticDir}`);
  console.log(`探活地址：http://${host}:${port}/api/health`);
  const status = handle.quota.status();
  console.log(
    `每日额度：${status.limit === 0 ? "0（纯静态演示，高成本接口全部降级为历史回放）" : `${status.limit} 次`}`
  );
  console.log(`代理头信任（TRUST_PROXY）：${trustProxy ? "开启，按 X-Forwarded-For 最右公网跳限流" : "关闭，按连接地址限流"}`);
  console.log("提示：本进程只打印端口、额度与配置来源，不会回显任何密钥或模型地址。");
});

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(`[public-demo] ${portInUseHint("公网演示端口", port)}`);
    process.exit(1);
  }
  console.error(`[public-demo] 启动失败：${error.message}`);
  process.exit(1);
});
