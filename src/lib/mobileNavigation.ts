import type { TopWorkspaceKey } from "./governanceCatalog";

export type WorkspaceTab =
  | "technolabs"
  | "inventory"
  | "lot"
  | "kpi"
  | "reports"
  | "maps"
  | "workspace"
  | "aiPredictive"
  | "settings"
  | "adminDrive"
  | "devops";

export interface WorkspaceTabDescriptor {
  id: WorkspaceTab;
  label: string;
  mobileLabel: string;
  mobileDescription: string;
  jamalOnly?: boolean;
  wsKey?: TopWorkspaceKey;
}

export const WORKSPACE_TAB_ITEMS: WorkspaceTabDescriptor[] = [
  {
    id: "technolabs",
    label: "TechnoLabs v3.5",
    mobileLabel: "المختبر",
    mobileDescription: "الوحدة السريرية الرئيسية: المخزون، الأجهزة، الثلاجات والنتائج الحرجة",
    wsKey: "technolabs",
  },
  {
    id: "inventory",
    label: "Inventory Dashboard",
    mobileLabel: "المخزون",
    mobileDescription: "متابعة الكواشف، النواقص ≤ 1، وتوقعات الاستهلاك",
    wsKey: "inventory",
  },
  {
    id: "lot",
    label: "Lot-to-Lot v2.5",
    mobileLabel: "التشغيلات",
    mobileDescription: "التحقق من التشغيلات الجديدة ومقارنة حدود CLIA 2024 TEa",
    wsKey: "lot",
  },
  {
    id: "kpi",
    label: "Quality KPIs v3.5",
    mobileLabel: "الجودة",
    mobileDescription: "مؤشرات الأداء الشهرية، النتائج الحرجة، وسجلات CAPA",
    wsKey: "kpi",
  },
  {
    id: "reports",
    label: "التقارير الإدارية",
    mobileLabel: "التقارير",
    mobileDescription: "تقارير PDF الشهرية والسنوية الجاهزة للاعتماد",
  },
  {
    id: "maps",
    label: "خريطة الشبكة",
    mobileLabel: "الشبكة",
    mobileDescription: "خريطة فروع ومراكز المختبرات المتصلة",
  },
  {
    id: "workspace",
    label: "Google Workspace",
    mobileLabel: "Workspace",
    mobileDescription: "تكامل Google Drive و Sheets والتقويم",
  },
  {
    id: "aiPredictive",
    label: "الذكاء الاصطناعي 🌟",
    mobileLabel: "التحليل الذكي",
    mobileDescription: "تنبؤات الاستهلاك واكتشاف الأنماط الحرجة بالذكاء الاصطناعي",
  },
  {
    id: "settings",
    label: "الإعدادات",
    mobileLabel: "الإعدادات",
    mobileDescription: "المظهر، التفضيلات، وإعدادات المزامنة",
  },
  {
    id: "adminDrive",
    label: "مركز الأدمن",
    mobileLabel: "الأدمن",
    mobileDescription: "إدارة الصلاحيات، الجلسات النشطة، والنسخ الاحتياطي",
    jamalOnly: true,
  },
  {
    id: "devops",
    label: "GitHub & Cloudflare",
    mobileLabel: "النشر والسحابة",
    mobileDescription: "حالة النشر، الدومين technolabs.online، وقاعدة D1",
    jamalOnly: true,
  },
];

const PREFERRED_PRIMARY_MOBILE_IDS: WorkspaceTab[] = ["technolabs", "inventory", "kpi"];

export function resolveInitialTabFromSearch(
  search: string,
  allowedTabs: readonly WorkspaceTab[] = WORKSPACE_TAB_ITEMS.map((t) => t.id)
): WorkspaceTab {
  const fallback: WorkspaceTab = allowedTabs[0] || "technolabs";
  if (!search) return fallback;
  try {
    const params = new URLSearchParams(search);
    const requested = String(params.get("tab") || "").trim() as WorkspaceTab;
    if (requested && allowedTabs.includes(requested)) {
      return requested;
    }
  } catch {
    // Ignore malformed query string
  }
  return fallback;
}

export interface MobileNavLayout {
  primaryBeforeAction: WorkspaceTabDescriptor[];
  primaryAfterAction: WorkspaceTabDescriptor[];
  moreTabs: WorkspaceTabDescriptor[];
}

/**
 * Partitions visible workspace tabs for the 5-slot mobile bottom bar:
 * [Slot 1] [Slot 2] [Center Scan Action] [Slot 4] [More Sheet]
 * Respects Admin governance visibility automatically.
 */
export function buildMobileNavLayout(visibleTabs: readonly WorkspaceTabDescriptor[]): MobileNavLayout {
  const byId = new Map<WorkspaceTab, WorkspaceTabDescriptor>();
  for (const tab of visibleTabs) {
    byId.set(tab.id, tab);
  }

  const pickedPrimary: WorkspaceTabDescriptor[] = [];
  for (const id of PREFERRED_PRIMARY_MOBILE_IDS) {
    const match = byId.get(id);
    if (match && pickedPrimary.length < 3) {
      pickedPrimary.push(match);
    }
  }

  for (const tab of visibleTabs) {
    if (pickedPrimary.length >= 3) break;
    if (!pickedPrimary.some((p) => p.id === tab.id)) {
      pickedPrimary.push(tab);
    }
  }

  const primaryIds = new Set(pickedPrimary.map((t) => t.id));
  const moreTabs = visibleTabs.filter((t) => !primaryIds.has(t.id));

  return {
    primaryBeforeAction: pickedPrimary.slice(0, 2),
    primaryAfterAction: pickedPrimary.slice(2, 3),
    moreTabs,
  };
}

export function isTabInMoreSheet(
  activeTab: WorkspaceTab,
  layout: MobileNavLayout
): boolean {
  return layout.moreTabs.some((t) => t.id === activeTab);
}
