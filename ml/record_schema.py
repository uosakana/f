from __future__ import annotations

from datetime import datetime
from typing import Any


SCHEMA_VERSION = 2
RECORD_TYPE = "fit_label"

QUALITY_VALUES = ("good", "acceptable", "poor", "reject")
CONFIDENCE_VALUES = ("high", "medium", "low")
HYPOTHESIS_VALUES = (
    "none",
    "leakage_reduced",
    "leakage_increased",
    "recombination_changed",
    "series_resistance_changed",
    "interface_passivation",
    "other",
)
EVIDENCE_VALUES = (
    "crack",
    "pinhole",
    "morphology",
    "interlayer",
    "reference_comparison",
    "device_structure",
)
ACCEPT_REASON_VALUES = (
    "global_error_ok",
    "reverse_region_ok",
    "forward_region_ok",
    "high_forward_region_ok",
    "visual_fit_ok",
    "parameter_plausible",
)
MAIN_ISSUE_VALUES = (
    "none",
    "reverse_mismatch",
    "forward_mismatch",
    "high_forward_mismatch",
    "boundary_hit",
    "parameter_coupling",
    "wrong_model",
    "other",
)
NEXT_ACTION_VALUES = (
    "rerun_m_scan",
    "retry_weighted",
    "manual_refit_needed",
    "collect_more_evidence",
    "reject_for_training",
)
SAMPLE_ROLE_VALUES = ("unknown", "reference", "control", "treatment", "target")
FIT_STRATEGY_VALUES = ("auto", "quick_global", "robust_global", "weighted_regions", "staged_physical", "continuation_fit")


def _clean_text(value: Any, *, max_len: int = 500) -> str:
    if value is None:
        return ""
    text = str(value).strip()
    if len(text) > max_len:
        return text[:max_len]
    return text


def _choice(value: Any, allowed: tuple[str, ...], default: str) -> str:
    text = _clean_text(value, max_len=80).lower()
    return text if text in allowed else default


def _bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "y", "on"}
    return bool(value)


def _number(value: Any, default: float | None = None) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    return number


def _text_list(values: Any, allowed: tuple[str, ...] | None = None) -> list[str]:
    if values is None:
        return []
    if isinstance(values, str):
        raw_values = [values]
    else:
        try:
            raw_values = list(values)
        except TypeError:
            raw_values = [values]

    cleaned: list[str] = []
    for value in raw_values:
        text = _clean_text(value, max_len=80).lower()
        if not text:
            continue
        if allowed is not None and text not in allowed:
            continue
        if text not in cleaned:
            cleaned.append(text)
    return cleaned


def normalize_labels(raw: dict[str, Any] | None) -> dict[str, Any]:
    labels = raw or {}
    return {
        "accepted": _bool(labels.get("accepted")),
        "manual_adjusted": _bool(labels.get("manual_adjusted")),
        "quality": _choice(labels.get("quality"), QUALITY_VALUES, "acceptable"),
        "confidence": _choice(labels.get("confidence"), CONFIDENCE_VALUES, "medium"),
        "hypothesis": _choice(labels.get("hypothesis"), HYPOTHESIS_VALUES, "none"),
        "external_evidence": _text_list(labels.get("external_evidence"), EVIDENCE_VALUES),
        "accept_reasons": _text_list(labels.get("accept_reasons"), ACCEPT_REASON_VALUES),
        "main_issue": _choice(labels.get("main_issue"), MAIN_ISSUE_VALUES, "none"),
        "next_actions": _text_list(labels.get("next_actions"), NEXT_ACTION_VALUES),
        "notes": _clean_text(labels.get("notes"), max_len=3000),
    }


def normalize_sample_context(raw: dict[str, Any] | None) -> dict[str, Any]:
    context = raw or {}
    return {
        "sample_id": _clean_text(context.get("sample_id"), max_len=120),
        "batch": _clean_text(context.get("batch"), max_len=120),
        "role": _choice(context.get("role"), SAMPLE_ROLE_VALUES, "unknown"),
        "structure": _clean_text(context.get("structure"), max_len=500),
        "process": _clean_text(context.get("process"), max_len=500),
        "expected_outcome": _clean_text(context.get("expected_outcome"), max_len=500),
        "comparison_group": _clean_text(context.get("comparison_group"), max_len=120),
    }


def normalize_analysis_settings(raw: dict[str, Any] | None) -> dict[str, Any]:
    settings = raw or {}
    weights = settings.get("region_weights") or {}
    return {
        "fit_strategy": _choice(settings.get("fit_strategy"), FIT_STRATEGY_VALUES, "quick_global"),
        "scan_m": _bool(settings.get("scan_m")),
        "use_best_m_after_scan": _bool(settings.get("use_best_m_after_scan", True)),
        "compare_models": _bool(settings.get("compare_models")),
        "m_values": _clean_text(settings.get("m_values"), max_len=200),
        "region_weights": {
            "reverse": _number(weights.get("reverse")),
            "near_zero": _number(weights.get("near_zero")),
            "forward": _number(weights.get("forward")),
            "high_forward": _number(weights.get("high_forward")),
        },
    }


def normalize_record_payload(
    payload: dict[str, Any],
    *,
    record_id: str,
    saved_at: str | None = None,
) -> dict[str, Any]:
    timestamp = saved_at or datetime.now().isoformat(timespec="seconds")
    return {
        "schema_version": SCHEMA_VERSION,
        "record_type": RECORD_TYPE,
        "record_id": record_id,
        "created_at": _clean_text(payload.get("created_at"), max_len=80) or timestamp,
        "saved_at": timestamp,
        "source": "web_app",
        "data_selection": payload.get("data_selection") or {},
        "sample_context": normalize_sample_context(payload.get("sample_context")),
        "analysis_settings": normalize_analysis_settings(payload.get("analysis_settings")),
        "manual_parameters": payload.get("manual_parameters") or {},
        "manual_history": payload.get("manual_history") or [],
        "labels": normalize_labels(payload.get("labels")),
        "result": payload.get("result") or {},
    }
