import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { THEME_CHANGE_EVENT } from "../lib/themePreference";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  FileDown,
  Flame,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  build30DayCriticalTrendsSeries,
  summarize30DayCriticalTrends,
  type CriticalTrendDayPoint,
  type RawCriticalResult,
} from "../lib/criticalTrends";
import { evaluateKpiThreshold } from "../lib/kpiThreshold";
import {
  exportLabQualityReportPdf,
  type RawLabCapaRecord,
  type RawLabQualityKpi,
} from "../lib/qualityReportPdf";
import { MonthlyQualityTrendsChart } from "./MonthlyQualityTrendsChart";

type ChartViewMode = "composed" | "area";
type WorkspaceLayoutMode = "combined" | "trends_only" | "capa_only";

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: CriticalTrendDayPoint }>;
}

const CriticalTrendTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const day = payload[0].payload;
  return (
    <div
      dir="rtl"
      className="rounded-2xl bg-slate-900/95 text-white border border-slate-700 shadow-xl px-3.5 py-3 text-xs space-y-1.5 min-w-[210px]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-700/80 pb-1.5">
        <span className="font-black text-sky-300 tabular-nums">{day.dateKey}</span>
        {day.exceededLimit ? (
          <span className="px-2 py-0.5 rounded-md bg-rose-500/25 border border-rose-400/50 text-rose-200 font-black text-[10px]">
            ⚠️ تجاوز الحد المسموح
          </span>
        ) : day.severity === "warning" ? (
          <span className="px-2 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/50 text-amber-200 font-black text-[10px]">
            عند الحد الأقصى
          </span>
        ) : (
          <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-black text-[10px]">
            ✓ ضمن الحد المسموح
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 pt-0.5">
        <div>
          <div className="text-[10px] text-slate-400">النتائج الحرجة</div>
          <div className={`text-sm font-black tabular-nums ${day.exceededLimit ? "text-rose-400" : "text-white"}`}>
            {day.totalCritical} نتيجة
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-400">الحد اليومي المسموح</div>
          <div className="text-sm font-black text-slate-200 tabular-nums">≤ {day.thresholdLimit}</div>
        </div>
      </div>

      {day.exceededLimit && (
        <div className="text-[11px] font-bold text-rose-300">
          تجاوز بمقدار <span className="tabular-nums font-black">+{day.excessCount}</span> عن الحد المعتمد
        </div>
      )}

      {day.slaBreaches > 0 && (
        <div className="text-[11px] font-bold text-amber-300">
          تجاوز مؤقت التبليغ (SLA 15د): <span className="tabular-nums font-black">{day.slaBreaches}</span>
        </div>
      )}

      {day.sampleAnalytes.length > 0 && (
        <div className="pt-1 border-t border-slate-700/80">
          <div className="text-[10px] text-slate-400 mb-1">أبرز القيم الحرجة المرصودة:</div>
          <div className="flex flex-wrap gap-1">
            {day.sampleAnalytes.map((a, idx) => (
              <span
                key={`${day.dateKey}-a-${idx}`}
                dir="ltr"
                className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-200"
              >
                {a}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

interface BreachDotProps {
  cx?: number;
  cy?: number;
  payload?: CriticalTrendDayPoint;
}

const BreachHighlightDot: React.FC<BreachDotProps> = ({ cx, cy, payload }) => {
  if (typeof cx !== "number" || typeof cy !== "number" || !payload) return null;
  if (payload.exceededLimit) {
    return (
      <g>
        <circle cx={cx} cy={cy} r={8} fill="#e11d48" fillOpacity={0.22} />
        <circle cx={cx} cy={cy} r={4.5} fill="#e11d48" stroke="#ffffff" strokeWidth={1.8} />
      </g>
    );
  }
  if (payload.severity === "warning") {
    return <circle cx={cx} cy={cy} r={3.5} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.5} />;
  }
  return <circle cx={cx} cy={cy} r={2.5} fill="#0284c7" stroke="#ffffff" strokeWidth={1.2} />;
};

export interface QualityKpisWorkspaceProps {
  embeddedTrendsOnly?: boolean;
}

export const QualityKpisWorkspace: React.FC<QualityKpisWorkspaceProps> = ({
  embeddedTrendsOnly = false,
}) => {
  const [liveRecords, setLiveRecords] = useState<RawCriticalResult[]>([]);
  const [liveKpis, setLiveKpis] = useState<RawLabQualityKpi[]>([]);
  const [liveCapaLogs, setLiveCapaLogs] = useState<RawLabCapaRecord[]>([]);
  const [loadingSync, setLoadingSync] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<{
    tone: "success" | "error";
    message: string;
    detail?: string;
  } | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");
  const [thresholdLimit, setThresholdLimit] = useState<number>(5);
  const [chartMode, setChartMode] = useState<ChartViewMode>("composed");
  const [includeBaseline, setIncludeBaseline] = useState<boolean>(true);
  const [layoutMode, setLayoutMode] = useState<WorkspaceLayoutMode>(
    embeddedTrendsOnly ? "trends_only" : "combined"
  );
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const capaFrameRef = useRef<HTMLIFrameElement | null>(null);
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(() =>
    typeof document !== "undefined" ? document.documentElement.classList.contains("dark") : false
  );

  useEffect(() => {
    const syncFromDom = () => {
      const darkNow = document.documentElement.classList.contains("dark");
      setIsDarkTheme(darkNow);
      try {
        capaFrameRef.current?.contentWindow?.postMessage(
          { type: "TECHNOLAB_THEME_SYNC", theme: darkNow ? "dark" : "light" },
          window.location.origin
        );
      } catch {
        // Ignore cross-frame timing errors
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, syncFromDom);
    window.addEventListener("storage", syncFromDom);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, syncFromDom);
      window.removeEventListener("storage", syncFromDom);
    };
  }, []);

  const fetchLiveCriticalResults = useCallback(async () => {
    setLoadingSync(true);
    try {
      const res = await fetch("/api/worker", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const records = Array.isArray(data?.criticalResults)
          ? (data.criticalResults as RawCriticalResult[])
          : [];
        setLiveRecords(records);
        if (Array.isArray(data?.kpis) && data.kpis.length > 0) {
          setLiveKpis(data.kpis as RawLabQualityKpi[]);
        }
        if (Array.isArray(data?.capaLogs) && data.capaLogs.length > 0) {
          setLiveCapaLogs(data.capaLogs as RawLabCapaRecord[]);
        }
        setLastSyncedAt(
          new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
        );
      }
    } catch {
      // Non-fatal fallback to baseline trend series
    } finally {
      setLoadingSync(false);
    }
  }, []);

  useEffect(() => {
    void fetchLiveCriticalResults();
  }, [fetchLiveCriticalResults]);

  const series = useMemo(
    () =>
      build30DayCriticalTrendsSeries({
        liveRecords,
        thresholdLimit,
        includeClinicalBaseline: includeBaseline,
      }),
    [liveRecords, thresholdLimit, includeBaseline]
  );

  const summary = useMemo(() => summarize30DayCriticalTrends(series), [series]);
  const slaThresholdEval = useMemo(
    () =>
      evaluateKpiThreshold({
        actual: summary.slaComplianceRate,
        target: 95,
        dir: "max",
      }),
    [summary.slaComplianceRate]
  );

  const activeSelectedDay = useMemo(() => {
    if (!selectedDayKey) return summary.exceededDays[summary.exceededDays.length - 1] || null;
    return series.find((d) => d.dateKey === selectedDayKey) || null;
  }, [selectedDayKey, series, summary.exceededDays]);

  const yAxisMax = useMemo(() => {
    const peakVal = summary.peakDay?.totalCritical ?? 0;
    const rawMax = Math.max(thresholdLimit + 3, peakVal + 2, 8);
    return rawMax % 2 === 0 ? rawMax : rawMax + 1;
  }, [summary.peakDay, thresholdLimit]);

  const yAxisTicks = useMemo(() => {
    const step = yAxisMax <= 10 ? 2 : 3;
    const ticks: number[] = [];
    for (let v = 0; v <= yAxisMax; v += step) {
      ticks.push(v);
    }
    if (ticks[ticks.length - 1] !== yAxisMax) ticks.push(yAxisMax);
    return ticks;
  }, [yAxisMax]);

  const handleExportQualityPdf = useCallback(async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    setExportFeedback(null);
    try {
      const result = await exportLabQualityReportPdf({
        kpis: liveKpis,
        capaLogs: liveCapaLogs,
        criticalSeries: series,
        criticalSummary: summary,
        thresholdLimit,
        includeClinicalBaseline: includeBaseline,
      });
      setExportFeedback({
        tone: "success",
        message: `تم تصدير تقرير جودة المختبر بصيغة PDF بنجاح (${result.pageCount} صفحات · ${result.sizeKb} KB)`,
        detail: `${result.filename} — نسبة الامتثال ${result.reportData.kpiMetrics.overallCompliancePct}% (${result.reportData.kpiMetrics.achievedCount}/${result.reportData.kpiMetrics.totalKpis} مؤشر)`,
      });
    } catch (err) {
      setExportFeedback({
        tone: "error",
        message: "تعذر إنشاء ملف PDF لتقرير الجودة حالياً.",
        detail: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setExportingPdf(false);
    }
  }, [exportingPdf, liveKpis, liveCapaLogs, series, summary, thresholdLimit, includeBaseline]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data && event.data.type === "TECHNOLAB_EXPORT_QUALITY_PDF") {
        void handleExportQualityPdf();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [handleExportQualityPdf]);

  return (
    <div
      dir="rtl"
      className={
        embeddedTrendsOnly
          ? "flex-1 flex flex-col bg-slate-50 dark:bg-slate-950 transition-colors"
          : "flex-1 flex flex-col bg-slate-50 dark:bg-slate-950 min-h-[calc(100vh-3.5rem)] transition-colors"
      }
    >
      {/* Top Executive Quality Header & View Switcher */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 transition-colors">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/70 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100">
              جودة المختبر ومؤشرات الأداء (Quality KPIs) — التحليلات والاتجاهات
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
              تحليل بياني تفاعلي (Recharts) لاتجاهات النتائج الحرجة (30 يوماً) والأداء الشهري لمؤشرات الجودة (12 شهراً) وفق معايير CBAHI / CAP
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!embeddedTrendsOnly && (
            <div
              role="group"
              aria-label="وضع عرض صفحة الجودة"
              className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800 p-1 text-xs font-bold"
            >
              <button
                type="button"
                onClick={() => setLayoutMode("combined")}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  layoutMode === "combined"
                    ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                عرض موحّد
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode("trends_only")}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  layoutMode === "trends_only"
                    ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                الرسوم والاتجاهات
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode("capa_only")}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  layoutMode === "capa_only"
                    ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                نظام CAPA v3.5
              </button>
            </div>
          )}

          <button
            type="button"
            data-testid="export-quality-pdf-btn"
            aria-label="تصدير تقرير جودة المختبر بصيغة PDF للإدارة"
            onClick={() => void handleExportQualityPdf()}
            disabled={exportingPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black shadow-xs transition cursor-pointer disabled:opacity-60"
          >
            {exportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{exportingPdf ? "جارٍ تجهيز PDF..." : "تصدير تقرير الجودة (PDF)"}</span>
          </button>

          <button
            type="button"
            onClick={() => void fetchLiveCriticalResults()}
            disabled={loadingSync}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSync ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>{lastSyncedAt ? `تحديث (${lastSyncedAt})` : "تحديث البيانات"}</span>
          </button>
        </div>
      </div>

      {/* Formatted PDF Export Feedback Banner */}
      {exportFeedback && (
        <div
          role="status"
          aria-live="polite"
          data-testid="quality-pdf-export-banner"
          className={`mx-4 sm:mx-6 mt-3 px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-xs ${
            exportFeedback.tone === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {exportFeedback.tone === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div>
              <div className="font-black">{exportFeedback.message}</div>
              {exportFeedback.detail && (
                <div className="mt-0.5 text-[11px] font-semibold opacity-85" dir="ltr">
                  {exportFeedback.detail}
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            aria-label="إغلاق إشعار التصدير"
            onClick={() => setExportFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Recharts 30-Day Critical Results Trends Section */}
      {layoutMode !== "capa_only" && (
        <section
          aria-label="اتجاهات النتائج الحرجة خلال آخر 30 يوماً"
          data-testid="critical-trends-recharts-section"
          className="px-4 sm:px-6 py-5 max-w-[1440px] w-full mx-auto space-y-4"
        >
          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>إجمالي النتائج الحرجة (30 يوماً)</span>
                <CalendarDays className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span data-testid="critical-total-30d" className="text-2xl font-black text-slate-900 dark:text-slate-100 tabular-nums">
                  {summary.total30Days}
                </span>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                  المتوسط {summary.dailyAverage} / يوم
                </span>
              </div>
            </div>

            <div
              className={`rounded-2xl border p-4 shadow-2xs ${
                summary.exceededDaysCount > 0
                  ? "bg-rose-50/80 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800"
                  : "bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800"
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-rose-800 dark:text-rose-200">
                <span>أيام تجاوزت الحد المسموح</span>
                <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span
                  data-testid="critical-exceeded-days-count"
                  className={`text-2xl font-black tabular-nums ${
                    summary.exceededDaysCount > 0
                      ? "text-rose-700 dark:text-rose-300"
                      : "text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  {summary.exceededDaysCount}
                </span>
                <span className="text-xs font-bold text-rose-700/80 dark:text-rose-300/90 tabular-nums">
                  من أصل 30 يوماً (الحد ≤ {thresholdLimit}/يوم)
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>أعلى ذروة يومية مرصودة</span>
                <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 dark:text-slate-100 tabular-nums">
                  {summary.peakDay ? summary.peakDay.totalCritical : 0}
                </span>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                  {summary.peakDay ? `بتاريخ ${summary.peakDay.dateKey}` : "لا توجد قراءات"}
                </span>
              </div>
            </div>

            <div
              data-testid="sla-threshold-card"
              data-threshold-status={slaThresholdEval.status}
              className={`rounded-2xl border p-4 shadow-2xs transition-colors ${
                slaThresholdEval.status === "critical"
                  ? "bg-red-100 dark:bg-rose-950/50 border-red-300 dark:border-rose-800"
                  : slaThresholdEval.status === "warning"
                    ? "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
              }`}
            >
              <div
                className={`flex items-center justify-between text-xs font-bold ${
                  slaThresholdEval.status === "critical"
                    ? "text-red-900 dark:text-rose-200"
                    : slaThresholdEval.status === "warning"
                      ? "text-amber-900 dark:text-amber-200"
                      : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <span>الالتزام بزمن التبليغ (SLA ≤ 15د)</span>
                {slaThresholdEval.status === "critical" ? (
                  <AlertTriangle className="w-4 h-4 text-red-600 dark:text-rose-400" aria-hidden="true" />
                ) : slaThresholdEval.status === "warning" ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                )}
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span
                  className={`text-2xl font-black tabular-nums ${
                    slaThresholdEval.status === "critical"
                      ? "text-red-800 dark:text-rose-300"
                      : slaThresholdEval.status === "warning"
                        ? "text-amber-800 dark:text-amber-300"
                        : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {summary.slaComplianceRate}%
                </span>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  {summary.totalSlaBreaches > 0
                    ? `${summary.totalSlaBreaches} تأخير SLA · الهدف ≥ 95%`
                    : "0 تأخير SLA · الهدف ≥ 95%"}
                </span>
              </div>
              {!slaThresholdEval.isAchieved && (
                <div
                  className={`mt-1 text-[11px] font-bold tabular-nums ${
                    slaThresholdEval.status === "critical"
                      ? "text-red-800 dark:text-rose-300"
                      : "text-amber-800 dark:text-amber-300"
                  }`}
                >
                  {slaThresholdEval.symbol} {slaThresholdEval.labelAr} (-{slaThresholdEval.shortfallPct}%)
                </div>
              )}
            </div>
          </div>

          {/* Main Recharts Card */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
            {/* Chart Controls Toolbar */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                  <span>مخطط اتجاهات النتائج الحرجة خلال آخر 30 يوماً</span>
                </h2>
                <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-sky-600 dark:bg-sky-400 inline-block" />
                    <span>ضمن الحد المسموح</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
                    <span>عند الحد الأقصى ({thresholdLimit})</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-rose-600 inline-block" />
                    <span>تجاوز الحد المسموح (&gt; {thresholdLimit})</span>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="inline-flex items-center gap-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 font-bold text-slate-700 dark:text-slate-200">
                  <span>الحد اليومي المسموح:</span>
                  <select
                    aria-label="الحد اليومي المسموح للنتائج الحرجة"
                    data-testid="critical-threshold-select"
                    value={thresholdLimit}
                    onChange={(e) => setThresholdLimit(Number(e.target.value))}
                    className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-2 py-0.5 font-black text-rose-700 dark:text-rose-300 tabular-nums cursor-pointer focus:outline-none focus:ring-2 focus:ring-rose-400"
                  >
                    <option value={2}>≤ 2 / يوم</option>
                    <option value={3}>≤ 3 / يوم</option>
                    <option value={4}>≤ 4 / يوم</option>
                    <option value={5}>≤ 5 / يوم (المعتمد)</option>
                    <option value={6}>≤ 6 / يوم</option>
                    <option value={8}>≤ 8 / يوم</option>
                  </select>
                </label>

                <div
                  role="group"
                  aria-label="نوع الرسم البياني"
                  className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 font-bold"
                >
                  <button
                    type="button"
                    data-testid="chart-mode-composed"
                    onClick={() => setChartMode("composed")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                      chartMode === "composed"
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>أعمدة + خط اتجاه</span>
                  </button>
                  <button
                    type="button"
                    data-testid="chart-mode-area"
                    onClick={() => setChartMode("area")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                      chartMode === "area"
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>منحنى مساحي</span>
                  </button>
                </div>

                <label className="inline-flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeBaseline}
                    onChange={(e) => setIncludeBaseline(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-sky-600"
                  />
                  <span>دمج السجل المرجعي 30 يوماً</span>
                </label>
              </div>
            </div>

            {/* Recharts Chart Canvas */}
            <div className="p-4 sm:p-5" dir="ltr">
              <div className="w-full h-[310px]" data-testid="recharts-critical-container">
                <ResponsiveContainer width="100%" height="100%">
                  {chartMode === "composed" ? (
                    <ComposedChart
                      data={series}
                      margin={{ top: 18, right: 20, left: 4, bottom: 8 }}
                      onClick={(state) => {
                        const clicked = (state as { activePayload?: Array<{ payload?: CriticalTrendDayPoint }> })
                          ?.activePayload?.[0]?.payload;
                        if (clicked?.dateKey) setSelectedDayKey(clicked.dateKey);
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={isDarkTheme ? "#334155" : "#e2e8f0"} vertical={false} />
                      <XAxis
                        dataKey="shortLabel"
                        tick={{ fontSize: 11, fill: isDarkTheme ? "#cbd5e1" : "#475569", fontWeight: 700 }}
                        tickLine={false}
                        axisLine={{ stroke: isDarkTheme ? "#475569" : "#cbd5e1" }}
                        interval={2}
                      />
                      <YAxis
                        allowDecimals={false}
                        domain={[0, yAxisMax]}
                        ticks={yAxisTicks}
                        tick={{ fontSize: 11, fill: isDarkTheme ? "#cbd5e1" : "#475569", fontWeight: 700 }}
                        tickLine={false}
                        axisLine={false}
                        width={34}
                      />
                      <Tooltip content={<CriticalTrendTooltip />} />
                      <ReferenceLine
                        y={thresholdLimit}
                        stroke="#fb7185"
                        strokeWidth={2}
                        strokeDasharray="6 4"
                        label={{
                          value: `الحد المسموح (≤ ${thresholdLimit})`,
                          position: "insideTopLeft",
                          fill: isDarkTheme ? "#fda4af" : "#be123c",
                          fontSize: 11,
                          fontWeight: 800,
                          style: {
                            paintOrder: "stroke",
                            stroke: isDarkTheme ? "#0f172a" : "#ffffff",
                            strokeWidth: 4,
                            strokeLinejoin: "round",
                          },
                        }}
                      />
                      <Bar
                        dataKey="totalCritical"
                        name="النتائج الحرجة اليومية"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={24}
                        isAnimationActive={false}
                      >
                        {series.map((entry) => (
                          <Cell
                            key={entry.dateKey}
                            fill={
                              entry.exceededLimit
                                ? "#e11d48"
                                : entry.severity === "warning"
                                ? "#f59e0b"
                                : isDarkTheme
                                  ? "#38bdf8"
                                  : "#0284c7"
                            }
                            fillOpacity={
                              selectedDayKey && selectedDayKey === entry.dateKey ? 1 : 0.88
                            }
                          />
                        ))}
                      </Bar>
                      <Line
                        type="monotone"
                        dataKey="totalCritical"
                        name="خط الاتجاه"
                        stroke={isDarkTheme ? "#e2e8f0" : "#1e293b"}
                        strokeWidth={2}
                        dot={<BreachHighlightDot />}
                        activeDot={{ r: 6, fill: "#e11d48", stroke: "#ffffff", strokeWidth: 2 }}
                        isAnimationActive={false}
                      />
                    </ComposedChart>
                  ) : (
                    <AreaChart
                      data={series}
                      margin={{ top: 18, right: 20, left: 4, bottom: 8 }}
                      onClick={(state) => {
                        const clicked = (state as { activePayload?: Array<{ payload?: CriticalTrendDayPoint }> })
                          ?.activePayload?.[0]?.payload;
                        if (clicked?.dateKey) setSelectedDayKey(clicked.dateKey);
                      }}
                    >
                      <defs>
                        <linearGradient id="criticalAreaGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={isDarkTheme ? "#38bdf8" : "#0284c7"} stopOpacity={0.35} />
                          <stop offset="95%" stopColor={isDarkTheme ? "#38bdf8" : "#0284c7"} stopOpacity={0.03} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke={isDarkTheme ? "#334155" : "#e2e8f0"} vertical={false} />
                      <XAxis
                        dataKey="shortLabel"
                        tick={{ fontSize: 11, fill: isDarkTheme ? "#cbd5e1" : "#475569", fontWeight: 700 }}
                        tickLine={false}
                        axisLine={{ stroke: isDarkTheme ? "#475569" : "#cbd5e1" }}
                        interval={2}
                      />
                      <YAxis
                        allowDecimals={false}
                        domain={[0, yAxisMax]}
                        ticks={yAxisTicks}
                        tick={{ fontSize: 11, fill: isDarkTheme ? "#cbd5e1" : "#475569", fontWeight: 700 }}
                        tickLine={false}
                        axisLine={false}
                        width={34}
                      />
                      <Tooltip content={<CriticalTrendTooltip />} />
                      <ReferenceLine
                        y={thresholdLimit}
                        stroke="#fb7185"
                        strokeWidth={2}
                        strokeDasharray="6 4"
                        label={{
                          value: `الحد المسموح (≤ ${thresholdLimit})`,
                          position: "insideTopLeft",
                          fill: isDarkTheme ? "#fda4af" : "#be123c",
                          fontSize: 11,
                          fontWeight: 800,
                          style: {
                            paintOrder: "stroke",
                            stroke: isDarkTheme ? "#0f172a" : "#ffffff",
                            strokeWidth: 4,
                            strokeLinejoin: "round",
                          },
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="totalCritical"
                        name="النتائج الحرجة اليومية"
                        stroke={isDarkTheme ? "#38bdf8" : "#0284c7"}
                        strokeWidth={2.5}
                        fill="url(#criticalAreaGrad)"
                        dot={<BreachHighlightDot />}
                        activeDot={{ r: 6, fill: "#e11d48", stroke: "#ffffff", strokeWidth: 2 }}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>

            {/* Highlighted Exceeded Days Breakdown */}
            <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-4 sm:px-5 py-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-black text-rose-800 dark:text-rose-300">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                  <span>
                    الأيام التي تجاوزت الحدود المسموح بها ({summary.exceededDaysCount} أيام خلال آخر 30 يوماً)
                  </span>
                </div>
                {activeSelectedDay && (
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    اليوم المحدد:{" "}
                    <span className="font-black text-slate-900 dark:text-slate-100 tabular-nums">
                      {activeSelectedDay.dateKey}
                    </span>{" "}
                    —{" "}
                    <span
                      className={`font-black tabular-nums ${
                        activeSelectedDay.exceededLimit
                          ? "text-rose-700 dark:text-rose-300"
                          : "text-sky-700 dark:text-sky-300"
                      }`}
                    >
                      {activeSelectedDay.totalCritical} نتائج حرجة
                    </span>
                  </div>
                )}
              </div>

              {summary.exceededDays.length === 0 ? (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-200">
                  ✓ ممتاز — جميع الأيام خلال آخر 30 يوماً بقيت ضمن الحد اليومي المسموح به (≤ {thresholdLimit} نتائج حرجة/يوم).
                </div>
              ) : (
                <div
                  data-testid="exceeded-days-list"
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pb-1"
                >
                  {summary.exceededDays.map((day) => {
                    const isSelected = activeSelectedDay?.dateKey === day.dateKey;
                    return (
                      <button
                        key={day.dateKey}
                        type="button"
                        onClick={() => setSelectedDayKey(day.dateKey)}
                        className={`text-right rounded-xl border p-3 transition cursor-pointer ${
                          isSelected
                            ? "bg-rose-50 dark:bg-rose-950/60 border-rose-400 dark:border-rose-600 ring-2 ring-rose-200 dark:ring-rose-900"
                            : "bg-white dark:bg-slate-900 border-rose-200 dark:border-rose-900/70 hover:border-rose-300 dark:hover:border-rose-700 hover:bg-rose-50/40 dark:hover:bg-rose-950/30"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums">
                            {day.dateKey}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-700 text-[10px] font-black tabular-nums">
                            +{day.excessCount} تجاوز
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px] font-bold">
                          <span className="text-rose-700 dark:text-rose-300 tabular-nums">
                            {day.totalCritical} نتيجة (الحد ≤ {day.thresholdLimit})
                          </span>
                          {day.slaBreaches > 0 && (
                            <span className="text-amber-700 dark:text-amber-300 tabular-nums">
                              SLA: {day.slaBreaches}
                            </span>
                          )}
                        </div>
                        {day.sampleAnalytes.length > 0 && (
                          <div
                            dir="ltr"
                            className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400 font-semibold truncate text-left"
                          >
                            {day.sampleAnalytes.slice(0, 2).join(" · ")}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {!embeddedTrendsOnly && (
            <MonthlyQualityTrendsChart
              kpis={liveKpis}
              capaLogs={liveCapaLogs}
              criticalResults={liveRecords}
              includeBaseline={includeBaseline}
              isDarkTheme={isDarkTheme}
            />
          )}
        </section>
      )}

      {/* Embedded Laboratory Quality KPIs & CAPA v3.5 Suite (100% Preserved) */}
      {!embeddedTrendsOnly && layoutMode !== "trends_only" && (
        <div className="flex-1 flex flex-col border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
          <iframe
            ref={capaFrameRef}
            onLoad={() => {
              try {
                capaFrameRef.current?.contentWindow?.postMessage(
                  { type: "TECHNOLAB_THEME_SYNC", theme: isDarkTheme ? "dark" : "light" },
                  window.location.origin
                );
              } catch {
                // Ignore
              }
            }}
            title="Laboratory Quality KPIs & CAPA v3.5"
            src="/technolabs/lab_quality_kpi_system_v3.5.html"
            className={
              layoutMode === "capa_only"
                ? "w-full flex-1 border-0 min-h-[calc(100vh-8rem)]"
                : "w-full border-0 min-h-[760px]"
            }
          />
        </div>
      )}
    </div>
  );
};
