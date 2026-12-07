import {
  BarcodeDetector as WasmBarcodeDetector,
  prepareZXingModule,
  setZXingModuleOverrides,
  type BarcodeFormat as DetectorBarcodeFormat,
} from "barcode-detector/ponyfill";

export const SUPPORTED_BARCODE_FORMATS: DetectorBarcodeFormat[] = [
  "qr_code",
  "data_matrix",
  "code_128",
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "itf",
  "codabar",
];

export interface RawScanHit {
  rawValue: string;
  format: string;
  engine: "wasm_zxing_cpp" | "native_detector" | "zxing_js";
}

let wasmDetector: WasmBarcodeDetector | null = null;
let wasmInitPromise: Promise<WasmBarcodeDetector | null> | null = null;
let wasmFailed = false;

function configureLocalWasm() {
  try {
    setZXingModuleOverrides({
      locateFile: (filePath: string, prefix: string) => {
        if (String(filePath || "").endsWith(".wasm")) {
          return "/technolabs/zxing_reader.wasm";
        }
        return (prefix || "") + filePath;
      },
    });
  } catch {
    // Ignore if already configured
  }
}

export async function warmupBarcodeScanner(): Promise<WasmBarcodeDetector | null> {
  if (wasmDetector) return wasmDetector;
  if (wasmFailed) return null;
  if (wasmInitPromise) return wasmInitPromise;

  configureLocalWasm();
  wasmInitPromise = (async () => {
    try {
      await prepareZXingModule({
        overrides: {
          locateFile: (filePath: string, prefix: string) => {
            if (String(filePath || "").endsWith(".wasm")) {
              return "/technolabs/zxing_reader.wasm";
            }
            return (prefix || "") + filePath;
          },
        },
      });
      const detector = new WasmBarcodeDetector({ formats: SUPPORTED_BARCODE_FORMATS });
      wasmDetector = detector;
      return detector;
    } catch {
      wasmFailed = true;
      return null;
    }
  })();

  return wasmInitPromise;
}

type NativeBarcodeDetectorCtor = new (opts?: { formats?: string[] }) => {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string; format?: string }>>;
};

function getNativeDetector() {
  const ctor = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }).BarcodeDetector;
  if (typeof ctor !== "function") return null;
  try {
    return new ctor({ formats: SUPPORTED_BARCODE_FORMATS });
  } catch {
    try {
      return new ctor();
    } catch {
      return null;
    }
  }
}

async function decodeWithZxingJsFallback(canvas: HTMLCanvasElement): Promise<RawScanHit | null> {
  try {
    const zxing = await import("@zxing/library");
    const hints = new Map();
    hints.set(zxing.DecodeHintType.TRY_HARDER, true);
    hints.set(zxing.DecodeHintType.POSSIBLE_FORMATS, [
      zxing.BarcodeFormat.QR_CODE,
      zxing.BarcodeFormat.DATA_MATRIX,
      zxing.BarcodeFormat.CODE_128,
      zxing.BarcodeFormat.EAN_13,
      zxing.BarcodeFormat.EAN_8,
      zxing.BarcodeFormat.UPC_A,
      zxing.BarcodeFormat.UPC_E,
      zxing.BarcodeFormat.ITF,
      zxing.BarcodeFormat.CODABAR,
    ]);

    const reader = new zxing.MultiFormatReader();
    reader.setHints(hints);

    const luminance = new zxing.HTMLCanvasElementLuminanceSource(canvas);
    const bitmap = new zxing.BinaryBitmap(new zxing.HybridBinarizer(luminance));
    const result = reader.decodeWithState(bitmap);
    const rawValue = result?.getText()?.trim();
    if (!rawValue) return null;

    const fmtEnum = result.getBarcodeFormat();
    const formatMap: Partial<Record<number, string>> = {
      [zxing.BarcodeFormat.QR_CODE]: "qr_code",
      [zxing.BarcodeFormat.DATA_MATRIX]: "data_matrix",
      [zxing.BarcodeFormat.CODE_128]: "code_128",
      [zxing.BarcodeFormat.EAN_13]: "ean_13",
      [zxing.BarcodeFormat.EAN_8]: "ean_8",
      [zxing.BarcodeFormat.UPC_A]: "upc_a",
      [zxing.BarcodeFormat.UPC_E]: "upc_e",
      [zxing.BarcodeFormat.ITF]: "itf",
      [zxing.BarcodeFormat.CODABAR]: "codabar",
    };

    return {
      rawValue,
      format: formatMap[fmtEnum] || "unknown",
      engine: "zxing_js",
    };
  } catch {
    return null;
  }
}

export async function detectBarcodeFromCanvas(
  canvas: HTMLCanvasElement,
  allowJsFallback = false
): Promise<RawScanHit | null> {
  // 1. Fast WASM zxing-cpp detector (supports QR Code, DataMatrix, GS1-128, 1D offline)
  const detector = await warmupBarcodeScanner();
  if (detector) {
    try {
      const results = await detector.detect(canvas);
      const first = results.find((r) => r.rawValue && r.rawValue.trim().length > 0);
      if (first) {
        return {
          rawValue: first.rawValue.trim(),
          format: String(first.format || "unknown"),
          engine: "wasm_zxing_cpp",
        };
      }
    } catch {
      // Fall through to native / JS fallback
    }
  }

  // 2. Native Browser BarcodeDetector if available
  const nativeDet = getNativeDetector();
  if (nativeDet) {
    try {
      const results = await nativeDet.detect(canvas);
      const first = results.find((r) => r.rawValue && r.rawValue.trim().length > 0);
      if (first && first.rawValue) {
        return {
          rawValue: first.rawValue.trim(),
          format: String(first.format || "unknown"),
          engine: "native_detector",
        };
      }
    } catch {
      // Fall through
    }
  }

  // 3. Pure-JS @zxing/library fallback ONLY when explicitly requested (avoids multi-second main-thread stall)
  if (allowJsFallback) {
    return decodeWithZxingJsFallback(canvas);
  }

  return null;
}

function renderRegionToCanvas(
  source: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  maxEdge: number
): HTMLCanvasElement {
  const scale = Math.min(1, maxEdge / Math.max(sw, sh, 1));
  const tw = Math.max(64, Math.round(sw * scale));
  const th = Math.max(64, Math.round(sh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (ctx) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, tw, th);
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, tw, th);
  }
  return canvas;
}

export async function detectBarcodeFromImageFile(
  file: File,
  options?: { allowSlowJsFallback?: boolean }
): Promise<RawScanHit | null> {
  const allowSlowJsFallback = Boolean(options?.allowSlowJsFallback);
  await warmupBarcodeScanner();

  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not load selected image"));
      el.src = imgUrl;
    });

    const w = img.naturalWidth || img.width || 640;
    const h = img.naturalHeight || img.height || 480;

    // Pass 1: Full frame (fast WASM / native <30ms)
    const fullCanvas = renderRegionToCanvas(img, 0, 0, w, h, 1280);
    const fullHit = await detectBarcodeFromCanvas(fullCanvas, allowSlowJsFallback);
    if (fullHit) return fullHit;

    // Pass 2: Center macro crop for small QR / 2D DataMatrix labels
    const cw = Math.round(w * 0.55);
    const ch = Math.round(h * 0.55);
    const cx = Math.max(0, Math.round((w - cw) / 2));
    const cy = Math.max(0, Math.round((h - ch) / 2));
    const centerCanvas = renderRegionToCanvas(img, cx, cy, cw, ch, 900);
    const centerHit = await detectBarcodeFromCanvas(centerCanvas, allowSlowJsFallback);
    if (centerHit) return centerHit;

    return null;
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}
