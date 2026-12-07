import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LOT_SAMPLE_ROWS,
  MIN_LOT_SAMPLE_ROWS,
  MAX_LOT_SAMPLE_ROWS,
  evaluateLotSampleRow,
  evaluateAverageAcceptance,
  evaluateLotBatch,
  computeNextRowCount,
  parseCustomRowDelta,
  removeSampleRowAt,
  buildLotExcelFormulaBounds,
  LOT_DRAFT_AUTOSAVE_MS,
  LOT_DRAFT_STORAGE_KEY,
  clearLotDraftFromStorage,
  computeLotDraftFingerprint,
  hasMeaningfulLotDraftData,
  loadLotDraftFromStorage,
  parseLotDraft,
  saveLotDraftToStorage,
  shouldShowRestoreDraftButton,
  type LotDraftPayload,
  type MinimalKeyValueStorage,
} from "./lotVerificationRows";

test("computeNextRowCount adds rows beyond 6 and clamps at MAX_LOT_SAMPLE_ROWS", () => {
  assert.equal(DEFAULT_LOT_SAMPLE_ROWS, 6);
  assert.deepEqual(computeNextRowCount(6, 1), { nextCount: 7, added: 1, clamped: false });
  assert.deepEqual(computeNextRowCount(7, 5), { nextCount: 12, added: 5, clamped: false });
  assert.deepEqual(computeNextRowCount(48, 5), {
    nextCount: MAX_LOT_SAMPLE_ROWS,
    added: 2,
    clamped: true,
  });
  assert.deepEqual(computeNextRowCount(MAX_LOT_SAMPLE_ROWS, 1), {
    nextCount: MAX_LOT_SAMPLE_ROWS,
    added: 0,
    clamped: true,
  });
  assert.deepEqual(computeNextRowCount(6, -2), {
    nextCount: MIN_LOT_SAMPLE_ROWS,
    added: 0,
    clamped: true,
  });
});

test("evaluateLotBatch accurately computes Average Difference Percent and PASS status across >6 rows", () => {
  const rows = [
    { previous: 100, newVal: 102 },
    { previous: 100, newVal: 104 },
    { previous: 100, newVal: 98 },
    { previous: 100, newVal: 101 },
    { previous: 100, newVal: 99 },
    { previous: 100, newVal: 103 },
    // Rows 7 and 8 beyond the initial 6
    { previous: 100, newVal: 105 },
    { previous: 100, newVal: 104 },
  ];

  const summary = evaluateLotBatch(rows, {
    testType: "quant",
    allowedPct: 10,
    allowedAbs: null,
  });

  assert.equal(summary.totalRows, 8);
  assert.equal(summary.evaluatedCount, 8);
  assert.equal(summary.passedCount, 8);
  assert.equal(summary.failedCount, 0);
  assert.equal(summary.averageAccepted, true);
  assert.equal(summary.overallStatus, "PASS");
  assert.equal(summary.avgPrevious, 100);
  assert.equal(summary.avgNew, 102);
  // Sum of diffs: +2 +4 -2 +1 -1 +3 +5 +4 = +16 => avg +2.0
  assert.ok(summary.avgDiffUnits !== null);
  assert.ok(Math.abs(summary.avgDiffUnits - 2) < 1e-9);
  assert.ok(summary.avgDiffPercent !== null);
  assert.ok(Math.abs(summary.avgDiffPercent - 2) < 1e-9);
});

test("evaluateLotBatch drives overallStatus from Average Difference Percent compliance with acceptance criteria", () => {
  // Average = (5 + 7 + 18) / 3 = +10.00% <= ±15% => PASS even though sample 3 is +18%
  const avgWithinCriteria = evaluateLotBatch(
    [
      { previous: 100, newVal: 105 },
      { previous: 100, newVal: 107 },
      { previous: 100, newVal: 118 },
    ],
    { testType: "quant", allowedPct: 15, allowedAbs: null }
  );
  assert.equal(avgWithinCriteria.evaluatedCount, 3);
  assert.equal(avgWithinCriteria.failedCount, 1);
  assert.ok(avgWithinCriteria.avgDiffPercent !== null);
  assert.ok(Math.abs(avgWithinCriteria.avgDiffPercent - 10) < 1e-9);
  assert.equal(avgWithinCriteria.averageAccepted, true);
  assert.equal(avgWithinCriteria.overallStatus, "PASS");

  // Average = (16 + 18 + 20 + 14 + 17 + 19 + 22) / 7 = +18.00% > ±15% => FAIL
  const avgExceedsCriteria = evaluateLotBatch(
    [
      { previous: 100, newVal: 116 },
      { previous: 100, newVal: 118 },
      { previous: 100, newVal: 120 },
      { previous: 100, newVal: 114 },
      { previous: 100, newVal: 117 },
      { previous: 100, newVal: 119 },
      { previous: 100, newVal: 122 },
    ],
    { testType: "quant", allowedPct: 15, allowedAbs: null }
  );
  assert.equal(avgExceedsCriteria.evaluatedCount, 7);
  assert.ok(avgExceedsCriteria.avgDiffPercent !== null);
  assert.ok(Math.abs(avgExceedsCriteria.avgDiffPercent - 18) < 1e-9);
  assert.equal(avgExceedsCriteria.averageAccepted, false);
  assert.equal(avgExceedsCriteria.overallStatus, "FAIL");

  // Negative average exceeding ±15% also fails
  assert.equal(
    evaluateAverageAcceptance(-16.2, -16.2, { testType: "quant", allowedPct: 15, allowedAbs: null }),
    false
  );
  // Dual rule: exceeds % but within absolute TEa passes
  assert.equal(
    evaluateAverageAcceptance(18, 0.15, { testType: "quant", allowedPct: 10, allowedAbs: 0.2 }),
    true
  );
  // Empty batch returns PENDING
  const emptySummary = evaluateLotBatch(
    [{ previous: "", newVal: "" }],
    { testType: "quant", allowedPct: 15, allowedAbs: null }
  );
  assert.equal(emptySummary.averageAccepted, null);
  assert.equal(emptySummary.overallStatus, "PENDING");
});

test("evaluateLotSampleRow supports absolute TEa fallback and qualitative concordance", () => {
  const absPass = evaluateLotSampleRow(
    { previous: 1.0, newVal: 1.15 },
    { testType: "quant", allowedPct: 10, allowedAbs: 0.2 },
    7
  );
  assert.equal(absPass.accepted, true);
  assert.equal(absPass.sn, 7);

  const qualPass = evaluateLotSampleRow(
    { previous: 0, newVal: 0 },
    { testType: "qual", allowedPct: null, allowedAbs: null },
    8
  );
  assert.equal(qualPass.accepted, true);

  const qualFail = evaluateLotSampleRow(
    { previous: 0, newVal: 1 },
    { testType: "qual", allowedPct: null, allowedAbs: null },
    9
  );
  assert.equal(qualFail.accepted, false);

  const emptyRow = evaluateLotSampleRow(
    { previous: "", newVal: "" },
    { testType: "quant", allowedPct: 15, allowedAbs: null },
    10
  );
  assert.equal(emptyRow.isComplete, false);
  assert.equal(emptyRow.accepted, null);
});

test("removeSampleRowAt removes rows beyond initial 6 and preserves remaining values", () => {
  const rows = Array.from({ length: 8 }, (_, idx) => ({ id: `S-${idx + 1}` }));

  // Cannot remove within initial 6 rows
  const blocked = removeSampleRowAt(rows, 6);
  assert.equal(blocked.removed, false);
  assert.equal(blocked.rows.length, 8);

  // Removing row 7 keeps row 8 at position 7
  const removed7 = removeSampleRowAt(rows, 7);
  assert.equal(removed7.removed, true);
  assert.equal(removed7.rows.length, 7);
  assert.equal(removed7.rows[6].id, "S-8");
});

test("buildLotExcelFormulaBounds scales Excel ranges dynamically for larger batches", () => {
  assert.deepEqual(buildLotExcelFormulaBounds(6), {
    rowCount: 6,
    startRow: 19,
    endRow: 24,
    rangeF: "F19:F24",
    rangeG: "G19:G24",
    rangeH: "H19:H24",
  });

  assert.deepEqual(buildLotExcelFormulaBounds(12), {
    rowCount: 12,
    startRow: 19,
    endRow: 30,
    rangeF: "F19:F30",
    rangeG: "G19:G30",
    rangeH: "H19:H30",
  });
});

test("parseCustomRowDelta supports ASCII and Arabic-Indic counts and enforces max limit", () => {
  assert.deepEqual(parseCustomRowDelta("4", 6), { valid: true, delta: 4, remaining: 44 });
  assert.deepEqual(parseCustomRowDelta("١٢", 6), { valid: true, delta: 12, remaining: 44 });
  assert.deepEqual(parseCustomRowDelta("20", 45), { valid: true, delta: 5, remaining: 5 });
  assert.deepEqual(parseCustomRowDelta("0", 6), { valid: false, delta: 0, remaining: 44, reason: "INVALID" });
  assert.deepEqual(parseCustomRowDelta("-3", 6), { valid: false, delta: 0, remaining: 44, reason: "INVALID" });
  assert.deepEqual(parseCustomRowDelta("abc", 6), { valid: false, delta: 0, remaining: 44, reason: "INVALID" });
  assert.deepEqual(parseCustomRowDelta("2", MAX_LOT_SAMPLE_ROWS), {
    valid: false,
    delta: 0,
    remaining: 0,
    reason: "AT_MAX",
  });
});


function createMemoryStorage(): MinimalKeyValueStorage {
  const store = new Map<string, string>();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };
}

test("Lot-to-Lot draft helpers enforce 30s interval, ignore blank forms, and persist/restore unsaved data", () => {
  assert.equal(LOT_DRAFT_AUTOSAVE_MS, 30_000);
  assert.equal(LOT_DRAFT_STORAGE_KEY, "technolabs_lot_draft_v1");

  const storage = createMemoryStorage();
  const blankDraft: LotDraftPayload = {
    version: 1,
    savedAt: "2026-11-26T15:00:00.000Z",
    meta: { curReag: "Trig 2", newReag: "Trig 2", tech: "Saqer asiri" },
    rowCount: 6,
    rows: Array.from({ length: 6 }, () => ({
      date: "",
      sampleId: "",
      previous: "",
      newVal: "",
      initials: "",
      supervisorReview: "",
    })),
  };

  assert.equal(hasMeaningfulLotDraftData(blankDraft), false);
  assert.equal(saveLotDraftToStorage(storage, blankDraft).saved, false);
  assert.equal(shouldShowRestoreDraftButton(loadLotDraftFromStorage(storage)), false);

  const filledDraft: LotDraftPayload = {
    ...blankDraft,
    meta: { ...blankDraft.meta, curLot: "OLD-77", newLot: "NEW-88" },
    rowCount: 7,
    rows: [
      ...blankDraft.rows.slice(0, 6),
      {
        date: "2026-11-26",
        sampleId: "S-700",
        previous: "100",
        newVal: "106",
        initials: "JA",
        supervisorReview: "OK",
        diffUnit: "6.00 mg/dL",
        diffPercent: "6.00%",
        accepted: "Y",
      },
    ],
    comparisons: {
      evaluatedCount: 1,
      avgPrevious: "100.00",
      avgNew: "106.00",
      avgDiffUnit: "+6.00 mg/dL",
      avgDiffPercent: "+6.00%",
      avgBadge: "PASS (Y)",
      criteriaSummary: "|6.00%| ≤ ± 15%",
      finalDecision: "ACCEPTABLE ✓",
    },
  };

  assert.notEqual(computeLotDraftFingerprint(blankDraft), computeLotDraftFingerprint(filledDraft));
  assert.equal(
    computeLotDraftFingerprint(filledDraft),
    computeLotDraftFingerprint({ ...filledDraft, savedAt: "2026-11-27T01:00:00.000Z" })
  );

  const savedRes = saveLotDraftToStorage(storage, filledDraft);
  assert.equal(savedRes.saved, true);

  const loaded = loadLotDraftFromStorage(storage);
  assert.ok(loaded);
  assert.equal(shouldShowRestoreDraftButton(loaded), true);
  assert.equal(loaded.rowCount, 7);
  assert.equal(loaded.meta.curLot, "OLD-77");
  assert.equal(loaded.rows[6].newVal, "106");
  assert.equal(loaded.rows[6].diffPercent, "6.00%");
  assert.equal(loaded.comparisons?.avgDiffPercent, "+6.00%");
  assert.equal(loaded.comparisons?.finalDecision, "ACCEPTABLE ✓");

  // Clearing after official archive save hides the Restore Draft button
  clearLotDraftFromStorage(storage);
  assert.equal(loadLotDraftFromStorage(storage), null);
  assert.equal(shouldShowRestoreDraftButton(loadLotDraftFromStorage(storage)), false);

  // Corrupt JSON does not throw
  assert.equal(parseLotDraft("{broken-json"), null);
});

