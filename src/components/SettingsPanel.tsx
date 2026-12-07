import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  Moon,
  Sun,
  Volume2,
  VolumeX,
  Sliders,
  Palette,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import {
  THEME_CHANGE_EVENT,
  applyThemeToDocument,
  dispatchThemeChange,
  normalizeThemeMode,
  persistThemeMode,
  resolveInitialTheme,
} from "../lib/themePreference";

export interface UserPreferences {
  fontSize: "normal" | "large" | "compact";
  audioAlerts: boolean;
  themeAccent: "sky" | "emerald" | "indigo";
  syncMode: "realtime" | "10s" | "30s" | "manual";
  highContrast: boolean;
  darkMode: boolean;
}

const STORAGE_KEY = "technolabs_user_preferences_v1";

export function loadUserPreferences(): UserPreferences {
  const activeDark = resolveInitialTheme() === "dark";
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        fontSize: parsed.fontSize || "normal",
        audioAlerts: typeof parsed.audioAlerts === "boolean" ? parsed.audioAlerts : true,
        themeAccent: parsed.themeAccent || "sky",
        syncMode: parsed.syncMode || "realtime",
        highContrast: Boolean(parsed.highContrast),
        darkMode: activeDark,
      };
    }
  } catch {}
  return {
    fontSize: "normal",
    audioAlerts: true,
    themeAccent: "sky",
    syncMode: "realtime",
    highContrast: false,
    darkMode: activeDark,
  };
}

export function saveUserPreferences(prefs: UserPreferences) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    applyUserPreferencesToDOM(prefs);
    const nextMode = prefs.darkMode ? "dark" : "light";
    persistThemeMode(nextMode);
    applyThemeToDocument(nextMode);
    dispatchThemeChange(nextMode);
  } catch {}
}

export function applyUserPreferencesToDOM(prefs: UserPreferences) {
  const root = document.documentElement;
  // Font size
  root.classList.remove("text-size-normal", "text-size-large", "text-size-compact");
  root.classList.add(`text-size-${prefs.fontSize}`);

  if (prefs.fontSize === "large") {
    root.style.setProperty("--app-font-scale", "1.12");
  } else if (prefs.fontSize === "compact") {
    root.style.setProperty("--app-font-scale", "0.92");
  } else {
    root.style.setProperty("--app-font-scale", "1.0");
  }

  // High contrast
  if (prefs.highContrast) {
    root.classList.add("high-contrast-mode");
  } else {
    root.classList.remove("high-contrast-mode");
  }
}

export const SettingsPanel: React.FC = () => {
  const [prefs, setPrefs] = useState<UserPreferences>(loadUserPreferences);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    applyUserPreferencesToDOM(prefs);
  }, [prefs]);

  useEffect(() => {
    const onGlobalThemeChange = (event: Event) => {
      const detail = (event as CustomEvent<{ theme?: unknown }>).detail;
      const normalized = normalizeThemeMode(detail?.theme);
      if (normalized) {
        setPrefs((prev) =>
          prev.darkMode === (normalized === "dark") ? prev : { ...prev, darkMode: normalized === "dark" }
        );
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, onGlobalThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onGlobalThemeChange);
  }, []);

  const handleToggleDarkMode = () => {
    const nextDark = !prefs.darkMode;
    const nextPrefs = { ...prefs, darkMode: nextDark };
    setPrefs(nextPrefs);
    const mode = nextDark ? "dark" : "light";
    persistThemeMode(mode);
    applyThemeToDocument(mode);
    dispatchThemeChange(mode);
  };

  const handleSave = () => {
    saveUserPreferences(prefs);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 3000);
    if (prefs.audioAlerts) {
      try {
        const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.15);
      } catch {}
    }
  };

  const handleReset = () => {
    const defaults: UserPreferences = {
      fontSize: "normal",
      audioAlerts: true,
      themeAccent: "sky",
      syncMode: "realtime",
      highContrast: false,
      darkMode: false,
    };
    setPrefs(defaults);
    saveUserPreferences(defaults);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 3000);
  };

  return (
    <div dir="rtl" className="flex-1 flex flex-col bg-slate-50 dark:bg-slate-950 min-h-[calc(100vh-3.5rem)] p-4 sm:p-6 lg:p-8 transition-colors duration-200">
      <div className="max-w-4xl mx-auto w-full space-y-6">
        {/* Header */}
        <div className="bg-gradient-to-l from-slate-900 via-slate-800 to-sky-950 text-white rounded-3xl p-6 shadow-xl border-b-4 border-sky-400 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-2xl font-black text-sky-300 shadow-inner">
              <Sliders className="w-7 h-7" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black">لوحة إعدادات المستخدم وتفضيلات النظام</h1>
                <span className="px-2.5 py-0.5 rounded-full bg-sky-400/20 text-sky-200 border border-sky-300/30 text-xs font-black">
                  User Preferences
                </span>
              </div>
              <p className="text-xs text-sky-100/90 font-semibold mt-1">
                تخصيص تجربة الاستخدام، وضع العرض المظلم، حجم الخط، التنبيهات الصوتية، ومعدل المزامنة
              </p>
            </div>
          </div>

          {savedToast && (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs shadow-lg">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>تم حفظ التفضيلات بنجاح!</span>
            </div>
          )}
        </div>

        {/* Preferences Sections */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* 1. Typography & Display Settings */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-3">
              <Eye className="w-5 h-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">وضع العرض وحجم الخط</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">تحكم في الوضع المظلم وحجم الخط المناسب لراحتك البصرية</p>
              </div>
            </div>

            {/* Dark Mode Toggle Switch */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-3">
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                    prefs.darkMode
                      ? "bg-sky-900/70 text-amber-300 border border-sky-700/60"
                      : "bg-sky-100 text-sky-700"
                  }`}
                >
                  {prefs.darkMode ? <Moon className="w-5 h-5" aria-hidden="true" /> : <Sun className="w-5 h-5" aria-hidden="true" />}
                </div>
                <div>
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block">
                    وضع العرض المظلم (Dark Mode)
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    يُحفظ تلقائياً في المتصفح مع تباين مُحسَّن للجداول والشاشات
                  </span>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.darkMode}
                aria-label="تفعيل أو تعطيل وضع العرض المظلم"
                onClick={handleToggleDarkMode}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                  prefs.darkMode ? "bg-sky-500" : "bg-slate-300 dark:bg-slate-600"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-md transition-transform ${
                    prefs.darkMode ? "-translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">مقياس حجم الخط (Font Size)</label>
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { key: "compact", label: "مضغوط (Compact)", desc: "عرض مكثف للبيانات" },
                  { key: "normal", label: "عادي (Normal)", desc: "الحجم القياسي الموصى به" },
                  { key: "large", label: "كبير (Large)", desc: "خطوط بارزة وواضحة" },
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setPrefs((p) => ({ ...p, fontSize: item.key as UserPreferences["fontSize"] }))}
                    className={`p-3 rounded-xl border text-right transition cursor-pointer flex flex-col justify-between ${
                      prefs.fontSize === item.key
                        ? "bg-sky-50 dark:bg-sky-950/60 border-sky-500 ring-2 ring-sky-200 dark:ring-sky-800 text-sky-950 dark:text-sky-100 font-black"
                        : "bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold"
                    }`}
                  >
                    <span className="text-xs">{item.label}</span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal mt-1">{item.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block">وضع التباين العالي (High Contrast)</span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">زيادة وضوح الحدود والنصوص للأقسام السريرية</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.highContrast}
                aria-label="تفعيل وضع التباين العالي"
                onClick={() => setPrefs((p) => ({ ...p, highContrast: !p.highContrast }))}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                  prefs.highContrast ? "bg-sky-600" : "bg-slate-300 dark:bg-slate-600"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-md transition-transform ${
                    prefs.highContrast ? "-translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </div>

          {/* 2. Audio Notifications & Alerts */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-3">
              <Volume2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">التنبيهات والإشعارات الصوتية</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">تفعيل الأصوات عند استلام النتائج الحرجة وتحديثات الشفت</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                      prefs.audioAlerts
                        ? "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300"
                        : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {prefs.audioAlerts ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block">التنبيهات الصوتية الفورية (Audio Alerts)</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">تشغيل نغمة تنبيه عند الحفظ والنتائج الحرجة والتنبيهات العاجلة</span>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.audioAlerts}
                  aria-label="تفعيل التنبيهات الصوتية"
                  onClick={() => setPrefs((p) => ({ ...p, audioAlerts: !p.audioAlerts }))}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                    prefs.audioAlerts ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-600"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow-md transition-transform ${
                      prefs.audioAlerts ? "-translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              <div className="text-xs text-slate-600 dark:text-emerald-200 bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl p-3 space-y-1">
                <div className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>ميزة الإشعارات الذكية</span>
                </div>
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300/90 leading-relaxed">
                  عند تفعيل التنبيهات الصوتية، يقوم النظام بإصدار نغمة تأكيد قصيرة عند نجاح عمليات الحفظ الهامة وتوثيق الشفتات ومؤشرات الـ KPI.
                </p>
              </div>
            </div>
          </div>

          {/* 3. Theme & Color Accent */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-3">
              <Palette className="w-5 h-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">هوية الألوان والتصميم (Theme Accent)</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">اختر لون الطابع العام لواجهات المختبر السريري</p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {[
                { key: "sky", label: "أزرق سماوي (Sky)", color: "bg-sky-600" },
                { key: "emerald", label: "أخضر مختبر (Emerald)", color: "bg-emerald-600" },
                { key: "indigo", label: "نيلي مستشفى (Indigo)", color: "bg-indigo-600" },
              ].map((th) => (
                <button
                  key={th.key}
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, themeAccent: th.key as UserPreferences["themeAccent"] }))}
                  className={`p-3 rounded-xl border text-center transition cursor-pointer space-y-2 ${
                    prefs.themeAccent === th.key
                      ? "bg-slate-900 dark:bg-sky-600 text-white border-slate-900 dark:border-sky-400 font-black shadow-md"
                      : "bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold"
                  }`}
                >
                  <div className={`w-6 h-6 rounded-full ${th.color} mx-auto shadow-inner border border-white/40`} />
                  <span className="text-xs block">{th.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 4. Sync & Data Frequency */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-3">
              <RefreshCw className="w-5 h-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">معدل التحديث والمزامنة السحابية</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">إدارة وتيرة التحديث التلقائي للبيانات عبر الأجهزة</p>
              </div>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">وضع المزامنة (Sync Frequency)</label>
              <select
                value={prefs.syncMode}
                onChange={(e) => setPrefs((p) => ({ ...p, syncMode: e.target.value as UserPreferences["syncMode"] }))}
                aria-label="وضع المزامنة"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-sky-500"
              >
                <option value="realtime">مزامنة فورية حية (Realtime SSE — يوصى بها)</option>
                <option value="10s">تحديث كل 10 ثوانٍ (Polling 10s)</option>
                <option value="30s">تحديث كل 30 ثانية (Polling 30s)</option>
                <option value="manual">يدوي فقط (Manual Sync)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Action Buttons Bar */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleReset}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer transition"
          >
            استعادة الإعدادات الافتراضية
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black shadow-md cursor-pointer transition flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>حفظ وتطبيق التفضيلات</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
