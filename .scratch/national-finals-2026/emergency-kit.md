# 军训期间应急包（只读，不再开发）

Status: 备忘（2026-11-28 建）。目标：军训期间手机能查到全部要说的话、要指的文件，不依赖继续写代码、不依赖模型额度。

## 0 一条前提

提交前把仓库可见性定下来。**2026-11-28 实测 `gh repo view Iskuyal/tuzheng` 为 `isPrivate: true`**。如果最终以私库交付，军训期间手机打不开仓库，本文件里的相对路径就只能在电脑上看；届时改用网盘里的提交 ZIP 与 PDF 副本。

## 1 手机要存的四样

| 要存的 | 仓库内路径 | 字节 | 用途 |
| --- | --- | --- | --- |
| 5 分钟答辩稿 | `docs/submission/national-finals-2026/defense-5min.md` | 见文件 | 主陈述，5 段 34／120／91／44／14 秒 |
| 3 分钟答辩稿 | `docs/submission/national-finals-2026/defense-3min.md` | 见文件 | 时间被压缩时改讲这一版 |
| 12 题技术问答 | `docs/submission/national-finals-2026/qa-prep.md` | 见文件 | 评委追问时照着指证据 |
| 上传清单 | `docs/submission/national-finals-2026/upload-checklist.md` | 见文件 | 九项交付的真实字节与 SHA-256、12 条人工待办 |

> 这四份在本轮仍在修订（2026-11-28 应用核对意见后字节数都变了），所以只写「见文件」，不在应急包里留固定字节数；出发前用 `wc -c` 当场核对一次即可。

四份都是 Markdown，手机用任意 Markdown 阅读器或 GitHub App 都能打开。

## 2 演示备份（本地两份、U 盘一份）

| 文件 | 路径 | 字节 |
| --- | --- | --- |
| 正式有声视频 | `docs/submission/tuzheng-competition-demo-2026-10-28.mp4` | 36498045 |
| 无声母版（现场禁音时用） | `docs/submission/tuzheng-formal-demo-silent-v2.mp4` | 40843731 |
| 赛事技术报告 18 页 | `docs/submission/web-match-competition-report.pdf` | 1680790 |
| 开发技术报告 25 页 | `docs/submission/web-match-technical-report.pdf` | 1651675 |
| 4 页作品介绍 | `docs/submission/tuzheng-project-introduction.pdf` | 1047105 |
| 10 页作品说明书 | `docs/submission/tuzheng-project-manual.pdf` | 775514 |

答辩现场若无网络，用本机 `npm run dev` 起服务，打开 `/source-audit?replay=product-live-2026-10-13` 演示历史回放，全程 0 次模型调用、不需要 Key。回放实测：接口 200、11734 字节、`524ed7a4…`，两次请求逐字节相同。

## 3 现场三句话（说错会掉分）

1. 轨迹面板这一轮**只改了前端展示**，没有改运行代码——`samples/holdout-v2/manifest.json` 的 `runtime` 段锁定 12 个文件，改了就红 24 项。
2. 检索默认仍是 `legacy`，`SOURCE_RETRIEVAL=hybrid` 才切到新路径——不要讲成「默认已用混合检索」。
3. 向量是**词频余弦（BM25 + TF-IDF）**，不是神经 embedding——不要讲成向量数据库。

## 4 联系与回执

- 提交回执：拿到后存两份（手机相册 + 仓库外本地目录），文件名带日期。
- 赛事 UID、手机号只在表单里填，**不进仓库**；仓库只记「已填」与日期。
- 应急联系人：由负责人填写（本文件不写姓名与电话）。

## 5 军训期间不要做的事

- 不要为了「看起来完整」补写真人研究、盲审、部署或模型成绩。
- 不要在手机上改仓库文件（容易破坏哈希与冻结清单）。
- 不要重新打包提交包；需要重打包时按 `docs/evidence/national-finals-2026/03-materials/README.md` 的流程重算全部哈希。
