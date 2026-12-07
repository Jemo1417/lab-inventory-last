export interface FastRecognitionConfig {
  maxImageEdge: number;
  jpegQuality: number;
  barcodeRaceCapMs: number;
  cloudTimeoutMs: number;
  lazyOcrTriggerDelayMs: number;
  liveSteadyHoldMs: number;
  liveAutoAiCooldownMs: number;
}

export const REAGENT_AI_SPEED_CONFIG: FastRecognitionConfig = {
  maxImageEdge: 896,
  jpegQuality: 0.82,
  barcodeRaceCapMs: 650,
  cloudTimeoutMs: 11000,
  lazyOcrTriggerDelayMs: 6500,
  liveSteadyHoldMs: 550,
  liveAutoAiCooldownMs: 2600,
};

export interface VisionLikeData {
  name?: string;
  company?: string;
  category?: string;
  lot?: string;
  expiry?: string;
  barcode?: string;
  pack_size?: number;
  tests_per_kit?: number;
}

export interface HybridRecognitionOutput {
  visionData: VisionLikeData | null;
  source: string;
  model?: string;
  reply: string;
  usedOfflineOcr: boolean;
  ocrDurationMs?: number;
  serverLatencyMs?: number;
  durationMs: number;
}

export interface CloudFirstLazyOcrOptions {
  isOnline: boolean;
  runCloud: () => Promise<{
    data?: VisionLikeData | null;
    source?: string;
    model?: string;
    reply?: string;
    latencyMs?: number;
  } | null>;
  runLazyOcr: () => Promise<(VisionLikeData & { durationMs?: number }) | null>;
  existingBarcodeInfo?: { lot?: string; expiry?: string; barcode?: string } | null;
  lazyOcrDelayMs?: number;
  now?: () => number;
}

export function hasUsefulVisionFields(data: unknown): data is VisionLikeData {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const d = data as Record<string, unknown>;
  return Boolean(
    String(d.name || "").trim() ||
      String(d.lot || "").trim() ||
      String(d.expiry || "").trim() ||
      String(d.barcode || "").trim() ||
      String(d.company || "").trim()
  );
}

/**
 * Cloud-first vision extraction with lazy offline Tesseract OCR fallback.
 * - Online: calls Gemini Vision immediately WITHOUT launching heavy WASM OCR.
 * - Lazy OCR only starts if offline, if Cloud Vision fails/returns empty, or if Cloud Vision stalls past lazyOcrDelayMs.
 */
export async function runCloudFirstWithLazyOcr(
  options: CloudFirstLazyOcrOptions
): Promise<HybridRecognitionOutput> {
  const now = options.now || Date.now;
  const startedAt = now();
  const lazyDelayMs =
    typeof options.lazyOcrDelayMs === "number" && options.lazyOcrDelayMs >= 0
      ? options.lazyOcrDelayMs
      : REAGENT_AI_SPEED_CONFIG.lazyOcrTriggerDelayMs;

  const formatOcrResult = (
    ocrData: (VisionLikeData & { durationMs?: number }) | null,
    cloudFallback?: VisionLikeData | null
  ): HybridRecognitionOutput | null => {
    if (!hasUsefulVisionFields(ocrData)) return null;
    return {
      visionData: {
        name: ocrData.name || cloudFallback?.name || "",
        company: ocrData.company || cloudFallback?.company || "",
        category: ocrData.category || cloudFallback?.category || "كيمياء حيوية",
        lot: ocrData.lot || options.existingBarcodeInfo?.lot || cloudFallback?.lot || "",
        expiry: ocrData.expiry || options.existingBarcodeInfo?.expiry || cloudFallback?.expiry || "",
        barcode: ocrData.barcode || options.existingBarcodeInfo?.barcode || cloudFallback?.barcode || "",
        pack_size: ocrData.pack_size || cloudFallback?.pack_size || 1,
        tests_per_kit: ocrData.tests_per_kit || cloudFallback?.tests_per_kit || 0,
      },
      source: "local_ocr_tesseract",
      model: "tesseract-local",
      reply: "تم الاستخراج محلياً عبر OCR المدمج",
      usedOfflineOcr: true,
      ocrDurationMs: ocrData.durationMs || 0,
      durationMs: Math.max(0, now() - startedAt),
    };
  };

  // Offline fast-path: skip cloud fetch completely and go straight to local OCR
  if (!options.isOnline) {
    const ocrData = await options.runLazyOcr().catch(() => null);
    const formatted = formatOcrResult(ocrData);
    if (formatted) return formatted;
    return {
      visionData: null,
      source: "offline_none",
      reply: "لا يوجد اتصال بالإنترنت ولم يتضح النص عبر القراءة المحلية.",
      usedOfflineOcr: false,
      durationMs: Math.max(0, now() - startedAt),
    };
  }

  let settled = false;
  let lazyOcrPromise: Promise<(VisionLikeData & { durationMs?: number }) | null> | null = null;
  let lazyTimer: ReturnType<typeof setTimeout> | null = null;

  const startLazyOcrOnce = () => {
    if (!lazyOcrPromise) {
      lazyOcrPromise = options.runLazyOcr().catch(() => null);
    }
    return lazyOcrPromise;
  };

  const cloudPromise = options
    .runCloud()
    .catch(() => null)
    .then((res) => {
      if (lazyTimer) {
        clearTimeout(lazyTimer);
        lazyTimer = null;
      }
      return res;
    });

  // Race cloud against a delayed lazy OCR trigger (only preempts active cloud if OCR extracted both name AND company/lot)
  const delayedOcrWinner = new Promise<HybridRecognitionOutput | null>((resolve) => {
    lazyTimer = setTimeout(() => {
      lazyTimer = null;
      if (settled) {
        resolve(null);
        return;
      }
      startLazyOcrOnce().then((ocrData) => {
        if (settled) {
          resolve(null);
          return;
        }
        const hasStrongOcr = Boolean(
          ocrData &&
            String(ocrData.name || "").trim() &&
            (String(ocrData.company || "").trim() || String(ocrData.lot || "").trim())
        );
        const formatted = hasStrongOcr ? formatOcrResult(ocrData) : null;
        resolve(formatted);
      });
    }, lazyDelayMs);
  });

  const winner = await new Promise<
    | { kind: "cloud"; cloudResult: Awaited<typeof cloudPromise> }
    | { kind: "ocr"; ocrOut: HybridRecognitionOutput }
  >((resolve) => {
    let done = false;
    cloudPromise.then((cloudResult) => {
      if (!done) {
        done = true;
        resolve({ kind: "cloud", cloudResult });
      }
    });
    delayedOcrWinner.then((ocrOut) => {
      if (!done && ocrOut) {
        done = true;
        resolve({ kind: "ocr", ocrOut });
      }
    });
  });

  if (winner.kind === "ocr") {
    settled = true;
    return winner.ocrOut;
  }

  const cloudResult = winner.cloudResult;
  const cloudData =
    cloudResult && cloudResult.data && typeof cloudResult.data === "object" && !Array.isArray(cloudResult.data)
      ? cloudResult.data
      : null;

  if (hasUsefulVisionFields(cloudData)) {
    settled = true;
    if (lazyTimer) {
      clearTimeout(lazyTimer);
      lazyTimer = null;
    }
    return {
      visionData: cloudData,
      source: cloudResult?.source || "gemini_free_tier",
      model: cloudResult?.model,
      reply: cloudResult?.reply || "",
      usedOfflineOcr: false,
      serverLatencyMs: cloudResult?.latencyMs,
      durationMs: Math.max(0, now() - startedAt),
    };
  }

  // Cloud returned empty or errored -> trigger lazy OCR fallback now
  const ocrData = await startLazyOcrOnce();
  settled = true;
  const formatted = formatOcrResult(ocrData, cloudData);
  if (formatted) return formatted;

  return {
    visionData: cloudData,
    source: cloudResult?.source || "none",
    model: cloudResult?.model,
    reply: cloudResult?.reply || "",
    usedOfflineOcr: false,
    serverLatencyMs: cloudResult?.latencyMs,
    durationMs: Math.max(0, now() - startedAt),
  };
}

export interface BarcodeLikeInfo {
  raw?: string;
  barcode?: string;
  lot?: string;
  expiry?: string;
  isGs1?: boolean;
}

export interface AutoBarcodeMatch {
  recognized?: boolean;
  resolved?: VisionLikeData & { name?: string };
}

export interface RaceBarcodeVisionOptions<B extends BarcodeLikeInfo, M extends AutoBarcodeMatch> {
  barcodePromise: Promise<B | null>;
  visionPromise: Promise<HybridRecognitionOutput>;
  resolveBarcodeMatch: (barcodeInfo: B) => M | null;
  onBarcodePartial?: (barcodeInfo: B) => void;
  onCancelVision?: () => void;
  barcodeRaceCapMs?: number;
}

export interface RaceBarcodeVisionResult<B extends BarcodeLikeInfo, M extends AutoBarcodeMatch> {
  winner: "barcode_instant" | "vision_fast" | "merged";
  barcodeInfo: B | null;
  autoMatched: M | null;
  hybridOut: HybridRecognitionOutput | null;
}

/**
 * Non-blocking race between barcode decoding and Gemini Vision:
 * - Instant barcode catalog/inventory match cancels AI Vision and resolves immediately.
 * - Vision finishing first with recognized fields returns immediately without waiting for slow failing multi-pass barcode scans.
 * - Partial barcode data (e.g. GS1 lot/expiry without name) triggers onBarcodePartial immediately while waiting for Vision.
 */
export async function raceBarcodeAndVision<
  B extends BarcodeLikeInfo = BarcodeLikeInfo,
  M extends AutoBarcodeMatch = AutoBarcodeMatch,
>(options: RaceBarcodeVisionOptions<B, M>): Promise<RaceBarcodeVisionResult<B, M>> {
  const capMs =
    typeof options.barcodeRaceCapMs === "number" && options.barcodeRaceCapMs >= 0
      ? options.barcodeRaceCapMs
      : REAGENT_AI_SPEED_CONFIG.barcodeRaceCapMs;

  let resolvedBarcode: B | null = null;
  let barcodeSettled = false;

  const safeBarcodePromise = options.barcodePromise
    .catch(() => null)
    .then((info) => {
      resolvedBarcode = info;
      barcodeSettled = true;
      return info;
    });

  const safeVisionPromise = options.visionPromise;

  const barcodeBranch = safeBarcodePromise.then((info) => {
    if (!info) return null;
    const autoMatched = options.resolveBarcodeMatch(info);
    if (
      autoMatched &&
      autoMatched.recognized &&
      autoMatched.resolved?.name &&
      autoMatched.resolved?.company
    ) {
      if (options.onCancelVision) options.onCancelVision();
      return {
        winner: "barcode_instant" as const,
        barcodeInfo: info,
        autoMatched,
        hybridOut: null,
      };
    }
    if (info.barcode || info.lot || info.expiry) {
      if (options.onBarcodePartial) options.onBarcodePartial(info);
    }
    return null;
  });

  const visionBranch = safeVisionPromise.then((hybridOut) => ({
    kind: "vision" as const,
    hybridOut,
  }));

  const first = await new Promise<
    | { kind: "instant"; result: RaceBarcodeVisionResult<B, M> }
    | { kind: "vision"; hybridOut: HybridRecognitionOutput }
  >((resolve, reject) => {
    let settled = false;
    barcodeBranch.then((instantResult) => {
      if (!settled && instantResult) {
        settled = true;
        resolve({ kind: "instant", result: instantResult });
      }
    });
    visionBranch.then(
      (v) => {
        if (!settled) {
          settled = true;
          resolve(v);
        }
      },
      (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      }
    );
  });

  if (first.kind === "instant") {
    return first.result;
  }

  const hybridOut = first.hybridOut;

  // If Vision already returned useful fields, DO NOT stall waiting on a slow failing barcode pass.
  // Only merge barcodeInfo if it already finished before Vision.
  if (hasUsefulVisionFields(hybridOut.visionData)) {
    return {
      winner: barcodeSettled && resolvedBarcode ? "merged" : "vision_fast",
      barcodeInfo: barcodeSettled ? resolvedBarcode : null,
      autoMatched: null,
      hybridOut,
    };
  }

  // Vision returned empty -> wait at most capMs for barcodePromise in case it finds a barcode
  if (!barcodeSettled && capMs > 0) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    await Promise.race([
      safeBarcodePromise,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), capMs);
      }),
    ]);
    if (timer) clearTimeout(timer);
  }

  const finalBarcode = resolvedBarcode;
  const finalAuto = finalBarcode ? options.resolveBarcodeMatch(finalBarcode) : null;
  if (finalAuto && finalAuto.recognized && finalAuto.resolved?.name) {
    return {
      winner: "barcode_instant",
      barcodeInfo: finalBarcode,
      autoMatched: finalAuto,
      hybridOut,
    };
  }

  return {
    winner: "merged",
    barcodeInfo: finalBarcode,
    autoMatched: finalAuto,
    hybridOut,
  };
}
