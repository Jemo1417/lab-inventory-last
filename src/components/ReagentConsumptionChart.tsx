import React, { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { TrendingUp, TrendingDown } from "lucide-react";
import {
  build30DayConsumptionSeries,
  buildBaselineConsumptionEvents,
  mergeConsumptionEvents,
  type ConsumptionEvent,
  type ConsumptionReagentRef,
  type DailyConsumptionPoint,
} from "../lib/reagentConsumption";

interface ReagentConsumptionChartProps {
  reagents: ConsumptionReagentRef[];
  events: ConsumptionEvent[];
  selectedCategory: string;
}

type ChartMode = "total" | "categories";

const CATEGORY_LABELS_AR: Record<string, string> = {
  All: "جميع الأقسام",
  Biochemistry: "الكيمياء الحيوية",
  Hematology: "أمراض الدم",
  Immunology: "المناعة والمصل",
  "Blood Bank": "بنك الدم",
  Other: "أخرى",
};

const CATEGORY_SERIES = [
  { key: "Biochemistry", label: "الكيمياء الحيوية", color: "#2563EB" },
  { key: "Hematology", label: "أمراض الدم", color: "#D97706" },
  { key: "Immunology", label: "المناعة والمصل", color: "#0D9488" },
  { key: "Blood Bank", label: "بنك الدم", color: "#DC2626" },
] as const;

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    dataKey?: string;
    payload?: DailyConsumptionPoint;
  }>;
  mode: ChartMode;
}

function ConsumptionTooltip({ active, payload, mode }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div
      dir="rtl"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg px-3.5 py-2.5 text-xs text-slate-900 dark:text-slate-100 min-w-[180px]"
    >
      <div className="font-bold text-slate-900 dark:text-slate-100 pb-1.5 mb-1.5 border-b border-slate-100 dark:border-slate-800">
        {point.fullDateLabel}
      </div>
      {mode === "total" ? (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-4 font-semibold">
            <span className="text-slate-600 dark:text-slate-300">إجمالي الاستهلاك</span>
            <span className="font-mono tabular-nums text-blue-600 dark:text-sky-400">
              {point.total} وحدة
            </span>
          </div>
          <div className="pt-1 mt-1 border-t border-slate-100 dark:border-slate-800 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
            {CATEGORY_SERIES.map((cat) => {
              const val = point[cat.key];
              if (!val) return null;
              return (
                <div key={cat.key} className="flex items-center justify-between gap-3">
                  <span>{cat.label}</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {val}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          {payload.map((entry) => (
            <div
              key={String(entry.dataKey)}
              className="flex items-center justify-between gap-4"
            >
              <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color || "#2563EB" }}
                />
                <span>{entry.name}</span>
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {entry.value ?? 0}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ReagentConsumptionChart({
  reagents,
  events,
  selectedCategory,
}: ReagentConsumptionChartProps) {
  const [chartMode, setChartMode] = useState<ChartMode>("total");

  const { series, summary } = useMemo(() => {
    const today = new Date();
    const baseline = buildBaselineConsumptionEvents(reagents, today, 30);
    const merged = mergeConsumptionEvents(baseline, events);
    return build30DayConsumptionSeries(merged, {
      days: 30,
      referenceDate: today,
      category: selectedCategory,
    });
  }, [reagents, events, selectedCategory]);

  const activeCategoryArabic =
    CATEGORY_LABELS_AR[selectedCategory] ?? selectedCategory;
  const effectiveMode: ChartMode =
    selectedCategory !== "All" ? "total" : chartMode;

  const isTrendUp = summary.trendPercent >= 0;

  return (
    <section
      dir="rtl"
      data-testid="reagent-consumption-chart"
      aria-label="رسم بياني لاستهلاك المحاليل خلال آخر 30 يوماً"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 sm:p-6 space-y-5"
    >
      {/* Header & Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>تحليلات استهلاك المخزون</span>
            <span aria-hidden="true">·</span>
            <span>آخر 30 يوماً</span>
            <span aria-hidden="true">·</span>
            <span>{activeCategoryArabic}</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            معدل استهلاك المحاليل اليومي (30 يوماً)
          </h2>
        </div>

        <div
          role="group"
          aria-label="نمط عرض الرسم البياني"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 self-start sm:self-auto shrink-0"
        >
          <button
            type="button"
            onClick={() => setChartMode("total")}
            aria-pressed={effectiveMode === "total"}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              effectiveMode === "total"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            الإجمالي اليومي
          </button>
          <button
            type="button"
            onClick={() => setChartMode("categories")}
            disabled={selectedCategory !== "All"}
            aria-pressed={effectiveMode === "categories"}
            title={
              selectedCategory !== "All"
                ? "اختر All لعرض مقارنة جميع الأقسام"
                : "مقارنة الاستهلاك حسب القسم"
            }
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              effectiveMode === "categories"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            مقارنة الأقسام
          </button>
        </div>
      </div>

      {/* Unboxed Single-Elevation Summary Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3.5 border-y border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            إجمالي الاستهلاك (30 يوماً)
          </p>
          <p
            data-testid="consumption-total-30d"
            className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5"
          >
            {summary.total30Days}
            <span className="text-xs font-sans font-medium text-slate-500 dark:text-slate-400 mr-1.5">
              وحدة
            </span>
          </p>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            المتوسط اليومي
          </p>
          <p
            data-testid="consumption-daily-avg"
            className="text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-sky-400 mt-0.5"
          >
            {summary.dailyAverage}
            <span className="text-xs font-sans font-medium text-slate-500 dark:text-slate-400 mr-1.5">
              وحدة/يوم
            </span>
          </p>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            أعلى يوم استهلاك
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {summary.peakUnits}
            <span className="text-xs font-sans font-medium text-slate-500 dark:text-slate-400 mr-1.5">
              ({summary.peakDayLabel})
            </span>
          </p>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            تغيّر آخر 7 أيام
          </p>
          <div className="flex items-center gap-1.5 mt-1">
            {isTrendUp ? (
              <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            ) : (
              <TrendingDown className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <span
              dir="ltr"
              className={`text-xl font-bold font-mono tabular-nums ${
                isTrendUp
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            >
              {isTrendUp ? `+${summary.trendPercent}%` : `${summary.trendPercent}%`}
            </span>
          </div>
        </div>
      </div>

      {/* Recharts Line Chart Container (LTR coordinate axis so dates flow chronologically left-to-right) */}
      <div dir="ltr" className="w-full h-72 sm:h-80 min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart
            data={series}
            margin={{ top: 10, right: 16, left: -8, bottom: 4 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="rgba(148, 163, 184, 0.25)"
              vertical={false}
            />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: "#64748B" }}
              tickLine={false}
              axisLine={{ stroke: "rgba(148, 163, 184, 0.35)" }}
              minTickGap={22}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: "#64748B" }}
              tickLine={false}
              axisLine={false}
              width={40}
            />
            <Tooltip
              content={<ConsumptionTooltip mode={effectiveMode} />}
              cursor={{ stroke: "#94A3B8", strokeWidth: 1, strokeDasharray: "4 4" }}
            />
            {effectiveMode === "total" ? (
              <Line
                type="monotone"
                dataKey="total"
                name={`الاستهلاك اليومي (${activeCategoryArabic})`}
                stroke="#2563EB"
                strokeWidth={2.5}
                dot={{ r: 2.5, fill: "#2563EB", strokeWidth: 0 }}
                activeDot={{ r: 5, fill: "#2563EB", stroke: "#FFFFFF", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            ) : (
              <>
                <Legend
                  wrapperStyle={{ fontSize: "12px", paddingTop: "10px" }}
                  iconType="circle"
                />
                {CATEGORY_SERIES.map((cat) => (
                  <Line
                    key={cat.key}
                    type="monotone"
                    dataKey={cat.key}
                    name={cat.label}
                    stroke={cat.color}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, strokeWidth: 1.5 }}
                    isAnimationActive={false}
                  />
                ))}
              </>
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Quiet Footer Note */}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        يتم تحديث المنحنى لحظياً عند سحب أي وحدة من المخزون عبر زر النقصان (-) أو مسح الباركود.
      </p>
    </section>
  );
}
