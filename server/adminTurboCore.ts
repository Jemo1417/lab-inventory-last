import crypto from "node:crypto";

export const DEFAULT_ADMIN_EMP_ID = "32726";
export const DEFAULT_ADMIN_PASSWORD = "admin0000";
export const DEFAULT_ADMIN_PHONE = "0505610803";
export const DEFAULT_LAB_PHONE = "0543296054";

export type AdminPlanHorizon =
  | "daily"
  | "devices"
  | "quality"
  | "rbac"
  | "supply"
  | "infra";

export interface AdminPlanTask {
  id: string;
  horizon: AdminPlanHorizon;
  title: string;
  description: string;
  targetTab: string;
  priority: "high" | "medium";
  impact: string;
  cadence: string;
}

export type StaffRole = "admin" | "director" | "supervisor" | "head_section" | "staff";

export interface StaffMemberRecord {
  id?: number | string;
  emp_id: string;
  name: string;
  phone?: string;
  hiring?: string;
  email?: string;
  section?: string;
  role: StaffRole;
  permissions: string[];
}

export interface AuditEntryRecord {
  user?: string;
  user_info?: string;
  action?: string;
  text?: string;
  time?: string;
  created_at?: string;
}

export interface SnapshotSummary {
  id: string;
  label: string;
  createdAt: string;
  createdBy: string;
  versionHash: string;
  sha256: string;
  sizeBytes: number;
  counts: {
    staff: number;
    inventory: number;
    devices: number;
    kpis: number;
    auditLogs: number;
  };
}

export interface AdminSystemControls {
  adminPhone: string;
  labPhone: string;
  waRoutingMode: "admin" | "lab" | "both";
  maintenanceReadOnly: boolean;
  lockStaffInventoryEdit: boolean;
  lockStaffShiftEdit: boolean;
  enforceStrictCriticalReadBack: boolean;
  autoWhatsappOnCritical: boolean;
  autoWhatsappOnColdChain: boolean;
  autoWhatsappOnLowStock: boolean;
  globalAnnouncement: string;
  globalAnnouncementTone: "info" | "warning" | "urgent";
}

// Exact 12 real TechnoLabs permission keys used by public/technolabs/index.html & AdminCommandCenter
export const ALL_MODULE_PERMISSIONS = [
  { key: "manage_inventory", label: "المخزون والمحاليل" },
  { key: "devices_maint", label: "الأجهزة وصيانة السبت" },
  { key: "critical_results", label: "النتائج الحرجة" },
  { key: "smart_audit", label: "الجرد الذكي" },
  { key: "edit_ranges", label: "القيم المرجعية" },
  { key: "fridges_temp", label: "الثلاجات والحرارة" },
  { key: "suppliers_mgmt", label: "الموردون والطلبيات" },
  { key: "shifts_edit", label: "تعديل الشفتات" },
  { key: "approve_shifts", label: "اعتماد الشفتات" },
  { key: "policies_mgmt", label: "السياسات و CBAHI" },
  { key: "admin_reports", label: "التقارير الشاملة (Admin)" },
  { key: "annual_reports_mgmt", label: "إدارة التقارير السنوية" },
] as const;

const CORE_ADMIN_PROTECTED_PERMISSIONS = ALL_MODULE_PERMISSIONS.map((p) => p.key).filter(
  (key) => key !== "annual_reports_mgmt"
);

export const VALID_STAFF_ROLES: readonly StaffRole[] = [
  "admin",
  "director",
  "supervisor",
  "head_section",
  "staff",
] as const;

export const DEFAULT_ROLE_PERMISSIONS: Record<StaffRole, string[]> = {
  admin: ALL_MODULE_PERMISSIONS.map((p) => p.key),
  director: ["manage_inventory", "devices_maint", "critical_results", "approve_shifts", "policies_mgmt", "suppliers_mgmt"],
  supervisor: ["manage_inventory", "devices_maint", "critical_results", "smart_audit", "fridges_temp", "shifts_edit", "approve_shifts"],
  head_section: ["manage_inventory", "devices_maint", "critical_results", "smart_audit", "fridges_temp", "shifts_edit", "policies_mgmt"],
  staff: ["critical_results", "fridges_temp"],
};

export const DEFAULT_ADMIN_CONTROLS: AdminSystemControls = {
  adminPhone: DEFAULT_ADMIN_PHONE,
  labPhone: DEFAULT_LAB_PHONE,
  waRoutingMode: "both",
  maintenanceReadOnly: false,
  lockStaffInventoryEdit: false,
  lockStaffShiftEdit: false,
  enforceStrictCriticalReadBack: true,
  autoWhatsappOnCritical: true,
  autoWhatsappOnColdChain: true,
  autoWhatsappOnLowStock: true,
  globalAnnouncement: "",
  globalAnnouncementTone: "info",
};

export const ADMIN_GOVERNANCE_PLAN: AdminPlanTask[] = [
  // 1. التشغيل اليومي والسلامة السريرية
  {
    id: "daily_cold_chain",
    horizon: "daily",
    cadence: "يومياً — بداية الشفت",
    title: "اعتماد درجات حرارة الثلاجات وسلسلة التبريد (2-8°C / -30°C)",
    description: "التحقق من ثبات جميع ثلاجات المختبر وبنك الدم وإغلاق أي انحراف حراري مع توثيق الإجراء الفوري.",
    targetTab: "fridges",
    priority: "high",
    impact: "حماية الكواشف وبنك الدم وفق معيار CBAHI LB.12",
  },
  {
    id: "daily_critical_values",
    horizon: "daily",
    cadence: "يومياً — متابعة فورية",
    title: "تدقيق تبليغ النتائج الحرجة (Read-Back ≤ 15 دقيقة)",
    description: "مراجعة سجل النتائج الحرجة والتأكد من توثيق اسم الطبيب المستلم ووقت التبليغ وإعادة القراءة 100%.",
    targetTab: "critical",
    priority: "high",
    impact: "تحقيق مؤشر السلامة IPSG.2 وتقليص المخاطر السريرية",
  },
  {
    id: "daily_blood_bank",
    horizon: "daily",
    cadence: "يومياً — 08:00 صباحاً",
    title: "مراجعة مخزون بنك الدم والوحدات القريبة من الانتهاء",
    description: "فحص فصائل الدم المتوفرة وحالة الـ Crossmatch وتنبيه الوحدات التي تنتهي خلال ≤ 5 أيام.",
    targetTab: "bloodBank",
    priority: "high",
    impact: "ضمان الجاهزية للحالات الطارئة وتصفير هدر وحدات الدم",
  },
  {
    id: "daily_biosafety_shift",
    horizon: "daily",
    cadence: "يومياً / أسبوعياً",
    title: "فحص السلامة الحيوية وتسليم الورديات (Handover)",
    description: "مراجعة قائمة فحص غسيل العين وكابينة السلامة والنفايات الطبية واستلام ملاحظات الشفت السابق.",
    targetTab: "fridges",
    priority: "medium",
    impact: "بيئة عمل آمنة ومطابقة لمتطلبات الدفاع المدني ومكافحة العدوى",
  },

  // 2. الأجهزة والمعايرات والصيانة
  {
    id: "dev_saturday_maint",
    horizon: "devices",
    cadence: "أسبوعياً — كل يوم سبت",
    title: "اعتماد صيانة السبت الأسبوعية وتحضير كاليبريتور conCC",
    description: "التأكد من إتمام الصيانة الوقائية لجميع أجهزة الكيمياء والهرمونات والدم وتحضير الكاليبريتور والكونترول.",
    targetTab: "devices",
    priority: "high",
    impact: "منع الأعطال المفاجئة وخفض تكرار الـ QC غير المبرر",
  },
  {
    id: "dev_lot_verification",
    horizon: "devices",
    cadence: "عند كل تشغيلة جديدة",
    title: "اعتماد وتوقيع تقارير التحقق من التشغيلات (Lot-to-Lot)",
    description: "مقارنة التشغيلات الجديدة بالقديمة وفق حدود CLIA 2024 TEa والتوقيع الإلكتروني الرسمي للأدمن.",
    targetTab: "lotVerification",
    priority: "high",
    impact: "جاهزية فورية لملفات التفتيش CAP / CBAHI",
  },
  {
    id: "dev_onboard_stability",
    horizon: "devices",
    cadence: "أسبوعياً",
    title: "مراقبة استقرار الكواشف المفتوحة على الأجهزة (On-Board)",
    description: "متابعة أعمار الكواشف المفتوحة (On-Board Vials) واستبدال أي كاشف منتهي الصلاحية قبل تشغيل العينات.",
    targetTab: "devices",
    priority: "medium",
    impact: "دقة النتائج المخبرية وتجنب انحرافات Westgard",
  },

  // 3. الجودة والاعتماد (CBAHI / CAP / ISO 15189)
  {
    id: "qual_kpi_capa",
    horizon: "quality",
    cadence: "شهرياً",
    title: "مراجعة مؤشرات الأداء الشهرية (KPIs) وإغلاق خطط CAPA",
    description: "تحليل نسب الرفض وزمن الإنجاز (TAT) والأخطاء قبل/أثناء/بعد التحليل وإغلاق خطط التصحيح المفتوحة.",
    targetTab: "qualityKpi",
    priority: "high",
    impact: "رفع درجة الامتثال الكلي للاعتماد فوق 95%",
  },
  {
    id: "qual_pt_eqa",
    horizon: "quality",
    cadence: "ربع سنوياً",
    title: "متابعة دورات الكفاءة الخارجية (CAP PT / EQA)",
    description: "تتبع مواعيد استلام وإرسال عينات الاختبار الخارجي وتوثيق الدرجات وفتح CAPA لأي نتيجة < 80%.",
    targetTab: "qualityKpi",
    priority: "high",
    impact: "الحفاظ على ترخيص المختبر والاعتماد الدولي",
  },
  {
    id: "qual_policies_ref",
    horizon: "quality",
    cadence: "ربع سنوياً",
    title: "تحديث السياسات والإجراءات (SOPs) والقيم المرجعية",
    description: "مراجعة مكتبة السياسات المعتمدة (CBAHI/CAP) والتحقق من مطابقة القيم المرجعية لأحدث التوصيات.",
    targetTab: "policies",
    priority: "medium",
    impact: "توحيد الأداء بين جميع الأخصائيين وتقليل التباين",
  },
  {
    id: "qual_accreditation_dossier",
    horizon: "quality",
    cadence: "شهرياً / قبل التقييم",
    title: "إصدار ملف الاعتماد الموحد (PDF + SHA-256) وأرشفته في Drive",
    description: "توليد التقرير التنفيذي الموحد بختم التحقق الرقمي وحفظه مباشرة في مجلد Google Drive الرسمي.",
    targetTab: "__drive__",
    priority: "high",
    impact: "تقديم ملف تفتيش متكامل للمقيّمين في أقل من دقيقة",
  },

  // 4. إدارة الطاقم والصلاحيات والأمن السيبراني
  {
    id: "rbac_matrix_audit",
    horizon: "rbac",
    cadence: "شهرياً / عند التعيين",
    title: "تدقيق مصفوفة الصلاحيات الـ 12 لكل موظف (RBAC)",
    description: "مراجعة صلاحيات جميع الموظفين (المخزون، الأجهزة، النتائج الحرجة، الشفتات) وحصر الصلاحيات الإدارية بجمال فقط.",
    targetTab: "__rbac__",
    priority: "high",
    impact: "أمن معلومات طبي صارم ومنع التعديلات غير المصرح بها",
  },
  {
    id: "rbac_scfhs_competency",
    horizon: "rbac",
    cadence: "شهرياً",
    title: "متابعة تراخيص الهيئة (SCFHS) وتقييم الكفاءات الست",
    description: "التنبيه قبل انتهاء رخصة أي أخصائي بـ 30 يوماً وتوثيق التقييم السنوي للكفاءة على الأجهزة.",
    targetTab: "__rbac__",
    priority: "high",
    impact: "استيفاء معيار الموارد البشرية CBAHI HR & CAP COM",
  },
  {
    id: "rbac_shifts_security",
    horizon: "rbac",
    cadence: "أسبوعياً / شهرياً",
    title: "اعتماد جداول الشفتات ومراجعة سجل التدقيق وكلمات المرور",
    description: "نشر جدول المناوبات ومراجعة سجل Audit Log لجميع العمليات الحساسة وتحديث كلمات المرور عند الحاجة.",
    targetTab: "__controls__",
    priority: "medium",
    impact: "شفافية إدارية كاملة وتغطية متوازنة لجميع الورديات",
  },

  // 5. المخزون الذكي والموردين والميزانية
  {
    id: "sup_critical_stock",
    horizon: "supply",
    cadence: "يومياً",
    title: "مراقبة الكواشف الحرجة (≤ 1 كارتردج) وقريبة الانتهاء (FEFO)",
    description: "رصد الأصناف منخفضة الرصيد أو القريبة من الانتهاء خلال 30 يوماً وتوجيه الصرف وفق الأقدم انتهاءً.",
    targetTab: "inventory",
    priority: "high",
    impact: "منع توقف التحاليل الطارئة وخفض الهدر المالي",
  },
  {
    id: "sup_smart_audit_po",
    horizon: "supply",
    cadence: "أسبوعياً",
    title: "إجراء الجرد الذكي بالباركود واعتماد أوامر الشراء للموردين",
    description: "مطابقة المخزون الفعلي بالنظام وتوليد أوامر الشراء التنبؤية وإرسالها للموردين عبر واتساب.",
    targetTab: "smartAudit",
    priority: "medium",
    impact: "دقة مخزون > 99% وسرعة توريد بدون انقطاع",
  },
  {
    id: "sup_cost_analytics",
    horizon: "supply",
    cadence: "شهرياً",
    title: "تحليل استهلاك الكواشف وتكرار الـ QC وتقارير الأدمن",
    description: "مقارنة عدد التحاليل المبلغة بعدد الكواشف المستهلكة لخفض التكلفة لكل تحليل وإصدار التقرير الشهري.",
    targetTab: "adminReports",
    priority: "medium",
    impact: "ترشيد الميزانية ورفع الكفاءة التشغيلية للمختبر",
  },

  // 6. البنية التحتية والنسخ الاحتياطي والاتصالات
  {
    id: "infra_drive_backup",
    horizon: "infra",
    cadence: "أسبوعياً",
    title: "حفظ النسخة الاحتياطية الكاملة وجرد CSV على Google Drive",
    description: "رفع نسخة JSON الشاملة وجرد المخزون CSV وسجل التدقيق إلى مجلد TechnoLabs Pro في Google Drive.",
    targetTab: "__drive__",
    priority: "high",
    impact: "حماية سحابية مزدوجة خارج الخادم ضد أي طارئ",
  },
  {
    id: "infra_snapshots_archive",
    horizon: "infra",
    cadence: "قبل أي تحديث كبير",
    title: "إدارة نقاط الاستعادة (Snapshots) وأرشيف المحذوفات",
    description: "إنشاء لقطة مرجعية بختم SHA-256 ومراجعة أرشيف السجلات المحذوفة لإمكانية الاسترجاع الفوري.",
    targetTab: "__snapshots__",
    priority: "high",
    impact: "صفر فقدان بيانات واسترجاع كامل خلال ثوانٍ",
  },
  {
    id: "infra_whatsapp_sync_domain",
    horizon: "infra",
    cadence: "أسبوعياً",
    title: "فحص تنبيهات واتساب (0505610803 / 0543296054) والمزامنة والنطاق",
    description: "اختبار وصول تنبيهات واتساب لرقم الأدمن ورقم المختبر وفحص قناة المزامنة اللحظية SSE وحالة technolabs.online.",
    targetTab: "__controls__",
    priority: "high",
    impact: "استمرارية التشغيل 24/7 واستجابة فورية للطوارئ",
  },
];

export function normalizeSaudiMobile(raw: unknown, fallback: string): string {
  const digits = String(raw ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[^0-9]/g, "");
  if (/^9665\d{8}$/.test(digits)) return "0" + digits.slice(3);
  if (/^05\d{8}$/.test(digits)) return digits;
  if (/^5\d{8}$/.test(digits)) return "0" + digits;
  return fallback;
}

export function normalizeAdminControls(raw: unknown): AdminSystemControls {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const routing = String(src.waRoutingMode || "both").trim();
  const tone = String(src.globalAnnouncementTone || "info").trim();
  return {
    adminPhone: normalizeSaudiMobile(src.adminPhone, DEFAULT_ADMIN_PHONE),
    labPhone: normalizeSaudiMobile(src.labPhone, DEFAULT_LAB_PHONE),
    waRoutingMode: routing === "admin" || routing === "lab" || routing === "both" ? routing : "both",
    maintenanceReadOnly: Boolean(src.maintenanceReadOnly),
    lockStaffInventoryEdit: Boolean(src.lockStaffInventoryEdit),
    lockStaffShiftEdit: Boolean(src.lockStaffShiftEdit),
    enforceStrictCriticalReadBack:
      src.enforceStrictCriticalReadBack === undefined ? true : Boolean(src.enforceStrictCriticalReadBack),
    autoWhatsappOnCritical:
      src.autoWhatsappOnCritical === undefined ? true : Boolean(src.autoWhatsappOnCritical),
    autoWhatsappOnColdChain:
      src.autoWhatsappOnColdChain === undefined ? true : Boolean(src.autoWhatsappOnColdChain),
    autoWhatsappOnLowStock:
      src.autoWhatsappOnLowStock === undefined ? true : Boolean(src.autoWhatsappOnLowStock),
    globalAnnouncement: typeof src.globalAnnouncement === "string" ? src.globalAnnouncement.trim().slice(0, 320) : "",
    globalAnnouncementTone: tone === "warning" || tone === "urgent" ? tone : "info",
  };
}

export function resolveExpectedAdminPassword(masterState: Record<string, unknown> | null): string {
  const passwords =
    masterState?.staffPasswords && typeof masterState.staffPasswords === "object"
      ? (masterState.staffPasswords as Record<string, unknown>)
      : {};
  const custom = passwords[DEFAULT_ADMIN_EMP_ID];
  if (typeof custom === "string" && custom.trim().length > 0) {
    return custom.trim();
  }
  return DEFAULT_ADMIN_PASSWORD;
}

export function verifyAdminPassword(
  masterState: Record<string, unknown> | null,
  empId: string,
  candidatePassword: string
): boolean {
  const cleanEmp = String(empId || "").trim();
  if (cleanEmp !== DEFAULT_ADMIN_EMP_ID) return false;
  const candidate = String(candidatePassword || "").trim();
  if (!candidate) return false;
  const expected = resolveExpectedAdminPassword(masterState);
  const candBuf = Buffer.from(candidate, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (candBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(candBuf, expBuf);
}

export function createAdminSessionToken(
  empId: string,
  secret: string,
  nowMs: number = Date.now(),
  ttlMs: number = 12 * 60 * 60 * 1000
): string {
  const exp = nowMs + ttlMs;
  const payload = `${String(empId).trim()}.${exp}`;
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(
  token: string | undefined | null,
  secret: string,
  nowMs: number = Date.now()
): { valid: boolean; empId?: string } {
  if (!token || typeof token !== "string") return { valid: false };
  const parts = token.trim().split(".");
  if (parts.length !== 3) return { valid: false };
  const [empId, expStr, providedSig] = parts;
  if (empId !== DEFAULT_ADMIN_EMP_ID) return { valid: false };
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < nowMs) return { valid: false };
  const expectedSig = crypto.createHmac("sha256", secret).update(`${empId}.${expStr}`).digest("hex");
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false };
  }
  return { valid: true, empId };
}

export function computeAdminPlanProgress(completedTaskIds: string[]): {
  total: number;
  completed: number;
  percent: number;
  byHorizon: Record<AdminPlanHorizon, { total: number; completed: number }>;
} {
  const doneSet = new Set(completedTaskIds.map((id) => String(id).trim()).filter(Boolean));
  const byHorizon: Record<AdminPlanHorizon, { total: number; completed: number }> = {
    daily: { total: 0, completed: 0 },
    devices: { total: 0, completed: 0 },
    quality: { total: 0, completed: 0 },
    rbac: { total: 0, completed: 0 },
    supply: { total: 0, completed: 0 },
    infra: { total: 0, completed: 0 },
  };
  let completed = 0;
  for (const task of ADMIN_GOVERNANCE_PLAN) {
    byHorizon[task.horizon].total += 1;
    if (doneSet.has(task.id)) {
      completed += 1;
      byHorizon[task.horizon].completed += 1;
    }
  }
  const total = ADMIN_GOVERNANCE_PLAN.length;
  return {
    total,
    completed,
    percent: total > 0 ? Math.round((completed / total) * 100) : 0,
    byHorizon,
  };
}

export function normalizeStaffPermissionsUpdate(
  existingStaff: StaffMemberRecord[],
  empId: string,
  updates: {
    role?: StaffMemberRecord["role"];
    permissions?: string[];
    section?: string;
    phone?: string;
    name?: string;
  }
): StaffMemberRecord[] {
  const targetId = String(empId || "").trim();
  const validPerms = new Set<string>(ALL_MODULE_PERMISSIONS.map((p) => p.key));
  const isPrimaryAdmin = targetId === DEFAULT_ADMIN_EMP_ID;

  return existingStaff.map((member) => {
    if (String(member.emp_id || "").trim() !== targetId) return member;
    const nextRole: StaffMemberRecord["role"] = isPrimaryAdmin
      ? "admin"
      : updates.role && (VALID_STAFF_ROLES as readonly string[]).includes(updates.role)
        ? updates.role
        : member.role || "staff";

    const nextPerms = isPrimaryAdmin
      ? Array.isArray(updates.permissions) && updates.permissions.length > 0
        ? Array.from(
            new Set([
              ...CORE_ADMIN_PROTECTED_PERMISSIONS,
              ...(updates.permissions.includes("annual_reports_mgmt") ? ["annual_reports_mgmt"] : []),
            ])
          )
        : Array.from(validPerms)
      : Array.isArray(updates.permissions)
        ? Array.from(new Set(updates.permissions.filter((p) => validPerms.has(p))))
        : updates.role && updates.role !== member.role && nextRole === "head_section"
          ? Array.from(new Set([...(Array.isArray(member.permissions) ? member.permissions : []), ...DEFAULT_ROLE_PERMISSIONS.head_section]))
          : Array.isArray(member.permissions)
            ? member.permissions
            : [];

    return {
      ...member,
      name: typeof updates.name === "string" && updates.name.trim() ? updates.name.trim() : member.name,
      section: typeof updates.section === "string" ? updates.section.trim() : member.section,
      phone: typeof updates.phone === "string" ? updates.phone.trim() : member.phone,
      role: nextRole,
      permissions: nextPerms,
    };
  });
}

export function restoreDeletedArchiveRecord(
  masterState: Record<string, unknown>,
  archiveId: string
): { restored: boolean; nextState: Record<string, unknown>; title?: string; category?: string } {
  const archive = Array.isArray(masterState.deletedArchive)
    ? (masterState.deletedArchive as Array<Record<string, unknown>>)
    : [];
  const target = archive.find((item) => String(item.archiveId || "") === String(archiveId || ""));
  if (!target) {
    return { restored: false, nextState: masterState };
  }

  const nextState: Record<string, unknown> = {
    ...masterState,
    deletedArchive: archive.filter((item) => String(item.archiveId || "") !== String(archiveId || "")),
  };

  const category = String(target.category || "");
  const data = target.data && typeof target.data === "object" ? ({ ...(target.data as Record<string, unknown>) }) : null;

  if (data) {
    if (category === "staff") {
      const savedPwd = typeof data._savedPassword === "string" ? data._savedPassword : "";
      delete data._savedPassword;
      delete data._linkedShifts;
      const curStaff = Array.isArray(nextState.staff) ? [...(nextState.staff as Array<Record<string, unknown>>)] : [];
      const empId = String(data.emp_id || "").trim();
      if (empId && !curStaff.some((s) => String(s.emp_id || "").trim() === empId)) {
        curStaff.push(data);
        nextState.staff = curStaff;
      }
      if (savedPwd && empId) {
        const pwds =
          nextState.staffPasswords && typeof nextState.staffPasswords === "object"
            ? { ...(nextState.staffPasswords as Record<string, string>) }
            : {};
        pwds[empId] = savedPwd;
        nextState.staffPasswords = pwds;
      }
    } else if (category === "inventory") {
      const curInv = Array.isArray(nextState.inventory) ? [...(nextState.inventory as Array<Record<string, unknown>>)] : [];
      curInv.unshift(data);
      nextState.inventory = curInv;
    } else if (category === "device" || category === "devices") {
      const curDev = Array.isArray(nextState.devices) ? [...(nextState.devices as Array<Record<string, unknown>>)] : [];
      curDev.unshift(data);
      nextState.devices = curDev;
    } else if (category === "task" || category === "tasks") {
      const curTasks = Array.isArray(nextState.tasks) ? [...(nextState.tasks as Array<Record<string, unknown>>)] : [];
      curTasks.unshift(data);
      nextState.tasks = curTasks;
    }
  }

  return {
    restored: true,
    nextState,
    title: String(target.title || "سجل مستعاد"),
    category,
  };
}

export function inferAuditCategory(actionText: string): string {
  const t = String(actionText || "").toLowerCase();
  if (t.includes("drive") || t.includes("درايف") || t.includes("نسخة") || t.includes("snapshot") || t.includes("استعادة")) {
    return "backup";
  }
  if (t.includes("محلول") || t.includes("مخزون") || t.includes("صرف") || t.includes("كارت") || t.includes("شراء")) {
    return "inventory";
  }
  if (t.includes("ثلاجة") || t.includes("حرارة") || t.includes("جهاز") || t.includes("صيانة")) {
    return "clinical";
  }
  if (t.includes("موظف") || t.includes("صلاح") || t.includes("مرور") || t.includes("دخول") || t.includes("admin") || t.includes("إدارة")) {
    return "admin";
  }
  if (t.includes("kpi") || t.includes("capa") || t.includes("qc") || t.includes("تشغيلة") || t.includes("lot") || t.includes("اعتماد")) {
    return "quality";
  }
  return "general";
}

export function filterAuditLogs(
  logs: AuditEntryRecord[],
  query: string,
  category: string = "all"
): Array<{ user: string; action: string; time: string; category: string }> {
  const q = String(query || "").trim().toLowerCase();
  const cat = String(category || "all").trim().toLowerCase();

  return logs
    .map((entry) => {
      const user = String(entry.user ?? entry.user_info ?? "النظام").trim();
      const action = String(entry.action ?? entry.text ?? "").trim();
      const time = String(entry.time ?? entry.created_at ?? "").trim();
      return {
        user,
        action,
        time,
        category: inferAuditCategory(action),
      };
    })
    .filter((row) => {
      if (!row.action) return false;
      if (cat !== "all" && row.category !== cat) return false;
      if (!q) return true;
      return (
        row.user.toLowerCase().includes(q) ||
        row.action.toLowerCase().includes(q) ||
        row.time.toLowerCase().includes(q)
      );
    });
}

export function escapeCsvCell(value: unknown): string {
  const s = String(value == null ? "" : value).replace(/\r?\n/g, " ");
  if (/[",]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildAuditCsv(
  logs: Array<{ user: string; action: string; time: string; category?: string }>
): string {
  const header = ["الوقت", "المستخدم", "التصنيف", "العملية"].map(escapeCsvCell).join(",");
  const rows = logs.map((l) =>
    [l.time, l.user, l.category || inferAuditCategory(l.action), l.action]
      .map(escapeCsvCell)
      .join(",")
  );
  return `\uFEFF${[header, ...rows].join("\n")}`;
}

export function buildInventoryCsv(inventory: Array<Record<string, unknown>>): string {
  const header = [
    "الاسم",
    "الشركة",
    "القسم",
    "رقم التشغيلة LOT",
    "تاريخ الصلاحية",
    "الباركود",
    "رصيد المختبر (علب)",
    "رصيد المختبر (كارتردج)",
    "رصيد المستودع (علب)",
  ]
    .map(escapeCsvCell)
    .join(",");

  const rows = inventory.map((item) =>
    [
      item.name || "",
      item.company || "",
      item.category || "",
      item.lot || "",
      item.expiry || "",
      item.barcode || "",
      Number(item.lab_boxes || 0),
      Number(item.lab_carts || 0),
      Number(item.wh_boxes || 0),
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  return `\uFEFF${[header, ...rows].join("\n")}`;
}

export function computeSnapshotChecksum(payload: Record<string, unknown>): string {
  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 24);
}

export function sanitizeDriveFileName(rawName: string, fallbackExt = "json"): string {
  const cleaned = String(rawName || "")
    .replace(/[\\/:*?"<>|]+/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 120);
  if (!cleaned) {
    return `TechnoLabs_File_${new Date().toISOString().slice(0, 10)}.${fallbackExt}`;
  }
  return cleaned;
}

export function extractStateCounts(masterState: Record<string, unknown> | null): SnapshotSummary["counts"] {
  if (!masterState || typeof masterState !== "object") {
    return { staff: 0, inventory: 0, devices: 0, kpis: 0, auditLogs: 0 };
  }
  const len = (val: unknown) => (Array.isArray(val) ? val.length : 0);
  return {
    staff: len(masterState.staff),
    inventory: len(masterState.inventory),
    devices: len(masterState.devices),
    kpis: len(masterState.kpis) || len(masterState.qualityKpis) || len(masterState.labKpis),
    auditLogs: len(masterState.auditLogs) || len(masterState.audit),
  };
}
