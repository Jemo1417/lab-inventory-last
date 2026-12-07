import test from "node:test";
import assert from "node:assert/strict";
import {
  buildInventoryAuditWorkbookPayload,
  buildSpreadsheetFormatRequests,
  mergeInventoryAuditRows,
  sanitizeSheetTextCell,
} from "./inventorySheetsExport.ts";

test("sanitizeSheetTextCell neutralizes formula injection prefixes safely", () => {
  assert.equal(sanitizeSheetTextCell("Cobas Glucose"), "Cobas Glucose");
  assert.equal(sanitizeSheetTextCell("=CMD('calc')"), "'=CMD('calc')");
  assert.equal(sanitizeSheetTextCell("+SUM(A1:A2)"), "'+SUM(A1:A2)");
  assert.equal(sanitizeSheetTextCell("@malicious"), "'@malicious");
  assert.equal(sanitizeSheetTextCell("Line 1\nLine 2"), "Line 1 Line 2");
});

test("mergeInventoryAuditRows unifies dashboard reagents and worker masterState inventory without duplicates", () => {
  const ref = new Date("2026-12-06T12:00:00Z");
  const rows = mergeInventoryAuditRows(
    [
      {
        id: "r-101",
        name: "Cobas Glucose HK Liquid",
        category: "Biochemistry",
        lotNumber: "LOT-81614",
        supplier: "Roche Diagnostics",
        quantity: 6,
        minThreshold: 2,
        expiryDate: "2027-06-30",
        unit: "Kits",
      },
    ],
    {
      inventory: [
        {
          id: "m-dup",
          name: "Cobas Glucose HK Liquid",
          lot: "LOT-81614",
          company: "Roche",
          lab_boxes: 2,
          expiry: "2027-06-30",
        },
        {
          id: "m-2",
          name: "Sysmex Cellpack DCL",
          category: "Hematology",
          lot: "SYS-99412",
          company: "Sysmex",
          lab_boxes: 1,
          min_level: 2,
          expiry: "2026-12-20",
        },
      ],
    },
    ref
  );

  assert.equal(rows.length, 2);
  assert.equal(rows[0].auditStatusEn, "Nominal");
  assert.equal(rows[1].auditStatusEn, "Expiring Soon");
  assert.equal(rows[1].daysToExpiry, 14);
});

test("buildInventoryAuditWorkbookPayload builds 3 structured tabs with dynamic formulas and KPI counts", () => {
  const ref = new Date("2026-12-06T12:00:00Z");
  const payload = buildInventoryAuditWorkbookPayload({
    reagents: [
      {
        id: "r-1",
        name: "Reagent A",
        category: "Biochemistry",
        lotNumber: "L1",
        supplier: "Roche",
        quantity: 5,
        minThreshold: 2,
        expiryDate: "2027-08-01",
        unit: "Kits",
      },
      {
        id: "r-2",
        name: "Reagent B",
        category: "Hematology",
        lotNumber: "L2",
        supplier: "Sysmex",
        quantity: 1,
        minThreshold: 2,
        expiryDate: "2027-05-01",
        unit: "Boxes",
      },
      {
        id: "r-3",
        name: "Control C",
        category: "Biochemistry",
        lotNumber: "L3",
        supplier: "Bio-Rad",
        quantity: 0,
        minThreshold: 1,
        expiryDate: "2026-10-01",
        unit: "Vials",
      },
    ],
    masterState: {
      auditLogs: [{ time: "2026-12-06 10:00", user: "Jamal", action: "Verified LOT L1" }],
    },
    preparedBy: "Jamal Asiri",
    referenceDate: ref,
  });

  assert.equal(payload.tabs.length, 3);
  assert.equal(payload.tabs[0].tabTitle, "Executive Summary");
  assert.equal(payload.tabs[1].tabTitle, "Inventory Ledger");
  assert.equal(payload.tabs[2].tabTitle, "Audit Trail");

  assert.equal(payload.summaryStats.totalItems, 3);
  assert.equal(payload.summaryStats.totalUnits, 6);
  assert.equal(payload.summaryStats.nominalCount, 1);
  assert.equal(payload.summaryStats.lowStockCount, 1);
  assert.equal(payload.summaryStats.expiredCount, 1);
  assert.equal(payload.summaryStats.auditEntriesCount, 1);

  // Verify dynamic Google Sheets formulas reference 'Inventory Ledger'!
  const summaryText = JSON.stringify(payload.tabs[0].rows);
  assert.ok(summaryText.includes("=COUNTA('Inventory Ledger'!A2:A4)"));
  assert.ok(summaryText.includes("=SUM('Inventory Ledger'!H2:H4)"));
  assert.ok(summaryText.includes("=COUNTIF('Inventory Ledger'!M2:M4"));
});

test("buildSpreadsheetFormatRequests maps exact created sheetIds cleanly", () => {
  const reqs = buildSpreadsheetFormatRequests([
    { sheetId: 0, title: "Executive Summary" },
    { sheetId: 101, title: "Inventory Ledger" },
  ]);
  assert.equal(reqs.length, 6);
  assert.equal(
    (reqs[3] as { updateSheetProperties: { properties: { sheetId: number } } }).updateSheetProperties
      .properties.sheetId,
    101
  );
});
