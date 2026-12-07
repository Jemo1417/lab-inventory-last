import React, { useEffect, useRef } from "react";
import { ArrowLeft, BarChart3, CheckCircle2, ClipboardCheck, FlaskConical, PackageCheck, X } from "lucide-react";
import {
  WELCOME_FEATURE_HIGHLIGHTS,
  buildPersonalizedWelcomeGreeting,
  type WelcomeFeatureTabId,
} from "../lib/welcomeOnboarding";

export interface WelcomeOverlayProps {
  open: boolean;
  userName?: string;
  onDismiss: () => void;
  onSelectFeature?: (tabId: WelcomeFeatureTabId) => void;
}

const FEATURE_ICONS: Record<WelcomeFeatureTabId, React.ComponentType<{ className?: string }>> = {
  technolabs: FlaskConical,
  inventory: PackageCheck,
  lot: ClipboardCheck,
  kpi: BarChart3,
};

export const WelcomeOverlay: React.FC<WelcomeOverlayProps> = ({
  open,
  userName,
  onDismiss,
  onSelectFeature,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    dialogRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onDismiss();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onDismiss]);

  if (!open) return null;

  const { headline } = buildPersonalizedWelcomeGreeting(userName);

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-overlay-title"
      aria-describedby="welcome-overlay-desc"
      data-testid="welcome-overlay"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-6 overflow-y-auto"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="mobile-sheet-enter relative w-full max-w-3xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden sm:my-auto max-h-[92dvh] flex flex-col focus:outline-none pb-safe"
      >
        {/* Top Clinical Header */}
        <div className="px-6 pt-6 pb-5 sm:px-8 sm:pt-7 sm:pb-6 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 flex items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <img
              src="/technolabs/technolab-logo.png"
              alt="شعار TechnoLab"
              className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white dark:bg-slate-900"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
                دليل البداية السريعة · الزيارة الأولى فقط
              </p>
              <h1
                id="welcome-overlay-title"
                className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-snug text-balance"
              >
                {headline}
              </h1>
              <p
                id="welcome-overlay-desc"
                className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl"
              >
                بيئة عمل متكاملة لإدارة المختبر السريري، ضبط الجودة، المخزون، ومؤشرات الأداء في واجهة واحدة سريعة وآمنة.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="إغلاق نافذة الترحيب"
            className="shrink-0 w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Main Features Quick Overview */}
        <div className="px-6 py-5 sm:px-8 sm:py-6 overflow-y-auto flex-1">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              نظرة سريعة على الوحدات الرئيسية
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">04</span> وحدات متكاملة
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {WELCOME_FEATURE_HIGHLIGHTS.map((feature) => {
              const Icon = FEATURE_ICONS[feature.id];
              return (
                <section
                  key={feature.id}
                  className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors hover:border-sky-300 dark:hover:border-sky-600 hover:bg-white dark:hover:bg-slate-800"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" aria-hidden="true" />
                        </div>
                        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {feature.stepNumber} · {feature.subtitle}
                        </span>
                      </div>
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {feature.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {feature.description}
                    </p>
                  </div>

                  {onSelectFeature && (
                    <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => onSelectFeature(feature.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:text-sky-900 dark:hover:text-sky-300 transition-colors cursor-pointer py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded"
                      >
                        <span>{feature.actionLabel}</span>
                        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>

        {/* Footer Action Bar */}
        <div className="px-6 py-4 sm:px-8 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span>تظهر هذه الشاشة مرة واحدة فقط عند أول فتح للتطبيق.</span>
          </div>

          <div className="flex items-center justify-end gap-2.5 sm:gap-3 shrink-0 w-full sm:w-auto">
            <button
              type="button"
              onClick={onDismiss}
              className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl sm:rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
            >
              تخطي المقدمة
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="flex-1 sm:flex-initial min-h-[44px] px-5 py-2.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl sm:rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-sky-600"
            >
              ابدأ العمل الآن
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
