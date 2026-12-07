import React, { useEffect, useRef, useState } from "react";
import {
  Cloud,
  Download,
  ExternalLink,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  LogOut,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldAlert,
  Trash2,
  Upload,
} from "lucide-react";
import type { User } from "firebase/auth";
import {
  deleteDriveFileById,
  downloadDriveFileText,
  ensureTechnoLabsDriveFolder,
  exportAppPackageToGoogleDrive,
  getDriveAccessToken,
  initGoogleDriveAuth,
  listTechnoLabsDriveFiles,
  shareDriveFileForAntigravity,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  uploadBlobToGoogleDrive,
  type AntigravityExportResult,
  type DriveFileItem,
} from "../lib/googleDrive";
import { validateAntigravityShareConfig, type AntigravityShareMode } from "../lib/antigravityShare";
import { renderComprehensiveReportToPdfBlob } from "../lib/pdfGenerator";

interface GoogleDriveVaultProps {
  adminToken?: string;
  masterState: Record<string, unknown> | null;
  onDatabaseRestored?: () => void;
  onStatusMessage?: (msg: string, tone?: "success" | "error" | "info") => void;
}

type PendingConfirmAction =
  | { type: "delete_drive_file" | "restore_drive_backup" | "share_antigravity_file"; file: DriveFileItem }
  | { type: "export_app_antigravity" };

function escapeCsvCellClient(value: unknown): string {
  const s = String(value == null ? "" : value).replace(/\r?\n/g, " ");
  if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function buildInventoryCsvClient(masterState: Record<string, unknown>): string {
  const inv = Array.isArray(masterState.inventory) ? (masterState.inventory as Array<Record<string, unknown>>) : [];
  const header = [
    "الاسم",
    "الشركة",
    "القسم",
    "رقم التشغيلة LOT",
    "تاريخ الصلاحية",
    "الباركود",
    "علب المختبر",
    "كارتردج المختبر",
    "علب المستودع",
  ].map(escapeCsvCellClient).join(",");

  const rows = inv.map((item) =>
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
      .map(escapeCsvCellClient)
      .join(",")
  );
  return `\uFEFF${[header, ...rows].join("\n")}`;
}

function buildAuditCsvClient(masterState: Record<string, unknown>): string {
  const logs = Array.isArray(masterState.auditLogs) ? (masterState.auditLogs as Array<Record<string, unknown>>) : [];
  const header = ["الوقت", "المستخدم", "العملية"].map(escapeCsvCellClient).join(",");
  const rows = logs.map((l) =>
    [l.time || l.created_at || "", l.user || l.user_info || "", l.action || l.text || ""]
      .map(escapeCsvCellClient)
      .join(",")
  );
  return `\uFEFF${[header, ...rows].join("\n")}`;
}

function formatBytes(raw?: string): string {
  const n = Number(raw || 0);
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export const GoogleDriveVault: React.FC<GoogleDriveVaultProps> = ({
  adminToken,
  masterState,
  onDatabaseRestored,
  onStatusMessage,
}) => {
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() => getDriveAccessToken());
  const [folderId, setFolderId] = useState<string | null>(null);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [uploadingLabel, setUploadingLabel] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [shareMode, setShareMode] = useState<AntigravityShareMode>("anyone");
  const [shareEmail, setShareEmail] = useState("");
  const [shareResult, setShareResult] = useState<AntigravityExportResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadDriveFiles = async (token: string) => {
    setLoadingFiles(true);
    setErrorMsg(null);
    try {
      const fId = await ensureTechnoLabsDriveFolder(token);
      setFolderId(fId);
      const list = await listTechnoLabsDriveFiles(token, fId);
      setFiles(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "تعذر الاتصال بـ Google Drive";
      setErrorMsg(msg);
      if (msg.includes("انتهت جلسة")) {
        setAccessToken(null);
      }
    } finally {
      setLoadingFiles(false);
    }
  };

  useEffect(() => {
    const unsub = initGoogleDriveAuth(
      (user, token) => {
        setDriveUser(user);
        setAccessToken(token);
        void loadDriveFiles(token);
      },
      () => {
        setAccessToken(null);
      }
    );
    return () => unsub();
  }, []);

  const handleSignIn = async () => {
    setSigningIn(true);
    setErrorMsg(null);
    try {
      const res = await signInWithGoogleDrive();
      setDriveUser(res.user);
      setAccessToken(res.accessToken);
      onStatusMessage?.("تم ربط حساب Google Drive بنجاح.", "success");
      await loadDriveFiles(res.accessToken);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "تعذر تسجيل الدخول عبر Google";
      setErrorMsg(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutGoogleDrive();
    setDriveUser(null);
    setAccessToken(null);
    setFolderId(null);
    setFiles([]);
    onStatusMessage?.("تم تسجيل الخروج من Google Drive.", "info");
  };

  const saveQuickArtifact = async (kind: "full_json" | "inventory_csv" | "audit_csv" | "accreditation_html") => {
    if (!accessToken) {
      setErrorMsg("يرجى تسجيل الدخول بحساب Google أولاً.");
      return;
    }
    if (!masterState) {
      setErrorMsg("جاري تحميل بيانات المختبر؛ يرجى المحاولة بعد ثوانٍ.");
      return;
    }

    const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 16);
    setErrorMsg(null);

    try {
      const targetFolder = folderId || (await ensureTechnoLabsDriveFolder(accessToken));
      setFolderId(targetFolder);

      let fileName = "";
      let mimeType = "application/json";
      let content: string | Blob = "";

      if (kind === "full_json") {
        setUploadingLabel("جاري رفع النسخة الاحتياطية الشاملة إلى Google Drive...");
        fileName = `TechnoLabs_FullBackup_${stamp}.json`;
        mimeType = "application/json";
        content = JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            source: "TechnoLabs Pro Admin Vault",
            masterState,
          },
          null,
          2
        );
      } else if (kind === "inventory_csv") {
        setUploadingLabel("جاري حفظ ملف جرد المخزون CSV على Google Drive...");
        fileName = `TechnoLabs_Inventory_${stamp}.csv`;
        mimeType = "text/csv;charset=utf-8";
        content = buildInventoryCsvClient(masterState);
      } else if (kind === "audit_csv") {
        setUploadingLabel("جاري حفظ سجل التدقيق CSV على Google Drive...");
        fileName = `TechnoLabs_AuditLog_${stamp}.csv`;
        mimeType = "text/csv;charset=utf-8";
        content = buildAuditCsvClient(masterState);
      } else {
        setUploadingLabel("جاري توليد ورفع ملف الاعتماد والتقرير الشامل بصيغة PDF إلى Google Drive...");
        fileName = `TechnoLabs_Accreditation_Report_${stamp}.pdf`;
        mimeType = "application/pdf";
        const invArr = Array.isArray(masterState.inventory) ? masterState.inventory : [];
        const devArr = Array.isArray(masterState.devices) ? masterState.devices : [];
        const staffArr = Array.isArray(masterState.staff) ? masterState.staff : [];
        const kpiArr = Array.isArray(masterState.kpis) ? masterState.kpis : [];
        const reportsArr = Array.isArray(masterState.comprehensiveReports)
          ? (masterState.comprehensiveReports as Array<{
              title: string;
              period: string;
              summary: string;
              issuedBy: string;
              date: string;
            }>)
          : [];
        content = await renderComprehensiveReportToPdfBlob({
          title: "التقرير الموحد الشامل للاعتماد والجودة (CBAHI / CAP)",
          period: new Date().toLocaleDateString("ar-SA", { month: "long", year: "numeric" }),
          summary:
            "ملف اعتماد شامل مولّد ومؤرشف تلقائياً بصيغة PDF يتضمن إحصائيات المخزون، الأجهزة، طاقم المختبر، ومؤشرات الجودة.",
          issuedBy: "Jamal Asiri (32726) - Admin",
          date: new Date().toLocaleDateString("en-GB"),
          metrics: {
            inventoryTotal: invArr.length,
            devicesTotal: devArr.length,
            staffTotal: staffArr.length,
            kpisTotal: kpiArr.length,
          },
          reportsList: reportsArr,
        });
      }

      const uploaded = await uploadBlobToGoogleDrive(accessToken, {
        fileName,
        mimeType,
        content,
        folderId: targetFolder,
      });

      setFiles((prev) => [uploaded, ...prev.filter((f) => f.id !== uploaded.id)]);
      onStatusMessage?.(`تم حفظ "${uploaded.name}" على Google Drive بنجاح.`, "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "فشل رفع الملف إلى Google Drive";
      setErrorMsg(msg);
      onStatusMessage?.(msg, "error");
    } finally {
      setUploadingLabel(null);
    }
  };

  const handleCustomFileUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const selected = ev.target.files?.[0];
    ev.target.value = "";
    if (!selected || !accessToken) return;

    setUploadingLabel(`جاري رفع "${selected.name}" إلى Google Drive...`);
    setErrorMsg(null);
    try {
      const targetFolder = folderId || (await ensureTechnoLabsDriveFolder(accessToken));
      setFolderId(targetFolder);
      const uploaded = await uploadBlobToGoogleDrive(accessToken, {
        fileName: selected.name,
        mimeType: selected.type || "application/octet-stream",
        content: selected,
        folderId: targetFolder,
      });
      setFiles((prev) => [uploaded, ...prev.filter((f) => f.id !== uploaded.id)]);
      onStatusMessage?.(`تم رفع الملف "${uploaded.name}" وحفظه في Google Drive.`, "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "فشل رفع الملف";
      setErrorMsg(msg);
      onStatusMessage?.(msg, "error");
    } finally {
      setUploadingLabel(null);
    }
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm || !accessToken) return;
    setConfirmBusy(true);
    setErrorMsg(null);
    try {
      if (pendingConfirm.type === "delete_drive_file") {
        await deleteDriveFileById(accessToken, pendingConfirm.file.id);
        setFiles((prev) => prev.filter((f) => f.id !== pendingConfirm.file.id));
        onStatusMessage?.(`تم حذف "${pendingConfirm.file.name}" من Google Drive.`, "info");
      } else if (pendingConfirm.type === "restore_drive_backup") {
        const rawText = await downloadDriveFileText(accessToken, pendingConfirm.file.id);
        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        const stateObj = (parsed.masterState && typeof parsed.masterState === "object"
          ? parsed.masterState
          : parsed) as Record<string, unknown>;
        const res = await fetch("/api/admin/restore-json", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(adminToken ? { "x-admin-token": adminToken } : {}),
          },
          body: JSON.stringify({ masterState: stateObj }),
        });
        const result = await res.json();
        if (!res.ok || !result.success) {
          throw new Error(result.error || "فشل استعادة النسخة الاحتياطية.");
        }
        onStatusMessage?.(`تمت استعادة قاعدة البيانات من "${pendingConfirm.file.name}" ومزامنة جميع الأجهزة فوراً.`, "success");
        onDatabaseRestored?.();
      } else if (pendingConfirm.type === "share_antigravity_file") {
        const check = validateAntigravityShareConfig({ mode: shareMode, collaboratorEmail: shareEmail });
        if (!check.ok) {
          throw new Error(check.error);
        }
        const shared = await shareDriveFileForAntigravity({
          file: pendingConfirm.file,
          shareConfig: { mode: shareMode, collaboratorEmail: shareEmail.trim() },
          token: accessToken,
        });
        setShareResult(shared);
        onStatusMessage?.(`تم تفعيل رابط مشاركة "${pendingConfirm.file.name}" لـ Antigravity بنجاح.`, "success");
      } else if (pendingConfirm.type === "export_app_antigravity") {
        const check = validateAntigravityShareConfig({ mode: shareMode, collaboratorEmail: shareEmail });
        if (!check.ok) {
          throw new Error(check.error);
        }
        const exported = await exportAppPackageToGoogleDrive({
          shareConfig: { mode: shareMode, collaboratorEmail: shareEmail.trim() },
          autoSignIn: true,
        });
        setFiles((prev) => [exported.file, ...prev.filter((f) => f.id !== exported.file.id)]);
        setShareResult(exported);
        onStatusMessage?.(`تم تصدير التطبيق "${exported.file.name}" على Drive ومشاركته مع Antigravity بنجاح.`, "success");
      }
      setPendingConfirm(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "تعذر تنفيذ العملية";
      setErrorMsg(msg);
      onStatusMessage?.(msg, "error");
    } finally {
      setConfirmBusy(false);
    }
  };

  const filteredFiles = files.filter((f) =>
    !searchQuery.trim() || f.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  return (
    <div className="theme-adaptive-workspace space-y-6" dir="rtl">
      {/* Connection Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-slate-900">
            <Cloud className="w-5 h-5 text-sky-600 shrink-0" aria-hidden="true" />
            <h2 className="text-base font-bold">مخزن الملفات والنسخ الاحتياطي — Google Drive</h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            احفظ النسخ الاحتياطية لقاعدة بيانات المختبر، جرد الكواشف CSV، تقارير الاعتماد، وأي ملفات PDF أو صور مباشرة في مجلد{" "}
            <span className="font-semibold text-slate-800">TechnoLabs Pro - Lab Archive</span> على حسابك في Google Drive.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {accessToken ? (
            <div className="flex items-center gap-3">
              <div className="text-left">
                <p className="text-xs font-semibold text-slate-900">{driveUser?.displayName || "حساب Google متصل"}</p>
                <p className="text-[11px] text-emerald-700 font-medium">{driveUser?.email || "متصل بـ Google Drive"}</p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>فصل الحساب</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={signingIn}
              className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>{signingIn ? "جاري الاتصال بحساب Google..." : "Sign in with Google"}</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* One-Click Save Actions Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => saveQuickArtifact("full_json")}
          disabled={!accessToken || Boolean(uploadingLabel)}
          className="text-right p-4 rounded-xl border border-slate-200 bg-white hover:border-sky-400 hover:bg-sky-50/40 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <FileArchive className="w-5 h-5 text-sky-600 mb-2" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-900">حفظ نسخة شاملة (JSON)</p>
          <p className="text-xs text-slate-500 mt-1">كامل بيانات المختبر والموظفين والأجهزة قابلة للاستعادة.</p>
        </button>

        <button
          type="button"
          onClick={() => saveQuickArtifact("inventory_csv")}
          disabled={!accessToken || Boolean(uploadingLabel)}
          className="text-right p-4 rounded-xl border border-slate-200 bg-white hover:border-emerald-400 hover:bg-emerald-50/40 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <FileSpreadsheet className="w-5 h-5 text-emerald-600 mb-2" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-900">حفظ جرد المخزون (CSV)</p>
          <p className="text-xs text-slate-500 mt-1">جدول Excel عربي جاهز بالصلاحيات والتشغيلات والأرصدة.</p>
        </button>

        <button
          type="button"
          onClick={() => saveQuickArtifact("accreditation_html")}
          disabled={!accessToken || Boolean(uploadingLabel)}
          className="text-right p-4 rounded-xl border border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/40 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <FileText className="w-5 h-5 text-indigo-600 mb-2" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-900">أرشفة التقرير الشامل (PDF)</p>
          <p className="text-xs text-slate-500 mt-1">توليد ورفع تقرير CBAHI الشامل بصيغة PDF تلقائياً على Drive.</p>
        </button>

        <button
          type="button"
          onClick={() => setPendingConfirm({ type: "export_app_antigravity" })}
          disabled={!accessToken || Boolean(uploadingLabel)}
          className="text-right p-4 rounded-xl border border-sky-200 bg-sky-50/60 hover:border-sky-500 hover:bg-sky-50 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <Share2 className="w-5 h-5 text-sky-700 mb-2" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-900">تصدير التطبيق لـ Antigravity</p>
          <p className="text-xs text-slate-600 mt-1">تجميع المشروع في ZIP نظيف ورفعه على Drive مع رابط مشاركة.</p>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={!accessToken || Boolean(uploadingLabel)}
          className="text-right p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:border-sky-500 hover:bg-sky-50/50 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <Upload className="w-5 h-5 text-slate-700 mb-2" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-900">رفع أي ملف من جهازك</p>
          <p className="text-xs text-slate-500 mt-1">PDF، سياسات، شهادات معايرة، صور، أو ملفات Excel.</p>
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleCustomFileUpload}
            className="hidden"
            aria-label="رفع ملف مخصص إلى Google Drive"
          />
        </button>
      </div>

      {uploadingLabel && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-semibold text-sky-900 flex items-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
          <span>{uploadingLabel}</span>
        </div>
      )}

      {shareResult && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-emerald-950">
              جاهز للمشاركة مع Antigravity: {shareResult.file.name}
            </div>
            <div className="flex items-center gap-2">
              <a
                href={shareResult.viewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold hover:bg-emerald-800"
              >
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                <span>فتح في Drive</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(shareResult.handoffPrompt);
                  onStatusMessage?.("تم نسخ حزمة مشاركة Antigravity إلى الحافظة.", "success");
                }}
                className="px-2.5 py-1 rounded border border-emerald-300 bg-white text-emerald-900 font-semibold hover:bg-emerald-100 cursor-pointer"
              >
                نسخ حزمة Antigravity
              </button>
            </div>
          </div>
          <p className="text-emerald-900">{shareResult.shareSummary}</p>
        </div>
      )}

      {/* Saved Files Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-slate-600" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">الملفات المحفوظة في مجلد TechnoLabs على Drive</h3>
            <span className="text-xs text-slate-500 tabular-nums">· {filteredFiles.length} ملف</span>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم الملف..."
              aria-label="بحث في ملفات Google Drive"
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500 w-48"
            />
            <button
              type="button"
              onClick={() => accessToken && loadDriveFiles(accessToken)}
              disabled={!accessToken || loadingFiles}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? "animate-spin" : ""}`} aria-hidden="true" />
              <span>تحديث</span>
            </button>
          </div>
        </div>

        {!accessToken ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700">قم بتسجيل الدخول عبر حساب Google لعرض وحفظ ملفاتك على Drive</p>
            <p className="text-xs text-slate-500">
              يصل التطبيق فقط إلى الملفات التي تنشئها وترفعها من داخل TechnoLabs حفاظاً على خصوصية ملفاتك الأخرى.
            </p>
          </div>
        ) : loadingFiles ? (
          <div className="p-8 text-center text-xs text-slate-500">جاري تحميل قائمة ملفات Google Drive...</div>
        ) : filteredFiles.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700">لا توجد ملفات محفوظة في مجلد TechnoLabs بعد</p>
            <p className="text-xs text-slate-500">اضغط على أحد أزرار الحفظ أعلاه لإنشاء أول نسخة احتياطية أو رفع ملفاتك.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead className="bg-slate-200/90 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                <tr>
                  <th className="py-3 px-4 font-extrabold">اسم الملف</th>
                  <th className="py-3 px-4 font-extrabold">الحجم</th>
                  <th className="py-3 px-4 font-extrabold">آخر تحديث</th>
                  <th className="py-3 px-4 font-extrabold text-left">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80">
                {filteredFiles.map((file) => {
                  const isJsonBackup = file.name.toLowerCase().endsWith(".json");
                  return (
                    <tr key={file.id} className="bg-white dark:bg-slate-900 even:bg-slate-50/90 dark:even:bg-slate-800/45 hover:bg-sky-50/80 dark:hover:bg-sky-950/45 transition-colors">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{file.name}</td>
                      <td className="py-2.5 px-4 text-slate-600 tabular-nums">{formatBytes(file.size)}</td>
                      <td className="py-2.5 px-4 text-slate-600 tabular-nums">
                        {file.modifiedTime ? new Date(file.modifiedTime).toLocaleString("en-GB") : "—"}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center justify-end gap-2">
                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 font-medium whitespace-nowrap"
                            >
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              <span>فتح في Drive</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setPendingConfirm({ type: "share_antigravity_file", file })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <Share2 className="w-3 h-3" aria-hidden="true" />
                            <span>مشاركة لـ Antigravity</span>
                          </button>
                          {isJsonBackup && (
                            <button
                              type="button"
                              onClick={() => setPendingConfirm({ type: "restore_drive_backup", file })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <RotateCcw className="w-3 h-3" aria-hidden="true" />
                              <span>استعادة</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPendingConfirm({ type: "delete_drive_file", file })}
                            aria-label={`حذف الملف ${file.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            <span>حذف</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Mandatory Explicit Confirmation Modal for Destructive / Mutating Drive Operations */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="driveConfirmTitle"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <ShieldAlert
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  pendingConfirm.type === "delete_drive_file" ? "text-red-600" : "text-sky-600"
                }`}
                aria-hidden="true"
              />
              <div className="space-y-1.5 flex-1">
                <h3 id="driveConfirmTitle" className="text-sm font-bold text-slate-900">
                  {pendingConfirm.type === "delete_drive_file"
                    ? "تأكيد حذف الملف من Google Drive"
                    : pendingConfirm.type === "restore_drive_backup"
                      ? "تأكيد استعادة قاعدة البيانات من Google Drive"
                      : pendingConfirm.type === "share_antigravity_file"
                        ? "تأكيد مشاركة الملف مع Antigravity"
                        : "تأكيد تصدير ملفات التطبيق إلى Google Drive و Antigravity"}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {pendingConfirm.type === "delete_drive_file"
                    ? `هل أنت متأكد من حذف الملف "${pendingConfirm.file.name}" نهائياً من Google Drive؟ لا يمكن التراجع عن هذا الإجراء.`
                    : pendingConfirm.type === "restore_drive_backup"
                      ? `سيتم استبدال بيانات المختبر الحالية بمحتوى النسخة الاحتياطية "${pendingConfirm.file.name}" (مع حفظ نسخة أمان تلقائية على الخادم قبل الاستعادة).`
                      : pendingConfirm.type === "share_antigravity_file"
                        ? `سيتم تفعيل صلاحية القراءة فقط للملف "${pendingConfirm.file.name}" على Google Drive وإعداد رابط Antigravity.`
                        : "سيتم تجميع ملفات التطبيق النظيفة (بدون .env أو قواعد البيانات المحلية) في حزمة ZIP مع ANTIGRAVITY_HANDOFF.md ورفعها إلى Drive وتفعيل المشاركة."}
                </p>
              </div>
            </div>

            {(pendingConfirm.type === "share_antigravity_file" ||
              pendingConfirm.type === "export_app_antigravity") && (
              <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="vault-share-mode"
                    checked={shareMode === "anyone"}
                    onChange={() => setShareMode("anyone")}
                  />
                  <span className="font-semibold text-slate-800">أي شخص لديه الرابط (قراءة فقط)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="vault-share-mode"
                    checked={shareMode === "user"}
                    onChange={() => setShareMode("user")}
                  />
                  <span className="font-semibold text-slate-800">مشاركة خاصة مع بريد إلكتروني محدّد</span>
                </label>
                {shareMode === "user" && (
                  <input
                    type="email"
                    dir="ltr"
                    value={shareEmail}
                    onChange={(e) => setShareEmail(e.target.value)}
                    placeholder="collaborator@gmail.com"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                  />
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                disabled={confirmBusy}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={executeConfirmedAction}
                disabled={confirmBusy}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold cursor-pointer ${
                  pendingConfirm.type === "delete_drive_file"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-sky-600 hover:bg-sky-700"
                }`}
              >
                {confirmBusy
                  ? "جاري التنفيذ..."
                  : pendingConfirm.type === "delete_drive_file"
                    ? "تأكيد الحذف"
                    : pendingConfirm.type === "restore_drive_backup"
                      ? "تأكيد الاستعادة"
                      : "تأكيد والمشاركة"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
