import {
  normalizeExpiryDate,
  type DecodedReagentPayload,
  type ReagentCategory,
} from "./inventoryBarcode";
import {
  assessCanvasFrameQuality,
  enhanceReagentCanvasForVision,
  normalizeFlexibleExpiryDate,
  selectSharpestFrameCandidate,
  type FrameQualityAssessment,
} from "./reagentImageQuality";

export interface RawVisionReagentResponse {
  name?: string;
  company?: string;
  category?: string;
  lot?: string;
  expiry?: string;
  barcode?: string;
  ref_number?: string;
  storage_temp?: string;
  analyzer_platform?: string;
  reagent_type?: string;
  volume_spec?: string;
  pack_size?: number | string;
  tests_per_kit?: number | string;
  notes?: string;
}

export interface VisionAnalysisOutcome {
  ok: boolean;
  payload: DecodedReagentPayload | null;
  rawVision: RawVisionReagentResponse | null;
  model: string;
  latencyMs: number;
  errorMessage?: string;
}

const GENERIC_PLACEHOLDER_PATTERNS = [
  /كاشف مخبري جديد مسحوب/i,
  /^كاشف مخبري سريري/i,
  /Roche\s*\/\s*Abbott\s*\/\s*Siemens/i,
  /شركة الكواشف الطبية المعتمدة/i,
];

function isGenericPlaceholder(value?: string | null): boolean {
  const s = String(value || "").trim();
  if (!s) return true;
  return GENERIC_PLACEHOLDER_PATTERNS.some((re) => re.test(s));
}

export function mapArabicCategoryToReagentCategory(rawCategory?: string | null): ReagentCategory {
  const v = String(rawCategory || "").trim().toLowerCase();
  if (!v) return "Biochemistry";
  if (v.includes("كيمياء") || v.includes("biochem") || v.includes("chem")) return "Biochemistry";
  if (v.includes("أمراض دم") || v.includes("دم") && !v.includes("بنك") || v.includes("hemat") || v.includes("coag")) {
    return "Hematology";
  }
  if (v.includes("هرمون") || v.includes("مناع") || v.includes("immun") || v.includes("serolog") || v.includes("hormon")) {
    return "Immunology";
  }
  if (v.includes("بنك الدم") || v.includes("blood bank") || v.includes("transfus")) {
    return "Blood Bank";
  }
  if (v.includes("أخرى") || v.includes("other") || v.includes("poct")) return "Other";
  return "Biochemistry";
}

export function hasUsefulReagentVisionData(data?: RawVisionReagentResponse | null): boolean {
  if (!data || typeof data !== "object") return false;
  return Boolean(
    String(data.name || "").trim() ||
      String(data.company || "").trim() ||
      String(data.lot || "").trim() ||
      String(data.ref_number || "").trim() ||
      String(data.barcode || "").trim() ||
      String(data.expiry || "").trim()
  );
}

export function mapVisionDataToDecodedPayload(
  visionData: RawVisionReagentResponse,
  rawBarcodeFallback = "",
  meta?: { model?: string; latencyMs?: number }
): DecodedReagentPayload {
  const name = String(visionData.name || "").trim();
  const supplier = String(visionData.company || "").trim();
  const lotNumber = String(visionData.lot || "").trim();
  const expiryDate =
    normalizeExpiryDate(visionData.expiry || "") ||
    normalizeFlexibleExpiryDate(visionData.expiry || "");
  const refNumber = String(visionData.ref_number || "").trim();
  const barcode = String(visionData.barcode || rawBarcodeFallback || refNumber || "").trim();
  const isNumericGtin = /^\d{8,14}$/.test(barcode);
  const storageTemp = String(visionData.storage_temp || "").trim();
  const analyzerPlatform = String(visionData.analyzer_platform || "").trim();
  const reagentType = String(visionData.reagent_type || "").trim();
  const volumeSpec = String(visionData.volume_spec || "").trim();
  const notes = String(visionData.notes || "").trim();
  const packSizeNum = Number(visionData.pack_size);
  const testsNum = Number(visionData.tests_per_kit);

  return {
    raw: rawBarcodeFallback || barcode || name,
    symbology: isNumericGtin ? "gs1_128" : "qr_code",
    formatLabel: "AI Vision Label",
    isGs1: false,
    isQrStructured: false,
    barcode,
    gtin: isNumericGtin ? barcode : "",
    lotNumber,
    expiryDate,
    serial: "",
    name,
    supplier,
    category: mapArabicCategoryToReagentCategory(visionData.category),
    storageTemp,
    quantity: Number.isFinite(packSizeNum) && packSizeNum >= 1 ? Math.round(packSizeNum) : 1,
    unit: reagentType && /strip/i.test(reagentType) ? "شريط" : "عبوة",
    refNumber: refNumber || undefined,
    analyzerPlatform: analyzerPlatform || undefined,
    reagentType: reagentType || undefined,
    volumeSpec: volumeSpec || undefined,
    testsPerKit: Number.isFinite(testsNum) && testsNum > 0 ? Math.round(testsNum) : undefined,
    notes: notes || undefined,
    isAiVision: true,
    visionModel: meta?.model || undefined,
    visionLatencyMs: typeof meta?.latencyMs === "number" ? meta.latencyMs : undefined,
  };
}

/**
 * Merges a locally decoded barcode (exact GS1 GTIN/LOT/EXP) with AI Vision label extraction.
 * AI Vision ALWAYS wins over generic barcode placeholders for name, manufacturer, and rich specs,
 * while exact GS1 barcode fields fill or confirm lotNumber, expiryDate, and gtin/barcode.
 */
export function mergeBarcodeAndVisionPayloads(
  barcodeDecoded: DecodedReagentPayload | null,
  visionPayload: DecodedReagentPayload | null
): DecodedReagentPayload | null {
  if (!barcodeDecoded && !visionPayload) return null;
  if (!barcodeDecoded) return visionPayload;
  if (!visionPayload) return barcodeDecoded;

  const preferVisionName = Boolean(visionPayload.name && visionPayload.name.trim());
  const preferBarcodeName = Boolean(barcodeDecoded.name && !isGenericPlaceholder(barcodeDecoded.name));
  const finalName = preferVisionName
    ? visionPayload.name
    : preferBarcodeName
      ? barcodeDecoded.name
      : "";

  const preferVisionSupplier = Boolean(visionPayload.supplier && visionPayload.supplier.trim());
  const preferBarcodeSupplier = Boolean(
    barcodeDecoded.supplier && !isGenericPlaceholder(barcodeDecoded.supplier)
  );
  const finalSupplier = preferVisionSupplier
    ? visionPayload.supplier
    : preferBarcodeSupplier
      ? barcodeDecoded.supplier
      : "";

  const finalStorage =
    (visionPayload.storageTemp && visionPayload.storageTemp.trim()) ||
    (!isGenericPlaceholder(barcodeDecoded.storageTemp) ? barcodeDecoded.storageTemp : "") ||
    "";

  const finalLot = (barcodeDecoded.isGs1 && barcodeDecoded.lotNumber)
    ? barcodeDecoded.lotNumber
    : visionPayload.lotNumber || barcodeDecoded.lotNumber || "";

  const finalExpiry = (barcodeDecoded.isGs1 && barcodeDecoded.expiryDate)
    ? barcodeDecoded.expiryDate
    : visionPayload.expiryDate || barcodeDecoded.expiryDate || "";

  const finalGtin = barcodeDecoded.gtin || visionPayload.gtin || "";
  const finalBarcode = finalGtin || barcodeDecoded.barcode || visionPayload.barcode || "";

  return {
    ...visionPayload,
    raw: barcodeDecoded.raw || visionPayload.raw,
    symbology: barcodeDecoded.isGs1 || barcodeDecoded.gtin ? barcodeDecoded.symbology : visionPayload.symbology,
    formatLabel:
      barcodeDecoded.isGs1 || barcodeDecoded.barcode
        ? `${barcodeDecoded.formatLabel} + AI Vision`
        : visionPayload.formatLabel,
    isGs1: barcodeDecoded.isGs1,
    isQrStructured: barcodeDecoded.isQrStructured,
    barcode: finalBarcode,
    gtin: finalGtin,
    lotNumber: finalLot,
    expiryDate: finalExpiry,
    serial: barcodeDecoded.serial || visionPayload.serial,
    name: finalName,
    supplier: finalSupplier,
    category: visionPayload.category || barcodeDecoded.category || "Biochemistry",
    storageTemp: finalStorage,
    quantity: visionPayload.quantity || barcodeDecoded.quantity || 1,
    unit: visionPayload.unit || barcodeDecoded.unit || "عبوة",
    refNumber: visionPayload.refNumber || barcodeDecoded.refNumber,
    analyzerPlatform: visionPayload.analyzerPlatform || barcodeDecoded.analyzerPlatform,
    reagentType: visionPayload.reagentType || barcodeDecoded.reagentType,
    volumeSpec: visionPayload.volumeSpec || barcodeDecoded.volumeSpec,
    testsPerKit: visionPayload.testsPerKit || barcodeDecoded.testsPerKit,
    notes: visionPayload.notes || barcodeDecoded.notes,
    isAiVision: true,
    visionModel: visionPayload.visionModel,
    visionLatencyMs: visionPayload.visionLatencyMs,
  };
}

export async function compressImageFileForVision(
  file: File,
  maxEdge = 1440,
  quality = 0.9
): Promise<{ base64: string; mimeType: string; canvas: HTMLCanvasElement; frameQuality: FrameQualityAssessment }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("تعذر قراءة ملف الصورة."));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width || 1;
    const srcH = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas context unavailable");
    ctx.drawImage(img, 0, 0, width, height);

    const frameQuality = assessCanvasFrameQuality(canvas);
    enhanceReagentCanvasForVision(canvas);

    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
    return { base64, mimeType: "image/jpeg", canvas, frameQuality };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function captureVideoFrameForVision(
  videoEl: HTMLVideoElement | null,
  maxEdge = 1440,
  quality = 0.9,
  applyEnhancement = true
): { base64: string; mimeType: string; canvas: HTMLCanvasElement; frameQuality: FrameQualityAssessment } | null {
  if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth || !videoEl.videoHeight) {
    return null;
  }
  const srcW = videoEl.videoWidth;
  const srcH = videoEl.videoHeight;
  const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
  const width = Math.max(160, Math.round(srcW * scale));
  const height = Math.max(160, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(videoEl, 0, 0, width, height);

  const frameQuality = assessCanvasFrameQuality(canvas);
  if (applyEnhancement) {
    enhanceReagentCanvasForVision(canvas);
  }

  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
  return { base64, mimeType: "image/jpeg", canvas, frameQuality };
}

/**
 * Captures a short burst of live camera frames and selects the sharpest one
 * before applying contrast enhancement for high-accuracy LOT/EXP/Name recognition.
 */
export async function captureBestVideoBurstFrame(
  videoEl: HTMLVideoElement | null,
  burstCount = 3,
  intervalMs = 85,
  maxEdge = 1440,
  quality = 0.9
): Promise<{ base64: string; mimeType: string; canvas: HTMLCanvasElement; frameQuality: FrameQualityAssessment } | null> {
  if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth || !videoEl.videoHeight) {
    return null;
  }

  const candidates: Array<{ canvas: HTMLCanvasElement; quality: FrameQualityAssessment }> = [];
  const total = Math.max(1, Math.min(5, burstCount));

  for (let i = 0; i < total; i++) {
    const srcW = videoEl.videoWidth;
    const srcH = videoEl.videoHeight;
    if (!srcW || !srcH) break;
    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(160, Math.round(srcW * scale));
    canvas.height = Math.max(160, Math.round(srcH * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      const q = assessCanvasFrameQuality(canvas);
      candidates.push({ canvas, quality: q });
      if (q.score >= 82 && q.status === "sharp") break;
    }
    if (i < total - 1 && intervalMs > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, intervalMs));
    }
  }

  const winner = selectSharpestFrameCandidate(candidates);
  if (!winner) return null;

  enhanceReagentCanvasForVision(winner.canvas);
  const dataUrl = winner.canvas.toDataURL("image/jpeg", quality);
  const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
  return {
    base64,
    mimeType: "image/jpeg",
    canvas: winner.canvas,
    frameQuality: winner.quality,
  };
}

export async function requestReagentVisionAnalysis(params: {
  base64: string;
  mimeType?: string;
  detectedBarcode?: string;
  signal?: AbortSignal;
}): Promise<VisionAnalysisOutcome> {
  const startedAt = Date.now();
  try {
    const res = await fetch("/api/worker", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: params.signal,
      body: JSON.stringify({
        action: "ai_analyze",
        mode: "reagent_box",
        imageBase64: params.base64,
        mimeType: params.mimeType || "image/jpeg",
        detectedBarcode: params.detectedBarcode || "",
      }),
    });

    const elapsedMs = Date.now() - startedAt;
    if (!res.ok) {
      return {
        ok: false,
        payload: null,
        rawVision: null,
        model: "",
        latencyMs: elapsedMs,
        errorMessage: `تعذر الاتصال بمحرك الذكاء الاصطناعي (${res.status}). حاول التقاط صورة أوضح أو أعد المحاولة.`,
      };
    }

    const json = (await res.json().catch(() => null)) as {
      data?: RawVisionReagentResponse;
      model?: string;
      latencyMs?: number;
      reply?: string;
      error?: string;
    } | null;

    const rawVision = json && json.data && typeof json.data === "object" ? json.data : null;
    const latencyMs = typeof json?.latencyMs === "number" && json.latencyMs > 0 ? json.latencyMs : elapsedMs;

    if (!rawVision || !hasUsefulReagentVisionData(rawVision)) {
      return {
        ok: false,
        payload: null,
        rawVision,
        model: String(json?.model || ""),
        latencyMs,
        errorMessage:
          json?.reply ||
          "لم يتضح نص ملصق المحلول في الصورة. قرّب الكاميرا من الاسم والشركة المصنعة والتشغيلة ثم أعد المحاولة.",
      };
    }

    const payload = mapVisionDataToDecodedPayload(rawVision, params.detectedBarcode || "", {
      model: String(json?.model || "gemini-vision"),
      latencyMs,
    });

    return {
      ok: true,
      payload,
      rawVision,
      model: String(json?.model || "gemini-vision"),
      latencyMs,
    };
  } catch (err) {
    const elapsedMs = Date.now() - startedAt;
    return {
      ok: false,
      payload: null,
      rawVision: null,
      model: "",
      latencyMs: elapsedMs,
      errorMessage:
        err instanceof Error && err.name === "AbortError"
          ? "تم إلغاء تحليل الصورة."
          : "تعذر قراءة الصورة حالياً. تحقق من الاتصال وأعد المحاولة.",
    };
  }
}
