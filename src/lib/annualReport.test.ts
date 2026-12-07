import test from "node:test";
import assert from "node:assert/strict";
import {
  ANNUAL_REPORTS_PERMISSION_KEY,
  ANNUAL_REPORTS_PERMISSION_LABEL,
  buildAnnualReportCsv,
  buildAnnualReportData,
  buildAnnualReportHtml,
  hasAnnualReportsPermission,
} from "./annualReport";

test("hasAnnualReportsPermission returns true ONLY when annual_reports_mgmt is explicitly granted", () => {
  assert.equal(ANNUAL_REPORTS_PERMISSION_KEY, "annual_reports_mgmt");
  assert.equal(ANNUAL_REPORTS_PERMISSION_LABEL, "إدارة التقارير السنوية");

  // Explicit grantedPermissions array takes precedence
  assert.equal(
    hasAnnualReportsPermission({ grantedPermissions: ["manage_inventory", "admin_reports"] }),
    false
  );
  assert.equal(
    hasAnnualReportsPermission({ grantedPermissions: ["manage_inventory", "annual_reports_mgmt"] }),
    true
  );
  assert.equal(hasAnnualReportsPermission({ grantedPermissions: [] }), false);

  // Lookup by activeUserEmpId in staffList (never implicitly granted by admin role alone)
  const staff = [
    { emp_id: "32726", name: "Jamal Asiri", role: "admin", permissions: ["admin_reports"] },
    { emp_id: "30001", name: "DR. AMR", role: "director", permissions: ["annual_reports_mgmt"] },
    { emp_id: "30129", name: "Abdulla", role: "staff", permissions: ["critical_results"] },
  ];

  assert.equal(
    hasAnnualReportsPermission({ staffList: staff, activeUserEmpId: "32726" }),
    false
  );
  assert.equal(
    hasAnnualReportsPermission({ staffList: staff, activeUserEmpId: "30001" }),
    true
  );
  assert.equal(
    hasAnnualReportsPermission({ staffList: staff, activeUserEmpId: "30129" }),
    false
  );
  assert.equal(
    hasAnnualReportsPermission({ staffList: staff, activeUserEmpId: "99999" }),
    false
  );
  assert.equal(hasAnnualReportsPermission({ staffList: staff, activeUserEmpId: "" }), false);
});

test("buildAnnualReportData computes deterministic annual lab summary, CAPA rate, and compliance seal", () => {
  const fixedNow = new Date("2026-11-20T12:00:00.000Z");
  const sampleState = {
    staff: [
      { emp_id: "32726", role: "admin", scfhsExpiry: "2028-06-30" },
      { emp_id: "30001", role: "director", scfhsExpiry: "2026-12-10" },
    ],
    inventory: [
      { name: "Troponin-I", pack_size: 1, lab_boxes: 1, lab_carts: 0, expiry: "2026-12-01" },
      { name: "Glucose", pack_size: 2, lab_boxes: 5, lab_carts: 0, expiry: "2027-08-15" },
    ],
    devices: [{ name: "Architect ci8200" }, { name: "Architect i2000" }],
    kpis: [{ id: 1 }, { id: 2 }, { id: 3 }],
    capaLogs: [
      { id: 1, status: "مغلق" },
      { id: 2, status: "مغلق" },
      { id: 3, status: "قيد المعالجة" },
    ],
    criticalLogs: [{ id: 1 }, { id: 2 }],
    shiftHandovers: [
      { id: 1, photos: ["data:image/jpeg;base64,abc"] },
      { id: 2, photos: [] },
    ],
    auditLogs: [{ action: "A" }, { action: "B" }],
  };

  const report = buildAnnualReportData(sampleState, {
    year: 2026,
    notes: "توصية بزيادة مخزون Troponin",
    now: fixedNow,
  });

  assert.equal(report.year, 2026);
  assert.equal(report.staffTotal, 2);
  assert.equal(report.expiringLicensesCount, 1);
  assert.equal(report.inventoryTotal, 2);
  assert.equal(report.criticalStockCount, 1);
  assert.equal(report.expiringSoonCount, 1);
  assert.equal(report.devicesTotal, 2);
  assert.equal(report.kpisTotal, 3);
  assert.equal(report.closedCapaCount, 2);
  assert.equal(report.openCapaCount, 1);
  assert.equal(report.capaClosureRatePercent, 67);
  assert.equal(report.handoversTotal, 2);
  assert.equal(report.handoversWithPhotosCount, 1);
  assert.equal(report.auditLogsCount, 2);
  // 100 - (1*3 + 1*2) - (1*5) - (1*4) = 86
  assert.equal(report.annualComplianceScore, 86);
  assert.match(report.verificationSeal, /^TL-AR-[0-9A-F]{8}-[0-9A-F]{8}$/);

  const csv = buildAnnualReportCsv(report);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("2026"));
  assert.ok(csv.includes(report.verificationSeal));
  assert.ok(csv.includes("توصية بزيادة مخزون Troponin"));

  const html = buildAnnualReportHtml(report);
  assert.ok(html.includes('dir="rtl"'));
  assert.ok(html.includes(report.verificationSeal));
  assert.ok(html.includes("annual_reports_mgmt"));
  assert.ok(html.includes("86%"));
});
