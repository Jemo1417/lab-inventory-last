import React, { useState } from "react";
import { Download, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  onFallbackAction?: () => void;
  fallbackLabel?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  onFallbackAction,
  fallbackLabel = "Verify Domain",
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const fallbackBtn = onFallbackAction ? (
    <button
      type="button"
      onClick={onFallbackAction}
      className="hidden sm:inline-flex px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
    >
      {fallbackLabel}
    </button>
  ) : null;

  if (isInstalled) {
    return fallbackBtn;
  }

  if (isInstallable) {
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={install}
          aria-label="تثبيت التطبيق (PWA)"
          title="تثبيت التطبيق (PWA)"
          className="inline-flex items-center justify-center gap-2 min-w-[40px] h-10 sm:h-9 px-2.5 sm:px-3.5 rounded-xl sm:rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">تثبيت التطبيق (PWA)</span>
        </button>
        {fallbackBtn}
      </div>
    );
  }

  if (isIOS) {
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="تثبيت على آيفون"
          title="تثبيت على آيفون"
          className="inline-flex items-center justify-center gap-2 min-w-[40px] h-10 sm:h-9 px-2.5 sm:px-3.5 rounded-xl sm:rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-200 text-xs font-semibold hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Smartphone className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <span className="hidden sm:inline">تثبيت على آيفون</span>
        </button>
        {fallbackBtn}

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="تثبيت تطبيق TechnoLab على آيفون"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/75 p-4"
            dir="rtl"
          >
            <div className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 space-y-4 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">تثبيت TechnoLab على iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="إغلاق تعليمات التثبيت"
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                1. اضغط على زر <strong>مشاركة (Share)</strong> في شريط Safari.
                <br />
                2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong> للعمل أوفلاين كـ تطبيق مستقل.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 px-4 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-sky-500 cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return fallbackBtn;
};
