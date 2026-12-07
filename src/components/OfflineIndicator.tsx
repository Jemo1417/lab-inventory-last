import React from "react";
import { WifiOff, RefreshCw } from "lucide-react";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

interface OfflineIndicatorProps {
  queuedCount: number;
  onManualSync?: () => void;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  queuedCount,
  onManualSync,
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline && queuedCount === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      dir="rtl"
      className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4 inset-x-3 md:inset-x-auto md:left-4 z-50 flex items-center justify-between md:justify-start gap-2.5 rounded-xl px-3.5 py-2.5 md:py-2 text-xs font-bold shadow-lg border ${
        !isOnline
          ? "bg-amber-600 text-white border-amber-700"
          : "bg-sky-700 text-white border-sky-800"
      }`}
    >
      {!isOnline ? (
        <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />
      )}
      <span>
        {!isOnline
          ? `العمل دون إنترنت — العمليات المحفوظة محلياً (${queuedCount})`
          : `جاري مزامنة (${queuedCount}) عمليات معلقة مع الخادم`}
      </span>
      {isOnline && queuedCount > 0 && onManualSync && (
        <button
          type="button"
          onClick={onManualSync}
          className="px-2 py-0.5 rounded-md bg-white/20 hover:bg-white/30 text-white text-[11px] font-extrabold cursor-pointer transition"
        >
          مزامنة الآن
        </button>
      )}
    </div>
  );
};
