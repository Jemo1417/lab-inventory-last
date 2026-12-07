import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bell,
  Camera,
  CheckCircle2,
  Eye,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  ShieldAlert,
  Sliders,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import {
  FEATURE_FLAGS_CATALOG,
  LAB_DEPARTMENTS,
  LAB_SCREENS_CATALOG,
  ROLE_DISPLAY_LABELS,
  TOP_WORKSPACES_CATALOG,
  previewEffectiveAccessClient,
  type AccessGovernanceConfig,
  type AccreditationReadinessReport,
  type ActiveSessionInfo,
  type EditableRoleKey,
  type FeatureFlagKey,
  type LabScreenKey,
  type ScreenAccessMode,
  type StaffRoleKey,
  type TopWorkspaceKey,
} from "../lib/governanceCatalog";

interface StaffSummary {
  emp_id: string;
  name: string;
  section?: string;
  role: StaffRoleKey;
}

interface AdminUserGovernancePanelProps {
  mode: "screens" | "ops";
  adminToken: string;
  staffList: StaffSummary[];
  onPolicySaved?: () => void;
  onStatusMessage: (text: string, tone?: "success" | "error" | "info") => void;
}

type ScopeMode = "global" | "role" | "user";

export const AdminUserGovernancePanel: React.FC<AdminUserGovernancePanelProps> = ({
  mode,
  adminToken,
  staffList,
  onPolicySaved,
  onStatusMessage,
}) => {
  const [governance, setGovernance] = useState<AccessGovernanceConfig | null>(null);
  const [sessions, setSessions] = useState<ActiveSessionInfo[]>([]);
  const [readiness, setReadiness] = useState<AccreditationReadinessReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  // Scope selectors for "screens" mode
  const [scopeMode, setScopeMode] = useState<ScopeMode>("global");
  const [selectedRole, setSelectedRole] = useState<EditableRoleKey>("staff");
  const [selectedEmpId, setSelectedEmpId] = useState<string>("");
  const [showPreview, setShowPreview] = useState(false);
  const [previewEmpId, setPreviewEmpId] = useState<string>("");
  const [previewRole, setPreviewRole] = useState<EditableRoleKey>("staff");

  // Broadcast composer state for "ops" mode
  const [broadcastMsg, setBroadcastMsg] = useState("");
  const [broadcastTone, setBroadcastTone] = useState<"info" | "warning" | "urgent">("info");
  const [broadcastRequireAck, setBroadcastRequireAck] = useState(true);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  // Live sessions revoke state
  const [revokingTarget, setRevokingTarget] = useState<string | null>(null);
  const [confirmKickAll, setConfirmKickAll] = useState(false);

  // Package 6: Gemini Executive Brief state
  const [briefBusy, setBriefBusy] = useState(false);
  const [executiveBrief, setExecutiveBrief] = useState("");
  const [briefModel, setBriefModel] = useState("");

  const nonAdminStaff = useMemo(
    () => staffList.filter((s) => String(s.emp_id).trim() !== "32726"),
    [staffList]
  );

  useEffect(() => {
    if (!selectedEmpId && nonAdminStaff.length > 0) {
      setSelectedEmpId(nonAdminStaff[0].emp_id);
    }
  }, [nonAdminStaff, selectedEmpId]);

  const adminHeaders = useCallback(
    (): Record<string, string> => ({
      "Content-Type": "application/json",
      ...(adminToken ? { "x-admin-token": adminToken } : {}),
    }),
    [adminToken]
  );

  const loadGovernanceData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/governance", {
        headers: adminToken ? { "x-admin-token": adminToken } : {},
        cache: "no-store",
      });
      if (!res.ok) throw new Error("failed");
      const data = await res.json();
      if (data.governance) {
        setGovernance(data.governance);
        setBroadcastMsg(data.governance.broadcast?.message || "");
        setBroadcastTone(data.governance.broadcast?.tone || "info");
        setBroadcastRequireAck(
          data.governance.broadcast ? Boolean(data.governance.broadcast.requireAck) : true
        );
      }
      if (Array.isArray(data.sessions)) setSessions(data.sessions);
      if (data.readiness) setReadiness(data.readiness);
      setDirty(false);
    } catch {
      onStatusMessage("تعذر تحميل إعدادات حوكمة المستخدمين من الخادم.", "error");
    } finally {
      setLoading(false);
    }
  }, [adminToken, onStatusMessage]);

  useEffect(() => {
    void loadGovernanceData();
  }, [loadGovernanceData]);

  // --- Mutators for Global / Role / User Scope ---
  const updateGovernance = (updater: (prev: AccessGovernanceConfig) => AccessGovernanceConfig) => {
    setGovernance((prev) => {
      if (!prev) return prev;
      return updater(prev);
    });
    setDirty(true);
  };

  const getWorkspaceValue = (wsKey: TopWorkspaceKey): { value: boolean; inherited: boolean } => {
    if (!governance) return { value: true, inherited: false };
    if (scopeMode === "global") {
      return { value: governance.globalPolicy.workspaces[wsKey], inherited: false };
    }
    if (scopeMode === "role") {
      const presetVal = governance.rolePresets[selectedRole]?.workspaces?.[wsKey];
      if (typeof presetVal === "boolean") return { value: presetVal, inherited: false };
      return { value: governance.globalPolicy.workspaces[wsKey], inherited: true };
    }
    const uOver = governance.userOverrides[selectedEmpId]?.workspaces?.[wsKey];
    if (typeof uOver === "boolean") return { value: uOver, inherited: false };
    const emp = nonAdminStaff.find((s) => s.emp_id === selectedEmpId);
    const empRole: EditableRoleKey =
      emp && emp.role !== "admin" ? emp.role : "staff";
    const rVal = governance.rolePresets[empRole]?.workspaces?.[wsKey];
    return {
      value: typeof rVal === "boolean" ? rVal : governance.globalPolicy.workspaces[wsKey],
      inherited: true,
    };
  };

  const setWorkspaceValue = (wsKey: TopWorkspaceKey, nextVal: boolean | "inherit") => {
    updateGovernance((prev) => {
      if (scopeMode === "global") {
        return {
          ...prev,
          globalPolicy: {
            ...prev.globalPolicy,
            workspaces: { ...prev.globalPolicy.workspaces, [wsKey]: Boolean(nextVal) },
          },
        };
      }
      if (scopeMode === "role") {
        const curPreset = prev.rolePresets[selectedRole] || {};
        const nextWs = { ...(curPreset.workspaces || {}) };
        if (nextVal === "inherit") delete nextWs[wsKey];
        else nextWs[wsKey] = nextVal;
        return {
          ...prev,
          rolePresets: {
            ...prev.rolePresets,
            [selectedRole]: { ...curPreset, workspaces: nextWs },
          },
        };
      }
      if (!selectedEmpId) return prev;
      const curUser = prev.userOverrides[selectedEmpId] || {};
      const nextWs = { ...(curUser.workspaces || {}) };
      if (nextVal === "inherit") delete nextWs[wsKey];
      else nextWs[wsKey] = nextVal;
      return {
        ...prev,
        userOverrides: {
          ...prev.userOverrides,
          [selectedEmpId]: { ...curUser, workspaces: nextWs },
        },
      };
    });
  };

  const getScreenValue = (scKey: LabScreenKey): { value: ScreenAccessMode; inherited: boolean } => {
    if (!governance) return { value: "full", inherited: false };
    if (scopeMode === "global") {
      return { value: governance.globalPolicy.screens[scKey], inherited: false };
    }
    if (scopeMode === "role") {
      const rVal = governance.rolePresets[selectedRole]?.screens?.[scKey];
      if (rVal) return { value: rVal, inherited: false };
      return { value: governance.globalPolicy.screens[scKey], inherited: true };
    }
    const uVal = governance.userOverrides[selectedEmpId]?.screens?.[scKey];
    if (uVal) return { value: uVal, inherited: false };
    const emp = nonAdminStaff.find((s) => s.emp_id === selectedEmpId);
    const empRole: EditableRoleKey = emp && emp.role !== "admin" ? emp.role : "staff";
    const rVal = governance.rolePresets[empRole]?.screens?.[scKey];
    return {
      value: rVal || governance.globalPolicy.screens[scKey],
      inherited: true,
    };
  };

  const setScreenValue = (scKey: LabScreenKey, nextMode: ScreenAccessMode | "inherit") => {
    updateGovernance((prev) => {
      if (scopeMode === "global") {
        return {
          ...prev,
          globalPolicy: {
            ...prev.globalPolicy,
            screens: {
              ...prev.globalPolicy.screens,
              [scKey]: nextMode === "inherit" ? "full" : nextMode,
            },
          },
        };
      }
      if (scopeMode === "role") {
        const curPreset = prev.rolePresets[selectedRole] || {};
        const nextScreens = { ...(curPreset.screens || {}) };
        if (nextMode === "inherit") delete nextScreens[scKey];
        else nextScreens[scKey] = nextMode;
        return {
          ...prev,
          rolePresets: {
            ...prev.rolePresets,
            [selectedRole]: { ...curPreset, screens: nextScreens },
          },
        };
      }
      if (!selectedEmpId) return prev;
      const curUser = prev.userOverrides[selectedEmpId] || {};
      const nextScreens = { ...(curUser.screens || {}) };
      if (nextMode === "inherit") delete nextScreens[scKey];
      else nextScreens[scKey] = nextMode;
      return {
        ...prev,
        userOverrides: {
          ...prev.userOverrides,
          [selectedEmpId]: { ...curUser, screens: nextScreens },
        },
      };
    });
  };

  const getFeatureValue = (ftKey: FeatureFlagKey): { value: boolean; inherited: boolean } => {
    if (!governance) return { value: true, inherited: false };
    if (scopeMode === "global") {
      return { value: governance.globalPolicy.features[ftKey], inherited: false };
    }
    if (scopeMode === "role") {
      const rVal = governance.rolePresets[selectedRole]?.features?.[ftKey];
      if (typeof rVal === "boolean") return { value: rVal, inherited: false };
      return { value: governance.globalPolicy.features[ftKey], inherited: true };
    }
    const uVal = governance.userOverrides[selectedEmpId]?.features?.[ftKey];
    if (typeof uVal === "boolean") return { value: uVal, inherited: false };
    const emp = nonAdminStaff.find((s) => s.emp_id === selectedEmpId);
    const empRole: EditableRoleKey = emp && emp.role !== "admin" ? emp.role : "staff";
    const rVal = governance.rolePresets[empRole]?.features?.[ftKey];
    return {
      value: typeof rVal === "boolean" ? rVal : governance.globalPolicy.features[ftKey],
      inherited: true,
    };
  };

  const setFeatureValue = (ftKey: FeatureFlagKey, nextVal: boolean | "inherit") => {
    updateGovernance((prev) => {
      if (scopeMode === "global") {
        return {
          ...prev,
          globalPolicy: {
            ...prev.globalPolicy,
            features: { ...prev.globalPolicy.features, [ftKey]: Boolean(nextVal) },
          },
        };
      }
      if (scopeMode === "role") {
        const curPreset = prev.rolePresets[selectedRole] || {};
        const nextFt = { ...(curPreset.features || {}) };
        if (nextVal === "inherit") delete nextFt[ftKey];
        else nextFt[ftKey] = nextVal;
        return {
          ...prev,
          rolePresets: {
            ...prev.rolePresets,
            [selectedRole]: { ...curPreset, features: nextFt },
          },
        };
      }
      if (!selectedEmpId) return prev;
      const curUser = prev.userOverrides[selectedEmpId] || {};
      const nextFt = { ...(curUser.features || {}) };
      if (nextVal === "inherit") delete nextFt[ftKey];
      else nextFt[ftKey] = nextVal;
      return {
        ...prev,
        userOverrides: {
          ...prev.userOverrides,
          [selectedEmpId]: { ...curUser, features: nextFt },
        },
      };
    });
  };

  const handleSaveGovernance = async () => {
    if (!governance) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/governance", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({ governance }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setGovernance(data.governance);
        setDirty(false);
        onStatusMessage(
          `تم حفظ وبث صلاحيات الشاشات والخواص لحظياً إلى ${data.delivered ?? 0} جهاز متصل.`,
          "success"
        );
        onPolicySaved?.();
      } else {
        onStatusMessage(data.error || "تعذر حفظ سياسة الحوكمة.", "error");
      }
    } catch {
      onStatusMessage("فشل الاتصال بالخادم أثناء حفظ السياسة.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/governance/reset", {
        method: "POST",
        headers: adminHeaders(),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setGovernance(data.governance);
        setDirty(false);
        onStatusMessage("تمت استعادة الإعدادات الافتراضية الآمنة وبثها لكل الأجهزة.", "info");
        onPolicySaved?.();
      }
    } catch {
      onStatusMessage("تعذر استعادة الإعدادات الافتراضية.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSendBroadcast = async (clear = false) => {
    setSendingBroadcast(true);
    try {
      const res = await fetch("/api/admin/broadcast", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({
          message: clear ? "" : broadcastMsg,
          tone: broadcastTone,
          requireAck: broadcastRequireAck,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setGovernance((prev) => (prev ? { ...prev, broadcast: data.broadcast || null } : prev));
        if (clear) setBroadcastMsg("");
        onStatusMessage(
          clear
            ? "تم إزالة شريط البث الإداري من جميع الشاشات."
            : `تم إرسال البث الإداري فوراً إلى ${data.delivered ?? 0} جهاز متصل.`,
          "success"
        );
        onPolicySaved?.();
      } else {
        onStatusMessage(data.error || "تعذر إرسال البث.", "error");
      }
    } catch {
      onStatusMessage("فشل إرسال البث الإداري.", "error");
    } finally {
      setSendingBroadcast(false);
    }
  };

  const handleRevokeSession = async (targetEmpId: string) => {
    setRevokingTarget(targetEmpId);
    try {
      const res = await fetch("/api/admin/sessions/revoke", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({ emp_id: targetEmpId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (Array.isArray(data.sessions)) setSessions(data.sessions);
        setConfirmKickAll(false);
        onStatusMessage(
          targetEmpId === "ALL_NON_ADMIN"
            ? "تم إنهاء جميع جلسات المستخدمين النشطة عن بُعد (حساب الأدمن محمي)."
            : `تم إنهاء جلسة الموظف (${targetEmpId}) عن بُعد فوراً.`,
          "success"
        );
      } else {
        onStatusMessage(data.error || "تعذر إنهاء الجلسة.", "error");
      }
    } catch {
      onStatusMessage("فشل إرسال أمر إنهاء الجلسة.", "error");
    } finally {
      setRevokingTarget(null);
    }
  };

  const handleGenerateBrief = async () => {
    setBriefBusy(true);
    try {
      const res = await fetch("/api/admin/ai-executive-brief", {
        method: "POST",
        headers: adminHeaders(),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setExecutiveBrief(data.brief || "");
        setBriefModel(data.model || "gemini-4-hydrogen");
        if (data.readiness) setReadiness(data.readiness);
        onStatusMessage("تم توليد الموجز التنفيذي الذكي من بيانات المختبر الحية.", "success");
      } else {
        onStatusMessage(data.error || "تعذر توليد الموجز التنفيذي.", "error");
      }
    } catch {
      onStatusMessage("تعذر الاتصال بمحرك الذكاء الاصطناعي حالياً.", "error");
    } finally {
      setBriefBusy(false);
    }
  };

  const previewResult = useMemo(() => {
    if (!governance || !showPreview) return null;
    if (previewEmpId) {
      const emp = nonAdminStaff.find((s) => s.emp_id === previewEmpId);
      const r: EditableRoleKey = emp && emp.role !== "admin" ? emp.role : "staff";
      return previewEffectiveAccessClient(governance, {
        emp_id: previewEmpId,
        role: r,
        section: emp?.section,
      });
    }
    return previewEffectiveAccessClient(governance, { role: previewRole });
  }, [governance, showPreview, previewEmpId, previewRole, nonAdminStaff]);

  const selectedEmployeeObj = useMemo(
    () => nonAdminStaff.find((s) => s.emp_id === selectedEmpId) || null,
    [nonAdminStaff, selectedEmpId]
  );

  if (loading || !governance) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
        جاري تحميل منظومة التحكم في شاشات وخواص المستخدمين...
      </div>
    );
  }

  // =========================================================================
  // MODE 1: FULL SCREEN, WORKSPACE, FEATURE FLAGS & HEAD SECTION GOVERNANCE
  // =========================================================================
  if (mode === "screens") {
    const selectedUserOverride = selectedEmpId ? governance.userOverrides[selectedEmpId] || {} : {};
    const groups: Array<{ id: "supply" | "clinical" | "quality" | "team"; title: string }> = [
      { id: "supply", title: "1. المخزون والإمداد" },
      { id: "clinical", title: "2. العمليات السريرية" },
      { id: "quality", title: "3. الجودة والاعتماد" },
      { id: "team", title: "4. الذكاء والفريق والتنبيهات" },
    ];

    return (
      <div className="space-y-5">
        {/* Top Governance Toolbar */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-sky-600" aria-hidden="true" />
                <h2 className="text-base font-bold text-slate-900">
                  التحكم المطلق في شاشات وخواص المستخدمين (بث فوري لكل الأجهزة)
                </h2>
              </div>
              <p className="text-xs text-slate-600">
                أولوية التطبيق: الأدمن (32726) معفى ومحصّن دائماً · استثناء الموظف الفردي ← قالب الدور ← السياسة العامة.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  showPreview
                    ? "bg-indigo-600 border-indigo-600 text-white"
                    : "bg-white border-slate-300 text-slate-800 hover:bg-slate-50"
                }`}
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showPreview ? "إغلاق المعاينة الحية" : "معاينة كـ مستخدم / دور"}</span>
              </button>
              <button
                type="button"
                onClick={handleResetDefaults}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>الافتراضي الآمن</span>
              </button>
              <button
                type="button"
                onClick={handleSaveGovernance}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {saving ? "جاري الحفظ والبث..." : dirty ? "حفظ وبث التعديلات الآن *" : "حفظ وبث لكل الأجهزة"}
                </span>
              </button>
            </div>
          </div>

          {/* 3-Layer Scope Selector */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              {(
                [
                  { id: "global", label: "السياسة العامة للنظام" },
                  { id: "role", label: "حسب التصنيف / الدور" },
                  { id: "user", label: "تخصيص موظف فردي" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScopeMode(item.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer whitespace-nowrap transition ${
                    scopeMode === item.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {scopeMode === "role" && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600">الدور المستهدف:</span>
                <select
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value as EditableRoleKey)}
                  aria-label="اختيار الدور المستهدف"
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900"
                >
                  {(Object.keys(ROLE_DISPLAY_LABELS) as EditableRoleKey[]).map((rk) => (
                    <option key={rk} value={rk}>
                      {ROLE_DISPLAY_LABELS[rk]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {scopeMode === "user" && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold text-slate-600">الموظف المستهدف:</span>
                <select
                  value={selectedEmpId}
                  onChange={(e) => setSelectedEmpId(e.target.value)}
                  aria-label="اختيار الموظف للتخصيص الفردي"
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900"
                >
                  {nonAdminStaff.map((s) => (
                    <option key={s.emp_id} value={s.emp_id}>
                      {s.name} (#{s.emp_id}) · {s.role}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Individual User Controls + Head Section Department Scoping (Package 3) */}
          {scopeMode === "user" && selectedEmployeeObj && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <span className="font-bold text-slate-900">{selectedEmployeeObj.name}</span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="font-mono text-slate-600 tabular-nums">#{selectedEmployeeObj.emp_id}</span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="font-semibold text-indigo-700">{selectedEmployeeObj.role}</span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="text-slate-600">{selectedEmployeeObj.section || "CORE LAB"}</span>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-2 font-semibold text-red-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedUserOverride.suspended)}
                      onChange={(e) =>
                        updateGovernance((prev) => ({
                          ...prev,
                          userOverrides: {
                            ...prev.userOverrides,
                            [selectedEmpId]: {
                              ...(prev.userOverrides[selectedEmpId] || {}),
                              suspended: e.target.checked,
                            },
                          },
                        }))
                      }
                      className="w-4 h-4 rounded border-slate-300 text-red-600"
                    />
                    <span>تجميد الحساب مؤقتاً</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold text-amber-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedUserOverride.forcePasswordChange)}
                      onChange={(e) =>
                        updateGovernance((prev) => ({
                          ...prev,
                          userOverrides: {
                            ...prev.userOverrides,
                            [selectedEmpId]: {
                              ...(prev.userOverrides[selectedEmpId] || {}),
                              forcePasswordChange: e.target.checked,
                            },
                          },
                        }))
                      }
                      className="w-4 h-4 rounded border-slate-300 text-amber-600"
                    />
                    <span>إلزام تغيير كلمة المرور</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold text-indigo-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedUserOverride.restrictToManagedSections)}
                      onChange={(e) =>
                        updateGovernance((prev) => ({
                          ...prev,
                          userOverrides: {
                            ...prev.userOverrides,
                            [selectedEmpId]: {
                              ...(prev.userOverrides[selectedEmpId] || {}),
                              restrictToManagedSections: e.target.checked,
                            },
                          },
                        }))
                      }
                      className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                    />
                    <span>تقييد التعديل ضمن الأقسام المحددة (Head Section Scope)</span>
                  </label>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
                <p className="text-[11px] font-bold text-slate-700">
                  الأقسام المخوّل بإدارتها (لرؤساء الأقسام والمشرفين):
                </p>
                <div className="flex flex-wrap gap-2">
                  {LAB_DEPARTMENTS.map((dept) => {
                    const active = (selectedUserOverride.managedSections || []).includes(dept);
                    return (
                      <button
                        key={dept}
                        type="button"
                        onClick={() =>
                          updateGovernance((prev) => {
                            const cur = prev.userOverrides[selectedEmpId] || {};
                            const list = new Set(cur.managedSections || []);
                            if (list.has(dept)) list.delete(dept);
                            else list.add(dept);
                            return {
                              ...prev,
                              userOverrides: {
                                ...prev.userOverrides,
                                [selectedEmpId]: { ...cur, managedSections: Array.from(list) },
                              },
                            };
                          })
                        }
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition ${
                          active
                            ? "bg-indigo-600 border-indigo-600 text-white"
                            : "bg-white border-slate-200 text-slate-700 hover:border-indigo-300"
                        }`}
                      >
                        {dept}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Live Preview As User / Role Simulator */}
        {showPreview && previewResult && (
          <div className="bg-white border border-indigo-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-indigo-600" aria-hidden="true" />
                <h3 className="text-sm font-bold text-slate-900">
                  محاكي المعاينة الحية لما يراه المستخدم فعلياً
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={previewEmpId ? `emp:${previewEmpId}` : `role:${previewRole}`}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.startsWith("emp:")) {
                      setPreviewEmpId(val.slice(4));
                    } else {
                      setPreviewEmpId("");
                      setPreviewRole(val.slice(5) as EditableRoleKey);
                    }
                  }}
                  aria-label="اختيار حساب للمعاينة"
                  className="px-3 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50/50 text-xs font-bold text-slate-900"
                >
                  <optgroup label="معاينة حسب الدور">
                    {(Object.keys(ROLE_DISPLAY_LABELS) as EditableRoleKey[]).map((rk) => (
                      <option key={rk} value={`role:${rk}`}>
                        دور: {ROLE_DISPLAY_LABELS[rk]}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="معاينة موظف محدد">
                    {nonAdminStaff.map((s) => (
                      <option key={s.emp_id} value={`emp:${s.emp_id}`}>
                        {s.name} (#{s.emp_id}) · {s.role}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            </div>

            {previewResult.suspended && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-bold text-red-800">
                هذا الحساب مجمّد حالياً ولن يتمكن من الدخول أو التعديل.
              </div>
            )}
            {previewResult.maintenanceBlocked && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-bold text-amber-900">
                وضع الصيانة مفعّل: سيظهر للمستخدم شاشة الصيانة الرسمية بدلاً من التطبيق.
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="space-y-1.5">
                <p className="font-bold text-slate-800">الشريط العلوي (4 مساحات)</p>
                {TOP_WORKSPACES_CATALOG.map((ws) => (
                  <div key={ws.key} className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-700">{ws.label}</span>
                    <span className={previewResult.workspaces[ws.key] ? "text-emerald-700 font-bold" : "text-red-700 font-bold"}>
                      {previewResult.workspaces[ws.key] ? "ظاهر" : "مخفي"} ·{" "}
                      <span className="text-[10px] font-normal text-slate-500">{previewResult.reasons.workspaces[ws.key]}</span>
                    </span>
                  </div>
                ))}
              </div>
              <div className="space-y-1.5">
                <p className="font-bold text-slate-800">ملخص الشاشات الداخلية (15)</p>
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                  {LAB_SCREENS_CATALOG.map((sc) => {
                    const m = previewResult.screens[sc.key];
                    return (
                      <div key={sc.key} className="py-1 flex items-center justify-between gap-2">
                        <span className="text-slate-700 truncate">{sc.label}</span>
                        <span
                          className={`whitespace-nowrap font-bold ${
                            m === "full" ? "text-emerald-700" : m === "readonly" ? "text-amber-700" : "text-red-700"
                          }`}
                        >
                          {m === "full" ? "مفعّل" : m === "readonly" ? "قراءة" : "مخفي"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-1.5">
                <p className="font-bold text-slate-800">ملخص الخواص التفاعلية (17)</p>
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                  {FEATURE_FLAGS_CATALOG.map((ft) => (
                    <div key={ft.key} className="py-1 flex items-center justify-between gap-2">
                      <span className="text-slate-700 truncate">{ft.label}</span>
                      <span className={previewResult.features[ft.key] ? "text-emerald-700 font-bold" : "text-red-700 font-bold"}>
                        {previewResult.features[ft.key] ? "مفعّل" : "معطّل"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Section A: Top 4 Workspaces */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">1. التحكم في مساحات العمل العليا (الشريط العلوي)</h3>
              <p className="text-xs text-slate-500">إظهار أو إخفاء التبويبات الرئيسية الأربع في أعلى التطبيق للمستخدمين.</p>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">4 مساحات رئيسية</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {TOP_WORKSPACES_CATALOG.map((ws) => {
              const { value, inherited } = getWorkspaceValue(ws.key);
              return (
                <div
                  key={ws.key}
                  className="rounded-lg border border-slate-200 p-3.5 flex flex-col justify-between gap-3 bg-slate-50/40"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900">{ws.label}</span>
                      {scopeMode !== "global" && !inherited && (
                        <button
                          type="button"
                          onClick={() => setWorkspaceValue(ws.key, "inherit")}
                          className="text-[10px] text-sky-700 hover:underline cursor-pointer"
                        >
                          وراثة
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">{ws.description}</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <span className="text-[11px] text-slate-500">
                      {inherited ? "موروث" : "مخصّص"} ·{" "}
                      <strong className={value ? "text-emerald-700" : "text-red-700"}>
                        {value ? "ظاهر" : "مخفي"}
                      </strong>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={value}
                      aria-label={`تبديل مساحة ${ws.label}`}
                      onClick={() => setWorkspaceValue(ws.key, !value)}
                      className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer transition ${
                        value
                          ? "bg-emerald-600 text-white hover:bg-emerald-700"
                          : "bg-slate-200 text-slate-700 hover:bg-slate-300"
                      }`}
                    >
                      {value ? "مفعّل" : "مخفي"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Section B: 15 Inner TechnoLabs Screens (3-state segmented control) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                2. التحكم الدقيق في شاشات التطبيق الداخلية (15 شاشة · 3 حالات)
              </h3>
              <p className="text-xs text-slate-500">
                حدّد لكل شاشة وضعها بدقة: <strong>مفعّل كامل</strong> (تصفح وتعديل) أو <strong>قراءة فقط</strong> أو <strong>مخفي تماماً</strong>.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => LAB_SCREENS_CATALOG.forEach((s) => setScreenValue(s.key, "full"))}
                className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
              >
                فتح الكل
              </button>
              <button
                type="button"
                onClick={() => LAB_SCREENS_CATALOG.forEach((s) => setScreenValue(s.key, "readonly"))}
                className="px-2.5 py-1 rounded-md border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold cursor-pointer"
              >
                الكل قراءة فقط
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {groups.map((grp) => {
              const items = LAB_SCREENS_CATALOG.filter((s) => s.group === grp.id);
              return (
                <div key={grp.id} className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                    {grp.title}
                  </div>
                  <div className="divide-y divide-slate-100">
                    {items.map((sc) => {
                      const { value, inherited } = getScreenValue(sc.key);
                      return (
                        <div
                          key={sc.key}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">{sc.label}</p>
                            {scopeMode !== "global" && (
                              <div className="flex items-center gap-2 text-[10px] text-slate-500">
                                <span>{inherited ? "موروث من المستوى الأعلى" : "مخصّص هنا"}</span>
                                {!inherited && (
                                  <button
                                    type="button"
                                    onClick={() => setScreenValue(sc.key, "inherit")}
                                    className="text-sky-700 hover:underline cursor-pointer"
                                  >
                                    إعادة للوراثة
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 shrink-0">
                            {(
                              [
                                { m: "full", label: "مفعّل", activeCls: "bg-emerald-600 text-white" },
                                { m: "readonly", label: "قراءة", activeCls: "bg-amber-500 text-white" },
                                { m: "hidden", label: "مخفي", activeCls: "bg-red-600 text-white" },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.m}
                                type="button"
                                onClick={() => setScreenValue(sc.key, opt.m)}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer whitespace-nowrap transition ${
                                  value === opt.m ? opt.activeCls : "text-slate-600 hover:text-slate-900"
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Section C: 17 Interactive Feature Flags (Including Shift Handover Camera!) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                3. مفاتيح الخواص والأزرار التفاعلية (17 خاصية · تشمل التصوير في تسليم الشفتات)
              </h3>
              <p className="text-xs text-slate-500">
                تحكم فوري في السماح أو منع الأدوات الحساسة مثل الكاميرا، التصوير في تسليم الشفت، الحذف، التصدير، التوقيع، ومساعد Gemini.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {FEATURE_FLAGS_CATALOG.map((ft) => {
              const { value, inherited } = getFeatureValue(ft.key);
              const isPhotoFeature = ft.key === "handover_photo";
              return (
                <div
                  key={ft.key}
                  className={`rounded-lg border p-3.5 flex items-start justify-between gap-3 ${
                    isPhotoFeature ? "border-sky-200 bg-sky-50/30" : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-1.5">
                      {isPhotoFeature && <Camera className="w-3.5 h-3.5 text-sky-600 shrink-0" aria-hidden="true" />}
                      <p className="text-xs font-bold text-slate-900">{ft.label}</p>
                    </div>
                    <p className="text-[11px] text-slate-500">{ft.description}</p>
                    {scopeMode !== "global" && !inherited && (
                      <button
                        type="button"
                        onClick={() => setFeatureValue(ft.key, "inherit")}
                        className="text-[10px] text-sky-700 hover:underline cursor-pointer"
                      >
                        إعادة للوراثة
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={value}
                    aria-label={ft.label}
                    onClick={() => setFeatureValue(ft.key, !value)}
                    className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition ${
                      value
                        ? "bg-emerald-600 text-white hover:bg-emerald-700"
                        : "bg-slate-200 text-slate-700 hover:bg-slate-300"
                    }`}
                  >
                    {value ? "مسموح" : "معطّل"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MODE 2: LIVE SESSIONS RADAR, EMERGENCY LOCKS, BROADCAST & AI BRIEF
  // =========================================================================
  return (
    <div className="theme-adaptive-workspace space-y-5">
      {/* Row 1: Emergency Governance Locks + Live Broadcast Banner with Read Ack */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Emergency Locks */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-600" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900">أقفال الطوارئ والحوكمة الشاملة</h3>
            </div>
            <button
              type="button"
              onClick={handleSaveGovernance}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{saving ? "جاري الحفظ..." : "حفظ وبث الأقفال"}</span>
            </button>
          </div>

          <div className="space-y-3">
            {/* Global Read-Only Lock */}
            <div className="rounded-lg border border-slate-200 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900">وضع القراءة فقط الشامل (Global Read-Only)</p>
                  <p className="text-[11px] text-slate-500">
                    يمنع الإضافة والتعديل والحذف لجميع المستخدمين أثناء الجرد أو التفتيش مع بقاء الأدمن حراً.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={governance.globalPolicy.globalReadOnly.enabled}
                  onClick={() =>
                    updateGovernance((prev) => ({
                      ...prev,
                      globalPolicy: {
                        ...prev.globalPolicy,
                        globalReadOnly: {
                          ...prev.globalPolicy.globalReadOnly,
                          enabled: !prev.globalPolicy.globalReadOnly.enabled,
                        },
                      },
                    }))
                  }
                  className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer shrink-0 ${
                    governance.globalPolicy.globalReadOnly.enabled
                      ? "bg-amber-600 text-white"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {governance.globalPolicy.globalReadOnly.enabled ? "مفعّل (مقفل)" : "معطّل"}
                </button>
              </div>
              <input
                type="text"
                value={governance.globalPolicy.globalReadOnly.reason}
                onChange={(e) =>
                  updateGovernance((prev) => ({
                    ...prev,
                    globalPolicy: {
                      ...prev.globalPolicy,
                      globalReadOnly: { ...prev.globalPolicy.globalReadOnly, reason: e.target.value },
                    },
                  }))
                }
                aria-label="سبب وضع القراءة فقط"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-800"
              />
            </div>

            {/* Maintenance Mode */}
            <div className="rounded-lg border border-slate-200 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900">وضع الصيانة المجدولة (Maintenance Mode)</p>
                  <p className="text-[11px] text-slate-500">
                    يحجب شاشات التطبيق برسالة صيانة رسمية لكل المستخدمين عدا الأدمن (32726).
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={governance.globalPolicy.maintenanceMode.enabled}
                  onClick={() =>
                    updateGovernance((prev) => ({
                      ...prev,
                      globalPolicy: {
                        ...prev.globalPolicy,
                        maintenanceMode: {
                          ...prev.globalPolicy.maintenanceMode,
                          enabled: !prev.globalPolicy.maintenanceMode.enabled,
                        },
                      },
                    }))
                  }
                  className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer shrink-0 ${
                    governance.globalPolicy.maintenanceMode.enabled
                      ? "bg-red-600 text-white"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {governance.globalPolicy.maintenanceMode.enabled ? "صيانة نشطة" : "معطّل"}
                </button>
              </div>
              <input
                type="text"
                value={governance.globalPolicy.maintenanceMode.message}
                onChange={(e) =>
                  updateGovernance((prev) => ({
                    ...prev,
                    globalPolicy: {
                      ...prev.globalPolicy,
                      maintenanceMode: { ...prev.globalPolicy.maintenanceMode, message: e.target.value },
                    },
                  }))
                }
                aria-label="رسالة وضع الصيانة"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-800"
              />
            </div>

            {/* Session Idle Timeout */}
            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 text-xs">
              <div>
                <p className="font-bold text-slate-900">مهلة الخمول التلقائية للجلسة (دقيقة)</p>
                <p className="text-[11px] text-slate-500">تأمين الجلسات غير النشطة لحماية البيانات الطبية.</p>
              </div>
              <input
                type="number"
                min={5}
                max={480}
                value={governance.globalPolicy.idleTimeoutMinutes}
                onChange={(e) =>
                  updateGovernance((prev) => ({
                    ...prev,
                    globalPolicy: {
                      ...prev.globalPolicy,
                      idleTimeoutMinutes: Math.max(5, Math.min(480, Number(e.target.value) || 60)),
                    },
                  }))
                }
                aria-label="مهلة الخمول بالدقائق"
                className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 text-center font-mono font-bold tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Live Admin Broadcast Banner with Read Acknowledgement Tracking */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-sky-600" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900">البث الإداري الفوري وتأكيد القراءة</h3>
            </div>
            {governance.broadcast && (
              <span className="text-xs font-mono text-emerald-700 font-bold tabular-nums">
                قرأه: {governance.broadcast.acknowledgedBy.length} موظف
              </span>
            )}
          </div>

          <textarea
            rows={3}
            value={broadcastMsg}
            onChange={(e) => setBroadcastMsg(e.target.value)}
            placeholder="اكتب إعلاناً أو توجيهاً عاجلاً يظهر فوراً في أعلى شاشة جميع الموظفين..."
            aria-label="نص البث الإداري"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-xs text-slate-900"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 flex-wrap">
              <select
                value={broadcastTone}
                onChange={(e) => setBroadcastTone(e.target.value as "info" | "warning" | "urgent")}
                aria-label="مستوى أهمية البث"
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
              >
                <option value="info">معلوماتي (أزرق)</option>
                <option value="warning">تحذيري (كهرماني)</option>
                <option value="urgent">عاجل / طارئ (أحمر)</option>
              </select>
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={broadcastRequireAck}
                  onChange={(e) => setBroadcastRequireAck(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-sky-600"
                />
                <span>يتطلب تأكيد القراءة من الموظف</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              {governance.broadcast && (
                <button
                  type="button"
                  onClick={() => void handleSendBroadcast(true)}
                  disabled={sendingBroadcast}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  إزالة البث
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSendBroadcast(false)}
                disabled={sendingBroadcast || !broadcastMsg.trim()}
                className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {sendingBroadcast ? "جاري البث..." : "بث فوري للجميع"}
              </button>
            </div>
          </div>

          {governance.broadcast && governance.broadcast.acknowledgedBy.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-1.5">
              <p className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                <span>الموظفون الذين أكدوا قراءة البث الحالي:</span>
              </p>
              <div className="max-h-28 overflow-y-auto divide-y divide-slate-100 text-[11px]">
                {governance.broadcast.acknowledgedBy.map((ack) => (
                  <div key={ack.emp_id} className="py-1 flex items-center justify-between">
                    <span className="font-semibold text-slate-800">
                      {ack.name} <span className="font-mono text-slate-500">(#{ack.emp_id})</span>
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums">{ack.at}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Live Active Sessions Radar (Package 2) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">رادار الجلسات الحية المتصلة الآن</h3>
              <p className="text-[11px] text-slate-500">
                متابعة الأجهزة والموظفين النشطين مع إمكانية إنهاء أي جلسة عن بُعد خلال ثانية واحدة.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadGovernanceData()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تحديث ({sessions.length})</span>
            </button>
            {!confirmKickAll ? (
              <button
                type="button"
                onClick={() => setConfirmKickAll(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-bold text-red-700 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>إنهاء جميع الجلسات (عدا الأدمن)</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleRevokeSession("ALL_NON_ADMIN")}
                  disabled={revokingTarget === "ALL_NON_ADMIN"}
                  className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                >
                  تأكيد الطرد الجماعي
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmKickAll(false)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs border-collapse">
            <thead className="bg-slate-200/90 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100">
              <tr>
                <th className="py-3 px-4 font-extrabold">المستخدم</th>
                <th className="py-3 px-4 font-extrabold">الدور والقسم</th>
                <th className="py-3 px-4 font-extrabold">الشاشة المفتوحة</th>
                <th className="py-3 px-4 font-extrabold">الجهاز</th>
                <th className="py-3 px-4 font-extrabold">آخر نشاط</th>
                <th className="py-3 px-4 font-extrabold text-left">إجراء أمني</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80">
              {sessions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-600 dark:text-slate-400">
                    لا توجد جلسات مسجلة حالياً سوى جلستك الحالية.
                  </td>
                </tr>
              ) : (
                sessions.map((sess) => (
                  <tr key={sess.sessionId} className="bg-white dark:bg-slate-900 even:bg-slate-50/90 dark:even:bg-slate-800/45 hover:bg-sky-50/80 dark:hover:bg-sky-950/45 transition-colors">
                    <td className="py-2.5 px-4 font-bold text-slate-900">
                      {sess.name}{" "}
                      <span className="font-mono text-[11px] font-normal text-slate-500">#{sess.emp_id}</span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {sess.role} · {sess.section}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-sky-700">{sess.activeScreen}</td>
                    <td className="py-2.5 px-4 text-slate-600">{sess.deviceLabel}</td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 tabular-nums">
                      {new Date(sess.lastSeenAt).toLocaleTimeString("en-GB")}
                    </td>
                    <td className="py-2.5 px-4 text-left">
                      {sess.isPrimaryAdmin ? (
                        <span className="text-[11px] font-bold text-emerald-700">جلسة الأدمن المحمية</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleRevokeSession(sess.emp_id)}
                          disabled={revokingTarget === sess.emp_id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <LogOut className="w-3 h-3" aria-hidden="true" />
                          <span>إنهاء الجلسة</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Row 3: Live Accreditation Readiness Scoreboard (Package 5) + Gemini Executive Brief (Package 6) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900">مؤشر جاهزية الاعتماد الحي (CAP / CBAHI / ISO 15189)</h3>
            </div>
            {readiness && (
              <span className="text-lg font-extrabold font-mono tabular-nums text-sky-700">
                {readiness.overallPercent}%
              </span>
            )}
          </div>

          {readiness && (
            <div className="space-y-3">
              {readiness.pillars.map((p) => (
                <div key={p.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {p.label} <span className="text-slate-400 font-normal">· {p.standard}</span>
                    </span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        p.status === "compliant"
                          ? "text-emerald-700"
                          : p.status === "attention"
                            ? "text-amber-700"
                            : "text-red-700"
                      }`}
                    >
                      {p.score}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        p.status === "compliant"
                          ? "bg-emerald-600"
                          : p.status === "attention"
                            ? "bg-amber-500"
                            : "bg-red-600"
                      }`}
                      style={{ width: `${p.score}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">{p.detail}</p>
                </div>
              ))}

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                  <span>توثيق تسليم الشفتات بالصور</span>
                </span>
                <span className="font-mono font-bold tabular-nums text-slate-900">
                  {readiness.handoversWithPhotos} / {readiness.totalHandovers} تسليم موثق بصور
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Gemini Admin Executive Copilot */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600" aria-hidden="true" />
                <h3 className="text-sm font-bold text-slate-900">المستشار التنفيذي الذكي للأدمن (Gemini Copilot)</h3>
              </div>
              <button
                type="button"
                onClick={handleGenerateBrief}
                disabled={briefBusy}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{briefBusy ? "جاري التحليل..." : "توليد موجز اليوم الحي"}</span>
              </button>
            </div>
            <p className="text-xs text-slate-600">
              يحلل أرقام المختبر الحية (المخزون، CAPA، الثلاجات، الأجهزة، وتسليمات الشفت الموثقة بالصور) ويعطيك 4 قرارات فورية للأدمن.
            </p>

            {executiveBrief ? (
              <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-4 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
                {executiveBrief}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                انقر «توليد موجز اليوم الحي» للحصول على تحليل تنفيذي فوري من بيانات المختبر الفعلية.
              </div>
            )}
          </div>

          {briefModel && (
            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تحليل مستند للأرقام الحية</span>
              </span>
              <span className="font-mono">{briefModel}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
