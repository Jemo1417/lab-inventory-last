import test from "node:test";
import assert from "node:assert/strict";
import {
  build12MonthQualityTrendsSeries,
  summarize12MonthQualityTrends,
} from "./monthlyKpiTrends";

test("build12MonthQualityTrendsSeries returns exactly 12 chronological months crossing year boundary", () => {
  const refDate = new Date("2026-03-18T10:00:00Z");
  const series = build12MonthQualityTrendsSeries({
    referenceDate: refDate,
    includeClinicalBaseline: true,
  });

  assert.equal(series.length, 12);
  assert.equal(series[0].monthKey, "2025-04");
  assert.equal(series[11].monthKey, "2026-03");
  assert.equal(series[0].shortLabel, "04/25");
  assert.equal(series[11].shortLabel, "03/26");
  assert.equal(series[11].monthIndex, 12);

  for (let i = 1; i < series.length; i += 1) {
    assert.ok(series[i].monthKey > series[i - 1].monthKey);
  }
});

test("build12MonthQualityTrendsSeries overlays live KPI actuals & previous values on latest two months", () => {
  const refDate = new Date("2026-12-06T12:00:00Z");
  const series = build12MonthQualityTrendsSeries({
    referenceDate: refDate,
    includeClinicalBaseline: true,
    kpis: [
      { code: "KPI-01", dir: "min", target: 2.0, prev: 1.8, actual: 0.9 },
      { code: "KPI-04", dir: "max", target: 98.0, prev: 97.2, actual: 99.1 },
      { code: "KPI-07", dir: "max", target: 90.0, prev: 88.0, actual: 94.5 },
      { code: "KPI-08", dir: "max", target: 95.0, prev: 96.2, actual: 99.4 },
    ],
    capaLogs: [
      { id: 1, date: "2026-10-12", status: "مفتوح" },
      { id: 2, date: "2026-10-20", status: "مغلق ومعتمد ✓" },
      { id: 3, date: "2026-12-02", status: "مغلق ومعتمد ✓" },
    ],
    criticalResults: [
      { id: 9, test: "K+ 6.9", createdAtMs: Date.parse("2026-12-05T09:00:00Z"), acknowledgedAt: "2026-12-05T09:05:00Z" },
    ],
  });

  const latest = series[11]; // 2026-12
  const prev = series[10]; // 2026-11
  const oct = series[9]; // 2026-10

  assert.equal(latest.monthKey, "2026-12");
  assert.equal(latest.overallCompliancePct, 100);
  assert.equal(latest.specimenRejectionPct, 0.9);
  assert.equal(latest.qcPassRatePct, 99.1);
  assert.equal(latest.tatCompliancePct, 94.5);
  assert.equal(latest.slaRatePct, 99.4);
  assert.equal(latest.capaClosedCount, 1);
  assert.equal(latest.capaOpenCount, 0);
  assert.equal(latest.meetsComplianceTarget, true);
  assert.equal(latest.hasLiveData, true);

  assert.equal(prev.monthKey, "2026-11");
  // KPI-01 & KPI-08 met target in prev, KPI-04 & KPI-07 missed => 2/4 = 50%
  assert.equal(prev.overallCompliancePct, 50);
  assert.equal(prev.specimenRejectionPct, 1.8);
  assert.equal(prev.qcPassRatePct, 97.2);
  assert.equal(prev.tatCompliancePct, 88);
  assert.equal(prev.slaRatePct, 96.2);

  assert.equal(oct.monthKey, "2026-10");
  assert.equal(oct.capaOpenCount, 1);
  assert.equal(oct.capaClosedCount, 1);
  assert.equal(oct.hasLiveData, true);
});

test("build12MonthQualityTrendsSeries honors includeClinicalBaseline=false for historical empty months", () => {
  const refDate = new Date("2026-12-06T12:00:00Z");
  const series = build12MonthQualityTrendsSeries({
    referenceDate: refDate,
    includeClinicalBaseline: false,
    kpis: [{ code: "KPI-08", dir: "max", target: 95, prev: 94, actual: 98 }],
  });

  assert.equal(series.length, 12);
  assert.equal(series[0].overallCompliancePct, 0);
  assert.equal(series[0].slaRatePct, 0);
  assert.equal(series[0].criticalVolume, 0);
  assert.equal(series[10].overallCompliancePct, 0);
  assert.equal(series[11].overallCompliancePct, 100);
  assert.equal(series[11].slaRatePct, 98);
});

test("summarize12MonthQualityTrends calculates accurate averages, MoM delta, best/lowest month, and target count", () => {
  const refDate = new Date("2026-12-06T12:00:00Z");
  const series = build12MonthQualityTrendsSeries({
    referenceDate: refDate,
    includeClinicalBaseline: true,
    kpis: [
      { code: "KPI-01", dir: "min", target: 2.0, prev: 1.5, actual: 1.1 },
      { code: "KPI-04", dir: "max", target: 98.0, prev: 98.5, actual: 99.0 },
      { code: "KPI-07", dir: "max", target: 90.0, prev: 91.0, actual: 95.0 },
      { code: "KPI-08", dir: "max", target: 95.0, prev: 96.0, actual: 99.2 },
    ],
  });

  const summary = summarize12MonthQualityTrends(series);
  assert.equal(summary.monthsCount, 12);
  assert.equal(summary.latestMonth?.overallCompliancePct, 100);
  assert.equal(summary.previousMonth?.overallCompliancePct, 100);
  assert.equal(summary.complianceDeltaMom, 0);
  assert.equal(summary.bestMonth?.overallCompliancePct, 100);
  assert.equal(summary.lowestMonth?.overallCompliancePct, 83.3);
  assert.ok(summary.averageCompliancePct > 85 && summary.averageCompliancePct <= 100);
  assert.ok(summary.monthsMeetingTarget >= 8);
});
