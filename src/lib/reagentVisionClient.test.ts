import test from "node:test";
import assert from "node:assert/strict";
import { parseInventoryBarcode } from "./inventoryBarcode.ts";
import {
  hasUsefulReagentVisionData,
  mapArabicCategoryToReagentCategory,
  mapVisionDataToDecodedPayload,
  mergeBarcodeAndVisionPayloads,
} from "./reagentVisionClient.ts";

test("mapVisionDataToDecodedPayload preserves exact non-Abbott universal reagent details", () => {
  const payload = mapVisionDataToDecodedPayload(
    {
      name: "Spinreact Glucose-LQ GOD-POD",
      company: "Spinreact",
      category: "كيمياء حيوية",
      lot: "2409A1",
      expiry: "2027-08-31",
      barcode: "8412345001122",
      ref_number: "41011",
      storage_temp: "2°C - 8°C",
      analyzer_platform: "Manual / Open Chemistry",
      reagent_type: "Reagent",
      volume_spec: "2 x 250 mL",
      pack_size: 2,
      tests_per_kit: 500,
      notes: "Enzymatic colorimetric GOD-POD liquid stable",
    },
    "",
    { model: "gemini-4-hydrogen", latencyMs: 840 }
  );

  assert.equal(payload.name, "Spinreact Glucose-LQ GOD-POD");
  assert.equal(payload.supplier, "Spinreact");
  assert.equal(payload.category, "Biochemistry");
  assert.equal(payload.lotNumber, "2409A1");
  assert.equal(payload.expiryDate, "2027-08-31");
  assert.equal(payload.refNumber, "41011");
  assert.equal(payload.storageTemp, "2°C - 8°C");
  assert.equal(payload.analyzerPlatform, "Manual / Open Chemistry");
  assert.equal(payload.reagentType, "Reagent");
  assert.equal(payload.volumeSpec, "2 x 250 mL");
  assert.equal(payload.quantity, 2);
  assert.equal(payload.testsPerKit, 500);
  assert.equal(payload.notes, "Enzymatic colorimetric GOD-POD liquid stable");
  assert.equal(payload.isAiVision, true);
});

test("mergeBarcodeAndVisionPayloads lets real AI Vision override generic barcode placeholders while keeping exact GS1 LOT/EXP", () => {
  const gs1Barcode = parseInventoryBarcode(
    "(01)08412345678901(17)280531(10)SP2805A",
    "data_matrix",
    { skipGenericFallback: true }
  );
  assert.equal(gs1Barcode.name, "");
  assert.equal(gs1Barcode.supplier, "");
  assert.equal(gs1Barcode.lotNumber, "SP2805A");
  assert.equal(gs1Barcode.expiryDate, "2028-05-31");

  const vision = mapVisionDataToDecodedPayload({
    name: "BioSystems Cholesterol CHOD-POD",
    company: "BioSystems",
    category: "كيمياء حيوية",
    lot: "SP2805A",
    expiry: "2028-05-31",
    ref_number: "11505",
    storage_temp: "2°C - 8°C",
    volume_spec: "4 x 50 mL",
  });

  const merged = mergeBarcodeAndVisionPayloads(gs1Barcode, vision);
  assert.ok(merged);
  assert.equal(merged.name, "BioSystems Cholesterol CHOD-POD");
  assert.equal(merged.supplier, "BioSystems");
  assert.equal(merged.gtin, "08412345678901");
  assert.equal(merged.lotNumber, "SP2805A");
  assert.equal(merged.expiryDate, "2028-05-31");
  assert.equal(merged.refNumber, "11505");
  assert.equal(merged.volumeSpec, "4 x 50 mL");
  assert.match(merged.formatLabel, /AI Vision/);
});

test("hasUsefulReagentVisionData rejects empty responses and category mapping handles all departments", () => {
  assert.equal(hasUsefulReagentVisionData(null), false);
  assert.equal(hasUsefulReagentVisionData({ name: "", company: "", lot: "" }), false);
  assert.equal(hasUsefulReagentVisionData({ name: "HUMAN Bilirubin Total" }), true);

  assert.equal(mapArabicCategoryToReagentCategory("كيمياء حيوية"), "Biochemistry");
  assert.equal(mapArabicCategoryToReagentCategory("أمراض دم"), "Hematology");
  assert.equal(mapArabicCategoryToReagentCategory("الهرمونات"), "Immunology");
  assert.equal(mapArabicCategoryToReagentCategory("بنك الدم"), "Blood Bank");
  assert.equal(mapArabicCategoryToReagentCategory("POCT"), "Other");
});
