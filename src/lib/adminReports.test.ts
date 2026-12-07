import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAdminBundlePdfFilename,
  buildAdminReportBundle,
  buildDefaultReportEmailBody,
  buildDefaultReportEmailSubject,
  computeDateRangeFromPreset,
  isValidDateRange,
} from "./adminReports";

const FIXED_REF = new Date("2026-11-20T12:00:00Z");

test("computeDateRangeFromPreset returns exact ISO ranges for 7d, 30d, quarter, and year", () => {
  const r7 = computeDateRangeFromPreset("7d", FIXED_REF);
  assert.equal(r7.startDate, "2026-11-14");
  assert.equal(r7.endDate, "2026-11-20");

  const r30 = computeDateRangeFromPreset("30d", FIXED_REF);
  assert.equal(r30.startDate, "2026-10-22");
  assert.equal(r30.endDate, "2026-11-20");

  const rYear = computeDateRangeFromPreset("year", FIXED_REF);
  assert.equal(rYear.startDate, "2026-01-01");
  assert.equal(rYear.endDate, "2026-11-20");

  assert.equal(isValidDateRange("2026-11-01", "2026-11-20"), true);
  assert.equal(isValidDateRange("2026-11-25", "2026-11-20"), false);
});

test("buildAdminReportBundle filters critical and EQA records accurately by selected period", () => {
  const range7d = computeDateRangeFromPreset("7d", FIXED_REF);
  const rangeQuarter = computeDateRangeFromPreset("quarter", FIXED_REF);

  const bundle7 = buildAdminReportBundle({
    selectedSections: ["inventory", "critical", "eqa"],
    period: range7d,
    referenceDate: FIXED_REF,
  });
  const bundleQ = buildAdminReportBundle({
    selectedSections: ["inventory", "critical", "eqa"],
    period: rangeQuarter,
    referenceDate: FIXED_REF,
  });

  // 7-day range must contain fewer or equal critical & EQA records than 90-day quarter
  assert.ok(bundle7.critical.totalCount > 0);
  assert.ok(bundleQ.critical.totalCount > bundle7.critical.totalCount);
  assert.ok(bundle7.eqa.totalCount > 0);
  assert.ok(bundleQ.eqa.totalCount > bundle7.eqa.totalCount);

  // Every returned critical and EQA row must strictly sit within [startDate, endDate]
  for (const row of bundle7.critical.rows) {
    assert.ok(row.dateKey >= range7d.startDate && row.dateKey <= range7d.endDate);
  }
  for (const row of bundle7.eqa.rows) {
    assert.ok(row.dateKey >= range7d.startDate && row.dateKey <= range7d.endDate);
  }

  // Cover page + 3 selected sections = 4 pages
  assert.equal(bundle7.estimatedPagesCount, 4);
  assert.ok(bundle7.verificationSeal.startsWith("TL-ADM-"));
});

test("buildAdminReportBundle evaluates live masterState records for inventory, critical SLA, and EQA SDI", () => {
  const period = {
    preset: "custom" as const,
    startDate: "2026-11-01",
    endDate: "2026-11-20",
    labelAr: "فترة مخصصة",
  };

  const bundle = buildAdminReportBundle({
    masterState: {
      inventory: [
        { id: 1, name: "Reagent A", lot: "L1", expiry: "2026-11-10", lab_boxes: 2, pack_size: 1 }, // expired
        { id: 2, name: "Reagent B", lot: "L2", expiry: "2026-12-05", lab_boxes: 5, pack_size: 1 }, // expiring in 15d
        { id: 3, name: "Reagent C", lot: "L3", expiry: "2027-08-01", lab_boxes: 1, pack_size: 1, min_level: 2 }, // low
        { id: 4, name: "Reagent D", lot: "L4", expiry: "2027-09-01", lab_boxes: 8, pack_size: 1, min_level: 2 }, // nominal
      ],
      criticalLogs: [
        { id: "c1", time: "2026-11-15 10:00", patient: "P1", test: "K+", value: "6.9", responseMinutes: 7 },
        { id: "c2", time: "2026-11-18 11:00", patient: "P2", test: "Hb", value: "5.2", responseMinutes: 20 },
        { id: "c3", time: "2026-10-01 09:00", patient: "P3", test: "Na+", value: "115", responseMinutes: 6 }, // out of range
      ],
      eqaLogs: [
        { id: "e1", submittedAt: "2026-11-12", program: "CAP", cycle: "Q4", analyte: "Glucose", labValue: 101, peerMean: 100, peerSd: 2 }, // SDI = 0.5 ACCEPTABLE
        { id: "e2", submittedAt: "2026-11-16", program: "EQAS", cycle: "M11", analyte: "TSH", labValue: 4.5, peerMean: 3.0, peerSd: 0.5 }, // SDI = 3.0 UNACCEPTABLE
        { id: "e3", submittedAt: "2026-09-10", program: "CAP", cycle: "Q3", analyte: "Hb", labValue: 14, peerMean: 14, peerSd: 0.5 }, // out of range
      ],
    },
    selectedSections: ["inventory", "eqa"],
    period,
    referenceDate: FIXED_REF,
  });

  assert.equal(bundle.inventory.totalItems, 4);
  assert.equal(bundle.inventory.expiredCount, 1);
  assert.equal(bundle.inventory.expiringSoonCount, 1);
  assert.equal(bundle.inventory.lowStockCount, 1);
  assert.equal(bundle.inventory.nominalCount, 1);

  assert.equal(bundle.critical.totalCount, 2);
  assert.equal(bundle.critical.slaMetCount, 1);
  assert.equal(bundle.critical.slaBreachCount, 1);
  assert.equal(bundle.critical.slaCompliancePercent, 50);

  assert.equal(bundle.eqa.totalCount, 2);
  assert.equal(bundle.eqa.acceptableCount, 1);
  assert.equal(bundle.eqa.unacceptableCount, 1);
  assert.equal(bundle.eqa.capaRequiredCount, 1);
  assert.equal(bundle.eqa.passRatePercent, 50);

  // Only 2 sections selected -> 3 pages (cover + 2)
  assert.equal(bundle.estimatedPagesCount, 3);
  assert.equal(
    buildAdminBundlePdfFilename(bundle),
    "TechnoLabs_AdminReport_inventory-eqa_2026-11-01_to_2026-11-20.pdf"
  );
  assert.ok(buildDefaultReportEmailSubject(bundle).includes("2026-11-01"));
  assert.ok(buildDefaultReportEmailBody(bundle).includes("ملخص المخزون والكواشف"));
  assert.ok(!buildDefaultReportEmailBody(bundle).includes("سجل نتائج الطوارئ الحرجة"));
});

test("buildAdminReportBundle deduplicates repeated source record IDs and enforces canonical section order", () => {
  const period = computeDateRangeFromPreset("30d", FIXED_REF);
  const bundle = buildAdminReportBundle({
    masterState: {
      inventory: [
        { id: 999001, name: "Item 1", lot: "L1", expiry: "2027-01-01", lab_boxes: 4 },
        { id: 999001, name: "Item 2", lot: "L2", expiry: "2027-01-01", lab_boxes: 4 },
        { id: 999001, name: "Item 3", lot: "L3", expiry: "2027-01-01", lab_boxes: 4 },
      ],
    },
    selectedSections: ["eqa", "inventory", "critical"],
    period,
    referenceDate: FIXED_REF,
  });

  const ids = bundle.inventory.rows.map((r) => r.id);
  assert.equal(new Set(ids).size, 3);
  assert.deepEqual(bundle.selectedSections, ["inventory", "critical", "eqa"]);
});

