import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLeveyJenningsSeries,
  calculateKitUsageMetrics,
  classifyBloodUnits,
  evaluateCompetencyRecord,
  evaluateFridgeTempRange,
  evaluateOnBoardStability,
  evaluateStatSampleStatus,
  pickBestLotForDispense,
  rankInventoryLotsFefo,
} from "./clinicalOps";

test("FEFO lot ranking prioritizes earliest non-expired lot and warns when dispensing newer lot", () => {
  const now = new Date("2026-11-16T10:00:00Z");
  const inv = [
    { id: 1, name: "Glucose HK (Cobas)", lot: "LOT-NEW", expiry: "2027-06-01", lab_carts: 3, pack_size: 1 },
    { id: 2, name: "Glucose HK (Cobas)", lot: "LOT-EXP", expiry: "2026-10-01", lab_carts: 2, pack_size: 1 },
    { id: 3, name: "Glucose HK (Cobas)", lot: "LOT-OLD", expiry: "2026-12-20", lab_carts: 2, pack_size: 1 },
  ];

  const ranked = rankInventoryLotsFefo(inv, inv[0], now);
  assert.equal(ranked[0].item.lot, "LOT-OLD");
  assert.equal(ranked[2].item.lot, "LOT-EXP");

  const decision = pickBestLotForDispense(inv, inv[0], now);
  assert.equal(decision.bestLot?.lot, "LOT-OLD");
  assert.equal(decision.isUsingOldestLot, false);
  assert.ok(decision.newerLotWarningAr.includes("LOT-OLD"));
});

test("buildLeveyJenningsSeries computes Z-scores and violation counts chronologically", () => {
  const series = buildLeveyJenningsSeries(
    [
      { testName: "Glucose L1", result: 103.0, mean: 96, sd: 2, westgardStatus: "REJECT", timestamp: "Day 3" },
      { testName: "Glucose L1", result: 100.5, mean: 96, sd: 2, westgardStatus: "WARNING", timestamp: "Day 2" },
      { testName: "Glucose L1", result: 97.0, mean: 96, sd: 2, westgardStatus: "ACCEPT", timestamp: "Day 1" },
    ],
    "Glucose L1"
  );
  assert.equal(series.points.length, 3);
  assert.equal(series.points[0].label, "Day 1");
  assert.equal(series.points[0].zScore, 0.5);
  assert.equal(series.warningCount, 1);
  assert.equal(series.outOfControlCount, 1);
  assert.equal(series.maxConsecutiveSameSide, 3);
});

test("evaluateStatSampleStatus classifies ON_TRACK, WARNING (>=35m), and OVERDUE (>45m)", () => {
  const now = 1_700_000_000_000;
  const ok = evaluateStatSampleStatus({ id: 1, sampleId: "S1", test: "Troponin", createdAtMs: now - 20 * 60_000 }, now);
  assert.equal(ok.tier, "ON_TRACK");

  const warn = evaluateStatSampleStatus({ id: 2, sampleId: "S2", test: "D-Dimer", createdAtMs: now - 37 * 60_000 }, now);
  assert.equal(warn.tier, "WARNING");

  const late = evaluateStatSampleStatus({ id: 3, sampleId: "S3", test: "PT/INR", createdAtMs: now - 48 * 60_000 }, now);
  assert.equal(late.tier, "OVERDUE");
});

test("evaluateOnBoardStability flags <=3d expiring and expired opened vials", () => {
  const now = new Date("2026-11-16T00:00:00Z");
  const active = evaluateOnBoardStability({ id: 1, reagentName: "Trig", openedAt: "2026-11-10", stabilityDays: 28 }, now);
  assert.equal(active.status, "ACTIVE");
  assert.equal(active.remainingDays, 22);

  const soon = evaluateOnBoardStability({ id: 2, reagentName: "TSH", openedAt: "2026-11-05", stabilityDays: 14 }, now);
  assert.equal(soon.status, "EXPIRING_SOON");
  assert.equal(soon.remainingDays, 3);

  const expired = evaluateOnBoardStability({ id: 3, reagentName: "CK-MB", openedAt: "2026-10-01", stabilityDays: 14 }, now);
  assert.equal(expired.status, "EXPIRED");
});

test("classifyBloodUnits flags <=5d expiry urgency and expired units", () => {
  const now = new Date("2026-11-16T00:00:00Z");
  const summary = classifyBloodUnits(
    [
      { id: 1, unitId: "W100", aboRh: "O+", expiry: "2026-11-19", crossmatchStatus: "Compatible" },
      { id: 2, unitId: "W101", aboRh: "A-", expiry: "2026-12-10", crossmatchStatus: "Pending" },
      { id: 3, unitId: "W102", aboRh: "B+", expiry: "2026-11-14", crossmatchStatus: "Quarantine" },
    ],
    now
  );
  assert.equal(summary.expiringSoonCount, 1);
  assert.equal(summary.expiredCount, 1);
  assert.equal(summary.compatibleCount, 1);
});

test("calculateKitUsageMetrics computes expected tests, utilization % and waste %", () => {
  const metrics = calculateKitUsageMetrics(
    [{ id: 1, name: "Cobas Glucose", barcode: "B1", tests_per_kit: 200 }],
    [{ itemId: 1, qty: 2 }],
    { "Cobas Glucose": 320 },
    { "Cobas Glucose": 20 }
  );
  assert.equal(metrics.totalExpectedTests, 400);
  assert.equal(metrics.overallUtilizationPct, 80);
  assert.equal(metrics.overallWastePct, 15);
});

test("evaluateFridgeTempRange detects 2-8C and freezer deviations", () => {
  assert.equal(evaluateFridgeTempRange("Core #1", "2°C - 8°C", "4.5 °C").inRange, true);
  assert.equal(evaluateFridgeTempRange("Core #1", "2°C - 8°C", "11.2 °C").inRange, false);
  assert.equal(evaluateFridgeTempRange("FFP Freezer", "أقل من -30°C", "-32.0 °C").inRange, true);
  assert.equal(evaluateFridgeTempRange("FFP Freezer", "أقل من -30°C", "-18.0 °C").inRange, false);
});

test("evaluateCompetencyRecord tracks 6 CAP elements and <=30d expiry warnings", () => {
  const now = new Date("2026-11-16T00:00:00Z");
  const eval1 = evaluateCompetencyRecord(
    {
      directObservation: true,
      recordReview: true,
      ptBlindSamples: true,
      writtenKnowledge: true,
      preventiveMaint: false,
      safetyCompliance: true,
    },
    "2026-12-01",
    now
  );
  assert.equal(eval1.completedCount, 5);
  assert.equal(eval1.isExpiringSoon, true);
  assert.equal(eval1.isComplete, false);
});
