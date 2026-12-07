export type ReagentCategory =
  | "Biochemistry"
  | "Hematology"
  | "Immunology"
  | "Blood Bank"
  | "Other";

export const REAGENT_CATEGORIES: readonly ReagentCategory[] = [
  "Biochemistry",
  "Hematology",
  "Immunology",
  "Blood Bank",
  "Other",
] as const;

export interface ConsumptionReagentRef {
  id: string;
  name: string;
  category: ReagentCategory;
  quantity?: number;
  minThreshold?: number;
}

export interface ConsumptionEvent {
  id: string;
  /** Local ISO date key: YYYY-MM-DD */
  date: string;
  reagentId?: string;
  reagentName: string;
  category: ReagentCategory;
  units: number;
  source?: "live" | "worker" | "baseline";
}

export interface DailyConsumptionPoint {
  date: string;
  label: string;
  fullDateLabel: string;
  total: number;
  Biochemistry: number;
  Hematology: number;
  Immunology: number;
  "Blood Bank": number;
  Other: number;
}

export interface ConsumptionSummary {
  total30Days: number;
  dailyAverage: number;
  peakDayLabel: string;
  peakDate: string;
  peakUnits: number;
  activeDays: number;
  trendPercent: number;
}

export interface ConsumptionSeriesResult {
  series: DailyConsumptionPoint[];
  summary: ConsumptionSummary;
}

const ARABIC_SHORT_MONTHS = [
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
];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Formats a Date or ISO date/timestamp string into a stable YYYY-MM-DD key.
 * Returns null if the input cannot be parsed into a valid date.
 */
export function toIsoDateKey(input?: Date | string | number | null): string | null {
  if (input === null || input === undefined || input === "") return null;

  if (typeof input === "string") {
    const trimmed = input.trim();
    const directMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (directMatch) {
      const year = Number(directMatch[1]);
      const month = Number(directMatch[2]);
      const day = Number(directMatch[3]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return `${year}-${pad2(month)}-${pad2(day)}`;
      }
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    return `${parsed.getFullYear()}-${pad2(parsed.getMonth() + 1)}-${pad2(parsed.getDate())}`;
  }

  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function normalizeReagentCategory(raw?: string | null): ReagentCategory {
  if (!raw || typeof raw !== "string") return "Other";
  const value = raw.trim().toLowerCase();
  if (value.includes("biochem") || value.includes("chem") || value.includes("كيمياء")) {
    return "Biochemistry";
  }
  if (value.includes("hemato") || value.includes("cbc") || value.includes("دم")) {
    return "Hematology";
  }
  if (value.includes("immuno") || value.includes("sero") || value.includes("مناعة")) {
    return "Immunology";
  }
  if (value.includes("blood") || value.includes("bank") || value.includes("بنك")) {
    return "Blood Bank";
  }
  return "Other";
}

function formatAxisDateLabel(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3) return isoDate;
  const [, month, day] = parts;
  return `${day}/${month}`;
}

function formatFullArabicDate(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3) return isoDate;
  const [year, month, day] = parts;
  const monthName = ARABIC_SHORT_MONTHS[(month - 1) % 12] ?? String(month);
  return `${day} ${monthName} ${year}`;
}

function hashString(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Safely parses dispense/consumption entries returned by `/api/worker`.
 */
export function extractConsumptionEventsFromWorkerState(workerData: unknown): ConsumptionEvent[] {
  if (!workerData || typeof workerData !== "object") return [];
  const record = workerData as Record<string, unknown>;
  const candidates = Array.isArray(record.dispenseHistory)
    ? record.dispenseHistory
    : Array.isArray(record.consumptionHistory)
      ? record.consumptionHistory
      : [];

  const events: ConsumptionEvent[] = [];
  for (let idx = 0; idx < candidates.length; idx += 1) {
    const entry = candidates[idx];
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;

    const rawDate =
      (typeof obj.date === "string" && obj.date) ||
      (typeof obj.timestamp === "string" && obj.timestamp) ||
      (typeof obj.createdAt === "string" && obj.createdAt) ||
      (typeof obj.dispensedAt === "string" && obj.dispensedAt) ||
      null;
    const dateKey = toIsoDateKey(rawDate);
    if (!dateKey) continue;

    const rawUnits = Number(
      obj.units ?? obj.quantity ?? obj.qty ?? obj.consumed ?? obj.count ?? 0
    );
    if (!Number.isFinite(rawUnits) || rawUnits <= 0) continue;

    const reagentName =
      (typeof obj.reagentName === "string" && obj.reagentName.trim()) ||
      (typeof obj.itemName === "string" && obj.itemName.trim()) ||
      (typeof obj.name === "string" && obj.name.trim()) ||
      "Reagent";

    const rawCategory =
      (typeof obj.category === "string" && obj.category) ||
      (typeof obj.department === "string" && obj.department) ||
      (typeof obj.section === "string" && obj.section) ||
      "";

    const id =
      (typeof obj.id === "string" && obj.id.trim()) ||
      `worker-${dateKey}-${idx}-${reagentName.slice(0, 12)}`;

    events.push({
      id,
      date: dateKey,
      reagentId: typeof obj.reagentId === "string" ? obj.reagentId : undefined,
      reagentName,
      category: normalizeReagentCategory(rawCategory),
      units: Math.round(rawUnits),
      source: "worker",
    });
  }

  return events;
}

/**
 * Generates deterministic 30-day clinical laboratory baseline consumption events
 * grounded in the active reagent catalog (zero Math.random() for repeatable output).
 */
export function buildBaselineConsumptionEvents(
  reagents: ConsumptionReagentRef[],
  referenceDate: Date = new Date(),
  days: number = 30
): ConsumptionEvent[] {
  const safeDays = Math.max(1, Math.min(90, Math.floor(days)));
  const catalog: ConsumptionReagentRef[] =
    reagents.length > 0
      ? reagents
      : [
          { id: "r-101", name: "Cobas Glucose HK Liquid", category: "Biochemistry" },
          { id: "r-102", name: "Sysmex Cellpack DCL", category: "Hematology" },
          { id: "r-103", name: "Abbott Alinity i Troponin-I Reagent", category: "Immunology" },
          { id: "r-105", name: "Ortho BioVue ID-Micro Typing System", category: "Blood Bank" },
        ];

  const baseDate = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  const categoryWeights: Record<ReagentCategory, number> = {
    Biochemistry: 3.4,
    Hematology: 2.6,
    Immunology: 2.0,
    "Blood Bank": 1.6,
    Other: 1.0,
  };

  const events: ConsumptionEvent[] = [];

  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const dayDate = new Date(baseDate);
    dayDate.setDate(baseDate.getDate() - offset);
    const dateKey = toIsoDateKey(dayDate);
    if (!dateKey) continue;

    // Clinical labs run heavier volume Sun-Thu and lighter Fri-Sat
    const dayOfWeek = dayDate.getDay();
    const weekdayFactor = dayOfWeek === 5 ? 0.58 : dayOfWeek === 6 ? 0.72 : 1.0;

    // Group reagents by category so duplicate items in one category don't over-inflate
    const seenCategories = new Set<ReagentCategory>();
    for (const reagent of catalog) {
      if (seenCategories.has(reagent.category)) continue;
      seenCategories.add(reagent.category);

      const seed = hashString(`${reagent.category}:${dateKey}`);
      const weight = categoryWeights[reagent.category] ?? 1.2;
      const harmonic = Math.sin((safeDays - offset) * 0.42 + (seed % 7)) * 0.9;
      const jitter = (seed % 5) * 0.35;
      const rawUnits = Math.max(1, Math.round((weight + harmonic + jitter) * weekdayFactor));

      events.push({
        id: `baseline-${reagent.category}-${dateKey}`,
        date: dateKey,
        reagentId: reagent.id,
        reagentName: reagent.name,
        category: reagent.category,
        units: rawUnits,
        source: "baseline",
      });
    }
  }

  return events;
}

/**
 * Merges baseline, worker, and local live consumption events without duplicate IDs.
 */
export function mergeConsumptionEvents(
  ...eventLists: ConsumptionEvent[][]
): ConsumptionEvent[] {
  const seen = new Map<string, ConsumptionEvent>();
  for (const list of eventLists) {
    for (const ev of list) {
      if (!ev || !ev.id || !Number.isFinite(ev.units) || ev.units <= 0) continue;
      const dateKey = toIsoDateKey(ev.date);
      if (!dateKey) continue;
      seen.set(ev.id, {
        ...ev,
        date: dateKey,
        category: normalizeReagentCategory(ev.category),
        units: Math.round(ev.units),
      });
    }
  }
  return Array.from(seen.values());
}

/**
 * Aggregates consumption events into a chronological N-day (default 30-day) time series
 * plus KPI summary statistics suitable for Recharts <LineChart>.
 */
export function build30DayConsumptionSeries(
  events: ConsumptionEvent[],
  options?: {
    days?: number;
    referenceDate?: Date;
    category?: string;
  }
): ConsumptionSeriesResult {
  const days = Math.max(1, Math.min(90, Math.floor(options?.days ?? 30)));
  const ref = options?.referenceDate ?? new Date();
  const activeCategory =
    options?.category && options.category !== "All"
      ? normalizeReagentCategory(options.category)
      : null;

  const baseDate = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const byDate = new Map<string, DailyConsumptionPoint>();
  const orderedKeys: string[] = [];

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const d = new Date(baseDate);
    d.setDate(baseDate.getDate() - offset);
    const key = toIsoDateKey(d)!;
    orderedKeys.push(key);
    byDate.set(key, {
      date: key,
      label: formatAxisDateLabel(key),
      fullDateLabel: formatFullArabicDate(key),
      total: 0,
      Biochemistry: 0,
      Hematology: 0,
      Immunology: 0,
      "Blood Bank": 0,
      Other: 0,
    });
  }

  for (const ev of events) {
    if (!ev || !Number.isFinite(ev.units) || ev.units <= 0) continue;
    const key = toIsoDateKey(ev.date);
    if (!key) continue;
    const point = byDate.get(key);
    if (!point) continue;

    const cat = normalizeReagentCategory(ev.category);
    const qty = Math.round(ev.units);
    point[cat] += qty;

    if (!activeCategory || cat === activeCategory) {
      point.total += qty;
    }
  }

  const series = orderedKeys.map((k) => byDate.get(k)!);

  let total30Days = 0;
  let activeDays = 0;
  let peakPoint: DailyConsumptionPoint | null = null;

  for (const point of series) {
    total30Days += point.total;
    if (point.total > 0) activeDays += 1;
    if (!peakPoint || point.total > peakPoint.total) {
      peakPoint = point;
    }
  }

  const dailyAverage = Math.round((total30Days / series.length) * 10) / 10;

  // Compare recent 7 days vs preceding 7 days for trend percentage
  const recentWindow = series.slice(-7).reduce((sum, p) => sum + p.total, 0);
  const previousWindow = series.slice(-14, -7).reduce((sum, p) => sum + p.total, 0);
  const trendPercent =
    previousWindow > 0
      ? Math.round(((recentWindow - previousWindow) / previousWindow) * 100)
      : recentWindow > 0
        ? 100
        : 0;

  return {
    series,
    summary: {
      total30Days,
      dailyAverage,
      peakDayLabel: peakPoint ? peakPoint.fullDateLabel : "—",
      peakDate: peakPoint ? peakPoint.date : "",
      peakUnits: peakPoint ? peakPoint.total : 0,
      activeDays,
      trendPercent,
    },
  };
}
