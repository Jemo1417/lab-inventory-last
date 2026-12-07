import {
  build30DayCriticalTrendsSeries,
  summarize30DayCriticalTrends,
  type CriticalTrendDayPoint,
  type CriticalTrendSummary,
  type RawCriticalResult,
} from "./criticalTrends";
import { evaluateKpiThreshold, type KpiThresholdStatus } from "./kpiThreshold";
import {
  buildLabReportPdfFilename,
  buildPdfFromJpegPages,
  type PdfJpegPageInput,
} from "./pdfGenerator";

export interface RawLabQualityKpi {
  id?: string;
  code?: string;
  name?: string;
  phase?: string;
  standard?: string;
  dir?: "min" | "max" | string;
  target?: number | string;
  prev?: number | string;
  actual?: number | string;
  unit?: string;
}

export interface NormalizedLabQualityKpi {
  id: string;
  code: string;
  name: string;
  phase: string;
  standard: string;
  dir: "min" | "max";
  target: number;
  prev: number;
  actual: number;
  unit: string;
  status: KpiThresholdStatus;
  isAchieved: boolean;
  shortfallPct: number;
  statusLabelAr: string;
  trendDelta: number;
}

export interface RawLabCapaRecord {
  id?: number | string;
  date?: string;
  type?: string;
  desc?: string;
  rca?: string;
  capa?: string;
  owner?: string;
  status?: string;
}

export interface NormalizedLabCapaRecord {
  id: string;
  date: string;
  type: string;
  desc: string;
  rca: string;
  capa: string;
  owner: string;
  status: string;
  isClosed: boolean;
}

export interface PhaseComplianceSummary {
  phase: string;
  total: number;
  achieved: number;
  compliancePct: number;
}

export interface LabQualityReportInput {
  kpis?: RawLabQualityKpi[] | null;
  capaLogs?: RawLabCapaRecord[] | null;
  criticalSeries?: CriticalTrendDayPoint[];
  criticalSummary?: CriticalTrendSummary;
  liveCriticalRecords?: RawCriticalResult[];
  thresholdLimit?: number;
  includeClinicalBaseline?: boolean;
  significantShortfallPct?: number;
  hospitalName?: string;
  reportTitle?: string;
  periodLabel?: string;
  preparedBy?: string;
  referenceDate?: Date;
}

export interface LabQualityReportData {
  hospitalName: string;
  reportTitle: string;
  periodLabel: string;
  preparedBy: string;
  generatedAtIso: string;
  generatedAtDisplay: string;
  verificationSeal: string;
  kpis: NormalizedLabQualityKpi[];
  capaLogs: NormalizedLabCapaRecord[];
  criticalSeries: CriticalTrendDayPoint[];
  criticalSummary: CriticalTrendSummary;
  kpiMetrics: {
    totalKpis: number;
    achievedCount: number;
    warningCount: number;
    criticalCount: number;
    overallCompliancePct: number;
    phaseBreakdown: PhaseComplianceSummary[];
  };
  capaMetrics: {
    totalCapa: number;
    closedCapa: number;
    openCapa: number;
    closureRatePct: number;
  };
  managementRecommendations: string[];
}

export interface ExportLabQualityReportResult {
  blob: Blob;
  bytes: Uint8Array;
  filename: string;
  pageCount: number;
  sizeKb: number;
  reportData: LabQualityReportData;
}

export const DEFAULT_QUALITY_KPIS: ReadonlyArray<RawLabQualityKpi> = [
  { id: "KPI-01", code: "KPI-01", name: "نسبة العينات المرفوضة (Sample Rejection Rate)", phase: "Pre-Analytical (ما قبل التحليل)", standard: "CBAHI LB.15 / CAP GEN", dir: "min", target: 2.0, prev: 1.4, actual: 1.1, unit: "%" },
  { id: "KPI-02", code: "KPI-02", name: "دقة التعريف الثنائي للمريض على العينات (Patient ID Accuracy)", phase: "Pre-Analytical (ما قبل التحليل)", standard: "CBAHI IPSG.1 / CAP", dir: "max", target: 100.0, prev: 99.8, actual: 100.0, unit: "%" },
  { id: "KPI-03", code: "KPI-03", name: "معدل انحلال الدم في عينات الطوارئ (ER Blood Hemolysis Rate)", phase: "Pre-Analytical (ما قبل التحليل)", standard: "CBAHI LB.16", dir: "min", target: 1.5, prev: 1.2, actual: 2.1, unit: "%" },
  { id: "KPI-04", code: "KPI-04", name: "نسبة قبول الكونترول اليومي من المرة الأولى (Daily IQC Westgard Pass)", phase: "Analytical (المرحلة التحليلية)", standard: "CAP COM.50000", dir: "max", target: 98.0, prev: 98.5, actual: 96.5, unit: "%" },
  { id: "KPI-05", code: "KPI-05", name: "نتائج اختبارات الكفاءة الخارجية (CAP PT / EQAS Proficiency Score)", phase: "Analytical (المرحلة التحليلية)", standard: "CAP COM.01000", dir: "max", target: 95.0, prev: 98.0, actual: 100.0, unit: "%" },
  { id: "KPI-06", code: "KPI-06", name: "الالتزام بصيانة يوم السبت وتحضير كال conCC للأجهزة (Preventive Maint)", phase: "Analytical (المرحلة التحليلية)", standard: "CBAHI LB.12 / Roche", dir: "max", target: 100.0, prev: 100.0, actual: 100.0, unit: "%" },
  { id: "KPI-07", code: "KPI-07", name: "زمن إصدار نتائج فحوصات الطوارئ أقل من 45 دقيقة (STAT TAT Compliance)", phase: "Post-Analytical (ما بعد التحليل)", standard: "CBAHI LB.22 / CAP", dir: "max", target: 90.0, prev: 93.4, actual: 83.5, unit: "%" },
  { id: "KPI-08", code: "KPI-08", name: "سرعة تبليغ النتائج الحرجة خلال أقل من 15 دقيقة مع Read-Back", phase: "Post-Analytical (ما بعد التحليل)", standard: "CBAHI IPSG.2 / CAP", dir: "max", target: 95.0, prev: 97.5, actual: 98.8, unit: "%" },
  { id: "KPI-09", code: "KPI-09", name: "معدل التقارير المعدلة أو المصححة (Corrected Lab Reports Rate)", phase: "Post-Analytical (ما بعد التحليل)", standard: "CAP GEN.41300", dir: "min", target: 0.5, prev: 0.2, actual: 0.1, unit: "%" },
  { id: "KPI-10", code: "KPI-10", name: "زمن مطابقة وحدات الدم الطارئة أقل من 30 دقيقة (Blood Crossmatch TAT)", phase: "Blood Bank (بنك الدم)", standard: "AABB / CBAHI BB", dir: "max", target: 95.0, prev: 96.0, actual: 98.0, unit: "%" },
  { id: "KPI-11", code: "KPI-11", name: "نسبة إتلاف أو انتهاء صلاحية وحدات الدم (Blood Units Wastage Rate)", phase: "Blood Bank (بنك الدم)", standard: "AABB / SFDA", dir: "min", target: 2.0, prev: 1.1, actual: 0.8, unit: "%" },
  { id: "KPI-12", code: "KPI-12", name: "نسبة رضا الأطباء وأقسام التنويم والطوارئ (Physician Satisfaction)", phase: "Safety & Customer (السلامة والرضا)", standard: "CBAHI QM / ISO", dir: "max", target: 90.0, prev: 92.0, actual: 94.5, unit: "%" },
];

export const DEFAULT_QUALITY_CAPA_LOGS: ReadonlyArray<RawLabCapaRecord> = [
  {
    id: 101,
    date: "2026-11-05",
    type: "Pre-Analytical (رفض عينة)",
    desc: "ارتفاع طفيف في عينات Hemolysis الواردة من قسم الطوارئ خلال الشفت المسائي",
    rca: "استخدام إبرة سحب ذات قطر صغير مع سحب سريع بالسرنجة",
    capa: "تنسيق دورة تنشيطية سريعة لتمريض الطوارئ حول بروتوكول السحب القياسي (Vacutainer)",
    owner: "Jamal Asiri & Faisal Yahya",
    status: "مغلق ومعتمد ✓",
  },
  {
    id: 102,
    date: "2026-11-09",
    type: "Analytical (تحقق تشغيلة Lot-to-Lot)",
    desc: "التحقق من تشغيلة جديدة لمحلول Trig 2 (Lot: 81614UD00) ومقارنتها بالتشغيلة السابقة",
    rca: "إجراء وقائي إلزامي وفق معيار CAP COM.30450 قبل إدخال التشغيلة للخدمة",
    capa: "تم إجراء الفحص المتوازي لـ 5 عينات وكانت الفروقات ضمن ±15% وتم الاعتماد",
    owner: "Saqer Asiri / Jamal Asiri",
    status: "مغلق ومعتمد ✓",
  },
];

function toFiniteNumber(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number.parseFloat(String(value ?? ""));
  return Number.isFinite(n) ? n : fallback;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function computeVerificationSeal(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `TL-QPDF-${(hash >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;
}

export function buildQualityReportPdfFilename(
  periodLabel?: string,
  referenceDate: Date = new Date()
): string {
  return buildLabReportPdfFilename("Lab_Quality_Management_Report", periodLabel || "30D", referenceDate);
}

/**
 * Reads the latest locally edited KPI indicators and CAPA records from browser storage
 * (written by lab_quality_kpi_system_v3.5.html or master state sync).
 */
export function readCurrentLabQualityRecordsFromStorage(
  storage?: Pick<Storage, "getItem"> | null
): { kpis: RawLabQualityKpi[]; capaLogs: RawLabCapaRecord[] } {
  const store = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  let kpis: RawLabQualityKpi[] = [];
  let capaLogs: RawLabCapaRecord[] = [];
  if (!store) return { kpis, capaLogs };

  try {
    const rawKpis = store.getItem("technolabs_kpis_v35");
    if (rawKpis) {
      const parsed = JSON.parse(rawKpis);
      if (Array.isArray(parsed) && parsed.length > 0) {
        kpis = parsed as RawLabQualityKpi[];
      }
    }
  } catch {
    // Ignore storage parse error
  }

  if (kpis.length === 0) {
    try {
      const rawMaster = store.getItem("technolab_v8_ai_master");
      if (rawMaster) {
        const parsed = JSON.parse(rawMaster) as { kpis?: unknown; capaLogs?: unknown };
        if (Array.isArray(parsed?.kpis) && parsed.kpis.length > 0) {
          kpis = parsed.kpis as RawLabQualityKpi[];
        }
        if (Array.isArray(parsed?.capaLogs) && parsed.capaLogs.length > 0) {
          capaLogs = parsed.capaLogs as RawLabCapaRecord[];
        }
      }
    } catch {
      // Ignore storage parse error
    }
  }

  if (capaLogs.length === 0) {
    try {
      const rawCapa = store.getItem("technolabs_capa_logs_v35");
      if (rawCapa) {
        const parsed = JSON.parse(rawCapa);
        if (Array.isArray(parsed) && parsed.length > 0) {
          capaLogs = parsed as RawLabCapaRecord[];
        }
      }
    } catch {
      // Ignore storage parse error
    }
  }

  return { kpis, capaLogs };
}

/**
 * Pure, deterministic builder that compiles current lab quality KPIs, CAPA/OVR logs,
 * and 30-day critical-result trends into a structured management report payload.
 */
export function buildLabQualityReportData(input: LabQualityReportInput = {}): LabQualityReportData {
  const now = input.referenceDate ?? new Date();
  const significantPct =
    typeof input.significantShortfallPct === "number" && input.significantShortfallPct > 0
      ? input.significantShortfallPct
      : 5;

  const rawKpis =
    Array.isArray(input.kpis) && input.kpis.length > 0
      ? input.kpis
      : Array.from(DEFAULT_QUALITY_KPIS);

  const kpis: NormalizedLabQualityKpi[] = rawKpis.map((item, idx) => {
    const dir: "min" | "max" = item.dir === "min" ? "min" : "max";
    const target = toFiniteNumber(item.target, 100);
    const actual = toFiniteNumber(item.actual, target);
    const prev = toFiniteNumber(item.prev, actual);
    const evalResult = evaluateKpiThreshold({ actual, target, dir }, significantPct);

    return {
      id: String(item.id || item.code || `KPI-${String(idx + 1).padStart(2, "0")}`),
      code: String(item.code || item.id || `KPI-${String(idx + 1).padStart(2, "0")}`).trim(),
      name: String(item.name || "مؤشر جودة مخبري").trim(),
      phase: String(item.phase || "Analytical (المرحلة التحليلية)").trim(),
      standard: String(item.standard || "CBAHI / CAP").trim(),
      dir,
      target,
      prev,
      actual,
      unit: String(item.unit ?? "%").trim(),
      status: evalResult.status,
      isAchieved: evalResult.isAchieved,
      shortfallPct: evalResult.shortfallPct,
      statusLabelAr: evalResult.labelAr,
      trendDelta: round1(actual - prev),
    };
  });

  const rawCapa =
    Array.isArray(input.capaLogs) && input.capaLogs.length > 0
      ? input.capaLogs
      : Array.from(DEFAULT_QUALITY_CAPA_LOGS);

  const capaLogs: NormalizedLabCapaRecord[] = rawCapa.map((c, idx) => {
    const status = String(c.status || "قيد المتابعة").trim();
    const isClosed = /مغلق|معتمد|closed|completed|✓/i.test(status);
    return {
      id: String(c.id ?? `CAPA-${idx + 1}`),
      date: String(c.date || now.toISOString().slice(0, 10)).trim(),
      type: String(c.type || "Quality OVR").trim(),
      desc: String(c.desc || "—").trim(),
      rca: String(c.rca || "—").trim(),
      capa: String(c.capa || "—").trim(),
      owner: String(c.owner || "إدارة الجودة").trim(),
      status,
      isClosed,
    };
  });

  const thresholdLimit =
    typeof input.thresholdLimit === "number" && input.thresholdLimit > 0
      ? Math.round(input.thresholdLimit)
      : 5;

  const criticalSeries =
    Array.isArray(input.criticalSeries) && input.criticalSeries.length > 0
      ? input.criticalSeries
      : build30DayCriticalTrendsSeries({
          liveRecords: input.liveCriticalRecords ?? [],
          thresholdLimit,
          includeClinicalBaseline: input.includeClinicalBaseline ?? true,
          referenceDate: now,
        });

  const criticalSummary = input.criticalSummary ?? summarize30DayCriticalTrends(criticalSeries);

  const totalKpis = kpis.length;
  const achievedCount = kpis.filter((k) => k.isAchieved).length;
  const warningCount = kpis.filter((k) => k.status === "warning").length;
  const criticalCount = kpis.filter((k) => k.status === "critical").length;
  const overallCompliancePct =
    totalKpis > 0 ? round1((achievedCount / totalKpis) * 100) : 100;

  const phaseMap = new Map<string, { total: number; achieved: number }>();
  for (const k of kpis) {
    const current = phaseMap.get(k.phase) ?? { total: 0, achieved: 0 };
    current.total += 1;
    if (k.isAchieved) current.achieved += 1;
    phaseMap.set(k.phase, current);
  }
  const phaseBreakdown: PhaseComplianceSummary[] = Array.from(phaseMap.entries()).map(
    ([phase, stats]) => ({
      phase,
      total: stats.total,
      achieved: stats.achieved,
      compliancePct: stats.total > 0 ? round1((stats.achieved / stats.total) * 100) : 100,
    })
  );

  const totalCapa = capaLogs.length;
  const closedCapa = capaLogs.filter((c) => c.isClosed).length;
  const openCapa = totalCapa - closedCapa;
  const closureRatePct = totalCapa > 0 ? round1((closedCapa / totalCapa) * 100) : 100;

  // Build management recommendations directly from current quality gaps
  const managementRecommendations: string[] = [];
  const offTargetKpis = kpis.filter((k) => !k.isAchieved);
  if (offTargetKpis.length > 0) {
    const topOffTarget = offTargetKpis
      .slice(0, 3)
      .map((k) => `${k.code} (${k.actual}${k.unit} مقابل المستهدف ${k.dir === "min" ? "≤" : "≥"} ${k.target}${k.unit})`)
      .join("، ");
    managementRecommendations.push(
      `مراجعة فورية للمؤشرات غير المحققة للمستهدف (${offTargetKpis.length} مؤشر): ${topOffTarget} وربطها بخطط تصحيحية (CAPA) محددة المدة.`
    );
  } else {
    managementRecommendations.push(
      "جميع مؤشرات الأداء المخبرية الحالية محققة للأهداف المعتمدة (100%) — يوصى بالاستمرار في المراقبة الدورية وتوثيق الاستدامة لاعتماد CBAHI / CAP."
    );
  }

  if (criticalSummary.exceededDaysCount > 0) {
    const peakInfo = criticalSummary.peakDay
      ? ` (أعلى ذروة ${criticalSummary.peakDay.totalCritical} نتائج بتاريخ ${criticalSummary.peakDay.dateKey})`
      : "";
    managementRecommendations.push(
      `رُصدت ${criticalSummary.exceededDaysCount} أيام تجاوزت الحد اليومي للنتائج الحرجة (≤ ${criticalSummary.thresholdLimit}/يوم)${peakInfo} — يوصى بمراجعة توزيع تغطية الشفتات وأوقات ذروة الطوارئ.`
    );
  } else {
    managementRecommendations.push(
      `حجم النتائج الحرجة اليومي بقي بالكامل ضمن الحد الآمن المعتمد (≤ ${criticalSummary.thresholdLimit} نتائج/يوم) طوال آخر 30 يوماً.`
    );
  }

  if (criticalSummary.slaComplianceRate < 95 || criticalSummary.totalSlaBreaches > 0) {
    managementRecommendations.push(
      `نسبة الالتزام بزمن التبليغ الحرج (SLA ≤ 15 دقيقة) تبلغ ${criticalSummary.slaComplianceRate}% مع ${criticalSummary.totalSlaBreaches} حالة تأخير — يوصى بتفعيل التنبيه المبكر والتدقيق على إجراءات Read-Back.`
    );
  }

  if (openCapa > 0) {
    managementRecommendations.push(
      `توجد ${openCapa} خطة تصحيحية (CAPA) مفتوحة قيد المتابعة — يوصى بتحديد موعد التحقق من الفعالية وإغلاقها قبل جولة الاعتماد القادمة.`
    );
  } else {
    managementRecommendations.push(
      `نسبة إغلاق سجلات عدم المطابقة وخطط CAPA تبلغ ${closureRatePct}% (${closedCapa}/${totalCapa}) مع اكتمال تحليل السبب الجذري (RCA).`
    );
  }

  const startKey = criticalSeries[0]?.dateKey || now.toISOString().slice(0, 10);
  const endKey = criticalSeries[criticalSeries.length - 1]?.dateKey || now.toISOString().slice(0, 10);
  const generatedAtIso = now.toISOString();
  const generatedAtDisplay = `${generatedAtIso.slice(0, 10)} ${generatedAtIso.slice(11, 16)} UTC`;

  return {
    hospitalName: input.hospitalName || "مستشفى الحياة الوطني — أبها · نظام TechnoLabs v3.5 Pro",
    reportTitle: input.reportTitle || "التقرير التنفيذي لجودة المختبر ومؤشرات الأداء (Lab Quality Report)",
    periodLabel: input.periodLabel || `${startKey} إلى ${endKey} (آخر 30 يوماً)`,
    preparedBy: input.preparedBy || "إدارة جودة المختبر — TechnoLabs Pro",
    generatedAtIso,
    generatedAtDisplay,
    verificationSeal: computeVerificationSeal(
      `${generatedAtIso}|${totalKpis}|${achievedCount}|${criticalSummary.total30Days}|${totalCapa}`
    ),
    kpis,
    capaLogs,
    criticalSeries,
    criticalSummary,
    kpiMetrics: {
      totalKpis,
      achievedCount,
      warningCount,
      criticalCount,
      overallCompliancePct,
      phaseBreakdown,
    },
    capaMetrics: {
      totalCapa,
      closedCapa,
      openCapa,
      closureRatePct,
    },
    managementRecommendations,
  };
}

// ---------------------------------------------------------------------------
// Multi-Page A4 Formatted Management PDF Renderer (Canvas RTL -> PDF 1.4)
// ---------------------------------------------------------------------------

const PAGE_WIDTH = 1240;
const PAGE_HEIGHT = 1754;
const MARGIN = 60;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const RIGHT_X = PAGE_WIDTH - MARGIN;
const FONT_STACK = '"Cairo", "Plus Jakarta Sans", "Segoe UI", Tahoma, sans-serif';
const MONO_STACK = '"JetBrains Mono", ui-monospace, Menlo, monospace';

function createA4Canvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = PAGE_WIDTH;
  canvas.height = PAGE_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D canvas context for PDF generation.");
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.textBaseline = "top";
  return { canvas, ctx };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const str = String(text || "—").trim();
  if (ctx.measureText(str).width <= maxWidth) return str;
  let out = str;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const clean = String(text || "").trim();
  if (!clean) return ["—"];
  const paragraphs = clean.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

function drawReportHeader(
  ctx: CanvasRenderingContext2D,
  data: LabQualityReportData,
  sectionTitle: string,
  sectionSubtitle: string
): number {
  drawRoundedRect(ctx, MARGIN, 44, CONTENT_WIDTH, 154, 16);
  ctx.fillStyle = "#0f172a";
  ctx.fill();

  // Accent bar on right edge (RTL anchor)
  drawRoundedRect(ctx, RIGHT_X - 10, 44, 10, 154, 4);
  ctx.fillStyle = "#0284c7";
  ctx.fill();

  ctx.textAlign = "right";
  ctx.fillStyle = "#38bdf8";
  ctx.font = `700 17px ${FONT_STACK}`;
  ctx.fillText(data.hospitalName, RIGHT_X - 28, 64);

  ctx.fillStyle = "#ffffff";
  ctx.font = `800 28px ${FONT_STACK}`;
  ctx.fillText(truncateText(ctx, sectionTitle, CONTENT_WIDTH - 250), RIGHT_X - 28, 96);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = `500 16px ${FONT_STACK}`;
  ctx.fillText(`${sectionSubtitle}   ·   الفترة: ${data.periodLabel}`, RIGHT_X - 28, 146);

  // Accreditation & verification seal block on left
  ctx.textAlign = "left";
  ctx.fillStyle = "#94a3b8";
  ctx.font = `700 13px ${FONT_STACK}`;
  ctx.fillText("CBAHI · CAP · ISO 15189", MARGIN + 26, 68);

  ctx.fillStyle = "#e2e8f0";
  ctx.font = `600 15px ${MONO_STACK}`;
  ctx.fillText(data.verificationSeal, MARGIN + 26, 98);

  ctx.fillStyle = "#94a3b8";
  ctx.font = `500 13px ${MONO_STACK}`;
  ctx.fillText(data.generatedAtDisplay, MARGIN + 26, 128);

  ctx.textAlign = "right";
  return 222;
}

function drawReportFooter(
  ctx: CanvasRenderingContext2D,
  data: LabQualityReportData,
  pageNumber: number,
  totalPages: number
) {
  ctx.beginPath();
  ctx.moveTo(MARGIN, PAGE_HEIGHT - 80);
  ctx.lineTo(RIGHT_X, PAGE_HEIGHT - 80);
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = "right";
  ctx.fillStyle = "#475569";
  ctx.font = `600 14px ${FONT_STACK}`;
  ctx.fillText(
    `تقرير إدارة جودة المختبر الرسمي (Management Quality Report) · أُعد بواسطة: ${data.preparedBy}`,
    RIGHT_X,
    PAGE_HEIGHT - 60
  );

  ctx.textAlign = "left";
  ctx.fillStyle = "#475569";
  ctx.font = `600 14px ${MONO_STACK}`;
  ctx.fillText(`Page ${pageNumber} / ${totalPages}  |  ${data.verificationSeal}`, MARGIN, PAGE_HEIGHT - 60);
  ctx.textAlign = "right";
}

function drawExecutiveCards(
  ctx: CanvasRenderingContext2D,
  y: number,
  cards: Array<{ label: string; value: string; sub: string; accent: string; bg?: string; border?: string }>
): number {
  const gap = 16;
  const width = (CONTENT_WIDTH - gap * (cards.length - 1)) / cards.length;
  const height = 114;

  for (let i = 0; i < cards.length; i += 1) {
    const x = RIGHT_X - width * (i + 1) - gap * i;
    const card = cards[i];
    drawRoundedRect(ctx, x, y, width, height, 12);
    ctx.fillStyle = card.bg || "#f8fafc";
    ctx.fill();
    ctx.strokeStyle = card.border || "#cbd5e1";
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.textAlign = "right";
    ctx.fillStyle = "#475569";
    ctx.font = `700 15px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, card.label, width - 26), x + width - 16, y + 16);

    ctx.fillStyle = card.accent;
    ctx.font = `800 32px ${FONT_STACK}`;
    ctx.fillText(card.value, x + width - 16, y + 44);

    ctx.fillStyle = "#64748b";
    ctx.font = `600 13px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, card.sub, width - 26), x + width - 16, y + 86);
  }
  return y + height + 26;
}

function drawCriticalTrendsChart(
  ctx: CanvasRenderingContext2D,
  y: number,
  data: LabQualityReportData
): number {
  const boxHeight = 350;
  drawRoundedRect(ctx, MARGIN, y, CONTENT_WIDTH, boxHeight, 14);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.textAlign = "right";
  ctx.fillStyle = "#0f172a";
  ctx.font = `800 19px ${FONT_STACK}`;
  ctx.fillText(
    "اتجاهات النتائج الحرجة خلال آخر 30 يوماً (30-Day Critical Results Trend)",
    RIGHT_X - 24,
    y + 18
  );

  ctx.fillStyle = "#64748b";
  ctx.font = `600 13px ${FONT_STACK}`;
  ctx.fillText(
    `الحد اليومي المعتمد: ≤ ${data.criticalSummary.thresholdLimit} نتائج/يوم   ·   الأحمر: تجاوز الحد   ·   العنبر: عند الحد   ·   الأزرق: آمن`,
    RIGHT_X - 24,
    y + 46
  );

  // Plot area (LTR chronological axis)
  const plotLeft = MARGIN + 58;
  const plotRight = RIGHT_X - 26;
  const plotTop = y + 84;
  const plotBottom = y + boxHeight - 48;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const series = data.criticalSeries;
  const threshold = data.criticalSummary.thresholdLimit;
  const peakVal = Math.max(...series.map((d) => d.totalCritical), threshold + 2, 6);
  const yMax = peakVal % 2 === 0 ? peakVal + 2 : peakVal + 1;

  // Horizontal grid lines + Y-axis labels
  const step = yMax <= 10 ? 2 : 3;
  ctx.textAlign = "right";
  ctx.font = `600 12px ${MONO_STACK}`;
  for (let v = 0; v <= yMax; v += step) {
    const gy = plotBottom - (v / yMax) * plotH;
    ctx.beginPath();
    ctx.moveTo(plotLeft, gy);
    ctx.lineTo(plotRight, gy);
    ctx.strokeStyle = v === 0 ? "#94a3b8" : "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#475569";
    ctx.fillText(String(v), plotLeft - 10, gy - 6);
  }

  // Bars
  const count = Math.max(1, series.length);
  const slotW = plotW / count;
  const barW = Math.max(10, Math.min(24, slotW * 0.64));

  series.forEach((day, idx) => {
    const cx = plotLeft + slotW * idx + slotW / 2;
    const barH = (day.totalCritical / yMax) * plotH;
    const bx = cx - barW / 2;
    const by = plotBottom - barH;

    ctx.fillStyle = day.exceededLimit
      ? "#e11d48"
      : day.severity === "warning"
        ? "#f59e0b"
        : "#0284c7";
    if (barH > 0) {
      drawRoundedRect(ctx, bx, by, barW, barH, 4);
      ctx.fill();
    }

    // Value label for breached days
    if (day.exceededLimit) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#be123c";
      ctx.font = `700 11px ${MONO_STACK}`;
      ctx.fillText(String(day.totalCritical), cx, Math.max(plotTop - 14, by - 16));
    }

    // X-axis labels every 3rd day + last day
    if (idx % 3 === 0 || idx === series.length - 1) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#475569";
      ctx.font = `600 11px ${MONO_STACK}`;
      ctx.fillText(day.shortLabel, cx, plotBottom + 10);
    }
  });

  // Dashed threshold line
  const threshY = plotBottom - (threshold / yMax) * plotH;
  ctx.save();
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.moveTo(plotLeft, threshY);
  ctx.lineTo(plotRight, threshY);
  ctx.strokeStyle = "#e11d48";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = "left";
  ctx.fillStyle = "#be123c";
  ctx.font = `700 12px ${FONT_STACK}`;
  ctx.fillText(`الحد المسموح (≤ ${threshold})`, plotLeft + 8, Math.max(plotTop + 2, threshY - 18));

  ctx.textAlign = "right";
  return y + boxHeight + 24;
}

function renderExecutiveCoverPage(
  data: LabQualityReportData,
  totalPages: number
): HTMLCanvasElement {
  const { canvas, ctx } = createA4Canvas();

  let y = drawReportHeader(
    ctx,
    data,
    data.reportTitle,
    "ملخص الجودة التنفيذي ومؤشرات النتائج الحرجة والامتثال"
  );

  y = drawExecutiveCards(ctx, y, [
    {
      label: "مؤشر الامتثال العام (KPIs)",
      value: `${data.kpiMetrics.overallCompliancePct}%`,
      sub: `${data.kpiMetrics.achievedCount} من ${data.kpiMetrics.totalKpis} مؤشر محقق للهدف`,
      accent: data.kpiMetrics.overallCompliancePct >= 85 ? "#15803d" : "#b91c1c",
      bg: data.kpiMetrics.overallCompliancePct >= 85 ? "#f0fdf4" : "#fef2f2",
      border: data.kpiMetrics.overallCompliancePct >= 85 ? "#bbf7d0" : "#fecaca",
    },
    {
      label: "النتائج الحرجة (30 يوماً)",
      value: String(data.criticalSummary.total30Days),
      sub: `المتوسط ${data.criticalSummary.dailyAverage}/يوم · الذروة ${data.criticalSummary.peakDay?.totalCritical ?? 0}`,
      accent: "#0369a1",
    },
    {
      label: "أيام تجاوز الحد اليومي",
      value: String(data.criticalSummary.exceededDaysCount),
      sub: `الحد المعتمد ≤ ${data.criticalSummary.thresholdLimit} نتائج/يوم`,
      accent: data.criticalSummary.exceededDaysCount > 0 ? "#b91c1c" : "#15803d",
      bg: data.criticalSummary.exceededDaysCount > 0 ? "#fff1f2" : "#f0fdf4",
      border: data.criticalSummary.exceededDaysCount > 0 ? "#fecdd3" : "#bbf7d0",
    },
    {
      label: "التزام تبليغ SLA (≤ 15د)",
      value: `${data.criticalSummary.slaComplianceRate}%`,
      sub: `تجاوزات SLA: ${data.criticalSummary.totalSlaBreaches} · CAPA: ${data.capaMetrics.closureRatePct}%`,
      accent: data.criticalSummary.slaComplianceRate >= 95 ? "#15803d" : "#b45309",
    },
  ]);

  // 30-Day Critical Trend Chart directly rendered onto PDF
  y = drawCriticalTrendsChart(ctx, y, data);

  // Exceeded Days Compact Grid
  const exceeded = data.criticalSummary.exceededDays.slice(0, 6);
  drawRoundedRect(ctx, MARGIN, y, CONTENT_WIDTH, exceeded.length > 0 ? 196 : 92, 14);
  ctx.fillStyle = exceeded.length > 0 ? "#fff1f2" : "#f0fdf4";
  ctx.fill();
  ctx.strokeStyle = exceeded.length > 0 ? "#fecdd3" : "#bbf7d0";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.textAlign = "right";
  ctx.fillStyle = exceeded.length > 0 ? "#9f1239" : "#166534";
  ctx.font = `800 18px ${FONT_STACK}`;
  ctx.fillText(
    exceeded.length > 0
      ? `الأيام المتجاوزة للحد اليومي المعتمد (${data.criticalSummary.exceededDaysCount} أيام خلال آخر 30 يوماً)`
      : `✓ جميع الأيام خلال آخر 30 يوماً بقيت ضمن الحد اليومي المسموح (≤ ${data.criticalSummary.thresholdLimit}/يوم)`,
    RIGHT_X - 22,
    y + 18
  );

  if (exceeded.length > 0) {
    const cols = 3;
    const gap = 14;
    const itemW = (CONTENT_WIDTH - 44 - gap * (cols - 1)) / cols;
    const itemH = 62;
    exceeded.forEach((day, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const ix = RIGHT_X - 22 - itemW * (col + 1) - gap * col;
      const iy = y + 54 + row * (itemH + 10);

      drawRoundedRect(ctx, ix, iy, itemW, itemH, 10);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#fda4af";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = "right";
      ctx.fillStyle = "#0f172a";
      ctx.font = `700 14px ${MONO_STACK}`;
      ctx.fillText(day.dateKey, ix + itemW - 14, iy + 12);

      ctx.textAlign = "left";
      ctx.fillStyle = "#be123c";
      ctx.font = `800 13px ${FONT_STACK}`;
      ctx.fillText(`${day.totalCritical} نتيجة (+${day.excessCount})`, ix + 14, iy + 12);

      ctx.textAlign = "right";
      ctx.fillStyle = "#475569";
      ctx.font = `600 12px ${FONT_STACK}`;
      const analytesLabel =
        day.sampleAnalytes.length > 0 ? day.sampleAnalytes.slice(0, 2).join(" · ") : `SLA: ${day.slaBreaches}`;
      ctx.fillText(truncateText(ctx, analytesLabel, itemW - 28), ix + itemW - 14, iy + 36);
    });
    y += 220;
  } else {
    ctx.fillStyle = "#15803d";
    ctx.font = `600 15px ${FONT_STACK}`;
    ctx.fillText(
      "لم تُسجل أي حالات تجاوز يومي للنتائج الحرجة خلال فترة التقرير.",
      RIGHT_X - 22,
      y + 52
    );
    y += 116;
  }

  // Executive Management Recommendations Box
  const maxBoxHeight = PAGE_HEIGHT - 104 - y;
  if (maxBoxHeight >= 140) {
    drawRoundedRect(ctx, MARGIN, y, CONTENT_WIDTH, Math.min(340, maxBoxHeight), 14);
    ctx.fillStyle = "#f0f9ff";
    ctx.fill();
    ctx.strokeStyle = "#bae6fd";
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.textAlign = "right";
    ctx.fillStyle = "#0c4a6e";
    ctx.font = `800 19px ${FONT_STACK}`;
    ctx.fillText("توصيات الإدارة التنفيذية وخطة التحسين (Management Action Points)", RIGHT_X - 24, y + 18);

    let ry = y + 54;
    ctx.fillStyle = "#1e293b";
    ctx.font = `600 15px ${FONT_STACK}`;
    for (let i = 0; i < data.managementRecommendations.length; i += 1) {
      const rec = `${i + 1}. ${data.managementRecommendations[i]}`;
      const lines = wrapText(ctx, rec, CONTENT_WIDTH - 52);
      for (const line of lines) {
        if (ry > y + Math.min(340, maxBoxHeight) - 28) break;
        ctx.fillText(line, RIGHT_X - 24, ry);
        ry += 24;
      }
      ry += 6;
    }
  }

  drawReportFooter(ctx, data, 1, totalPages);
  return canvas;
}

function renderKpiMatrixPages(
  data: LabQualityReportData,
  startPageNumber: number,
  totalPages: number
): HTMLCanvasElement[] {
  const ROWS_PER_PAGE = 15;
  const pages: HTMLCanvasElement[] = [];
  const totalKpis = data.kpis.length;
  const chunkCount = Math.max(1, Math.ceil(totalKpis / ROWS_PER_PAGE));

  for (let p = 0; p < chunkCount; p += 1) {
    const { canvas, ctx } = createA4Canvas();
    const slice = data.kpis.slice(p * ROWS_PER_PAGE, (p + 1) * ROWS_PER_PAGE);
    const pageNum = startPageNumber + p;

    let y = drawReportHeader(
      ctx,
      data,
      chunkCount > 1
        ? `مصفوفة مؤشرات الأداء الشهرية للمختبر (${p + 1}/${chunkCount})`
        : "مصفوفة مؤشرات الأداء الشهرية للمختبر (Monthly Lab KPIs)",
      "تقييم القراءات الفعلية مقابل الأهداف المعتمدة ومعايير CBAHI / CAP / AABB"
    );

    // Phase breakdown summary strip on first KPI page
    if (p === 0 && data.kpiMetrics.phaseBreakdown.length > 0) {
      const phases = data.kpiMetrics.phaseBreakdown.slice(0, 5);
      const gap = 10;
      const w = (CONTENT_WIDTH - gap * (phases.length - 1)) / phases.length;
      phases.forEach((ph, idx) => {
        const px = RIGHT_X - w * (idx + 1) - gap * idx;
        drawRoundedRect(ctx, px, y, w, 74, 10);
        ctx.fillStyle = "#f8fafc";
        ctx.fill();
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = "right";
        ctx.fillStyle = "#475569";
        ctx.font = `700 12px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, ph.phase.split("(")[0].trim(), w - 18), px + w - 10, y + 10);

        ctx.fillStyle = ph.compliancePct >= 85 ? "#15803d" : ph.compliancePct >= 65 ? "#b45309" : "#b91c1c";
        ctx.font = `800 22px ${FONT_STACK}`;
        ctx.fillText(`${ph.compliancePct}%`, px + w - 10, y + 32);

        ctx.textAlign = "left";
        ctx.fillStyle = "#64748b";
        ctx.font = `600 12px ${MONO_STACK}`;
        ctx.fillText(`${ph.achieved}/${ph.total}`, px + 10, y + 40);
      });
      ctx.textAlign = "right";
      y += 96;
    }

    // Table header
    const cols: Array<{
      header: string;
      ratio: number;
      align?: "right" | "left";
      mono?: boolean;
    }> = [
      { header: "الرمز", ratio: 0.08, mono: true, align: "left" },
      { header: "مؤشر الأداء الرئيسي (KPI)", ratio: 0.31 },
      { header: "المعيار المرجعي", ratio: 0.14, align: "left" },
      { header: "المستهدف", ratio: 0.10, mono: true, align: "left" },
      { header: "السابق", ratio: 0.09, mono: true, align: "left" },
      { header: "الفعلي", ratio: 0.10, mono: true, align: "left" },
      { header: "التقييم الإداري", ratio: 0.18 },
    ];
    const colWidths = cols.map((c) => c.ratio * CONTENT_WIDTH);

    drawRoundedRect(ctx, MARGIN, y, CONTENT_WIDTH, 46, 8);
    ctx.fillStyle = "#0f172a";
    ctx.fill();

    let cursorRight = RIGHT_X;
    cols.forEach((col, idx) => {
      const cw = colWidths[idx];
      ctx.fillStyle = "#f8fafc";
      ctx.font = `700 14px ${FONT_STACK}`;
      if (col.align === "left") {
        ctx.textAlign = "left";
        ctx.fillText(truncateText(ctx, col.header, cw - 14), cursorRight - cw + 8, y + 14);
      } else {
        ctx.textAlign = "right";
        ctx.fillText(truncateText(ctx, col.header, cw - 14), cursorRight - 8, y + 14);
      }
      cursorRight -= cw;
    });
    y += 50;

    const rowHeight = 72;
    slice.forEach((kpi, rIdx) => {
      const rowBg =
        kpi.status === "critical"
          ? "#fff1f2"
          : kpi.status === "warning"
            ? "#fffbeb"
            : rIdx % 2 === 1
              ? "#f8fafc"
              : "#ffffff";
      ctx.fillStyle = rowBg;
      ctx.fillRect(MARGIN, y, CONTENT_WIDTH, rowHeight);

      ctx.beginPath();
      ctx.moveTo(MARGIN, y + rowHeight);
      ctx.lineTo(RIGHT_X, y + rowHeight);
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      ctx.stroke();

      const statusColor =
        kpi.status === "critical"
          ? "#b91c1c"
          : kpi.status === "warning"
            ? "#b45309"
            : "#15803d";

      const cells = [
        kpi.code,
        kpi.name,
        kpi.standard,
        `${kpi.dir === "min" ? "≤" : "≥"} ${kpi.target}${kpi.unit}`,
        `${kpi.prev}${kpi.unit}`,
        `${kpi.actual}${kpi.unit}`,
        kpi.isAchieved ? "✓ مطابق للمستهدف" : `${kpi.statusLabelAr} (-${kpi.shortfallPct}%)`,
      ];

      let colRight = RIGHT_X;
      cols.forEach((col, cIdx) => {
        const cw = colWidths[cIdx];
        const value = cells[cIdx];
        ctx.fillStyle = cIdx === 5 || cIdx === 6 ? statusColor : "#0f172a";
        ctx.font = col.mono ? `700 14px ${MONO_STACK}` : cIdx === 6 ? `800 13px ${FONT_STACK}` : `600 14px ${FONT_STACK}`;

        if (cIdx === 1) {
          // Wrap KPI name up to 2 lines + phase sub-label
          ctx.textAlign = "right";
          const nameLines = wrapText(ctx, value, cw - 16).slice(0, 2);
          ctx.fillText(nameLines[0] || value, colRight - 8, y + 12);
          if (nameLines[1]) {
            ctx.fillText(truncateText(ctx, nameLines[1], cw - 16), colRight - 8, y + 34);
          } else {
            ctx.fillStyle = "#64748b";
            ctx.font = `500 12px ${FONT_STACK}`;
            ctx.fillText(truncateText(ctx, kpi.phase, cw - 16), colRight - 8, y + 38);
          }
        } else if (col.align === "left") {
          ctx.textAlign = "left";
          ctx.fillText(truncateText(ctx, value, cw - 14), colRight - cw + 8, y + 26);
        } else {
          ctx.textAlign = "right";
          ctx.fillText(truncateText(ctx, value, cw - 14), colRight - 8, y + 26);
        }
        colRight -= cw;
      });
      y += rowHeight;
    });

    drawReportFooter(ctx, data, pageNum, totalPages);
    pages.push(canvas);
  }

  return pages;
}

function renderCapaAndSignOffPage(
  data: LabQualityReportData,
  pageNumber: number,
  totalPages: number
): HTMLCanvasElement {
  const { canvas, ctx } = createA4Canvas();

  let y = drawReportHeader(
    ctx,
    data,
    "سجل عدم المطابقة والإجراءات التصحيحية (OVR / CAPA) والاعتماد الإداري",
    "توثيق السبب الجذري (RCA)، الإجراء التصحيحي والوقائي، وتوقيعات إدارة المختبر"
  );

  y = drawExecutiveCards(ctx, y, [
    {
      label: "إجمالي سجلات CAPA / OVR",
      value: String(data.capaMetrics.totalCapa),
      sub: "حوادث وانحرافات موثقة",
      accent: "#0f172a",
    },
    {
      label: "سجلات مغلقة ومعتمدة",
      value: String(data.capaMetrics.closedCapa),
      sub: "تم التحقق من الفعالية",
      accent: "#15803d",
      bg: "#f0fdf4",
      border: "#bbf7d0",
    },
    {
      label: "خطط مفتوحة قيد المتابعة",
      value: String(data.capaMetrics.openCapa),
      sub: "تتطلب متابعة الإغلاق",
      accent: data.capaMetrics.openCapa > 0 ? "#b45309" : "#15803d",
    },
    {
      label: "معدل إغلاق CAPA",
      value: `${data.capaMetrics.closureRatePct}%`,
      sub: "معيار الاعتماد CBAHI / CAP",
      accent: "#0369a1",
    },
  ]);

  // CAPA Cards List (up to 5 detailed records cleanly formatted)
  const records = data.capaLogs.slice(0, 5);
  ctx.textAlign = "right";
  ctx.fillStyle = "#0f172a";
  ctx.font = `800 19px ${FONT_STACK}`;
  ctx.fillText("تفاصيل سجلات عدم المطابقة والإجراءات التصحيحية والوقائية (CAPA)", RIGHT_X, y);
  y += 34;

  if (records.length === 0) {
    drawRoundedRect(ctx, MARGIN, y, CONTENT_WIDTH, 92, 12);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.strokeStyle = "#e2e8f0";
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#64748b";
    ctx.font = `600 17px ${FONT_STACK}`;
    ctx.fillText("لا توجد سجلات عدم مطابقة أو خطط CAPA مسجلة خلال هذه الفترة.", PAGE_WIDTH / 2, y + 34);
    ctx.textAlign = "right";
    y += 112;
  } else {
    for (const item of records) {
      if (y > PAGE_HEIGHT - 360) break;
      const cardH = 166;
      drawRoundedRect(ctx, MARGIN, y, CONTENT_WIDTH, cardH, 12);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = item.isClosed ? "#cbd5e1" : "#fcd34d";
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Top bar of card
      ctx.fillStyle = item.isClosed ? "#f8fafc" : "#fffbeb";
      drawRoundedRect(ctx, MARGIN + 1, y + 1, CONTENT_WIDTH - 2, 40, 11);
      ctx.fill();

      ctx.textAlign = "right";
      ctx.fillStyle = "#0f172a";
      ctx.font = `800 15px ${FONT_STACK}`;
      ctx.fillText(`${item.type}   ·   المسؤول: ${item.owner}`, RIGHT_X - 18, y + 11);

      ctx.textAlign = "left";
      ctx.fillStyle = item.isClosed ? "#15803d" : "#b45309";
      ctx.font = `800 14px ${FONT_STACK}`;
      ctx.fillText(`${item.status}   |   ${item.date}`, MARGIN + 18, y + 12);

      // Details body
      ctx.textAlign = "right";
      ctx.fillStyle = "#1e293b";
      ctx.font = `700 14px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, `الوصف: ${item.desc}`, CONTENT_WIDTH - 36), RIGHT_X - 18, y + 52);

      ctx.fillStyle = "#475569";
      ctx.font = `600 14px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, `السبب الجذري (RCA): ${item.rca}`, CONTENT_WIDTH - 36), RIGHT_X - 18, y + 84);

      ctx.fillStyle = "#047857";
      ctx.font = `700 14px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, `الإجراء التصحيحي (CAPA): ${item.capa}`, CONTENT_WIDTH - 36), RIGHT_X - 18, y + 116);

      y += cardH + 16;
    }
  }

  // Management Sign-Off & Official Approval Block pinned neatly above footer
  const signY = Math.max(y + 18, PAGE_HEIGHT - 290);
  drawRoundedRect(ctx, MARGIN, signY, CONTENT_WIDTH, 184, 14);
  ctx.fillStyle = "#f8fafc";
  ctx.fill();
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.3;
  ctx.stroke();

  ctx.textAlign = "right";
  ctx.fillStyle = "#0f172a";
  ctx.font = `800 18px ${FONT_STACK}`;
  ctx.fillText("اعتماد وتوقيع الإدارة التنفيذية وجودة المختبر (Management Review Sign-Off)", RIGHT_X - 24, signY + 18);

  const signers = [
    { role: "مسؤول جودة المختبر (Quality Officer)", sub: "مراجعة مؤشرات الأداء و CAPA" },
    { role: "مدير المختبر وبنك الدم (Lab Director)", sub: "الاعتماد الفني والتشغيلي" },
    { role: "المدير الطبي / إدارة الجودة (Medical Director)", sub: "مراجعة الإدارة العليا (CBAHI)" },
  ];
  const sGap = 24;
  const sW = (CONTENT_WIDTH - 48 - sGap * 2) / 3;
  signers.forEach((s, idx) => {
    const sx = RIGHT_X - 24 - sW * (idx + 1) - sGap * idx;
    const sy = signY + 58;
    ctx.textAlign = "right";
    ctx.fillStyle = "#1e293b";
    ctx.font = `700 14px ${FONT_STACK}`;
    ctx.fillText(s.role, sx + sW, sy);

    ctx.fillStyle = "#64748b";
    ctx.font = `500 12px ${FONT_STACK}`;
    ctx.fillText(s.sub, sx + sW, sy + 24);

    // Signature line
    ctx.beginPath();
    ctx.moveTo(sx, sy + 84);
    ctx.lineTo(sx + sW, sy + 84);
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = "#64748b";
    ctx.font = `600 12px ${FONT_STACK}`;
    ctx.fillText("الاسم والتوقيع والتاريخ", sx + sW, sy + 92);
  });

  drawReportFooter(ctx, data, pageNumber, totalPages);
  return canvas;
}

async function canvasToJpegPage(canvas: HTMLCanvasElement): Promise<PdfJpegPageInput> {
  const jpegBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Failed to encode report page as JPEG."))),
      "image/jpeg",
      0.92
    );
  });
  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  return { jpegBytes, widthPx: canvas.width, heightPx: canvas.height };
}

/**
 * Renders a formatted multi-page A4 Management Lab Quality Report into a binary PDF Blob.
 */
export async function renderLabQualityReportToPdf(
  reportData: LabQualityReportData
): Promise<{ blob: Blob; bytes: Uint8Array; pageCount: number; filename: string; sizeKb: number }> {
  const kpiPageCount = Math.max(1, Math.ceil(reportData.kpis.length / 15));
  const totalPages = 1 + kpiPageCount + 1;

  const canvases: HTMLCanvasElement[] = [
    renderExecutiveCoverPage(reportData, totalPages),
    ...renderKpiMatrixPages(reportData, 2, totalPages),
    renderCapaAndSignOffPage(reportData, 2 + kpiPageCount, totalPages),
  ];

  const jpegPages = await Promise.all(canvases.map(canvasToJpegPage));
  const bytes = buildPdfFromJpegPages(jpegPages);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([buffer], { type: "application/pdf" });
  const filename = buildQualityReportPdfFilename(
    reportData.criticalSummary.thresholdLimit ? `Limit_${reportData.criticalSummary.thresholdLimit}` : "30D",
    new Date(reportData.generatedAtIso)
  );

  return {
    blob,
    bytes,
    pageCount: jpegPages.length,
    filename,
    sizeKb: Math.max(1, Math.round(bytes.byteLength / 1024)),
  };
}

/**
 * High-level function to export the current lab quality reports as a formatted A4 PDF
 * and trigger an immediate browser file download for management reporting.
 */
export async function exportLabQualityReportPdf(
  input: LabQualityReportInput = {}
): Promise<ExportLabQualityReportResult> {
  const stored = readCurrentLabQualityRecordsFromStorage();
  const mergedInput: LabQualityReportInput = {
    ...input,
    kpis: Array.isArray(input.kpis) && input.kpis.length > 0 ? input.kpis : stored.kpis,
    capaLogs:
      Array.isArray(input.capaLogs) && input.capaLogs.length > 0
        ? input.capaLogs
        : stored.capaLogs,
  };

  const reportData = buildLabQualityReportData(mergedInput);
  const rendered = await renderLabQualityReportToPdf(reportData);

  if (typeof document !== "undefined" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    const objectUrl = URL.createObjectURL(rendered.blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = rendered.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }

  return {
    ...rendered,
    reportData,
  };
}
