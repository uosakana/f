# Label Record Schema

Web App 的人工标记记录保存在 `app_data/records/fit_record_*.json`。这些文件默认不进入 Git；它们是本地实验数据。

## 顶层字段

```text
schema_version      当前为 2
record_type         fit_label
record_id           自动生成的短 ID
created_at          浏览器创建时间
saved_at            后端保存时间
source              web_app
data_selection      数据文件、sheet、range、电压生成设置
sample_context      样品结构和实验上下文
analysis_settings   拟合策略、m 扫描、区域权重
manual_parameters   当前手动参数
labels              人工判断和物理解释
result              拟合结果、曲线、误差、诊断信息
result.advice       rule-based 后拟合建议
```

## sample_context

```text
sample_id           样品或器件编号
batch               批次、实验组或片号
role                unknown/reference/control/treatment/target
structure           层结构、界面层、器件结构
process             修饰、退火、钝化、添加剂等处理
expected_outcome    预期改善或恶化方向
comparison_group    对照样、参考组或文献图
```

这些字段是后续机器学习最关键的“外部信息”。没有它们，模型只能看 JV 曲线形状，很难知道物理解释来自哪里。

## labels

```text
accepted            是否接受本次拟合
quality             good/acceptable/poor/reject
confidence          high/medium/low
hypothesis          none/leakage_reduced/leakage_increased/recombination_changed/
                    series_resistance_changed/interface_passivation/other
external_evidence   crack/pinhole/morphology/interlayer/reference_comparison/
                    device_structure
notes               人工备注
```

## 后续训练集

导出 CSV：

```powershell
python -m ml.export_records
```

导出的文件会写入 `app_data/datasets/`，默认不进入 Git。未来如果要沉淀正式训练集，建议从这些本地记录中人工筛选，再放到单独的 curated 数据目录。
