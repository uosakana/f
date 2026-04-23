# Training Data Workflow

这个流程的目标不是马上训练神经网络，而是先把人工标记、拟合结果、物理解释和样品结构沉淀成可追溯的数据资产。

## 核心原则

- 原始记录只追加，不覆盖。
- 旧 `outputs/` 不参与训练数据流。
- 训练集来自人工筛选后的记录，不直接等同于所有 Web App 运行记录。
- 数据拆分按样品、批次或对照组分组，避免同一批样品同时出现在训练集和验证集。
- 机器学习先预测“拟合策略和风险”，不要直接替代物理判断。

## 数据层级

```text
Level 0 Raw file
  Excel/CSV 原始 JV 数据，本地保存，不进 Git。

Level 1 Fit record
  Web App 保存的 fit_record_*.json。
  包含数据选择、样品上下文、拟合参数、误差、advice、人工标记。

Level 2 Flat export
  从 JSON 展平得到 CSV，方便检查、统计、简单模型。

Level 3 Curated dataset
  从 Flat export 中筛选 accepted/good/acceptable 记录，加入 train/val/test split 和 manifest。

Level 3.5 Offline data package
  把候选记录 JSON、训练候选 CSV、manifest 打成 zip，用于离线回收。

Level 4 Model artifact
  传统 ML 或神经网络训练得到的模型、指标和配置。
```

## 标记流程

每次拟合后至少完成这些字段：

```text
sample_id
batch
role
structure
process
expected_outcome
comparison_group
accepted
quality
confidence
hypothesis
external_evidence
notes
```

推荐标记顺序：

1. 先填样品上下文：样品编号、批次、结构、处理、对照组。
2. 跑 Quick Global，观察整体结果。
3. 必要时跑 Weighted Regions、Staged Physical、Scan m、Compare Models。
4. 结合外部证据判断是否接受拟合。
5. 保存记录。

## 记录可接受标准

建议进入训练候选集的记录满足：

```text
accepted = true
quality in good/acceptable
confidence in high/medium
sample_id 不为空
hypothesis 不为 none，除非它是明确的负样本
```

`poor` 和 `reject` 不是垃圾数据。它们适合以后训练“风险识别”或“拒绝建议”，但不应该混入第一版策略推荐训练集。

## 推荐任务定义

第一阶段不要训练一个“大而全”的神经网络。建议拆成几个任务：

```text
Task A: fit_strategy classification
  输入：曲线统计特征、初始拟合诊断、样品上下文
  输出：quick_global / robust_global / weighted_regions / staged_physical

Task B: m recommendation
  输入：曲线统计特征、分区误差、历史 best m
  输出：推荐 m 或 m 扫描范围

Task C: fit risk classification
  输入：误差、边界命中、advice、分量占比
  输出：acceptable / risky / reject

Task D: mechanism hypothesis assistance
  输入：曲线特征 + 样品结构/处理 + 外部证据
  输出：候选 hypothesis
```

前两个任务偏算法辅助，后两个任务更依赖人工标记质量。

## 数据量路线

```text
< 50 accepted records
  不训练模型。使用 rule-based advice 和相似记录推荐。

50-200 accepted records
  使用 kNN、Random Forest、Logistic Regression 做基线。

200-1000 accepted records
  尝试 Gradient Boosting / XGBoost 类模型。

> 1000 accepted records
  再考虑 1D CNN 或曲线编码器 + MLP。
```

## 数据集版本

每次构建训练候选集都会生成：

```text
fit_dataset_<timestamp>.csv
fit_dataset_<timestamp>_manifest.json
```

CSV 是训练候选数据；manifest 记录：

- 数据集 ID。
- 生成时间。
- 源记录目录。
- 筛选规则。
- split 比例。
- 总记录数和各 split 数量。
- 特征列和标签列。

## 命令

导出所有记录：

```powershell
python -m ml.export_records
```

构建训练候选集：

```powershell
python -m ml.build_dataset
```

包含 rejected/poor 记录用于风险模型：

```powershell
python -m ml.build_dataset --include-rejected
```

导出离线数据回收包：

```powershell
python -m ml.export_package
```

包含 rejected/poor 记录的回收包：

```powershell
python -m ml.export_package --include-rejected
```

Web App 里也可以点击 `Export Data Package`，生成并下载同样的 zip。

## 离线回收流程

发布版本不需要联网服务器。推荐流程：

```text
用户本地拟合并保存 accepted records
-> 用户点击 Export Data Package
-> 用户把 zip 发给你
-> 你集中合并 package
-> 你清洗、审查、训练模型
-> 下一版 App 打包模型文件
```

回收包默认只包含训练候选记录：

```text
accepted = true OR quality in good/acceptable
```

如果你要训练风险识别模型，再要求用户导出 `--include-rejected` 包，或者在界面上增加对应选项。

## 验收标准

正式开始训练前，至少满足：

- 每个 accepted 记录都有样品上下文。
- 每条训练记录能追溯到原始 `record_id`。
- manifest 能说明这个数据集如何生成。
- train/val/test 不把同一 `sample_id` 或同一 `comparison_group` 随机打散。
- 第一版模型指标必须和 rule-based advice、相似记录推荐做对照。

## 第一版 baseline

训练 Random Forest baseline：

```powershell
python -m ml.train_baseline --task strategy
```

训练所有当前任务：

```powershell
python -m ml.train_baseline --task all
```

详细说明见 `docs/ML_BASELINE.md`。
