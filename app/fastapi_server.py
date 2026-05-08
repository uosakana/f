from __future__ import annotations

from pathlib import Path

import uvicorn
from fastapi import Body, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api_utils import (
    STATIC_DIR,
    UPLOADS,
    analysis_payload,
    fit_payload,
    none_if_blank,
    optional_float,
    params_meta_from_values,
    parse_params,
    parse_m_values,
    save_record,
    save_upload,
    serialize_file_info,
    serialize_grid_window,
)
from app.local_assistant import answer_local_assistant
from data_io import DataSelection, inspect_file, load_dataset, read_grid_window
from fit.core import clone_config, evaluate_params
from fit.workflow import AnalysisOptions, run_analysis
from ml.recommender import recommend_from_records
from ml.package_export import build_offline_data_package
from ml.model_inference import list_local_models, predict_with_local_models
from ml.record_features import export_records_dataset, list_record_summaries


app = FastAPI(title="Dark Current Fitting Workbench", version="0.1.0")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.middleware("http")
async def no_cache_static_assets(request: Request, call_next):
    response = await call_next(request)
    if request.url.path == "/" or request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store, max-age=0"
        response.headers["Pragma"] = "no-cache"
    return response


@app.get("/")
def index() -> FileResponse:
    return FileResponse(
        STATIC_DIR / "index.html",
        headers={
            "Cache-Control": "no-store, max-age=0",
            "Pragma": "no-cache",
        },
    )


@app.post("/api/inspect")
async def inspect_endpoint(
    file: UploadFile | None = File(default=None),
    upload_id: str = Form(default=""),
    sheet_name: str = Form(default=""),
):
    try:
        if file is not None and file.filename:
            content = await file.read()
            upload_id, file_path = save_upload(file.filename, content)
        elif upload_id:
            file_path = UPLOADS.get(upload_id)
            if file_path is None:
                raise ValueError("Unknown upload id. Upload the file again.")
        else:
            raise ValueError("Upload a file before inspecting data.")

        info = inspect_file(file_path, sheet_name=none_if_blank(sheet_name))
        return {"ok": True, "upload_id": upload_id, "file": serialize_file_info(info)}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/analyze")
async def analyze_endpoint(
    upload_id: str = Form(...),
    sheet_name: str = Form(default=""),
    cell_range: str = Form(default=""),
    voltage_range: str = Form(default=""),
    current_range: str = Form(default=""),
    voltage_start: float = Form(default=-1.0),
    voltage_end: float = Form(default=1.0),
    voltage_step: float = Form(default=0.01),
    mode: str = Form(default="fit"),
    fit_strategy: str = Form(default="quick_global"),
    sweep_strategies: bool = Form(default=False),
    reverse_weight: float = Form(default=1.5),
    near_zero_weight: float = Form(default=0.5),
    forward_weight: float = Form(default=1.0),
    high_forward_weight: float = Form(default=1.5),
    scan_m: bool = Form(default=False),
    use_best_m_after_scan: bool = Form(default=True),
    compare_models: bool = Form(default=False),
    m_values: str = Form(default=""),
    use_initial_params: bool = Form(default=False),
    param_j0: str = Form(default=""),
    param_rs: str = Form(default=""),
    param_rsh: str = Form(default=""),
    param_k: str = Form(default=""),
    param_m: str = Form(default=""),
):
    try:
        file_path = UPLOADS.get(upload_id)
        if file_path is None:
            raise ValueError("Upload and inspect a file before running analysis.")

        run_scan = mode in {"scan", "analyze"} or scan_m
        run_compare = mode in {"compare", "analyze"} or compare_models
        dataset = load_dataset(
            DataSelection(
                path=file_path,
                sheet_name=none_if_blank(sheet_name),
                cell_range=none_if_blank(cell_range),
                voltage_range=none_if_blank(voltage_range),
                current_range=none_if_blank(current_range),
                voltage_start=voltage_start,
                voltage_end=voltage_end,
                voltage_step=voltage_step,
            )
        )
        m_value = optional_float(param_m)
        config = clone_config(m=m_value) if m_value is not None else None
        params_meta = None
        if use_initial_params:
            params_meta = params_meta_from_values(parse_params(param_j0, param_rs, param_rsh, param_k))
        options = AnalysisOptions(
            run_fit=True,
            fit_strategy=fit_strategy,
            sweep_strategies=sweep_strategies,
            reverse_weight=reverse_weight,
            near_zero_weight=near_zero_weight,
            forward_weight=forward_weight,
            high_forward_weight=high_forward_weight,
            scan_m=run_scan,
            use_best_m_after_scan=use_best_m_after_scan,
            compare_models=run_compare,
            m_values=parse_m_values(m_values),
            fit_verbose=False,
            analysis_verbose=False,
        )
        analysis = run_analysis(dataset.data_v, dataset.data_jd, options, config=config, params_meta=params_meta)
        return {"ok": True, "result": analysis_payload(dataset, analysis)}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/grid")
async def grid_endpoint(
    upload_id: str,
    sheet_name: str = "",
    row_offset: int = 0,
    col_offset: int = 0,
    row_count: int = 500,
    col_count: int = 120,
):
    try:
        file_path = UPLOADS.get(upload_id)
        if file_path is None:
            raise ValueError("Upload and inspect a file before opening the data grid.")
        window = read_grid_window(
            file_path,
            sheet_name=none_if_blank(sheet_name),
            row_offset=row_offset,
            col_offset=col_offset,
            row_count=row_count,
            col_count=col_count,
        )
        return {"ok": True, "grid": serialize_grid_window(window)}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/evaluate")
async def evaluate_endpoint(
    upload_id: str = Form(...),
    sheet_name: str = Form(default=""),
    cell_range: str = Form(default=""),
    voltage_range: str = Form(default=""),
    current_range: str = Form(default=""),
    voltage_start: float = Form(default=-1.0),
    voltage_end: float = Form(default=1.0),
    voltage_step: float = Form(default=0.01),
    param_j0: str = Form(...),
    param_rs: str = Form(...),
    param_rsh: str = Form(...),
    param_k: str = Form(...),
    param_m: str = Form(default=""),
):
    try:
        file_path = UPLOADS.get(upload_id)
        if file_path is None:
            raise ValueError("Upload and inspect a file before evaluating parameters.")

        dataset = load_dataset(
            DataSelection(
                path=file_path,
                sheet_name=none_if_blank(sheet_name),
                cell_range=none_if_blank(cell_range),
                voltage_range=none_if_blank(voltage_range),
                current_range=none_if_blank(current_range),
                voltage_start=voltage_start,
                voltage_end=voltage_end,
                voltage_step=voltage_step,
            )
        )
        params = parse_params(param_j0, param_rs, param_rsh, param_k)
        m_value = optional_float(param_m)
        config = clone_config(m=m_value) if m_value is not None else None
        fit = evaluate_params(
            dataset.data_v,
            dataset.data_jd,
            params,
            config=config,
            params_meta=params_meta_from_values(params),
        )
        return {"ok": True, "result": fit_payload(dataset, fit, notes=["Manual parameter evaluation only; no optimization was run."])}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/records")
async def save_record_endpoint(payload: dict = Body(...)):
    try:
        if not payload.get("result"):
            raise ValueError("Record payload must include a fitting result.")
        path = save_record(payload)
        return {"ok": True, "record_path": str(path)}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/records")
async def list_records_endpoint():
    try:
        return {"ok": True, "records": list_record_summaries()}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/records/export")
async def export_records_endpoint():
    try:
        path, count = export_records_dataset()
        return {"ok": True, "dataset_path": str(path), "record_count": count}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/records/package")
async def export_records_package_endpoint(include_rejected: bool = False):
    try:
        path, _manifest = build_offline_data_package(include_rejected=include_rejected, app_version=app.version)
        return FileResponse(
            path,
            media_type="application/zip",
            filename=path.name,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/recommend")
async def recommend_endpoint(payload: dict = Body(...)):
    try:
        if not payload.get("result"):
            raise ValueError("Recommendation payload must include a fitting result.")
        return recommend_from_records(payload)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/ml/models")
async def list_ml_models_endpoint():
    try:
        return {"ok": True, "models": list_local_models()}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/ml/recommend")
async def ml_recommend_endpoint(payload: dict = Body(...)):
    try:
        if not payload.get("result"):
            raise ValueError("ML recommendation payload must include a fitting result.")
        return predict_with_local_models(payload)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/assistant/chat")
async def assistant_chat_endpoint(payload: dict = Body(...)):
    try:
        result = payload.get("result")
        if not result:
            raise ValueError("Assistant payload must include a fitting result.")
        question = str(payload.get("question") or "").strip()
        history = payload.get("history") or []
        return {"ok": True, **answer_local_assistant(question, result, history)}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def main() -> None:
    uvicorn.run("app.fastapi_server:app", host="127.0.0.1", port=8011, reload=False)


if __name__ == "__main__":
    main()
