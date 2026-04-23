# Project Status

## 已完成

- 将核心拟合逻辑从单一脚本逐步拆到 `fit/`、`data_io/`、`result/`。
- 建立本地 FastAPI Web App：
  - 上传 Excel/CSV。
  - 选择 sheet 和电流列/行范围。
  - 运行拟合、扫描 `m`、模型比较。
  - 查看拟合曲线、误差、模型分量。
  - 手动调整 `J0`、`Rs`、`Rsh`、`k`、`m`。
- 增加拟合策略：
  - Quick Global：快速全局拟合。
  - Robust Global：使用 soft-L1 鲁棒损失降低异常点支配。
  - Weighted Regions：反偏、近零、正偏、高正偏分区加权。
  - Staged Physical：先局部物理约束，再全局微调。
- 增加策略 sweep：
  - 自动比较 quick、robust、weighted、staged 等候选策略。
  - 使用综合 score 排序并将最佳候选作为最终结果。
- 增加拟合后策略建议：
  - 根据分区误差、边界命中、漏电分量、m 扫描和模型比较给出下一步建议。
- 增加标记记录与推荐器雏形：
  - 保存拟合质量、假设、证据、备注。
  - 保存样品编号、批次、结构、工艺处理、对照组等上下文。
  - 使用 `schema_version=2` 统一记录结构。
  - 从已接受记录中做简单相似样本推荐。
- 增加训练候选集构建流程：
  - 从本地标记记录生成 CSV。
  - 生成 manifest 记录筛选规则、特征列、标签列和 train/val/test 拆分。
- 增加离线数据回收包：
  - 打包候选 JSON 记录、训练 CSV 和 manifest，便于无服务器场景下回收数据。
- 增加第一版传统机器学习 baseline：
  - 使用 Random Forest 训练 strategy、quality、scan_m、hypothesis 任务。
- 增加本地模型推理接口：
  - Web App 在发现 `app_data/models/` 中的模型后自动显示本地 ML 推荐。

## 当前阶段

当前处在“本地 Web App + 核心拟合策略稳定化”阶段。

重点不是追求复杂架构，而是让下面几件事稳定：

- 数据导入后 measured 数据不被调参流程改变。
- 拟合策略入口清晰。
- 手动调参可复现。
- 每次拟合能沉淀为可训练或可分析的记录。
- 标记记录能同时描述“曲线怎么拟合”和“这个样品为什么值得这样解释”。

## 下一阶段

建议进入两个并行方向：

1. 算法稳定化
   - 继续比较区域加权、鲁棒损失、多起点和边界策略。
   - 记录不同策略在不同 JV 曲线上的表现。

2. 机器学习数据准备
   - 先不急着训练神经网络。
   - 先建立人工标记规范。
   - 积累 accepted/rejected、物理解释、结构信息、拟合策略、误差统计。
   - 使用 `python -m ml.build_dataset` 构建带 manifest 的训练候选集。
   - 使用 `python -m ml.export_package` 或 Web App 按钮导出离线回收包。
   - 使用 `python -m ml.train_baseline` 在回收数据上训练第一版模型。
