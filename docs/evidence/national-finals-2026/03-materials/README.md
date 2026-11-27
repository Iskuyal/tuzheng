# 03 材料冻结核对（国赛）

核对时间：2026-11-28（Asia/Shanghai）
执行者：lead（root 代理；本轮 fixer 专家因未配置模型无法派发，见文末）

## 本轮真实执行

| 命令 | 结果 |
| --- | --- |
| `npm run verify:materials` | 通过。已核对 **157 项**当前交付材料；正式视频 **398.233 秒**、至少 1080p、**1 条音轨**，字节与归档指纹一致；**0 次模型请求** |
| `npm run docs:check` | 通过。**195 份文档、988 条本地链接、0 缺失**（不检查网络与锚点） |
| `git rev-parse HEAD` | `08a18899319560d53ccbbd98b790854e65de2966`（main） |
| `git status --porcelain` | **10 项未提交改动**（02/04 阶段代码与文档），因此材料与「已提交代码」尚未对齐 |

清单与哈希：[manifest.json](manifest.json)（9 个交付文件，逐个记录字节数与 SHA-256）。

## 冻结快照

| 文件 | 字节 | SHA-256（前 16 位） |
| --- | --- | --- |
| tuzheng-project-introduction.pdf | 1047105 | `85e0e6536c0e77de` |
| technical-report.html | 80309 | `dc9ab58f9a7c63da` |
| competition-report.html | 51765 | `f3f644b1107f1e30` |
| web-match-technical-report.pdf | 1173102 | `518d49a47c470aa5` |
| web-match-competition-report.pdf | 1539022 | `9185b3c495fa43e7` |
| tuzheng-project-manual.pdf | 775514 | `0d013daf91b8977d` |
| tuzheng-formal-demo-silent-v2.mp4 | 40843731 | `80c4545087a930e3` |
| materials.json | 9480 | `961c56c839378c5d` |
| README.md | 10055 | `91126a4adfea6a21` |

## 验收项对照（只勾有实测证据的）

- [x] materials.json 更新后，`verify:materials` 与 `docs:check` 通过。
- [x] 视频时长、分辨率、音轨有检查记录（398.233 秒 / ≥1080p / 1 条音轨），由 `verify:materials` 实测。
- [x] 生成交付文件字节数与 SHA-256 清单（本目录 manifest.json）。
- [ ] 介绍、报告、README、截图、视频与源码指向**同一提交 SHA**：当前 HEAD 为 `08a1889`，但工作区有 10 项未提交改动，需提交后才成立。
- [ ] 技术报告不超过 30 页：未逐页核对页数，需人工确认。
- [ ] 视频为普通话讲解的新版录制：现有正式视频为**静音版**，讲解音轨与内容未在本轮重新录制，属人工待办。
- [ ] 截图全部来自当前候选且逐张目视确认：本轮未重新生成截图。
- [ ] PDF 重建脚本 check：本轮未执行重建。
- [ ] 网盘链接、公开视频播放页、UID、手机号、真实回执：仍为人工待办，未填写示例值。

## 边界

- 本轮只做**核对与冻结清单**，没有重建 PDF、没有重录视频、没有重新截图、没有上传。
- `verify:materials` 通过只证明材料内部一致（时长/分辨率/音轨/归档指纹），不证明赛事已提交，也不证明真人读者验收。
- 工作区未提交期间，任何「与提交 SHA 一致」的说法都不成立。

## 派发受阻记录

本轮三次专家派发（fixer×2、designer×1）均返回 `MODEL_SELECTION_INVALID`：「fixer/designer 专家尚未配置模型：请在 dsh-expert-group 设置页为该角色选择模型」。因此 03 由 root 直接完成非前端部分；05 的界面改动仍留给 designer。
