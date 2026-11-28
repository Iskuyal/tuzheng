# 远端与仓库卫生巡检原始记录（2026-11-28）

本文件是巡检的原始记录，不是结论文章。所有数字都来自当次命令输出，命令与输出成对保留，便于逐条复核。处置决定见 [ADR 0003](../../../adr/0003-local-first-security-posture.md)。

## 时点与同步状态

- 巡检时间：2026-11-28（Asia/Shanghai）。
- 本地 HEAD 与远端：`git rev-parse HEAD` → `9fb976be8992ffd9bb9ed1e64e0f8e5133a58c22`；`git rev-list --left-right --count origin/main...HEAD` → `0	0`，本地与 `origin/main` 同为 `9fb976b`。

## CI 事实

`gh run list` 与 `gh run view 46102561317` 的输出。

- run `46102561317`，提交 `9fb976b`，`status: completed`、`conclusion: success`，作业 `verify` 内共 19 个步骤：18 个 `success`，1 个 `skipped`（步骤名「上传 Playwright trace」，无失败产物时按 `if` 条件跳过），无 `failure`、无 `cancelled`。
- 近 20 次运行按结论分组：`success` 6 次，`cancelled` 14 次，`failure` 0 次。
- 其中 5 次 `cancelled` 的提交是 `c6ef621`、`a252c78`、`a04c9bd`、`f2ef6ec`、`3cb944e`。原因是 `.github/workflows/ci.yml` 的

  ```yaml
  concurrency:
    group: ci-${{ github.ref }}
    cancel-in-progress: true
  ```

  同一分支连续 push 会取消上一个还在跑的运行，属于并发策略，不是失败。

## 仓库元数据

`gh repo view Iskuyal/tuzheng --json isPrivate,visibility,defaultBranchRef,diskUsage,homepageUrl,pushedAt`：

```json
{"defaultBranchRef":{"name":"main"},"diskUsage":284667,"homepageUrl":"","isPrivate":true,"pushedAt":"2026-11-28T03:22:40Z","visibility":"PRIVATE"}
```

- 无 open issue（`gh issue list --state all` 返回空数组）。
- PR `#22`–`#31` 全部 `MERGED`；`gh pr list --state all --limit 100` 共 31 条，其中非 MERGED 为 0 条。

## npm audit

`npm audit --json` 汇总：`{"info":0,"low":0,"moderate":3,"high":6,"critical":2,"total":11}`。
`npm audit --omit=dev --json` 汇总：`{"info":0,"low":0,"moderate":1,"high":5,"critical":0,"total":6}`。

全量 11 项逐条（严重度 / 是否直接依赖 / 影响）：

| 包 | 严重度 | 类型 | 影响 |
| --- | --- | --- | --- |
| `concurrently` | critical | 直接（devDependency） | 经 `shell-quote`，`quote()` 在注释记号后的行终止符可导致命令注入 |
| `shell-quote` | critical | 间接 | 同上，注入点本体 |
| `multer` | high | 直接 | 异步 `fileFilter` 在请求销毁后才完成，导致 DoS |
| `openai` | high | 直接 | 经 `zod` |
| `zod` | high | 直接 | 校验超大受限集合时内存耗尽 |
| `vite` | high | 直接（devDependency） | 经 `launch-editor`：Windows 下 `escapeCmdArgs()` 未转义 %、编辑器 CLI 参数被误读可致任意命令执行、`fs.existsSync()` 存在性检查在 Windows 可被绕过；另有跨源脚本执行与 `server.fs.allow` 越界 |
| `body-parser` | high | 间接 | 压缩请求体尾随字节导致 DoS |
| `source-map-js` | high | 间接 | 带索引 section 偏移的 source map 触发事件循环 DoS |
| `@vitest/mocker` | moderate | 间接 | 未认证的手工 mock 注册可致代码注入；Windows 反斜杠穿越绕过重定向白名单 |
| `vitest` | moderate | 直接（devDependency） | 经 `@vitest/mocker` |
| `qs` | moderate | 间接 | `stringify` 配合 `arrayFormat: 'comma'`，数组元素带不可调用的自有 `toString` 时抛未捕获 TypeError（DoS） |

`--omit=dev` 后剩下的 6 项：`multer`(high)、`openai`(high)、`zod`(high)、`body-parser`(high)、`source-map-js`(high)、`qs`(moderate)。

`npm outdated` 中与处置相关的条目：

| 包 | 当前 | 可升 | 最新 |
| --- | --- | --- | --- |
| `@playwright/test` | 1.63.0 | 1.65.1 | 1.65.1 |
| `@types/node` | 24.13.6 | 24.19.4 | 26.6.11 |
| `@vitejs/plugin-vue` | 6.0.9 | 6.0.11 | 6.0.11 |
| `concurrently` | 9.2.4 | 9.2.5 | 10.0.7 |
| `@types/supertest` | 6.0.3 | 6.0.3 | 7.2.1 |

处置结论：赛前不升级，理由与降险措施见 [ADR 0003](../../../adr/0003-local-first-security-posture.md)。本记录只抄数字，不宣称仓库「无已知漏洞」。

## 仓库卫生：换行与冻结包

- 巡检前根目录没有 `.gitattributes`（`ls .gitattributes` 报 `No such file or directory`），`git config core.autocrlf` 为 `true`。
- `git ls-files --eol` 在 1338 个已跟踪文件上的分布：`i/lf w/crlf` 96 个、`i/crlf w/crlf` 3 个、`i/lf w/lf` 535 个、`i/-text` 677 个、`i/none` 27 个。带 `w/crlf` 的共 99 个，索引里仍是 LF，属于检出侧转换，不是索引被改写。
- 3 个 `i/crlf` 文件都在冻结包内：`samples/holdout-v1/prompts/A-direct.txt`、`samples/holdout-v1/protocol.json`、`samples/holdout-v2/prompts/A-direct.txt`，属性为 `attr/-text`。
- `samples/holdout-v1/.gitattributes` 与 `samples/holdout-v2/.gitattributes` 内容为：

  ```
  # 冻结输入保留字节；不允许Windows Git自动转换题面/提示词/JSON/SVG的换行。
  ** -text
  ```

- 按磁盘原始字节复算两个冻结包全部 74 个文件（v1 37 + v2 37）的 SHA-256：`files 74 ok 74 bad 0`，冻结包不受本次改动影响。
- 本次只新增根 `.gitattributes` 声明二进制类型，刻意不写 `* text=auto eol=lf`，也不写任何 `text`/`eol` 规则。原因：多份交付件的字节与哈希已被冻结，例如 `docs/submission/README.md` 当前磁盘 10452 字节（含 CR），去掉 CR 后是 10378 字节，强制 eol 会推翻冻结哈希。逐字节理由写在文件内注释里。
- `.gitattributes` 生效后的抽查：`git check-attr -a samples/holdout-v1/protocol.json` 仍为 `text: unset`（深层文件自带的 `-text` 优先）；`docs/submission/tuzheng-project-introduction.pdf` 与 `docs/design/evidence-room-2026-10-17/03-result-desktop.svg` 均为 `binary: set` / `text: unset`。

按扩展名统计的已跟踪文件（用于确认二进制声明覆盖了真实存在的类型）：

| 扩展名 | 数量 | 索引属性 |
| --- | --- | --- |
| `.png` | 650 | 全部 `i/-text` |
| `.jpg` | 11 | 全部 `i/-text` |
| `.pdf` | 4 | 全部 `i/-text` |
| `.mp4` | 6 | 全部 `i/-text` |
| `.webm` | 5 | 全部 `i/-text` |
| `.svg` | 64 | 40 个 `i/lf`、24 个 `i/none`，无 CRLF |
| `.jpeg` `.gif` `.webp` `.zip` `.woff` `.woff2` `.ico` `.ttf` | 0 | 目前无文件，声明为将来新增时生效 |

## 仍需人工处理

- 仓库是否重新公开：需要负责人决定，并在决定后重跑一次匿名访问检查。
- 是否开启 Dependabot（需要 `admin` 类 scope，当前令牌只有 `gist, read:org, repo`）。
- 真实赛事提交回执、参赛 UID、手机号、网盘分享链接：本记录不涉及，也不代填。

本记录只描述 2026-11-28 的实测状态，不是对仓库安全性的整体结论。
