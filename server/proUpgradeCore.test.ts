import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBaselinePredictivePo,
  buildClinicalContextSnapshot,
  computeAccreditationAuditSeal,
  computeExecutiveAnalytics,
  daysUntilExpiry,
  findWorkspaceForTab,
  getVisibleWorkspaces,
} from "./proUpgradeCore";

const FIXED_NOW = new Date("2026-11-19T10:00:00.000Z");

test("daysUntilExpiry handles expired, expiring soon, future, and invalid dates", () => {
  assert.equal(daysUntilExpiry("2026-11-10", FIXED_NOW), -9);
  assert.equal(daysUntilExpiry("2026-11-29", FIXED_NOW), 10);
  assert.equal(daysUntilExpiry("2027-03-01", FIXED_NOW), 102);
  assert.equal(daysUntilExpiry("", FIXED_NOW), null);
  assert.equal(daysUntilExpiry("invalid-date", FIXED_NOW), null);
});

test("computeExecutiveAnalytics classifies FEFO inventory, fridge ranges, KPIs, and burn-rate risks accurately", () => {
  const analytics = computeExecutiveAnalytics(
    {
      inventory: [
        {
          id: 1,
          name: "Troponin-I",
          company: "Abbott",
          category: "الهرمونات",
          pack_size: 1,
          lab_boxes: 1,
          lab_carts: 0,
          wh_boxes: 0,
          expiry: "2027-04-01",
          monthly_usage: 30,
        },
        {
          id: 2,
          name: "Glucose",
          company: "Abbott",
          category: "كيمياء حيوية",
          pack_size: 2,
          lab_boxes: 3,
          lab_carts: 0,
          wh_boxes: 2,
          expiry: "2026-12-05",
          monthly_usage: 15,
        },
        {
          id: 3,
          name: "Expired Reagent",
          company: "Roche",
          category: "كيمياء حيوية",
          pack_size: 1,
          lab_boxes: 4,
          expiry: "2026-11-01",
        },
        {
          id: 4,
          name: "Creatinine Healthy",
          company: "Bio-Rad",
          category: "كيمياء حيوية",
          pack_size: 2,
          lab_boxes: 10,
          wh_boxes: 10,
          expiry: "2027-10-01",
          monthly_usage: 5,
        },
      ],
      fridges: [
        { name: "ثلاجة الكيمياء 1", temp: 4.5, min: 2, max: 8 },
        { name: "ثلاجة بنك الدم", temp: 10.2, min: 2, max: 6 },
        { name: "فريزر البلازما", temp: -21.0, min: -25, max: -15 },
      ],
      devices: [
        { name: "Architect c8000", status: "يعمل بكفاءة" },
        { name: "Sysmex XN-1000", status: "متوقف للصيانة" },
      ],
      qualityKpis: [
        { name: "STAT TAT", actual: 97, target: 95, status: "مطابق" },
        { name: "Sample Rejection", actual: 88, target: 95, status: "مخالف" },
      ],
      capaLogs: [
        { title: "CAPA 1", status: "مفتوح" },
        { title: "CAPA 2", status: "مغلق" },
      ],
      criticalLogs: [{ test: "K+", value: "6.5" }],
    },
    FIXED_NOW
  );

  assert.equal(analytics.fefo.total, 4);
  assert.equal(analytics.fefo.lowStock, 1);
  assert.equal(analytics.fefo.expiringSoon, 1);
  assert.equal(analytics.fefo.expired, 1);
  assert.equal(analytics.fefo.healthy, 1);
  assert.equal(analytics.fefo.compliancePct, 50);

  assert.equal(analytics.coldChain.total, 3);
  assert.equal(analytics.coldChain.inRangeCount, 2);
  assert.equal(analytics.coldChain.outOfRangeCount, 1);
  assert.equal(analytics.coldChain.points[1].inRange, false);
  assert.equal(analytics.coldChain.points[1].deviation, 4.2);

  assert.equal(analytics.quality.openCapaCount, 1);
  assert.equal(analytics.quality.compliancePct, 50);
  assert.equal(analytics.quality.trend.length, 6);
  assert.equal(analytics.devicesOperationalPct, 50);
  assert.equal(analytics.criticalCount, 1);

  assert.ok(analytics.burnRateTopRisks.length >= 2);
  assert.equal(analytics.burnRateTopRisks[0].name, "Troponin-I");
  assert.equal(analytics.burnRateTopRisks[0].priority, "urgent");
});

test("buildClinicalContextSnapshot extracts only live anomalies without bloating payload", () => {
  const snapshot = buildClinicalContextSnapshot(
    {
      inventory: [
        { name: "Troponin-I", company: "Abbott", lab_boxes: 1, pack_size: 1, expiry: "2027-01-01" },
        { name: "Albumin", company: "Abbott", lab_boxes: 8, pack_size: 2, expiry: "2027-09-01" },
      ],
      fridges: [
        { name: "ثلاجة 1", temp: 9.4, min: 2, max: 8 },
        { name: "ثلاجة 2", temp: 4.1, min: 2, max: 8 },
      ],
      devices: [{ name: "Cobas e411", dept: "الهرمونات", status: "تحت الصيانة" }],
      lotVerifications: [{ id: 1 }, { id: 2 }],
    },
    FIXED_NOW
  );

  assert.equal(snapshot.inventorySummary.total, 2);
  assert.equal(snapshot.inventorySummary.lowStockCount, 1);
  assert.equal(snapshot.inventorySummary.criticalItems.length, 1);
  assert.equal(snapshot.coldChainSummary.outOfRangeCount, 1);
  assert.equal(snapshot.coldChainSummary.alerts[0].name, "ثلاجة 1");
  assert.equal(snapshot.devicesSummary.downOrMaintenance.length, 1);
  assert.equal(snapshot.qualitySummary.lotVerificationsCount, 2);
});

test("buildBaselinePredictivePo creates structured items and budget from real stock risks", () => {
  const po = buildBaselinePredictivePo(
    {
      inventory: [
        { id: 10, name: "Glucose Hexokinase", company: "Abbott", lab_boxes: 0, lab_carts: 1, pack_size: 1, monthly_usage: 60 },
      ],
    },
    FIXED_NOW
  );

  assert.match(po.poNumber, /^PO-2026-\d{4}$/);
  assert.equal(po.recommendedSupplier, "Abbott");
  assert.equal(po.priorityLevel, "urgent");
  assert.equal(po.items.length, 1);
  assert.equal(po.items[0].name, "Glucose Hexokinase");
  assert.ok(po.estimatedBudgetSar > 0);
});

test("computeAccreditationAuditSeal is deterministic and tamper-evident", () => {
  const seal1 = computeAccreditationAuditSeal({
    documentId: "ACC-2026-001",
    sections: ["quality", "inventory", "fridges"],
    preparedBy: "أحمد القحطاني",
    approvedBy: "جمال عسيري",
    issuedAt: "2026-11-19T10:00:00Z",
    summaryHashInput: "total:45|capa:1",
  });
  const seal2 = computeAccreditationAuditSeal({
    documentId: "ACC-2026-001",
    sections: ["fridges", "inventory", "quality"],
    preparedBy: "أحمد القحطاني",
    approvedBy: "جمال عسيري",
    issuedAt: "2026-11-19T10:00:00Z",
    summaryHashInput: "total:45|capa:1",
  });
  const tampered = computeAccreditationAuditSeal({
    documentId: "ACC-2026-001",
    sections: ["fridges", "inventory", "quality"],
    preparedBy: "أحمد القحطاني",
    approvedBy: "جمال عسيري",
    issuedAt: "2026-11-19T10:00:00Z",
    summaryHashInput: "total:44|capa:1",
  });

  assert.match(seal1, /^TL-[A-F0-9]{16}$/);
  assert.equal(seal1, seal2);
  assert.notEqual(seal1, tampered);
});

test("RBAC workspace grouping hides admin-only tabs for regular staff and exposes them for admin", () => {
  const regular = getVisibleWorkspaces(false);
  const admin = getVisibleWorkspaces(true);

  const regularTabIds = regular.flatMap((w) => w.tabs.map((t) => t.id));
  const adminTabIds = admin.flatMap((w) => w.tabs.map((t) => t.id));

  assert.equal(regularTabIds.includes("adminReports"), false);
  assert.equal(regularTabIds.includes("whatsappAlerts"), false);
  assert.equal(adminTabIds.includes("adminReports"), true);
  assert.equal(adminTabIds.includes("whatsappAlerts"), true);
  assert.equal(findWorkspaceForTab("executive").id, "command");
  assert.equal(findWorkspaceForTab("capTeaPolicy").id, "quality");
});

test("computeExecutiveAnalytics parses string fridge temperatures with units and Arabic ranges", () => {
  const res = computeExecutiveAnalytics(
    {
      fridges: [
        { name: "ثلاجة محاليل الكيمياء #1", temp: "4.2 °C", range: "2°C - 8°C" } as any,
        { name: "ثلاجة وحدات الدم", temp: "3.8 °C", range: "1°C - 6°C" } as any,
        { name: "فريزر البلازما المجمدة", temp: "-32.0 °C", range: "أقل من -30°C" } as any,
      ],
    },
    FIXED_NOW
  );
  assert.equal(res.coldChain.total, 3);
  assert.equal(res.coldChain.inRangeCount, 3);
  assert.equal(res.coldChain.outOfRangeCount, 0);
  assert.equal(res.coldChain.stabilityPct, 100);
  assert.equal(res.coldChain.points[0].temp, 4.2);
  assert.equal(res.coldChain.points[2].temp, -32.0);
});
