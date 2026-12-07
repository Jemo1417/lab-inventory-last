import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  ImageUp,
  Loader2,
  Minus,
  Plus,
  QrCode,
  ScanLine,
  Search,
  Sparkles,
  X,
  ZoomIn,
} from "lucide-react";
import {
  detectBarcodeFromCanvas,
  warmupBarcodeScanner,
} from "../lib/barcodeScannerEngine";
import {
  findMatchingReagent,
  parseInventoryBarcode,
  type DecodedReagentPayload,
  type MatchableReagent,
} from "../lib/inventoryBarcode";
import {
  captureBestVideoBurstFrame,
  captureVideoFrameForVision,
  compressImageFileForVision,
  mergeBarcodeAndVisionPayloads,
  requestReagentVisionAnalysis,
} from "../lib/reagentVisionClient";
import {
  assessCanvasFrameQuality,
  type FrameQualityAssessment,
} from "../lib/reagentImageQuality";

export type CameraViewStatus = "idle" | "initializing" | "scanning" | "locked";

interface BarcodeScannerModalProps<T extends MatchableReagent> {
  open: boolean;
  onClose: () => void;
  reagents: T[];
  onApplyToNewReagent: (decoded: DecodedReagentPayload) => void;
  onFilterByScan: (query: string) => void;
  onQuickAdjustStock: (id: string, delta: number) => void;
}

export function BarcodeScannerModal<T extends MatchableReagent>({
  open,
  onClose,
  reagents,
  onApplyToNewReagent,
  onFilterByScan,
  onQuickAdjustStock,
}: BarcodeScannerModalProps<T>) {
  const [cameraStatus, setCameraStatus] = useState<CameraViewStatus>("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [decodingImage, setDecodingImage] = useState(false);
  const [decodingStage, setDecodingStage] = useState<string>(
    "جاري قراءة الصورة واستخراج اسم المحلول والشركة المصنعة والتشغيلة..."
  );
  const [scanError, setScanError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState("");
  const [decoded, setDecoded] = useState<DecodedReagentPayload | null>(null);
  const [decodeEngine, setDecodeEngine] = useState<string | null>(null);
  const [stockFeedback, setStockFeedback] = useState<string | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number } | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [frameQuality, setFrameQuality] = useState<FrameQualityAssessment | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lockTimerRef = useRef<number | null>(null);
  const lastQualityCheckAtRef = useRef(0);
  const cameraSessionRef = useRef(0);
  const scanningFrameRef = useRef(false);
  const visionAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const cameraOpen = cameraStatus !== "idle";

  const stopCamera = useCallback(() => {
    cameraSessionRef.current += 1;
    if (lockTimerRef.current !== null) {
      window.clearTimeout(lockTimerRef.current);
      lockTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    scanningFrameRef.current = false;
    setTorchSupported(false);
    setTorchOn(false);
    setZoomRange(null);
    setZoomLevel(1);
    setFrameQuality(null);
    setCameraStatus("idle");
  }, []);

  const triggerHapticSuccess = () => {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(45);
      }
    } catch {
      // Haptics unavailable on this device
    }
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
      setTorchOn(false);
    }
  };

  const cycleCameraZoom = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || !zoomRange) return;
    const steps = [1, 1.5, 2].filter((z) => z >= zoomRange.min && z <= zoomRange.max);
    const available = steps.length > 0 ? steps : [zoomRange.min, Math.min(2, zoomRange.max)];
    const currentIdx = available.findIndex((z) => Math.abs(z - zoomLevel) < 0.15);
    const nextZoom = available[(currentIdx + 1) % available.length] || 1;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: nextZoom } as MediaTrackConstraintSet],
      });
      setZoomLevel(nextZoom);
    } catch {
      // Ignore unsupported dynamic zoom
    }
  };

  useEffect(() => {
    if (open) {
      void warmupBarcodeScanner();
      setScanError(null);
      setCameraError(null);
      setStockFeedback(null);
    } else {
      if (visionAbortRef.current) {
        visionAbortRef.current.abort();
        visionAbortRef.current = null;
      }
      stopCamera();
      setDecoded(null);
      setDecodeEngine(null);
      setManualInput("");
      setScanError(null);
      setCameraError(null);
      setStockFeedback(null);
      setCapturedPreviewUrl(null);
    }
  }, [open, stopCamera]);

  useEffect(() => {
    return () => {
      if (visionAbortRef.current) {
        visionAbortRef.current.abort();
        visionAbortRef.current = null;
      }
      stopCamera();
    };
  }, [stopCamera]);

  const handleDecodedPayload = useCallback(
    (
      rawValue: string,
      format: string | null,
      sourceLabel: string,
      fromLiveCamera = false
    ) => {
      const parsed = parseInventoryBarcode(rawValue, format);
      setDecoded(parsed);
      setDecodeEngine(sourceLabel);
      setScanError(null);
      setStockFeedback(null);

      if (fromLiveCamera) {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        scanningFrameRef.current = false;
        triggerHapticSuccess();
        setCameraStatus("locked");

        if (lockTimerRef.current !== null) {
          window.clearTimeout(lockTimerRef.current);
        }
        lockTimerRef.current = window.setTimeout(() => {
          lockTimerRef.current = null;
          stopCamera();
        }, 420);
      } else {
        stopCamera();
      }
    },
    [stopCamera]
  );

  const formatSourceLabel = (engine: string) => {
    switch (engine) {
      case "gemini_vision_ai":
        return "Gemini Vision AI · تعرف شامل من الصورة";
      case "barcode_plus_vision_ai":
        return "Barcode + Gemini Vision AI";
      case "wasm_zxing_cpp":
        return "2D/QR Optical Engine";
      case "native_detector":
        return "Browser Barcode Engine";
      case "zxing_js":
        return "ZXing Decoder";
      default:
        return "USB / Manual Input";
    }
  };

  /**
   * Runs real Gemini Vision AI analysis on a captured image/frame and merges any exact
   * GS1/DataMatrix barcode fields (LOT, EXP, GTIN) without ever fabricating a fake reagent name.
   */
  const runUniversalVisionPipeline = useCallback(
    async (
      base64: string,
      mimeType: string,
      barcodeHit: { rawValue: string; format: string | null; engine: string } | null,
      fromLiveCamera: boolean
    ) => {
      if (visionAbortRef.current) {
        visionAbortRef.current.abort();
      }
      const controller = new AbortController();
      visionAbortRef.current = controller;

      const parsedBarcode =
        barcodeHit && barcodeHit.rawValue
          ? parseInventoryBarcode(barcodeHit.rawValue, barcodeHit.format, {
              skipGenericFallback: true,
            })
          : null;

      // Fast-path: if a structured QR / known catalog barcode ALREADY provides both real name AND supplier, use immediately
      if (parsedBarcode && parsedBarcode.name && parsedBarcode.supplier) {
        setDecoded(parsedBarcode);
        setDecodeEngine(barcodeHit?.engine || "wasm_zxing_cpp");
        setScanError(null);
        setStockFeedback(null);
        if (fromLiveCamera) {
          setCameraStatus("locked");
          window.setTimeout(() => stopCamera(), 380);
        } else {
          stopCamera();
        }
        return;
      }

      setDecodingStage("⚡ جاري تحليل ملصق المحلول عبر الذكاء الاصطناعي (Gemini Vision AI)...");
      const visionOutcome = await requestReagentVisionAnalysis({
        base64,
        mimeType,
        detectedBarcode: barcodeHit?.rawValue || "",
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      if (visionOutcome.ok && visionOutcome.payload) {
        const finalPayload = mergeBarcodeAndVisionPayloads(parsedBarcode, visionOutcome.payload);
        if (finalPayload) {
          setDecoded(finalPayload);
          setDecodeEngine(parsedBarcode ? "barcode_plus_vision_ai" : "gemini_vision_ai");
          setScanError(null);
          setStockFeedback(null);
          if (fromLiveCamera) {
            triggerHapticSuccess();
            setCameraStatus("locked");
            window.setTimeout(() => stopCamera(), 360);
          } else {
            triggerHapticSuccess();
            stopCamera();
          }
          return;
        }
      }

      // If Vision couldn't read text but we DID read a real barcode, return the real barcode fields honestly (never fake Abbott!)
      if (parsedBarcode && (parsedBarcode.barcode || parsedBarcode.lotNumber || parsedBarcode.expiryDate)) {
        setDecoded(parsedBarcode);
        setDecodeEngine(barcodeHit?.engine || "wasm_zxing_cpp");
        setScanError(
          "تمت قراءة الباركود بنجاح، لكن لم يتضح اسم المحلول أو الشركة في الصورة. يمكنك إكمال الاسم أو تصوير الواجهة الأمامية للعبوة."
        );
        if (fromLiveCamera) {
          stopCamera();
        }
        return;
      }

      setScanError(
        visionOutcome.errorMessage ||
          "لم يتضح اسم المحلول أو بيانات الملصق في الصورة. قرّب الكاميرا من واجهة العبوة في إضاءة واضحة ثم أعد التصوير."
      );
    },
    [stopCamera]
  );

  const captureLiveFrameWithAI = useCallback(async () => {
    if (decodingImage) return;
    const videoEl = videoRef.current;
    if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) {
      setScanError("الكاميرا ليست جاهزة بعد. انتظر لحظة حتى تظهر الصورة ثم اضغط للتعرف على المحلول.");
      return;
    }

    setDecodingImage(true);
    setScanError(null);
    setCameraError(null);
    setDecodingStage("📸 جاري التقاط 3 إطارات سريعة واختيار أوضح لقطة للملصق...");

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    try {
      const captured =
        (await captureBestVideoBurstFrame(videoEl, 3, 80, 1440, 0.9)) ||
        captureVideoFrameForVision(videoEl, 1440, 0.9);
      if (!captured) {
        setScanError("تعذر التقاط إطار واضح من الكاميرا. أعد المحاولة.");
        return;
      }
      setCapturedPreviewUrl(`data:${captured.mimeType};base64,${captured.base64}`);
      setDecodingStage("⚡ تم تحسين التباين واختيار أوضح لقطة — جاري قراءة بيانات المحلول...");

      const hit = await detectBarcodeFromCanvas(captured.canvas, false).catch(() => null);
      await runUniversalVisionPipeline(
        captured.base64,
        captured.mimeType,
        hit && hit.rawValue
          ? { rawValue: hit.rawValue, format: hit.format, engine: hit.engine }
          : null,
        true
      );
    } finally {
      setDecodingImage(false);
    }
  }, [decodingImage, runUniversalVisionPipeline]);

  const scanVideoLoop = useCallback(
    (sessionId: number) => {
      const tick = async () => {
        if (cameraSessionRef.current !== sessionId || !streamRef.current || !videoRef.current) {
          return;
        }
        const video = videoRef.current;

        if (
          video.readyState >= 2 &&
          video.videoWidth > 0 &&
          video.videoHeight > 0 &&
          !scanningFrameRef.current
        ) {
          scanningFrameRef.current = true;
          try {
            let canvas = canvasRef.current;
            if (!canvas) {
              canvas = document.createElement("canvas");
              canvasRef.current = canvas;
            }
            const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
            canvas.width = Math.max(160, Math.round(video.videoWidth * scale));
            canvas.height = Math.max(160, Math.round(video.videoHeight * scale));
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const nowMs = Date.now();
              if (nowMs - lastQualityCheckAtRef.current >= 480) {
                lastQualityCheckAtRef.current = nowMs;
                setFrameQuality(assessCanvasFrameQuality(canvas));
              }
              const hit = await detectBarcodeFromCanvas(canvas, false);
              if (cameraSessionRef.current !== sessionId) return;
              if (hit && hit.rawValue) {
                const quickParsed = parseInventoryBarcode(hit.rawValue, hit.format, {
                  skipGenericFallback: true,
                });
                if (quickParsed.name && quickParsed.supplier) {
                  handleDecodedPayload(hit.rawValue, hit.format, hit.engine, true);
                  return;
                }
                // Unknown GS1/linear barcode on a reagent box: immediately pair it with full-frame enhanced Gemini Vision!
                const captured = captureVideoFrameForVision(video, 1440, 0.9);
                if (captured) {
                  if (rafRef.current !== null) {
                    cancelAnimationFrame(rafRef.current);
                    rafRef.current = null;
                  }
                  setDecodingImage(true);
                  setCapturedPreviewUrl(`data:${captured.mimeType};base64,${captured.base64}`);
                  void runUniversalVisionPipeline(
                    captured.base64,
                    captured.mimeType,
                    { rawValue: hit.rawValue, format: hit.format, engine: hit.engine },
                    true
                  ).finally(() => setDecodingImage(false));
                  return;
                }
              }
            }
          } catch {
            // Continue scanning next frame
          } finally {
            scanningFrameRef.current = false;
          }
        }

        if (cameraSessionRef.current === sessionId && streamRef.current) {
          rafRef.current = requestAnimationFrame(() => {
            void tick();
          });
        }
      };

      rafRef.current = requestAnimationFrame(() => {
        void tick();
      });
    },
    [handleDecodedPayload, runUniversalVisionPipeline]
  );

  const startCamera = async () => {
    setCameraError(null);
    setScanError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        "الكاميرا المباشرة غير مدعومة في هذا المتصفح. استخدم زر «تصوير أي محلول» أو «رفع صورة» بالأسفل."
      );
      return;
    }

    const sessionId = ++cameraSessionRef.current;
    setCameraStatus("initializing");

    try {
      await warmupBarcodeScanner();
      if (cameraSessionRef.current !== sessionId) return;

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      }

      if (cameraSessionRef.current !== sessionId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      // Inspect hardware camera capabilities (continuous autofocus, torch flashlight, optical/digital zoom)
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack && typeof videoTrack.getCapabilities === "function") {
        try {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
            zoom?: { min?: number; max?: number };
            focusMode?: string[];
          };
          if (caps.torch) setTorchSupported(true);
          if (caps.zoom && typeof caps.zoom.max === "number" && caps.zoom.max > 1.1) {
            setZoomRange({ min: Number(caps.zoom.min || 1), max: caps.zoom.max });
            setZoomLevel(1);
          }
          if (Array.isArray(caps.focusMode) && caps.focusMode.includes("continuous")) {
            void videoTrack
              .applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] })
              .catch(() => {});
          }
        } catch {
          // Ignore unsupported camera capabilities
        }
      }

      streamRef.current = stream;

      requestAnimationFrame(() => {
        if (cameraSessionRef.current !== sessionId || !videoRef.current || !streamRef.current) {
          return;
        }
        const videoEl = videoRef.current;
        videoEl.srcObject = streamRef.current;
        void videoEl
          .play()
          .then(() => {
            if (cameraSessionRef.current !== sessionId) return;
            setCameraStatus("scanning");
            scanVideoLoop(sessionId);
          })
          .catch((playErr: unknown) => {
            if (cameraSessionRef.current !== sessionId) return;
            const msg = playErr instanceof Error ? playErr.message : "Unable to start video stream";
            setCameraError(
              `تعذر تشغيل بث الكاميرا (${msg}). يمكنك استخدام زر تصوير المحلول أو رفع صورة مباشرة.`
            );
            stopCamera();
          });
      });
    } catch (err) {
      if (cameraSessionRef.current !== sessionId) return;
      const msg = err instanceof Error ? err.message : "Unable to access camera";
      setCameraError(
        `الكاميرا غير متاحة (${msg}). يمكنك استخدام زر تصوير المحلول أو رفع صورة مباشرة.`
      );
      stopCamera();
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setDecodingImage(true);
    setScanError(null);
    setCameraError(null);
    setDecodingStage("⚡ جاري تجهيز الصورة وقراءة اسم المحلول والشركة والتشغيلة عبر Gemini Vision AI...");

    try {
      // 1. Compress & contrast-enhance at 1440px so small LOT/EXP/REF text is sharp for Gemini Vision
      const compressed = await compressImageFileForVision(file, 1440, 0.9);
      setCapturedPreviewUrl(`data:${compressed.mimeType};base64,${compressed.base64}`);

      // 2. Ultra-fast WASM/native barcode check (<25ms, zero main-thread JS fallback freeze)
      const quickHit = await Promise.race([
        detectBarcodeFromCanvas(compressed.canvas, false).catch(() => null),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 250)),
      ]);

      await runUniversalVisionPipeline(
        compressed.base64,
        compressed.mimeType,
        quickHit && quickHit.rawValue
          ? { rawValue: quickHit.rawValue, format: quickHit.format, engine: quickHit.engine }
          : null,
        false
      );
    } catch (err) {
      setScanError(
        err instanceof Error
          ? `تعذر قراءة الصورة: ${err.message}`
          : "تعذر تحليل الصورة. تأكد أن الملف صورة صالحة وحاول مرة أخرى."
      );
    } finally {
      setDecodingImage(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualInput.trim();
    if (!trimmed) return;
    handleDecodedPayload(trimmed, null, "manual_usb_input", false);
  };

  if (!open) return null;

  const matchedReagent = decoded ? findMatchingReagent(reagents, decoded) : null;

  return (
    <div
      className="barcode-scanner-modal fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="barcode-scanner-modal-title"
    >
      <div className="mobile-sheet-enter bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl max-w-2xl w-full h-[96dvh] sm:h-auto sm:max-h-[92dvh] overflow-y-auto p-4 sm:p-6 pb-safe shadow-2xl border-t sm:border border-slate-200 dark:border-slate-700 space-y-4 sm:space-y-5">
        <div className="sm:hidden flex justify-center -mt-1 pb-1">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
        </div>
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 sm:pb-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-sky-400">
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Universal AI Vision + 2D/1D Barcode Scanner</span>
            </div>
            <h2 id="barcode-scanner-modal-title" className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 leading-snug">
              التعرف الذكي الفوري على أي محلول مخبري (بالكاميرا أو الصورة)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              صوّر أي عبوة محلول أو كاشف أو كونترول من أي شركة عالمية وسيتم استخراج الاسم، الشركة المصنعة، رقم التشغيلة LOT، الصلاحية، رقم الكتالوج REF، حرارة التخزين، والحجم فوراً.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close barcode scanner"
            className="w-11 h-11 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Supported Capabilities Strip */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            قراءة أي محلول من الصورة (جميع الشركات)
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200">
            <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
            QR Code
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200">
            <ScanLine className="w-3.5 h-3.5" aria-hidden="true" />
            GS1 DataMatrix 2D
          </span>
        </div>

        {/* Camera & Photo Capture Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => cameraPhotoInputRef.current?.click()}
            disabled={decodingImage}
            data-testid="scanner-direct-camera-photo-btn"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-blue-600 text-white font-bold text-sm hover:bg-blue-700 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer shadow-sm"
          >
            {decodingImage ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Camera className="w-4 h-4" aria-hidden="true" />
            )}
            <span>صوّر أي محلول (AI)</span>
          </button>

          <button
            type="button"
            onClick={cameraOpen ? stopCamera : () => void startCamera()}
            className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 py-2.5 rounded-xl font-semibold text-sm active:scale-[0.99] transition cursor-pointer ${
              cameraOpen
                ? "bg-rose-600 text-white hover:bg-rose-700"
                : "bg-slate-900 dark:bg-slate-700 text-white hover:bg-slate-800 dark:hover:bg-slate-600"
            }`}
          >
            {cameraStatus === "initializing" ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>إلغاء الكاميرا</span>
              </>
            ) : cameraOpen ? (
              <>
                <CameraOff className="w-4 h-4" aria-hidden="true" />
                <span>إيقاف الكاميرا الحية</span>
              </>
            ) : (
              <>
                <ScanLine className="w-4 h-4" aria-hidden="true" />
                <span>كاميرا مباشرة</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={decodingImage}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold text-sm hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
          >
            {decodingImage ? (
              <Loader2 className="w-4 h-4 text-blue-600 animate-spin" aria-hidden="true" />
            ) : (
              <ImageUp className="w-4 h-4 text-blue-600" aria-hidden="true" />
            )}
            <span>{decodingImage ? "جاري التحليل..." : "رفع صورة محلول"}</span>
          </button>

          <input
            ref={cameraPhotoInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleImageUpload}
            aria-label="Take reagent photo with camera"
            data-testid="scanner-camera-photo-input"
            className="hidden"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            aria-label="Upload reagent or barcode image"
            data-testid="scanner-image-upload"
            className="hidden"
          />
        </div>

        {/* Image Decoding Progress Indicator */}
        {decodingImage && (
          <div
            role="status"
            aria-live="polite"
            data-testid="scanner-image-loading"
            className="flex items-center gap-3 px-4 py-3 rounded-xl bg-slate-900 text-slate-100 border border-slate-800 text-xs"
          >
            <Loader2 className="w-4 h-4 text-sky-400 animate-spin shrink-0" aria-hidden="true" />
            <div className="space-y-0.5 flex-1">
              <div className="font-semibold text-white">{decodingStage}</div>
              <div className="font-mono text-[11px] text-slate-300">
                Reading product name, manufacturer, LOT, EXP, REF, storage &amp; barcode...
              </div>
            </div>
            {capturedPreviewUrl && (
              <img
                src={capturedPreviewUrl}
                alt="Reagent preview"
                className="w-12 h-12 rounded-lg object-cover border border-slate-700 shrink-0"
              />
            )}
          </div>
        )}

        {/* Live Camera Viewfinder with One-Tap AI Capture */}
        {cameraOpen && (
          <div
            data-testid="scanner-camera-viewfinder"
            data-camera-status={cameraStatus}
            className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 aspect-[4/3] sm:aspect-video flex items-center justify-center select-none"
          >
            <video
              ref={videoRef}
              playsInline
              muted
              onClick={() => {
                if (cameraStatus === "scanning" && !decodingImage) {
                  void captureLiveFrameWithAI();
                }
              }}
              className={`w-full h-full object-cover transition-opacity duration-200 cursor-pointer ${
                cameraStatus === "initializing" ? "opacity-0" : "opacity-100"
              }`}
            />

            {/* Optical Reticle & Scrim Overlay */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4">
              {/* Compact Floating Top-Center Status Toast */}
              <div className="absolute top-3 inset-x-3 flex justify-center z-20">
                <div
                  key={cameraStatus}
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                  data-testid="scanner-status-toast"
                  data-status={cameraStatus}
                  className={`scanner-status-toast inline-flex items-center gap-2 px-3 py-1 rounded-lg backdrop-blur-md border text-[11px] font-mono font-semibold tracking-wide shadow-md transition-colors duration-150 ${
                    cameraStatus === "locked"
                      ? "bg-emerald-950/90 border-emerald-400/80 text-emerald-100"
                      : cameraStatus === "initializing"
                      ? "bg-slate-950/90 border-slate-700 text-slate-100"
                      : "bg-slate-950/85 border-sky-400/50 text-sky-100"
                  }`}
                >
                  {cameraStatus === "initializing" ? (
                    <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin shrink-0" aria-hidden="true" />
                  ) : cameraStatus === "locked" ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <span
                      className="w-2 h-2 rounded-full bg-sky-400 animate-pulse shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {cameraStatus === "initializing"
                      ? "Initializing..."
                      : cameraStatus === "locked"
                      ? "Locked"
                      : "Live AI + Barcode Ready"}
                  </span>
                </div>
              </div>

              {/* Central Wide Targeting Aperture (shows full box label + corner logos) */}
              <div
                data-testid="scanner-reticle-frame"
                className={`relative w-56 h-40 sm:w-80 sm:h-48 rounded-2xl transition-colors duration-150 shadow-[0_0_0_9999px_rgba(2,6,23,0.42)] ${
                  cameraStatus === "locked"
                    ? "border border-emerald-400/80"
                    : cameraStatus === "scanning"
                    ? "border border-sky-400/35 scanner-reticle-pulse"
                    : "border border-slate-700/70"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute -top-0.5 -left-0.5 w-7 h-7 border-t-[3px] border-l-[3px] rounded-tl-xl transition-colors duration-150 ${
                    cameraStatus === "locked"
                      ? "border-emerald-400"
                      : cameraStatus === "initializing"
                      ? "border-slate-500"
                      : "border-sky-400"
                  }`}
                />
                <span
                  aria-hidden="true"
                  className={`absolute -top-0.5 -right-0.5 w-7 h-7 border-t-[3px] border-r-[3px] rounded-tr-xl transition-colors duration-150 ${
                    cameraStatus === "locked"
                      ? "border-emerald-400"
                      : cameraStatus === "initializing"
                      ? "border-slate-500"
                      : "border-sky-400"
                  }`}
                />
                <span
                  aria-hidden="true"
                  className={`absolute -bottom-0.5 -left-0.5 w-7 h-7 border-b-[3px] border-l-[3px] rounded-bl-xl transition-colors duration-150 ${
                    cameraStatus === "locked"
                      ? "border-emerald-400"
                      : cameraStatus === "initializing"
                      ? "border-slate-500"
                      : "border-sky-400"
                  }`}
                />
                <span
                  aria-hidden="true"
                  className={`absolute -bottom-0.5 -right-0.5 w-7 h-7 border-b-[3px] border-r-[3px] rounded-br-xl transition-colors duration-150 ${
                    cameraStatus === "locked"
                      ? "border-emerald-400"
                      : cameraStatus === "initializing"
                      ? "border-slate-500"
                      : "border-sky-400"
                  }`}
                />

                {cameraStatus === "scanning" && (
                  <div
                    data-testid="scanner-laser-sweep"
                    aria-hidden="true"
                    className="absolute inset-x-3 top-3 bottom-3 overflow-hidden"
                  >
                    <div className="scanner-sweep-beam h-full w-full">
                      <div className="h-0.5 w-full rounded-full bg-sky-400 shadow-[0_0_12px_2px_rgba(56,189,248,0.85)]" />
                    </div>
                  </div>
                )}

                {cameraStatus === "initializing" && (
                  <div
                    data-testid="scanner-initializing-loader"
                    className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center"
                  >
                    <Loader2 className="w-7 h-7 text-sky-400 animate-spin" aria-hidden="true" />
                    <div className="text-xs font-semibold text-white">جاري تشغيل الكاميرا...</div>
                  </div>
                )}

                {cameraStatus === "locked" && (
                  <div
                    data-testid="scanner-lock-flash"
                    className="absolute inset-0 rounded-2xl overflow-hidden flex items-center justify-center"
                  >
                    <div className="scanner-lock-flash absolute inset-0 bg-emerald-400" />
                    <div className="relative z-10 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-950/90 border border-emerald-400 text-emerald-100 text-xs font-semibold shadow-lg">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                      <span>تم التقاط بيانات المحلول ✓</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Live Camera Hardware Controls (Torch + Zoom) + Quality Hint */}
              {cameraStatus === "scanning" && (
                <div className="pointer-events-auto absolute top-12 inset-x-3 flex items-center justify-between gap-2 z-20">
                  {frameQuality ? (
                    <div
                      data-testid="scanner-quality-hint"
                      className={`px-2.5 py-1 rounded-lg backdrop-blur-md border text-[11px] font-bold shadow-sm truncate max-w-[70%] ${
                        frameQuality.status === "sharp"
                          ? "bg-emerald-950/80 border-emerald-400/50 text-emerald-100"
                          : frameQuality.status === "dark"
                            ? "bg-amber-950/85 border-amber-400/60 text-amber-100"
                            : "bg-slate-950/80 border-sky-400/40 text-sky-100"
                      }`}
                    >
                      {frameQuality.arabicHint}
                    </div>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {zoomRange && (
                      <button
                        type="button"
                        onClick={() => void cycleCameraZoom()}
                        aria-label="تكبير الكاميرا"
                        title="تكبير الكاميرا لتوضيح النص الصغير"
                        className="h-9 px-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-white/20 text-white text-xs font-mono font-bold flex items-center gap-1 backdrop-blur-md cursor-pointer"
                      >
                        <ZoomIn className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                        <span>{zoomLevel.toFixed(zoomLevel % 1 === 0 ? 0 : 1)}x</span>
                      </button>
                    )}
                    {torchSupported && (
                      <button
                        type="button"
                        onClick={() => void toggleTorch()}
                        aria-label={torchOn ? "إطفاء الفلاش" : "تشغيل الفلاش"}
                        title={torchOn ? "إطفاء الفلاش" : "تشغيل الفلاش"}
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center backdrop-blur-md cursor-pointer transition-colors ${
                          torchOn
                            ? "bg-amber-400 border-amber-200 text-slate-950 shadow-md"
                            : "bg-slate-950/80 hover:bg-slate-900 border-white/20 text-white"
                        }`}
                      >
                        {torchOn ? (
                          <Flashlight className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <FlashlightOff className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Interactive One-Tap AI Capture Button Inside Viewfinder */}
              {cameraStatus === "scanning" && (
                <div className="pointer-events-auto absolute bottom-3 left-3 right-3 flex justify-center z-20">
                  <button
                    type="button"
                    disabled={decodingImage}
                    onClick={() => void captureLiveFrameWithAI()}
                    data-testid="scanner-live-ai-capture-btn"
                    className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs sm:text-sm font-bold shadow-lg border border-blue-400/50 transition cursor-pointer disabled:opacity-60"
                  >
                    {decodingImage ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>
                      {decodingImage
                        ? "جاري التعرف على المحلول..."
                        : "التقط وتعرّف على المحلول بالـ AI الآن"}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {cameraError && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
            {cameraError}
          </div>
        )}

        {scanError && (
          <div
            data-testid="scanner-error-banner"
            className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium"
          >
            {scanError}
          </div>
        )}

        {/* USB Handheld Scanner / Manual Payload Input */}
        <form onSubmit={handleManualSubmit} className="space-y-2">
          <label
            htmlFor="manualBarcodePayloadInput"
            className="block text-xs font-semibold text-slate-700"
          >
            قارئ USB اليدوي أو لصق رمز باركود / GS1 / QR
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="manualBarcodePayloadInput"
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="Paste QR JSON, GS1 URL, or (01)GTIN(17)YYMMDD(10)LOT"
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-600 text-xs font-mono text-slate-900 placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={!manualInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Decode Payload</span>
            </button>
          </div>
        </form>

        {/* Decoded Result Card */}
        {decoded && (
          <div
            data-testid="decoded-barcode-result"
            className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {capturedPreviewUrl ? (
                  <img
                    src={capturedPreviewUrl}
                    alt="Captured reagent"
                    className="w-11 h-11 rounded-xl object-cover border border-emerald-300 shrink-0"
                  />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
                )}
                <div>
                  <div className="text-xs font-bold text-emerald-950">
                    تم استخراج بيانات المحلول بنجاح
                  </div>
                  <div className="text-[11px] text-emerald-700 font-mono">
                    Format: <strong data-testid="decoded-format-label">{decoded.formatLabel}</strong>
                    {decodeEngine ? ` · ${formatSourceLabel(decodeEngine)}` : ""}
                    {decoded.visionLatencyMs
                      ? ` · ${
                          decoded.visionLatencyMs < 1000
                            ? `${decoded.visionLatencyMs}ms`
                            : `${(decoded.visionLatencyMs / 1000).toFixed(1)}s`
                        }`
                      : ""}
                  </div>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] font-mono font-bold text-emerald-800 uppercase">
                {decoded.isAiVision ? "AI VISION" : decoded.symbology.replace("_", " ")}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              {decoded.name && (
                <div className="p-2.5 rounded-xl bg-white border border-slate-200 col-span-2 sm:col-span-3">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    اسم المحلول (Reagent Name)
                  </div>
                  <div data-testid="decoded-reagent-name" className="font-bold text-slate-900 mt-0.5 text-sm">
                    {decoded.name}
                  </div>
                </div>
              )}
              {decoded.supplier && (
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    الشركة المصنعة (Manufacturer)
                  </div>
                  <div data-testid="decoded-reagent-supplier" className="font-semibold text-slate-900 mt-0.5">
                    {decoded.supplier}
                  </div>
                </div>
              )}
              <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  التشغيلة (Lot Number)
                </div>
                <div className="font-mono font-bold text-slate-900 mt-0.5">
                  {decoded.lotNumber || "—"}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  الصلاحية (Expiry Date)
                </div>
                <div className="font-mono font-bold text-slate-900 mt-0.5">
                  {decoded.expiryDate || "—"}
                </div>
              </div>
              {decoded.refNumber && (
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    رقم الكتالوج (REF / CAT)
                  </div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">{decoded.refNumber}</div>
                </div>
              )}
              <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  الباركود (GTIN / Barcode)
                </div>
                <div className="font-mono font-bold text-slate-900 mt-0.5 break-all">
                  {decoded.gtin || decoded.barcode || "—"}
                </div>
              </div>
              {decoded.category && (
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    القسم (Category)
                  </div>
                  <div className="font-semibold text-slate-900 mt-0.5">{decoded.category}</div>
                </div>
              )}
              {decoded.storageTemp && (
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    التخزين (Storage Temp)
                  </div>
                  <div className="font-semibold text-slate-900 mt-0.5">{decoded.storageTemp}</div>
                </div>
              )}
              {decoded.analyzerPlatform && (
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    الجهاز المتوافق (Analyzer)
                  </div>
                  <div className="font-semibold text-slate-900 mt-0.5">{decoded.analyzerPlatform}</div>
                </div>
              )}
              {decoded.reagentType && (
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    نوع المحلول (Type)
                  </div>
                  <div className="font-semibold text-slate-900 mt-0.5">{decoded.reagentType}</div>
                </div>
              )}
              {decoded.volumeSpec && (
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    الحجم / العبوة (Volume)
                  </div>
                  <div className="font-semibold text-slate-900 mt-0.5">{decoded.volumeSpec}</div>
                </div>
              )}
              {decoded.testsPerKit ? (
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    عدد الاختبارات (Tests/Kit)
                  </div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">{decoded.testsPerKit}</div>
                </div>
              ) : null}
              {decoded.notes && (
                <div className="p-2.5 rounded-xl bg-white border border-slate-200 col-span-2 sm:col-span-3">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    تفاصيل إضافية من الملصق (Label Notes)
                  </div>
                  <div className="font-medium text-slate-800 mt-0.5">{decoded.notes}</div>
                </div>
              )}
            </div>

            {matchedReagent ? (
              <div className="p-3.5 rounded-xl bg-white border border-blue-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold text-blue-700 uppercase">
                      Matched Existing Inventory Lot
                    </div>
                    <div className="text-sm font-bold text-slate-900">{matchedReagent.name}</div>
                    <div className="text-xs font-mono text-slate-500">
                      Lot: {matchedReagent.lotNumber} · {matchedReagent.supplier}
                    </div>
                  </div>
                </div>

                {stockFeedback && (
                  <div className="text-xs font-semibold text-emerald-700">{stockFeedback}</div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onQuickAdjustStock(matchedReagent.id, 1);
                      setStockFeedback(`Added +1 unit to ${matchedReagent.name}.`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>+1 Restock</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onQuickAdjustStock(matchedReagent.id, -1);
                      setStockFeedback(`Consumed -1 unit from ${matchedReagent.name}.`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>-1 Consume</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onFilterByScan(matchedReagent.lotNumber || matchedReagent.name);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Filter in Table</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyToNewReagent(decoded)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-800 text-xs font-semibold hover:bg-blue-100 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Register as New Lot</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onApplyToNewReagent(decoded)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition-colors shadow-sm cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>تعبئة نموذج إضافة المحلول</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onFilterByScan(decoded.lotNumber || decoded.name || decoded.barcode);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>بحث في المخزون</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
