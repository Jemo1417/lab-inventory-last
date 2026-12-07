import React, { useEffect, useState } from "react";
import {
  BellRing,
  KeyRound,
  Layers,
  Lock,
  Megaphone,
  Phone,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
} from "lucide-react";

export interface AdminControlsState {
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

export interface DeletedArchiveEntry {
  archiveId: string;
  category: string;
  categoryLabel?: string;
  title: string;
  deletedBy?: string;
  deletedAt?: string;
}

interface AdminSuperControlsProps {
  adminToken: string;
  controls: AdminControlsState;
  deletedArchive: DeletedArchiveEntry[];
  onControlsSaved: (next: AdminControlsState) => void;
  onArchiveUpdated: (next: DeletedArchiveEntry[]) => void;
  onJumpToLabTab?: (tabId: string) => void;
  onStatusMessage: (msg: string, tone?: "success" | "error" | "info") => void;
}

const LAB_MODULES = [
  { id: "inventory", label: "المخزون والكواشف" },
  { id: "devices", label: "الأجهزة وصيانة السبت" },
  { id: "fridges", label: "الثلاجات والسلامة" },
  { id: "critical", label: "النتائج الحرجة" },
  { id: "bloodBank", label: "بنك الدم" },
  { id: "smartAudit", label: "الجرد الذكي" },
  { id: "refRanges", label: "القيم المرجعية" },
  { id: "suppliers", label: "الموردون والطلبيات" },
  { id: "schedules", label: "جداول الشفتات" },
  { id: "policies", label: "السياسات و CBAHI" },
  { id: "lotVerification", label: "التحقق من التشغيلات" },
  { id: "qualityKpi", label: "مؤشرات الجودة و CAPA" },
  { id: "adminReports", label: "التقارير الشاملة للأدمن" },
  { id: "whatsappAlerts", label: "إشعارات الواتساب" },
] as const;

export const AdminSuperControls: React.FC<AdminSuperControlsProps> = ({
  adminToken,
  controls,
  deletedArchive,
  onControlsSaved,
  onArchiveUpdated,
  onJumpToLabTab,
  onStatusMessage,
}) => {
  const [form, setForm] = useState<AdminControlsState>(controls);
  const [savingControls, setSavingControls] = useState(false);

  // WhatsApp direct dispatch state
  const [waTarget, setWaTarget] = useState<"both" | "admin" | "lab">("both");
  const [waText, setWaText] = useState("");
  const [sendingWa, setSendingWa] = useState(false);
  const [lastWaLinks, setLastWaLinks] = useState<Array<{ label: string; phone: string; url?: string }>>([]);

  // Admin password change state
  const [newAdminPwd, setNewAdminPwd] = useState("");
  const [confirmAdminPwd, setConfirmAdminPwd] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);

  // Archive restore state
  const [restoringId, setRestoringId] = useState<string | null>(null);

  useEffect(() => {
    setForm(controls);
  }, [controls]);

  const handleSaveControls = async (ev?: React.FormEvent, override?: Partial<AdminControlsState>) => {
    ev?.preventDefault();
    const payload = { ...form, ...(override || {}) };
    setSavingControls(true);
    try {
      const res = await fetch("/api/admin/controls", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": adminToken,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "تعذر حفظ إعدادات النظام.");
      }
      setForm(data.controls);
      onControlsSaved(data.controls);
      onStatusMessage("تم حفظ إعدادات التحكم الشامل وأرقام التواصل ومزامنتها لجميع الأجهزة.", "success");
    } catch (err) {
      onStatusMessage(err instanceof Error ? err.message : "خطأ في الحفظ", "error");
    } finally {
      setSavingControls(false);
    }
  };

  const handleDispatchWhatsApp = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setSendingWa(true);
    setLastWaLinks([]);
    try {
      const res = await fetch("/api/admin/whatsapp/dispatch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": adminToken,
        },
        body: JSON.stringify({
          target: waTarget,
          title: "تنبيه إداري مباشر — TechnoLabs Pro",
          message:
            waText.trim() ||
            `تنبيه إداري من أ. جمال عسيري (Admin - 32726) — المختبر الطبي`,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "تعذر إرسال التنبيه.");
      }
      const links = Array.isArray(data.results)
        ? data.results.map((r: { label: string; phone: string; log?: { waMeUrl?: string } }) => ({
            label: r.label,
            phone: r.phone,
            url: r.log?.waMeUrl,
          }))
        : [];
      setLastWaLinks(links);
      setWaText("");
      onStatusMessage(`تم توثيق وإرسال التنبيه إلى ${links.map((l: { phone: string }) => l.phone).join(" و ")}.`, "success");
    } catch (err) {
      onStatusMessage(err instanceof Error ? err.message : "خطأ أثناء الإرسال", "error");
    } finally {
      setSendingWa(false);
    }
  };

  const handleChangeAdminPassword = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (newAdminPwd.trim().length < 4) {
      onStatusMessage("يجب أن تتكون كلمة المرور من 4 خانات على الأقل.", "error");
      return;
    }
    if (newAdminPwd.trim() !== confirmAdminPwd.trim()) {
      onStatusMessage("كلمة المرور وتأكيدها غير متطابقتين.", "error");
      return;
    }
    setSavingPwd(true);
    try {
      const res = await fetch("/api/admin/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": adminToken,
        },
        body: JSON.stringify({ emp_id: "32726", newPassword: newAdminPwd.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "فشل تحديث كلمة المرور.");
      }
      setNewAdminPwd("");
      setConfirmAdminPwd("");
      onStatusMessage("تم تحديث كلمة مرور حساب الأدمن (32726) وحفظها سحابياً بنجاح.", "success");
    } catch (err) {
      onStatusMessage(err instanceof Error ? err.message : "خطأ", "error");
    } finally {
      setSavingPwd(false);
    }
  };

  const handleRestoreArchive = async (archiveId: string) => {
    setRestoringId(archiveId);
    try {
      const res = await fetch("/api/admin/archive/restore", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": adminToken,
        },
        body: JSON.stringify({ archiveId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "تعذر استرجاع السجل.");
      }
      onArchiveUpdated(Array.isArray(data.deletedArchive) ? data.deletedArchive : []);
      onStatusMessage(`تم استرجاع "${data.restoredTitle || "السجل"}" إلى النظام بنجاح.`, "success");
    } catch (err) {
      onStatusMessage(err instanceof Error ? err.message : "خطأ في الاسترجاع", "error");
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div className="theme-adaptive-workspace space-y-6" dir="rtl">
      {/* Row 1: Contacts & Global System Locks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Contacts & WhatsApp Routing */}
        <form
          onSubmit={(e) => void handleSaveControls(e)}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900">أرقام التواصل الرسمية وتوجيه تنبيهات واتساب</h2>
            </div>
            <span className="text-[11px] font-mono text-slate-500">حصرية للأدمن</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="text-xs font-semibold text-slate-700">رقم جوال الأدمن (جمال عسيري)</span>
              <input
                type="tel"
                dir="ltr"
                value={form.adminPhone}
                onChange={(e) => setForm((p) => ({ ...p, adminPhone: e.target.value }))}
                aria-label="رقم جوال الأدمن"
                className="w-full px-3 py-2 text-xs font-mono font-bold rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500 text-left tabular-nums"
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-xs font-semibold text-slate-700">رقم جوال المختبر الرسمي</span>
              <input
                type="tel"
                dir="ltr"
                value={form.labPhone}
                onChange={(e) => setForm((p) => ({ ...p, labPhone: e.target.value }))}
                aria-label="رقم جوال المختبر"
                className="w-full px-3 py-2 text-xs font-mono font-bold rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500 text-left tabular-nums"
              />
            </label>
          </div>

          <label className="space-y-1 block">
            <span className="text-xs font-semibold text-slate-700">مسار توجيه الإشعارات التلقائية</span>
            <select
              value={form.waRoutingMode}
              onChange={(e) =>
                setForm((p) => ({ ...p, waRoutingMode: e.target.value as AdminControlsState["waRoutingMode"] }))
              }
              aria-label="مسار توجيه تنبيهات واتساب"
              className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500"
            >
              <option value="both">إرسال مزدوج: جوال الأدمن ({form.adminPhone}) + جوال المختبر ({form.labPhone})</option>
              <option value="admin">جوال الأدمن فقط ({form.adminPhone})</option>
              <option value="lab">جوال المختبر فقط ({form.labPhone})</option>
            </select>
          </label>

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
              <span>أقفال النظام وسياسات الحماية الشاملة</span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {(
                [
                  ["maintenanceReadOnly", "وضع القراءة فقط للمستخدمين (الأدمن مستثنى)"],
                  ["lockStaffInventoryEdit", "قفل تعديل المخزون على غير الأدمن"],
                  ["lockStaffShiftEdit", "قفل تعديل الشفتات على غير الأدمن"],
                  ["enforceStrictCriticalReadBack", "إلزام توثيق Read-Back للنتائج الحرجة"],
                  ["autoWhatsappOnCritical", "تنبيه واتساب آلي للنتائج الحرجة"],
                  ["autoWhatsappOnColdChain", "تنبيه واتساب آلي لانحراف الثلاجات"],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-start gap-2 p-2 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(form[key])}
                    onChange={(e) => setForm((p) => ({ ...p, [key]: e.target.checked }))}
                    className="mt-0.5 w-3.5 h-3.5 rounded border-slate-300 text-sky-600"
                  />
                  <span className="text-slate-700 leading-snug">{label}</span>
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={savingControls}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4 text-sky-400" aria-hidden="true" />
            <span>{savingControls ? "جاري الحفظ والمزامنة..." : "حفظ الإعدادات وتطبيقها فوراً"}</span>
          </button>
        </form>

        {/* Global Broadcast Banner + Instant Dual WhatsApp + Admin Password */}
        <div className="space-y-5">
          {/* Global Announcement Broadcast */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-sky-600 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900">بث تعميم فوري لجميع شاشات المختبر</h2>
            </div>
            <p className="text-xs text-slate-500">
              يظهر التعميم في أعلى النظام فورياً عبر قناة المزامنة اللحظية (SSE) لجميع الموظفين.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={form.globalAnnouncement}
                onChange={(e) => setForm((p) => ({ ...p, globalAnnouncement: e.target.value }))}
                placeholder="اكتب تعميماً فورياً للورديات (مثال: اجتماع جودة الساعة 1 ظهراً)"
                aria-label="نص التعميم العام"
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500"
              />
              <select
                value={form.globalAnnouncementTone}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    globalAnnouncementTone: e.target.value as AdminControlsState["globalAnnouncementTone"],
                  }))
                }
                aria-label="أهمية التعميم"
                className="px-2.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50"
              >
                <option value="info">معلوماتي</option>
                <option value="warning">تنبيه هام</option>
                <option value="urgent">عاجل جداً</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={savingControls}
                onClick={() => void handleSaveControls()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                <span>نشر التعميم الآن</span>
              </button>
              {form.globalAnnouncement && (
                <button
                  type="button"
                  disabled={savingControls}
                  onClick={() => void handleSaveControls(undefined, { globalAnnouncement: "" })}
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  إزالة التعميم
                </button>
              )}
            </div>
          </div>

          {/* Direct WhatsApp Alert to Admin / Lab / Both */}
          <form
            onSubmit={handleDispatchWhatsApp}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <Send className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900">إرسال تنبيه واتساب مباشر (الأدمن / المختبر)</h2>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={waTarget}
                onChange={(e) => setWaTarget(e.target.value as "both" | "admin" | "lab")}
                aria-label="المستلم في واتساب"
                className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50"
              >
                <option value="both">كلا الرقمين ({form.adminPhone} + {form.labPhone})</option>
                <option value="admin">جوال الأدمن ({form.adminPhone})</option>
                <option value="lab">جوال المختبر ({form.labPhone})</option>
              </select>
              <input
                type="text"
                value={waText}
                onChange={(e) => setWaText(e.target.value)}
                placeholder="اكتب رسالة التنبيه المباشر..."
                aria-label="نص رسالة الواتساب"
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={sendingWa}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {sendingWa ? "جاري الإرسال..." : "إرسال"}
              </button>
            </div>
            {lastWaLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {lastWaLinks.map((item) =>
                  item.url ? (
                    <a
                      key={item.phone}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
                    >
                      <span>فتح واتساب: {item.label} ({item.phone}) ↗</span>
                    </a>
                  ) : null
                )}
              </div>
            )}
          </form>

          {/* Admin Password Security */}
          <form
            onSubmit={handleChangeAdminPassword}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900">تحديث كلمة مرور حساب الأدمن (32726)</h2>
              </div>
              <span className="text-[11px] text-slate-500">محمي ومشفّر سحابياً</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="password"
                value={newAdminPwd}
                onChange={(e) => setNewAdminPwd(e.target.value)}
                placeholder="كلمة المرور الجديدة"
                aria-label="كلمة مرور الأدمن الجديدة"
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500"
              />
              <input
                type="password"
                value={confirmAdminPwd}
                onChange={(e) => setConfirmAdminPwd(e.target.value)}
                placeholder="تأكيد كلمة المرور"
                aria-label="تأكيد كلمة مرور الأدمن"
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500"
              />
              <button
                type="submit"
                disabled={savingPwd}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {savingPwd ? "جاري التحديث..." : "تحديث كلمة المرور"}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Row 2: Direct Command Matrix for ALL 14 Lab Modules */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-600 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">الوصول المباشر والتحكم الكامل بجميع وحدات المختبر (14 وحدة)</h2>
          </div>
          <span className="text-xs text-slate-500">صلاحية كاملة غير مقيدة للأدمن</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2">
          {LAB_MODULES.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => onJumpToLabTab?.(mod.id)}
              className="px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 hover:text-sky-900 text-slate-800 text-xs font-bold transition text-center cursor-pointer"
            >
              {mod.label}
            </button>
          ))}
        </div>
      </div>

      {/* Row 3: Deleted Archive Recovery Vault */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">أرشيف السجلات المحذوفة (الاسترجاع الحصري للأدمن)</h2>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">{deletedArchive.length} سجل محفوظ</span>
        </div>

        {deletedArchive.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            لا توجد سجلات محذوفة حالياً — أي موظف أو كاشف أو جهاز يُحذف يُحفظ هنا تلقائياً للاسترجاع بضغطة زر.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead className="bg-slate-200/90 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                <tr>
                  <th className="py-3 px-4 font-extrabold">التصنيف</th>
                  <th className="py-3 px-4 font-extrabold">السجل المحذوف</th>
                  <th className="py-3 px-4 font-extrabold">بواسطة / التاريخ</th>
                  <th className="py-3 px-4 font-extrabold text-left">استرجاع</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80">
                {deletedArchive.slice(0, 25).map((item) => (
                  <tr key={item.archiveId} className="bg-white dark:bg-slate-900 even:bg-slate-50/90 dark:even:bg-slate-800/45 hover:bg-sky-50/80 dark:hover:bg-sky-950/45 transition-colors">
                    <td className="py-2.5 px-4 font-semibold text-slate-700">{item.categoryLabel || item.category}</td>
                    <td className="py-2.5 px-4 font-bold text-slate-900">{item.title}</td>
                    <td className="py-2.5 px-4 text-slate-500 tabular-nums">
                      {item.deletedBy || "—"} · {item.deletedAt || "—"}
                    </td>
                    <td className="py-2.5 px-4 text-left">
                      <button
                        type="button"
                        disabled={restoringId === item.archiveId}
                        onClick={() => void handleRestoreArchive(item.archiveId)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{restoringId === item.archiveId ? "جاري الاسترجاع..." : "استرجاع فوري"}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
