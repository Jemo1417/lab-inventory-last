import test from "node:test";
import assert from "node:assert/strict";
import {
  findMatchingReagent,
  normalizeExpiryDate,
  parseInventoryBarcode,
} from "./inventoryBarcode";

test("parseInventoryBarcode decodes GS1 DataMatrix (parenthesized and raw FNC1)", () => {
  const parenthesized = parseInventoryBarcode(
    "(01)04015630982127(17)270630(10)LOT-81614(21)SN9921",
    "data_matrix"
  );
  assert.equal(parenthesized.symbology, "data_matrix");
  assert.equal(parenthesized.isGs1, true);
  assert.equal(parenthesized.gtin, "04015630982127");
  assert.equal(parenthesized.expiryDate, "2027-06-30");
  assert.equal(parenthesized.lotNumber, "LOT-81614");
  assert.equal(parenthesized.serial, "SN9921");

  const rawDm = parseInventoryBarcode(
    "]d201040156309821271727120010ABB44120\u001d21SER01",
    "data_matrix"
  );
  assert.equal(rawDm.symbology, "data_matrix");
  assert.equal(rawDm.isGs1, true);
  assert.equal(rawDm.gtin, "04015630982127");
  assert.equal(rawDm.expiryDate, "2027-12-31");
  assert.equal(rawDm.lotNumber, "ABB44120");
  assert.equal(rawDm.serial, "SER01");
});

test("parseInventoryBarcode decodes QR Code JSON reagent payloads", () => {
  const payload = JSON.stringify({
    name: "Architect Creatinine Reagent",
    category: "Biochemistry",
    lotNumber: "ABB-77210",
    expiryDate: "2027-09-30",
    supplier: "Abbott Laboratories",
    storageTemp: "2°C - 8°C",
    gtin: "00884999001234",
    quantity: 4,
    unit: "Kits",
  });

  const decoded = parseInventoryBarcode(payload, "qr_code");
  assert.equal(decoded.symbology, "qr_code");
  assert.equal(decoded.isQrStructured, true);
  assert.equal(decoded.formatLabel, "QR Code");
  assert.equal(decoded.name, "Architect Creatinine Reagent");
  assert.equal(decoded.category, "Biochemistry");
  assert.equal(decoded.lotNumber, "ABB-77210");
  assert.equal(decoded.expiryDate, "2027-09-30");
  assert.equal(decoded.supplier, "Abbott Laboratories");
  assert.equal(decoded.storageTemp, "2°C - 8°C");
  assert.equal(decoded.gtin, "00884999001234");
  assert.equal(decoded.quantity, 4);
  assert.equal(decoded.unit, "Kits");
});

test("parseInventoryBarcode decodes QR Code GS1 Digital Link URLs", () => {
  const url =
    "https://id.gs1.org/01/05012345678900/10/QR-7741?17=271130&21=SN440&name=Bio-Rad%20Lyphochek&supplier=Bio-Rad";
  const decoded = parseInventoryBarcode(url, "qr_code");
  assert.equal(decoded.symbology, "qr_code");
  assert.equal(decoded.isGs1, true);
  assert.equal(decoded.formatLabel, "QR Code (GS1 Digital Link)");
  assert.equal(decoded.gtin, "05012345678900");
  assert.equal(decoded.lotNumber, "QR-7741");
  assert.equal(decoded.expiryDate, "2027-11-30");
  assert.equal(decoded.serial, "SN440");
  assert.equal(decoded.name, "Bio-Rad Lyphochek");
  assert.equal(decoded.supplier, "Bio-Rad");
});

test("parseInventoryBarcode decodes QR Code key-value reagent labels and GS1-encoded QR", () => {
  const kv = parseInventoryBarcode(
    "NAME:Sysmex Cellpack DCL;LOT:SYS-99412;EXP:12/2026;SUPPLIER:Sysmex;TEMP:15-30C;CATEGORY:Hematology",
    "qr_code"
  );
  assert.equal(kv.symbology, "qr_code");
  assert.equal(kv.name, "Sysmex Cellpack DCL");
  assert.equal(kv.lotNumber, "SYS-99412");
  assert.equal(kv.expiryDate, "2026-12-31");
  assert.equal(kv.supplier, "Sysmex");
  assert.equal(kv.category, "Hematology");

  const gs1Qr = parseInventoryBarcode("]Q3(01)04015630982127(17)280200(10)QRGS1-09");
  assert.equal(gs1Qr.symbology, "qr_code");
  assert.equal(gs1Qr.isGs1, true);
  assert.equal(gs1Qr.lotNumber, "QRGS1-09");
  assert.equal(gs1Qr.expiryDate, "2028-02-29");
});

test("findMatchingReagent matches by lot number, GTIN/barcode, or reagent name", () => {
  const inventory = [
    {
      id: "r-101",
      name: "Cobas Glucose HK Liquid",
      lotNumber: "LOT-81614",
      barcode: "04015630982127",
      supplier: "Roche Diagnostics",
    },
    {
      id: "r-102",
      name: "Sysmex Cellpack DCL",
      lotNumber: "SYS-99412",
      supplier: "Sysmex Corporation",
    },
  ];

  const matchByLot = findMatchingReagent(
    inventory,
    parseInventoryBarcode("(01)09999999999999(17)270630(10)LOT-81614", "data_matrix")
  );
  assert.equal(matchByLot?.id, "r-101");

  const matchByGtin = findMatchingReagent(
    inventory,
    parseInventoryBarcode("https://id.gs1.org/01/04015630982127", "qr_code")
  );
  assert.equal(matchByGtin?.id, "r-101");

  const matchByName = findMatchingReagent(
    inventory,
    parseInventoryBarcode('{"name":"Sysmex Cellpack DCL","lot":"NEW-LOT"}', "qr_code")
  );
  assert.equal(matchByName?.id, "r-102");

  const noMatch = findMatchingReagent(
    inventory,
    parseInventoryBarcode('{"name":"Abbott Troponin","lot":"UNKNOWN-99"}', "qr_code")
  );
  assert.equal(noMatch, null);
});

test("normalizeExpiryDate handles multiple clinical date formats", () => {
  assert.equal(normalizeExpiryDate("2027-06-30"), "2027-06-30");
  assert.equal(normalizeExpiryDate("270800"), "2027-08-31");
  assert.equal(normalizeExpiryDate("2027/05"), "2027-05-31");
  assert.equal(normalizeExpiryDate("09/2027"), "2027-09-30");
  assert.equal(normalizeExpiryDate("NOV 2027"), "2027-11-30");
});
