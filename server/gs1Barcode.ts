export interface ParsedBarcodeResult {
  raw: string;
  isGs1: boolean;
  barcode: string;
  gtin: string;
  lot: string;
  expiry: string;
  serial: string;
  ref?: string;
}

const FNC1 = "\u001d";

function formatGs1YyMmDd(yymmdd: string): string {
  if (!/^\d{6}$/.test(yymmdd)) return "";
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  let dd = Number(yymmdd.slice(4, 6));
  if (mm < 1 || mm > 12) return "";
  const year = 2000 + yy;
  if (dd === 0) {
    dd = new Date(Date.UTC(year, mm, 0)).getUTCDate();
  }
  const maxDay = new Date(Date.UTC(year, mm, 0)).getUTCDate();
  if (dd < 1 || dd > maxDay) return "";
  return `${String(year).padStart(4, "0")}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

function isValidGs1Date6(sixDigits: string): boolean {
  return Boolean(formatGs1YyMmDd(sixDigits));
}

function formatJulianYyJjj(yyjjj: string): string {
  if (!/^\d{5}$/.test(yyjjj)) return "";
  const year = 2000 + Number(yyjjj.slice(0, 2));
  const jjj = Number(yyjjj.slice(2, 5));
  if (jjj < 1 || jjj > 366) return "";
  const d = new Date(Date.UTC(year, 0, jjj));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

const INVALID_LOT_PLACEHOLDERS = new Set([
  "",
  "-",
  "--",
  "N/A",
  "NA",
  "NONE",
  "NULL",
  "UNKNOWN",
  "LOT",
  "BATCH",
  "REF",
  "LIST",
  "LN",
  "SN",
  "EXP",
  "MFG",
  "GTIN",
  "IVD",
]);

export function cleanLotNumber(raw?: string | null): string {
  let s = String(raw || "").trim();
  if (!s) return "";
  s = s
    .replace(/[\u001c-\u001f]/g, "")
    .replace(
      /^(?:[\[\(\{\|]\s*(?:LOT|L0T|1OT|LDT|BATCH|CH-?B|10)\s*[\]\)\}\|]\s*[:.#=\-]?|(?:LOT|L0T|1OT|LDT|BATCH|CH-?B)(?:\s*(?:NO\.?|NUM\.?|NUMBER|#))?(?:\s*[:.#=\-]\s*|\s+))/i,
      ""
    )
    .replace(/^[\s:;#=\-\[\(\|]+/, "")
    .replace(/[\s,;:\]\)\|]+$/, "")
    .trim();

  if (!s || s.length < 2 || s.length > 24) return "";
  const upper = s.toUpperCase();
  if (INVALID_LOT_PLACEHOLDERS.has(upper)) return "";
  // Reject ISO dates mistakenly placed in LOT
  if (/^20\d{2}[-/.]\d{1,2}(?:[-/.]\d{1,2})?$/.test(s)) return "";
  return s;
}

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

export function normalizeIsoDate(input?: string | null): string {
  const val = String(input || "").trim();
  if (!val) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
  if (/^\d{6}$/.test(val)) return formatGs1YyMmDd(val);
  const ymdSlash = val.match(/^(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})$/);
  if (ymdSlash) {
    return `${ymdSlash[1]}-${ymdSlash[2].padStart(2, "0")}-${ymdSlash[3].padStart(2, "0")}`;
  }
  const dmySlash = val.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (dmySlash) {
    const first = Number(dmySlash[1]);
    const second = Number(dmySlash[2]);
    const day = second > 12 && first <= 12 ? second : first;
    const month = second > 12 && first <= 12 ? first : second;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${dmySlash[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  const dmyTwoYr = val.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2})$/);
  if (dmyTwoYr) {
    const day = Number(dmyTwoYr[1]);
    const month = Number(dmyTwoYr[2]);
    const year = 2000 + Number(dmyTwoYr[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  const ymOnly = val.match(/^(\d{4})[\/.-](\d{1,2})$/);
  if (ymOnly) {
    const year = Number(ymOnly[1]);
    const month = Number(ymOnly[2]);
    if (month >= 1 && month <= 12) {
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      return `${String(year)}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    }
  }
  const myOnly = val.match(/^(\d{1,2})[\/.-](\d{4})$/);
  if (myOnly) {
    const month = Number(myOnly[1]);
    const year = Number(myOnly[2]);
    if (month >= 1 && month <= 12) {
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      return `${String(year)}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    }
  }
  const dMonY = val.toUpperCase().match(/^(\d{1,2})[\s.-]+([A-Z]{3,9})[\s.-]+(\d{2,4})$/);
  if (dMonY && MONTH_NAMES[dMonY[2]]) {
    const month = MONTH_NAMES[dMonY[2]];
    const day = Number(dMonY[1]);
    const year = dMonY[3].length === 2 ? 2000 + Number(dMonY[3]) : Number(dMonY[3]);
    if (day >= 1 && day <= 31) {
      return `${String(year)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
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

function findNextUnparenthesizedAiBoundary(str: string, startIdx: number, currentAi: string): number {
  const fncIdx = str.indexOf(FNC1, startIdx);
  if (fncIdx !== -1) return fncIdx;

  // Scan forward for a high-confidence subsequent GS1 AI boundary when FNC1 was stripped
  const minValLen = currentAi === "30" || currentAi === "37" ? 1 : 3;
  for (let p = startIdx + minValLen; p < str.length - 1; p++) {
    const two = str.slice(p, p + 2);
    const three = str.slice(p, p + 3);
    // Fixed 14-digit GTIN
    if ((two === "01" || two === "02") && p + 16 <= str.length && /^\d{14}$/.test(str.slice(p + 2, p + 16))) {
      return p;
    }
    // Fixed 6-digit GS1 dates (EXP 17, Best-Before 15, MFG 11, Pack 13)
    if (
      (two === "17" || two === "15" || two === "11" || two === "13") &&
      p + 8 <= str.length &&
      isValidGs1Date6(str.slice(p + 2, p + 8))
    ) {
      return p;
    }
    // AI 240/241 Additional Product ID (e.g. Abbott Alinity REF 07P5520)
    if (
      currentAi !== "240" &&
      currentAi !== "241" &&
      (three === "240" || three === "241") &&
      p + 7 <= str.length &&
      /^(?:0\d[A-Z]\d{2,5}|[A-Z0-9]{4,10})/.test(str.slice(p + 3))
    ) {
      return p;
    }
    // AI 10 (LOT) following a variable field like 240/30/21/91 (strong Abbott Alinity pattern)
    if (currentAi !== "10" && two === "10" && p + 6 <= str.length) {
      const rest = str.slice(p + 2);
      if (/^\d{5}[A-Z]{2}\d{2}/.test(rest) || (currentAi === "240" && /^[A-Z0-9]{4,16}$/.test(rest))) {
        return p;
      }
    }
  }
  return str.length;
}

function tryParseSpaceSeparatedGs1(cleaned: string, original: string): ParsedBarcodeResult | null {
  if (!/\s/.test(cleaned)) return null;
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length < 4) return null;

  let gtin = "";
  let expiry = "";
  let lot = "";
  let serial = "";
  let refCode = "";
  let matchedAis = 0;

  for (let i = 0; i < tokens.length - 1; i++) {
    const ai = tokens[i];
    const val = tokens[i + 1];
    if ((ai === "01" || ai === "02") && /^\d{13,14}$/.test(val)) {
      gtin = val.length === 13 ? "0" + val : val;
      matchedAis++;
      i++;
    } else if ((ai === "17" || ai === "15") && isValidGs1Date6(val)) {
      expiry = formatGs1YyMmDd(val);
      matchedAis++;
      i++;
    } else if ((ai === "11" || ai === "13" || ai === "12" || ai === "16") && isValidGs1Date6(val)) {
      matchedAis++;
      i++;
    } else if (ai === "10" && val.length >= 2 && val.length <= 20) {
      lot = cleanLotNumber(val);
      if (lot) matchedAis++;
      i++;
    } else if (ai === "21" && val.length >= 1) {
      serial = val;
      matchedAis++;
      i++;
    } else if ((ai === "240" || ai === "241") && val.length >= 3) {
      refCode = val;
      matchedAis++;
      i++;
    } else if ((ai === "30" || ai === "37") && /^\d{1,8}$/.test(val)) {
      matchedAis++;
      i++;
    }
  }

  if (matchedAis >= 2 && (gtin || expiry || lot || serial)) {
    return {
      raw: original,
      isGs1: true,
      barcode: gtin || refCode || original,
      gtin,
      lot,
      expiry,
      serial,
      ref: refCode,
    };
  }
  return null;
}

function tryParseHibcBarcode(cleaned: string, original: string): ParsedBarcodeResult | null {
  // HIBC Secondary or Combined (+LICPCN/$$3YYMMDDLOT or $$5YYJJJLOT or $$+LOT)
  if (!cleaned.includes("$$") && !cleaned.startsWith("+")) return null;
  let primaryCode = "";
  let secondaryPart = cleaned;

  if (cleaned.startsWith("+")) {
    const slashIdx = cleaned.indexOf("/");
    if (slashIdx !== -1) {
      primaryCode = cleaned.slice(1, slashIdx).trim();
      secondaryPart = cleaned.slice(slashIdx + 1).trim();
    }
  }

  const secMatch = secondaryPart.match(/\$\$(?:([23567])|(\+))(.+)$/);
  if (!secMatch) return null;

  const flag = secMatch[1] || secMatch[2];
  // Strip trailing HIBC check char (last 1 char if combined/secondary length > 2)
  let body = secMatch[3].trim();
  if (body.length > 2) {
    // Only strip trailing check character when payload ends with standard HIBC mod-43 char and doesn't break Abbott 9-char lot
    const withoutCheck = body.slice(0, -1);
    if (flag === "3" && /^\d{6}[A-Z0-9]{4,}$/.test(withoutCheck)) {
      body = withoutCheck;
    } else if (flag === "5" && /^\d{5}[A-Z0-9]{4,}$/.test(withoutCheck)) {
      body = withoutCheck;
    } else if (flag === "+" && /^[A-Z0-9]{4,}$/.test(withoutCheck)) {
      body = withoutCheck;
    }
  }

  let expiry = "";
  let lot = "";
  if (flag === "3" && body.length >= 6 && isValidGs1Date6(body.slice(0, 6))) {
    expiry = formatGs1YyMmDd(body.slice(0, 6));
    lot = cleanLotNumber(body.slice(6));
  } else if (flag === "5" && body.length >= 5) {
    expiry = formatJulianYyJjj(body.slice(0, 5));
    lot = cleanLotNumber(body.slice(5));
  } else if (flag === "2" && body.length >= 6) {
    const mm = body.slice(0, 2);
    const dd = body.slice(2, 4);
    const yy = body.slice(4, 6);
    expiry = formatGs1YyMmDd(yy + mm + dd);
    lot = cleanLotNumber(body.slice(6));
  } else if (flag === "+") {
    lot = cleanLotNumber(body);
  }

  if (lot || expiry) {
    return {
      raw: original,
      isGs1: false,
      barcode: primaryCode || original,
      gtin: "",
      lot,
      expiry,
      serial: "",
    };
  }
  return null;
}

export function parseGs1Barcode(rawInput?: string | null): ParsedBarcodeResult {
  const original = String(rawInput || "").trim();
  const empty: ParsedBarcodeResult = {
    raw: original,
    isGs1: false,
    barcode: "",
    gtin: "",
    lot: "",
    expiry: "",
    serial: "",
  };
  if (!original) return empty;

  let cleaned = original
    .replace(/<GS>|\[GS\]|\{GS\}|\\x1d|\\u001d/gi, FNC1)
    .replace(/\x1d/g, FNC1)
    .replace(/[\u001c\u001d\u001e\u001f]/g, FNC1);
  if (cleaned.startsWith("]")) {
    cleaned = cleaned.replace(/^\][a-zA-Z]\d/i, "").replace(/^\][a-zA-Z]/i, "").trim();
  }
  // Strip leading FNC1 emitted by some DataMatrix scanners
  while (cleaned.startsWith(FNC1)) {
    cleaned = cleaned.slice(1);
  }

  // 1. Parenthesized GS1 (e.g. (01)00380740112345(17)271231(10)52418UD00)
  if (/\(\d{2,4}\)/.test(cleaned)) {
    const map = new Map<string, string>();
    const tokenRegex = /\((\d{2,4})\)\s*([^()]*)/g;
    let match: RegExpExecArray | null;
    while ((match = tokenRegex.exec(cleaned)) !== null) {
      const ai = match[1];
      const val = match[2].replace(new RegExp(FNC1, "g"), "").replace(/\s+/g, "").trim();
      if (ai && val && !map.has(ai)) map.set(ai, val);
    }
    const gtin = map.get("01") || map.get("02") || "";
    const refCode = map.get("240") || map.get("241") || "";
    const expiry = formatGs1YyMmDd(map.get("17") || map.get("15") || "");
    const lot = cleanLotNumber(map.get("10") || "");
    const serial = map.get("21") || "";
    if (gtin || refCode || expiry || lot || serial) {
      return {
        raw: original,
        isGs1: true,
        barcode: gtin || refCode || original,
        gtin,
        lot,
        expiry,
        serial,
        ref: refCode,
      };
    }
  }

  // 1b. Space-separated GS1 HRI printed under Abbott Alinity barcodes
  const spacedGs1 = tryParseSpaceSeparatedGs1(cleaned, original);
  if (spacedGs1) return spacedGs1;

  // 1c. HIBC secondary/combined IVD barcode
  const hibc = tryParseHibcBarcode(cleaned, original);
  if (hibc) return hibc;

  // 2. Unparenthesized GS1 DataMatrix / GS1-128 stream (Sequential AI parser)
  // Supports Abbott Alinity AIs: 01, 02, 11, 13, 15, 17, 10, 20, 21, 30, 37, 240, 241, 250, 90-99
  let gtin = "";
  let refCode = "";
  let expiry = "";
  let lot = "";
  let serial = "";
  let hasKnownAi = false;

  // Remove stray spaces inside compact unparenthesized streams only when starting with a GS1 AI
  const stream = /^(?:01|02|17|15|11|10|240|241)/.test(cleaned)
    ? cleaned.replace(/[ \t]+/g, "")
    : cleaned;

  let idx = 0;
  let guard = 0;
  while (idx < stream.length && guard < 80) {
    guard++;
    if (stream[idx] === FNC1) {
      idx++;
      continue;
    }

    const ai2 = stream.slice(idx, idx + 2);
    const ai3 = stream.slice(idx, idx + 3);

    // Fixed-length 14-digit GTIN (01 / 02)
    if ((ai2 === "01" || ai2 === "02") && idx + 16 <= stream.length && /^\d{14}$/.test(stream.slice(idx + 2, idx + 16))) {
      gtin = stream.slice(idx + 2, idx + 16);
      hasKnownAi = true;
      idx += 16;
      continue;
    }

    // Fixed-length 6-digit Expiry / Best-before (17 / 15)
    if ((ai2 === "17" || ai2 === "15") && idx + 8 <= stream.length && isValidGs1Date6(stream.slice(idx + 2, idx + 8))) {
      if (!expiry) expiry = formatGs1YyMmDd(stream.slice(idx + 2, idx + 8));
      hasKnownAi = true;
      idx += 8;
      continue;
    }

    // Fixed-length 6-digit Production/Packaging dates (11 / 12 / 13 / 16) — parse & advance WITHOUT assigning to expiry!
    if (
      (ai2 === "11" || ai2 === "12" || ai2 === "13" || ai2 === "16") &&
      idx + 8 <= stream.length &&
      isValidGs1Date6(stream.slice(idx + 2, idx + 8))
    ) {
      hasKnownAi = true;
      idx += 8;
      continue;
    }

    // Fixed-length 2-digit Variant (20)
    if (ai2 === "20" && hasKnownAi && idx + 4 <= stream.length && /^\d{2}$/.test(stream.slice(idx + 2, idx + 4))) {
      idx += 4;
      continue;
    }

    // Variable-length AI 10 (Batch / LOT Number)
    if (ai2 === "10" && (hasKnownAi || stream.length >= 6)) {
      const valStart = idx + 2;
      const endIdx = findNextUnparenthesizedAiBoundary(stream, valStart, "10");
      const rawLot = stream.slice(valStart, endIdx).replace(new RegExp(FNC1, "g"), "").trim();
      const cleanedLot = cleanLotNumber(rawLot);
      if (cleanedLot) {
        lot = cleanedLot;
        hasKnownAi = true;
      }
      idx = endIdx;
      continue;
    }

    // Variable-length AI 21 (Serial Number)
    if (ai2 === "21" && hasKnownAi) {
      const valStart = idx + 2;
      const endIdx = findNextUnparenthesizedAiBoundary(stream, valStart, "21");
      serial = stream.slice(valStart, endIdx).replace(new RegExp(FNC1, "g"), "").trim();
      idx = endIdx;
      continue;
    }

    // Variable-length AI 240 / 241 / 242 / 243 / 250 / 251 (Abbott Alinity REF / Additional Product ID)
    if (
      (ai3 === "240" || ai3 === "241" || ai3 === "242" || ai3 === "243" || ai3 === "250" || ai3 === "251") &&
      (hasKnownAi || stream.includes(FNC1))
    ) {
      const valStart = idx + 3;
      const endIdx = findNextUnparenthesizedAiBoundary(stream, valStart, ai3);
      const val = stream.slice(valStart, endIdx).replace(new RegExp(FNC1, "g"), "").trim();
      if ((ai3 === "240" || ai3 === "241") && !refCode && val) {
        refCode = val;
      }
      hasKnownAi = true;
      idx = endIdx;
      continue;
    }

    // Variable-length AI 30 / 37 (Count of items) and 90-99 (Abbott internal AIs)
    if (
      hasKnownAi &&
      (ai2 === "30" || ai2 === "37" || (/^9\d$/.test(ai2)))
    ) {
      const valStart = idx + 2;
      const endIdx = findNextUnparenthesizedAiBoundary(stream, valStart, ai2);
      idx = endIdx;
      continue;
    }

    // Legacy Abbott DataMatrix variant where LOT immediately follows 01+14-digit GTIN without explicit "10" prefix (e.g. ]d20100884999038110LOT9921A\u001d17280200)
    if (gtin && !lot) {
      const endIdx = findNextUnparenthesizedAiBoundary(stream, idx, "10");
      const rawImplicit = stream.slice(idx, endIdx).replace(new RegExp(FNC1, "g"), "").trim();
      if (rawImplicit) {
        lot = rawImplicit;
        idx = endIdx;
        continue;
      }
    }

    // If we haven't matched any GS1 AI at all, stop scanning plain barcodes
    if (!hasKnownAi) break;
    idx++;
  }

  if (gtin || refCode || expiry || lot || serial) {
    return {
      raw: original,
      isGs1: true,
      barcode: gtin || refCode || original,
      gtin,
      lot,
      expiry,
      serial,
      ref: refCode,
    };
  }

  // 3. Plain linear or 2D code
  return {
    raw: original,
    isGs1: false,
    barcode: cleaned,
    gtin: /^\d{8,14}$/.test(cleaned) ? cleaned : "",
    lot: "",
    expiry: "",
    serial: "",
  };
}
