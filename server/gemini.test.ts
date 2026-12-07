import test from "node:test";
import assert from "node:assert/strict";
import { ThinkingLevel } from "@google/genai";
import {
  getSchemaForVisionMode,
  getSystemInstructionForRole,
  normalizeExtractedVisionData,
  resolveFreeTierModel,
  runHedgedVisionGeneration,
  runMultiTurnLabChat,
  runTechnoLabGemini,
} from "./gemini";

test("resolveFreeTierModel restricts defaults to zero-extra-cost free-tier models", () => {
  assert.equal(resolveFreeTierModel(undefined), "gemini-4-hydrogen");
  assert.equal(resolveFreeTierModel("gemini-3.1-flash-lite"), "gemini-3.1-flash-lite");
  assert.equal(resolveFreeTierModel("gemini-4-carbon"), "gemini-4-hydrogen");
});

test("getSystemInstructionForRole returns role-specific clinical or devops instructions", () => {
  const q = getSystemInstructionForRole("quality");
  const inv = getSystemInstructionForRole("inventory");
  const dev = getSystemInstructionForRole("devops", '{"zoneStatus":"pending"}');
  assert.match(q, /CLIA 2024/);
  assert.match(inv, /<= 1/);
  assert.match(dev, /technolabs\.online/);
  assert.match(dev, /zoneStatus/);
});

test("runMultiTurnLabChat uses zero-cost local rules first for deterministic autopilot commands", async () => {
  const res = await runMultiTurnLabChat({
    message: "افتح شاشة التحقق من التشغيلات",
    chatRole: "quality",
    history: [],
  });
  assert.equal(res.source, "local_rule_engine");
  assert.equal(res.model, "local-rules-v1");
});

test("getSchemaForVisionMode provides strict schemas for reagent_box, device_photo, and schedule_photo", () => {
  const reagentSchema = getSchemaForVisionMode("reagent_box");
  assert.ok(reagentSchema?.properties && "lot" in reagentSchema.properties);
  assert.ok(reagentSchema?.properties && "expiry" in reagentSchema.properties);

  const deviceSchema = getSchemaForVisionMode("device_photo");
  assert.ok(deviceSchema?.properties && "serial" in deviceSchema.properties);

  const scheduleSchema = getSchemaForVisionMode("schedule_photo");
  assert.equal(scheduleSchema?.type, "ARRAY");
});

test("normalizeExtractedVisionData enriches GS1 barcode, maps category, and never fabricates missing names", () => {
  const out = normalizeExtractedVisionData(
    "reagent_box",
    {
      name: "Sysmex Cellpack DCL",
      company: "Sysmex",
      category: "Hematology",
      lot: "",
      expiry: "",
      barcode: "(01)04987654321098(17)270900(10)B2204",
      pack_size: 2,
    },
    undefined
  ) as Record<string, unknown>;

  assert.equal(out.name, "Sysmex Cellpack DCL");
  assert.equal(out.category, "أمراض دم");
  assert.equal(out.barcode, "04987654321098");
  assert.equal(out.lot, "B2204");
  assert.equal(out.expiry, "2027-09-30");
  assert.equal(out.pack_size, 2);

  const emptyOut = normalizeExtractedVisionData("reagent_box", {}, undefined) as Record<string, unknown>;
  assert.equal(emptyOut.name, "");
  assert.equal(emptyOut.lot, "");
  assert.equal(emptyOut.expiry, "");
});

test("runTechnoLabGemini never invents fake reagent data when GEMINI_API_KEY is absent", async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const resNoBarcode = await runTechnoLabGemini({
      action: "ai_analyze",
      mode: "reagent_box",
      imageBase64: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
    });
    assert.equal(resNoBarcode.source, "local_fallback");
    assert.equal(resNoBarcode.data, undefined);
    assert.equal(resNoBarcode.error, "GEMINI_API_KEY_MISSING");

    const resWithGs1 = await runTechnoLabGemini({
      action: "ai_analyze",
      mode: "reagent_box",
      imageBase64: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
      detectedBarcode: "(01)04015630982127(17)271231(10)81614UD00",
    });
    assert.equal(resWithGs1.source, "local_rule_engine");
    const data = resWithGs1.data as Record<string, unknown>;
    assert.equal(data.barcode, "04015630982127");
    assert.equal(data.lot, "81614UD00");
    assert.equal(data.expiry, "2027-12-31");
    assert.equal(data.name, "");
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});

test("runTechnoLabGemini blocks blank/stub image payloads from hallucinating and keeps schema unbiased", async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "dummy-test-key";
  try {
    const resBlank = await runTechnoLabGemini({
      action: "ai_analyze",
      mode: "reagent_box",
      imageBase64: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
    });
    assert.equal(resBlank.source, "local_fallback");
    assert.equal(resBlank.data, undefined);
    assert.equal(resBlank.error, "IMAGE_TOO_SMALL");
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    else delete process.env.GEMINI_API_KEY;
  }

  const schema = getSchemaForVisionMode("reagent_box");
  const companyDesc = String(schema?.properties?.company?.description || "");
  assert.equal(/Roche|Sysmex|Beckman/i.test(companyDesc), false);
});

test("runHedgedVisionGeneration skips fallback when primary fast model responds before hedge delay", async () => {
  const invoked: string[] = [];
  const res = await runHedgedVisionGeneration(
    [
      { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 5000 },
      { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW, timeoutMs: 5000 },
    ],
    async (c) => {
      invoked.push(c.model);
      await new Promise((r) => setTimeout(r, 10));
      return { model: c.model, text: '{"name":"Glucose"}' };
    },
    120
  );
  assert.equal(res.model, "gemini-3.1-flash-lite");
  assert.deepEqual(invoked, ["gemini-3.1-flash-lite"]);
});

test("runHedgedVisionGeneration launches fallback immediately on primary error and after hedge delay on stall", async () => {
  const invokedErr: string[] = [];
  const resErr = await runHedgedVisionGeneration(
    [
      { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 5000 },
      { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW, timeoutMs: 5000 },
    ],
    async (c) => {
      invokedErr.push(c.model);
      if (c.model === "gemini-3.1-flash-lite") throw new Error("503 overloaded");
      return { model: c.model, text: '{"name":"Creatinine"}' };
    },
    500
  );
  assert.equal(resErr.model, "gemini-4-hydrogen");
  assert.deepEqual(invokedErr, ["gemini-3.1-flash-lite", "gemini-4-hydrogen"]);

  const invokedHedge: string[] = [];
  const resHedge = await runHedgedVisionGeneration(
    [
      { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 5000 },
      { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW, timeoutMs: 5000 },
    ],
    async (c) => {
      invokedHedge.push(c.model);
      await new Promise((r) => setTimeout(r, c.model === "gemini-3.1-flash-lite" ? 200 : 15));
      return { model: c.model, text: '{"name":"Troponin-I"}' };
    },
    25
  );
  assert.equal(resHedge.model, "gemini-4-hydrogen");
  assert.deepEqual(invokedHedge, ["gemini-3.1-flash-lite", "gemini-4-hydrogen"]);
});

test("normalizeExtractedVisionData sanitizes Abbott Alinity LOT prefixes and avoids REF-in-LOT mistakes", async () => {
  const { buildSystemPromptForMode } = await import("./gemini");
  const prompt = buildSystemPromptForMode({ action: "ai_analyze", mode: "reagent_box" });
  assert.match(prompt, /\[LOT\]/i);
  assert.match(prompt, /\(10\)/);

  const prefixed = normalizeExtractedVisionData(
    "reagent_box",
    {
      name: "Alinity c Glucose",
      company: "Abbott Diagnostics",
      category: "Clinical Chemistry",
      lot: "LOT: 52418UD00",
      expiry: "2027-12",
      barcode: "07P5520",
      pack_size: 4,
    },
    undefined
  ) as Record<string, unknown>;
  assert.equal(prefixed.lot, "52418UD00");
  assert.equal(prefixed.expiry, "2027-12-31");
  assert.equal(prefixed.barcode, "07P5520");

  // If Vision returns empty lot but barcode holds Abbott Alinity GS1 with AI 240 + AI 10
  const fromComplexGs1 = normalizeExtractedVisionData(
    "reagent_box",
    {
      name: "Alinity i TSH",
      company: "Abbott",
      category: "Immunoassay",
      lot: "",
      expiry: "",
      barcode: "01003807401199881727113024007P4820\u001d1061204UQ01",
      pack_size: 2,
    },
    undefined
  ) as Record<string, unknown>;
  assert.equal(fromComplexGs1.lot, "61204UQ01");
  assert.equal(fromComplexGs1.expiry, "2027-11-30");
  assert.equal(fromComplexGs1.barcode, "00380740119988");

  // Never allow LOT to mirror REF/barcode
  const refInLot = normalizeExtractedVisionData(
    "reagent_box",
    {
      name: "Alinity c Creatinine",
      company: "Abbott",
      category: "Chemistry",
      lot: "08P6520",
      expiry: "2027-10-31",
      barcode: "08P6520",
      pack_size: 4,
    },
    undefined
  ) as Record<string, unknown>;
  assert.equal(refInLot.lot, "");
});

test("normalizeExtractedVisionData infers canonical company & category, strips placeholders, and preserves tests_per_kit", async () => {
  const {
    cleanReagentName,
    inferReagentCategory,
    isReagentVisionComplete,
    mergeReagentVisionPasses,
    normalizeReagentCompany,
  } = await import("./gemini");

  // Reject generic boilerplate / placeholder values
  assert.equal(cleanReagentName("Reagent Kit", "07P5520", "52418UD00"), "");
  assert.equal(cleanReagentName("REF 07P5520", "07P5520", "52418UD00"), "");
  assert.equal(cleanReagentName("Name: Alinity c Glucose", "07P5520", "52418UD00"), "Alinity c Glucose");

  // Infer manufacturer when logo-only label yields empty/placeholder company
  assert.equal(normalizeReagentCompany("IVD", "Alinity i Free T4", "07P7020"), "Abbott Diagnostics");
  assert.equal(normalizeReagentCompany("", "Atellica CH Glucose", ""), "Siemens Healthineers");
  assert.equal(normalizeReagentCompany("Roche", "cobas c 311 Creatinine", ""), "Roche Diagnostics");
  assert.equal(normalizeReagentCompany("", "", "07P5520"), "Abbott Diagnostics");
  assert.equal(normalizeReagentCompany("", "", "(01)00380740119988(17)271130(10)61204UQ01"), "Abbott Diagnostics");

  // Infer accurate clinical category when Vision returns أخرى or blank
  assert.equal(inferReagentCategory("أخرى", "Alinity i Free T4"), "الهرمونات");
  assert.equal(inferReagentCategory("", "Alinity c Glucose"), "كيمياء حيوية");
  assert.equal(inferReagentCategory("أخرى", "Architect HBsAg Qual II"), "بنك الدم");
  assert.equal(inferReagentCategory("", "Sysmex Cellpack DCL"), "أمراض دم");

  // Full normalizeExtractedVisionData with logo-only company and tests_per_kit
  const normalized = normalizeExtractedVisionData("reagent_box", {
    name: "Alinity i Free T4",
    company: "N/A",
    category: "أخرى",
    lot: "52418UD00",
    expiry: "2028-04",
    barcode: "07P7020",
    pack_size: 2,
    tests_per_kit: 200,
  }) as Record<string, unknown>;
  assert.equal(normalized.name, "Alinity i Free T4");
  assert.equal(normalized.company, "Abbott Diagnostics");
  assert.equal(normalized.category, "الهرمونات");
  assert.equal(normalized.expiry, "2028-04-30");
  assert.equal(normalized.pack_size, 2);
  assert.equal(normalized.tests_per_kit, 200);

  // Quality gate & merge between fast Flash-Lite pass and gemini-4-hydrogen upgrade pass
  const partialPrimary = {
    name: "",
    company: "",
    category: "أخرى",
    lot: "52418UD00",
    expiry: "2028-04-30",
    barcode: "07P7020",
    pack_size: 1,
    tests_per_kit: 0,
  };
  assert.equal(isReagentVisionComplete(partialPrimary, false), false);
  const upgraded = {
    name: "Alinity i Free T4",
    company: "Abbott Diagnostics",
    category: "الهرمونات",
    lot: "52418UD00",
    expiry: "2028-04-30",
    barcode: "07P7020",
    pack_size: 2,
    tests_per_kit: 200,
  };
  const merged = mergeReagentVisionPasses(partialPrimary, upgraded);
  assert.equal(merged.name, "Alinity i Free T4");
  assert.equal(merged.company, "Abbott Diagnostics");
  assert.equal(merged.category, "الهرمونات");
  assert.equal(merged.pack_size, 2);
  assert.equal(merged.tests_per_kit, 200);
  assert.equal(isReagentVisionComplete(merged, false), true);
});

test("normalizeExtractedVisionData preserves universal manufacturers and rich label metadata", () => {
  const res = normalizeExtractedVisionData("reagent_box", {
    name: "BioSystems Cholesterol CHOD-POD",
    company: "BioSystems S.A.",
    category: "Biochemistry",
    lot: "BS9921",
    expiry: "2028-09",
    barcode: "8412345115058",
    ref_number: "REF 11505",
    storage_temp: "2°C - 8°C",
    analyzer_platform: "BA400 / Open",
    reagent_type: "Reagent",
    volume_spec: "4 x 50 mL",
    pack_size: 4,
    tests_per_kit: 400,
    notes: "Store refrigerated, protect from light",
  }) as Record<string, unknown>;

  assert.equal(res.name, "BioSystems Cholesterol CHOD-POD");
  assert.equal(res.company, "BioSystems");
  assert.equal(res.category, "كيمياء حيوية");
  assert.equal(res.lot, "BS9921");
  assert.equal(res.expiry, "2028-09-30");
  assert.equal(res.ref_number, "11505");
  assert.equal(res.storage_temp, "2°C - 8°C");
  assert.equal(res.analyzer_platform, "BA400 / Open");
  assert.equal(res.reagent_type, "Reagent");
  assert.equal(res.volume_spec, "4 x 50 mL");
  assert.equal(res.notes, "Store refrigerated, protect from light");
});




