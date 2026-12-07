import test from "node:test";
import assert from "node:assert/strict";
import {
  REAGENT_AI_SPEED_CONFIG,
  hasUsefulVisionFields,
  raceBarcodeAndVision,
  runCloudFirstWithLazyOcr,
} from "./fastReagentRecognition";

function delay<T>(ms: number, value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

test("REAGENT_AI_SPEED_CONFIG uses sharp 896px payload for small LOT print and snappy timeouts", () => {
  assert.equal(REAGENT_AI_SPEED_CONFIG.maxImageEdge, 896);
  assert.ok(REAGENT_AI_SPEED_CONFIG.jpegQuality >= 0.72 && REAGENT_AI_SPEED_CONFIG.jpegQuality <= 0.85);
  assert.ok(REAGENT_AI_SPEED_CONFIG.liveSteadyHoldMs <= 600);
});

test("hasUsefulVisionFields detects populated vs empty vision outputs", () => {
  assert.equal(hasUsefulVisionFields(null), false);
  assert.equal(hasUsefulVisionFields({ name: "", lot: "", expiry: "" }), false);
  assert.equal(hasUsefulVisionFields({ name: "Glucose" }), true);
  assert.equal(hasUsefulVisionFields({ lot: "L8291" }), true);
});

test("runCloudFirstWithLazyOcr skips heavy Tesseract OCR when online Cloud Vision responds quickly", async () => {
  let ocrCalled = false;
  const out = await runCloudFirstWithLazyOcr({
    isOnline: true,
    lazyOcrDelayMs: 500,
    runCloud: async () => {
      await delay(15, null);
      return {
        data: { name: "Troponin-I", company: "Abbott", lot: "91234", expiry: "2027-06-30" },
        source: "gemini_free_tier",
        model: "gemini-3.1-flash-lite",
        latencyMs: 320,
      };
    },
    runLazyOcr: async () => {
      ocrCalled = true;
      return { name: "OCR Fallback" };
    },
  });

  assert.equal(ocrCalled, false, "Heavy OCR should NEVER start when Cloud Vision succeeds quickly");
  assert.equal(out.usedOfflineOcr, false);
  assert.equal(out.visionData?.name, "Troponin-I");
  assert.equal(out.model, "gemini-3.1-flash-lite");
  assert.equal(out.serverLatencyMs, 320);
});

test("runCloudFirstWithLazyOcr falls back lazily to local OCR when offline or when Cloud fails", async () => {
  let cloudCalledWhenOffline = false;
  const offlineOut = await runCloudFirstWithLazyOcr({
    isOnline: false,
    runCloud: async () => {
      cloudCalledWhenOffline = true;
      return null;
    },
    runLazyOcr: async () => ({ name: "Creatinine", lot: "CR88", durationMs: 140 }),
  });
  assert.equal(cloudCalledWhenOffline, false);
  assert.equal(offlineOut.usedOfflineOcr, true);
  assert.equal(offlineOut.visionData?.name, "Creatinine");

  let ocrInvokedOnCloudErr = false;
  const fallbackOut = await runCloudFirstWithLazyOcr({
    isOnline: true,
    lazyOcrDelayMs: 500,
    runCloud: async () => {
      throw new Error("network error");
    },
    runLazyOcr: async () => {
      ocrInvokedOnCloudErr = true;
      return { name: "ALT", company: "Roche", durationMs: 210 };
    },
  });
  assert.equal(ocrInvokedOnCloudErr, true);
  assert.equal(fallbackOut.usedOfflineOcr, true);
  assert.equal(fallbackOut.visionData?.name, "ALT");
});

test("runCloudFirstWithLazyOcr triggers lazy OCR backup if Cloud Vision stalls past threshold", async () => {
  const out = await runCloudFirstWithLazyOcr({
    isOnline: true,
    lazyOcrDelayMs: 25,
    runCloud: () => delay(250, { data: { name: "Slow Cloud" }, source: "gemini_free_tier" }),
    runLazyOcr: () => delay(15, { name: "Fast Backup OCR", lot: "B11", durationMs: 15 }),
  });

  assert.equal(out.usedOfflineOcr, true);
  assert.equal(out.visionData?.name, "Fast Backup OCR");
});

test("raceBarcodeAndVision does NOT block fast Gemini Vision behind a slow failing barcode scan", async () => {
  const t0 = Date.now();
  const res = await raceBarcodeAndVision({
    barcodePromise: delay(350, null),
    visionPromise: delay(20, {
      visionData: { name: "HbA1c", company: "Bio-Rad", lot: "H440" },
      source: "gemini_free_tier",
      model: "gemini-3.1-flash-lite",
      reply: "",
      usedOfflineOcr: false,
      durationMs: 20,
    }),
    resolveBarcodeMatch: () => null,
    barcodeRaceCapMs: 300,
  });
  const elapsed = Date.now() - t0;

  assert.equal(res.winner, "vision_fast");
  assert.equal(res.hybridOut?.visionData?.name, "HbA1c");
  assert.ok(elapsed < 180, `Expected immediate return without waiting for slow barcode, got ${elapsed}ms`);
});

test("raceBarcodeAndVision resolves instantly and cancels Vision when barcode matches catalog", async () => {
  let visionCancelled = false;
  const res = await raceBarcodeAndVision({
    barcodePromise: delay(15, { raw: "04015630982127", barcode: "04015630982127", lot: "L99", isGs1: true }),
    visionPromise: delay(250, {
      visionData: { name: "Slow Vision" },
      source: "gemini_free_tier",
      reply: "",
      usedOfflineOcr: false,
      durationMs: 250,
    }),
    resolveBarcodeMatch: (b) => ({
      recognized: true,
      resolved: { name: "Glucose HK", company: "Roche", lot: b.lot, barcode: b.barcode },
    }),
    onCancelVision: () => {
      visionCancelled = true;
    },
  });

  assert.equal(res.winner, "barcode_instant");
  assert.equal(visionCancelled, true);
  assert.equal(res.autoMatched?.resolved?.name, "Glucose HK");
});

test("raceBarcodeAndVision triggers partial barcode callback then merges with Vision result", async () => {
  let partialLot = "";
  const res = await raceBarcodeAndVision({
    barcodePromise: delay(10, { raw: "(01)000123(10)LOT55", barcode: "000123", lot: "LOT55", isGs1: true }),
    visionPromise: delay(40, {
      visionData: { name: "Calcium", company: "Abbott" },
      source: "gemini_free_tier",
      reply: "",
      usedOfflineOcr: false,
      durationMs: 40,
    }),
    resolveBarcodeMatch: () => ({ recognized: false }),
    onBarcodePartial: (info) => {
      partialLot = info.lot || "";
    },
  });

  assert.equal(partialLot, "LOT55");
  assert.equal(res.winner, "merged");
  assert.equal(res.barcodeInfo?.lot, "LOT55");
  assert.equal(res.hybridOut?.visionData?.name, "Calcium");
});

test("raceBarcodeAndVision does NOT cancel Vision when barcode match is missing company", async () => {
  let visionCancelled = false;
  const res = await raceBarcodeAndVision({
    barcodePromise: delay(10, { raw: "(01)00380740119988(10)52418UD00", barcode: "00380740119988", lot: "52418UD00", isGs1: true }),
    visionPromise: delay(35, {
      visionData: { name: "Alinity c Glucose", company: "Abbott Diagnostics", lot: "52418UD00" },
      source: "gemini_free_tier",
      reply: "",
      usedOfflineOcr: false,
      durationMs: 35,
    }),
    resolveBarcodeMatch: (b) => ({
      recognized: true,
      resolved: { name: "Glucose", company: "", lot: b.lot, barcode: b.barcode },
    }),
    onCancelVision: () => {
      visionCancelled = true;
    },
  });

  assert.equal(visionCancelled, false);
  assert.equal(res.winner, "merged");
  assert.equal(res.hybridOut?.visionData?.company, "Abbott Diagnostics");
});

test("runCloudFirstWithLazyOcr does NOT let nameless delayed OCR preempt an in-flight Cloud Vision request", async () => {
  const out = await runCloudFirstWithLazyOcr({
    isOnline: true,
    lazyOcrDelayMs: 15,
    runCloud: () =>
      delay(60, {
        data: { name: "Alinity i Free T4", company: "Abbott Diagnostics", lot: "61204UQ01" },
        source: "gemini_free_tier",
        model: "gemini-4-hydrogen",
      }),
    runLazyOcr: () => delay(5, { name: "", company: "", barcode: "07P7020", durationMs: 5 }),
  });

  assert.equal(out.usedOfflineOcr, false);
  assert.equal(out.visionData?.name, "Alinity i Free T4");
  assert.equal(out.visionData?.company, "Abbott Diagnostics");
});

