import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FileText,
  FlaskConical,
  History,
  Loader2,
  LogOut,
  Mail,
  Package,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  ADMIN_REPORT_SECTION_META,
  buildAdminBundlePdfFilename,
  buildAdminReportBundle,
  buildDefaultReportEmailBody,
  buildDefaultReportEmailSubject,
  computeDateRangeFromPreset,
  isValidDateRange,
  type AdminReportSectionKey,
  type DateRangePreset,
  type ReportDateRange,
} from "../lib/adminReports";
import { renderAdminReportBundleToPdf } from "../lib/adminReportPdf";
import {
  buildMultipartPdfEmailMime,
  parseAndValidateEmailList,
} from "../lib/gmailMailer";
import {
  getDriveConnectionInfo,
  initGoogleDriveAuth,
  sendRawEmailViaGmail,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  uploadPdfBlobToLabDrive,
} from "../lib/googleDrive";

interface AdminReportsWorkspaceProps {
  currentUserName?: string;
  currentUserEmpId?: string;
}

interface DispatchHistoryEntry {
  id: string;
  action: "pdf_download" | "gmail_send" | "drive_archive";
  filename: string;
  periodLabel: string;
  sections: AdminReportSectionKey[];
  pageCount: number;
  sizeKb: number;
  seal: string;
  recipients?: string[];
  driveLink?: string;
  timestamp: string;
}

const HISTORY_STORAGE_KEY = "technolab_admin_reports_history_v1";

function readLocalInventory(): Array<Record<string, unknown>> {
  try {
    const raw = window.localStorage.getItem("technolab_inventory_v1");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readDispatchHistory(): DispatchHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

function saveDispatchHistory(entries: DispatchHistoryEntry[]) {
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(entries.slice(0, 12)));
  } catch {
    // Ignore storage quota errors
  }
}

function triggerPdfDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PRESET_OPTIONS: ReadonlyArray<{ id: DateRangePreset; label: string }> = [
  { id: "7d", label: "آخر 7 أيام" },
  { id: "30d", label: "آخر 30 يوماً" },
  { id: "quarter", label: "الربع الأخير" },
  { id: "year", label: "السنة الحالية" },
  { id: "custom", label: "فترة مخصصة" },
];

export const AdminReportsWorkspace: React.FC<AdminReportsWorkspaceProps> = ({
  currentUserName,
  currentUserEmpId,
}) => {
  const [masterState, setMasterState] = useState<Record<string, unknown> | null>(null);
  const [localInventory, setLocalInventory] = useState<Array<Record<string, unknown>>>(() =>
    readLocalInventory()
  );
  const [loadingSync, setLoadingSync] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");

  const [period, setPeriod] = useState<ReportDateRange>(() => computeDateRangeFromPreset("30d"));
  const [selectedSections, setSelectedSections] = useState<AdminReportSectionKey[]>([
    "inventory",
    "critical",
    "eqa",
  ]);
  const [activePreviewTab, setActivePreviewTab] = useState<AdminReportSectionKey>("inventory");
  const [tableSearch, setTableSearch] = useState<string>("");

  const [customTitle, setCustomTitle] = useState<string>("");
  const [executiveNotes, setExecutiveNotes] = useState<string>("");

  // Email delivery state
  const [recipientInput, setRecipientInput] = useState<string>("");
  const [ccInput, setCcInput] = useState<string>("");
  const [customSubject, setCustomSubject] = useState<string>("");
  const [emailValidationError, setEmailValidationError] = useState<string | null>(null);
  const [confirmSendOpen, setConfirmSendOpen] = useState<boolean>(false);

  // Google Workspace (Gmail + Drive) auth state
  const [googleAuth, setGoogleAuth] = useState(() => getDriveConnectionInfo());
  const [connectingGoogle, setConnectingGoogle] = useState<boolean>(false);

  // Action states
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);
  const [sendingEmail, setSendingEmail] = useState<boolean>(false);
  const [archivingDrive, setArchivingDrive] = useState<boolean>(false);
  const [statusFeedback, setStatusFeedback] = useState<{
    tone: "success" | "error";
    message: string;
    detail?: string;
    link?: string;
  } | null>(null);
  const [history, setHistory] = useState<DispatchHistoryEntry[]>(() => readDispatchHistory());

  const fetchLiveLabState = useCallback(async () => {
    setLoadingSync(true);
    try {
      setLocalInventory(readLocalInventory());
      const res = await fetch("/api/worker", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data && !data.empty) {
          setMasterState(data as Record<string, unknown>);
        }
        setLastSyncedAt(
          new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
        );
      }
    } catch {
      // Non-fatal fallback to baseline datasets
    } finally {
      setLoadingSync(false);
    }
  }, []);

  useEffect(() => {
    void fetchLiveLabState();
  }, [fetchLiveLabState]);

  useEffect(() => {
    setGoogleAuth(getDriveConnectionInfo());
    const unsub = initGoogleDriveAuth(
      () => setGoogleAuth(getDriveConnectionInfo()),
      () => setGoogleAuth(getDriveConnectionInfo())
    );
    return () => unsub();
  }, []);

  const generatedByLabel = useMemo(() => {
    const cleanName = String(currentUserName || "").trim();
    const cleanId = String(currentUserEmpId || "").trim();
    if (cleanName && cleanId) return `${cleanName} (${cleanId})`;
    if (cleanName) return cleanName;
    return "إدارة المختبر — TechnoLabs Pro";
  }, [currentUserName, currentUserEmpId]);

  const dateRangeValid = useMemo(
    () => isValidDateRange(period.startDate, period.endDate),
    [period.startDate, period.endDate]
  );

  const bundle = useMemo(
    () =>
      buildAdminReportBundle({
        masterState,
        localInventory,
        selectedSections,
        period,
        title: customTitle,
        executiveNotes,
        generatedBy: generatedByLabel,
      }),
    [masterState, localInventory, selectedSections, period, customTitle, executiveNotes, generatedByLabel]
  );

  const defaultEmailSubject = useMemo(() => buildDefaultReportEmailSubject(bundle), [bundle]);
  const effectiveSubject = customSubject.trim() || defaultEmailSubject;
  const pdfFilenamePreview = useMemo(() => buildAdminBundlePdfFilename(bundle), [bundle]);

  const parsedRecipients = useMemo(
    () => parseAndValidateEmailList(recipientInput),
    [recipientInput]
  );
  const parsedCc = useMemo(() => parseAndValidateEmailList(ccInput), [ccInput]);

  const appendHistory = useCallback((entry: DispatchHistoryEntry) => {
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, 12);
      saveDispatchHistory(next);
      return next;
    });
  }, []);

  const handleSelectPreset = (preset: DateRangePreset) => {
    if (preset === "custom") {
      setPeriod((prev) => ({ ...prev, preset: "custom", labelAr: "فترة زمنية مخصصة" }));
      return;
    }
    setPeriod(computeDateRangeFromPreset(preset));
  };

  const handleToggleSection = (key: AdminReportSectionKey) => {
    setStatusFeedback(null);
    setSelectedSections((prev) => {
      const exists = prev.includes(key);
      const next = exists ? prev.filter((item) => item !== key) : [...prev, key];
      if (!exists) {
        setActivePreviewTab(key);
      } else if (activePreviewTab === key && next.length > 0) {
        setActivePreviewTab(next[0]);
      }
      return next;
    });
  };

  const handleGoogleSignIn = async () => {
    setConnectingGoogle(true);
    setStatusFeedback(null);
    try {
      await signInWithGoogleDrive();
      setGoogleAuth(getDriveConnectionInfo());
      setStatusFeedback({
        tone: "success",
        message: "تم ربط حساب Google (Gmail و Google Drive) بنجاح.",
      });
    } catch (err) {
      setStatusFeedback({
        tone: "error",
        message: err instanceof Error ? err.message : "تعذر تسجيل الدخول بحساب Google.",
      });
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleDrive();
    setGoogleAuth(getDriveConnectionInfo());
  };

  const validateBeforeExport = (): string | null => {
    if (selectedSections.length === 0) {
      return "يرجى تحديد قسم واحد على الأقل لتضمينه في ملف PDF المجمع.";
    }
    if (!dateRangeValid) {
      return "تاريخ البداية يجب أن يكون قبل أو مساوياً لتاريخ النهاية.";
    }
    return null;
  };

  const handleDownloadBundledPdf = async () => {
    const errMsg = validateBeforeExport();
    if (errMsg) {
      setStatusFeedback({ tone: "error", message: errMsg });
      return;
    }

    setExportingPdf(true);
    setStatusFeedback(null);
    try {
      const rendered = await renderAdminReportBundleToPdf(bundle);
      triggerPdfDownload(rendered.blob, rendered.filename);
      const sizeKb = Math.max(1, Math.round(rendered.bytes.length / 1024));
      appendHistory({
        id: `exp-${Date.now()}`,
        action: "pdf_download",
        filename: rendered.filename,
        periodLabel: `${bundle.period.startDate} → ${bundle.period.endDate}`,
        sections: [...bundle.selectedSections],
        pageCount: rendered.pageCount,
        sizeKb,
        seal: bundle.verificationSeal,
        timestamp: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      });
      setStatusFeedback({
        tone: "success",
        message: `تم تصدير ملف PDF المجمّع بنجاح (${rendered.pageCount} صفحات · ${sizeKb} KB).`,
        detail: `${rendered.filename} · ختم التحقق: ${bundle.verificationSeal}`,
      });
    } catch (err) {
      setStatusFeedback({
        tone: "error",
        message: err instanceof Error ? err.message : "تعذر توليد ملف PDF المجمع.",
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleArchivePdfToDrive = async () => {
    const errMsg = validateBeforeExport();
    if (errMsg) {
      setStatusFeedback({ tone: "error", message: errMsg });
      return;
    }

    setArchivingDrive(true);
    setStatusFeedback(null);
    try {
      const rendered = await renderAdminReportBundleToPdf(bundle);
      const uploaded = await uploadPdfBlobToLabDrive({
        fileName: rendered.filename,
        pdfBlob: rendered.blob,
        autoSignIn: true,
      });
      setGoogleAuth(getDriveConnectionInfo());
      const sizeKb = Math.max(1, Math.round(rendered.bytes.length / 1024));
      appendHistory({
        id: `drv-${Date.now()}`,
        action: "drive_archive",
        filename: uploaded.file.name,
        periodLabel: `${bundle.period.startDate} → ${bundle.period.endDate}`,
        sections: [...bundle.selectedSections],
        pageCount: rendered.pageCount,
        sizeKb,
        seal: bundle.verificationSeal,
        driveLink: uploaded.file.webViewLink,
        timestamp: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      });
      setStatusFeedback({
        tone: "success",
        message: `تم أرشفة التقرير الإداري بصيغة PDF في Google Drive (${uploaded.folderName}).`,
        detail: uploaded.file.name,
        link: uploaded.file.webViewLink,
      });
    } catch (err) {
      setStatusFeedback({
        tone: "error",
        message: err instanceof Error ? err.message : "تعذر رفع التقرير إلى Google Drive.",
      });
    } finally {
      setArchivingDrive(false);
    }
  };

  const handleRequestEmailSend = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusFeedback(null);

    const bundleErr = validateBeforeExport();
    if (bundleErr) {
      setEmailValidationError(bundleErr);
      return;
    }

    if (parsedRecipients.valid.length === 0) {
      setEmailValidationError("يرجى إدخال بريد إلكتروني صحيح لمستلم واحد على الأقل.");
      return;
    }
    if (parsedRecipients.invalid.length > 0) {
      setEmailValidationError(
        `عناوين بريد إلكتروني غير صالحة في حقل المستلمين: ${parsedRecipients.invalid.join("، ")}`
      );
      return;
    }
    if (parsedCc.invalid.length > 0) {
      setEmailValidationError(
        `عناوين بريد إلكتروني غير صالحة في النسخة الكربونية (CC): ${parsedCc.invalid.join("، ")}`
      );
      return;
    }

    setEmailValidationError(null);
    setConfirmSendOpen(true);
  };

  const handleConfirmEmailSend = async () => {
    setSendingEmail(true);
    setStatusFeedback(null);
    try {
      const rendered = await renderAdminReportBundleToPdf(bundle);
      const bodyText = buildDefaultReportEmailBody(bundle);
      const { rawBase64Url } = buildMultipartPdfEmailMime({
        to: parsedRecipients.valid,
        cc: parsedCc.valid,
        subject: effectiveSubject,
        bodyText,
        attachmentFilename: rendered.filename,
        pdfBytes: rendered.bytes,
        fromEmail: googleAuth.email || undefined,
      });

      const sent = await sendRawEmailViaGmail({
        rawBase64Url,
        autoSignIn: true,
      });

      setGoogleAuth(getDriveConnectionInfo());
      setConfirmSendOpen(false);

      const sizeKb = Math.max(1, Math.round(rendered.bytes.length / 1024));
      appendHistory({
        id: `mail-${Date.now()}`,
        action: "gmail_send",
        filename: rendered.filename,
        periodLabel: `${bundle.period.startDate} → ${bundle.period.endDate}`,
        sections: [...bundle.selectedSections],
        pageCount: rendered.pageCount,
        sizeKb,
        seal: bundle.verificationSeal,
        recipients: parsedRecipients.valid,
        timestamp: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      });

      setStatusFeedback({
        tone: "success",
        message: `تم إرسال ملف PDF المجمّع بنجاح عبر Gmail إلى ${parsedRecipients.valid.join("، ")}.`,
        detail: `معرّف الرسالة: ${sent.id} · المرفق: ${rendered.filename} (${sizeKb} KB)`,
      });
    } catch (err) {
      setConfirmSendOpen(false);
      setStatusFeedback({
        tone: "error",
        message: err instanceof Error ? err.message : "تعذر إرسال التقرير عبر البريد الإلكتروني.",
      });
    } finally {
      setSendingEmail(false);
    }
  };

  // Filtered table rows for live preview search
  const normalizedSearch = tableSearch.trim().toLowerCase();
  const visibleInventoryRows = useMemo(() => {
    if (!normalizedSearch) return bundle.inventory.rows;
    return bundle.inventory.rows.filter(
      (r) =>
        r.name.toLowerCase().includes(normalizedSearch) ||
        r.lotNumber.toLowerCase().includes(normalizedSearch) ||
        r.category.toLowerCase().includes(normalizedSearch) ||
        r.supplier.toLowerCase().includes(normalizedSearch)
    );
  }, [bundle.inventory.rows, normalizedSearch]);

  const visibleCriticalRows = useMemo(() => {
    if (!normalizedSearch) return bundle.critical.rows;
    return bundle.critical.rows.filter(
      (r) =>
        r.patient.toLowerCase().includes(normalizedSearch) ||
        r.analyte.toLowerCase().includes(normalizedSearch) ||
        r.notifiedTo.toLowerCase().includes(normalizedSearch) ||
        r.department.toLowerCase().includes(normalizedSearch)
    );
  }, [bundle.critical.rows, normalizedSearch]);

  const visibleEqaRows = useMemo(() => {
    if (!normalizedSearch) return bundle.eqa.rows;
    return bundle.eqa.rows.filter(
      (r) =>
        r.program.toLowerCase().includes(normalizedSearch) ||
        r.analyte.toLowerCase().includes(normalizedSearch) ||
        r.cycle.toLowerCase().includes(normalizedSearch) ||
        r.method.toLowerCase().includes(normalizedSearch)
    );
  }, [bundle.eqa.rows, normalizedSearch]);

  const sectionRecordCount = (key: AdminReportSectionKey): number => {
    if (key === "inventory") return bundle.inventory.totalItems;
    if (key === "critical") return bundle.critical.totalCount;
    return bundle.eqa.totalCount;
  };

  return (
    <main
      dir="rtl"
      className="flex-1 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 min-h-[calc(100vh-3.5rem)] transition-colors"
      aria-label="شاشة التقارير الإدارية المجمعة"
    >
      {/* Workspace Header Bar */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 transition-colors">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>إدارة المختبر والاعتماد</span>
              <span aria-hidden="true">/</span>
              <span>التقارير الإدارية المجمعة</span>
              {lastSyncedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">آخر مزامنة {lastSyncedAt}</span>
                </>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 mt-1 text-balance">
              التقارير الإدارية المجمّعة (PDF) والإرسال المباشر
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void fetchLiveLabState()}
              disabled={loadingSync}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingSync ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>تحديث البيانات</span>
            </button>

            <button
              type="button"
              data-testid="export-bundled-pdf-btn"
              onClick={() => void handleDownloadBundledPdf()}
              disabled={exportingPdf || selectedSections.length === 0 || !dateRangeValid}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {exportingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{exportingPdf ? "جاري توليد PDF..." : "تصدير ملف PDF المجمّع"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 pb-20 space-y-6">
        {/* Global Status Feedback Banner */}
        {statusFeedback && (
          <div
            role={statusFeedback.tone === "error" ? "alert" : "status"}
            data-testid="admin-reports-feedback"
            className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
              statusFeedback.tone === "error"
                ? "bg-red-50 dark:bg-rose-950/60 border-red-200 dark:border-rose-800 text-red-900 dark:text-rose-200"
                : "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200"
            }`}
          >
            <div className="flex items-start gap-2.5">
              {statusFeedback.tone === "error" ? (
                <ShieldAlert className="w-4 h-4 text-red-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="space-y-0.5">
                <p className="font-bold">{statusFeedback.message}</p>
                {statusFeedback.detail && (
                  <p className="text-[11px] opacity-85 font-mono" dir="ltr">
                    {statusFeedback.detail}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {statusFeedback.link && (
                <a
                  href={statusFeedback.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>فتح في Drive</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setStatusFeedback(null)}
                aria-label="إغلاق رسالة الحالة"
                className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Executive KPI Summary Strip (4 columns, single-elevation flat surface) */}
        <section
          aria-label="ملخص مؤشرات الفترة المختارة"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
              <span>ملخص المخزون والكواشف</span>
              <Package className="w-4 h-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
            </div>
            <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {bundle.inventory.totalItems}
            </p>
            <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
              <span className={bundle.inventory.lowStockCount > 0 ? "text-amber-700 dark:text-amber-300 font-semibold" : ""}>
                نقص حرج: <bdi dir="ltr">{bundle.inventory.lowStockCount}</bdi>
              </span>
              <span aria-hidden="true">·</span>
              <span className={bundle.inventory.expiredCount > 0 ? "text-red-700 dark:text-rose-300 font-semibold" : ""}>
                منتهية: <bdi dir="ltr">{bundle.inventory.expiredCount}</bdi>
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
              <span>سجل نتائج الطوارئ الحرجة</span>
              <AlertTriangle className="w-4 h-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
            </div>
            <p
              data-testid="reports-critical-count"
              className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums"
            >
              {bundle.critical.totalCount}
            </p>
            <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
              <span
                className={
                  bundle.critical.slaCompliancePercent >= 95
                    ? "text-emerald-700 dark:text-emerald-400 font-semibold"
                    : "text-red-700 dark:text-rose-400 font-semibold"
                }
              >
                التزام <bdi dir="ltr">SLA</bdi>:{" "}
                <bdi dir="ltr">{bundle.critical.slaCompliancePercent}%</bdi>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                متوسط <bdi dir="ltr">{bundle.critical.avgResponseMinutes}</bdi> دقيقة
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
              <span>اختبارات الجودة الخارجية (EQA)</span>
              <FlaskConical className="w-4 h-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
            </div>
            <p
              data-testid="reports-eqa-pass-rate"
              className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums"
            >
              <bdi dir="ltr">{bundle.eqa.passRatePercent}%</bdi>
            </p>
            <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
              <span>
                <bdi dir="ltr">{bundle.eqa.totalCount}</bdi> اختبار خلال الفترة
              </span>
              <span aria-hidden="true">·</span>
              <span className={bundle.eqa.capaRequiredCount > 0 ? "text-amber-700 dark:text-amber-300 font-semibold" : ""}>
                <bdi dir="ltr">CAPA</bdi> مطلوبة:{" "}
                <bdi dir="ltr">{bundle.eqa.capaRequiredCount}</bdi>
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
              <span>حزمة PDF المجمعة</span>
              <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            </div>
            <p
              data-testid="reports-bundle-pages"
              className="text-2xl font-extrabold text-sky-700 dark:text-sky-400 tabular-nums"
            >
              <span>{bundle.estimatedPagesCount}</span>{" "}
              <span className="text-lg font-bold">صفحات</span>
            </p>
            <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
              <span>{bundle.selectedSections.length} من 3 تقارير محددة</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-500 dark:text-slate-400 truncate" dir="ltr">
                {bundle.verificationSeal}
              </span>
            </div>
          </div>
        </section>

        {/* Two-Column Main Workspace: Left/Main (Config + Live Data Preview) & Right/Side (Direct Email & Dispatch) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Primary Column (8 cols on xl) */}
          <div className="xl:col-span-8 space-y-6">
            {/* Step 1 & 2: Period Filter + Bundle Modules */}
            <section
              aria-label="إعداد الفترة الزمنية ومحتويات التقرير"
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800"
            >
              {/* Date Range Selector */}
              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                      01. الفترة الزمنية للتقرير
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      تُصفّى سجلات الطوارئ الحرجة ونتائج EQA تلقائياً وفق النطاق الزمني المختار.
                    </p>
                  </div>

                  {/* Interactive Preset Filter Bar */}
                  <div
                    role="group"
                    aria-label="فترات زمنية جاهزة"
                    className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg"
                  >
                    {PRESET_OPTIONS.map((opt) => {
                      const active = period.preset === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectPreset(opt.id)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs"
                              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                      <span>من تاريخ</span>
                    </span>
                    <input
                      type="date"
                      value={period.startDate}
                      onChange={(e) =>
                        setPeriod((prev) => ({
                          ...prev,
                          preset: "custom",
                          labelAr: "فترة زمنية مخصصة",
                          startDate: e.target.value,
                        }))
                      }
                      aria-label="تاريخ بداية الفترة"
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-sky-600 dark:focus:border-sky-400"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                      <span>إلى تاريخ</span>
                    </span>
                    <input
                      type="date"
                      value={period.endDate}
                      onChange={(e) =>
                        setPeriod((prev) => ({
                          ...prev,
                          preset: "custom",
                          labelAr: "فترة زمنية مخصصة",
                          endDate: e.target.value,
                        }))
                      }
                      aria-label="تاريخ نهاية الفترة"
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-sky-600 dark:focus:border-sky-400"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      عنوان التقرير المجمّع (اختياري)
                    </span>
                    <input
                      type="text"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder="التقرير الإداري المجمع للمختبر"
                      aria-label="عنوان التقرير المجمع"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-sky-600 dark:focus:border-sky-400"
                    />
                  </label>
                </div>

                {!dateRangeValid && (
                  <p role="alert" className="text-xs font-semibold text-red-700 dark:text-rose-400">
                    تنبيه: تاريخ البداية يتجاوز تاريخ النهاية. يرجى تصحيح النطاق الزمني للمتابعة.
                  </p>
                )}
              </div>

              {/* Bundled Report Sections Checklist */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                      02. التقارير المشمولة في ملف PDF المجمّع
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      اختر الأقسام المطلوب دمجها في ملف PDF واحد مع صفحة غلاف تنفيذية موحدة.
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                    {selectedSections.length} / 3 محددة
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {ADMIN_REPORT_SECTION_META.map((sec) => {
                    const checked = selectedSections.includes(sec.key);
                    const count = sectionRecordCount(sec.key);
                    return (
                      <button
                        key={sec.key}
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        data-testid={`section-toggle-${sec.key}`}
                        onClick={() => handleToggleSection(sec.key)}
                        className={`text-right p-3.5 rounded-lg border transition-colors cursor-pointer space-y-1.5 ${
                          checked
                            ? "bg-sky-50/70 dark:bg-sky-950/50 border-sky-600 dark:border-sky-500 text-slate-900 dark:text-slate-100"
                            : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                            {sec.titleAr}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                              checked
                                ? "bg-sky-700 dark:bg-sky-500 border-sky-700 dark:border-sky-500 text-white"
                                : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-transparent"
                            }`}
                            aria-hidden="true"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          {sec.subtitleAr}
                        </p>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1 tabular-nums">
                          <span>{count} سجل جاهز</span>
                          <span className="font-mono text-[10px]" dir="ltr">
                            {sec.standardRef}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Step 3: Live Data Preview Table */}
            <section
              aria-label="معاينة البيانات قبل التصدير"
              className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden shadow-xs"
            >
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="تبويبات معاينة التقارير"
                  className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full"
                >
                  {ADMIN_REPORT_SECTION_META.map((sec) => {
                    const isActive = activePreviewTab === sec.key;
                    const isIncluded = selectedSections.includes(sec.key);
                    return (
                      <button
                        key={sec.key}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setActivePreviewTab(sec.key)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isActive
                            ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs"
                            : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                        } ${!isIncluded ? "opacity-60" : ""}`}
                      >
                        {sec.titleAr} ({sectionRecordCount(sec.key)})
                      </button>
                    );
                  })}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute right-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    placeholder="بحث داخل السجلات..."
                    aria-label="بحث داخل سجلات التقرير"
                    className="w-full pr-8 pl-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-sky-600 dark:focus:border-sky-400"
                  />
                </div>
              </div>

              {loadingSync ? (
                <div className="p-6 space-y-3" aria-busy="true">
                  <div className="h-9 bg-slate-100 dark:bg-slate-800 rounded-md animate-pulse" />
                  <div className="h-9 bg-slate-100 dark:bg-slate-800 rounded-md animate-pulse" />
                  <div className="h-9 bg-slate-100 dark:bg-slate-800 rounded-md animate-pulse" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  {activePreviewTab === "inventory" && (
                    <table className="w-full text-right border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-200/90 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-extrabold">
                          <th className="py-3.5 px-4">الكاشف / الصنف</th>
                          <th className="py-3.5 px-3">رقم التشغيلة</th>
                          <th className="py-3.5 px-3">الكمية / الحد</th>
                          <th className="py-3.5 px-3">تاريخ الانتهاء</th>
                          <th className="py-3.5 px-4">الحالة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80">
                        {visibleInventoryRows.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-10 text-center text-slate-600 dark:text-slate-400 font-medium">
                              لا توجد أصناف مخزون مطابقة لعبارة البحث.
                            </td>
                          </tr>
                        ) : (
                          visibleInventoryRows.map((row) => (
                            <tr
                              key={row.id}
                              className="bg-white dark:bg-slate-900 even:bg-slate-50/90 dark:even:bg-slate-800/45 hover:bg-sky-50/80 dark:hover:bg-sky-950/45 transition-colors"
                            >
                              <td className="py-3 px-4">
                                <div className="font-bold text-slate-900 dark:text-slate-100">{row.name}</div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                  {row.category} · {row.supplier}
                                </div>
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums text-slate-800 dark:text-slate-200 font-semibold" dir="ltr">
                                {row.lotNumber}
                              </td>
                              <td className="py-3 px-3 tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                <span className="font-mono font-bold" dir="ltr">
                                  {row.quantity} / {row.minThreshold}
                                </span>{" "}
                                <span className="text-slate-600 dark:text-slate-400">{row.unit}</span>
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums text-slate-800 dark:text-slate-200" dir="ltr">
                                {row.expiryDate}
                              </td>
                              <td className="py-3 px-4 font-bold">
                                <span
                                  className={`inline-flex px-2.5 py-0.5 rounded-md border text-[11px] font-extrabold ${
                                    row.status === "expired"
                                      ? "bg-red-100 text-red-900 border-red-300 dark:bg-rose-950/80 dark:text-rose-200 dark:border-rose-700"
                                      : row.status === "expiring" || row.status === "low"
                                        ? "bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-950/80 dark:text-amber-200 dark:border-amber-700"
                                        : "bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-200 dark:border-emerald-700"
                                  }`}
                                >
                                  {row.statusLabelAr}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}

                  {activePreviewTab === "critical" && (
                    <table className="w-full text-right border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-200/90 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-extrabold">
                          <th className="py-3.5 px-4">التاريخ والوقت</th>
                          <th className="py-3.5 px-3">المريض والقسم</th>
                          <th className="py-3.5 px-3">التحليل والقيمة الحرجة</th>
                          <th className="py-3.5 px-3">الطبيب المُبلَّغ</th>
                          <th className="py-3.5 px-3">زمن الاستجابة</th>
                          <th className="py-3.5 px-4">تقييم SLA</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80">
                        {visibleCriticalRows.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-10 text-center text-slate-600 dark:text-slate-400 font-medium">
                              لا توجد نتائج طوارئ حرجة ضمن الفترة الزمنية المختارة ({period.startDate} إلى{" "}
                              {period.endDate}).
                            </td>
                          </tr>
                        ) : (
                          visibleCriticalRows.map((row) => (
                            <tr
                              key={row.id}
                              className="bg-white dark:bg-slate-900 even:bg-slate-50/90 dark:even:bg-slate-800/45 hover:bg-sky-50/80 dark:hover:bg-sky-950/45 transition-colors"
                            >
                              <td className="py-3 px-4 font-mono tabular-nums text-slate-800 dark:text-slate-200" dir="ltr">
                                {row.timeDisplay}
                              </td>
                              <td className="py-3 px-3">
                                <div className="font-bold text-slate-900 dark:text-slate-100">{row.patient}</div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-400">{row.department}</div>
                              </td>
                              <td className="py-3 px-3">
                                <div className="font-bold text-slate-900 dark:text-slate-100">{row.analyte}</div>
                                <div className="text-[11px] font-mono font-bold text-red-700 dark:text-rose-300" dir="ltr">
                                  {row.value}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-slate-800 dark:text-slate-200">
                                <div>{row.notifiedTo}</div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-400">بواسطة {row.notifiedBy}</div>
                              </td>
                              <td className="py-3 px-3 tabular-nums font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                <span className="font-mono">{row.responseMinutes}</span>{" "}
                                <span className="font-semibold text-slate-600 dark:text-slate-400">د</span>
                              </td>
                              <td className="py-3 px-4 font-bold">
                                <span
                                  className={`inline-flex px-2.5 py-0.5 rounded-md border text-[11px] font-extrabold ${
                                    row.slaMet
                                      ? "bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-200 dark:border-emerald-700"
                                      : "bg-red-100 text-red-900 border-red-300 dark:bg-rose-950/80 dark:text-rose-200 dark:border-rose-700"
                                  }`}
                                >
                                  {row.statusLabelAr}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}

                  {activePreviewTab === "eqa" && (
                    <table className="w-full text-right border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-200/90 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-extrabold">
                          <th className="py-3.5 px-4">التاريخ</th>
                          <th className="py-3.5 px-3">البرنامج والدورة</th>
                          <th className="py-3.5 px-3">التحليل والجهاز</th>
                          <th className="py-3.5 px-3">المختبر / المجموعة</th>
                          <th className="py-3.5 px-3">معامل SDI</th>
                          <th className="py-3.5 px-4">نتيجة التقييم</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80">
                        {visibleEqaRows.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-10 text-center text-slate-600 dark:text-slate-400 font-medium">
                              لا توجد نتائج اختبارات جودة خارجية (EQA) ضمن الفترة الزمنية المختارة (
                              {period.startDate} إلى {period.endDate}).
                            </td>
                          </tr>
                        ) : (
                          visibleEqaRows.map((row) => (
                            <tr
                              key={row.id}
                              className="bg-white dark:bg-slate-900 even:bg-slate-50/90 dark:even:bg-slate-800/45 hover:bg-sky-50/80 dark:hover:bg-sky-950/45 transition-colors"
                            >
                              <td className="py-3 px-4 font-mono tabular-nums text-slate-800 dark:text-slate-200" dir="ltr">
                                {row.dateKey}
                              </td>
                              <td className="py-3 px-3">
                                <div className="font-bold text-slate-900 dark:text-slate-100">{row.program}</div>
                                <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400" dir="ltr">
                                  {row.cycle}
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <div className="font-bold text-slate-900 dark:text-slate-100">{row.analyte}</div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-400">{row.method}</div>
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums text-slate-800 dark:text-slate-200" dir="ltr">
                                {row.labValue} vs {row.peerMean} ± {row.peerSd}
                              </td>
                              <td
                                className={`py-3 px-3 font-mono tabular-nums font-bold ${
                                  row.status === "UNACCEPTABLE"
                                    ? "text-red-700 dark:text-rose-300"
                                    : row.status === "REVIEW"
                                      ? "text-amber-800 dark:text-amber-300"
                                      : "text-emerald-700 dark:text-emerald-300"
                                }`}
                                dir="ltr"
                              >
                                {row.sdi >= 0 ? `+${row.sdi}` : row.sdi}
                              </td>
                              <td className="py-3 px-4 font-bold">
                                <span
                                  className={`inline-flex px-2.5 py-0.5 rounded-md border text-[11px] font-extrabold ${
                                    row.status === "UNACCEPTABLE"
                                      ? "bg-red-100 text-red-900 border-red-300 dark:bg-rose-950/80 dark:text-rose-200 dark:border-rose-700"
                                      : row.status === "REVIEW"
                                        ? "bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-950/80 dark:text-amber-200 dark:border-amber-700"
                                        : "bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-200 dark:border-emerald-700"
                                  }`}
                                >
                                  {row.statusLabelAr}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* Secondary Side Column (4 cols on xl): Direct Email Dispatch + Google Auth + History */}
          <aside className="xl:col-span-4 space-y-6">
            {/* Direct Email & PDF Dispatch Card */}
            <section
              aria-label="إرسال التقرير بالبريد الإلكتروني المباشر"
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800"
            >
              {/* Google Workspace (Gmail + Drive) Connection Header */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                      الإرسال بالبريد الإلكتروني المباشر (Gmail)
                    </h2>
                  </div>
                </div>

                {googleAuth.connected ? (
                  <div className="flex items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-slate-100 truncate">
                        {googleAuth.email || googleAuth.displayName || "حساب Google متصل"}
                      </p>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                        جاهز للإرسال المباشر عبر Gmail والأرشفة في Drive
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleGoogleSignOut()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>فصل</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      سجّل الدخول بحساب Google لإرسال ملف PDF المجمّع مباشرة من بريدك عبر Gmail أو حفظ نسخة في Google Drive.
                    </p>
                    <button
                      type="button"
                      data-testid="google-signin-gmail-btn"
                      onClick={() => void handleGoogleSignIn()}
                      disabled={connectingGoogle}
                      className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                      </svg>
                      <span>{connectingGoogle ? "جاري الربط..." : "Sign in with Google"}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Email Composition Form */}
              <form onSubmit={handleRequestEmailSend} className="p-5 space-y-3.5" noValidate>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    إلى (البريد الإلكتروني للمستلم) *
                  </span>
                  <input
                    type="text"
                    dir="ltr"
                    value={recipientInput}
                    onChange={(e) => {
                      setRecipientInput(e.target.value);
                      if (emailValidationError) setEmailValidationError(null);
                    }}
                    placeholder="director@hospital.sa, quality@hospital.sa"
                    aria-label="البريد الإلكتروني للمستلم"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-sky-600 dark:focus:border-sky-400 text-left"
                  />
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    يمكن إدخال أكثر من بريد إلكتروني مفصولة بفاصلة (,)
                  </span>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    نسخة كربونية CC (اختياري)
                  </span>
                  <input
                    type="text"
                    dir="ltr"
                    value={ccInput}
                    onChange={(e) => {
                      setCcInput(e.target.value);
                      if (emailValidationError) setEmailValidationError(null);
                    }}
                    placeholder="lab.supervisor@hospital.sa"
                    aria-label="نسخة كربونية"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-sky-600 dark:focus:border-sky-400 text-left"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">موضوع الرسالة</span>
                  <input
                    type="text"
                    value={customSubject}
                    onChange={(e) => setCustomSubject(e.target.value)}
                    placeholder={defaultEmailSubject}
                    aria-label="موضوع الرسالة"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-sky-600 dark:focus:border-sky-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    ملاحظات وتوصيات إدارية (تُدرج في التقرير والبريد)
                  </span>
                  <textarea
                    rows={3}
                    value={executiveNotes}
                    onChange={(e) => setExecutiveNotes(e.target.value)}
                    placeholder="أضف ملخص الموقف التشغيلي أو التوصيات للإدارة الطبية..."
                    aria-label="ملاحظات وتوصيات إدارية"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-sky-600 dark:focus:border-sky-400 resize-none"
                  />
                </label>

                <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span>الملف المرفق (PDF):</span>
                    <span className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[210px]" dir="ltr" title={pdfFilenamePreview}>
                      {pdfFilenamePreview}
                    </span>
                  </div>
                </div>

                {emailValidationError && (
                  <div
                    role="alert"
                    data-testid="email-validation-error"
                    className="rounded-lg border border-red-200 dark:border-rose-800 bg-red-50 dark:bg-rose-950/60 px-3 py-2 text-xs text-red-800 dark:text-rose-200 font-semibold"
                  >
                    {emailValidationError}
                  </div>
                )}

                <div className="pt-2 space-y-2">
                  <button
                    type="submit"
                    data-testid="send-report-email-btn"
                    disabled={sendingEmail}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                    <span>إرسال التقرير بالبريد الإلكتروني المباشر</span>
                  </button>

                  <button
                    type="button"
                    data-testid="archive-report-drive-btn"
                    onClick={() => void handleArchivePdfToDrive()}
                    disabled={archivingDrive || selectedSections.length === 0 || !dateRangeValid}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {archivingDrive ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                    )}
                    <span>{archivingDrive ? "جاري الحفظ في Drive..." : "أرشفة نسخة PDF في Google Drive"}</span>
                  </button>
                </div>
              </form>
            </section>

            {/* Recent Export & Dispatch Log */}
            <section
              aria-label="سجل التصدير والإرسال الأخير"
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                  <h2 className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                    سجل التصدير والإرسال الأخير
                  </h2>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {history.length} عملية
                </span>
              </div>

              {history.length === 0 ? (
                <div className="p-5 text-xs text-slate-500 dark:text-slate-400 text-center">
                  لم يتم تصدير أو إرسال أي حزمة تقارير في هذه الجلسة بعد.
                </div>
              ) : (
                <ul
                  data-testid="dispatch-history-list"
                  className="divide-y divide-slate-100 dark:divide-slate-800 text-xs"
                >
                  {history.map((item) => (
                    <li key={item.id} className="px-5 py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          {item.action === "gmail_send"
                            ? "إرسال مباشر عبر Gmail"
                            : item.action === "drive_archive"
                              ? "أرشفة في Google Drive"
                              : "تصدير ملف PDF مجمّع"}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {item.timestamp}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate" dir="ltr" title={item.filename}>
                        {item.filename}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{item.pageCount} صفحات</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.sizeKb} KB</span>
                        <span aria-hidden="true">·</span>
                        <span dir="ltr">{item.periodLabel}</span>
                      </div>
                      {item.recipients && item.recipients.length > 0 && (
                        <p className="text-[11px] text-sky-700 dark:text-sky-400 truncate" dir="ltr">
                          To: {item.recipients.join(", ")}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        </div>
      </div>

      {/* Mandatory Explicit User Confirmation Modal Before Sending Email via Gmail API */}
      {confirmSendOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirmEmailSendTitle"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 p-4"
          dir="rtl"
        >
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/60">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                <h2 id="confirmEmailSendTitle" className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                  تأكيد إرسال التقرير الإداري عبر البريد الإلكتروني
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setConfirmSendOpen(false)}
                disabled={sendingEmail}
                aria-label="إغلاق نافذة التأكيد"
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-slate-700 dark:text-slate-200">
              <p className="leading-relaxed">
                أنت على وشك إرسال ملف PDF المجمّع مباشرة من حساب Gmail الخاص بك إلى المستلمين التاليين. يرجى مراجعة التفاصيل قبل التأكيد:
              </p>

              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 divide-y divide-slate-200 dark:divide-slate-700">
                <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">المستلمون (To)</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100 text-left break-all" dir="ltr">
                    {parsedRecipients.valid.join(", ")}
                  </span>
                </div>
                {parsedCc.valid.length > 0 && (
                  <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">نسخة كربونية (CC)</span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 text-left break-all" dir="ltr">
                      {parsedCc.valid.join(", ")}
                    </span>
                  </div>
                )}
                <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">الموضوع</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 text-left">{effectiveSubject}</span>
                </div>
                <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">الفترة الزمنية</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100" dir="ltr">
                    {bundle.period.startDate} → {bundle.period.endDate}
                  </span>
                </div>
                <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">الأقسام المرفقة</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {bundle.selectedSections
                      .map((k) => ADMIN_REPORT_SECTION_META.find((m) => m.key === k)?.titleAr || k)
                      .join(" · ")}{" "}
                    ({bundle.estimatedPagesCount} صفحات)
                  </span>
                </div>
                <div className="px-3.5 py-2 flex items-start justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">اسم ملف PDF</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200 text-left break-all" dir="ltr">
                    {pdfFilenamePreview}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmSendOpen(false)}
                disabled={sendingEmail}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="confirm-gmail-send-btn"
                onClick={() => void handleConfirmEmailSend()}
                disabled={sendingEmail}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {sendingEmail ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{sendingEmail ? "جاري الإرسال عبر Gmail..." : "تأكيد الإرسال الآن"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
