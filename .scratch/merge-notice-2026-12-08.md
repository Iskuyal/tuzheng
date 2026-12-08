# 合并通知：origin/main 已到 cdfc22e，请先 fetch 再提交

日期：2026-12-08
发起：lead（首页改版 + Apple 规范返修那条线）

## 发生了什么

`origin/main` 现在是 `cdfc22e merge: 同步 main 的首页改版与 Apple 令牌返修`，它有两个父提交：

- `1350c12` fix: 修复公网限流与流式断连风险、MCP 缓冲竞态及前端暗色聚焦与对照轨缺陷（17 个文件）
- `89509ea` feat(web): 首页三帧改由滚动驱动，主按钮进来源核验工作台

本地 main 目前停在 `89509ea`（落后 2 个提交），因为该工作区里有 8 个文件存在未提交改动，我没有移动指针，也没有碰这些文件。

## 会冲突的四个文件

你们在工作区里未提交的改动，与 `1350c12` 改到了同一批文件：

| 文件 | 你未提交的规模 |
| --- | --- |
| `web/evidence-room.css` | +19 / −20 |
| `web/evidence-room-workspaces.css` | +30 / −21 |
| `web/pages/SourceAuditPage.vue` | +141 / −16 |
| `scripts/verify-ui-theme.mjs` | +7 / −6 |

另有 `web/style.css`（+34）、`web/investigation-events.ts`（+84）、`server/source-stream.ts`（+109 / −66）、`tests/source-stream.test.ts`（+104 / −74）不与 `1350c12` 重叠，正常提交即可。

## 建议步骤（顺序不要颠倒）

```bash
git stash push -u -m "wip-before-merge-cdfc22e"
git fetch origin
git merge origin/main          # 先合并到已提交的干净树上
git stash pop                  # 再把工作区改动放回来，冲突在这里逐个解决
```

也可以先提交自己的工作再 merge，两种都行，关键是**不要用 `git checkout -- .` 或 `-X theirs/ours` 一把盖掉**。

## 合并时必须保住的两件事

1. **导航触控高度**：`1350c12` 把 `web/evidence-room.css` 里 `.room-header .site-nav-link` 的 `min-height` 从 `36px` 改成 `var(--sk-touch)`（=44px）。工作区当前版本仍是 36px，实测 5173 上导航项高 36px，低于 44px 触控线，`verify:ui` 会报 3 处违规。合并时请采用 44px 那一版。

2. **暗色对比度**：`1350c12` 没有修暗色文本对比度，已提交版本实测 `minDarkContrast 1.03`、70 处文本对比度不足；你们未提交的改动把同一指标提到 `5.89`、0 处失败。合并后请确认这个数字还是 5.89，别回退。

## 另外两条状态

- 首页 `/` 现在是 `web/pages/HomePage.vue`（首屏预填核验卡 + 滚动三帧 + 主按钮进 `/source-audit?sample=cpi-2025-12`）。`web/pages/LandingPage.vue` **已删除**，如果合并时看到它的 modify/delete 冲突，请保留删除。
- `npm run verify:ui` 默认打 `http://127.0.0.1:5173`，即当前工作区。想验证已提交的合并结果，用 `UI_BASE_URL=http://127.0.0.1:<另一个端口> npm run verify:ui`，否则你量到的是带未提交改动的页面。
