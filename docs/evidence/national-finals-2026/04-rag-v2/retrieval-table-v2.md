# 扩展资料库三臂消融（自动生成，勿手改）

- 生成脚本：`scripts/evaluate-retrieval-v2.ts`｜固定日期 `2026-11-28`｜模型调用 `0` 次
- 问题集：`docs/evidence/national-finals-2026/04-rag-v2/cases-v2.json`｜30 条（25 条可回答 + 5 条负例）｜SHA-256 `9a674d5f06024ab9f4e6a355b505776ec252564bfe3c8a9951f777718a5838e0`
- 资料库：`shared/source-library-extended.ts`｜34 条（基础 5 + 构造 29）｜指纹摘要 `f8f6e3fb660a5ea0ab7e3ab83f8c81d472bddc5266bb1282606ea812367a5a00`

| 指标 | no-retrieval | legacy | hybrid |
| --- | --- | --- | --- |
| 可回答题数 | 25 | 25 | 25 |
| Top-1 命中 | 0/25（0%） | 23/25（92%） | 25/25（100%） |
| 引用口径正确 | 0/25（0%） | 23/25（92%） | 25/25（100%） |
| 段落级证据 | 0/25（0%） | 0/25（0%） | 25/25（100%） |
| 口径冲突可见 | 0/6（0%） | 0/6（0%） | 6/6（100%） |
| 负例正确留空（零命中） | 5/5（100%） | 1/5（20%） | 3/5（60%） |
| 负例召回到噪声材料 | 0/5（0%） | 4/5（80%） | 2/5（40%） |
| **错误确定性结论** | 0 | 4 | 0 |

hybrid 的 Top-1 命中率：25/25（100%）；段落到数值句：25/25（100%）；错误确定性结论 0 次。

## 逐题偏差（legacy / hybrid 的非 ok 用例）

no-retrieval 臂在全部 25 道可回答题上都记 `zero-hits`、在 5 道负例上都正确留空，故不逐题列出。

- `legacy` / `cpi-yoy-2026-08`：没有段落定位（top1: stats-cpi-2026-08）
- `legacy` / `cpi-mom-2026-08`：没有段落定位（top1: stats-cpi-2026-08）
- `legacy` / `cpi-yoy-2025-12`：没有段落定位（top1: stats-cpi-2025-12）
- `legacy` / `cpi-yoy-as-mom-2026-03`：没有段落定位（top1: stats-cpi-2026-03）
- `legacy` / `cpi-yoy-2026-04`：没有段落定位（top1: stats-cpi-2026-04）
- `legacy` / `cpi-yoy-2026-07`：没有段落定位（top1: stats-cpi-2026-07）
- `legacy` / `cpi-mom-sign-2026-05`：没有段落定位（top1: stats-cpi-2026-05）
- `legacy` / `ppi-yoy-2026-08`：没有段落定位（top1: stats-ppi-2026-08）
- `legacy` / `ppi-mom-2026-07`：没有段落定位（top1: stats-ppi-2026-07）
- `legacy` / `ppi-yoy-as-mom-2026-06`：没有段落定位（top1: stats-ppi-2026-06）
- `legacy` / `ppi-yoy-2026-05`：没有段落定位（top1: stats-ppi-2026-05）
- `legacy` / `industry-yoy-2026-08`：没有段落定位（top1: stats-industry-2026-08）
- `legacy` / `industry-yoy-2026-07`：没有段落定位（top1: stats-industry-2026-07）
- `legacy` / `industry-mom-2026-08`：没有段落定位（top1: stats-industry-2026-08）
- `legacy` / `unemployment-level-2026-06`：没有段落定位（top1: stats-unemployment-2026-06）
- `legacy` / `unemployment-level-2026-08`：没有段落定位（top1: stats-unemployment-2026-08）
- `legacy` / `gdp-q2-2026`：没有段落定位（top1: stats-gdp-2026-06）
- `legacy` / `gdp-q1-2026`：没有段落定位（top1: stats-gdp-2026-03）
- `legacy` / `gdp-q3-as-q2`：没有段落定位（top1: stats-gdp-2026-06）
- `legacy` / `retail-2026-06-revised`：top1 应为 stats-retail-2026-10，实际 stats-retail-2026-07（top1: stats-retail-2026-07）
- `legacy` / `retail-2026-08-revised`：top1 应为 stats-retail-2026-10，实际 stats-retail-2026-08（top1: stats-retail-2026-08）
- `legacy` / `retail-mom-2026-10`：没有段落定位（top1: stats-retail-2026-10）
- `legacy` / `term-yoy-mom`：没有段落定位（top1: stats-term-yoy-mom）
- `legacy` / `term-retail-scope`：没有段落定位（top1: stats-term-retail-scope）
- `legacy` / `term-ppi-scope`：没有段落定位（top1: stats-term-ppi-scope）
- `legacy` / `neg-core-cpi`：wrong-certainty（拿不适配材料给出数值依据）（top1: stats-cpi-2025-12）
- `legacy` / `neg-typo-cpi`：wrong-certainty（拿不适配材料给出数值依据）（top1: stats-cpi-2025-12）
- `legacy` / `neg-registered-unemployment`：no-hits（正确留空）（top1: 无）
- `legacy` / `neg-cpi-missing-month`：noisy-hits（召回噪声，但未给出数值依据）（top1: stats-cpi-2025-12）
- `legacy` / `neg-ppi-missing-month`：noisy-hits（召回噪声，但未给出数值依据）（top1: stats-ppi-2026-05）
- `hybrid` / `neg-core-cpi`：no-hits（正确留空）（top1: 无）
- `hybrid` / `neg-typo-cpi`：no-hits（正确留空）（top1: 无）
- `hybrid` / `neg-registered-unemployment`：no-hits（正确留空）（top1: 无）
- `hybrid` / `neg-cpi-missing-month`：noisy-hits（召回噪声，但未给出数值依据）（top1: stats-cpi-2026-06）
- `hybrid` / `neg-ppi-missing-month`：noisy-hits（召回噪声，但未给出数值依据）（top1: stats-ppi-2026-05）
