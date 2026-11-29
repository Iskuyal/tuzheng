# 07 · 浏览器右键核验扩展（W3-X）

把「用图证核验」从工作台上传框搬到网页上：在任意网页图片上右键 → 用图证核验这张图，
读数直接摊在右下角卡片里，结论仍然回工作台做。

## 这一轮交付了什么

| 文件 | 内容 |
| --- | --- |
| `extension/manifest.json` | Manifest V3；权限精确 `contextMenus, scripting, activeTab, storage`；host 只有 `127.0.0.1:5173` 与 `127.0.0.1:3001` |
| `extension/background.js` | service worker：右键菜单注册、取图三条兜底路、`POST /api/audit/image`、错误码→中文文案 |
| `extension/content.js` | content script：右键落点跟踪、页面内兜底取图、shadow DOM 卡片渲染 |
| `extension/README.md` | 安装、端口、错误路径、无障碍与自测说明 |
| `tests/extension-contract.test.ts` | 16 条契约测试，只读文本与 JSON，不启动浏览器、不联网 |

没有新建 `extension/panel.css`：卡片样式内联在 shadow root（`content.js` 的 `CARD_STYLE`），
宿主页面样式进不来、我们的样式也出不去，因此不需要单独的样式表文件。

## 为什么结论永远显示「需要确认」

`POST /api/audit/image`（`server/app.ts:316`）成功时只返回：

```json
{ "observation": { "source": "vision-model", "claims": [...], "axis": null }, "modelRead": "…" }
```

没有 `result`、没有 `status`。结论必须由用户在图证工作台 `/audit` 里点「确认并计算」生成。
所以卡片的状态标签默认落在「需要确认」——这是服务端能力的真实边界，不是占位文案。
扩展宁可显示「还没判定」，也不自己编一个「图内一致」。

## 与既有产品的接口对齐

| 约定 | 来源 | 扩展怎么用 |
| --- | --- | --- |
| 表单字段名必须是 `image` | `server/app.ts` 的 `upload.single("image")` | `form.append("image", new Blob(...), filename)` |
| 图片上限 5 MB | 服务端 multer 限制 | 前端先拦（`IMAGE_TOO_LARGE`），不浪费一次往返 |
| 只支持 PNG / JPEG / WebP | `detectImageMime` | 本地嗅探魔数，认不出就交给服务端回 415 |
| 三种状态文案 | `web/audit-record-rows.ts` 的 `auditStatusLabel` | `STATUS_LABELS` 逐字复刻：图内一致 / 图内矛盾 / 需要确认 |
| 端口 3001 / 5173 | `shared/ports.ts` | `DEFAULT_API_BASE` / `DEFAULT_APP_BASE` 缺省值 |
| 主题色 | `web/evidence-room.css` | `#2b3551` 墨、`#f7f1e6` 纸、`#a33e2e` 红、`#79551f` 琥珀 |

> 早期草案写缺省 API 端口 8787；仓库实测默认是 3001，扩展按实测值实现，README 里注明了这件事。

## 权限克制

`manifest.json` **没有** 申请 `<all_urls>` 或 `*://*/*` 作 host 权限，只列本机两个端口。
代价是跨站图片在 service worker 里 fetch 会被 CORS 拒；对策是回退到页面内 fetch（用页面自己的身份），
仍然失败才报「该图来自受限站点，可先另存再上传」。这条路径在 `tests/extension-contract.test.ts`
里被断言守住，防止后人图省事把 `<all_urls>` 加回去。

`content_scripts.matches` 是 `<all_urls>`，但这只是注入脚本（画卡片需要它），
不携带任何跨站请求权限。

## 手动验收步骤（需真实浏览器）

契约测试跑在 Node 里，覆盖的是清单、消息名、错误码映射这些静态约定；真实链路要手动走一遍：

1. `npm run dev`（Web 5173 / API 3001）。
2. `chrome://extensions` → 开发者模式 → 加载已解压的扩展程序 → 选 `extension/`。
3. 先在 `/settings` 不填密钥，右键一张图：卡片应显示「服务端未配置模型密钥…」＋「打开图证设置页」。
4. 填好密钥后重试：卡片显示「需要确认」＋ N 条主张，每条有 `older → newer` 与「图内文字」引用。
5. 点「在图证工作台打开」→ 新标签落到 `/audit`。
6. 右键一张 >5 MB 的图：应显示「图片超过 5 MB…」，不发请求。
7. 按 Esc：卡片关闭。

## 已知边界

- 只处理 `contexts: ["image"]`，选中文字、页面空白处右键不会出现菜单项。
- 卡片一次只显示一张图；连着右键第二张会覆盖第一张的卡片。
- 没有后台队列与历史：图片不会落盘，关卡片即丢。
- 模态对话框、`chrome://` 页面、扩展商店页注入不了 content script，此时点了菜单不会有卡片——
  background 会检测注入失败后安静退出，不弹错。
