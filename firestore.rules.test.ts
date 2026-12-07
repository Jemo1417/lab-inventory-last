import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  BLUEPRINT_LIMITS,
  generateSafeDocId,
  isValidFirestoreId,
  validateLabNoteInput,
  validateLabSiteInput,
  validateWorkspaceLinkInput,
} from "./src/lib/firestoreValidation";

const RULES_PATH = path.resolve(process.cwd(), "firestore.rules");
const BLUEPRINT_PATH = path.resolve(process.cwd(), "firebase-blueprint.json");

test("firestore.rules enforces global default-deny and rules_version 2", () => {
  const rules = fs.readFileSync(RULES_PATH, "utf8");
  assert.match(rules, /^rules_version = '2';/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test("firestore.rules covers every collection declared in firebase-blueprint.json", () => {
  const rules = fs.readFileSync(RULES_PATH, "utf8");
  const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT_PATH, "utf8")) as {
    firestore: Record<string, unknown>;
  };

  for (const collectionPath of Object.keys(blueprint.firestore)) {
    const escaped = collectionPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(
      rules,
      new RegExp(`match\\s+${escaped}\\s*\\{`),
      `Missing match block for ${collectionPath}`
    );
  }
});

test("Dirty Dozen security invariants hold in firestore.rules and client guards", () => {
  const rules = fs.readFileSync(RULES_PATH, "utf8");

  // 1 & 2: Verified auth & email spoofing check
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /function isBootstrappedAdmin\(\)\s*\{\s*return isVerifiedUser\(\) && request\.auth\.token\.email == 'alalkmy777@gmail\.com';/);

  // 3 & 4: Self-assigned role blocked on create; role immutable on owner update
  assert.match(rules, /isOwner\(userId\) && incoming\(\)\.role == 'staff'/);
  assert.match(rules, /incoming\(\)\.role == existing\(\)\.role/);

  // 5 & 6: Owner spoofing and hijack blocked
  assert.match(rules, /incoming\(\)\.ownerId == request\.auth\.uid/);
  assert.match(rules, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);

  // 7: Shadow fields blocked with hasAll + hasOnly and affectedKeys().hasOnly
  assert.match(rules, /data\.keys\(\)\.hasAll\(/);
  assert.match(rules, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);

  // 8: Path ID poisoning blocked
  assert.equal(isValidFirestoreId("../../../evil"), false);
  assert.equal(isValidFirestoreId("a".repeat(BLUEPRINT_LIMITS.ID_MAX + 1)), false);
  assert.equal(isValidFirestoreId(generateSafeDocId("note")), true);

  // 9: Volumetric string poisoning blocked
  const hugeNote = validateLabNoteInput({
    title: "Test",
    content: "x".repeat(BLUEPRINT_LIMITS.NOTE_CONTENT_MAX + 1),
    category: "qc",
  });
  assert.equal(hugeNote.ok, false);

  const hugeSite = validateLabSiteInput({
    label: "x".repeat(BLUEPRINT_LIMITS.SITE_LABEL_MAX + 1),
    siteType: "hospital",
    googlePlaceId: "ChIJ1234567890",
    courierPriority: "stat",
  });
  assert.equal(hugeSite.ok, false);

  // 10: Temporal integrity enforced via request.time
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);

  // 11: Terminal state locking on archived notes
  assert.match(rules, /existing\(\)\.status != 'archived'/);

  // 12: Cross-tenant PII read blocked & non-Google URLs rejected
  assert.doesNotMatch(rules, /allow read:\s*if isSignedIn\(\)/);
  assert.doesNotMatch(rules, /allow list:\s*if isSignedIn\(\);/);
  const xssLink = validateWorkspaceLinkInput({
    workspaceApp: "sheets",
    resourceId: "sheet_123",
    title: "Malicious Link",
    url: "javascript:alert(1)",
  });
  assert.equal(xssLink.ok, false);
});
