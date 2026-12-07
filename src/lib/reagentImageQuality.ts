export type FrameQualityStatus = "sharp" | "blurry" | "dark" | "glare";

export interface FrameQualityAssessment {
  score: number;
  sharpness: number;
  meanBrightness: number;
  glareRatio: number;
  status: FrameQualityStatus;
  arabicHint: string;
  shouldSuggestTorch: boolean;
}

const MONTH_NAME_MAP: Record<string, number> = {
  JAN: 1,
  JANUARY: 1,
  FEB: 2,
  FEBRUARY: 2,
  MAR: 3,
  MARCH: 3,
  APR: 4,
  APRIL: 4,
  MAY: 5,
  JUN: 6,
  JUNE: 6,
  JUL: 7,
  JULY: 7,
  AUG: 8,
  AUGUST: 8,
  SEP: 9,
  SEPT: 9,
  SEPTEMBER: 9,
  OCT: 10,
  OCTOBER: 10,
  NOV: 11,
  NOVEMBER: 11,
  DEC: 12,
  DECEMBER: 12,
};

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function expandTwoDigitYear(yy: number): number {
  return yy >= 70 ? 1900 + yy : 2000 + yy;
}

/**
 * Normalizes diverse clinical reagent expiry formats printed on worldwide labels:
 * - YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD
 * - YYYY-MM / YYYY/MM -> last day of month
 * - MM/YYYY / MM-YYYY / MM.YYYY -> last day of month
 * - MM/YY / MM-YY -> last day of month
 * - DD.MM.YYYY / DD/MM/YYYY / DD-MM-YYYY
 * - JUN 2027 / 30 JUN 2027 / 2027 AUG / 2027-JUN-15
 */
export function normalizeFlexibleExpiryDate(raw?: string | null): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/^(?:EXP(?:IRY)?|USE\s*BY|BEST\s*BEFORE|VALID\s*UNTIL|⌛)\s*[:#=\-\/]?\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";

  // 1. YYYY-MM-DD (or / or .)
  let m = cleaned.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (y >= 2000 && y <= 2099 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(mo)}-${pad2(Math.min(d, lastDayOfMonth(y, mo)))}`;
    }
  }

  // 2. YYYY-MM (or / or .)
  m = cleaned.match(/^(\d{4})[-/.](\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    if (y >= 2000 && y <= 2099 && mo >= 1 && mo <= 12) {
      return `${y}-${pad2(mo)}-${pad2(lastDayOfMonth(y, mo))}`;
    }
  }

  // 3. DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY
  m = cleaned.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    if (y >= 2000 && y <= 2099) {
      const mo = b <= 12 ? b : a <= 12 ? a : 0;
      const d = b <= 12 ? a : b;
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        return `${y}-${pad2(mo)}-${pad2(Math.min(d, lastDayOfMonth(y, mo)))}`;
      }
    }
  }

  // 4. MM/YYYY or MM-YYYY or MM.YYYY
  m = cleaned.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (m) {
    const mo = Number(m[1]);
    const y = Number(m[2]);
    if (y >= 2000 && y <= 2099 && mo >= 1 && mo <= 12) {
      return `${y}-${pad2(mo)}-${pad2(lastDayOfMonth(y, mo))}`;
    }
  }

  // 5. MM/YY or MM-YY
  m = cleaned.match(/^(\d{1,2})[-/.](\d{2})$/);
  if (m) {
    const mo = Number(m[1]);
    const y = expandTwoDigitYear(Number(m[2]));
    if (mo >= 1 && mo <= 12) {
      return `${y}-${pad2(mo)}-${pad2(lastDayOfMonth(y, mo))}`;
    }
  }

  // 6. Named months: "30 JUN 2027", "JUN 2027", "2027 AUG", "2027-JUN-15"
  const upper = cleaned.toUpperCase();
  m = upper.match(/^(\d{1,2})[\s\-/.]+([A-Z]{3,9})[\s\-/.]+(\d{2,4})$/);
  if (m && MONTH_NAME_MAP[m[2]]) {
    const d = Number(m[1]);
    const mo = MONTH_NAME_MAP[m[2]];
    const y = m[3].length === 2 ? expandTwoDigitYear(Number(m[3])) : Number(m[3]);
    if (y >= 2000 && y <= 2099 && d >= 1 && d <= 31) {
      return `${y}-${pad2(mo)}-${pad2(Math.min(d, lastDayOfMonth(y, mo)))}`;
    }
  }

  m = upper.match(/^([A-Z]{3,9})[\s\-/.]+(\d{2,4})$/);
  if (m && MONTH_NAME_MAP[m[1]]) {
    const mo = MONTH_NAME_MAP[m[1]];
    const y = m[2].length === 2 ? expandTwoDigitYear(Number(m[2])) : Number(m[2]);
    if (y >= 2000 && y <= 2099) {
      return `${y}-${pad2(mo)}-${pad2(lastDayOfMonth(y, mo))}`;
    }
  }

  m = upper.match(/^(\d{4})[\s\-/.]+([A-Z]{3,9})(?:[\s\-/.]+(\d{1,2}))?$/);
  if (m && MONTH_NAME_MAP[m[2]]) {
    const y = Number(m[1]);
    const mo = MONTH_NAME_MAP[m[2]];
    const d = m[3] ? Math.min(Number(m[3]), lastDayOfMonth(y, mo)) : lastDayOfMonth(y, mo);
    if (y >= 2000 && y <= 2099 && d >= 1) {
      return `${y}-${pad2(mo)}-${pad2(d)}`;
    }
  }

  return "";
}

/**
 * Evaluates frame brightness, specular glare, and Laplacian edge sharpness
 * from a grayscale luminance buffer (central ROI focus for reagent labels).
 */
export function assessReagentFrameQuality(
  luma: Uint8Array,
  width: number,
  height: number
): FrameQualityAssessment {
  if (!luma || width < 8 || height < 8 || luma.length < width * height) {
    return {
      score: 50,
      sharpness: 0,
      meanBrightness: 128,
      glareRatio: 0,
      status: "sharp",
      arabicHint: "وجّه الكاميرا نحو ملصق المحلول",
      shouldSuggestTorch: false,
    };
  }

  // Focus on central 70% ROI where the reagent label is framed
  const x0 = Math.max(1, Math.floor(width * 0.15));
  const x1 = Math.min(width - 2, Math.floor(width * 0.85));
  const y0 = Math.max(1, Math.floor(height * 0.15));
  const y1 = Math.min(height - 2, Math.floor(height * 0.85));

  let count = 0;
  let sumLuma = 0;
  let glareCount = 0;
  let sumLapSigned = 0;
  let sumLapSq = 0;

  for (let y = y0; y <= y1; y++) {
    const row = y * width;
    for (let x = x0; x <= x1; x++) {
      const idx = row + x;
      const center = luma[idx];
      sumLuma += center;
      if (center >= 245) glareCount++;

      // 4-neighbor discrete Laplacian
      const lap =
        luma[idx - 1] +
        luma[idx + 1] +
        luma[idx - width] +
        luma[idx + width] -
        4 * center;
      sumLapSigned += lap;
      sumLapSq += lap * lap;
      count++;
    }
  }

  if (count === 0) {
    return {
      score: 50,
      sharpness: 0,
      meanBrightness: 128,
      glareRatio: 0,
      status: "sharp",
      arabicHint: "وجّه الكاميرا نحو ملصق المحلول",
      shouldSuggestTorch: false,
    };
  }

  const meanBrightness = sumLuma / count;
  const glareRatio = glareCount / count;
  const meanLap = sumLapSigned / count;
  const lapVariance = sumLapSq / count - meanLap * meanLap;
  const sharpness = Math.sqrt(Math.max(0, lapVariance));

  let status: FrameQualityStatus = "sharp";
  let arabicHint = "إضاءة ممتازة · صورة واضحة للتعرف الفوري ✓";
  let shouldSuggestTorch = false;

  if (meanBrightness < 58) {
    status = "dark";
    arabicHint = "إضاءة منخفضة — فعّل الفلاش 🔦 لقراءة أوضح للملصق";
    shouldSuggestTorch = true;
  } else if (glareRatio > 0.32 && meanBrightness > 205) {
    status = "glare";
    arabicHint = "انعكاس إضاءة قوي — أمِل العبوة قليلاً لتقليل اللمعان";
  } else if (sharpness < 11) {
    status = "blurry";
    arabicHint = "ثبّت اليد وقرّب الكاميرا قليلاً لتوضيح نص LOT و EXP";
  }

  const brightnessScore =
    meanBrightness < 58
      ? (meanBrightness / 58) * 35
      : meanBrightness > 225
        ? Math.max(10, 35 - (meanBrightness - 225))
        : 35;
  const glarePenalty = glareRatio > 0.25 ? Math.min(25, (glareRatio - 0.25) * 80) : 0;
  const sharpnessScore = Math.min(65, (sharpness / 32) * 65);
  const score = Math.round(Math.max(0, Math.min(100, brightnessScore + sharpnessScore - glarePenalty)));

  return {
    score,
    sharpness: Number(sharpness.toFixed(1)),
    meanBrightness: Math.round(meanBrightness),
    glareRatio: Number(glareRatio.toFixed(3)),
    status,
    arabicHint,
    shouldSuggestTorch,
  };
}

/**
 * Extracts a downsampled grayscale buffer from an HTMLCanvasElement for fast (<4ms) quality checks.
 */
export function assessCanvasFrameQuality(canvas: HTMLCanvasElement): FrameQualityAssessment {
  const sampleW = Math.min(160, Math.max(32, Math.round(canvas.width / 6)));
  const sampleH = Math.min(120, Math.max(24, Math.round((canvas.height / Math.max(1, canvas.width)) * sampleW)));

  const probe = document.createElement("canvas");
  probe.width = sampleW;
  probe.height = sampleH;
  const pCtx = probe.getContext("2d", { willReadFrequently: true });
  if (!pCtx) {
    return assessReagentFrameQuality(new Uint8Array(0), 0, 0);
  }
  pCtx.drawImage(canvas, 0, 0, sampleW, sampleH);
  const imgData = pCtx.getImageData(0, 0, sampleW, sampleH).data;
  const luma = new Uint8Array(sampleW * sampleH);
  for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
    luma[i] = (imgData[p] * 77 + imgData[p + 1] * 150 + imgData[p + 2] * 29) >> 8;
  }
  return assessReagentFrameQuality(luma, sampleW, sampleH);
}

/**
 * Selects the sharpest frame from a rapid multi-frame burst capture.
 */
export function selectSharpestFrameCandidate<T extends { quality: FrameQualityAssessment }>(
  candidates: readonly T[]
): T | null {
  if (!candidates.length) return null;
  let best = candidates[0];
  for (let i = 1; i < candidates.length; i++) {
    const cur = candidates[i];
    if (
      cur.quality.score > best.quality.score ||
      (cur.quality.score === best.quality.score && cur.quality.sharpness > best.quality.sharpness)
    ) {
      best = cur;
    }
  }
  return best;
}

/**
 * Applies a gentle, fast adaptive contrast stretch on a captured reagent canvas
 * so faint LOT/EXP/REF print on glossy or refrigerated vials reads cleanly in Gemini Vision.
 */
export function enhanceReagentCanvasForVision(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || canvas.width < 16 || canvas.height < 16) return;

  try {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;

    // Sample 1 out of every 16 pixels to estimate 2nd and 98th luminance percentiles quickly
    const hist = new Uint32Array(256);
    let samples = 0;
    for (let i = 0; i < data.length; i += 64) {
      const y = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
      hist[y]++;
      samples++;
    }
    if (samples < 32) return;

    const lowTarget = Math.floor(samples * 0.02);
    const highTarget = Math.floor(samples * 0.98);
    let acc = 0;
    let pLow = 0;
    let pHigh = 255;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= lowTarget) {
        pLow = v;
        break;
      }
    }
    acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= highTarget) {
        pHigh = v;
        break;
      }
    }

    const span = pHigh - pLow;
    // Skip enhancement if image already has strong dynamic range or is flat solid color
    if (span < 24 || (pLow <= 10 && pHigh >= 245)) return;

    // Blend 65% stretched + 35% original to keep colors natural for manufacturer logos
    const scale = 255 / span;
    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      const stretched = (v - pLow) * scale;
      lut[v] = Math.round(v * 0.35 + Math.max(0, Math.min(255, stretched)) * 0.65);
    }

    for (let i = 0; i < data.length; i += 4) {
      data[i] = lut[data[i]];
      data[i + 1] = lut[data[i + 1]];
      data[i + 2] = lut[data[i + 2]];
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Non-fatal canvas read/write fallback
  }
}
