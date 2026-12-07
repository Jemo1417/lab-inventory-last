import test from "node:test";
import assert from "node:assert/strict";
import { normalizeIsoDate, parseGs1Barcode } from "./gs1Barcode";

test("parseGs1Barcode parses parenthesized Abbott GS1 string", () => {
  const res = parseGs1Barcode("(01)00884999038110(17)261128(10)ABB-44");
  assert.equal(res.isGs1, true);
  assert.equal(res.barcode, "00884999038110");
  assert.equal(res.gtin, "00884999038110");
  assert.equal(res.expiry, "2026-11-28");
  assert.equal(res.lot, "ABB-44");
});

test("parseGs1Barcode parses raw DataMatrix GS1 without parentheses and FNC1", () => {
  const res = parseGs1Barcode("]d20100884999038110LOT9921A\u001d17280200");
  assert.equal(res.isGs1, true);
  assert.equal(res.barcode, "00884999038110");
  assert.equal(res.lot, "LOT9921A");
  assert.equal(res.expiry, "2028-02-29");
});

test("parseGs1Barcode parses 2D square DataMatrix GS1 with ]d1 symbology header", () => {
  const res = parseGs1Barcode("]d101008849990381101726112810ABB-44");
  assert.equal(res.isGs1, true);
  assert.equal(res.gtin, "00884999038110");
  assert.equal(res.expiry, "2026-11-28");
  assert.equal(res.lot, "ABB-44");
});

test("parseGs1Barcode parses concatenated 01+17+10 GS1 without FNC1", () => {
  const res = parseGs1Barcode("0100884999038110172611301078334UD00");
  assert.equal(res.isGs1, true);
  assert.equal(res.barcode, "00884999038110");
  assert.equal(res.expiry, "2026-11-30");
  assert.equal(res.lot, "78334UD00");
});

test("parseGs1Barcode preserves plain EAN-13 barcode without inventing lot or expiry", () => {
  const res = parseGs1Barcode("00884999038110");
  assert.equal(res.isGs1, false);
  assert.equal(res.barcode, "00884999038110");
  assert.equal(res.lot, "");
  assert.equal(res.expiry, "");
});

test("normalizeIsoDate converts DD/MM/YYYY, MM/YYYY, MMM YYYY, DD.MM.YY, YYYY/MM, and YYMMDD accurately", () => {
  assert.equal(normalizeIsoDate("2026-11-28"), "2026-11-28");
  assert.equal(normalizeIsoDate("28/11/2026"), "2026-11-28");
  assert.equal(normalizeIsoDate("11/2026"), "2026-11-30");
  assert.equal(normalizeIsoDate("28 NOV 2026"), "2026-11-28");
  assert.equal(normalizeIsoDate("NOV 2026"), "2026-11-30");
  assert.equal(normalizeIsoDate("28.11.26"), "2026-11-28");
  assert.equal(normalizeIsoDate("2026-02"), "2026-02-28");
  assert.equal(normalizeIsoDate("261100"), "2026-11-30");
  assert.equal(normalizeIsoDate("not-a-date"), "");
});

test("parseGs1Barcode handles spaces after AI parentheses", () => {
  const res = parseGs1Barcode("(01) 00884999038110 (17) 261128 (10) ABB-44");
  assert.equal(res.isGs1, true);
  assert.equal(res.barcode, "00884999038110");
  assert.equal(res.expiry, "2026-11-28");
  assert.equal(res.lot, "ABB-44");
});

test("public gs1-parser.js parses structured JSON, GS1 Digital Link, key-value, and URL QR codes", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const vm = await import("node:vm");

  const code = fs.readFileSync(
    path.resolve(process.cwd(), "public/technolabs/gs1-parser.js"),
    "utf8"
  );
  const sandbox: Record<string, any> = { URL, RegExp, Date, JSON, String, Number, Boolean, Array, Object, Math };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox);

  const clientParse = sandbox.parseGs1Barcode;
  assert.equal(typeof clientParse, "function");

  // 1. JSON reagent QR payload
  const jsonQr = clientParse(
    JSON.stringify({
      name: "Abbott Glucose",
      company: "Abbott",
      category: "كيمياء سريرية",
      gtin: "00884999038110",
      lot: "QR-JSON-26",
      expiry: "2027-06-30",
    })
  );
  assert.equal(jsonQr.isQrStructured, true);
  assert.equal(jsonQr.name, "Abbott Glucose");
  assert.equal(jsonQr.company, "Abbott");
  assert.equal(jsonQr.gtin, "00884999038110");
  assert.equal(jsonQr.lot, "QR-JSON-26");
  assert.equal(jsonQr.expiry, "2027-06-30");

  // 2. GS1 Digital Link URL QR payload
  const digitalLink = clientParse(
    "https://id.gs1.org/01/00884999038110/10/DL-LOT-77?17=270915"
  );
  assert.equal(digitalLink.isQrStructured, true);
  assert.equal(digitalLink.isGs1, true);
  assert.equal(digitalLink.gtin, "00884999038110");
  assert.equal(digitalLink.lot, "DL-LOT-77");
  assert.equal(digitalLink.expiry, "2027-09-15");
  assert.equal(
    digitalLink.qrUrl,
    "https://id.gs1.org/01/00884999038110/10/DL-LOT-77?17=270915"
  );

  // 3. Key-value reagent QR label
  const kvQr = clientParse(
    "NAME:Triglyceride Reagent;COMPANY:Abbott;LOT:KV-881;EXP:2027-11-30;GTIN:00884999038110"
  );
  assert.equal(kvQr.isQrStructured, true);
  assert.equal(kvQr.name, "Triglyceride Reagent");
  assert.equal(kvQr.company, "Abbott");
  assert.equal(kvQr.lot, "KV-881");
  assert.equal(kvQr.expiry, "2027-11-30");
  assert.equal(kvQr.gtin, "00884999038110");

  // 4. Plain URL QR payload
  const urlQr = clientParse("https://technolabs.online/reagents/glucose?lot=URL99");
  assert.equal(urlQr.isQrStructured, true);
  assert.equal(urlQr.qrUrl, "https://technolabs.online/reagents/glucose?lot=URL99");
  assert.equal(urlQr.lot, "URL99");

  // 5. DataMatrix GS1 remains non-QR structured
  const dm = clientParse("]d201008849990381101727063010DMLOT1");
  assert.equal(dm.isGs1, true);
  assert.equal(dm.isQrStructured, false);
  assert.equal(dm.qrUrl, "");
  assert.equal(dm.gtin, "00884999038110");
  assert.equal(dm.lot, "DMLOT1");
  assert.equal(dm.expiry, "2027-06-30");

  // 6. Abbott Alinity 2D DataMatrix with AI 11 (MFG), AI 17 (EXP), AI 240 (REF), AI 10 (LOT), AI 21 (Serial)
  const alinityDm = clientParse(
    "]d20100380740112345112501151727123124007P5520\u001d1052418UD00\u001d210008192"
  );
  assert.equal(alinityDm.isGs1, true);
  assert.equal(alinityDm.gtin, "00380740112345");
  assert.equal(alinityDm.expiry, "2027-12-31");
  assert.equal(alinityDm.lot, "52418UD00");
  assert.equal(alinityDm.serial, "0008192");

  // 7. Abbott Alinity space-separated HRI under barcode
  const alinitySpaced = clientParse("01 00380740112345 17 271231 10 61204UQ01");
  assert.equal(alinitySpaced.isGs1, true);
  assert.equal(alinitySpaced.gtin, "00380740112345");
  assert.equal(alinitySpaced.expiry, "2027-12-31");
  assert.equal(alinitySpaced.lot, "61204UQ01");
});

test("parseGs1Barcode extracts Abbott Alinity LOT with extra AIs (11, 240, 30, 91), <GS> tokens, space-separated HRI, and HIBC", async () => {
  const { cleanLotNumber } = await import("./gs1Barcode");

  // AI 11 (MFG) must NOT overwrite EXP, and AI 240 + AI 91 must NOT abort before AI 10 (LOT)
  const alinityComplex = parseGs1Barcode(
    "]d20100380740112345112502011728063024008P1320<GS>91AB01<GS>1047329FP00<GS>2199881"
  );
  assert.equal(alinityComplex.isGs1, true);
  assert.equal(alinityComplex.gtin, "00380740112345");
  assert.equal(alinityComplex.expiry, "2028-06-30");
  assert.equal(alinityComplex.lot, "47329FP00");
  assert.equal(alinityComplex.serial, "99881");

  // Unparenthesized Alinity barcode where AI 11 exists without AI 17 -> expiry stays empty (never MFG!)
  const mfgOnly = parseGs1Barcode("(01)00380740112345(11)250201(10)52418UD00");
  assert.equal(mfgOnly.lot, "52418UD00");
  assert.equal(mfgOnly.expiry, "");

  // Space-separated GS1 HRI
  const spaced = parseGs1Barcode("01 00380740112345 11 250101 17 271231 10 52418UD00");
  assert.equal(spaced.isGs1, true);
  assert.equal(spaced.gtin, "00380740112345");
  assert.equal(spaced.expiry, "2027-12-31");
  assert.equal(spaced.lot, "52418UD00");

  // HIBC secondary barcode with YYMMDD + LOT
  const hibc = parseGs1Barcode("+A07P5520/$$327123152418UD00X");
  assert.equal(hibc.barcode, "A07P5520");
  assert.equal(hibc.expiry, "2027-12-31");
  assert.equal(hibc.lot, "52418UD00");

  // cleanLotNumber sanitization
  assert.equal(cleanLotNumber("LOT: 52418UD00"), "52418UD00");
  assert.equal(cleanLotNumber("[LOT] 47329FP00"), "47329FP00");
  assert.equal(cleanLotNumber("(10) 61204UQ01"), "61204UQ01");
  assert.equal(cleanLotNumber("N/A"), "");
  assert.equal(cleanLotNumber("2027-12-31"), "");
});

