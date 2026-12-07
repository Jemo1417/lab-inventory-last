import test from "node:test";
import assert from "node:assert/strict";
import {
  computeAccreditationReadiness,
  createDefaultAccessGovernance,
  mergePartialSnapshotSections,
  normalizeAccessGovernance,
  resolveEffectiveUserAccess,
  sanitizeHandoverPhotos,
} from "./accessGovernance.ts";

test("Primary Admin (32726) is always immune to maintenance, read-only, suspension, and hidden screens", () => {
  const cfg = createDefaultAccessGovernance();
  cfg.globalPolicy.maintenanceMode.enabled = true;
  cfg.globalPolicy.globalReadOnly.enabled = true;
  cfg.globalPolicy.workspaces.inventory = false;
  cfg.globalPolicy.screens.inventory = "hidden";
  cfg.globalPolicy.features.delete_records = false;
  cfg.userOverrides["32726"] = { suspended: true, screens: { inventory: "hidden" } };

  const normalized = normalizeAccessGovernance(cfg);
  assert.equal(normalized.userOverrides["32726"], undefined);

  const effective = resolveEffectiveUserAccess(normalized, { emp_id: "32726", role: "admin" });
  assert.equal(effective.isPrimaryAdmin, true);
  assert.equal(effective.maintenanceBlocked, false);
  assert.equal(effective.globalReadOnly, false);
  assert.equal(effective.suspended, false);
  assert.equal(effective.workspaces.inventory, true);
  assert.equal(effective.screens.inventory, "full");
  assert.equal(effective.screens.adminReports, "full");
  assert.equal(effective.features.delete_records, true);
  assert.equal(effective.features.handover_photo, true);
});

test("Hierarchical precedence resolves Global -> Role Preset -> Individual User Override accurately", () => {
  const cfg = createDefaultAccessGovernance();
  cfg.globalPolicy.screens.suppliers = "full";
  cfg.rolePresets.staff = {
    screens: { suppliers: "hidden", devices: "readonly" },
    features: { export_csv: false, handover_photo: true },
  };
  cfg.userOverrides["30129"] = {
    screens: { suppliers: "full" },
    features: { export_csv: true },
    managedSections: ["CORE LAB", "HEMATOLOGY"],
    restrictToManagedSections: true,
  };

  // Normal staff inherits role preset
  const regularStaff = resolveEffectiveUserAccess(cfg, { emp_id: "30500", role: "staff", section: "CORE LAB" });
  assert.equal(regularStaff.screens.suppliers, "hidden");
  assert.equal(regularStaff.screens.devices, "readonly");
  assert.equal(regularStaff.features.export_csv, false);
  assert.equal(regularStaff.features.handover_photo, true);

  // Overridden staff gets individual exception
  const specialStaff = resolveEffectiveUserAccess(cfg, { emp_id: "30129", role: "staff", section: "CORE LAB" });
  assert.equal(specialStaff.screens.suppliers, "full");
  assert.equal(specialStaff.screens.devices, "readonly");
  assert.equal(specialStaff.features.export_csv, true);
  assert.deepEqual(specialStaff.managedSections, ["CORE LAB", "HEMATOLOGY"]);
  assert.equal(specialStaff.restrictToManagedSections, true);
});

test("Global Read-Only downgrades all full screens to readonly and disables mutating features for non-admin", () => {
  const cfg = createDefaultAccessGovernance();
  cfg.globalPolicy.globalReadOnly = { enabled: true, reason: "تفتيش CBAHI" };

  const headSec = resolveEffectiveUserAccess(cfg, { emp_id: "30200", role: "head_section", section: "BLOOD BANK" });
  assert.equal(headSec.globalReadOnly, true);
  assert.equal(headSec.screens.inventory, "readonly");
  assert.equal(headSec.screens.adminReports, "hidden");
  assert.equal(headSec.features.add_records, false);
  assert.equal(headSec.features.edit_records, false);
  assert.equal(headSec.features.delete_records, false);
  assert.equal(headSec.features.po_workflow, false);
  // Read/view features stay enabled
  assert.equal(headSec.features.print_pdf, true);
  assert.equal(headSec.features.handover_photo, true);
});

test("sanitizeHandoverPhotos validates safe image data URLs, caps count at 3, and rejects unsafe payloads", () => {
  const sampleImg = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgK";
  const cleaned = sanitizeHandoverPhotos([
    { id: "p1", dataUrl: sampleImg, caption: "ثلاجة بنك الدم 4.2°C", capturedAt: "10:00" },
    { id: "p2", dataUrl: "javascript:alert(1)", caption: "bad" },
    { id: "p3", dataUrl: "data:image/svg+xml;base64,PHN2Zz4=", caption: "svg blocked" },
    { id: "p4", dataUrl: sampleImg, caption: "صورة 2" },
    { id: "p5", dataUrl: sampleImg, caption: "صورة 3" },
    { id: "p6", dataUrl: sampleImg, caption: "صورة 4 (زائدة)" },
  ]);
  assert.equal(cleaned.length, 3);
  assert.deepEqual(cleaned.map((p) => p.id), ["p1", "p4", "p5"]);

  const cleanedAllValid = sanitizeHandoverPhotos([
    { dataUrl: sampleImg, caption: "1" },
    { dataUrl: sampleImg, caption: "2" },
    { dataUrl: sampleImg, caption: "3" },
    { dataUrl: sampleImg, caption: "4" },
  ]);
  assert.equal(cleanedAllValid.length, 3);
});

test("mergePartialSnapshotSections restores only selected sections without touching other live data", () => {
  const live = {
    inventory: [{ id: 1, name: "LIVE_REAGENT" }],
    staff: [{ emp_id: "32726", name: "Jamal" }, { emp_id: "99999", name: "NEW_STAFF" }],
    handovers: [{ text: "LIVE_HANDOVER", photos: [{ id: "1" }] }],
  };
  const snap = {
    inventory: [{ id: 1, name: "OLD_REAGENT" }],
    staff: [{ emp_id: "32726", name: "Jamal" }],
    handovers: [{ text: "OLD_HANDOVER" }],
  };

  const merged = mergePartialSnapshotSections(live, snap, ["inventory"]);
  assert.deepEqual(merged.nextState.inventory, snap.inventory);
  assert.deepEqual(merged.nextState.staff, live.staff);
  assert.deepEqual(merged.nextState.handovers, live.handovers);
  assert.equal(merged.restoredSections.length, 1);
});

test("computeAccreditationReadiness calculates compliance pillars and counts handover photos", () => {
  const future = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
  const report = computeAccreditationReadiness({
    inventory: [
      { lab_boxes: 3, lab_carts: 0, pack_size: 2, expiry: future },
      { lab_boxes: 0, lab_carts: 1, pack_size: 1, expiry: future },
    ],
    fridges: [{ temp: 4.5, min: 2, max: 8 }],
    capaLogs: [{ status: "مغلق" }, { status: "مفتوح" }],
    devices: [{ status: "يعمل" }],
    policies: new Array(10).fill({ title: "SOP" }),
    handovers: [
      { text: "تم التسليم", photos: [{ id: "1", dataUrl: "data:image/jpeg;base64,abc" }] },
      { text: "ملاحظة نصية" },
    ],
  });
  assert.equal(report.pillars.length, 5);
  assert.equal(report.handoversWithPhotos, 1);
  assert.equal(report.totalHandovers, 2);
  assert.ok(report.overallPercent >= 60 && report.overallPercent <= 100);
});
