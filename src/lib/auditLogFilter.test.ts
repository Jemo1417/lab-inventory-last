import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveAuditLogCategory,
  countAuditLogsByCategory,
  filterAuditLogsByCategory,
  normalizeExplicitAuditCategory,
} from "./auditLogFilter";

test("normalizeExplicitAuditCategory maps known explicit categories and legacy WA tags", () => {
  assert.equal(normalizeExplicitAuditCategory("INVENTORY"), "INVENTORY");
  assert.equal(normalizeExplicitAuditCategory("SECURITY"), "SECURITY");
  assert.equal(normalizeExplicitAuditCategory("ARCHIVE"), "SECURITY");
  assert.equal(normalizeExplicitAuditCategory("QC"), "QC");
  assert.equal(normalizeExplicitAuditCategory("KPI_CAPA"), "QC");
  assert.equal(normalizeExplicitAuditCategory("STAT"), "QC");
  assert.equal(normalizeExplicitAuditCategory("DEVICE"), "DEVICES");
  assert.equal(normalizeExplicitAuditCategory("STAFF"), "STAFF");
  assert.equal(normalizeExplicitAuditCategory("SYSTEM"), "SYSTEM");
  assert.equal(normalizeExplicitAuditCategory("unknown_tag"), null);
});

test("resolveAuditLogCategory respects explicit category and accurately classifies legacy Arabic/English actions", () => {
  assert.equal(
    resolveAuditLogCategory({
      action: "إنشاء مسودة طلب شراء آلي (PO-001)",
      category: "INVENTORY",
    }),
    "INVENTORY"
  );
  assert.equal(
    resolveAuditLogCategory({
      action: "استيراد ملف إكسل للمخزون",
    }),
    "INVENTORY"
  );
  assert.equal(
    resolveAuditLogCategory({
      action: "قام الموظف جمال (32726) بتغيير كلمة مروره بنجاح",
    }),
    "SECURITY"
  );
  assert.equal(
    resolveAuditLogCategory({
      action: "تشغيل الإصدار المعتمد V8.0 بنظام الدخول الإلزامي وصلاحيات الأدمن",
    }),
    "SECURITY"
  );
  assert.equal(
    resolveAuditLogCategory({
      action: "توثيق فحص ويستجارد للكونترول (Glucose): النتيجة 102",
    }),
    "QC"
  );
  assert.equal(
    resolveAuditLogCategory({
      action: "حفظ تحقق تشغيلة جديدة (Lot-to-Lot): Triglycerides",
    }),
    "QC"
  );
  assert.equal(
    resolveAuditLogCategory({
      action: "استيراد سجل أجهزة وصيانة عبر CSV: جهاز Cobas c311",
    }),
    "DEVICES"
  );
  assert.equal(
    resolveAuditLogCategory({
      action: "تسليم شفت جديد بواسطة Jamal Asiri",
    }),
    "STAFF"
  );
  assert.equal(
    resolveAuditLogCategory({
      action: "رفع تقرير شامل بصيغة PDF إلى Google Drive",
    }),
    "SYSTEM"
  );
});

test("filterAuditLogsByCategory filters accurately and preserves counts across all categories", () => {
  const sampleLogs = [
    { user: "Jamal (32726)", action: "إضافة محلول Glucose للمخزون", time: "23/11/2026 10:00" },
    { user: "Jamal (32726)", action: "إعادة تعيين كلمة مرور الأدمن (32726)", time: "23/11/2026 10:05" },
    { user: "Faisal (1002)", action: "تسجيل كونترول يومي (Westgard QC)", time: "23/11/2026 10:10" },
    { user: "Saqer (1003)", action: "حفظ تحقق تشغيلة جديدة (Lot-to-Lot): Trig 2", time: "23/11/2026 10:12" },
    { user: "Jamal (32726)", action: "صيانة السبت للجهاز Cobas c311", time: "23/11/2026 10:15" },
    { user: "Jamal (32726)", action: "تصدير ملف PDF", time: "23/11/2026 10:20" },
  ];

  const counts = countAuditLogsByCategory(sampleLogs);
  assert.equal(counts.ALL, 6);
  assert.equal(counts.INVENTORY, 1);
  assert.equal(counts.SECURITY, 1);
  assert.equal(counts.QC, 2);
  assert.equal(counts.DEVICES, 1);
  assert.equal(counts.STAFF, 0);
  assert.equal(counts.SYSTEM, 1);

  const qcOnly = filterAuditLogsByCategory(sampleLogs, "QC");
  assert.equal(qcOnly.activeCategory, "QC");
  assert.equal(qcOnly.totalCount, 6);
  assert.equal(qcOnly.filteredCount, 2);
  assert.ok(qcOnly.items.every((item) => item.resolvedCategory === "QC"));

  const secOnly = filterAuditLogsByCategory(sampleLogs, "SECURITY");
  assert.equal(secOnly.filteredCount, 1);
  assert.equal(secOnly.items[0].resolvedCategory, "SECURITY");

  const emptyStaff = filterAuditLogsByCategory(sampleLogs, "STAFF");
  assert.equal(emptyStaff.filteredCount, 0);
  assert.deepEqual(emptyStaff.items, []);

  // Unknown filter safely falls back to ALL
  const fallback = filterAuditLogsByCategory(sampleLogs, "INVALID" as never);
  assert.equal(fallback.activeCategory, "ALL");
  assert.equal(fallback.filteredCount, 6);
});
