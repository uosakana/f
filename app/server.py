from __future__ import annotations

import argparse
import json
import mimetypes
import re
import warnings
import uuid
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

warnings.filterwarnings("ignore", category=DeprecationWarning, message="'cgi' is deprecated.*")
import cgi

import numpy as np

from data_io import DataSelection, inspect_file, load_dataset
from fit.advice import build_fit_advice
from fit.workflow import AnalysisOptions, run_analysis
from ml.record_schema import normalize_record_payload


ROOT = Path(__file__).resolve().parents[1]
STATIC_DIR = ROOT / "app" / "static"
UPLOAD_DIR = ROOT / "app_data" / "uploads"
RECORD_DIR = ROOT / "app_data" / "records"
UPLOADS: dict[str, Path] = {}


def _safe_name(name: str | None) -> str:
    base = Path(name or "upload").name
    safe = re.sub(r"[^A-Za-z0-9_.\-\u4e00-\u9fff]+", "_", base).strip("._")
    return safe or "upload"


def _json_default(value: Any):
    if isinstance(value, np.ndarray):
        return value.tolist()
    if isinstance(value, np.generic):
        return value.item()
    if isinstance(value, Path):
        return str(value)
    raise TypeError(f"Object of type {type(value).__name__} is not JSON serializable")


def _field_text(form: cgi.FieldStorage, name: str, default: str = "") -> str:
    if name not in form:
        return default
    field = form[name]
    if isinstance(field, list):
        field = field[0]
    value = field.value
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="ignore")
    return str(value)


def _field_bool(form: cgi.FieldStorage, name: str) -> bool:
    return _field_text(form, name).lower() in {"1", "true", "yes", "on"}


def _none_if_blank(value: str) -> str | None:
    value = value.strip()
    return value or None


def _parse_m_values(raw: str) -> tuple[float, ...]:
    values = [part.strip() for part in re.split(r"[,;\s]+", raw) if part.strip()]
    if not values:
        return (1.8, 2.0, 2.4, 2.8, 3.2)
    return tuple(float(value) for value in values)


def _serialize_file_info(info) -> dict[str, Any]:
    return {
        "path": str(info.path),
        "suffix": info.suffix,
        "sheets": info.sheets,
        "selected_sheet": info.selected_sheet,
        "shape": info.shape,
        "preview": info.preview,
    }


def _serialize_fit(result) -> dict[str, Any]:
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


def _analysis_payload(dataset, analysis) -> dict[str, Any]:
    fit = analysis.fit
    if fit is None:
        raise RuntimeError("Analysis did not produce a fit result.")

    rel = fit.fit_results["relative_errors"]
    payload = _serialize_fit(analysis)
    payload["dataset"] = dataset.source
    payload["fit"]["series"] = {
        "voltage": dataset.data_v,
        "measured": dataset.data_jd,
        "fitted": fit.fit_results["JD"],
        "diode": fit.currents.diode,
        "ohmic": fit.currents.ohmic,
        "nonohmic": fit.currents.nonohmic,
        "relative_error": rel,
    }
    return payload


class AppHandler(BaseHTTPRequestHandler):
    server_version = "IVFitLocal/0.1"

    def log_message(self, format: str, *args) -> None:
        return

    def _send_json(self, payload: dict[str, Any], status: int = 200) -> None:
        body = json.dumps(payload, default=_json_default).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_error(self, message: str, status: int = 400) -> None:
        self._send_json({"ok": False, "error": message}, status=status)

    def _serve_static(self, rel_path: str) -> None:
        target = (STATIC_DIR / rel_path).resolve()
        if not str(target).startswith(str(STATIC_DIR.resolve())) or not target.exists() or not target.is_file():
            self.send_error(404)
            return
        data = target.read_bytes()
        content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _read_form(self) -> cgi.FieldStorage:
        return cgi.FieldStorage(
            fp=self.rfile,
            headers=self.headers,
            environ={
                "REQUEST_METHOD": "POST",
                "CONTENT_TYPE": self.headers.get("Content-Type", ""),
                "CONTENT_LENGTH": self.headers.get("Content-Length", "0"),
            },
        )

    def do_GET(self) -> None:
        if self.path in {"/", "/index.html"}:
            self._serve_static("index.html")
            return
        if self.path.startswith("/static/"):
            self._serve_static(self.path.removeprefix("/static/"))
            return
        self.send_error(404)

    def do_POST(self) -> None:
        try:
            if self.path == "/api/inspect":
                self._handle_inspect()
                return
            if self.path == "/api/analyze":
                self._handle_analyze()
                return
            if self.path == "/api/records":
                self._handle_record()
                return
            self.send_error(404)
        except Exception as exc:
            self._send_error(str(exc), status=400)

    def _handle_inspect(self) -> None:
        form = self._read_form()
        upload_id = _field_text(form, "upload_id")
        sheet_name = _none_if_blank(_field_text(form, "sheet_name"))

        if "file" in form:
            file_field = form["file"]
            if isinstance(file_field, list):
                file_field = file_field[0]
            if not getattr(file_field, "filename", None):
                raise ValueError("No file was uploaded.")
            UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
            upload_id = uuid.uuid4().hex
            file_path = UPLOAD_DIR / f"{upload_id}_{_safe_name(file_field.filename)}"
            file_path.write_bytes(file_field.file.read())
            UPLOADS[upload_id] = file_path
        elif upload_id:
            file_path = UPLOADS.get(upload_id)
            if file_path is None:
                raise ValueError("Unknown upload id. Upload the file again.")
        else:
            raise ValueError("Upload a file before inspecting data.")

        info = inspect_file(file_path, sheet_name=sheet_name)
        self._send_json({"ok": True, "upload_id": upload_id, "file": _serialize_file_info(info)})

    def _handle_analyze(self) -> None:
        form = self._read_form()
        upload_id = _field_text(form, "upload_id")
        file_path = UPLOADS.get(upload_id)
        if file_path is None:
            raise ValueError("Upload and inspect a file before running analysis.")

        mode = _field_text(form, "mode", "fit")
        scan_m = mode in {"scan", "analyze"} or _field_bool(form, "scan_m")
        compare_models = mode in {"compare", "analyze"} or _field_bool(form, "compare_models")
        selection = DataSelection(
            path=file_path,
            sheet_name=_none_if_blank(_field_text(form, "sheet_name")),
            cell_range=_none_if_blank(_field_text(form, "cell_range")),
            voltage_range=_none_if_blank(_field_text(form, "voltage_range")),
            current_range=_none_if_blank(_field_text(form, "current_range")),
            voltage_start=float(_field_text(form, "voltage_start", "-1")),
            voltage_end=float(_field_text(form, "voltage_end", "1")),
            voltage_step=float(_field_text(form, "voltage_step", "0.01")),
        )
        dataset = load_dataset(selection)
        options = AnalysisOptions(
            run_fit=True,
            fit_strategy=_field_text(form, "fit_strategy", "quick_global"),
            sweep_strategies=_field_bool(form, "sweep_strategies"),
            reverse_weight=float(_field_text(form, "reverse_weight", "1.5")),
            near_zero_weight=float(_field_text(form, "near_zero_weight", "0.5")),
            forward_weight=float(_field_text(form, "forward_weight", "1.0")),
            high_forward_weight=float(_field_text(form, "high_forward_weight", "1.5")),
            scan_m=scan_m,
            use_best_m_after_scan=_field_bool(form, "use_best_m_after_scan") or scan_m,
            compare_models=compare_models,
            m_values=_parse_m_values(_field_text(form, "m_values")),
            fit_verbose=False,
            analysis_verbose=False,
        )
        analysis = run_analysis(dataset.data_v, dataset.data_jd, options)
        self._send_json({"ok": True, "result": _analysis_payload(dataset, analysis)})

    def _handle_record(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        payload = json.loads(self.rfile.read(length).decode("utf-8"))
        if not payload.get("result"):
            raise ValueError("Record payload must include a fitting result.")
        RECORD_DIR.mkdir(parents=True, exist_ok=True)
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        record_id = uuid.uuid4().hex[:8]
        record = normalize_record_payload(
            payload,
            record_id=record_id,
            saved_at=datetime.now().isoformat(timespec="seconds"),
        )
        path = RECORD_DIR / f"fit_record_{timestamp}_{record_id}.json"
        path.write_text(json.dumps(record, default=_json_default, ensure_ascii=False, indent=2), encoding="utf-8")
        self._send_json({"ok": True, "record_path": str(path)})


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the local I-V fitting web app.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), AppHandler)
    print(f"Local I-V fitting app running at http://{args.host}:{args.port}")
    server.serve_forever()


if __name__ == "__main__":
    main()
