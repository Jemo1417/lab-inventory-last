import test from "node:test";
import assert from "node:assert/strict";
import {
  advancePurchaseOrderState,
  buildAutoCapaFromWestgard,
  buildOnBoardExpiryDigest,
  buildShiftStartChecklist,
  buildSupplierPoWhatsAppMessage,
  computeRoiCropBox,
  createDraftPurchaseOrder,
  matchReagentFromVisionOrScan,
  resolveActiveShiftWindow,
  resolveShiftRecipientsForCategory,
} from "./labAutomation.ts";

test("computeRoiCropBox centers reticle and constrains output dimensions", () => {
  const box = computeRoiCropBox(1920, 1080, 0.6, 0.5, 720);
  assert.equal(box.sx, Math.round((1920 - box.sw) / 2));
  assert.equal(box.sy, Math.round((1080 - box.sh) / 2));
  assert.ok(box.targetWidth <= 720);
  assert.ok(box.sw < 1920 && box.sh < 1080);
});

test("matchReagentFromVisionOrScan resolves hybrid GS1 DataMatrix + inventory + Abbott catalog", () => {
  const res = matchReagentFromVisionOrScan({
    rawBarcode: "]d201008849990381101727113010LOTAB99",
    inventory: [
      {
        id: 101,
        name: "Architect STAT High Sensitive Troponin-I",
        barcode: "00884999038110",
        lot: "OLDLOT",
        expiry: "2027-01-01",
        pack_size: 2,
        lab_boxes: 1,
        lab_carts: 1,
        wh_boxes: 2,
        wh_carts: 0,
        onboard_days: 30,
      },
    ],
  });

  assert.equal(res.recognized, true);
  assert.equal(res.resolved.name, "Architect STAT High Sensitive Troponin-I");
  assert.equal(res.resolved.company, "Abbott Diagnostics");
  assert.equal(res.resolved.lot, "LOTAB99");
  assert.equal(res.resolved.expiry, "2027-11-30");
  assert.equal(res.resolved.labQty, 3);
  assert.equal(res.resolved.whQty, 4);
  assert.equal(res.resolved.onboardDays, 30);
});

test("matchReagentFromVisionOrScan matches fuzzy AI label text when no barcode exists", () => {
  const res = matchReagentFromVisionOrScan({
    sourceEngine: "AI_VISION_LABEL",
    visionData: {
      name: "Troponin-I High Sensitive",
      company: "Abbott",
      lot: "88112X",
      expiry: "2027-09-30",
    },
    inventory: [
      {
        id: 55,
        name: "Architect STAT High Sensitive Troponin-I",
        barcode: "00884999038110",
        pack_size: 2,
        lab_boxes: 2,
        lab_carts: 0,
      },
    ],
  });

  assert.equal(res.recognized, true);
  assert.equal(res.inventoryMatch?.id, 55);
  assert.equal(res.resolved.lot, "88112X");
  assert.equal(res.resolved.expiry, "2027-09-30");
});

test("matchReagentFromVisionOrScan never cross-matches different reagents sharing brand/platform or short barcode tails", () => {
  const wrongBrandMatch = matchReagentFromVisionOrScan({
    sourceEngine: "AI_VISION_LABEL",
    visionData: {
      name: "Architect Phosphorus",
      company: "Abbott Diagnostics",
      lot: "99210Y",
      expiry: "2027-12-31",
    },
    inventory: [
      {
        id: 55,
        name: "Architect STAT High Sensitive Troponin-I",
        barcode: "00884999038110",
        pack_size: 2,
        lab_boxes: 2,
        lab_carts: 0,
      },
      {
        id: 66,
        name: "Lyphochek Assayed Chemistry Control L1 & L2",
        barcode: "731",
        pack_size: 12,
        lab_boxes: 1,
        lab_carts: 0,
      },
    ],
  });

  assert.equal(wrongBrandMatch.inventoryMatch, null);
  assert.equal(wrongBrandMatch.catalogMatch, null);
  assert.equal(wrongBrandMatch.resolved.name, "Architect Phosphorus");

  const tailCollisionMatch = matchReagentFromVisionOrScan({
    rawBarcode: "0108999999900731",
    inventory: [
      {
        id: 66,
        name: "Lyphochek Assayed Chemistry Control L1 & L2",
        barcode: "731",
        pack_size: 12,
        lab_boxes: 1,
        lab_carts: 0,
      },
    ],
  });
  assert.equal(tailCollisionMatch.inventoryMatch, null);

  const bioRadMismatch = matchReagentFromVisionOrScan({
    sourceEngine: "AI_VISION_LABEL",
    visionData: {
      name: "Bio-Rad Lyphochek HbA1c Control",
      company: "Bio-Rad Laboratories",
    },
    inventory: [
      {
        id: 66,
        name: "Lyphochek Assayed Chemistry Control L1 & L2",
        barcode: "00729099007313",
        pack_size: 12,
        lab_boxes: 1,
        lab_carts: 0,
      },
    ],
  });
  assert.equal(bioRadMismatch.inventoryMatch, null);
  assert.equal(bioRadMismatch.resolved.name, "Bio-Rad Lyphochek HbA1c Control");
});

test("resolveActiveShiftWindow classifies morning, evening, and midnight-crossing night shifts", () => {
  assert.equal(resolveActiveShiftWindow(new Date(2026, 10, 18, 9, 30)).code, "MORNING");
  assert.equal(resolveActiveShiftWindow(new Date(2026, 10, 18, 17, 15)).code, "EVENING");
  assert.equal(resolveActiveShiftWindow(new Date(2026, 10, 18, 23, 45)).code, "NIGHT");
  assert.equal(resolveActiveShiftWindow(new Date(2026, 10, 19, 3, 10)).code, "NIGHT");
});

test("resolveShiftRecipientsForCategory routes BLOOD_BANK alerts to active shift blood bank staff + supervisor", () => {
  const result = resolveShiftRecipientsForCategory({
    category: "BLOOD_BANK",
    nowDate: new Date(2026, 10, 18, 16, 0), // Wednesday 16:00 -> Evening
    staff: [
      { id: 1, name: "Jamal Asiri", emp_id: "32726", phone: "0505610803", section: "ADMINISTRATION", role: "admin" },
      { id: 3, name: "FAISAL YAHYA", emp_id: "32731", phone: "0541156185", section: "CORE LAB", role: "supervisor" },
      { id: 13, name: "AMJAD YAHYA", emp_id: "32693", phone: "0568282318", section: "BLOOD BANK", role: "staff" },
      { id: 6, name: "OMER TAHIR", emp_id: "32728", phone: "0502494505", section: "CORE LAB", role: "staff" },
    ],
    shifts: [
      { name: "AMJAD YAHYA", emp_id: "32693", period: "مسائي (15:00 - 23:00)", bench: "Blood Bank", days: "يومي" },
      { name: "OMER TAHIR", emp_id: "32728", period: "مسائي (15:00 - 23:00)", bench: "Core Lab", days: "يومي" },
    ],
  });

  assert.equal(result.shiftWindow.code, "EVENING");
  assert.equal(result.matchedOnDuty.length, 1);
  assert.equal(result.matchedOnDuty[0].emp_id, "32693");
  assert.ok(result.targetPhones.includes("966568282318"));
  assert.ok(result.targetPhones.includes("966541156185")); // supervisor included
  assert.ok(!result.targetPhones.includes("966502494505")); // Core Lab staff excluded
});

test("buildShiftStartChecklist adds Saturday maintenance on Saturdays", () => {
  const saturday = new Date(2026, 10, 21, 8, 0); // Saturday
  const checklist = buildShiftStartChecklist(
    {
      fridges: [{ name: "Fridge 1", temp: "4.0 °C" }],
      inventory: [{ id: 1, name: "Troponin-I", pack_size: 2, lab_boxes: 0, lab_carts: 1 }],
      onBoardVials: [],
      dailyQcCountToday: 0,
    },
    saturday
  );
  assert.equal(checklist.tasks.length, 4);
  assert.ok(checklist.tasks.some((t) => t.id === "chk_saturday_maint"));
});

test("buildAutoCapaFromWestgard creates unique CAPA on REJECT and prevents duplicates", () => {
  const qcEntry = {
    id: 9001,
    testName: "Troponin-I L1",
    deviceName: "Abbott Architect ci4100",
    lot: "L-991",
    result: 0.45,
    mean: 0.25,
    sd: 0.04,
    zScore: "+5.00 SD",
    westgardStatus: "REJECT",
    westgardRules: ["1_3s"],
    submittedBy: "OMER TAHIR (32728)",
  };

  const first = buildAutoCapaFromWestgard({ qcEntry, existingCapas: [], nowDate: new Date(2026, 10, 18) });
  assert.equal(first.created, true);
  assert.equal(first.record?.errorClassification, "RANDOM");
  assert.equal(first.record?.linkedQcId, 9001);

  const dup = buildAutoCapaFromWestgard({
    qcEntry,
    existingCapas: first.record ? [first.record] : [],
    nowDate: new Date(2026, 10, 18),
  });
  assert.equal(dup.created, false);
  assert.equal(dup.reason, "DUPLICATE_CAPA_FOR_QC");
});

test("Purchase order lifecycle enforces dual approval before supplier dispatch", () => {
  const draft = createDraftPurchaseOrder({
    smartPlan: [
      {
        name: "Architect STAT High Sensitive Troponin-I",
        company: "Abbott Diagnostics",
        labTotal: 1,
        whTotal: 0,
        daysUntilStockout: 2,
        recommendedOrderBoxes: 3,
        recommendedOrderCartridges: 6,
        alerts: ["CRITICAL_LOW"],
      },
    ],
    suppliers: [
      { id: 1, company: "Abbott Diagnostics", contact: "م. فهد - 0501112233", specialty: "Architect / Alinity" },
    ],
    requestedBy: "Jamal Asiri",
    nowDate: new Date(2026, 10, 18, 10, 0),
  });

  assert.equal(draft.status, "DRAFT");
  assert.equal(draft.supplierPhone, "966501112233");

  const staffTry = advancePurchaseOrderState(draft, "FINAL_APPROVE", { name: "OMER", role: "staff" });
  assert.equal(staffTry.ok, false);

  const supStep = advancePurchaseOrderState(draft, "SUPERVISOR_APPROVE", {
    name: "FAISAL YAHYA",
    emp_id: "32731",
    role: "supervisor",
  });
  assert.equal(supStep.ok, true);
  assert.equal(supStep.po.status, "PENDING_DIRECTOR");

  const dirStep = advancePurchaseOrderState(supStep.po, "FINAL_APPROVE", {
    name: "DR. AMR",
    emp_id: "30001",
    role: "director",
  });
  assert.equal(dirStep.ok, true);
  assert.equal(dirStep.po.status, "APPROVED");

  const msg = buildSupplierPoWhatsAppMessage(dirStep.po);
  assert.ok(msg.includes(draft.poNumber));
  assert.ok(msg.includes("Architect STAT High Sensitive Troponin-I"));
  assert.ok(msg.includes("3 علبة"));
});

test("buildOnBoardExpiryDigest flags expired and expiring-soon vials accurately", () => {
  const now = new Date(Date.UTC(2026, 10, 18));
  const digest = buildOnBoardExpiryDigest(
    [
      { id: 1, reagentName: "Troponin-I", device: "Architect", lot: "L1", openedAt: "2026-10-18", stabilityDays: 30 }, // remaining 0 -> expired
      { id: 2, reagentName: "BNP", device: "Architect", lot: "L2", openedAt: "2026-10-21", stabilityDays: 30 }, // remaining 2 -> expiring soon
      { id: 3, reagentName: "Total PSA", device: "Architect", lot: "L3", openedAt: "2026-11-10", stabilityDays: 30 }, // remaining 22 -> active
    ],
    now
  );

  assert.equal(digest.expiredCount, 1);
  assert.equal(digest.expiringSoonCount, 1);
  assert.equal(digest.activeCount, 1);
  assert.equal(digest.requiresAlert, true);
});

test("parseReagentLabelText extracts Abbott Alinity LOT from boxed/stacked [LOT], dropped icon OCR, and GS1 HRI", async () => {
  const { parseReagentLabelText } = await import("./labAutomation.ts");

  // Case 1: Boxed [LOT] with newline stacked value (typical Abbott Alinity c label)
  const alinityStacked = [
    "Abbott",
    "Alinity c Glucose",
    "REF 07P5520",
    "[LOT]",
    "52418UD00",
    "EXP 2027-12-31",
  ].join("\n");
  const res1 = parseReagentLabelText(alinityStacked);
  assert.equal(res1.company, "Abbott Diagnostics");
  assert.equal(res1.name, "Alinity c Glucose");
  assert.equal(res1.lot, "52418UD00");
  assert.equal(res1.expiry, "2027-12-31");
  assert.equal(res1.barcode, "07P5520");
  assert.equal(res1.matchedFromCatalog, true);

  // Case 2: OCR drops the small [LOT] box icon completely, leaving the 9-char Abbott Alinity LOT token
  const alinityNoIcon = [
    "Alinity i STAT High Sensitive Troponin-I",
    "LN 08P1322",
    "47329FP00",
    "2028-03",
  ].join("\n");
  const res2 = parseReagentLabelText(alinityNoIcon);
  assert.equal(res2.company, "Abbott Diagnostics");
  assert.equal(res2.lot, "47329FP00");
  assert.equal(res2.expiry, "2028-03-31");
  assert.equal(res2.barcode, "08P1322");
  assert.equal(res2.category, "الهرمونات");

  // Case 3: GS1 HRI line below DataMatrix
  const alinityHri = [
    "Alinity i TSH",
    "REF 07P4820",
    "(01)00380740119988(17)271130(10)61204UQ01",
  ].join("\n");
  const res3 = parseReagentLabelText(alinityHri);
  assert.equal(res3.lot, "61204UQ01");
  assert.equal(res3.expiry, "2027-11-30");
  assert.equal(res3.barcode, "00380740119988");
  assert.equal(res3.category, "الهرمونات");
});

test("matchReagentFromVisionOrScan prevents cross-brand and Direct/Total clinical qualifier overwrites", () => {
  // Roche cobas Creatinine must NEVER fuzzy-match Architect Creatinine (Abbott)
  const rocheRes = matchReagentFromVisionOrScan({
    sourceEngine: "AI_VISION_LABEL",
    visionData: {
      name: "cobas c Creatinine plus ver.2",
      company: "Roche",
      category: "Chemistry",
      lot: "73921001",
      expiry: "2028-06-30",
      barcode: "04810716190",
      pack_size: 1,
      tests_per_kit: 700,
    },
  });
  assert.equal(rocheRes.resolved.name, "cobas c Creatinine plus ver.2");
  assert.equal(rocheRes.resolved.company, "Roche Diagnostics");
  assert.equal(rocheRes.resolved.category, "كيمياء حيوية");
  assert.equal(rocheRes.resolved.tests_per_kit, 700);

  // Alinity c Direct Bilirubin must NEVER overwrite with Architect Total Bilirubin
  const directBili = matchReagentFromVisionOrScan({
    sourceEngine: "AI_VISION_LABEL",
    visionData: {
      name: "Alinity c Direct Bilirubin",
      company: "",
      lot: "55812UQ00",
      expiry: "2028-05-31",
      barcode: "08P6620",
      pack_size: 4,
      tests_per_kit: 600,
    },
  });
  assert.equal(directBili.resolved.name, "Alinity c Direct Bilirubin");
  assert.equal(directBili.resolved.company, "Abbott Diagnostics");
  assert.equal(directBili.resolved.category, "كيمياء حيوية");
  assert.equal(directBili.resolved.tests_per_kit, 600);
});

test("parseReagentLabelText combines stacked platform + assay lines and extracts tests_per_kit", async () => {
  const { parseReagentLabelText } = await import("./labAutomation.ts");
  const stackedBox = [
    "Alinity c",
    "Glucose",
    "4 x 150 Tests",
    "REF 07P5520",
    "LOT 52418UD00",
    "EXP 2027-12",
  ].join("\n");

  const parsed = parseReagentLabelText(stackedBox);
  assert.equal(parsed.name, "Alinity c Glucose");
  assert.equal(parsed.company, "Abbott Diagnostics");
  assert.equal(parsed.category, "كيمياء حيوية");
  assert.equal(parsed.lot, "52418UD00");
  assert.equal(parsed.expiry, "2027-12-31");
  assert.equal(parsed.pack_size, 4);
  assert.equal(parsed.tests_per_kit, 600);
});

test("matchReagentFromVisionOrScan preserves universal non-Abbott reagents (Spinreact, BioSystems, HUMAN) without Abbott hijack", () => {
  const abbottInventory = [
    { id: 1, name: "Alinity c Glucose", company: "Abbott Diagnostics", barcode: "07P5520", lot: "52418UD00" },
    { id: 2, name: "Architect Creatinine", company: "Abbott Diagnostics", barcode: "03L8122", lot: "11223AA00" },
  ];

  const spinreactRes = matchReagentFromVisionOrScan({
    sourceEngine: "AI_VISION_LABEL",
    inventory: abbottInventory,
    visionData: {
      name: "Spinreact Glucose-LQ GOD-POD",
      company: "Spinreact",
      category: "كيمياء حيوية",
      lot: "2409A1",
      expiry: "2027-08-31",
      ref_number: "41011",
      storage_temp: "2°C - 8°C",
      analyzer_platform: "Manual / Open Chemistry",
      reagent_type: "Reagent",
      volume_spec: "2 x 250 mL",
      notes: "GOD-POD liquid stable",
    },
  });

  assert.equal(spinreactRes.inventoryMatch, null);
  assert.equal(spinreactRes.resolved.name, "Spinreact Glucose-LQ GOD-POD");
  assert.equal(spinreactRes.resolved.company, "Spinreact");
  assert.equal(spinreactRes.resolved.ref_number, "41011");
  assert.equal(spinreactRes.resolved.storage_temp, "2°C - 8°C");
  assert.equal(spinreactRes.resolved.volume_spec, "2 x 250 mL");
  assert.equal(spinreactRes.resolved.notes, "GOD-POD liquid stable");

  const humanRes = matchReagentFromVisionOrScan({
    sourceEngine: "AI_VISION_LABEL",
    inventory: abbottInventory,
    visionData: {
      name: "HUMAN Creatinine liquicolor",
      company: "HUMAN Diagnostics",
      lot: "26011",
      expiry: "2028-02-29",
    },
  });

  assert.equal(humanRes.inventoryMatch, null);
  assert.equal(humanRes.resolved.name, "HUMAN Creatinine liquicolor");
  assert.equal(humanRes.resolved.company, "HUMAN Diagnostics");
});



