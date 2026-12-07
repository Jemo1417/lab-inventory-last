import fs from "node:fs";
import path from "node:path";

export type WhatsAppCategory =
  | "QC"
  | "STAFF"
  | "INVENTORY"
  | "DEVICE"
  | "KPI_CAPA"
  | "ARCHIVE"
  | "SYSTEM"
  | "BLOOD_BANK"
  | "COLD_CHAIN"
  | "STAT";

export type WhatsAppProvider =
  | "callmebot"
  | "meta_cloud"
  | "ultramsg"
  | "webhook"
  | "direct_wa_link";

export interface WhatsAppNotification {
  id: string;
  timestamp: string;
  category: WhatsAppCategory;
  title: string;
  message: string;
  recipientPhone: string;
  status: "SENT" | "QUEUED" | "FAILED" | "SIMULATED";
  provider?: WhatsAppProvider;
  deliveryMode?: "AUTO_GATEWAY" | "DIRECT_LINK_READY" | "GATEWAY_ERROR";
  waMeUrl?: string;
  apiResponse?: string;
}

export interface WhatsAppGatewayStatus {
  configured: boolean;
  provider: WhatsAppProvider;
  providerLabel: string;
  modeLabelAr: string;
  targetPhone: string;
}

const PRIMARY_LOG_FILE = path.resolve(process.cwd(), ".data", "whatsapp_logs.json");
const LEGACY_LOG_FILE = path.resolve(process.cwd(), "data", "whatsapp_logs.json");

function toLatinDigits(val: string): string {
  return String(val || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function normalizeWhatsAppPhone(phone?: string, fallbackPhone?: string): string {
  const rawFallback = fallbackPhone || process.env.WHATSAPP_TARGET_PHONE || "966505610803";
  let clean = toLatinDigits(phone || rawFallback).replace(/[^0-9]/g, "");
  if (clean.startsWith("00")) {
    clean = clean.slice(2);
  }
  if (/^9660(5\d{8})$/.test(clean)) {
    clean = clean.replace(/^9660(5\d{8})$/, "966$1");
  } else if (/^05\d{8}$/.test(clean)) {
    clean = "966" + clean.slice(1);
  } else if (/^5\d{8}$/.test(clean)) {
    clean = "966" + clean;
  }
  if (!clean) {
    return toLatinDigits(rawFallback).replace(/[^0-9]/g, "") || "966505610803";
  }
  return clean;
}

export function truncateForCallMeBot(text: string, maxChars: number = 950): string {
  const s = String(text || "");
  if (s.length <= maxChars) return s;
  return s.slice(0, maxChars - 18).trimEnd() + "\n... (تم الاختصار)";
}

export function formatWhatsAppMessage(title: string, message: string, timestampIso?: string): string {
  const ts = timestampIso ? new Date(timestampIso) : new Date();
  const formattedTime = Number.isNaN(ts.getTime())
    ? new Date().toISOString()
    : ts.toLocaleString("en-GB", { hour12: false });
  return `*[TechnoLab Quality System]*\n📌 *${title}*\n\n${message}\n\n🕒 ${formattedTime}`;
}

export function buildWaMeUrl(phone: string, formattedText: string): string {
  const normalized = normalizeWhatsAppPhone(phone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(formattedText)}`;
}

export function getWhatsAppGatewayStatus(
  env: Record<string, string | undefined> = process.env,
  fallbackTargetPhone?: string
): WhatsAppGatewayStatus {
  const requested = String(env.WHATSAPP_PROVIDER || "auto").trim().toLowerCase();
  const callmebotKey = String(env.CALLMEBOT_APIKEY || "").trim();
  const apiUrl = String(env.WHATSAPP_API_URL || "").trim();
  const apiToken = String(env.WHATSAPP_API_TOKEN || env.WHATSAPP_TOKEN || "").trim();
  const phoneNumberId = String(env.WHATSAPP_PHONE_NUMBER_ID || "").trim();
  const targetPhone = normalizeWhatsAppPhone(
    fallbackTargetPhone || env.WHATSAPP_TARGET_PHONE,
    "966505610803"
  );

  const hasMeta = Boolean(phoneNumberId && apiToken);
  const hasCallMeBot = Boolean(callmebotKey);
  const hasUltraMsg = Boolean(apiUrl && apiUrl.toLowerCase().includes("ultramsg") && apiToken);
  const hasWebhook = Boolean(apiUrl);

  let provider: WhatsAppProvider = "direct_wa_link";
  if (requested === "callmebot" && hasCallMeBot) {
    provider = "callmebot";
  } else if (requested === "meta_cloud" && hasMeta) {
    provider = "meta_cloud";
  } else if (requested === "ultramsg" && (hasUltraMsg || (apiUrl && apiToken))) {
    provider = "ultramsg";
  } else if (requested === "webhook" && hasWebhook) {
    provider = "webhook";
  } else if (requested === "auto" || !requested) {
    if (hasCallMeBot) provider = "callmebot";
    else if (hasMeta) provider = "meta_cloud";
    else if (hasUltraMsg) provider = "ultramsg";
    else if (hasWebhook) provider = "webhook";
  }

  const labelMap: Record<WhatsAppProvider, { label: string; ar: string }> = {
    callmebot: {
      label: "CallMeBot WhatsApp Gateway",
      ar: "بوابة الإرسال الآلي مفعلة (CallMeBot)",
    },
    meta_cloud: {
      label: "Meta WhatsApp Cloud API",
      ar: "بوابة الإرسال الآلي مفعلة (Meta Cloud API)",
    },
    ultramsg: {
      label: "UltraMsg WhatsApp API",
      ar: "بوابة الإرسال الآلي مفعلة (UltraMsg)",
    },
    webhook: {
      label: "Custom Webhook Gateway",
      ar: "بوابة الإرسال الآلي مفعلة (Webhook)",
    },
    direct_wa_link: {
      label: "Direct wa.me Push + Local Archive",
      ar: "وضع الإرسال المباشر عبر واتساب + الأرشيف السحابي (بدون بوابة API خارجية)",
    },
  };

  return {
    configured: provider !== "direct_wa_link",
    provider,
    providerLabel: labelMap[provider].label,
    modeLabelAr: labelMap[provider].ar,
    targetPhone,
  };
}

function ensurePrimaryDir() {
  const dir = path.dirname(PRIMARY_LOG_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const whatsappLogsCache = new Map<string, WhatsAppNotification[]>();
const pendingWaDiskPayloads = new Map<string, string>();
const waDiskWriteInFlight = new Set<string>();

function scheduleAsyncWhatsAppFlush(logFile: string, serialized: string) {
  pendingWaDiskPayloads.set(logFile, serialized);
  if (waDiskWriteInFlight.has(logFile)) return;
  waDiskWriteInFlight.add(logFile);

  const flushNext = () => {
    const nextPayload = pendingWaDiskPayloads.get(logFile);
    pendingWaDiskPayloads.delete(logFile);
    if (!nextPayload) {
      waDiskWriteInFlight.delete(logFile);
      return;
    }
    const dir = path.dirname(logFile);
    const tmpFile = `${logFile}.${process.pid}.tmp`;
    fs.promises
      .mkdir(dir, { recursive: true })
      .then(() => fs.promises.writeFile(tmpFile, nextPayload, "utf8"))
      .then(() => fs.promises.rename(tmpFile, logFile))
      .catch(() => {
        try {
          fs.writeFileSync(logFile, nextPayload, "utf8");
        } catch {}
      })
      .finally(() => {
        if (pendingWaDiskPayloads.has(logFile)) {
          flushNext();
        } else {
          waDiskWriteInFlight.delete(logFile);
        }
      });
  };

  flushNext();
}

export function getWhatsAppLogs(logFile: string = PRIMARY_LOG_FILE): WhatsAppNotification[] {
  const cached = whatsappLogsCache.get(logFile);
  if (cached) {
    return cached.slice();
  }
  try {
    ensurePrimaryDir();
    if (fs.existsSync(logFile)) {
      const parsed = JSON.parse(fs.readFileSync(logFile, "utf8"));
      const normalized = Array.isArray(parsed) ? (parsed as WhatsAppNotification[]).slice(0, 150) : [];
      whatsappLogsCache.set(logFile, normalized);
      return normalized.slice();
    }
    if (logFile === PRIMARY_LOG_FILE && fs.existsSync(LEGACY_LOG_FILE)) {
      const legacy = JSON.parse(fs.readFileSync(LEGACY_LOG_FILE, "utf8"));
      if (Array.isArray(legacy) && legacy.length > 0) {
        const trimmed = (legacy as WhatsAppNotification[]).slice(0, 150);
        whatsappLogsCache.set(logFile, trimmed);
        scheduleAsyncWhatsAppFlush(PRIMARY_LOG_FILE, JSON.stringify(trimmed));
        return trimmed.slice();
      }
    }
  } catch (err) {
    console.error("Failed to read WhatsApp logs:", err);
  }
  whatsappLogsCache.set(logFile, []);
  return [];
}

function writeWhatsAppLogs(logs: WhatsAppNotification[], logFile: string = PRIMARY_LOG_FILE) {
  const trimmed = logs.slice(0, 150);
  whatsappLogsCache.set(logFile, trimmed);
  const serialized = JSON.stringify(trimmed);
  if (logFile === PRIMARY_LOG_FILE) {
    scheduleAsyncWhatsAppFlush(logFile, serialized);
  } else {
    const dir = path.dirname(logFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(logFile, serialized, "utf8");
  }
}

export function saveWhatsAppLog(
  notification: Omit<WhatsAppNotification, "id" | "timestamp">,
  logFile: string = PRIMARY_LOG_FILE
): WhatsAppNotification | undefined {
  try {
    const logs = getWhatsAppLogs(logFile);
    const newEntry: WhatsAppNotification = {
      id: "wa_" + Math.random().toString(36).substring(2, 10),
      timestamp: new Date().toISOString(),
      ...notification,
    };
    logs.unshift(newEntry);
    writeWhatsAppLogs(logs, logFile);
    return newEntry;
  } catch (err) {
    console.error("Failed to save WhatsApp log:", err);
    return undefined;
  }
}

export interface SendWhatsAppOptions {
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
  logFile?: string;
  redactLog?: boolean;
}

export async function sendWhatsAppNotification(
  category: WhatsAppCategory,
  title: string,
  message: string,
  recipientPhone?: string,
  options: SendWhatsAppOptions = {}
): Promise<WhatsAppNotification | undefined> {
  const env = options.env || process.env;
  const fetchFn = options.fetchFn || fetch;
  const logFile = options.logFile || PRIMARY_LOG_FILE;

  const gateway = getWhatsAppGatewayStatus(env);
  const targetPhone = normalizeWhatsAppPhone(recipientPhone, gateway.targetPhone);
  const formattedText = formatWhatsAppMessage(title, message);
  const waMeUrl = options.redactLog ? "" : buildWaMeUrl(targetPhone, formattedText);

  let status: WhatsAppNotification["status"] = "SIMULATED";
  let deliveryMode: WhatsAppNotification["deliveryMode"] = "DIRECT_LINK_READY";
  let apiResponse =
    "تم حفظ التنبيه في السجل مع رابط واتساب مباشر (wa.me). لتفعيل الإرسال التلقائي في الخلفية أضف CALLMEBOT_APIKEY أو WHATSAPP_API_URL في متغيرات البيئة.";

  if (gateway.configured) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
      if (gateway.provider === "callmebot") {
        const base = String(env.CALLMEBOT_URL || "https://api.callmebot.com/whatsapp.php").trim();
        const safeText = truncateForCallMeBot(formattedText, 950);
        const url = `${base}?phone=${encodeURIComponent(targetPhone)}&text=${encodeURIComponent(
          safeText
        )}&apikey=${encodeURIComponent(String(env.CALLMEBOT_APIKEY || "").trim())}`;
        const res = await fetchFn(url, { method: "GET", signal: controller.signal });
        const bodyText = await res.text();
        const callmebotFailure = /\b(error|invalid|not\s+registered|failed|limit\s+exceeded|unable\s+to)\b/i.test(
          bodyText
        );
        if (res.ok && !callmebotFailure) {
          status = "SENT";
          deliveryMode = "AUTO_GATEWAY";
          apiResponse = `CallMeBot OK: ${bodyText.slice(0, 180)}`;
        } else {
          status = "FAILED";
          deliveryMode = "GATEWAY_ERROR";
          apiResponse = `CallMeBot Error (${res.status}): ${bodyText.slice(0, 180)}`;
        }
      } else if (gateway.provider === "meta_cloud") {
        const phoneId = String(env.WHATSAPP_PHONE_NUMBER_ID || "").trim();
        const token = String(env.WHATSAPP_API_TOKEN || env.WHATSAPP_TOKEN || "").trim();
        const endpoint =
          String(env.WHATSAPP_API_URL || "").trim() ||
          `https://graph.facebook.com/v20.0/${phoneId}/messages`;
        const res = await fetchFn(endpoint, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: targetPhone,
            type: "text",
            text: { body: formattedText },
          }),
        });
        const bodyText = await res.text();
        if (res.ok) {
          status = "SENT";
          deliveryMode = "AUTO_GATEWAY";
          apiResponse = `Meta Cloud API OK: ${bodyText.slice(0, 180)}`;
        } else {
          status = "FAILED";
          deliveryMode = "GATEWAY_ERROR";
          apiResponse = `Meta Cloud HTTP ${res.status}: ${bodyText.slice(0, 180)}`;
        }
      } else if (gateway.provider === "ultramsg") {
        const endpoint = String(env.WHATSAPP_API_URL || "").trim();
        const token = String(env.WHATSAPP_API_TOKEN || env.WHATSAPP_TOKEN || "").trim();
        const res = await fetchFn(endpoint, {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token,
            to: targetPhone,
            body: formattedText,
          }),
        });
        const bodyText = await res.text();
        if (res.ok) {
          status = "SENT";
          deliveryMode = "AUTO_GATEWAY";
          apiResponse = `UltraMsg OK: ${bodyText.slice(0, 180)}`;
        } else {
          status = "FAILED";
          deliveryMode = "GATEWAY_ERROR";
          apiResponse = `UltraMsg HTTP ${res.status}: ${bodyText.slice(0, 180)}`;
        }
      } else {
        const endpoint = String(env.WHATSAPP_API_URL || "").trim();
        const token = String(env.WHATSAPP_API_TOKEN || env.WHATSAPP_TOKEN || "").trim();
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetchFn(endpoint, {
          method: "POST",
          signal: controller.signal,
          headers,
          body: JSON.stringify({
            phone: targetPhone,
            category,
            title,
            message: formattedText,
          }),
        });
        const bodyText = await res.text();
        if (res.ok) {
          status = "SENT";
          deliveryMode = "AUTO_GATEWAY";
          apiResponse = bodyText.slice(0, 180) || "Webhook OK";
        } else {
          status = "FAILED";
          deliveryMode = "GATEWAY_ERROR";
          apiResponse = `HTTP Error ${res.status}: ${bodyText.slice(0, 180)}`;
        }
      }
    } catch (err) {
      status = "FAILED";
      deliveryMode = "GATEWAY_ERROR";
      apiResponse = err instanceof Error ? err.message : String(err);
    } finally {
      clearTimeout(timer);
    }
  }

  const log = saveWhatsAppLog(
    {
      category,
      title,
      message: options.redactLog
        ? "تم إرسال رمز تحقق سري لمرة واحدة إلى جوال الأدمن المعتمد (المحتوى مخفي للأمان)."
        : message,
      recipientPhone: targetPhone,
      status,
      provider: gateway.provider,
      deliveryMode,
      waMeUrl,
      apiResponse,
    },
    logFile
  );

  console.log(
    `[WhatsApp Notifier] [${category}] ${title} -> ${targetPhone} (${status} via ${gateway.provider})`
  );
  return log;
}

export async function retryWhatsAppNotification(
  id: string,
  options: SendWhatsAppOptions = {}
): Promise<WhatsAppNotification | null> {
  const logFile = options.logFile || PRIMARY_LOG_FILE;
  const logs = getWhatsAppLogs(logFile);
  const existing = logs.find((l) => l.id === id);
  if (!existing) return null;
  const resent = await sendWhatsAppNotification(
    existing.category,
    existing.title,
    existing.message,
    existing.recipientPhone,
    options
  );
  return resent || null;
}
