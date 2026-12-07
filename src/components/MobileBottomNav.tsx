import React, { useEffect } from "react";
import {
  BarChart3,
  ClipboardCheck,
  Cloud,
  FileText,
  FlaskConical,
  FolderKanban,
  LayoutGrid,
  MapPin,
  MessageSquare,
  Package,
  ScanBarcode,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import {
  buildMobileNavLayout,
  isTabInMoreSheet,
  type WorkspaceTab,
  type WorkspaceTabDescriptor,
} from "../lib/mobileNavigation";

const TAB_ICONS: Record<WorkspaceTab, React.ComponentType<{ className?: string }>> = {
  technolabs: FlaskConical,
  inventory: Package,
  lot: ClipboardCheck,
  kpi: BarChart3,
  reports: FileText,
  maps: MapPin,
  workspace: FolderKanban,
  aiPredictive: Sparkles,
  settings: Settings,
  adminDrive: ShieldCheck,
  devops: Cloud,
};

export interface MobileBottomNavProps {
  visibleTabs: WorkspaceTabDescriptor[];
  activeTab: WorkspaceTab;
  moreOpen: boolean;
  onMoreOpenChange: (open: boolean) => void;
  onSelectTab: (tab: WorkspaceTab) => void;
  onQuickScan: () => void;
  allowGeminiDrawer: boolean;
  onOpenGemini: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  visibleTabs,
  activeTab,
  moreOpen,
  onMoreOpenChange,
  onSelectTab,
  onQuickScan,
  allowGeminiDrawer,
  onOpenGemini,
}) => {
  const layout = buildMobileNavLayout(visibleTabs);
  const moreActive = moreOpen || isTabInMoreSheet(activeTab, layout);

  useEffect(() => {
    if (!moreOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onMoreOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [moreOpen, onMoreOpenChange]);

  const renderTabButton = (tab: WorkspaceTabDescriptor) => {
    const Icon = TAB_ICONS[tab.id] || FlaskConical;
    const isActive = activeTab === tab.id && !moreOpen;
    return (
      <button
        key={tab.id}
        type="button"
        onClick={() => {
          onMoreOpenChange(false);
          onSelectTab(tab.id);
        }}
        aria-current={isActive ? "page" : undefined}
        className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[52px] min-w-[56px] flex-1 rounded-xl px-1 py-1.5 transition-colors cursor-pointer select-none ${
          isActive
            ? "text-sky-600 dark:text-sky-400"
            : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
        }`}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute top-0.5 w-6 h-1 rounded-full bg-sky-600 dark:bg-sky-400"
          />
        )}
        <Icon className={`w-5 h-5 ${isActive ? "stroke-[2.4]" : "stroke-[1.9]"}`} aria-hidden="true" />
        <span className={`text-[11px] leading-tight truncate max-w-full ${isActive ? "font-extrabold" : "font-semibold"}`}>
          {tab.mobileLabel}
        </span>
      </button>
    );
  };

  return (
    <>
      {/* More Modules Bottom Sheet (Mobile Only) */}
      {moreOpen && (
        <div
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-label="جميع وحدات TechnoLabs"
          className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/55 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) onMoreOpenChange(false);
          }}
        >
          <div className="mobile-sheet-enter bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-700 shadow-2xl max-h-[85dvh] flex flex-col pb-safe">
            {/* Drag Handle */}
            <div className="flex justify-center pt-2.5 pb-1">
              <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
            </div>

            {/* Header */}
            <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                  وحدات وأدوات المختبر
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  وصول سريع لجميع الأنظمة والأدوات الإضافية
                </p>
              </div>
              <button
                type="button"
                onClick={() => onMoreOpenChange(false)}
                aria-label="إغلاق القائمة"
                className="w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Sheet Body */}
            <div className="p-4 overflow-y-auto space-y-3">
              {allowGeminiDrawer && (
                <button
                  type="button"
                  onClick={() => {
                    onMoreOpenChange(false);
                    onOpenGemini();
                  }}
                  className="w-full p-3.5 rounded-2xl bg-gradient-to-l from-sky-600 to-indigo-600 text-white shadow-md flex items-center justify-between gap-3 cursor-pointer active:scale-[0.99] transition-transform"
                >
                  <div className="flex items-center gap-3 text-right">
                    <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                      <MessageSquare className="w-5 h-5 text-white" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-sm font-extrabold">مساعد Gemini الإكلينيكي</div>
                      <div className="text-xs text-sky-100">
                        استشارة فورية في CLIA TEa، النواقص، وخطط CAPA
                      </div>
                    </div>
                  </div>
                  <Sparkles className="w-5 h-5 text-amber-300 shrink-0" aria-hidden="true" />
                </button>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                {layout.moreTabs.map((tab) => {
                  const Icon = TAB_ICONS[tab.id] || LayoutGrid;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        onMoreOpenChange(false);
                        onSelectTab(tab.id);
                      }}
                      className={`p-3.5 rounded-2xl border text-right flex flex-col gap-2 min-h-[88px] transition-colors cursor-pointer active:scale-[0.98] ${
                        isActive
                          ? "bg-sky-50 dark:bg-sky-950/60 border-sky-400 dark:border-sky-600 text-sky-900 dark:text-sky-100"
                          : tab.jamalOnly
                            ? "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70 text-slate-900 dark:text-slate-100"
                            : "bg-slate-50/80 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isActive
                              ? "bg-sky-600 text-white"
                              : tab.jamalOnly
                                ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                                : "bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 border border-slate-200 dark:border-slate-700"
                          }`}
                        >
                          <Icon className="w-4 h-4" aria-hidden="true" />
                        </div>
                        {tab.jamalOnly && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-800 dark:text-amber-200 text-[10px] font-extrabold">
                            أدمن
                          </span>
                        )}
                      </div>
                      <div className="space-y-0.5">
                        <div className="text-xs font-extrabold leading-snug">{tab.label}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                          {tab.mobileDescription}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Native-Style Bottom Navigation Bar (Mobile Only) */}
      <nav
        dir="rtl"
        aria-label="التنقل السريع على الهاتف"
        data-testid="mobile-bottom-nav"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shadow-[0_-4px_20px_rgba(15,23,42,0.08)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.4)] pb-safe"
      >
        <div className="flex items-center justify-around px-1.5 py-1 gap-0.5">
          {layout.primaryBeforeAction.map(renderTabButton)}

          {/* Elevated Center Quick Barcode Scan Action */}
          <button
            type="button"
            onClick={() => {
              onMoreOpenChange(false);
              onQuickScan();
            }}
            aria-label="مسح باركود سريع بالكاميرا"
            data-testid="mobile-quick-scan-btn"
            className="flex flex-col items-center justify-center -mt-4 px-2 cursor-pointer select-none group"
          >
            <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-lg shadow-sky-600/35 border-2 border-white dark:border-slate-900 flex items-center justify-center group-active:scale-95 transition-transform">
              <ScanBarcode className="w-6 h-6" aria-hidden="true" />
            </span>
            <span className="text-[10px] font-extrabold text-sky-700 dark:text-sky-400 mt-0.5 leading-tight">
              مسح سريع
            </span>
          </button>

          {layout.primaryAfterAction.map(renderTabButton)}

          {/* More Sheet Trigger */}
          <button
            type="button"
            onClick={() => onMoreOpenChange(!moreOpen)}
            aria-expanded={moreOpen}
            aria-label="المزيد من الوحدات"
            data-testid="mobile-more-btn"
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[52px] min-w-[56px] flex-1 rounded-xl px-1 py-1.5 transition-colors cursor-pointer select-none ${
              moreActive
                ? "text-sky-600 dark:text-sky-400"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            }`}
          >
            {moreActive && (
              <span
                aria-hidden="true"
                className="absolute top-0.5 w-6 h-1 rounded-full bg-sky-600 dark:bg-sky-400"
              />
            )}
            <LayoutGrid className={`w-5 h-5 ${moreActive ? "stroke-[2.4]" : "stroke-[1.9]"}`} aria-hidden="true" />
            <span className={`text-[11px] leading-tight ${moreActive ? "font-extrabold" : "font-semibold"}`}>
              المزيد
            </span>
          </button>
        </div>
      </nav>
    </>
  );
};
