/* TechnoLabs Pro — KPI Visual Threshold Evaluation Engine */
(function (globalScope) {
  "use strict";

  var DEFAULT_SIGNIFICANT_SHORTFALL_PCT = 5;

  function roundTo(value, decimals) {
    var factor = Math.pow(10, decimals);
    return Math.round(value * factor) / factor;
  }

  function evaluateKpiThreshold(item, significantShortfallPct) {
    var actual = typeof item.actual === "number" ? item.actual : parseFloat(String(item.actual));
    var target = typeof item.target === "number" ? item.target : parseFloat(String(item.target));
    var dir = item.dir === "min" ? "min" : "max";
    var thresholdPct =
      typeof significantShortfallPct === "number" && isFinite(significantShortfallPct) && significantShortfallPct > 0
        ? significantShortfallPct
        : DEFAULT_SIGNIFICANT_SHORTFALL_PCT;

    if (!isFinite(actual) || !isFinite(target)) {
      return {
        status: "on_target",
        isAchieved: true,
        isSignificantlyBelowTarget: false,
        shortfallPct: 0,
        absoluteDelta: 0,
        thresholdPct: thresholdPct,
        symbol: "✓",
        labelAr: "مطابق للمستهدف",
        shortLabelEn: "On Target"
      };
    }

    var isAchieved = dir === "min" ? actual <= target : actual >= target;
    var absoluteDelta = roundTo(actual - target, 2);

    if (isAchieved) {
      return {
        status: "on_target",
        isAchieved: true,
        isSignificantlyBelowTarget: false,
        shortfallPct: 0,
        absoluteDelta: absoluteDelta,
        thresholdPct: thresholdPct,
        symbol: "✓",
        labelAr: "مطابق للمستهدف",
        shortLabelEn: "On Target"
      };
    }

    var rawGap = dir === "min" ? actual - target : target - actual;
    var rawShortfallPct = target !== 0 ? (rawGap / Math.abs(target)) * 100 : rawGap * 100;
    var shortfallPct = roundTo(Math.max(0, rawShortfallPct), 1);
    var isSignificantlyBelowTarget = rawShortfallPct >= thresholdPct - 1e-9;

    if (isSignificantlyBelowTarget) {
      return {
        status: "critical",
        isAchieved: false,
        isSignificantlyBelowTarget: true,
        shortfallPct: shortfallPct,
        absoluteDelta: absoluteDelta,
        thresholdPct: thresholdPct,
        symbol: "✖",
        labelAr: "دون المستهدف بشكل حرج",
        shortLabelEn: "Critical Shortfall"
      };
    }

    return {
      status: "warning",
      isAchieved: false,
      isSignificantlyBelowTarget: false,
      shortfallPct: shortfallPct,
      absoluteDelta: absoluteDelta,
      thresholdPct: thresholdPct,
      symbol: "▲",
      labelAr: "أقل من المستهدف",
      shortLabelEn: "Below Target"
    };
  }

  function summarizeKpiThresholds(kpis, significantShortfallPct) {
    var onTargetCount = 0;
    var warningCount = 0;
    var criticalCount = 0;
    var list = Array.isArray(kpis) ? kpis : [];

    for (var i = 0; i < list.length; i += 1) {
      var res = evaluateKpiThreshold(list[i], significantShortfallPct);
      if (res.status === "critical") criticalCount += 1;
      else if (res.status === "warning") warningCount += 1;
      else onTargetCount += 1;
    }

    return {
      total: list.length,
      onTargetCount: onTargetCount,
      warningCount: warningCount,
      criticalCount: criticalCount
    };
  }

  function getCellVisualConfig(evaluation) {
    if (evaluation.status === "critical") {
      return {
        cellClass: "kpi-cell-critical",
        inputClass: "kpi-input-critical",
        indicatorClass: "kpi-indicator-critical",
        indicatorText: evaluation.symbol + " " + evaluation.labelAr + " (-" + evaluation.shortfallPct + "%)"
      };
    }
    if (evaluation.status === "warning") {
      return {
        cellClass: "kpi-cell-warning",
        inputClass: "kpi-input-warning",
        indicatorClass: "kpi-indicator-warning",
        indicatorText: evaluation.symbol + " " + evaluation.labelAr + " (-" + evaluation.shortfallPct + "%)"
      };
    }
    return {
      cellClass: "kpi-cell-on-target",
      inputClass: "kpi-input-on-target",
      indicatorClass: "kpi-indicator-on-target",
      indicatorText: evaluation.symbol + " " + evaluation.labelAr
    };
  }

  globalScope.TechnoLabKpiThreshold = {
    DEFAULT_SIGNIFICANT_SHORTFALL_PCT: DEFAULT_SIGNIFICANT_SHORTFALL_PCT,
    evaluateKpiThreshold: evaluateKpiThreshold,
    summarizeKpiThresholds: summarizeKpiThresholds,
    getCellVisualConfig: getCellVisualConfig
  };
})(typeof window !== "undefined" ? window : globalThis);
