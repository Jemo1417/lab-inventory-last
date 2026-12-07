import test from "node:test";
import assert from "node:assert/strict";
import {
  THEME_STORAGE_KEY,
  USER_PREFS_STORAGE_KEY,
  applyThemeToDocument,
  persistThemeMode,
  resolveInitialTheme,
  toggleThemeMode,
  type DocumentLike,
  type StorageLike,
} from "./themePreference";

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { store: Record<string, string> } {
  const store: Record<string, string> = { ...initial };
  return {
    store,
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    },
    setItem(key: string, value: string) {
      store[key] = value;
    },
  };
}

test("resolveInitialTheme honors explicit stored theme over system preference", () => {
  const darkStorage = createMemoryStorage({ [THEME_STORAGE_KEY]: "dark" });
  assert.equal(resolveInitialTheme({ storage: darkStorage, prefersDark: false }), "dark");

  const lightStorage = createMemoryStorage({ [THEME_STORAGE_KEY]: "light" });
  assert.equal(resolveInitialTheme({ storage: lightStorage, prefersDark: true }), "light");
});

test("resolveInitialTheme falls back to user preferences darkMode, then system preference", () => {
  const prefsStorage = createMemoryStorage({
    [USER_PREFS_STORAGE_KEY]: JSON.stringify({ fontSize: "normal", darkMode: true }),
  });
  assert.equal(resolveInitialTheme({ storage: prefsStorage, prefersDark: false }), "dark");

  const emptyStorage = createMemoryStorage();
  assert.equal(resolveInitialTheme({ storage: emptyStorage, prefersDark: true }), "dark");
  assert.equal(resolveInitialTheme({ storage: emptyStorage, prefersDark: false }), "light");
});

test("resolveInitialTheme handles corrupted or throwing storage safely", () => {
  const brokenStorage: StorageLike = {
    getItem() {
      throw new Error("SecurityError");
    },
    setItem() {
      throw new Error("QuotaExceededError");
    },
  };
  assert.equal(resolveInitialTheme({ storage: brokenStorage, prefersDark: false }), "light");

  const corruptJson = createMemoryStorage({ [USER_PREFS_STORAGE_KEY]: "{bad-json" });
  assert.equal(resolveInitialTheme({ storage: corruptJson, prefersDark: true }), "dark");
});

test("toggleThemeMode switches deterministically between light and dark", () => {
  assert.equal(toggleThemeMode("light"), "dark");
  assert.equal(toggleThemeMode("dark"), "light");
});

test("persistThemeMode writes theme key and syncs darkMode flag without erasing existing preferences", () => {
  const storage = createMemoryStorage({
    [USER_PREFS_STORAGE_KEY]: JSON.stringify({ fontSize: "large", audioAlerts: false }),
  });

  persistThemeMode("dark", storage);
  assert.equal(storage.store[THEME_STORAGE_KEY], "dark");
  assert.deepEqual(JSON.parse(storage.store[USER_PREFS_STORAGE_KEY]), {
    fontSize: "large",
    audioAlerts: false,
    darkMode: true,
  });

  persistThemeMode("light", storage);
  assert.equal(storage.store[THEME_STORAGE_KEY], "light");
  assert.equal(JSON.parse(storage.store[USER_PREFS_STORAGE_KEY]).darkMode, false);
});

test("applyThemeToDocument toggles dark class, data-theme, colorScheme, and theme-color meta", () => {
  const classes = new Set<string>();
  const attrs: Record<string, string> = {};
  let metaContent = "";

  const mockDoc: DocumentLike = {
    documentElement: {
      classList: {
        add: (...tokens) => tokens.forEach((t) => classes.add(t)),
        remove: (...tokens) => tokens.forEach((t) => classes.delete(t)),
      },
      setAttribute: (k, v) => {
        attrs[k] = v;
      },
      style: { colorScheme: "" },
    },
    querySelector: () => ({
      setAttribute: (_k, v) => {
        metaContent = v;
      },
    }),
  };

  applyThemeToDocument("dark", mockDoc);
  assert.equal(classes.has("dark"), true);
  assert.equal(attrs["data-theme"], "dark");
  assert.equal(mockDoc.documentElement.style.colorScheme, "dark");
  assert.equal(metaContent, "#0f172a");

  applyThemeToDocument("light", mockDoc);
  assert.equal(classes.has("dark"), false);
  assert.equal(attrs["data-theme"], "light");
  assert.equal(mockDoc.documentElement.style.colorScheme, "light");
  assert.equal(metaContent, "#0284c7");
});
