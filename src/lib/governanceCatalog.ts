export type TopWorkspaceKey = "technolabs" | "inventory" | "lot" | "kpi";
export type ScreenAccessMode = "full" | "readonly" | "hidden";
export type StaffRoleKey = "admin" | "director" | "supervisor" | "head_section" | "staff";
export type EditableRoleKey = Exclude<StaffRoleKey, "admin">;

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
  rolePresets: Record<EditableRoleKey, RolePolicyPreset>;
  userOverrides: Record<string, UserPolicyOverride>;
  broadcast: LiveBroadcastMessage | null;
}

export interface EffectiveUserAccess {
  emp_id: string;
  role: StaffRoleKey | "guest";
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

export interface ActiveSessionInfo {
  sessionId: string;
  emp_id: string;
  name: string;
  role: string;
  section: string;
  activeScreen: string;
  connectedAt: string;
  lastSeenAt: string;
  deviceLabel: string;
  isPrimaryAdmin: boolean;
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
}> = [
  { key: "inventory", label: "المخزون والمحاليل وسجل الصرف" },
  { key: "staff", label: "طاقم المختبر وكلمات المرور والصلاحيات" },
  { key: "devices", label: "الأجهزة وصيانة السبت و On-Board" },
  { key: "fridges", label: "الثلاجات وسلسلة التبريد والسلامة" },
  { key: "quality", label: "الجودة KPIs و CAPA و Lot-to-Lot" },
  { key: "clinical", label: "النتائج الحرجة وبنك الدم والقيم المرجعية" },
  { key: "handovers", label: "تسليم الشفتات بالصور والمناوبات والمهام" },
  { key: "policies", label: "السياسات والإجراءات (CBAHI / CAP)" },
  { key: "governance", label: "إعدادات الأدمن وحوكمة الشاشات والخواص" },
];

export const ROLE_DISPLAY_LABELS: Record<EditableRoleKey, string> = {
  director: "مدير مختبر (Director)",
  supervisor: "مشرف جودة (Supervisor)",
  head_section: "رئيس قسم (Head Section)",
  staff: "أخصائي مختبر (Specialist / Staff)",
};

const MUTATING_SET = new Set<FeatureFlagKey>(
  FEATURE_FLAGS_CATALOG.filter((f) => f.mutating).map((f) => f.key)
);

/**
 * Pure client-side mirror of server resolution used for the Admin's live "Preview As User / Role" simulator.
 */
export function previewEffectiveAccessClient(
  config: AccessGovernanceConfig,
  target: { emp_id?: string; role: EditableRoleKey; section?: string }
): EffectiveUserAccess {
  const preset = config.rolePresets[target.role] || {};
  const override = target.emp_id ? config.userOverrides[target.emp_id] : undefined;

  const workspaces = {} as Record<TopWorkspaceKey, boolean>;
  const screens = {} as Record<LabScreenKey, ScreenAccessMode>;
  const features = {} as Record<FeatureFlagKey, boolean>;
  const wsReasons = {} as Record<TopWorkspaceKey, string>;
  const scReasons = {} as Record<LabScreenKey, string>;
  const ftReasons = {} as Record<FeatureFlagKey, string>;

  for (const ws of TOP_WORKSPACES_CATALOG) {
    let val = config.globalPolicy.workspaces[ws.key];
    let reason = val ? "السياسة العامة" : "مخفي بالسياسة العامة";
    if (preset.workspaces && typeof preset.workspaces[ws.key] === "boolean") {
      val = preset.workspaces[ws.key] as boolean;
      reason = val ? `قالب ${target.role}` : `مخفي بقالب ${target.role}`;
    }
    if (override?.workspaces && typeof override.workspaces[ws.key] === "boolean") {
      val = override.workspaces[ws.key] as boolean;
      reason = val ? "استثناء فردي (مفتوح)" : "استثناء فردي (مخفي)";
    }
    workspaces[ws.key] = val;
    wsReasons[ws.key] = reason;
  }

  for (const sc of LAB_SCREENS_CATALOG) {
    let mode: ScreenAccessMode = config.globalPolicy.screens[sc.key];
    let reason = "السياسة العامة";
    if (preset.screens && preset.screens[sc.key]) {
      mode = preset.screens[sc.key] as ScreenAccessMode;
      reason = `قالب ${target.role}`;
    }
    if (override?.screens && override.screens[sc.key]) {
      mode = override.screens[sc.key] as ScreenAccessMode;
      reason = "استثناء فردي";
    }
    if (config.globalPolicy.globalReadOnly.enabled && mode === "full") {
      mode = "readonly";
      reason = "قفل القراءة فقط الشامل";
    }
    screens[sc.key] = mode;
    scReasons[sc.key] = reason;
  }

  for (const ft of FEATURE_FLAGS_CATALOG) {
    let enabled = config.globalPolicy.features[ft.key];
    let reason = "السياسة العامة";
    if (preset.features && typeof preset.features[ft.key] === "boolean") {
      enabled = preset.features[ft.key] as boolean;
      reason = `قالب ${target.role}`;
    }
    if (override?.features && typeof override.features[ft.key] === "boolean") {
      enabled = override.features[ft.key] as boolean;
      reason = "استثناء فردي";
    }
    if (config.globalPolicy.globalReadOnly.enabled && MUTATING_SET.has(ft.key)) {
      enabled = false;
      reason = "قفل القراءة فقط الشامل";
    }
    features[ft.key] = enabled;
    ftReasons[ft.key] = reason;
  }

  return {
    emp_id: target.emp_id || "",
    role: target.role,
    isPrimaryAdmin: false,
    suspended: Boolean(override?.suspended),
    forcePasswordChange: Boolean(override?.forcePasswordChange),
    maintenanceBlocked: Boolean(config.globalPolicy.maintenanceMode.enabled),
    maintenanceMessage: config.globalPolicy.maintenanceMode.message,
    globalReadOnly: Boolean(config.globalPolicy.globalReadOnly.enabled),
    globalReadOnlyReason: config.globalPolicy.globalReadOnly.reason,
    idleTimeoutMinutes: config.globalPolicy.idleTimeoutMinutes,
    managedSections: override?.managedSections || (target.section ? [target.section] : []),
    restrictToManagedSections: Boolean(override?.restrictToManagedSections),
    workspaces,
    screens,
    features,
    reasons: { workspaces: wsReasons, screens: scReasons, features: ftReasons },
    broadcast: config.broadcast,
    broadcastAcknowledged: false,
    policyUpdatedAt: config.updatedAt,
  };
}
