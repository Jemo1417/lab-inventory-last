import test from "node:test";
import assert from "node:assert/strict";
import {
  build30DayCriticalTrendsSeries,
  isCriticalResultSlaBreached,
  parseCriticalResultDateKey,
  summarize30DayCriticalTrends,
  type RawCriticalResult,
} from "./criticalTrends";

test("build30DayCriticalTrendsSeries always produces exactly 30 consecutive days and flags threshold breaches", () => {
  const refDate = new Date("2026-11-20T12:00:00Z");
  const series = build30DayCriticalTrendsSeries({
    referenceDate: refDate,
    thresholdLimit: 5,
    includeClinicalBaseline: true,
  });

  assert.equal(series.length, 30);
  assert.equal(series[29].dateKey, "2026-11-20");
  assert.equal(series[0].dateKey, "2026-10-22");

  const summary = summarize30DayCriticalTrends(series);
  assert.equal(summary.thresholdLimit, 5);
  assert.ok(summary.exceededDaysCount >= 5);
  assert.ok(summary.exceededDays.every((d) => d.totalCritical > 5 && d.exceededLimit === true && d.severity === "breach"));
  assert.equal(summary.peakDay?.totalCritical, 8);
});

test("lowering thresholdLimit dynamically increases exceeded days count and excessCount", () => {
  const refDate = new Date("2026-11-20T12:00:00Z");
  const seriesAt5 = build30DayCriticalTrendsSeries({ referenceDate: refDate, thresholdLimit: 5 });
  const seriesAt3 = build30DayCriticalTrendsSeries({ referenceDate: refDate, thresholdLimit: 3 });

  const sum5 = summarize30DayCriticalTrends(seriesAt5);
  const sum3 = summarize30DayCriticalTrends(seriesAt3);

  assert.ok(sum3.exceededDaysCount > sum5.exceededDaysCount);
  for (const day of sum3.exceededDays) {
    assert.equal(day.excessCount, day.totalCritical - 3);
  }
});

test("live criticalResults records merge accurately into their exact calendar day and detect SLA breaches", () => {
  const refDate = new Date("2026-11-20T12:00:00Z");
  const todayMs = new Date("2026-11-20T10:00:00Z").getTime();
  const liveRecords: RawCriticalResult[] = [
    {
      id: 1,
      patient: "MRN-901",
      test: "K+ = 7.2 mmol/L",
      createdAtMs: todayMs,
      slaMinutes: 15,
      acknowledgedAt: new Date(todayMs + 25 * 60 * 1000).toISOString(), // 25m -> SLA breach
    },
    {
      id: 2,
      patient: "MRN-902",
      test: "Troponin-I = 1.9 ng/mL",
      time: "20/11/2026, 10:30:00",
      slaMinutes: 15,
      acknowledgedAt: "2026-11-20T10:35:00Z",
    },
    {
      id: 3,
      patient: "MRN-903",
      test: "Hb = 5.4 g/dL",
      time: "2026-11-20 11:00",
    },
    {
      id: 4,
      patient: "MRN-904",
      test: "INR = 6.3",
      time: "2026-11-20 11:15",
    },
  ];

  assert.equal(parseCriticalResultDateKey(liveRecords[1]), "2026-11-20");
  assert.equal(isCriticalResultSlaBreached(liveRecords[0], refDate.getTime()), true);

  const liveOnlySeries = build30DayCriticalTrendsSeries({
    liveRecords,
    referenceDate: refDate,
    thresholdLimit: 3,
    includeClinicalBaseline: false,
  });

  const todayBucket = liveOnlySeries[29];
  assert.equal(todayBucket.dateKey, "2026-11-20");
  assert.equal(todayBucket.liveCount, 4);
  assert.equal(todayBucket.totalCritical, 4);
  assert.equal(todayBucket.exceededLimit, true);
  assert.equal(todayBucket.excessCount, 1);
  assert.equal(todayBucket.slaBreaches, 1);
  assert.ok(todayBucket.sampleAnalytes.includes("K+ = 7.2 mmol/L"));
});
