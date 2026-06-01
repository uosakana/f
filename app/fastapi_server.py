from __future__ import annotations

import math
from io import BytesIO
from pathlib import Path
from urllib.parse import quote

import uvicorn
from fastapi import Body, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from openpyxl import Workbook

from app.api_utils import (
    STATIC_DIR,
    UPLOADS,
    analysis_payload,
    fit_contract_payload,
    fit_payload,
    none_if_blank,
    optional_float,
    params_meta_from_values,
    parse_n_values,
    parse_params,
    parse_m_values,
    save_record,
    save_upload,
    safe_name,
    serialize_file_info,
    serialize_grid_window,
    json_compatible,
)
from app.local_assistant import answer_local_assistant
from data_io import (
    DataSelection,
    block_series_rows,
    block_to_csv,
    find_block,
    inspect_file,
    load_dataset,
    parse_txt_file,
    read_grid_window,
)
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


@app.get("/api/fit-contract")
def fit_contract_endpoint():
    return {"ok": True, "contract": json_compatible(fit_contract_payload())}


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
    scan_n: bool = Form(default=False),
    use_best_m_after_scan: bool = Form(default=True),
    compare_models: bool = Form(default=False),
    post_fit_models: bool = Form(default=False),
    m_values: str = Form(default=""),
    n_values: str = Form(default=""),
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
            scan_n=scan_n,
            use_best_m_after_scan=use_best_m_after_scan,
            compare_models=run_compare,
            post_fit_models=post_fit_models,
            m_values=parse_m_values(m_values),
            n_values=parse_n_values(n_values),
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


@app.post("/api/txt-import/parse")
async def txt_import_parse_endpoint(file: UploadFile = File(...)):
    try:
        content = await file.read()
        if not content:
            raise ValueError("Upload a non-empty txt file.")
        upload_id, file_path = save_upload(file.filename or "import.txt", content)
        parsed = parse_txt_file(file_path)
        return {"ok": True, "upload_id": upload_id, "txt": json_compatible(parsed)}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/txt-import/activate")
async def txt_import_activate_endpoint(payload: dict = Body(...)):
    try:
        upload_id = str(payload.get("upload_id") or "").strip()
        block_id = str(payload.get("block_id") or "").strip()
        if not upload_id or not block_id:
            raise ValueError("TXT upload_id and block_id are required.")
        file_path = UPLOADS.get(upload_id)
        if file_path is None:
            raise ValueError("Unknown TXT upload id. Upload the txt file again.")

        parsed = parse_txt_file(file_path)
        block = find_block(parsed, block_id)
        voltage_min = optional_float(payload.get("voltage_min"))
        voltage_max = optional_float(payload.get("voltage_max"))
        rows = block_series_rows(block, voltage_min=voltage_min, voltage_max=voltage_max)
        csv_text = block_to_csv(block, voltage_min=voltage_min, voltage_max=voltage_max)
        csv_name = f"{file_path.stem}_{block_id}.csv"
        generated_upload_id, generated_path = save_upload(csv_name, csv_text.encode("utf-8"))
        info = inspect_file(generated_path)
        point_count = len(rows)
        activated_voltage = [row[0] for row in rows]
        selection = {
            "voltage_range": f"A1:A{point_count}",
            "current_range": f"B1:B{point_count}",
            "cell_range": "",
            "sheet_name": "",
        }
        activated_block = {
            **block,
            "point_count": point_count,
            "voltage_range": [min(activated_voltage), max(activated_voltage)] if activated_voltage else None,
            "fit_voltage_range": {
                "requested_min": voltage_min,
                "requested_max": voltage_max,
            },
        }
        return {
            "ok": True,
            "upload_id": generated_upload_id,
            "file": serialize_file_info(info),
            "selection": selection,
            "block": json_compatible(activated_block),
        }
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
    param_n: str = Form(default=""),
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
        n_value = optional_float(param_n)
        m_value = optional_float(param_m)
        config = clone_config(n=n_value, m=m_value) if n_value is not None or m_value is not None else None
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


def _xlsx_cell_value(value):
    if value is None:
        return None
    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return str(value)
    return numeric if math.isfinite(numeric) else None


def _component_workbook_bytes(component_series: dict, sample_context: dict | None = None) -> bytes:
    columns = component_series.get("columns") or []
    data = component_series.get("data") or {}
    point_count = int(component_series.get("point_count") or 0)
    if point_count <= 0:
        raise ValueError("Component series is empty. Run a fit before exporting XLSX.")
    if not columns:
        raise ValueError("Component series has no column definitions.")
    if not isinstance(data, dict):
        raise ValueError("Component series data must be an object keyed by column.")

    keys: list[str] = []
    labels: list[str] = []
    for index, column in enumerate(columns, start=1):
        if not isinstance(column, dict):
            raise ValueError(f"Component column {index} is invalid.")
        key = str(column.get("key") or "").strip()
        if not key:
            raise ValueError(f"Component column {index} has no key.")
        keys.append(key)
        labels.append(str(column.get("label") or key))
        values = data.get(key)
        if not isinstance(values, list) or len(values) < point_count:
            raise ValueError(f"Component column {key!r} has fewer than {point_count} point(s).")

    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "components"
    sheet.append(labels)
    sheet.freeze_panes = "A2"
    for row_index in range(point_count):
        sheet.append([_xlsx_cell_value(data[key][row_index]) for key in keys])
    for column_cells in sheet.columns:
        header = str(column_cells[0].value or "")
        sheet.column_dimensions[column_cells[0].column_letter].width = min(max(len(header) + 2, 14), 28)

    if isinstance(sample_context, dict) and sample_context:
        metadata = workbook.create_sheet("metadata")
        metadata.append(["field", "value"])
        for key in ("sample_id", "batch", "structure", "process", "comparison_group", "aging_days"):
            value = sample_context.get(key)
            if value not in (None, ""):
                metadata.append([key, str(value)])
        metadata.append(["point_count", point_count])
        metadata.column_dimensions["A"].width = 22
        metadata.column_dimensions["B"].width = 48

    output = BytesIO()
    workbook.save(output)
    return output.getvalue()


@app.post("/api/export/components-xlsx")
async def export_components_xlsx_endpoint(payload: dict = Body(...)):
    try:
        sample_context = payload.get("sample_context") or {}
        content = _component_workbook_bytes(payload.get("component_series") or {}, sample_context)
        sample_id = ""
        if isinstance(sample_context, dict):
            sample_id = str(sample_context.get("sample_id") or "").strip()
        sample_id = sample_id or str(payload.get("sample_name") or "").strip() or "fit-components"
        utf8_filename = f"{safe_name(sample_id)}_components.xlsx"
        ascii_stem = safe_name(sample_id).encode("ascii", errors="ignore").decode("ascii").strip("._")
        ascii_filename = f"{ascii_stem or 'fit-components'}_components.xlsx"
        disposition = f'attachment; filename="{ascii_filename}"; filename*=UTF-8\'\'{quote(utf8_filename)}'
        return Response(
            content,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": disposition},
        )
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
