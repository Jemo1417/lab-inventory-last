export type AuditLogCategory =
  | "INVENTORY"
  | "SECURITY"
  | "QC"
  | "DEVICES"
  | "STAFF"
  | "SYSTEM";

export type AuditLogFilterValue = "ALL" | AuditLogCategory;

export interface AuditLogEntry {
  user?: string;
  action?: string;
  time?: string;
  category?: string;
}

export interface AuditLogCategoryMeta {
  id: AuditLogFilterValue;
  labelAr: string;
  labelEn: string;
  icon: string;
  badgeClass: string;
}

export const AUDIT_LOG_CATEGORIES: readonly AuditLogCategoryMeta[] = [
  {
    id: "ALL",
    labelAr: "الكل",
    labelEn: "All",
    icon: "fa-layer-group",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600",
  },
  {
    id: "INVENTORY",
    labelAr: "المخزون",
    labelEn: "Inventory",
    icon: "fa-boxes-stacked",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700",
  },
  {
    id: "SECURITY",
    labelAr: "الأمان",
    labelEn: "Security",
    icon: "fa-shield-halved",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700",
  },
  {
    id: "QC",
    labelAr: "الجودة QC",
    labelEn: "QC",
    icon: "fa-vial-circle-check",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-700",
  },
  {
    id: "DEVICES",
    labelAr: "الأجهزة",
    labelEn: "Devices",
    icon: "fa-microscope",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700",
  },
  {
    id: "STAFF",
    labelAr: "الموظفون",
    labelEn: "Staff",
    icon: "fa-users",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700",
  },
  {
    id: "SYSTEM",
    labelAr: "النظام",
    labelEn: "System",
    icon: "fa-gear",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600",
  },
] as const;

export function normalizeExplicitAuditCategory(raw?: string | null): AuditLogCategory | null {
  if (!raw || typeof raw !== "string") return null;
  const upper = raw.trim().toUpperCase();
  if (!upper) return null;

  if (upper === "INVENTORY" || upper === "STOCK" || upper === "PO" || upper === "FRIDGE") {
    return "INVENTORY";
  }
  if (
    upper === "SECURITY" ||
    upper === "AUTH" ||
    upper === "PERMISSIONS" ||
    upper === "ARCHIVE"
  ) {
    return "SECURITY";
  }
  if (upper === "QC" || upper === "KPI_CAPA" || upper === "KPI" || upper === "CAPA" || upper === "STAT" || upper === "LOT") {
    return "QC";
  }
  if (upper === "DEVICE" || upper === "DEVICES" || upper === "MAINTENANCE") {
    return "DEVICES";
  }
  if (upper === "STAFF" || upper === "HANDOVER" || upper === "TASKS") {
    return "STAFF";
  }
  if (upper === "SYSTEM") {
    return "SYSTEM";
  }
  return null;
}

export function inferAuditCategoryFromAction(actionText?: string | null): AuditLogCategory {
  const t = String(actionText || "").toLowerCase();
  if (!t.trim()) return "SYSTEM";

  // 1. Security, authentication, passwords, permissions, and destructive archiving
  if (
    t.includes("كلمة مرور") ||
    t.includes("كلمة المرور") ||
    t.includes("كلمة سر") ||
    t.includes("صلاحيات") ||
    t.includes("صلاحية") ||
    t.includes("تسجيل دخول") ||
    t.includes("الدخول الإلزامي") ||
    t.includes("تسجيل خروج") ||
    t.includes("حذف") ||
    t.includes("أرشيف") ||
    t.includes("أرشفة") ||
    t.includes("استرجاع") ||
    t.includes("حوكمة") ||
    t.includes("التصنيف الوظيفي") ||
    t.includes("password") ||
    t.includes("login") ||
    t.includes("logout") ||
    t.includes("permission") ||
    t.includes("security") ||
    t.includes("auth") ||
    t.includes("access")
  ) {
    return "SECURITY";
  }

  // 2. QC, Westgard, Lot-to-Lot, KPI/CAPA, EQA/PT, accreditation
  if (
    t.includes("كونترول") ||
    t.includes("westgard") ||
    t.includes("ويستجارد") ||
    t.includes("qc") ||
    t.includes("تشغيلة") ||
    t.includes("lot-to-lot") ||
    t.includes("lot ") ||
    t.includes("kpi") ||
    t.includes("مؤشر") ||
    t.includes("capa") ||
    t.includes("تصحيحي") ||
    t.includes("eqa") ||
    t.includes("pt") ||
    t.includes("اعتماد") ||
    t.includes("cbahi") ||
    t.includes("سياسة") ||
    t.includes("توقيع إلكتروني") ||
    t.includes("lis") ||
    t.includes("stat") ||
    t.includes("طوارئ") ||
    t.includes("جودة")
  ) {
    return "QC";
  }

  // 3. Inventory, reagents, dispensing, purchase orders, barcode catalog, cold chain
  if (
    t.includes("محلول") ||
    t.includes("محاليل") ||
    t.includes("رصيد") ||
    t.includes("صرف") ||
    t.includes("مخزون") ||
    t.includes("شراء") ||
    t.includes("كاشف") ||
    t.includes("كواشف") ||
    t.includes("باركود") ||
    t.includes("ثلاجة") ||
    t.includes("ثلاجات") ||
    t.includes("حرارة") ||
    t.includes("كارتلج") ||
    t.includes("مورد") ||
    t.includes("inventory") ||
    t.includes("reagent") ||
    t.includes("stock") ||
    t.includes("dispense") ||
    t.includes("purchase")
  ) {
    return "INVENTORY";
  }

  // 4. Devices & maintenance
  if (
    t.includes("جهاز") ||
    t.includes("أجهزة") ||
    t.includes("السبت") ||
    t.includes("صيانة") ||
    t.includes("معايرة") ||
    t.includes("concc") ||
    t.includes("device") ||
    t.includes("analyzer") ||
    t.includes("maintenance")
  ) {
    return "DEVICES";
  }

  // 5. Staff directory, shifts, tasks, SCFHS licenses
  if (
    t.includes("موظف") ||
    t.includes("شفت") ||
    t.includes("مهمة") ||
    t.includes("مهام") ||
    t.includes("جدول") ||
    t.includes("ترخيص") ||
    t.includes("scfhs") ||
    t.includes("كفاءة") ||
    t.includes("staff") ||
    t.includes("shift") ||
    t.includes("handover") ||
    t.includes("task")
  ) {
    return "STAFF";
  }

  return "SYSTEM";
}

export function resolveAuditLogCategory(entry?: AuditLogEntry | null): AuditLogCategory {
  if (!entry) return "SYSTEM";
  const explicit = normalizeExplicitAuditCategory(entry.category);
  if (explicit) return explicit;
  return inferAuditCategoryFromAction(entry.action);
}

export function getAuditCategoryMeta(category: AuditLogFilterValue): AuditLogCategoryMeta {
  return (
    AUDIT_LOG_CATEGORIES.find((c) => c.id === category) ||
    AUDIT_LOG_CATEGORIES[AUDIT_LOG_CATEGORIES.length - 1]
  );
}

export function countAuditLogsByCategory(
  logs: readonly AuditLogEntry[]
): Record<AuditLogFilterValue, number> {
  const counts: Record<AuditLogFilterValue, number> = {
    ALL: logs.length,
    INVENTORY: 0,
    SECURITY: 0,
    QC: 0,
    DEVICES: 0,
    STAFF: 0,
    SYSTEM: 0,
  };

  for (const entry of logs) {
    const cat = resolveAuditLogCategory(entry);
    counts[cat] = (counts[cat] || 0) + 1;
  }

  return counts;
}

export interface FilteredAuditLogsResult {
  activeCategory: AuditLogFilterValue;
  totalCount: number;
  filteredCount: number;
  counts: Record<AuditLogFilterValue, number>;
  items: Array<AuditLogEntry & { resolvedCategory: AuditLogCategory }>;
}

export function filterAuditLogsByCategory(
  logs: readonly AuditLogEntry[],
  selectedCategory: AuditLogFilterValue = "ALL"
): FilteredAuditLogsResult {
  const safeLogs = Array.isArray(logs) ? logs : [];
  const validFilter: AuditLogFilterValue = AUDIT_LOG_CATEGORIES.some((c) => c.id === selectedCategory)
    ? selectedCategory
    : "ALL";

  const counts = countAuditLogsByCategory(safeLogs);
  const annotated = safeLogs.map((entry) => ({
    ...entry,
    resolvedCategory: resolveAuditLogCategory(entry),
  }));

  const items =
    validFilter === "ALL"
      ? annotated
      : annotated.filter((entry) => entry.resolvedCategory === validFilter);

  return {
    activeCategory: validFilter,
    totalCount: safeLogs.length,
    filteredCount: items.length,
    counts,
    items,
  };
}
