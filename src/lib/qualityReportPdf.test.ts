import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_QUALITY_CAPA_LOGS,
  DEFAULT_QUALITY_KPIS,
  buildLabQualityReportData,
  buildQualityReportPdfFilename,
  readCurrentLabQualityRecordsFromStorage,
} from "./qualityReportPdf";

test("buildLabQualityReportData computes KPI compliance, phase breakdown, CAPA closure, and recommendations deterministically", () => {
  const fixedDate = new Date("2026-12-03T10:30:00.000Z");
  const report = buildLabQualityReportData({
    kpis: [
      { id: "KPI-01", code: "KPI-01", name: "Sample Rejection", phase: "Pre-Analytical", standard: "CBAHI", dir: "min", target: 2.0, prev: 1.5, actual: 1.2, unit: "%" },
      { id: "KPI-02", code: "KPI-02", name: "ER Hemolysis", phase: "Pre-Analytical", standard: "CBAHI", dir: "min", target: 1.5, prev: 1.3, actual: 2.4, unit: "%" },
      { id: "KPI-03", code: "KPI-03", name: "STAT TAT", phase: "Post-Analytical", standard: "CAP", dir: "max", target: 90.0, prev: 92.0, actual: 84.0, unit: "%" },
      { id: "KPI-04", code: "KPI-04", name: "IQC Pass", phase: "Analytical", standard: "CAP", dir: "max", target: 98.0, prev: 98.5, actual: 99.0, unit: "%" },
    ],
    capaLogs: [
      { id: 1, date: "2026-12-01", type: "Pre-Analytical", desc: "Hemolysis spike", rca: "Small needle", capa: "Training", owner: "Lab Lead", status: "مغلق ومعتمد ✓" },
      { id: 2, date: "2026-12-02", type: "Post-Analytical", desc: "TAT delay", rca: "Peak ER load", capa: "Shift stagger", owner: "Supervisor", status: "قيد المتابعة" },
    ],
    thresholdLimit: 4,
    includeClinicalBaseline: true,
    referenceDate: fixedDate,
    preparedBy: "Jamal Asiri (32726)",
  });

  assert.equal(report.kpiMetrics.totalKpis, 4);
  assert.equal(report.kpiMetrics.achievedCount, 2);
  assert.equal(report.kpiMetrics.overallCompliancePct, 50);
  assert.equal(report.kpiMetrics.criticalCount, 2);
  assert.equal(report.kpiMetrics.phaseBreakdown.length, 3);

  const prePhase = report.kpiMetrics.phaseBreakdown.find((p) => p.phase === "Pre-Analytical");
  assert.ok(prePhase);
  assert.equal(prePhase.total, 2);
  assert.equal(prePhase.achieved, 1);
  assert.equal(prePhase.compliancePct, 50);

  assert.equal(report.capaMetrics.totalCapa, 2);
  assert.equal(report.capaMetrics.closedCapa, 1);
  assert.equal(report.capaMetrics.openCapa, 1);
  assert.equal(report.capaMetrics.closureRatePct, 50);

  assert.equal(report.criticalSeries.length, 30);
  assert.equal(report.criticalSummary.thresholdLimit, 4);
  assert.ok(report.criticalSummary.exceededDaysCount > 0);
  assert.ok(report.verificationSeal.startsWith("TL-QPDF-"));
  assert.ok(report.managementRecommendations.some((r) => r.includes("KPI-02")));
  assert.ok(report.managementRecommendations.some((r) => r.includes("خطة تصحيحية (CAPA) مفتوحة")));
});

test("buildLabQualityReportData falls back cleanly to default 12 clinical KPIs and 2 CAPA logs when empty", () => {
  const report = buildLabQualityReportData({ referenceDate: new Date("2026-12-03T12:00:00.000Z") });
  assert.equal(report.kpis.length, DEFAULT_QUALITY_KPIS.length);
  assert.equal(report.capaLogs.length, DEFAULT_QUALITY_CAPA_LOGS.length);
  assert.equal(report.capaMetrics.closureRatePct, 100);
  assert.ok(report.kpiMetrics.overallCompliancePct > 0);
});

test("readCurrentLabQualityRecordsFromStorage reads KPIs and CAPA logs from localStorage or master_state safely", () => {
  const memory: Record<string, string> = {
    technolabs_kpis_v35: JSON.stringify([{ code: "KPI-99", name: "Custom KPI", target: 95, actual: 97, dir: "max", unit: "%" }]),
    technolabs_capa_logs_v35: JSON.stringify([{ id: "C-9", type: "Analytical", desc: "Test", status: "مغلق" }]),
  };
  const fakeStorage = {
    getItem: (key: string) => memory[key] ?? null,
  };
  const res = readCurrentLabQualityRecordsFromStorage(fakeStorage);
  assert.equal(res.kpis.length, 1);
  assert.equal(res.kpis[0].code, "KPI-99");
  assert.equal(res.capaLogs.length, 1);
  assert.equal(res.capaLogs[0].id, "C-9");

  // Corrupted storage does not throw
  const brokenStorage = {
    getItem: () => "{bad-json",
  };
  const emptyRes = readCurrentLabQualityRecordsFromStorage(brokenStorage);
  assert.deepEqual(emptyRes, { kpis: [], capaLogs: [] });
});

test("buildQualityReportPdfFilename formats safe management PDF filenames", () => {
  const fixedDate = new Date("2026-12-03T14:45:00.000Z");
  const filename = buildQualityReportPdfFilename("Limit_5", fixedDate);
  assert.ok(filename.startsWith("TechnoLabs_Lab_Quality_Management_Report_Limit_5_"));
  assert.ok(filename.endsWith(".pdf"));
  assert.ok(!/[\\/:*?"<>|]/.test(filename));
});
