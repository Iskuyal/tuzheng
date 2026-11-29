# W3-X 浏览器右键「用图证核验」扩展原型（金点子 4 · Manifest V3 · 0 模型调用开发期）

分支：`feat/nf-browser-extension`（工作树 `D:/tuzheng-ext`，已从 main `6cbbdb6` 切出，node_modules 已就位）

## 为什么这条能做
全仓 `contextMenus` / `manifest_version` / `chrome.runtime` **零命中**，`extension/` 目录不存在 —— 新目录不会撞任何现有文件。服务端 `POST /api/audit/image`（server/app.ts:316，multer `upload.single("image")`）已经存在，扩展只需把图片 POST 过去。

## Owned（只准新建这些）
- `extension/manifest.json`
- `extension/background.js`（service worker：contextMenus + fetch 转发）
- `extension/content.js`（在页面里注入结果卡片）
- `extension/panel.css`（卡片样式，直接注入页面）
- `extension/README.md`（安装步骤 + 演示脚本）
- `docs/evidence/national-finals-2026/07-browser-extension/README.md`（实验记录，照抄 `docs/evidence/national-finals-2026/04-rag/README.md` 骨架）
- `tests/extension-contract.test.ts`（新建：纯 Node 单测，校验 manifest 合法性与消息契约，**不启动浏览器**）
- `.scratch/national-finals-upgrade/TODO.md`（仅回写状态行）

## 严禁
- 任何既有文件，包括 12 个冻结锁文件、`package.json`、`server/**`、`shared/**`、`web/**`、`config/**`、`e2e/**`
- 不引入任何 npm 依赖；`extension/` 只用浏览器原生 API

## 功能要求
1. **manifest.json**：MV3，`manifest_version: 3`，`permissions: ["contextMenus", "scripting", "activeTab", "storage"]`，`host_permissions` 显式列出 `http://127.0.0.1:5173/*`、`http://127.0.0.1:8787/*`（默认 API 端口，写成占位说明让用户改），`background.service_worker: "background.js"`，`content_scripts` 匹配 `<all_urls>` 但只在收到消息时渲染。`name` 用「图证 · 右键核验」，`version` 从 `0.1.0` 起。
2. **background.js**：`chrome.runtime.onInstalled` 注册右键菜单 `id: "tuzheng-verify"`，`contexts: ["image"]`，标题「用图证核验这张图」。点击后 `chrome.tabs.sendMessage` 让 content 抓 `srcUrl`；background 用 `fetch(srcUrl)` → `Blob` → `FormData` 字段名必须是 `image`（服务端 `upload.single("image")`）POST 到 `{API_BASE}/api/audit/image`。`API_BASE` 从 `chrome.storage.sync` 读，缺省 `http://127.0.0.1:8787`。**服务端没配密钥时返回 503 `MODEL_NOT_CONFIGURED`**，此时卡片必须显示「服务端未配置模型密钥：请先在设置页填写，或改用内置样例」，并给出「打开图证设置页」按钮 —— 不许静默失败。
3. **content.js**：收到结果注入一张固定右下角的卡片（shadow DOM 隔离，避免污染宿主页面样式）。卡片包含：状态标签（`图内矛盾` / `图内一致` / `需要确认`，取自 `result.status` 或 `result.observation` 对应字段）、主张列表、每条主张的 `evidenceText`、以及「在图证工作台打开」按钮（`{APP_BASE}/audit`）。关闭按钮 + `Esc` 可关。`aria-live="polite"` 播报结论。
4. **错误路径全覆盖**：图片太大（>5MB 前端先拦，文案「图片超过 5 MB」）、跨域取图失败（提示「该图来自受限站点，可先另存再上传」）、网络失败、400/415/503/504 各自可读文案。
5. **README.md**（extension/）：3 步安装（打开 `edge://extensions` 或 `chrome://extensions` → 开启开发者模式 → 加载已解压的扩展程序 → 选 `extension/` 目录）、如何改 API 端口、演示脚本（在哪个新闻页面右键、预期看到什么）。**必须写明这是原型，需要本地服务在跑**。

## 验收命令（全部必须实跑通过）
```bash
cd /d/tuzheng-ext
npm run typecheck
npx vitest run --config config/vitest.config.ts tests/extension-contract.test.ts
npm test
npm run build
npm run docs:check
git status --porcelain   # 只能出现 owned 列表里的文件
```
另外**必须自测 manifest 可被解析**：`node -e "const m=require('./extension/manifest.json'); console.log(m.manifest_version, m.background.service_worker, m.permissions.join(','))"` 输出 `3 background.js contextMenus,scripting,activeTab,storage`。

## 完成标准
- `extension/manifest.json` 是合法 MV3，无多余权限（不申请 `<all_urls>` 的 host_permissions，只申请服务端两个端口）
- 单测覆盖：manifest 字段契约、消息名常量、错误码到中文文案的映射表
- docs:check 通过
- 提交并回写 TODO.md 第 5 节 W3-X 行（状态 completed + 分支 + SHA + 门禁结果 + 一句「演示前需本地服务在跑」）
