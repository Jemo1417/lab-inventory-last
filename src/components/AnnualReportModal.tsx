import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  CloudUpload,
  Download,
  ExternalLink,
  FileBarChart2,
  FileSpreadsheet,
  Loader2,
  LogOut,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  buildAnnualReportCsv,
  buildAnnualReportData,
  buildAnnualReportHtml,
  type AnnualReportData,
} from "../lib/annualReport";
import {
  getDriveConnectionInfo,
  initGoogleDriveAuth,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  uploadPdfBlobToLabDrive,
} from "../lib/googleDrive";
import {
  buildLabReportPdfFilename,
  renderComprehensiveReportToPdfBlob,
} from "../lib/pdfGenerator";

interface AnnualReportModalProps {
  open: boolean;
  masterState: Record<string, unknown> | null;
  generatedBy: string;
  onClose: () => void;
  onReportGenerated?: (report: AnnualReportData, format: "html" | "csv" | "pdf") => void;
}

function triggerFileDownload(content: string | Blob, mimeType: string, filename: string) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export const AnnualReportModal: React.FC<AnnualReportModalProps> = ({
  open,
  masterState,
  generatedBy,
  onClose,
  onReportGenerated,
}) => {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [customTitle, setCustomTitle] = useState<string>("");
  const [executiveNotes, setExecutiveNotes] = useState<string>("");
  const [driveState, setDriveState] = useState(() => getDriveConnectionInfo());
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [uploadingDrivePdf, setUploadingDrivePdf] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [lastGenerated, setLastGenerated] = useState<{
    format: "html" | "csv" | "pdf";
    seal: string;
    year: number;
    at: string;
    driveFileName?: string;
    driveLink?: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setDriveState(getDriveConnectionInfo());
    const unsub = initGoogleDriveAuth(
      () => setDriveState(getDriveConnectionInfo()),
      () => setDriveState(getDriveConnectionInfo())
    );
    return () => unsub();
  }, [open]);

  const reportData = useMemo(
    () =>
      buildAnnualReportData(masterState, {
        year: selectedYear,
        title: customTitle,
        notes: executiveNotes,
        generatedBy,
      }),
    [masterState, selectedYear, customTitle, executiveNotes, generatedBy]
  );

  if (!open) return null;

  const yearChoices = [currentYear, currentYear - 1, currentYear - 2];

  const handleConnectDrive = async () => {
    setConnectingDrive(true);
    setDriveError(null);
    try {
      await signInWithGoogleDrive();
      setDriveState(getDriveConnectionInfo());
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : "تعذر ربط حساب Google Drive للمختبر.");
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleDisconnectDrive = async () => {
    await signOutGoogleDrive();
    setDriveState(getDriveConnectionInfo());
  };

  const handleDownloadHtml = () => {
    const html = buildAnnualReportHtml(reportData);
    triggerFileDownload(
      html,
      "text/html;charset=utf-8;",
      `TechnoLabs_Annual_Report_${reportData.year}.html`
    );
    setLastGenerated({
      format: "html",
      seal: reportData.verificationSeal,
      year: reportData.year,
      at: new Date().toLocaleTimeString("en-GB"),
    });
    onReportGenerated?.(reportData, "html");
  };

  const handleDownloadCsv = () => {
    const csv = buildAnnualReportCsv(reportData);
    triggerFileDownload(
      csv,
      "text/csv;charset=utf-8;",
      `TechnoLabs_Annual_Summary_${reportData.year}.csv`
    );
    setLastGenerated({
      format: "csv",
      seal: reportData.verificationSeal,
      year: reportData.year,
      at: new Date().toLocaleTimeString("en-GB"),
    });
    onReportGenerated?.(reportData, "csv");
  };

  const handleSavePdfToDrive = async () => {
    setUploadingDrivePdf(true);
    setDriveError(null);
    try {
      const pdfBlob = await renderComprehensiveReportToPdfBlob({
        title: reportData.title,
        period: `السنة التقريرية ${reportData.year}`,
        summary:
          reportData.notes ||
          `تقرير سنوي شامل لمؤشرات الجودة والمخزون والأجهزة وسلامة المختبر لعام ${reportData.year} وفق معايير CBAHI / CAP.`,
        issuedBy: reportData.generatedBy,
        date: reportData.generatedAtDisplay,
        hospitalName: reportData.hospitalName,
        verificationSeal: reportData.verificationSeal,
        metrics: {
          complianceScore: reportData.annualComplianceScore,
          staffTotal: reportData.staffTotal,
          inventoryTotal: reportData.inventoryTotal,
          devicesTotal: reportData.devicesTotal,
          kpisTotal: reportData.kpisTotal,
          capaClosureRate: reportData.capaClosureRatePercent,
          criticalStockCount: reportData.criticalStockCount,
          handoversTotal: reportData.handoversTotal,
        },
      });

      const fileName = buildLabReportPdfFilename(reportData.title, reportData.year);
      const uploaded = await uploadPdfBlobToLabDrive({
        fileName,
        pdfBlob,
        autoSignIn: true,
      });

      setDriveState(getDriveConnectionInfo());
      setLastGenerated({
        format: "pdf",
        seal: reportData.verificationSeal,
        year: reportData.year,
        at: new Date().toLocaleTimeString("en-GB"),
        driveFileName: uploaded.file.name,
        driveLink: uploaded.file.webViewLink,
      });
      onReportGenerated?.(reportData, "pdf");
    } catch (err) {
      setDriveError(
        err instanceof Error ? err.message : "تعذر رفع التقرير السنوي بصيغة PDF إلى Google Drive."
      );
    } finally {
      setUploadingDrivePdf(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="annualReportModalTitle"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      dir="rtl"
    >
      <div className="theme-adaptive-workspace w-full max-w-2xl rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
              <FileBarChart2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="annualReportModalTitle" className="text-sm font-extrabold text-slate-900">
                توليد التقرير السنوي الشامل للمختبر
              </h2>
              <p className="text-[11px] text-slate-500">
                متاح فقط لحاملي صلاحية إدارة التقارير السنوية (annual_reports_mgmt)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة التقرير السنوي"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Lab Google Drive Connection Bar */}
          <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <Cloud className="w-4 h-4 text-sky-700 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-bold text-slate-900">
                  {driveState.connected
                    ? `Google Drive متصل: ${driveState.email || driveState.displayName || "حساب المختبر"}`
                    : "ربط حساب Google Drive للمختبر لحفظ التقارير بصيغة PDF"}
                </p>
                <p className="text-[11px] text-slate-600">
                  مجلد الحفظ التلقائي: <span className="font-semibold">{driveState.folderName}</span>
                </p>
              </div>
            </div>

            {driveState.connected ? (
              <button
                type="button"
                onClick={handleDisconnectDrive}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>فصل الحساب</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectDrive}
                disabled={connectingDrive}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[11px] font-semibold shadow-2xs cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                <span>{connectingDrive ? "جاري الربط..." : "Sign in with Google"}</span>
              </button>
            )}
          </div>

          {driveError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-center gap-2"
            >
              <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{driveError}</span>
            </div>
          )}

          {/* Year & Metadata Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700">السنة التقريرية</span>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                aria-label="السنة التقريرية"
                className="w-full px-3 py-2 text-xs font-bold rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500 tabular-nums"
              >
                {yearChoices.map((y) => (
                  <option key={y} value={y}>
                    السنة المالية / السريرية {y}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-semibold text-slate-700">عنوان التقرير (اختياري)</span>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={`التقرير السنوي الشامل لإدارة المختبر — عام ${selectedYear}`}
                aria-label="عنوان التقرير السنوي"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500"
              />
            </label>
          </div>

          {/* Live Annual Executive Metrics Preview */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">مؤشر الامتثال السنوي</p>
              <p className="text-xl font-extrabold text-emerald-700 mt-0.5 tabular-nums">
                {reportData.annualComplianceScore}%
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">طاقم المختبر</p>
              <p className="text-xl font-extrabold text-slate-900 mt-0.5 tabular-nums">
                {reportData.staffTotal}
              </p>
              <p className="text-[10px] text-slate-500 tabular-nums">
                تراخيص تنتهي قريباً: {reportData.expiringLicensesCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">المخزون والأجهزة</p>
              <p className="text-xl font-extrabold text-slate-900 mt-0.5 tabular-nums">
                {reportData.inventoryTotal} / {reportData.devicesTotal}
              </p>
              <p className="text-[10px] text-slate-500 tabular-nums">
                حرجة: {reportData.criticalStockCount} · قرب انتهاء: {reportData.expiringSoonCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">إغلاق خطط CAPA</p>
              <p className="text-xl font-extrabold text-sky-700 mt-0.5 tabular-nums">
                {reportData.capaClosureRatePercent}%
              </p>
              <p className="text-[10px] text-slate-500 tabular-nums">
                مغلقة: {reportData.closedCapaCount} · مفتوحة: {reportData.openCapaCount}
              </p>
            </div>
          </div>

          {/* Operational Breakdown */}
          <div className="rounded-lg border border-slate-200 divide-y divide-slate-100 text-xs">
            <div className="px-3.5 py-2 flex items-center justify-between">
              <span className="text-slate-600">سجل النتائج الحرجة وتسليم الشفتات</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {reportData.criticalResultsTotal} نتيجة حرجة · {reportData.handoversTotal} تسليم (
                {reportData.handoversWithPhotosCount} بالصور)
              </span>
            </div>
            <div className="px-3.5 py-2 flex items-center justify-between">
              <span className="text-slate-600">سجلات التدقيق الموثقة (Audit Trail)</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {reportData.auditLogsCount} عملية
              </span>
            </div>
            <div className="px-3.5 py-2 flex items-center justify-between">
              <span className="text-slate-600">ختم التحقق الرقمي للتقرير</span>
              <span className="font-mono font-bold text-slate-800" dir="ltr">
                {reportData.verificationSeal}
              </span>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700">توصيات وملاحظات الإدارة التنفيذية</span>
            <textarea
              rows={2}
              value={executiveNotes}
              onChange={(e) => setExecutiveNotes(e.target.value)}
              placeholder="أضف ملخص الإنجازات السنوية أو توصيات الاعتماد (CBAHI / CAP)..."
              aria-label="توصيات وملاحظات الإدارة التنفيذية"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500 resize-none"
            />
          </label>

          {lastGenerated && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>
                  {lastGenerated.format === "pdf"
                    ? `تم رفع التقرير بصيغة PDF إلى Google Drive (${lastGenerated.driveFileName || ""}) الساعة ${lastGenerated.at}`
                    : `تم توليد التقرير السنوي لعام ${lastGenerated.year} بصيغة ${lastGenerated.format.toUpperCase()} الساعة ${lastGenerated.at}`}
                  {" · "}
                  <span className="font-mono" dir="ltr">
                    {lastGenerated.seal}
                  </span>
                </span>
              </div>
              {lastGenerated.driveLink && (
                <a
                  href={lastGenerated.driveLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-emerald-300 text-emerald-800 font-semibold hover:bg-emerald-100 whitespace-nowrap"
                >
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  <span>فتح في Drive</span>
                </a>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            إغلاق
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
              <span>تصدير CSV</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>توليد وتنزيل التقرير السنوي</span>
            </button>
            <button
              type="button"
              data-testid="save-annual-report-drive-btn"
              disabled={uploadingDrivePdf}
              onClick={handleSavePdfToDrive}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {uploadingDrivePdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{uploadingDrivePdf ? "جاري رفع PDF..." : "حفظ التقرير إلى Drive"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
