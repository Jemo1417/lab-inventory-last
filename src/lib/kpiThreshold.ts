export type KpiThresholdDirection = "min" | "max";
export type KpiThresholdStatus = "on_target" | "warning" | "critical";

export interface KpiThresholdInput {
  actual: number | string;
  target: number | string;
  dir?: KpiThresholdDirection;
}

export interface KpiThresholdEvaluation {
  status: KpiThresholdStatus;
  isAchieved: boolean;
  isSignificantlyBelowTarget: boolean;
  shortfallPct: number;
  absoluteDelta: number;
  thresholdPct: number;
  symbol: "✓" | "▲" | "✖";
  labelAr: string;
  shortLabelEn: string;
}

export interface KpiThresholdSummary {
  total: number;
  onTargetCount: number;
  warningCount: number;
  criticalCount: number;
}

export const DEFAULT_SIGNIFICANT_SHORTFALL_PCT = 5;

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Evaluates a KPI actual reading against its defined target and direction.
 *
 * - For `dir === "max"` (higher is better, e.g. >= 90%):
 *   shortfallPct = ((target - actual) / |target|) * 100 when actual < target.
 * - For `dir === "min"` (lower is better, e.g. <= 2.0%):
 *   shortfallPct = ((actual - target) / |target|) * 100 when actual > target.
 *
 * When shortfallPct >= significantShortfallPct, status is "critical"
 * (actual performance falls significantly below target -> red cell highlight).
 */
export function evaluateKpiThreshold(
  input: KpiThresholdInput,
  significantShortfallPct: number = DEFAULT_SIGNIFICANT_SHORTFALL_PCT
): KpiThresholdEvaluation {
  const actual = typeof input.actual === "number" ? input.actual : parseFloat(String(input.actual));
  const target = typeof input.target === "number" ? input.target : parseFloat(String(input.target));
  const dir: KpiThresholdDirection = input.dir === "min" ? "min" : "max";
  const thresholdPct =
    Number.isFinite(significantShortfallPct) && significantShortfallPct > 0
      ? significantShortfallPct
      : DEFAULT_SIGNIFICANT_SHORTFALL_PCT;

  if (!Number.isFinite(actual) || !Number.isFinite(target)) {
    return {
      status: "on_target",
      isAchieved: true,
      isSignificantlyBelowTarget: false,
      shortfallPct: 0,
      absoluteDelta: 0,
      thresholdPct,
      symbol: "✓",
      labelAr: "مطابق للمستهدف",
      shortLabelEn: "On Target",
    };
  }

  const isAchieved = dir === "min" ? actual <= target : actual >= target;
  const absoluteDelta = roundTo(actual - target, 2);

  if (isAchieved) {
    return {
      status: "on_target",
      isAchieved: true,
      isSignificantlyBelowTarget: false,
      shortfallPct: 0,
      absoluteDelta,
      thresholdPct,
      symbol: "✓",
      labelAr: "مطابق للمستهدف",
      shortLabelEn: "On Target",
    };
  }

  const rawGap = dir === "min" ? actual - target : target - actual;
  const rawShortfallPct =
    target !== 0 ? (rawGap / Math.abs(target)) * 100 : rawGap * 100;
  const shortfallPct = roundTo(Math.max(0, rawShortfallPct), 1);

  const isSignificantlyBelowTarget = rawShortfallPct >= thresholdPct - 1e-9;

  if (isSignificantlyBelowTarget) {
    return {
      status: "critical",
      isAchieved: false,
      isSignificantlyBelowTarget: true,
      shortfallPct,
      absoluteDelta,
      thresholdPct,
      symbol: "✖",
      labelAr: "دون المستهدف بشكل حرج",
      shortLabelEn: "Critical Shortfall",
    };
  }

  return {
    status: "warning",
    isAchieved: false,
    isSignificantlyBelowTarget: false,
    shortfallPct,
    absoluteDelta,
    thresholdPct,
    symbol: "▲",
    labelAr: "أقل من المستهدف",
    shortLabelEn: "Below Target",
  };
}

export function summarizeKpiThresholds(
  kpis: readonly KpiThresholdInput[],
  significantShortfallPct: number = DEFAULT_SIGNIFICANT_SHORTFALL_PCT
): KpiThresholdSummary {
  let onTargetCount = 0;
  let warningCount = 0;
  let criticalCount = 0;

  for (const item of kpis) {
    const res = evaluateKpiThreshold(item, significantShortfallPct);
    if (res.status === "critical") criticalCount += 1;
    else if (res.status === "warning") warningCount += 1;
    else onTargetCount += 1;
  }

  return {
    total: kpis.length,
    onTargetCount,
    warningCount,
    criticalCount,
  };
}
