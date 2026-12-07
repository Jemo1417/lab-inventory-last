// Cloudflare Pages Function (Free Tier optimized) at /api/worker
// 1. Local clinical rule engine first (zero AI API quota burn) + optional gemini-4-hydrogen fallback
// 2. Deduplicated KV + D1 master_state sync + relational D1 tables sync (schema.sql)

interface Env {
  TECHNOLAB_KV?: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string): Promise<void>;
  };
  DB?: {
    prepare(query: string): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      bind(...values: unknown[]): { run(): Promise<unknown> };
    };
    batch?(statements: unknown[]): Promise<unknown>;
  };
  GEMINI_API_KEY?: string;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, If-None-Match, X-Actor-Emp-Id",
  "Access-Control-Expose-Headers": "ETag, X-State-Hash",
};

function computeFastHashEdge(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0") + "_" + text.length.toString(16);
}

function runLocalRuleFirst(payload: Record<string, unknown>): { matched: boolean; reply?: string; data?: unknown } {
  const prompt = String(payload.promptText || "").trim();
  const lower = prompt.toLowerCase();
  if (typeof payload.imageBase64 === "string" && payload.imageBase64.trim()) {
    return { matched: false };
  }

  if (payload.mode === "ai_autopilot" || lower.includes("افتح") || lower.includes("انتقل")) {
    const map: Array<[string[], string, string]> = [
      [["lot", "تشغيلة", "تحقق"], "lotVerification", "التحقق من التشغيلات"],
      [["مخزون", "كارتلج", "inventory"], "inventory", "المخزون"],
      [["جهاز", "صيانة", "concc"], "devices", "الأجهزة وصيانة السبت"],
      [["ثلاجة", "حرارة"], "fridges", "الثلاجات"],
      [["شفت", "جدول"], "schedules", "الشفتات"],
      [["مؤشر", "kpi", "capa"], "qualityKpi", "مؤشرات الأداء و CAPA"],
      [["clia", "tea", "cap"], "capTeaPolicy", "قاعدة CLIA 2024 TEa"],
      [["حرج", "panic"], "critical", "النتائج الحرجة"],
    ];
    for (const [kws, tab, label] of map) {
      if (kws.some((k) => lower.includes(k))) {
        return {
          matched: true,
          data: { command: { type: "SWITCH_TAB", tab } },
          reply: `تم التنفيذ عبر المحرك المحلي المجاني: الانتقال إلى ${label}.`,
        };
      }
    }
  }

  if (lower.includes("kpi") || lower.includes("مؤشر") || lower.includes("capa") || lower.includes("cbahi")) {
    return {
      matched: true,
      reply:
        "تقييم المحرك المحلي (CBAHI / CAP): قارن القراءة الفعلية بالمستهدف، وفي حال وجود انحراف افتح سجل عدم مطابقة (CAPA) وحدد السبب الجذري والمسؤول وموعد الإغلاق.",
    };
  }

  return { matched: false };
}

export const onRequestOptions = async () => {
  return new Response(null, { headers: CORS_HEADERS });
};

export const onRequestGet = async (context: { request?: Request; env: Env }) => {
  const { env, request } = context;
  const url = request?.url ? new URL(request.url) : null;
  const metaOnly = url?.searchParams.get("meta") === "1";
  const ifNoneMatch = (request?.headers.get("If-None-Match") || "").replace(/^W\//, "").trim();

  if (env.TECHNOLAB_KV) {
    if (metaOnly) {
      const cachedMeta = await env.TECHNOLAB_KV.get("master_state_meta");
      if (cachedMeta) {
        return new Response(cachedMeta, {
          headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
        });
      }
    }
    const kvData = await env.TECHNOLAB_KV.get("master_state");
    if (kvData) {
      const versionHash = computeFastHashEdge(kvData);
      const etag = `"${versionHash}"`;
      if (metaOnly) {
        return new Response(
          JSON.stringify({ empty: false, versionHash, updatedAt: new Date().toISOString() }),
          { headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" } }
        );
      }
      if (ifNoneMatch && ifNoneMatch === etag) {
        return new Response(null, {
          status: 304,
          headers: { ...CORS_HEADERS, ETag: etag, "X-State-Hash": versionHash, "Cache-Control": "no-cache" },
        });
      }
      return new Response(kvData, {
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "application/json",
          "Cache-Control": "no-cache",
          ETag: etag,
          "X-State-Hash": versionHash,
        },
      });
    }
  }

  if (env.DB) {
    try {
      const row = await env.DB.prepare(
        "SELECT state_json FROM app_state WHERE state_key = 'master_state'"
      ).first<{ state_json?: string }>();
      if (row?.state_json) {
        const versionHash = computeFastHashEdge(row.state_json);
        const etag = `"${versionHash}"`;
        if (metaOnly) {
          return new Response(
            JSON.stringify({ empty: false, versionHash, updatedAt: new Date().toISOString() }),
            { headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" } }
          );
        }
        if (ifNoneMatch && ifNoneMatch === etag) {
          return new Response(null, {
            status: 304,
            headers: { ...CORS_HEADERS, ETag: etag, "X-State-Hash": versionHash, "Cache-Control": "no-cache" },
          });
        }
        return new Response(row.state_json, {
          headers: {
            ...CORS_HEADERS,
            "Content-Type": "application/json",
            "Cache-Control": "no-cache",
            ETag: etag,
            "X-State-Hash": versionHash,
          },
        });
      }
    } catch {
      // Fallback if table not yet migrated
    }
  }

  return new Response(
    JSON.stringify({ empty: true, versionHash: "", version: "v3.5 Pro + Free-Tier Local AI" }),
    { headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" } }
  );
};

export const onRequestPost = async (context: { request: Request; env: Env; waitUntil?: (p: Promise<unknown>) => void }) => {
  const { request, env } = context;

  try {
    const payload = (await request.json()) as Record<string, unknown>;

    if (payload && payload.action === "ai_analyze") {
      const isLiveStructuredMode =
        payload.mode === "clinical_live_analysis" || payload.mode === "predictive_procurement_po";
      if (!isLiveStructuredMode) {
        const localResult = runLocalRuleFirst(payload);
        if (localResult.matched) {
          return new Response(
            JSON.stringify({
              reply: localResult.reply,
              data: localResult.data,
              source: "local_rule_engine",
            }),
            { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
          );
        }
      }

      const isVisionMode =
        payload.mode === "reagent_box" ||
        payload.mode === "device_photo" ||
        payload.mode === "schedule_photo";

      const apiKey = env.GEMINI_API_KEY;
      if (!apiKey) {
        if (payload.mode === "reagent_box" && typeof payload.detectedBarcode === "string" && payload.detectedBarcode.trim()) {
          return new Response(
            JSON.stringify({
              source: "local_rule_engine",
              data: { barcode: String(payload.detectedBarcode).trim(), name: "", company: "", category: "أخرى", lot: "", expiry: "", pack_size: 1 },
              reply: "تم التقاط الباركود محلياً. لإكمال قراءة الاسم والصورة بالذكاء الاصطناعي أضف GEMINI_API_KEY في إعدادات Cloudflare Pages.",
            }),
            { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({
            source: "local_fallback",
            error: "GEMINI_API_KEY_MISSING",
            reply: isLiveStructuredMode
              ? "تعذر تشغيل التحليل الحقيقي عبر Gemini لأن مفتاح GEMINI_API_KEY غير مضبوط في إعدادات Cloudflare Pages."
              : isVisionMode
                ? "تعذر قراءة الصورة بالذكاء الاصطناعي لأن مفتاح GEMINI_API_KEY غير مفعّل في إعدادات Cloudflare Pages."
                : "المحرك المحلي المجاني نشط ويعمل دون حدود. لتفعيل الميزات السحابية أضف GEMINI_API_KEY في إعدادات Cloudflare Pages.",
          }),
          { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }

      const parts: Array<Record<string, unknown>> = [];
      if (typeof payload.imageBase64 === "string" && payload.imageBase64) {
        const rawB64 = payload.imageBase64.replace(/^data:[^;]+;base64,/, "");
        parts.push({
          inlineData: {
            mimeType: (payload.mimeType as string) || "image/jpeg",
            data: rawB64,
          },
        });
      }

      let systemPrompt =
        "أنت المساعد الذكي ومحرك التحكم (AI Autopilot) لنظام TechnoLabs في مختبر مستشفى الحياة أبها. أجب بدقة واحترافية وفق معايير CBAHI و CAP.";
      let responseSchema: Record<string, unknown> | undefined;

      if (payload.mode === "clinical_live_analysis") {
        const ctxStr = typeof payload.liveContext === "string" ? payload.liveContext : JSON.stringify(payload.liveContext || {});
        systemPrompt =
          "أنت المستشار السريري ومدقق الجودة المعتمد لمختبر مستشفى الحياة أبها (CBAHI / CAP / CLIA 2024). حلّل الاستفسار اعتماداً على بيانات المختبر الحية فقط وأرجع JSON منظماً بالعربية.\n" +
          `الاستفسار: ${String(payload.promptText || "تحليل شامل لحالة المختبر")}\nبيانات المختبر الحية: ${ctxStr}`;
        responseSchema = {
          type: "OBJECT",
          properties: {
            summary: { type: "STRING" },
            severity: { type: "STRING" },
            liveFindings: { type: "ARRAY", items: { type: "STRING" } },
            risks: { type: "ARRAY", items: { type: "STRING" } },
            immediateActions: { type: "ARRAY", items: { type: "STRING" } },
            accreditationNote: { type: "STRING" },
          },
          required: ["summary", "severity", "liveFindings", "risks", "immediateActions", "accreditationNote"],
        };
      } else if (payload.mode === "predictive_procurement_po") {
        const ctxStr = typeof payload.liveContext === "string" ? payload.liveContext : JSON.stringify(payload.liveContext || {});
        systemPrompt =
          "أنت خبير التخطيط التنبؤي والمشتريات الطبية لمختبر مستشفى الحياة أبها. أنشئ مسودة أمر شراء (PO) بصيغة JSON بناءً على بيانات المخزون الفعلية فقط دون اختراع أصناف.\n" +
          `ملاحظات: ${String(payload.promptText || "")}\nبيانات المخزون الحية: ${ctxStr}`;
        responseSchema = {
          type: "OBJECT",
          properties: {
            poNumber: { type: "STRING" },
            recommendedSupplier: { type: "STRING" },
            priorityLevel: { type: "STRING" },
            rationale: { type: "STRING" },
            estimatedBudgetSar: { type: "NUMBER" },
            items: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  name: { type: "STRING" },
                  company: { type: "STRING" },
                  currentQty: { type: "NUMBER" },
                  suggestedQty: { type: "INTEGER" },
                  unit: { type: "STRING" },
                  priority: { type: "STRING" },
                  clinicalReason: { type: "STRING" },
                  estimatedUnitCostSar: { type: "NUMBER" },
                },
                required: ["name", "company", "currentQty", "suggestedQty", "unit", "priority", "clinicalReason", "estimatedUnitCostSar"],
              },
            },
          },
          required: ["poNumber", "recommendedSupplier", "priorityLevel", "rationale", "estimatedBudgetSar", "items"],
        };
      } else if (payload.mode === "reagent_box") {
        const hint = payload.detectedBarcode ? `\nDetected barcode hint: ${String(payload.detectedBarcode)}` : "";
        systemPrompt =
          "Carefully inspect the ENTIRE laboratory reagent, solution, control, calibrator, buffer, stain, diluent, strip, or test kit image (any manufacturer worldwide, including curved/cylindrical vials, tilted labels, and R1/R2 bottles) and return JSON only: " +
          "{name, company, category, lot, expiry, barcode, ref_number, storage_temp, analyzer_platform, reagent_type, volume_spec, pack_size, tests_per_kit, notes}. " +
          "CRITICAL FIDELITY RULE: Extract ONLY what is truly visible on THIS photographed label/bottle/box. NEVER substitute a different reagent or manufacturer from memory. " +
          "ISO 15223-1 SYMBOLS GUIDE: Hourglass symbol = EXP (use-by date); Factory symbol = MFG (manufacture date — NEVER put MFG into expiry); Boxed [LOT] = batch/lot code; Boxed [REF] = catalog/reference code; Thermometer symbol = storage temperature; Sigma (Σ) = total tests per kit. " +
          "1) NAME: Read the exact full product/assay/solution name printed prominently on the label (including R1/R2 or Level 1/2/3 if printed). If platform/series and assay are on separate stacked lines, COMBINE them cleanly. Never return only 'Reagent', 'Kit', 'IVD', or a REF/LOT code as name. " +
          "2) COMPANY: Read the exact manufacturer name from printed text, brand logo, or analyzer family on the label (any brand worldwide). " +
          "3) LOT: Read the exact LOT/Batch code next to or below [LOT] or after GS1 AI (10) in barcode text (e.g. 52418UD00). Never confuse LOT with REF/CAT/LIST/SN. " +
          "4) REF_NUMBER: Read the catalog/reference/article code next to [REF], CAT, LIST, LN, or Art.No. " +
          "5) EXPIRY: Read EXP (hourglass symbol — never MFG date) as YYYY-MM-DD (if only YYYY-MM or MM/YYYY is printed, use the last calendar day of that month). " +
          "6) STORAGE_TEMP, ANALYZER_PLATFORM, REAGENT_TYPE, VOLUME_SPEC, NOTES: Read exact printed storage range (e.g. '2°C - 8°C'), compatible analyzer, type (Reagent/Control/Calibrator/Buffer/Stain/Diluent), volume (e.g. '4 x 50 mL'), and brief method/stability notes in Arabic. " +
          "7) PACK_SIZE & TESTS_PER_KIT: Cartridges/vials/bottles per box in pack_size (>=1) and total printed tests in tests_per_kit (else 0). " +
          "8) CATEGORY: One of [كيمياء حيوية, الهرمونات, أمراض دم, POCT, بنك الدم, أخرى]. Never guess unreadable fields (use \"\" or 0)." +
          hint;
        responseSchema = {
          type: "OBJECT",
          properties: {
            name: { type: "STRING" },
            company: { type: "STRING" },
            category: { type: "STRING" },
            lot: { type: "STRING" },
            expiry: { type: "STRING" },
            barcode: { type: "STRING" },
            ref_number: { type: "STRING" },
            storage_temp: { type: "STRING" },
            analyzer_platform: { type: "STRING" },
            reagent_type: { type: "STRING" },
            volume_spec: { type: "STRING" },
            pack_size: { type: "INTEGER" },
            tests_per_kit: { type: "INTEGER" },
            notes: { type: "STRING" },
          },
          required: ["name", "company", "category", "lot", "expiry", "barcode", "pack_size", "tests_per_kit"],
        };
      } else if (payload.mode === "device_photo") {
        systemPrompt =
          "استخرج من صورة الجهاز المخبري البيانات الفعلية المقروءة فقط بصيغة JSON: {name, serial, dept, reagents}. لا تخمن أي رقم تسلسلي أو موديل غير واضح.";
        responseSchema = {
          type: "OBJECT",
          properties: {
            name: { type: "STRING" },
            serial: { type: "STRING" },
            dept: { type: "STRING" },
            reagents: { type: "STRING" },
          },
          required: ["name", "serial", "dept", "reagents"],
        };
      } else if (payload.mode === "schedule_photo") {
        systemPrompt =
          "استخرج من صورة جدول الشفتات الصفوف الفعلية فقط كمصفوفة JSON: [{name, emp_id, period, bench, days}]. لا تخترع أسماء غير موجودة.";
        responseSchema = {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              name: { type: "STRING" },
              emp_id: { type: "STRING" },
              period: { type: "STRING" },
              bench: { type: "STRING" },
              days: { type: "STRING" },
            },
            required: ["name", "emp_id", "period", "bench", "days"],
          },
        };
      } else if (typeof payload.promptText === "string" && payload.promptText) {
        systemPrompt = payload.promptText;
      }

      parts.push({ text: systemPrompt });

      const aiStartedAt = Date.now();
      const buildGenerationConfig = (modelName: string): Record<string, unknown> => {
        const cfg: Record<string, unknown> = {
          thinkingConfig: {
            thinkingLevel: isVisionMode && modelName === "gemini-3.1-flash-lite" ? "MINIMAL" : "LOW",
          },
        };
        if (responseSchema) {
          cfg.responseMimeType = "application/json";
          cfg.responseSchema = responseSchema;
        }
        return cfg;
      };

      const normalizeEdgeReagent = (rawObj: Record<string, unknown>): Record<string, unknown> => {
        const placeholderRe = /^(?:-|–|—|n\/?a|none|null|undefined|unknown|ivd|ce|ref|lot|exp|غير\s*معروف|غير\s*واضح)$/i;
        let lot = typeof rawObj.lot === "string"
          ? rawObj.lot
              .trim()
              .replace(/^(?:\[?(?:L[O0]T|1OT|LDT|BATCH|CH-B)\]?|\(10\))(?:\s*[:#=\-\/]\s*|\s+)/i, "")
              .replace(/^[:#=\-\/\s]+/, "")
              .trim()
          : "";
        const barcode = String(rawObj.barcode || payload.detectedBarcode || "").trim();
        if (lot && barcode && lot.toUpperCase() === barcode.toUpperCase()) lot = "";
        let name = String(rawObj.name || "")
          .replace(/\r?\n+/g, " ")
          .replace(/^(?:product\s*name|reagent\s*name|assay\s*name|name|reagent)\s*[:\-–]\s*/i, "")
          .replace(/\s+/g, " ")
          .trim();
        if (!name || placeholderRe.test(name) || /^(?:reagent(?:\s*kit)?|kit|ivd|cartridge)$/i.test(name) || /^[\d\s\-./()]+$/.test(name)) {
          name = "";
        }
        const companyRules: Array<[RegExp, string]> = [
          [/\babbott\b|\balinity\b|\barchitect\b|\bi-?stat\b|\bcell-?dyn\b/i, "Abbott Diagnostics"],
          [/\bbio[\s-]?rad\b|\blyphochek\b|\bliquichek\b|\bd-10\b/i, "Bio-Rad Laboratories"],
          [/\broche\b|\bcobas\b|\belec?sys\b/i, "Roche Diagnostics"],
          [/\bsiemens\b|\batellica\b|\badvia\b|\bdimension\b|\bimmulite\b/i, "Siemens Healthineers"],
          [/\bbeckman\b|\bcoulter\b|\bdxc\b|\bdxi\b|\bau(?:480|680|5800)\b/i, "Beckman Coulter"],
          [/\bortho\b|\bquidelortho\b|\bvitros\b/i, "Ortho Clinical Diagnostics"],
          [/\bsysmex\b|\bcellpack\b|\bstromatolyser\b/i, "Sysmex"],
          [/\bmindray\b/i, "Mindray"],
          [/\bsnibe\b|\bmaglumi\b/i, "Snibe Diagnostics"],
          [/\bstago\b|\bsta-?r\b/i, "Diagnostica Stago"],
          [/\bwerfen\b|\bhemosil\b|\bacl\s*top\b/i, "Werfen / Instrumentation Laboratory"],
          [/\bdiasorin\b|\bliaison\b/i, "DiaSorin"],
          [/\bradiometer\b|\babl\s*(?:80|90|800)\b/i, "Radiometer"],
          [/\brandox\b/i, "Randox Laboratories"],
          [/\bhuman\b(?:\s*diagnostics|\s*gesellschaft)?/i, "HUMAN Diagnostics"],
          [/\bbiomerieux\b|\bbiomérieux\b|\bvidas\b|\bvitek\b/i, "bioMérieux"],
          [/\bhoriba\b|\babx\b/i, "HORIBA Medical"],
          [/\bspinreact\b/i, "Spinreact"],
          [/\bdiasys\b/i, "DiaSys Diagnostic Systems"],
          [/\bbiosystems\b/i, "BioSystems"],
          [/\belitech\b/i, "ELITechGroup"],
          [/\blinear\s*chemicals?\b/i, "Linear Chemicals"],
          [/\bfortress\s*diagnostics\b/i, "Fortress Diagnostics"],
          [/\bcypress\s*diagnostics\b/i, "Cypress Diagnostics"],
          [/\bspectrum\s*diagnostics\b/i, "Spectrum Diagnostics"],
          [/\bthermo\s*(?:fisher|scientific)\b/i, "Thermo Fisher Scientific"],
          [/\bmerck\b|\bsigma[\s-]?aldrich\b|\bmillipore\b/i, "Merck / Sigma-Aldrich"],
          [/\bsd\s*biosensor\b|\bstandard\s*[qf]\b/i, "SD Biosensor"],
          [/\bfujifilm\b|\bdri-?chem\b/i, "FUJIFILM"],
          [/\berba\b/i, "Erba Mannheim"],
          [/\bagappe\b/i, "Agappe Diagnostics"],
          [/\bdirui\b/i, "Dirui Industrial"],
          [/\bautobio\b/i, "Autobio Diagnostics"],
          [/\bgetein\b/i, "Getein Biotech"],
          [/\bmaccura\b/i, "Maccura Biotechnology"],
        ];
        const cleanOpt = (v: unknown) => {
          const s = String(v || "").replace(/\r?\n+/g, " ").replace(/\s+/g, " ").trim();
          return !s || placeholderRe.test(s) ? "" : s;
        };
        const rawCompany = String(rawObj.company || "").replace(/^(?:manufacturer|company|brand)\s*[:\-–]\s*/i, "").trim();
        let company = "";
        if (rawCompany && !placeholderRe.test(rawCompany)) {
          const hit = companyRules.find(([re]) => re.test(rawCompany));
          company = hit ? hit[1] : rawCompany;
        }
        if (!company && name) {
          const hit = companyRules.find(([re]) => re.test(name));
          if (hit) company = hit[1];
        }
        if (!company && barcode) {
          if (/(?:^|\(01\)|01)(?:0038074|00884999)\d{5,}|^0[4789][PSVT]\d{2,4}/i.test(barcode)) company = "Abbott Diagnostics";
          else if (/(?:^|\(01\)|01)04015630\d{5,}/i.test(barcode)) company = "Roche Diagnostics";
          else if (/(?:^|\(01\)|01)(?:00037062|00658483|00729099)\d{5,}/i.test(barcode)) company = "Bio-Rad Laboratories";
          else if (/(?:^|\(01\)|01)00630414\d{5,}/i.test(barcode)) company = "Siemens Healthineers";
        }
        const validCats = ["كيمياء حيوية", "الهرمونات", "أمراض دم", "POCT", "بنك الدم", "أخرى"];
        let category = String(rawObj.category || "").trim();
        if (!validCats.includes(category)) {
          const lc = category.toLowerCase();
          if (lc.includes("chem") || lc.includes("كيمياء")) category = "كيمياء حيوية";
          else if (lc.includes("hormon") || lc.includes("immuno") || lc.includes("هرمون")) category = "الهرمونات";
          else if (lc.includes("hema") || lc.includes("cbc")) category = "أمراض دم";
          else if (lc.includes("blood bank") || lc.includes("coag") || lc.includes("بنك")) category = "بنك الدم";
          else if (lc.includes("poct") || lc.includes("gas")) category = "POCT";
          else category = "أخرى";
        }
        if (category === "أخرى" && name) {
          if (/\b(?:hbsag|hcv|hiv|syphilis|coag|pt\b|aptt|d-?dimer|blood\s*group)\b/i.test(name)) category = "بنك الدم";
          else if (/\b(?:tsh|ft3|ft4|free\s*t[34]|troponin|bnp|vitamin\s*d|b12|folate|ferritin|prolactin|psa|hcg|cortisol|pth|alinity\s*i|elecsys)\b/i.test(name)) category = "الهرمونات";
          else if (/\b(?:cbc|cellpack|lyse|diluent|hematology|sysmex)\b/i.test(name)) category = "أمراض دم";
          else if (/\b(?:poct|blood\s*gas|i-?stat|abl\s*\d)\b/i.test(name)) category = "POCT";
          else if (/\b(?:glucose|alt|ast|alp|ggt|urea|creatinine|uric|cholesterol|triglyceride|albumin|bilirubin|calcium|crp|hba1c|amylase|lipase|alinity\s*c|lyphochek)\b/i.test(name)) category = "كيمياء حيوية";
        }
        const normalizeEdgeExpiry = (rawExp: unknown): string => {
          const s = String(rawExp || "").trim().replace(/^(?:EXP(?:IRY)?|USE\s*BY)\s*[:#=\-\/]?\s*/i, "");
          if (!s) return "";
          const pad2 = (n: number) => String(n).padStart(2, "0");
          const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
          let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
          if (m) return `${m[1]}-${pad2(Number(m[2]))}-${pad2(Math.min(Number(m[3]), lastDay(Number(m[1]), Number(m[2]))))}`;
          m = s.match(/^(\d{4})[-/.](\d{1,2})$/);
          if (m) return `${m[1]}-${pad2(Number(m[2]))}-${pad2(lastDay(Number(m[1]), Number(m[2])))}`;
          m = s.match(/^(\d{1,2})[-/.](\d{4})$/);
          if (m) return `${m[2]}-${pad2(Number(m[1]))}-${pad2(lastDay(Number(m[2]), Number(m[1])))}`;
          m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
          if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
            return `${m[3]}-${pad2(Number(m[2]))}-${pad2(Math.min(Number(m[1]), lastDay(Number(m[3]), Number(m[2]))))}`;
          }
          return s;
        };
        const packNum = Number(rawObj.pack_size);
        const testsNum = Number(rawObj.tests_per_kit);
        return {
          ...rawObj,
          name,
          company,
          category,
          lot,
          barcode: barcode || cleanOpt(rawObj.ref_number),
          expiry: normalizeEdgeExpiry(rawObj.expiry),
          pack_size: Number.isFinite(packNum) && packNum >= 1 ? Math.round(packNum) : 1,
          tests_per_kit: Number.isFinite(testsNum) && testsNum >= 1 ? Math.round(testsNum) : 0,
          ref_number: cleanOpt(rawObj.ref_number),
          storage_temp: cleanOpt(rawObj.storage_temp),
          analyzer_platform: cleanOpt(rawObj.analyzer_platform),
          reagent_type: cleanOpt(rawObj.reagent_type),
          volume_spec: cleanOpt(rawObj.volume_spec),
          notes: cleanOpt(rawObj.notes),
        };
      };

      const callGeminiModel = async (modelName: string) => {
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
        const aiReq = await fetch(geminiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json", "User-Agent": "aistudio-build" },
          body: JSON.stringify({ contents: [{ parts }], generationConfig: buildGenerationConfig(modelName) }),
        });
        if (!aiReq.ok) return { ok: false as const, status: aiReq.status, data: null };
        const data = (await aiReq.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        return { ok: true as const, status: aiReq.status, data };
      };

      const candidateModels =
        payload.mode === "reagent_box"
          ? ["gemini-4-hydrogen", "gemini-3.1-flash-lite", "gemini-2.5-flash"]
          : isVisionMode
            ? ["gemini-3.1-flash-lite", "gemini-4-hydrogen", "gemini-2.5-flash"]
            : ["gemini-4-hydrogen", "gemini-3.1-flash-lite", "gemini-2.5-flash"];

      let aiData: {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      } | null = null;
      let usedModel = candidateModels[0];
      let lastStatus = 500;

      for (const candidateModel of candidateModels) {
        try {
          const res = await callGeminiModel(candidateModel);
          lastStatus = res.status;
          if (res.ok && res.data) {
            aiData = res.data;
            usedModel = candidateModel;
            break;
          }
        } catch {
          lastStatus = 503;
        }
      }

      if (!aiData) {
        return new Response(
          JSON.stringify({
            source: "local_fallback",
            error: `GEMINI_HTTP_${lastStatus}`,
            reply: isVisionMode
              ? "تعذر تحليل الصورة عبر Gemini Vision حالياً؛ يرجى التحقق من وضوح الملصق أو إدخال البيانات يدوياً."
              : "تم التحويل إلى المحرك المحلي المجاني لتفادي قيود الحصة؛ تستمر جميع أوامر النظام والتقارير بالعمل فوراً.",
          }),
          { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
        );
      }

      const replyText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || "";

      try {
        const cleanedText = replyText.replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
        const jsonMatch = cleanedText.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
        if (jsonMatch) {
          let parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
          if (payload.mode === "reagent_box" && parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            parsed = normalizeEdgeReagent(parsed);
            // If fast Flash-Lite missed reagent name, manufacturer, or LOT on an image, upgrade with gemini-4-hydrogen
            if (
              usedModel === "gemini-3.1-flash-lite" &&
              typeof payload.imageBase64 === "string" &&
              payload.imageBase64 &&
              (!parsed.name || !parsed.company || (!parsed.lot && !payload.detectedBarcode))
            ) {
              try {
                const upRes = await callGeminiModel("gemini-4-hydrogen");
                if (upRes.ok && upRes.data) {
                  const upText = (upRes.data.candidates?.[0]?.content?.parts?.[0]?.text || "")
                    .replace(/^```(?:json)?\s*/i, "")
                    .replace(/```$/i, "")
                    .trim();
                  const upMatch = upText.match(/\{[\s\S]*\}/);
                  if (upMatch) {
                    const upNorm = normalizeEdgeReagent(JSON.parse(upMatch[0]) as Record<string, unknown>);
                    parsed = {
                      name: String(upNorm.name || "").length > String(parsed.name || "").length + 2 ? upNorm.name : (parsed.name || upNorm.name),
                      company: upNorm.company || parsed.company,
                      category: upNorm.category && upNorm.category !== "أخرى" ? upNorm.category : parsed.category,
                      lot: parsed.lot || upNorm.lot,
                      expiry: parsed.expiry || upNorm.expiry,
                      barcode: parsed.barcode || upNorm.barcode,
                      ref_number: upNorm.ref_number || parsed.ref_number || "",
                      storage_temp: upNorm.storage_temp || parsed.storage_temp || "",
                      analyzer_platform: upNorm.analyzer_platform || parsed.analyzer_platform || "",
                      reagent_type: upNorm.reagent_type || parsed.reagent_type || "",
                      volume_spec: upNorm.volume_spec || parsed.volume_spec || "",
                      pack_size: Math.max(Number(parsed.pack_size) || 1, Number(upNorm.pack_size) || 1),
                      tests_per_kit: Number(upNorm.tests_per_kit) > 0 ? Number(upNorm.tests_per_kit) : Number(parsed.tests_per_kit) || 0,
                      notes: upNorm.notes || parsed.notes || "",
                    };
                    usedModel = "gemini-3.1-flash-lite+gemini-4-hydrogen";
                  }
                }
              } catch {}
            }
          }
          const latencyMs = Date.now() - aiStartedAt;
          return new Response(
            JSON.stringify({
              data: parsed,
              reply: cleanedText.replace(jsonMatch[0], "").trim() || cleanedText,
              model: usedModel,
              source: "gemini_free_tier",
              latencyMs,
            }),
            { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
          );
        }
      } catch {
        // Non-JSON reply is valid for text mode
      }

      const latencyMs = Date.now() - aiStartedAt;
      return new Response(JSON.stringify({ reply: replyText, model: usedModel, source: "gemini_free_tier", latencyMs }), {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    // Protect saved staffPasswords from empty client overwrites & deduplicate writes
    let existingMaster: Record<string, unknown> | null = null;
    const existingRawKv = env.TECHNOLAB_KV ? await env.TECHNOLAB_KV.get("master_state") : null;
    if (existingRawKv) {
      try { existingMaster = JSON.parse(existingRawKv) as Record<string, unknown>; } catch {}
    } else if (env.DB && payload.staff) {
      try {
        const row = await env.DB.prepare("SELECT state_json FROM app_state WHERE state_key = 'master_state'").first<{ state_json?: string }>();
        if (row?.state_json) existingMaster = JSON.parse(row.state_json) as Record<string, unknown>;
      } catch {}
    }

    const cleanState: Record<string, unknown> = { ...payload };
    const resetEmpId = typeof cleanState._explicitPasswordResetEmpId === "string" ? cleanState._explicitPasswordResetEmpId.trim() : "";
    const explicitClearArchive = Boolean(cleanState._explicitClearArchive);
    delete cleanState._explicitPasswordResetEmpId;
    delete cleanState._explicitClearArchive;
    const oldPwds = (existingMaster?.staffPasswords && typeof existingMaster.staffPasswords === "object")
      ? (existingMaster.staffPasswords as Record<string, string>)
      : {};
    const newPwds = (cleanState.staffPasswords && typeof cleanState.staffPasswords === "object")
      ? (cleanState.staffPasswords as Record<string, string>)
      : {};
    const mergedPwds: Record<string, string> = { ...oldPwds, ...newPwds };
    if (resetEmpId) delete mergedPwds[resetEmpId];
    cleanState.staffPasswords = mergedPwds;

    if (!cleanState.accessGovernance && existingMaster?.accessGovernance) {
      cleanState.accessGovernance = existingMaster.accessGovernance;
    }
    if (!cleanState.adminControls && existingMaster?.adminControls) {
      cleanState.adminControls = existingMaster.adminControls;
    }
    if (!explicitClearArchive && (!Array.isArray(cleanState.deletedArchive) || cleanState.deletedArchive.length === 0) && Array.isArray(existingMaster?.deletedArchive) && existingMaster.deletedArchive.length > 0) {
      cleanState.deletedArchive = existingMaster.deletedArchive;
    }
    if (Array.isArray(cleanState.handovers)) {
      cleanState.handovers = (cleanState.handovers as Array<Record<string, unknown>>).map((h) => {
        const rawPhotos = Array.isArray(h?.photos) ? h.photos : [];
        const safePhotos: Array<{ id: string; dataUrl: string; caption: string; capturedAt: string }> = [];
        for (const p of rawPhotos) {
          if (safePhotos.length >= 3) break;
          if (!p || typeof p !== "object") continue;
          const obj = p as Record<string, unknown>;
          const du = typeof obj.dataUrl === "string" ? obj.dataUrl.trim() : "";
          if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(du) || du.length > 950_000) continue;
          safePhotos.push({
            id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : `hp_${Date.now()}_${safePhotos.length}`,
            dataUrl: du,
            caption: typeof obj.caption === "string" ? obj.caption.trim().slice(0, 140) : "",
            capturedAt: typeof obj.capturedAt === "string" ? obj.capturedAt : "",
          });
        }
        return { ...h, photos: safePhotos };
      });
    }

    const updatedAt = new Date().toISOString();
    const stateStr = JSON.stringify(cleanState);
    const versionHash = computeFastHashEdge(stateStr);
    const unchanged = existingRawKv === stateStr;

    if (env.TECHNOLAB_KV && cleanState.staff && !unchanged) {
      await Promise.all([
        env.TECHNOLAB_KV.put("master_state", stateStr),
        env.TECHNOLAB_KV.put("master_state_meta", JSON.stringify({ empty: false, versionHash, updatedAt })),
      ]);
    }

    if (env.DB && cleanState.staff && !unchanged) {
      const dbWritePromise = (async () => {
        try {
          const statements: unknown[] = [
            env.DB!.prepare(
              "INSERT INTO app_state (state_key, state_json, updated_at) VALUES ('master_state', ?1, CURRENT_TIMESTAMP) ON CONFLICT(state_key) DO UPDATE SET state_json = ?1, updated_at = CURRENT_TIMESTAMP"
            ).bind(stateStr),
          ];
          if (Array.isArray(payload.inventory)) {
            for (const item of payload.inventory.slice(0, 100) as Array<Record<string, unknown>>) {
              statements.push(
                env.DB!.prepare(
                  "INSERT INTO inventory (id, name, barcode, company, category, lot, expiry, pack_size, lab_boxes, lab_carts, wh_boxes, wh_carts, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET name=?2, lot=?6, expiry=?7, lab_boxes=?9, lab_carts=?10, wh_boxes=?11, wh_carts=?12, updated_at=CURRENT_TIMESTAMP"
                ).bind(
                  Number(item.id || 0),
                  String(item.name || ""),
                  String(item.barcode || ""),
                  String(item.company || ""),
                  String(item.category || ""),
                  String(item.lot || ""),
                  String(item.expiry || ""),
                  Number(item.pack_size || 1),
                  Number(item.lab_boxes || 0),
                  Number(item.lab_carts || 0),
                  Number(item.wh_boxes || 0),
                  Number(item.wh_carts || 0)
                )
              );
            }
          }
          if (typeof env.DB!.batch === "function") {
            await env.DB!.batch(statements);
          } else {
            await (statements[0] as { run(): Promise<unknown> }).run();
          }
        } catch {
          // Ignore if D1 schema is not yet applied
        }
      })();

      if (typeof context.waitUntil === "function") {
        context.waitUntil(dbWritePromise);
      } else {
        await dbWritePromise;
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        saved: !unchanged,
        unchanged,
        versionHash,
        updatedAt,
        freeTierOptimized: true,
      }),
      { headers: { ...CORS_HEADERS, "Content-Type": "application/json", "X-State-Hash": versionHash } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Worker error" }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }
};
