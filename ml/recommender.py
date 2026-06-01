from __future__ import annotations

from collections import Counter, defaultdict
from typing import Any

import numpy as np

from ml.record_features import curve_features, flatten_record, load_records


FEATURE_COLUMNS = (
    "curve_points",
    "voltage_min",
    "voltage_max",
    "voltage_span",
    "current_abs_log_span",
    "reverse_points",
    "forward_points",
    "current_sign_changes",
    "reverse_log_slope",
    "forward_log_slope",
)


def _as_float(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if np.isfinite(number) else None


def _current_row(payload: dict[str, Any]) -> dict[str, Any]:
    result = payload.get("result") or payload
    fit = (result.get("fit") or {}) if isinstance(result, dict) else {}
    row: dict[str, Any] = {}
    row.update(curve_features(fit.get("series", {}) or result.get("series", {}) or {}))
    stats = fit.get("stats", {}) or {}
    diagnostics = fit.get("diagnostics", {}) or {}
    model_context = result.get("model_context", {}) or {}
    region = diagnostics.get("region_stats", {}) or {}
    row.update(
        {
            "mean_error": _as_float(stats.get("mean")),
            "max_error": _as_float(stats.get("max")),
            "m": _as_float(fit.get("m")),
            "n": _as_float(fit.get("n")),
            "fit_strategy": diagnostics.get("strategy") or model_context.get("strategy"),
            "worst_region": region.get("worst_region"),
            "evaluator_kind": result.get("evaluator_kind"),
        }
    )
    return row


def _distance(current: dict[str, Any], candidate: dict[str, Any], scales: dict[str, float]) -> float:
    total = 0.0
    count = 0
    for key in FEATURE_COLUMNS:
        a = _as_float(current.get(key))
        b = _as_float(candidate.get(key))
        if a is None or b is None:
            continue
        scale = max(scales.get(key, 1.0), 1e-12)
        total += ((a - b) / scale) ** 2
        count += 1
    if count == 0:
        return float("inf")
    return float(np.sqrt(total / count))


def _feature_scales(rows: list[dict[str, Any]]) -> dict[str, float]:
    scales: dict[str, float] = {}
    for key in FEATURE_COLUMNS:
        values = np.array([_as_float(row.get(key)) for row in rows], dtype=object)
        numeric = np.array([value for value in values if value is not None], dtype=float)
        if numeric.size < 2:
            scales[key] = 1.0
            continue
        spread = float(np.nanpercentile(numeric, 75) - np.nanpercentile(numeric, 25))
        scales[key] = spread if spread > 0.0 else float(np.nanstd(numeric) or 1.0)
    return scales


def _accepted_rows() -> list[dict[str, Any]]:
    rows = [flatten_record(record) for record in load_records()]
    return [
        row
        for row in rows
        if row.get("accepted") or row.get("quality") in {"good", "acceptable"}
    ]


def _mode(values: list[Any]) -> Any:
    clean = [value for value in values if value not in {None, ""}]
    if not clean:
        return None
    return Counter(clean).most_common(1)[0][0]


def _median(values: list[Any]) -> float | None:
    numeric = [_as_float(value) for value in values]
    clean = [value for value in numeric if value is not None]
    if not clean:
        return None
    return float(np.median(clean))


def recommend_from_records(payload: dict[str, Any], *, neighbor_count: int = 5) -> dict[str, Any]:
    current = _current_row(payload)
    accepted = _accepted_rows()
    if not accepted:
        return {
            "ok": True,
            "status": "insufficient_records",
            "message": "No accepted records are available yet. Save labeled records first.",
            "recommendation": None,
            "neighbors": [],
            "record_count": 0,
        }

    scales = _feature_scales(accepted + [current])
    ranked = sorted(
        (
            {
                "distance": _distance(current, row, scales),
                "record_id": row.get("record_id"),
                "saved_at": row.get("saved_at"),
                "fit_strategy": row.get("fit_strategy"),
                "m": row.get("m"),
                "quality": row.get("quality"),
                "confidence": row.get("confidence"),
                "hypothesis": row.get("hypothesis"),
                "sample_id": row.get("sample_id"),
                "sample_role": row.get("sample_role"),
                "comparison_group": row.get("comparison_group"),
                "mean_error": row.get("mean_error"),
                "worst_region": row.get("worst_region"),
            }
            for row in accepted
        ),
        key=lambda row: row["distance"],
    )
    neighbors = ranked[: max(1, int(neighbor_count))]

    strategies = [row.get("fit_strategy") for row in neighbors]
    m_values = [row.get("m") for row in neighbors]
    hypotheses = [row.get("hypothesis") for row in neighbors]
    worst_regions = [row.get("worst_region") for row in neighbors]
    mean_errors = [row.get("mean_error") for row in neighbors]

    region_counts = Counter([value for value in worst_regions if value])
    risk_notes: list[str] = []
    current_worst = current.get("worst_region")
    if current_worst:
        risk_notes.append(f"Current worst-error region is {current_worst}.")
    if region_counts:
        likely_region, count = region_counts.most_common(1)[0]
        risk_notes.append(f"Similar accepted records most often struggled in {likely_region} ({count}/{len(neighbors)}).")
    if _as_float(current.get("mean_error")) is not None and _median(mean_errors) is not None:
        current_mean = float(current["mean_error"])
        neighbor_mean = float(_median(mean_errors))
        if current_mean > neighbor_mean * 1.5:
            risk_notes.append("Current mean error is higher than similar accepted records; inspect weighting or manual adjustment.")

    recommendation = {
        "fit_strategy": _mode(strategies),
        "m": _median(m_values),
        "hypothesis": _mode(hypotheses),
        "expected_mean_error": _median(mean_errors),
        "risk_notes": risk_notes,
    }

    grouped: dict[str, list[float]] = defaultdict(list)
    for row in neighbors:
        strategy = row.get("fit_strategy")
        error = _as_float(row.get("mean_error"))
        if strategy and error is not None:
            grouped[strategy].append(error)
    strategy_scores = [
        {"fit_strategy": strategy, "median_mean_error": float(np.median(errors)), "count": len(errors)}
        for strategy, errors in grouped.items()
    ]
    strategy_scores.sort(key=lambda item: (item["median_mean_error"], -item["count"]))

    return {
        "ok": True,
        "status": "ready",
        "message": f"Recommendation based on {len(neighbors)} similar accepted record(s).",
        "recommendation": recommendation,
        "strategy_scores": strategy_scores,
        "neighbors": neighbors,
        "record_count": len(accepted),
    }
