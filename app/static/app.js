/* ==========================================================================
   App state and contract defaults
   ========================================================================== */

const state = {
  uploadId: null,
  autoFitResult: null,
  displayResult: null,
  acceptedResult: null,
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
  userVoltageOverride: false,
  manualDraftResult: null,
  manualHistory: [],
  manualHistoryTimer: null,
  manualHistoryActiveId: null,
  chartMeta: {},
  txtImport: null,
  txtSelectedBlockIds: new Set(),
  txtScale: "linear",
  txtFitRangeBlockId: null,
  txtFitRangeTouched: false,
  selectedDeviceLayerId: null,
  deviceLayers: [
    { id: "moox_ag", role: "electrode", name: "MoOx-Ag", thickness_nm: "" },
    { id: "htl", role: "htl", name: "PbS-EDT", thickness_nm: "100", absorption_peak_nm: "" },
    { id: "absorber", role: "absorber", name: "PbS-ink", thickness_nm: "450", absorption_peak_nm: "1250" },
    { id: "etl", role: "etl", name: "ZnO", thickness_nm: "", absorption_peak_nm: "" },
    { id: "ito", role: "substrate", name: "ITO", thickness_nm: "", absorption_peak_nm: "" },
  ],
};

const colors = {
  measured: "#6BAED6",
  fitted: "#FB6A4A",
  ohmic: "#90BA48",
  diode: "#136AEE",
  recombination: "#7c3aed",
  diffusion: "#0f766e",
  nonohmic: "#DF42E3",
  grid: "#d8dee8",
  fineGrid: "#edf1f6",
  text: "#1f2933",
  muted: "#64748b",
};

const componentColumns = [
  { key: "voltage", label: "Voltage(V)" },
  { key: "measured", label: "Measured_Current(A)" },
  { key: "fitted", label: "Fitted_Current(A)" },
  { key: "diode", label: "Diode_Current(A)" },
  { key: "ohmic", label: "Ohmic_Current(A)" },
  { key: "nonohmic", label: "Nonohmic_Current(A)" },
  { key: "relative_error", label: "Relative_Error(%)" },
];

const m4ComponentColumns = [
  { key: "recombination", label: "Recombination_Current(A)" },
  { key: "diffusion", label: "Diffusion_Current(A)" },
];

const requiredComponentKeys = ["voltage", "measured", "fitted", "diode", "ohmic", "nonohmic"];
let internalNProfileValues = "1.1, 1.3, 1.4, 1.7, 2.0";
let internalMProfileValues = "1.8, 2.0, 2.4, 2.8, 3.2";
let fitContract = null;

const $ = (id) => document.getElementById(id);

/* ==========================================================================
   Fit result state and shared DOM helpers
   ========================================================================== */

function currentDisplayResult() {
  return state.displayResult;
}

function currentAcceptedResult() {
  return state.acceptedResult || currentDisplayResult();
}

function normalizeResultSeries(result) {
  if (!result || typeof result !== "object") return result;
  const fit = result.fit;
  if (fit && typeof fit === "object") {
    if (!fit.series && result.series && typeof result.series === "object") {
      fit.series = result.series;
    }
    if (!result.series && fit.series && typeof fit.series === "object") {
      result.series = fit.series;
    }
  }
  return result;
}

function setDisplayResult(result, options = {}) {
  const normalized = normalizeResultSeries(result);
  state.displayResult = normalized || null;
  if (options.auto) {
    state.autoFitResult = normalized ? clonePlain(normalized) : null;
  }
  if (options.accepted) {
    state.acceptedResult = normalized ? clonePlain(normalized) : null;
  } else if (!options.preserveAccepted) {
    state.acceptedResult = null;
  }
}

function clearFitResultState() {
  state.autoFitResult = null;
  state.displayResult = null;
  state.acceptedResult = null;
  state.manualDraftResult = null;
}

/* ==========================================================================
   Parameter control metadata
   ========================================================================== */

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

/* ==========================================================================
   Status, element helpers, and API contract bootstrap
   ========================================================================== */

function setStatus(text) {
  setTextIfPresent("statusText", text);
  setTextIfPresent("homeStatus", text);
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

function setHtmlIfPresent(id, html) {
  const element = $(id);
  if (element) element.innerHTML = html;
}

function setTextIfPresent(id, text) {
  const element = $(id);
  if (element) element.textContent = text;
}

function triggerFilePicker(inputId) {
  const input = $(inputId);
  input.value = "";
  input.click();
}

function onIfPresent(id, eventName, handler, options) {
  const element = $(id);
  if (element) element.addEventListener(eventName, handler, options);
}

function profileValuesString(values, fallback) {
  if (!Array.isArray(values) || !values.length) return fallback;
  const numeric = values.map(Number).filter((value) => Number.isFinite(value) && value > 0);
  return numeric.length ? numeric.join(", ") : fallback;
}

function defaultParamNamesFromContract() {
  const params = fitContract?.parameter_schema?.parameters || [];
  const names = params.map((item) => String(item?.name || "").trim()).filter(Boolean);
  return names.length >= 4 ? names.slice(0, 4) : ["J0", "Rs", "Rsh", "k"];
}

async function loadFitContract() {
  const response = await fetch("/api/fit-contract");
  const payload = await response.json();
  if (!payload.ok) {
    throw new Error(payload.error || payload.detail || "Could not load fit contract.");
  }
  fitContract = payload.contract || null;
  const defaults = fitContract?.defaults || {};
  internalNProfileValues = profileValuesString(defaults.n_values, internalNProfileValues);
  internalMProfileValues = profileValuesString(defaults.m_values, internalMProfileValues);
}

/* ==========================================================================
   Home page visual effects
   ========================================================================== */

function initHomeParticleBackground() {
  const canvas = $("homeParticleCanvas");
  const home = $("homePage");
  if (!canvas || !home) return;

  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return;
  const reducedQuery = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : { matches: false };
  const mouse = { x: 0, y: 0, active: false };
  let particles = [];
  let rafId = null;
  let running = false;
  let width = 1;
  let height = 1;

  function isHomeVisible() {
    return !home.classList.contains("hidden");
  }

  function particleCount() {
    const area = width * height;
    const target = Math.round(area / 15500);
    return Math.min(112, Math.max(46, target));
  }

  function createParticle() {
    const depth = 0.45 + Math.random() * 0.75;
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.18 * depth,
      vy: (Math.random() - 0.5) * 0.18 * depth,
      radius: 1.1 + Math.random() * 1.8,
      depth,
      phase: Math.random() * Math.PI * 2,
    };
  }

  function resetParticles() {
    particles = Array.from({ length: particleCount() }, createParticle);
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const nextWidth = Math.max(1, Math.floor(rect.width));
    const nextHeight = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.floor(nextWidth * dpr);
    const pixelHeight = Math.floor(nextHeight * dpr);
    const sizeChanged = canvas.width !== pixelWidth || canvas.height !== pixelHeight;

    width = nextWidth;
    height = nextHeight;
    if (sizeChanged) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      resetParticles();
    }
  }

  function updateParticle(particle) {
    particle.x += particle.vx;
    particle.y += particle.vy;

    if (mouse.active) {
      const dx = mouse.x - particle.x;
      const dy = mouse.y - particle.y;
      const distance = Math.hypot(dx, dy);
      const influence = 180;
      if (distance > 0 && distance < influence) {
        const pull = (1 - distance / influence) * 0.006 * particle.depth;
        particle.x += dx * pull;
        particle.y += dy * pull;
      }
    }

    const margin = 24;
    if (particle.x < -margin) particle.x = width + margin;
    if (particle.x > width + margin) particle.x = -margin;
    if (particle.y < -margin) particle.y = height + margin;
    if (particle.y > height + margin) particle.y = -margin;
  }

  function draw(staticFrame = false) {
    ctx.clearRect(0, 0, width, height);
    const now = performance.now() * 0.001;
    const parallaxX = mouse.active ? (mouse.x - width / 2) * 0.014 : 0;
    const parallaxY = mouse.active ? (mouse.y - height / 2) * 0.014 : 0;
    const linkDistance = Math.min(150, Math.max(105, width / 8));

    for (let i = 0; i < particles.length; i += 1) {
      const first = particles[i];
      const firstX = first.x + parallaxX * first.depth;
      const firstY = first.y + parallaxY * first.depth;
      for (let j = i + 1; j < particles.length; j += 1) {
        const second = particles[j];
        const secondX = second.x + parallaxX * second.depth;
        const secondY = second.y + parallaxY * second.depth;
        const distance = Math.hypot(firstX - secondX, firstY - secondY);
        if (distance > linkDistance) continue;
        const alpha = (1 - distance / linkDistance) * 0.18 * ((first.depth + second.depth) / 2);
        ctx.strokeStyle = `rgba(37, 99, 235, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(firstX, firstY);
        ctx.lineTo(secondX, secondY);
        ctx.stroke();
      }
    }

    for (const particle of particles) {
      if (!staticFrame) updateParticle(particle);
      const pulse = staticFrame ? 0.72 : 0.62 + Math.sin(now + particle.phase) * 0.18;
      const x = particle.x + parallaxX * particle.depth;
      const y = particle.y + parallaxY * particle.depth;
      ctx.fillStyle = `rgba(37, 99, 235, ${(0.08 + pulse * 0.12).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, particle.radius * particle.depth, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function stop() {
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    running = false;
  }

  function frame() {
    if (!isHomeVisible() || reducedQuery.matches) {
      stop();
      return;
    }
    draw(false);
    rafId = requestAnimationFrame(frame);
  }

  function start() {
    resizeCanvas();
    if (!isHomeVisible()) {
      stop();
      return;
    }
    if (reducedQuery.matches) {
      stop();
      draw(true);
      return;
    }
    if (!running) {
      running = true;
      rafId = requestAnimationFrame(frame);
    }
  }

  home.addEventListener("pointermove", (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    mouse.active = true;
  }, { passive: true });
  home.addEventListener("pointerleave", () => {
    mouse.active = false;
  });
  window.addEventListener("resize", start, { passive: true });
  if (reducedQuery.addEventListener) {
    reducedQuery.addEventListener("change", start);
  } else if (reducedQuery.addListener) {
    reducedQuery.addListener(start);
  }
  new MutationObserver(start).observe(home, { attributes: true, attributeFilter: ["class"] });

  start();
}

function initHomeFitPreview() {
  const canvas = $("homeFitCanvas");
  const home = $("homePage");
  if (!canvas || !home) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const reducedQuery = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : { matches: false };
  let rafId = null;
  let running = false;
  let width = 1;
  let height = 1;

  function isHomeVisible() {
    return !home.classList.contains("hidden");
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, Math.floor(rect.width));
    height = Math.max(1, Math.floor(rect.height));
    const pixelWidth = Math.floor(width * dpr);
    const pixelHeight = Math.floor(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function ease(value) {
    return 1 - (1 - value) ** 3;
  }

  function measuredLog(v, i) {
    return -8.6 + 5.35 / (1 + Math.exp(-4.7 * (v - 0.06))) + 0.08 * Math.sin(i * 0.67);
  }

  function fittedLog(v, i, progress) {
    const target = -8.48 + 5.16 / (1 + Math.exp(-4.45 * (v - 0.08)));
    const earlyOffset = 0.42 * Math.sin(i * 0.19 + 0.8) - 0.26;
    return target + earlyOffset * (1 - progress);
  }

  function drawGrid(box) {
    ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i += 1) {
      const x = box.left + (i / 5) * box.width;
      ctx.beginPath();
      ctx.moveTo(x, box.top);
      ctx.lineTo(x, box.top + box.height);
      ctx.stroke();
    }
    for (let i = 0; i <= 4; i += 1) {
      const y = box.top + (i / 4) * box.height;
      ctx.beginPath();
      ctx.moveTo(box.left, y);
      ctx.lineTo(box.left + box.width, y);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(71, 85, 105, 0.48)";
    ctx.strokeRect(box.left, box.top, box.width, box.height);
  }

  function drawPath(points, color, lineWidth, dash = []) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash(dash);
    ctx.beginPath();
    points.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.stroke();
    ctx.restore();
  }

  function draw(staticFrame = false) {
    resizeCanvas();
    ctx.clearRect(0, 0, width, height);
    const box = {
      left: 48,
      top: 24,
      width: Math.max(60, width - 78),
      height: Math.max(60, height - 58),
    };
    const time = performance.now() * 0.001;
    const loop = staticFrame ? 1 : (time % 5.2) / 5.2;
    const progress = loop < 0.78 ? ease(loop / 0.78) : 1 - 0.08 * ease((loop - 0.78) / 0.22);
    const minLog = -8.8;
    const maxLog = -3.0;

    const toPoint = (v, yLog) => ({
      x: box.left + ((v + 1) / 2) * box.width,
      y: box.top + (1 - ((yLog - minLog) / (maxLog - minLog))) * box.height,
    });

    const measured = [];
    const fitted = [];
    for (let i = 0; i < 82; i += 1) {
      const t = i / 81;
      const v = -1 + t * 2;
      measured.push(toPoint(v, measuredLog(v, i)));
      fitted.push(toPoint(v, fittedLog(v, i, progress)));
    }

    drawGrid(box);
    ctx.fillStyle = "#64748b";
    ctx.font = "11px Segoe UI, Arial";
    ctx.textAlign = "center";
    ctx.fillText("Voltage", box.left + box.width / 2, height - 10);
    ctx.save();
    ctx.translate(15, box.top + box.height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("log |J|", 0, 0);
    ctx.restore();

    drawPath(measured, "rgba(8, 145, 178, 0.42)", 2.2, [5, 5]);
    drawPath(fitted, "#f05252", 2.8);

    ctx.fillStyle = "#0891b2";
    for (let i = 4; i < measured.length; i += 7) {
      ctx.beginPath();
      ctx.arc(measured[i].x, measured[i].y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    const head = fitted[Math.min(fitted.length - 1, Math.floor(progress * (fitted.length - 1)))];
    ctx.fillStyle = "rgba(240, 82, 82, 0.16)";
    ctx.beginPath();
    ctx.arc(head.x, head.y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f05252";
    ctx.beginPath();
    ctx.arc(head.x, head.y, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  function stop() {
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    running = false;
  }

  function frame() {
    if (!isHomeVisible() || reducedQuery.matches) {
      stop();
      return;
    }
    draw(false);
    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (!isHomeVisible()) {
      stop();
      return;
    }
    if (reducedQuery.matches) {
      stop();
      draw(true);
      return;
    }
    if (!running) {
      running = true;
      rafId = requestAnimationFrame(frame);
    }
  }

  window.addEventListener("resize", () => {
    resizeCanvas();
    draw(reducedQuery.matches);
  }, { passive: true });
  if (reducedQuery.addEventListener) {
    reducedQuery.addEventListener("change", start);
  } else if (reducedQuery.addListener) {
    reducedQuery.addListener(start);
  }
  new MutationObserver(start).observe(home, { attributes: true, attributeFilter: ["class"] });
  start();
}

/* ==========================================================================
   Formatting, navigation, and input parsing
   ========================================================================== */

function formatSci(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "--";
  return Number(value).toExponential(3);
}

function formatPct(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "--";
  return `${Number(value).toFixed(2)}%`;
}

function formatFixed(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "--";
  return Number(value).toFixed(digits);
}

function formatExponentPair(row) {
  if (!row) return "--";
  const ideality = row.diagnostics?.fixed_ideality || row.fit?.diagnostics?.fixed_ideality;
  if (ideality?.recombination != null && ideality?.diffusion != null) {
    return `nr ${Number(ideality.recombination).toFixed(2)} / nd ${Number(ideality.diffusion).toFixed(2)}`;
  }
  const n = Number(row.n ?? row.fit?.n ?? row.diagnostics?.m_profile?.display_n ?? 1.4);
  const m = Number(row.m ?? row.fit?.m ?? row.diagnostics?.m_profile?.display_m ?? 2.4);
  return `n ${n.toFixed(2)} / m ${m.toFixed(2)}`;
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
    setHidden("txtImportPage", true);
    setHidden("modelPage", true);
    setHidden("resultPage", true);
    setHidden("manualPage", true);
    setHidden("savePage", true);
    setHidden("appShell", true);
  }
}

function showHomePage() {
  setHidden("homePage", false);
  setHidden("txtImportPage", true);
  setHidden("modelPage", true);
  setHidden("resultPage", true);
  setHidden("manualPage", true);
  setHidden("savePage", true);
  setHidden("appShell", true);
  setHidden("dataPickerOverlay", true);
  setStatus("Load JV/I-V data to begin.");
}

function showTxtImportPage() {
  setHidden("homePage", true);
  setHidden("txtImportPage", false);
  setHidden("modelPage", true);
  setHidden("resultPage", true);
  setHidden("manualPage", true);
  setHidden("savePage", true);
  setHidden("appShell", true);
  setHidden("dataPickerOverlay", true);
  setStatus("Review parsed txt blocks.");
  requestAnimationFrame(drawTxtPreview);
}

function modelSummaryText() {
  const selection = selectionFromCurrentFields();
  if (!selection) return "No data range selected.";
  if (usesExcelVoltage()) {
    const voltage = rangeFromFields("voltageColumn", "voltageStartRow", "voltageEndRow", "Voltage");
    const voltageText = voltage?.range || "voltage column not set";
    return `${indexToExcelColumn(selection.colIndex)}${selection.startRow}:${indexToExcelColumn(selection.colIndex)}${selection.endRow} | voltage ${voltageText}`;
  }
  const voltageStart = $("voltageStart").value || "--";
  const voltageStep = $("voltageStep").value || "--";
  return `${indexToExcelColumn(selection.colIndex)}${selection.startRow}:${indexToExcelColumn(selection.colIndex)}${selection.endRow} | voltage start ${voltageStart}, step ${voltageStep}`;
}

function syncModelControlsFromFitControls() {
  $("modelFitMode").value = $("fitMode").value;
  $("modelScanMToggle").checked = false;
  $("modelCompareModelsToggle").checked = $("compareModelsToggle").checked;
  $("modelPostFitDiagnosticsToggle").checked = $("postFitDiagnosticsToggle").checked;
}

function syncFitControlsFromModelControls() {
  $("fitMode").value = $("modelFitMode").value;
  $("scanMToggle").checked = false;
  $("compareModelsToggle").checked = $("modelCompareModelsToggle").checked;
  $("postFitDiagnosticsToggle").checked = $("modelPostFitDiagnosticsToggle").checked;
  refreshFitModeUi();
}

function showModelPage() {
  syncModelControlsFromFitControls();
  $("modelDataSummary").textContent = modelSummaryText();
  setHidden("homePage", true);
  setHidden("txtImportPage", true);
  setHidden("modelPage", false);
  setHidden("resultPage", true);
  setHidden("manualPage", true);
  setHidden("savePage", true);
  setHidden("appShell", true);
  setHidden("dataPickerOverlay", true);
  setStatus("Choose a fitting strategy.");
}

function showResultPage() {
  const result = currentDisplayResult();
  setHidden("homePage", true);
  setHidden("txtImportPage", true);
  setHidden("modelPage", true);
  setHidden("resultPage", false);
  setHidden("manualPage", true);
  setHidden("savePage", true);
  setHidden("dataPickerOverlay", true);
  setHidden("appShell", true);
  setHidden("fitDecisionPanel", !(result && result.fit));
  if (result) requestAnimationFrame(() => renderReviewResult(result));
}

function showManualPage() {
  cancelPendingLiveEvaluation();
  cancelPendingManualEvaluation();
  const source = currentDisplayResult();
  state.manualDraftResult = source ? clonePlain(source) : null;
  syncManualInputsFromResult(state.manualDraftResult);
  syncHiddenManualInputs();
  renderManualHistory();
  $("manualLiveStatus").textContent = summarizeManualFit(state.manualDraftResult);
  setHidden("homePage", true);
  setHidden("txtImportPage", true);
  setHidden("modelPage", true);
  setHidden("resultPage", true);
  setHidden("manualPage", false);
  setHidden("savePage", true);
  setHidden("dataPickerOverlay", true);
  setHidden("appShell", true);
  if (state.manualDraftResult?.fit?.series) {
    requestAnimationFrame(() => renderManualDraftResult(state.manualDraftResult));
  }
}

function acceptManualDraft() {
  cancelPendingManualEvaluation();
  if (state.manualDraftResult?.fit) {
    setDisplayResult(clonePlain(state.manualDraftResult), { accepted: true });
    renderResult(currentDisplayResult(), { syncEditor: false });
  }
  showSavePage();
}

function showSavePage() {
  if (!state.acceptedResult && currentDisplayResult()?.fit) {
    state.acceptedResult = clonePlain(currentDisplayResult());
  }
  updateSaveSystemQuality();
  setHidden("savePage", false);
  setTextIfPresent("savePageStatus", "Ready to save a training record or export a restorable fitpack.");
  syncDeviceStackLabels();
}

function closeSavePage() {
  setHidden("savePage", true);
}

function refreshFitModeUi() {
  $("scanMToggle").checked = false;
  $("modelScanMToggle").checked = false;
  setHidden("mValuesField", true);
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
  const html = !state.assistantMessages.length
    ? `
      <div class="assistant-message assistant-bot">
        <strong>Local chat</strong>
        <span>You can ask about limiting voltage regions, weak parameters, or model candidates.</span>
      </div>
    `
    : state.assistantMessages.map((item) => `
    <div class="assistant-message ${item.role === "user" ? "assistant-user" : "assistant-bot"}">
      <strong>${item.role === "user" ? "You" : "Assistant"}</strong>
      <span>${escapeHtml(item.text || "")}</span>
    </div>
  `).join("");
  setHtmlIfPresent("assistantMessages", html);
  setHtmlIfPresent("reviewAssistantMessages", html);
}

function resetAssistantConversation() {
  state.assistantMessages = [];
  renderAssistantMessages();
}

function buildMValuesString() {
  const start = parseFiniteText("mScanStart", "exponent diagnostic start");
  const end = parseFiniteText("mScanEnd", "exponent diagnostic end");
  const step = parseFiniteText("mScanStep", "exponent diagnostic step");
  if (step <= 0) {
    throw new Error("Exponent diagnostic step must be positive.");
  }
  if (end < start) {
    throw new Error("Exponent diagnostic end must be greater than or equal to start.");
  }

  const values = [];
  for (let value = start; value <= end + step * 1e-6; value += step) {
    values.push(Number(value.toFixed(6)));
    if (values.length > 200) {
      throw new Error("Exponent diagnostic produced too many candidates. Increase the step size.");
    }
  }
  if (!values.length) {
    throw new Error("Exponent diagnostic range produced no candidate values.");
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

function rangeDetailsFromA1(range) {
  const match = /^([A-Za-z]+)(\d+):([A-Za-z]+)(\d+)$/.exec(String(range || "").trim());
  if (!match || match[1].toUpperCase() !== match[3].toUpperCase()) return null;
  const startRow = Number(match[2]);
  const endRow = Number(match[4]);
  if (!Number.isInteger(startRow) || !Number.isInteger(endRow) || startRow <= 0 || endRow < startRow) return null;
  return {
    column: match[1].toUpperCase(),
    colIndex: excelColumnToIndex(match[1]),
    startRow,
    endRow,
    count: endRow - startRow + 1,
    range: `${match[1].toUpperCase()}${startRow}:${match[1].toUpperCase()}${endRow}`,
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

/* ==========================================================================
   Parameter payload and manual capability helpers
   ========================================================================== */

function parsePositiveInput(id, label) {
  const value = Number($(id).value);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a positive numeric value.`);
  }
  return value;
}

function paramValuesFromInputs(ids) {
  return {
    j0: parsePositiveInput(ids.j0, "J0"),
    rs: parsePositiveInput(ids.rs, "Rs"),
    rsh: parsePositiveInput(ids.rsh, "Rsh"),
    k: parsePositiveInput(ids.k, "k"),
    m: parsePositiveInput(ids.m, "m"),
  };
}

function manualParamValues(source = "edit") {
  if (source === "manual") {
    return paramValuesFromInputs({
      j0: "manualJ0",
      rs: "manualRs",
      rsh: "manualRsh",
      k: "manualK",
      m: "manualM",
    });
  }
  return paramValuesFromInputs({
    j0: "editJ0",
    rs: "editRs",
    rsh: "editRsh",
    k: "editK",
    m: "editM",
  });
}

function paramsObjectToArray(params) {
  return [params.j0, params.rs, params.rsh, params.k];
}

function manualMValue() {
  const raw = $("editM").value.trim();
  if (!raw) return "";
  return String(parsePositiveInput("editM", "m"));
}

function appendManualParams(form, source = "edit") {
  const params = manualParamValues(source);
  form.append("param_j0", String(params.j0));
  form.append("param_rs", String(params.rs));
  form.append("param_rsh", String(params.rsh));
  form.append("param_k", String(params.k));
}

function formatParamInput(value) {
  return Number(value).toExponential(6);
}

function paramNamesFromDiagnostics(diagnostics = {}) {
  const names = Array.isArray(diagnostics.param_names) ? diagnostics.param_names : [];
  return names.length >= 4
    ? names.slice(0, 4).map((item) => String(item || "").trim() || "--")
    : defaultParamNamesFromContract();
}

function fitUsesStandardParams(diagnostics = {}) {
  const names = paramNamesFromDiagnostics(diagnostics).map((item) => item.toLowerCase());
  return ["j0", "rs", "rsh", "k"].every((name, index) => names[index] === name);
}

function currentManualSourceResult() {
  return !$("manualPage")?.classList.contains("hidden") && state.manualDraftResult
    ? state.manualDraftResult
    : currentDisplayResult();
}

function currentManualNValue() {
  const source = currentManualSourceResult();
  const n = Number(source?.fit?.n);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function currentFitSupportsBaseManualEvaluation() {
  const source = currentManualSourceResult();
  const capability = source?.manual_capability;
  return Boolean(capability && capability.can_evaluate === true);
}

function currentManualCapabilityMessage() {
  const source = currentManualSourceResult();
  const capability = source?.manual_capability;
  if (capability && capability.reason) return String(capability.reason);
  if (!capability) {
    return "Manual live evaluation is disabled because this result payload does not declare manual_capability.can_evaluate.";
  }
  return "Manual live evaluation is disabled for this displayed model because it cannot be reproduced by the base J0/Rs/Rsh/k evaluator.";
}

function syncParamLabels(names) {
  const labels = names.length >= 4 ? names : ["J0", "Rs", "Rsh", "k"];
  setTextIfPresent("editLabelJ0", labels[0]);
  setTextIfPresent("editLabelRs", labels[1]);
  setTextIfPresent("editLabelRsh", labels[2]);
  setTextIfPresent("editLabelK", labels[3]);
  setTextIfPresent("manualLabelJ0", labels[0]);
  setTextIfPresent("manualLabelRs", labels[1]);
  setTextIfPresent("manualLabelRsh", labels[2]);
  setTextIfPresent("manualLabelK", labels[3]);
}

function updateManualParamAvailability(diagnostics = {}) {
  const standard = fitUsesStandardParams(diagnostics);
  const baseManual = standard && currentFitSupportsBaseManualEvaluation();
  const message = standard
    ? "Wheel up increases the active parameter. Wheel down decreases it."
    : "Manual refit is disabled for this promoted model because its parameters are not J0/Rs/Rsh/k.";
  const blockedMessage = baseManual ? message : currentManualCapabilityMessage();
  setTextIfPresent("manualLiveStatus", baseManual ? $("manualLiveStatus")?.textContent || "" : blockedMessage);
  ["editJ0", "editRs", "editRsh", "editK", "editM", "manualJ0", "manualRs", "manualRsh", "manualK", "manualM"].forEach((id) => {
    setDisabledIfPresent(id, !baseManual);
  });
  setDisabledIfPresent("liveAdjustToggle", !baseManual);
  setDisabledIfPresent("optimizeFromParamsBtn", !baseManual);
  setDisabledIfPresent("useFitParamsBtn", !baseManual);
  setDisabledIfPresent("reviewManualFitBtn", !baseManual);
  setDisabledIfPresent("manualFitBtn", !baseManual);
  ["optimizeFromParamsBtn", "useFitParamsBtn", "reviewManualFitBtn", "manualFitBtn"].forEach((id) => {
    const element = $(id);
    if (element) element.title = baseManual ? "" : blockedMessage;
  });
}

function syncParamInputs(params, m, diagnostics = {}) {
  const names = paramNamesFromDiagnostics(diagnostics);
  syncParamLabels(names);
  $("editJ0").value = Number(params[0]).toExponential(6);
  $("editRs").value = Number(params[1]).toExponential(6);
  $("editRsh").value = Number(params[2]).toExponential(6);
  $("editK").value = Number(params[3]).toExponential(6);
  $("editM").value = Number(m).toFixed(6).replace(/\.?0+$/, "");
  updateManualParamAvailability(diagnostics);
}

/* ==========================================================================
   Backend request builders
   ========================================================================== */

function buildForm(options = {}) {
  const selection = dataSelectionFromFields();
  const fitMode = currentFitMode();
  const autoMode = fitMode === "auto";
  const scanM = autoMode;
  const useStrategySweep = autoMode;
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
  fd.append("scan_n", scanM ? "true" : "false");
  fd.append("use_best_m_after_scan", "true");
  fd.append("compare_models", $("compareModelsToggle").checked ? "true" : "false");
  fd.append("post_fit_models", $("postFitDiagnosticsToggle").checked ? "true" : "false");
  fd.append("m_values", scanM ? internalMProfileValues : "");
  fd.append("n_values", scanM ? internalNProfileValues : "");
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

/* ==========================================================================
   Fit series, snapshots, and training record payloads
   ========================================================================== */

function cloneNumericArray(values) {
  return (values || []).map((value) => Number(value));
}

function hasCompleteSeries(series, key) {
  const values = series?.[key] || [];
  const voltage = series?.voltage || [];
  return values.length > 0 && values.length === voltage.length;
}

function componentColumnsForSeries(series = {}) {
  const columns = componentColumns.slice();
  if (hasCompleteSeries(series, "recombination") && hasCompleteSeries(series, "diffusion")) {
    const diodeIndex = columns.findIndex((column) => column.key === "diode");
    columns.splice(Math.max(0, diodeIndex + 1), 0, ...m4ComponentColumns);
  }
  return columns;
}

function fitLegendItems(series = {}) {
  const base = [
    { key: "measured", label: "Measured" },
    { key: "fitted", label: "Fitted" },
  ];
  if (hasCompleteSeries(series, "recombination") && hasCompleteSeries(series, "diffusion")) {
    return [
      ...base,
      { key: "recombination", label: "Recombination" },
      { key: "diffusion", label: "Diffusion" },
      { key: "ohmic", label: "Ohmic" },
    ];
  }
  return [
    ...base,
    { key: "diode", label: "Diode" },
    { key: "ohmic", label: "Ohmic" },
    { key: "nonohmic", label: "Non-ohmic" },
  ];
}

function renderFitLegend(series = {}, legendId = "fitLegend") {
  const legend = $(legendId);
  if (!legend) return;
  legend.innerHTML = fitLegendItems(series)
    .map((item) => `<span><i class="swatch ${item.key}"></i>${escapeHtml(item.label)}</span>`)
    .join("");
}

function renderFitLegends(series = {}) {
  renderFitLegend(series, "fitLegend");
  renderFitLegend(series, "reviewFitLegend");
}

function componentSeriesPayload(result = currentAcceptedResult()) {
  const normalized = normalizeResultSeries(result);
  const series = normalized?.fit?.series || normalized?.series || {};
  const data = {};
  const columns = componentColumnsForSeries(series);
  columns.forEach((column) => {
    data[column.key] = cloneNumericArray(series[column.key]);
  });

  const requiredLengths = requiredComponentKeys.map((key) => data[key].length);
  if (requiredLengths.some((length) => length <= 0)) {
    throw new Error("Current fit has no complete current-component series. Run or evaluate the fit again before saving.");
  }

  const pointCount = requiredLengths[0];
  if (!requiredLengths.every((length) => length === pointCount)) {
    throw new Error("Current fit component arrays have inconsistent lengths. Run or evaluate the fit again before saving.");
  }

  Object.keys(data).forEach((key) => {
    data[key] = data[key].length === pointCount ? data[key].slice() : data[key].slice(0, pointCount);
  });

  return {
    point_count: pointCount,
    columns: columns.map((column) => ({ ...column })),
    data,
  };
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
  const scanM = fitMode === "auto";
  return {
    fit_strategy: fitMode,
    sweep_strategies: fitMode === "auto",
    scan_m: scanM,
    scan_n: scanM,
    use_best_m_after_scan: true,
    compare_models: $("compareModelsToggle").checked,
    post_fit_models: $("postFitDiagnosticsToggle").checked,
    m_values: scanM ? internalMProfileValues : "",
    n_values: scanM ? internalNProfileValues : "",
    region_weights: {
      reverse: Number($("reverseWeight").value),
      near_zero: Number($("nearZeroWeight").value),
      forward: Number($("forwardWeight").value),
      high_forward: Number($("highForwardWeight").value),
    },
  };
}

function deviceStackPayload() {
  return state.deviceLayers.map((layer, index) => ({
    index,
    role: layer.role || "modifier",
    name: String(layer.name || "").trim(),
    thickness_nm: String(layer.thickness_nm || "").trim(),
    absorption_peak_nm: String(layer.absorption_peak_nm || "").trim(),
  })).filter((layer) => layer.name);
}

function deviceStackText(layers = deviceStackPayload()) {
  return layers.map((layer) => layer.name).join(" / ");
}

function agingDaysValue() {
  const value = Number($("saveAgingDays")?.value || 0);
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

function currentSampleContextPayload() {
  const stack = deviceStackPayload();
  const agingDays = agingDaysValue();
  return {
    sample_id: $("sampleId").value.trim(),
    batch: $("sampleBatch").value.trim(),
    role: "unknown",
    structure: deviceStackText(stack),
    process: agingDays ? `aging ${agingDays} day(s)` : "",
    expected_outcome: agingDays ? "aging_test" : "",
    comparison_group: $("comparisonGroup").value.trim(),
    device_stack: stack,
    aging_days: agingDays,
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

function fitSnapshot(result) {
  const fit = result?.fit || {};
  const params = fit.params || [];
  return {
    params: {
      J0: Number(params[0]),
      Rs: Number(params[1]),
      Rsh: Number(params[2]),
      k: Number(params[3]),
      m: Number(fit.m),
    },
    stats: {
      mean: Number(fit.stats?.mean),
      max: Number(fit.stats?.max),
      median: Number(fit.stats?.median),
    },
    diagnostics: {
      worst_region: fit.diagnostics?.region_stats?.worst_region || null,
      boundary_hit_count: (fit.diagnostics?.boundary_hits || []).length,
      warning_count: (fit.diagnostics?.warnings || []).length,
    },
  };
}

function logDelta(finalValue, initialValue) {
  if (!Number.isFinite(finalValue) || !Number.isFinite(initialValue) || finalValue <= 0 || initialValue <= 0) return null;
  return Math.log10(finalValue / initialValue);
}

function fitDeltaPayload() {
  const initial = fitSnapshot(state.autoFitResult || currentDisplayResult());
  const final = fitSnapshot(currentAcceptedResult());
  const paramNames = ["J0", "Rs", "Rsh", "k"];
  const parameterChanges = paramNames.map((name) => {
    const before = initial.params[name];
    const after = final.params[name];
    const delta = logDelta(after, before);
    return {
      parameter: name,
      initial: before,
      final: after,
      log10_ratio: delta,
      direction: delta === null ? "unknown" : delta > 0 ? "increased" : delta < 0 ? "decreased" : "unchanged",
    };
  });
  parameterChanges.push({
    parameter: "m",
    initial: initial.params.m,
    final: final.params.m,
    delta: Number.isFinite(final.params.m) && Number.isFinite(initial.params.m) ? final.params.m - initial.params.m : null,
    direction:
      Number.isFinite(final.params.m) && Number.isFinite(initial.params.m)
        ? final.params.m > initial.params.m ? "increased" : final.params.m < initial.params.m ? "decreased" : "unchanged"
        : "unknown",
  });
  const ranked = parameterChanges
    .map((item) => ({
      ...item,
      magnitude: Math.abs(item.log10_ratio ?? item.delta ?? 0),
    }))
    .sort((a, b) => b.magnitude - a.magnitude);
  return {
    initial,
    final,
    parameter_changes: parameterChanges,
    dominant_changes: ranked.slice(0, 3).map(({ magnitude, ...item }) => item),
    stats_delta: {
      mean: Number.isFinite(final.stats.mean) && Number.isFinite(initial.stats.mean) ? final.stats.mean - initial.stats.mean : null,
      max: Number.isFinite(final.stats.max) && Number.isFinite(initial.stats.max) ? final.stats.max - initial.stats.max : null,
    },
    manual_checkpoint_count: state.manualHistory.length,
  };
}

function trainingSummaryPayload() {
  const delta = fitDeltaPayload();
  return {
    device_stack: deviceStackPayload(),
    aging_days: agingDaysValue(),
    manual_adjusted: state.manualHistory.length > 0,
    manual_checkpoint_count: state.manualHistory.length,
    dominant_parameter_changes: delta.dominant_changes,
    final_worst_region: delta.final.diagnostics.worst_region,
    final_quality: $("labelQuality").value,
    recommended_training_use: $("labelQuality").value === "reject" ? "exclude_or_negative_example" : "candidate_training_example",
  };
}

function buildRecordPayload() {
  const result = currentAcceptedResult();
  if (!result || !result.fit) {
    throw new Error("Run or evaluate a fit before saving a record.");
  }
  return {
    created_at: new Date().toISOString(),
    data_selection: currentDataSelectionPayload(),
    sample_context: currentSampleContextPayload(),
    analysis_settings: currentAnalysisSettingsPayload(),
    manual_parameters: manualParamValues(),
    manual_history: manualHistoryPayload(),
    fit_delta: fitDeltaPayload(),
    training_summary: trainingSummaryPayload(),
    component_series: componentSeriesPayload(),
    labels: currentLabelPayload(),
    result,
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
  const result = currentDisplayResult();
  if (!result || !result.fit) {
    throw new Error("Run or evaluate a fit before requesting recommendations.");
  }
  return {
    data_selection: currentDataSelectionPayload(),
    sample_context: currentSampleContextPayload(),
    analysis_settings: currentAnalysisSettingsPayload(),
    manual_parameters: manualParamValues(),
    labels: currentLabelPayload(),
    result,
  };
}

function buildAssistantPayload(question) {
  const result = currentDisplayResult();
  if (!result || !result.fit) {
    throw new Error("Run a fit before asking the local assistant.");
  }
  return {
    question,
    result,
    history: state.assistantMessages.slice(-8),
  };
}

async function sendAssistantQuestion(questionInputId = "assistantQuestion", sendButtonId = "assistantSendBtn") {
  const input = $(questionInputId);
  const question = String(input.value || "").trim();
  if (!question) return;
  const button = $(sendButtonId);
  if (button) button.disabled = true;
  state.assistantMessages.push({ role: "user", text: question });
  input.value = "";
  renderAssistantMessages();
  try {
    const payload = await postJson("/api/assistant/chat", buildAssistantPayload(question));
    state.assistantMessages.push({ role: "assistant", text: payload.answer || payload.message || "No answer." });
    renderAssistantMessages();
  } finally {
    if (button) button.disabled = false;
  }
}

/* ==========================================================================
   Records, exports, and fitpack persistence
   ========================================================================== */

async function saveCurrentRecord() {
  validateRecordPayloadInputs();
  const payload = buildRecordPayload();
  setDisabledIfPresent("saveRecordBtn", true);
  setDisabledIfPresent("saveAcceptedRecordBtn", true);
  setStatus("Saving labeled fitting record...");
  try {
    const response = await postJson("/api/records", payload);
    $("recordStatus").textContent = response.record_path;
    $("savePageStatus").textContent = `Saved: ${response.record_path}`;
    toggleRecordForm(false);
    await refreshRecords();
    setStatus("Fitting record saved.");
  } finally {
    setDisabledIfPresent("saveRecordBtn", false);
    setDisabledIfPresent("saveAcceptedRecordBtn", false);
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
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(disposition || "");
  if (utf8Match) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return utf8Match[1];
    }
  }
  const match = /filename="?([^";]+)"?/i.exec(disposition || "");
  return match ? match[1] : fallback;
}

function safeDownloadStem(value, fallback) {
  return (String(value || fallback).replace(/[^A-Za-z0-9_.-]+/g, "_").replace(/^_+|_+$/g, "") || fallback);
}

function closeExportMenus() {
  document.querySelectorAll(".export-menu[open]").forEach((menu) => {
    menu.removeAttribute("open");
  });
}

function csvCell(value) {
  if (value === null || value === undefined || (typeof value === "number" && Number.isNaN(value))) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function componentSeriesCsv(componentSeries) {
  const columns = componentSeries.columns || componentColumns;
  const data = componentSeries.data || {};
  const lines = [columns.map((column) => csvCell(column.label)).join(",")];
  for (let index = 0; index < componentSeries.point_count; index += 1) {
    lines.push(columns.map((column) => csvCell(data[column.key]?.[index])).join(","));
  }
  return lines.join("\r\n");
}

function exportComponentsCsv() {
  const componentSeries = componentSeriesPayload();
  const blob = new Blob([componentSeriesCsv(componentSeries)], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  const sample = $("saveSampleId")?.value.trim() || currentSampleContextPayload().sample_id || "fit-components";
  link.href = URL.createObjectURL(blob);
  link.download = `${safeDownloadStem(sample, "fit-components")}_components.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
  setStatus("Component CSV export started.");
}

async function postJsonBlob(url, payload, fallbackName) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    let message = "Download failed.";
    try {
      const body = await response.json();
      message = body.detail || body.error || message;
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

async function exportComponentsXlsx() {
  const componentSeries = componentSeriesPayload();
  const sampleContext = currentSampleContextPayload();
  const sample = $("saveSampleId")?.value.trim() || sampleContext.sample_id || "fit-components";
  await postJsonBlob(
    "/api/export/components-xlsx",
    {
      component_series: componentSeries,
      sample_context: sampleContext,
      sample_name: sample,
    },
    `${safeDownloadStem(sample, "fit-components")}_components.xlsx`,
  );
  setStatus("Component XLSX export started.");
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
  const result = currentAcceptedResult();
  if (!result || !result.fit) {
    throw new Error("Run a fit before exporting a fitpack.");
  }
  let dataSelection = {};
  let analysisSettings = {};
  try {
    dataSelection = currentDataSelectionPayload();
    analysisSettings = currentAnalysisSettingsPayload();
  } catch {
    dataSelection = result.dataset || {};
  }
  return {
    type: "jv-fitpack",
    schema_version: 1,
    exported_at: new Date().toISOString(),
    data_selection: dataSelection,
    analysis_settings: analysisSettings,
    manual_history: manualHistoryPayload(),
    manual_checkpoints: clonePlain(state.manualHistory),
    auto_fit_baseline: clonePlain(state.autoFitResult || result),
    record_context: {
      sample_context: currentSampleContextPayload(),
      labels: currentLabelPayload(),
      fit_delta: fitDeltaPayload(),
      training_summary: trainingSummaryPayload(),
    },
    result,
  };
}

function exportFitpack() {
  const payload = buildFitpackPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  const sample = currentSampleContextPayload().sample_id || "fit-session";
  link.href = URL.createObjectURL(blob);
  link.download = `${safeDownloadStem(sample, "fit-session")}.fitpack.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
  setStatus("Fitpack export started.");
}

function exportComponentsCsvFromMenu() {
  closeExportMenus();
  try {
    exportComponentsCsv();
  } catch (error) {
    showError(error);
  }
}

function exportComponentsXlsxFromMenu() {
  closeExportMenus();
  exportComponentsXlsx().catch(showError);
}

function exportFitpackFromMenu() {
  closeExportMenus();
  try {
    exportFitpack();
  } catch (error) {
    showError(error);
  }
}

function exportDataPackageFromMenu() {
  closeExportMenus();
  exportDataPackage().catch(showError);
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

function restoreManualHistoryFromFitpack(payload) {
  const checkpoints = Array.isArray(payload.manual_checkpoints) ? payload.manual_checkpoints : [];
  if (!checkpoints.length && Array.isArray(payload.manual_history)) {
    state.manualHistory = payload.manual_history
      .filter((item) => item && item.params)
      .map((item, index) => ({
        ...item,
        id: `record_${Date.now()}_${index}`,
        created_at: item.created_at || "Imported",
        result: null,
      }))
      .slice(0, 24);
    state.manualHistoryActiveId = null;
    return;
  }
  state.manualHistory = checkpoints
    .filter((item) => item && item.params && item.result?.fit)
    .map((item, index) => ({
      ...item,
      id: item.id || `fitpack_${Date.now()}_${index}`,
      created_at: item.created_at || "Imported",
    }))
    .slice(0, 24);
  state.manualHistoryActiveId = state.manualHistory[0]?.id || null;
}

async function importFitpackFile(file) {
  if (!file) return;
  setStatus("Opening saved fit file...");
  const text = await file.text();
  const payload = JSON.parse(text);
  const isFitpack = payload.type === "jv-fitpack";
  if (!isFitpack) {
    throw new Error("Only .fitpack.json files can be reopened here. Training record JSON is for dataset collection and is not a restorable session file.");
  }
  if (!payload.result || !payload.result.fit) {
    throw new Error("This fitpack does not contain a saved fit result.");
  }
  normalizeResultSeries(payload.result);
  normalizeResultSeries(payload.auto_fit_baseline);
  setDisplayResult(payload.result);
  state.autoFitResult = clonePlain(payload.auto_fit_baseline || payload.result);
  state.acceptedResult = clonePlain(payload.result);
  state.manualDraftResult = null;
  state.fixedMeasured = null;
  state.plotScale = null;
  state.txtImport = null;
  state.txtSelectedBlockIds = new Set();
  state.assistantMessages = [];
  restoreSelectionFromFitpack(payload.data_selection || payload.result.dataset);
  restoreManualHistoryFromFitpack(payload);
  renderAssistantMessages();
  renderResult(currentDisplayResult());
  showResultPage();
  setStatus("Fitpack loaded.");
}

/* ==========================================================================
   TXT import workflow
   ========================================================================== */

async function importTxtFile(file) {
  if (!file) return;
  const fd = new FormData();
  fd.append("file", file);
  setStatus("Parsing txt file...");
  setLoading(true, "Parsing TXT...", "Detecting blocks, columns, and parser diagnostics.");
  try {
    const payload = await postForm("/api/txt-import/parse", fd);
    state.txtImport = {
      uploadId: payload.upload_id,
      fileName: file.name,
      txt: payload.txt,
    };
    state.txtSelectedBlockIds = new Set();
    const firstOk = (payload.txt.blocks || []).find((block) => block.status === "ok");
    if (firstOk) state.txtSelectedBlockIds.add(firstOk.id);
    state.uploadId = null;
    clearFitResultState();
    state.fixedMeasured = null;
    state.plotScale = null;
    state.dataGrid = null;
    state.gridSelection = null;
    state.txtFitRangeBlockId = null;
    state.txtFitRangeTouched = false;
    renderTxtImport();
    showTxtImportPage();
    setStatus(`TXT parsed: ${payload.txt.ok_blocks || 0} usable block(s).`);
  } finally {
    setLoading(false);
  }
}

function txtBlocks() {
  return state.txtImport?.txt?.blocks || [];
}

function selectedTxtBlocks(options = {}) {
  const requireOk = options.requireOk !== false;
  return txtBlocks().filter((block) => state.txtSelectedBlockIds.has(block.id) && (!requireOk || block.status === "ok"));
}

function txtBlockVoltageBounds(block) {
  const values = (block?.series?.voltage || []).map(Number).filter(Number.isFinite);
  if (!values.length) return null;
  return { min: Math.min(...values), max: Math.max(...values) };
}

function formatTxtRangeInputValue(value) {
  if (!Number.isFinite(Number(value))) return "";
  return String(Number(Number(value).toPrecision(9)));
}

function setTxtFitRangeInputs(block) {
  const bounds = txtBlockVoltageBounds(block);
  const minInput = $("txtFitVoltageMin");
  const maxInput = $("txtFitVoltageMax");
  if (!minInput || !maxInput) return;
  minInput.value = bounds ? formatTxtRangeInputValue(bounds.min) : "";
  maxInput.value = bounds ? formatTxtRangeInputValue(bounds.max) : "";
}

function syncTxtFitRangeToSelection(options = {}) {
  const blocks = selectedTxtBlocks();
  const minInput = $("txtFitVoltageMin");
  const maxInput = $("txtFitVoltageMax");
  const fullButton = $("txtFitFullRangeBtn");
  if (!minInput || !maxInput) return;

  const disabled = blocks.length !== 1;
  minInput.disabled = disabled;
  maxInput.disabled = disabled;
  if (fullButton) fullButton.disabled = disabled;
  if (disabled) {
    minInput.value = "";
    maxInput.value = "";
    state.txtFitRangeBlockId = null;
    state.txtFitRangeTouched = false;
    return;
  }

  const block = blocks[0];
  const changedBlock = state.txtFitRangeBlockId !== block.id;
  if (options.force || changedBlock || !state.txtFitRangeTouched) {
    setTxtFitRangeInputs(block);
    state.txtFitRangeTouched = false;
  }
  state.txtFitRangeBlockId = block.id;
}

function parseTxtFitVoltageInput(id, label, options = {}) {
  const raw = ($(id)?.value || "").trim();
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    if (options.strict) throw new Error(`${label} must be a finite voltage value.`);
    return null;
  }
  return value;
}

function currentTxtFitVoltageRange(block, options = {}) {
  const minValue = parseTxtFitVoltageInput("txtFitVoltageMin", "Minimum fit voltage", options);
  const maxValue = parseTxtFitVoltageInput("txtFitVoltageMax", "Maximum fit voltage", options);
  if (minValue === null && maxValue === null) return null;
  const requestedLower = Math.min(
    minValue === null ? maxValue : minValue,
    maxValue === null ? minValue : maxValue,
  );
  const requestedUpper = Math.max(
    minValue === null ? maxValue : minValue,
    maxValue === null ? minValue : maxValue,
  );
  const bounds = txtBlockVoltageBounds(block);
  const lower = minValue === null ? bounds?.min : requestedLower;
  const upper = maxValue === null ? bounds?.max : requestedUpper;
  const voltage = (block?.series?.voltage || []).map(Number);
  const selectedCount = voltage.filter((value) => {
    if (!Number.isFinite(value)) return false;
    if (minValue !== null && maxValue !== null) return value >= requestedLower && value <= requestedUpper;
    if (minValue !== null) return value >= minValue;
    return value <= maxValue;
  }).length;
  const label = minValue === null
    ? `<= ${formatSci(maxValue)} V`
    : maxValue === null
      ? `>= ${formatSci(minValue)} V`
      : `${formatSci(requestedLower)} to ${formatSci(requestedUpper)} V`;
  return {
    voltage_min: minValue === null ? null : (maxValue === null ? minValue : requestedLower),
    voltage_max: maxValue === null ? null : (minValue === null ? maxValue : requestedUpper),
    lower,
    upper,
    selectedCount,
    label,
  };
}

function formatRange(range) {
  if (!range || range.length !== 2) return "--";
  return `${formatSci(range[0])} to ${formatSci(range[1])}`;
}

function formatTxtLambda(value) {
  if (value === null || value === undefined || value === "") return "--";
  const numeric = Number(value);
  return Number.isFinite(numeric) ? String(Number(numeric.toPrecision(6))) : String(value);
}

function txtBlockSubtitle(block) {
  const yKind = block.columns?.y_kind || "Y";
  const yLabel = block.columns?.y ? `${yKind}: ${block.columns.y}` : yKind;
  const parts = [
    block.mode || "unknown",
    block.lambda_nm === null || block.lambda_nm === undefined ? null : `${Number(block.lambda_nm).toPrecision(6)} nm`,
    yLabel,
  ].filter(Boolean);
  return parts.join(" | ");
}

function renderTxtImport() {
  const parsed = state.txtImport?.txt;
  if (!parsed) return;
  $("txtImportMeta").textContent = `${state.txtImport.fileName || parsed.filename || "TXT"} | ${parsed.format} | ${parsed.ok_blocks || 0}/${parsed.total_blocks || 0} usable`;
  $("txtBlockCount").textContent = `${parsed.total_blocks || 0} parsed`;
  syncTxtFitRangeToSelection();
  renderTxtBlockList();
  renderTxtDiagnostics();
  drawTxtPreview();
}

function renderTxtBlockList() {
  const blocks = txtBlocks();
  if (!blocks.length) {
    $("txtBlockList").innerHTML = '<div class="preview-empty">No txt blocks parsed.</div>';
    return;
  }
  $("txtBlockList").innerHTML = blocks.map((block) => {
    const checked = state.txtSelectedBlockIds.has(block.id) ? "checked" : "";
    const disabled = block.status === "ok" ? "" : "disabled";
    const selected = checked ? " is-selected" : "";
    const hasError = block.status === "ok" ? "" : " has-error";
    const warningCount = (block.diagnostics || []).filter((item) => item.level !== "info").length;
    const warning = warningCount ? `<div class="txt-block-warning">${warningCount} diagnostic item(s)</div>` : "";
    return `
      <label class="txt-block-row${selected}${hasError}" data-txt-row="${escapeHtml(block.id)}">
        <input data-txt-block="${escapeHtml(block.id)}" type="checkbox" ${checked} ${disabled} />
        <div class="txt-block-main">
          <div class="txt-block-title">
            <strong>${escapeHtml(block.name || block.id)}</strong>
            <span>${escapeHtml(block.status || "unknown")}</span>
          </div>
          <div class="txt-block-meta">${escapeHtml(txtBlockSubtitle(block))} | ${block.point_count || 0} pts</div>
          <div class="txt-block-ranges">
            <span>V ${escapeHtml(formatRange(block.voltage_range))}</span>
            <span>Y ${escapeHtml(formatRange(block.current_range))}</span>
          </div>
          ${warning}
        </div>
      </label>
    `;
  }).join("");
}

function renderTxtDiagnostics() {
  const parsed = state.txtImport?.txt;
  if (!parsed) return;
  const items = [...(parsed.diagnostics || [])];
  for (const block of txtBlocks()) {
    const blockItems = (block.diagnostics || []).filter((item) => item.level !== "info");
    for (const item of blockItems) {
      items.push({
        ...item,
        message: `${block.name || block.id}: ${item.message || "Parser diagnostic"}`,
        excerpt: item.excerpt || block.raw_excerpt || "",
      });
    }
  }
  if (!items.length) {
    $("txtDiagnosticsList").innerHTML = '<div class="preview-empty">No diagnostics yet.</div>';
    return;
  }
  $("txtDiagnosticsList").innerHTML = items.slice(0, 80).map((item) => {
    const level = item.level || "info";
    const line = item.line ? ` line ${item.line}` : "";
    const samples = item.samples
      ? `<pre>${escapeHtml(JSON.stringify(item.samples, null, 2))}</pre>`
      : "";
    const excerpt = item.excerpt ? `<pre>${escapeHtml(item.excerpt)}</pre>` : "";
    return `
      <div class="txt-diagnostic-item ${escapeHtml(level)}">
        <strong>${escapeHtml(level.toUpperCase())}${escapeHtml(line)}</strong>
        <span>${escapeHtml(item.message || "")}</span>
        ${samples || excerpt}
      </div>
    `;
  }).join("");
}

function updateTxtSelectionFromInputs() {
  const next = new Set();
  document.querySelectorAll("[data-txt-block]").forEach((input) => {
    if (input.checked && !input.disabled) next.add(input.dataset.txtBlock);
  });
  state.txtSelectedBlockIds = next;
  syncTxtFitRangeToSelection({ force: true });
  renderTxtBlockList();
  renderTxtDiagnostics();
  drawTxtPreview();
}

function txtTransformFactory(blocks) {
  const allY = blocks.flatMap((block) => block.series?.y || []).filter(Number.isFinite);
  const positives = allY.map((value) => Math.abs(value)).filter((value) => value > 0);
  const maxAbs = positives.length ? Math.max(...positives) : 1;
  const minPositive = positives.length ? Math.min(...positives) : 1e-12;
  const linthresh = Math.max(minPositive, maxAbs * 1e-4, 1e-14);
  if (state.txtScale === "log_abs") {
    const floor = Math.max(minPositive * 0.2, 1e-30);
    return {
      label: "log abs current",
      y: (value) => Math.log10(Math.max(Math.abs(value), floor)),
      tick: (value) => `1e${Math.round(value)}`,
    };
  }
  if (state.txtScale === "symlog") {
    return {
      label: "signed log current",
      y: (value) => Math.sign(value) * Math.log10(1 + Math.abs(value) / linthresh),
      tick: (value) => formatSci(Math.sign(value) * linthresh * (10 ** Math.abs(value) - 1)),
    };
  }
  return {
    label: "current",
    y: (value) => value,
    tick: (value) => formatSci(value),
  };
}

function drawTxtPreview() {
  const canvas = $("txtPreviewCanvas");
  if (!canvas || $("txtImportPage").classList.contains("hidden")) return;
  const prepared = prepareCanvas(canvas);
  if (!prepared) return;
  const { ctx, width, height } = prepared;
  const blocks = selectedTxtBlocks();
  if (!blocks.length) {
    ctx.fillStyle = colors.muted;
    ctx.font = "13px Segoe UI, Arial";
    ctx.fillText("Select one or more usable blocks to preview.", 24, 34);
    $("txtPreviewReadout").textContent = "No usable block selected.";
    return;
  }

  const transform = txtTransformFactory(blocks);
  const series = blocks.map((block) => {
    const voltage = (block.series?.voltage || []).map(Number);
    const y = (block.series?.y || []).map(Number);
    return { block, voltage, y, ty: y.map(transform.y) };
  });
  const allX = series.flatMap((item) => item.voltage).filter(Number.isFinite);
  const allY = series.flatMap((item) => item.ty).filter(Number.isFinite);
  if (!allX.length || !allY.length) return;

  let minX = Math.min(...allX);
  let maxX = Math.max(...allX);
  let minY = Math.min(...allY);
  let maxY = Math.max(...allY);
  if (minX === maxX) {
    minX -= 0.5;
    maxX += 0.5;
  }
  if (minY === maxY) {
    const pad = Math.abs(minY || 1) * 0.08;
    minY -= pad;
    maxY += pad;
  } else {
    const pad = (maxY - minY) * 0.08;
    minY -= pad;
    maxY += pad;
  }

  const box = { left: 78, top: 42, width: width - 114, height: height - 116 };
  const scale = {
    x: (x) => box.left + ((x - minX) / (maxX - minX)) * box.width,
    y: (y) => box.top + (1 - ((y - minY) / (maxY - minY))) * box.height,
  };
  drawAxes(ctx, box, {
    x: "Voltage (V)",
    y: transform.label,
    title: "TXT JV preview",
  });
  drawXTicks(ctx, box, minX, maxX);
  drawLinearYTicks(ctx, box, minY, maxY, 5, transform.tick);

  const fitRange = blocks.length === 1 ? currentTxtFitVoltageRange(blocks[0]) : null;
  if (fitRange && Number.isFinite(fitRange.lower) && Number.isFinite(fitRange.upper)) {
    const left = Math.max(box.left, Math.min(box.left + box.width, scale.x(fitRange.lower)));
    const right = Math.max(box.left, Math.min(box.left + box.width, scale.x(fitRange.upper)));
    ctx.fillStyle = "rgba(37, 99, 235, 0.08)";
    ctx.fillRect(Math.min(left, right), box.top, Math.abs(right - left), box.height);
  }

  const palette = ["#2563eb", "#dc2626", "#15803d", "#d97706", "#7c3aed", "#0891b2", "#be123c", "#4d7c0f"];
  withClip(ctx, box, () => {
    series.forEach((item, index) => {
      drawLinearLine(ctx, item.voltage, item.ty, scale, palette[index % palette.length], {
        lineWidth: blocks.length > 12 ? 1.1 : 1.7,
      });
    });
  });
  const rangeText = fitRange ? ` | fit V ${fitRange.label} | ${fitRange.selectedCount} pts` : "";
  $("txtPreviewReadout").textContent = `Previewing ${blocks.length} block(s) | ${state.txtScale}${rangeText}`;
}

async function activateSelectedTxtBlock() {
  const blocks = selectedTxtBlocks();
  if (blocks.length !== 1) {
    throw new Error("Select exactly one usable txt block before sending it to the fit workflow.");
  }
  const block = blocks[0];
  const fitRange = currentTxtFitVoltageRange(block, { strict: true });
  setLoading(true, "Preparing block...", "Converting the selected txt block into the existing CSV import flow.");
  try {
    const payload = await postJson("/api/txt-import/activate", {
      upload_id: state.txtImport?.uploadId,
      block_id: block.id,
      voltage_min: fitRange?.voltage_min ?? null,
      voltage_max: fitRange?.voltage_max ?? null,
    });
    const activatedBlock = payload.block || block;
    state.uploadId = payload.upload_id;
    state.selectedFileName = `${block.name || block.id}.csv`;
    clearFitResultState();
    state.fixedMeasured = null;
    state.plotScale = null;
    state.manualHistory = [];
    state.manualHistoryActiveId = null;
    renderFileInfo(payload.file);
    applySelectionPayload(payload.selection || {
      voltage_range: `A1:A${block.point_count || 0}`,
      current_range: `B1:B${block.point_count || 0}`,
      cell_range: "",
      sheet_name: "",
    });
    refreshVoltageModeUi();
    updateColumnSuggestions();
    await loadDataGrid();
    const rangeText = activatedBlock.voltage_range ? ` | V ${formatRange(activatedBlock.voltage_range)}` : "";
    const pointText = activatedBlock.point_count ? ` | ${activatedBlock.point_count} pts` : "";
    setStatus(`TXT block ready: ${block.name || block.id}${rangeText}${pointText}.`);
    showModelPage();
  } finally {
    setLoading(false);
  }
}

/* ==========================================================================
   Excel preview and range picker workflow
   ========================================================================== */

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

function numericGridValue(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim().replace(/,/g, "");
  if (!normalized) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function gridValuesForColumn(colIndex, startRow, endRow) {
  const grid = state.dataGrid;
  if (!grid || !Array.isArray(grid.rows)) return null;
  const rowOffset = Number(grid.row_offset || 0);
  const colOffset = Number(grid.col_offset || 0);
  const localCol = colIndex - colOffset;
  if (localCol < 0) return null;
  const values = [];
  for (let row = startRow; row <= endRow; row += 1) {
    const localRow = row - rowOffset - 1;
    const sourceRow = grid.rows[localRow];
    if (!sourceRow || localCol >= sourceRow.length) return null;
    const value = numericGridValue(sourceRow[localCol]);
    if (!Number.isFinite(value)) return null;
    values.push(value);
  }
  return values;
}

function isPlausibleVoltageAxis(values) {
  if (!Array.isArray(values) || values.length < 2 || values.some((value) => !Number.isFinite(value))) return false;
  const diffs = [];
  for (let i = 1; i < values.length; i += 1) {
    const diff = values[i] - values[i - 1];
    if (Math.abs(diff) > 1e-12) diffs.push(diff);
  }
  if (diffs.length < Math.max(1, values.length - 2)) return false;
  const monotonic = diffs.every((value) => value > 0) || diffs.every((value) => value < 0);
  if (!monotonic) return false;

  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const span = maxV - minV;
  const maxAbs = Math.max(...values.map((value) => Math.abs(value)));
  if (span < 0.02 || span > 40 || maxAbs > 25) return false;

  const absDiffs = diffs.map((value) => Math.abs(value));
  const mean = absDiffs.reduce((sum, value) => sum + value, 0) / absDiffs.length;
  const variance = absDiffs.reduce((sum, value) => sum + (value - mean) ** 2, 0) / absDiffs.length;
  if (Math.sqrt(variance) / Math.max(mean, 1e-12) > 0.08) return false;

  const nearZero = Math.min(...values.map((value) => Math.abs(value))) <= Math.max(0.08, span * 0.12);
  const bipolar = minV < 0 && maxV > 0;
  return nearZero || bipolar;
}

function inferVoltageSelectionForCurrent(selection) {
  const grid = state.dataGrid;
  if (!grid || !selection || !Array.isArray(grid.rows)) return null;
  const shape = grid.shape || [grid.rows.length, Math.max(...grid.rows.map((row) => row.length), 0)];
  const totalCols = Number(shape[1] || 0);
  if (!Number.isFinite(totalCols) || totalCols <= 1) return null;
  const candidates = Array.from({ length: totalCols }, (_, index) => index)
    .filter((index) => index !== selection.colIndex)
    .sort((a, b) => {
      const distance = Math.abs(a - selection.colIndex) - Math.abs(b - selection.colIndex);
      if (distance !== 0) return distance;
      if ((a > selection.colIndex) !== (b > selection.colIndex)) return a > selection.colIndex ? 1 : -1;
      return a - b;
    });
  for (const colIndex of candidates) {
    const values = gridValuesForColumn(colIndex, selection.startRow, selection.endRow);
    if (values && isPlausibleVoltageAxis(values)) {
      return { colIndex, startRow: selection.startRow, endRow: selection.endRow };
    }
  }
  return null;
}

function applyInferredVoltageForCurrent(selection) {
  if (state.userVoltageOverride) return false;
  const inferred = inferVoltageSelectionForCurrent(selection);
  if (!inferred) return false;
  $("voltageMode").value = "excel_column";
  $("voltageColumn").value = indexToExcelColumn(inferred.colIndex);
  $("voltageStartRow").value = String(inferred.startRow);
  $("voltageEndRow").value = String(inferred.endRow);
  refreshVoltageModeUi();
  return true;
}

function applySelectionPayload(selection) {
  state.userVoltageOverride = false;
  const current = rangeDetailsFromA1(selection?.current_range);
  if (current) {
    $("currentColumn").value = current.column;
    $("currentStartRow").value = String(current.startRow);
    $("currentEndRow").value = String(current.endRow);
    state.gridSelection = { colIndex: current.colIndex, startRow: current.startRow, endRow: current.endRow };
  }

  const voltage = rangeDetailsFromA1(selection?.voltage_range);
  if (voltage) {
    $("voltageMode").value = "excel_column";
    $("voltageColumn").value = voltage.column;
    $("voltageStartRow").value = String(voltage.startRow);
    $("voltageEndRow").value = String(voltage.endRow);
  } else if (selection?.voltage_start !== null && selection?.voltage_start !== undefined) {
    $("voltageMode").value = "generated";
    $("voltageStart").value = String(selection.voltage_start);
    if (selection.voltage_step !== null && selection.voltage_step !== undefined) {
      $("voltageStep").value = String(selection.voltage_step);
    }
    syncGeneratedVoltageEnd();
  }
  refreshVoltageModeUi();
  return current;
}

function updateDataPickerReadout() {
  const selection = state.gridSelection || selectionFromCurrentFields();
  if (!selection) {
    $("dataPickerSelectionText").textContent = "Click and drag a current column range.";
    return;
  }
  const col = indexToExcelColumn(selection.colIndex);
  const rowCount = selection.endRow - selection.startRow + 1;
  let voltageText = "";
  if (usesExcelVoltage()) {
    const voltage = rangeDetailsFromA1(`${$("voltageColumn").value}${$("voltageStartRow").value}:${$("voltageColumn").value}${$("voltageEndRow").value}`);
    if (voltage) voltageText = ` | V ${voltage.range}`;
  }
  $("dataPickerSelectionText").textContent = `${col}${selection.startRow}:${col}${selection.endRow} | ${rowCount} rows${voltageText}`;
}

function paintGridSelection() {
  const gridElement = $("dataGrid");
  const selection = state.gridSelection || selectionFromCurrentFields();
  gridElement
    .querySelectorAll(".current-column, .current-selection, .selected-column, .selected-row, .selection-start, .selection-end, .selection-single")
    .forEach((cell) => {
      cell.classList.remove(
        "current-column",
        "current-selection",
        "selected-column",
        "selected-row",
        "selection-start",
        "selection-end",
        "selection-single"
      );
    });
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
    if (selectedCell) {
      selectedCell.classList.add("current-selection");
      if (selection.startRow === selection.endRow) selectedCell.classList.add("selection-single");
      else if (row === selection.startRow) selectedCell.classList.add("selection-start");
      else if (row === selection.endRow) selectedCell.classList.add("selection-end");
    }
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
  const inferredVoltage = applyInferredVoltageForCurrent(state.gridSelection);
  if (!inferredVoltage) syncGeneratedVoltageEnd();
  updateColumnSuggestions();
  paintGridSelection();
  state.fixedMeasured = null;
  state.plotScale = null;
}

function clearCurrentSelection() {
  state.gridSelection = null;
  $("dataGrid").classList.remove("is-selecting");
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
    if (selection.startRow === selection.endRow) classes.push("selection-single");
    else if (rowNumber === selection.startRow) classes.push("selection-start");
    else if (rowNumber === selection.endRow) classes.push("selection-end");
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
  $("dataGrid").classList.add("is-selecting");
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
  $("dataGrid").classList.remove("is-selecting");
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

function resetDataFileSession(file) {
  state.uploadId = null;
  state.selectedFileName = file?.name || "";
  clearFitResultState();
  state.fixedMeasured = null;
  state.plotScale = null;
  state.dataGrid = null;
  state.gridSelection = null;
  state.userVoltageOverride = false;
  state.txtImport = null;
  state.txtSelectedBlockIds = new Set();
  state.manualHistory = [];
  state.manualHistoryActiveId = null;
  state.assistantMessages = [];
  cancelPendingLiveEvaluation();
  cancelPendingManualEvaluation();
  renderAssistantMessages();
  updateFileSelectionUi();
  $("fileMeta").textContent = "Inspecting selected file...";
  $("recordStatus").textContent = "No record saved.";
  toggleRecordForm(false);
}

async function handleDataFileSelection() {
  resetDataFileSession($("fileInput").files[0]);
  try {
    if (state.selectedFileName) {
      await inspectSelectedFile();
    }
  } catch (error) {
    showError(error);
  }
}

function handleDataRangeInput(id) {
  state.fixedMeasured = null;
  state.plotScale = null;
  if (id.startsWith("voltage")) {
    state.userVoltageOverride = true;
  }
  if (id.startsWith("current")) {
    state.gridSelection = selectionFromCurrentFields();
    const inferredVoltage = applyInferredVoltageForCurrent(state.gridSelection);
    if (!inferredVoltage) syncGeneratedVoltageEnd();
    updateDataPickerReadout();
    renderDataGrid();
  }
  if (id === "voltageStart" || id === "voltageStep") {
    syncGeneratedVoltageEnd();
  }
}

/* ==========================================================================
   Fit execution and manual live evaluation
   ========================================================================== */

function setRunBusy(disabled) {
  const manualDisabled = disabled || !currentFitSupportsBaseManualEvaluation();
  setDisabledIfPresent("runBtn", disabled);
  setDisabledIfPresent("optimizeFromParamsBtn", manualDisabled);
  setDisabledIfPresent("saveRecordBtn", disabled);
  setDisabledIfPresent("openRecordFormBtn", disabled);
  setDisabledIfPresent("useFitParamsBtn", manualDisabled);
  setDisabledIfPresent("exportPackageBtn", disabled);
  setDisabledIfPresent("modelRunFitBtn", disabled);
  setDisabledIfPresent("saveAcceptedRecordBtn", disabled);
  setDisabledIfPresent("reviewManualFitBtn", manualDisabled);
  setDisabledIfPresent("manualFitBtn", manualDisabled);
}

function cancelPendingLiveEvaluation() {
  if (state.liveTimer) {
    clearTimeout(state.liveTimer);
    state.liveTimer = null;
  }
  state.evaluateSeq += 1;
}

function cancelPendingManualEvaluation() {
  if (state.manualHistoryTimer) {
    clearTimeout(state.manualHistoryTimer);
    state.manualHistoryTimer = null;
  }
  state.evaluateSeq += 1;
}

async function runAnalysis(options = {}) {
  if (options.useInitialParams && !currentFitSupportsBaseManualEvaluation()) {
    throw new Error(currentManualCapabilityMessage());
  }
  if (!state.uploadId) {
    await inspectSelectedFile();
  }
  cancelPendingLiveEvaluation();
  cancelPendingManualEvaluation();
  setStatus(options.useInitialParams ? "Optimizing from manual parameters..." : "Running analysis...");
  setRunBusy(true);
  setLoading(
    true,
    options.useInitialParams ? "Refitting from current parameters..." : "Running fit...",
    "The plot will update after the current fitting task finishes."
  );
  try {
    const payload = await postForm("/api/analyze", buildForm(options));
    const shouldSetAuto = !options.useInitialParams || !state.autoFitResult;
    setDisplayResult(payload.result, { auto: shouldSetAuto });
    state.manualDraftResult = null;
    renderResult(payload.result);
    showResultPage();
    setStatus(options.useInitialParams ? "Optimization from manual parameters complete." : "Analysis complete.");
  } finally {
    setLoading(false);
    setRunBusy(false);
  }
}

function scheduleLiveEvaluation() {
  if (!$("liveAdjustToggle").checked || !state.uploadId || !currentDisplayResult()) return;
  if (!currentFitSupportsBaseManualEvaluation()) return;
  if (state.liveTimer) clearTimeout(state.liveTimer);
  state.liveTimer = setTimeout(() => {
    state.liveTimer = null;
    evaluateManualParams({ live: true }).catch(() => {
      // Intermediate values while typing, such as "1e-", are ignored in live mode.
    });
  }, 450);
}

async function evaluateManualParams(options = {}) {
  const manualTarget = options.target === "manual";
  if (!currentFitSupportsBaseManualEvaluation()) {
    throw new Error(currentManualCapabilityMessage());
  }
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
    appendManualParams(fd, manualTarget ? "manual" : "edit");
    if (manualTarget) {
      const params = manualParamValues("manual");
      fd.set("param_m", String(params.m));
      const n = currentManualNValue();
      if (n !== null) fd.set("param_n", String(n));
    } else {
      const n = currentManualNValue();
      if (n !== null) fd.set("param_n", String(n));
    }
    const payload = await postForm("/api/evaluate", fd);
    if (options.live && seq !== state.evaluateSeq) return false;
    normalizeResultSeries(payload.result);
    if (options.target === "manual") {
      state.manualDraftResult = payload.result;
      renderManualDraftResult(payload.result);
    } else {
      setDisplayResult(payload.result);
      renderResult(payload.result, { syncEditor: false });
    }
    setStatus(options.live ? "Live parameter adjustment updated." : "Manual parameter evaluation complete.");
    return true;
  } finally {
    if (!options.live) setRunBusy(false);
  }
}

/* ==========================================================================
   Result rendering and manual draft history
   ========================================================================== */

function renderWorkbenchMetrics(fit, scan = []) {
  $("meanError").textContent = formatPct(fit.stats.mean);
  $("maxError").textContent = formatPct(fit.stats.max);
  $("pointsCount").textContent = String(Math.trunc(fit.stats.included_points || 0));
  $("bestM").textContent = scan.length ? formatExponentPair(scan[0]) : formatExponentPair(fit);
}

function syncResultParameterEditor(fit, options = {}) {
  if (options.syncEditor === false) return;
  syncParamInputs(fit.params, fit.m, fit.diagnostics || {});
}

function renderResultDiagnostics(result, fit, scan = []) {
  renderAssistant(result.notes, result.advice);
  renderRegionStats(fit.diagnostics?.region_stats);
  renderCoreDiagnostics(fit.diagnostics);
  renderDeepStrategySummary(result);
  renderStrategyTable(result.strategy_sweep || []);
  renderScanTable(scan);
  renderModelTable(
    result.model_comparison || [],
    result.post_fit_models || [],
    result.recommended_baseline_model || null,
    result.diagnostic_ablation_models || [],
  );
  updateDiagnosticVisibility(result);
}

function markResultUnsaved(options = {}) {
  if (options.markUnsaved !== false) {
    $("recordStatus").textContent = "Current result not saved.";
  }
}

function renderResult(result, options = {}) {
  normalizeResultSeries(result);
  lockMeasuredSeries(result);
  const fit = result.fit;
  const scan = result.m_scan || [];
  renderWorkbenchMetrics(fit, scan);
  syncResultParameterEditor(fit, options);
  renderFitLegends(fit.series || {});
  renderResultDiagnostics(result, fit, scan);
  markResultUnsaved(options);
  redrawActiveView();
}

function renderReviewMetrics(fit, scan = []) {
  $("reviewMeanError").textContent = formatPct(fit.stats.mean);
  $("reviewMaxError").textContent = formatPct(fit.stats.max);
  $("reviewPointsCount").textContent = String(Math.trunc(fit.stats.included_points || 0));
  $("reviewBestM").textContent = scan.length ? formatExponentPair(scan[0]) : formatExponentPair(fit);
}

function renderReviewNotes(notes = []) {
  const visibleNotes = (notes || []).slice(0, 8);
  $("reviewNotes").innerHTML = visibleNotes.length
    ? visibleNotes.map((note) => `<div>${escapeHtml(note)}</div>`).join("")
    : "No diagnostics yet.";
}

function renderReviewSeries(fit) {
  renderFitLegend(fit.series || {}, "reviewFitLegend");
  drawFitChart(fit.series, "reviewFitCanvas");
}

function renderReviewResult(result) {
  normalizeResultSeries(result);
  if (!result || !result.fit) return;
  const fit = result.fit;
  const scan = result.m_scan || [];
  $("reviewDataSummary").textContent = modelSummaryText();
  renderReviewMetrics(fit, scan);
  renderReviewNotes(result.notes || []);
  renderReviewSeries(fit);
}

function syncManualInputsFromResult(result = currentDisplayResult()) {
  normalizeResultSeries(result);
  const fit = result?.fit;
  if (!fit) return;
  const diagnostics = fit.diagnostics || {};
  syncParamLabels(paramNamesFromDiagnostics(diagnostics));
  $("manualJ0").value = Number(fit.params[0]).toExponential(6);
  $("manualRs").value = Number(fit.params[1]).toExponential(6);
  $("manualRsh").value = Number(fit.params[2]).toExponential(6);
  $("manualK").value = Number(fit.params[3]).toExponential(6);
  $("manualM").value = Number(fit.m).toFixed(6).replace(/\.?0+$/, "");
  updateManualParamAvailability(diagnostics);
}

function renderManualDraftResult(result) {
  normalizeResultSeries(result);
  if (!result?.fit) return;
  lockMeasuredSeries(result);
  drawFitChart(result.fit.series, "manualFitCanvas");
  $("manualSummary").textContent = `Current mean ${formatPct(result.fit.stats.mean)}, max ${formatPct(result.fit.stats.max)}.`;
  $("manualLiveStatus").textContent = summarizeManualFit(result);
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

function addManualHistory(trigger, result = state.manualDraftResult || currentDisplayResult()) {
  if (!result?.fit) return;
  const item = {
    id: `manual_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    trigger,
    params: manualParamsSnapshot(),
    result: clonePlain(result),
    summary: summarizeManualFit(result),
    created_at: new Date().toLocaleTimeString(),
  };
  state.manualHistory.unshift(item);
  state.manualHistory = state.manualHistory.slice(0, 24);
  state.manualHistoryActiveId = item.id;
  renderManualHistory();
}

function manualHistoryItemHtml(item, index) {
  return `
    <button class="manual-history-item ${item.id === state.manualHistoryActiveId ? "active" : ""}" type="button" data-history-id="${item.id}">
      <strong>${index + 1}. ${escapeHtml(item.trigger)} <small>${escapeHtml(item.created_at)}</small></strong>
      <span>${escapeHtml(item.summary)}</span>
      <span class="manual-history-param-row">
        <em>J0 ${formatSci(item.params.j0)}</em>
        <em>Rs ${formatSci(item.params.rs)}</em>
        <em>Rsh ${formatSci(item.params.rsh)}</em>
        <em>k ${formatSci(item.params.k)}</em>
        <em>m ${Number(item.params.m).toFixed(3)}</em>
      </span>
    </button>
  `;
}

function renderManualHistory() {
  const list = $("manualHistoryList");
  if (!state.manualHistory.length) {
    list.innerHTML = '<div class="manual-history-empty">No manual checkpoints yet.</div>';
    return;
  }
  list.innerHTML = state.manualHistory.map(manualHistoryItemHtml).join("");
}

function restoreManualHistory(id) {
  const item = state.manualHistory.find((entry) => entry.id === id);
  if (!item) return;
  if (!item.result?.fit) {
    $("manualSummary").textContent = `Imported checkpoint metadata only: ${item.summary || "no saved curve state"}`;
    return;
  }
  state.manualDraftResult = clonePlain(item.result);
  state.manualHistoryActiveId = item.id;
  renderManualDraftResult(state.manualDraftResult);
  syncManualInputsFromResult(state.manualDraftResult);
  renderManualHistory();
  $("manualSummary").textContent = `Restored checkpoint: ${item.summary}`;
}

function clearManualHistory() {
  state.manualHistory = [];
  state.manualHistoryActiveId = null;
  renderManualHistory();
}

function scheduleManualLiveEvaluation(trigger = "Manual edit") {
  if (!currentFitSupportsBaseManualEvaluation()) {
    $("manualLiveStatus").textContent = currentManualCapabilityMessage();
    return;
  }
  syncHiddenManualInputs();
  $("manualLiveStatus").textContent = "Updating fit...";
  if (state.manualHistoryTimer) clearTimeout(state.manualHistoryTimer);
  state.manualHistoryTimer = setTimeout(async () => {
    state.manualHistoryTimer = null;
    try {
      if ($("manualPage").classList.contains("hidden")) return;
      const applied = await evaluateManualParams({ live: true, target: "manual" });
      if (!applied || $("manualPage").classList.contains("hidden")) return;
      $("manualLiveStatus").textContent = summarizeManualFit(state.manualDraftResult);
      $("manualSummary").textContent = "Manual fit updated automatically.";
      addManualHistory(trigger, state.manualDraftResult);
    } catch (error) {
      $("manualLiveStatus").textContent = error.message || String(error);
    }
  }, 220);
}

/* ==========================================================================
   Save page and device metadata editing
   ========================================================================== */

function syncSaveFieldsToRecordForm() {
  $("sampleId").value = $("saveSampleId").value.trim();
  $("sampleBatch").value = $("saveBatch").value.trim();
  $("comparisonGroup").value = "";
  $("labelQuality").value = $("saveQuality").value;
  $("labelHypothesis").value = $("saveHypothesis").value;
  $("labelAccepted").checked = true;
  $("labelManualAdjusted").checked = state.manualHistory.length > 0;
  const reason = document.querySelector('[data-accept-reason="visual_fit_ok"]');
  if (reason) reason.checked = true;
}

function renderDeviceStack() {
  const stack = $("deviceStack");
  if (!stack) return;
  stack.innerHTML = state.deviceLayers.map((layer, index) => `
    <div class="device-layer-row">
      <button class="device-layer ${escapeHtml(layer.role || "modifier")} ${layer.id === state.selectedDeviceLayerId ? "active" : ""}" type="button" data-device-layer="${escapeHtml(layer.id)}">
        <span>${escapeHtml(layer.name || "Layer")}</span>
      </button>
      ${index < state.deviceLayers.length - 1 ? `<button class="add-modifier-btn" type="button" data-insert-after="${index}">+ modifier</button>` : ""}
    </div>
  `).join("");
}

function syncDeviceStackLabels() {
  renderDeviceStack();
}

function selectedDeviceLayer() {
  return state.deviceLayers.find((layer) => layer.id === state.selectedDeviceLayerId) || state.deviceLayers[0];
}

function renderDeviceLayerEditor() {
  const editor = $("deviceLayerEditor");
  const layer = selectedDeviceLayer();
  if (!editor) return;
  if (!state.selectedDeviceLayerId || !layer) {
    editor.classList.add("hidden");
    return;
  }
  editor.classList.remove("hidden");
  setTextIfPresent("deviceEditorTitle", layer.name || "Layer");
  setTextIfPresent("deviceEditorRole", layer.role || "modifier");
  $("deviceEditName").value = layer.name || "";
  $("deviceEditThickness").value = layer.thickness_nm || "";
  $("deviceEditAbsorption").value = layer.absorption_peak_nm || "";
}

function selectDeviceLayer(id) {
  if (!state.deviceLayers.some((layer) => layer.id === id)) return;
  state.selectedDeviceLayerId = id;
  renderDeviceStack();
  renderDeviceLayerEditor();
}

function closeDeviceLayerEditor() {
  state.selectedDeviceLayerId = null;
  renderDeviceStack();
  renderDeviceLayerEditor();
}

function updateSelectedDeviceLayer(field, value) {
  const layer = selectedDeviceLayer();
  if (!layer) return;
  layer[field] = value;
  if (field === "name") {
    setTextIfPresent("deviceEditorTitle", value || "Layer");
    const button = Array.from(document.querySelectorAll("[data-device-layer]"))
      .find((item) => item.dataset.deviceLayer === layer.id)
      ?.querySelector("span");
    if (button) button.textContent = value || "Layer";
  }
}

function addModifierLayer(afterIndex) {
  const index = Number(afterIndex);
  if (!Number.isInteger(index)) return;
  state.deviceLayers.splice(index + 1, 0, {
    id: `modifier_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    role: "modifier",
    name: "Modifier",
    thickness_nm: "",
    absorption_peak_nm: "",
  });
  state.selectedDeviceLayerId = state.deviceLayers[index + 1].id;
  renderDeviceStack();
  renderDeviceLayerEditor();
}

function adjustAgingDaysByWheel(event) {
  event.preventDefault();
  const input = $("saveAgingDays");
  const current = agingDaysValue();
  const step = event.shiftKey ? 7 : 1;
  const next = event.deltaY < 0 ? current + step : Math.max(0, current - step);
  input.value = String(next);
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
  const suggestion = suggestedQualityFromFit(currentAcceptedResult()?.fit);
  $("saveSystemQuality").textContent = suggestion.value;
  $("saveSystemQualityDetail").textContent = suggestion.detail;
  $("saveQuality").value = suggestion.value;
}

async function evaluateManualPage() {
  syncHiddenManualInputs();
  await evaluateManualParams({ target: "manual" });
  if (state.manualDraftResult?.fit?.series) {
    addManualHistory("Manual evaluate", state.manualDraftResult);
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
  if ($("saveExportFitpackToggle")?.checked) {
    exportFitpack();
    $("savePageStatus").textContent += " Fitpack export started.";
  }
  showSaveSuccessAndReturnHome();
}

function showSaveSuccessAndReturnHome() {
  setHidden("saveSuccessOverlay", false);
  window.setTimeout(() => {
    setHidden("saveSuccessOverlay", true);
    closeSavePage();
    showHomePage();
    setStatus("Training record saved.");
  }, 1100);
}

/* ==========================================================================
   Fit diagnostics and assistant rendering
   ========================================================================== */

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

function initializationDiagnosticView(init = {}) {
  const initLabel = init.selected || "--";
  const requested = init.requested_method;
  const candidateScores = (init.candidates || [])
    .map((item) => `${item.name}: ${item.score == null ? "--" : Number(item.score).toFixed(2)}`)
    .join(" | ");
  const initDetail = requested
    ? `requested ${requested}${candidateScores ? ` | ${candidateScores}` : ""}`
    : "No initialization diagnostics.";
  return { initLabel, initDetail };
}

function renderInitializationDiagnostics(init = {}) {
  const { initLabel, initDetail } = initializationDiagnosticView(init);
  $("diagInitialization").textContent = initLabel;
  $("diagInitializationDetail").textContent = initDetail;
  $("coreInit").textContent = initLabel;
  $("coreInitDetail").textContent = initDetail;
}

function fallbackDiagnosticView(deInfo = {}) {
  let fallbackLabel = "Not used";
  let fallbackDetail = "Differential Evolution fallback was not triggered.";
  if (deInfo.attempted && deInfo.used) {
    fallbackLabel = "Selected";
    fallbackDetail = "Differential Evolution fallback improved the fit.";
  } else if (deInfo.attempted) {
    fallbackLabel = "Tried";
    fallbackDetail = "Differential Evolution ran but did not beat the current fit.";
  }
  return { fallbackLabel, fallbackDetail };
}

function renderFallbackDiagnostics(deInfo = {}) {
  const { fallbackLabel, fallbackDetail } = fallbackDiagnosticView(deInfo);
  $("diagFallback").textContent = fallbackLabel;
  $("diagFallbackDetail").textContent = fallbackDetail;
  $("coreFallback").textContent = fallbackLabel;
}

function renderIdentifiabilityDiagnostics(ident = {}) {
  const weakParameters = ident.weak_parameters || [];
  const strongParameters = ident.strong_parameters || [];
  const weakLabel = weakParameters.length ? weakParameters.join(", ") : "No weak params";
  const strongDetail = strongParameters.length ? `strong: ${strongParameters.join(", ")}` : "No strongly constrained parameter flagged.";
  $("diagIdentifiability").textContent = weakLabel;
  $("diagIdentifiabilityDetail").textContent = strongDetail;
  $("coreWeakParams").textContent = weakLabel;
}

function renderBoundaryDiagnostics(boundaryHits = []) {
  const boundaryText = boundaryHits.length ? boundaryHits.map((item) => `${item.parameter} ${item.side}`).join(", ") : "None";
  $("diagBoundaries").textContent = String(boundaryHits.length);
  $("diagBoundariesDetail").textContent = boundaryText;
  $("coreBoundaryHits").textContent = boundaryText;
}

function renderDiagnosticWarnings(warnings = []) {
  $("diagnosticWarnings").innerHTML = warnings.length
    ? warnings.map((item) => `<li>${escapeHtml(item)}</li>`).join("")
    : "<li>No warnings.</li>";
}

function renderCoreDiagnostics(diagnostics = {}) {
  renderInitializationDiagnostics(diagnostics.initialization || {});
  renderFallbackDiagnostics(diagnostics.de_fallback || {});
  renderIdentifiabilityDiagnostics(diagnostics.identifiability || {});
  renderBoundaryDiagnostics(diagnostics.boundary_hits || []);
  renderDiagnosticWarnings(diagnostics.warnings || []);
}

function strategyName(row) {
  return row?.preset || row?.strategy || "--";
}

function selectedStrategySummary(rows = []) {
  const selected = rows[0];
  const quick = rows.find((row) => strategyName(row) === "quick_global") || rows.find((row) => row.strategy === "quick_global");
  const selectedName = strategyName(selected);
  const quickMean = quick?.stats?.mean;
  const selectedMean = selected?.stats?.mean;
  const improvement = Number.isFinite(Number(quickMean)) && Number.isFinite(Number(selectedMean))
    ? Number(quickMean) - Number(selectedMean)
    : null;
  const changedStrategy = quick && selected !== quick;
  return { selected, selectedName, improvement, changedStrategy };
}

function renderStrategyGainSummary(rows = []) {
  const { selected, selectedName, improvement, changedStrategy } = selectedStrategySummary(rows);
  $("deepSummaryTitle").textContent = changedStrategy
    ? `Improved by ${formatPct(improvement)}`
    : "No strategy gain";
  $("deepSummaryDetail").textContent = changedStrategy
    ? `Compared ${rows.length} strategies against Fast Baseline.`
    : `Compared ${rows.length} strategies; Fast Baseline remained competitive.`;
  $("deepSummarySelected").textContent = selectedName;
  $("deepSummaryImprovement").textContent = `mean ${formatPct(selected?.stats?.mean)}, max ${formatPct(selected?.stats?.max)}, score ${selected?.score == null ? "--" : Number(selected.score).toFixed(2)}`;
}

function renderExponentProfileSummary(result, mProfile = {}) {
  const scanRows = result?.m_scan || [];
  const bestM = scanRows[0];
  if (!bestM) {
    $("deepSummaryM").textContent = "Not run";
    $("deepSummaryMDetail").textContent = "n/m were kept fixed.";
    return;
  }
  const status = mProfile.status === "used_for_display" ? "used" : "diagnostic";
  const meanGain = mProfile.mean_improvement;
  $("deepSummaryM").textContent = `${formatExponentPair(bestM)} ${status}`;
  $("deepSummaryMDetail").textContent = Number.isFinite(Number(meanGain))
    ? `best n/m mean ${formatPct(bestM.stats?.mean)} (${Number(meanGain) >= 0 ? "+" : ""}${Number(meanGain).toFixed(2)}% vs selected strategy)`
    : `best n/m mean ${formatPct(bestM.stats?.mean)}, max ${formatPct(bestM.stats?.max)}`;
}

function renderDeepStrategySummary(result) {
  const rows = result?.strategy_sweep || [];
  const fit = result?.fit || {};
  const mProfile = fit.diagnostics?.m_profile || {};
  setHidden("deepStrategySummary", rows.length === 0);
  if (!rows.length) return;

  renderStrategyGainSummary(rows);
  renderExponentProfileSummary(result, mProfile);
}

function updateDiagnosticVisibility(result) {
  const scanRows = result.m_scan || [];
  const strategyRows = result.strategy_sweep || [];
  const modelRows = [...(result.model_comparison || []), ...(result.post_fit_models || [])];

  setHidden("scanTab", scanRows.length === 0);
  setHidden("deepStrategySummary", strategyRows.length === 0);
  setHidden("strategySection", strategyRows.length === 0);
  setHidden("modelSection", modelRows.length === 0);

  if (scanRows.length === 0 && activeView() === "scan") {
    setView("fit");
  }
}

function assistantListItems(notes = [], advice = []) {
  const noteItems = Array.from(new Set((notes || []).map((item) => String(item).trim()).filter(Boolean)));
  const adviceItems = (advice || [])
    .map((item) => [item.title || "Next step", [item.detail, item.action].filter(Boolean).join(" ").trim()])
    .filter(([, detail]) => detail);
  return { noteItems, adviceItems };
}

function renderAssistant(notes, advice) {
  const list = $("assistantList");
  const { noteItems, adviceItems } = assistantListItems(notes, advice);

  if (!noteItems.length && !adviceItems.length) {
    list.innerHTML = `
      <div class="assistant-item">
        <strong>No analysis yet.</strong>
        <span>Run a fit to generate structured interpretation and next-step suggestions.</span>
      </div>
    `;
    setHtmlIfPresent("reviewAssistantList", list.innerHTML);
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
  list.innerHTML = cards.join("").replaceAll(String.fromCharCode(37413, 63), "- ");
  setHtmlIfPresent("reviewAssistantList", list.innerHTML);
}

function renderScanTable(rows) {
  const body = $("scanRows");
  if (!rows || rows.length === 0) {
    body.innerHTML = '<tr><td colspan="9">No exponent diagnostic was run.</td></tr>';
    return;
  }
  body.innerHTML = rows.map((row, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td>${Number(row.n ?? 1.4).toFixed(3)}</td>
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

function normalizeModelTableRows(rows = [], postRows = [], diagnosticAblations = []) {
  const baselineRows = (rows || [])
    .filter((row) => row.category !== "diagnostic_ablation")
    .map((row) => ({ ...row, display_name: `${row.stage || "M?"}: ${row.name}`, source: "baseline" }));
  const ablationRows = (diagnosticAblations.length ? diagnosticAblations : (rows || []).filter((row) => row.category === "diagnostic_ablation"))
    .map((row) => ({ ...row, display_name: row.name, source: "ablation" }));
  const postFitRows = (postRows || []).map((row) => ({
    ...row,
    stage: row.diagnostics?.model_stage || row.name,
    display_name: row.status && row.status !== "ok" ? `${row.name} (${row.status})` : row.name,
    source: "post-fit",
  }));
  return { baselineRows, ablationRows, postFitRows };
}

function recommendedBaselineLabel(recommendedBaseline) {
  return recommendedBaseline
    ? `${recommendedBaseline.recommended_baseline_stage || recommendedBaseline.stage || "--"} (${recommendedBaseline.name || "--"})`
    : "not selected";
}

function modelDecisionLabel(row = {}) {
  if (row.diagnostics?.selected_for_replacement) return "Selected";
  if (row.is_recommended_baseline || row.diagnostics?.selected_for_baseline) {
    return `Baseline ${row.recommended_baseline_stage || row.diagnostics?.recommended_baseline_stage || row.stage || ""}`.trim();
  }
  if (row.diagnostics?.selected_for_nested_model) return "No-k option";
  if (row.category === "diagnostic_ablation" || row.source === "ablation") return "Ablation";
  return "Diagnostic";
}

function modelTableRowHtml(row, idx) {
  return `
    <tr>
      <td>${idx + 1}</td>
      <td>${escapeHtml(row.display_name || row.name || "--")}</td>
      <td>${formatFixed(row.bic)}</td>
      <td>${formatPct(row.stats?.mean)}</td>
      <td>${formatPct(row.stats?.max)}</td>
      <td>${row.free_parameter_count ?? "--"}</td>
      <td>${escapeHtml(row.diagnostics?.physical_confidence || row.diagnostics?.publication_confidence || "--")}</td>
      <td>${escapeHtml(modelDecisionLabel(row))}</td>
    </tr>
  `;
}

function renderModelTable(rows, postRows = [], recommendedBaseline = null, diagnosticAblations = []) {
  const body = $("modelRows");
  const { baselineRows, ablationRows, postFitRows } = normalizeModelTableRows(rows, postRows, diagnosticAblations);
  if (!baselineRows.length && !ablationRows.length && !postFitRows.length) {
    body.innerHTML = '<tr><td colspan="8">No model comparison was run.</td></tr>';
    return;
  }
  const sections = [];
  if (baselineRows.length) {
    sections.push(`<tr><td colspan="8"><strong>Recommended baseline:</strong> ${escapeHtml(recommendedBaselineLabel(recommendedBaseline))}</td></tr>`);
    sections.push(...baselineRows.map(modelTableRowHtml));
  }
  if (ablationRows.length) {
    sections.push('<tr><td colspan="8"><strong>Diagnostic ablation models</strong></td></tr>');
    sections.push(...ablationRows.map((row, idx) => modelTableRowHtml(row, baselineRows.length + idx)));
  }
  if (postFitRows.length) {
    sections.push('<tr><td colspan="8"><strong>Post-fit physical and diagnostic candidates</strong></td></tr>');
    sections.push(...postFitRows.map((row, idx) => modelTableRowHtml(row, baselineRows.length + ablationRows.length + idx)));
  }
  body.innerHTML = sections.join("");
}

/* ==========================================================================
   Charts and active view redraw
   ========================================================================== */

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

function hideChartTooltip() {
  const tooltip = $("chartTooltip");
  if (tooltip) tooltip.classList.add("hidden");
}

function showChartTooltip(canvas, event) {
  const tooltip = $("chartTooltip");
  const meta = state.chartMeta[canvas.id];
  if (!tooltip || !meta) return;
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const { box, series, scale } = meta;
  if (x < box.left || x > box.left + box.width || y < box.top || y > box.top + box.height) {
    hideChartTooltip();
    return;
  }
  const voltage = series.voltage || [];
  if (!voltage.length) return;
  let bestIndex = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < voltage.length; i += 1) {
    const vx = Number(voltage[i]);
    if (!Number.isFinite(vx)) continue;
    const distance = Math.abs(scale.x(vx) - x);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = i;
    }
  }
  const measured = series.measured?.[bestIndex];
  const fitted = series.fitted?.[bestIndex];
  const error = series.relative_error?.[bestIndex];
  tooltip.innerHTML = `
    <strong>${Number(voltage[bestIndex]).toFixed(4)} V</strong>
    <span>Measured ${formatSci(measured)}</span>
    <span>Fitted ${formatSci(fitted)}</span>
    <span>Error ${formatPct(error)}</span>
  `;
  tooltip.style.left = `${event.clientX + 14}px`;
  tooltip.style.top = `${event.clientY + 14}px`;
  tooltip.classList.remove("hidden");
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
  const recombination = series.recombination || [];
  const diffusion = series.diffusion || [];
  const hasM4Components = hasCompleteSeries(series, "recombination") && hasCompleteSeries(series, "diffusion");
  const componentSeries = hasM4Components
    ? [recombination, diffusion, ohmic]
    : [diode, ohmic, nonohmic];
  const allY = [measured, fitted, ...componentSeries]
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
  state.chartMeta[canvasId] = { box, bounds, minLog, maxLog, scale, series };

  drawAxes(ctx, box, {
    x: "Voltage (V)",
    y: "Current density (A)",
    title: hasM4Components ? "M4 recombination/diffusion fit and components" : "Diode I-V fit and current components",
  });
  drawLogTicks(ctx, box, minLog, maxLog);
  drawXTicks(ctx, box, bounds.minX, bounds.maxX);
  withClip(ctx, box, () => {
    drawLogLine(ctx, v, measured, scale, colors.measured, { lineWidth: 0, points: true, pointRadius: 2.7 });
    drawLogLine(ctx, v, fitted, scale, colors.fitted, { lineWidth: 0, points: true, pointRadius: 2.7 });
    if (hasM4Components) {
      drawLogLine(ctx, v, recombination, scale, colors.recombination, { lineWidth: 1.5, dash: [6, 4] });
      drawLogLine(ctx, v, diffusion, scale, colors.diffusion, { lineWidth: 1.5, dash: [6, 4] });
      drawLogLine(ctx, v, ohmic, scale, colors.ohmic, { lineWidth: 1.5, dash: [6, 4] });
    } else {
      drawLogLine(ctx, v, diode, scale, colors.diode, { lineWidth: 1.5, dash: [6, 4] });
      drawLogLine(ctx, v, ohmic, scale, colors.ohmic, { lineWidth: 1.5, dash: [6, 4] });
      drawLogLine(ctx, v, nonohmic, scale, colors.nonohmic, { lineWidth: 1.5, dash: [6, 4] });
    }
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
  if (!$("txtImportPage").classList.contains("hidden")) {
    drawTxtPreview();
    return;
  }
  const result = currentDisplayResult();
  if (!result || !result.fit) return;
  if (!$("resultPage").classList.contains("hidden")) {
    drawFitChart(result.fit.series, "reviewFitCanvas");
    return;
  }
  if (!$("manualPage").classList.contains("hidden")) {
    const manualResult = state.manualDraftResult || result;
    if (manualResult?.fit?.series) drawFitChart(manualResult.fit.series, "manualFitCanvas");
    return;
  }
  const view = activeView();
  if (view === "fit") drawFitChart(result.fit.series);
  if (view === "error") drawErrorChart(result.fit.series);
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

/* ==========================================================================
   Event binding and application bootstrap
   ========================================================================== */

function bindHomeEvents() {
  $("homeChooseFileBtn").addEventListener("click", () => triggerFilePicker("fileInput"));
  $("homeTxtImportBtn").addEventListener("click", () => triggerFilePicker("txtInput"));
  $("homeImportFitpackBtn").addEventListener("click", () => triggerFilePicker("fitpackInput"));
  $("sidebarChooseFileBtn").addEventListener("click", () => triggerFilePicker("fileInput"));
  $("changeFileBtn").addEventListener("click", () => triggerFilePicker("fileInput"));
}

function bindTxtImportEvents() {
  $("txtBackHomeBtn").addEventListener("click", showHomePage);
  $("txtChooseAnotherBtn").addEventListener("click", () => triggerFilePicker("txtInput"));
  $("txtUseSelectedBtn").addEventListener("click", () => activateSelectedTxtBlock().catch(showError));
  $("txtClearSelectionBtn").addEventListener("click", () => {
    state.txtSelectedBlockIds = new Set();
    syncTxtFitRangeToSelection({ force: true });
    renderTxtBlockList();
    renderTxtDiagnostics();
    drawTxtPreview();
  });
  $("txtBlockList").addEventListener("change", (event) => {
    if (event.target.matches("[data-txt-block]")) updateTxtSelectionFromInputs();
  });
  document.querySelectorAll("[data-txt-scale]").forEach((button) => {
    button.addEventListener("click", () => {
      state.txtScale = button.dataset.txtScale || "linear";
      document.querySelectorAll("[data-txt-scale]").forEach((item) => {
        item.classList.toggle("active", item === button);
      });
      drawTxtPreview();
    });
  });
  ["txtFitVoltageMin", "txtFitVoltageMax"].forEach((id) => {
    onIfPresent(id, "input", () => {
      state.txtFitRangeTouched = true;
      drawTxtPreview();
    });
  });
  onIfPresent("txtFitFullRangeBtn", "click", () => {
    const blocks = selectedTxtBlocks();
    if (blocks.length === 1) {
      setTxtFitRangeInputs(blocks[0]);
      state.txtFitRangeBlockId = blocks[0].id;
      state.txtFitRangeTouched = false;
      drawTxtPreview();
    }
  });
  $("txtInput").addEventListener("change", async () => {
    const file = $("txtInput").files[0];
    try {
      await importTxtFile(file);
    } catch (error) {
      showError(error);
    } finally {
      $("txtInput").value = "";
    }
  });
}

function bindFitpackEvents() {
  $("fitpackInput").addEventListener("change", async () => {
    try {
      await importFitpackFile($("fitpackInput").files[0]);
    } catch (error) {
      showError(error);
    } finally {
      $("fitpackInput").value = "";
    }
  });
}

function bindDataPickerEvents() {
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
  $("fileInput").addEventListener("change", handleDataFileSelection);
  $("sheetSelect").addEventListener("change", () => {
    if (state.uploadId) inspectSelectedFile().catch(showError);
  });
  $("currentColumn").addEventListener("input", updateColumnSuggestions);
  $("voltageColumn").addEventListener("input", updateColumnSuggestions);
  $("pickerVoltageStart").addEventListener("input", () => {
    state.userVoltageOverride = true;
    $("voltageStart").value = $("pickerVoltageStart").value;
    syncGeneratedVoltageEnd();
  });
  $("pickerVoltageStep").addEventListener("input", () => {
    state.userVoltageOverride = true;
    $("voltageStep").value = $("pickerVoltageStep").value;
    syncGeneratedVoltageEnd();
  });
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
    $(id).addEventListener("input", () => handleDataRangeInput(id));
  });
}

function bindFitControlEvents() {
  $("runBtn").addEventListener("click", () => runAnalysis().catch(showError));
  $("useFitParamsBtn").addEventListener("click", () => {
    const result = currentDisplayResult();
    if (!result || !result.fit) {
      showError(new Error("Run or evaluate a fit before using fitted parameters."));
      return;
    }
    syncParamInputs(result.fit.params, result.fit.m, result.fit.diagnostics || {});
    setStatus("Manual inputs reset to the latest auto-fit result.");
  });
  $("optimizeFromParamsBtn").addEventListener("click", () => runAnalysis({ useInitialParams: true }).catch(showError));
  $("fitMode").addEventListener("change", refreshFitModeUi);
  $("scanMToggle").addEventListener("change", refreshFitModeUi);
  $("voltageMode").addEventListener("change", () => {
    state.userVoltageOverride = true;
    refreshVoltageModeUi();
    state.fixedMeasured = null;
    state.plotScale = null;
  });
  for (const control of paramControls) {
    $(control.input).addEventListener("input", scheduleLiveEvaluation);
    $(control.input).addEventListener("wheel", (event) => adjustParameterByWheel(event, control.input), {
      passive: false,
    });
  }
}

function bindRecordAndExportEvents() {
  $("openRecordFormBtn").addEventListener("click", () => {
    if (!currentDisplayResult()?.fit) {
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
  $("exportPackageBtn").addEventListener("click", exportDataPackageFromMenu);
  onIfPresent("exportComponentsCsvBtn", "click", exportComponentsCsvFromMenu);
  onIfPresent("exportComponentsXlsxBtn", "click", exportComponentsXlsxFromMenu);
  $("exportFitpackBtn").addEventListener("click", exportFitpackFromMenu);
}

function bindFlowNavigationEvents() {
  $("modelBackToDataBtn").addEventListener("click", () => {
    if (state.txtImport) showTxtImportPage();
    else if (state.dataGrid) openDataPicker();
    else showHomePage();
  });
  $("modelRunFitBtn").addEventListener("click", () => {
    syncFitControlsFromModelControls();
    runAnalysis().catch(showError);
  });
  $("reviewBackModelBtn").addEventListener("click", showModelPage);
  onIfPresent("reviewExportFitpackBtn", "click", () => {
    try {
      exportFitpack();
    } catch (error) {
      showError(error);
    }
  });
  $("reviewManualFitBtn").addEventListener("click", showManualPage);
  $("reviewAcceptFitBtn").addEventListener("click", showSavePage);
  $("acceptFitBtn").addEventListener("click", () => {
    showSavePage();
  });
  $("manualFitBtn").addEventListener("click", () => {
    showManualPage();
  });
}

function bindManualEvents() {
  $("manualBackReviewBtn").addEventListener("click", () => {
    cancelPendingManualEvaluation();
    showResultPage();
  });
  $("manualAcceptBtn").addEventListener("click", acceptManualDraft);
  $("manualHistoryList").addEventListener("click", (event) => {
    const item = event.target.closest("[data-history-id]");
    if (item) restoreManualHistory(item.dataset.historyId);
  });
  $("manualClearHistoryBtn").addEventListener("click", clearManualHistory);
  $("saveBackReviewBtn").addEventListener("click", closeSavePage);
  for (const control of manualParamControls) {
    $(control.input).addEventListener("input", () => scheduleManualLiveEvaluation(`Edit ${control.name}`));
    $(control.input).addEventListener("wheel", (event) => adjustManualParameterByWheel(event, control.input), {
      passive: false,
    });
  }
}

function bindSavePageEvents() {
  onIfPresent("saveComponentsCsvBtn", "click", exportComponentsCsvFromMenu);
  onIfPresent("saveComponentsXlsxBtn", "click", exportComponentsXlsxFromMenu);
  onIfPresent("saveFitpackBtn", "click", exportFitpackFromMenu);
  $("saveAcceptedRecordBtn").addEventListener("click", () => saveAcceptedFromPage().catch(showError));
  onIfPresent("deviceStack", "click", (event) => {
    const button = event.target.closest("[data-insert-after]");
    if (button) {
      addModifierLayer(button.dataset.insertAfter);
      return;
    }
    const layer = event.target.closest("[data-device-layer]");
    if (layer) selectDeviceLayer(layer.dataset.deviceLayer);
  });
  onIfPresent("deviceEditName", "input", (event) => updateSelectedDeviceLayer("name", event.target.value));
  onIfPresent("deviceEditThickness", "input", (event) => updateSelectedDeviceLayer("thickness_nm", event.target.value));
  onIfPresent("deviceEditAbsorption", "input", (event) => updateSelectedDeviceLayer("absorption_peak_nm", event.target.value));
  onIfPresent("deviceEditorCloseBtn", "click", closeDeviceLayerEditor);
  onIfPresent("saveAgingDays", "wheel", adjustAgingDaysByWheel, { passive: false });
}

function bindAssistantEvents() {
  $("assistantClearBtn").addEventListener("click", resetAssistantConversation);
  $("assistantSendBtn").addEventListener("click", () => sendAssistantQuestion().catch(showError));
  $("assistantQuestion").addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      sendAssistantQuestion().catch(showError);
    }
  });
  onIfPresent("reviewAssistantClearBtn", "click", resetAssistantConversation);
  onIfPresent("reviewAssistantSendBtn", "click", () => sendAssistantQuestion("reviewAssistantQuestion", "reviewAssistantSendBtn").catch(showError));
  onIfPresent("reviewAssistantQuestion", "keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      sendAssistantQuestion("reviewAssistantQuestion", "reviewAssistantSendBtn").catch(showError);
    }
  });
}

function bindChartEvents() {
  onIfPresent("reviewFitCanvas", "mousemove", (event) => showChartTooltip($("reviewFitCanvas"), event));
  onIfPresent("reviewFitCanvas", "mouseleave", hideChartTooltip);
  onIfPresent("manualFitCanvas", "mousemove", (event) => showChartTooltip($("manualFitCanvas"), event));
  onIfPresent("manualFitCanvas", "mouseleave", hideChartTooltip);
}

function bindViewEvents() {
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
  });
  window.addEventListener("resize", redrawActiveView);
}

function bindEvents() {
  bindHomeEvents();
  bindTxtImportEvents();
  bindFitpackEvents();
  bindDataPickerEvents();
  bindFitControlEvents();
  bindRecordAndExportEvents();
  bindFlowNavigationEvents();
  bindManualEvents();
  bindSavePageEvents();
  bindAssistantEvents();
  bindChartEvents();
  bindViewEvents();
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
renderDeviceStack();
toggleRecordForm(false);
initHomeParticleBackground();
initHomeFitPreview();
bindEvents();
loadFitContract().catch(() => {
  fitContract = null;
});
refreshRecords().catch(() => {
  $("recordsSummary").textContent = "No records loaded.";
});
