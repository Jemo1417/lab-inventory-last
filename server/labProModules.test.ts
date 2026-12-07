import test from "node:test";
import assert from "node:assert/strict";
import { parseReagentLabelText } from "./labAutomation.ts";
import {
  buildAutoCapaFromEqa,
  buildThermalLabelHtml,
  evaluateCriticalSlaStatus,
  evaluateEqaSubmission,
  evaluateStaffCompetencies,
  parseInstrumentImportData,
} from "./labProModules.ts";

test("parseReagentLabelText extracts reagent name, Abbott company, LOT, expiry, GTIN, and pack size from OCR text", () => {
  const sampleOcr = [
    "ABBOTT DIAGNOSTICS",
    "ALINITY c GLUCOSE",
    "REF: 07P5520   4 x 150 Tests",
    "LOT: 88412UD00",
    "EXP: 2027-11",
    "GTIN: 00884999038189",
  ].join("\n");

  const parsed = parseReagentLabelText(sampleOcr);
  assert.equal(parsed.name.toLowerCase(), "alinity c glucose");
  assert.equal(parsed.company, "Abbott Diagnostics");
  assert.equal(parsed.lot, "88412UD00");
  assert.equal(parsed.expiry, "2027-11-30");
  assert.equal(parsed.barcode, "00884999038189");
  assert.equal(parsed.pack_size, 4);
  assert.equal(parsed.category, "كيمياء حيوية");
});

test("evaluateEqaSubmission scores SDI and triggers auto-CAPA when |SDI| > 2.0", () => {
  const pass = evaluateEqaSubmission({
    program: "CAP Survey CHM-A",
    cycle: "2026-Q4",
    analyte: "Glucose",
    labValue: 102,
    peerMean: 100,
    peerSd: 2,
  });
  assert.equal(pass.sdi, 1);
  assert.equal(pass.status, "ACCEPTABLE");
  assert.equal(pass.requiresCapa, false);

  const fail = evaluateEqaSubmission({
    id: "EQA-FAIL-1",
    program: "Bio-Rad EQAS",
    cycle: "Cycle-09",
    analyte: "Troponin-I",
    labValue: 55,
    peerMean: 45,
    peerSd: 3.5,
    submittedBy: "Jamal Asiri",
  });
  assert.equal(fail.status, "UNACCEPTABLE");
  assert.equal(fail.requiresCapa, true);

  const capa = buildAutoCapaFromEqa(fail, []);
  assert.ok(capa);
  assert.equal(capa?.linkedEqaId, "EQA-FAIL-1");
  assert.match(capa?.type || "", /EQA\/PT/);
  assert.equal(buildAutoCapaFromEqa(fail, [capa!]), null);
});

test("evaluateCriticalSlaStatus tracks countdown and escalates once overdue unacknowledged", () => {
  const nowMs = Date.UTC(2026, 10, 18, 12, 0, 0);
  const ok = evaluateCriticalSlaStatus({ id: 1, createdAtMs: nowMs - 4 * 60_000, slaMinutes: 15 }, nowMs);
  assert.equal(ok.tier, "ON_TRACK");
  assert.equal(ok.countdownLabel, "11:00");
  assert.equal(ok.shouldEscalateNow, false);

  const urgent = evaluateCriticalSlaStatus({ id: 2, createdAtMs: nowMs - 12 * 60_000, slaMinutes: 15 }, nowMs);
  assert.equal(urgent.tier, "URGENT_5M");
  assert.equal(urgent.shouldEscalateNow, false);

  const overdue = evaluateCriticalSlaStatus({ id: 3, createdAtMs: nowMs - 20 * 60_000, slaMinutes: 15 }, nowMs);
  assert.equal(overdue.tier, "OVERDUE");
  assert.equal(overdue.shouldEscalateNow, true);

  const alreadyEsc = evaluateCriticalSlaStatus(
    { id: 4, createdAtMs: nowMs - 20 * 60_000, slaMinutes: 15, escalatedAt: "2026-11-18T11:55:00Z" },
    nowMs
  );
  assert.equal(alreadyEsc.shouldEscalateNow, false);
});

test("evaluateStaffCompetencies detects expired SCFHS licenses and overdue CAP assessments", () => {
  const now = new Date("2026-11-18T00:00:00Z");
  const summary = evaluateStaffCompetencies(
    [
      {
        name: "Jamal Asiri",
        emp_id: "32726",
        scfhsLicenseNo: "SCFHS-112233",
        scfhsExpiry: "2028-01-01",
        competencyDevices: ["Architect ci8200"],
        nextAssessmentDate: "2027-06-01",
      },
      {
        name: "Faisal Yahya",
        emp_id: "32731",
        scfhsLicenseNo: "SCFHS-445566",
        scfhsExpiry: "2026-12-05",
        nextAssessmentDate: "2026-11-01",
      },
      {
        name: "Expired Tech",
        emp_id: "39999",
        scfhsExpiry: "2026-10-01",
      },
    ],
    now
  );

  assert.equal(summary.expiredLicenses, 1);
  assert.equal(summary.expiringSoonLicenses, 1);
  assert.equal(summary.overdueAssessments, 1);
  assert.equal(summary.records[0].licenseTier, "VALID");
  assert.equal(summary.records[1].licenseTier, "EXPIRING_30D");
  assert.equal(summary.records[1].assessmentTier, "OVERDUE");
  assert.equal(summary.records[2].licenseTier, "EXPIRED");
});

test("parseInstrumentImportData parses both CSV and HL7 ORU^R01 streams accurately", () => {
  const csv = [
    "Test,Result,Mean,SD,Lot,Performed,Repeats,TAT,Device",
    "Glucose QC L1,101.2,100,2,88412UD00,420,2,18,Architect c8000",
    "Troponin-I QC,95.0,80,3,3P2501,110,4,14,Architect i2000",
  ].join("\n");

  const parsedCsv = parseInstrumentImportData(csv);
  assert.equal(parsedCsv.format, "CSV");
  assert.equal(parsedCsv.rows.length, 2);
  assert.equal(parsedCsv.rejectedCount, 1);
  assert.equal(parsedCsv.totalPerformedTests, 530);
  assert.equal(parsedCsv.totalQcRepeats, 6);
  assert.equal(parsedCsv.rows[1].westgardStatus, "REJECT");

  const hl7 = [
    "MSH|^~\\&|ARCHITECT_CI8200|ABHA_LAB|LIS|HOSP|202611181030||ORU^R01|1001|P|2.3.1",
    "OBX|1|NM|GLUC^Glucose QC||100.5|mg/dL|96-104|N||F|||||LOT7788",
    "OBX|2|NM|K^Potassium QC||6.9|mmol/L|3.8-4.2|HH||F|||||LOT7799",
  ].join("\n");

  const parsedHl7 = parseInstrumentImportData(hl7);
  assert.equal(parsedHl7.format, "HL7");
  assert.equal(parsedHl7.rows.length, 2);
  assert.equal(parsedHl7.rows[0].westgardStatus, "ACCEPT");
  assert.equal(parsedHl7.rows[1].westgardStatus, "REJECT");
  assert.equal(parsedHl7.rejectedCount, 1);
});

test("buildThermalLabelHtml outputs escaped RTL sticker markup with barcode & on-board expiry", () => {
  const html = buildThermalLabelHtml({
    title: "Architect Glucose",
    company: "Abbott Diagnostics",
    barcode: "00884999038189",
    lot: "88412UD00",
    packExpiry: "2027-11-30",
    openedAt: "2026-11-18",
    onBoardExpiry: "2026-12-16",
    device: "Architect c8000",
    operator: "Jamal <Admin>",
  });
  assert.match(html, /Architect Glucose/);
  assert.match(html, /88412UD00/);
  assert.match(html, /2026-12-16/);
  assert.match(html, /Jamal &lt;Admin&gt;/);
});
