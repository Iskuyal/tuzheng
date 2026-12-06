# 图证 · 右键核验（浏览器扩展）

Chrome / Edge 的 Manifest V3 扩展：在网页任意一张图片上右键 → **用图证核验这张图**，
扩展把这张图发给图证服务端的 `POST /api/audit/image`，把读回的读数与图内文字依据
摆成右下角一张卡片，并给出「在图证工作台打开」的入口。选中一段文字右键，还能把这段
文字直接送进来源核验页的配文框，省掉一次手抄。

这个扩展只做**搬运与展示**，不做判断：结论必须在图证工作台里点「确认并计算」才生成。

## 它不做什么

- 不算结论。`/api/audit/image` 只返回 `observation`（读数），不返回 `result.status`；
  卡片因此默认显示「需要确认」，这是真实状态，不是占位文案。
- 不默认申请全网权限。`host_permissions` 只有本机两个端口；公网地址走
  `optional_host_permissions`（`https://*/*`），只有你在弹窗里保存公网地址时，
  浏览器才会问一次要不要给这个站点授权，拒绝就不保存。
- 不改结论、不碰配文语义。选中文字只是**填进配文框**，填完仍然要你自己点核验。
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
| `manifest.json` | MV3 清单：四项权限、两个本机 host、一个可选 https host、工具栏弹窗入口 |
| `background.js` | service worker：注册两个右键菜单、取图、POST `/api/audit/image`、错误码翻译、配文注入 |
| `content.js` | content script：跟踪右键落点、页面内兜底取图、渲染 shadow DOM 卡片 |
| `popup.html` | 设置弹窗：两个地址输入、保存 / 恢复默认 / 测试连接 |
| `popup.js` | 弹窗逻辑：地址校验、按需申请站点权限、写 `storage.local` |

**没有 `panel.css`**：卡片样式内联在 `content.js` 的 shadow root 里（`CARD_STYLE`）。
这样宿主页面的选择器进不来，我们的 `.card` 也污染不到宿主页面，只留一个空 `div` 宿主。

## 端口与设置

`shared/ports.ts` 里 `DEFAULT_API_PORT = 3001`、`DEFAULT_WEB_PORT = 5173`，扩展按这两个值做缺省：

- `apiBase` 缺省 `http://127.0.0.1:3001`
- `appBase` 缺省 `http://127.0.0.1:5173`

改地址点工具栏图标（标题是「图证 · 连接设置」），在弹窗里填好点「保存」。值写在
`chrome.storage.local`；0.1.0 存在 `chrome.storage.sync` 的老键仍会被读取，保存一次即清掉。

地址规则（`popup.js` 与 `background.js` 各存一份同名块，由契约测试逐字比对）：

- `https://` 任意主机都允许，但需要你在保存时同意一次站点授权；
- `http://` 只允许 `127.0.0.1`、`localhost`、`[::1]` 三个回环写法；
- 只填到端口，不带路径、参数或锚点。

「测试连接」会 `GET` 一次 `<接口地址>/api/health`：本机开发服务没有这个探针，
会明确报「有响应，但 HTTP 404」，这不是错误配置；公网演示站挂了这个探针，能返回版本号。

> 早期草案写的缺省端口是 8787，与仓库实际默认值不符；这里统一按 3001 / 5173。
> 换成非 3001 / 5173 的本机端口，记得同步改 `manifest.json` 的 `host_permissions`，
> 否则浏览器会拦掉请求；公网地址不需要改清单，走的是可选权限。

## 选中文字当配文

在网页上选中一段文字 → 右键 →「用图证核验选中配文」，扩展会：

1. 把选中文字压成单行并截到 400 字（与 `#source-audit-caption` 的 `maxlength` 一致）；
2. 找到已打开的来源核验页就切过去，没有就新开一个 `/source-audit`；
3. 等页面渲染出配文框后写入，并补发 `input` / `change`，让页面自己的双向绑定收到这次改动。

只搬纯文本，不联网、不调模型、不写存储；写完仍然要你自己点核验。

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
设置弹窗里的状态行同样用 `role="status" aria-live="polite"`，保存与测试的结果会被读出来。

## 自测

```bash
npx vitest run --config config/vitest.config.ts tests/extension-contract.test.ts
```

契约测试只读文件文本与 JSON，不启动浏览器、不联网：校验 MV3 清单、权限精确集合、
host 不含泛域名、可选权限只放宽到 https、两端消息名一致、服务端错误码 400/415/502/503/504
全覆盖且都有中文文案、两份地址校验块逐字相同、校验函数对八组输入的真假结论、
配文菜单与注入点存在。
