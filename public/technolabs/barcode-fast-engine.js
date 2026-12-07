(function (global) {
  const TARGET_FORMATS = [
    "data_matrix",
    "qr_code",
    "code_128",
    "ean_13",
    "ean_8",
    "upc_a",
    "upc_e",
    "itf",
    "codabar",
  ];

  let wasmDetector = null;
  let wasmInitPromise = null;
  let wasmReady = false;
  let wasmFailed = false;
  let nativeDetector = null;
  let zxingHints = null;
  let zxingMultiReader = null;
  let zxingDmReader = null;
  let zxingQrReader = null;

  function normalizeFormat(rawFmt) {
    if (rawFmt === undefined || rawFmt === null) return "unknown";
    if (typeof rawFmt === "number" && global.ZXing && global.ZXing.BarcodeFormat) {
      const BF = global.ZXing.BarcodeFormat;
      if (rawFmt === BF.QR_CODE) return "qr_code";
      if (rawFmt === BF.DATA_MATRIX) return "data_matrix";
      if (rawFmt === BF.CODE_128) return "code_128";
      if (rawFmt === BF.EAN_13) return "ean_13";
      if (rawFmt === BF.EAN_8) return "ean_8";
      if (rawFmt === BF.UPC_A) return "upc_a";
      if (rawFmt === BF.UPC_E) return "upc_e";
      if (rawFmt === BF.ITF) return "itf";
      if (rawFmt === BF.CODABAR) return "codabar";
    }
    const clean = String(rawFmt).trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (clean === "qrcode" || clean === "qr_code" || clean === "qr") return "qr_code";
    if (clean === "datamatrix" || clean === "data_matrix") return "data_matrix";
    if (clean === "code128" || clean === "code_128") return "code_128";
    if (clean === "ean13" || clean === "ean_13") return "ean_13";
    if (clean === "ean8" || clean === "ean_8") return "ean_8";
    if (clean === "upca" || clean === "upc_a") return "upc_a";
    if (clean === "upce" || clean === "upc_e") return "upc_e";
    return clean || "unknown";
  }

  function configureWasmLocateFile() {
    if (
      global.BarcodeDetectionAPI &&
      typeof global.BarcodeDetectionAPI.setZXingModuleOverrides === "function"
    ) {
      try {
        global.BarcodeDetectionAPI.setZXingModuleOverrides({
          locateFile: function (path, prefix) {
            if (String(path || "").endsWith(".wasm")) {
              return "/technolabs/zxing_reader.wasm";
            }
            return (prefix || "") + path;
          },
        });
      } catch {}
    }
  }

  configureWasmLocateFile();

  function getNativeDetector() {
    if (nativeDetector) return nativeDetector;
    if (typeof global.BarcodeDetector === "function") {
      try {
        nativeDetector = new global.BarcodeDetector({ formats: TARGET_FORMATS });
      } catch {
        try {
          nativeDetector = new global.BarcodeDetector();
        } catch {
          nativeDetector = null;
        }
      }
    }
    return nativeDetector;
  }

  async function warmup() {
    if (wasmDetector && wasmReady) return wasmDetector;
    if (wasmFailed) return null;
    if (wasmInitPromise) return wasmInitPromise;

    if (!global.BarcodeDetectionAPI || typeof global.BarcodeDetectionAPI.BarcodeDetector !== "function") {
      wasmFailed = true;
      return null;
    }

    configureWasmLocateFile();
    wasmInitPromise = (async () => {
      try {
        if (typeof global.BarcodeDetectionAPI.prepareZXingModule === "function") {
          await global.BarcodeDetectionAPI.prepareZXingModule({
            overrides: {
              locateFile: function (path, prefix) {
                if (String(path || "").endsWith(".wasm")) {
                  return "/technolabs/zxing_reader.wasm";
                }
                return (prefix || "") + path;
              },
            },
          });
        }
        const det = new global.BarcodeDetectionAPI.BarcodeDetector({ formats: TARGET_FORMATS });
        // Force WASM module instantiation with tiny 16x16 canvas
        const tiny = global.document ? global.document.createElement("canvas") : null;
        if (tiny) {
          tiny.width = 16;
          tiny.height = 16;
          const tctx = tiny.getContext("2d", { willReadFrequently: true });
          if (tctx) {
            tctx.fillStyle = "#ffffff";
            tctx.fillRect(0, 0, 16, 16);
          }
          await det.detect(tiny).catch(() => {});
        }
        wasmDetector = det;
        wasmReady = true;
        return det;
      } catch {
        wasmFailed = true;
        return null;
      }
    })();

    return wasmInitPromise;
  }

  function ensureZxingReaders() {
    const Z = global.ZXing;
    if (!Z) return null;
    if (!zxingHints && Z.DecodeHintType && Z.BarcodeFormat) {
      const hints = new Map();
      hints.set(Z.DecodeHintType.TRY_HARDER, true);
      hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [
        Z.BarcodeFormat.QR_CODE,
        Z.BarcodeFormat.DATA_MATRIX,
        Z.BarcodeFormat.CODE_128,
        Z.BarcodeFormat.EAN_13,
        Z.BarcodeFormat.EAN_8,
        Z.BarcodeFormat.UPC_A,
        Z.BarcodeFormat.ITF,
        Z.BarcodeFormat.CODABAR,
      ]);
      zxingHints = hints;
    }
    if (!zxingMultiReader && Z.MultiFormatReader) {
      zxingMultiReader = new Z.MultiFormatReader();
      if (zxingHints) zxingMultiReader.setHints(zxingHints);
    }
    if (!zxingDmReader && Z.DataMatrixReader) {
      zxingDmReader = new Z.DataMatrixReader();
    }
    if (!zxingQrReader && Z.QRCodeReader) {
      zxingQrReader = new Z.QRCodeReader();
    }
    return { Z, multi: zxingMultiReader, dm: zxingDmReader, qr: zxingQrReader, hints: zxingHints };
  }

  function decodeCanvasSyncZxingDetailed(canvas, tryInvert = false) {
    const z = ensureZxingReaders();
    if (!z || !z.Z.HTMLCanvasElementLuminanceSource || !z.Z.BinaryBitmap || !z.Z.HybridBinarizer) {
      return [];
    }
    const found = [];
    try {
      const baseLum = new z.Z.HTMLCanvasElementLuminanceSource(canvas);
      const sources = tryInvert && z.Z.InvertedLuminanceSource
        ? [baseLum, new z.Z.InvertedLuminanceSource(baseLum)]
        : [baseLum];

      for (const lum of sources) {
        if (z.qr) {
          for (const BinarizerCls of [z.Z.HybridBinarizer, z.Z.GlobalHistogramBinarizer].filter(Boolean)) {
            try {
              const bmp = new z.Z.BinaryBitmap(new BinarizerCls(lum));
              const res = z.qr.decode(bmp, z.hints || null);
              if (res && typeof res.getText === "function" && res.getText()) {
                found.push({ rawValue: String(res.getText()).trim(), format: "qr_code" });
                return found;
              }
            } catch {}
          }
        }
        if (z.dm) {
          for (const BinarizerCls of [z.Z.HybridBinarizer, z.Z.GlobalHistogramBinarizer].filter(Boolean)) {
            try {
              const bmp = new z.Z.BinaryBitmap(new BinarizerCls(lum));
              const res = z.dm.decode(bmp, z.hints || null);
              if (res && typeof res.getText === "function" && res.getText()) {
                found.push({ rawValue: String(res.getText()).trim(), format: "data_matrix" });
                return found;
              }
            } catch {}
          }
        }
        if (z.multi) {
          try {
            const bmp = new z.Z.BinaryBitmap(new z.Z.HybridBinarizer(lum));
            const res = z.multi.decodeWithState(bmp);
            if (res && typeof res.getText === "function" && res.getText()) {
              const fmt = typeof res.getBarcodeFormat === "function"
                ? normalizeFormat(res.getBarcodeFormat())
                : "unknown";
              found.push({ rawValue: String(res.getText()).trim(), format: fmt });
              return found;
            }
          } catch {} finally {
            try { z.multi.reset(); } catch {}
          }
        }
      }
    } catch {}
    return found;
  }

  function decodeCanvasSyncZxing(canvas, tryInvert = false) {
    return decodeCanvasSyncZxingDetailed(canvas, tryInvert).map((d) => d.rawValue);
  }

  async function detectCanvasFast(canvas, opts = {}) {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    const waitForWasm = Boolean(opts.waitForWasm);

    if (waitForWasm && !wasmReady && !wasmFailed) {
      await warmup();
    } else if (!wasmInitPromise && !wasmFailed) {
      void warmup();
    }

    // 1. Primary ultra-fast WASM zxing-cpp detector (~10-29ms; handles QR, normal/rotated/inverted 2D DataMatrix & 1D in C++)
    if (wasmDetector && wasmReady) {
      try {
        const codes = await wasmDetector.detect(canvas);
        if (Array.isArray(codes) && codes.length > 0) {
          const detections = codes
            .map((c) => ({
              rawValue: String(c?.rawValue || "").trim(),
              format: normalizeFormat(c?.format),
            }))
            .filter((d) => Boolean(d.rawValue));
          if (detections.length > 0) {
            return {
              rawStrings: detections.map((d) => d.rawValue),
              detections,
              primaryFormat: detections[0].format,
              engine: "WASM_ZXING_CPP",
              durationMs: Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
            };
          }
        }
      } catch {}
    }

    // 2. Native BarcodeDetector (Chrome Android/macOS) if WASM hasn't warmed yet or returned empty
    const nat = getNativeDetector();
    if (nat) {
      try {
        const codes = await nat.detect(canvas);
        if (Array.isArray(codes) && codes.length > 0) {
          const detections = codes
            .map((c) => ({
              rawValue: String(c?.rawValue || "").trim(),
              format: normalizeFormat(c?.format),
            }))
            .filter((d) => Boolean(d.rawValue));
          if (detections.length > 0) {
            return {
              rawStrings: detections.map((d) => d.rawValue),
              detections,
              primaryFormat: detections[0].format,
              engine: "NATIVE_DETECTOR",
              durationMs: Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
            };
          }
        }
      } catch {}
    }

    // 3. Only run slow pure-JS ZXing when BOTH WASM and Native detector are unavailable (never choke live/photo UI thread)
    const shouldRunSyncFallback =
      opts.forceSyncFallback === true ||
      (!wasmReady && !nat && opts.allowSyncFallback !== false);

    if (shouldRunSyncFallback) {
      const zDetections = decodeCanvasSyncZxingDetailed(canvas, Boolean(opts.tryInvert));
      if (zDetections.length > 0) {
        return {
          rawStrings: zDetections.map((d) => d.rawValue),
          detections: zDetections,
          primaryFormat: zDetections[0].format,
          engine: "ZXING_JS_SYNC",
          durationMs: Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
        };
      }
    }

    return {
      rawStrings: [],
      detections: [],
      primaryFormat: "unknown",
      engine: wasmReady ? "WASM_ZXING_CPP" : nat ? "NATIVE_DETECTOR" : "ZXING_JS_SYNC",
      durationMs: Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
    };
  }

  function renderCropCanvas(source, sx, sy, sw, sh, maxEdge) {
    const scale = Math.min(1, maxEdge / Math.max(sw, sh, 1));
    const tw = Math.max(64, Math.round(sw * scale));
    const th = Math.max(64, Math.round(sh * scale));
    const canvas = global.document.createElement("canvas");
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return canvas;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, tw, th);
    ctx.imageSmoothingEnabled = scale < 1;
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, tw, th);
    return canvas;
  }

  async function loadDrawableFromFile(file) {
    if (typeof global.createImageBitmap === "function") {
      try {
        const bmp = await global.createImageBitmap(file, { imageOrientation: "from-image" }).catch(() =>
          global.createImageBitmap(file)
        );
        if (bmp && bmp.width > 0 && bmp.height > 0) {
          return {
            source: bmp,
            width: bmp.width,
            height: bmp.height,
            dispose: () => {
              try { bmp.close(); } catch {}
            },
          };
        }
      } catch {}
    }
    const dataUrl = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width || 800,
      height: img.naturalHeight || img.height || 600,
      dispose: () => {},
    };
  }

  async function detectImageFileMultiPass(file, opts = {}) {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    const signal = opts && opts.signal ? opts.signal : null;
    const maxBudgetMs =
      opts && typeof opts.maxBudgetMs === "number" && opts.maxBudgetMs > 0
        ? opts.maxBudgetMs
        : 0;
    const shouldStop = () => {
      if (signal && signal.aborted) return true;
      if (maxBudgetMs > 0) {
        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        if (now - t0 >= maxBudgetMs) return true;
      }
      return false;
    };
    const yieldToMain = () => new Promise((resolve) => setTimeout(resolve, 0));

    if (shouldStop()) {
      return { rawStrings: [], detections: [], primaryFormat: "unknown", engineUsed: "ABORTED", durationMs: 0 };
    }
    if (!wasmReady && !wasmFailed) {
      await warmup();
    }
    if (shouldStop()) {
      return {
        rawStrings: [],
        detections: [],
        primaryFormat: "unknown",
        engineUsed: "ABORTED",
        durationMs: Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
      };
    }

    const drawable = await loadDrawableFromFile(file);
    const collected = [];
    const detections = [];
    let engineUsed = "WASM_ZXING_CPP";
    let primaryFormat = "unknown";

    const pushDetection = (rawValue, format) => {
      const normFmt = normalizeFormat(format);
      if (!collected.includes(rawValue)) {
        collected.push(rawValue);
        detections.push({ rawValue, format: normFmt });
      }
      if (primaryFormat === "unknown" && normFmt !== "unknown") {
        primaryFormat = normFmt;
      } else if (normFmt === "qr_code" && primaryFormat !== "qr_code") {
        primaryFormat = "qr_code";
      }
    };

    const tryPass = async (canvas) => {
      if (shouldStop()) return "ABORTED";
      const res = await detectCanvasFast(canvas, { waitForWasm: false, allowSyncFallback: false });
      if (res.rawStrings.length > 0) {
        engineUsed = res.engine;
        const dets = Array.isArray(res.detections) && res.detections.length > 0
          ? res.detections
          : res.rawStrings.map((s) => ({ rawValue: s, format: res.primaryFormat || "unknown" }));
        for (const d of dets) {
          pushDetection(d.rawValue, d.format);
        }
        if (dets.some((d) => d.format === "qr_code")) {
          return "QR_HIT";
        }
        if (collected.some((s) => s.length >= 16 || s.includes("(01)") || s.startsWith("]d2") || s.startsWith("01"))) {
          return "GS1_HIT";
        }
        return "HIT";
      }
      return "MISS";
    };

    try {
      const w = drawable.width;
      const h = drawable.height;
      const isHighRes = Math.max(w, h) >= 1600;

      // Pass 1: Full frame @ 1024px — fast WASM pass for QR & wide labels
      const fullCanvas = renderCropCanvas(drawable.source, 0, 0, w, h, isHighRes ? 1152 : 960);
      const pass1 = await tryPass(fullCanvas);
      if (pass1 === "GS1_HIT" || pass1 === "QR_HIT" || pass1 === "ABORTED" || shouldStop()) {
        return {
          rawStrings: collected,
          detections,
          primaryFormat,
          engineUsed,
          durationMs: Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
        };
      }

      await yieldToMain();
      if (shouldStop()) {
        return {
          rawStrings: collected,
          detections,
          primaryFormat,
          engineUsed,
          durationMs: Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
        };
      }

      // Pass 2: Tight macro center ROI (44% @ 800px on 12MP) — keeps tiny 8mm 2D DataMatrix & small QR crisp
      const cw = Math.round(w * (isHighRes ? 0.44 : 0.56));
      const ch = Math.round(h * (isHighRes ? 0.44 : 0.56));
      const cx = Math.max(0, Math.round((w - cw) / 2));
      const cy = Math.max(0, Math.round((h - ch) / 2));
      const centerCanvas = renderCropCanvas(drawable.source, cx, cy, cw, ch, isHighRes ? 800 : 680);
      const pass2 = await tryPass(centerCanvas);
      if (pass2 === "GS1_HIT" || pass2 === "QR_HIT" || pass2 === "ABORTED" || shouldStop()) {
        return {
          rawStrings: collected,
          detections,
          primaryFormat,
          engineUsed,
          durationMs: Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
        };
      }

      // Pass 3: 4 overlapping corner quadrants (yield between each quadrant so Gemini AI fetch resolves without delay)
      const qFrac = isHighRes ? 0.46 : 0.58;
      const qw = Math.round(w * qFrac);
      const qh = Math.round(h * qFrac);
      const quadrants = [
        [0, 0],
        [Math.max(0, w - qw), 0],
        [0, Math.max(0, h - qh)],
        [Math.max(0, w - qw), Math.max(0, h - qh)],
      ];
      for (const [qx, qy] of quadrants) {
        await yieldToMain();
        if (shouldStop()) break;
        const qCanvas = renderCropCanvas(drawable.source, qx, qy, qw, qh, isHighRes ? 768 : 640);
        const passQ = await tryPass(qCanvas);
        if (passQ === "GS1_HIT" || passQ === "QR_HIT" || passQ === "ABORTED") {
          return {
            rawStrings: collected,
            detections,
            primaryFormat,
            engineUsed,
            durationMs: Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
          };
        }
      }

      // If WASM & Native both failed to load in environment, try single pure-JS fallback on center crop only
      if (!shouldStop() && collected.length === 0 && !wasmReady && !getNativeDetector()) {
        const fbRes = await detectCanvasFast(centerCanvas, { forceSyncFallback: true, tryInvert: true });
        if (fbRes.rawStrings.length > 0) {
          const dets = Array.isArray(fbRes.detections) && fbRes.detections.length > 0
            ? fbRes.detections
            : fbRes.rawStrings.map((s) => ({ rawValue: s, format: fbRes.primaryFormat || "unknown" }));
          for (const d of dets) pushDetection(d.rawValue, d.format);
          engineUsed = fbRes.engine;
        }
      }

      return {
        rawStrings: collected,
        detections,
        primaryFormat,
        engineUsed,
        durationMs: Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
      };
    } finally {
      drawable.dispose();
    }
  }

  global.TechnoLabFastBarcode = {
    warmup,
    detectCanvasFast,
    detectImageFileMultiPass,
    decodeCanvasSyncZxing,
    decodeCanvasSyncZxingDetailed,
    normalizeFormat,
    isWasmReady: () => wasmReady,
    isNativeOrWasmReady: () => wasmReady || Boolean(getNativeDetector()),
  };
})(typeof window !== "undefined" ? window : globalThis);
