import test from "node:test";
import assert from "node:assert/strict";
import {
  assessReagentFrameQuality,
  normalizeFlexibleExpiryDate,
  selectSharpestFrameCandidate,
} from "./reagentImageQuality.ts";

test("normalizeFlexibleExpiryDate parses diverse global clinical label expiry formats", () => {
  assert.equal(normalizeFlexibleExpiryDate("2027-06-15"), "2027-06-15");
  assert.equal(normalizeFlexibleExpiryDate("2027-02"), "2027-02-28");
  assert.equal(normalizeFlexibleExpiryDate("06/2027"), "2027-06-30");
  assert.equal(normalizeFlexibleExpiryDate("06/27"), "2027-06-30");
  assert.equal(normalizeFlexibleExpiryDate("15.08.2027"), "2027-08-15");
  assert.equal(normalizeFlexibleExpiryDate("EXP: JUN 2027"), "2027-06-30");
  assert.equal(normalizeFlexibleExpiryDate("30 NOV 2028"), "2028-11-30");
  assert.equal(normalizeFlexibleExpiryDate("2027 AUG"), "2027-08-31");
  assert.equal(normalizeFlexibleExpiryDate("not-a-date"), "");
});

test("assessReagentFrameQuality detects dark, blurry, glare, and sharp frames accurately", () => {
  const w = 40;
  const h = 40;

  // Dark frame
  const dark = new Uint8Array(w * h).fill(22);
  const darkRes = assessReagentFrameQuality(dark, w, h);
  assert.equal(darkRes.status, "dark");
  assert.equal(darkRes.shouldSuggestTorch, true);

  // Uniform gray blurry frame
  const blurry = new Uint8Array(w * h).fill(140);
  const blurryRes = assessReagentFrameQuality(blurry, w, h);
  assert.equal(blurryRes.status, "blurry");
  assert.equal(blurryRes.shouldSuggestTorch, false);

  // Overexposed glare frame
  const glare = new Uint8Array(w * h).fill(252);
  const glareRes = assessReagentFrameQuality(glare, w, h);
  assert.equal(glareRes.status, "glare");

  // Sharp high-contrast text-like checkerboard frame
  const sharp = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      sharp[y * w + x] = (x + y) % 2 === 0 ? 40 : 210;
    }
  }
  const sharpRes = assessReagentFrameQuality(sharp, w, h);
  assert.equal(sharpRes.status, "sharp");
  assert.ok(sharpRes.score >= 85, `Expected high score for sharp frame, got ${sharpRes.score}`);
});

test("selectSharpestFrameCandidate picks highest quality burst frame", () => {
  const chosen = selectSharpestFrameCandidate([
    { id: "f1", quality: { score: 42, sharpness: 8, meanBrightness: 120, glareRatio: 0, status: "blurry", arabicHint: "", shouldSuggestTorch: false } },
    { id: "f2", quality: { score: 88, sharpness: 34, meanBrightness: 135, glareRatio: 0, status: "sharp", arabicHint: "", shouldSuggestTorch: false } },
    { id: "f3", quality: { score: 71, sharpness: 21, meanBrightness: 130, glareRatio: 0, status: "sharp", arabicHint: "", shouldSuggestTorch: false } },
  ]);
  assert.equal(chosen?.id, "f2");
  assert.equal(selectSharpestFrameCandidate([]), null);
});
