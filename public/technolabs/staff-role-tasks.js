/* TechnoLabs Pro — Staff Job Classifications (Head Section) & Role-Based Tasks Module */
(function (globalScope) {
  "use strict";

  const STAFF_CLASSIFICATION_ORDER = ["head_section", "supervisor", "director", "admin", "staff"];

  const STAFF_CLASSIFICATIONS = {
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
        "تدقيق جاهزية الأجهزة السريرية وسجلات الصيانة الوقائية الأسبوعية"
      ]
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
        "التحقق من اكتمال تسجيل درجات حرارة جميع الثلاجات والفريزرات"
      ]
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
        "التوقيع على سياسات المختبر المحدثة وخطط الإجراء التصحيحي CAPA"
      ]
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
        "فحص سجل التدقيق (Audit Trail) وحالة المزامنة السحابية"
      ]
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
        "توثيق تسليم الشفت وصور جاهزية الأجهزة قبل نهاية المناوبة"
      ]
    }
  };

  function normalizeStaffRole(role) {
    const raw = String(role || "").trim().toLowerCase();
    if (STAFF_CLASSIFICATIONS[raw]) return raw;
    return "staff";
  }

  function getClassificationMeta(role) {
    return STAFF_CLASSIFICATIONS[normalizeStaffRole(role)];
  }

  function getRecommendedTasksForRole(role) {
    return getClassificationMeta(role).recommendedTasks.slice();
  }

  function countStaffByClassification(staffList) {
    const counts = { all: 0, admin: 0, director: 0, supervisor: 0, head_section: 0, staff: 0 };
    (Array.isArray(staffList) ? staffList : []).forEach(function (member) {
      const role = normalizeStaffRole(member.role);
      counts.all += 1;
      counts[role] += 1;
    });
    return counts;
  }

  function filterStaffByClassification(staffList, roleFilter, searchQuery) {
    const rf = roleFilter || "all";
    const q = String(searchQuery || "").trim().toLowerCase();
    return (Array.isArray(staffList) ? staffList : []).filter(function (member) {
      const role = normalizeStaffRole(member.role);
      if (rf !== "all" && role !== rf) return false;
      if (!q) return true;
      const meta = getClassificationMeta(role);
      const haystack = [
        member.name || "",
        member.emp_id || "",
        member.section || "",
        meta.labelAr,
        meta.englishTag
      ].join(" ").toLowerCase();
      return haystack.includes(q);
    });
  }

  function parseTaskTargetValue(rawValue, staffList) {
    const val = String(rawValue || "").trim();
    if (val.startsWith("role:")) {
      const roleKey = normalizeStaffRole(val.slice("role:".length));
      const meta = getClassificationMeta(roleKey);
      return {
        target: "تصنيف: " + meta.labelAr,
        targetRole: roleKey,
        targetEmpId: ""
      };
    }
    if (val.includes("|")) {
      const parts = val.split("|");
      const namePart = String(parts[0] || "").trim();
      const empId = String(parts[1] || "").trim();
      const matched = (Array.isArray(staffList) ? staffList : []).find(function (s) {
        return String(s.emp_id || "").trim() === empId;
      });
      const roleKey = matched ? normalizeStaffRole(matched.role) : "staff";
      const meta = getClassificationMeta(roleKey);
      return {
        target: (namePart || (matched && matched.name) || "") + " (" + empId + ") — [" + meta.englishTag + "]",
        targetRole: roleKey,
        targetEmpId: empId
      };
    }
    return {
      target: val || "جميع الموظفين (Broadcast)",
      targetRole: "all",
      targetEmpId: ""
    };
  }

  function buildClassificationTaskPayload(input) {
    const parsed = parseTaskTargetValue(input.targetValue, input.staffList);
    const priority = input.priority === "urgent" || input.priority === "high" ? input.priority : "normal";
    return {
      id: input.id || Date.now(),
      target: parsed.target,
      targetRole: parsed.targetRole,
      targetEmpId: parsed.targetEmpId || "",
      text: String(input.text || "").trim(),
      from: input.fromUser.name + " (" + input.fromUser.emp_id + ")",
      fromRole: normalizeStaffRole(input.fromUser.role),
      reply: "",
      time: input.time || new Date().toLocaleString("en-GB"),
      priority: priority,
      status: "open"
    };
  }

  function resolveTaskRole(task, staffList) {
    if (task && task.targetRole) {
      return task.targetRole === "all" ? "all" : normalizeStaffRole(task.targetRole);
    }
    const targetStr = String((task && task.target) || "");
    if (targetStr.includes("Broadcast") || targetStr.includes("جميع الموظفين")) return "all";
    if (targetStr.toLowerCase().includes("head section") || targetStr.includes("رئيس قسم")) return "head_section";
    if (targetStr.toLowerCase().includes("supervisor") || targetStr.includes("مشرف")) return "supervisor";
    if (targetStr.toLowerCase().includes("director") || targetStr.includes("مدير المختبر")) return "director";
    if (task && task.targetEmpId) {
      const matched = (Array.isArray(staffList) ? staffList : []).find(function (s) {
        return String(s.emp_id || "").trim() === String(task.targetEmpId).trim();
      });
      if (matched) return normalizeStaffRole(matched.role);
    }
    if (targetStr.includes("|")) {
      const empId = String(targetStr.split("|")[1] || "").trim();
      const matched = (Array.isArray(staffList) ? staffList : []).find(function (s) {
        return String(s.emp_id || "").trim() === empId;
      });
      if (matched) return normalizeStaffRole(matched.role);
    }
    return "staff";
  }

  function filterTasksByClassification(tasks, staffList, roleFilter, empIdFilter) {
    const rf = roleFilter || "all";
    const empFilter = String(empIdFilter || "").trim();
    return (Array.isArray(tasks) ? tasks : []).filter(function (task) {
      const taskRole = resolveTaskRole(task, staffList);
      if (empFilter) {
        const targetStr = String(task.target || "");
        const directMatch =
          String(task.targetEmpId || "").trim() === empFilter ||
          targetStr.includes("(" + empFilter + ")") ||
          targetStr.endsWith("|" + empFilter);
        if (directMatch) return true;
        const member = (Array.isArray(staffList) ? staffList : []).find(function (s) {
          return String(s.emp_id || "").trim() === empFilter;
        });
        const memberRole = member ? normalizeStaffRole(member.role) : null;
        return Boolean(memberRole && !task.targetEmpId && taskRole === memberRole);
      }
      if (rf === "all") return true;
      return taskRole === rf;
    });
  }

  function countOpenTasksForStaff(tasks, staffMember, staffList) {
    const matching = filterTasksByClassification(tasks, staffList, "all", String(staffMember.emp_id || ""));
    return matching.filter(function (t) {
      return (t.status || "open") !== "done";
    }).length;
  }

  function cycleTaskStatus(current) {
    if (current === "in_progress") return "done";
    if (current === "done") return "open";
    return "in_progress";
  }

  function getStatusMeta(status) {
    if (status === "done") {
      return { labelAr: "مكتملة ✓", cls: "bg-emerald-100 text-emerald-800 border-emerald-300" };
    }
    if (status === "in_progress") {
      return { labelAr: "قيد التنفيذ", cls: "bg-amber-100 text-amber-900 border-amber-300" };
    }
    return { labelAr: "مفتوحة", cls: "bg-sky-50 text-sky-800 border-sky-200" };
  }

  function getPriorityMeta(priority) {
    if (priority === "urgent") {
      return { labelAr: "عاجل 🔴", cls: "bg-rose-100 text-rose-800 border-rose-300" };
    }
    if (priority === "high") {
      return { labelAr: "أولوية عالية", cls: "bg-amber-100 text-amber-900 border-amber-300" };
    }
    return { labelAr: "عادي", cls: "bg-slate-100 text-slate-600 border-slate-200" };
  }

  function canUserManageRoleClassification(activeUserRole) {
    const role = normalizeStaffRole(activeUserRole);
    return role === "admin" || role === "director";
  }

  function canUserManageTasksForClassification(activeUserRole, targetRole) {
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

  globalScope.TechnoLabStaffRoleTasks = {
    STAFF_CLASSIFICATION_ORDER: STAFF_CLASSIFICATION_ORDER,
    STAFF_CLASSIFICATIONS: STAFF_CLASSIFICATIONS,
    normalizeStaffRole: normalizeStaffRole,
    getClassificationMeta: getClassificationMeta,
    getRecommendedTasksForRole: getRecommendedTasksForRole,
    countStaffByClassification: countStaffByClassification,
    filterStaffByClassification: filterStaffByClassification,
    parseTaskTargetValue: parseTaskTargetValue,
    buildClassificationTaskPayload: buildClassificationTaskPayload,
    resolveTaskRole: resolveTaskRole,
    filterTasksByClassification: filterTasksByClassification,
    countOpenTasksForStaff: countOpenTasksForStaff,
    cycleTaskStatus: cycleTaskStatus,
    getStatusMeta: getStatusMeta,
    getPriorityMeta: getPriorityMeta,
    canUserManageRoleClassification: canUserManageRoleClassification,
    canUserManageTasksForClassification: canUserManageTasksForClassification
  };
})(typeof window !== "undefined" ? window : globalThis);
