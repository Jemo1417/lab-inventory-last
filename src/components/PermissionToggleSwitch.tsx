import React from "react";

interface PermissionToggleSwitchProps {
  label: string;
  ariaLabel: string;
  checked: boolean;
  disabled?: boolean;
  accent?: "sky" | "emerald";
  lockedTitle?: string;
  onToggle: () => void;
}

export const PermissionToggleSwitch: React.FC<PermissionToggleSwitchProps> = ({
  label,
  ariaLabel,
  checked,
  disabled = false,
  accent = "sky",
  lockedTitle,
  onToggle,
}) => {
  const activeContainer =
    accent === "emerald"
      ? "border-emerald-200 bg-emerald-50/80 text-emerald-950"
      : "border-sky-200 bg-sky-50/70 text-slate-900";

  const activeTrack = accent === "emerald" ? "bg-emerald-600" : "bg-sky-600";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      title={disabled && lockedTitle ? lockedTitle : undefined}
      onClick={onToggle}
      className={`group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-right text-[11px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 ${
        checked
          ? `${activeContainer} font-semibold`
          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
      } ${disabled ? "opacity-70 cursor-not-allowed" : "cursor-pointer"}`}
    >
      <span className="truncate leading-snug">{label}</span>
      <span
        dir="ltr"
        aria-hidden="true"
        className={`relative inline-flex h-4.5 w-8 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150 ${
          checked ? activeTrack : "bg-slate-300 group-hover:bg-slate-400"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform duration-150 ${
            checked ? "translate-x-3.5" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
};
