import React, { useEffect, useState } from "react";
import {
  Check,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  Globe,
  Loader2,
  Share2,
  ShieldCheck,
} from "lucide-react";
import {
  exportAppPackageToGoogleDrive,
  fetchCleanAppZipPackage,
  type AntigravityExportResult,
} from "../lib/googleDrive";
import {
  DEFAULT_APP_URLS,
  validateAntigravityShareConfig,
  type AntigravityShareMode,
} from "../lib/antigravityShare";
import type { WorkspaceAppKey } from "../lib/firestoreValidation";

interface ManifestSummary {
  archiveName: string;
  fileCount: number;
  rawBytes: number;
  zipBytes: number;
  excludedCount: number;
  excludedRules: string[];
}

interface AntigravityDrivePanelProps {
  hasGoogleAuth: boolean;
  onRequestGoogleSignIn?: () => Promise<void>;
  onSaveFirestoreLink?: (
    workspaceApp: WorkspaceAppKey,
    resourceId: string,
    title: string,
    url: string,
    notes?: string
  ) => Promise<void>;
  onSuccess?: (message: string) => void;
  onError?: (message: string) => void;
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AntigravityDrivePanel: React.FC<AntigravityDrivePanelProps> = ({
  hasGoogleAuth,
  onRequestGoogleSignIn,
  onSaveFirestoreLink,
  onSuccess,
  onError,
}) => {
  const [manifest, setManifest] = useState<ManifestSummary | null>(null);
  const [shareMode, setShareMode] = useState<AntigravityShareMode>("anyone");
  const [collaboratorEmail, setCollaboratorEmail] = useState("");
  const [saveToFirestore, setSaveToFirestore] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busyExport, setBusyExport] = useState(false);
  const [busyLocalZip, setBusyLocalZip] = useState(false);
  const [result, setResult] = useState<AntigravityExportResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/devops/export-manifest", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && data.ok) {
          setManifest({
            archiveName: data.archiveName,
            fileCount: data.fileCount,
            rawBytes: data.rawBytes,
            zipBytes: data.zipBytes,
            excludedCount: data.excludedCount,
            excludedRules: Array.isArray(data.excludedRules) ? data.excludedRules : [],
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      onError?.("تعذر النسخ التلقائي إلى الحافظة.");
    }
  };

  const handleLocalDownload = async () => {
    setBusyLocalZip(true);
    try {
      const { blob, fileName } = await fetchCleanAppZipPackage();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onSuccess?.(`تم تحميل حزمة التطبيق النظيفة (${fileName}) إلى جهازك بنجاح.`);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "تعذر تحميل حزمة التطبيق.");
    } finally {
      setBusyLocalZip(false);
    }
  };

  const requestExportToDrive = () => {
    const validation = validateAntigravityShareConfig({
      mode: shareMode,
      collaboratorEmail,
    });
    if (!validation.ok) {
      onError?.(validation.error);
      return;
    }
    setConfirmOpen(true);
  };

  const executeConfirmedDriveExport = async () => {
    setBusyExport(true);
    try {
      const exported = await exportAppPackageToGoogleDrive({
        shareConfig: {
          mode: shareMode,
          collaboratorEmail: shareMode === "user" ? collaboratorEmail.trim() : undefined,
        },
        autoSignIn: true,
      });

      setResult(exported);
      setConfirmOpen(false);

      if (saveToFirestore && onSaveFirestoreLink && exported.file.id) {
        await onSaveFirestoreLink(
          "drive",
          exported.file.id,
          `حزمة التطبيق (Antigravity): ${exported.file.name}`,
          exported.viewUrl,
          exported.shareSummary
        );
      }

      onSuccess?.(
        `تم رفع "${exported.file.name}" إلى Google Drive وتجهيز رابط المشاركة لـ Antigravity بنجاح.`
      );
    } catch (err) {
      setConfirmOpen(false);
      onError?.(err instanceof Error ? err.message : "فشل تصدير التطبيق إلى Google Drive.");
    } finally {
      setBusyExport(false);
    }
  };

  const liveBrowserUrl =
    typeof window !== "undefined" &&
    window.location?.origin &&
    !window.location.origin.includes("localhost")
      ? window.location.origin
      : DEFAULT_APP_URLS.sharedAppUrl;

  return (
    <div className="space-y-5" dir="rtl">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-slate-900">
              <CloudUpload className="w-5 h-5 text-sky-700 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-bold">
                تصدير ملفات التطبيق إلى Google Drive ومشاركتها مع Antigravity
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
              يُجمّع النظام كامل ملفات المصدر وإعدادات Cloudflare و GitHub مع ملف دليل{" "}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px]">
                ANTIGRAVITY_HANDOFF.md
              </code>{" "}
              في حزمة ZIP نظيفة خالية تماماً من المفاتيح السرية (يُستبعد <code>.env</code> و{" "}
              <code>.data/</code> و <code>node_modules/</code> تلقائياً)، ثم يرفعها إلى Google Drive
              ويُنشئ رابط مشاركة جاهزاً للفتح في Antigravity.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyLocalZip}
              onClick={() => void handleLocalDownload()}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {busyLocalZip ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>تنزيل ZIP مباشرة</span>
            </button>

            <button
              type="button"
              disabled={busyExport}
              onClick={requestExportToDrive}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تصدير إلى Google Drive ومشاركة لـ Antigravity</span>
            </button>
          </div>
        </div>

        {/* Clean Bundle Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">الملفات المشمولة النظيفة</div>
            <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
              {manifest ? `${manifest.fileCount} ملف مصدر وإعداد` : "جاري الفحص..."}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-slate-500">حجم حزمة ZIP المضغوطة</div>
            <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
              {manifest ? formatSize(manifest.zipBytes) : "—"}
            </div>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-emerald-800 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>حماية الأسرار مفعّلة</span>
            </div>
            <div className="text-xs font-semibold text-emerald-950 mt-0.5">
              استبعاد تلقائي لـ .env و قواعد البيانات المحلية
            </div>
          </div>
        </div>

        {/* Share Scope Configuration */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-slate-100">
          <div className="lg:col-span-6 space-y-2">
            <span className="block text-xs font-bold text-slate-800">صلاحية مشاركة Google Drive لـ Antigravity</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label
                className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition ${
                  shareMode === "anyone"
                    ? "border-sky-600 bg-sky-50/60"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="antigravity-share-mode"
                  checked={shareMode === "anyone"}
                  onChange={() => setShareMode("anyone")}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <div className="font-bold text-slate-900">مشاركة بالرابط (قراءة فقط)</div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    رابط مباشر لـ Antigravity أو فريق العمل.
                  </div>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition ${
                  shareMode === "user"
                    ? "border-sky-600 bg-sky-50/60"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="antigravity-share-mode"
                  checked={shareMode === "user"}
                  onChange={() => setShareMode("user")}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <div className="font-bold text-slate-900">حساب محدّد بالبريد</div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    دعوة بريد Google / Antigravity معيّن فقط.
                  </div>
                </div>
              </label>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-2.5">
            {shareMode === "user" ? (
              <div className="space-y-1">
                <label
                  htmlFor="antigravity-collab-email"
                  className="block text-xs font-bold text-slate-800"
                >
                  البريد الإلكتروني للمتعاون / حساب Antigravity المستهدف
                </label>
                <input
                  id="antigravity-collab-email"
                  type="email"
                  dir="ltr"
                  value={collaboratorEmail}
                  onChange={(e) => setCollaboratorEmail(e.target.value)}
                  placeholder="example@gmail.com"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs font-mono text-slate-900"
                />
              </div>
            ) : (
              <div className="space-y-1">
                <span className="block text-xs font-bold text-slate-800">المجلد الوجهة في Google Drive</span>
                <div className="h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 flex items-center gap-2 text-xs text-slate-700 font-medium">
                  <FileArchive className="w-4 h-4 text-sky-700 shrink-0" aria-hidden="true" />
                  <bdi dir="ltr">TechnoLabs Pro - Lab Archive</bdi>
                </div>
              </div>
            )}

            {onSaveFirestoreLink && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={saveToFirestore}
                  onChange={(e) => setSaveToFirestore(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>حفظ رابط الحزمة تلقائياً في سجل روابط Cloud Firestore</span>
              </label>
            )}
          </div>
        </div>

        {!hasGoogleAuth && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              يعمل تفويض Google Drive مباشرة من متصفحك؛ سيُطلب منك تسجيل الدخول بحساب Google عند الضغط على زر التصدير.
            </span>
            {onRequestGoogleSignIn && (
              <button
                type="button"
                onClick={() => void onRequestGoogleSignIn()}
                className="px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-bold hover:bg-amber-800 cursor-pointer shrink-0"
              >
                ربط حساب Google الآن
              </button>
            )}
          </div>
        )}
      </div>

      {/* Live App & Antigravity Handoff Links Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-slate-900">
            <Globe className="w-4 h-4 text-sky-700 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-bold">روابط التطبيق المباشرة للمشاركة</h3>
          </div>
          <div className="space-y-2 text-xs">
            {[
              { id: "shared", label: "رابط المشاركة العام (AI Studio)", url: liveBrowserUrl },
              { id: "domain", label: "رابط الدومين المخصّص (Cloudflare)", url: DEFAULT_APP_URLS.customDomainUrl },
              { id: "pages", label: "رابط Cloudflare Pages", url: DEFAULT_APP_URLS.pagesUrl },
            ].map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-500">{item.label}</div>
                  <div className="font-mono text-slate-900 truncate" dir="ltr">
                    {item.url}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void copyText(item.id, item.url)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    {copiedKey === item.id ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedKey === item.id ? "نُسخ" : "نسخ"}</span>
                  </button>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`فتح ${item.label}`}
                    className="p-1.5 rounded border border-slate-300 bg-white text-sky-700 hover:bg-sky-50"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Exported Drive & Antigravity Handoff Result */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">ملخص المشاركة لـ Antigravity و Google Drive</h3>
          {!result ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-5 text-xs text-slate-600 space-y-1.5">
              <p className="font-semibold text-slate-800">جاهز للتصدير والمشاركة</p>
              <p>
                اضغط <strong>"تصدير إلى Google Drive ومشاركة لـ Antigravity"</strong> لرفع الحزمة وإنشاء رابط Drive وحزمة تعليمات Antigravity جاهزة للنسخ هنا مباشرة.
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-emerald-950 truncate">{result.file.name}</span>
                  <span className="text-[11px] font-semibold text-emerald-800 shrink-0">
                    {formatSize(result.zipBytes)}
                  </span>
                </div>
                <div className="text-[11px] text-emerald-900">{result.shareSummary}</div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={result.viewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-700 text-white font-semibold hover:bg-emerald-800"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>فتح الحزمة في Drive</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void copyText("driveView", result.viewUrl)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-emerald-300 bg-white text-emerald-900 font-semibold hover:bg-emerald-100 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedKey === "driveView" ? "تم نسخ الرابط" : "نسخ رابط Drive"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText("handoff", result.handoffPrompt)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-sky-300 bg-sky-50 text-sky-900 font-bold hover:bg-sky-100 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>
                      {copiedKey === "handoff" ? "تم نسخ برومبت Antigravity" : "نسخ حزمة Antigravity كاملة"}
                    </span>
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="antigravity-handoff-preview" className="block text-[11px] font-semibold text-slate-600">
                  نص المشاركة الجاهز للصق في Antigravity:
                </label>
                <textarea
                  id="antigravity-handoff-preview"
                  readOnly
                  rows={5}
                  dir="ltr"
                  value={result.handoffPrompt}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] font-mono text-slate-800"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Modal Required Before Uploading & Updating Drive Sharing Permissions */}
      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="antigravity-drive-confirm-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-5 space-y-4 shadow-xl">
            <h3 id="antigravity-drive-confirm-title" className="text-base font-bold text-slate-900">
              تأكيد التصدير إلى Google Drive والمشاركة مع Antigravity
            </h3>
            <div className="text-xs text-slate-700 space-y-2 leading-relaxed">
              <p>سيتم تنفيذ الخطوات التالية على حسابك في Google بعد موافقتك:</p>
              <ul className="list-disc pr-5 space-y-1">
                <li>
                  تجميع ملفات التطبيق النظيفة ({manifest ? `${manifest.fileCount} ملفاً` : "ملفات المشروع وإعدادات Cloudflare و GitHub"}) في أرشيف ZIP واحد مع ملف{" "}
                  <code>ANTIGRAVITY_HANDOFF.md</code>.
                </li>
                <li>
                  استبعاد الأسرار وملفات <code>.env</code> وقواعد البيانات المحلية (<code>.data/</code>,{" "}
                  <code>node_modules/</code>) بالكامل قبل الرفع.
                </li>
                <li>
                  رفع الأرشيف إلى مجلد <strong>TechnoLabs Pro - Lab Archive</strong> في Google Drive.
                </li>
                <li>
                  تطبيق صلاحية المشاركة:{" "}
                  <strong>
                    {shareMode === "anyone"
                      ? "أي شخص لديه الرابط (قراءة فقط)"
                      : `حساب محدّد (${collaboratorEmail.trim()}) للقراءة فقط`}
                  </strong>
                  .
                </li>
              </ul>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={busyExport}
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busyExport}
                onClick={() => void executeConfirmedDriveExport()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {busyExport && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{busyExport ? "جاري الرفع والمشاركة..." : "تأكيد الرفع والمشاركة"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
