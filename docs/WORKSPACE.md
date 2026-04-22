# Workspace Organization

## 建议版本分支

当前目录还不是 Git 仓库。初始化 Git 后，建议使用简单分支模型：

```text
main              稳定可运行版本
dev               日常集成版本
feature/web-ui    前端界面和交互
feature/fit-core  拟合算法和策略
feature/ml-label  标记、数据集、推荐器和后续机器学习
```

不建议一开始做复杂分支管理。一个 `main` 加一个 `dev`，再按任务开临时 feature 分支就够了。

## 哪些应该进入版本管理

- `app/`
- `data_io/`
- `fit/`
- `result/`
- `ml/`
- `docs/`
- `ml/record_schema.py` 这类标记数据契约代码
- `main.py`
- `config.py`
- `requirements.txt`
- `README.md`

## 哪些默认不进入版本管理

- `__pycache__/`
- `app_data/uploads/`
- `app_data/records/`
- `app_data/datasets/`
- `app_data/packages/`
- `app_data/models/`
- `app_data/*.log`
- `outputs/`
- 本地 Excel 原始数据文件

原因是这些文件属于运行数据、实验数据、日志或旧输出。它们会让仓库变乱，也可能包含不适合公开或长期保存的实验数据。

## 关于旧 outputs

`outputs/` 保持不动。整理工作区时只通过 `.gitignore` 忽略它，不删除、不移动、不覆盖。

## 关于训练数据

未来如果需要把高质量标记样本纳入版本管理，建议单独建立：

```text
datasets/curated/
```

这里只放经过筛选、脱敏、可复现实验意义明确的数据，而不是所有 Web App 运行记录。

当前默认流程先把训练候选集输出到 `app_data/datasets/`，并生成 manifest。这个目录仍然属于本地运行数据，默认不进入 Git。

离线回收 zip 默认输出到 `app_data/packages/`，也属于本地运行数据，默认不进入 Git。

训练得到的本地模型默认输出到 `app_data/models/`，默认不进入 Git。未来发布版模型可以单独放到版本化的 `models/` 目录。
