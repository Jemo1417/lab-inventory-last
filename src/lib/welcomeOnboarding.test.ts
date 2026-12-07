import test from "node:test";
import assert from "node:assert/strict";
import {
  WELCOME_FEATURE_HIGHLIGHTS,
  WELCOME_OVERLAY_STORAGE_KEY,
  buildPersonalizedWelcomeGreeting,
  isWelcomeOverlayDismissed,
  markWelcomeOverlaySeen,
  resetWelcomeOverlaySeen,
  shouldShowWelcomeOverlay,
  type StorageLike,
} from "./welcomeOnboarding";

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test("shows WelcomeOverlay on first launch when storage has no seen flag", () => {
  const storage = createMemoryStorage();
  assert.equal(isWelcomeOverlayDismissed(storage), false);
  assert.equal(shouldShowWelcomeOverlay({ storage, search: "" }), true);
});

test("hides WelcomeOverlay permanently after markWelcomeOverlaySeen is called", () => {
  const storage = createMemoryStorage();
  const saved = markWelcomeOverlaySeen(storage, "2026-11-20T10:35:00.000Z");
  assert.equal(saved, true);
  assert.equal(isWelcomeOverlayDismissed(storage), true);
  assert.equal(shouldShowWelcomeOverlay({ storage, search: "" }), false);

  const raw = storage.getItem(WELCOME_OVERLAY_STORAGE_KEY);
  assert.ok(raw);
  const parsed = JSON.parse(raw);
  assert.equal(parsed.seen, true);
  assert.equal(parsed.seenAt, "2026-11-20T10:35:00.000Z");
});

test("supports legacy boolean/string flags and resetWelcomeOverlaySeen", () => {
  const storage = createMemoryStorage({ [WELCOME_OVERLAY_STORAGE_KEY]: "true" });
  assert.equal(isWelcomeOverlayDismissed(storage), true);
  assert.equal(resetWelcomeOverlaySeen(storage), true);
  assert.equal(isWelcomeOverlayDismissed(storage), false);
  assert.equal(shouldShowWelcomeOverlay({ storage }), true);
});

test("skips WelcomeOverlay when autostart=1 or embedded mode is active", () => {
  const storage = createMemoryStorage();
  assert.equal(shouldShowWelcomeOverlay({ storage, search: "?autostart=1" }), false);
  assert.equal(shouldShowWelcomeOverlay({ storage, search: "?embed=critical-trends" }), false);
  assert.equal(shouldShowWelcomeOverlay({ storage, isEmbedded: true }), false);
});

test("handles corrupted or throwing storage gracefully without crashing", () => {
  const corrupted = createMemoryStorage({ [WELCOME_OVERLAY_STORAGE_KEY]: "{not-valid-json" });
  assert.equal(isWelcomeOverlayDismissed(corrupted), false);

  const throwingStorage: StorageLike = {
    getItem() {
      throw new Error("QuotaExceededError");
    },
    setItem() {
      throw new Error("QuotaExceededError");
    },
    removeItem() {
      throw new Error("QuotaExceededError");
    },
  };
  assert.equal(isWelcomeOverlayDismissed(throwingStorage), false);
  assert.equal(markWelcomeOverlaySeen(throwingStorage), false);
  assert.equal(resetWelcomeOverlaySeen(throwingStorage), false);
});

test("builds personalized Arabic greeting based on user name and time of day", () => {
  const morningNamed = buildPersonalizedWelcomeGreeting("د. جمال العلقمي", 9);
  assert.equal(morningNamed.salutation, "صباح الخير");
  assert.equal(morningNamed.headline, "صباح الخير، د. جمال العلقمي — مرحباً بك في TechnoLab");

  const eveningGuest = buildPersonalizedWelcomeGreeting("", 19);
  assert.equal(eveningGuest.salutation, "مساء الخير");
  assert.equal(eveningGuest.headline, "مساء الخير، مرحباً بك في منصة TechnoLab");
});

test("exports 4 distinct main laboratory feature highlights", () => {
  assert.equal(WELCOME_FEATURE_HIGHLIGHTS.length, 4);
  const ids = new Set(WELCOME_FEATURE_HIGHLIGHTS.map((item) => item.id));
  assert.equal(ids.size, 4);
  for (const feature of WELCOME_FEATURE_HIGHLIGHTS) {
    assert.ok(feature.title.length > 0);
    assert.ok(feature.description.length > 10);
    assert.ok(feature.actionLabel.length > 0);
  }
});
