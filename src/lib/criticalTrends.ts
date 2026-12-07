export interface RawCriticalResult {
  id?: number | string;
  patient?: string;
  test?: string;
  notifiedTo?: string;
  by?: string;
  time?: string;
  createdAtMs?: number;
  slaMinutes?: number;
  acknowledgedAt?: string;
  escalatedAt?: string;
}

export type CriticalDaySeverity = "normal" | "warning" | "breach";

export interface CriticalTrendDayPoint {
  dateKey: string; // YYYY-MM-DD
  shortLabel: string; // DD/MM
  dayNumber: number; // 1..30
  totalCritical: number;
  liveCount: number;
  slaBreaches: number;
  thresholdLimit: number;
  exceededLimit: boolean;
  excessCount: number;
  severity: CriticalDaySeverity;
  sampleAnalytes: string[];
}

export interface CriticalTrendSummary {
  total30Days: number;
  dailyAverage: number;
  exceededDaysCount: number;
  totalSlaBreaches: number;
  slaComplianceRate: number;
  thresholdLimit: number;
  peakDay: {
    dateKey: string;
    shortLabel: string;
    totalCritical: number;
  } | null;
  exceededDays: CriticalTrendDayPoint[];
}

const CLINICAL_BASELINE_OFFSETS: ReadonlyArray<{
  daysAgo: number;
  count: number;
  slaBreaches: number;
  analytes: string[];
}> = [
  { daysAgo: 29, count: 2, slaBreaches: 0, analytes: ["K+ 6.1 mmol/L", "Glucose 2.1 mmol/L"] },
  { daysAgo: 28, count: 3, slaBreaches: 0, analytes: ["Troponin-I 0.48 ng/mL", "Hb 6.4 g/dL"] },
  { daysAgo: 27, count: 1, slaBreaches: 0, analytes: ["INR 5.2"] },
  { daysAgo: 26, count: 4, slaBreaches: 0, analytes: ["Na+ 118 mmol/L", "K+ 6.4 mmol/L"] },
  { daysAgo: 25, count: 7, slaBreaches: 1, analytes: ["K+ 6.8 mmol/L", "Troponin-I 1.24 ng/mL", "Lactate 5.4 mmol/L"] },
  { daysAgo: 24, count: 3, slaBreaches: 0, analytes: ["PLT 18×10³/µL", "Glucose 28.4 mmol/L"] },
  { daysAgo: 23, count: 2, slaBreaches: 0, analytes: ["Ca2+ 1.45 mmol/L"] },
  { daysAgo: 22, count: 4, slaBreaches: 0, analytes: ["Hb 6.1 g/dL", "pH 7.16"] },
  { daysAgo: 21, count: 5, slaBreaches: 0, analytes: ["K+ 6.2 mmol/L", "INR 5.6", "WBC 1.2×10³/µL"] },
  { daysAgo: 20, count: 2, slaBreaches: 0, analytes: ["Troponin-I 0.39 ng/mL"] },
  { daysAgo: 19, count: 3, slaBreaches: 0, analytes: ["Na+ 162 mmol/L", "Glucose 1.9 mmol/L"] },
  { daysAgo: 18, count: 8, slaBreaches: 2, analytes: ["K+ 7.1 mmol/L", "Hb 5.8 g/dL", "Lactate 6.1 mmol/L", "Troponin-I 2.05 ng/mL"] },
  { daysAgo: 17, count: 4, slaBreaches: 0, analytes: ["INR 6.0", "PLT 15×10³/µL"] },
  { daysAgo: 16, count: 2, slaBreaches: 0, analytes: ["K+ 2.4 mmol/L"] },
  { daysAgo: 15, count: 3, slaBreaches: 0, analytes: ["Glucose 2.0 mmol/L", "pCO2 74 mmHg"] },
  { daysAgo: 14, count: 1, slaBreaches: 0, analytes: ["Ca2+ 3.4 mmol/L"] },
  { daysAgo: 13, count: 4, slaBreaches: 0, analytes: ["Troponin-I 0.62 ng/mL", "Hb 6.6 g/dL"] },
  { daysAgo: 12, count: 6, slaBreaches: 1, analytes: ["K+ 6.6 mmol/L", "Na+ 117 mmol/L", "INR 5.4"] },
  { daysAgo: 11, count: 3, slaBreaches: 0, analytes: ["Lactate 4.8 mmol/L"] },
  { daysAgo: 10, count: 2, slaBreaches: 0, analytes: ["PLT 19×10³/µL"] },
  { daysAgo: 9, count: 4, slaBreaches: 0, analytes: ["Glucose 30.1 mmol/L", "K+ 6.3 mmol/L"] },
  { daysAgo: 8, count: 3, slaBreaches: 0, analytes: ["Hb 6.2 g/dL"] },
  { daysAgo: 7, count: 7, slaBreaches: 1, analytes: ["Troponin-I 1.72 ng/mL", "K+ 6.9 mmol/L", "pH 7.14"] },
  { daysAgo: 6, count: 3, slaBreaches: 0, analytes: ["INR 5.8", "Na+ 119 mmol/L"] },
  { daysAgo: 5, count: 2, slaBreaches: 0, analytes: ["Glucose 2.2 mmol/L"] },
  { daysAgo: 4, count: 4, slaBreaches: 0, analytes: ["K+ 6.1 mmol/L", "PLT 16×10³/µL"] },
  { daysAgo: 3, count: 6, slaBreaches: 1, analytes: ["Lactate 5.9 mmol/L", "Hb 5.9 g/dL", "Troponin-I 0.91 ng/mL"] },
  { daysAgo: 2, count: 3, slaBreaches: 0, analytes: ["Ca2+ 1.48 mmol/L", "INR 5.1"] },
  { daysAgo: 1, count: 4, slaBreaches: 0, analytes: ["K+ 6.4 mmol/L", "Glucose 29.0 mmol/L"] },
  { daysAgo: 0, count: 2, slaBreaches: 0, analytes: ["Troponin-I 0.54 ng/mL"] },
];

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatShortDayMonth(date: Date): string {
  const d = String(date.getDate()).padStart(2, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${d}/${m}`;
}

export function parseCriticalResultDateKey(record: RawCriticalResult): string | null {
  if (typeof record.createdAtMs === "number" && Number.isFinite(record.createdAtMs) && record.createdAtMs > 0) {
    return formatLocalDateKey(new Date(record.createdAtMs));
  }
  const raw = String(record.time || "").trim();
  if (!raw) return null;

  // ISO YYYY-MM-DD
  const isoMatch = raw.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }
  // en-GB DD/MM/YYYY
  const gbMatch = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (gbMatch) {
    const dd = gbMatch[1].padStart(2, "0");
    const mm = gbMatch[2].padStart(2, "0");
    return `${gbMatch[3]}-${mm}-${dd}`;
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return formatLocalDateKey(parsed);
  }
  return null;
}

export function isCriticalResultSlaBreached(record: RawCriticalResult, nowMs = Date.now()): boolean {
  if (record.escalatedAt && String(record.escalatedAt).trim().length > 0) return true;
  const slaMins = typeof record.slaMinutes === "number" && record.slaMinutes > 0 ? record.slaMinutes : 15;
  if (typeof record.createdAtMs !== "number" || !Number.isFinite(record.createdAtMs)) return false;

  if (record.acknowledgedAt && String(record.acknowledgedAt).trim().length > 0) {
    const ackMs = Date.parse(record.acknowledgedAt);
    if (Number.isFinite(ackMs)) {
      return ackMs - record.createdAtMs > slaMins * 60 * 1000;
    }
    return false;
  }
  return nowMs - record.createdAtMs > slaMins * 60 * 1000;
}

export function build30DayCriticalTrendsSeries(options: {
  liveRecords?: RawCriticalResult[];
  thresholdLimit?: number;
  referenceDate?: Date;
  includeClinicalBaseline?: boolean;
}): CriticalTrendDayPoint[] {
  const threshold = Math.max(1, Math.round(options.thresholdLimit ?? 5));
  const refDate = options.referenceDate ? new Date(options.referenceDate.getTime()) : new Date();
  refDate.setHours(12, 0, 0, 0);
  const includeBaseline = options.includeClinicalBaseline !== false;
  const liveRecords = Array.isArray(options.liveRecords) ? options.liveRecords : [];

  const liveByDate = new Map<string, { count: number; slaBreaches: number; analytes: string[] }>();
  const nowMs = refDate.getTime();
  for (const rec of liveRecords) {
    const key = parseCriticalResultDateKey(rec);
    if (!key) continue;
    const entry = liveByDate.get(key) || { count: 0, slaBreaches: 0, analytes: [] };
    entry.count += 1;
    if (isCriticalResultSlaBreached(rec, nowMs)) {
      entry.slaBreaches += 1;
    }
    const testLabel = String(rec.test || "").trim();
    if (testLabel && entry.analytes.length < 4 && !entry.analytes.includes(testLabel)) {
      entry.analytes.push(testLabel);
    }
    liveByDate.set(key, entry);
  }

  const baselineByOffset = new Map<number, (typeof CLINICAL_BASELINE_OFFSETS)[number]>();
  for (const row of CLINICAL_BASELINE_OFFSETS) {
    baselineByOffset.set(row.daysAgo, row);
  }

  const series: CriticalTrendDayPoint[] = [];
  for (let i = 29; i >= 0; i -= 1) {
    const d = new Date(refDate.getTime());
    d.setDate(d.getDate() - i);
    const dateKey = formatLocalDateKey(d);
    const shortLabel = formatShortDayMonth(d);

    const base = includeBaseline ? baselineByOffset.get(i) : undefined;
    const live = liveByDate.get(dateKey);

    const totalCritical = (base?.count ?? 0) + (live?.count ?? 0);
    const slaBreaches = (base?.slaBreaches ?? 0) + (live?.slaBreaches ?? 0);
    const exceededLimit = totalCritical > threshold;
    const excessCount = Math.max(0, totalCritical - threshold);
    const severity: CriticalDaySeverity = exceededLimit
      ? "breach"
      : totalCritical === threshold || slaBreaches > 0
      ? "warning"
      : "normal";

    const mergedAnalytes: string[] = [];
    for (const item of [...(live?.analytes || []), ...(base?.analytes || [])]) {
      if (item && !mergedAnalytes.includes(item) && mergedAnalytes.length < 4) {
        mergedAnalytes.push(item);
      }
    }

    series.push({
      dateKey,
      shortLabel,
      dayNumber: 30 - i,
      totalCritical,
      liveCount: live?.count ?? 0,
      slaBreaches,
      thresholdLimit: threshold,
      exceededLimit,
      excessCount,
      severity,
      sampleAnalytes: mergedAnalytes,
    });
  }

  return series;
}

export function summarize30DayCriticalTrends(series: CriticalTrendDayPoint[]): CriticalTrendSummary {
  if (!Array.isArray(series) || series.length === 0) {
    return {
      total30Days: 0,
      dailyAverage: 0,
      exceededDaysCount: 0,
      totalSlaBreaches: 0,
      slaComplianceRate: 100,
      thresholdLimit: 5,
      peakDay: null,
      exceededDays: [],
    };
  }

  let total30Days = 0;
  let totalSlaBreaches = 0;
  let peak: CriticalTrendDayPoint | null = null;
  const exceededDays: CriticalTrendDayPoint[] = [];

  for (const day of series) {
    total30Days += day.totalCritical;
    totalSlaBreaches += day.slaBreaches;
    if (!peak || day.totalCritical > peak.totalCritical) {
      peak = day;
    }
    if (day.exceededLimit) {
      exceededDays.push(day);
    }
  }

  const dailyAverage = Number((total30Days / series.length).toFixed(1));
  const slaComplianceRate =
    total30Days > 0
      ? Number((((total30Days - totalSlaBreaches) / total30Days) * 100).toFixed(1))
      : 100;

  return {
    total30Days,
    dailyAverage,
    exceededDaysCount: exceededDays.length,
    totalSlaBreaches,
    slaComplianceRate,
    thresholdLimit: series[0].thresholdLimit,
    peakDay: peak
      ? {
          dateKey: peak.dateKey,
          shortLabel: peak.shortLabel,
          totalCritical: peak.totalCritical,
        }
      : null,
    exceededDays,
  };
}
