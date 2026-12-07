(function (global) {
  let workerPromise = null;
  let scriptLoadPromise = null;

  function loadTesseractScript() {
    if (global.Tesseract) return Promise.resolve(global.Tesseract);
    if (scriptLoadPromise) return scriptLoadPromise;
    scriptLoadPromise = new Promise((resolve) => {
      const s = global.document.createElement("script");
      s.src = "/technolabs/ocr/tesseract.min.js";
      s.async = true;
      s.onload = () => resolve(global.Tesseract || null);
      s.onerror = () => resolve(null);
      global.document.head.appendChild(s);
    });
    return scriptLoadPromise;
  }

  async function ensureWorker() {
    if (workerPromise) return workerPromise;
    workerPromise = (async () => {
      try {
        const T = await loadTesseractScript();
        if (!T || typeof T.createWorker !== "function") return null;
        const worker = await T.createWorker("eng", 1, {
          workerPath: "/technolabs/ocr/worker.min.js",
          corePath: "/technolabs/ocr/tesseract-core-simd-lstm.wasm.js",
          langPath: "/technolabs/ocr",
          workerBlobURL: false,
        });
        return worker;
      } catch {
        workerPromise = null;
        return null;
      }
    })();
    return workerPromise;
  }

  async function drawForOcr(source) {
    const canvas = global.document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    if (source instanceof HTMLCanvasElement) {
      canvas.width = source.width;
      canvas.height = source.height;
      ctx.drawImage(source, 0, 0);
      return canvas;
    }

    if (typeof global.createImageBitmap === "function") {
      try {
        const bmp = await global.createImageBitmap(source, { imageOrientation: "from-image" }).catch(() =>
          global.createImageBitmap(source)
        );
        try {
          const scale = Math.min(1, 1100 / Math.max(bmp.width, bmp.height, 1));
          canvas.width = Math.max(120, Math.round(bmp.width * scale));
          canvas.height = Math.max(120, Math.round(bmp.height * scale));
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
          return canvas;
        } finally {
          if (bmp && typeof bmp.close === "function") bmp.close();
        }
      } catch {}
    }

    return null;
  }

  async function recognizeBoxOffline(fileOrCanvas, opts = {}) {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    try {
      const [worker, ocrCanvas] = await Promise.all([ensureWorker(), drawForOcr(fileOrCanvas)]);
      if (!worker || !ocrCanvas) return null;

      const res = await Promise.race([
        worker.recognize(ocrCanvas),
        new Promise((_, reject) => setTimeout(() => reject(new Error("LOCAL_OCR_TIMEOUT")), opts.timeoutMs || 12000)),
      ]);
      const rawText = String(res?.data?.text || "").trim();
      if (!rawText) return null;

      const parser = global.TechnoLabAutomation?.parseReagentLabelText;
      const parsed = typeof parser === "function"
        ? parser(rawText, {
            inventory: opts.inventory || [],
            catalog: opts.catalog || global.TECHNOLAB_REAGENT_CATALOG || [],
          })
        : { name: "", company: "", category: "كيمياء حيوية", lot: "", expiry: "", barcode: "", pack_size: 1 };

      return {
        ...parsed,
        rawText,
        durationMs: Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
      };
    } catch {
      return null;
    }
  }

  global.TechnoLabLocalOcr = {
    warmup: ensureWorker,
    recognizeBoxOffline,
  };
})(typeof window !== "undefined" ? window : globalThis);
