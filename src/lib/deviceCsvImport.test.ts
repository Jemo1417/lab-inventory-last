import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDeviceCsvConfirmationSummary,
  buildDeviceCsvTemplate,
  mergeDevicesFromCsv,
  normalizeMaintenanceDate,
  parseCsvRows,
  type LabDeviceRecord,
} from "./deviceCsvImport";

const BASE_DEVICES: LabDeviceRecord[] = [
  {
    id: 101,
    name: "Cobas c311",
    serial: "SN-C311-01",
    dept: "الكيمياء الحيوية (Core Lab)",
    saturdayMaint: "مجدولة ليوم السبت + تحضير كال جديد conCC",
    calControl: "conCC Pass",
    updatedBy: "Jamal Asiri",
    maintenanceLogs: [],
  },
];

test("parseCsvRows handles UTF-8 BOM, quoted commas, escaped quotes, and semicolons", () => {
  const csv =
    '\uFEFF"الجهاز";"الرقم التسلسلي";"ملاحظات الصيانة"\r\n"Architect ""ci8200""";"SN-8200";"فحص, تنظيف ومعايرة"';
  const rows = parseCsvRows(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[1][0], 'Architect "ci8200"');
  assert.equal(rows[1][2], "فحص, تنظيف ومعايرة");
});

test("normalizeMaintenanceDate converts Arabic-Indic digits and DD/MM/YYYY to ISO dates", () => {
  assert.equal(normalizeMaintenanceDate("١٤/٠٣/٢٠٢٦"), "2026-03-14");
  assert.equal(normalizeMaintenanceDate("2026/3/7"), "2026-03-07");
  assert.equal(normalizeMaintenanceDate("2026-02-28"), "2026-02-28");
});

test("mergeDevicesFromCsv merges multiple historical maintenance logs into one device sorted newest-first and deduplicates", () => {
  const csv = [
    "Device,Serial,Department,Maintenance Date,Maintenance Type,Maintenance Notes,Cal Control,Technician",
    "Cobas c311,SN-C311-01,Chemistry,07/03/2026,صيانة يوم السبت,تنظيف المجسات ✓,conCC Pass,فيصل يحيى",
    "Cobas c311,SN-C311-01,Chemistry,14/03/2026,صيانة يوم السبت,معايرة المصباح الضوئي ✓,conCC Pass,جمال عسيري",
    "Cobas c311,SN-C311-01,Chemistry,14/03/2026,صيانة يوم السبت,معايرة المصباح الضوئي ✓,conCC Pass,جمال عسيري",
    "Sysmex XN-1000,SN-XN-55,Hematology,10/03/2026,صيانة وقائية (PM),غسيل حجرة العد بنجاح ✓,XN-CHECK L1/L2,جمال عسيري",
  ].join("\n");

  const result = mergeDevicesFromCsv(BASE_DEVICES, csv, { nowMs: 1700000000000 });
  assert.equal(result.errors.length, 0);
  assert.equal(result.addedDevices, 1);
  assert.equal(result.updatedDevices, 1);
  assert.equal(result.addedLogs, 3); // duplicate 14/03/2026 row was ignored
  assert.equal(result.devices.length, 2);

  const cobas = result.devices.find((d) => d.serial === "SN-C311-01");
  assert.ok(cobas);
  assert.equal(cobas.maintenanceLogs?.length, 2);
  assert.equal(cobas.maintenanceLogs?.[0].date, "2026-03-14");
  assert.equal(cobas.maintenanceLogs?.[1].date, "2026-03-07");
  assert.ok(cobas.saturdayMaint.includes("2026-03-14"));

  const sysmex = result.devices.find((d) => d.serial === "SN-XN-55");
  assert.ok(sysmex);
  assert.equal(sysmex.dept, "أمراض الدم (Hematology)");
  assert.equal(sysmex.maintenanceLogs?.length, 1);
});

test("mergeDevicesFromCsv round-trips buildDeviceCsvTemplate cleanly", () => {
  const templateCsv = buildDeviceCsvTemplate();
  const result = mergeDevicesFromCsv([], templateCsv, { nowMs: 1700000005000 });
  assert.equal(result.errors.length, 0);
  assert.equal(result.addedDevices, 2); // Cobas c311 (2 logs) + Architect i2000SR (1 log)
  assert.equal(result.updatedDevices, 0);
  assert.equal(result.addedLogs, 3);
  const cobas = result.devices.find((d) => d.name === "Cobas c311");
  assert.equal(cobas?.maintenanceLogs?.length, 2);
});

test("mergeDevicesFromCsv safely rejects empty or header-only CSV without mutating existing devices", () => {
  const emptyRes = mergeDevicesFromCsv(BASE_DEVICES, "   ");
  assert.equal(emptyRes.addedDevices, 0);
  assert.equal(emptyRes.devices.length, 1);
  assert.ok(emptyRes.errors.length > 0);

  const headerOnly = mergeDevicesFromCsv(BASE_DEVICES, "الجهاز,الرقم التسلسلي,القسم");
  assert.equal(headerOnly.addedDevices, 0);
  assert.equal(headerOnly.devices.length, 1);
  assert.ok(headerOnly.errors.length > 0);
});

test("buildDeviceCsvConfirmationSummary reports new devices vs existing updates accurately", () => {
  const mixed = buildDeviceCsvConfirmationSummary({
    addedDevices: 2,
    updatedDevices: 1,
    addedLogs: 4,
    skippedCount: 1,
    totalRowsProcessed: 4,
  });
  assert.equal(mixed.canConfirm, true);
  assert.equal(mixed.newDevicesCount, 2);
  assert.equal(mixed.existingUpdatesCount, 1);
  assert.equal(mixed.addedLogsCount, 4);
  assert.equal(mixed.skippedCount, 1);
  assert.ok(mixed.detailText.includes("(2)"));
  assert.ok(mixed.detailText.includes("(1)"));

  const newOnly = buildDeviceCsvConfirmationSummary({
    addedDevices: 3,
    updatedDevices: 0,
    addedLogs: 3,
    skippedCount: 0,
    totalRowsProcessed: 3,
  });
  assert.equal(newOnly.canConfirm, true);
  assert.ok(newOnly.detailText.includes("دون تعديل أي أجهزة قائمة"));

  const updatesOnly = buildDeviceCsvConfirmationSummary({
    addedDevices: 0,
    updatedDevices: 2,
    addedLogs: 2,
    skippedCount: 0,
    totalRowsProcessed: 2,
  });
  assert.equal(updatesOnly.canConfirm, true);
  assert.ok(updatesOnly.detailText.includes("دون إنشاء أجهزة جديدة"));

  const empty = buildDeviceCsvConfirmationSummary({
    addedDevices: 0,
    updatedDevices: 0,
    addedLogs: 0,
    skippedCount: 2,
    totalRowsProcessed: 0,
  });
  assert.equal(empty.canConfirm, false);
});
