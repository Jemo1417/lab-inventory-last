import test from "node:test";
import assert from "node:assert/strict";
import { computeStateHash, mergeProtectedStateFields, projectMasterStateToTables } from "./stateStore";

test("projectMasterStateToTables maps master_state into all 9 D1 schema tables", () => {
  const tables = projectMasterStateToTables({
    staff: [{ emp_id: "32726", name: "JAMAL ASIRI", section: "QUALITY", role: "admin" }],
    inventory: [
      { id: 1, name: "Glucose Reagent", lot: "L-101", expiry: "2027-01-01", lab_carts: 1, wh_carts: 0 },
    ],
    devices: [{ id: 1, name: "Cobas c311", serial: "SN-9", dept: "Chemistry" }],
    lotVerifications: [{ test_id: "GLU", test_name: "Glucose", final_status: "PASS" }],
    capTeaCustom: [{ id: "CUSTOM_1", cat: "Chemistry", name: "Custom Test", unit: "mg/dL", pct: 10 }],
    auditLogs: [{ user: "32726", action: "Verified GLU" }],
    labKpis: [{ id: "KPI-1", code: "TAT-01", name: "ER TAT", phase: "Post", target: 95, actual: 97 }],
    capaLogs: [{ event_date: "2026-11-15", event_type: "EQA", description: "Minor drift" }],
  });

  assert.equal(tables.staff.length, 1);
  assert.equal(tables.staff[0].emp_id, "32726");
  assert.equal(tables.inventory.length, 1);
  assert.equal(tables.inventory[0].lab_carts, 1);
  assert.equal(tables.devices.length, 1);
  assert.equal(tables.lot_verifications.length, 1);
  assert.equal(tables.cap_tea_analytes.length, 1);
  assert.equal(tables.audit_logs.length, 1);
  assert.equal(tables.lab_kpis.length, 1);
  assert.equal(tables.capa_logs.length, 1);
});

test("computeStateHash produces identical hash regardless of activeUser session field", () => {
  const h1 = computeStateHash({ staff: [{ emp_id: "32726" }], inventory: [], activeUser: { emp_id: "32726" } });
  const h2 = computeStateHash({ staff: [{ emp_id: "32726" }], inventory: [], activeUser: { emp_id: "30129" } });
  const h3 = computeStateHash({ staff: [{ emp_id: "32726" }], inventory: [{ id: 1 }] });
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test("mergeProtectedStateFields preserves existing staffPasswords against empty incoming client state", () => {
  const existing = { staffPasswords: { "32726": "SecretJamal#1" }, deletedArchive: [{ archiveId: "A1" }] };
  const merged = mergeProtectedStateFields(existing, { staff: [], staffPasswords: {}, deletedArchive: [] });
  assert.deepEqual(merged.staffPasswords, { "32726": "SecretJamal#1" });
  assert.equal((merged.deletedArchive as Array<unknown>).length, 1);

  const afterReset = mergeProtectedStateFields(existing, {
    staff: [],
    staffPasswords: {},
    _explicitPasswordResetEmpId: "32726",
  });
  assert.deepEqual(afterReset.staffPasswords, {});
});
