# JV Dark Current Fitting App

本项目是一个 Python 版 JV/I-V 暗电流拟合与分析工具，当前目标是从命令行程序逐步整理成本地 Web App，并为后续机器学习/神经网络辅助拟合留下接口。

## 当前能力

- 读取 `.xlsx`、`.xls`、`.csv` 数据。
- 支持 Excel 风格单元格区域选择。
- 使用 Lambert W 相关思路和多阶段非线性优化生成拟合参数。
- 计算二极管、并联漏电、非欧姆漏电等电流分量。
- 支持快速全局拟合、区域加权拟合、物理分阶段拟合。
- 支持鲁棒全局拟合和策略 sweep 自动比较。
- 支持扫描 `m` 并将 best `m` 回填到最终拟合。
- 提供本地 FastAPI Web 界面，用于导入数据、拟合、绘图、手动调参、记录标记。
- 支持保存拟合记录，为后续推荐器和机器学习数据集做准备。

## 快速运行

安装依赖：

```powershell
pip install -r requirements.txt
```

启动本地 Web App：

```powershell
python -m uvicorn app.fastapi_server:app --host 127.0.0.1 --port 8011
```

浏览器打开：

```text
http://127.0.0.1:8011/
```

命令行入口仍保留：

```powershell
python main.py --data path\to\data.xlsx --current-range AA82:AA182
```

构建训练候选集：

```powershell
python -m ml.build_dataset
```

导出离线数据回收包：

```powershell
python -m ml.export_package
```

训练第一版 Random Forest baseline：

```powershell
python -m ml.train_baseline --task strategy
```

## 目录结构

```text
app/          本地 Web App 后端与前端静态资源
data_io/      Excel/CSV 数据读取与区域选择
fit/          核心拟合模型、优化、策略和工作流
result/       绘图与结果保存
ml/           标记记录导出、特征提取、简单推荐器
docs/         项目结构、阶段状态、机器学习计划
app_data/     运行时上传文件、日志、标记记录，本地数据，不建议提交
outputs/      旧版/命令行拟合输出，不建议改动
```

## 开发原则

- 核心拟合算法保持在 `fit/`，不要和 Web 界面耦合。
- Web App 只负责交互、参数组织和结果展示。
- 实验上传数据、运行日志、旧输出结果不进入版本管理。
- 机器学习先从标记记录和推荐器开始，再考虑训练模型。
- 训练数据通过 `ml.build_dataset` 从人工标记记录生成，并保留 manifest 以便追溯。
- 离线数据回收通过 `ml.export_package` 或 Web App 的 Export Data Package 完成。
- 第一版机器学习使用 `ml.train_baseline` 训练 Random Forest baseline。
