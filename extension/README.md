# 图证 · 右键核验（浏览器扩展原型）

Chrome / Edge 的 Manifest V3 扩展：在网页任意一张图片上右键 → **用图证核验这张图**，
扩展把这张图发给本机图证服务端的 `POST /api/audit/image`，把读回的读数与图内文字依据
摆成右下角一张卡片，并给出「在图证工作台打开」的入口。

这个扩展只做**搬运与展示**，不做判断：结论必须在图证工作台里点「确认并计算」才生成。

## 它不做什么

- 不算结论。`/api/audit/image` 只返回 `observation`（读数），不返回 `result.status`；
  卡片因此默认显示「需要确认」，这是真实状态，不是占位文案。
- 不申请全网权限。`host_permissions` 只有本机两个端口；跨站图片靠页面内 fetch 兜底，
  再不行就明说「该图来自受限站点，可先另存再上传」。
- 不联网到第三方。所有请求都指向 `http://127.0.0.1:3001`（可改）。
- 不引入任何 npm 依赖，只用浏览器原生 API。

## 安装（开发者模式，无需打包）

1. 先起本机服务：在仓库根目录跑 `npm run dev`（Web 5173、API 3001）。
2. 打开 `chrome://extensions`（Edge 是 `edge://extensions`），打开右上角「开发者模式」。
3. 点「加载已解压的扩展程序」，选本仓库的 `extension/` 目录。
4. 到任意网页上，在图片上右键 →「用图证核验这张图」。

服务端读图需要模型密钥：先在 `http://127.0.0.1:5173/settings` 填好，否则卡片会提示
「服务端未配置模型密钥」并给出「打开图证设置页」按钮。

## 文件

| 文件 | 作用 |
| --- | --- |
| `manifest.json` | MV3 清单：四项权限、两个本机 host、右键菜单由 background 注册 |
| `background.js` | service worker：注册右键菜单、取图、POST `/api/audit/image`、错误码翻译 |
| `content.js` | content script：跟踪右键落点、页面内兜底取图、渲染 shadow DOM 卡片 |

**没有 `panel.css`**：卡片样式内联在 `content.js` 的 shadow root 里（`CARD_STYLE`）。
这样宿主页面的选择器进不来，我们的 `.card` 也污染不到宿主页面，只留一个空 `div` 宿主。

## 端口与设置

`shared/ports.ts` 里 `DEFAULT_API_PORT = 3001`、`DEFAULT_WEB_PORT = 5173`，扩展按这两个值做缺省：

- `apiBase` 缺省 `http://127.0.0.1:3001`
- `appBase` 缺省 `http://127.0.0.1:5173`

要改端口，在扩展的 service worker 控制台里写 `chrome.storage.sync`：

```js
chrome.storage.sync.set({ apiBase: "http://127.0.0.1:3001", appBase: "http://127.0.0.1:5173" });
```

> 早期草案写的缺省端口是 8787，与仓库实际默认值不符；这里统一按 3001 / 5173。
> 换端口后记得同步改 `manifest.json` 的 `host_permissions`，否则浏览器会拦掉请求。

## 错误路径

所有失败都在卡片里说清楚，不静默：

| 情形 | 错误码 | 卡片文案 |
| --- | --- | --- |
| 没取到图片 | `IMAGE_REQUIRED` / `IMAGE_NOT_FOUND` | 没有取到图片内容（400）… |
| 格式不支持 | `UNSUPPORTED_IMAGE` / 415 | 这张图不是 PNG、JPG 或 WebP（415）… |
| 服务端没密钥 | `MODEL_NOT_CONFIGURED` / 503 | 服务端未配置模型密钥：请先在设置页填写，或改用内置样例。**＋「打开图证设置页」按钮** |
| 读图超时 | `VISION_TIMEOUT` / 504 | 服务端读图超时（504）… |
| 模型输出异常 | `INVALID_MODEL_OUTPUT` / 502 | 模型返回的内容无法安全使用（502）… |
| 其他服务端失败 | `VISION_REQUEST_FAILED` / 502 | 服务端暂时无法读图（502）… |
| 超过 5 MB | `IMAGE_TOO_LARGE` | 图片超过 5 MB。请先压缩，或另存后在图证工作台手动上传。 |
| 跨域取不到 | `IMAGE_FETCH_BLOCKED` | 该图来自受限站点，可先另存再上传。 |
| 服务没起 | `NETWORK_FAILED` | 连不上图证服务端。请确认本地服务在跑（npm run dev）。 |

## 取图的三条路

1. `data:` 图片就地解码，不联网。
2. 普通 `http(s)`：service worker 直接 `fetch`（同源或后端允许 CORS 时最快）。
3. 被拦或 `blob:`：转给 content script 用它所在页面的身份 `fetch`，再回传 data URL。
   三条都不通才报「受限站点」。

## 无障碍

卡片是 `role="dialog"`，右下角固定；关闭按钮有 `aria-label`，Esc 可关；
状态区是 `role="status" aria-live="polite"`，读屏会在状态变化时播报。
所有可点元素有 `:focus-visible` 描边（3px 红 #a33e2e，与工作台一致）。

## 自测

```bash
npx vitest run --config config/vitest.config.ts tests/extension-contract.test.ts
```

契约测试只读文件文本与 JSON，不启动浏览器、不联网：校验 MV3 清单、权限精确集合、
host 不含泛域名、两端消息名一致、服务端错误码 400/415/502/503/504 全覆盖且都有中文文案。
