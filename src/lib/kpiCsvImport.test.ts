import test from "node:test";
import assert from "node:assert/strict";
import {
  detectCsvDelimiter,
  mergeKpiListFromCsv,
  normalizeDigits,
  parseCsvRows,
  type LabKpiRecord,
} from "./kpiCsvImport";

const BASE_KPIS: LabKpiRecord[] = [
  {
    id: "KPI-01",
    code: "KPI-01",
    name: "نسبة العينات المرفوضة (Sample Rejection Rate)",
    phase: "Pre-Analytical (ما قبل التحليل)",
    standard: "CBAHI LB.15 / CAP GEN",
    dir: "min",
    target: 2.0,
    prev: 1.4,
    actual: 1.1,
    unit: "%",
  },
  {
    id: "KPI-07",
    code: "KPI-07",
    name: "زمن إصدار نتائج فحوصات الطوارئ أقل من 45 دقيقة (STAT TAT Compliance)",
    phase: "Post-Analytical (ما بعد التحليل)",
    standard: "CBAHI LB.22 / CAP",
    dir: "max",
    target: 90.0,
    prev: 93.4,
    actual: 95.6,
    unit: "%",
  },
];

test("parseCsvRows handles UTF-8 BOM, quoted commas, escaped quotes, and semicolons", () => {
  const commaCsv = '\uFEFF"رمز المؤشر","اسم مؤشر الأداء (KPI)","القراءة الفعلية"\r\n"KPI-01","عينة ""طوارئ"", مرفوضة","0.8%"';
  const rows = parseCsvRows(commaCsv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0][0], "رمز المؤشر");
  assert.equal(rows[1][1], 'عينة "طوارئ", مرفوضة');
  assert.equal(rows[1][2], "0.8%");

  const semiCsv = "Code;Name;Target;Actual\nKPI-13;Microbiology TAT;95;98.2";
  assert.equal(detectCsvDelimiter(semiCsv), ";");
  const semiRows = parseCsvRows(semiCsv);
  assert.equal(semiRows.length, 2);
  assert.equal(semiRows[1][0], "KPI-13");
  assert.equal(semiRows[1][3], "98.2");
});

test("mergeKpiListFromCsv round-trips exported 9-column Arabic CSV and appends new KPIs", () => {
  const csv = [
    '"رمز المؤشر","اسم مؤشر الأداء (KPI)","المرحلة / القسم","المعيار المرجعي","المستهدف","الشهر السابق","القراءة الفعلية","الوحدة","التقييم"',
    '"KPI-01","نسبة العينات المرفوضة (Sample Rejection Rate)","Pre-Analytical (ما قبل التحليل)","CBAHI LB.15 / CAP GEN","2","1.1","0.7","%","محقق للهدف (Pass)"',
    '"KPI-13","التزام زمن تسليم مزارع الميكروبيولوجي (Microbiology TAT)","Analytical (المرحلة التحليلية)","CAP MIC.11020","95","94.5","97.4","%","محقق للهدف (Pass)"',
  ].join("\n");

  const result = mergeKpiListFromCsv(BASE_KPIS, csv, 1700000000000);
  assert.equal(result.errors.length, 0);
  assert.equal(result.importedCount, 2);
  assert.equal(result.updatedCount, 1);
  assert.equal(result.addedCount, 1);
  assert.equal(result.kpis.length, 3);

  const updated = result.kpis.find((k) => k.code === "KPI-01");
  assert.ok(updated);
  assert.equal(updated.actual, 0.7);
  assert.equal(updated.prev, 1.1);
  assert.equal(updated.dir, "min");

  const added = result.kpis.find((k) => k.code === "KPI-13");
  assert.ok(added);
  assert.equal(added.name, "التزام زمن تسليم مزارع الميكروبيولوجي (Microbiology TAT)");
  assert.equal(added.target, 95);
  assert.equal(added.actual, 97.4);
  assert.equal(added.dir, "max");
  assert.equal(added.unit, "%");
});

test("mergeKpiListFromCsv normalizes Arabic-Indic numerals, operator hints, and auto-shifts prev on partial update", () => {
  assert.equal(normalizeDigits("٩٨.٥%"), "98.5%");

  const csv = [
    "Code,Name,Target,Actual",
    "KPI-07,,≥ 92%,٩٨.٤%",
    "KPI-14,معدل أخطاء إدخال العينات (Entry Error Rate),≤ 0.5%,0.3%",
  ].join("\n");

  const result = mergeKpiListFromCsv(BASE_KPIS, csv);
  assert.equal(result.updatedCount, 1);
  assert.equal(result.addedCount, 1);

  const k7 = result.kpis.find((k) => k.code === "KPI-07")!;
  assert.equal(k7.actual, 98.4);
  assert.equal(k7.prev, 95.6); // Shifted from previous actual
  assert.equal(k7.target, 92);
  assert.equal(k7.dir, "max");

  const k14 = result.kpis.find((k) => k.code === "KPI-14")!;
  assert.equal(k14.dir, "min");
  assert.equal(k14.target, 0.5);
  assert.equal(k14.actual, 0.3);
});

test("mergeKpiListFromCsv safely rejects empty or header-only CSV without mutating existing records", () => {
  const emptyRes = mergeKpiListFromCsv(BASE_KPIS, "   \n  ");
  assert.equal(emptyRes.importedCount, 0);
  assert.equal(emptyRes.kpis.length, BASE_KPIS.length);
  assert.ok(emptyRes.errors.length > 0);

  const headerOnly = mergeKpiListFromCsv(BASE_KPIS, "رمز المؤشر,اسم مؤشر الأداء,القراءة الفعلية");
  assert.equal(headerOnly.importedCount, 0);
  assert.equal(headerOnly.kpis.length, BASE_KPIS.length);
  assert.ok(headerOnly.errors.length > 0);
});
