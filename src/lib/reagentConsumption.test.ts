import test from "node:test";
import assert from "node:assert/strict";
import {
  build30DayConsumptionSeries,
  buildBaselineConsumptionEvents,
  extractConsumptionEventsFromWorkerState,
  mergeConsumptionEvents,
  toIsoDateKey,
  type ConsumptionEvent,
} from "./reagentConsumption";

test("toIsoDateKey normalizes Date objects and ISO strings cleanly", () => {
  assert.equal(toIsoDateKey("2026-11-25T18:30:00.000Z"), "2026-11-25");
  assert.equal(toIsoDateKey("2026-11-05"), "2026-11-05");
  assert.equal(toIsoDateKey(new Date(2026, 10, 25)), "2026-11-25");
  assert.equal(toIsoDateKey(""), null);
  assert.equal(toIsoDateKey("not-a-date"), null);
});

test("build30DayConsumptionSeries produces exactly 30 chronological days ending on referenceDate", () => {
  const ref = new Date(2026, 10, 25); // 2026-11-25
  const events: ConsumptionEvent[] = [
    {
      id: "ev-1",
      date: "2026-11-25",
      reagentName: "Cobas Glucose HK Liquid",
      category: "Biochemistry",
      units: 4,
    },
    {
      id: "ev-2",
      date: "2026-11-25",
      reagentName: "Sysmex Cellpack DCL",
      category: "Hematology",
      units: 3,
    },
    {
      id: "ev-3",
      date: "2026-10-27",
      reagentName: "Abbott Alinity i Troponin-I Reagent",
      category: "Immunology",
      units: 5,
    },
    {
      id: "ev-out-of-range",
      date: "2026-09-01",
      reagentName: "Old Reagent",
      category: "Biochemistry",
      units: 99,
    },
  ];

  const { series, summary } = build30DayConsumptionSeries(events, { referenceDate: ref });

  assert.equal(series.length, 30);
  assert.equal(series[0].date, "2026-10-27");
  assert.equal(series[29].date, "2026-11-25");

  // Today aggregates both Biochemistry (4) and Hematology (3)
  assert.equal(series[29].total, 7);
  assert.equal(series[29].Biochemistry, 4);
  assert.equal(series[29].Hematology, 3);

  // First day in 30-day window has 5 units, out-of-range event is excluded
  assert.equal(series[0].total, 5);
  assert.equal(summary.total30Days, 12);
  assert.equal(summary.peakDate, "2026-11-25");
  assert.equal(summary.peakUnits, 7);
  assert.equal(summary.activeDays, 2);
});

test("build30DayConsumptionSeries filters totals accurately by category", () => {
  const ref = new Date(2026, 10, 25);
  const events: ConsumptionEvent[] = [
    {
      id: "e1",
      date: "2026-11-24",
      reagentName: "Cobas Glucose",
      category: "Biochemistry",
      units: 6,
    },
    {
      id: "e2",
      date: "2026-11-24",
      reagentName: "Sysmex Cellpack",
      category: "Hematology",
      units: 9,
    },
  ];

  const bioOnly = build30DayConsumptionSeries(events, {
    referenceDate: ref,
    category: "Biochemistry",
  });
  assert.equal(bioOnly.summary.total30Days, 6);
  assert.equal(bioOnly.series[28].total, 6);
  assert.equal(bioOnly.series[28].Biochemistry, 6);
  assert.equal(bioOnly.series[28].Hematology, 9);
});

test("buildBaselineConsumptionEvents is deterministic and covers all 30 days", () => {
  const ref = new Date(2026, 10, 25);
  const reagents = [
    { id: "r-1", name: "Glucose", category: "Biochemistry" as const },
    { id: "r-2", name: "Cellpack", category: "Hematology" as const },
  ];

  const runA = buildBaselineConsumptionEvents(reagents, ref, 30);
  const runB = buildBaselineConsumptionEvents(reagents, ref, 30);

  assert.deepEqual(runA, runB);
  assert.equal(runA.length, 60); // 2 distinct categories x 30 days

  const { series, summary } = build30DayConsumptionSeries(runA, { referenceDate: ref });
  assert.equal(series.length, 30);
  assert.ok(summary.total30Days > 0);
  assert.ok(summary.dailyAverage > 0);
  assert.ok(summary.peakUnits > 0);
});

test("extractConsumptionEventsFromWorkerState parses dispenseHistory safely and skips invalid records", () => {
  const workerPayload = {
    dispenseHistory: [
      {
        id: "disp-1",
        date: "2026-11-20T09:15:00Z",
        reagentName: "Cobas ALT",
        category: "Biochemistry",
        quantity: 2,
      },
      {
        id: "disp-invalid-qty",
        date: "2026-11-20",
        reagentName: "Zero Qty",
        category: "Hematology",
        quantity: 0,
      },
      {
        id: "disp-invalid-date",
        date: "invalid",
        reagentName: "Bad Date",
        category: "Immunology",
        quantity: 5,
      },
    ],
  };

  const extracted = extractConsumptionEventsFromWorkerState(workerPayload);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].id, "disp-1");
  assert.equal(extracted[0].date, "2026-11-20");
  assert.equal(extracted[0].units, 2);
  assert.equal(extracted[0].category, "Biochemistry");
});

test("mergeConsumptionEvents deduplicates by id and increments live today events cleanly", () => {
  const ref = new Date(2026, 10, 25);
  const baseline = buildBaselineConsumptionEvents(
    [{ id: "r-101", name: "Glucose", category: "Biochemistry" }],
    ref,
    30
  );
  const before = build30DayConsumptionSeries(baseline, { referenceDate: ref });

  const liveEvent: ConsumptionEvent = {
    id: "live-1",
    date: "2026-11-25",
    reagentId: "r-101",
    reagentName: "Glucose",
    category: "Biochemistry",
    units: 1,
    source: "live",
  };

  const merged = mergeConsumptionEvents(baseline, [liveEvent], [liveEvent]);
  const after = build30DayConsumptionSeries(merged, { referenceDate: ref });

  assert.equal(after.summary.total30Days, before.summary.total30Days + 1);
  assert.equal(after.series[29].total, before.series[29].total + 1);
});
