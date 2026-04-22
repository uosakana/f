# ML And Neural Network Plan

## 基本判断

暗电流拟合不是直接观测型表征，存在多解性。机器学习不应该一开始就替代物理拟合，而应该先辅助下面几件事：

- 判断一条 JV 曲线更适合哪种拟合策略。
- 推荐初始参数、边界、区域权重、`m` 范围。
- 识别拟合结果是否可能只是数学上好看但物理解释较弱。
- 根据人工标记记录，总结哪些结构或处理条件更容易出现漏电特征。

## 第一阶段：标记数据

每条记录建议至少保存：

- 原始曲线特征。
- 拟合策略和参数。
- 误差统计和分区误差。
- 样品编号、批次、参考/处理角色、器件结构、工艺处理、对照组。
- 是否接受该拟合。
- 拟合质量等级。
- 物理假设，例如 layer/interface leakage、shunt、contact/series limitation。
- 支撑证据，例如 dark JV asymmetry、reverse leakage、high-forward deviation。
- 样品结构或工艺信息。
- 人工备注。

这个阶段不需要神经网络，只需要稳定保存记录。

当前 Web App 保存的记录使用 `schema_version=2`。字段说明见 `docs/LABEL_SCHEMA.md`。

Web App 也会把 rule-based `advice` 保存到拟合结果中。它不是机器学习输出，而是后续训练数据的一部分：以后可以学习“什么样的曲线/诊断对应什么样的下一步策略”。

正式训练数据流程见 `docs/TRAINING_DATA_WORKFLOW.md`。构建训练候选集：

```powershell
python -m ml.build_dataset
```

离线回收数据包：

```powershell
python -m ml.export_package
```

## 第二阶段：传统机器学习

当 accepted 记录达到几十到几百条后，可以先尝试：

- kNN/相似样本推荐。
- Random Forest 或 XGBoost 预测拟合策略。
- 回归模型推荐参数初值或权重。

这些方法比神经网络更容易解释，也更适合小数据。

当前 baseline 训练入口见 `docs/ML_BASELINE.md`：

```powershell
python -m ml.train_baseline --task strategy
```

训练产物放在 `app_data/models/` 时，Web App 会通过本地 `/api/ml/recommend` 接口自动读取并显示推荐。

## 第三阶段：神经网络

当记录量足够大，并且标签质量稳定后，再考虑：

- 1D CNN 处理 JV 曲线形状。
- MLP 处理曲线统计特征和结构特征。
- 混合模型同时输入曲线和样品结构。

神经网络的输出不建议直接作为最终结论，而是作为拟合辅助：

- 推荐策略。
- 推荐参数范围。
- 给出风险提示。
- 给出相似历史样本。
