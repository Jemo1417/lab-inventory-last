import test from "node:test";
import assert from "node:assert/strict";
import {
  AdminRecoveryStore,
  KEY_LOCKOUT_MS,
  OTP_COOLDOWN_MS,
  OTP_TTL_MS,
  maskEmailAddress,
  maskSaudiPhone,
  validateNewAdminPassword,
  verifyAdminOwnerEmail,
  verifyAdminPhoneMatch,
  verifyAdminRecoveryKey,
} from "./adminPasswordRecovery";

test("maskSaudiPhone and maskEmailAddress hide sensitive characters safely", () => {
  assert.equal(maskSaudiPhone("0505610803"), "050*****03");
  assert.equal(maskSaudiPhone("966505610803"), "050*****03");
  assert.equal(maskEmailAddress("alalkmy777@gmail.com"), "al***7@gmail.com");
});

test("verifyAdminPhoneMatch normalizes Saudi local/international and Arabic-Indic digits", () => {
  assert.equal(verifyAdminPhoneMatch("0505610803", "0505610803"), true);
  assert.equal(verifyAdminPhoneMatch("+966 50 561 0803", "0505610803"), true);
  assert.equal(verifyAdminPhoneMatch("٠٥٠٥٦١٠٨٠٣", "0505610803"), true);
  assert.equal(verifyAdminPhoneMatch("0550000000", "0505610803"), false);
  assert.equal(verifyAdminPhoneMatch("123", "0505610803"), false);
});

test("validateNewAdminPassword enforces length and confirmation match", () => {
  assert.equal(validateNewAdminPassword("12345", "12345").valid, false);
  assert.equal(validateNewAdminPassword("Strong#1", "Strong#2").valid, false);
  const ok = validateNewAdminPassword("  Admin#2026  ", "Admin#2026");
  assert.equal(ok.valid, true);
  assert.equal(ok.cleaned, "Admin#2026");
});

test("verifyAdminOwnerEmail requires verified email matching configured owner", () => {
  assert.equal(verifyAdminOwnerEmail("alalkmy777@gmail.com", true), true);
  assert.equal(verifyAdminOwnerEmail("ALALKMY777@GMAIL.COM", true), true);
  assert.equal(verifyAdminOwnerEmail("alalkmy777@gmail.com", false), false);
  assert.equal(verifyAdminOwnerEmail("other@gmail.com", true), false);
});

test("verifyAdminRecoveryKey rejects empty/short configured keys and enforces exact match", () => {
  assert.equal(verifyAdminRecoveryKey("anything", ""), false);
  assert.equal(verifyAdminRecoveryKey("12345", "12345"), false);
  assert.equal(verifyAdminRecoveryKey("MySuperSecretKey99", "MySuperSecretKey99"), true);
  assert.equal(verifyAdminRecoveryKey("WrongKey", "MySuperSecretKey99"), false);
});

test("AdminRecoveryStore enforces OTP cooldown, single-use scrypt verification, TTL, and attempt lockout", () => {
  const store = new AdminRecoveryStore();
  const t0 = 1_700_000_000_000;

  // Reject non-admin emp_id
  const nonAdmin = store.issueOtpChallenge("30129", t0);
  assert.equal(nonAdmin.ok, false);

  // Issue valid OTP for 32726
  const issued = store.issueOtpChallenge("32726", t0, "482915");
  assert.equal(issued.ok, true);
  assert.equal(store.hasActiveOtp(t0), true);

  // Immediate re-request blocked by cooldown
  const cooldownHit = store.issueOtpChallenge("32726", t0 + 10_000);
  assert.equal(cooldownHit.ok, false);

  // Wrong OTP rejected
  const wrong = store.verifyAndConsumeOtp("32726", "000000", t0 + 5_000);
  assert.equal(wrong.ok, false);

  // Correct OTP with Arabic-Indic digits succeeds and is invalidated (single-use)
  const valid = store.verifyAndConsumeOtp("32726", "٤٨٢٩١٥", t0 + 6_000);
  assert.equal(valid.ok, true);
  assert.equal(store.hasActiveOtp(t0 + 6_000), false);

  // Replay fails
  const replay = store.verifyAndConsumeOtp("32726", "482915", t0 + 7_000);
  assert.equal(replay.ok, false);

  // Expiry check after cooldown
  const issued2 = store.issueOtpChallenge("32726", t0 + OTP_COOLDOWN_MS + 1000, "991122");
  assert.equal(issued2.ok, true);
  const expired = store.verifyAndConsumeOtp(
    "32726",
    "991122",
    t0 + OTP_COOLDOWN_MS + 1000 + OTP_TTL_MS + 1
  );
  assert.equal(expired.ok, false);
});

test("AdminRecoveryStore locks recovery key verification after 5 consecutive failures", () => {
  const store = new AdminRecoveryStore();
  const secret = "TechnoLabRecovery#2026";
  const t0 = 1_700_000_000_000;

  for (let i = 0; i < 5; i++) {
    const attempt = store.verifyRecoveryKeyWithLockout("wrong-key", secret, t0 + i * 1000);
    assert.equal(attempt.ok, false);
  }

  // Even the correct key is rejected during lockout window
  const duringLockout = store.verifyRecoveryKeyWithLockout(secret, secret, t0 + 60_000);
  assert.equal(duringLockout.ok, false);

  // Succeeds once lockout expires
  const afterLockout = store.verifyRecoveryKeyWithLockout(
    secret,
    secret,
    t0 + 5000 + KEY_LOCKOUT_MS + 1000
  );
  assert.equal(afterLockout.ok, true);
});
