import type { StaffRoleKey } from "./governanceCatalog";

export type TaskPriority = "normal" | "high" | "urgent";
export type TaskStatus = "open" | "in_progress" | "done";

export interface StaffClassificationMeta {
  key: StaffRoleKey;
  labelAr: string;
  shortLabelAr: string;
  englishTag: string;
  badgeClass: string;
  chipActiveClass: string;
  descriptionAr: string;
  recommendedTasks: string[];
}

export interface StaffRecordLike {
  id: number | string;
  name: string;
  emp_id: string;
  phone?: string;
  email?: string;
  section: string;
  role: string;
  permissions?: string[];
  [key: string]: unknown;
}

export interface RoleTaskRecord {
  id: number;
  target: string;
  targetRole?: StaffRoleKey | "all";
  targetEmpId?: string;
  text: string;
  from: string;
  fromRole?: StaffRoleKey;
  reply: string;
  time: string;
  priority?: TaskPriority;
  status?: TaskStatus;
}

export const STAFF_CLASSIFICATION_ORDER: StaffRoleKey[] = [
  "head_section",
  "supervisor",
  "director",
  "admin",
  "staff",
];

export const STAFF_CLASSIFICATIONS: Record<StaffRoleKey, StaffClassificationMeta> = {
  head_section: {
    key: "head_section",
    labelAr: "رئيس قسم (Head Section)",
    shortLabelAr: "رئيس قسم",
    englishTag: "Head Section",
    badgeClass: "bg-indigo-100 text-indigo-900 border border-indigo-300",
    chipActiveClass: "bg-indigo-600 text-white border-indigo-600",
    descriptionAr: "إدارة القسم الفني، اعتماد الكونترول اليومي، متابعة الكواشف (FEFO)، وجدولة الشفتات.",
    recommendedTasks: [
      "اعتماد قراءات الكونترول اليومي ومراجعة انحرافات Westgard للقسم",
      "مراجعة رصيد ومواعيد صلاحية محاليل وكواشف القسم وفق أولوية FEFO",
      "اعتماد جدول تغطية الشفتات وتوثيق تقييم الكفاءة السنوي لفريق القسم",
      "تدقيق جاهزية الأجهزة السريرية وسجلات الصيانة الوقائية الأسبوعية",
    ],
  },
  supervisor: {
    key: "supervisor",
    labelAr: "مشرف المختبر (Supervisor)",
    shortLabelAr: "مشرف",
    englishTag: "Supervisor",
    badgeClass: "bg-sky-100 text-sky-900 border border-sky-300",
    chipActiveClass: "bg-sky-600 text-white border-sky-600",
    descriptionAr: "الإشراف التشغيلي اليومي على الشفتات، الجرد الذكي، ومراجعة النتائج الحرجة.",
    recommendedTasks: [
      "مراجعة سجل تسليم الشفتات والتأكد من إغلاق التنبيهات الحرجة",
      "متابعة الجرد الذكي واعتماد تحويلات المخزون من المستودع للمختبر",
      "التحقق من اكتمال تسجيل درجات حرارة جميع الثلاجات والفريزرات",
    ],
  },
  director: {
    key: "director",
    labelAr: "مدير المختبر (Director)",
    shortLabelAr: "مدير المختبر",
    englishTag: "Director",
    badgeClass: "bg-amber-100 text-amber-900 border border-amber-300",
    chipActiveClass: "bg-amber-600 text-white border-amber-600",
    descriptionAr: "الاعتماد التنفيذي للسياسات، الميزانية، طلبيات الشراء، ومعايير CBAHI / CAP.",
    recommendedTasks: [
      "اعتماد طلبية الشراء العاجلة (PO) للكواشف ذات المخزون الحرج",
      "مراجعة واعتماد تقرير الامتثال ومؤشرات الجودة الشهرية (KPIs)",
      "التوقيع على سياسات المختبر المحدثة وخطط الإجراء التصحيحي CAPA",
    ],
  },
  admin: {
    key: "admin",
    labelAr: "أدمن النظام (Admin)",
    shortLabelAr: "أدمن",
    englishTag: "Admin",
    badgeClass: "bg-emerald-100 text-emerald-900 border border-emerald-300",
    chipActiveClass: "bg-emerald-600 text-white border-emerald-600",
    descriptionAr: "إدارة الحوكمة، الصلاحيات، النسخ الاحتياطي، والتقارير الشاملة للنظام.",
    recommendedTasks: [
      "مراجعة مصفوفة الصلاحيات وتحديث تصنيفات رؤساء الأقسام (Head Section)",
      "أرشفة التقرير الشامل بصيغة PDF إلى Google Drive المختبر",
      "فحص سجل التدقيق (Audit Trail) وحالة المزامنة السحابية",
    ],
  },
  staff: {
    key: "staff",
    labelAr: "فني / أخصائي مختبر (Staff)",
    shortLabelAr: "كادر فني",
    englishTag: "Staff",
    badgeClass: "bg-slate-100 text-slate-700 border border-slate-300",
    chipActiveClass: "bg-slate-700 text-white border-slate-700",
    descriptionAr: "التشغيل المخبري اليومي، تشغيل الكونترول، تسجيل الحرارة، وتبليغ النتائج الحرجة.",
    recommendedTasks: [
      "تشغيل الكونترول اليومي وتوثيق النتائج على أجهزة القسم قبل بداية الشفت",
      "تسجيل قراءة حرارة الثلاجات والفريزرات في موعد الشفت المحدد",
      "توثيق تسليم الشفت وصور جاهزية الأجهزة قبل نهاية المناوبة",
    ],
  },
};

export function normalizeStaffRole(role: unknown): StaffRoleKey {
  const raw = String(role || "").trim().toLowerCase();
  if (raw === "admin" || raw === "director" || raw === "supervisor" || raw === "head_section" || raw === "staff") {
    return raw;
  }
  return "staff";
}

export function getClassificationMeta(role: unknown): StaffClassificationMeta {
  return STAFF_CLASSIFICATIONS[normalizeStaffRole(role)];
}

export function getRecommendedTasksForRole(role: unknown): string[] {
  return [...getClassificationMeta(role).recommendedTasks];
}

export function countStaffByClassification(staffList: StaffRecordLike[]): Record<StaffRoleKey | "all", number> {
  const counts: Record<StaffRoleKey | "all", number> = {
    all: 0,
    admin: 0,
    director: 0,
    supervisor: 0,
    head_section: 0,
    staff: 0,
  };
  for (const member of Array.isArray(staffList) ? staffList : []) {
    const role = normalizeStaffRole(member.role);
    counts.all += 1;
    counts[role] += 1;
  }
  return counts;
}

export function filterStaffByClassification<T extends StaffRecordLike>(
  staffList: T[],
  roleFilter: StaffRoleKey | "all" = "all",
  searchQuery = ""
): T[] {
  const q = String(searchQuery || "").trim().toLowerCase();
  return (Array.isArray(staffList) ? staffList : []).filter((member) => {
    const role = normalizeStaffRole(member.role);
    if (roleFilter !== "all" && role !== roleFilter) return false;
    if (!q) return true;
    const haystack = `${member.name || ""} ${member.emp_id || ""} ${member.section || ""} ${getClassificationMeta(role).labelAr} ${getClassificationMeta(role).englishTag}`.toLowerCase();
    return haystack.includes(q);
  });
}

export function applyStaffClassification<T extends StaffRecordLike>(
  staffList: T[],
  staffId: number | string,
  newRole: StaffRoleKey,
  defaultRolePerms: Record<StaffRoleKey, string[]>,
  protectedAdminEmpId = "32726"
): { updated: boolean; staff: T[]; changedMember?: T; reason?: string } {
  const normalizedRole = normalizeStaffRole(newRole);
  let changedMember: T | undefined;
  let blockedReason: string | undefined;

  const next = (Array.isArray(staffList) ? staffList : []).map((member) => {
    if (String(member.id) !== String(staffId)) return member;
    if (String(member.emp_id || "").trim() === protectedAdminEmpId && normalizedRole !== "admin") {
      blockedReason = "PROTECTED_ADMIN";
      return member;
    }
    const updatedMember: T = {
      ...member,
      role: normalizedRole,
      permissions: Array.isArray(defaultRolePerms[normalizedRole])
        ? [...defaultRolePerms[normalizedRole]]
        : member.permissions || [],
    };
    changedMember = updatedMember;
    return updatedMember;
  });

  if (blockedReason) {
    return { updated: false, staff: next, reason: blockedReason };
  }
  if (!changedMember) {
    return { updated: false, staff: next, reason: "NOT_FOUND" };
  }
  return { updated: true, staff: next, changedMember };
}

export function parseTaskTargetValue(
  rawValue: string,
  staffList: StaffRecordLike[]
): {
  target: string;
  targetRole: StaffRoleKey | "all";
  targetEmpId: string;
} {
  const val = String(rawValue || "").trim();
  if (val.startsWith("role:")) {
    const roleKey = normalizeStaffRole(val.slice("role:".length));
    const meta = getClassificationMeta(roleKey);
    return {
      target: `تصنيف: ${meta.labelAr}`,
      targetRole: roleKey,
      targetEmpId: "",
    };
  }
  if (val.includes("|")) {
    const [namePart, empIdPart] = val.split("|");
    const empId = String(empIdPart || "").trim();
    const matched = (Array.isArray(staffList) ? staffList : []).find(
      (s) => String(s.emp_id || "").trim() === empId
    );
    const roleKey = matched ? normalizeStaffRole(matched.role) : "staff";
    const meta = getClassificationMeta(roleKey);
    return {
      target: `${String(namePart || matched?.name || "").trim()} (${empId}) — [${meta.englishTag}]`,
      targetRole: roleKey,
      targetEmpId: empId,
    };
  }
  return {
    target: val || "جميع الموظفين (Broadcast)",
    targetRole: "all",
    targetEmpId: "",
  };
}

export function buildClassificationTaskPayload(input: {
  targetValue: string;
  text: string;
  priority?: TaskPriority;
  fromUser: { name: string; emp_id: string; role?: string };
  staffList: StaffRecordLike[];
  id?: number;
  time?: string;
}): RoleTaskRecord {
  const parsed = parseTaskTargetValue(input.targetValue, input.staffList);
  const priority: TaskPriority =
    input.priority === "urgent" || input.priority === "high" ? input.priority : "normal";
  return {
    id: input.id ?? Date.now(),
    target: parsed.target,
    targetRole: parsed.targetRole,
    targetEmpId: parsed.targetEmpId || undefined,
    text: String(input.text || "").trim(),
    from: `${input.fromUser.name} (${input.fromUser.emp_id})`,
    fromRole: normalizeStaffRole(input.fromUser.role),
    reply: "",
    time: input.time ?? new Date().toLocaleString("en-GB"),
    priority,
    status: "open",
  };
}

export function resolveTaskRole(task: RoleTaskRecord, staffList: StaffRecordLike[]): StaffRoleKey | "all" {
  if (task.targetRole) {
    return task.targetRole === "all" ? "all" : normalizeStaffRole(task.targetRole);
  }
  const targetStr = String(task.target || "");
  if (targetStr.includes("Broadcast") || targetStr.includes("جميع الموظفين")) return "all";
  if (targetStr.toLowerCase().includes("head section") || targetStr.includes("رئيس قسم")) return "head_section";
  if (targetStr.toLowerCase().includes("supervisor") || targetStr.includes("مشرف")) return "supervisor";
  if (targetStr.toLowerCase().includes("director") || targetStr.includes("مدير المختبر")) return "director";
  if (task.targetEmpId) {
    const matched = (Array.isArray(staffList) ? staffList : []).find(
      (s) => String(s.emp_id || "").trim() === String(task.targetEmpId).trim()
    );
    if (matched) return normalizeStaffRole(matched.role);
  }
  // Legacy format "NAME|EMP_ID"
  if (targetStr.includes("|")) {
    const empId = targetStr.split("|")[1]?.trim();
    const matched = (Array.isArray(staffList) ? staffList : []).find(
      (s) => String(s.emp_id || "").trim() === empId
    );
    if (matched) return normalizeStaffRole(matched.role);
  }
  return "staff";
}

export function filterTasksByClassification(
  tasks: RoleTaskRecord[],
  staffList: StaffRecordLike[],
  roleFilter: StaffRoleKey | "all" = "all",
  empIdFilter = ""
): RoleTaskRecord[] {
  const empFilter = String(empIdFilter || "").trim();
  return (Array.isArray(tasks) ? tasks : []).filter((task) => {
    const taskRole = resolveTaskRole(task, staffList);
    if (empFilter) {
      const targetStr = String(task.target || "");
      const directMatch =
        String(task.targetEmpId || "").trim() === empFilter ||
        targetStr.includes(`(${empFilter})`) ||
        targetStr.endsWith(`|${empFilter}`);
      if (directMatch) return true;
      // Also surface group tasks targeting this employee's classification
      const member = (Array.isArray(staffList) ? staffList : []).find(
        (s) => String(s.emp_id || "").trim() === empFilter
      );
      const memberRole = member ? normalizeStaffRole(member.role) : null;
      return Boolean(memberRole && !task.targetEmpId && taskRole === memberRole);
    }
    if (roleFilter === "all") return true;
    return taskRole === roleFilter;
  });
}

export function countOpenTasksForStaff(
  tasks: RoleTaskRecord[],
  staffMember: StaffRecordLike,
  staffList: StaffRecordLike[]
): number {
  const matching = filterTasksByClassification(tasks, staffList, "all", String(staffMember.emp_id || ""));
  return matching.filter((t) => (t.status || "open") !== "done").length;
}

export function cycleTaskStatus(current?: TaskStatus): TaskStatus {
  if (current === "in_progress") return "done";
  if (current === "done") return "open";
  return "in_progress";
}

export function canUserManageRoleClassification(activeUserRole: unknown): boolean {
  const role = normalizeStaffRole(activeUserRole);
  return role === "admin" || role === "director";
}

export function canUserManageTasksForClassification(
  activeUserRole: unknown,
  targetRole: StaffRoleKey | "all"
): boolean {
  const actor = normalizeStaffRole(activeUserRole);
  if (actor === "admin" || actor === "director") return true;
  if (actor === "supervisor") {
    return targetRole === "head_section" || targetRole === "staff" || targetRole === "all";
  }
  if (actor === "head_section") {
    return targetRole === "head_section" || targetRole === "staff";
  }
  return false;
}
