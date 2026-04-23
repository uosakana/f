# Fit Strategy Plan

## 当前新增策略

### Robust Global

`robust_global` 使用 SciPy `least_squares` 的 `soft_l1` loss。它仍然是全局拟合，但会降低异常点、高噪声点或局部坏点对整体优化方向的支配。

适用场景：

```text
- 窗口从局部放宽到 -1~1 后拟合变差
- 个别电压区域误差很大
- 曲线局部有噪声或异常点
- 不想马上改变物理模型
```

### Strategy Sweep

`Sweep strategies and use best` 会自动运行多个候选：

```text
quick_global
robust_global
weighted_regions
weighted_reverse
weighted_high_forward
staged_physical
```

然后按 composite score 排序，最佳候选作为最终拟合结果。

## Composite Score

当前 score 包含：

```text
mean_error
0.10 * max_error
0.25 * worst_region_mean
5.0 * boundary_hit_count
2.0 * warning_count
```

这不是纯数学误差，而是偏向“可解释拟合”的排序指标。它会惩罚：

- 某个区域明显拟合差。
- 参数贴边。
- 诊断 warning 多。

## 后续建议

下一批值得继续做：

```text
1. 参数可识别性诊断
2. 策略 sweep 的 score 权重可调
3. PF/SCLC 等候选漏电模型比较
4. 对同一曲线自动生成多策略记录，方便后续训练策略推荐模型
```
