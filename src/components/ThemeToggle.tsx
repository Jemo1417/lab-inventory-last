import React from "react";
import { Moon, Sun } from "lucide-react";
import type { ThemeMode } from "../lib/themePreference";

export interface ThemeToggleProps {
  theme: ThemeMode;
  onToggle: () => void;
  compact?: boolean;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  theme,
  onToggle,
  compact = false,
}) => {
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={isDark}
      aria-label={isDark ? "التبديل إلى الوضع المضيء" : "التبديل إلى الوضع المظلم"}
      title={isDark ? "تفعيل الوضع المضيء (Light Mode)" : "تفعيل الوضع المظلم (Dark Mode)"}
      data-testid="global-theme-toggle"
      className="inline-flex items-center justify-center gap-2 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
      ) : (
        <Moon className="w-4 h-4 text-sky-700 shrink-0" aria-hidden="true" />
      )}
      {!compact && (
        <span className="hidden lg:inline">{isDark ? "وضع مضيء" : "وضع مظلم"}</span>
      )}
    </button>
  );
};
