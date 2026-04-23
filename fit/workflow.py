from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from config import Config
from fit.core import (
    FitResult,
    ModelFitResult,
    clone_config,
    compare_models as compare_model_specs,
    scan_m_values,
)
from fit.strategy import FitStrategyOptions, run_fit_strategy, run_strategy_sweep
from fit.advice import build_fit_advice


DEFAULT_M_VALUES = (1.8, 2.0, 2.4, 2.8, 3.2)


@dataclass
class AnalysisOptions:
    run_fit: bool = True
    fit_strategy: str = "quick_global"
    sweep_strategies: bool = False
    reverse_weight: float = 1.5
    near_zero_weight: float = 0.5
    forward_weight: float = 1.0
    high_forward_weight: float = 1.5
    scan_m: bool = False
    use_best_m_after_scan: bool = True
    compare_models: bool = False
    m_values: tuple[float, ...] = DEFAULT_M_VALUES
    quick_m_scan: bool = True
    warm_start_m_scan: bool = True
    fit_verbose: bool = False
    analysis_verbose: bool = False


@dataclass
class AnalysisResult:
    fit: FitResult | None = None
    strategy_sweep: list[FitResult] = field(default_factory=list)
    m_scan: list[FitResult] = field(default_factory=list)
    model_comparison: list[ModelFitResult] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    advice: list[dict] = field(default_factory=list)
    config: Config | None = None
    params_meta: dict | None = None


def _meta_with_start(params_meta: dict | None, fit: FitResult | None) -> dict | None:
    if fit is None:
        return params_meta
    meta = {key: value.copy() if isinstance(value, np.ndarray) else value for key, value in fit.params_meta.items()}
    meta["x0"] = fit.params.copy()
    return meta


def _strategy_options(opts: AnalysisOptions) -> FitStrategyOptions:
    return FitStrategyOptions(
        name=opts.fit_strategy,
        reverse_weight=opts.reverse_weight,
        near_zero_weight=opts.near_zero_weight,
        forward_weight=opts.forward_weight,
        high_forward_weight=opts.high_forward_weight,
    )


def _scan_m_with_strategy(
    data_v: np.ndarray,
    data_jd: np.ndarray,
    opts: AnalysisOptions,
    config: Config,
    params_meta: dict | None,
) -> list[FitResult]:
    m_grid = [float(value) for value in opts.m_values]
    if not m_grid:
        raise ValueError("m_values cannot be empty.")

    results: list[FitResult] = []
    next_meta = params_meta
    for m_value in m_grid:
        cfg = clone_config(config, m=m_value)
        if opts.quick_m_scan:
            cfg.optimization.max_attempts = 1
            cfg.optimization.max_retries = 0
            if opts.fit_strategy != "staged_physical":
                cfg.optimization.staged_fallback = False
        fit = run_fit_strategy(
            data_v,
            data_jd,
            cfg,
            next_meta,
            _strategy_options(opts),
            verbose=opts.analysis_verbose,
        )
        results.append(fit)
        if opts.warm_start_m_scan:
            next_meta = _meta_with_start(next_meta, fit)

    return sorted(results, key=lambda item: (item.stats["mean"], item.stats["max"]))


def interpret_analysis(result: AnalysisResult) -> list[str]:
    notes: list[str] = []

    if result.fit is not None:
        strategy = result.fit.diagnostics.get("strategy")
        if strategy:
            notes.append(f"Fit strategy used: {strategy}.")
        for warning in result.fit.diagnostics.get("warnings", []):
            notes.append(warning)
        region_stats = result.fit.diagnostics.get("region_stats", {})
        worst_region = region_stats.get("worst_region") if isinstance(region_stats, dict) else None
        if worst_region:
            notes.append(f"Worst voltage region by mean error: {worst_region}.")

    if result.strategy_sweep:
        best = result.strategy_sweep[0]
        preset = best.diagnostics.get("strategy_preset") or best.diagnostics.get("strategy")
        score = best.diagnostics.get("composite_score")
        if score is not None:
            notes.append(f"Best strategy sweep candidate is {preset} with composite score {float(score):.2f}.")
        else:
            notes.append(f"Best strategy sweep candidate is {preset}.")

    if result.m_scan:
        best_m = result.m_scan[0]
        reference = result.fit
        if reference is not None and abs(best_m.m - reference.m) > 1e-12:
            improvement = reference.stats["mean"] - best_m.stats["mean"]
            if improvement > 0.5:
                notes.append(
                    f"Scanning m improved mean error by {improvement:.2f}% at m={best_m.m:.3g}; "
                    "the fixed non-ohmic exponent may be limiting the mechanism fit."
                )
        if reference is not None and abs(best_m.m - reference.m) <= 1e-12:
            notes.append(f"Final fit uses the best scanned m value: {best_m.m:.3g}.")
        notes.append(
            f"Best m candidate is {best_m.m:.3g} "
            f"(mean {best_m.stats['mean']:.2f}%, max {best_m.stats['max']:.2f}%)."
        )

    if result.model_comparison:
        best_model = result.model_comparison[0]
        notes.append(f"Best leakage model by BIC is {best_model.spec.name}: {best_model.spec.description}.")
        if best_model.spec.name == "nonohmic_leakage_only":
            notes.append("Model ranking favors non-ohmic leakage over simple ohmic shunt leakage.")
        elif best_model.spec.name == "ohmic_leakage_only":
            notes.append("Model ranking favors ohmic shunt leakage over the non-ohmic term.")

    deduped: list[str] = []
    for note in notes:
        if note not in deduped:
            deduped.append(note)
    return deduped


def run_analysis(
    data_v: np.ndarray,
    data_jd: np.ndarray,
    options: AnalysisOptions | None = None,
    config: Config | None = None,
    params_meta: dict | None = None,
) -> AnalysisResult:
    opts = options or AnalysisOptions()
    cfg = clone_config(config)
    result = AnalysisResult(config=cfg, params_meta=params_meta)

    fit_result: FitResult | None = None
    if opts.run_fit and opts.sweep_strategies:
        result.strategy_sweep = run_strategy_sweep(
            data_v,
            data_jd,
            cfg,
            params_meta,
            _strategy_options(opts),
            verbose=opts.fit_verbose,
        )
        fit_result = result.strategy_sweep[0]
        result.fit = fit_result
        result.config = fit_result.config
        result.params_meta = fit_result.params_meta
    elif opts.run_fit and opts.scan_m:
        result.m_scan = _scan_m_with_strategy(data_v, data_jd, opts, cfg, params_meta)
        best_scan = result.m_scan[0]
        final_config = clone_config(cfg, m=best_scan.m)
        final_meta = _meta_with_start(params_meta, best_scan) if opts.use_best_m_after_scan else params_meta
        fit_result = run_fit_strategy(
            data_v,
            data_jd,
            final_config,
            final_meta,
            _strategy_options(opts),
            verbose=opts.fit_verbose,
        )
        result.fit = fit_result
        result.config = fit_result.config
        result.params_meta = fit_result.params_meta
    elif opts.run_fit:
        fit_result = run_fit_strategy(
            data_v,
            data_jd,
            cfg,
            params_meta,
            _strategy_options(opts),
            verbose=opts.fit_verbose,
        )
        result.fit = fit_result
        result.config = fit_result.config
        result.params_meta = fit_result.params_meta

    analysis_meta = _meta_with_start(params_meta, fit_result)
    analysis_config = result.config or cfg

    if opts.scan_m and not result.m_scan and not opts.sweep_strategies:
        result.m_scan = scan_m_values(
            data_v,
            data_jd,
            opts.m_values,
            analysis_config,
            analysis_meta,
            quick=opts.quick_m_scan,
            warm_start=opts.warm_start_m_scan,
            verbose=opts.analysis_verbose,
        )

    if opts.compare_models:
        result.model_comparison = compare_model_specs(
            data_v,
            data_jd,
            analysis_config,
            analysis_meta,
            verbose=opts.analysis_verbose,
        )

    result.notes = interpret_analysis(result)
    result.advice = build_fit_advice(result.fit, result.model_comparison, result.m_scan) if result.fit is not None else []
    return result
