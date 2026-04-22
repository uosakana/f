# Machine Learning Baseline

第一版训练目标是建立可解释的传统机器学习 baseline，而不是直接训练神经网络。

## 当前模型

当前实现的是 Random Forest baseline：

```text
strategy    预测推荐拟合策略
quality     预测拟合质量/风险
scan_m      预测是否建议扫描 m
hypothesis  辅助预测物理假设
```

## 为什么先用 Random Forest

- 适合几十到几百条表格记录。
- 对特征尺度不敏感。
- 能输出 feature importance，方便检查模型到底依赖什么。
- 比神经网络更容易发现数据泄漏和标记偏差。

XGBoost 可以作为第二阶段对照模型。神经网络建议等到曲线和标签数量明显更多后再接入。

## 安装依赖

```powershell
pip install -r requirements.txt
```

其中 baseline 训练需要：

```text
scikit-learn
```

## 训练前准备

先从本地记录构建训练候选集：

```powershell
python -m ml.build_dataset
```

如果要训练 `quality` 风险模型，建议包含 rejected/poor 记录：

```powershell
python -m ml.build_dataset --include-rejected
```

## 训练命令

如果已经有数据集 CSV：

```powershell
python -m ml.train_baseline --dataset app_data/datasets/fit_dataset_xxx.csv --task strategy
```

如果直接从 records 构建并训练：

```powershell
python -m ml.train_baseline --task strategy
```

训练所有 baseline：

```powershell
python -m ml.train_baseline --task all
```

包含 rejected/poor 记录训练风险相关任务：

```powershell
python -m ml.train_baseline --task quality --include-rejected
```

## 输出文件

训练产物默认写入：

```text
app_data/models/
```

每个任务生成：

```text
<task>_random_forest_<timestamp>.pkl
<task>_random_forest_<timestamp>_metrics.json
```

`.pkl` 是模型产物；`_metrics.json` 是评估指标和特征重要性。

Web App 会自动查找 `app_data/models/` 里的最新模型文件。拟合完成后，如果存在模型，会在 Records 区域显示 Local ML recommendation。

## 评估指标

重点先看：

```text
accuracy
balanced_accuracy
classification_report
confusion_matrix
feature_importance
```

如果类别不平衡，`balanced_accuracy` 比普通 `accuracy` 更重要。

## 数据泄漏提醒

`strategy` 和 `scan_m` 默认只使用曲线形状和简单样品上下文，不使用最终拟合误差。这样更接近“拟合前推荐”。

`quality` 和 `hypothesis` 使用拟合后的误差、边界、advice、模型比较等字段，因此它们是“拟合后审核/辅助解释”模型。

不要把模型输出当作物理结论。模型只能给拟合策略和风险提示，最终机制判断仍然需要外部证据。
