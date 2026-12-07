export type ThemeMode = "light" | "dark";

export const THEME_STORAGE_KEY = "technolabs_theme_v1";
export const USER_PREFS_STORAGE_KEY = "technolabs_user_preferences_v1";
export const THEME_CHANGE_EVENT = "technolabs:theme-change";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface DocumentElementLike {
  classList: {
    add: (...tokens: string[]) => void;
    remove: (...tokens: string[]) => void;
    toggle?: (token: string, force?: boolean) => boolean;
  };
  setAttribute: (name: string, value: string) => void;
  style: {
    colorScheme: string;
  };
}

export interface DocumentLike {
  documentElement: DocumentElementLike;
  querySelector?: (selector: string) => { setAttribute: (name: string, value: string) => void } | null;
}

export function getSafeThemeStorage(): StorageLike | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Storage unavailable (private mode / blocked iframe)
  }
  return null;
}

export function getSystemPrefersDark(): boolean {
  try {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches;
    }
  } catch {
    // matchMedia unavailable
  }
  return false;
}

export function normalizeThemeMode(value: unknown): ThemeMode | null {
  if (value === "dark" || value === "light") {
    return value;
  }
  return null;
}

export function resolveInitialTheme(options?: {
  storage?: StorageLike | null;
  prefersDark?: boolean;
}): ThemeMode {
  const storage = options && "storage" in options ? options.storage : getSafeThemeStorage();
  const prefersDark =
    options && typeof options.prefersDark === "boolean"
      ? options.prefersDark
      : getSystemPrefersDark();

  if (storage) {
    try {
      const explicit = normalizeThemeMode(storage.getItem(THEME_STORAGE_KEY));
      if (explicit) return explicit;
    } catch {
      // Ignore storage read errors
    }

    try {
      const rawPrefs = storage.getItem(USER_PREFS_STORAGE_KEY);
      if (rawPrefs) {
        const parsed = JSON.parse(rawPrefs) as { darkMode?: unknown };
        if (typeof parsed?.darkMode === "boolean") {
          return parsed.darkMode ? "dark" : "light";
        }
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  return prefersDark ? "dark" : "light";
}

export function toggleThemeMode(current: ThemeMode): ThemeMode {
  return current === "dark" ? "light" : "dark";
}

export function persistThemeMode(mode: ThemeMode, storage: StorageLike | null = getSafeThemeStorage()): void {
  if (!storage) return;

  try {
    storage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore quota/security errors
  }

  try {
    const rawPrefs = storage.getItem(USER_PREFS_STORAGE_KEY);
    const existing = rawPrefs ? (JSON.parse(rawPrefs) as Record<string, unknown>) : {};
    if (existing && typeof existing === "object") {
      storage.setItem(
        USER_PREFS_STORAGE_KEY,
        JSON.stringify({
          ...existing,
          darkMode: mode === "dark",
        })
      );
    }
  } catch {
    // Ignore malformed preferences JSON
  }
}

export function applyThemeToDocument(
  mode: ThemeMode,
  doc: DocumentLike | null = typeof document !== "undefined" ? document : null
): void {
  if (!doc?.documentElement) return;

  if (mode === "dark") {
    doc.documentElement.classList.add("dark");
  } else {
    doc.documentElement.classList.remove("dark");
  }
  doc.documentElement.setAttribute("data-theme", mode);
  doc.documentElement.style.colorScheme = mode;

  try {
    const themeMeta = doc.querySelector?.('meta[name="theme-color"]');
    themeMeta?.setAttribute("content", mode === "dark" ? "#0f172a" : "#0284c7");
  } catch {
    // Ignore missing meta tag
  }
}

export function dispatchThemeChange(mode: ThemeMode): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent<{ theme: ThemeMode }>(THEME_CHANGE_EVENT, { detail: { theme: mode } }));
  } catch {
    // Ignore event dispatch failure
  }
}
