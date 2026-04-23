const state = {
  uploadId: null,
  result: null,
  liveTimer: null,
  evaluateSeq: 0,
  fixedMeasured: null,
  plotScale: null,
  paramAnchor: {
    j0: 1e-9,
    rs: 1e3,
    rsh: 1e7,
    k: 5e-7,
  },
};

const colors = {
  measured: "#6BAED6",
  fitted: "#FB6A4A",
  ohmic: "#90BA48",
  diode: "#136AEE",
  nonohmic: "#DF42E3",
  grid: "#d8dee8",
  fineGrid: "#edf1f6",
  text: "#1f2933",
  muted: "#64748b",
};

const $ = (id) => document.getElementById(id);

const paramControls = [
  { key: "j0", input: "editJ0", slider: "scaleJ0", label: "scaleJ0Label", name: "J0" },
  { key: "rs", input: "editRs", slider: "scaleRs", label: "scaleRsLabel", name: "Rs" },
  { key: "rsh", input: "editRsh", slider: "scaleRsh", label: "scaleRshLabel", name: "Rsh" },
  { key: "k", input: "editK", slider: "scaleK", label: "scaleKLabel", name: "k" },
];

function setStatus(text) {
  $("statusText").textContent = text;
}

function formatSci(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "--";
  return Number(value).toExponential(3);
}

function formatPct(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "--";
  return `${Number(value).toFixed(2)}%`;
}

function indexToExcelColumn(index) {
  let n = index + 1;
  let label = "";
  while (n > 0) {
    n -= 1;
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26);
  }
  return label;
}

function normalizeExcelColumn(value) {
  return String(value || "").replace(/[^A-Za-z]/g, "").toUpperCase();
}

function updateColumnSuggestions() {
  const input = $("currentColumn");
  const normalized = normalizeExcelColumn(input.value);
  if (input.value !== normalized) input.value = normalized;

  const suggestions = normalized
    ? Array.from({ length: 26 }, (_, i) => `${normalized}${String.fromCharCode(65 + i)}`)
    : Array.from({ length: 52 }, (_, i) => indexToExcelColumn(i));

  $("excelColumnSuggestions").innerHTML = suggestions
    .map((value) => `<option value="${value}"></option>`)
    .join("");
}

function currentRangeFromFields() {
  if ($("cellRange").value.trim()) return "";

  const col = normalizeExcelColumn($("currentColumn").value);
  const start = $("currentStartRow").value.trim();
  const end = $("currentEndRow").value.trim();
  if (!col && !start && !end) return "";
  if (!col || !start || !end) {
    throw new Error("Current range requires column, start row, and end row.");
  }
  if (!/^[1-9]\d*$/.test(start) || !/^[1-9]\d*$/.test(end)) {
    throw new Error("Current start/end rows must be positive integers.");
  }
  if (Number(end) < Number(start)) {
    throw new Error("Current end row must be greater than or equal to start row.");
  }
  $("currentColumn").value = col;
  return `${col}${Number(start)}:${col}${Number(end)}`;
}

function voltageSettingsFromFields() {
  const start = Number($("voltageStart").value);
  const end = Number($("voltageEnd").value);
  const step = Number($("voltageStep").value);
  if (![start, end, step].every(Number.isFinite)) {
    throw new Error("Generated voltage start/end/step must be numeric.");
  }
  if (step === 0) {
    throw new Error("Generated voltage step cannot be zero.");
  }
  if ((end - start) * step < 0) {
    throw new Error("Generated voltage step must move from start toward end.");
  }

  const currentRange = currentRangeFromFields();
  if (currentRange) {
    const rowCount = Number($("currentEndRow").value) - Number($("currentStartRow").value) + 1;
    const expected = Math.round((end - start) / step) + 1;
    if (expected !== rowCount) {
      throw new Error(
        `Generated voltage has ${expected} points, but current range has ${rowCount} rows.`
      );
    }
  }
  return { start, end, step };
}

function parsePositiveInput(id, label) {
  const value = Number($(id).value);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a positive numeric value.`);
  }
  return value;
}

function manualParamValues() {
  return {
    j0: parsePositiveInput("editJ0", "J0"),
    rs: parsePositiveInput("editRs", "Rs"),
    rsh: parsePositiveInput("editRsh", "Rsh"),
    k: parsePositiveInput("editK", "k"),
    m: parsePositiveInput("editM", "m"),
  };
}

function paramsObjectToArray(params) {
  return [params.j0, params.rs, params.rsh, params.k];
}

function manualMValue() {
  const raw = $("editM").value.trim();
  if (!raw) return "";
  return String(parsePositiveInput("editM", "m"));
}

function appendManualParams(form) {
  const params = manualParamValues();
  form.append("param_j0", String(params.j0));
  form.append("param_rs", String(params.rs));
  form.append("param_rsh", String(params.rsh));
  form.append("param_k", String(params.k));
}

function formatParamInput(value) {
  return Number(value).toExponential(6);
}

function activeScaleSpan() {
  return Number($("scaleSpan").value) || 1;
}

function formatMultiplier(logValue) {
  const multiplier = Math.pow(10, Number(logValue));
  if (multiplier >= 100 || multiplier < 0.01) return `x${multiplier.toExponential(2)}`;
  return `x${multiplier.toFixed(multiplier >= 10 ? 1 : 2)}`;
}

function setSliderBounds() {
  const span = activeScaleSpan();
  for (const control of paramControls) {
    const slider = $(control.slider);
    slider.min = String(-span);
    slider.max = String(span);
  }
}

function resetParamSliders() {
  setSliderBounds();
  for (const control of paramControls) {
    $(control.slider).value = "0";
    $(control.label).textContent = "x1.00";
  }
}

function setParamAnchorsFromValues(values) {
  state.paramAnchor = {
    j0: Number(values[0]),
    rs: Number(values[1]),
    rsh: Number(values[2]),
    k: Number(values[3]),
  };
  resetParamSliders();
}

function setParamAnchorsFromInputs() {
  setParamAnchorsFromValues(paramsObjectToArray(manualParamValues()));
  setStatus("Parameter slider centers updated.");
}

function updateSliderFromInput(control) {
  const value = Number($(control.input).value);
  const anchor = state.paramAnchor[control.key];
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(anchor) || anchor <= 0) return;

  const span = activeScaleSpan();
  const logValue = Math.log10(value / anchor);
  const clipped = Math.max(-span, Math.min(span, logValue));
  $(control.slider).value = String(clipped);
  $(control.label).textContent = formatMultiplier(logValue);
}

function updateInputFromSlider(control) {
  const anchor = state.paramAnchor[control.key];
  const logValue = Number($(control.slider).value);
  if (!Number.isFinite(anchor) || anchor <= 0 || !Number.isFinite(logValue)) return;

  const value = anchor * Math.pow(10, logValue);
  $(control.input).value = formatParamInput(value);
  $(control.label).textContent = formatMultiplier(logValue);
}

function syncParamInputs(params, m, options = {}) {
  $("editJ0").value = Number(params[0]).toExponential(6);
  $("editRs").value = Number(params[1]).toExponential(6);
  $("editRsh").value = Number(params[2]).toExponential(6);
  $("editK").value = Number(params[3]).toExponential(6);
  $("editM").value = Number(m).toFixed(6).replace(/\.?0+$/, "");
  if (options.resetAnchors !== false) {
    setParamAnchorsFromValues(params);
  } else {
    for (const control of paramControls) updateSliderFromInput(control);
  }
}

function buildForm(options = {}) {
  const voltage = voltageSettingsFromFields();
  const fd = new FormData();
  fd.append("upload_id", state.uploadId || "");
  fd.append("sheet_name", $("sheetSelect").value);
  fd.append("cell_range", $("cellRange").value.trim());
  fd.append("voltage_range", "");
  fd.append("current_range", currentRangeFromFields());
  fd.append("voltage_start", String(voltage.start));
  fd.append("voltage_end", String(voltage.end));
  fd.append("voltage_step", String(voltage.step));
  fd.append("mode", "fit");
  fd.append("fit_strategy", $("fitStrategy").value);
  fd.append("sweep_strategies", $("sweepStrategiesToggle").checked ? "true" : "false");
  fd.append("reverse_weight", $("reverseWeight").value);
  fd.append("near_zero_weight", $("nearZeroWeight").value);
  fd.append("forward_weight", $("forwardWeight").value);
  fd.append("high_forward_weight", $("highForwardWeight").value);
  fd.append("scan_m", $("scanMToggle").checked ? "true" : "false");
  fd.append("use_best_m_after_scan", "true");
  fd.append("compare_models", $("compareModelsToggle").checked ? "true" : "false");
  fd.append("m_values", $("mValues").value.trim());
  fd.append("param_m", manualMValue());
  if (options.useInitialParams) {
    fd.append("use_initial_params", "true");
    appendManualParams(fd);
  }
  return fd;
}

async function postForm(url, form) {
  const response = await fetch(url, { method: "POST", body: form });
  const payload = await response.json();
  if (!payload.ok) {
    throw new Error(payload.error || payload.detail || "Request failed.");
  }
  return payload;
}

async function postJson(url, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!data.ok) {
    throw new Error(data.error || data.detail || "Request failed.");
  }
  return data;
}

async function getJson(url) {
  const response = await fetch(url);
  const data = await response.json();
  if (!data.ok) {
    throw new Error(data.error || data.detail || "Request failed.");
  }
  return data;
}

function cloneNumericArray(values) {
  return (values || []).map((value) => Number(value));
}

function datasetKey(result) {
  const dataset = result.dataset || {};
  return JSON.stringify({
    path: dataset.path,
    sheet_name: dataset.sheet_name,
    cell_range: dataset.cell_range,
    voltage_range: dataset.voltage_range,
    current_range: dataset.current_range,
    voltage_start: dataset.voltage_start,
    voltage_end: dataset.voltage_end,
    voltage_step: dataset.voltage_step,
    points: dataset.points,
  });
}

function buildPlotScale(voltage, measured) {
  const absMeasured = cloneNumericArray(measured)
    .map((y) => Math.abs(y))
    .filter((y) => Number.isFinite(y) && y > 0);
  const xValues = cloneNumericArray(voltage).filter(Number.isFinite);
  if (!absMeasured.length || !xValues.length) return null;

  const minMeasured = Math.min(...absMeasured);
  const maxMeasured = Math.max(...absMeasured);
  let minX = Math.min(...xValues);
  let maxX = Math.max(...xValues);
  if (minX === maxX) {
    minX -= 0.5;
    maxX += 0.5;
  }
  return {
    minX,
    maxX,
    minLog: Math.min(-11, Math.floor(Math.log10(Math.max(minMeasured, 1e-20)))),
    maxLog: Math.max(-3, Math.ceil(Math.log10(maxMeasured))),
    linearMinY: Math.min(...cloneNumericArray(measured).filter(Number.isFinite)),
    linearMaxY: Math.max(...cloneNumericArray(measured).filter(Number.isFinite)),
  };
}

function lockMeasuredSeries(result) {
  const fit = result.fit;
  if (!fit || !fit.series) return;
  const key = datasetKey(result);
  if (!state.fixedMeasured || state.fixedMeasured.key !== key) {
    state.fixedMeasured = {
      key,
      voltage: cloneNumericArray(fit.series.voltage),
      measured: cloneNumericArray(fit.series.measured),
    };
    state.plotScale = buildPlotScale(state.fixedMeasured.voltage, state.fixedMeasured.measured);
  }
  fit.series.voltage = state.fixedMeasured.voltage.slice();
  fit.series.measured = state.fixedMeasured.measured.slice();
}

function currentDataSelectionPayload() {
  const voltage = voltageSettingsFromFields();
  return {
    upload_id: state.uploadId,
    sheet_name: $("sheetSelect").value,
    cell_range: $("cellRange").value.trim(),
    current_range: currentRangeFromFields(),
    voltage_start: voltage.start,
    voltage_end: voltage.end,
    voltage_step: voltage.step,
  };
}

function currentAnalysisSettingsPayload() {
  return {
    fit_strategy: $("fitStrategy").value,
    sweep_strategies: $("sweepStrategiesToggle").checked,
    scan_m: $("scanMToggle").checked,
    use_best_m_after_scan: true,
    compare_models: $("compareModelsToggle").checked,
    m_values: $("mValues").value.trim(),
    region_weights: {
      reverse: Number($("reverseWeight").value),
      near_zero: Number($("nearZeroWeight").value),
      forward: Number($("forwardWeight").value),
      high_forward: Number($("highForwardWeight").value),
    },
  };
}

function currentSampleContextPayload() {
  return {
    sample_id: $("sampleId").value.trim(),
    batch: $("sampleBatch").value.trim(),
    role: $("sampleRole").value,
    structure: $("sampleStructure").value.trim(),
    process: $("sampleProcess").value.trim(),
    expected_outcome: $("expectedOutcome").value.trim(),
    comparison_group: $("comparisonGroup").value.trim(),
  };
}

function currentLabelPayload() {
  const evidence = Array.from(document.querySelectorAll("[data-evidence]:checked"))
    .map((el) => el.dataset.evidence);
  return {
    accepted: $("labelAccepted").checked,
    quality: $("labelQuality").value,
    confidence: $("labelConfidence").value,
    hypothesis: $("labelHypothesis").value,
    external_evidence: evidence,
    notes: $("labelNotes").value.trim(),
  };
}

function buildRecordPayload() {
  if (!state.result || !state.result.fit) {
    throw new Error("Run or evaluate a fit before saving a record.");
  }
  return {
    created_at: new Date().toISOString(),
    data_selection: currentDataSelectionPayload(),
    sample_context: currentSampleContextPayload(),
    analysis_settings: currentAnalysisSettingsPayload(),
    manual_parameters: manualParamValues(),
    labels: currentLabelPayload(),
    result: state.result,
  };
}

function buildRecommendationPayload() {
  if (!state.result || !state.result.fit) {
    throw new Error("Run or evaluate a fit before requesting recommendations.");
  }
  return {
    data_selection: currentDataSelectionPayload(),
    sample_context: currentSampleContextPayload(),
    analysis_settings: currentAnalysisSettingsPayload(),
    manual_parameters: manualParamValues(),
    labels: currentLabelPayload(),
    result: state.result,
  };
}

async function saveCurrentRecord() {
  const payload = buildRecordPayload();
  $("saveRecordBtn").disabled = true;
  setStatus("Saving labeled fitting record...");
  try {
    const response = await postJson("/api/records", payload);
    $("recordStatus").textContent = response.record_path;
    await refreshRecords();
    setStatus("Fitting record saved.");
  } finally {
    $("saveRecordBtn").disabled = false;
  }
}

function renderRecords(records) {
  $("recordsSummary").textContent = `${records.length} record(s) available.`;
  const recent = records.slice(0, 6);
  if (!recent.length) {
    $("recordsList").innerHTML = "";
    return;
  }
  $("recordsList").innerHTML = recent.map((record) => `
    <div class="record-item">
      <strong>${escapeHtml(record.sample_id || record.saved_at || record.record_id || "record")}</strong>
      <span>${escapeHtml(record.quality || "--")} | ${escapeHtml(record.hypothesis || "none")} | mean ${formatPct(record.mean_error)}</span>
      <span>${escapeHtml(record.fit_strategy || "--")} | m ${record.m ?? "--"} | ${escapeHtml(record.worst_region || "--")}</span>
      <span>${escapeHtml(record.sample_role || "unknown")} | ${escapeHtml(record.comparison_group || "--")}</span>
    </div>
  `).join("");
}

async function refreshRecords() {
  const payload = await getJson("/api/records");
  renderRecords(payload.records || []);
}

async function exportRecordsDataset() {
  $("exportDatasetBtn").disabled = true;
  setStatus("Exporting records dataset...");
  try {
    const payload = await getJson("/api/records/export");
    $("recordsSummary").textContent = `${payload.record_count} record(s) exported to ${payload.dataset_path}`;
    setStatus("Records dataset exported.");
  } finally {
    $("exportDatasetBtn").disabled = false;
  }
}

function filenameFromDisposition(disposition, fallback) {
  const match = /filename="?([^";]+)"?/i.exec(disposition || "");
  return match ? match[1] : fallback;
}

async function downloadBlob(url, fallbackName) {
  const response = await fetch(url);
  if (!response.ok) {
    let message = "Download failed.";
    try {
      const payload = await response.json();
      message = payload.detail || payload.error || message;
    } catch {
      message = await response.text();
    }
    throw new Error(message);
  }
  const blob = await response.blob();
  const link = document.createElement("a");
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = filenameFromDisposition(response.headers.get("content-disposition"), fallbackName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

async function exportDataPackage() {
  $("exportPackageBtn").disabled = true;
  setStatus("Building offline data package...");
  try {
    await downloadBlob("/api/records/package", "jv_fit_records.zip");
    $("recordsSummary").textContent = "Offline data package export started.";
    setStatus("Offline data package ready.");
  } finally {
    $("exportPackageBtn").disabled = false;
  }
}

function renderRecommendation(payload) {
  if (payload.status !== "ready" || !payload.recommendation) {
    $("recommendationBox").textContent = payload.message || "No recommendation available.";
    return;
  }
  const rec = payload.recommendation;
  const risks = rec.risk_notes || [];
  $("recommendationBox").innerHTML = `
    <strong>${escapeHtml(payload.message)}</strong>
    <span>Strategy: ${escapeHtml(rec.fit_strategy || "--")} | m: ${rec.m == null ? "--" : Number(rec.m).toFixed(3)}</span>
    <span>Hypothesis: ${escapeHtml(rec.hypothesis || "none")} | expected mean: ${formatPct(rec.expected_mean_error)}</span>
    ${risks.map((note) => `<span>${escapeHtml(note)}</span>`).join("")}
  `;
}

function formatProbability(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "--";
  return `${(Number(value) * 100).toFixed(1)}%`;
}

function renderMlRecommendation(payload) {
  const box = $("mlRecommendationBox");
  if (payload.status === "no_models") {
    box.textContent = "No local ML model loaded. Train models with python -m ml.train_baseline.";
    return;
  }
  if (!payload.predictions || Object.keys(payload.predictions).length === 0) {
    const details = payload.errors ? Object.values(payload.errors).join(" | ") : "";
    box.textContent = details || payload.message || "No local ML prediction available.";
    return;
  }
  const labels = {
    strategy: "Strategy",
    quality: "Quality",
    scan_m: "Scan m",
    hypothesis: "Hypothesis",
  };
  const rows = Object.entries(payload.predictions).map(([task, item]) => `
    <span>${escapeHtml(labels[task] || task)}: ${escapeHtml(item.prediction)} | confidence ${formatProbability(item.probability)}</span>
  `).join("");
  const errorRows = payload.errors
    ? Object.entries(payload.errors).map(([task, error]) => `<span>${escapeHtml(task)} error: ${escapeHtml(error)}</span>`).join("")
    : "";
  box.innerHTML = `
    <strong>${escapeHtml(payload.message || "Local ML recommendation")}</strong>
    ${rows}
    ${errorRows}
  `;
}

async function recommendFromLocalModels(options = {}) {
  if (!state.result || !state.result.fit) {
    if (!options.auto) throw new Error("Run or evaluate a fit before requesting local ML recommendations.");
    return;
  }
  if (!options.auto) {
    $("mlRecommendBtn").disabled = true;
    setStatus("Running local ML recommendation...");
  }
  try {
    const payload = await postJson("/api/ml/recommend", buildRecommendationPayload());
    renderMlRecommendation(payload);
    if (!options.auto) setStatus("Local ML recommendation ready.");
  } finally {
    if (!options.auto) $("mlRecommendBtn").disabled = false;
  }
}

async function recommendFromRecords() {
  $("recommendBtn").disabled = true;
  setStatus("Building recommendation from labeled records...");
  try {
    const payload = await postJson("/api/recommend", buildRecommendationPayload());
    renderRecommendation(payload);
    setStatus("Recommendation ready.");
  } finally {
    $("recommendBtn").disabled = false;
  }
}

function renderPreview(preview) {
  if (!preview || preview.length === 0) {
    $("previewTable").innerHTML = '<div class="preview-empty">No preview.</div>';
    return;
  }
  const colCount = Math.max(...preview.map((row) => row.length));
  const header = Array.from({ length: colCount }, (_, i) => `<th>${indexToExcelColumn(i)}</th>`).join("");
  const rows = preview.map((row) => {
    const cells = Array.from({ length: colCount }, (_, i) => `<td>${row[i] ?? ""}</td>`).join("");
    return `<tr>${cells}</tr>`;
  }).join("");
  $("previewTable").innerHTML = `<table class="preview-table"><thead><tr>${header}</tr></thead><tbody>${rows}</tbody></table>`;
}

function renderFileInfo(fileInfo) {
  const shape = fileInfo.shape || ["?", "?"];
  $("fileMeta").textContent = `${fileInfo.suffix.toUpperCase()} | ${shape[0]} rows x ${shape[1]} cols`;
  const select = $("sheetSelect");
  select.innerHTML = '<option value="">First sheet</option>';
  for (const sheet of fileInfo.sheets || []) {
    const opt = document.createElement("option");
    opt.value = sheet;
    opt.textContent = sheet;
    if (sheet === fileInfo.selected_sheet) opt.selected = true;
    select.appendChild(opt);
  }
  renderPreview(fileInfo.preview);
}

async function inspectSelectedFile() {
  const file = $("fileInput").files[0];
  if (!file && !state.uploadId) {
    throw new Error("Choose a data file first.");
  }
  const fd = new FormData();
  if (state.uploadId) {
    fd.append("upload_id", state.uploadId);
  } else if (file) {
    fd.append("file", file);
  }
  fd.append("sheet_name", $("sheetSelect").value);
  setStatus("Inspecting data file...");
  const payload = await postForm("/api/inspect", fd);
  state.uploadId = payload.upload_id;
  renderFileInfo(payload.file);
  setStatus("File inspected. Select ranges and run analysis.");
}

function setRunBusy(disabled) {
  $("runBtn").disabled = disabled;
  $("evaluateParamsBtn").disabled = disabled;
  $("optimizeFromParamsBtn").disabled = disabled;
  $("saveRecordBtn").disabled = disabled;
}

function cancelPendingLiveEvaluation() {
  if (state.liveTimer) {
    clearTimeout(state.liveTimer);
    state.liveTimer = null;
  }
  state.evaluateSeq += 1;
}

async function runAnalysis(options = {}) {
  if (!state.uploadId) {
    await inspectSelectedFile();
  }
  cancelPendingLiveEvaluation();
  setStatus(options.useInitialParams ? "Optimizing from manual parameters..." : "Running analysis...");
  setRunBusy(true);
  try {
    const payload = await postForm("/api/analyze", buildForm(options));
    state.result = payload.result;
    renderResult(payload.result);
    setStatus(options.useInitialParams ? "Optimization from manual parameters complete." : "Analysis complete.");
  } finally {
    setRunBusy(false);
  }
}

function scheduleLiveEvaluation() {
  if (!$("liveAdjustToggle").checked || !state.uploadId || !state.result) return;
  if (state.liveTimer) clearTimeout(state.liveTimer);
  state.liveTimer = setTimeout(() => {
    state.liveTimer = null;
    evaluateManualParams({ live: true }).catch(() => {
      // Intermediate values while typing, such as "1e-", are ignored in live mode.
    });
  }, 450);
}

async function evaluateManualParams(options = {}) {
  if (!state.uploadId) {
    await inspectSelectedFile();
  }
  const seq = ++state.evaluateSeq;
  if (!options.live) {
    setStatus("Evaluating manual parameters...");
    setRunBusy(true);
  }
  try {
    const fd = buildForm();
    appendManualParams(fd);
    const payload = await postForm("/api/evaluate", fd);
    if (options.live && seq !== state.evaluateSeq) return;
    state.result = payload.result;
    renderResult(payload.result, { syncEditor: false });
    setStatus(options.live ? "Live parameter adjustment updated." : "Manual parameter evaluation complete.");
  } finally {
    if (!options.live) setRunBusy(false);
  }
}

function renderResult(result, options = {}) {
  lockMeasuredSeries(result);
  const fit = result.fit;
  const scan = result.m_scan || [];
  $("meanError").textContent = formatPct(fit.stats.mean);
  $("maxError").textContent = formatPct(fit.stats.max);
  $("pointsCount").textContent = String(Math.trunc(fit.stats.included_points || 0));
  $("bestM").textContent = scan.length ? String(scan[0].m) : String(fit.m);

  const params = fit.params;
  $("paramJ0").textContent = formatSci(params[0]);
  $("paramRs").textContent = formatSci(params[1]);
  $("paramRsh").textContent = formatSci(params[2]);
  $("paramK").textContent = formatSci(params[3]);
  $("paramM").textContent = Number(fit.m).toFixed(3);
  if (options.syncEditor !== false) {
    syncParamInputs(params, fit.m);
  }

  renderNotes(result.notes);
  renderAdvice(result.advice);
  renderRegionStats(fit.diagnostics?.region_stats);
  renderStrategyTable(result.strategy_sweep || []);
  renderScanTable(scan);
  renderModelTable(result.model_comparison || []);
  if (options.markUnsaved !== false) {
    $("recordStatus").textContent = "Current result not saved.";
  }
  redrawActiveView();
  recommendFromLocalModels({ auto: true }).catch(() => {
    $("mlRecommendationBox").textContent = "Local ML recommendation unavailable.";
  });
}

function formatRegionStat(row) {
  if (!row || row.mean === null || row.mean === undefined) return "--";
  return `${Number(row.mean).toFixed(2)}% / ${Number(row.max).toFixed(2)}%`;
}

function renderRegionStats(stats) {
  $("regionReverse").textContent = formatRegionStat(stats?.reverse);
  $("regionNearZero").textContent = formatRegionStat(stats?.near_zero);
  $("regionForward").textContent = formatRegionStat(stats?.forward);
  $("regionHighForward").textContent = formatRegionStat(stats?.high_forward);
}

function renderNotes(notes) {
  const list = $("notesList");
  if (!notes || notes.length === 0) {
    list.innerHTML = "<li>No mechanism notes.</li>";
    return;
  }
  list.innerHTML = notes.map((note) => `<li>${escapeHtml(note)}</li>`).join("");
}

function renderAdvice(items) {
  const list = $("adviceList");
  if (!items || items.length === 0) {
    list.innerHTML = `
      <div class="advice-item">
        <strong>No advice.</strong>
        <span>No strategy suggestion was generated.</span>
      </div>
    `;
    return;
  }
  list.innerHTML = items.map((item) => `
    <div class="advice-item ${escapeHtml(item.level || "info")}">
      <strong>${escapeHtml(item.title || "Advice")}</strong>
      <span>${escapeHtml(item.detail || "")}</span>
      <em>${escapeHtml(item.action || "")}</em>
    </div>
  `).join("");
}

function renderScanTable(rows) {
  const body = $("scanRows");
  if (!rows || rows.length === 0) {
    body.innerHTML = '<tr><td colspan="8">No m scan was run.</td></tr>';
    return;
  }
  body.innerHTML = rows.map((row, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td>${Number(row.m).toFixed(3)}</td>
      <td>${formatPct(row.stats.mean)}</td>
      <td>${formatPct(row.stats.max)}</td>
      <td>${formatSci(row.params[0])}</td>
      <td>${formatSci(row.params[1])}</td>
      <td>${formatSci(row.params[2])}</td>
      <td>${formatSci(row.params[3])}</td>
    </tr>
  `).join("");
}

function renderStrategyTable(rows) {
  const body = $("strategyRows");
  if (!rows || rows.length === 0) {
    body.innerHTML = '<tr><td colspan="8">No strategy sweep was run.</td></tr>';
    return;
  }
  body.innerHTML = rows.map((row, idx) => {
    const worst = row.region_stats?.worst_region || "--";
    return `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(row.preset || row.strategy || "--")}</td>
        <td>${row.score == null ? "--" : Number(row.score).toFixed(2)}</td>
        <td>${formatPct(row.stats?.mean)}</td>
        <td>${formatPct(row.stats?.max)}</td>
        <td>${escapeHtml(worst)}</td>
        <td>${row.boundary_hit_count ?? 0}</td>
        <td>${row.warning_count ?? 0}</td>
      </tr>
    `;
  }).join("");
}

function renderModelTable(rows) {
  const body = $("modelRows");
  if (!rows || rows.length === 0) {
    body.innerHTML = '<tr><td colspan="7">No model comparison was run.</td></tr>';
    return;
  }
  body.innerHTML = rows.map((row, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td>${escapeHtml(row.name)}</td>
      <td>${Number(row.bic).toFixed(2)}</td>
      <td>${Number(row.aic).toFixed(2)}</td>
      <td>${formatPct(row.stats.mean)}</td>
      <td>${formatPct(row.stats.max)}</td>
      <td>${row.free_parameter_count}</td>
    </tr>
  `).join("");
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }[ch]));
}

function finiteNumbers(values) {
  return values.filter((value) => Number.isFinite(value));
}

function chartBounds(xs, ys) {
  const validX = finiteNumbers(xs);
  const validY = finiteNumbers(ys);
  let minX = Math.min(...validX);
  let maxX = Math.max(...validX);
  let minY = Math.min(...validY);
  let maxY = Math.max(...validY);
  if (minX === maxX) {
    minX -= 0.5;
    maxX += 0.5;
  }
  if (minY === maxY) {
    minY -= Math.abs(minY || 1) * 0.05;
    maxY += Math.abs(maxY || 1) * 0.05;
  }
  return { minX, maxX, minY, maxY };
}

function prepareCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return null;
  canvas.width = Math.floor(rect.width * dpr);
  canvas.height = Math.floor(rect.height * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);
  return { ctx, width: rect.width, height: rect.height };
}

function drawAxes(ctx, box, labels) {
  ctx.strokeStyle = colors.grid;
  ctx.lineWidth = 1;
  ctx.strokeRect(box.left, box.top, box.width, box.height);
  ctx.fillStyle = colors.text;
  ctx.font = "600 13px Segoe UI, Arial";
  ctx.textAlign = "center";
  if (labels.title) {
    ctx.fillText(labels.title, box.left + box.width / 2, box.top - 10);
  }
  ctx.fillStyle = colors.muted;
  ctx.font = "12px Segoe UI, Arial";
  ctx.fillText(labels.x, box.left + box.width / 2, box.top + box.height + 38);
  ctx.save();
  ctx.translate(box.left - 48, box.top + box.height / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(labels.y, 0, 0);
  ctx.restore();
  ctx.textAlign = "left";
}

function drawXTicks(ctx, box, minX, maxX, count = 4) {
  ctx.strokeStyle = colors.fineGrid;
  ctx.fillStyle = colors.muted;
  ctx.font = "11px Consolas, monospace";
  ctx.textAlign = "center";
  for (let i = 0; i <= count; i += 1) {
    const value = minX + ((maxX - minX) * i) / count;
    const x = box.left + (i / count) * box.width;
    ctx.beginPath();
    ctx.moveTo(x, box.top);
    ctx.lineTo(x, box.top + box.height);
    ctx.stroke();
    ctx.fillText(value.toFixed(2), x, box.top + box.height + 16);
  }
  ctx.textAlign = "left";
}

function drawLogTicks(ctx, box, minLog, maxLog) {
  ctx.fillStyle = colors.muted;
  ctx.strokeStyle = colors.fineGrid;
  ctx.font = "11px Consolas, monospace";
  ctx.textAlign = "right";
  const step = Math.max(1, Math.ceil((maxLog - minLog) / 8));
  for (let p = minLog; p <= maxLog; p += step) {
    const y = box.top + (1 - ((p - minLog) / (maxLog - minLog))) * box.height;
    ctx.beginPath();
    ctx.moveTo(box.left, y);
    ctx.lineTo(box.left + box.width, y);
    ctx.stroke();
    ctx.fillText(`1e${p}`, box.left - 8, y + 4);
  }
  ctx.textAlign = "left";
}

function drawLinearYTicks(ctx, box, minY, maxY, count = 5, formatter = (value) => value.toPrecision(2)) {
  ctx.fillStyle = colors.muted;
  ctx.strokeStyle = colors.fineGrid;
  ctx.font = "11px Consolas, monospace";
  ctx.textAlign = "right";
  for (let i = 0; i <= count; i += 1) {
    const value = minY + ((maxY - minY) * i) / count;
    const y = box.top + (1 - ((value - minY) / (maxY - minY))) * box.height;
    ctx.beginPath();
    ctx.moveTo(box.left, y);
    ctx.lineTo(box.left + box.width, y);
    ctx.stroke();
    ctx.fillText(formatter(value), box.left - 8, y + 4);
  }
  ctx.textAlign = "left";
}

function withClip(ctx, box, draw) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.left, box.top, box.width, box.height);
  ctx.clip();
  draw();
  ctx.restore();
}

function drawLogLine(ctx, xs, ys, scale, color, options = {}) {
  const lineWidth = options.lineWidth ?? 2;
  const points = options.points || false;
  const pointRadius = options.pointRadius ?? 2.5;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.setLineDash(options.dash || []);
  ctx.beginPath();
  let started = false;
  for (let i = 0; i < xs.length; i += 1) {
    const x = xs[i];
    const y = Math.abs(ys[i]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || y <= 0) continue;
    const px = scale.x(x);
    const py = scale.y(y);
    if (!started) {
      ctx.moveTo(px, py);
      started = true;
    } else {
      ctx.lineTo(px, py);
    }
  }
  if (lineWidth > 0) ctx.stroke();
  ctx.setLineDash([]);
  if (points) {
    for (let i = 0; i < xs.length; i += 1) {
      const x = xs[i];
      const y = Math.abs(ys[i]);
      if (!Number.isFinite(x) || !Number.isFinite(y) || y <= 0) continue;
      ctx.beginPath();
      ctx.arc(scale.x(x), scale.y(y), pointRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawLinearLine(ctx, xs, ys, scale, color, options = {}) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = options.lineWidth ?? 1.8;
  ctx.beginPath();
  let started = false;
  for (let i = 0; i < xs.length; i += 1) {
    const x = xs[i];
    const y = ys[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const px = scale.x(x);
    const py = scale.y(y);
    if (!started) {
      ctx.moveTo(px, py);
      started = true;
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.stroke();
}

function drawFitChart(series) {
  const prepared = prepareCanvas($("fitCanvas"));
  if (!prepared) return;
  const { ctx, width, height } = prepared;
  const v = series.voltage || [];
  const measured = series.measured || [];
  const fitted = series.fitted || [];
  const diode = series.diode || [];
  const ohmic = series.ohmic || [];
  const nonohmic = series.nonohmic || [];
  const allY = [measured, fitted, diode, ohmic, nonohmic]
    .flat()
    .map((y) => Math.abs(y))
    .filter((y) => Number.isFinite(y) && y > 0);
  if (!v.length || !allY.length) return;

  const measuredY = measured.map((y) => Math.abs(y)).filter((y) => Number.isFinite(y) && y > 0);
  const measuredBounds = chartBounds(v, measuredY.length ? measuredY : allY);
  const stable = state.plotScale || {};
  const bounds = {
    minX: Number.isFinite(stable.minX) ? stable.minX : measuredBounds.minX,
    maxX: Number.isFinite(stable.maxX) ? stable.maxX : measuredBounds.maxX,
  };
  const box = { left: 72, top: 34, width: width - 104, height: height - 106 };
  const dynamicMin = Math.floor(Math.log10(Math.max(measuredBounds.minY, 1e-20)));
  const dynamicMax = Math.ceil(Math.log10(measuredBounds.maxY));
  const minLog = Number.isFinite(stable.minLog) ? stable.minLog : Math.min(-11, dynamicMin);
  const maxLog = Math.max(
    Number.isFinite(stable.maxLog) ? stable.maxLog : Math.max(-3, dynamicMax),
    minLog + 1
  );
  const scale = {
    x: (x) => box.left + ((x - bounds.minX) / (bounds.maxX - bounds.minX)) * box.width,
    y: (y) => box.top + (1 - ((Math.log10(y) - minLog) / (maxLog - minLog))) * box.height,
  };

  drawAxes(ctx, box, {
    x: "Voltage (V)",
    y: "Current density (A)",
    title: "Diode I-V fit and current components",
  });
  drawLogTicks(ctx, box, minLog, maxLog);
  drawXTicks(ctx, box, bounds.minX, bounds.maxX);
  withClip(ctx, box, () => {
    drawLogLine(ctx, v, measured, scale, colors.measured, { lineWidth: 0, points: true, pointRadius: 2.7 });
    drawLogLine(ctx, v, fitted, scale, colors.fitted, { lineWidth: 0, points: true, pointRadius: 2.7 });
    drawLogLine(ctx, v, diode, scale, colors.diode, { lineWidth: 1.5, dash: [6, 4] });
    drawLogLine(ctx, v, ohmic, scale, colors.ohmic, { lineWidth: 1.5, dash: [6, 4] });
    drawLogLine(ctx, v, nonohmic, scale, colors.nonohmic, { lineWidth: 1.5, dash: [6, 4] });
  });
}

function drawErrorChart(series) {
  const prepared = prepareCanvas($("errorCanvas"));
  if (!prepared) return;
  const { ctx, width, height } = prepared;
  const v = series.voltage || [];
  const err = series.relative_error || [];
  const measured = series.measured || [];
  const fitted = series.fitted || [];
  if (!v.length || !err.length) return;

  let indices = v
    .map((x, i) => i)
    .filter((i) =>
      Number.isFinite(v[i]) &&
      Number.isFinite(err[i]) &&
      Math.abs(v[i]) > 1e-12 &&
      Math.abs(measured[i]) >= 1e-11
    );
  if (!indices.length) {
    indices = v.map((x, i) => i).filter((i) => Number.isFinite(v[i]) && Number.isFinite(err[i]));
  }
  if (!indices.length) return;

  const measuredFinite = measured.filter((y) => Number.isFinite(y));
  const measuredBounds = chartBounds(v, measuredFinite.length ? measuredFinite : fitted);
  const stable = state.plotScale || {};
  const allBounds = {
    minX: Number.isFinite(stable.minX) ? stable.minX : measuredBounds.minX,
    maxX: Number.isFinite(stable.maxX) ? stable.maxX : measuredBounds.maxX,
    minY: Number.isFinite(stable.linearMinY) ? stable.linearMinY : measuredBounds.minY,
    maxY: Number.isFinite(stable.linearMaxY) ? stable.linearMaxY : measuredBounds.maxY,
  };
  const topBox = { left: 72, top: 34, width: width - 104, height: Math.max(150, height * 0.38) };
  const bottomBox = {
    left: 72,
    top: topBox.top + topBox.height + 78,
    width: width - 104,
    height: Math.max(120, height - topBox.height - 142),
  };

  const maxErr = Math.max(5, Math.ceil(Math.max(...indices.map((i) => err[i])) / 5) * 5);
  const barScale = {
    x: (x) => topBox.left + ((x - allBounds.minX) / (allBounds.maxX - allBounds.minX)) * topBox.width,
    y: (y) => topBox.top + (1 - y / maxErr) * topBox.height,
  };
  drawAxes(ctx, topBox, {
    x: "Voltage (V)",
    y: "Relative error (%)",
    title: "Relative error",
  });
  drawLinearYTicks(ctx, topBox, 0, maxErr, 5, (value) => value.toFixed(0));
  drawXTicks(ctx, topBox, allBounds.minX, allBounds.maxX);
  const barWidth = Math.max(2, topBox.width / Math.max(v.length, 1) * 0.6);
  withClip(ctx, topBox, () => {
    ctx.fillStyle = colors.measured;
    for (const i of indices) {
      const x = barScale.x(v[i]) - barWidth / 2;
      const y = barScale.y(Math.max(0, err[i]));
      ctx.fillRect(x, y, barWidth, topBox.top + topBox.height - y);
    }
  });

  const yPad = (allBounds.maxY - allBounds.minY) * 0.08 || Math.abs(allBounds.maxY || 1) * 0.08;
  const minY = allBounds.minY - yPad;
  const maxY = allBounds.maxY + yPad;
  const lineScale = {
    x: (x) => bottomBox.left + ((x - allBounds.minX) / (allBounds.maxX - allBounds.minX)) * bottomBox.width,
    y: (y) => bottomBox.top + (1 - ((y - minY) / (maxY - minY))) * bottomBox.height,
  };
  drawAxes(ctx, bottomBox, {
    x: "Voltage (V)",
    y: "Current density (A)",
    title: "I-V curve (linear scale)",
  });
  drawLinearYTicks(ctx, bottomBox, minY, maxY, 4);
  drawXTicks(ctx, bottomBox, allBounds.minX, allBounds.maxX);
  withClip(ctx, bottomBox, () => {
    drawLinearLine(ctx, v, measured, lineScale, colors.measured, { lineWidth: 1.5 });
    drawLinearLine(ctx, v, fitted, lineScale, colors.fitted, { lineWidth: 1.5 });
  });
}

function activeView() {
  return document.querySelector(".tab.active")?.dataset.view || "fit";
}

function redrawActiveView() {
  if (!state.result || !state.result.fit) return;
  const view = activeView();
  if (view === "fit") drawFitChart(state.result.fit.series);
  if (view === "error") drawErrorChart(state.result.fit.series);
}

function setView(view) {
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === view);
  });
  document.querySelectorAll(".view").forEach((el) => {
    el.classList.toggle("active", el.id === `view-${view}`);
  });
  requestAnimationFrame(redrawActiveView);
}

function bindEvents() {
  $("inspectBtn").addEventListener("click", () => inspectSelectedFile().catch(showError));
  $("runBtn").addEventListener("click", () => runAnalysis().catch(showError));
  $("useFitParamsBtn").addEventListener("click", () => {
    if (!state.result || !state.result.fit) {
      showError(new Error("Run or evaluate a fit before using fitted parameters."));
      return;
    }
    syncParamInputs(state.result.fit.params, state.result.fit.m);
    setStatus("Fitted parameters copied into the editor.");
  });
  $("evaluateParamsBtn").addEventListener("click", () => evaluateManualParams().catch(showError));
  $("optimizeFromParamsBtn").addEventListener("click", () => runAnalysis({ useInitialParams: true }).catch(showError));
  $("saveRecordBtn").addEventListener("click", () => saveCurrentRecord().catch(showError));
  $("refreshRecordsBtn").addEventListener("click", () => refreshRecords().catch(showError));
  $("exportDatasetBtn").addEventListener("click", () => exportRecordsDataset().catch(showError));
  $("exportPackageBtn").addEventListener("click", () => exportDataPackage().catch(showError));
  $("mlRecommendBtn").addEventListener("click", () => recommendFromLocalModels().catch(showError));
  $("recommendBtn").addEventListener("click", () => recommendFromRecords().catch(showError));
  $("setScaleCenterBtn").addEventListener("click", () => {
    try {
      setParamAnchorsFromInputs();
    } catch (error) {
      showError(error);
    }
  });
  $("scaleSpan").addEventListener("change", () => {
    setSliderBounds();
    for (const control of paramControls) updateSliderFromInput(control);
  });
  $("fileInput").addEventListener("change", () => {
    state.uploadId = null;
    state.result = null;
    state.fixedMeasured = null;
    state.plotScale = null;
    cancelPendingLiveEvaluation();
    $("fileMeta").textContent = "File selected. Inspect before running.";
    $("recordStatus").textContent = "No record saved.";
  });
  $("sheetSelect").addEventListener("change", () => {
    if (state.uploadId) inspectSelectedFile().catch(showError);
  });
  $("currentColumn").addEventListener("input", updateColumnSuggestions);
  for (const control of paramControls) {
    $(control.input).addEventListener("input", () => {
      updateSliderFromInput(control);
      scheduleLiveEvaluation();
    });
    $(control.slider).addEventListener("input", () => {
      updateInputFromSlider(control);
      scheduleLiveEvaluation();
    });
  }
  $("editM").addEventListener("input", scheduleLiveEvaluation);
  ["cellRange", "currentColumn", "currentStartRow", "currentEndRow", "voltageStart", "voltageEnd", "voltageStep"].forEach((id) => {
    $(id).addEventListener("input", () => {
      state.fixedMeasured = null;
      state.plotScale = null;
    });
  });
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });
  window.addEventListener("resize", redrawActiveView);
}

function showError(error) {
  setStatus(error.message || String(error));
}

updateColumnSuggestions();
resetParamSliders();
bindEvents();
