import React, { useMemo, useState } from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, LineChart as LineChartIcon, TrendingDown, TrendingUp } from "lucide-react";
import {
  build12MonthQualityTrendsSeries,
  MONTHLY_KPI_METRICS,
  summarize12MonthQualityTrends,
  type MonthlyKpiMetricKey,
  type MonthlyQualityPoint,
} from "../lib/monthlyKpiTrends";
import type { RawLabCapaRecord, RawLabQualityKpi } from "../lib/qualityReportPdf";
import type { RawCriticalResult } from "../lib/criticalTrends";

type MonthlyChartMode = "multi" | "focused";

const MULTI_LINE_KEYS: ReadonlyArray<MonthlyKpiMetricKey> = [
  "overallCompliancePct",
  "slaRatePct",
  "tatCompliancePct",
  "qcPassRatePct",
];

interface MonthlyTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: MonthlyQualityPoint }>;
  isDarkTheme: boolean;
  mode: MonthlyChartMode;
  focusedMetric: MonthlyKpiMetricKey;
}

const MonthlyQualityTooltip: React.FC<MonthlyTooltipProps> = ({
  active,
  payload,
  mode,
  focusedMetric,
}) => {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }

  const point = payload[0].payload;
  const focusedMeta =
    MONTHLY_KPI_METRICS.find((m) => m.key === focusedMetric) ?? MONTHLY_KPI_METRICS[0];
  const focusedValue = point[focusedMeta.key];
  const focusedPassed =
    focusedMeta.dir === "min"
      ? focusedValue <= focusedMeta.target
      : focusedValue >= focusedMeta.target;

  return (
    <div
      dir="rtl"
      className="rounded-xl bg-slate-900/95 text-slate-100 border border-slate-700 shadow-xl px-3.5 py-3 text-xs space-y-2 min-w-[230px]"
    >
      <div className="flex items-center justify-between gap-4 border-b border-slate-700/80 pb-1.5">
        <div>
          <div className="font-bold text-sky-300">{point.monthLabelAr}</div>
          <div className="text-[10px] font-mono text-slate-400" dir="ltr">
            {point.monthKey}
          </div>
        </div>
        <span
          className={`text-[11px] font-bold ${
            (mode === "focused" ? focusedPassed : point.meetsComplianceTarget)
              ? "text-emerald-300"
              : "text-amber-300"
          }`}
        >
          {(mode === "focused" ? focusedPassed : point.meetsComplianceTarget)
            ? "✓ مطابق للمستهدف"
            : "دون المستهدف"}
        </span>
      </div>

      {mode === "focused" ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-300 font-medium">{focusedMeta.shortLabelAr}</span>
            <span className="font-mono font-bold text-sm text-white tabular-nums">
              {focusedValue}
              {focusedMeta.unit}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 text-[11px] text-slate-400">
            <span>المستهدف ({focusedMeta.standard})</span>
            <span className="font-mono font-semibold text-slate-200 tabular-nums">
              {focusedMeta.dir === "min" ? "≤" : "≥"} {focusedMeta.target}
              {focusedMeta.unit}
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          {MONTHLY_KPI_METRICS.map((meta) => (
            <div key={meta.key} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: meta.darkColor }}
                />
                <span>{meta.shortLabelAr}</span>
              </span>
              <span className="font-mono font-semibold text-white tabular-nums">
                {point[meta.key]}%
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="pt-1.5 border-t border-slate-700/80 flex items-center justify-between gap-3 text-[11px] text-slate-400">
        <span>
          CAPA: مغلق{" "}
          <strong className="text-emerald-300 font-mono tabular-nums">
            {point.capaClosedCount}
          </strong>{" "}
          · مفتوح{" "}
          <strong className="text-amber-300 font-mono tabular-nums">
            {point.capaOpenCount}
          </strong>
        </span>
        <span className="font-mono tabular-nums">
          حرج: <strong className="text-slate-200">{point.criticalVolume}</strong>
        </span>
      </div>
    </div>
  );
};

export interface MonthlyQualityTrendsChartProps {
  kpis: RawLabQualityKpi[];
  capaLogs: RawLabCapaRecord[];
  criticalResults: RawCriticalResult[];
  includeBaseline: boolean;
  isDarkTheme: boolean;
}

export const MonthlyQualityTrendsChart: React.FC<MonthlyQualityTrendsChartProps> = ({
  kpis,
  capaLogs,
  criticalResults,
  includeBaseline,
  isDarkTheme,
}) => {
  const [chartMode, setChartMode] = useState<MonthlyChartMode>("multi");
  const [focusedMetric, setFocusedMetric] =
    useState<MonthlyKpiMetricKey>("overallCompliancePct");
  const [visibleLines, setVisibleLines] = useState<Record<MonthlyKpiMetricKey, boolean>>({
    overallCompliancePct: true,
    slaRatePct: true,
    tatCompliancePct: true,
    qcPassRatePct: true,
    specimenRejectionPct: false,
  });

  const series = useMemo(
    () =>
      build12MonthQualityTrendsSeries({
        kpis,
        capaLogs,
        criticalResults,
        includeClinicalBaseline: includeBaseline,
      }),
    [kpis, capaLogs, criticalResults, includeBaseline]
  );

  const summary = useMemo(() => summarize12MonthQualityTrends(series), [series]);

  const focusedMeta = useMemo(
    () => MONTHLY_KPI_METRICS.find((m) => m.key === focusedMetric) ?? MONTHLY_KPI_METRICS[0],
    [focusedMetric]
  );

  const multiYAxisDomain = useMemo<[number, number]>(() => {
    if (!includeBaseline) return [0, 100];
    let minVal = 100;
    for (const pt of series) {
      for (const key of MULTI_LINE_KEYS) {
        if (!visibleLines[key]) continue;
        if (pt[key] > 0 && pt[key] < minVal) minVal = pt[key];
      }
    }
    const floor = Math.max(0, Math.floor((minVal - 4) / 5) * 5);
    return [Math.min(floor, 80), 100];
  }, [series, visibleLines, includeBaseline]);

  const focusedYAxisDomain = useMemo<[number, number]>(() => {
    if (focusedMetric === "specimenRejectionPct") {
      const peak = Math.max(
        focusedMeta.target + 0.5,
        ...series.map((p) => p.specimenRejectionPct),
        3.0
      );
      return [0, Math.ceil(peak * 2) / 2];
    }
    if (!includeBaseline) return [0, 100];
    const minVal = Math.min(
      focusedMeta.target - 5,
      ...series.filter((p) => p[focusedMetric] > 0).map((p) => p[focusedMetric])
    );
    const floor = Math.max(0, Math.floor((minVal - 3) / 5) * 5);
    return [Math.min(floor, 80), 100];
  }, [series, focusedMetric, focusedMeta.target, includeBaseline]);

  const toggleSeriesLine = (key: MonthlyKpiMetricKey) => {
    setVisibleLines((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      const anyActive = MULTI_LINE_KEYS.some((k) => next[k]);
      return anyActive ? next : prev;
    });
  };

  const momPositive = summary.complianceDeltaMom >= 0;
  const gridStroke = isDarkTheme ? "rgba(148, 163, 184, 0.2)" : "rgba(148, 163, 184, 0.28)";
  const tickFill = isDarkTheme ? "#cbd5e1" : "#475569";
  const axisStroke = isDarkTheme ? "#475569" : "#cbd5e1";

  return (
    <section
      dir="rtl"
      data-testid="monthly-kpi-trends-chart"
      aria-label="الاتجاه الشهري لمؤشرات أداء المختبر خلال آخر 12 شهراً"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs p-5 sm:p-6 space-y-5"
    >
      {/* Header & Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>تحليلات جودة المختبر الشهرية</span>
            <span aria-hidden="true">·</span>
            <span>آخر 12 شهراً</span>
            <span aria-hidden="true">·</span>
            <span>معايير CBAHI / CAP / IPSG</span>
          </div>
          <h2 className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-slate-100">
            الاتجاه الشهري لمؤشرات الأداء المخبرية (12 شهراً)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          {chartMode === "focused" && (
            <label className="inline-flex items-center gap-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
              <span>المؤشر:</span>
              <select
                data-testid="monthly-kpi-metric-select"
                aria-label="اختيار مؤشر الجودة الشهري للعرض التفصيلي"
                value={focusedMetric}
                onChange={(e) => setFocusedMetric(e.target.value as MonthlyKpiMetricKey)}
                className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-2 py-0.5 font-bold text-slate-900 dark:text-slate-100 cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                {MONTHLY_KPI_METRICS.map((meta) => (
                  <option key={meta.key} value={meta.key}>
                    {meta.shortLabelAr} ({meta.dir === "min" ? "≤" : "≥"} {meta.target}%)
                  </option>
                ))}
              </select>
            </label>
          )}

          <div
            role="group"
            aria-label="وضع عرض الاتجاه الشهري للمؤشرات"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0"
          >
            <button
              type="button"
              data-testid="monthly-chart-mode-multi"
              onClick={() => setChartMode("multi")}
              aria-pressed={chartMode === "multi"}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                chartMode === "multi"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <LineChartIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>مؤشرات متعددة</span>
            </button>
            <button
              type="button"
              data-testid="monthly-chart-mode-focused"
              onClick={() => setChartMode("focused")}
              aria-pressed={chartMode === "focused"}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                chartMode === "focused"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تحليل مؤشر محدد</span>
            </button>
          </div>
        </div>
      </div>

      {/* Unboxed 4-Column Summary Strip separated by subtle hairlines */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3.5 border-y border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            متوسط الامتثال العام (12 شهراً)
          </p>
          <p
            data-testid="monthly-avg-compliance"
            className="text-2xl font-black tabular-nums text-slate-900 dark:text-slate-100 mt-0.5"
          >
            {summary.averageCompliancePct}%
          </p>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            امتثال الشهر الحالي ({summary.latestMonth?.monthLabelAr ?? "—"})
          </p>
          <div className="flex items-baseline gap-2.5 mt-0.5">
            <span
              data-testid="monthly-latest-compliance"
              className={`text-2xl font-black tabular-nums ${
                (summary.latestMonth?.overallCompliancePct ?? 0) >= 90
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400"
              }`}
            >
              {summary.latestMonth?.overallCompliancePct ?? 0}%
            </span>
            <span
              dir="ltr"
              className={`inline-flex items-center gap-1 text-xs font-bold tabular-nums ${
                momPositive
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            >
              {momPositive ? (
                <TrendingUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              {momPositive ? `+${summary.complianceDeltaMom}%` : `${summary.complianceDeltaMom}%`}
            </span>
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            أشهر تحقيق المستهدف (≥ 90%)
          </p>
          <p
            data-testid="monthly-target-met-count"
            className="text-2xl font-black tabular-nums text-sky-600 dark:text-sky-400 mt-0.5"
          >
            {summary.monthsMeetingTarget}
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1.5">
              / {summary.monthsCount} شهراً
            </span>
          </p>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            أعلى شهر أداءً · خطط CAPA المغلقة
          </p>
          <p className="text-xl sm:text-2xl font-black tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {summary.bestMonth?.overallCompliancePct ?? 0}%
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1.5">
              {summary.bestMonth?.monthLabelAr} · {summary.totalCapaClosed12m} CAPA مغلق
            </span>
          </p>
        </div>
      </div>

      {/* Indicator Series Selector in Multi-Line Mode */}
      {chartMode === "multi" && (
        <div
          className="flex flex-wrap items-center gap-2 text-xs"
          aria-label="تصفية المؤشرات الظاهرة في المخطط"
        >
          <span className="font-bold text-slate-500 dark:text-slate-400 ml-1">
            المؤشرات المعروضة:
          </span>
          {MONTHLY_KPI_METRICS.filter((m) => MULTI_LINE_KEYS.includes(m.key)).map((meta) => {
            const active = visibleLines[meta.key];
            const color = isDarkTheme ? meta.darkColor : meta.color;
            return (
              <button
                key={meta.key}
                type="button"
                data-testid={`monthly-series-toggle-${meta.key}`}
                onClick={() => toggleSeriesLine(meta.key)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold border transition cursor-pointer ${
                  active
                    ? "bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100"
                    : "bg-transparent border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300"
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 transition-opacity"
                  style={{
                    backgroundColor: color,
                    opacity: active ? 1 : 0.3,
                  }}
                />
                <span>{meta.shortLabelAr}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Recharts 12-Month Canvas (LTR chronological coordinate axis) */}
      <div dir="ltr" className="w-full h-[320px] min-w-0" data-testid="recharts-monthly-kpi-container">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {chartMode === "multi" ? (
            <LineChart data={series} margin={{ top: 18, right: 20, left: 6, bottom: 6 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis
                dataKey="shortLabel"
                tick={{ fontSize: 11, fill: tickFill, fontWeight: 700 }}
                tickLine={false}
                axisLine={{ stroke: axisStroke }}
              />
              <YAxis
                domain={multiYAxisDomain}
                tickFormatter={(v) => `${v}%`}
                tick={{ fontSize: 11, fill: tickFill, fontWeight: 700 }}
                tickLine={false}
                axisLine={false}
                width={52}
              />
              <Tooltip
                content={
                  <MonthlyQualityTooltip
                    isDarkTheme={isDarkTheme}
                    mode="multi"
                    focusedMetric={focusedMetric}
                  />
                }
                cursor={{ stroke: "#94a3b8", strokeWidth: 1, strokeDasharray: "4 4" }}
              />
              <ReferenceLine
                y={90}
                stroke={isDarkTheme ? "#34d399" : "#059669"}
                strokeWidth={1.75}
                strokeDasharray="6 4"
                label={{
                  value: "CBAHI ≥ 90%",
                  position: "insideTopRight",
                  fill: isDarkTheme ? "#6ee7b7" : "#047857",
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
              {MONTHLY_KPI_METRICS.filter(
                (m) => MULTI_LINE_KEYS.includes(m.key) && visibleLines[m.key]
              ).map((meta) => {
                const strokeColor = isDarkTheme ? meta.darkColor : meta.color;
                return (
                  <Line
                    key={meta.key}
                    type="monotone"
                    dataKey={meta.key}
                    name={meta.shortLabelAr}
                    stroke={strokeColor}
                    strokeWidth={meta.key === "overallCompliancePct" ? 2.75 : 2}
                    dot={{ r: 3, fill: strokeColor, strokeWidth: 0 }}
                    activeDot={{ r: 5.5, fill: strokeColor, stroke: "#ffffff", strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                );
              })}
            </LineChart>
          ) : (
            <ComposedChart data={series} margin={{ top: 18, right: 20, left: 6, bottom: 6 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis
                dataKey="shortLabel"
                tick={{ fontSize: 11, fill: tickFill, fontWeight: 700 }}
                tickLine={false}
                axisLine={{ stroke: axisStroke }}
              />
              <YAxis
                domain={focusedYAxisDomain}
                tickFormatter={(v) => `${v}%`}
                tick={{ fontSize: 11, fill: tickFill, fontWeight: 700 }}
                tickLine={false}
                axisLine={false}
                width={52}
              />
              <Tooltip
                content={
                  <MonthlyQualityTooltip
                    isDarkTheme={isDarkTheme}
                    mode="focused"
                    focusedMetric={focusedMetric}
                  />
                }
              />
              <ReferenceLine
                y={focusedMeta.target}
                stroke="#e11d48"
                strokeWidth={2}
                strokeDasharray="6 4"
                label={{
                  value: `Target ${focusedMeta.dir === "min" ? "≤" : "≥"} ${focusedMeta.target}%`,
                  position: "insideTopRight",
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
                dataKey={focusedMetric}
                name={focusedMeta.shortLabelAr}
                radius={[6, 6, 0, 0]}
                maxBarSize={32}
                isAnimationActive={false}
              >
                {series.map((entry) => {
                  const val = entry[focusedMetric];
                  const met =
                    focusedMeta.dir === "min"
                      ? val <= focusedMeta.target
                      : val >= focusedMeta.target;
                  const fill = met
                    ? isDarkTheme
                      ? "#38bdf8"
                      : "#0284c7"
                    : "#e11d48";
                  return <Cell key={entry.monthKey} fill={fill} fillOpacity={0.85} />;
                })}
              </Bar>
              <Line
                type="monotone"
                dataKey={focusedMetric}
                name="خط المسار"
                stroke={isDarkTheme ? "#f8fafc" : "#0f172a"}
                strokeWidth={2}
                dot={{ r: 3, fill: isDarkTheme ? "#f8fafc" : "#0f172a" }}
                activeDot={{ r: 5.5, fill: "#0284c7", stroke: "#ffffff", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </ComposedChart>
          )}
        </ResponsiveContainer>
      </div>

      {/* Concise Footer Note */}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        يتم ربط قراءات الشهرين الأخيرين تلقائياً مع سجلات مؤشرات الجودة الفعلية (KPIs) وخطط CAPA المزامنة، مع إمكانية استعراض معدل رفض العينات ({MONTHLY_KPI_METRICS[4].dir === "min" ? "≤ 2.0%" : ""}) عبر نمط «تحليل مؤشر محدد».
      </p>
    </section>
  );
};
