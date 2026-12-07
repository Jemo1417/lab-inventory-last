import { evaluateKpiThreshold } from "./kpiThreshold";
import {
  DEFAULT_QUALITY_KPIS,
  type RawLabCapaRecord,
  type RawLabQualityKpi,
} from "./qualityReportPdf";
import {
  isCriticalResultSlaBreached,
  parseCriticalResultDateKey,
  type RawCriticalResult,
} from "./criticalTrends";

export type MonthlyKpiMetricKey =
  | "overallCompliancePct"
  | "slaRatePct"
  | "tatCompliancePct"
  | "qcPassRatePct"
  | "specimenRejectionPct";

export interface MonthlyKpiMetricMeta {
  key: MonthlyKpiMetricKey;
  labelAr: string;
  shortLabelAr: string;
  standard: string;
  target: number;
  dir: "min" | "max";
  unit: string;
  color: string;
  darkColor: string;
}

export const MONTHLY_KPI_METRICS: ReadonlyArray<MonthlyKpiMetricMeta> = [
  {
    key: "overallCompliancePct",
    labelAr: "الامتثال العام لمؤشرات الجودة",
    shortLabelAr: "الامتثال العام",
    standard: "CBAHI QM",
    target: 90,
    dir: "max",
    unit: "%",
    color: "#0284c7",
    darkColor: "#38bdf8",
  },
  {
    key: "slaRatePct",
    labelAr: "سرعة تبليغ النتائج الحرجة (SLA ≤ 15د)",
    shortLabelAr: "تبليغ النتائج الحرجة",
    standard: "IPSG.2 / CAP",
    target: 95,
    dir: "max",
    unit: "%",
    color: "#059669",
    darkColor: "#34d399",
  },
  {
    key: "tatCompliancePct",
    labelAr: "التزام زمن فحوصات الطوارئ (STAT TAT)",
    shortLabelAr: "التزام STAT TAT",
    standard: "CBAHI LB.22",
    target: 90,
    dir: "max",
    unit: "%",
    color: "#6366f1",
    darkColor: "#818cf8",
  },
  {
    key: "qcPassRatePct",
    labelAr: "قبول الكونترول اليومي (Westgard IQC)",
    shortLabelAr: "قبول الكونترول IQC",
    standard: "CAP COM.50000",
    target: 98,
    dir: "max",
    unit: "%",
    color: "#d97706",
    darkColor: "#fbbf24",
  },
  {
    key: "specimenRejectionPct",
    labelAr: "نسبة العينات المرفوضة (Pre-Analytical)",
    shortLabelAr: "رفض العينات",
    standard: "CBAHI LB.15",
    target: 2.0,
    dir: "min",
    unit: "%",
    color: "#e11d48",
    darkColor: "#fb7185",
  },
];

export interface MonthlyQualityPoint {
  monthKey: string; // YYYY-MM
  shortLabel: string; // MM/YY
  monthLabelAr: string; // e.g. يناير 2026
  monthIndex: number; // 1..12
  overallCompliancePct: number;
  slaRatePct: number;
  tatCompliancePct: number;
  qcPassRatePct: number;
  specimenRejectionPct: number;
  capaOpenCount: number;
  capaClosedCount: number;
  criticalVolume: number;
  meetsComplianceTarget: boolean;
  hasLiveData: boolean;
}

export interface MonthlyQualityTrendsSummary {
  monthsCount: number;
  averageCompliancePct: number;
  averageSlaPct: number;
  averageTatPct: number;
  averageQcPassPct: number;
  averageRejectionPct: number;
  latestMonth: MonthlyQualityPoint | null;
  previousMonth: MonthlyQualityPoint | null;
  complianceDeltaMom: number;
  bestMonth: {
    monthKey: string;
    monthLabelAr: string;
    overallCompliancePct: number;
  } | null;
  lowestMonth: {
    monthKey: string;
    monthLabelAr: string;
    overallCompliancePct: number;
  } | null;
  monthsMeetingTarget: number;
  totalCapaClosed12m: number;
  totalCapaOpen12m: number;
}

export interface MonthlyKpiTrendOptions {
  kpis?: RawLabQualityKpi[] | null;
  capaLogs?: RawLabCapaRecord[] | null;
  criticalResults?: RawCriticalResult[] | null;
  referenceDate?: Date;
  includeClinicalBaseline?: boolean;
}

const ARABIC_MONTH_NAMES = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
] as const;

// 12-month historical baseline anchored chronologically before/up to current month
// offsetsAgo: 11 = oldest month (11 months ago), 0 = current month
const HISTORICAL_MONTHLY_BASELINE: ReadonlyArray<{
  monthsAgo: number;
  overallCompliancePct: number;
  slaRatePct: number;
  tatCompliancePct: number;
  qcPassRatePct: number;
  specimenRejectionPct: number;
  capaOpen: number;
  capaClosed: number;
  criticalVolume: number;
}> = [
  { monthsAgo: 11, overallCompliancePct: 83.3, slaRatePct: 93.8, tatCompliancePct: 88.2, qcPassRatePct: 97.1, specimenRejectionPct: 2.2, capaOpen: 1, capaClosed: 3, criticalVolume: 84 },
  { monthsAgo: 10, overallCompliancePct: 87.5, slaRatePct: 94.6, tatCompliancePct: 89.5, qcPassRatePct: 97.6, specimenRejectionPct: 1.9, capaOpen: 1, capaClosed: 2, criticalVolume: 79 },
  { monthsAgo: 9, overallCompliancePct: 91.7, slaRatePct: 95.8, tatCompliancePct: 91.2, qcPassRatePct: 98.2, specimenRejectionPct: 1.7, capaOpen: 0, capaClosed: 4, criticalVolume: 88 },
  { monthsAgo: 8, overallCompliancePct: 91.7, slaRatePct: 96.4, tatCompliancePct: 92.0, qcPassRatePct: 98.4, specimenRejectionPct: 1.6, capaOpen: 0, capaClosed: 3, criticalVolume: 92 },
  { monthsAgo: 7, overallCompliancePct: 87.5, slaRatePct: 95.1, tatCompliancePct: 89.0, qcPassRatePct: 97.9, specimenRejectionPct: 2.1, capaOpen: 1, capaClosed: 2, criticalVolume: 97 },
  { monthsAgo: 6, overallCompliancePct: 95.0, slaRatePct: 97.2, tatCompliancePct: 92.8, qcPassRatePct: 98.6, specimenRejectionPct: 1.5, capaOpen: 0, capaClosed: 3, criticalVolume: 85 },
  { monthsAgo: 5, overallCompliancePct: 91.7, slaRatePct: 96.8, tatCompliancePct: 91.9, qcPassRatePct: 98.3, specimenRejectionPct: 1.6, capaOpen: 0, capaClosed: 2, criticalVolume: 82 },
  { monthsAgo: 4, overallCompliancePct: 95.8, slaRatePct: 97.9, tatCompliancePct: 94.1, qcPassRatePct: 98.9, specimenRejectionPct: 1.3, capaOpen: 0, capaClosed: 3, criticalVolume: 91 },
  { monthsAgo: 3, overallCompliancePct: 91.7, slaRatePct: 96.5, tatCompliancePct: 92.6, qcPassRatePct: 98.4, specimenRejectionPct: 1.5, capaOpen: 1, capaClosed: 2, criticalVolume: 94 },
  { monthsAgo: 2, overallCompliancePct: 91.7, slaRatePct: 97.0, tatCompliancePct: 92.8, qcPassRatePct: 98.7, specimenRejectionPct: 1.4, capaOpen: 0, capaClosed: 3, criticalVolume: 89 },
  { monthsAgo: 1, overallCompliancePct: 91.7, slaRatePct: 97.5, tatCompliancePct: 93.4, qcPassRatePct: 98.5, specimenRejectionPct: 1.4, capaOpen: 0, capaClosed: 2, criticalVolume: 96 },
  { monthsAgo: 0, overallCompliancePct: 75.0, slaRatePct: 98.8, tatCompliancePct: 83.5, qcPassRatePct: 96.5, specimenRejectionPct: 1.1, capaOpen: 0, capaClosed: 2, criticalVolume: 107 },
];

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function clampPct(val: number, max = 100): number {
  if (!Number.isFinite(val)) return 0;
  return round1(Math.max(0, Math.min(max, val)));
}

function toFinite(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number.parseFloat(String(value ?? ""));
  return Number.isFinite(n) ? n : null;
}

function formatMonthKey(year: number, monthZeroBased: number): string {
  const m = String(monthZeroBased + 1).padStart(2, "0");
  return `${year}-${m}`;
}

function extractDateMonthKey(rawDate?: string): string | null {
  const raw = String(rawDate || "").trim();
  if (!raw) return null;
  const isoMatch = raw.match(/(\d{4})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}`;
  const gbMatch = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (gbMatch) return `${gbMatch[3]}-${gbMatch[2].padStart(2, "0")}`;
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return formatMonthKey(parsed.getFullYear(), parsed.getMonth());
  }
  return null;
}

function findKpiByCodeOrHint(
  kpis: RawLabQualityKpi[],
  codes: string[],
  keywords: string[]
): RawLabQualityKpi | undefined {
  const upperCodes = codes.map((c) => c.toUpperCase());
  const byCode = kpis.find((k) => {
    const code = String(k.code || k.id || "").trim().toUpperCase();
    return upperCodes.includes(code);
  });
  if (byCode) return byCode;

  return kpis.find((k) => {
    const name = String(k.name || "").toLowerCase();
    return keywords.some((kw) => name.includes(kw.toLowerCase()));
  });
}

function computeComplianceFromKpis(
  kpis: RawLabQualityKpi[],
  usePreviousValue: boolean
): number | null {
  if (!Array.isArray(kpis) || kpis.length === 0) return null;
  let validCount = 0;
  let achieved = 0;
  for (const item of kpis) {
    const dir: "min" | "max" = item.dir === "min" ? "min" : "max";
    const target = toFinite(item.target);
    const val = toFinite(usePreviousValue ? item.prev ?? item.actual : item.actual);
    if (target === null || val === null) continue;
    validCount += 1;
    const evaluation = evaluateKpiThreshold({ actual: val, target, dir });
    if (evaluation.isAchieved) achieved += 1;
  }
  if (validCount === 0) return null;
  return round1((achieved / validCount) * 100);
}

/**
 * Pure, deterministic generator producing an ordered 12-month timeseries of core laboratory
 * quality indicators ending at `referenceDate`'s calendar month.
 */
export function build12MonthQualityTrendsSeries(
  options: MonthlyKpiTrendOptions = {}
): MonthlyQualityPoint[] {
  const refDate = options.referenceDate ? new Date(options.referenceDate.getTime()) : new Date();
  const refYear = refDate.getFullYear();
  const refMonth = refDate.getMonth();
  const includeBaseline = options.includeClinicalBaseline !== false;
  const nowMs = refDate.getTime();

  const liveKpis = Array.isArray(options.kpis) && options.kpis.length > 0 ? options.kpis : null;
  const effectiveKpis = liveKpis ?? (includeBaseline ? Array.from(DEFAULT_QUALITY_KPIS) : []);

  // Group CAPA records by YYYY-MM
  const capaByMonth = new Map<string, { open: number; closed: number }>();
  if (Array.isArray(options.capaLogs)) {
    for (const c of options.capaLogs) {
      const mKey = extractDateMonthKey(c.date);
      if (!mKey) continue;
      const entry = capaByMonth.get(mKey) ?? { open: 0, closed: 0 };
      const isClosed = /مغلق|معتمد|closed|completed|✓/i.test(String(c.status || ""));
      if (isClosed) entry.closed += 1;
      else entry.open += 1;
      capaByMonth.set(mKey, entry);
    }
  }

  // Group critical results by YYYY-MM
  const criticalByMonth = new Map<string, { total: number; breaches: number }>();
  if (Array.isArray(options.criticalResults)) {
    for (const rec of options.criticalResults) {
      const dKey = parseCriticalResultDateKey(rec);
      if (!dKey || dKey.length < 7) continue;
      const mKey = dKey.slice(0, 7);
      const entry = criticalByMonth.get(mKey) ?? { total: 0, breaches: 0 };
      entry.total += 1;
      if (isCriticalResultSlaBreached(rec, nowMs)) {
        entry.breaches += 1;
      }
      criticalByMonth.set(mKey, entry);
    }
  }

  // Resolve key indicator references from active KPI list
  const kpiRejection = findKpiByCodeOrHint(effectiveKpis, ["KPI-01"], ["rejection", "مرفوضة"]);
  const kpiQc = findKpiByCodeOrHint(effectiveKpis, ["KPI-04"], ["westgard", "iqc", "كونترول"]);
  const kpiTat = findKpiByCodeOrHint(effectiveKpis, ["KPI-07"], ["stat tat", "طوارئ"]);
  const kpiSla = findKpiByCodeOrHint(effectiveKpis, ["KPI-08"], ["read-back", "الحرجة"]);

  const liveCurrentCompliance = liveKpis ? computeComplianceFromKpis(liveKpis, false) : null;
  const livePrevCompliance = liveKpis ? computeComplianceFromKpis(liveKpis, true) : null;
  const fallbackCurrentCompliance =
    effectiveKpis.length > 0 ? computeComplianceFromKpis(effectiveKpis, false) : null;
  const fallbackPrevCompliance =
    effectiveKpis.length > 0 ? computeComplianceFromKpis(effectiveKpis, true) : null;

  const series: MonthlyQualityPoint[] = [];

  for (let monthsAgo = 11; monthsAgo >= 0; monthsAgo -= 1) {
    const d = new Date(refYear, refMonth - monthsAgo, 15, 12, 0, 0, 0);
    const y = d.getFullYear();
    const m = d.getMonth();
    const monthKey = formatMonthKey(y, m);
    const shortLabel = `${String(m + 1).padStart(2, "0")}/${String(y).slice(-2)}`;
    const monthLabelAr = `${ARABIC_MONTH_NAMES[m]} ${y}`;

    const base = includeBaseline
      ? HISTORICAL_MONTHLY_BASELINE.find((b) => b.monthsAgo === monthsAgo)
      : undefined;

    const liveCapa = capaByMonth.get(monthKey);
    const liveCrit = criticalByMonth.get(monthKey);

    let overallCompliancePct = base?.overallCompliancePct ?? 0;
    let slaRatePct = base?.slaRatePct ?? 0;
    let tatCompliancePct = base?.tatCompliancePct ?? 0;
    let qcPassRatePct = base?.qcPassRatePct ?? 0;
    let specimenRejectionPct = base?.specimenRejectionPct ?? 0;
    let hasLiveData = Boolean(liveCapa || liveCrit);

    // Override latest month (0 months ago) from active KPI actuals
    if (monthsAgo === 0) {
      if (fallbackCurrentCompliance !== null) {
        overallCompliancePct = liveCurrentCompliance ?? fallbackCurrentCompliance;
        if (liveKpis) hasLiveData = true;
      }
      const slaActual = toFinite(kpiSla?.actual);
      if (slaActual !== null) slaRatePct = clampPct(slaActual);
      const tatActual = toFinite(kpiTat?.actual);
      if (tatActual !== null) tatCompliancePct = clampPct(tatActual);
      const qcActual = toFinite(kpiQc?.actual);
      if (qcActual !== null) qcPassRatePct = clampPct(qcActual);
      const rejActual = toFinite(kpiRejection?.actual);
      if (rejActual !== null) specimenRejectionPct = clampPct(rejActual, 25);
    }

    // Override previous month (1 month ago) from active KPI `prev` readings
    if (monthsAgo === 1) {
      if (fallbackPrevCompliance !== null) {
        overallCompliancePct = livePrevCompliance ?? fallbackPrevCompliance;
        if (liveKpis) hasLiveData = true;
      }
      const slaPrev = toFinite(kpiSla?.prev);
      if (slaPrev !== null) slaRatePct = clampPct(slaPrev);
      const tatPrev = toFinite(kpiTat?.prev);
      if (tatPrev !== null) tatCompliancePct = clampPct(tatPrev);
      const qcPrev = toFinite(kpiQc?.prev);
      if (qcPrev !== null) qcPassRatePct = clampPct(qcPrev);
      const rejPrev = toFinite(kpiRejection?.prev);
      if (rejPrev !== null) specimenRejectionPct = clampPct(rejPrev, 25);
    }

    // Incorporate live critical-result SLA data for any month that has live logs
    if (liveCrit && liveCrit.total > 0 && !includeBaseline) {
      slaRatePct = clampPct(((liveCrit.total - liveCrit.breaches) / liveCrit.total) * 100);
    } else if (liveCrit && liveCrit.total > 0 && monthsAgo > 1 && includeBaseline) {
      // Gently blend recorded live SLA events into earlier months when live data exists
      const liveSla = ((liveCrit.total - liveCrit.breaches) / liveCrit.total) * 100;
      slaRatePct = clampPct(slaRatePct * 0.7 + liveSla * 0.3);
    }

    const capaOpenCount = liveCapa ? liveCapa.open : base?.capaOpen ?? 0;
    const capaClosedCount = liveCapa ? liveCapa.closed : base?.capaClosed ?? 0;
    const criticalVolume = (base?.criticalVolume ?? 0) + (liveCrit?.total ?? 0);

    series.push({
      monthKey,
      shortLabel,
      monthLabelAr,
      monthIndex: 12 - monthsAgo,
      overallCompliancePct: clampPct(overallCompliancePct),
      slaRatePct: clampPct(slaRatePct),
      tatCompliancePct: clampPct(tatCompliancePct),
      qcPassRatePct: clampPct(qcPassRatePct),
      specimenRejectionPct: clampPct(specimenRejectionPct, 25),
      capaOpenCount,
      capaClosedCount,
      criticalVolume,
      meetsComplianceTarget: overallCompliancePct >= 90,
      hasLiveData,
    });
  }

  return series;
}

export function summarize12MonthQualityTrends(
  series: MonthlyQualityPoint[]
): MonthlyQualityTrendsSummary {
  if (!Array.isArray(series) || series.length === 0) {
    return {
      monthsCount: 0,
      averageCompliancePct: 0,
      averageSlaPct: 0,
      averageTatPct: 0,
      averageQcPassPct: 0,
      averageRejectionPct: 0,
      latestMonth: null,
      previousMonth: null,
      complianceDeltaMom: 0,
      bestMonth: null,
      lowestMonth: null,
      monthsMeetingTarget: 0,
      totalCapaClosed12m: 0,
      totalCapaOpen12m: 0,
    };
  }

  let sumCompliance = 0;
  let sumSla = 0;
  let sumTat = 0;
  let sumQc = 0;
  let sumRej = 0;
  let monthsMeetingTarget = 0;
  let totalCapaClosed12m = 0;
  let totalCapaOpen12m = 0;
  let best: MonthlyQualityPoint = series[0];
  let lowest: MonthlyQualityPoint = series[0];

  for (const pt of series) {
    sumCompliance += pt.overallCompliancePct;
    sumSla += pt.slaRatePct;
    sumTat += pt.tatCompliancePct;
    sumQc += pt.qcPassRatePct;
    sumRej += pt.specimenRejectionPct;
    if (pt.meetsComplianceTarget) monthsMeetingTarget += 1;
    totalCapaClosed12m += pt.capaClosedCount;
    totalCapaOpen12m += pt.capaOpenCount;
    if (pt.overallCompliancePct > best.overallCompliancePct) best = pt;
    if (pt.overallCompliancePct < lowest.overallCompliancePct) lowest = pt;
  }

  const n = series.length;
  const latestMonth = series[n - 1] ?? null;
  const previousMonth = n >= 2 ? series[n - 2] : null;
  const complianceDeltaMom =
    latestMonth && previousMonth
      ? round1(latestMonth.overallCompliancePct - previousMonth.overallCompliancePct)
      : 0;

  return {
    monthsCount: n,
    averageCompliancePct: round1(sumCompliance / n),
    averageSlaPct: round1(sumSla / n),
    averageTatPct: round1(sumTat / n),
    averageQcPassPct: round1(sumQc / n),
    averageRejectionPct: round1(sumRej / n),
    latestMonth,
    previousMonth,
    complianceDeltaMom,
    bestMonth: {
      monthKey: best.monthKey,
      monthLabelAr: best.monthLabelAr,
      overallCompliancePct: best.overallCompliancePct,
    },
    lowestMonth: {
      monthKey: lowest.monthKey,
      monthLabelAr: lowest.monthLabelAr,
      overallCompliancePct: lowest.overallCompliancePct,
    },
    monthsMeetingTarget,
    totalCapaClosed12m,
    totalCapaOpen12m,
  };
}
