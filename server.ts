import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { runMultiTurnLabChat, runTechnoLabGemini } from "./server/gemini.ts";
import { getStoredDatabaseVersion, readStoredDatabase, saveMasterState } from "./server/stateStore.ts";
import { dispatchLabEmailNotification, getEmailDispatchLogs } from "./server/emailDispatcher.ts";
import {
  broadcastGovernanceEvent,
  broadcastSyncUpdate,
  createSnapshot,
  deleteSnapshot,
  getSyncMetrics,
  listActiveSessions,
  listSnapshots,
  recordSessionHeartbeat,
  registerSyncStreamClient,
  restoreSnapshot,
  restoreSnapshotPartial,
  revokeUserSessions,
  unregisterSyncStreamClient,
} from "./server/snapshotStore.ts";
import {
  computeAccreditationReadiness,
  createDefaultAccessGovernance,
  normalizeAccessGovernance,
  resolveEffectiveUserAccess,
  sanitizeHandoverPhotos,
} from "./server/accessGovernance.ts";
import crypto from "node:crypto";
import {
  DEFAULT_ADMIN_EMP_ID,
  DEFAULT_ADMIN_PASSWORD,
  DEFAULT_ADMIN_PHONE,
  DEFAULT_LAB_PHONE,
  DEFAULT_ROLE_PERMISSIONS,
  VALID_STAFF_ROLES,
  createAdminSessionToken,
  normalizeAdminControls,
  normalizeStaffPermissionsUpdate,
  restoreDeletedArchiveRecord,
  verifyAdminPassword,
  verifyAdminSessionToken,
  type StaffMemberRecord,
  type StaffRole,
} from "./server/adminTurboCore.ts";
import {
  AdminRecoveryStore,
  DEFAULT_OWNER_ADMIN_EMAIL,
  OTP_TTL_MS,
  maskEmailAddress,
  maskSaudiPhone,
  validateNewAdminPassword,
  verifyAdminOwnerEmail,
  verifyAdminPhoneMatch,
  type AdminRecoveryMethod,
} from "./server/adminPasswordRecovery.ts";
import { adminAuth } from "./src/lib/firebase-admin.ts";
import { InvalidDomainError, verifyTechnolabsDomain } from "./server/domainVerify.ts";
import {
  getWhatsAppGatewayStatus,
  getWhatsAppLogs,
  normalizeWhatsAppPhone,
  retryWhatsAppNotification,
  sendWhatsAppNotification,
} from "./server/whatsappNotifier.ts";
import {
  auditCloudflareZonesAndRegistrar,
  cleanupPlaceholderDnsRecords,
  deleteCloudflareDnsRecord,
  deployDistToCloudflarePages,
  diagnoseCloudflareSslStrict,
  enforceCloudflareSslStrictOnly,
  enforceCloudflareStrictSslAndDomain,
  getCloudflareStatus,
  provisionCloudflareStorageAndBindings,
  triggerCloudflareActivationCheck,
} from "./server/cloudflare.ts";
import {
  getGithubAuthUrlHandler,
  getGithubRepoDetailsHandler,
  getGithubStatusHandler,
  githubCallbackHandler,
  logoutGithubHandler,
} from "./server/githubAuth.ts";
import { buildCleanProjectZip } from "./server/projectBundle.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function getCliArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith("--")) {
    return process.argv[idx + 1];
  }
  const prefix = `${flag}=`;
  const matched = process.argv.find((arg) => arg.startsWith(prefix));
  return matched ? matched.slice(prefix.length) : undefined;
}

const isProduction = process.env.NODE_ENV === "production";

function resolvePort(): number {
  const cliPort = Number(getCliArg("--port"));
  if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;

  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT || 3000);
  if (Number.isFinite(envPort) && envPort > 0) {
    if (!isProduction && Number.isFinite(nginxPort) && envPort === nginxPort) {
      return defaultAppPort;
    }
    return envPort;
  }
  return defaultAppPort;
}

const PORT = resolvePort();
const HOST = getCliArg("--host") || "0.0.0.0";

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "20mb" }));

  // Lightweight zero-dependency gzip compression for HTML/JS/CSS/JSON (>1KB), bypassing SSE streams
  app.use((req, res, next) => {
    const acceptEnc = String(req.headers["accept-encoding"] || "");
    if (!/\bgzip\b/i.test(acceptEnc) || req.path === "/api/sync/stream") {
      return next();
    }
    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.headersSent || res.getHeader("Content-Encoding")) {
        return origJson(body);
      }
      const raw = Buffer.from(JSON.stringify(body), "utf8");
      if (raw.length < 1024) {
        return origJson(body);
      }
      const gz = zlib.gzipSync(raw, { level: 4 });
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Vary", "Accept-Encoding");
      res.setHeader("Content-Length", String(gz.length));
      return res.end(gz);
    }) as typeof res.json;

    const origSendFile = res.sendFile.bind(res);
    res.sendFile = ((filePath: string, options?: unknown, cb?: unknown) => {
      const ext = path.extname(String(filePath || "")).toLowerCase();
      const compressible = ext === ".html" || ext === ".js" || ext === ".css" || ext === ".json" || ext === ".svg";
      if (!compressible || res.headersSent || res.getHeader("Content-Encoding")) {
        return (origSendFile as (...a: unknown[]) => unknown)(filePath, options, cb);
      }
      try {
        const stat = fs.statSync(filePath);
        if (stat.size < 1024 || stat.size > 5 * 1024 * 1024) {
          return (origSendFile as (...a: unknown[]) => unknown)(filePath, options, cb);
        }
        const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
        res.setHeader("ETag", etag);
        const inm = String(req.headers["if-none-match"] || "");
        if (inm && inm === etag) {
          return res.status(304).end();
        }
        const mimeMap: Record<string, string> = {
          ".html": "text/html; charset=utf-8",
          ".js": "application/javascript; charset=utf-8",
          ".css": "text/css; charset=utf-8",
          ".json": "application/json; charset=utf-8",
          ".svg": "image/svg+xml",
        };
        const raw = fs.readFileSync(filePath);
        const gz = zlib.gzipSync(raw, { level: 5 });
        res.setHeader("Content-Type", mimeMap[ext] || "application/octet-stream");
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        res.setHeader("Content-Length", String(gz.length));
        return res.end(gz);
      } catch {
        return (origSendFile as (...a: unknown[]) => unknown)(filePath, options, cb);
      }
    }) as typeof res.sendFile;

    return next();
  });

  // 1. TechnoLabs Worker Bridge (/api/worker) - Ultra-fast pre-gzipped ETag + SSE real-time sync
  let cachedWorkerPayload: { hash: string; raw: Buffer; gz: Buffer } | null = null;

  app.get("/api/worker", (req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    if (req.query.meta === "1") {
      return res.json(getStoredDatabaseVersion());
    }
    const db = readStoredDatabase();
    if (db.master_state) {
      const hash = db.versionHash || "";
      if (hash) {
        const etag = `"${hash}"`;
        res.setHeader("ETag", etag);
        res.setHeader("X-State-Hash", hash);
        const ifNoneMatch = req.headers["if-none-match"];
        if (ifNoneMatch && ifNoneMatch.replace(/^W\//, "") === etag) {
          return res.status(304).end();
        }
      }
      if (!cachedWorkerPayload || cachedWorkerPayload.hash !== hash || !hash) {
        const raw = Buffer.from(JSON.stringify(db.master_state), "utf8");
        const gz = raw.length >= 1024 ? zlib.gzipSync(raw, { level: 4 }) : raw;
        cachedWorkerPayload = { hash, raw, gz };
      }
      const acceptEnc = String(req.headers["accept-encoding"] || "");
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Vary", "Accept-Encoding");
      if (/\bgzip\b/i.test(acceptEnc) && cachedWorkerPayload.raw.length >= 1024) {
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Content-Length", String(cachedWorkerPayload.gz.length));
        return res.end(cachedWorkerPayload.gz);
      }
      res.setHeader("Content-Length", String(cachedWorkerPayload.raw.length));
      return res.end(cachedWorkerPayload.raw);
    }
    return res.json({ empty: true, version: "v3.5 Pro + AI Autopilot" });
  });

  app.get("/api/worker/version", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    return res.json(getStoredDatabaseVersion());
  });

  // Real-time Server-Sent Events stream for instant (<150ms) cross-device sync & governance push
  app.get("/api/sync/stream", (req, res) => {
    const clientId = registerSyncStreamClient(res, {
      emp_id: typeof req.query.emp_id === "string" ? req.query.emp_id : undefined,
      name: typeof req.query.name === "string" ? req.query.name : undefined,
      role: typeof req.query.role === "string" ? req.query.role : undefined,
      section: typeof req.query.section === "string" ? req.query.section : undefined,
      activeScreen: typeof req.query.screen === "string" ? req.query.screen : undefined,
      userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : "",
    });
    req.on("close", () => {
      unregisterSyncStreamClient(clientId);
    });
  });

  app.get("/api/sync/metrics", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    return res.json(getSyncMetrics());
  });

  // Live session heartbeat so Admin can monitor active users and their current screens
  app.post("/api/sessions/heartbeat", (req, res) => {
    const body = req.body || {};
    const empId = String(body.emp_id || "").trim();
    if (!empId) return res.json({ success: true });
    const session = recordSessionHeartbeat({
      sessionId: typeof body.sessionId === "string" ? body.sessionId : undefined,
      emp_id: empId,
      name: typeof body.name === "string" ? body.name : undefined,
      role: typeof body.role === "string" ? body.role : undefined,
      section: typeof body.section === "string" ? body.section : undefined,
      activeScreen: typeof body.activeScreen === "string" ? body.activeScreen : undefined,
      userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : "",
    });
    return res.json({ success: true, session });
  });

  // Effective Server-Authoritative Governance Resolution for any logged-in user or guest
  app.get("/api/governance/effective", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const empId = typeof req.query.emp_id === "string" ? req.query.emp_id.trim() : "";
    const db = readStoredDatabase();
    const staffList = Array.isArray(db.master_state?.staff)
      ? (db.master_state?.staff as StaffMemberRecord[])
      : [];
    const matched = empId ? staffList.find((s) => String(s.emp_id || "").trim() === empId) : null;
    const roleHint = typeof req.query.role === "string" ? req.query.role.trim() : matched?.role || "";
    const effective = resolveEffectiveUserAccess(
      db.master_state?.accessGovernance,
      empId
        ? { emp_id: empId, role: matched?.role || roleHint || "staff", section: matched?.section || "" }
        : null
    );
    return res.json({ success: true, effective });
  });

  // Staff broadcast read acknowledgement
  app.post("/api/broadcast/ack", (req, res) => {
    const empId = String(req.body?.emp_id || "").trim();
    const name = String(req.body?.name || "").trim();
    if (!empId) return res.status(400).json({ success: false, error: "الرقم الوظيفي مطلوب." });
    const db = readStoredDatabase();
    if (!db.master_state) return res.status(400).json({ success: false, error: "لا توجد قاعدة بيانات." });

    const gov = normalizeAccessGovernance(db.master_state.accessGovernance);
    if (!gov.broadcast) return res.json({ success: true, acknowledged: true });
    if (!gov.broadcast.acknowledgedBy.some((a) => a.emp_id === empId)) {
      gov.broadcast.acknowledgedBy.unshift({
        emp_id: empId,
        name: name || empId,
        at: new Date().toLocaleString("en-GB"),
      });
      gov.updatedAt = new Date().toISOString();
      const existingLogs = Array.isArray(db.master_state.auditLogs) ? db.master_state.auditLogs : [];
      const saved = saveMasterState({
        ...db.master_state,
        accessGovernance: gov,
        auditLogs: [
          {
            user: `${name || empId} (${empId})`,
            action: `تأكيد قراءة تعميم الأدمن: "${gov.broadcast.message.slice(0, 60)}"`,
            time: new Date().toLocaleString("en-GB"),
          },
          ...existingLogs.slice(0, 299),
        ],
      });
      broadcastGovernanceEvent("broadcast_updated", {
        broadcast: gov.broadcast,
        versionHash: saved.versionHash || "",
      });
    }
    return res.json({ success: true, broadcast: gov.broadcast });
  });

  // Ensure Admin (32726) default password (admin0000) & official phones (0505610803 / 0543296054) are persisted
  const ADMIN_TOKEN_SECRET =
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    crypto.randomBytes(32).toString("hex");

  try {
    const bootDb = readStoredDatabase();
    if (bootDb.master_state) {
      const existingPwds =
        bootDb.master_state.staffPasswords && typeof bootDb.master_state.staffPasswords === "object"
          ? { ...(bootDb.master_state.staffPasswords as Record<string, string>) }
          : {};
      let needsBootSave = false;
      if (!existingPwds[DEFAULT_ADMIN_EMP_ID]) {
        existingPwds[DEFAULT_ADMIN_EMP_ID] = DEFAULT_ADMIN_PASSWORD;
        needsBootSave = true;
      }
      const nextControls = normalizeAdminControls(bootDb.master_state.adminControls);
      if (!bootDb.master_state.adminControls || bootDb.master_state.labPhone !== nextControls.labPhone) {
        needsBootSave = true;
      }
      if (needsBootSave) {
        saveMasterState({
          ...bootDb.master_state,
          staffPasswords: existingPwds,
          adminPhone: nextControls.adminPhone,
          labPhone: nextControls.labPhone,
          waTargetPhone: normalizeWhatsAppPhone(
            String(bootDb.master_state.waTargetPhone || nextControls.adminPhone)
          ),
          waLabPhone: normalizeWhatsAppPhone(nextControls.labPhone),
          adminControls: nextControls,
        });
      }
    }
  } catch {
    // Non-fatal boot migration
  }

  // Strict Jamal Admin (32726) authentication endpoint
  app.post("/api/admin/auth", (req, res) => {
    const empId = String(req.body?.emp_id || "").trim();
    const password = String(req.body?.password || "").trim();
    const db = readStoredDatabase();
    if (!verifyAdminPassword(db.master_state, empId, password)) {
      return res.status(401).json({
        success: false,
        error: "بيانات الدخول الإدارية غير صحيحة. هذه الصفحة مخصصة لمدير النظام فقط (32726).",
      });
    }
    const token = createAdminSessionToken(DEFAULT_ADMIN_EMP_ID, ADMIN_TOKEN_SECRET);
    const controls = normalizeAdminControls(db.master_state?.adminControls);
    return res.json({
      success: true,
      token,
      emp_id: DEFAULT_ADMIN_EMP_ID,
      controls,
    });
  });

  // Admin (32726) Self-Service Password Recovery Store & Endpoints
  const adminRecoveryStore = new AdminRecoveryStore();

  app.get("/api/admin/password-recovery/status", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const db = readStoredDatabase();
    const controls = normalizeAdminControls(db.master_state?.adminControls);
    const ownerEmail = (process.env.ADMIN_OWNER_EMAIL || DEFAULT_OWNER_ADMIN_EMAIL).trim().toLowerCase();
    const waStatus = getWhatsAppGatewayStatus(process.env, controls.adminPhone);
    const recoveryKeyConfigured = String(process.env.ADMIN_RECOVERY_KEY || "").trim().length >= 6;
    return res.json({
      success: true,
      adminEmpId: DEFAULT_ADMIN_EMP_ID,
      googleOwnerEnabled: true,
      maskedOwnerEmail: maskEmailAddress(ownerEmail),
      whatsappGatewayConfigured: waStatus.configured,
      whatsappProviderLabel: waStatus.providerLabel,
      maskedAdminPhone: maskSaudiPhone(controls.adminPhone),
      recoveryKeyConfigured,
      hasActiveOtp: adminRecoveryStore.hasActiveOtp(),
    });
  });

  app.post("/api/admin/password-recovery/request", async (req, res) => {
    const empId = String(req.body?.emp_id || "").trim();
    const adminPhone = String(req.body?.adminPhone || "").trim();

    if (empId !== DEFAULT_ADMIN_EMP_ID) {
      return res.status(400).json({
        success: false,
        error: "الاسترداد الذاتي عبر النظام مخصص لحساب مدير النظام (32726) فقط. لاستعادة حساب موظف يرجى التواصل مع الأدمن.",
      });
    }

    const db = readStoredDatabase();
    const controls = normalizeAdminControls(db.master_state?.adminControls);
    if (!verifyAdminPhoneMatch(adminPhone, controls.adminPhone)) {
      return res.status(403).json({
        success: false,
        error: "رقم الجوال المدخل لا يطابق رقم جوال الأدمن المعتمد في النظام.",
      });
    }

    const waStatus = getWhatsAppGatewayStatus(process.env, controls.adminPhone);
    if (!waStatus.configured) {
      return res.status(400).json({
        success: false,
        code: "WHATSAPP_GATEWAY_NOT_CONFIGURED",
        error:
          "بوابة الإرسال التلقائي لواتساب غير مفعّلة على الخادم حالياً. استخدم خيار «التحقق بحساب Google المالك» للاسترداد الفوري أو اضبط ADMIN_RECOVERY_KEY في إعدادات الخادم.",
      });
    }

    const issued = adminRecoveryStore.issueOtpChallenge(empId);
    if (!issued.ok) {
      return res.status(429).json({
        success: false,
        retryAfterSec: issued.retryAfterSec,
        error: issued.error,
      });
    }

    try {
      const targetPhone = normalizeWhatsAppPhone(controls.adminPhone);
      const delivery = await sendWhatsAppNotification(
        "SYSTEM",
        "رمز استرداد كلمة مرور الأدمن (TechnoLab)",
        `رمز التحقق لمرة واحدة (OTP) لإعادة تعيين كلمة مرور حساب الأدمن (32726): *${issued.otp}*\nصالح لمدة 10 دقائق فقط. لا تشارك هذا الرمز مع أي شخص.`,
        targetPhone,
        { redactLog: true }
      );

      if (!delivery || delivery.status !== "SENT") {
        adminRecoveryStore.clearAll();
        return res.status(502).json({
          success: false,
          error:
            "تعذر تسليم رمز التحقق عبر بوابة واتساب حالياً. يرجى استخدام خيار «التحقق بحساب Google المالك» للاسترداد الفوري.",
        });
      }

      return res.json({
        success: true,
        delivery: "whatsapp_gateway",
        maskedPhone: maskSaudiPhone(controls.adminPhone),
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
        message: `تم إرسال رمز تحقق مكون من 6 أرقام إلى جوال الأدمن المسجل (${maskSaudiPhone(controls.adminPhone)}).`,
      });
    } catch {
      adminRecoveryStore.clearAll();
      return res.status(502).json({
        success: false,
        error: "حدث خطأ أثناء إرسال رمز التحقق عبر واتساب. يرجى استخدام التحقق بحساب Google المالك.",
      });
    }
  });

  app.post("/api/admin/password-recovery/verify", async (req, res) => {
    const empId = String(req.body?.emp_id || "").trim();
    const method = String(req.body?.method || "").trim() as AdminRecoveryMethod;
    const newPassword = String(req.body?.newPassword || "");
    const confirmPassword = String(req.body?.confirmPassword || "");

    if (empId !== DEFAULT_ADMIN_EMP_ID) {
      return res.status(403).json({
        success: false,
        error: "إعادة تعيين كلمة مرور الأدمن محصورة بالرقم الوظيفي (32726) فقط.",
      });
    }

    const pwdCheck = validateNewAdminPassword(newPassword, confirmPassword);
    if (!pwdCheck.valid || !pwdCheck.cleaned) {
      return res.status(400).json({
        success: false,
        error: pwdCheck.error || "كلمة المرور الجديدة غير صالحة.",
      });
    }

    let methodAuditLabel = "";
    if (method === "google_owner") {
      const idToken = String(req.body?.firebaseIdToken || "").trim();
      if (!idToken) {
        return res.status(400).json({
          success: false,
          error: "يرجى إتمام التحقق عبر حساب Google المالك أولاً.",
        });
      }
      try {
        const decoded = await adminAuth.verifyIdToken(idToken);
        const expectedOwnerEmail = (process.env.ADMIN_OWNER_EMAIL || DEFAULT_OWNER_ADMIN_EMAIL)
          .trim()
          .toLowerCase();
        if (!verifyAdminOwnerEmail(decoded.email, Boolean(decoded.email_verified), expectedOwnerEmail)) {
          return res.status(403).json({
            success: false,
            error: `حساب Google المُستخدم (${decoded.email || "غير معروف"}) لا يطابق بريد مالك النظام المعتمد (${maskEmailAddress(expectedOwnerEmail)}).`,
          });
        }
        methodAuditLabel = `حساب Google المالك (${maskEmailAddress(decoded.email || expectedOwnerEmail)})`;
      } catch (err) {
        return res.status(401).json({
          success: false,
          error: "تعذر التحقق من جلسة Google. يرجى إعادة النقر على زر التحقق بحساب Google والمحاولة مجدداً.",
          detail: err instanceof Error ? err.message : undefined,
        });
      }
    } else if (method === "whatsapp_otp") {
      const otpCode = String(req.body?.otpCode || "").trim();
      const otpCheck = adminRecoveryStore.verifyAndConsumeOtp(empId, otpCode);
      if (!otpCheck.ok) {
        return res.status(401).json({
          success: false,
          error: otpCheck.error,
        });
      }
      methodAuditLabel = "رمز تحقق OTP عبر واتساب الأدمن";
    } else if (method === "recovery_key") {
      const recoveryKey = String(req.body?.recoveryKey || "").trim();
      const keyCheck = adminRecoveryStore.verifyRecoveryKeyWithLockout(
        recoveryKey,
        process.env.ADMIN_RECOVERY_KEY
      );
      if (!keyCheck.ok) {
        return res.status(401).json({
          success: false,
          error: keyCheck.error,
        });
      }
      methodAuditLabel = "مفتاح الاسترداد السري (ADMIN_RECOVERY_KEY)";
    } else {
      return res.status(400).json({
        success: false,
        error: "طريقة الاسترداد المختارة غير مدعومة.",
      });
    }

    const db = readStoredDatabase();
    const baseState = db.master_state && typeof db.master_state === "object" ? db.master_state : {};
    const existingPwds =
      baseState.staffPasswords && typeof baseState.staffPasswords === "object"
        ? { ...(baseState.staffPasswords as Record<string, string>) }
        : {};
    existingPwds[DEFAULT_ADMIN_EMP_ID] = pwdCheck.cleaned;

    const existingLogs = Array.isArray(baseState.auditLogs)
      ? (baseState.auditLogs as Array<Record<string, unknown>>)
      : [];
    const saved = saveMasterState({
      ...baseState,
      staffPasswords: existingPwds,
      auditLogs: [
        {
          user: `Jamal Asiri (${DEFAULT_ADMIN_EMP_ID}) [RECOVERY]`,
          action: `إعادة تعيين كلمة مرور الأدمن عبر ${methodAuditLabel}`,
          time: new Date().toLocaleString("en-GB"),
        },
        ...existingLogs.slice(0, 299),
      ],
    });

    broadcastSyncUpdate({
      versionHash: saved.versionHash || "",
      updatedAt: saved.updatedAt || new Date().toISOString(),
      reason: "admin_password_recovered",
    });

    const token = createAdminSessionToken(DEFAULT_ADMIN_EMP_ID, ADMIN_TOKEN_SECRET);
    const controls = normalizeAdminControls(saved.master_state?.adminControls);
    return res.json({
      success: true,
      token,
      emp_id: DEFAULT_ADMIN_EMP_ID,
      controls,
      message: "تم التحقق من هويتك وتعيين كلمة المرور الجديدة لحساب الأدمن (32726) بنجاح.",
    });
  });

  // Strict server-side Admin-Only Guard: blocks all non-admin users from invoking Admin APIs
  const requireJamalAdmin: express.RequestHandler = (req, res, next) => {
    const rawHeader =
      (typeof req.headers["x-admin-token"] === "string" ? req.headers["x-admin-token"] : "") ||
      (typeof req.headers.authorization === "string" && req.headers.authorization.startsWith("Bearer ")
        ? req.headers.authorization.slice(7).trim()
        : "");
    const verified = verifyAdminSessionToken(rawHeader, ADMIN_TOKEN_SECRET);
    if (!verified.valid) {
      return res.status(403).json({
        success: false,
        error: "صلاحية مرفوضة: لوحة التحكم الإدارية مخصصة لحساب الأدمن (32726) فقط.",
      });
    }
    return next();
  };

  app.post("/api/sync/broadcast", requireJamalAdmin, (_req, res) => {
    const db = readStoredDatabase();
    const delivered = broadcastSyncUpdate({
      versionHash: db.versionHash || "",
      updatedAt: db.updatedAt || new Date().toISOString(),
      reason: "admin_manual_broadcast",
    });
    return res.json({
      success: true,
      delivered,
      metrics: getSyncMetrics(),
    });
  });

  // Admin God-Mode System Controls, Contacts (0505610803 / 0543296054), Locks & Global Broadcast
  app.get("/api/admin/controls", requireJamalAdmin, (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const db = readStoredDatabase();
    const controls = normalizeAdminControls(db.master_state?.adminControls);
    return res.json({
      success: true,
      controls,
      deletedArchive: Array.isArray(db.master_state?.deletedArchive) ? db.master_state.deletedArchive : [],
    });
  });

  app.post("/api/admin/controls", requireJamalAdmin, (req, res) => {
    const started = Date.now();
    const db = readStoredDatabase();
    if (!db.master_state) {
      return res.status(400).json({ success: false, error: "لا توجد قاعدة بيانات محملة بعد." });
    }
    const nextControls = normalizeAdminControls({
      ...(db.master_state.adminControls && typeof db.master_state.adminControls === "object"
        ? (db.master_state.adminControls as Record<string, unknown>)
        : {}),
      ...(req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {}),
    });

    const waAdmin = normalizeWhatsAppPhone(nextControls.adminPhone, "966505610803");
    const waLab = normalizeWhatsAppPhone(nextControls.labPhone, "966543296054");
    const primaryTarget = nextControls.waRoutingMode === "lab" ? waLab : waAdmin;

    const currentStaff = Array.isArray(db.master_state.staff)
      ? (db.master_state.staff as StaffMemberRecord[])
      : [];
    const nextStaff = currentStaff.map((s) =>
      String(s.emp_id).trim() === DEFAULT_ADMIN_EMP_ID ? { ...s, phone: nextControls.adminPhone } : s
    );

    const existingLogs = Array.isArray(db.master_state.auditLogs) ? db.master_state.auditLogs : [];
    const nextLogs = [
      {
        user: "Jamal Asiri (32726) [ADMIN]",
        action: `تحديث إعدادات التحكم الشامل وأرقام التواصل (الأدمن: ${nextControls.adminPhone} · المختبر: ${nextControls.labPhone})`,
        time: new Date().toLocaleString("en-GB"),
      },
      ...existingLogs.slice(0, 299),
    ];

    const saved = saveMasterState({
      ...db.master_state,
      staff: nextStaff,
      adminPhone: nextControls.adminPhone,
      labPhone: nextControls.labPhone,
      waTargetPhone: primaryTarget,
      waLabPhone: waLab,
      adminControls: nextControls,
      auditLogs: nextLogs,
    });

    broadcastSyncUpdate({
      versionHash: saved.versionHash || "",
      updatedAt: saved.updatedAt,
      reason: "admin_controls_update",
      pushLatencyMs: Date.now() - started,
    });

    return res.json({
      success: true,
      controls: nextControls,
      versionHash: saved.versionHash,
      updatedAt: saved.updatedAt,
    });
  });

  // Admin Direct Password Control (Own Admin password or any staff member)
  app.post("/api/admin/change-password", requireJamalAdmin, (req, res) => {
    const started = Date.now();
    const targetEmpId = String(req.body?.emp_id || DEFAULT_ADMIN_EMP_ID).trim();
    const newPassword = String(req.body?.newPassword || "").trim();
    if (newPassword.length < 4) {
      return res.status(400).json({ success: false, error: "يجب أن تتكون كلمة المرور الجديدة من 4 خانات على الأقل." });
    }
    const db = readStoredDatabase();
    if (!db.master_state) {
      return res.status(400).json({ success: false, error: "لا توجد قاعدة بيانات محملة بعد." });
    }
    const existingPwds =
      db.master_state.staffPasswords && typeof db.master_state.staffPasswords === "object"
        ? { ...(db.master_state.staffPasswords as Record<string, string>) }
        : {};
    existingPwds[targetEmpId] = newPassword;

    const existingLogs = Array.isArray(db.master_state.auditLogs) ? db.master_state.auditLogs : [];
    const nextLogs = [
      {
        user: "Jamal Asiri (32726) [ADMIN]",
        action:
          targetEmpId === DEFAULT_ADMIN_EMP_ID
            ? "تحديث كلمة مرور حساب الأدمن الرئيسي (32726)"
            : `تعيين كلمة مرور جديدة للموظف (${targetEmpId}) بواسطة الأدمن`,
        time: new Date().toLocaleString("en-GB"),
      },
      ...existingLogs.slice(0, 299),
    ];

    const saved = saveMasterState({
      ...db.master_state,
      staffPasswords: existingPwds,
      auditLogs: nextLogs,
    });
    broadcastSyncUpdate({
      versionHash: saved.versionHash || "",
      updatedAt: saved.updatedAt,
      reason: "admin_password_update",
      pushLatencyMs: Date.now() - started,
    });

    return res.json({
      success: true,
      emp_id: targetEmpId,
      versionHash: saved.versionHash,
    });
  });

  // Admin Dual WhatsApp Dispatch (Admin Mobile 0505610803, Lab Mobile 0543296054, or Both)
  app.post("/api/admin/whatsapp/dispatch", requireJamalAdmin, async (req, res) => {
    const db = readStoredDatabase();
    const controls = normalizeAdminControls(db.master_state?.adminControls);
    const target = String(req.body?.target || controls.waRoutingMode || "both");
    const title = String(req.body?.title || "تنبيه إداري من TechnoLabs Pro").trim();
    const message = String(
      req.body?.message ||
        `رسالة مباشرة من لوحة تحكم الأدمن (جمال عسيري - 32726)\nجوال الأدمن: ${controls.adminPhone}\nجوال المختبر: ${controls.labPhone}`
    ).trim();

    const phones: Array<{ label: string; phone: string }> = [];
    if (target === "admin" || target === "both") {
      phones.push({ label: "جوال الأدمن", phone: controls.adminPhone });
    }
    if (target === "lab" || target === "both") {
      phones.push({ label: "جوال المختبر", phone: controls.labPhone });
    }
    if (phones.length === 0) {
      phones.push({ label: "جوال الأدمن", phone: DEFAULT_ADMIN_PHONE });
    }

    const results = [];
    for (const entry of phones) {
      const log = await sendWhatsAppNotification("SYSTEM", title, message, entry.phone);
      results.push({ label: entry.label, phone: entry.phone, log });
    }
    return res.json({ success: true, results });
  });

  // Admin Deleted Archive Recovery Vault
  app.post("/api/admin/archive/restore", requireJamalAdmin, (req, res) => {
    const started = Date.now();
    const archiveId = String(req.body?.archiveId || "").trim();
    const db = readStoredDatabase();
    if (!db.master_state || !archiveId) {
      return res.status(400).json({ success: false, error: "معرف السجل المؤرشف مطلوب." });
    }
    const result = restoreDeletedArchiveRecord(db.master_state, archiveId);
    if (!result.restored) {
      return res.status(404).json({ success: false, error: "السجل غير موجود في أرشيف المحذوفات." });
    }
    const existingLogs = Array.isArray(result.nextState.auditLogs) ? result.nextState.auditLogs : [];
    const saved = saveMasterState({
      ...result.nextState,
      _explicitClearArchive: true,
      auditLogs: [
        {
          user: "Jamal Asiri (32726) [ADMIN]",
          action: `استرجاع سجل محذوف من أرشيف الأدمن: ${result.title || archiveId}`,
          time: new Date().toLocaleString("en-GB"),
        },
        ...existingLogs.slice(0, 299),
      ],
    });
    broadcastSyncUpdate({
      versionHash: saved.versionHash || "",
      updatedAt: saved.updatedAt,
      reason: "admin_archive_restore",
      pushLatencyMs: Date.now() - started,
    });
    return res.json({
      success: true,
      restoredTitle: result.title,
      deletedArchive: saved.master_state?.deletedArchive || [],
      versionHash: saved.versionHash,
    });
  });

  // Admin Snapshot Vault & Point-in-Time Recovery API
  app.get("/api/admin/snapshots", requireJamalAdmin, (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    return res.json({ snapshots: listSnapshots() });
  });

  app.post("/api/admin/snapshots", requireJamalAdmin, (req, res) => {
    try {
      const label = typeof req.body?.label === "string" ? req.body.label : "";
      const createdBy = typeof req.body?.createdBy === "string" ? req.body.createdBy : "Jamal Asiri (32726)";
      const snapshot = createSnapshot(label, createdBy);
      return res.json({ success: true, snapshot, snapshots: listSnapshots() });
    } catch (err) {
      return res.status(400).json({
        success: false,
        error: err instanceof Error ? err.message : "Failed to create snapshot",
      });
    }
  });

  app.post("/api/admin/snapshots/:id/restore", requireJamalAdmin, (req, res) => {
    try {
      const result = restoreSnapshot(req.params.id);
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(404).json({
        success: false,
        error: err instanceof Error ? err.message : "Snapshot restore failed",
      });
    }
  });

  app.post("/api/admin/snapshots/:id/restore-partial", requireJamalAdmin, (req, res) => {
    try {
      const sections = Array.isArray(req.body?.sections) ? (req.body.sections as string[]) : [];
      const result = restoreSnapshotPartial(req.params.id, sections);
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(400).json({
        success: false,
        error: err instanceof Error ? err.message : "Partial snapshot restore failed",
      });
    }
  });

  app.delete("/api/admin/snapshots/:id", requireJamalAdmin, (req, res) => {
    const deleted = deleteSnapshot(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: "Snapshot not found" });
    }
    return res.json({ success: true, snapshots: listSnapshots() });
  });

  // Admin Master Access Governance (Full Screen, Workspace, Feature Flags, Role Presets & Per-User Overrides)
  app.get("/api/admin/governance", requireJamalAdmin, (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const db = readStoredDatabase();
    const governance = normalizeAccessGovernance(db.master_state?.accessGovernance);
    const readiness = computeAccreditationReadiness(db.master_state);
    return res.json({
      success: true,
      governance,
      sessions: listActiveSessions(),
      readiness,
    });
  });

  app.post("/api/admin/governance", requireJamalAdmin, (req, res) => {
    const started = Date.now();
    const db = readStoredDatabase();
    if (!db.master_state) {
      return res.status(400).json({ success: false, error: "لا توجد قاعدة بيانات محملة بعد." });
    }
    const incoming = req.body?.governance || req.body || {};
    const nextGovernance = normalizeAccessGovernance({
      ...incoming,
      version: Number(incoming.version || 1) + 1,
      updatedAt: new Date().toISOString(),
    });

    // Keep legacy adminControls maintenanceReadOnly in sync with governance globalReadOnly
    const existingControls = normalizeAdminControls(db.master_state.adminControls);
    const syncedControls = {
      ...existingControls,
      maintenanceReadOnly: nextGovernance.globalPolicy.globalReadOnly.enabled,
    };

    const existingLogs = Array.isArray(db.master_state.auditLogs) ? db.master_state.auditLogs : [];
    const saved = saveMasterState({
      ...db.master_state,
      adminControls: syncedControls,
      accessGovernance: nextGovernance,
      auditLogs: [
        {
          user: "Jamal Asiri (32726) [ADMIN]",
          action: "تحديث منظومة التحكم الشامل في شاشات وخواص المستخدمين وبثها لحظياً",
          time: new Date().toLocaleString("en-GB"),
        },
        ...existingLogs.slice(0, 299),
      ],
    });

    const delivered = broadcastGovernanceEvent("policy_updated", {
      versionHash: saved.versionHash || "",
      updatedAt: nextGovernance.updatedAt,
      reason: "admin_governance_update",
    });
    broadcastSyncUpdate({
      versionHash: saved.versionHash || "",
      updatedAt: saved.updatedAt,
      reason: "admin_governance_update",
      pushLatencyMs: Date.now() - started,
    });

    return res.json({
      success: true,
      governance: nextGovernance,
      delivered,
      versionHash: saved.versionHash,
    });
  });

  app.post("/api/admin/governance/reset", requireJamalAdmin, (_req, res) => {
    const db = readStoredDatabase();
    if (!db.master_state) {
      return res.status(400).json({ success: false, error: "لا توجد قاعدة بيانات محملة بعد." });
    }
    const defaults = createDefaultAccessGovernance();
    const existingLogs = Array.isArray(db.master_state.auditLogs) ? db.master_state.auditLogs : [];
    const saved = saveMasterState({
      ...db.master_state,
      accessGovernance: defaults,
      auditLogs: [
        {
          user: "Jamal Asiri (32726) [ADMIN]",
          action: "استعادة الإعدادات الافتراضية الآمنة لمنظومة الشاشات والخواص",
          time: new Date().toLocaleString("en-GB"),
        },
        ...existingLogs.slice(0, 299),
      ],
    });
    const delivered = broadcastGovernanceEvent("policy_updated", {
      versionHash: saved.versionHash || "",
      updatedAt: defaults.updatedAt,
      reason: "admin_governance_reset",
    });
    return res.json({ success: true, governance: defaults, delivered });
  });

  // Admin Live Broadcast Banner with optional mandatory read acknowledgement
  app.post("/api/admin/broadcast", requireJamalAdmin, (req, res) => {
    const db = readStoredDatabase();
    if (!db.master_state) {
      return res.status(400).json({ success: false, error: "لا توجد قاعدة بيانات محملة بعد." });
    }
    const gov = normalizeAccessGovernance(db.master_state.accessGovernance);
    const msg = typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 400) : "";
    const tone = req.body?.tone === "warning" || req.body?.tone === "urgent" ? req.body.tone : "info";
    const requireAck = Boolean(req.body?.requireAck);

    gov.broadcast = msg
      ? {
          id: `bc_${Date.now()}`,
          message: msg,
          tone,
          requireAck,
          createdAt: new Date().toISOString(),
          createdBy: "Jamal Asiri (32726)",
          acknowledgedBy: [],
        }
      : null;
    gov.updatedAt = new Date().toISOString();

    const existingControls = normalizeAdminControls(db.master_state.adminControls);
    const syncedControls = {
      ...existingControls,
      globalAnnouncement: msg,
      globalAnnouncementTone: tone as "info" | "warning" | "urgent",
    };

    const existingLogs = Array.isArray(db.master_state.auditLogs) ? db.master_state.auditLogs : [];
    const saved = saveMasterState({
      ...db.master_state,
      adminControls: syncedControls,
      accessGovernance: gov,
      auditLogs: [
        {
          user: "Jamal Asiri (32726) [ADMIN]",
          action: msg ? `إرسال بث إداري عاجل للمستخدمين: "${msg.slice(0, 70)}"` : "إزالة شريط البث الإداري",
          time: new Date().toLocaleString("en-GB"),
        },
        ...existingLogs.slice(0, 299),
      ],
    });

    const delivered = broadcastGovernanceEvent("broadcast_updated", {
      broadcast: gov.broadcast,
      versionHash: saved.versionHash || "",
    });
    broadcastSyncUpdate({
      versionHash: saved.versionHash || "",
      updatedAt: saved.updatedAt,
      reason: "admin_broadcast",
    });

    return res.json({ success: true, broadcast: gov.broadcast, delivered });
  });

  // Admin Live Sessions Inspector & Remote Force Logout
  app.get("/api/admin/sessions", requireJamalAdmin, (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    return res.json({ success: true, sessions: listActiveSessions() });
  });

  app.post("/api/admin/sessions/revoke", requireJamalAdmin, (req, res) => {
    const targetEmpId = String(req.body?.emp_id || "").trim();
    const reason = String(req.body?.reason || "تم إنهاء الجلسة بواسطة مدير النظام (Jamal Asiri)").trim();
    if (!targetEmpId || targetEmpId === DEFAULT_ADMIN_EMP_ID) {
      return res.status(400).json({ success: false, error: "لا يمكن إنهاء جلسة الأدمن الرئيسي (32726)." });
    }
    const delivered = revokeUserSessions(targetEmpId, reason);
    const db = readStoredDatabase();
    if (db.master_state) {
      const existingLogs = Array.isArray(db.master_state.auditLogs) ? db.master_state.auditLogs : [];
      saveMasterState({
        ...db.master_state,
        auditLogs: [
          {
            user: "Jamal Asiri (32726) [ADMIN]",
            action:
              targetEmpId === "ALL_NON_ADMIN"
                ? "إنهاء جميع جلسات المستخدمين النشطة عن بُعد (عدا الأدمن)"
                : `إنهاء جلسة الموظف (${targetEmpId}) عن بُعد بواسطة الأدمن`,
            time: new Date().toLocaleString("en-GB"),
          },
          ...existingLogs.slice(0, 299),
        ],
      });
    }
    return res.json({ success: true, delivered, sessions: listActiveSessions() });
  });

  // Package 6: Gemini Executive Brief for Admin
  app.post("/api/admin/ai-executive-brief", requireJamalAdmin, async (_req, res) => {
    const db = readStoredDatabase();
    const readiness = computeAccreditationReadiness(db.master_state);
    const inv = Array.isArray(db.master_state?.inventory) ? (db.master_state?.inventory as Array<Record<string, unknown>>) : [];
    const handovers = Array.isArray(db.master_state?.handovers) ? (db.master_state?.handovers as Array<Record<string, unknown>>) : [];
    const prompt = [
      "أعد موجزاً تنفيذياً سريرياً وإدارياً مختصراً باللغة العربية لمدير المختبر (الأدمن جمال عسيري) بناءً على هذه الأرقام الحية فقط:",
      `- جاهزية الاعتماد الكلية: ${readiness.overallPercent}%`,
      ...readiness.pillars.map((p) => `- ${p.label} (${p.standard}): ${p.score}% (${p.detail})`),
      `- عدد الأصناف بالمخزون: ${inv.length}`,
      `- عدد تسليمات الشفت المسجلة: ${handovers.length} (منها ${readiness.handoversWithPhotos} موثقة بالصور)`,
      handovers.length > 0 ? `- آخر تسليم شفت: ${String(handovers[0].user || "")}: ${String(handovers[0].text || "")}` : "",
      "أعطني 4 نقاط مركزة: (1) أبرز خطر تشغيلي اليوم، (2) توصية لتقليل هدر الكواشف، (3) توصية رفع جاهزية CAP/CBAHI، (4) خلاصة تسليم الشفتات.",
    ]
      .filter(Boolean)
      .join("\n");

    try {
      const result = await runTechnoLabGemini({
        action: "chat",
        promptText: prompt,
        liveContext: { readiness, staffCount: Array.isArray(db.master_state?.staff) ? db.master_state?.staff.length : 0 },
      });
      return res.json({ success: true, brief: result.reply || "", model: result.model || "gemini-4-hydrogen", readiness });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : "تعذر توليد الموجز التنفيذي عبر Gemini حالياً.",
        readiness,
      });
    }
  });

  // Package 4: Lightweight Delta Patch Sync endpoint (<50ms partial state updates)
  app.post("/api/worker/delta", (req, res) => {
    const started = Date.now();
    const { patch, actorEmpId } = req.body || {};
    if (!patch || typeof patch !== "object") {
      return res.status(400).json({ success: false, error: "Invalid delta patch" });
    }
    const db = readStoredDatabase();
    const current = (db.master_state || {}) as Record<string, unknown>;
    const actor = String(actorEmpId || "").trim();
    if (actor && actor !== DEFAULT_ADMIN_EMP_ID) {
      const effective = resolveEffectiveUserAccess(current.accessGovernance, { emp_id: actor });
      if (effective.maintenanceBlocked || effective.suspended || effective.globalReadOnly) {
        return res.status(403).json({
          success: false,
          error: effective.maintenanceBlocked
            ? effective.maintenanceMessage
            : effective.suspended
              ? "حسابك موقوف مؤقتاً بواسطة الأدمن."
              : effective.globalReadOnlyReason,
        });
      }
    }

    const sanitizedPatch: Record<string, unknown> = { ...(patch as Record<string, unknown>) };
    if (Array.isArray(sanitizedPatch.handovers)) {
      sanitizedPatch.handovers = (sanitizedPatch.handovers as Array<Record<string, unknown>>).map((h) => ({
        ...h,
        photos: sanitizeHandoverPhotos(h.photos),
      }));
    }

    const saved = saveMasterState({
      ...current,
      ...sanitizedPatch,
    });
    const pushLatencyMs = Date.now() - started;
    if (!saved.unchanged) {
      broadcastSyncUpdate({
        versionHash: saved.versionHash || "",
        updatedAt: saved.updatedAt,
        reason: "delta_sync",
        pushLatencyMs,
        patch: sanitizedPatch,
      });
    }
    return res.json({
      success: true,
      saved: !saved.unchanged,
      versionHash: saved.versionHash,
      updatedAt: saved.updatedAt,
      latencyMs: pushLatencyMs,
    });
  });

  // Admin Fast Targeted Staff & RBAC Permissions Update (Full CRUD + Password + Archive)
  app.post("/api/admin/staff-permissions", requireJamalAdmin, (req, res) => {
    const started = Date.now();
    const body = req.body || {};
    const db = readStoredDatabase();
    if (!db.master_state || !Array.isArray(db.master_state.staff)) {
      return res.status(400).json({ success: false, error: "لا توجد قاعدة بيانات موظفين محملة بعد." });
    }

    const currentStaff = db.master_state.staff as StaffMemberRecord[];
    let nextStaff = currentStaff;
    let nextArchive = Array.isArray(db.master_state.deletedArchive)
      ? [...(db.master_state.deletedArchive as Array<Record<string, unknown>>)]
      : [];
    const nextPasswords =
      db.master_state.staffPasswords && typeof db.master_state.staffPasswords === "object"
        ? { ...(db.master_state.staffPasswords as Record<string, string>) }
        : {};
    let auditMsg = "";
    const extraFlags: Record<string, unknown> = {};

    if (body.action === "add_staff") {
      const empId = String(body.emp_id || "").trim();
      const name = String(body.name || "").trim();
      if (!empId || !name) {
        return res.status(400).json({ success: false, error: "الرقم الوظيفي والاسم مطلوبان." });
      }
      if (currentStaff.some((s) => String(s.emp_id).trim() === empId)) {
        return res.status(409).json({ success: false, error: "الرقم الوظيفي مسجل مسبقاً." });
      }
      const resolvedRole: StaffRole = (VALID_STAFF_ROLES as readonly string[]).includes(body.role)
        ? (body.role as StaffRole)
        : "staff";
      const newMember: StaffMemberRecord = {
        id: Date.now(),
        emp_id: empId,
        name,
        phone: String(body.phone || "").trim(),
        hiring: new Date().toISOString().slice(0, 10),
        email: "-",
        section: String(body.section || "CORE LAB").trim(),
        role: resolvedRole,
        permissions: Array.isArray(body.permissions)
          ? body.permissions
          : [...DEFAULT_ROLE_PERMISSIONS[resolvedRole]],
      };
      nextStaff = [...currentStaff, newMember];
      auditMsg = `إضافة موظف جديد من مركز الإدارة: ${name} (${empId}) بصلاحية ${newMember.role}`;
    } else if (body.action === "delete_staff") {
      const empId = String(body.emp_id || "").trim();
      if (!empId || empId === DEFAULT_ADMIN_EMP_ID) {
        return res.status(400).json({ success: false, error: "لا يمكن حذف حساب الأدمن الرئيسي (32726)." });
      }
      const target = currentStaff.find((s) => String(s.emp_id).trim() === empId);
      if (!target) {
        return res.status(404).json({ success: false, error: "الموظف غير موجود." });
      }
      nextArchive.unshift({
        archiveId: `DEL_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
        category: "staff",
        categoryLabel: "بيانات موظف",
        title: `${target.name} (${target.emp_id}) — ${target.section || "LAB"}`,
        data: { ...target, _savedPassword: nextPasswords[empId] || "" },
        deletedBy: "Jamal Asiri (32726) [ADMIN]",
        deletedByEmpId: DEFAULT_ADMIN_EMP_ID,
        deletedAt: new Date().toLocaleString("en-GB"),
        deletedIso: new Date().toISOString(),
      });
      nextStaff = currentStaff.filter((s) => String(s.emp_id).trim() !== empId);
      auditMsg = `أرشفة وحذف الموظف ${target.name} (${empId}) من مركز الأدمن`;
    } else if (body.action === "reset_password") {
      const empId = String(body.emp_id || "").trim();
      if (!empId) return res.status(400).json({ success: false, error: "الرقم الوظيفي مطلوب." });
      if (empId === DEFAULT_ADMIN_EMP_ID) {
        nextPasswords[DEFAULT_ADMIN_EMP_ID] = DEFAULT_ADMIN_PASSWORD;
        auditMsg = `إعادة تعيين كلمة مرور الأدمن (32726) إلى كلمة المرور المعتمدة`;
      } else {
        extraFlags._explicitPasswordResetEmpId = empId;
        delete nextPasswords[empId];
        auditMsg = `إعادة تعيين كلمة مرور الموظف (${empId}) إلى رقمه الوظيفي بواسطة الأدمن`;
      }
    } else if (body.action === "set_password") {
      const empId = String(body.emp_id || "").trim();
      const customPassword = String(body.password || "").trim();
      if (!empId || customPassword.length < 4) {
        return res.status(400).json({ success: false, error: "الرقم الوظيفي وكلمة مرور (4 خانات فأكثر) مطلوبان." });
      }
      nextPasswords[empId] = customPassword;
      auditMsg = `تعيين كلمة مرور مخصصة للموظف (${empId}) بواسطة الأدمن`;
    } else {
      const empId = String(body.emp_id || "").trim();
      if (!empId) return res.status(400).json({ success: false, error: "الرقم الوظيفي مطلوب." });
      nextStaff = normalizeStaffPermissionsUpdate(currentStaff, empId, {
        role: body.role,
        permissions: body.permissions,
        section: body.section,
        phone: body.phone,
        name: body.name,
      });
      auditMsg = `تحديث صلاحيات وبيانات الموظف (${empId}) من مركز الإدارة`;
    }

    const existingLogs = Array.isArray(db.master_state.auditLogs) ? db.master_state.auditLogs : [];
    const nextLogs = [
      {
        user: "Jamal Asiri (32726) [ADMIN]",
        action: auditMsg,
        time: new Date().toLocaleString("en-GB"),
      },
      ...existingLogs.slice(0, 299),
    ];

    const saved = saveMasterState({
      ...db.master_state,
      ...extraFlags,
      staff: nextStaff,
      staffPasswords: nextPasswords,
      deletedArchive: nextArchive,
      auditLogs: nextLogs,
    });
    broadcastSyncUpdate({
      versionHash: saved.versionHash || "",
      updatedAt: saved.updatedAt,
      reason: "admin_rbac_update",
      pushLatencyMs: Date.now() - started,
    });

    return res.json({
      success: true,
      staff: nextStaff,
      deletedArchive: nextArchive,
      versionHash: saved.versionHash,
      updatedAt: saved.updatedAt,
    });
  });

  // Restore full JSON backup (e.g., from Google Drive backup file)
  app.post("/api/admin/restore-json", requireJamalAdmin, (req, res) => {
    const started = Date.now();
    const candidate = req.body?.masterState;
    if (!candidate || typeof candidate !== "object" || !Array.isArray(candidate.staff)) {
      return res.status(400).json({ success: false, error: "ملف النسخة الاحتياطية غير صالح (يجب أن يحتوي على بيانات النظام)." });
    }
    try {
      createSnapshot("نسخة أمان تلقائية قبل الاستعادة من Google Drive", "System Safety Guard");
    } catch {}
    const saved = saveMasterState(candidate as Record<string, unknown>);
    broadcastSyncUpdate({
      versionHash: saved.versionHash || "",
      updatedAt: saved.updatedAt,
      reason: "drive_json_restore",
      pushLatencyMs: Date.now() - started,
    });
    return res.json({
      success: true,
      versionHash: saved.versionHash,
      updatedAt: saved.updatedAt,
    });
  });

  app.post("/api/worker", async (req, res) => {
    const started = Date.now();
    const payload = req.body || {};
    if (payload.action === "ai_analyze") {
      try {
        const result = await runTechnoLabGemini(payload);
        return res.json(result);
      } catch (err) {
        return res.status(500).json({
          error: err instanceof Error ? err.message : "Gemini AI request failed",
          reply:
            "تعذر الاتصال بمحرك Gemini AI حالياً؛ يمكنك متابعة استخدام الأوامر المحلية داخل النظام.",
        });
      }
    }

    if (payload && Array.isArray(payload.staff)) {
      const existingDb = readStoredDatabase();
      const actorEmp = String(
        req.headers["x-actor-emp-id"] ||
          (payload.activeUser && typeof payload.activeUser === "object"
            ? (payload.activeUser as Record<string, unknown>).emp_id
            : "") ||
          ""
      ).trim();

      if (existingDb.master_state && actorEmp && actorEmp !== DEFAULT_ADMIN_EMP_ID) {
        const eff = resolveEffectiveUserAccess(existingDb.master_state.accessGovernance, { emp_id: actorEmp });
        if (eff.maintenanceBlocked || eff.suspended || eff.globalReadOnly) {
          return res.status(403).json({
            success: false,
            error: eff.maintenanceBlocked
              ? eff.maintenanceMessage
              : eff.suspended
                ? "تم تجميد حسابك مؤقتاً من قِبل مدير النظام."
                : eff.globalReadOnlyReason,
          });
        }
      }

      // Preserve server-authoritative accessGovernance unless modified by Primary Admin (32726)
      if (existingDb.master_state?.accessGovernance && actorEmp !== DEFAULT_ADMIN_EMP_ID) {
        payload.accessGovernance = existingDb.master_state.accessGovernance;
      }
      // Sanitize handover photos cleanly before persisting
      if (Array.isArray(payload.handovers)) {
        payload.handovers = (payload.handovers as Array<Record<string, unknown>>).map((h) => ({
          ...h,
          photos: sanitizeHandoverPhotos(h.photos),
        }));
      }

      const saved = saveMasterState(payload);
      const pushLatencyMs = Date.now() - started;
      if (!saved.unchanged) {
        broadcastSyncUpdate({
          versionHash: saved.versionHash || "",
          updatedAt: saved.updatedAt,
          reason: "client_sync",
          pushLatencyMs,
        });
      }
      if (!saved.unchanged && process.env.WHATSAPP_NOTIFY_ON_SYNC === "true") {
        // Optional background sync WhatsApp notification (disabled by default to avoid noise)
        void sendWhatsAppNotification(
          "SYSTEM",
          "تحديث شامل في النظام (System Sync)",
          `تم حفظ وتحديث قاعدة بيانات المختبر بنجاح.\nالجداول المتزامنة: ${Object.keys(saved.tables).join(", ")}`,
          payload.waTargetPhone || payload.jamalPhone || process.env.WHATSAPP_TARGET_PHONE || "966505610803"
        ).catch(() => {});
      }
      return res.json({
        success: true,
        saved: !saved.unchanged,
        unchanged: Boolean(saved.unchanged),
        updatedAt: saved.updatedAt,
        versionHash: saved.versionHash,
        latencyMs: pushLatencyMs,
        tablesSynced: Object.keys(saved.tables),
        version: "v3.5 Pro + AI Autopilot",
      });
    }

    if (payload && payload.action === "send_whatsapp_alert") {
      const phoneList: string[] = Array.isArray(payload.recipients) && payload.recipients.length > 0
        ? Array.from(new Set(payload.recipients.map((p: unknown) => String(p || "").trim()).filter(Boolean)))
        : [String(payload.phone || process.env.WHATSAPP_TARGET_PHONE || "966505610803")];
      const logs = [];
      for (const targetPhone of phoneList) {
        const entry = await sendWhatsAppNotification(
          payload.category || "SYSTEM",
          payload.title || "تنبيه مختبر المعرفة",
          payload.message || "إشعار مباشر من النظام",
          targetPhone
        );
        if (entry) logs.push(entry);
      }
      const log = logs[0];
      return res.json({
        success: logs.some((l) => l.status !== "FAILED"),
        delivered: logs.some((l) => l.status === "SENT"),
        gateway: getWhatsAppGatewayStatus(),
        log,
        logs,
      });
    }

    return res.json({ success: true, saved: false, version: "v3.5 Pro + AI Autopilot" });
  });

  app.post("/api/inventory/sync-queue", async (req, res) => {
    const { items } = req.body || {};
    if (!Array.isArray(items)) {
      return res.status(400).json({ error: "Invalid items array" });
    }
    const currentDb = readStoredDatabase();
    const currentMaster = currentDb.master_state || {};
    let inventory = Array.isArray(currentMaster.inventory) ? [...(currentMaster.inventory as Array<any>)] : [];

    for (const action of items) {
      if (action.type === "ADJUST_QUANTITY") {
        const { id, delta } = action.payload || {};
        inventory = inventory.map((item: any) => {
          if (item.id === id) {
            const currentQty = (Number(item.lab_boxes || 0) * Number(item.pack_size || 1)) + Number(item.lab_carts || 0);
            const nextQty = Math.max(0, currentQty + delta);
            return { ...item, lab_boxes: nextQty, lab_carts: 0, updated_at: new Date().toISOString() };
          }
          return item;
        });
      } else if (action.type === "ADD_REAGENT") {
        const newItem = action.payload || {};
        if (newItem.id && newItem.name) {
          const entry = {
            id: newItem.id,
            name: newItem.name,
            company: newItem.supplier || newItem.company || "—",
            barcode: newItem.barcode || newItem.lotNumber || newItem.lot || "",
            category: newItem.category || "Biochemistry",
            lot: newItem.lotNumber || newItem.lot || "",
            expiry: newItem.expiryDate || newItem.expiry || "",
            pack_size: Number(newItem.pack_size || 1),
            lab_boxes: newItem.quantity ?? 5,
            lab_carts: 0,
            wh_boxes: 0,
            wh_carts: 0,
            updated_at: new Date().toISOString(),
          };
          const existingIdx = inventory.findIndex((item: any) => item.id === newItem.id);
          if (existingIdx >= 0) {
            inventory[existingIdx] = { ...inventory[existingIdx], ...entry };
          } else {
            inventory.unshift(entry);
          }
        }
      }
    }

    const nextMaster = { ...currentMaster, inventory };
    const saved = saveMasterState(nextMaster);
    if (!saved.unchanged) {
      broadcastSyncUpdate({
        versionHash: saved.versionHash || "",
        updatedAt: saved.updatedAt,
        reason: "inventory_queue_flush",
        patch: { inventory },
      });
    }
    return res.json({
      success: true,
      flushedCount: items.length,
      updatedAt: saved.updatedAt,
      versionHash: saved.versionHash,
    });
  });

  // WhatsApp endpoints
  const resolveConfiguredTargetPhone = (explicitPhone?: string) => {
    if (explicitPhone && String(explicitPhone).trim()) {
      return String(explicitPhone).trim();
    }
    const db = readStoredDatabase();
    const stateObj = db.master_state as Record<string, unknown> | undefined;
    const savedPhone = typeof stateObj?.waTargetPhone === "string" ? stateObj.waTargetPhone.trim() : "";
    return savedPhone || process.env.WHATSAPP_TARGET_PHONE || "966505610803";
  };

  app.get("/api/whatsapp/status", (_req, res) => {
    return res.json({
      gateway: getWhatsAppGatewayStatus(process.env, resolveConfiguredTargetPhone()),
    });
  });

  app.get("/api/whatsapp/logs", (_req, res) => {
    const logs = getWhatsAppLogs();
    return res.json({
      logs,
      gateway: getWhatsAppGatewayStatus(process.env, resolveConfiguredTargetPhone()),
    });
  });

  app.post("/api/whatsapp/target-phone", (req, res) => {
    const rawPhone = String(req.body?.phone || "").trim();
    const normalized = getWhatsAppGatewayStatus(process.env, rawPhone).targetPhone;
    const db = readStoredDatabase();
    if (db.master_state && typeof db.master_state === "object") {
      (db.master_state as Record<string, unknown>).waTargetPhone = normalized;
      saveMasterState(db.master_state as Record<string, unknown>);
    }
    return res.json({
      success: true,
      targetPhone: normalized,
      gateway: getWhatsAppGatewayStatus(process.env, normalized),
    });
  });

  app.post("/api/whatsapp/send", async (req, res) => {
    const { category, title, message, phone, recipients } = req.body || {};
    const phoneList: string[] = Array.isArray(recipients) && recipients.length > 0
      ? Array.from(new Set(recipients.map((p: unknown) => String(p || "").trim()).filter(Boolean)))
      : [resolveConfiguredTargetPhone(phone)];
    const logs = [];
    for (const targetPhone of phoneList) {
      const entry = await sendWhatsAppNotification(
        category || "SYSTEM",
        title || "تنبيه إداري",
        message || "إشعار من نظام TechnoLabs",
        targetPhone
      );
      if (entry) logs.push(entry);
    }
    const log = logs[0];
    const primaryTarget = phoneList[0] || resolveConfiguredTargetPhone(phone);
    return res.json({
      success: logs.some((l) => l.status !== "FAILED"),
      delivered: logs.some((l) => l.status === "SENT"),
      gateway: getWhatsAppGatewayStatus(process.env, primaryTarget),
      log,
      logs,
    });
  });

  app.post("/api/whatsapp/retry/:id", async (req, res) => {
    const log = await retryWhatsAppNotification(req.params.id);
    if (!log) {
      return res.status(404).json({ success: false, error: "Log entry not found" });
    }
    return res.json({
      success: log.status !== "FAILED",
      delivered: log.status === "SENT",
      gateway: getWhatsAppGatewayStatus(process.env, resolveConfiguredTargetPhone()),
      log,
    });
  });

  app.post("/api/email/dispatch", async (req, res) => {
    try {
      const payload = req.body || {};
      const result = dispatchLabEmailNotification(payload);
      return res.json({ success: true, result });
    } catch (err) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : "Email dispatch failed" });
    }
  });

  app.get("/api/email/logs", (_req, res) => {
    const logs = getEmailDispatchLogs();
    return res.json({ success: true, logs });
  });

  // 1b. Multi-Turn Role-Based Gemini Chatbot (/api/chat)
  app.post("/api/chat", async (req, res) => {
    const body = req.body || {};
    let liveContext = typeof body.liveContext === "string" ? body.liveContext : "";

    if (!liveContext && body.chatRole === "devops") {
      try {
        const [cf, domain] = await Promise.all([
          getCloudflareStatus(),
          verifyTechnolabsDomain("technolabs.online"),
        ]);
        liveContext = JSON.stringify({
          zoneStatus: cf.zone?.status || "unknown",
          sslMode: cf.zone?.sslMode || "unknown",
          requiredNameservers: cf.zone?.nameServers || [],
          publicNameservers: domain.hosts.apex.nameservers,
          pagesProject: cf.pagesProject?.subdomain || null,
          httpEdgeStatus: domain.hosts.apex.http.status,
        });
      } catch {
        // Optional enrichment
      }
    }

    try {
      const result = await runMultiTurnLabChat({
        message: body.message,
        history: Array.isArray(body.history) ? body.history : [],
        chatRole: body.chatRole,
        modelPreference: body.modelPreference,
        liveContext,
      });
      return res.json(result);
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : "Chat request failed",
        reply: "تعذر تنفيذ المحادثة حالياً؛ يمكنك المتابعة باستخدام الأوامر المحلية المجانية.",
        model: "local-rules-v1",
        source: "local_fallback",
        chatRole: body.chatRole || "quality",
      });
    }
  });

  // Expose D1 relational table summary for DevOps / Quality verification
  app.get("/api/worker/tables", (_req, res) => {
    const db = readStoredDatabase();
    return res.json({
      updatedAt: db.updatedAt || null,
      counts: {
        staff: db.tables.staff.length,
        inventory: db.tables.inventory.length,
        devices: db.tables.devices.length,
        lot_verifications: db.tables.lot_verifications.length,
        cap_tea_analytes: db.tables.cap_tea_analytes.length,
        audit_logs: db.tables.audit_logs.length,
        lab_kpis: db.tables.lab_kpis.length,
        capa_logs: db.tables.capa_logs.length,
      },
    });
  });

  // 2. GitHub Popup OAuth & Repository Routes
  app.get("/api/auth/github/url", getGithubAuthUrlHandler);
  app.get(["/auth/callback", "/auth/callback/"], githubCallbackHandler);
  app.get("/api/github/status", getGithubStatusHandler);
  app.get("/api/github/repo/:owner/:repo", getGithubRepoDetailsHandler);
  app.post("/api/github/logout", logoutGithubHandler);

  // 3. Live Domain DNS & SSL/TLS Verification + Cloudflare Zone/Pages API
  app.get("/api/domain/verify", async (req, res) => {
    const domain = typeof req.query.domain === "string" ? req.query.domain : "technolabs.online";
    try {
      const result = await verifyTechnolabsDomain(domain);
      return res.json(result);
    } catch (err) {
      const status = err instanceof InvalidDomainError ? 400 : 500;
      return res.status(status).json({
        error: err instanceof Error ? err.message : "Domain probe failed",
      });
    }
  });

  app.get("/api/cloudflare/status", async (req, res) => {
    const project = typeof req.query.project === "string" ? req.query.project : undefined;
    const status = await getCloudflareStatus(project);
    return res.json(status);
  });

  app.post("/api/cloudflare/configure", async (req, res) => {
    const projectName =
      typeof req.body?.projectName === "string" ? req.body.projectName : undefined;
    const result = await enforceCloudflareStrictSslAndDomain(projectName);
    return res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/cloudflare/cleanup-dns", async (_req, res) => {
    const result = await cleanupPlaceholderDnsRecords();
    return res.status(result.ok ? 200 : 400).json(result);
  });

  app.delete("/api/cloudflare/dns/:recordId", async (req, res) => {
    const result = await deleteCloudflareDnsRecord(req.params.recordId);
    return res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/cloudflare/provision-storage", async (req, res) => {
    const projectName =
      typeof req.body?.projectName === "string" ? req.body.projectName : undefined;
    const result = await provisionCloudflareStorageAndBindings(projectName);
    return res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/cloudflare/deploy", async (req, res) => {
    const projectName =
      typeof req.body?.projectName === "string" ? req.body.projectName : undefined;
    const result = await deployDistToCloudflarePages(projectName);
    return res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/cloudflare/activation-check", async (_req, res) => {
    const result = await triggerCloudflareActivationCheck();
    return res.status(result.ok ? 200 : 400).json(result);
  });

  app.get("/api/cloudflare/zones-audit", async (req, res) => {
    const domain =
      typeof req.query.domain === "string" && req.query.domain.trim()
        ? req.query.domain.trim()
        : "technolabs.online";
    const result = await auditCloudflareZonesAndRegistrar(domain);
    return res.status(result.ok ? 200 : 400).json(result);
  });

  app.get("/api/cloudflare/ssl-diagnostic", async (req, res) => {
    const domain =
      typeof req.query.domain === "string" && req.query.domain.trim()
        ? req.query.domain.trim()
        : "technolabs.online";
    const result = await diagnoseCloudflareSslStrict(domain);
    return res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/cloudflare/ssl-enforce", async (req, res) => {
    const domain =
      typeof req.body?.domain === "string" && req.body.domain.trim()
        ? req.body.domain.trim()
        : "technolabs.online";
    const result = await enforceCloudflareSslStrictOnly(domain);
    return res.status(result.ok ? 200 : 400).json(result);
  });

  // 4. Healthcheck & Deployment Artifacts Inspector (reads actual repository configs)
  app.get("/api/health", (_req, res) => {
    return res.json({
      ok: true,
      service: "technolabs-online",
      domain: process.env.CUSTOM_DOMAIN || "technolabs.online",
      runtime: "node-express",
      version: "TechnoLabs v3.5 Pro / v2.5 Pro",
      bindings: {
        kv: true,
        d1: true,
        gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
        cloudflare: Boolean(process.env.CLOUDFLARE_API_TOKEN?.trim()),
        github: Boolean(process.env.GITHUB_CLIENT_ID?.trim() && process.env.GITHUB_CLIENT_SECRET?.trim()),
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/devops/artifacts", (_req, res) => {
    const readSafe = (relPath: string) => {
      try {
        return fs.readFileSync(path.resolve(__dirname, relPath), "utf8");
      } catch {
        return "";
      }
    };
    return res.json({
      artifacts: [
        {
          id: "workflow",
          name: ".github/workflows/deploy-cloudflare.yml",
          label: "GitHub Auto-Deploy",
          content: readSafe(".github/workflows/deploy-cloudflare.yml"),
        },
        {
          id: "ci",
          name: ".github/workflows/ci.yml",
          label: "GitHub CI & PR Preview",
          content: readSafe(".github/workflows/ci.yml"),
        },
        {
          id: "wrangler",
          name: "wrangler.toml",
          label: "Cloudflare Pages & D1/KV",
          content: readSafe("wrangler.toml"),
        },
        {
          id: "cfDns",
          name: "scripts/configure-cloudflare-dns.mjs",
          label: "Cloudflare DNS & SSL Sync",
          content: readSafe("scripts/configure-cloudflare-dns.mjs"),
        },
        {
          id: "schema",
          name: "schema.sql",
          label: "Cloudflare D1 SQL Schema",
          content: readSafe("schema.sql"),
        },
        {
          id: "pagesFn",
          name: "functions/api/worker.ts",
          label: "Pages Functions (/api/*)",
          content: readSafe("functions/api/worker.ts"),
        },
        {
          id: "standaloneWorker",
          name: "worker.js",
          label: "Standalone Worker",
          content: readSafe("worker.js"),
        },
        {
          id: "headers",
          name: "public/_headers",
          label: "Edge Security Headers",
          content: readSafe("public/_headers"),
        },
        {
          id: "redirects",
          name: "public/_redirects",
          label: "Pages Redirects",
          content: readSafe("public/_redirects"),
        },
        {
          id: "routes",
          name: "public/_routes.json",
          label: "Pages Routes (/api/*)",
          content: readSafe("public/_routes.json"),
        },
        {
          id: "nodeVersion",
          name: ".node-version",
          label: "Node.js Pin (22)",
          content: readSafe(".node-version"),
        },
        {
          id: "deployGuide",
          name: "CLOUDFLARE_DEPLOYMENT.md",
          label: "Deployment & DNS Guide",
          content: readSafe("CLOUDFLARE_DEPLOYMENT.md"),
        },
        {
          id: "cname",
          name: "public/CNAME",
          label: "Custom Domain CNAME",
          content: readSafe("public/CNAME"),
        },
      ],
    });
  });

  app.get("/api/devops/export-manifest", (req, res) => {
    try {
      const origin = `${req.protocol}://${req.get("host") || "technolabs.online"}`;
      const { summary } = buildCleanProjectZip(__dirname, {
        liveAppUrl: origin.includes("localhost")
          ? "https://ais-pre-adp5cgtv5ppg2ssuckwbz2-458682603893.europe-west3.run.app"
          : origin,
        customDomainUrl: "https://technolabs.online",
      });
      return res.json({
        ok: true,
        archiveName: `TechnoLabs_App_Package_${new Date().toISOString().slice(0, 10)}.zip`,
        fileCount: summary.fileCount,
        rawBytes: summary.rawBytes,
        zipBytes: summary.zipBytes,
        excludedCount: summary.excludedCount,
        excludedRules: [".env*", ".data/", "data/", "node_modules/", "dist/", ".git/", ".playwright-cli/"],
        samplePaths: summary.includedPaths.slice(0, 30),
      });
    } catch (err) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to inspect project archive manifest",
      });
    }
  });

  app.get("/api/devops/export-zip", (req, res) => {
    try {
      const origin = `${req.protocol}://${req.get("host") || "technolabs.online"}`;
      const { zipBuffer, summary } = buildCleanProjectZip(__dirname, {
        liveAppUrl: origin.includes("localhost")
          ? "https://ais-pre-adp5cgtv5ppg2ssuckwbz2-458682603893.europe-west3.run.app"
          : origin,
        customDomainUrl: "https://technolabs.online",
      });
      const stamp = new Date().toISOString().slice(0, 10);
      const fileName = `TechnoLabs_App_Package_${stamp}.zip`;
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
      res.setHeader("Content-Length", String(zipBuffer.length));
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Bundle-Files", String(summary.fileCount));
      res.setHeader("X-Bundle-Excluded", String(summary.excludedCount));
      return res.send(zipBuffer);
    } catch (err) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to build application ZIP bundle",
      });
    }
  });

  // 5. Ensure /technolabs, /lot, and /kpi serve their lab PWA HTML with gzip + ETag revalidation
  app.get(["/technolabs", "/technolabs/", "/technolabs/index.html"], (_req, res) => {
    const filePath = isProduction
      ? path.resolve(__dirname, "dist", "technolabs", "index.html")
      : path.resolve(__dirname, "public", "technolabs", "index.html");
    res.setHeader("Cache-Control", "no-cache");
    return res.sendFile(filePath);
  });

  app.get(["/lot", "/lot/"], (_req, res) => {
    const filePath = isProduction
      ? path.resolve(__dirname, "dist", "technolabs", "lot_verification_app_v2.5.html")
      : path.resolve(__dirname, "public", "technolabs", "lot_verification_app_v2.5.html");
    res.setHeader("Cache-Control", "no-cache");
    return res.sendFile(filePath);
  });

  app.get(["/kpi", "/kpi/"], (_req, res) => {
    const filePath = isProduction
      ? path.resolve(__dirname, "dist", "technolabs", "lab_quality_kpi_system_v3.5.html")
      : path.resolve(__dirname, "public", "technolabs", "lab_quality_kpi_system_v3.5.html");
    res.setHeader("Cache-Control", "no-cache");
    return res.sendFile(filePath);
  });

  // Fast gzipped delivery + short browser caching for static /technolabs JS/CSS helper assets
  app.get("/technolabs/:asset", (req, res, next) => {
    const asset = String(req.params.asset || "");
    if (!asset || asset === "sw.js" || asset.includes("..") || !/\.(js|css|html)$/i.test(asset)) {
      return next();
    }
    const baseDir = isProduction
      ? path.resolve(__dirname, "dist", "technolabs")
      : path.resolve(__dirname, "public", "technolabs");
    const fullPath = path.resolve(baseDir, asset);
    if (!fullPath.startsWith(baseDir) || !fs.existsSync(fullPath)) {
      return next();
    }
    res.setHeader(
      "Cache-Control",
      asset.endsWith(".html") ? "no-cache" : "public, max-age=300, stale-while-revalidate=3600"
    );
    return res.sendFile(fullPath);
  });

  app.get("/technolabs/sw.js", (_req, res) => {
    const swPath = isProduction
      ? path.resolve(__dirname, "dist", "technolabs", "sw.js")
      : path.resolve(__dirname, "public", "technolabs", "sw.js");
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    return res.sendFile(swPath);
  });

  // 6. Vite Middleware (Dev) or Static Assets (Prod)
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });
    app.get("/@vite/client", async (_req, res, next) => {
      try {
        const result = await vite.transformRequest("/@vite/client");
        if (!result) return next();
        const patched = result.code.replace(
          /const createWebSocketModuleRunnerTransport = \(options\) => \{[\s\S]*?return \{\s*async connect[\s\S]*?send\(data\) \{\s*ws\.send\(JSON\.stringify\(data\)\);\s*\}\s*\};\s*\};/,
          "const createWebSocketModuleRunnerTransport = () => ({ async connect() {}, disconnect() {}, send() {} });"
        );
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        return res.send(patched);
      } catch {
        return next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`TechnoLabs server running on http://${HOST}:${PORT}`);
  });
}

startServer();
