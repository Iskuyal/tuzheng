# 02 无密钥历史回放证据

Status: 本地已实测通过，改动已随 `8728cbb` 提交并推送到 `origin/main`（当时状态；后续提交见下一行的提交链）。
记录日期：2026-11-28。
基线提交：`db269e9ab658263203a6972a99d6d21c16eae52d`。本轮改动已随 `8728cbb` 提交并推送到 `origin/main`（本地领先 6 个提交：`08a1889`、`d6f6694`、`4481142`、`26b5be6`、`6d7afb7`、`8728cbb`）；`git diff --stat origin/main HEAD` 为空。

## 回放数据

- 来源：[`docs/evidence/product-live-demo-2026-10-13/source-result.json`](../../product-live-demo-2026-10-13/source-result.json)。
- 原始记录日期：2026-10-13。
- 归档构建：`8a89374ada8a78ab8088c8fc9ccf09d05faebc07`。
- 模型：`deepseek/deepseek-v4.1-flash`。
- 归档请求：4 次实际 HTTP；0 次失败。
- 数据 SHA-256：`2bfad4f622618019d9f2f0a7ee16aa72975a458918bff512cc7b93e8c6008fa3`。
- 图片：`web/public/samples/cpi-2025-12.png`，SHA-256 `302708110302488f72fad8650ba0cbf6a9791c3675226c404b2190cbf18f1c77`。

归档结果是 2026-10-13 旧构建下真实产生的响应，不是当前构建的模型调用。页面把它作为历史记录展示，保留原始日期、构建、模型、请求次数和指纹；不把它写成“本次核验”。

## 实现入口

- 首页：`看一份真实核验记录（历史回放） ↗`，进入 `/source-audit?replay=product-live-2026-10-13`。
- API：`GET /api/source-audit/replay?id=product-live-2026-10-13`；不读取模型配置，未知 id 返回 404 `REPLAY_NOT_FOUND`。
- 页面：在结果上方显示“历史回放，非本次模型调用”，包含记录日期、归档构建、模型、归档请求次数、来源、结果/图片指纹和归档边界；结果标题改为“历史回放结果”。
- 退出或改动输入：清空回放结果，不把回放混入“历史结论”；运行核验前若仍在回放，先退出并提示重新上传/载入样例。
- 关键文件：[`shared/source-replay.ts`](../../../../shared/source-replay.ts)、[`server/source-replay.ts`](../../../../server/source-replay.ts)、[`web/pages/SourceAuditPage.vue`](../../../../web/pages/SourceAuditPage.vue)、[`e2e/source-replay.spec.ts`](../../../../e2e/source-replay.spec.ts)。

## 验证结果

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查 | `npm run typecheck` | 通过（web/server/e2e 三份 tsconfig） |
| 单元与接口测试 | `npm test` | 31 个文件、481 项通过、0 失败（4.42s） |
| 生产构建 | `npm run build` | 通过；vite 63 模块，server tsc 通过 |
| 目标 e2e | `npx playwright test --config config/playwright.config.ts e2e/source-replay.spec.ts` | 10 项通过、2 项跳过（320/390/1280；超时用例只在 320px） |
| 材料检查 | `npm run verify:materials` | 157 项通过；0 次模型请求 |
| 全站视觉检查 | `npm run verify:ui` | 12 个屏幕、0 失败、0 页面错误、0 次意外 POST |
| 文档链接 | `npm run docs:check` | 195 份文档、988 条本地链接、0 缺失 |

回放路径的接口测试会把归档 JSON 与 `replay.result` 逐字段比对；页面 e2e 监听 `/api/source-audit/investigate` 并断言 0 次调用。清空模型配置不影响回放；回放不读设置存储。

```text
replay API: 2 tests passed
replay e2e: 10 passed, 2 skipped
320px: 无横向溢出
390px: 无横向溢出
1280px: 横幅通栏位于结果上方；材料与结果分栏；无横向溢出
```

## 截图

| 文件 | 尺寸 | SHA-256 |
| --- | --- | --- |
| [replay-320px.png](replay-320px.png) | 320×7396 | `03ca4db011c1ebfaa8563751dc7f4b9b4dc17c31f96475669e34e1087b4e69ff` |
| [replay-390px.png](replay-390px.png) | 390×6810 | `4452fdd3638ca77e5ae9c506e3b46435d873df568aea635d75c3ff264b73751d` |
| [replay-1280px.png](replay-1280px.png) | 1280×4713 | `6f3688335e9fbf667423defee8fc8f7009be53f61c4a28b5152b8874492905ab` |

截图由 `CAPTURE_REPLAY=1 npx playwright test --config config/playwright.config.ts e2e/source-replay.spec.ts` 生成。1280px 首次截图暴露了横幅落在右栏的问题；已用 `grid-column:1 / -1; grid-row:1` 修正并重新截图。

## 边界与未覆盖

- 回放展示的是 `8a89374` 旧构建的真实归档响应，不等于当前构建重新运行模型的结果。
- 本轮 0 次真实模型调用；未验证当前模型连接、真实延迟、费用或流式响应。
- 未做公网部署、第二台 Windows 验收、真人读者研究或正式赛事上传；没有提交回执。
- 回放只覆盖一份 CPI 样例；其他样例或非法输入仅验证了“不存在/失败”状态，没有扩展为多记录目录。
- 代码尚未提交；上表 SHA 是基线提交和证据文件哈希，不是最终提交回执。
