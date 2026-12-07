import { DEFAULT_ADMIN_EMP_ID, VALID_STAFF_ROLES, type StaffRole } from "./adminTurboCore.ts";

export type TopWorkspaceKey = "technolabs" | "inventory" | "lot" | "kpi";
export type ScreenAccessMode = "full" | "readonly" | "hidden";

export type LabScreenKey =
  | "inventory"
  | "devices"
  | "critical"
  | "bloodBank"
  | "smartAudit"
  | "refRanges"
  | "fridges"
  | "suppliers"
  | "schedules"
  | "policies"
  | "lotVerification"
  | "qualityKpi"
  | "aiAssistant"
  | "adminReports"
  | "whatsappAlerts";

export type FeatureFlagKey =
  | "add_records"
  | "edit_records"
  | "delete_records"
  | "qr_scanner"
  | "vision_ocr"
  | "gemini_drawer"
  | "export_csv"
  | "print_pdf"
  | "thermal_labels"
  | "po_workflow"
  | "e_signature"
  | "device_import"
  | "shift_handover"
  | "handover_photo"
  | "notifications_tasks"
  | "staff_directory"
  | "self_password_pin";

export const TOP_WORKSPACES_CATALOG: ReadonlyArray<{
  key: TopWorkspaceKey;
  label: string;
  description: string;
}> = [
  { key: "technolabs", label: "TechnoLabs v3.5", description: "المنصة السريرية الرئيسية للمختبر" },
  { key: "inventory", label: "Inventory Dashboard", description: "لوحة تحليلات ومؤشرات المخزون" },
  { key: "lot", label: "Lot-to-Lot v2.5", description: "تطبيق التحقق الإحصائي من التشغيلات" },
  { key: "kpi", label: "Quality KPIs v3.5", description: "تطبيق مؤشرات الجودة و CAPA" },
];

export const LAB_SCREENS_CATALOG: ReadonlyArray<{
  key: LabScreenKey;
  label: string;
  group: "supply" | "clinical" | "quality" | "team";
  groupLabel: string;
}> = [
  { key: "inventory", label: "مخزون الكواشف والمحاليل", group: "supply", groupLabel: "المخزون والإمداد" },
  { key: "smartAudit", label: "الجرد الذكي وطلبات الشراء", group: "supply", groupLabel: "المخزون والإمداد" },
  { key: "suppliers", label: "الموردون وعقود التوريد", group: "supply", groupLabel: "المخزون والإمداد" },
  { key: "lotVerification", label: "التحقق من التشغيلات Lot-to-Lot", group: "supply", groupLabel: "المخزون والإمداد" },
  { key: "devices", label: "الأجهزة وصيانة السبت", group: "clinical", groupLabel: "العمليات السريرية" },
  { key: "critical", label: "النتائج الحرجة وسجل SLA", group: "clinical", groupLabel: "العمليات السريرية" },
  { key: "bloodBank", label: "بنك الدم ومشتقاته", group: "clinical", groupLabel: "العمليات السريرية" },
  { key: "fridges", label: "الثلاجات وسلسلة التبريد", group: "clinical", groupLabel: "العمليات السريرية" },
  { key: "refRanges", label: "القيم المرجعية", group: "clinical", groupLabel: "العمليات السريرية" },
  { key: "qualityKpi", label: "مؤشرات الجودة و CAPA و EQA", group: "quality", groupLabel: "الجودة والاعتماد" },
  { key: "policies", label: "السياسات والإجراءات (CBAHI/CAP)", group: "quality", groupLabel: "الجودة والاعتماد" },
  { key: "adminReports", label: "التقارير الشاملة وملف الاعتماد PDF", group: "quality", groupLabel: "الجودة والاعتماد" },
  { key: "aiAssistant", label: "مركز الذكاء الاصطناعي السريري", group: "team", groupLabel: "الذكاء والفريق والتنبيهات" },
  { key: "schedules", label: "جداول المناوبات والشفتات", group: "team", groupLabel: "الذكاء والفريق والتنبيهات" },
  { key: "whatsappAlerts", label: "مركز تنبيهات واتساب", group: "team", groupLabel: "الذكاء والفريق والتنبيهات" },
];

export const FEATURE_FLAGS_CATALOG: ReadonlyArray<{
  key: FeatureFlagKey;
  label: string;
  description: string;
  mutating?: boolean;
}> = [
  { key: "add_records", label: "إضافة سجلات جديدة", description: "إضافة كواشف، أجهزة، قراءات، نتائج حرجة", mutating: true },
  { key: "edit_records", label: "تعديل السجلات القائمة", description: "تحديث الكميات، الصيانة، والجداول", mutating: true },
  { key: "delete_records", label: "حذف وأرشفة السجلات", description: "صلاحية إزالة العناصر (مقيدة افتراضياً)", mutating: true },
  { key: "qr_scanner", label: "الماسح الضوئي بالكاميرا (QR / GS1)", description: "مسح باركود الكواشف والتشغيلات" },
  { key: "vision_ocr", label: "قراءة الملصقات بالذكاء الاصطناعي (OCR)", description: "استخراج LOT وتاريخ الانتهاء من الصور" },
  { key: "gemini_drawer", label: "مساعد Gemini العائم", description: "نافذة المحادثة الذكية الجانبية" },
  { key: "export_csv", label: "تصدير ملفات Excel / CSV", description: "تنزيل الجداول والسجلات بصيغة جداول" },
  { key: "print_pdf", label: "طباعة التقارير وملف الاعتماد PDF", description: "تصدير وطباعة وثائق الاعتماد الرسمية" },
  { key: "thermal_labels", label: "طباعة الملصقات الحرارية", description: "توليد ملصقات التشغيلات والصلاحية" },
  { key: "po_workflow", label: "طلبات الشراء واعتمادها (PO)", description: "إنشاء ومراجعة أوامر الشراء للموردين", mutating: true },
  { key: "e_signature", label: "التوقيع الإلكتروني على الوثائق", description: "لوحة التوقيع الرقمي المعتمدة" },
  { key: "device_import", label: "استيراد بيانات الأجهزة (CSV / HL7)", description: "رفع قراءات وملفات الأجهزة المخبرية", mutating: true },
  { key: "shift_handover", label: "شريط وملاحظات تسليم الشفت", description: "إرسال وتوثيق ملاحظات تبديل الورديات" },
  { key: "handover_photo", label: "التصوير وإرفاق الصور في تسليم الشفت", description: "التقاط صور الكاميرا أو المعرض عند التسليم" },
  { key: "notifications_tasks", label: "الإشعارات والمهام العلوية (Tasks)", description: "لوحة التنبيهات وتوجيه المهام بين الطاقم" },
  { key: "staff_directory", label: "دليل طاقم المختبر", description: "عرض قائمة الموظفين والأقسام" },
  { key: "self_password_pin", label: "تغيير كلمة المرور وبطاقة Smart PIN", description: "إدارة الحساب الذاتي للموظف" },
];

export const LAB_DEPARTMENTS: readonly string[] = [
  "CORE LAB",
  "BIOCHEMISTRY",
  "HEMATOLOGY",
  "BLOOD BANK",
  "MICROBIOLOGY",
  "SEROLOGY",
  "IMMUNOLOGY",
  "URINALYSIS",
  "RECEPTION",
] as const;

export const PARTIAL_SNAPSHOT_SECTIONS: ReadonlyArray<{
  key: string;
  label: string;
  stateKeys: string[];
}> = [
  { key: "inventory", label: "المخزون والمحاليل وسجل الصرف", stateKeys: ["inventory", "dispenseHistory", "purchaseOrders"] },
  { key: "staff", label: "طاقم المختبر وكلمات المرور والصلاحيات", stateKeys: ["staff", "staffPasswords", "competencyRecords"] },
  { key: "devices", label: "الأجهزة وصيانة السبت و On-Board", stateKeys: ["devices", "onBoardVials", "saturdayMaintLog"] },
  { key: "fridges", label: "الثلاجات وسلسلة التبريد والسلامة", stateKeys: ["fridges", "biosafetyChecks"] },
  { key: "quality", label: "الجودة KPIs و CAPA و Lot-to-Lot", stateKeys: ["qualityKpis", "kpis", "capaLogs", "lotVerifications", "eqaSubmissions"] },
  { key: "clinical", label: "النتائج الحرجة وبنك الدم والقيم المرجعية", stateKeys: ["criticalLogs", "bloodBank", "refRanges"] },
  { key: "handovers", label: "تسليم الشفتات بالصور والمناوبات والمهام", stateKeys: ["handovers", "shifts", "tasks", "notifications"] },
  { key: "policies", label: "السياسات والإجراءات (CBAHI / CAP)", stateKeys: ["policies"] },
  { key: "governance", label: "إعدادات الأدمن وحوكمة الشاشات والخواص", stateKeys: ["adminControls", "accessGovernance"] },
];

export interface RolePolicyPreset {
  workspaces?: Partial<Record<TopWorkspaceKey, boolean>>;
  screens?: Partial<Record<LabScreenKey, ScreenAccessMode>>;
  features?: Partial<Record<FeatureFlagKey, boolean>>;
}

export interface UserPolicyOverride extends RolePolicyPreset {
  suspended?: boolean;
  forcePasswordChange?: boolean;
  managedSections?: string[];
  restrictToManagedSections?: boolean;
}

export interface LiveBroadcastMessage {
  id: string;
  message: string;
  tone: "info" | "warning" | "urgent";
  requireAck: boolean;
  createdAt: string;
  createdBy: string;
  acknowledgedBy: Array<{ emp_id: string; name: string; at: string }>;
}

export interface AccessGovernanceConfig {
  version: number;
  updatedAt: string;
  globalPolicy: {
    maintenanceMode: { enabled: boolean; message: string };
    globalReadOnly: { enabled: boolean; reason: string };
    idleTimeoutMinutes: number;
    workspaces: Record<TopWorkspaceKey, boolean>;
    screens: Record<LabScreenKey, ScreenAccessMode>;
    features: Record<FeatureFlagKey, boolean>;
  };
  rolePresets: Record<Exclude<StaffRole, "admin">, RolePolicyPreset>;
  userOverrides: Record<string, UserPolicyOverride>;
  broadcast: LiveBroadcastMessage | null;
}

export interface EffectiveUserAccess {
  emp_id: string;
  role: StaffRole | "guest";
  isPrimaryAdmin: boolean;
  suspended: boolean;
  forcePasswordChange: boolean;
  maintenanceBlocked: boolean;
  maintenanceMessage: string;
  globalReadOnly: boolean;
  globalReadOnlyReason: string;
  idleTimeoutMinutes: number;
  managedSections: string[];
  restrictToManagedSections: boolean;
  workspaces: Record<TopWorkspaceKey, boolean>;
  screens: Record<LabScreenKey, ScreenAccessMode>;
  features: Record<FeatureFlagKey, boolean>;
  reasons: {
    workspaces: Record<TopWorkspaceKey, string>;
    screens: Record<LabScreenKey, string>;
    features: Record<FeatureFlagKey, string>;
  };
  broadcast: LiveBroadcastMessage | null;
  broadcastAcknowledged: boolean;
  policyUpdatedAt: string;
}

const VALID_MODES = new Set<ScreenAccessMode>(["full", "readonly", "hidden"]);
const MUTATING_FEATURES = new Set<FeatureFlagKey>(
  FEATURE_FLAGS_CATALOG.filter((f) => f.mutating).map((f) => f.key)
);

export function createDefaultAccessGovernance(): AccessGovernanceConfig {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    globalPolicy: {
      maintenanceMode: {
        enabled: false,
        message: "النظام في وضع الصيانة المجدولة من قِبل إدارة المختبر. يرجى المحاولة بعد قليل.",
      },
      globalReadOnly: {
        enabled: false,
        reason: "وضع القراءة فقط مفعّل مؤقتاً أثناء الجرد والتدقيق.",
      },
      idleTimeoutMinutes: 60,
      workspaces: {
        technolabs: true,
        inventory: true,
        lot: true,
        kpi: true,
      },
      screens: {
        inventory: "full",
        devices: "full",
        critical: "full",
        bloodBank: "full",
        smartAudit: "full",
        refRanges: "full",
        fridges: "full",
        suppliers: "full",
        schedules: "full",
        policies: "full",
        lotVerification: "full",
        qualityKpi: "full",
        aiAssistant: "full",
        adminReports: "hidden",
        whatsappAlerts: "hidden",
      },
      features: {
        add_records: true,
        edit_records: true,
        delete_records: false,
        qr_scanner: true,
        vision_ocr: true,
        gemini_drawer: true,
        export_csv: true,
        print_pdf: true,
        thermal_labels: true,
        po_workflow: true,
        e_signature: true,
        device_import: true,
        shift_handover: true,
        handover_photo: true,
        notifications_tasks: true,
        staff_directory: true,
        self_password_pin: true,
      },
    },
    rolePresets: {
      director: {
        screens: {
          adminReports: "readonly",
        },
        features: {
          delete_records: false,
          po_workflow: true,
        },
      },
      supervisor: {
        screens: {
          adminReports: "hidden",
        },
        features: {
          delete_records: false,
          po_workflow: true,
        },
      },
      head_section: {
        screens: {
          adminReports: "hidden",
          whatsappAlerts: "hidden",
        },
        features: {
          delete_records: false,
          po_workflow: true,
          e_signature: true,
          handover_photo: true,
        },
      },
      staff: {
        screens: {
          adminReports: "hidden",
          whatsappAlerts: "hidden",
          suppliers: "readonly",
        },
        features: {
          delete_records: false,
          handover_photo: true,
        },
      },
    },
    userOverrides: {},
    broadcast: null,
  };
}

function sanitizeWorkspacesPartial(raw: unknown): Partial<Record<TopWorkspaceKey, boolean>> {
  if (!raw || typeof raw !== "object") return {};
  const src = raw as Record<string, unknown>;
  const out: Partial<Record<TopWorkspaceKey, boolean>> = {};
  for (const ws of TOP_WORKSPACES_CATALOG) {
    if (typeof src[ws.key] === "boolean") {
      out[ws.key] = src[ws.key] as boolean;
    }
  }
  return out;
}

function sanitizeScreensPartial(raw: unknown): Partial<Record<LabScreenKey, ScreenAccessMode>> {
  if (!raw || typeof raw !== "object") return {};
  const src = raw as Record<string, unknown>;
  const out: Partial<Record<LabScreenKey, ScreenAccessMode>> = {};
  for (const sc of LAB_SCREENS_CATALOG) {
    const val = src[sc.key];
    if (typeof val === "string" && VALID_MODES.has(val as ScreenAccessMode)) {
      out[sc.key] = val as ScreenAccessMode;
    }
  }
  return out;
}

function sanitizeFeaturesPartial(raw: unknown): Partial<Record<FeatureFlagKey, boolean>> {
  if (!raw || typeof raw !== "object") return {};
  const src = raw as Record<string, unknown>;
  const out: Partial<Record<FeatureFlagKey, boolean>> = {};
  for (const f of FEATURE_FLAGS_CATALOG) {
    if (typeof src[f.key] === "boolean") {
      out[f.key] = src[f.key] as boolean;
    }
  }
  return out;
}

export function normalizeAccessGovernance(raw: unknown): AccessGovernanceConfig {
  const defaults = createDefaultAccessGovernance();
  if (!raw || typeof raw !== "object") return defaults;
  const src = raw as Record<string, unknown>;
  const gp = src.globalPolicy && typeof src.globalPolicy === "object" ? (src.globalPolicy as Record<string, unknown>) : {};
  const mm = gp.maintenanceMode && typeof gp.maintenanceMode === "object" ? (gp.maintenanceMode as Record<string, unknown>) : {};
  const gro = gp.globalReadOnly && typeof gp.globalReadOnly === "object" ? (gp.globalReadOnly as Record<string, unknown>) : {};

  const idleRaw = Number(gp.idleTimeoutMinutes);
  const idleTimeoutMinutes = Number.isFinite(idleRaw) ? Math.min(480, Math.max(5, Math.round(idleRaw))) : 60;

  const rawRoles = src.rolePresets && typeof src.rolePresets === "object" ? (src.rolePresets as Record<string, unknown>) : {};
  const roleKeys: Array<Exclude<StaffRole, "admin">> = ["director", "supervisor", "head_section", "staff"];
  const rolePresets = { ...defaults.rolePresets };
  for (const rk of roleKeys) {
    const rObj = rawRoles[rk] && typeof rawRoles[rk] === "object" ? (rawRoles[rk] as Record<string, unknown>) : null;
    if (rObj) {
      rolePresets[rk] = {
        workspaces: sanitizeWorkspacesPartial(rObj.workspaces),
        screens: sanitizeScreensPartial(rObj.screens),
        features: sanitizeFeaturesPartial(rObj.features),
      };
    }
  }

  const rawOverrides =
    src.userOverrides && typeof src.userOverrides === "object"
      ? (src.userOverrides as Record<string, unknown>)
      : {};
  const userOverrides: Record<string, UserPolicyOverride> = {};
  for (const [rawEmpId, val] of Object.entries(rawOverrides)) {
    const empId = String(rawEmpId || "").trim();
    if (!empId || empId === DEFAULT_ADMIN_EMP_ID || !val || typeof val !== "object") continue;
    const obj = val as Record<string, unknown>;
    const managedSections = Array.isArray(obj.managedSections)
      ? Array.from(new Set(obj.managedSections.map((s) => String(s || "").trim()).filter(Boolean)))
      : [];
    userOverrides[empId] = {
      suspended: Boolean(obj.suspended),
      forcePasswordChange: Boolean(obj.forcePasswordChange),
      managedSections,
      restrictToManagedSections: Boolean(obj.restrictToManagedSections),
      workspaces: sanitizeWorkspacesPartial(obj.workspaces),
      screens: sanitizeScreensPartial(obj.screens),
      features: sanitizeFeaturesPartial(obj.features),
    };
  }

  let broadcast: LiveBroadcastMessage | null = null;
  if (src.broadcast && typeof src.broadcast === "object") {
    const b = src.broadcast as Record<string, unknown>;
    const msg = typeof b.message === "string" ? b.message.trim().slice(0, 400) : "";
    if (msg) {
      const tone = b.tone === "warning" || b.tone === "urgent" ? b.tone : "info";
      const acks = Array.isArray(b.acknowledgedBy)
        ? (b.acknowledgedBy as Array<Record<string, unknown>>)
            .map((a) => ({
              emp_id: String(a?.emp_id || "").trim(),
              name: String(a?.name || "").trim(),
              at: String(a?.at || "").trim(),
            }))
            .filter((a) => a.emp_id)
        : [];
      broadcast = {
        id: String(b.id || `bc_${Date.now()}`),
        message: msg,
        tone,
        requireAck: Boolean(b.requireAck),
        createdAt: typeof b.createdAt === "string" ? b.createdAt : new Date().toISOString(),
        createdBy: typeof b.createdBy === "string" ? b.createdBy : "Jamal Asiri (32726)",
        acknowledgedBy: acks,
      };
    }
  }

  return {
    version: Number(src.version || 1),
    updatedAt: typeof src.updatedAt === "string" ? src.updatedAt : new Date().toISOString(),
    globalPolicy: {
      maintenanceMode: {
        enabled: Boolean(mm.enabled),
        message:
          typeof mm.message === "string" && mm.message.trim()
            ? mm.message.trim().slice(0, 280)
            : defaults.globalPolicy.maintenanceMode.message,
      },
      globalReadOnly: {
        enabled: Boolean(gro.enabled),
        reason:
          typeof gro.reason === "string" && gro.reason.trim()
            ? gro.reason.trim().slice(0, 240)
            : defaults.globalPolicy.globalReadOnly.reason,
      },
      idleTimeoutMinutes,
      workspaces: {
        ...defaults.globalPolicy.workspaces,
        ...sanitizeWorkspacesPartial(gp.workspaces),
      },
      screens: {
        ...defaults.globalPolicy.screens,
        ...sanitizeScreensPartial(gp.screens),
      },
      features: {
        ...defaults.globalPolicy.features,
        ...sanitizeFeaturesPartial(gp.features),
      },
    },
    rolePresets,
    userOverrides,
    broadcast,
  };
}

export function resolveEffectiveUserAccess(
  rawConfig: unknown,
  user: { emp_id?: string; role?: string; section?: string } | null
): EffectiveUserAccess {
  const config = normalizeAccessGovernance(rawConfig);
  const empId = String(user?.emp_id || "").trim();
  const isPrimaryAdmin = empId === DEFAULT_ADMIN_EMP_ID;
  const rawRole = String(user?.role || "").trim();
  const role: StaffRole | "guest" = isPrimaryAdmin
    ? "admin"
    : (VALID_STAFF_ROLES as readonly string[]).includes(rawRole)
      ? (rawRole as StaffRole)
      : empId
        ? "staff"
        : "guest";

  const workspaces = {} as Record<TopWorkspaceKey, boolean>;
  const screens = {} as Record<LabScreenKey, ScreenAccessMode>;
  const features = {} as Record<FeatureFlagKey, boolean>;
  const wsReasons = {} as Record<TopWorkspaceKey, string>;
  const scReasons = {} as Record<LabScreenKey, string>;
  const ftReasons = {} as Record<FeatureFlagKey, string>;

  // Primary Admin (32726) is ALWAYS immune to restrictions, suspension, read-only locks, or maintenance
  if (isPrimaryAdmin) {
    for (const ws of TOP_WORKSPACES_CATALOG) {
      workspaces[ws.key] = true;
      wsReasons[ws.key] = "محصّن للأدمن المطلق (32726)";
    }
    for (const sc of LAB_SCREENS_CATALOG) {
      screens[sc.key] = "full";
      scReasons[sc.key] = "صلاحية كاملة للأدمن المطلق (32726)";
    }
    for (const ft of FEATURE_FLAGS_CATALOG) {
      features[ft.key] = true;
      ftReasons[ft.key] = "مفعّل دائماً للأدمن المطلق (32726)";
    }
    return {
      emp_id: empId,
      role: "admin",
      isPrimaryAdmin: true,
      suspended: false,
      forcePasswordChange: false,
      maintenanceBlocked: false,
      maintenanceMessage: config.globalPolicy.maintenanceMode.message,
      globalReadOnly: false,
      globalReadOnlyReason: config.globalPolicy.globalReadOnly.reason,
      idleTimeoutMinutes: config.globalPolicy.idleTimeoutMinutes,
      managedSections: [...LAB_DEPARTMENTS],
      restrictToManagedSections: false,
      workspaces,
      screens,
      features,
      reasons: { workspaces: wsReasons, screens: scReasons, features: ftReasons },
      broadcast: config.broadcast,
      broadcastAcknowledged: true,
      policyUpdatedAt: config.updatedAt,
    };
  }

  const roleKey: Exclude<StaffRole, "admin"> =
    role === "director" || role === "supervisor" || role === "head_section" ? role : "staff";
  const preset = config.rolePresets[roleKey] || {};
  const override = empId ? config.userOverrides[empId] : undefined;

  // 1. Workspaces precedence: Global -> Role Preset -> User Override
  for (const ws of TOP_WORKSPACES_CATALOG) {
    let val = config.globalPolicy.workspaces[ws.key];
    let reason = val ? "مفعّل في السياسة العامة" : "مخفي في السياسة العامة";
    if (preset.workspaces && typeof preset.workspaces[ws.key] === "boolean") {
      val = preset.workspaces[ws.key] as boolean;
      reason = val ? `مفعّل بقالب الدور (${roleKey})` : `مخفي بقالب الدور (${roleKey})`;
    }
    if (override?.workspaces && typeof override.workspaces[ws.key] === "boolean") {
      val = override.workspaces[ws.key] as boolean;
      reason = val ? "مفتوح باستثناء فردي للموظف" : "مخفي باستثناء فردي للموظف";
    }
    workspaces[ws.key] = val;
    wsReasons[ws.key] = reason;
  }

  // 2. Screens precedence: Global -> Role Preset -> User Override -> Global Read-Only Downgrade
  for (const sc of LAB_SCREENS_CATALOG) {
    let mode: ScreenAccessMode = config.globalPolicy.screens[sc.key];
    let reason = mode === "full" ? "مفعّل بالسياسة العامة" : mode === "readonly" ? "قراءة فقط بالسياسة العامة" : "مخفي بالسياسة العامة";
    if (preset.screens && preset.screens[sc.key]) {
      mode = preset.screens[sc.key] as ScreenAccessMode;
      reason =
        mode === "full"
          ? `مفعّل بقالب الدور (${roleKey})`
          : mode === "readonly"
            ? `قراءة فقط بقالب الدور (${roleKey})`
            : `مخفي بقالب الدور (${roleKey})`;
    }
    if (override?.screens && override.screens[sc.key]) {
      mode = override.screens[sc.key] as ScreenAccessMode;
      reason =
        mode === "full"
          ? "مفعّل باستثناء فردي للموظف"
          : mode === "readonly"
            ? "قراءة فقط باستثناء فردي"
            : "مخفي باستثناء فردي للموظف";
    }
    if (config.globalPolicy.globalReadOnly.enabled && mode === "full") {
      mode = "readonly";
      reason = "تم خفضه إلى قراءة فقط (قفل القراءة الشامل)";
    }
    screens[sc.key] = mode;
    scReasons[sc.key] = reason;
  }

  // 3. Features precedence: Global -> Role Preset -> User Override -> Global Read-Only Downgrade
  for (const ft of FEATURE_FLAGS_CATALOG) {
    let enabled = config.globalPolicy.features[ft.key];
    let reason = enabled ? "مفعّل بالسياسة العامة" : "معطّل بالسياسة العامة";
    if (preset.features && typeof preset.features[ft.key] === "boolean") {
      enabled = preset.features[ft.key] as boolean;
      reason = enabled ? `مفعّل بقالب الدور (${roleKey})` : `معطّل بقالب الدور (${roleKey})`;
    }
    if (override?.features && typeof override.features[ft.key] === "boolean") {
      enabled = override.features[ft.key] as boolean;
      reason = enabled ? "مفعّل باستثناء فردي للموظف" : "معطّل باستثناء فردي للموظف";
    }
    if (config.globalPolicy.globalReadOnly.enabled && MUTATING_FEATURES.has(ft.key)) {
      enabled = false;
      reason = "معطّل مؤقتاً (قفل القراءة فقط الشامل)";
    }
    features[ft.key] = enabled;
    ftReasons[ft.key] = reason;
  }

  const managedSections =
    override?.managedSections && override.managedSections.length > 0
      ? override.managedSections
      : user?.section
        ? [String(user.section).trim()]
        : [];

  const broadcastAcknowledged = Boolean(
    !config.broadcast ||
      !config.broadcast.requireAck ||
      (empId && config.broadcast.acknowledgedBy.some((a) => a.emp_id === empId))
  );

  return {
    emp_id: empId,
    role,
    isPrimaryAdmin: false,
    suspended: Boolean(override?.suspended),
    forcePasswordChange: Boolean(override?.forcePasswordChange),
    maintenanceBlocked: Boolean(config.globalPolicy.maintenanceMode.enabled),
    maintenanceMessage: config.globalPolicy.maintenanceMode.message,
    globalReadOnly: Boolean(config.globalPolicy.globalReadOnly.enabled),
    globalReadOnlyReason: config.globalPolicy.globalReadOnly.reason,
    idleTimeoutMinutes: config.globalPolicy.idleTimeoutMinutes,
    managedSections,
    restrictToManagedSections: Boolean(override?.restrictToManagedSections),
    workspaces,
    screens,
    features,
    reasons: { workspaces: wsReasons, screens: scReasons, features: ftReasons },
    broadcast: config.broadcast,
    broadcastAcknowledged,
    policyUpdatedAt: config.updatedAt,
  };
}

export function sanitizeHandoverPhotos(rawPhotos: unknown): Array<{
  id: string;
  dataUrl: string;
  caption: string;
  capturedAt: string;
}> {
  if (!Array.isArray(rawPhotos)) return [];
  const valid: Array<{ id: string; dataUrl: string; caption: string; capturedAt: string }> = [];
  for (const item of rawPhotos) {
    if (valid.length >= 3) break;
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const dataUrl = typeof obj.dataUrl === "string" ? obj.dataUrl.trim() : "";
    // Allow only safe image data URLs up to ~700KB each
    if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) continue;
    if (dataUrl.length > 950_000) continue;
    valid.push({
      id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : `hp_${Date.now()}_${valid.length}`,
      dataUrl,
      caption: typeof obj.caption === "string" ? obj.caption.trim().slice(0, 140) : "",
      capturedAt: typeof obj.capturedAt === "string" ? obj.capturedAt : new Date().toLocaleString("en-GB"),
    });
  }
  return valid;
}

export function mergePartialSnapshotSections(
  currentState: Record<string, unknown>,
  snapshotState: Record<string, unknown>,
  sectionKeys: string[]
): { nextState: Record<string, unknown>; restoredSections: string[]; restoredKeys: string[] } {
  const nextState: Record<string, unknown> = { ...currentState };
  const requested = new Set(sectionKeys.map((k) => String(k || "").trim()));
  const restoredSections: string[] = [];
  const restoredKeys: string[] = [];

  for (const sec of PARTIAL_SNAPSHOT_SECTIONS) {
    if (!requested.has(sec.key)) continue;
    let touched = false;
    for (const stateKey of sec.stateKeys) {
      if (Object.prototype.hasOwnProperty.call(snapshotState, stateKey)) {
        nextState[stateKey] = snapshotState[stateKey];
        restoredKeys.push(stateKey);
        touched = true;
      }
    }
    if (touched) {
      restoredSections.push(sec.label);
    }
  }

  return { nextState, restoredSections, restoredKeys };
}

export interface AccreditationReadinessReport {
  overallPercent: number;
  pillars: Array<{
    key: string;
    label: string;
    standard: string;
    score: number;
    status: "compliant" | "attention" | "critical";
    detail: string;
  }>;
  handoversWithPhotos: number;
  totalHandovers: number;
}

export function computeAccreditationReadiness(
  masterState: Record<string, unknown> | null
): AccreditationReadinessReport {
  const state = masterState || {};
  const inventory = Array.isArray(state.inventory) ? (state.inventory as Array<Record<string, unknown>>) : [];
  const devices = Array.isArray(state.devices) ? (state.devices as Array<Record<string, unknown>>) : [];
  const capas = Array.isArray(state.capaLogs) ? (state.capaLogs as Array<Record<string, unknown>>) : [];
  const fridges = Array.isArray(state.fridges) ? (state.fridges as Array<Record<string, unknown>>) : [];
  const policies = Array.isArray(state.policies) ? (state.policies as Array<Record<string, unknown>>) : [];
  const handovers = Array.isArray(state.handovers) ? (state.handovers as Array<Record<string, unknown>>) : [];

  // 1. Stock & FEFO health
  const now = Date.now();
  let healthyStock = 0;
  for (const item of inventory) {
    const pack = Math.max(1, Number(item.pack_size || 1));
    const units = Number(item.lab_boxes || 0) * pack + Number(item.lab_carts || 0);
    const expMs = typeof item.expiry === "string" && item.expiry ? new Date(item.expiry).getTime() : NaN;
    const expired = Number.isFinite(expMs) && expMs < now;
    if (units > 1 && !expired) healthyStock += 1;
  }
  const stockScore = inventory.length === 0 ? 100 : Math.round((healthyStock / inventory.length) * 100);

  // 2. CAPA Closure rate
  const closedCapas = capas.filter((c) => String(c.status || "").includes("مغلق") || String(c.status || "").toLowerCase() === "closed").length;
  const capaScore = capas.length === 0 ? 100 : Math.round((closedCapas / capas.length) * 100);

  // 3. Cold Chain stability
  let inRangeFridges = 0;
  for (const f of fridges) {
    const temp = Number(String(f.temp ?? f.currentTemp ?? "").replace(/[^0-9.-]/g, ""));
    const min = Number(String(f.min ?? 2).replace(/[^0-9.-]/g, ""));
    const max = Number(String(f.max ?? 8).replace(/[^0-9.-]/g, ""));
    if (!Number.isFinite(temp) || (temp >= min && temp <= max)) {
      inRangeFridges += 1;
    }
  }
  const fridgeScore = fridges.length === 0 ? 100 : Math.round((inRangeFridges / fridges.length) * 100);

  // 4. Policies & Devices readiness
  const policyScore = policies.length >= 10 ? 100 : Math.min(100, Math.round((policies.length / 10) * 100));
  const activeDevices = devices.filter((d) => !String(d.status || "").includes("معطل") && !String(d.status || "").toLowerCase().includes("down")).length;
  const deviceScore = devices.length === 0 ? 100 : Math.round((activeDevices / devices.length) * 100);

  const toStatus = (score: number): "compliant" | "attention" | "critical" =>
    score >= 85 ? "compliant" : score >= 65 ? "attention" : "critical";

  const pillars: AccreditationReadinessReport["pillars"] = [
    {
      key: "stock",
      label: "صحة المخزون والـ FEFO",
      standard: "CAP GEN.41350",
      score: stockScore,
      status: toStatus(stockScore),
      detail: `${healthyStock}/${inventory.length} صنف سليم فوق حد الأمان`,
    },
    {
      key: "cold_chain",
      label: "استقرار سلسلة التبريد",
      standard: "CBAHI LB.12",
      score: fridgeScore,
      status: toStatus(fridgeScore),
      detail: `${inRangeFridges}/${fridges.length} ثلاجة ضمن النطاق الآمن`,
    },
    {
      key: "capa",
      label: "إغلاق خطط التصحيح (CAPA)",
      standard: "ISO 15189 §8.7",
      score: capaScore,
      status: toStatus(capaScore),
      detail: `${closedCapas}/${capas.length} تذكرة CAPA مغلقة`,
    },
    {
      key: "devices",
      label: "جاهزية الأجهزة والصيانة",
      standard: "CLIA 2024",
      score: deviceScore,
      status: toStatus(deviceScore),
      detail: `${activeDevices}/${devices.length} جهاز يعمل بكفاءة`,
    },
    {
      key: "policies",
      label: "تغطية السياسات المعتمدة",
      standard: "CAP / CBAHI / JCI",
      score: policyScore,
      status: toStatus(policyScore),
      detail: `${policies.length} سياسة وإجراء تشغيلي موثق`,
    },
  ];

  const overallPercent = Math.round(pillars.reduce((acc, p) => acc + p.score, 0) / pillars.length);
  const handoversWithPhotos = handovers.filter(
    (h) => Array.isArray(h.photos) && (h.photos as unknown[]).length > 0
  ).length;

  return {
    overallPercent,
    pillars,
    handoversWithPhotos,
    totalHandovers: handovers.length,
  };
}
