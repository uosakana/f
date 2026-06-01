from __future__ import annotations

import json
import re
import sys
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, TypedDict

import numpy as np

from ml.record_schema import component_series_is_complete, normalize_record_payload
from fit.advice import build_fit_advice
from fit.parameter_schema import (
    DEFAULT_M_VALUES,
    DEFAULT_N_VALUES,
    fit_contract_payload,
    manual_capability_payload,
    model_context_payload,
    parameter_schema_payload,
    params_meta_from_values,
)


if getattr(sys, "frozen", False):
    RESOURCE_ROOT = Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
    RUNTIME_ROOT = Path(sys.executable).resolve().parent
else:
    RESOURCE_ROOT = Path(__file__).resolve().parents[1]
    RUNTIME_ROOT = RESOURCE_ROOT

ROOT = RUNTIME_ROOT
STATIC_DIR = RESOURCE_ROOT / "app" / "static"
UPLOAD_DIR = RUNTIME_ROOT / "app_data" / "uploads"
RECORD_DIR = RUNTIME_ROOT / "app_data" / "records"
UPLOADS: dict[str, Path] = {}


class FitResultPayload(TypedDict, total=False):
    schema_version: int
    dataset: dict[str, Any]
    fit: dict[str, Any] | None
    series: dict[str, Any]
    diagnostics: dict[str, Any]
    model_context: dict[str, Any]
    parameter_schema: dict[str, Any]
    manual_capability: dict[str, Any]
    evaluator_kind: str


def safe_name(name: str | None) -> str:
    base = Path(name or "upload").name
    safe = re.sub(r"[^A-Za-z0-9_.\-\u4e00-\u9fff]+", "_", base).strip("._")
    return safe or "upload"


def save_upload(filename: str | None, content: bytes) -> tuple[str, Path]:
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    upload_id = uuid.uuid4().hex
    file_path = UPLOAD_DIR / f"{upload_id}_{safe_name(filename)}"
    file_path.write_bytes(content)
    UPLOADS[upload_id] = file_path
    return upload_id, file_path


def save_record(payload: dict[str, Any]) -> Path:
    RECORD_DIR.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    record_id = uuid.uuid4().hex[:8]
    saved_at = datetime.now().isoformat(timespec="seconds")
    record = json_compatible(
        normalize_record_payload(payload, record_id=record_id, saved_at=saved_at)
    )
    if not component_series_is_complete(record.get("component_series")):
        raise ValueError("Training record must include voltage, measured, fitted, diode, ohmic, and non-ohmic series.")
    path = RECORD_DIR / f"fit_record_{timestamp}_{record_id}.json"
    path.write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def none_if_blank(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


def parse_m_values(raw: str | None) -> tuple[float, ...]:
    values = [part.strip() for part in re.split(r"[,;\s]+", raw or "") if part.strip()]
    if not values:
        return DEFAULT_M_VALUES
    parsed = tuple(float(value) for value in values)
    if any(value <= 0.0 for value in parsed):
        raise ValueError("m_values must be positive.")
    return parsed


def parse_n_values(raw: str | None) -> tuple[float, ...]:
    values = [part.strip() for part in re.split(r"[,;\s]+", raw or "") if part.strip()]
    if not values:
        return DEFAULT_N_VALUES
    parsed = tuple(float(value) for value in values)
    if any(value <= 0.0 for value in parsed):
        raise ValueError("n_values must be positive.")
    return parsed


def optional_float(raw: str | float | None) -> float | None:
    if raw is None:
        return None
    if isinstance(raw, float):
        return raw
    value = str(raw).strip()
    if not value:
        return None
    return float(value)


def parse_params(j0: str, rs: str, rsh: str, k: str) -> np.ndarray:
    values = np.array([float(j0), float(rs), float(rsh), float(k)], dtype=float)
    if values.size != 4 or not np.all(np.isfinite(values)):
        raise ValueError("Parameters must be finite numeric values.")
    if np.any(values <= 0.0):
        raise ValueError("J0, Rs, Rsh, and k must all be positive.")
    return values


def json_compatible(value: Any) -> Any:
    if isinstance(value, np.ndarray):
        return value.tolist()
    if isinstance(value, np.generic):
        return json_compatible(value.item())
    if isinstance(value, float) and not np.isfinite(value):
        return None
    if isinstance(value, dict):
        return {key: json_compatible(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [json_compatible(item) for item in value]
    if isinstance(value, Path):
        return str(value)
    return value


def serialize_file_info(info) -> dict[str, Any]:
    return {
        "path": str(info.path),
        "suffix": info.suffix,
        "sheets": info.sheets,
        "selected_sheet": info.selected_sheet,
        "shape": info.shape,
        "preview": info.preview,
    }


def serialize_grid_window(window) -> dict[str, Any]:
    return {
        "path": str(window.path),
        "suffix": window.suffix,
        "sheet_name": window.sheet_name,
        "shape": window.shape,
        "row_offset": window.row_offset,
        "col_offset": window.col_offset,
        "rows": window.rows,
    }


def dataset_import_notes(source: dict[str, Any]) -> list[str]:
    notes: list[str] = []
    voltage = source.get("voltage_inference") or {}
    if voltage.get("action") == "inferred_excel_column":
        notes.append(f"Voltage range was auto-detected as {voltage.get('voltage_range')}.")
    elif voltage.get("action") == "generated":
        notes.append("No voltage column was auto-detected; generated voltage settings were used.")

    sign = source.get("current_sign_convention") or {}
    action = sign.get("action")
    if action in {"flip_all", "reverse_magnitude_to_negative", "forward_magnitude_to_positive", "signed_by_voltage"}:
        notes.append(sign.get("message") or "Current signs were normalized to the internal signed-current convention.")
    elif action == "ambiguous":
        notes.append("Current sign pattern was ambiguous, so imported current signs were left unchanged.")
    return notes


def serialize_model_fit(item) -> dict[str, Any]:
    diagnostics = item.diagnostics
    return {
        "name": item.spec.name,
        "stage": item.spec.stage,
        "category": item.spec.category,
        "report_role": item.spec.report_role,
        "description": item.spec.description,
        "params": item.params,
        "stats": item.stats,
        "aic": item.aic,
        "bic": item.bic,
        "free_parameter_count": item.free_parameter_count,
        "is_recommended_baseline": bool(diagnostics.get("selected_for_baseline")),
        "recommended_baseline_stage": diagnostics.get("recommended_baseline_stage"),
        "diagnostics": diagnostics,
    }


def serialize_fit(result) -> dict[str, Any]:
    fit = result.fit
    model_rows = [serialize_model_fit(item) for item in result.model_comparison]
    recommended_baseline = next((row for row in model_rows if row.get("is_recommended_baseline")), None)
    model_selection = None
    if recommended_baseline:
        model_selection = (recommended_baseline.get("diagnostics") or {}).get("model_selection")
    if model_selection is None:
        model_selection = next(
            (
                (row.get("diagnostics") or {}).get("model_selection")
                for row in model_rows
                if isinstance((row.get("diagnostics") or {}).get("model_selection"), dict)
            ),
            None,
        )
    diagnostic_ablations = [
        row for row in model_rows if row.get("category") == "diagnostic_ablation"
    ]
    payload: dict[str, Any] = {
        "notes": result.notes,
        "advice": build_fit_advice(result.fit, result.model_comparison, result.m_scan) if result.fit is not None else [],
        "strategy_sweep": [
            {
                "preset": item.diagnostics.get("strategy_preset") or item.diagnostics.get("strategy"),
                "strategy": item.diagnostics.get("strategy"),
                "score": item.diagnostics.get("composite_score"),
                "score_terms": item.diagnostics.get("score_terms", {}),
                "m": item.m,
                "params": item.params,
                "stats": item.stats,
                "region_stats": item.diagnostics.get("region_stats", {}),
                "boundary_hit_count": len(item.diagnostics.get("boundary_hits") or []),
                "warning_count": len(item.diagnostics.get("warnings") or []),
            }
            for item in getattr(result, "strategy_sweep", [])
        ],
        "m_scan": [
            {
                "n": item.n,
                "m": item.m,
                "params": item.params,
                "stats": item.stats,
                "diagnostics": item.diagnostics,
            }
            for item in result.m_scan
        ],
        "model_comparison": model_rows,
        "model_selection": model_selection,
        "recommended_baseline_model": recommended_baseline,
        "diagnostic_ablation_models": diagnostic_ablations,
        "post_fit_models": getattr(result, "post_fit_models", []),
    }
    if fit is None:
        payload["fit"] = None
        return payload

    payload["fit"] = {
        "n": fit.n,
        "m": fit.m,
        "params": fit.params,
        "stats": fit.stats,
        "diagnostics": fit.diagnostics,
        "series": {},
    }
    return payload


def _fit_series(dataset, fit) -> dict[str, Any]:
    series = {
        "voltage": dataset.data_v,
        "measured": dataset.data_jd,
        "fitted": fit.fit_results["JD"],
        "diode": fit.currents.diode,
        "ohmic": fit.currents.ohmic,
        "nonohmic": fit.currents.nonohmic,
        "relative_error": fit.fit_results["relative_errors"],
    }
    for key in ("recombination", "diffusion"):
        values = fit.fit_results.get(key)
        if values is not None:
            series[key] = values
    return series


def _attach_fit_result_contract(payload: dict[str, Any], dataset, fit, series: dict[str, Any]) -> FitResultPayload:
    manual_capability = manual_capability_payload(fit)
    payload["schema_version"] = 1
    payload["dataset"] = dataset.source
    payload["series"] = series
    payload["diagnostics"] = fit.diagnostics
    payload["model_context"] = model_context_payload(fit)
    payload["parameter_schema"] = parameter_schema_payload(fit)
    payload["manual_capability"] = manual_capability
    payload["evaluator_kind"] = manual_capability["evaluator_kind"]
    if payload.get("fit") is not None:
        payload["fit"]["diagnostics"] = fit.diagnostics
        payload["fit"]["series"] = series
    return payload


def fit_payload(dataset, fit, *, notes: list[str] | None = None) -> FitResultPayload:
    import_notes = dataset_import_notes(dataset.source)
    series = _fit_series(dataset, fit)
    payload: dict[str, Any] = {
        "dataset": dataset.source,
        "notes": import_notes + (notes or []),
        "advice": build_fit_advice(fit),
        "m_scan": [],
        "model_comparison": [],
        "fit": {
            "n": fit.n,
            "m": fit.m,
            "params": fit.params,
            "stats": fit.stats,
            "diagnostics": fit.diagnostics,
            "series": series,
        },
    }
    _attach_fit_result_contract(payload, dataset, fit, series)
    return json_compatible(payload)


def analysis_payload(dataset, analysis) -> FitResultPayload:
    fit = analysis.fit
    if fit is None:
        raise RuntimeError("Analysis did not produce a fit result.")

    payload = serialize_fit(analysis)
    payload["notes"] = dataset_import_notes(dataset.source) + list(payload.get("notes") or [])
    _attach_fit_result_contract(payload, dataset, fit, _fit_series(dataset, fit))
    return json_compatible(payload)
