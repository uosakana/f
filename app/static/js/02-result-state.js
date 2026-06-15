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
    state.selectedCandidateIndex = null;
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
  state.selectedCandidateIndex = null;
}
