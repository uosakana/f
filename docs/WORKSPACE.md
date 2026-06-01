# Workspace Organization

This repository is organized around the dark-current JV/I-V fitting workflow. Keep code changes grouped by topic so fitting behavior, web API behavior, frontend state flow, data import, post-fit model work, ML records, docs, and tests can be reviewed independently.

## Source Areas

- `main.py`: non-interactive batch CLI entry point.
- `desktop_app.py`: local desktop launcher for the web app.
- `app/`: FastAPI backend, local assistant, static frontend assets.
- `data_io/`: Excel, CSV, TXT, and CV import helpers.
- `fit/`: fitting configuration, core optimizer, model selection, post-fit models, workflow orchestration.
- `ml/`: record schema, feature extraction, recommendation, dataset export, baseline training.
- `result/`: plotting and result persistence helpers.
- `tests/`: unittest coverage for importers, contracts, model selection, workflow display decisions, exports.
- `docs/`: project notes, model assumptions, metadata templates, and workspace guidance.

## Runtime Data

The following are runtime or experiment outputs and should stay out of normal source commits:

- `app_data/uploads/`
- `app_data/records/`
- `app_data/datasets/`
- `app_data/packages/`
- `app_data/models/`
- `outputs/`
- local raw Excel/TXT measurement files
- `__pycache__/`

If curated training examples are ever versioned, put only reviewed and de-identified examples under a dedicated versioned directory such as `datasets/curated/`.

## Pending Change Groups

Use these groups when staging or reviewing the current uncommitted work. Do not mix groups unless the change is intentionally cross-cutting.

Review a group with:

```powershell
git diff -- <paths>
```

Stage a group with:

```powershell
git add -- <paths>
```

Use the exact path lists below as the review boundary for each topic.

### workspace-entry

- `.gitignore`
- `README.md`
- `main.py`
- `desktop_app.py`
- deleted `app/server.py`

### web-api

- `app/fastapi_server.py`
- `app/api_utils.py`
- `app/local_assistant.py`

### frontend-flow

- `app/static/app.js`
- `app/static/index.html`
- `app/static/styles.css`

### data-import

- `data_io/__init__.py`
- `data_io/data_source.py`
- `data_io/cv_import.py`
- `data_io/txt_import.py`

### fit-core

- `config.py`
- `fit/__init__.py`
- `fit/advice.py`
- `fit/core.py`
- `fit/initialize_parameters.py`
- `fit/optimization.py`
- `fit/parameter_schema.py`
- `fit/region_stats.py`
- `fit/strategy.py`
- `fit/workflow.py`

### post-fit-models

- `fit/post_fit.py`
- `fit/cqd_heterointerface.py`

### ml-records

- `ml/record_schema.py`
- `ml/record_features.py`
- `ml/recommender.py`

### docs

- `docs/WORKSPACE.md`: workspace boundaries and staging groups.
- `docs/ML_RECORDS_AND_TRAINING.md`: current ML record, dataset, package, and baseline training flow.
- `docs/MODEL_SELECTION.md`: current model-selection roadmap.
- `docs/PHYSICS_PARAMETER_REQUIREMENTS.md`: metadata needed for advanced physical models.
- `docs/DEVICE_METADATA_TEMPLATE.md`: reusable metadata template.
- `docs/LITERATURE_PRIORS_PBS_CQD_NORMAL_PD.md`: retained literature-prior summary.
- Removed early encoded/stale planning notes and raw extraction drafts.

### tests

- `tests/*`
- deleted `test_vectorization.py`

## Suggested Review Order

1. `fit-core`: establishes the shared parameter schema, default grids, model selection, optimizer behavior, and workflow result semantics.
2. `web-api`: serializes the fit contract and exposes `/api/fit-contract`; depends on the schema and workflow result shape.
3. `frontend-flow`: consumes `manual_capability`, keeps auto/display/manual/accepted results separate, and gates live manual evaluation.
4. `ml-records`: normalizes saved records produced by the new payload shape and keeps older records readable.
5. `data-import` and `post-fit-models`: review independently after the main contract boundary is clear.
6. `workspace-entry`, `docs`, and `tests`: review last so entry-point docs and coverage match the final boundaries.

## Current Staging Paths

Use these commands only when the corresponding topic has been reviewed. They are intentionally separated so commits can stay narrow.

```powershell
git add -- .gitignore README.md main.py desktop_app.py app/server.py
git add -- app/fastapi_server.py app/api_utils.py app/local_assistant.py
git add -- app/static/app.js app/static/index.html app/static/styles.css
git add -- data_io/__init__.py data_io/data_source.py data_io/cv_import.py data_io/txt_import.py
git add -- config.py fit/__init__.py fit/advice.py fit/core.py fit/initialize_parameters.py fit/optimization.py fit/parameter_schema.py fit/region_stats.py fit/strategy.py fit/workflow.py
git add -- fit/post_fit.py fit/cqd_heterointerface.py
git add -- ml/record_schema.py ml/record_features.py ml/recommender.py
git add -- docs/WORKSPACE.md docs/ML_RECORDS_AND_TRAINING.md docs/MODEL_SELECTION.md docs/PHYSICS_PARAMETER_REQUIREMENTS.md docs/DEVICE_METADATA_TEMPLATE.md docs/LITERATURE_PRIORS_PBS_CQD_NORMAL_PD.md docs/FIT_STRATEGY_PLAN.md docs/LABEL_SCHEMA.md docs/ML_BASELINE.md docs/ML_PLAN.md docs/PROJECT_STATUS.md docs/TRAINING_DATA_WORKFLOW.md
git add -- tests test_vectorization.py
```

## Contract Boundary

Backend result payloads should expose these top-level fields consistently:

- `dataset`
- `fit`
- `series`
- `diagnostics`
- `model_context`
- `parameter_schema`
- `manual_capability`
- `evaluator_kind`

The frontend should treat `manual_capability.can_evaluate` as the authority for manual live evaluation. ML record code should accept both `result.series` and `result.fit.series`, then normalize saved records so both positions are populated.

Frontend result handling should also normalize `result.series` and `result.fit.series` before rendering, exporting, or saving. This keeps reopened fitpacks and direct API responses on the same shape.

`parameter_schema.parameters` may include `lower`, `upper`, and `scale` only when the bounds belong to the same parameter names. Base `J0/Rs/Rsh/k` fits expose the shared bounds from `fit/parameter_schema.py`; post-fit or custom displays should omit bounds unless their own parameter metadata names match the displayed parameter names.

Diagnostic layers should stay separate:

- Deep Auto controls strategy sweep and bounded `n/m` profiling.
- M-model selection controls baseline-family ranking and M4 rescue.
- Post-fit diagnostics run slower physical candidates and core-window checks after the baseline result.
