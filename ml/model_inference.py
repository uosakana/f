from __future__ import annotations

import pickle
import re
from pathlib import Path
from typing import Any

from ml.baseline_training import DEFAULT_MODEL_DIR, TASK_DEFS
from ml.record_features import flatten_record


MODEL_NAME_RE = re.compile(r"^(?P<task>[a-z_]+)_random_forest_(?P<timestamp>\d{8}_\d{6})\.pkl$")


def _model_info(path: Path) -> dict[str, Any] | None:
    match = MODEL_NAME_RE.match(path.name)
    if not match:
        return None
    task = match.group("task")
    if task not in TASK_DEFS:
        return None
    metrics = path.with_name(f"{path.stem}_metrics.json")
    return {
        "task": task,
        "path": str(path),
        "metrics_path": str(metrics) if metrics.exists() else None,
        "timestamp": match.group("timestamp"),
        "modified_at": path.stat().st_mtime,
    }


def list_local_models(model_dir: str | Path = DEFAULT_MODEL_DIR) -> list[dict[str, Any]]:
    directory = Path(model_dir)
    if not directory.exists():
        return []
    models = []
    for path in directory.glob("*_random_forest_*.pkl"):
        info = _model_info(path)
        if info is not None:
            models.append(info)
    return sorted(models, key=lambda item: (item["task"], item["timestamp"]), reverse=True)


def latest_models_by_task(model_dir: str | Path = DEFAULT_MODEL_DIR) -> dict[str, dict[str, Any]]:
    latest: dict[str, dict[str, Any]] = {}
    for info in list_local_models(model_dir):
        task = info["task"]
        current = latest.get(task)
        if current is None or info["timestamp"] > current["timestamp"]:
            latest[task] = info
    return latest


def _record_for_inference(payload: dict[str, Any]) -> dict[str, Any]:
    return {
        "record_id": "current",
        "saved_at": None,
        "data_selection": payload.get("data_selection") or {},
        "sample_context": payload.get("sample_context") or {},
        "analysis_settings": payload.get("analysis_settings") or {},
        "manual_parameters": payload.get("manual_parameters") or {},
        "labels": payload.get("labels") or {},
        "result": payload.get("result") or payload,
    }


def _load_artifact(path: str | Path) -> dict[str, Any]:
    with Path(path).open("rb") as handle:
        artifact = pickle.load(handle)
    if not isinstance(artifact, dict) or "pipeline" not in artifact:
        raise ValueError(f"Model artifact is not valid: {path}")
    return artifact


def _predict_one(row: dict[str, Any], info: dict[str, Any]) -> dict[str, Any]:
    import pandas as pd

    artifact = _load_artifact(info["path"])
    features = list(artifact.get("numeric_features") or []) + list(artifact.get("categorical_features") or [])
    frame = pd.DataFrame([{feature: row.get(feature) for feature in features}], columns=features)
    pipeline = artifact["pipeline"]
    prediction = pipeline.predict(frame)[0]
    probabilities = {}
    top_probability = None
    if hasattr(pipeline, "predict_proba"):
        proba = pipeline.predict_proba(frame)[0]
        classes = getattr(pipeline, "classes_", None)
        if classes is None and hasattr(pipeline, "named_steps"):
            model = pipeline.named_steps.get("model")
            classes = getattr(model, "classes_", [])
        classes = [str(item) for item in classes]
        probabilities = {label: float(value) for label, value in zip(classes, proba)}
        if probabilities:
            top_probability = max(probabilities.values())
    return {
        "task": artifact.get("task") or info["task"],
        "prediction": str(prediction),
        "probability": top_probability,
        "probabilities": probabilities,
        "model_path": info["path"],
        "metrics_path": info.get("metrics_path"),
        "features_used": features,
    }


def predict_with_local_models(
    payload: dict[str, Any],
    model_dir: str | Path = DEFAULT_MODEL_DIR,
    *,
    tasks: list[str] | None = None,
) -> dict[str, Any]:
    latest = latest_models_by_task(model_dir)
    if tasks is not None:
        latest = {task: info for task, info in latest.items() if task in set(tasks)}
    if not latest:
        return {
            "ok": True,
            "status": "no_models",
            "message": "No local ML model artifacts were found in app_data/models.",
            "models": [],
            "predictions": {},
        }

    row = flatten_record(_record_for_inference(payload))
    predictions: dict[str, Any] = {}
    errors: dict[str, str] = {}
    for task, info in sorted(latest.items()):
        try:
            predictions[task] = _predict_one(row, info)
        except Exception as exc:
            errors[task] = str(exc)

    status = "ready" if predictions else "error"
    if predictions and errors:
        status = "partial"
    return {
        "ok": True,
        "status": status,
        "message": f"Loaded {len(predictions)} local ML model(s).",
        "models": list(latest.values()),
        "predictions": predictions,
        "errors": errors,
    }
