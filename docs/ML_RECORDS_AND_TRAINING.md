# ML Records And Training

This document describes the current, implemented ML data flow. It replaces the
old planning notes with commands and contracts that match the repository.

## Data Flow

```text
Web app fit result
  -> labeled fit_record_*.json in app_data/records/
  -> flattened dataset CSV + manifest in app_data/datasets/
  -> optional offline zip package in app_data/packages/
  -> optional Random Forest model artifacts in app_data/models/
```

Runtime data under `app_data/` is local output and is not committed by default.

## Record Contract

Saved records use `ml.record_schema.normalize_record_payload()` and currently
write:

- `schema_version`
- `record_type`
- `data_selection`
- `sample_context`
- `analysis_settings`
- `manual_parameters`
- `manual_history`
- `fit_delta`
- `training_summary`
- `component_series`
- `labels`
- `result`

The fitting result may contain component series in either `result.series` or
`result.fit.series`. Normalization accepts both and fills both positions in the
saved record.

Important result fields for downstream analysis:

- `result.evaluator_kind`
- `result.model_context`
- `result.parameter_schema`
- `result.manual_capability`
- `result.fit.n`
- `result.fit.m`
- `result.fit.params`
- `result.fit.stats`
- `result.fit.diagnostics`

## Labels

Core label fields:

- `accepted`
- `quality`: `good`, `acceptable`, `poor`, `reject`
- `confidence`: `high`, `medium`, `low`
- `hypothesis`
- `external_evidence`
- `accept_reasons`
- `main_issue`
- `next_actions`
- `notes`

The default dataset builder keeps records where:

```text
accepted = true OR quality in {good, acceptable}
```

Use `--include-rejected` when building risk or rejection-oriented datasets.

## Build A Dataset

Build a candidate dataset from local records:

```powershell
python -m ml.build_dataset
```

Include rejected/poor records:

```powershell
python -m ml.build_dataset --include-rejected
```

Outputs:

```text
app_data/datasets/fit_dataset_<timestamp>.csv
app_data/datasets/fit_dataset_<timestamp>_manifest.json
```

The manifest records feature columns, label columns, context columns, filtering
rules, and deterministic group-hash split counts.

## Export Offline Package

Build a zip package for collecting records from an offline machine:

```powershell
python -m ml.export_package
```

Include rejected/poor records:

```powershell
python -m ml.export_package --include-rejected
```

Outputs go to:

```text
app_data/packages/
```

The package contains raw JSON records, the flattened dataset CSV, the dataset
manifest, and a package manifest.

## Train Baselines

Train one Random Forest baseline from records:

```powershell
python -m ml.train_baseline --task strategy
```

Train all implemented tasks:

```powershell
python -m ml.train_baseline --task all
```

Train from an existing dataset CSV:

```powershell
python -m ml.train_baseline --dataset app_data/datasets/fit_dataset_<timestamp>.csv --task quality
```

Include rejected/poor records while building the dataset before training:

```powershell
python -m ml.train_baseline --task quality --include-rejected
```

Outputs:

```text
app_data/models/<task>_random_forest_<timestamp>.pkl
app_data/models/<task>_random_forest_<timestamp>_metrics.json
```

## Implemented Tasks

Current tasks are defined in `ml.baseline_training.TASK_DEFS`:

- `strategy`: predict a useful fit strategy from curve shape and sample context.
- `quality`: predict fit quality or risk after a fit has been evaluated.
- `scan_m`: predict whether exponent scanning is likely useful.
- `hypothesis`: assist hypothesis selection from diagnostics and sample context.

`strategy` and `scan_m` use mostly pre-fit curve features. `quality` and
`hypothesis` use post-fit diagnostics and should be treated as post-fit review
helpers.

## Cautions

- Do not treat model output as a physical conclusion.
- Keep train/val/test split grouped by `comparison_group`, `sample_batch`, or
  `sample_id` to reduce leakage.
- Check the metrics JSON before using a model in the web app.
- Small datasets are expected; rule-based advice and similar-record retrieval
  remain the primary fallback.
