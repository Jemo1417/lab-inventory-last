import { createHash } from "node:crypto";
import { GoogleGenAI, ThinkingLevel, Type, type Content, type Schema } from "@google/genai";
import { evaluateLocalClinicalRule } from "./clinicalRules.ts";
import { cleanLotNumber, normalizeIsoDate, parseGs1Barcode } from "./gs1Barcode.ts";

let cachedGeminiClient: { apiKey: string; client: GoogleGenAI } | null = null;
function getSharedGeminiClient(apiKey: string): GoogleGenAI {
  if (cachedGeminiClient && cachedGeminiClient.apiKey === apiKey) {
    return cachedGeminiClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  cachedGeminiClient = { apiKey, client };
  return client;
}

const VISION_CACHE_TTL_MS = 5 * 60 * 1000;
const VISION_CACHE_MAX_ENTRIES = 80;
const visionResultCache = new Map<string, { expiresAt: number; result: AiAnalyzeResult }>();
const inFlightVisionRequests = new Map<string, Promise<AiAnalyzeResult>>();

export const VISION_HEDGE_DELAY_MS = 2200;

export interface VisionCandidateSpec {
  model: FreeTierChatModel;
  thinkingLevel: ThinkingLevel;
  timeoutMs: number;
}

/**
 * Runs primary fast vision model alone first (avoiding 2x quota/rate-limit contention),
 * and only launches the fallback candidate if primary fails or stalls beyond hedgeDelayMs.
 */
export async function runHedgedVisionGeneration<T>(
  candidates: VisionCandidateSpec[],
  invoke: (candidate: VisionCandidateSpec) => Promise<T>,
  hedgeDelayMs: number = VISION_HEDGE_DELAY_MS
): Promise<T> {
  if (candidates.length === 0) {
    throw new Error("NO_VISION_CANDIDATES");
  }
  if (candidates.length === 1) {
    return invoke(candidates[0]);
  }

  const [primary, fallback] = candidates;
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let fallbackStarted = false;
    let primaryErr: unknown = null;
    let primaryFailed = false;
    let fallbackFailed = false;
    let hedgeTimer: ReturnType<typeof setTimeout> | null = null;

    const finishResolve = (val: T) => {
      if (settled) return;
      settled = true;
      if (hedgeTimer) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }
      resolve(val);
    };

    const startFallback = () => {
      if (settled || fallbackStarted) return;
      fallbackStarted = true;
      if (hedgeTimer) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }
      invoke(fallback).then(finishResolve, (err) => {
        fallbackFailed = true;
        if (!settled && primaryFailed) {
          settled = true;
          reject(err || primaryErr);
        }
      });
    };

    if (hedgeDelayMs > 0) {
      hedgeTimer = setTimeout(startFallback, hedgeDelayMs);
    } else {
      startFallback();
    }

    invoke(primary).then(finishResolve, (err) => {
      primaryFailed = true;
      primaryErr = err;
      if (settled) return;
      if (!fallbackStarted) {
        startFallback();
      } else if (fallbackFailed) {
        settled = true;
        reject(primaryErr);
      }
    });
  });
}

function getCachedVisionResult(key: string): AiAnalyzeResult | null {
  const entry = visionResultCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    visionResultCache.delete(key);
    return null;
  }
  return entry.result;
}

function setCachedVisionResult(key: string, result: AiAnalyzeResult): void {
  if (visionResultCache.size >= VISION_CACHE_MAX_ENTRIES) {
    const oldestKey = visionResultCache.keys().next().value;
    if (oldestKey) visionResultCache.delete(oldestKey);
  }
  visionResultCache.set(key, {
    expiresAt: Date.now() + VISION_CACHE_TTL_MS,
    result,
  });
}

export interface AiAnalyzePayload {
  action?: string;
  mode?: string;
  promptText?: string;
  imageBase64?: string;
  mimeType?: string;
  detectedBarcode?: string;
  liveContext?: string | Record<string, unknown>;
}

export interface AiAnalyzeResult {
  reply: string;
  data?: unknown;
  model: string;
  source: "local_rule_engine" | "gemini_free_tier" | "local_fallback";
  latencyMs?: number;
  error?: string;
}

export type ChatRole = "quality" | "inventory" | "devops";
export type FreeTierChatModel = "gemini-4-hydrogen" | "gemini-3.1-flash-lite";

export interface ChatTurnMessage {
  role: "user" | "model";
  text: string;
}

export interface MultiTurnChatPayload {
  message: string;
  history?: ChatTurnMessage[];
  chatRole?: ChatRole;
  modelPreference?: FreeTierChatModel;
  liveContext?: string;
}

export interface MultiTurnChatResult {
  reply: string;
  model: string;
  source: "local_rule_engine" | "gemini_free_tier" | "local_fallback";
  chatRole: ChatRole;
  error?: string;
}

const VALID_REAGENT_CATEGORIES = [
  "كيمياء حيوية",
  "الهرمونات",
  "أمراض دم",
  "POCT",
  "بنك الدم",
  "أخرى",
] as const;

const ROLE_SYSTEM_INSTRUCTIONS: Record<ChatRole, string> = {
  quality:
    "أنت مستشار جودة المختبرات السريرية والاعتماد في نظام TechnoLabs لمستشفى الحياة أبها. قدّم إجابات دقيقة ومختصرة باللغة العربية الطبية وفق معايير CBAHI و CAP و CLIA 2024 TEa، بما يشمل قواعد Westgard، وتقارير CAPA، والتحقق من التشغيلات Lot-to-Lot.",
  inventory:
    "أنت مساعد إدارة مخزون المختبر والكواشف في نظام TechnoLabs لمستشفى الحياة أبها. ركّز على متابعة الكواشف الحرجة (<= 1 كارتردج)، وتواريخ انتهاء الصلاحية، وخطط طلبات الشراء (PO)، وتوزيع الكواشف على أجهزة المختبر باللغة العربية العملية.",
  devops:
    "أنت مهندس نشر وتشغيل Cloudflare و GitHub لمنصة TechnoLabs ودومين technolabs.online. ساعد المستخدم في تشخيص DNS، وتوجيه خوادم الأسماء، وتفعيل Strict SSL، وتشغيل Cloudflare Pages + Functions + D1/KV ضمن حدود الباقة المجانية مع الحفاظ التام على سجلات البريد الإلكتروني (iCloud و Resend).",
};

export function resolveFreeTierModel(requested?: string): FreeTierChatModel {
  if (requested === "gemini-3.1-flash-lite") {
    return "gemini-3.1-flash-lite";
  }
  return "gemini-4-hydrogen";
}

export function getSystemInstructionForRole(chatRole: ChatRole, liveContext?: string): string {
  const base = ROLE_SYSTEM_INSTRUCTIONS[chatRole] || ROLE_SYSTEM_INSTRUCTIONS.quality;
  if (liveContext && liveContext.trim()) {
    return `${base}\n\nسياق النظام الحالي:\n${liveContext.trim()}`;
  }
  return base;
}

export function getSchemaForVisionMode(mode?: string): Schema | undefined {
  if (mode === "reagent_box") {
    return {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description:
            "Exact full product, reagent, solution, control, calibrator, buffer, stain, or assay name printed on the label/bottle/box (combining analyzer platform prefix and test name when both appear). Never guess or substitute a different product; never return generic words like 'Reagent', 'Kit', 'IVD', or a bare REF/LOT code; else \"\".",
        },
        company: {
          type: Type.STRING,
          description:
            "Exact manufacturer or brand name visible on the bottle/box via printed text, brand mark/logo, or analyzer product line. Never return 'IVD', 'CE', 'Unknown', or 'N/A'; else \"\".",
        },
        category: {
          type: Type.STRING,
          description: "One of: كيمياء حيوية, الهرمونات, أمراض دم, POCT, بنك الدم, أخرى.",
        },
        lot: {
          type: Type.STRING,
          description:
            "Exact LOT/Batch code printed next to or below the boxed [LOT] symbol or after GS1 AI (10) in barcode text (e.g. 52418UD00). Never return REF/LIST/SN/GTIN; else \"\".",
        },
        expiry: {
          type: Type.STRING,
          description: "EXP date as YYYY-MM-DD (YYYY-MM -> last day of month), else \"\".",
        },
        barcode: {
          type: Type.STRING,
          description: "Printed GTIN/EAN/barcode digits or GS1 string, or REF/Catalog code if no numeric barcode is visible; else \"\".",
        },
        pack_size: {
          type: Type.INTEGER,
          description: "Integer number of cartridges, vials, bottles, or packs inside the box (>=1), default 1.",
        },
        tests_per_kit: {
          type: Type.INTEGER,
          description:
            "Total integer number of tests per box/kit if printed on label (e.g. '4 x 150 Tests' -> 600, '100 Tests' -> 100), else 0.",
        },
        ref_number: {
          type: Type.STRING,
          description: "Catalog / REF / LIST / Order number printed next to [REF] or CAT/CODE (e.g. 07P5520, 1001190), else \"\".",
        },
        storage_temp: {
          type: Type.STRING,
          description: "Storage temperature condition printed on label (e.g. '2°C - 8°C', '15°C - 25°C', '-20°C'), else \"\".",
        },
        analyzer_platform: {
          type: Type.STRING,
          description: "Compatible analyzer/system printed on the label (e.g. 'Alinity c', 'Mindray BS-480', 'Manual / Universal'), else \"\".",
        },
        reagent_type: {
          type: Type.STRING,
          description: "Short Arabic or English type such as 'كاشف فحص (Assay)', 'محلول معايرة (Calibrator)', 'كونترول جودة (QC Control)', 'محلول غسيل/مخفف (Diluent/Wash)', 'صبغة/وسط (Stain/Media)', or 'شرائط سريعة (POCT)', else \"\".",
        },
        volume_spec: {
          type: Type.STRING,
          description: "Printed volume, concentration, or bottle composition (e.g. '4 x 50 mL', 'R1: 4x40mL + R2: 4x10mL', '500 mL'), else \"\".",
        },
        notes: {
          type: Type.STRING,
          description: "Concise Arabic summary (1 short line) of key visible label instructions such as ready-to-use, protect from light, or clinical purpose; else \"\".",
        },
      },
      required: ["name", "company", "category", "lot", "expiry", "barcode", "pack_size", "tests_per_kit"],
    };
  }
  if (mode === "device_photo") {
    return {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: "Exact analyzer/instrument brand and model visible on the device, or empty string if unclear.",
        },
        serial: {
          type: Type.STRING,
          description: "Exact serial number (SN) if visible on the nameplate, otherwise empty string.",
        },
        dept: {
          type: Type.STRING,
          description: "One of: الكيمياء الحيوية (Core Lab), أمراض الدم (Hematology), الهرمونات والمناعة, بنك الدم (Blood Bank), غازات الدم (POCT).",
        },
        reagents: {
          type: Type.STRING,
          description: "Compatible reagents/assays visible or clearly associated with this exact analyzer model, or empty string.",
        },
      },
      required: ["name", "serial", "dept", "reagents"],
    };
  }
  if (mode === "schedule_photo") {
    return {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: "Staff member name from schedule." },
          emp_id: { type: Type.STRING, description: "Employee ID if printed, else empty string." },
          period: { type: Type.STRING, description: "Shift timing/period printed." },
          bench: { type: Type.STRING, description: "Lab section/bench assignment." },
          days: { type: Type.STRING, description: "Assigned days." },
        },
        required: ["name", "emp_id", "period", "bench", "days"],
      },
    };
  }
  if (mode === "clinical_live_analysis") {
    return {
      type: Type.OBJECT,
      properties: {
        summary: {
          type: Type.STRING,
          description: "Executive Arabic clinical summary grounded directly in the provided live laboratory snapshot and query.",
        },
        severity: {
          type: Type.STRING,
          description: "Must be one of: normal, warning, critical.",
        },
        liveFindings: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "Concrete findings citing actual numbers, reagents, fridges, devices, or KPIs from the live snapshot.",
        },
        risks: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "Top clinical, pre-analytical, Westgard QC, or operational risks identified.",
        },
        immediateActions: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "Actionable step-by-step corrective actions for lab staff.",
        },
        accreditationNote: {
          type: Type.STRING,
          description: "Short CBAHI / CAP / CLIA 2024 compliance documentation reminder.",
        },
      },
      required: ["summary", "severity", "liveFindings", "risks", "immediateActions", "accreditationNote"],
    };
  }
  if (mode === "predictive_procurement_po") {
    return {
      type: Type.OBJECT,
      properties: {
        poNumber: { type: Type.STRING, description: "Generated PO reference like PO-2026-4821." },
        recommendedSupplier: { type: Type.STRING, description: "Primary supplier name based on the live inventory data." },
        priorityLevel: { type: Type.STRING, description: "Must be one of: urgent, normal, preventive." },
        rationale: { type: Type.STRING, description: "Arabic procurement rationale grounded in live stock levels and FEFO expiry." },
        estimatedBudgetSar: { type: Type.NUMBER, description: "Estimated total order budget in SAR." },
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: "Exact reagent name from the live lab inventory." },
              company: { type: Type.STRING, description: "Supplier / manufacturer name." },
              currentQty: { type: Type.NUMBER, description: "Current remaining units in lab/warehouse." },
              suggestedQty: { type: Type.INTEGER, description: "Recommended order quantity in boxes/kits (>= 1)." },
              unit: { type: Type.STRING, description: "Unit label in Arabic such as علبة أو كيت." },
              priority: { type: Type.STRING, description: "Must be one of: urgent, soon, preventive." },
              clinicalReason: { type: Type.STRING, description: "Short Arabic clinical justification based on low stock, FEFO expiry, or burn rate." },
              estimatedUnitCostSar: { type: Type.NUMBER, description: "Estimated unit cost in SAR." },
            },
            required: ["name", "company", "currentQty", "suggestedQty", "unit", "priority", "clinicalReason", "estimatedUnitCostSar"],
          },
        },
      },
      required: ["poNumber", "recommendedSupplier", "priorityLevel", "rationale", "estimatedBudgetSar", "items"],
    };
  }
  return undefined;
}

export function buildSystemPromptForMode(payload: AiAnalyzePayload): string {
  if (payload.mode === "reagent_box") {
    const barcodeHint = payload.detectedBarcode
      ? ` Detected barcode hint: ${payload.detectedBarcode}.`
      : "";
    return (
      "Carefully inspect the ENTIRE laboratory reagent, solution, control, calibrator, buffer, stain, diluent, strip, or test kit image (any manufacturer worldwide) and return JSON only: " +
      "{name,company,category,lot,expiry,barcode,ref_number,storage_temp,analyzer_platform,reagent_type,volume_spec,pack_size,tests_per_kit,notes}. " +
      "CRITICAL FIDELITY RULE: Extract ONLY what is truly visible on THIS photographed label/bottle/box. NEVER substitute a different reagent or manufacturer from memory. " +
      "1) NAME: Read the exact full product/assay/solution name printed prominently on the label (preserve brand/platform prefix if printed, e.g. 'Spinreact Glucose-LQ', 'Alinity c Glucose', 'BioSystems Cholesterol', 'Cobas Creatinine', 'HUMAN Bilirubin Total', 'Gram Crystal Violet'). If platform/series and assay are on stacked lines, combine them cleanly. Never return only 'Reagent', 'Kit', 'IVD', or a REF/LOT code as name. " +
      "2) COMPANY: Read the exact manufacturer name from printed text, corner/header logo, address line, or analyzer family on the label (any brand worldwide). Do not leave company empty if any brand text or logo is visible. " +
      "3) LOT: Read the exact LOT/Batch code next to or below [LOT]/Batch/Charge or after GS1 AI (10) in barcode text. Never confuse LOT with REF/CAT/LIST/Order No. or SN. " +
      "4) REF_NUMBER: Read the catalog/reference/article code next to [REF], CAT, LIST, LN, Art.No., or Code. " +
      "5) EXPIRY: Read the EXP / hourglass symbol or GS1 AI (17) date (NEVER MFG date) formatted as YYYY-MM-DD (YYYY-MM -> last day of month). " +
      "6) BARCODE: Put (01) GTIN, EAN/UPC, or printed barcode number if visible (or REF if no barcode digits). " +
      "7) STORAGE_TEMP: Read exact printed storage temperature range (e.g. '2°C - 8°C', '15°C - 25°C', '-20°C', 'Room Temp'). " +
      "8) ANALYZER_PLATFORM: Read compatible analyzer/instrument name if printed (e.g. 'Alinity c', 'Cobas c311', 'Sysmex XN', 'Mindray BS-400', 'Manual / Universal'). " +
      "9) REAGENT_TYPE: Identify exact type printed (e.g. 'Reagent', 'Calibrator', 'Control', 'Diluent', 'Buffer', 'Wash Solution', 'Stain', 'Rapid Test', 'Strips'). " +
      "10) VOLUME_SPEC: Read exact volume/composition printed (e.g. '4 x 50 mL', 'R1: 2x40 mL + R2: 1x20 mL', '500 mL', '100 Strips'). " +
      "11) PACK_SIZE & TESTS_PER_KIT: Number of cartridges/vials/bottles in pack_size (>=1) and total printed tests in tests_per_kit (e.g. '4 x 150 Tests' -> pack_size: 4, tests_per_kit: 600; else 0). " +
      "12) CATEGORY: Classify accurately into [كيمياء حيوية, الهرمونات, أمراض دم, POCT, بنك الدم, أخرى]. " +
      "13) NOTES: Concise extra label details (method like GOD-POD/Enzymatic, hazard/IVD warning, open stability) in <= 90 chars, or \"\". " +
      "Never fabricate unreadable fields (use \"\" or 0)." +
      barcodeHint
    );
  }
  if (payload.mode === "device_photo") {
    return (
      "اقرأ الصورة لاستخراج بيانات الجهاز المخبري الفعلية فقط بصيغة JSON: {name, serial, dept, reagents}.\n" +
      "لا تخمن أي رقم تسلسلي أو اسم موديل غير ظاهر في الصورة؛ اترك الحقل فارغاً \"\" إن لم يكن مقروءاً."
    );
  }
  if (payload.mode === "schedule_photo") {
    return (
      "اقرأ جدول المناوبات/الشفتات الظاهر في الصورة واستخرج الصفوف الفعلية فقط كمصفوفة JSON: [{name, emp_id, period, bench, days}].\n" +
      "لا تقم باختراع أسماء موظفين غير موجودة في الصورة."
    );
  }
  if (payload.mode === "clinical_live_analysis") {
    const ctxText =
      typeof payload.liveContext === "string"
        ? payload.liveContext
        : payload.liveContext
          ? JSON.stringify(payload.liveContext)
          : "{}";
    return (
      "أنت المستشار السريري ومدقق الجودة المعتمد لمختبر مستشفى الحياة أبها (CBAHI / CAP / CLIA 2024).\n" +
      "قم بتحليل الاستفسار التالي بالاعتماد الحصري على بيانات المختبر الفعلية المرفقة أدناه، وأرجع النتيجة بصيغة JSON منظمة بالعربية الطبية الدقيقة.\n" +
      "قواعد صارمة:\n" +
      "1. استشهد بالأرقام والأسماء الفعلية الموجودة في اللقطة الحية للمختبر ولا تخترع أصنافاً أو أعطالاً غير موجودة.\n" +
      "2. إذا كانت جميع المؤشرات ضمن النطاق الطبيعي اذكر ذلك بوضوح.\n" +
      `الاستفسار / السيناريو المطلوب:\n${(payload.promptText || "تحليل شامل لحالة المختبر الحية والمخزون والجودة").trim()}\n\n` +
      `لقطة بيانات المختبر الحية (Live Lab Snapshot):\n${ctxText}`
    );
  }
  if (payload.mode === "predictive_procurement_po") {
    const ctxText =
      typeof payload.liveContext === "string"
        ? payload.liveContext
        : payload.liveContext
          ? JSON.stringify(payload.liveContext)
          : "{}";
    return (
      "أنت خبير التخطيط التنبؤي وسلاسل إمداد المختبرات الطبية في مستشفى الحياة أبها.\n" +
      "بناءً على بيانات المخزون الفعلية المرفقة أدناه (الأصناف الحرجة <= 1، الأصناف قريبة الانتهاء FEFO، ومعدلات الاستهلاك)، أنشئ مسودة أمر شراء (PO) مهيكلة بصيغة JSON.\n" +
      "قواعد صارمة:\n" +
      "1. أدرج الأصناف الفعلية من بيانات المختبر الحية فقط؛ لا تخترع أصنافاً غير موجودة في البيانات.\n" +
      "2. إذا لم توجد نواقص حرجة، اقترح قائمة وقائية محددة أو أرجع مصفوفة items فارغة مع توضيح سلامة الأرصدة في rationale.\n" +
      `ملاحظات إضافية:\n${(payload.promptText || "توليد أمر شراء تنبؤي بناءً على الرصيد الفعلي وصلاحية FEFO").trim()}\n\n` +
      `بيانات المخزون الحية:\n${ctxText}`
    );
  }
  if (payload.mode === "ai_autopilot") {
    return (
      (payload.promptText || "") +
      '\nيمكنك إرفاق كائن JSON للأمر التنفيذي عند الحاجة مثل: {"command": {"type": "SWITCH_TAB", "tab": "lotVerification"}}.'
    );
  }
  if (payload.promptText && payload.promptText.trim()) {
    return payload.promptText.trim();
  }
  return "أنت المساعد الذكي ومحرك التحكم (AI Autopilot) لنظام TechnoLabs في مختبر مستشفى الحياة أبها. أجب بدقة واحترافية وفق معايير CBAHI و CAP.";
}

const PLACEHOLDER_VALUE_RE =
  /^(?:-|–|—|n\/?a|none|null|undefined|unknown|unspecified|not\s*(?:visible|available|found|readable|applicable)|ivd|ce|rx\s*only|ref|lot|exp|غير\s*معروف|غير\s*واضح|لا\s*يوجد)$/i;

const GENERIC_REAGENT_NAME_RE =
  /^(?:reagent(?:\s*kit|\s*pack|\s*cartridge)?|assay(?:\s*kit)?|test(?:\s*kit)?|diagnostic(?:\s*kit|\s*reagent)?|lab(?:oratory)?\s*reagent|cartridge|vial|box|kit|ivd)$/i;

export function isPlaceholderValue(raw?: string): boolean {
  const s = String(raw || "").trim();
  if (!s) return true;
  return PLACEHOLDER_VALUE_RE.test(s);
}

export function cleanReagentName(rawName?: string, barcode?: string, lot?: string): string {
  let s = String(rawName || "")
    .replace(/\r?\n+/g, " ")
    .replace(/^(?:product\s*name|reagent\s*name|assay\s*name|test\s*name|name|reagent|assay)\s*[:\-–]\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!s || isPlaceholderValue(s) || GENERIC_REAGENT_NAME_RE.test(s)) return "";
  // Reject bare numeric/barcode-only or symbol-only strings
  if (/^[\d\s\-./()]+$/.test(s)) return "";
  if (barcode && s.toUpperCase() === barcode.trim().toUpperCase()) return "";
  if (lot && s.toUpperCase() === lot.trim().toUpperCase()) return "";
  // Reject bare REF/LOT tokens like "REF 07P5520"
  if (/^(?:REF|LIST|LN|LOT|SN|GTIN)\s*[:.#\-]?\s*[A-Z0-9\-]+$/i.test(s)) return "";
  return s;
}

const COMPANY_PATTERNS: Array<[RegExp, string]> = [
  [/\babbott\b|\balinity\b|\barchitect\b|\bi-?stat\b|\bcell-?dyn\b|\baxsym\b/i, "Abbott Diagnostics"],
  [/\bbio[\s-]?rad\b|\blyphochek\b|\bliquichek\b|\bd-10\b|\bbio-?plex\b/i, "Bio-Rad Laboratories"],
  [/\broche\b|\bcobas\b|\belec?sys\b|\baccu-?chek\b|\btina-?quant\b/i, "Roche Diagnostics"],
  [/\bsiemens\b|\batellica\b|\badvia\b|\bdimension\b|\bimmulite\b|\brapidpoint\b|\bstratus\b/i, "Siemens Healthineers"],
  [/\bbeckman\b|\bcoulter\b|\bdxc\b|\bdxi\b|\bunicel\b|\bau(?:480|680|5800)\b/i, "Beckman Coulter"],
  [/\bortho\b|\bquidelortho\b|\bvitros\b/i, "Ortho Clinical Diagnostics"],
  [/\bsysmex\b|\bcellpack\b|\bstromatolyser\b|\bsulfolyser\b|\bxn-?\d/i, "Sysmex"],
  [/\bmindray\b/i, "Mindray"],
  [/\bsnibe\b|\bmaglumi\b/i, "Snibe Diagnostics"],
  [/\bstago\b|\bsta-?r\b/i, "Diagnostica Stago"],
  [/\bwerfen\b|\binstrumentation\s*laboratory\b|\bhemosil\b|\bacl\s*top\b/i, "Werfen / Instrumentation Laboratory"],
  [/\bdiasorin\b|\bliaison\b/i, "DiaSorin"],
  [/\bradiometer\b|\babl\s*(?:80|90|800)\b|\baqt\s*90\b/i, "Radiometer"],
  [/\brandox\b/i, "Randox Laboratories"],
  [/\bhuman\b(?:\s*diagnostics|\s*gesellschaft)?/i, "HUMAN Diagnostics"],
  [/\bnova\s*biomedical\b/i, "Nova Biomedical"],
  [/\bbiomerieux\b|\bbiomérieux\b|\bvidas\b|\bvitek\b/i, "bioMérieux"],
  [/\bhoriba\b|\babx\b/i, "HORIBA Medical"],
  [/\btosoh\b|\baia-?\d/i, "Tosoh Bioscience"],
  [/\bsebia\b/i, "Sebia"],
  [/\bspinreact\b/i, "Spinreact"],
  [/\bdiasys\b/i, "DiaSys Diagnostic Systems"],
  [/\bbiosystems\b/i, "BioSystems"],
  [/\belitech\b|\belitechgroup\b/i, "ELITechGroup"],
  [/\blinear\s*chemicals?\b/i, "Linear Chemicals"],
  [/\bfortress\s*diagnostics\b/i, "Fortress Diagnostics"],
  [/\bcypress\s*diagnostics\b/i, "Cypress Diagnostics"],
  [/\bspectrum\s*diagnostics\b/i, "Spectrum Diagnostics"],
  [/\bthermo\s*(?:fisher|scientific)\b|\bmas\s*controls?\b|\bcedia\b|\bdri\b/i, "Thermo Fisher Scientific"],
  [/\bmerck\b|\bsigma[\s-]?aldrich\b|\bmillipore\b|\bsupelco\b/i, "Merck / Sigma-Aldrich"],
  [/\bbecton\s*dickinson\b|\bbd\s*(?:vacutainer|bactec|phoenix|bbl|difco)\b/i, "BD (Becton Dickinson)"],
  [/\boxoid\b/i, "Oxoid / Thermo Scientific"],
  [/\bsd\s*biosensor\b|\bstandard\s*q\b|\bstandard\s*f\b/i, "SD Biosensor"],
  [/\bquidel\b|\bsofia\b|\bquickvue\b/i, "Quidel"],
  [/\barkray\b/i, "ARKRAY"],
  [/\bfujifilm\b|\bdri-?chem\b/i, "FUJIFILM"],
  [/\bnihon\s*kohden\b|\bcelltac\b/i, "Nihon Kohden"],
  [/\berba\b|\bmannheim\b/i, "Erba Mannheim"],
  [/\bagappe\b/i, "Agappe Diagnostics"],
  [/\bdirui\b/i, "Dirui Industrial"],
  [/\bautobio\b/i, "Autobio Diagnostics"],
  [/\bgetein\b/i, "Getein Biotech"],
  [/\bmaccura\b/i, "Maccura Biotechnology"],
  [/\bbio-?merieux\b/i, "bioMérieux"],
  [/\bimmucor\b/i, "Immucor"],
  [/\bgrifols\b|\bdg\s*gel\b/i, "Grifols"],
  [/\blorne\s*laboratories\b/i, "Lorne Laboratories"],
  [/\bdiamed\b/i, "Bio-Rad DiaMed"],
];

export function normalizeReagentCompany(rawCompany?: string, nameHint?: string, barcodeHint?: string): string {
  const cleanedRaw = String(rawCompany || "")
    .replace(/^(?:manufacturer|company|brand|mfr|made\s*by)\s*[:\-–]\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (cleanedRaw && !isPlaceholderValue(cleanedRaw)) {
    for (const [pattern, canonical] of COMPANY_PATTERNS) {
      if (pattern.test(cleanedRaw)) return canonical;
    }
    // Preserve valid printed manufacturer name even if not in the canonical alias list
    if (cleanedRaw.length >= 2 && /[A-Za-z\u0600-\u06FF]{2,}/.test(cleanedRaw)) {
      return cleanedRaw;
    }
  }

  const nameStr = String(nameHint || "").trim();
  if (nameStr) {
    for (const [pattern, canonical] of COMPANY_PATTERNS) {
      if (pattern.test(nameStr)) return canonical;
    }
  }

  const codeStr = String(barcodeHint || "").trim().replace(/\s+/g, "");
  if (codeStr) {
    // Only infer from barcode when we also have a strong manufacturer GTIN prefix or Abbott Alinity catalog REF
    if (/(?:^|\(01\)|01)(?:0038074|00884999)\d{5,}/i.test(codeStr) || /^0[4789][PSVT]\d{2,4}(?:-\d{2})?$/i.test(codeStr)) {
      return "Abbott Diagnostics";
    }
    if (/(?:^|\(01\)|01)04015630\d{5,}/i.test(codeStr)) {
      return "Roche Diagnostics";
    }
    if (/(?:^|\(01\)|01)(?:00037062|00658483|00729099)\d{5,}/i.test(codeStr)) {
      return "Bio-Rad Laboratories";
    }
    if (/(?:^|\(01\)|01)00630414\d{5,}/i.test(codeStr)) {
      return "Siemens Healthineers";
    }
  }

  return "";
}

export function mapReagentCategory(rawCat?: string): string {
  const c = String(rawCat || "").trim();
  if ((VALID_REAGENT_CATEGORIES as readonly string[]).includes(c)) return c;
  const lower = c.toLowerCase();
  if (lower.includes("chem") || lower.includes("كيمياء") || lower.includes("biochem") || lower.includes("clinical")) return "كيمياء حيوية";
  if (lower.includes("hormon") || lower.includes("immuno") || lower.includes("هرمون") || lower.includes("endo") || lower.includes("مناعة")) return "الهرمونات";
  if (lower.includes("hema") || lower.includes("cbc") || lower.includes("أمراض دم")) {
    return "أمراض دم";
  }
  if (lower.includes("blood bank") || lower.includes("serolog") || lower.includes("coag") || lower.includes("بنك") || lower.includes("سيولة") || lower.includes("تخثر")) {
    return "بنك الدم";
  }
  if (lower.includes("دم")) return "أمراض دم";
  if (lower.includes("poct") || lower.includes("gas") || lower.includes("point of care")) return "POCT";
  return "أخرى";
}

export function inferReagentCategory(rawCat?: string, nameHint?: string): string {
  const mapped = mapReagentCategory(rawCat);
  if (mapped !== "أخرى") return mapped;

  const name = String(nameHint || "").trim();
  if (!name) return "أخرى";

  if (
    /\b(?:hbsag|anti-?hbs|anti-?hbc|hbeag|anti-?hcv|hcv|hiv|syphilis|tp\b|rpr|hav|cmv|rubella|toxo|blood\s*group|anti-?[abd]|coombs|ahg|crossmatch|pt\b|inr|aptt|ptt|d-?dimer|fibrinogen|thrombin|hemosil|coag|sta-?r)\b/i.test(
      name
    )
  ) {
    return "بنك الدم";
  }
  if (
    /\b(?:tsh|ft3|ft4|free\s*t[34]|total\s*t[34]|troponin|hs-?tni|bnp|nt-?probnp|vitamin\s*d|25-?oh|vit\s*d|vitamin\s*b12|b12|folate|ferritin|prolactin|lh|fsh|estradiol|progesterone|testosterone|beta-?hcg|bhcg|hcg|psa|afp|cea|ca\s*125|ca\s*15-?3|ca\s*19-?9|cortisol|insulin|c-?peptide|pth|procalcitonin|pct|amh|dhea|acth|igf|immunoassay|alinity\s*i|elecsys|maglumi|liaison)\b/i.test(
      name
    )
  ) {
    return "الهرمونات";
  }
  if (
    /\b(?:cbc|cellpack|stromatolyser|sulfolyser|lyse|diluent|retic|hemoglobin|esr|wright|giemsa|hematology|cell-?dyn|sysmex)\b/i.test(
      name
    )
  ) {
    return "أمراض دم";
  }
  if (
    /\b(?:poct|blood\s*gas|i-?stat|abl\s*\d|rapidpoint|epoc|accu-?chek|rapid\s*test|lateral\s*flow)\b/i.test(name)
  ) {
    return "POCT";
  }
  if (
    /\b(?:glucose|alt|ast|alp|ggt|ldh|urea|bun|creatinine|uric\s*acid|cholesterol|triglyceride|hdl|ldl|albumin|total\s*protein|bilirubin|calcium|magnesium|phosphorus|iron|uibc|tibc|sodium|potassium|chloride|ict|electrolyte|co2|bicarbonate|crp|hba1c|amylase|lipase|ck|ck-?mb|ammonia|lactate|ethanol|microalbumin|chemistry|biochem|alinity\s*c|lyphochek|liquichek|multigent)\b/i.test(
      name
    )
  ) {
    return "كيمياء حيوية";
  }
  return "أخرى";
}

export interface NormalizedReagentVision {
  name: string;
  company: string;
  category: string;
  lot: string;
  expiry: string;
  barcode: string;
  pack_size: number;
  tests_per_kit: number;
  ref_number?: string;
  storage_temp?: string;
  analyzer_platform?: string;
  reagent_type?: string;
  volume_spec?: string;
  notes?: string;
}

function cleanOptionalTextField(val: unknown): string {
  const s = String(val || "").replace(/\r?\n+/g, " ").replace(/\s+/g, " ").trim();
  if (!s || isPlaceholderValue(s)) return "";
  return s;
}

export function isReagentVisionComplete(
  data: unknown,
  hasBarcodeHint = false
): boolean {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const d = data as Partial<NormalizedReagentVision>;
  const hasName = Boolean(String(d.name || "").trim());
  const hasCompany = Boolean(String(d.company || "").trim());
  const hasLotOrBarcode = Boolean(String(d.lot || "").trim() || hasBarcodeHint);
  return hasName && hasCompany && hasLotOrBarcode;
}

export function mergeReagentVisionPasses(
  primary: NormalizedReagentVision,
  upgraded: NormalizedReagentVision
): NormalizedReagentVision {
  const name =
    upgraded.name && (!primary.name || upgraded.name.length > primary.name.length + 2)
      ? upgraded.name
      : primary.name || upgraded.name;
  const company = upgraded.company || primary.company;
  const category =
    upgraded.category && upgraded.category !== "أخرى"
      ? upgraded.category
      : primary.category && primary.category !== "أخرى"
        ? primary.category
        : inferReagentCategory("", name);
  const barcode = primary.barcode || upgraded.barcode;
  const lot = primary.lot || upgraded.lot;
  const expiry = primary.expiry || upgraded.expiry;
  const pack_size = Math.max(primary.pack_size || 1, upgraded.pack_size || 1);
  const tests_per_kit = upgraded.tests_per_kit > 0 ? upgraded.tests_per_kit : primary.tests_per_kit || 0;

  return {
    name,
    company: normalizeReagentCompany(company, name, barcode),
    category,
    lot,
    expiry,
    barcode,
    pack_size,
    tests_per_kit,
    ref_number: upgraded.ref_number || primary.ref_number || "",
    storage_temp: upgraded.storage_temp || primary.storage_temp || "",
    analyzer_platform: upgraded.analyzer_platform || primary.analyzer_platform || "",
    reagent_type: upgraded.reagent_type || primary.reagent_type || "",
    volume_spec: upgraded.volume_spec || primary.volume_spec || "",
    notes: upgraded.notes || primary.notes || "",
  };
}

export function normalizeExtractedVisionData(
  mode: string | undefined,
  rawData: unknown,
  detectedBarcodeHint?: string
): unknown {
  if (mode === "reagent_box") {
    const obj = (rawData && typeof rawData === "object" && !Array.isArray(rawData)
      ? rawData
      : {}) as Record<string, unknown>;
    const detectedGs1 = parseGs1Barcode(detectedBarcodeHint || "");
    const rawRef = cleanOptionalTextField(obj.ref_number);
    const rawBarcode = String(obj.barcode || detectedBarcodeHint || rawRef || "").trim();
    const gs1FromOcr = parseGs1Barcode(rawBarcode);
    const cleanBarcode =
      (detectedGs1.isGs1 && detectedGs1.barcode) ||
      gs1FromOcr.barcode ||
      rawBarcode;

    const rawLotField = String(obj.lot || "").trim();
    let cleanLot =
      cleanLotNumber(detectedGs1.lot) ||
      cleanLotNumber(gs1FromOcr.lot) ||
      cleanLotNumber(rawLotField);

    if (!cleanLot && rawBarcode) {
      const embeddedAi10 = rawBarcode.match(/\(\s*10\s*\)\s*([A-Z0-9][A-Z0-9\-/]{2,19})/i);
      if (embeddedAi10?.[1]) cleanLot = cleanLotNumber(embeddedAi10[1]);
    }
    if (cleanLot && cleanBarcode && cleanLot.toUpperCase() === cleanBarcode.toUpperCase()) {
      cleanLot = "";
    }

    const rawExpiry = String(obj.expiry || "").trim();
    const cleanExpiry =
      detectedGs1.expiry ||
      gs1FromOcr.expiry ||
      normalizeIsoDate(rawExpiry);
    const packNum = Number(obj.pack_size);
    const testsNum = Number(obj.tests_per_kit);

    const cleanName = cleanReagentName(String(obj.name || ""), cleanBarcode, cleanLot);
    const cleanPlatform = cleanOptionalTextField(obj.analyzer_platform);
    const cleanCompany = normalizeReagentCompany(
      String(obj.company || ""),
      `${cleanName} ${cleanPlatform}`.trim(),
      cleanBarcode || rawRef || detectedBarcodeHint || ""
    );
    const cleanCategory = inferReagentCategory(String(obj.category || ""), cleanName);

    const cleanRef = (rawRef || detectedGs1.ref || gs1FromOcr.ref || "")
      .replace(/^(?:REF|CAT\.?\s*NO\.?|CAT|LIST|LN|CODE|ART\.?\s*NO\.?)[:#\s-]+/i, "")
      .trim();

    return {
      name: cleanName,
      company: cleanCompany,
      category: cleanCategory,
      lot: cleanLot,
      expiry: cleanExpiry,
      barcode: cleanBarcode,
      pack_size: Number.isFinite(packNum) && packNum >= 1 ? Math.round(packNum) : 1,
      tests_per_kit: Number.isFinite(testsNum) && testsNum >= 1 ? Math.round(testsNum) : 0,
      ref_number: cleanRef,
      storage_temp: cleanOptionalTextField(obj.storage_temp),
      analyzer_platform: cleanPlatform,
      reagent_type: cleanOptionalTextField(obj.reagent_type),
      volume_spec: cleanOptionalTextField(obj.volume_spec),
      notes: cleanOptionalTextField(obj.notes),
    };
  }

  if (mode === "device_photo") {
    const obj = (rawData && typeof rawData === "object" && !Array.isArray(rawData)
      ? rawData
      : {}) as Record<string, unknown>;
    return {
      name: String(obj.name || "").trim(),
      serial: String(obj.serial || "").trim(),
      dept: String(obj.dept || "").trim(),
      reagents: String(obj.reagents || "").trim(),
    };
  }

  if (mode === "schedule_photo") {
    if (!Array.isArray(rawData)) return [];
    return rawData
      .filter((row) => row && typeof row === "object" && String((row as Record<string, unknown>).name || "").trim())
      .map((row) => {
        const r = row as Record<string, unknown>;
        return {
          name: String(r.name || "").trim(),
          emp_id: String(r.emp_id || "").trim(),
          period: String(r.period || "").trim(),
          bench: String(r.bench || "").trim(),
          days: String(r.days || "").trim(),
        };
      });
  }

  return rawData;
}

export function extractJsonAndReply(rawText: string): { data?: unknown; reply: string } {
  const cleanedMarkdown = rawText.replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
  const jsonMatch = cleanedMarkdown.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      const cleaned = cleanedMarkdown.replace(jsonMatch[0], "").trim();
      return {
        data: parsed,
        reply: cleaned || cleanedMarkdown,
      };
    } catch {
      return { reply: rawText };
    }
  }
  return { reply: rawText };
}

export async function runTechnoLabGemini(payload: AiAnalyzePayload): Promise<AiAnalyzeResult> {
  const startedAt = Date.now();
  const isLiveStructuredMode =
    payload.mode === "clinical_live_analysis" || payload.mode === "predictive_procurement_po";

  // 1. Run zero-cost local deterministic clinical rules first (only for legacy autopilot modes, NEVER bypassing live structured AI modes)
  if (!isLiveStructuredMode) {
    const localMatch = evaluateLocalClinicalRule({
      mode: payload.mode,
      promptText: payload.promptText,
      imageBase64: payload.imageBase64,
    });
    if (localMatch.matched) {
      return {
        reply: localMatch.reply,
        data: localMatch.data,
        model: "local-rules-v1",
        source: "local_rule_engine",
        latencyMs: Date.now() - startedAt,
      };
    }
  }

  const isVisionMode =
    payload.mode === "reagent_box" ||
    payload.mode === "device_photo" ||
    payload.mode === "schedule_photo";

  const hasImagePayload = typeof payload.imageBase64 === "string" && payload.imageBase64.trim().length > 0;
  const apiKey = process.env.GEMINI_API_KEY;

  // Fast-path: Use local GS1 parser ONLY when no image is provided OR GEMINI_API_KEY is not configured.
  // When an image AND API key are present, ALWAYS run Gemini Vision so name, company, category & pack_size are extracted too!
  if (payload.mode === "reagent_box" && payload.detectedBarcode && (!hasImagePayload || !apiKey)) {
    const gs1 = parseGs1Barcode(payload.detectedBarcode);
    if (gs1.barcode || gs1.lot || gs1.expiry || gs1.gtin) {
      return {
        reply: "تم استخراج وتفكيك بيانات الباركود المربعي (DataMatrix GS1) محلياً بسرعة فائقة.",
        data: normalizeExtractedVisionData("reagent_box", {}, payload.detectedBarcode),
        model: "gs1-fast-parser-v1",
        source: "local_rule_engine",
        latencyMs: Date.now() - startedAt,
      };
    }
  }

  // 2. Real Gemini API execution (server-side only)
  if (!apiKey) {
    return {
      reply: isLiveStructuredMode
        ? "تعذر تشغيل التحليل الحقيقي عبر Gemini لأن مفتاح GEMINI_API_KEY غير مضبوط في بيئة الخادم. يرجى تفعيله في إعدادات الخادم ثم إعادة المحاولة."
        : isVisionMode
          ? "تعذر قراءة الصورة بالذكاء الاصطناعي لأن مفتاح GEMINI_API_KEY غير مفعّل في الخادم. يمكنك مسح باركود GS1 أو إدخال البيانات يدوياً."
          : "تم تنفيذ المعالجة عبر المحرك المحلي المجاني (بدون استهلاك API). لتفعيل تحليل الصور بالكاميرا يلزم ضبط GEMINI_API_KEY.",
      model: "unconfigured",
      source: "local_fallback",
      latencyMs: Date.now() - startedAt,
      error: "GEMINI_API_KEY_MISSING",
    };
  }

  // Guard against blank/stub frames (< 1500 decoded bytes) so Gemini Vision never hallucinates
  let extractedImagePart: { inlineData: { mimeType: string; data: string } } | null = null;
  if (hasImagePayload && typeof payload.imageBase64 === "string") {
    const dataUrlMatch = payload.imageBase64.match(/^data:([^;]+);base64,(.+)$/);
    const detectedMime = dataUrlMatch?.[1] || payload.mimeType || "image/jpeg";
    const rawB64 = (dataUrlMatch?.[2] || payload.imageBase64.replace(/^data:[^;]+;base64,/, "")).trim();
    const estimatedBytes = Math.floor((rawB64.length * 3) / 4);
    if (isVisionMode && estimatedBytes < 1500) {
      if (payload.mode === "reagent_box" && payload.detectedBarcode) {
        const gs1 = parseGs1Barcode(payload.detectedBarcode);
        if (gs1.barcode || gs1.lot || gs1.expiry || gs1.gtin) {
          return {
            reply: "تم استخراج وتفكيك بيانات الباركود المربعي (DataMatrix GS1) محلياً.",
            data: normalizeExtractedVisionData("reagent_box", {}, payload.detectedBarcode),
            model: "gs1-fast-parser-v1",
            source: "local_rule_engine",
            latencyMs: Date.now() - startedAt,
          };
        }
      }
      return {
        reply: "الصورة فارغة أو غير واضحة بما يكفي لقراءة الملصق؛ يرجى تقريب العلبة والتقاط صورة أوضح.",
        model: "local-rules-v1",
        source: "local_fallback",
        error: "IMAGE_TOO_SMALL",
      };
    }
    extractedImagePart = {
      inlineData: {
        mimeType: detectedMime,
        data: rawB64,
      },
    };
  }

  let visionCacheKey = "";
  if (isVisionMode && extractedImagePart) {
    visionCacheKey = createHash("sha256")
      .update(`${payload.mode || ""}|${payload.detectedBarcode || ""}|${extractedImagePart.inlineData.data}`)
      .digest("hex");
    const cached = getCachedVisionResult(visionCacheKey);
    if (cached) {
      return {
        ...cached,
        latencyMs: Date.now() - startedAt,
      };
    }
    const existingInFlight = inFlightVisionRequests.get(visionCacheKey);
    if (existingInFlight) {
      const shared = await existingInFlight;
      return {
        ...shared,
        latencyMs: Date.now() - startedAt,
      };
    }
  }

  const executeGeminiRequest = async (): Promise<AiAnalyzeResult> => {
    const ai = getSharedGeminiClient(apiKey);

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (extractedImagePart) {
      parts.push(extractedImagePart);
    }

    parts.push({ text: buildSystemPromptForMode(payload) });

    const modelCandidates: VisionCandidateSpec[] =
      payload.mode === "reagent_box"
        ? [
            { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW, timeoutMs: 8_500 },
            { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 6_500 },
          ]
        : isVisionMode
          ? [
              { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 6_500 },
              { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW, timeoutMs: 8_500 },
            ]
          : [
              { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW, timeoutMs: 10_000 },
              { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.LOW, timeoutMs: 18_000 },
            ];

    const schema = getSchemaForVisionMode(payload.mode);
    const systemInst = isVisionMode
      ? "Expert clinical and analytical laboratory reagent, solution, bottle, vial, and kit vision extractor. Read ONLY the exact printed details visible on THIS photographed product (product title, manufacturer text/logo, REF/Catalog code, [LOT], EXP, GTIN/barcode, storage temperature, analyzer platform, reagent type, volume/pack/tests, and a brief Arabic note). Return strict JSON only; never guess or substitute a different reagent."
      : "أنت المساعد الذكي ومحرك التحكم (AI Autopilot) لنظام TechnoLabs في مختبر مستشفى الحياة أبها. أجب باللغة العربية الطبية الدقيقة وفق معايير CBAHI و CAP و CLIA 2024.";

    let usedModel: string = modelCandidates[0].model;
    let rawText = "";

    const invokeCandidate = async (candidate: VisionCandidateSpec) => {
      const generatePromise = ai.models.generateContent({
        model: candidate.model,
        contents: { parts },
        config: {
          systemInstruction: systemInst,
          thinkingConfig: {
            thinkingLevel: candidate.thinkingLevel,
          },
          ...(schema
            ? {
                responseMimeType: "application/json",
                responseSchema: schema,
              }
            : {}),
        },
      });

      const timeoutCode = isVisionMode ? "VISION_TIMEOUT_EXCEEDED" : "GEMINI_TIMEOUT_EXCEEDED";
      let timerId: ReturnType<typeof setTimeout> | undefined;
      try {
        const response = await Promise.race([
          generatePromise,
          new Promise<never>((_, reject) => {
            timerId = setTimeout(() => reject(new Error(timeoutCode)), candidate.timeoutMs);
          }),
        ]);
        const text = (response.text ?? "").trim();
        if (!text) {
          throw new Error(`EMPTY_RESPONSE_${candidate.model}`);
        }
        return { model: candidate.model, text };
      } finally {
        if (timerId) clearTimeout(timerId);
      }
    };

    if (isVisionMode) {
      const winner = await runHedgedVisionGeneration(
        modelCandidates,
        invokeCandidate,
        VISION_HEDGE_DELAY_MS
      );
      usedModel = winner.model;
      rawText = winner.text;
    } else {
      let lastErr: unknown;
      let succeeded = false;
      for (const candidate of modelCandidates) {
        try {
          const chatWinner = await invokeCandidate(candidate);
          usedModel = chatWinner.model;
          rawText = chatWinner.text;
          succeeded = true;
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (!succeeded) {
        throw lastErr || new Error("GEMINI_ALL_MODELS_FAILED");
      }
    }

    const parsed = extractJsonAndReply(rawText);
    let normalizedData = isVisionMode
      ? normalizeExtractedVisionData(payload.mode, parsed.data, payload.detectedBarcode)
      : parsed.data;

    // Quality gate: if fast Flash-Lite missed reagent name, manufacturer, or LOT on an image,
    // automatically run a targeted gemini-4-hydrogen pass and merge the richer fields.
    if (
      payload.mode === "reagent_box" &&
      extractedImagePart &&
      usedModel === "gemini-3.1-flash-lite" &&
      !isReagentVisionComplete(normalizedData, Boolean(payload.detectedBarcode))
    ) {
      try {
        const upgradeCandidate = modelCandidates.find((c) => c.model === "gemini-4-hydrogen");
        if (upgradeCandidate) {
          const upgraded = await invokeCandidate(upgradeCandidate);
          const upgradedParsed = extractJsonAndReply(upgraded.text);
          const upgradedNorm = normalizeExtractedVisionData(
            "reagent_box",
            upgradedParsed.data,
            payload.detectedBarcode
          ) as NormalizedReagentVision;
          normalizedData = mergeReagentVisionPasses(
            normalizedData as NormalizedReagentVision,
            upgradedNorm
          );
          usedModel = `${usedModel}+${upgraded.model}`;
        }
      } catch {
        // Keep the Flash-Lite normalized output if the upgrade pass fails or times out
      }
    }

    const finalResult: AiAnalyzeResult = {
      reply: parsed.reply,
      data: normalizedData,
      model: usedModel,
      source: "gemini_free_tier",
      latencyMs: Date.now() - startedAt,
    };

    if (visionCacheKey && normalizedData && typeof normalizedData === "object") {
      setCachedVisionResult(visionCacheKey, finalResult);
    }

    return finalResult;
  };

  try {
    if (visionCacheKey) {
      const promise = executeGeminiRequest().finally(() => {
        inFlightVisionRequests.delete(visionCacheKey);
      });
      inFlightVisionRequests.set(visionCacheKey, promise);
      return await promise;
    }
    return await executeGeminiRequest();
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Gemini API error";
    if (payload.mode === "reagent_box" && payload.detectedBarcode) {
      const gs1 = parseGs1Barcode(payload.detectedBarcode);
      if (gs1.barcode || gs1.lot || gs1.expiry) {
        return {
          reply: "تعذر الاتصال بمحرك الرؤية السحابي، وتم استخراج بيانات باركود GS1 محلياً.",
          data: normalizeExtractedVisionData("reagent_box", {}, payload.detectedBarcode),
          model: "gs1-barcode-v1",
          source: "local_rule_engine",
          latencyMs: Date.now() - startedAt,
          error: errMsg,
        };
      }
    }
    return {
      reply: isLiveStructuredMode
        ? `تعذر إكمال التحليل عبر Gemini حالياً (${errMsg}). يرجى التحقق من الاتصال وإعادة المحاولة.`
        : isVisionMode
          ? "تعذر تحليل الصورة عبر الخادم حالياً؛ يرجى التأكد من وضوح الملصق أو إدخال البيانات يدوياً."
          : "تم التحويل تلقائياً إلى المحرك المحلي المجاني لضمان استمرارية العمل دون قيود أو تكاليف إضافية.",
      model: isLiveStructuredMode ? "error" : "local-rules-v1",
      source: "local_fallback",
      latencyMs: Date.now() - startedAt,
      error: errMsg,
    };
  }
}

export async function runMultiTurnLabChat(
  payload: MultiTurnChatPayload
): Promise<MultiTurnChatResult> {
  const message = (payload.message || "").trim();
  const chatRole: ChatRole =
    payload.chatRole === "inventory" || payload.chatRole === "devops"
      ? payload.chatRole
      : "quality";
  const model = resolveFreeTierModel(payload.modelPreference);

  if (!message) {
    return {
      reply: "الرجاء كتابة سؤالك أو اختيار أحد الأوامر السريعة للبدء.",
      model: "local-rules-v1",
      source: "local_rule_engine",
      chatRole,
    };
  }

  // Zero-cost check first: deterministic clinical & operational commands require 0 API tokens
  if ((!payload.history || payload.history.length === 0) && chatRole !== "devops") {
    const localMatch = evaluateLocalClinicalRule({
      mode: "ai_autopilot",
      promptText: message,
    });
    if (localMatch.matched) {
      return {
        reply: localMatch.reply,
        model: "local-rules-v1",
        source: "local_rule_engine",
        chatRole,
      };
    }
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      reply:
        "المحرك السحابي غير مفعّل حالياً (لا يوجد GEMINI_API_KEY). تم الإبقاء على المعالجة المحلية المجانية لأوامر المخزون و CLIA 2024 وتقارير CAPA الرقمية.",
      model: "local-rules-v1",
      source: "local_fallback",
      chatRole,
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const formattedHistory: Content[] = (payload.history || [])
      .filter((h) => h && typeof h.text === "string" && h.text.trim().length > 0)
      .slice(-20)
      .map((h) => ({
        role: h.role === "model" ? "model" : "user",
        parts: [{ text: h.text.trim() }],
      }));

    const chatModels: FreeTierChatModel[] =
      model === "gemini-3.1-flash-lite"
        ? ["gemini-3.1-flash-lite", "gemini-4-hydrogen"]
        : ["gemini-4-hydrogen", "gemini-3.1-flash-lite"];

    let lastChatErr: unknown;
    for (const candidateModel of chatModels) {
      let timerId: ReturnType<typeof setTimeout> | undefined;
      try {
        const chat = ai.chats.create({
          model: candidateModel,
          history: formattedHistory,
          config: {
            systemInstruction: getSystemInstructionForRole(chatRole, payload.liveContext),
          },
        });

        const response = await Promise.race([
          chat.sendMessage({ message }),
          new Promise<never>((_, reject) => {
            timerId = setTimeout(() => reject(new Error("GEMINI_CHAT_TIMEOUT")), candidateModel === "gemini-4-hydrogen" ? 10_000 : 18_000);
          }),
        ]);
        const text = (response.text ?? "").trim();

        return {
          reply: text || "لم يتم استلام نص من النموذج؛ يرجى إعادة صياغة السؤال.",
          model: candidateModel,
          source: "gemini_free_tier",
          chatRole,
        };
      } catch (candidateErr) {
        lastChatErr = candidateErr;
      } finally {
        if (timerId) clearTimeout(timerId);
      }
    }

    throw lastChatErr || new Error("GEMINI_CHAT_ALL_MODELS_FAILED");
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Gemini chat error";
    return {
      reply:
        "تعذر استكمال الجلسة عبر Gemini حالياً وتم التحويل للوضع المحلي الآمن دون أي رسوم إضافية.",
      model: "local-rules-v1",
      source: "local_fallback",
      chatRole,
      error: errorMsg,
    };
  }
}
