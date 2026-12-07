import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface Props {
  children: React.ReactNode;
  sectionLabel?: string;
}

interface State {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
}

export class FirestoreErrorBoundary extends React.Component<Props, State> {
  state: State = {
    hasError: false,
    message: "",
    isQuotaError: false,
  };

  static getDerivedStateFromError(error: Error): State {
    const raw = error?.message || "حدث خطأ غير متوقع أثناء المزامنة السحابية.";
    const isQuotaError =
      raw.includes("Quota exceeded") || raw.includes("RESOURCE_EXHAUSTED");

    let readable = raw;
    try {
      const parsed = JSON.parse(raw) as { error?: string; path?: string };
      if (parsed.error) {
        readable = parsed.error.includes("permission")
          ? "لا توجد صلاحية كافية للوصول إلى هذا السجل في Cloud Firestore. تأكد من تسجيل الدخول بحساب Google موثّق."
          : parsed.error;
      }
    } catch {
      // Plain error message
    }

    return {
      hasError: true,
      message: readable,
      isQuotaError,
    };
  }

  handleReset = () => {
    this.setState({ hasError: false, message: "", isQuotaError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          role="alert"
          className="m-6 max-w-2xl mx-auto bg-white dark:bg-slate-900 border border-red-200 dark:border-rose-800 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1.5">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                تعذر تحميل {this.props.sectionLabel || "البيانات السحابية"}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{this.state.message}</p>
              {this.state.isQuotaError && (
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  تم الوصول إلى الحد اليومي المجاني لقاعدة البيانات، وسيتم تجديد الحصة في اليوم التالي.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
