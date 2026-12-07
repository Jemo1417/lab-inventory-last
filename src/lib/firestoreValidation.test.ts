import test from "node:test";
import assert from "node:assert/strict";
import {
  BLUEPRINT_LIMITS,
  generateSafeDocId,
  isValidFirestoreId,
  sanitizeUserDisplayName,
  validateLabNoteInput,
  validateLabSiteInput,
  validateWorkspaceLinkInput,
} from "./firestoreValidation";

test("validateLabNoteInput accepts valid note and rejects empty or oversized content", () => {
  const ok = validateLabNoteInput({
    title: "ملاحظة شفت الصباح - معايرة Cobas",
    content: "تم التحقق من مستوى QC الأول والثاني ضمن 1SD.",
    category: "qc",
    pinned: true,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.value?.pinned, true);

  const emptyTitle = validateLabNoteInput({
    title: "   ",
    content: "content",
    category: "shift",
  });
  assert.equal(emptyTitle.ok, false);

  const oversized = validateLabNoteInput({
    title: "Valid",
    content: "a".repeat(BLUEPRINT_LIMITS.NOTE_CONTENT_MAX + 5),
    category: "capa",
  });
  assert.equal(oversized.ok, false);
});

test("validateLabSiteInput enforces valid Google Place ID format and operational metadata", () => {
  const valid = validateLabSiteInput({
    label: "نقطة سحب العينات المركزية",
    siteType: "collection_hub",
    googlePlaceId: "ChIJN1t_tDeuEmsRUsoyG83frY4",
    courierPriority: "stat",
    notes: "حقيبة تبريد 2-8 مئوية",
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.value?.status, "active");

  const badPlaceId = validateLabSiteInput({
    label: "موقع غير صالح",
    siteType: "hospital",
    googlePlaceId: "bad id with spaces!",
    courierPriority: "routine",
  });
  assert.equal(badPlaceId.ok, false);
});

test("validateWorkspaceLinkInput strictly permits https://*.google.com URLs", () => {
  const ok = validateWorkspaceLinkInput({
    workspaceApp: "sheets",
    resourceId: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms",
    title: "جدول مؤشرات الجودة الشهري",
    url: "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit",
    notes: "تحديث تلقائي من TechnoLab",
  });
  assert.equal(ok.ok, true);

  const badHost = validateWorkspaceLinkInput({
    workspaceApp: "docs",
    resourceId: "abc123",
    title: "Bad Host",
    url: "https://evil.example.com/phish",
  });
  assert.equal(badHost.ok, false);
});

test("generateSafeDocId and sanitizeUserDisplayName stay within Firestore limits", () => {
  const id = generateSafeDocId("lab site!@#");
  assert.equal(isValidFirestoreId(id), true);
  assert.equal(sanitizeUserDisplayName(""), "TechnoLab User");
  assert.equal(sanitizeUserDisplayName("x".repeat(250)).length, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
});
