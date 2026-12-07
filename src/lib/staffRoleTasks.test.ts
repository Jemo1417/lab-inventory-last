import test from "node:test";
import assert from "node:assert/strict";
import {
  applyStaffClassification,
  buildClassificationTaskPayload,
  canUserManageRoleClassification,
  canUserManageTasksForClassification,
  countOpenTasksForStaff,
  countStaffByClassification,
  cycleTaskStatus,
  filterStaffByClassification,
  filterTasksByClassification,
  getRecommendedTasksForRole,
  type RoleTaskRecord,
  type StaffRecordLike,
} from "./staffRoleTasks";
import type { StaffRoleKey } from "./governanceCatalog";

const SAMPLE_PERMS: Record<StaffRoleKey, string[]> = {
  admin: ["manage_inventory", "admin_reports", "annual_reports_mgmt"],
  director: ["manage_inventory", "approve_shifts", "policies_mgmt"],
  supervisor: ["manage_inventory", "smart_audit", "shifts_edit"],
  head_section: ["manage_inventory", "devices_maint", "critical_results", "smart_audit", "fridges_temp", "shifts_edit", "policies_mgmt"],
  staff: ["critical_results", "fridges_temp"],
};

const SAMPLE_STAFF: StaffRecordLike[] = [
  { id: 1, name: "Jamal Asiri", emp_id: "32726", section: "ADMINISTRATION", role: "admin", permissions: SAMPLE_PERMS.admin },
  { id: 2, name: "DR. AMR", emp_id: "30001", section: "ADMINISTRATION", role: "director", permissions: SAMPLE_PERMS.director },
  { id: 3, name: "FAISAL YAHYA", emp_id: "32731", section: "CORE LAB", role: "supervisor", permissions: SAMPLE_PERMS.supervisor },
  { id: 4, name: "ABDULLA ALSHARIF", emp_id: "30129", section: "CORE LAB", role: "staff", permissions: SAMPLE_PERMS.staff },
  { id: 13, name: "AMJAD YAHYA", emp_id: "32693", section: "BLOOD BANK", role: "head_section", permissions: SAMPLE_PERMS.head_section },
];

test("applyStaffClassification promotes staff member to Head Section and syncs default permissions", () => {
  const res = applyStaffClassification(SAMPLE_STAFF, 4, "head_section", SAMPLE_PERMS);
  assert.equal(res.updated, true);
  assert.equal(res.changedMember?.role, "head_section");
  assert.deepEqual(res.changedMember?.permissions, SAMPLE_PERMS.head_section);

  const counts = countStaffByClassification(res.staff);
  assert.equal(counts.head_section, 2);
  assert.equal(counts.staff, 0);
});

test("applyStaffClassification protects primary admin (32726) from accidental demotion", () => {
  const res = applyStaffClassification(SAMPLE_STAFF, 1, "head_section", SAMPLE_PERMS);
  assert.equal(res.updated, false);
  assert.equal(res.reason, "PROTECTED_ADMIN");
  assert.equal(res.staff[0].role, "admin");
});

test("filterStaffByClassification filters by Head Section classification and search query", () => {
  const heads = filterStaffByClassification(SAMPLE_STAFF, "head_section");
  assert.equal(heads.length, 1);
  assert.equal(heads[0].emp_id, "32693");

  const bySearch = filterStaffByClassification(SAMPLE_STAFF, "all", "head section");
  assert.equal(bySearch.length, 1);
  assert.equal(bySearch[0].name, "AMJAD YAHYA");
});

test("buildClassificationTaskPayload and filterTasksByClassification support role-targeted and individual tasks", () => {
  const headGroupTask = buildClassificationTaskPayload({
    id: 101,
    targetValue: "role:head_section",
    text: "اعتماد الكونترول اليومي ومراجعة انحرافات Westgard للقسم",
    priority: "urgent",
    fromUser: { name: "Jamal Asiri", emp_id: "32726", role: "admin" },
    staffList: SAMPLE_STAFF,
    time: "2026-11-20 09:00",
  });

  const staffDirectTask = buildClassificationTaskPayload({
    id: 102,
    targetValue: "ABDULLA ALSHARIF|30129",
    text: "تسجيل حرارة الثلاجات",
    priority: "normal",
    fromUser: { name: "AMJAD YAHYA", emp_id: "32693", role: "head_section" },
    staffList: SAMPLE_STAFF,
    time: "2026-11-20 09:10",
  });

  const doneHeadTask: RoleTaskRecord = {
    ...headGroupTask,
    id: 103,
    status: "done",
  };

  const allTasks = [headGroupTask, staffDirectTask, doneHeadTask];

  assert.equal(headGroupTask.targetRole, "head_section");
  assert.equal(headGroupTask.priority, "urgent");
  assert.equal(headGroupTask.status, "open");
  assert.equal(staffDirectTask.targetRole, "staff");
  assert.equal(staffDirectTask.targetEmpId, "30129");

  const headTasks = filterTasksByClassification(allTasks, SAMPLE_STAFF, "head_section");
  assert.equal(headTasks.length, 2);

  // Employee AMJAD (Head Section) sees the open Head Section group task (1 open, 1 done)
  assert.equal(countOpenTasksForStaff(allTasks, SAMPLE_STAFF[4], SAMPLE_STAFF), 1);
  // Employee ABDULLA (Staff) sees his direct open task (1 open)
  assert.equal(countOpenTasksForStaff(allTasks, SAMPLE_STAFF[3], SAMPLE_STAFF), 1);
});

test("role-based task templates, status cycling, and hierarchy permissions work deterministically", () => {
  const headTemplates = getRecommendedTasksForRole("head_section");
  assert.ok(headTemplates.length >= 3);
  assert.ok(headTemplates.some((t) => t.includes("Westgard")));

  assert.equal(cycleTaskStatus("open"), "in_progress");
  assert.equal(cycleTaskStatus("in_progress"), "done");
  assert.equal(cycleTaskStatus("done"), "open");

  assert.equal(canUserManageRoleClassification("admin"), true);
  assert.equal(canUserManageRoleClassification("director"), true);
  assert.equal(canUserManageRoleClassification("staff"), false);

  assert.equal(canUserManageTasksForClassification("admin", "head_section"), true);
  assert.equal(canUserManageTasksForClassification("head_section", "staff"), true);
  assert.equal(canUserManageTasksForClassification("head_section", "director"), false);
  assert.equal(canUserManageTasksForClassification("staff", "head_section"), false);
});
