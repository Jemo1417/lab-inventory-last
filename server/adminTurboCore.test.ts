import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_GOVERNANCE_PLAN,
  ALL_MODULE_PERMISSIONS,
  DEFAULT_ADMIN_EMP_ID,
  DEFAULT_ADMIN_PASSWORD,
  DEFAULT_ADMIN_PHONE,
  DEFAULT_LAB_PHONE,
  buildAuditCsv,
  buildInventoryCsv,
  computeAdminPlanProgress,
  computeSnapshotChecksum,
  createAdminSessionToken,
  escapeCsvCell,
  extractStateCounts,
  filterAuditLogs,
  inferAuditCategory,
  normalizeAdminControls,
  normalizeSaudiMobile,
  normalizeStaffPermissionsUpdate,
  restoreDeletedArchiveRecord,
  sanitizeDriveFileName,
  verifyAdminPassword,
  verifyAdminSessionToken,
} from "./adminTurboCore";

test("computeAdminPlanProgress tracks all 20 tasks across 6 comprehensive horizons", () => {
  assert.equal(ADMIN_GOVERNANCE_PLAN.length, 20);
  const empty = computeAdminPlanProgress([]);
  assert.equal(empty.total, 20);
  assert.equal(empty.completed, 0);
  assert.equal(empty.percent, 0);

  const partial = computeAdminPlanProgress([
    "daily_cold_chain",
    "infra_drive_backup",
    "rbac_matrix_audit",
    "daily_cold_chain",
  ]);
  assert.equal(partial.completed, 3);
  assert.equal(partial.byHorizon.daily.completed, 1);
  assert.equal(partial.byHorizon.infra.completed, 1);
  assert.equal(partial.byHorizon.rbac.completed, 1);
  assert.equal(partial.percent, 15);
});

test("verifyAdminPassword enforces admin0000 default for 32726 and rejects non-admin or wrong passwords", () => {
  assert.equal(DEFAULT_ADMIN_EMP_ID, "32726");
  assert.equal(DEFAULT_ADMIN_PASSWORD, "admin0000");

  assert.equal(verifyAdminPassword(null, "32726", "admin0000"), true);
  assert.equal(verifyAdminPassword(null, "32726", "32726"), false);
  assert.equal(verifyAdminPassword(null, "30129", "admin0000"), false);

  const customState = { staffPasswords: { "32726": "NewSuperPass#9" } };
  assert.equal(verifyAdminPassword(customState, "32726", "NewSuperPass#9"), true);
  assert.equal(verifyAdminPassword(customState, "32726", "admin0000"), false);
});

test("createAdminSessionToken and verifyAdminSessionToken validate signed admin tokens and reject tampering or expiry", () => {
  const secret = "test-secret-key-technolabs";
  const now = 1_700_000_000_000;
  const token = createAdminSessionToken("32726", secret, now, 60_000);

  assert.deepEqual(verifyAdminSessionToken(token, secret, now + 5_000), { valid: true, empId: "32726" });
  assert.deepEqual(verifyAdminSessionToken(token, secret, now + 120_000), { valid: false });
  assert.deepEqual(verifyAdminSessionToken(token + "x", secret, now + 5_000), { valid: false });
  assert.deepEqual(verifyAdminSessionToken(createAdminSessionToken("30129", secret, now, 60_000), secret, now), {
    valid: false,
  });
});

test("normalizeAdminControls defaults to Jamal 0505610803 and Lab 0543296054 and normalizes 966/Arabic digits", () => {
  assert.equal(DEFAULT_ADMIN_PHONE, "0505610803");
  assert.equal(DEFAULT_LAB_PHONE, "0543296054");

  const defaults = normalizeAdminControls(null);
  assert.equal(defaults.adminPhone, "0505610803");
  assert.equal(defaults.labPhone, "0543296054");
  assert.equal(defaults.waRoutingMode, "both");
  assert.equal(defaults.maintenanceReadOnly, false);

  assert.equal(normalizeSaudiMobile("966543296054", "0505610803"), "0543296054");
  assert.equal(normalizeSaudiMobile("٠٥٠٥٦١٠٨٠٣", "0505610803"), "0505610803");

  const updated = normalizeAdminControls({
    adminPhone: "966505610803",
    labPhone: "0543296054",
    waRoutingMode: "lab",
    maintenanceReadOnly: true,
    globalAnnouncement: "  جرد طارئ الساعة 2 ظهراً  ",
    globalAnnouncementTone: "urgent",
  });
  assert.equal(updated.adminPhone, "0505610803");
  assert.equal(updated.labPhone, "0543296054");
  assert.equal(updated.waRoutingMode, "lab");
  assert.equal(updated.maintenanceReadOnly, true);
  assert.equal(updated.globalAnnouncement, "جرد طارئ الساعة 2 ظهراً");
  assert.equal(updated.globalAnnouncementTone, "urgent");
});

test("normalizeStaffPermissionsUpdate uses real 12 TechnoLabs permissions including annual_reports_mgmt and protects Admin 32726 from lockout", () => {
  assert.equal(ALL_MODULE_PERMISSIONS.length, 12);
  assert.ok(
    ALL_MODULE_PERMISSIONS.some(
      (p) => p.key === "annual_reports_mgmt" && p.label === "إدارة التقارير السنوية"
    )
  );
  const staff = [
    { emp_id: "32726", name: "Jamal Asiri", role: "admin" as const, permissions: ["manage_inventory"] },
    { emp_id: "1001", name: "Ahmed", role: "staff" as const, permissions: ["critical_results"] },
  ];

  // Full lockout attempt restores all 12 permissions and admin role
  const protectedResult = normalizeStaffPermissionsUpdate(staff, "32726", {
    role: "staff",
    permissions: [],
  });
  assert.equal(protectedResult[0].role, "admin");
  assert.equal(protectedResult[0].permissions.length, 12);
  assert.ok(protectedResult[0].permissions.includes("annual_reports_mgmt"));

  // Explicit toggle off of annual_reports_mgmt for 32726 preserves all 11 core admin permissions
  const toggledOffAdmin = normalizeStaffPermissionsUpdate(protectedResult, "32726", {
    permissions: protectedResult[0].permissions.filter((p) => p !== "annual_reports_mgmt"),
  });
  assert.equal(toggledOffAdmin[0].role, "admin");
  assert.equal(toggledOffAdmin[0].permissions.length, 11);
  assert.equal(toggledOffAdmin[0].permissions.includes("annual_reports_mgmt"), false);

  const updated = normalizeStaffPermissionsUpdate(staff, "1001", {
    role: "supervisor",
    permissions: ["manage_inventory", "policies_mgmt", "annual_reports_mgmt", "invalid_perm_xyz", "manage_inventory"],
    section: "Core Lab",
    phone: "0551234567",
  });
  assert.equal(updated[1].role, "supervisor");
  assert.deepEqual(updated[1].permissions, ["manage_inventory", "policies_mgmt", "annual_reports_mgmt"]);
  assert.equal(updated[1].section, "Core Lab");
  assert.equal(updated[1].phone, "0551234567");

  // Promoting staff to Head Section assigns head_section role and grants section-lead default permissions
  const headSec = normalizeStaffPermissionsUpdate(staff, "1001", {
    role: "head_section",
  });
  assert.equal(headSec[1].role, "head_section");
  assert.ok(headSec[1].permissions.includes("manage_inventory"));
  assert.ok(headSec[1].permissions.includes("devices_maint"));
  assert.ok(headSec[1].permissions.includes("shifts_edit"));
});

test("restoreDeletedArchiveRecord restores archived staff and removes item from deletedArchive", () => {
  const state = {
    staff: [{ emp_id: "32726", name: "Jamal Asiri", role: "admin", permissions: [] }],
    staffPasswords: { "32726": "admin0000" },
    deletedArchive: [
      {
        archiveId: "DEL_101",
        category: "staff",
        title: "Ahmed (44001)",
        data: { emp_id: "44001", name: "Ahmed", role: "staff", _savedPassword: "pass123" },
      },
    ],
  };

  const res = restoreDeletedArchiveRecord(state, "DEL_101");
  assert.equal(res.restored, true);
  assert.equal((res.nextState.staff as unknown[]).length, 2);
  assert.equal((res.nextState.deletedArchive as unknown[]).length, 0);
  assert.equal((res.nextState.staffPasswords as Record<string, string>)["44001"], "pass123");
});

test("filterAuditLogs and inferAuditCategory filter Arabic logs accurately", () => {
  const logs = [
    { user: "Jamal (32726)", action: "رفع نسخة احتياطية إلى Google Drive", time: "2026-11-19 10:00" },
    { user: "Sara (1002)", action: "صرف محلول Glucose من المخزون", time: "2026-11-19 10:05" },
    { user: "Ali (1003)", action: "تسجيل قراءة حرارة ثلاجة بنك الدم", time: "2026-11-19 10:10" },
  ];

  assert.equal(inferAuditCategory(logs[0].action), "backup");
  assert.equal(inferAuditCategory(logs[1].action), "inventory");
  assert.equal(inferAuditCategory(logs[2].action), "clinical");

  const driveOnly = filterAuditLogs(logs, "", "backup");
  assert.equal(driveOnly.length, 1);
  assert.match(driveOnly[0].action, /Drive/);

  const searchRes = filterAuditLogs(logs, "glucose", "all");
  assert.equal(searchRes.length, 1);
  assert.equal(searchRes[0].user, "Sara (1002)");
});

test("buildAuditCsv and buildInventoryCsv produce UTF-8 BOM and safely escape commas and quotes", () => {
  assert.equal(escapeCsvCell('Glucose, "High"'), '"Glucose, ""High"""');

  const auditCsv = buildAuditCsv([
    { time: "2026-11-19", user: "Jamal", action: 'تحديث "مخزون", كيمياء' },
  ]);
  assert.ok(auditCsv.startsWith("\uFEFF"));
  assert.ok(auditCsv.includes('"تحديث ""مخزون"", كيمياء"'));

  const invCsv = buildInventoryCsv([
    { name: "Troponin-I", company: "Abbott", category: "الهرمونات", lot: "L123", expiry: "2027-01-01", lab_boxes: 3, lab_carts: 2, wh_boxes: 4 },
  ]);
  assert.ok(invCsv.startsWith("\uFEFF"));
  assert.ok(invCsv.includes("Troponin-I,Abbott,الهرمونات,L123,2027-01-01,,3,2,4"));
});

test("computeSnapshotChecksum, sanitizeDriveFileName, and extractStateCounts behave deterministically", () => {
  const hash1 = computeSnapshotChecksum({ a: 1, b: [2, 3] });
  const hash2 = computeSnapshotChecksum({ a: 1, b: [2, 3] });
  const hash3 = computeSnapshotChecksum({ a: 1, b: [2, 4] });
  assert.equal(hash1, hash2);
  assert.notEqual(hash1, hash3);
  assert.equal(hash1.length, 24);

  assert.equal(sanitizeDriveFileName("Report: 2026/11/19 *Lab*.pdf"), "Report_2026_11_19_Lab_.pdf");
  assert.match(sanitizeDriveFileName("   ", "csv"), /^TechnoLabs_File_\d{4}-\d{2}-\d{2}\.csv$/);

  const counts = extractStateCounts({
    staff: [{}, {}],
    inventory: [{}],
    devices: [{}, {}, {}],
    kpis: [{}],
    auditLogs: [{}, {}],
  });
  assert.deepEqual(counts, { staff: 2, inventory: 1, devices: 3, kpis: 1, auditLogs: 2 });
});
