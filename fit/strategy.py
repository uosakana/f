from __future__ import annotations

import contextlib
import io
from dataclasses import dataclass

import numpy as np

from config import Config
from fit.core import FitResult, clone_config, run_fit
from fit.initialize_parameters import initialize_parameters
from fit.model import calculate_currents, diode_model, error_function, relative_errors, valid_error_mask
from fit.optimization import (
    _copy_params_meta,
    _optimizer_bounds,
    _optimizer_to_params,
    _params_to_optimizer,
    _prepare_params_meta,
    final_optimization,
    fit_diagnostics,
    fit_negative_region,
    fit_positive_region,
    run_with_multistart,
)


QUICK_GLOBAL = "quick_global"
ROBUST_GLOBAL = "robust_global"
WEIGHTED_REGIONS = "weighted_regions"
STAGED_PHYSICAL = "staged_physical"
STRATEGY_NAMES = {QUICK_GLOBAL, ROBUST_GLOBAL, WEIGHTED_REGIONS, STAGED_PHYSICAL}


@dataclass
class FitStrategyOptions:
    name: str = QUICK_GLOBAL
    reverse_weight: float = 1.5
    near_zero_weight: float = 0.5
    forward_weight: float = 1.0
    high_forward_weight: float = 1.5
    near_zero_width: float = 0.05
    high_forward_threshold: float = 0.3
    robust_loss: str = "soft_l1"
    robust_f_scale: float = 1.0


@dataclass(frozen=True)
class StrategySweepSpec:
    label: str
    options: FitStrategyOptions


def _as_vector(values) -> np.ndarray:
    return np.asarray(values, dtype=float).reshape(-1)


def composite_fit_score(result: FitResult) -> tuple[float, dict[str, float]]:
    stats = result.stats
    diagnostics = result.diagnostics
    region_stats = diagnostics.get("region_stats", {}) or {}
    worst_region = region_stats.get("worst_region") if isinstance(region_stats, dict) else None
    worst_mean = 0.0
    if worst_region and isinstance(region_stats.get(worst_region), dict):
        value = region_stats[worst_region].get("mean")
        worst_mean = 0.0 if value is None else float(value)
    boundary_penalty = 5.0 * len(diagnostics.get("boundary_hits") or [])
    warning_penalty = 2.0 * len(diagnostics.get("warnings") or [])
    terms = {
        "mean_error": float(stats.get("mean", 0.0)),
        "max_error_penalty": 0.10 * float(stats.get("max", 0.0)),
        "worst_region_penalty": 0.25 * worst_mean,
        "boundary_penalty": boundary_penalty,
        "warning_penalty": warning_penalty,
    }
    return float(sum(terms.values())), terms


def default_strategy_sweep_specs(base: FitStrategyOptions | None = None) -> list[StrategySweepSpec]:
    base = base or FitStrategyOptions()
    return [
        StrategySweepSpec("quick_global", FitStrategyOptions(name=QUICK_GLOBAL)),
        StrategySweepSpec("robust_global", FitStrategyOptions(name=ROBUST_GLOBAL)),
        StrategySweepSpec(
            "weighted_regions",
            FitStrategyOptions(
                name=WEIGHTED_REGIONS,
                reverse_weight=base.reverse_weight,
                near_zero_weight=base.near_zero_weight,
                forward_weight=base.forward_weight,
                high_forward_weight=base.high_forward_weight,
            ),
        ),
        StrategySweepSpec(
            "weighted_reverse",
            FitStrategyOptions(name=WEIGHTED_REGIONS, reverse_weight=2.5, near_zero_weight=0.4, forward_weight=1.0, high_forward_weight=1.2),
        ),
        StrategySweepSpec(
            "weighted_high_forward",
            FitStrategyOptions(name=WEIGHTED_REGIONS, reverse_weight=1.2, near_zero_weight=0.4, forward_weight=1.0, high_forward_weight=2.5),
        ),
        StrategySweepSpec("staged_physical", FitStrategyOptions(name=STAGED_PHYSICAL)),
    ]


@contextlib.contextmanager
def _stdout_policy(verbose: bool):
    if verbose:
        yield
        return
    with contextlib.redirect_stdout(io.StringIO()):
        yield


def normalize_strategy_name(name: str | None) -> str:
    normalized = (name or QUICK_GLOBAL).strip().lower().replace("-", "_")
    if normalized not in STRATEGY_NAMES:
        raise ValueError(f"Unknown fit strategy: {name!r}")
    return normalized


def region_masks(voltage: np.ndarray, options: FitStrategyOptions) -> dict[str, np.ndarray]:
    v = _as_vector(voltage)
    zero = abs(float(options.near_zero_width))
    high = float(options.high_forward_threshold)
    return {
        "reverse": v < -zero,
        "near_zero": np.abs(v) <= zero,
        "forward": (v > zero) & (v <= high),
        "high_forward": v > high,
    }


def region_weights(voltage: np.ndarray, options: FitStrategyOptions) -> np.ndarray:
    weights = np.ones_like(_as_vector(voltage), dtype=float)
    masks = region_masks(voltage, options)
    weights[masks["reverse"]] = max(0.0, float(options.reverse_weight))
    weights[masks["near_zero"]] = max(0.0, float(options.near_zero_weight))
    weights[masks["forward"]] = max(0.0, float(options.forward_weight))
    weights[masks["high_forward"]] = max(0.0, float(options.high_forward_weight))
    return weights


def region_error_stats(
    voltage: np.ndarray,
    measured: np.ndarray,
    predicted: np.ndarray,
    config: Config,
    options: FitStrategyOptions,
) -> dict[str, dict[str, float | None] | str | None]:
    v = _as_vector(voltage)
    current = _as_vector(measured)
    rel = relative_errors(predicted, current)
    valid = valid_error_mask(
        v,
        current,
        voltage_zero_atol=config.fitting.voltage_zero_atol,
        current_noise_floor=config.fitting.current_noise_floor,
    )
    masks = region_masks(v, options)
    stats: dict[str, dict[str, float | None] | str | None] = {}
    worst_region: str | None = None
    worst_mean = -np.inf
    for name, mask in masks.items():
        selected = mask & valid & np.isfinite(rel)
        if not np.any(selected):
            stats[name] = {"mean": None, "max": None, "count": 0.0}
            continue
        mean = float(np.mean(rel[selected]))
        max_value = float(np.max(rel[selected]))
        stats[name] = {"mean": mean, "max": max_value, "count": float(np.sum(selected))}
        if mean > worst_mean:
            worst_mean = mean
            worst_region = name
    stats["worst_region"] = worst_region
    return stats


def _prepare_meta(
    voltage: np.ndarray,
    current: np.ndarray,
    config: Config,
    params_meta: dict | None,
    verbose: bool,
) -> dict:
    with _stdout_policy(verbose):
        meta = _copy_params_meta(params_meta) if params_meta is not None else initialize_parameters(voltage, current, config)
    return _prepare_params_meta(meta, config)


def _build_result(
    voltage: np.ndarray,
    current: np.ndarray,
    params: np.ndarray,
    fit_results: dict,
    params_meta: dict,
    config: Config,
    options: FitStrategyOptions,
) -> FitResult:
    diagnostics = fit_results.get("diagnostics")
    if diagnostics is None:
        diagnostics = fit_diagnostics(voltage, current, params, fit_results, params_meta, config)
        fit_results["diagnostics"] = diagnostics
    diagnostics["strategy"] = normalize_strategy_name(options.name)
    diagnostics["region_weights"] = {
        "reverse": float(options.reverse_weight),
        "near_zero": float(options.near_zero_weight),
        "forward": float(options.forward_weight),
        "high_forward": float(options.high_forward_weight),
    }
    diagnostics["region_stats"] = region_error_stats(voltage, current, fit_results["JD"], config, options)
    currents = calculate_currents(voltage, params, config)
    return FitResult(
        params=_as_vector(params),
        fit_results=fit_results,
        currents=currents,
        stats=diagnostics["stats"],
        diagnostics=diagnostics,
        config=config,
        params_meta=_prepare_params_meta(params_meta, config),
    )


def _quick_global(
    voltage: np.ndarray,
    current: np.ndarray,
    config: Config,
    params_meta: dict | None,
    options: FitStrategyOptions,
    verbose: bool,
) -> FitResult:
    cfg = clone_config(config)
    cfg.optimization.staged_fallback = False
    cfg.optimization.max_attempts = 1
    cfg.optimization.max_retries = 0
    result = run_fit(voltage, current, cfg, params_meta, verbose=verbose)
    result.diagnostics["strategy"] = QUICK_GLOBAL
    result.diagnostics["region_weights"] = {
        "reverse": 1.0,
        "near_zero": 1.0,
        "forward": 1.0,
        "high_forward": 1.0,
    }
    result.diagnostics["region_stats"] = region_error_stats(
        voltage,
        current,
        result.fit_results["JD"],
        result.config,
        FitStrategyOptions(name=QUICK_GLOBAL, reverse_weight=1.0, near_zero_weight=1.0, forward_weight=1.0, high_forward_weight=1.0),
    )
    result.fit_results["diagnostics"] = result.diagnostics
    return result


def _robust_global(
    voltage: np.ndarray,
    current: np.ndarray,
    config: Config,
    params_meta: dict | None,
    options: FitStrategyOptions,
    verbose: bool,
) -> FitResult:
    cfg = clone_config(config)
    cfg.optimization.staged_fallback = False
    cfg.optimization.max_attempts = 1
    cfg.optimization.max_retries = 0
    cfg.optimization.least_squares_loss = options.robust_loss
    cfg.optimization.loss_f_scale = max(1e-12, float(options.robust_f_scale))
    result = run_fit(voltage, current, cfg, params_meta, verbose=verbose)
    result.diagnostics["strategy"] = ROBUST_GLOBAL
    result.diagnostics["robust_loss"] = cfg.optimization.least_squares_loss
    result.diagnostics["loss_f_scale"] = cfg.optimization.loss_f_scale
    result.diagnostics["region_weights"] = {
        "reverse": 1.0,
        "near_zero": 1.0,
        "forward": 1.0,
        "high_forward": 1.0,
    }
    result.diagnostics["region_stats"] = region_error_stats(
        voltage,
        current,
        result.fit_results["JD"],
        result.config,
        FitStrategyOptions(name=ROBUST_GLOBAL, reverse_weight=1.0, near_zero_weight=1.0, forward_weight=1.0, high_forward_weight=1.0),
    )
    result.fit_results["diagnostics"] = result.diagnostics
    return result


def _weighted_regions(
    voltage: np.ndarray,
    current: np.ndarray,
    config: Config,
    params_meta: dict | None,
    options: FitStrategyOptions,
    verbose: bool,
) -> FitResult:
    cfg = clone_config(config)
    meta = _prepare_meta(voltage, current, cfg, params_meta, verbose)
    x0 = _params_to_optimizer(meta["x0"], meta)
    point_weights = region_weights(voltage, options)
    fun = lambda x: error_function(
        x,
        voltage,
        current,
        meta,
        cfg,
        cfg.regularization.prior,
        point_weights=point_weights,
    )
    lb, ub = _optimizer_bounds(meta)
    rng = np.random.default_rng(cfg.optimization.random_seed)
    with _stdout_policy(verbose):
        x_opt, resnorm = run_with_multistart(fun, x0, lb, ub, cfg.optimization, max_nfev=8000, tol=1e-10, rng=rng)
    params = _optimizer_to_params(x_opt, meta)
    predicted = diode_model(voltage, params, cfg)
    fit_results = {
        "JD": predicted,
        "resnorm": float(resnorm),
        "relative_errors": relative_errors(predicted, current),
    }
    return _build_result(voltage, current, params, fit_results, meta, cfg, options)


def _staged_physical(
    voltage: np.ndarray,
    current: np.ndarray,
    config: Config,
    params_meta: dict | None,
    options: FitStrategyOptions,
    verbose: bool,
) -> FitResult:
    cfg = clone_config(config)
    cfg.optimization.staged_fallback = True
    meta = _prepare_meta(voltage, current, cfg, params_meta, verbose)
    x0 = _params_to_optimizer(meta["x0"], meta)
    rng = np.random.default_rng(cfg.optimization.random_seed)
    with _stdout_policy(verbose):
        staged_start, rel_errors = fit_negative_region(voltage, current, x0, meta, cfg, rng)
        staged_start, _ = fit_positive_region(voltage, current, staged_start, meta, cfg, rel_errors, rng)
        params, fit_results = final_optimization(
            voltage,
            current,
            staged_start,
            meta,
            cfg,
            rng,
            max_attempts=max(1, min(3, int(cfg.optimization.max_attempts))),
        )
    return _build_result(voltage, current, params, fit_results, meta, cfg, options)


def run_fit_strategy(
    data_v: np.ndarray,
    data_jd: np.ndarray,
    config: Config | None = None,
    params_meta: dict | None = None,
    options: FitStrategyOptions | None = None,
    *,
    verbose: bool = False,
) -> FitResult:
    opts = options or FitStrategyOptions()
    opts.name = normalize_strategy_name(opts.name)
    voltage = _as_vector(data_v)
    current = _as_vector(data_jd)
    cfg = clone_config(config)

    if opts.name == QUICK_GLOBAL:
        return _quick_global(voltage, current, cfg, params_meta, opts, verbose)
    if opts.name == ROBUST_GLOBAL:
        return _robust_global(voltage, current, cfg, params_meta, opts, verbose)
    if opts.name == WEIGHTED_REGIONS:
        return _weighted_regions(voltage, current, cfg, params_meta, opts, verbose)
    if opts.name == STAGED_PHYSICAL:
        return _staged_physical(voltage, current, cfg, params_meta, opts, verbose)
    raise ValueError(f"Unknown fit strategy: {opts.name!r}")


def run_strategy_sweep(
    data_v: np.ndarray,
    data_jd: np.ndarray,
    config: Config | None = None,
    params_meta: dict | None = None,
    base_options: FitStrategyOptions | None = None,
    *,
    verbose: bool = False,
) -> list[FitResult]:
    voltage = _as_vector(data_v)
    current = _as_vector(data_jd)
    cfg = clone_config(config)
    base_meta = _prepare_meta(voltage, current, cfg, params_meta, verbose)
    results: list[FitResult] = []
    for spec in default_strategy_sweep_specs(base_options):
        meta = _copy_params_meta(base_meta)
        fit = run_fit_strategy(voltage, current, cfg, meta, spec.options, verbose=verbose)
        score, terms = composite_fit_score(fit)
        fit.diagnostics["strategy_preset"] = spec.label
        fit.diagnostics["composite_score"] = score
        fit.diagnostics["score_terms"] = terms
        fit.fit_results["diagnostics"] = fit.diagnostics
        results.append(fit)
    return sorted(results, key=lambda item: (item.diagnostics.get("composite_score", np.inf), item.stats["mean"], item.stats["max"]))
