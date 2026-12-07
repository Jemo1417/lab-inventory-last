export const WELCOME_OVERLAY_STORAGE_KEY = "technolab_welcome_overlay_seen_v1";

export type WelcomeFeatureTabId = "technolabs" | "inventory" | "lot" | "kpi";

export interface WelcomeFeatureHighlight {
  id: WelcomeFeatureTabId;
  stepNumber: string;
  title: string;
  subtitle: string;
  description: string;
  actionLabel: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const WELCOME_FEATURE_HIGHLIGHTS: readonly WelcomeFeatureHighlight[] = [
  {
    id: "technolabs",
    stepNumber: "01",
    title: "منظومة المختبر والشفتات",
    subtitle: "TechnoLabs v3.5",
    description:
      "إدارة مهام الشفتات اليومية، توثيق ضبط الجودة (QC)، متابعة حرارة الثلاجات، ورفع التقارير الشاملة إلى Google Drive.",
    actionLabel: "فتح المختبر الرئيسي",
  },
  {
    id: "inventory",
    stepNumber: "02",
    title: "إدارة المخزون والباركود",
    subtitle: "Inventory Dashboard",
    description:
      "تتبع الكواشف والمستهلكات المخبرية بدقة، مسح الباركود السريع، ومراقبة تواريخ الصلاحية وتنبيهات الحد الأدنى تلقائياً.",
    actionLabel: "استعراض المخزون",
  },
  {
    id: "lot",
    stepNumber: "03",
    title: "التحقق بين التشغيلات",
    subtitle: "Lot-to-Lot v2.5",
    description:
      "مقارنة التشغيلات الجديدة مع الحالية إحصائياً والتحقق من مطابقة معايير الاعتماد المخبرية قبل بدء الاستخدام السريري.",
    actionLabel: "فتح التحقق من التشغيلات",
  },
  {
    id: "kpi",
    stepNumber: "04",
    title: "مؤشرات الجودة والنتائج الحرجة",
    subtitle: "Quality KPIs v3.5",
    description:
      "رصد اتجاهات النتائج الحرجة خلال آخر 30 يوماً عبر رسوم بيانية تفاعلية مع استيراد ملفات CSV وتصدير تقارير الأداء.",
    actionLabel: "استعراض مؤشرات الجودة",
  },
];

export function getSafeLocalStorage(): StorageLike | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Storage access blocked (private browsing / sandbox)
  }
  return null;
}

export function isWelcomeOverlayDismissed(storage: StorageLike | null): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(WELCOME_OVERLAY_STORAGE_KEY);
    if (!raw) return false;
    const trimmed = raw.trim();
    if (trimmed === "1" || trimmed === "true") return true;
    const parsed = JSON.parse(trimmed) as { seen?: unknown };
    return parsed?.seen === true;
  } catch {
    return false;
  }
}

export function shouldShowWelcomeOverlay(options: {
  storage: StorageLike | null;
  search?: string;
  isEmbedded?: boolean;
}): boolean {
  if (options.isEmbedded) return false;
  try {
    const params = new URLSearchParams(options.search || "");
    if (params.get("autostart") === "1") return false;
    if (params.get("embed")) return false;
  } catch {
    // Ignore malformed query string
  }
  return !isWelcomeOverlayDismissed(options.storage);
}

export function markWelcomeOverlaySeen(
  storage: StorageLike | null,
  nowIso: string = new Date().toISOString()
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(
      WELCOME_OVERLAY_STORAGE_KEY,
      JSON.stringify({ seen: true, seenAt: nowIso })
    );
    return true;
  } catch {
    return false;
  }
}

export function resetWelcomeOverlaySeen(storage: StorageLike | null): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(WELCOME_OVERLAY_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function buildPersonalizedWelcomeGreeting(
  userName?: string | null,
  hourOfDay: number = new Date().getHours()
): {
  salutation: string;
  headline: string;
} {
  const normalizedHour = Number.isFinite(hourOfDay)
    ? ((Math.floor(hourOfDay) % 24) + 24) % 24
    : 9;
  const salutation =
    normalizedHour >= 5 && normalizedHour < 12 ? "صباح الخير" : "مساء الخير";
  const cleanedName = String(userName || "").trim();

  if (cleanedName) {
    return {
      salutation,
      headline: `${salutation}، ${cleanedName} — مرحباً بك في TechnoLab`,
    };
  }

  return {
    salutation,
    headline: `${salutation}، مرحباً بك في منصة TechnoLab`,
  };
}
