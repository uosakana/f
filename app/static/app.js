const state = {
  uploadId: null,
  result: null,
  liveTimer: null,
  evaluateSeq: 0,
  fixedMeasured: null,
  plotScale: null,
  selectedFileName: "",
  assistantMessages: [],
  dataGrid: null,
  gridSelection: null,
  gridDragAnchor: null,
  gridDragging: false,
  manualHistory: [],
  manualHistoryTimer: null,
  manualHistoryActiveId: null,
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
  { key: "j0", input: "editJ0", name: "J0" },
  { key: "rs", input: "editRs", name: "Rs" },
  { key: "rsh", input: "editRsh", name: "Rsh" },
  { key: "k", input: "editK", name: "k" },
  { key: "m", input: "editM", name: "m" },
];

const manualParamControls = [
  { key: "j0", input: "manualJ0", name: "J0" },
  { key: "rs", input: "manualRs", name: "Rs" },
  { key: "rsh", input: "manualRsh", name: "Rsh" },
  { key: "k", input: "manualK", name: "k" },
  { key: "m", input: "manualM", name: "m" },
];

function setStatus(text) {
  $("statusText").textContent = text;
}

function setLoading(visible, title = "Running fit...", hint = "The plot will update after the current fitting task finishes.") {
  setHidden("loadingOverlay", !visible);
  $("loadingTitle").textContent = title;
  $("loadingHint").textContent = hint;
}

function setDisabledIfPresent(id, disabled) {
  const element = $(id);
  if (element) element.disabled = disabled;
}

function formatSci(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "--";
  return Number(value).toExponential(3);
}

function formatPct(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "--";
  return `${Number(value).toFixed(2)}%`;
}

function parseFiniteText(id, label) {
  const raw = String($(id).value ?? "").trim();
  if (!raw) {
    throw new Error(`${label} must be numeric.`);
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new Error(`${label} must be numeric.`);
  }
  return value;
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

function excelColumnToIndex(label) {
  let index = 0;
  const normalized = normalizeExcelColumn(label);
  for (const char of normalized) {
    index = index * 26 + (char.charCodeAt(0) - 64);
  }
  return normalized ? index - 1 : null;
}

function normalizeExcelColumn(value) {
  return String(value || "").replace(/[^A-Za-z]/g, "").toUpperCase();
}

function updateColumnSuggestionsFor(inputId, datalistId) {
  const input = $(inputId);
  const normalized = normalizeExcelColumn(input.value);
  if (input.value !== normalized) input.value = normalized;

  const suggestions = normalized
    ? Array.from({ length: 26 }, (_, i) => `${normalized}${String.fromCharCode(65 + i)}`)
    : Array.from({ length: 52 }, (_, i) => indexToExcelColumn(i));

  $(datalistId).innerHTML = suggestions
    .map((value) => `<option value="${value}"></option>`)
    .join("");
}

function updateColumnSuggestions() {
  updateColumnSuggestionsFor("currentColumn", "excelColumnSuggestions");
  updateColumnSuggestionsFor("voltageColumn", "excelVoltageColumnSuggestions");
}

function setHidden(id, hidden) {
  $(id).classList.toggle("hidden", hidden);
}

function currentFitMode() {
  return $("fitMode").value || "auto";
}

function isAutoFitMode() {
  return currentFitMode() === "auto";
}

function usesExcelVoltage() {
  return $("voltageMode").value === "excel_column";
}

function refreshVoltageModeUi() {
  setHidden("generatedVoltageGroup", usesExcelVoltage());
  setHidden("excelVoltageGroup", !usesExcelVoltage());
}

function setDataPickerVisible(visible) {
  setHidden("dataPickerOverlay", !visible);
  if (visible) {
    setHidden("homePage", true);
    setHidden("modelPage", true);
    setHidden("resultPage", true);
    setHidden("manualPage", true);
    setHidden("savePage", true);
    setHidden("appShell", true);
  }
}

function showHomePage() {
  setHidden("homePage", false);
  setHidden("modelPage", true);
  setHidden("resultPage", true);
  setHidden("manualPage", true);
  setHidden("savePage", true);
  setHidden("appShell", true);
  setHidden("dataPickerOverlay", true);
  setStatus("Load JV/I-V data to begin.");
}

function modelSummaryText() {
  const selection = selectionFromCurrentFields();
  if (!selection) return "No data range selected.";
  const voltageStart = $("voltageStart").value || "--";
  const voltageStep = $("voltageStep").value || "--";
  return `${indexToExcelColumn(selection.colIndex)}${selection.startRow}:${indexToExcelColumn(selection.colIndex)}${selection.endRow} | voltage start ${voltageStart}, step ${voltageStep}`;
}

function syncModelControlsFromFitControls() {
  $("modelFitMode").value = $("fitMode").value;
  $("modelScanMToggle").checked = $("scanMToggle").checked;
  $("modelCompareModelsToggle").checked = $("compareModelsToggle").checked;
}

function syncFitControlsFromModelControls() {
  $("fitMode").value = $("modelFitMode").value;
  $("scanMToggle").checked = $("modelScanMToggle").checked;
  $("compareModelsToggle").checked = $("modelCompareModelsToggle").checked;
  refreshFitModeUi();
}

function showModelPage() {
  syncModelControlsFromFitControls();
  $("modelDataSummary").textContent = modelSummaryText();
  setHidden("homePage", true);
  setHidden("modelPage", false);
  setHidden("resultPage", true);
  setHidden("manualPage", true);
  setHidden("savePage", true);
  setHidden("appShell", true);
  setHidden("dataPickerOverlay", true);
  setStatus("Choose a fitting strategy.");
}

function showResultPage() {
  setHidden("homePage", true);
  setHidden("modelPage", true);
  setHidden("resultPage", false);
  setHidden("manualPage", true);
  setHidden("savePage", true);
  setHidden("dataPickerOverlay", true);
  setHidden("appShell", true);
  setHidden("fitDecisionPanel", !(state.result && state.result.fit));
  if (state.result) requestAnimationFrame(() => renderReviewResult(state.result));
}

function showManualPage() {
  syncManualInputsFromResult();
  syncHiddenManualInputs();
  renderManualHistory();
  $("manualLiveStatus").textContent = summarizeManualFit(state.result);
  setHidden("homePage", true);
  setHidden("modelPage", true);
  setHidden("resultPage", true);
  setHidden("manualPage", false);
  setHidden("savePage", true);
  setHidden("dataPickerOverlay", true);
  setHidden("appShell", true);
  if (state.result?.fit?.series) requestAnimationFrame(() => drawFitChart(state.result.fit.series, "manualFitCanvas"));
}

function showSavePage() {
  updateSaveSystemQuality();
  setHidden("homePage", true);
  setHidden("modelPage", true);
  setHidden("resultPage", true);
  setHidden("manualPage", true);
  setHidden("savePage", false);
  setHidden("dataPickerOverlay", true);
  setHidden("appShell", true);
}

function refreshFitModeUi() {
  setHidden("mValuesField", !$("scanMToggle").checked);
  setHidden("weightControls", currentFitMode() !== "weighted_regions");
}

function updateFileSelectionUi() {
  const hasFile = Boolean(state.selectedFileName);
  setHidden("filePickerRow", hasFile);
  setHidden("fileSelectionRow", !hasFile);
  setHidden("changeFileBtn", !hasFile);
  $("selectedFileName").textContent = hasFile ? state.selectedFileName : "No file selected.";
  $("selectedFileHint").textContent = hasFile
    ? "File loaded. Change File to select another dataset."
    : "Choose a data file to continue.";
}

function recordFormVisible() {
  return !$("recordForm").classList.contains("hidden");
}

function toggleRecordForm(visible) {
  setHidden("recordForm", !visible);
  $("openRecordFormBtn").textContent = visible ? "Record Form Open" : "Prepare Save";
}

function renderAssistantMessages() {
  const container = $("assistantMessages");
  if (!state.assistantMessages.length) {
    container.innerHTML = `
      <div class="assistant-message assistant-bot">
        <strong>Local chat</strong>
        <span>You can ask about collapse after window expansion, best m, weak parameters, or which region is limiting the fit.</span>
      </div>
    `;
    return;
  }
  container.innerHTML = state.assistantMessages.map((item) => `
    <div class="assistant-message ${item.role === "user" ? "assistant-user" : "assistant-bot"}">
      <strong>${item.role === "user" ? "You" : "Assistant"}</strong>
      <span>${escapeHtml(item.text || "")}</span>
    </div>
  `).join("");
}

function resetAssistantConversation() {
  state.assistantMessages = [];
  renderAssistantMessages();
}

function buildMValuesString() {
  const start = parseFiniteText("mScanStart", "m scan start");
  const end = parseFiniteText("mScanEnd", "m scan end");
  const step = parseFiniteText("mScanStep", "m scan step");
  if (step <= 0) {
    throw new Error("m scan step must be positive.");
  }
  if (end < start) {
    throw new Error("m scan end must be greater than or equal to start.");
  }

  const values = [];
  for (let value = start; value <= end + step * 1e-6; value += step) {
    values.push(Number(value.toFixed(6)));
    if (values.length > 200) {
      throw new Error("m scan produced too many candidates. Increase the step size.");
    }
  }
  if (!values.length) {
    throw new Error("m scan range produced no candidate values.");
  }
  return values.join(", ");
}

function wheelFactor(event) {
  if (event.shiftKey) return 1.01;
  if (event.altKey) return 1.2;
  return 1.05;
}

function adjustParameterByWheel(event, inputId) {
  const input = $(inputId);
  const current = Number(input.value);
  if (!Number.isFinite(current) || current <= 0) return;
  event.preventDefault();
  let next;
  if (inputId === "editM") {
    const delta = event.shiftKey ? 0.005 : event.altKey ? 0.1 : 0.02;
    next = event.deltaY < 0 ? current + delta : current - delta;
    if (next <= 0) next = delta;
    input.value = Number(next).toFixed(4).replace(/\.?0+$/, "");
  } else {
    const factor = wheelFactor(event);
    next = event.deltaY < 0 ? current * factor : current / factor;
    input.value = formatParamInput(next);
  }
  scheduleLiveEvaluation();
}

function adjustManualParameterByWheel(event, inputId) {
  const input = $(inputId);
  const current = Number(input.value);
  if (!Number.isFinite(current) || current <= 0) return;
  event.preventDefault();
  let next;
  const intensity = Math.min(8, Math.max(0.25, Math.abs(event.deltaY) / 80));
  if (inputId === "manualM") {
    const delta = 0.01 * intensity;
    next = event.deltaY < 0 ? current + delta : current - delta;
    if (next <= 0) next = delta;
    input.value = Number(next).toFixed(4).replace(/\.?0+$/, "");
  } else {
    const factor = Math.pow(1.025, intensity);
    next = event.deltaY < 0 ? current * factor : current / factor;
    input.value = formatParamInput(next);
  }
  syncHiddenManualInputs();
  scheduleManualLiveEvaluation(`Wheel ${manualParamControls.find((item) => item.input === inputId)?.name || "parameter"}`);
}

function rangeFromFields(columnId, startId, endId, label) {
  const col = normalizeExcelColumn($(columnId).value);
  const start = $(startId).value.trim();
  const end = $(endId).value.trim();
  if (!col && !start && !end) return "";
  if (!col || !start || !end) {
    throw new Error(`${label} range requires column, start row, and end row.`);
  }
  if (!/^[1-9]\d*$/.test(start) || !/^[1-9]\d*$/.test(end)) {
    throw new Error(`${label} start/end rows must be positive integers.`);
  }
  if (Number(end) < Number(start)) {
    throw new Error(`${label} end row must be greater than or equal to start row.`);
  }
  $(columnId).value = col;
  return {
    range: `${col}${Number(start)}:${col}${Number(end)}`,
    startRow: Number(start),
    endRow: Number(end),
    count: Number(end) - Number(start) + 1,
  };
}

function currentRangeDetails() {
  const details = rangeFromFields("currentColumn", "currentStartRow", "currentEndRow", "Current");
  if (!details) return { range: "", startRow: null, endRow: null, count: 0 };
  return details;
}

function currentRangeFromFields() {
  return currentRangeDetails().range;
}

function voltageRangeFromFields(current) {
  if (!usesExcelVoltage()) return "";
  if (!current.range) {
    throw new Error("Excel voltage source requires a current range.");
  }
  const voltage = rangeFromFields("voltageColumn", "voltageStartRow", "voltageEndRow", "Voltage");
  if (!voltage) {
    throw new Error("Excel voltage source requires column, start row, and end row.");
  }
  if (voltage.count !== current.count) {
    throw new Error(
      `Voltage range has ${voltage.count} rows, but current range has ${current.count} rows.`
    );
  }
  return voltage.range;
}

function voltageSettingsFromFields(current) {
  if (usesExcelVoltage()) return null;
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

  if (current.range) {
    const expected = Math.round((end - start) / step) + 1;
    if (expected !== current.count) {
      throw new Error(
        `Generated voltage has ${expected} points, but current range has ${current.count} rows.`
      );
    }
  }
  return { start, end, step };
}

function dataSelectionFromFields() {
  const current = currentRangeDetails();
  return {
    currentRange: current.range,
    voltageRange: voltageRangeFromFields(current),
    generatedVoltage: voltageSettingsFromFields(current),
  };
}

function syncGeneratedVoltageEnd() {
  if (usesExcelVoltage()) return;
  let current;
  try {
    current = currentRangeDetails();
  } catch {
    return;
  }
  if (!current.range || !current.count) return;
  const start = Number($("voltageStart").value);
  const step = Number($("voltageStep").value);
  if (!Number.isFinite(start) || !Number.isFinite(step) || step === 0) return;
  $("voltageEnd").value = Number((start + step * (current.count - 1)).toFixed(12));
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

function syncParamInputs(params, m) {
  $("editJ0").value = Number(params[0]).toExponential(6);
  $("editRs").value = Number(params[1]).toExponential(6);
  $("editRsh").value = Number(params[2]).toExponential(6);
  $("editK").value = Number(params[3]).toExponential(6);
  $("editM").value = Number(m).toFixed(6).replace(/\.?0+$/, "");
}

function buildForm(options = {}) {
  const selection = dataSelectionFromFields();
  const fitMode = currentFitMode();
  const scanM = $("scanMToggle").checked;
  const autoMode = fitMode === "auto";
  const useStrategySweep = autoMode && !scanM;
  const fd = new FormData();
  fd.append("upload_id", state.uploadId || "");
  fd.append("sheet_name", $("sheetSelect").value);
  fd.append("cell_range", "");
  fd.append("voltage_range", selection.voltageRange);
  fd.append("current_range", selection.currentRange);
  if (selection.generatedVoltage) {
    fd.append("voltage_start", String(selection.generatedVoltage.start));
    fd.append("voltage_end", String(selection.generatedVoltage.end));
    fd.append("voltage_step", String(selection.generatedVoltage.step));
  }
  fd.append("mode", "fit");
  fd.append("fit_strategy", autoMode ? "quick_global" : fitMode);
  fd.append("sweep_strategies", useStrategySweep ? "true" : "false");
  fd.append("reverse_weight", $("reverseWeight").value);
  fd.append("near_zero_weight", $("nearZeroWeight").value);
  fd.append("forward_weight", $("forwardWeight").value);
  fd.append("high_forward_weight", $("highForwardWeight").value);
  fd.append("scan_m", scanM ? "true" : "false");
  fd.append("use_best_m_after_scan", "true");
  fd.append("compare_models", $("compareModelsToggle").checked ? "true" : "false");
  fd.append("m_values", scanM ? buildMValuesString() : "");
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
  const selection = dataSelectionFromFields();
  const voltage = selection.generatedVoltage || {};
  return {
    upload_id: state.uploadId,
    sheet_name: $("sheetSelect").value,
    cell_range: "",
    voltage_range: selection.voltageRange,
    current_range: selection.currentRange,
    voltage_start: voltage.start ?? null,
    voltage_end: voltage.end ?? null,
    voltage_step: voltage.step ?? null,
  };
}

function currentAnalysisSettingsPayload() {
  const fitMode = currentFitMode();
  const scanM = $("scanMToggle").checked;
  return {
    fit_strategy: fitMode,
    sweep_strategies: fitMode === "auto" && !scanM,
    scan_m: scanM,
    use_best_m_after_scan: true,
    compare_models: $("compareModelsToggle").checked,
    m_values: scanM ? buildMValuesString() : "",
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
    role: "unknown",
    structure: "",
    process: "",
    expected_outcome: "",
    comparison_group: $("comparisonGroup").value.trim(),
  };
}

function currentLabelPayload() {
  const evidence = Array.from(document.querySelectorAll("[data-evidence]:checked"))
    .map((el) => el.dataset.evidence);
  const acceptReasons = Array.from(document.querySelectorAll("[data-accept-reason]:checked"))
    .map((el) => el.dataset.acceptReason);
  const nextActions = Array.from(document.querySelectorAll("[data-next-action]:checked"))
    .map((el) => el.dataset.nextAction);
  return {
    accepted: $("labelAccepted").checked,
    manual_adjusted: $("labelManualAdjusted").checked,
    quality: $("labelQuality").value,
    confidence: "medium",
    hypothesis: $("labelHypothesis").value,
    external_evidence: evidence,
    accept_reasons: acceptReasons,
    main_issue: $("labelMainIssue").value,
    next_actions: nextActions,
    notes: "",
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
    manual_history: manualHistoryPayload(),
    labels: currentLabelPayload(),
    result: state.result,
  };
}

function manualHistoryPayload() {
  return state.manualHistory.map((item) => ({
    trigger: item.trigger,
    created_at: item.created_at,
    params: item.params,
    summary: item.summary,
    stats: item.result?.fit?.stats || {},
    diagnostics: {
      region_stats: item.result?.fit?.diagnostics?.region_stats || {},
      boundary_hits: item.result?.fit?.diagnostics?.boundary_hits || [],
      warnings: item.result?.fit?.diagnostics?.warnings || [],
    },
  }));
}

function validateRecordPayloadInputs() {
  if (!$("labelAccepted").checked) {
    throw new Error("Mark Accepted fit before saving a training record.");
  }
  if (!document.querySelector("[data-accept-reason]:checked")) {
    throw new Error("Select at least one acceptance reason before saving the training record.");
  }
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

function buildAssistantPayload(question) {
  if (!state.result || !state.result.fit) {
    throw new Error("Run a fit before asking the local assistant.");
  }
  return {
    question,
    result: state.result,
    history: state.assistantMessages.slice(-8),
  };
}

async function saveCurrentRecord() {
  validateRecordPayloadInputs();
  const payload = buildRecordPayload();
  $("saveRecordBtn").disabled = true;
  setStatus("Saving labeled fitting record...");
  try {
    const response = await postJson("/api/records", payload);
    $("recordStatus").textContent = response.record_path;
    toggleRecordForm(false);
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

function buildFitpackPayload() {
  if (!state.result || !state.result.fit) {
    throw new Error("Run a fit before exporting a fitpack.");
  }
  let dataSelection = {};
  let analysisSettings = {};
  try {
    dataSelection = currentDataSelectionPayload();
    analysisSettings = currentAnalysisSettingsPayload();
  } catch {
    dataSelection = state.result.dataset || {};
  }
  return {
    type: "jv-fitpack",
    schema_version: 1,
    exported_at: new Date().toISOString(),
    data_selection: dataSelection,
    analysis_settings: analysisSettings,
    manual_history: manualHistoryPayload(),
    result: state.result,
  };
}

function exportFitpack() {
  const payload = buildFitpackPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  const sample = currentSampleContextPayload().sample_id || "fit-session";
  link.href = URL.createObjectURL(blob);
  link.download = `${sample.replace(/[^A-Za-z0-9_.-]+/g, "_")}.fitpack.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
  setStatus("Fitpack export started.");
}

function restoreSelectionFromFitpack(selection) {
  if (!selection) return;
  if (selection.current_range) {
    const match = /^([A-Za-z]+)(\d+):([A-Za-z]+)(\d+)$/.exec(selection.current_range);
    if (match && match[1].toUpperCase() === match[3].toUpperCase()) {
      $("currentColumn").value = match[1].toUpperCase();
      $("currentStartRow").value = match[2];
      $("currentEndRow").value = match[4];
    }
  }
  if (selection.voltage_start !== null && selection.voltage_start !== undefined) {
    $("voltageStart").value = String(selection.voltage_start);
  }
  if (selection.voltage_step !== null && selection.voltage_step !== undefined) {
    $("voltageStep").value = String(selection.voltage_step);
  }
  syncGeneratedVoltageEnd();
}

async function importFitpackFile(file) {
  if (!file) return;
  const text = await file.text();
  const payload = JSON.parse(text);
  if (payload.type !== "jv-fitpack" || !payload.result || !payload.result.fit) {
    throw new Error("This file is not a valid fitpack.");
  }
  state.result = payload.result;
  state.fixedMeasured = null;
  state.plotScale = null;
  restoreSelectionFromFitpack(payload.data_selection);
  renderResult(state.result);
  showResultPage();
  setStatus("Fitpack loaded.");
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

function selectionFromCurrentFields() {
  const col = normalizeExcelColumn($("currentColumn").value);
  const colIndex = excelColumnToIndex(col);
  const startRow = Number($("currentStartRow").value);
  const endRow = Number($("currentEndRow").value);
  if (colIndex === null || !Number.isInteger(startRow) || !Number.isInteger(endRow)) return null;
  if (startRow <= 0 || endRow < startRow) return null;
  return { colIndex, startRow, endRow };
}

function updateDataPickerReadout() {
  const selection = state.gridSelection || selectionFromCurrentFields();
  if (!selection) {
    $("dataPickerSelectionText").textContent = "Click and drag a current column range.";
    return;
  }
  const col = indexToExcelColumn(selection.colIndex);
  const rowCount = selection.endRow - selection.startRow + 1;
  $("dataPickerSelectionText").textContent = `${col}${selection.startRow}:${col}${selection.endRow} | ${rowCount} rows`;
}

function paintGridSelection() {
  const gridElement = $("dataGrid");
  const selection = state.gridSelection || selectionFromCurrentFields();
  gridElement.querySelectorAll(".current-column").forEach((cell) => cell.classList.remove("current-column"));
  gridElement.querySelectorAll(".current-selection").forEach((cell) => cell.classList.remove("current-selection"));
  gridElement.querySelectorAll(".selected-column").forEach((cell) => cell.classList.remove("selected-column"));
  gridElement.querySelectorAll(".selected-row").forEach((cell) => cell.classList.remove("selected-row"));
  if (!selection) {
    updateDataPickerReadout();
    return;
  }
  gridElement.querySelectorAll(`[data-col="${selection.colIndex}"]`).forEach((cell) => {
    if (cell.matches("th")) {
      cell.classList.add("selected-column");
    } else {
      cell.classList.add("current-column");
    }
  });
  for (let row = selection.startRow; row <= selection.endRow; row += 1) {
    gridElement.querySelectorAll(`[data-row="${row}"]`).forEach((cell) => {
      if (cell.matches("th")) cell.classList.add("selected-row");
    });
    const selectedCell = gridElement.querySelector(`td[data-row="${row}"][data-col="${selection.colIndex}"]`);
    if (selectedCell) selectedCell.classList.add("current-selection");
  }
  updateDataPickerReadout();
}

function setCurrentSelection(colIndex, startRow, endRow) {
  const low = Math.min(startRow, endRow);
  const high = Math.max(startRow, endRow);
  state.gridSelection = { colIndex, startRow: low, endRow: high };
  $("currentColumn").value = indexToExcelColumn(colIndex);
  $("currentStartRow").value = String(low);
  $("currentEndRow").value = String(high);
  syncGeneratedVoltageEnd();
  updateColumnSuggestions();
  paintGridSelection();
  state.fixedMeasured = null;
  state.plotScale = null;
}

function clearCurrentSelection() {
  state.gridSelection = null;
  $("currentColumn").value = "";
  $("currentStartRow").value = "";
  $("currentEndRow").value = "";
  updateColumnSuggestions();
  paintGridSelection();
}

function cellDisplayValue(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    const abs = Math.abs(value);
    if (abs > 0 && (abs < 1e-4 || abs >= 1e6)) return value.toExponential(3);
    return String(Number(value.toPrecision(8)));
  }
  return String(value);
}

function gridCellClass(rowNumber, colIndex, selection) {
  const classes = [];
  if (selection && selection.colIndex === colIndex) classes.push("current-column");
  if (
    selection &&
    selection.colIndex === colIndex &&
    rowNumber >= selection.startRow &&
    rowNumber <= selection.endRow
  ) {
    classes.push("current-selection");
  }
  return classes.length ? ` class="${classes.join(" ")}"` : "";
}

function renderDataGrid() {
  const grid = state.dataGrid;
  if (!grid || !grid.rows || !grid.rows.length) {
    $("dataGrid").innerHTML = '<div class="preview-empty">No workbook grid loaded.</div>';
    updateDataPickerReadout();
    return;
  }

  const rows = grid.rows;
  const rowOffset = Number(grid.row_offset || 0);
  const colOffset = Number(grid.col_offset || 0);
  const shape = grid.shape || [rows.length, Math.max(...rows.map((row) => row.length))];
  const loadedCols = Math.max(...rows.map((row) => row.length), 0);
  const selection = state.gridSelection || selectionFromCurrentFields();
  state.gridSelection = selection;

  const headers = Array.from({ length: loadedCols }, (_, index) => {
    const colIndex = colOffset + index;
    const selected = selection && selection.colIndex === colIndex ? " selected-column" : "";
    return `<th class="grid-col-header${selected}" data-col="${colIndex}">${indexToExcelColumn(colIndex)}</th>`;
  }).join("");

  const body = rows.map((row, rowIndex) => {
    const rowNumber = rowOffset + rowIndex + 1;
    const selectedRow = selection && rowNumber >= selection.startRow && rowNumber <= selection.endRow;
    const rowHeaderClass = selectedRow ? " class=\"selected-row\"" : "";
    const cells = Array.from({ length: loadedCols }, (_, index) => {
      const colIndex = colOffset + index;
      const value = escapeHtml(cellDisplayValue(row[index]));
      const className = gridCellClass(rowNumber, colIndex, selection);
      return `<td${className} data-row="${rowNumber}" data-col="${colIndex}" title="${value}">${value}</td>`;
    }).join("");
    return `<tr><th${rowHeaderClass} data-row="${rowNumber}">${rowNumber}</th>${cells}</tr>`;
  }).join("");

  const capped = shape[0] > rows.length || shape[1] > loadedCols
    ? `<span class="grid-cap-note">Showing ${rows.length} of ${shape[0]} rows and ${loadedCols} of ${shape[1]} columns.</span>`
    : "";
  $("dataGrid").innerHTML = `
    ${capped}
    <div class="data-grid-scroll">
      <table class="data-grid-table">
        <thead><tr><th class="grid-corner"></th>${headers}</tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>
  `;
  updateDataPickerReadout();
}

async function loadDataGrid() {
  if (!state.uploadId) return;
  const params = new URLSearchParams({
    upload_id: state.uploadId,
    sheet_name: $("sheetSelect").value,
    row_offset: "0",
    col_offset: "0",
    row_count: "500",
    col_count: "120",
  });
  const payload = await getJson(`/api/grid?${params.toString()}`);
  state.dataGrid = payload.grid;
  const shape = state.dataGrid.shape || ["?", "?"];
  $("dataPickerMeta").textContent = `${state.selectedFileName || "Workbook"} | ${shape[0]} rows x ${shape[1]} cols`;
  renderDataGrid();
}

function openDataPicker() {
  $("pickerVoltageStart").value = $("voltageStart").value || "-1";
  $("pickerVoltageStep").value = $("voltageStep").value || "0.01";
  state.gridSelection = selectionFromCurrentFields();
  renderDataGrid();
  setDataPickerVisible(true);
}

function applyDataPickerSelection() {
  const selection = state.gridSelection || selectionFromCurrentFields();
  if (!selection) {
    throw new Error("Select a current range from the grid before applying.");
  }
  const start = Number($("pickerVoltageStart").value);
  const step = Number($("pickerVoltageStep").value);
  if (!Number.isFinite(start) || !Number.isFinite(step) || step === 0) {
    throw new Error("Voltage start and step must be numeric, and step cannot be zero.");
  }
  $("voltageMode").value = "generated";
  $("voltageStart").value = String(start);
  $("voltageStep").value = String(step);
  refreshVoltageModeUi();
  syncGeneratedVoltageEnd();
  showModelPage();
}

function gridCellFromEvent(event) {
  const target = event.target && event.target.closest ? event.target : document.elementFromPoint(event.clientX, event.clientY);
  const cell = target?.closest?.("td[data-row][data-col]");
  if (!cell || !$("dataGrid").contains(cell)) return null;
  return {
    row: Number(cell.dataset.row),
    col: Number(cell.dataset.col),
  };
}

function gridCellFromPoint(event) {
  const element = document.elementFromPoint(event.clientX, event.clientY);
  const cell = element?.closest?.("td[data-row][data-col]");
  if (!cell || !$("dataGrid").contains(cell)) return null;
  return {
    row: Number(cell.dataset.row),
    col: Number(cell.dataset.col),
  };
}

function startGridSelection(event) {
  const cell = gridCellFromEvent(event);
  if (!cell) return;
  if (event.button !== undefined && event.button !== 0) return;
  event.preventDefault();
  state.gridDragging = true;
  state.gridDragAnchor = cell;
  setCurrentSelection(cell.col, cell.row, cell.row);
}

function extendGridSelection(event) {
  if (!state.gridDragging || !state.gridDragAnchor) return;
  const cell = gridCellFromPoint(event) || gridCellFromEvent(event);
  if (!cell) return;
  setCurrentSelection(state.gridDragAnchor.col, state.gridDragAnchor.row, cell.row);
}

function finishGridSelection() {
  state.gridDragging = false;
  state.gridDragAnchor = null;
}

function clickGridSelection(event) {
  const cell = gridCellFromEvent(event);
  if (!cell) return;
  setCurrentSelection(cell.col, cell.row, cell.row);
}

function renderFileInfo(fileInfo) {
  const shape = fileInfo.shape || ["?", "?"];
  $("fileMeta").textContent = `${fileInfo.suffix.toUpperCase()} | ${shape[0]} rows x ${shape[1]} cols`;
  if (!state.selectedFileName) {
    const parts = String(fileInfo.path || "").split(/[\\/]/);
    state.selectedFileName = parts[parts.length - 1] || "Selected file";
  }
  updateFileSelectionUi();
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
    state.selectedFileName = file.name;
    fd.append("file", file);
  }
  fd.append("sheet_name", $("sheetSelect").value);
  setStatus("Inspecting data file...");
  setLoading(true, "Inspecting data...", "Reading workbook structure and preview rows.");
  try {
    const payload = await postForm("/api/inspect", fd);
    state.uploadId = payload.upload_id;
    renderFileInfo(payload.file);
    await loadDataGrid();
    openDataPicker();
    setStatus("File inspected. Select the current range from the grid.");
  } finally {
    setLoading(false);
  }
}

function setRunBusy(disabled) {
  setDisabledIfPresent("runBtn", disabled);
  setDisabledIfPresent("optimizeFromParamsBtn", disabled);
  setDisabledIfPresent("saveRecordBtn", disabled);
  setDisabledIfPresent("openRecordFormBtn", disabled);
  setDisabledIfPresent("useFitParamsBtn", disabled);
  setDisabledIfPresent("exportPackageBtn", disabled);
  setDisabledIfPresent("modelRunFitBtn", disabled);
  setDisabledIfPresent("saveAcceptedRecordBtn", disabled);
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
  setLoading(
    true,
    options.useInitialParams ? "Refitting from current parameters..." : "Running fit...",
    "The plot will update after the current fitting task finishes."
  );
  try {
    const payload = await postForm("/api/analyze", buildForm(options));
    state.result = payload.result;
    renderResult(payload.result);
    showResultPage();
    setStatus(options.useInitialParams ? "Optimization from manual parameters complete." : "Analysis complete.");
  } finally {
    setLoading(false);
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
  if (options.syncEditor !== false) {
    syncParamInputs(params, fit.m);
  }

  renderAssistant(result.notes, result.advice);
  renderRegionStats(fit.diagnostics?.region_stats);
  renderCoreDiagnostics(fit.diagnostics);
  renderStrategyTable(result.strategy_sweep || []);
  renderScanTable(scan);
  renderModelTable(result.model_comparison || []);
  updateDiagnosticVisibility(result);
  if (options.markUnsaved !== false) {
    $("recordStatus").textContent = "Current result not saved.";
  }
  redrawActiveView();
}

function renderReviewResult(result) {
  if (!result || !result.fit) return;
  const fit = result.fit;
  const scan = result.m_scan || [];
  $("reviewDataSummary").textContent = modelSummaryText();
  $("reviewMeanError").textContent = formatPct(fit.stats.mean);
  $("reviewMaxError").textContent = formatPct(fit.stats.max);
  $("reviewPointsCount").textContent = String(Math.trunc(fit.stats.included_points || 0));
  $("reviewBestM").textContent = scan.length ? String(scan[0].m) : String(fit.m);
  const notes = (result.notes || []).slice(0, 4);
  $("reviewNotes").innerHTML = notes.length
    ? notes.map((note) => `<div>${escapeHtml(note)}</div>`).join("")
    : "No diagnostics yet.";
  drawFitChart(fit.series, "reviewFitCanvas");
}

function syncManualInputsFromResult() {
  const fit = state.result?.fit;
  if (!fit) return;
  $("manualJ0").value = Number(fit.params[0]).toExponential(6);
  $("manualRs").value = Number(fit.params[1]).toExponential(6);
  $("manualRsh").value = Number(fit.params[2]).toExponential(6);
  $("manualK").value = Number(fit.params[3]).toExponential(6);
  $("manualM").value = Number(fit.m).toFixed(6).replace(/\.?0+$/, "");
}

function manualParamsSnapshot() {
  return {
    j0: Number($("manualJ0").value),
    rs: Number($("manualRs").value),
    rsh: Number($("manualRsh").value),
    k: Number($("manualK").value),
    m: Number($("manualM").value),
  };
}

function syncHiddenManualInputs() {
  $("editJ0").value = $("manualJ0").value;
  $("editRs").value = $("manualRs").value;
  $("editRsh").value = $("manualRsh").value;
  $("editK").value = $("manualK").value;
  $("editM").value = $("manualM").value;
}

function clonePlain(value) {
  return JSON.parse(JSON.stringify(value));
}

function summarizeManualFit(result) {
  const fit = result?.fit;
  if (!fit) return "No fit.";
  const quality = suggestedQualityFromFit(fit);
  const worst = fit.diagnostics?.region_stats?.worst_region || "--";
  return `${quality.value} | mean ${formatPct(fit.stats.mean)} | max ${formatPct(fit.stats.max)} | worst ${worst}`;
}

function addManualHistory(trigger) {
  if (!state.result?.fit) return;
  const item = {
    id: `manual_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    trigger,
    params: manualParamsSnapshot(),
    result: clonePlain(state.result),
    summary: summarizeManualFit(state.result),
    created_at: new Date().toLocaleTimeString(),
  };
  state.manualHistory.unshift(item);
  state.manualHistory = state.manualHistory.slice(0, 24);
  state.manualHistoryActiveId = item.id;
  renderManualHistory();
}

function renderManualHistory() {
  const list = $("manualHistoryList");
  if (!state.manualHistory.length) {
    list.innerHTML = '<div class="manual-history-empty">No manual checkpoints yet.</div>';
    return;
  }
  list.innerHTML = state.manualHistory.map((item, index) => `
    <button class="manual-history-item ${item.id === state.manualHistoryActiveId ? "active" : ""}" type="button" data-history-id="${item.id}">
      <strong>${index + 1}. ${escapeHtml(item.trigger)} <small>${escapeHtml(item.created_at)}</small></strong>
      <span>${escapeHtml(item.summary)}</span>
      <span>J0 ${formatSci(item.params.j0)} | Rs ${formatSci(item.params.rs)} | Rsh ${formatSci(item.params.rsh)} | k ${formatSci(item.params.k)} | m ${Number(item.params.m).toFixed(3)}</span>
    </button>
  `).join("");
}

function restoreManualHistory(id) {
  const item = state.manualHistory.find((entry) => entry.id === id);
  if (!item) return;
  state.result = clonePlain(item.result);
  state.manualHistoryActiveId = item.id;
  renderResult(state.result, { syncEditor: false, markUnsaved: false });
  syncManualInputsFromResult();
  renderManualHistory();
  $("manualSummary").textContent = `Restored checkpoint: ${item.summary}`;
}

function clearManualHistory() {
  state.manualHistory = [];
  state.manualHistoryActiveId = null;
  renderManualHistory();
}

function scheduleManualLiveEvaluation(trigger = "Manual edit") {
  syncHiddenManualInputs();
  $("manualLiveStatus").textContent = "Updating fit...";
  if (state.manualHistoryTimer) clearTimeout(state.manualHistoryTimer);
  state.manualHistoryTimer = setTimeout(async () => {
    state.manualHistoryTimer = null;
    try {
      await evaluateManualParams({ live: true });
      $("manualLiveStatus").textContent = summarizeManualFit(state.result);
      $("manualSummary").textContent = "Manual fit updated automatically.";
      addManualHistory(trigger);
    } catch (error) {
      $("manualLiveStatus").textContent = error.message || String(error);
    }
  }, 220);
}

function syncSaveFieldsToRecordForm() {
  $("sampleId").value = $("saveSampleId").value.trim();
  $("sampleBatch").value = $("saveBatch").value.trim();
  $("comparisonGroup").value = "";
  $("labelQuality").value = $("saveQuality").value;
  $("labelHypothesis").value = $("saveHypothesis").value;
  $("labelAccepted").checked = true;
  const reason = document.querySelector('[data-accept-reason="visual_fit_ok"]');
  if (reason) reason.checked = true;
}

function suggestedQualityFromFit(fit) {
  if (!fit) return { value: "acceptable", detail: "No fit loaded." };
  const mean = Number(fit.stats?.mean);
  const max = Number(fit.stats?.max);
  const warnings = fit.diagnostics?.warnings || [];
  const boundaryHits = fit.diagnostics?.boundary_hits || [];
  let value = "acceptable";
  if (Number.isFinite(mean) && Number.isFinite(max)) {
    if (mean <= 5 && max <= 20 && boundaryHits.length === 0) value = "good";
    else if (mean > 25 || max > 120 || warnings.length >= 5) value = "poor";
  }
  return {
    value,
    detail: `mean ${formatPct(mean)}, max ${formatPct(max)}, warnings ${warnings.length}, boundaries ${boundaryHits.length}`,
  };
}

function updateSaveSystemQuality() {
  const suggestion = suggestedQualityFromFit(state.result?.fit);
  $("saveSystemQuality").textContent = suggestion.value;
  $("saveSystemQualityDetail").textContent = suggestion.detail;
  $("saveQuality").value = suggestion.value;
}

async function evaluateManualPage() {
  syncHiddenManualInputs();
  await evaluateManualParams();
  if (state.result?.fit?.series) {
    drawFitChart(state.result.fit.series, "manualFitCanvas");
    $("manualSummary").textContent = `Current mean ${formatPct(state.result.fit.stats.mean)}, max ${formatPct(state.result.fit.stats.max)}.`;
    $("manualLiveStatus").textContent = summarizeManualFit(state.result);
    addManualHistory("Manual evaluate");
  }
}

async function refitManualPage() {
  syncHiddenManualInputs();
  await runAnalysis({ useInitialParams: true });
}

async function saveAcceptedFromPage() {
  syncSaveFieldsToRecordForm();
  $("savePageStatus").textContent = "Saving accepted record...";
  await saveCurrentRecord();
  $("savePageStatus").textContent = `Saved: ${$("recordStatus").textContent}`;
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

function renderCoreDiagnostics(diagnostics = {}) {
  const init = diagnostics.initialization || {};
  const ident = diagnostics.identifiability || {};
  const deInfo = diagnostics.de_fallback || {};
  const boundaryHits = diagnostics.boundary_hits || [];
  const weakParameters = ident.weak_parameters || [];
  const strongParameters = ident.strong_parameters || [];

  const initLabel = init.selected || "--";
  const requested = init.requested_method;
  const candidateScores = (init.candidates || [])
    .map((item) => `${item.name}: ${item.score == null ? "--" : Number(item.score).toFixed(2)}`)
    .join(" | ");
  const initDetail = requested
    ? `requested ${requested}${candidateScores ? ` | ${candidateScores}` : ""}`
    : "No initialization diagnostics.";
  $("diagInitialization").textContent = initLabel;
  $("diagInitializationDetail").textContent = initDetail;
  $("coreInit").textContent = initLabel;
  $("coreInitDetail").textContent = initDetail;

  let fallbackLabel = "Not used";
  let fallbackDetail = "Differential Evolution fallback was not triggered.";
  if (deInfo.attempted && deInfo.used) {
    fallbackLabel = "Selected";
    fallbackDetail = "Differential Evolution fallback improved the fit.";
  } else if (deInfo.attempted) {
    fallbackLabel = "Tried";
    fallbackDetail = "Differential Evolution ran but did not beat the current fit.";
  }
  $("diagFallback").textContent = fallbackLabel;
  $("diagFallbackDetail").textContent = fallbackDetail;
  $("coreFallback").textContent = fallbackLabel;

  const weakLabel = weakParameters.length ? weakParameters.join(", ") : "No weak params";
  const strongDetail = strongParameters.length ? `strong: ${strongParameters.join(", ")}` : "No strongly constrained parameter flagged.";
  $("diagIdentifiability").textContent = weakLabel;
  $("diagIdentifiabilityDetail").textContent = strongDetail;
  $("coreWeakParams").textContent = weakLabel;

  const boundaryText = boundaryHits.length ? boundaryHits.map((item) => `${item.parameter} ${item.side}`).join(", ") : "None";
  $("diagBoundaries").textContent = String(boundaryHits.length);
  $("diagBoundariesDetail").textContent = boundaryText;
  $("coreBoundaryHits").textContent = boundaryText;

  const warnings = diagnostics.warnings || [];
  $("diagnosticWarnings").innerHTML = warnings.length
    ? warnings.map((item) => `<li>${escapeHtml(item)}</li>`).join("")
    : "<li>No warnings.</li>";
}

function updateDiagnosticVisibility(result) {
  const scanRows = result.m_scan || [];
  const strategyRows = result.strategy_sweep || [];
  const modelRows = result.model_comparison || [];

  setHidden("scanTab", scanRows.length === 0);
  setHidden("strategySection", strategyRows.length === 0);
  setHidden("modelSection", modelRows.length === 0);

  if (scanRows.length === 0 && activeView() === "scan") {
    setView("fit");
  }
}

function renderAssistant(notes, advice) {
  const list = $("assistantList");
  const noteItems = Array.from(new Set((notes || []).map((item) => String(item).trim()).filter(Boolean)));
  const adviceItems = (advice || [])
    .map((item) => [item.title || "Next step", [item.detail, item.action].filter(Boolean).join(" ").trim()])
    .filter(([, detail]) => detail);

  if (!noteItems.length && !adviceItems.length) {
    list.innerHTML = `
      <div class="assistant-item">
        <strong>No analysis yet.</strong>
        <span>Run a fit to generate structured interpretation and next-step suggestions.</span>
      </div>
    `;
    return;
  }

  const cards = [];
  if (noteItems.length) {
    cards.push(`
      <div class="assistant-item">
        <strong>What the fit says</strong>
        <span>${noteItems.map((item) => `• ${escapeHtml(item)}`).join("<br />")}</span>
      </div>
    `);
  }
  if (adviceItems.length) {
    cards.push(`
      <div class="assistant-item">
        <strong>What to try next</strong>
        <span>${adviceItems.map(([title, detail]) => `• ${escapeHtml(title)}: ${escapeHtml(detail)}`).join("<br />")}</span>
      </div>
    `);
  }
  list.innerHTML = cards.join("");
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

function drawFitChart(series, canvasId = "fitCanvas") {
  const prepared = prepareCanvas($(canvasId));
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
  if (!$("resultPage").classList.contains("hidden")) {
    drawFitChart(state.result.fit.series, "reviewFitCanvas");
    return;
  }
  if (!$("manualPage").classList.contains("hidden")) {
    drawFitChart(state.result.fit.series, "manualFitCanvas");
    return;
  }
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
  $("homeChooseFileBtn").addEventListener("click", () => $("fileInput").click());
  $("homeImportFitpackBtn").addEventListener("click", () => $("fitpackInput").click());
  $("sidebarChooseFileBtn").addEventListener("click", () => $("fileInput").click());
  $("fitpackInput").addEventListener("change", async () => {
    try {
      await importFitpackFile($("fitpackInput").files[0]);
    } catch (error) {
      showError(error);
    } finally {
      $("fitpackInput").value = "";
    }
  });
  $("runBtn").addEventListener("click", () => runAnalysis().catch(showError));
  $("changeFileBtn").addEventListener("click", () => $("fileInput").click());
  $("openDataPickerBtn").addEventListener("click", async () => {
    try {
      if (!state.uploadId) await inspectSelectedFile();
      if (!state.dataGrid) await loadDataGrid();
      openDataPicker();
    } catch (error) {
      showError(error);
    }
  });
  $("dataPickerCloseBtn").addEventListener("click", showHomePage);
  $("applyDataSelectionBtn").addEventListener("click", () => {
    try {
      applyDataPickerSelection();
    } catch (error) {
      showError(error);
    }
  });
  $("clearDataSelectionBtn").addEventListener("click", clearCurrentSelection);
  $("dataGrid").addEventListener("pointerdown", startGridSelection);
  $("dataGrid").addEventListener("pointerover", extendGridSelection);
  $("dataGrid").addEventListener("pointermove", extendGridSelection);
  $("dataGrid").addEventListener("click", clickGridSelection);
  window.addEventListener("pointerup", finishGridSelection);
  $("useFitParamsBtn").addEventListener("click", () => {
    if (!state.result || !state.result.fit) {
      showError(new Error("Run or evaluate a fit before using fitted parameters."));
      return;
    }
    syncParamInputs(state.result.fit.params, state.result.fit.m);
    setStatus("Manual inputs reset to the latest auto-fit result.");
  });
  $("optimizeFromParamsBtn").addEventListener("click", () => runAnalysis({ useInitialParams: true }).catch(showError));
  $("openRecordFormBtn").addEventListener("click", () => {
    if (!state.result || !state.result.fit) {
      showError(new Error("Run or evaluate a fit before preparing a record."));
      return;
    }
    toggleRecordForm(true);
    setStatus("Complete the record form and save the accepted fit.");
  });
  $("cancelRecordFormBtn").addEventListener("click", () => {
    toggleRecordForm(false);
    setStatus("Record form closed.");
  });
  $("saveRecordBtn").addEventListener("click", () => saveCurrentRecord().catch(showError));
  $("exportPackageBtn").addEventListener("click", () => exportDataPackage().catch(showError));
  $("exportFitpackBtn").addEventListener("click", () => {
    try {
      exportFitpack();
    } catch (error) {
      showError(error);
    }
  });
  $("modelBackToDataBtn").addEventListener("click", () => {
    if (state.dataGrid) openDataPicker();
    else showHomePage();
  });
  $("modelRunFitBtn").addEventListener("click", () => {
    syncFitControlsFromModelControls();
    runAnalysis().catch(showError);
  });
  $("reviewBackModelBtn").addEventListener("click", showModelPage);
  $("reviewExportFitpackBtn").addEventListener("click", () => {
    try {
      exportFitpack();
    } catch (error) {
      showError(error);
    }
  });
  $("reviewManualFitBtn").addEventListener("click", showManualPage);
  $("reviewAcceptFitBtn").addEventListener("click", showSavePage);
  $("manualBackReviewBtn").addEventListener("click", showResultPage);
  $("manualAcceptBtn").addEventListener("click", showSavePage);
  $("manualHistoryList").addEventListener("click", (event) => {
    const item = event.target.closest("[data-history-id]");
    if (item) restoreManualHistory(item.dataset.historyId);
  });
  $("manualClearHistoryBtn").addEventListener("click", clearManualHistory);
  $("saveBackReviewBtn").addEventListener("click", showResultPage);
  $("saveFitpackBtn").addEventListener("click", () => {
    try {
      exportFitpack();
    } catch (error) {
      showError(error);
    }
  });
  $("saveAcceptedRecordBtn").addEventListener("click", () => saveAcceptedFromPage().catch(showError));
  $("acceptFitBtn").addEventListener("click", () => {
    showSavePage();
  });
  $("manualFitBtn").addEventListener("click", () => {
    showManualPage();
  });
  $("fitMode").addEventListener("change", refreshFitModeUi);
  $("scanMToggle").addEventListener("change", refreshFitModeUi);
  $("voltageMode").addEventListener("change", () => {
    refreshVoltageModeUi();
    state.fixedMeasured = null;
    state.plotScale = null;
  });
  $("fileInput").addEventListener("change", async () => {
    state.uploadId = null;
    state.selectedFileName = $("fileInput").files[0]?.name || "";
    state.result = null;
    state.fixedMeasured = null;
    state.plotScale = null;
    state.dataGrid = null;
    state.gridSelection = null;
    cancelPendingLiveEvaluation();
    updateFileSelectionUi();
    $("fileMeta").textContent = "Inspecting selected file...";
    $("recordStatus").textContent = "No record saved.";
    toggleRecordForm(false);
    try {
      if (state.selectedFileName) {
        await inspectSelectedFile();
      }
    } catch (error) {
      showError(error);
    }
  });
  $("sheetSelect").addEventListener("change", () => {
    if (state.uploadId) inspectSelectedFile().catch(showError);
  });
  $("currentColumn").addEventListener("input", updateColumnSuggestions);
  $("voltageColumn").addEventListener("input", updateColumnSuggestions);
  $("pickerVoltageStart").addEventListener("input", () => {
    $("voltageStart").value = $("pickerVoltageStart").value;
    syncGeneratedVoltageEnd();
  });
  $("pickerVoltageStep").addEventListener("input", () => {
    $("voltageStep").value = $("pickerVoltageStep").value;
    syncGeneratedVoltageEnd();
  });
  for (const control of paramControls) {
    $(control.input).addEventListener("input", scheduleLiveEvaluation);
    $(control.input).addEventListener("wheel", (event) => adjustParameterByWheel(event, control.input), {
      passive: false,
    });
  }
  for (const control of manualParamControls) {
    $(control.input).addEventListener("input", () => scheduleManualLiveEvaluation(`Edit ${control.name}`));
    $(control.input).addEventListener("wheel", (event) => adjustManualParameterByWheel(event, control.input), {
      passive: false,
    });
  }
  [
    "currentColumn",
    "currentStartRow",
    "currentEndRow",
    "voltageStart",
    "voltageEnd",
    "voltageStep",
    "voltageColumn",
    "voltageStartRow",
    "voltageEndRow",
  ].forEach((id) => {
    $(id).addEventListener("input", () => {
      state.fixedMeasured = null;
      state.plotScale = null;
      if (id.startsWith("current")) {
        state.gridSelection = selectionFromCurrentFields();
        syncGeneratedVoltageEnd();
        updateDataPickerReadout();
        renderDataGrid();
      }
      if (id === "voltageStart" || id === "voltageStep") {
        syncGeneratedVoltageEnd();
      }
    });
  });
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });
  window.addEventListener("resize", redrawActiveView);
}

function showError(error) {
  const message = error.message || String(error);
  setStatus(message);
  if (!$("savePage").classList.contains("hidden")) {
    $("savePageStatus").textContent = message;
  }
  if (!$("manualPage").classList.contains("hidden")) {
    $("manualLiveStatus").textContent = message;
  }
}

updateColumnSuggestions();
refreshVoltageModeUi();
refreshFitModeUi();
updateFileSelectionUi();
toggleRecordForm(false);
bindEvents();
refreshRecords().catch(() => {
  $("recordsSummary").textContent = "No records loaded.";
});
