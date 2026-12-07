import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SIGNIFICANT_SHORTFALL_PCT,
  evaluateKpiThreshold,
  summarizeKpiThresholds,
} from "./kpiThreshold";

test("evaluates max-direction KPIs across on-target, warning, and critical red thresholds", () => {
  const onTarget = evaluateKpiThreshold({ actual: 95.6, target: 90, dir: "max" });
  assert.equal(onTarget.status, "on_target");
  assert.equal(onTarget.isAchieved, true);
  assert.equal(onTarget.isSignificantlyBelowTarget, false);
  assert.equal(onTarget.shortfallPct, 0);

  // 88 vs 90 => 2.22% below target (< 5% default threshold) => warning
  const warning = evaluateKpiThreshold({ actual: 88, target: 90, dir: "max" });
  assert.equal(warning.status, "warning");
  assert.equal(warning.isAchieved, false);
  assert.equal(warning.isSignificantlyBelowTarget, false);
  assert.equal(warning.shortfallPct, 2.2);

  // 83.5 vs 90 => 7.22% below target (>= 5%) => critical red
  const critical = evaluateKpiThreshold({ actual: 83.5, target: 90, dir: "max" });
  assert.equal(critical.status, "critical");
  assert.equal(critical.isAchieved, false);
  assert.equal(critical.isSignificantlyBelowTarget, true);
  assert.equal(critical.shortfallPct, 7.2);

  // Exact 5% boundary: 85.5 vs 90 => exactly 5.0% shortfall => critical red
  const boundary = evaluateKpiThreshold({ actual: 85.5, target: 90, dir: "max" }, 5);
  assert.equal(boundary.status, "critical");
  assert.equal(boundary.isSignificantlyBelowTarget, true);
});

test("evaluates min-direction KPIs (lower is better) accurately", () => {
  // Sample rejection rate <= 2.0%
  const pass = evaluateKpiThreshold({ actual: 1.1, target: 2.0, dir: "min" });
  assert.equal(pass.status, "on_target");
  assert.equal(pass.isAchieved, true);

  // 2.05 vs 2.0 => 2.5% overrun (< 5%) => warning
  const warning = evaluateKpiThreshold({ actual: 2.05, target: 2.0, dir: "min" });
  assert.equal(warning.status, "warning");
  assert.equal(warning.isSignificantlyBelowTarget, false);
  assert.equal(warning.shortfallPct, 2.5);

  // ER hemolysis 2.1 vs 1.5 => 40.0% overrun (>= 5%) => critical red
  const critical = evaluateKpiThreshold({ actual: 2.1, target: 1.5, dir: "min" });
  assert.equal(critical.status, "critical");
  assert.equal(critical.isSignificantlyBelowTarget, true);
  assert.equal(critical.shortfallPct, 40);
});

test("reclassifies borderline KPIs when custom significance threshold changes", () => {
  // 83.5 vs 90 => 7.2% shortfall
  assert.equal(evaluateKpiThreshold({ actual: 83.5, target: 90, dir: "max" }, 5).status, "critical");
  assert.equal(evaluateKpiThreshold({ actual: 83.5, target: 90, dir: "max" }, 10).status, "warning");
  assert.equal(evaluateKpiThreshold({ actual: 83.5, target: 90, dir: "max" }, 3).status, "critical");
});

test("handles edge cases (target = 0, string inputs, invalid numbers) safely", () => {
  const zeroTargetPass = evaluateKpiThreshold({ actual: 0, target: 0, dir: "min" });
  assert.equal(zeroTargetPass.status, "on_target");

  const zeroTargetFail = evaluateKpiThreshold({ actual: 0.2, target: 0, dir: "min" });
  assert.equal(zeroTargetFail.status, "critical");

  const stringInputs = evaluateKpiThreshold({ actual: "75", target: "95", dir: "max" });
  assert.equal(stringInputs.status, "critical");
  assert.equal(stringInputs.shortfallPct, 21.1);

  const invalid = evaluateKpiThreshold({ actual: "abc", target: 90, dir: "max" });
  assert.equal(invalid.status, "on_target");
  assert.equal(invalid.thresholdPct, DEFAULT_SIGNIFICANT_SHORTFALL_PCT);
});

test("summarizes counts of on-target, warning, and critical KPIs", () => {
  const summary = summarizeKpiThresholds([
    { actual: 99, target: 95, dir: "max" },
    { actual: 96.5, target: 98, dir: "max" }, // -1.5% warning
    { actual: 83.5, target: 90, dir: "max" }, // -7.2% critical
    { actual: 2.1, target: 1.5, dir: "min" }, // -40% critical
  ]);
  assert.equal(summary.total, 4);
  assert.equal(summary.onTargetCount, 1);
  assert.equal(summary.warningCount, 1);
  assert.equal(summary.criticalCount, 2);
});
