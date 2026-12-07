(function (global) {
  "use strict";

  var REAGENT_AI_SPEED_CONFIG = {
    maxImageEdge: 1440,
    jpegQuality: 0.90,
    barcodeRaceCapMs: 650,
    cloudTimeoutMs: 11500,
    lazyOcrTriggerDelayMs: 6500,
    liveSteadyHoldMs: 500,
    liveAutoAiCooldownMs: 2400,
  };

  function hasUsefulVisionFields(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) return false;
    return Boolean(
      String(data.name || "").trim() ||
        String(data.lot || "").trim() ||
        String(data.expiry || "").trim() ||
        String(data.barcode || "").trim() ||
        String(data.ref_number || "").trim() ||
        String(data.company || "").trim()
    );
  }

  async function runCloudFirstWithLazyOcr(options) {
    var now = options.now || Date.now;
    var startedAt = now();
    var lazyDelayMs =
      typeof options.lazyOcrDelayMs === "number" && options.lazyOcrDelayMs >= 0
        ? options.lazyOcrDelayMs
        : REAGENT_AI_SPEED_CONFIG.lazyOcrTriggerDelayMs;

    function formatOcrResult(ocrData, cloudFallback) {
      if (!hasUsefulVisionFields(ocrData)) return null;
      var ex = options.existingBarcodeInfo || null;
      return {
        visionData: {
          name: ocrData.name || (cloudFallback && cloudFallback.name) || "",
          company: ocrData.company || (cloudFallback && cloudFallback.company) || "",
          category: ocrData.category || (cloudFallback && cloudFallback.category) || "كيمياء حيوية",
          lot: ocrData.lot || (ex && ex.lot) || (cloudFallback && cloudFallback.lot) || "",
          expiry: ocrData.expiry || (ex && ex.expiry) || (cloudFallback && cloudFallback.expiry) || "",
          barcode: ocrData.barcode || (ex && ex.barcode) || (cloudFallback && cloudFallback.barcode) || "",
          ref_number: ocrData.ref_number || (cloudFallback && cloudFallback.ref_number) || "",
          storage_temp: ocrData.storage_temp || (cloudFallback && cloudFallback.storage_temp) || "",
          analyzer_platform: ocrData.analyzer_platform || (cloudFallback && cloudFallback.analyzer_platform) || "",
          reagent_type: ocrData.reagent_type || (cloudFallback && cloudFallback.reagent_type) || "",
          volume_spec: ocrData.volume_spec || (cloudFallback && cloudFallback.volume_spec) || "",
          pack_size: ocrData.pack_size || (cloudFallback && cloudFallback.pack_size) || 1,
          tests_per_kit: ocrData.tests_per_kit || (cloudFallback && cloudFallback.tests_per_kit) || 0,
          notes: ocrData.notes || (cloudFallback && cloudFallback.notes) || "",
        },
        source: "local_ocr_tesseract",
        model: "tesseract-local",
        reply: "تم الاستخراج محلياً عبر OCR المدمج",
        usedOfflineOcr: true,
        ocrDurationMs: ocrData.durationMs || 0,
        durationMs: Math.max(0, now() - startedAt),
      };
    }

    if (!options.isOnline) {
      var offlineOcr = await Promise.resolve()
        .then(function () {
          return options.runLazyOcr();
        })
        .catch(function () {
          return null;
        });
      var formattedOff = formatOcrResult(offlineOcr, null);
      if (formattedOff) return formattedOff;
      return {
        visionData: null,
        source: "offline_none",
        reply: "لا يوجد اتصال بالإنترنت ولم يتضح النص عبر القراءة المحلية.",
        usedOfflineOcr: false,
        durationMs: Math.max(0, now() - startedAt),
      };
    }

    var settled = false;
    var lazyOcrPromise = null;
    var lazyTimer = null;

    function startLazyOcrOnce() {
      if (!lazyOcrPromise) {
        lazyOcrPromise = Promise.resolve()
          .then(function () {
            return options.runLazyOcr();
          })
          .catch(function () {
            return null;
          });
      }
      return lazyOcrPromise;
    }

    var cloudPromise = Promise.resolve()
      .then(function () {
        return options.runCloud();
      })
      .catch(function () {
        return null;
      })
      .then(function (res) {
        if (lazyTimer) {
          clearTimeout(lazyTimer);
          lazyTimer = null;
        }
        return res;
      });

    var delayedOcrWinner = new Promise(function (resolve) {
      lazyTimer = setTimeout(function () {
        lazyTimer = null;
        if (settled) {
          resolve(null);
          return;
        }
        startLazyOcrOnce().then(function (ocrData) {
          if (settled) {
            resolve(null);
            return;
          }
          var hasStrongOcr = Boolean(
            ocrData &&
              String(ocrData.name || "").trim() &&
              (String(ocrData.company || "").trim() || String(ocrData.lot || "").trim())
          );
          resolve(hasStrongOcr ? formatOcrResult(ocrData, null) : null);
        });
      }, lazyDelayMs);
    });

    var winner = await new Promise(function (resolve) {
      var done = false;
      cloudPromise.then(function (cloudResult) {
        if (!done) {
          done = true;
          resolve({ kind: "cloud", cloudResult: cloudResult });
        }
      });
      delayedOcrWinner.then(function (ocrOut) {
        if (!done && ocrOut) {
          done = true;
          resolve({ kind: "ocr", ocrOut: ocrOut });
        }
      });
    });

    if (winner.kind === "ocr") {
      settled = true;
      return winner.ocrOut;
    }

    var cloudResult = winner.cloudResult;
    var cloudData =
      cloudResult &&
      cloudResult.data &&
      typeof cloudResult.data === "object" &&
      !Array.isArray(cloudResult.data)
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
        source: (cloudResult && cloudResult.source) || "gemini_free_tier",
        model: cloudResult && cloudResult.model,
        reply: (cloudResult && cloudResult.reply) || "",
        usedOfflineOcr: false,
        serverLatencyMs: cloudResult && cloudResult.latencyMs,
        durationMs: Math.max(0, now() - startedAt),
      };
    }

    var ocrData = await startLazyOcrOnce();
    settled = true;
    var formatted = formatOcrResult(ocrData, cloudData);
    if (formatted) return formatted;

    return {
      visionData: cloudData,
      source: (cloudResult && cloudResult.source) || "none",
      model: cloudResult && cloudResult.model,
      reply: (cloudResult && cloudResult.reply) || "",
      usedOfflineOcr: false,
      serverLatencyMs: cloudResult && cloudResult.latencyMs,
      durationMs: Math.max(0, now() - startedAt),
    };
  }

  async function raceBarcodeAndVision(options) {
    var capMs =
      typeof options.barcodeRaceCapMs === "number" && options.barcodeRaceCapMs >= 0
        ? options.barcodeRaceCapMs
        : REAGENT_AI_SPEED_CONFIG.barcodeRaceCapMs;

    var resolvedBarcode = null;
    var barcodeSettled = false;

    var safeBarcodePromise = Promise.resolve(options.barcodePromise)
      .catch(function () {
        return null;
      })
      .then(function (info) {
        resolvedBarcode = info;
        barcodeSettled = true;
        return info;
      });

    var safeVisionPromise = options.visionPromise;

    var barcodeBranch = safeBarcodePromise.then(function (info) {
      if (!info) return null;
      var autoMatched = options.resolveBarcodeMatch(info);
      if (
        autoMatched &&
        autoMatched.recognized &&
        autoMatched.resolved &&
        autoMatched.resolved.name &&
        autoMatched.resolved.company
      ) {
        if (options.onCancelVision) options.onCancelVision();
        return {
          winner: "barcode_instant",
          barcodeInfo: info,
          autoMatched: autoMatched,
          hybridOut: null,
        };
      }
      if (info.barcode || info.lot || info.expiry) {
        if (options.onBarcodePartial) options.onBarcodePartial(info);
      }
      return null;
    });

    var visionBranch = safeVisionPromise.then(function (hybridOut) {
      return { kind: "vision", hybridOut: hybridOut };
    });

    var first = await new Promise(function (resolve, reject) {
      var settled = false;
      barcodeBranch.then(function (instantResult) {
        if (!settled && instantResult) {
          settled = true;
          resolve({ kind: "instant", result: instantResult });
        }
      });
      visionBranch.then(
        function (v) {
          if (!settled) {
            settled = true;
            resolve(v);
          }
        },
        function (err) {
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

    var hybridOut = first.hybridOut;
    if (hasUsefulVisionFields(hybridOut && hybridOut.visionData)) {
      return {
        winner: barcodeSettled && resolvedBarcode ? "merged" : "vision_fast",
        barcodeInfo: barcodeSettled ? resolvedBarcode : null,
        autoMatched: null,
        hybridOut: hybridOut,
      };
    }

    if (!barcodeSettled && capMs > 0) {
      var timer = null;
      await Promise.race([
        safeBarcodePromise,
        new Promise(function (resolve) {
          timer = setTimeout(function () {
            resolve(null);
          }, capMs);
        }),
      ]);
      if (timer) clearTimeout(timer);
    }

    var finalBarcode = resolvedBarcode;
    var finalAuto = finalBarcode ? options.resolveBarcodeMatch(finalBarcode) : null;
    if (finalAuto && finalAuto.recognized && finalAuto.resolved && finalAuto.resolved.name) {
      return {
        winner: "barcode_instant",
        barcodeInfo: finalBarcode,
        autoMatched: finalAuto,
        hybridOut: hybridOut,
      };
    }

    return {
      winner: "merged",
      barcodeInfo: finalBarcode,
      autoMatched: finalAuto,
      hybridOut: hybridOut,
    };
  }

  function formatLatencyArabic(ms) {
    var n = Number(ms);
    if (!Number.isFinite(n) || n <= 0) return "";
    if (n < 1000) return Math.round(n) + "ms";
    return (n / 1000).toFixed(1) + "ث";
  }

  global.TechnoLabFastRecognition = {
    CONFIG: REAGENT_AI_SPEED_CONFIG,
    hasUsefulVisionFields: hasUsefulVisionFields,
    runCloudFirstWithLazyOcr: runCloudFirstWithLazyOcr,
    raceBarcodeAndVision: raceBarcodeAndVision,
    formatLatencyArabic: formatLatencyArabic,
  };
})(typeof window !== "undefined" ? window : globalThis);
