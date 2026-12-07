export type BarcodeSymbology = "qr_code" | "data_matrix" | "gs1_128" | "linear" | "unknown";

export type ReagentCategory = "Biochemistry" | "Hematology" | "Immunology" | "Blood Bank" | "Other";

export interface DecodedReagentPayload {
  raw: string;
  symbology: BarcodeSymbology;
  formatLabel: string;
  isGs1: boolean;
  isQrStructured: boolean;
  barcode: string;
  gtin: string;
  lotNumber: string;
  expiryDate: string;
  serial: string;
  name: string;
  supplier: string;
  category?: ReagentCategory;
  storageTemp: string;
  quantity?: number;
  unit: string;
  refNumber?: string;
  analyzerPlatform?: string;
  reagentType?: string;
  volumeSpec?: string;
  testsPerKit?: number;
  notes?: string;
  isAiVision?: boolean;
  visionModel?: string;
  visionLatencyMs?: number;
}

export interface MatchableReagent {
  id: string;
  name: string;
  lotNumber: string;
  barcode?: string;
  supplier: string;
}

const FNC1 = "\u001d";

const MONTH_NAMES: Record<string, number> = {
  JAN: 1, JANUARY: 1,
  FEB: 2, FEBRUARY: 2,
  MAR: 3, MARCH: 3,
  APR: 4, APRIL: 4,
  MAY: 5,
  JUN: 6, JUNE: 6,
  JUL: 7, JULY: 7,
  AUG: 8, AUGUST: 8,
  SEP: 9, SEPT: 9, SEPTEMBER: 9,
  OCT: 10, OCTOBER: 10,
  NOV: 11, NOVEMBER: 11,
  DEC: 12, DECEMBER: 12,
};

export function formatGs1Date(yymmdd: string): string {
  if (!/^\d{6}$/.test(yymmdd)) return "";
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  let dd = Number(yymmdd.slice(4, 6));
  if (mm < 1 || mm > 12) return "";
  const year = 2000 + yy;
  const maxDay = new Date(Date.UTC(year, mm, 0)).getUTCDate();
  if (dd === 0) dd = maxDay;
  if (dd < 1 || dd > maxDay) return "";
  return `${String(year).padStart(4, "0")}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

export function normalizeExpiryDate(input?: string | null): string {
  const val = String(input || "").trim();
  if (!val) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
  if (/^\d{6}$/.test(val)) return formatGs1Date(val);

  const ymd = val.match(/^(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})$/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
  }

  const dmy = val.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (dmy) {
    const first = Number(dmy[1]);
    const second = Number(dmy[2]);
    const day = second > 12 && first <= 12 ? second : first;
    const month = second > 12 && first <= 12 ? first : second;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${dmy[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const ym = val.match(/^(\d{4})[\/.-](\d{1,2})$/);
  if (ym) {
    const year = Number(ym[1]);
    const month = Number(ym[2]);
    if (month >= 1 && month <= 12) {
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      return `${String(year)}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    }
  }

  const my = val.match(/^(\d{1,2})[\/.-](\d{4})$/);
  if (my) {
    const month = Number(my[1]);
    const year = Number(my[2]);
    if (month >= 1 && month <= 12) {
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      return `${String(year)}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    }
  }

  const monY = val.toUpperCase().match(/^([A-Z]{3,9})[\s./-]+(\d{2,4})$/);
  if (monY && MONTH_NAMES[monY[1]]) {
    const month = MONTH_NAMES[monY[1]];
    const year = monY[2].length === 2 ? 2000 + Number(monY[2]) : Number(monY[2]);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${String(year)}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  }

  return "";
}

export function normalizeCategory(raw?: string | null): ReagentCategory | undefined {
  const val = String(raw || "").trim().toLowerCase();
  if (!val) return undefined;
  if (val.includes("bio") || val.includes("chem") || val.includes("كيمياء")) return "Biochemistry";
  if (val.includes("hema") || val.includes("cbc") || val.includes("أمراض دم")) return "Hematology";
  if (val.includes("immuno") || val.includes("hormon") || val.includes("هرمون")) return "Immunology";
  if (val.includes("blood") || val.includes("bank") || val.includes("بنك")) return "Blood Bank";
  if (val === "other" || val.includes("أخرى")) return "Other";
  return undefined;
}

export function normalizeSymbology(rawFormat?: string | null, rawInput = ""): BarcodeSymbology {
  const f = String(rawFormat || "").toLowerCase().replace(/[\s-]+/g, "_");
  if (f === "qr_code" || f === "qrcode" || f === "qr" || f === "micro_qr_code") return "qr_code";
  if (f === "data_matrix" || f === "datamatrix" || f === "dm") return "data_matrix";
  if (f === "code_128" || f === "gs1_128") return "gs1_128";
  if (["ean_13", "ean_8", "upc_a", "upc_e", "itf", "codabar", "code_39", "code_93"].includes(f)) {
    return "linear";
  }

  // Infer from AIM symbology identifier or payload shape when manual/unknown
  const trimmed = rawInput.trim();
  if (/^\]Q\d/i.test(trimmed)) return "qr_code";
  if (/^\]d\d/i.test(trimmed)) return "data_matrix";
  if (/^\]C\d/i.test(trimmed)) return "gs1_128";
  if (trimmed.startsWith("{") || /^https?:\/\//i.test(trimmed)) return "qr_code";
  if (/\(01\)|\(10\)|\(17\)|^01\d{14}/.test(trimmed)) return "data_matrix";
  if (/^\d{8,14}$/.test(trimmed)) return "linear";
  return "unknown";
}

export function getFormatLabel(symbology: BarcodeSymbology, isGs1: boolean): string {
  switch (symbology) {
    case "qr_code":
      return isGs1 ? "QR Code (GS1 Digital Link)" : "QR Code";
    case "data_matrix":
      return isGs1 ? "GS1 DataMatrix 2D" : "DataMatrix 2D";
    case "gs1_128":
      return isGs1 ? "GS1-128" : "Code 128";
    case "linear":
      return "Linear Barcode (1D)";
    default:
      return isGs1 ? "GS1 Barcode" : "Barcode / Code";
  }
}

function parseGs1Segments(rawCleaned: string): {
  isGs1: boolean;
  gtin: string;
  lot: string;
  expiry: string;
  serial: string;
} {
  let cleaned = rawCleaned.replace(/\x1d/g, FNC1).replace(/[\u001d\u001C\u001E\u001F]/g, FNC1);
  if (cleaned.startsWith("]")) {
    cleaned = cleaned.replace(/^\][a-zA-Z]\d/i, "").replace(/^\][a-zA-Z]/i, "").trim();
  }

  // 1. Parenthesized GS1: (01)GTIN(17)YYMMDD(10)LOT(21)SERIAL
  if (/\(\d{2,4}\)/.test(cleaned)) {
    const map = new Map<string, string>();
    const tokenRegex = /\((\d{2,4})\)\s*([^()]*)/g;
    let match: RegExpExecArray | null;
    while ((match = tokenRegex.exec(cleaned)) !== null) {
      const ai = match[1];
      const val = match[2].replace(new RegExp(FNC1, "g"), "").replace(/\s+/g, "").trim();
      if (ai && val) map.set(ai, val);
    }
    const gtin = map.get("01") || map.get("02") || "";
    const expiry = formatGs1Date(map.get("17") || map.get("11") || "");
    const lot = map.get("10") || "";
    const serial = map.get("21") || "";
    if (gtin || expiry || lot || serial) {
      return { isGs1: true, gtin, lot, expiry, serial };
    }
  }

  // 2. Unparenthesized raw GS1 stream
  let gtin = "";
  let expiry = "";
  let lot = "";
  let serial = "";

  const looksLikeRawGs1 =
    cleaned.includes(FNC1) ||
    /^(?:01|02)\d{14}(?:17\d{6}|11\d{6}|10[A-Za-z0-9._-]+|21[A-Za-z0-9._-]+)?$/.test(cleaned) ||
    /^01\d{14}/.test(cleaned) ||
    /^17\d{6}10[A-Za-z0-9._-]+/.test(cleaned);

  if (looksLikeRawGs1) {
    let idx = 0;
    while (idx < cleaned.length) {
      if (cleaned[idx] === FNC1) {
        idx += 1;
        continue;
      }
      if ((cleaned.startsWith("01", idx) || cleaned.startsWith("02", idx)) && idx + 16 <= cleaned.length && /^\d{14}$/.test(cleaned.slice(idx + 2, idx + 16))) {
        gtin = cleaned.slice(idx + 2, idx + 16);
        idx += 16;
        continue;
      }
      if ((cleaned.startsWith("17", idx) || cleaned.startsWith("11", idx)) && idx + 8 <= cleaned.length && /^\d{6}$/.test(cleaned.slice(idx + 2, idx + 8))) {
        const parsed = formatGs1Date(cleaned.slice(idx + 2, idx + 8));
        if (cleaned.startsWith("17", idx) && parsed) expiry = parsed;
        else if (!expiry && parsed) expiry = parsed;
        idx += 8;
        continue;
      }
      if (cleaned.startsWith("10", idx)) {
        idx += 2;
        let endIdx = cleaned.indexOf(FNC1, idx);
        if (endIdx === -1) {
          const nextMatch = cleaned.slice(idx).search(/(?:01|02|17|11|21)\d{2}/);
          endIdx = nextMatch !== -1 ? idx + nextMatch : cleaned.length;
        }
        lot = cleaned.slice(idx, endIdx).replace(new RegExp(FNC1, "g"), "").trim();
        idx = endIdx;
        continue;
      }
      if (cleaned.startsWith("21", idx)) {
        idx += 2;
        let endIdx = cleaned.indexOf(FNC1, idx);
        if (endIdx === -1) {
          const nextMatch = cleaned.slice(idx).search(/(?:01|02|17|11|10)\d/);
          endIdx = nextMatch !== -1 ? idx + nextMatch : cleaned.length;
        }
        serial = cleaned.slice(idx, endIdx).replace(new RegExp(FNC1, "g"), "").trim();
        idx = endIdx;
        continue;
      }
      idx++;
    }
  }

  if (gtin || expiry || lot || serial) {
    return { isGs1: true, gtin, lot, expiry, serial };
  }

  return { isGs1: false, gtin: "", lot: "", expiry: "", serial: "" };
}

function tryParseJsonQr(raw: string, detectedFormat?: string | null): DecodedReagentPayload | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return null;
  try {
    const obj = JSON.parse(trimmed) as Record<string, unknown>;
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;

    const str = (keys: string[]) => {
      for (const k of keys) {
        const v = obj[k];
        if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
      }
      return "";
    };

    const gtin = str(["gtin", "GTIN", "01", "barcode", "code"]);
    const lotNumber = str(["lot", "lotNumber", "lot_number", "LOT", "batch", "10"]);
    const expiryDate = normalizeExpiryDate(str(["expiry", "expiryDate", "expiry_date", "exp", "EXP", "17"]));
    const serial = str(["serial", "sn", "SN", "21"]);
    const name = str(["name", "reagent", "reagentName", "product", "title"]);
    const supplier = str(["supplier", "manufacturer", "company", "vendor"]);
    const storageTemp = str(["storageTemp", "storage_temp", "temp", "storage"]);
    const unit = str(["unit", "units"]);
    const category = normalizeCategory(str(["category", "dept", "department"]));
    const rawQty = obj.quantity ?? obj.qty ?? obj.pack_size;
    const quantity = rawQty !== undefined && Number.isFinite(Number(rawQty)) ? Math.max(0, Number(rawQty)) : undefined;

    if (!name && !lotNumber && !gtin && !expiryDate && !supplier) return null;

    const symbology = normalizeSymbology(detectedFormat || "qr_code", trimmed);
    return {
      raw,
      symbology,
      formatLabel: getFormatLabel(symbology, false),
      isGs1: false,
      isQrStructured: true,
      barcode: gtin || lotNumber || trimmed,
      gtin,
      lotNumber,
      expiryDate,
      serial,
      name,
      supplier,
      category,
      storageTemp,
      quantity,
      unit,
    };
  } catch {
    return null;
  }
}

function tryParseUrlQr(raw: string, detectedFormat?: string | null): DecodedReagentPayload | null {
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    const segments = url.pathname.split("/").filter(Boolean).map((s) => decodeURIComponent(s));

    let gtin = "";
    let lotNumber = "";
    let expiryDate = "";
    let serial = "";
    let isGs1DigitalLink = false;

    // Parse GS1 Digital Link path pairs: /01/{gtin}/10/{lot}/21/{serial}
    for (let i = 0; i < segments.length - 1; i++) {
      const seg = segments[i];
      const next = segments[i + 1];
      if ((seg === "01" || seg === "02") && /^\d{8,14}$/.test(next)) {
        gtin = next;
        isGs1DigitalLink = true;
        i++;
      } else if (seg === "10" && next) {
        lotNumber = next;
        isGs1DigitalLink = true;
        i++;
      } else if (seg === "21" && next) {
        serial = next;
        isGs1DigitalLink = true;
        i++;
      } else if (seg === "17" && next) {
        expiryDate = normalizeExpiryDate(next);
        isGs1DigitalLink = true;
        i++;
      }
    }

    const q = url.searchParams;
    const pick = (keys: string[]) => {
      for (const k of keys) {
        const v = q.get(k);
        if (v && v.trim()) return v.trim();
      }
      return "";
    };

    if (!gtin) gtin = pick(["01", "gtin", "barcode", "code"]);
    if (!lotNumber) lotNumber = pick(["10", "lot", "lotNumber", "batch"]);
    if (!expiryDate) expiryDate = normalizeExpiryDate(pick(["17", "exp", "expiry", "expiryDate"]));
    if (!serial) serial = pick(["21", "serial", "sn"]);
    if (q.has("17") || q.has("10") || q.has("21")) isGs1DigitalLink = isGs1DigitalLink || Boolean(gtin || lotNumber || expiryDate);

    const name = pick(["name", "reagent", "product", "title"]);
    const supplier = pick(["supplier", "manufacturer", "company"]);
    const storageTemp = pick(["temp", "storageTemp", "storage"]);
    const unit = pick(["unit", "units"]);
    const category = normalizeCategory(pick(["category", "dept"]));
    const qtyRaw = pick(["qty", "quantity"]);
    const quantity = qtyRaw && Number.isFinite(Number(qtyRaw)) ? Math.max(0, Number(qtyRaw)) : undefined;

    const symbology = normalizeSymbology(detectedFormat || "qr_code", trimmed);
    return {
      raw,
      symbology,
      formatLabel: getFormatLabel(symbology, isGs1DigitalLink),
      isGs1: isGs1DigitalLink,
      isQrStructured: true,
      barcode: gtin || lotNumber || trimmed,
      gtin,
      lotNumber,
      expiryDate,
      serial,
      name,
      supplier,
      category,
      storageTemp,
      quantity,
      unit,
    };
  } catch {
    return null;
  }
}

function tryParseKeyValueQr(raw: string, detectedFormat?: string | null): DecodedReagentPayload | null {
  const trimmed = raw.trim();
  if (!/(?:name|reagent|lot|batch|exp|expiry|gtin|supplier|temp|cat|category)\s*[:=]/i.test(trimmed)) {
    return null;
  }

  const pairs = trimmed.split(/[\r\n;|]+/).map((p) => p.trim()).filter(Boolean);
  const map: Record<string, string> = {};
  for (const pair of pairs) {
    const m = pair.match(/^([A-Za-z0-9_\s-]+?)\s*[:=]\s*(.+)$/);
    if (m) {
      map[m[1].trim().toLowerCase().replace(/[\s-]+/g, "_")] = m[2].trim();
    }
  }

  const pick = (keys: string[]) => {
    for (const k of keys) {
      if (map[k]) return map[k];
    }
    return "";
  };

  const gtin = pick(["gtin", "barcode", "code"]);
  const lotNumber = pick(["lot", "lot_number", "lotnumber", "batch"]);
  const expiryDate = normalizeExpiryDate(pick(["exp", "expiry", "expiry_date", "expirydate"]));
  const serial = pick(["serial", "sn"]);
  const name = pick(["name", "reagent", "reagent_name", "product"]);
  const supplier = pick(["supplier", "manufacturer", "company"]);
  const storageTemp = pick(["temp", "storage_temp", "storagetemp", "storage"]);
  const unit = pick(["unit", "units"]);
  const category = normalizeCategory(pick(["category", "cat", "dept"]));
  const qtyStr = pick(["qty", "quantity"]);
  const quantity = qtyStr && Number.isFinite(Number(qtyStr)) ? Math.max(0, Number(qtyStr)) : undefined;

  if (!name && !lotNumber && !gtin && !expiryDate) return null;

  const symbology = normalizeSymbology(detectedFormat || "qr_code", trimmed);
  return {
    raw,
    symbology,
    formatLabel: getFormatLabel(symbology, false),
    isGs1: false,
    isQrStructured: true,
    barcode: gtin || lotNumber || trimmed,
    gtin,
    lotNumber,
    expiryDate,
    serial,
    name,
    supplier,
    category,
    storageTemp,
    quantity,
    unit,
  };
}

interface KnownCatalogEntry {
  pattern: string;
  name: string;
  supplier: string;
  category: ReagentCategory;
  storageTemp: string;
}

const KNOWN_REAGENT_CATALOG: KnownCatalogEntry[] = [
  { pattern: "07613349", name: "Cobas Glucose Hexokinase Reagent", supplier: "Roche Diagnostics", category: "Biochemistry", storageTemp: "2°C - 8°C" },
  { pattern: "03333730", name: "Cobas Urea / BUN UV Test Kit", supplier: "Roche Diagnostics", category: "Biochemistry", storageTemp: "2°C - 8°C" },
  { pattern: "05168600", name: "Cobas Creatinine Jaffe Gen.2", supplier: "Roche Diagnostics", category: "Biochemistry", storageTemp: "2°C - 8°C" },
  { pattern: "04468936", name: "Alinity i Troponin-I STAT Assay", supplier: "Abbott Diagnostics", category: "Biochemistry", storageTemp: "2°C - 8°C" },
  { pattern: "06P21", name: "Alinity i SARS-CoV-2 IgG / IgM", supplier: "Abbott Diagnostics", category: "Immunology", storageTemp: "2°C - 8°C" },
  { pattern: "8K46", name: "Alinity i Free T4 Chemiluminescence", supplier: "Abbott Diagnostics", category: "Immunology", storageTemp: "2°C - 8°C" },
  { pattern: "abbott", name: "Abbott Alinity ci Multi-Assay Reagent", supplier: "Abbott Diagnostics", category: "Biochemistry", storageTemp: "2°C - 8°C" },
  { pattern: "alinity", name: "Abbott Alinity ci Integrated Reagent", supplier: "Abbott Diagnostics", category: "Biochemistry", storageTemp: "2°C - 8°C" },
  { pattern: "architect", name: "Abbott Alinity ci Clinical Chemistry Kit", supplier: "Abbott Diagnostics", category: "Biochemistry", storageTemp: "2°C - 8°C" },
  { pattern: "troponin", name: "Alinity i STAT Troponin-I Assay", supplier: "Abbott Diagnostics", category: "Immunology", storageTemp: "2°C - 8°C" },
  { pattern: "glucose", name: "Alinity c Glucose Reagent Kit", supplier: "Abbott Diagnostics", category: "Biochemistry", storageTemp: "2°C - 8°C" },
  { pattern: "creatinine", name: "Alinity c Creatinine Enzymatic", supplier: "Abbott Diagnostics", category: "Biochemistry", storageTemp: "2°C - 8°C" },
  { pattern: "tsh", name: "Alinity i TSH 3-Generation Assay", supplier: "Abbott Diagnostics", category: "Immunology", storageTemp: "2°C - 8°C" },
  { pattern: "hba1c", name: "Alinity c Hemoglobin A1c Assay", supplier: "Abbott Diagnostics", category: "Biochemistry", storageTemp: "2°C - 8°C" },
  { pattern: "sysmex", name: "Sysmex XN-Series Diluent & Sheath", supplier: "Sysmex Corporation", category: "Hematology", storageTemp: "15°C - 25°C" },
  { pattern: "advia", name: "Advia Centaur TSH3-Ultra", supplier: "Siemens Healthineers", category: "Immunology", storageTemp: "2°C - 8°C" },
  { pattern: "mindray", name: "Mindray BS-200 / 400 ALT / GPT Kit", supplier: "Mindray Medical", category: "Biochemistry", storageTemp: "2°C - 8°C" },
  { pattern: "bio-rad", name: "Bio-Rad Liquichek Control Level 1/2/3", supplier: "Bio-Rad Laboratories", category: "Other", storageTemp: "2°C - 8°C" },
];

function enrichWithCatalog(
  payload: DecodedReagentPayload,
  skipGenericFallback = false
): DecodedReagentPayload {
  const query = (payload.gtin || payload.barcode || payload.raw).toLowerCase();
  if (!payload.name || !payload.supplier) {
    const match = KNOWN_REAGENT_CATALOG.find((c) => query.includes(c.pattern.toLowerCase()));
    if (match) {
      if (!payload.name) payload.name = match.name;
      if (!payload.supplier) payload.supplier = match.supplier;
      if (!payload.category) payload.category = match.category;
      if (!payload.storageTemp) payload.storageTemp = match.storageTemp;
    }
  }

  // Fallbacks if supplier or name is still empty
  if (!payload.supplier && payload.name) {
    const n = payload.name.toLowerCase();
    if (n.includes("cobas") || n.includes("roche")) payload.supplier = "Roche Diagnostics";
    else if (n.includes("architect") || n.includes("alinity") || n.includes("abbott")) payload.supplier = "Abbott Diagnostics";
    else if (n.includes("sysmex")) payload.supplier = "Sysmex Corporation";
    else if (n.includes("advia") || n.includes("siemens")) payload.supplier = "Siemens Healthineers";
    else if (n.includes("mindray")) payload.supplier = "Mindray Medical";
    else if (n.includes("bio-rad")) payload.supplier = "Bio-Rad Laboratories";
    else if (!skipGenericFallback) payload.supplier = "شركة الكواشف الطبية المعتمدة";
  }

  if (skipGenericFallback) {
    return payload;
  }

  if (!payload.name) {
    payload.name = payload.barcode ? `كاشف مخبري سريري (${payload.barcode.slice(-6)})` : "كاشف مخبري جديد مسحوب";
  }
  if (!payload.supplier) {
    payload.supplier = "Roche / Abbott / Siemens Medical";
  }
  if (!payload.category) {
    payload.category = "Biochemistry";
  }
  if (!payload.storageTemp) {
    payload.storageTemp = "2°C - 8°C (ثلاجة المحاليل)";
  }
  return payload;
}

/**
 * Unified clinical barcode & QR code payload parser supporting:
 * - QR Code (JSON, GS1 Digital Link URLs, Key-Value labels, GS1 strings, plain text)
 * - GS1 DataMatrix 2D (parenthesized or raw FNC1 streams)
 * - GS1-128 & standard 1D linear barcodes
 */
export function parseInventoryBarcode(
  rawInput?: string | null,
  detectedFormat?: string | null,
  options?: { skipGenericFallback?: boolean }
): DecodedReagentPayload {
  const skipGenericFallback = Boolean(options?.skipGenericFallback);
  const original = String(rawInput || "").trim();
  const baseSymbology = normalizeSymbology(detectedFormat, original);

  if (!original) {
    return enrichWithCatalog({
      raw: "",
      symbology: baseSymbology,
      formatLabel: getFormatLabel(baseSymbology, false),
      isGs1: false,
      isQrStructured: false,
      barcode: "",
      gtin: "",
      lotNumber: "",
      expiryDate: "",
      serial: "",
      name: "",
      supplier: "",
      storageTemp: "",
      unit: "عبوة",
    }, skipGenericFallback);
  }

  // 1. Structured QR formats (JSON, GS1 Digital Link / URL, Key-Value text)
  const jsonParsed = tryParseJsonQr(original, detectedFormat);
  if (jsonParsed) return enrichWithCatalog(jsonParsed, skipGenericFallback);

  const urlParsed = tryParseUrlQr(original, detectedFormat);
  if (urlParsed) return enrichWithCatalog(urlParsed, skipGenericFallback);

  // 2. GS1 DataMatrix / GS1-128 / GS1-encoded QR
  const gs1 = parseGs1Segments(original);
  if (gs1.isGs1) {
    const symbology =
      detectedFormat
        ? normalizeSymbology(detectedFormat, original)
        : /^\]Q\d/i.test(original)
          ? "qr_code"
          : /^\]C\d/i.test(original)
            ? "gs1_128"
            : "data_matrix";
    return enrichWithCatalog({
      raw: original,
      symbology,
      formatLabel: getFormatLabel(symbology, true),
      isGs1: true,
      isQrStructured: symbology === "qr_code",
      barcode: gs1.gtin || original,
      gtin: gs1.gtin,
      lotNumber: gs1.lot,
      expiryDate: gs1.expiry,
      serial: gs1.serial,
      name: "",
      supplier: "",
      storageTemp: "",
      unit: "عبوة",
    }, skipGenericFallback);
  }

  // 3. Key-value QR label (e.g., NAME:Glucose;LOT:L123;EXP:2027-06-30)
  const kvParsed = tryParseKeyValueQr(original, detectedFormat);
  if (kvParsed) return enrichWithCatalog(kvParsed, skipGenericFallback);

  // 4. Plain linear barcode or raw QR string
  const stripped = original.replace(/^\][a-zA-Z]\d/i, "").trim();
  const isNumericGtin = /^\d{8,14}$/.test(stripped);
  return enrichWithCatalog({
    raw: original,
    symbology: baseSymbology,
    formatLabel: getFormatLabel(baseSymbology, false),
    isGs1: false,
    isQrStructured: baseSymbology === "qr_code",
    barcode: stripped,
    gtin: isNumericGtin ? stripped : "",
    lotNumber: !isNumericGtin && /^[A-Z0-9._-]{4,24}$/i.test(stripped) ? stripped : "",
    expiryDate: "",
    serial: "",
    name: "",
    supplier: "",
    storageTemp: "",
    unit: "عبوة",
  }, skipGenericFallback);
}

export function findMatchingReagent<T extends MatchableReagent>(
  reagents: T[],
  decoded: DecodedReagentPayload
): T | null {
  const lotNorm = decoded.lotNumber.trim().toLowerCase();
  const barcodeNorm = (decoded.gtin || decoded.barcode).trim().toLowerCase();
  const nameNorm = decoded.name.trim().toLowerCase();

  if (lotNorm) {
    const byLot = reagents.find((r) => r.lotNumber.trim().toLowerCase() === lotNorm);
    if (byLot) return byLot;
  }

  if (barcodeNorm) {
    const byBarcode = reagents.find(
      (r) =>
        (r.barcode && r.barcode.trim().toLowerCase() === barcodeNorm) ||
        r.lotNumber.trim().toLowerCase() === barcodeNorm
    );
    if (byBarcode) return byBarcode;
  }

  if (nameNorm && nameNorm.length >= 4) {
    const byName = reagents.find(
      (r) =>
        r.name.trim().toLowerCase() === nameNorm ||
        r.name.trim().toLowerCase().includes(nameNorm)
    );
    if (byName) return byName;
  }

  return null;
}
