import crypto from "node:crypto";
import { DEFAULT_ADMIN_EMP_ID, DEFAULT_ADMIN_PHONE, normalizeSaudiMobile } from "./adminTurboCore";

export type AdminRecoveryMethod = "google_owner" | "whatsapp_otp" | "recovery_key";

export interface OtpChallengeRecord {
  salt: string;
  hashHex: string;
  createdAtMs: number;
  expiresAtMs: number;
  attempts: number;
  maxAttempts: number;
}

export interface RecoveryRateState {
  lastOtpRequestMs: number;
  otpRequestTimestamps: number[];
  failedKeyAttempts: number;
  keyLockedUntilMs: number;
}

export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds between OTP requests
export const OTP_MAX_REQUESTS_PER_HOUR = 5;
export const OTP_MAX_ATTEMPTS = 5;
export const KEY_MAX_FAILED_ATTEMPTS = 5;
export const KEY_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
export const DEFAULT_OWNER_ADMIN_EMAIL = "alalkmy777@gmail.com";

export function maskSaudiPhone(phone: string): string {
  const norm = normalizeSaudiMobile(phone, DEFAULT_ADMIN_PHONE);
  if (norm.length < 6) return "****";
  return `${norm.slice(0, 3)}${"*".repeat(Math.max(3, norm.length - 5))}${norm.slice(-2)}`;
}

export function maskEmailAddress(email: string): string {
  const clean = String(email || "").trim().toLowerCase();
  const atIdx = clean.indexOf("@");
  if (atIdx <= 1) return "***";
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyAdminPhoneMatch(candidatePhone: string, registeredAdminPhone: string): boolean {
  const rawCandidate = String(candidatePhone || "").trim();
  if (!rawCandidate) return false;
  const candidateDigits = rawCandidate.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[^0-9]/g, "");
  if (candidateDigits.length < 9) return false;
  const normCandidate = normalizeSaudiMobile(candidateDigits, "");
  const normExpected = normalizeSaudiMobile(registeredAdminPhone, DEFAULT_ADMIN_PHONE);
  if (!normCandidate || !normExpected) return false;
  return timingSafeStringEqual(normCandidate, normExpected);
}

export function validateNewAdminPassword(
  newPassword: string,
  confirmPassword: string
): { valid: boolean; cleaned?: string; error?: string } {
  const cleaned = String(newPassword || "").trim();
  const confirm = String(confirmPassword || "").trim();
  if (cleaned.length < 6) {
    return {
      valid: false,
      error: "يجب أن تتكون كلمة المرور الجديدة للأدمن من 6 خانات على الأقل.",
    };
  }
  if (cleaned.length > 128) {
    return {
      valid: false,
      error: "كلمة المرور طويلة جداً (الحد الأقصى 128 حرفاً).",
    };
  }
  if (cleaned !== confirm) {
    return {
      valid: false,
      error: "كلمة المرور الجديدة وتأكيدها غير متطابقتين.",
    };
  }
  return { valid: true, cleaned };
}

export function hashOtpSecret(otp: string, salt: string): string {
  return crypto.scryptSync(String(otp).trim(), salt, 32).toString("hex");
}

export function verifyOtpSecret(otp: string, salt: string, expectedHashHex: string): boolean {
  const cleanOtp = String(otp || "").trim();
  if (!/^\d{6}$/.test(cleanOtp)) return false;
  const actualHex = hashOtpSecret(cleanOtp, salt);
  return timingSafeStringEqual(actualHex, expectedHashHex);
}

export function verifyAdminRecoveryKey(
  providedKey: string,
  configuredKey: string | undefined
): boolean {
  const expected = String(configuredKey || "").trim();
  const provided = String(providedKey || "").trim();
  if (expected.length < 6 || provided.length === 0) return false;
  return timingSafeStringEqual(provided, expected);
}

export function verifyAdminOwnerEmail(
  email: string | undefined | null,
  emailVerified: boolean | undefined,
  expectedOwnerEmail: string = DEFAULT_OWNER_ADMIN_EMAIL
): boolean {
  if (!emailVerified) return false;
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanExpected = String(expectedOwnerEmail || DEFAULT_OWNER_ADMIN_EMAIL).trim().toLowerCase();
  if (!cleanEmail || !cleanExpected) return false;
  return timingSafeStringEqual(cleanEmail, cleanExpected);
}

export class AdminRecoveryStore {
  private activeOtp: OtpChallengeRecord | null = null;
  private rateState: RecoveryRateState = {
    lastOtpRequestMs: 0,
    otpRequestTimestamps: [],
    failedKeyAttempts: 0,
    keyLockedUntilMs: 0,
  };

  issueOtpChallenge(
    empId: string,
    nowMs: number = Date.now(),
    fixedOtpForTests?: string
  ): { ok: true; otp: string; expiresAtMs: number } | { ok: false; retryAfterSec?: number; error: string } {
    if (String(empId || "").trim() !== DEFAULT_ADMIN_EMP_ID) {
      return { ok: false, error: "الاسترداد الذاتي مخصص لحساب مدير النظام الرئيسي (32726) فقط." };
    }

    const sinceLast = nowMs - this.rateState.lastOtpRequestMs;
    if (this.rateState.lastOtpRequestMs > 0 && sinceLast < OTP_COOLDOWN_MS) {
      const retryAfterSec = Math.ceil((OTP_COOLDOWN_MS - sinceLast) / 1000);
      return {
        ok: false,
        retryAfterSec,
        error: `يرجى الانتظار ${retryAfterSec} ثانية قبل طلب رمز تحقق جديد.`,
      };
    }

    const oneHourAgo = nowMs - 60 * 60 * 1000;
    this.rateState.otpRequestTimestamps = this.rateState.otpRequestTimestamps.filter((t) => t > oneHourAgo);
    if (this.rateState.otpRequestTimestamps.length >= OTP_MAX_REQUESTS_PER_HOUR) {
      return {
        ok: false,
        retryAfterSec: 900,
        error: "تم تجاوز الحد الأقصى لطلبات رمز التحقق خلال الساعة. يرجى المحاولة لاحقاً أو استخدام التحقق بحساب Google المالك.",
      };
    }

    const otp =
      fixedOtpForTests && /^\d{6}$/.test(fixedOtpForTests)
        ? fixedOtpForTests
        : String(crypto.randomInt(100000, 1000000));
    const salt = crypto.randomBytes(16).toString("hex");
    const hashHex = hashOtpSecret(otp, salt);

    this.activeOtp = {
      salt,
      hashHex,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + OTP_TTL_MS,
      attempts: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
    };
    this.rateState.lastOtpRequestMs = nowMs;
    this.rateState.otpRequestTimestamps.push(nowMs);

    return { ok: true, otp, expiresAtMs: this.activeOtp.expiresAtMs };
  }

  verifyAndConsumeOtp(
    empId: string,
    candidateOtp: string,
    nowMs: number = Date.now()
  ): { ok: true } | { ok: false; error: string } {
    if (String(empId || "").trim() !== DEFAULT_ADMIN_EMP_ID) {
      return { ok: false, error: "الرقم الوظيفي غير مخوّل لاسترداد حساب الأدمن." };
    }
    if (!this.activeOtp) {
      return { ok: false, error: "لا يوجد رمز تحقق نشط حالياً. يرجى طلب رمز جديد أولاً." };
    }
    if (nowMs > this.activeOtp.expiresAtMs) {
      this.activeOtp = null;
      return { ok: false, error: "انتهت صلاحية رمز التحقق (10 دقائق). يرجى طلب رمز جديد." };
    }
    if (this.activeOtp.attempts >= this.activeOtp.maxAttempts) {
      this.activeOtp = null;
      return { ok: false, error: "تم استنفاد المحاولات المسموحة لرمز التحقق. يرجى طلب رمز جديد." };
    }

    const normalizedOtp = String(candidateOtp || "")
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/\s+/g, "")
      .trim();

    if (!verifyOtpSecret(normalizedOtp, this.activeOtp.salt, this.activeOtp.hashHex)) {
      this.activeOtp.attempts += 1;
      const remaining = Math.max(0, this.activeOtp.maxAttempts - this.activeOtp.attempts);
      if (remaining === 0) {
        this.activeOtp = null;
        return { ok: false, error: "رمز التحقق غير صحيح وتم إلغاء الرمز لحماية الحساب. اطلب رمزاً جديداً." };
      }
      return { ok: false, error: `رمز التحقق غير صحيح (المحاولات المتبقية: ${remaining}).` };
    }

    // Single-use invalidation upon successful verification
    this.activeOtp = null;
    return { ok: true };
  }

  verifyRecoveryKeyWithLockout(
    providedKey: string,
    configuredKey: string | undefined,
    nowMs: number = Date.now()
  ): { ok: true } | { ok: false; error: string } {
    if (!String(configuredKey || "").trim()) {
      return {
        ok: false,
        error: "مفتاح الاسترداد السري (ADMIN_RECOVERY_KEY) غير مضبوط في إعدادات الخادم حالياً.",
      };
    }
    if (this.rateState.keyLockedUntilMs > nowMs) {
      const minsLeft = Math.ceil((this.rateState.keyLockedUntilMs - nowMs) / 60000);
      return {
        ok: false,
        error: `تم قفل التحقق بمفتاح الاسترداد مؤقتاً لحماية الحساب. يرجى المحاولة بعد ${minsLeft} دقيقة.`,
      };
    }

    if (!verifyAdminRecoveryKey(providedKey, configuredKey)) {
      this.rateState.failedKeyAttempts += 1;
      if (this.rateState.failedKeyAttempts >= KEY_MAX_FAILED_ATTEMPTS) {
        this.rateState.keyLockedUntilMs = nowMs + KEY_LOCKOUT_MS;
        this.rateState.failedKeyAttempts = 0;
        return {
          ok: false,
          error: "تم قفل التحقق بمفتاح الاسترداد لمدة 15 دقيقة بعد عدة محاولات غير صحيحة.",
        };
      }
      const remaining = KEY_MAX_FAILED_ATTEMPTS - this.rateState.failedKeyAttempts;
      return {
        ok: false,
        error: `مفتاح الاسترداد غير صحيح (المحاولات المتبقية: ${remaining}).`,
      };
    }

    this.rateState.failedKeyAttempts = 0;
    this.rateState.keyLockedUntilMs = 0;
    return { ok: true };
  }

  hasActiveOtp(nowMs: number = Date.now()): boolean {
    return Boolean(this.activeOtp && nowMs <= this.activeOtp.expiresAtMs);
  }

  clearAll(): void {
    this.activeOtp = null;
    this.rateState = {
      lastOtpRequestMs: 0,
      otpRequestTimestamps: [],
      failedKeyAttempts: 0,
      keyLockedUntilMs: 0,
    };
  }
}
