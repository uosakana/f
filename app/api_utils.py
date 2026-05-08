from __future__ import annotations

import json
import re
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np

from ml.record_schema import normalize_record_payload
from fit.advice import build_fit_advice


ROOT = Path(__file__).resolve().parents[1]
STATIC_DIR = ROOT / "app" / "static"
UPLOAD_DIR = ROOT / "app_data" / "uploads"
RECORD_DIR = ROOT / "app_data" / "records"
UPLOADS: dict[str, Path] = {}
PARAM_LB = np.array([1e-12, 1e1, 1e5, 1e-10], dtype=float)
PARAM_UB = np.array([1e-6, 1e4, 1e10, 1e-5], dtype=float)
PARAM_SCALE = np.array([1e-9, 1e3, 1e7, 1e-8], dtype=float)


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
        return (1.8, 2.0, 2.4, 2.8, 3.2)
    return tuple(float(value) for value in values)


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


def params_meta_from_values(params: np.ndarray) -> dict[str, np.ndarray]:
    values = np.asarray(params, dtype=float).reshape(-1)
    if values.size != 4:
        raise ValueError("Expected four parameters: J0, Rs, Rsh, k.")
    return {
        "x0": np.clip(values, PARAM_LB, PARAM_UB),
        "lb": PARAM_LB.copy(),
        "ub": PARAM_UB.copy(),
        "scale_factors": PARAM_SCALE.copy(),
    }


def json_compatible(value: Any) -> Any:
    if isinstance(value, np.ndarray):
        return value.tolist()
    if isinstance(value, np.generic):
        return value.item()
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


def serialize_fit(result) -> dict[str, Any]:
    fit = result.fit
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
                "m": item.m,
                "params": item.params,
                "stats": item.stats,
                "diagnostics": item.diagnostics,
            }
            for item in result.m_scan
        ],
        "model_comparison": [
            {
                "name": item.spec.name,
                "description": item.spec.description,
                "params": item.params,
                "stats": item.stats,
                "aic": item.aic,
                "bic": item.bic,
                "free_parameter_count": item.free_parameter_count,
                "diagnostics": item.diagnostics,
            }
            for item in result.model_comparison
        ],
    }
    if fit is None:
        payload["fit"] = None
        return payload

    payload["fit"] = {
        "m": fit.m,
        "params": fit.params,
        "stats": fit.stats,
        "diagnostics": fit.diagnostics,
        "series": {},
    }
    return payload


def fit_payload(dataset, fit, *, notes: list[str] | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "dataset": dataset.source,
        "notes": notes or [],
        "advice": build_fit_advice(fit),
        "m_scan": [],
        "model_comparison": [],
        "fit": {
            "m": fit.m,
            "params": fit.params,
            "stats": fit.stats,
            "diagnostics": fit.diagnostics,
            "series": {
                "voltage": dataset.data_v,
                "measured": dataset.data_jd,
                "fitted": fit.fit_results["JD"],
                "diode": fit.currents.diode,
                "ohmic": fit.currents.ohmic,
                "nonohmic": fit.currents.nonohmic,
                "relative_error": fit.fit_results["relative_errors"],
            },
        },
    }
    return json_compatible(payload)


def analysis_payload(dataset, analysis) -> dict[str, Any]:
    fit = analysis.fit
    if fit is None:
        raise RuntimeError("Analysis did not produce a fit result.")

    payload = serialize_fit(analysis)
    payload["dataset"] = dataset.source
    payload["fit"]["series"] = fit_payload(dataset, fit)["fit"]["series"]
    return json_compatible(payload)
