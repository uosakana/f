from __future__ import annotations

import contextlib
import copy
import io
from dataclasses import dataclass
from typing import Iterable

import numpy as np

from config import Config, load_config
from fit.initialize_parameters import initialize_parameters
from fit.model import Currents, calculate_currents, diode_model, error_function, relative_errors
from fit.optimization import (
    PARAM_NAMES,
    _copy_params_meta,
    _optimizer_bounds,
    _optimizer_to_params,
    _params_to_optimizer,
    _prepare_params_meta,
    _stats,
    fit_diagnostics,
    perform_fitting,
    run_with_multistart,
)


@dataclass
class FitResult:
    params: np.ndarray
    fit_results: dict
    currents: Currents
    stats: dict[str, float]
    diagnostics: dict
    config: Config
    params_meta: dict

    @property
    def m(self) -> float:
        return float(self.config.physics.m)


@dataclass
class ModelSpec:
    name: str
    free_mask: np.ndarray
    fixed_values: dict[str, float]
    description: str


@dataclass
class ModelFitResult:
    spec: ModelSpec
    params: np.ndarray
    fit_results: dict
    stats: dict[str, float]
    diagnostics: dict
    aic: float
    bic: float
    free_parameter_count: int


def _as_vector(values) -> np.ndarray:
    return np.asarray(values, dtype=float).reshape(-1)


@contextlib.contextmanager
def _stdout_policy(verbose: bool):
    if verbose:
        yield
        return
    with contextlib.redirect_stdout(io.StringIO()):
        yield


def clone_config(config: Config | None = None, *, m: float | None = None) -> Config:
    cloned = copy.deepcopy(config or load_config())
    if m is not None:
        cloned.physics.m = float(m)
    return cloned


def evaluate_params(
    data_v: np.ndarray,
    data_jd: np.ndarray,
    params: np.ndarray,
    config: Config | None = None,
    params_meta: dict | None = None,
) -> FitResult:
    cfg = clone_config(config)
    voltage = _as_vector(data_v)
    current = _as_vector(data_jd)
    params = _as_vector(params)
    predicted = diode_model(voltage, params, cfg)
    fit_results = {
        "JD": predicted,
        "relative_errors": relative_errors(predicted, current),
        "resnorm": float(np.sum((predicted - current) ** 2)),
    }
    if params_meta is None:
        params_meta = {
            "x0": params.copy(),
            "lb": np.array([1e-12, 1e1, 1e5, 1e-10], dtype=float),
            "ub": np.array([1e-6, 1e4, 1e10, 1e-5], dtype=float),
            "scale_factors": np.array([1e-9, 1e3, 1e7, 1e-8], dtype=float),
        }
    prepared_meta = _prepare_params_meta(params_meta, cfg)
    diagnostics = fit_diagnostics(voltage, current, params, fit_results, prepared_meta, cfg)
    fit_results["diagnostics"] = diagnostics
    currents = calculate_currents(voltage, params, cfg)
    return FitResult(
        params=params,
        fit_results=fit_results,
        currents=currents,
        stats=diagnostics["stats"],
        diagnostics=diagnostics,
        config=cfg,
        params_meta=prepared_meta,
    )


def run_fit(
    data_v: np.ndarray,
    data_jd: np.ndarray,
    config: Config | None = None,
    params_meta: dict | None = None,
    *,
    verbose: bool = True,
) -> FitResult:
    cfg = clone_config(config)
    voltage = _as_vector(data_v)
    current = _as_vector(data_jd)
    with _stdout_policy(verbose):
        meta = _copy_params_meta(params_meta) if params_meta is not None else initialize_parameters(voltage, current, cfg)
        params, fit_results = perform_fitting(voltage, current, meta, cfg)
    diagnostics = fit_results.get("diagnostics")
    if diagnostics is None:
        diagnostics = fit_diagnostics(voltage, current, params, fit_results, meta, cfg)
        fit_results["diagnostics"] = diagnostics
    currents = calculate_currents(voltage, params, cfg)
    return FitResult(
        params=params,
        fit_results=fit_results,
        currents=currents,
        stats=diagnostics["stats"],
        diagnostics=diagnostics,
        config=cfg,
        params_meta=_prepare_params_meta(meta, cfg),
    )


def scan_m_values(
    data_v: np.ndarray,
    data_jd: np.ndarray,
    m_values: Iterable[float],
    config: Config | None = None,
    params_meta: dict | None = None,
    *,
    quick: bool = True,
    warm_start: bool = True,
    verbose: bool = False,
) -> list[FitResult]:
    voltage = _as_vector(data_v)
    current = _as_vector(data_jd)
    base_config = clone_config(config)
    m_grid = [float(value) for value in m_values]
    if not m_grid:
        raise ValueError("m_values cannot be empty.")

    with _stdout_policy(verbose):
        base_meta = _copy_params_meta(params_meta) if params_meta is not None else initialize_parameters(voltage, current, base_config)

    results: list[FitResult] = []
    next_meta = base_meta
    for m_value in m_grid:
        cfg = clone_config(base_config, m=m_value)
        if quick:
            cfg.optimization.staged_fallback = False
            cfg.optimization.max_attempts = 1
            cfg.optimization.max_retries = 0
        result = run_fit(voltage, current, cfg, next_meta, verbose=verbose)
        results.append(result)
        if warm_start:
            next_meta = _copy_params_meta(result.params_meta)
            next_meta["x0"] = result.params.copy()

    return sorted(results, key=lambda item: (item.stats["mean"], item.stats["max"]))


def default_model_specs(params_meta: dict) -> list[ModelSpec]:
    lb = _as_vector(params_meta["lb"])
    ub = _as_vector(params_meta["ub"])
    return [
        ModelSpec(
            name="full",
            free_mask=np.array([True, True, True, True]),
            fixed_values={},
            description="diode + Rs + ohmic leakage + non-ohmic leakage",
        ),
        ModelSpec(
            name="ohmic_leakage_only",
            free_mask=np.array([True, True, True, False]),
            fixed_values={"k": float(lb[3])},
            description="diode + Rs + ohmic leakage; non-ohmic term held near zero",
        ),
        ModelSpec(
            name="nonohmic_leakage_only",
            free_mask=np.array([True, True, False, True]),
            fixed_values={"Rsh": float(ub[2])},
            description="diode + Rs + non-ohmic leakage; ohmic shunt held near zero",
        ),
        ModelSpec(
            name="diode_series_only",
            free_mask=np.array([True, True, False, False]),
            fixed_values={"Rsh": float(ub[2]), "k": float(lb[3])},
            description="diode + Rs only; both leakage terms minimized",
        ),
    ]


def _apply_fixed_values(params: np.ndarray, spec: ModelSpec) -> np.ndarray:
    adjusted = params.copy()
    for name, value in spec.fixed_values.items():
        try:
            idx = PARAM_NAMES.index(name)
        except ValueError as exc:
            raise ValueError(f"Unknown parameter in model spec: {name}") from exc
        adjusted[idx] = float(value)
    return adjusted


def _information_criteria(residuals: np.ndarray, parameter_count: int) -> tuple[float, float]:
    residuals = _as_vector(residuals)
    n = max(1, residuals.size)
    rss = max(float(np.sum(residuals**2)), np.finfo(float).tiny)
    aic = n * np.log(rss / n) + 2.0 * parameter_count
    bic = n * np.log(rss / n) + parameter_count * np.log(n)
    return float(aic), float(bic)


def fit_model_spec(
    data_v: np.ndarray,
    data_jd: np.ndarray,
    spec: ModelSpec,
    config: Config | None = None,
    params_meta: dict | None = None,
    *,
    verbose: bool = False,
) -> ModelFitResult:
    cfg = clone_config(config)
    voltage = _as_vector(data_v)
    current = _as_vector(data_jd)
    with _stdout_policy(verbose):
        meta = _copy_params_meta(params_meta) if params_meta is not None else initialize_parameters(voltage, current, cfg)
    meta = _prepare_params_meta(meta, cfg)
    start_params = _apply_fixed_values(meta["x0"], spec)
    x0 = _params_to_optimizer(start_params, meta)
    mask = np.asarray(spec.free_mask, dtype=bool)
    if mask.size != len(PARAM_NAMES):
        raise ValueError(f"free_mask must contain {len(PARAM_NAMES)} entries.")

    fun = lambda x: error_function(
        x,
        voltage,
        current,
        meta,
        cfg,
        cfg.regularization.prior,
        mask,
        x0,
    )
    lb, ub = _optimizer_bounds(meta, mask)
    rng = np.random.default_rng(cfg.optimization.random_seed)
    with _stdout_policy(verbose):
        x_opt, resnorm = run_with_multistart(fun, x0[mask], lb, ub, cfg.optimization, max_nfev=8000, tol=1e-10, rng=rng)

    x_full = x0.copy()
    x_full[mask] = x_opt
    params = _optimizer_to_params(x_full, meta)
    params = _apply_fixed_values(params, spec)
    predicted = diode_model(voltage, params, cfg)
    fit_results = {
        "JD": predicted,
        "resnorm": float(resnorm),
        "relative_errors": relative_errors(predicted, current),
    }
    diagnostics = fit_diagnostics(voltage, current, params, fit_results, meta, cfg)
    fit_results["diagnostics"] = diagnostics
    residuals = error_function(x_opt, voltage, current, meta, cfg, cfg.regularization.prior, mask, x0)
    free_count = int(np.sum(mask))
    aic, bic = _information_criteria(residuals, free_count)
    return ModelFitResult(
        spec=spec,
        params=params,
        fit_results=fit_results,
        stats=diagnostics["stats"],
        diagnostics=diagnostics,
        aic=aic,
        bic=bic,
        free_parameter_count=free_count,
    )


def compare_models(
    data_v: np.ndarray,
    data_jd: np.ndarray,
    config: Config | None = None,
    params_meta: dict | None = None,
    specs: Iterable[ModelSpec] | None = None,
    *,
    verbose: bool = False,
) -> list[ModelFitResult]:
    cfg = clone_config(config)
    voltage = _as_vector(data_v)
    current = _as_vector(data_jd)
    with _stdout_policy(verbose):
        meta = _copy_params_meta(params_meta) if params_meta is not None else initialize_parameters(voltage, current, cfg)
    meta = _prepare_params_meta(meta, cfg)
    model_specs = list(specs) if specs is not None else default_model_specs(meta)
    results = [
        fit_model_spec(voltage, current, spec, cfg, meta, verbose=verbose)
        for spec in model_specs
    ]
    return sorted(results, key=lambda item: (item.bic, item.stats["mean"], item.stats["max"]))
