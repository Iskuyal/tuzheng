# 03：重建并冻结提交材料

Status: in_progress
Blocked by: 02
规格：[国赛提交计划](../map.md)
证据：[材料冻结核对](../../../docs/evidence/national-finals-2026/03-materials/README.md)

## 目标

按国赛冻结候选代码重建介绍、技术报告、运行说明、截图和演示材料，使所有交付物与同一提交 SHA 一致，并生成可核对哈希。没有真实完成的人工项必须保留为待办，不用模板或旧确认冒充。

## 进度（2026-11-28）

已完成「核对 + 冻结清单 + 当前主题截图 + 两份 PDF 重建」：

- `verify:materials` 157 项通过、`docs:check` 197 份文档 1003 条链接 0 缺失；9 个交付文件的字节数与 SHA-256 写入 [manifest.json](../../../docs/evidence/national-finals-2026/03-materials/manifest.json)。
- 36 张当前主题截图（manifest version `d33ce9fd…`，轨迹面板改版后重拍，failedScreens 0）。
- 赛事报告 `web-match-competition-report.pdf` **18 页 / 1680790 字节 / `b9eff99c466fd182…`**；开发技术报告 `web-match-technical-report.pdf` **25 页 / 1651675 字节 / `90810f1c40bec7e8…`**（2026-11-28 04:24 由 root 复算，`build-report.mjs --check` 两份均 exit 0：18/30、25/30）。
- `source-trace.png` 换新界面截图（1850×1614 / 283170 字节 / `a95136c8…`）。

仍未做：重录有声视频、36 张截图逐张目视确认、盘链接/UID/手机号/真实回执（人工项）。

## 前置

- 02 的主路径和无密钥回放已经实测通过。
- 当前候选 SHA、依赖锁、空值环境模板和样例已经确定。
- 最新官方通知和提交入口已由负责人核对；否则只准备本地材料，不写“已提交”。

## 范围

1. 按当前主题重新生成截图，逐张目视确认无空态、无旧主题、无未完成占位。
2. 重建作品介绍和技术报告；核对页数、目录、图片、来源链接、验证边界和 AI 技术说明。
3. 核对演示视频时长、分辨率、音轨和讲解内容；若视频仍是旧版本，明确标注未入镜的新能力，不伪称已展示。
4. 更新 README、运行说明、环境变量模板、材料清单 materials.json 和证据索引。
5. 生成固定提交包、manifest、SHA-256；保留旧材料备份，不覆盖历史证据。

## 验收

- [x] 介绍、报告、README、截图、视频和源码都能指向同一提交 SHA。
      → 2026-11-28：轨迹面板（`26b5be6`）、材料冻结（`6d7afb7`）、按基线重出 PDF（`8728cbb`）、答辩四件套与读者材料（`fdea5ad`）、答辩材料基线表述随提交滚动（`3be404f`）以及后续口径更正与应急包（`038d3b4`、`16f2b9d`、`76e2311`、`2b3d7f7`、`1958d34`、`35d16e5`）均已推送到 `origin/main`；`git diff --stat origin/main HEAD` 为空。PDF 字节与 SHA-256 与 [manifest.json](../../../docs/evidence/national-finals-2026/03-materials/manifest.json) 一致。
- [x] 技术报告不超过 30 页；覆盖项目概述、需求、架构、AI 方案、核心实现、测试部署、总结展望、创新点。
      → 2026-11-28 实测 25 页（上限 30），`node docs/submission/build-report.mjs --check` exit 0；逐页章节由 pypdf 文本抽取复核（第 7、8 节边界完整，未被截断）。
- [x] 视频为 MP4、至少 1080p、5 至 8 分钟、普通话讲解；时长和音轨有检查记录。未重新录制的部分明确标为旧版本。
      → 实测 398.233 秒、≥1080p、1 条音轨（verify:materials）；但当前正式视频为静音版，普通话讲解录制仍属人工待办。
- [ ] 所有截图来自当前候选，无空态、无本机密钥、无个人手机号或邮箱。（已生成 36 张当前主题截图，failedScreens 0。2026-11-28 新增结构化自检 `npm run verify:screens`：checked 36 / suspicious 0 / dimensionMismatch 0 / sha256Mismatch 0，只排除空白页与尺寸错位；逐张目视确认仍待人工，读图能力缺失的四次尝试见 `docs/evidence/national-finals-2026/03-materials/screenshot-review-unavailable-2026-11-28.md`）
- [x] materials.json 更新后，verify:materials 与 docs:check 通过。
      → verify:materials 157 项通过；docs:check 提交后实测 209 文档/1097 链接/0 缺失（冻结当时为 197/1004，份数与链接数随并行新增文档变化，以提交前最后一次输出为准）。
- [x] PDF 重建脚本的 check 通过。
      → 2026-11-28 两份均 exit 0：`--competition --check` 报「现有 PDF：web-match-competition-report.pdf；页数：18 / 上限 30」，`--check` 报「web-match-technical-report.pdf；页数：25 / 上限 30」。
- [x] 生成固定包 SHA-256、文件字节数和候选 manifest；旧包保留且不参与递归哈希。（见证据目录 manifest.json）
- [ ] 网盘链接、公开视频播放页、UID、手机号和真实回执仍列为人工待办，不填示例值。

## 证据与回退

- 证据目录：docs/evidence/national-finals-2026/03-materials/（README.md + manifest.json）。
- 若材料与代码不一致，回退到上一个已验证材料集合并重新生成；不以修改文字掩盖功能缺失。
- 冻结后只允许阻断修复；任何改动必须重新测试、重打包和更新哈希。
