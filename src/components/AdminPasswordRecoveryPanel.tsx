import React, { useEffect, useState } from "react";
import { CheckCircle2, KeyRound, MailCheck, MessageCircle, ShieldCheck, XCircle } from "lucide-react";
import { signInGoogleOwnerForRecovery } from "../lib/googleDrive";

type RecoveryMethod = "google_owner" | "whatsapp_otp" | "recovery_key";

interface RecoveryStatusInfo {
  adminEmpId: string;
  googleOwnerEnabled: boolean;
  maskedOwnerEmail: string;
  whatsappGatewayConfigured: boolean;
  whatsappProviderLabel: string;
  maskedAdminPhone: string;
  recoveryKeyConfigured: boolean;
  hasActiveOtp: boolean;
}

interface AdminPasswordRecoveryPanelProps {
  onRecovered: (token: string, message: string) => void;
  onCancel: () => void;
}

export const AdminPasswordRecoveryPanel: React.FC<AdminPasswordRecoveryPanelProps> = ({
  onRecovered,
  onCancel,
}) => {
  const [method, setMethod] = useState<RecoveryMethod>("google_owner");
  const [status, setStatus] = useState<RecoveryStatusInfo | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [googleIdToken, setGoogleIdToken] = useState("");
  const [googleEmail, setGoogleEmail] = useState("");
  const [googleBusy, setGoogleBusy] = useState(false);

  const [adminPhone, setAdminPhone] = useState("");
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpRequestBusy, setOtpRequestBusy] = useState(false);
  const [otpCode, setOtpCode] = useState("");

  const [recoveryKey, setRecoveryKey] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/password-recovery/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.success) return;
        setStatus(data as RecoveryStatusInfo);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleVerifyGoogleOwner = async () => {
    setErrorMsg("");
    setInfoMsg("");
    setGoogleBusy(true);
    try {
      const res = await signInGoogleOwnerForRecovery();
      setGoogleIdToken(res.idToken);
      setGoogleEmail(res.email);
      setInfoMsg(`تم تأكيد هوية Google (${res.email}). أدخل كلمة المرور الجديدة للأدمن أدناه.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تم إلغاء أو تعذر التحقق عبر حساب Google."
      );
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleRequestOtp = async () => {
    setErrorMsg("");
    setInfoMsg("");
    setOtpRequestBusy(true);
    try {
      const res = await fetch("/api/admin/password-recovery/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emp_id: "32726", adminPhone: adminPhone.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || "تعذر إرسال رمز التحقق عبر واتساب.");
        return;
      }
      setOtpRequested(true);
      setInfoMsg(data.message || "تم إرسال رمز التحقق (6 أرقام) إلى جوال الأدمن المعتمد.");
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم لطلب رمز التحقق.");
    } finally {
      setOtpRequestBusy(false);
    }
  };

  const handleSubmitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");

    if (method === "google_owner" && !googleIdToken) {
      setErrorMsg("يرجى النقر على زر «التحقق بحساب Google المالك» أولاً.");
      return;
    }
    if (method === "whatsapp_otp" && !otpCode.trim()) {
      setErrorMsg("يرجى إدخال رمز التحقق المكون من 6 أرقام.");
      return;
    }
    if (method === "recovery_key" && !recoveryKey.trim()) {
      setErrorMsg("يرجى إدخال مفتاح الاسترداد السري المضبوط في إعدادات الخادم.");
      return;
    }
    if (newPassword.trim().length < 6) {
      setErrorMsg("يجب أن تتكون كلمة المرور الجديدة من 6 خانات على الأقل.");
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setErrorMsg("كلمة المرور الجديدة وتأكيدها غير متطابقتين.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/password-recovery/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emp_id: "32726",
          method,
          firebaseIdToken: method === "google_owner" ? googleIdToken : undefined,
          otpCode: method === "whatsapp_otp" ? otpCode.trim() : undefined,
          recoveryKey: method === "recovery_key" ? recoveryKey.trim() : undefined,
          newPassword: newPassword.trim(),
          confirmPassword: confirmPassword.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.token) {
        setErrorMsg(data?.error || "تعذر التحقق من الهوية أو تعيين كلمة المرور الجديدة.");
        return;
      }
      onRecovered(
        data.token,
        data.message || "تمت إعادة تعيين كلمة مرور الأدمن (32726) وفتح الجلسة بنجاح."
      );
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم لإتمام عملية الاسترداد.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="admin-recovery-panel"
      className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-6 shadow-sm space-y-4 text-right"
      dir="rtl"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/70 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
            <KeyRound className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              استرداد كلمة مرور حساب الأدمن (32726)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              تحقق آمن عبر الخادم لتعيين كلمة مرور جديدة دون فقدان أي بيانات.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer shrink-0"
        >
          رجوع للدخول
        </button>
      </div>

      {/* Method Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <button
          type="button"
          onClick={() => {
            setMethod("google_owner");
            setErrorMsg("");
            setInfoMsg("");
          }}
          className={`px-3 py-2 rounded-lg border font-bold text-center transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            method === "google_owner"
              ? "bg-sky-50 dark:bg-sky-950/70 border-sky-500 text-sky-800 dark:text-sky-200"
              : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
          }`}
        >
          <MailCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>حساب Google المالك</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMethod("whatsapp_otp");
            setErrorMsg("");
            setInfoMsg("");
          }}
          className={`px-3 py-2 rounded-lg border font-bold text-center transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            method === "whatsapp_otp"
              ? "bg-emerald-50 dark:bg-emerald-950/70 border-emerald-500 text-emerald-800 dark:text-emerald-200"
              : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
          }`}
        >
          <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>رمز واتساب OTP</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMethod("recovery_key");
            setErrorMsg("");
            setInfoMsg("");
          }}
          className={`px-3 py-2 rounded-lg border font-bold text-center transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            method === "recovery_key"
              ? "bg-amber-50 dark:bg-amber-950/70 border-amber-500 text-amber-900 dark:text-amber-200"
              : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>مفتاح الاسترداد</span>
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-2.5 text-xs font-semibold text-red-800 dark:text-red-200 flex items-start gap-2"
        >
          <XCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {infoMsg && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-start gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{infoMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmitReset} className="space-y-3 text-xs">
        {method === "google_owner" && (
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
              سجّل الدخول ببريد مالك النظام المعتمد{" "}
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100" dir="ltr">
                {loadingStatus ? "..." : status?.maskedOwnerEmail || "al***7@gmail.com"}
              </span>{" "}
              للتحقق الفوري من ملكيتك لحساب الأدمن (32726).
            </p>
            <button
              type="button"
              onClick={handleVerifyGoogleOwner}
              disabled={googleBusy}
              className="w-full py-2.5 px-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold transition-colors cursor-pointer disabled:opacity-60"
            >
              {googleBusy
                ? "جاري التحقق عبر Google..."
                : googleIdToken
                ? `تم التحقق بنجاح (${googleEmail}) ✓`
                : "التحقق بحساب Google المالك الآن"}
            </button>
          </div>
        )}

        {method === "whatsapp_otp" && (
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
              أدخل رقم جوال الأدمن المسجل (
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100" dir="ltr">
                {status?.maskedAdminPhone || "050*****03"}
              </span>
              ) لإرسال رمز تحقق مؤقت (6 أرقام).
              {status && !status.whatsappGatewayConfigured && (
                <span className="block mt-1 text-amber-700 dark:text-amber-300 font-semibold">
                  ملاحظة: بوابة الإرسال التلقائي لواتساب غير مفعّلة حالياً — يفضّل استخدام التحقق بحساب Google المالك.
                </span>
              )}
            </p>
            <div className="flex gap-2">
              <input
                type="tel"
                dir="ltr"
                value={adminPhone}
                onChange={(e) => setAdminPhone(e.target.value)}
                placeholder="050xxxxxxx"
                aria-label="رقم جوال الأدمن المسجل"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono text-center focus:outline-none focus:border-sky-500"
              />
              <button
                type="button"
                onClick={handleRequestOtp}
                disabled={otpRequestBusy || !adminPhone.trim()}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {otpRequestBusy ? "جاري الإرسال..." : "إرسال رمز OTP"}
              </button>
            </div>
            {(otpRequested || status?.hasActiveOtp) && (
              <label className="block space-y-1">
                <span className="font-bold text-slate-700 dark:text-slate-300">رمز التحقق (6 أرقام)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  dir="ltr"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono text-center tracking-widest font-bold focus:outline-none focus:border-sky-500"
                />
              </label>
            )}
          </div>
        )}

        {method === "recovery_key" && (
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
              أدخل مفتاح الاسترداد السري (<span className="font-mono font-semibold">ADMIN_RECOVERY_KEY</span>) المضبوط في إعدادات الخادم (Secrets).
              {status && !status.recoveryKeyConfigured && (
                <span className="block mt-1 text-amber-700 dark:text-amber-300 font-semibold">
                  ملاحظة: لم يتم ضبط ADMIN_RECOVERY_KEY على الخادم بعد. يمكنك استخدام التحقق بحساب Google المالك أو إضافته في Settings → Secrets.
                </span>
              )}
            </p>
            <input
              type="password"
              dir="ltr"
              value={recoveryKey}
              onChange={(e) => setRecoveryKey(e.target.value)}
              placeholder="ADMIN_RECOVERY_KEY"
              aria-label="مفتاح الاسترداد السري"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono text-center focus:outline-none focus:border-sky-500"
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <label className="block space-y-1">
            <span className="font-bold text-slate-700 dark:text-slate-300">كلمة المرور الجديدة *</span>
            <input
              type="password"
              required
              minLength={6}
              dir="ltr"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="6 خانات على الأقل"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-center font-bold focus:outline-none focus:border-sky-500"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-bold text-slate-700 dark:text-slate-300">تأكيد كلمة المرور *</span>
            <input
              type="password"
              required
              minLength={6}
              dir="ltr"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="أعد كتابة كلمة المرور"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-center font-bold focus:outline-none focus:border-sky-500"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-white font-bold cursor-pointer disabled:opacity-50 transition-colors"
        >
          {submitting ? "جاري التحديث والتحقق..." : "تعيين كلمة المرور الجديدة وفتح حساب الأدمن ✓"}
        </button>
      </form>
    </div>
  );
};
