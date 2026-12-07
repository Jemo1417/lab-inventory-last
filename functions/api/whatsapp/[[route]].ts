// Cloudflare Pages Function catch-all at /api/whatsapp/*
// Supports /status, /logs, /target-phone, /send, and /retry/:id on technolabs.online

interface Env {
  TECHNOLAB_KV?: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string): Promise<void>;
  };
  WHATSAPP_PROVIDER?: string;
  WHATSAPP_TARGET_PHONE?: string;
  CALLMEBOT_APIKEY?: string;
  WHATSAPP_API_URL?: string;
  WHATSAPP_API_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
}

interface WhatsAppLogEntry {
  id: string;
  timestamp: string;
  category: string;
  title: string;
  message: string;
  recipientPhone: string;
  status: "SENT" | "SIMULATED" | "FAILED";
  provider: string;
  waMeUrl: string;
  apiResponse?: string;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const LOGS_KV_KEY = "technolab_whatsapp_logs_v1";
const PHONE_KV_KEY = "technolab_whatsapp_target_phone_v1";

function normalizePhone(raw?: string): string {
  const arabicMap: Record<string, string> = {
    "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
    "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  };
  const ascii = String(raw || "").replace(/[٠-٩]/g, (d) => arabicMap[d] || d);
  let digits = ascii.replace(/[^0-9]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("96605") && digits.length === 13) digits = "966" + digits.slice(4);
  else if (/^05\d{8}$/.test(digits)) digits = "966" + digits.slice(1);
  else if (/^5\d{8}$/.test(digits)) digits = "966" + digits;
  return digits || "966505610803";
}

function resolveGateway(env: Env, targetPhone?: string) {
  const normalizedPhone = normalizePhone(targetPhone || env.WHATSAPP_TARGET_PHONE || "966505610803");
  const pref = (env.WHATSAPP_PROVIDER || "auto").toLowerCase();
  const hasMeta = Boolean(env.WHATSAPP_API_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
  const hasCallMeBot = Boolean(env.CALLMEBOT_APIKEY);
  const hasWebhook = Boolean(env.WHATSAPP_API_URL);

  if ((pref === "meta_cloud" || pref === "auto") && hasMeta) {
    return {
      configured: true,
      provider: "meta_cloud",
      providerLabel: "Meta WhatsApp Cloud API",
      modeLabelAr: "الإرسال الآلي المباشر عبر Meta WhatsApp Cloud API",
      targetPhone: normalizedPhone,
    };
  }
  if ((pref === "callmebot" || pref === "auto") && hasCallMeBot) {
    return {
      configured: true,
      provider: "callmebot",
      providerLabel: "CallMeBot WhatsApp Gateway",
      modeLabelAr: "الإرسال الآلي المباشر عبر CallMeBot",
      targetPhone: normalizedPhone,
    };
  }
  if ((pref === "webhook" || pref === "ultramsg" || pref === "auto") && hasWebhook) {
    return {
      configured: true,
      provider: pref === "ultramsg" ? "ultramsg" : "webhook",
      providerLabel: "Custom WhatsApp Webhook",
      modeLabelAr: "الإرسال الآلي عبر Webhook",
      targetPhone: normalizedPhone,
    };
  }
  return {
    configured: false,
    provider: "direct_wa_link",
    providerLabel: "Direct wa.me Push + Cloud Archive",
    modeLabelAr: "وضع الإرسال المباشر عبر واتساب + الأرشيف السحابي",
    targetPhone: normalizedPhone,
  };
}

async function readLogs(env: Env): Promise<WhatsAppLogEntry[]> {
  if (!env.TECHNOLAB_KV) return [];
  const raw = await env.TECHNOLAB_KV.get(LOGS_KV_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WhatsAppLogEntry[]) : [];
  } catch {
    return [];
  }
}

async function writeLogs(env: Env, logs: WhatsAppLogEntry[]) {
  if (!env.TECHNOLAB_KV) return;
  await env.TECHNOLAB_KV.put(LOGS_KV_KEY, JSON.stringify(logs.slice(0, 120)));
}

async function dispatchSingle(
  env: Env,
  category: string,
  title: string,
  message: string,
  phone: string
): Promise<WhatsAppLogEntry> {
  const targetPhone = normalizePhone(phone || env.WHATSAPP_TARGET_PHONE || "966505610803");
  const fullText = `*[TechnoLab Quality System]*\n📌 *${title}*\n\n${message}`;
  const waMeUrl = `https://wa.me/${targetPhone}?text=${encodeURIComponent(fullText)}`;
  const gw = resolveGateway(env, targetPhone);

  let status: "SENT" | "SIMULATED" | "FAILED" = "SIMULATED";
  let apiResponse = "Direct wa.me push link generated & archived in Cloudflare KV";

  try {
    if (gw.provider === "meta_cloud" && env.WHATSAPP_API_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID) {
      const res = await fetch(
        `https://graph.facebook.com/v20.0/${encodeURIComponent(env.WHATSAPP_PHONE_NUMBER_ID)}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.WHATSAPP_API_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: targetPhone,
            type: "text",
            text: { body: fullText.slice(0, 4000) },
          }),
        }
      );
      status = res.ok ? "SENT" : "FAILED";
      apiResponse = `Meta Cloud HTTP ${res.status}`;
    } else if (gw.provider === "callmebot" && env.CALLMEBOT_APIKEY) {
      const textParam = encodeURIComponent(fullText.slice(0, 1400));
      const res = await fetch(
        `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(targetPhone)}&text=${textParam}&apikey=${encodeURIComponent(env.CALLMEBOT_APIKEY)}`
      );
      const bodyTxt = await res.text();
      const failedApiKey = /apikey|invalid|error/i.test(bodyTxt) && !/message queued/i.test(bodyTxt);
      status = res.ok && !failedApiKey ? "SENT" : "FAILED";
      apiResponse = bodyTxt.slice(0, 180) || `CallMeBot HTTP ${res.status}`;
    } else if ((gw.provider === "webhook" || gw.provider === "ultramsg") && env.WHATSAPP_API_URL) {
      const res = await fetch(env.WHATSAPP_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(env.WHATSAPP_API_TOKEN ? { Authorization: `Bearer ${env.WHATSAPP_API_TOKEN}` } : {}),
        },
        body: JSON.stringify({ phone: targetPhone, to: targetPhone, body: fullText, title, category }),
      });
      status = res.ok ? "SENT" : "FAILED";
      apiResponse = `Webhook HTTP ${res.status}`;
    }
  } catch (err) {
    status = "FAILED";
    apiResponse = err instanceof Error ? err.message : "Gateway request failed";
  }

  return {
    id: `wa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    category,
    title,
    message,
    recipientPhone: targetPhone,
    status,
    provider: gw.provider,
    waMeUrl,
    apiResponse,
  };
}

export const onRequestOptions = async () => new Response(null, { headers: CORS_HEADERS });

export const onRequest = async (context: { request: Request; env: Env; params?: { route?: string[] } }) => {
  const { request, env, params } = context;
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  const routeParts = Array.isArray(params?.route) ? params.route : [];
  const head = routeParts[0] || "";
  const savedPhone = (env.TECHNOLAB_KV ? await env.TECHNOLAB_KV.get(PHONE_KV_KEY) : null) || env.WHATSAPP_TARGET_PHONE || "966505610803";

  if (request.method === "GET" && head === "status") {
    return new Response(JSON.stringify({ gateway: resolveGateway(env, savedPhone) }), {
      headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }

  if (request.method === "GET" && head === "logs") {
    const logs = await readLogs(env);
    return new Response(JSON.stringify({ logs, gateway: resolveGateway(env, savedPhone) }), {
      headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }

  if (request.method === "POST" && head === "target-phone") {
    const body = (await request.json().catch(() => ({}))) as { phone?: string };
    const normalized = normalizePhone(body.phone || savedPhone);
    if (env.TECHNOLAB_KV) {
      await env.TECHNOLAB_KV.put(PHONE_KV_KEY, normalized);
    }
    return new Response(
      JSON.stringify({ success: true, targetPhone: normalized, gateway: resolveGateway(env, normalized) }),
      { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }

  if (request.method === "POST" && head === "send") {
    const body = (await request.json().catch(() => ({}))) as {
      category?: string;
      title?: string;
      message?: string;
      phone?: string;
      recipients?: string[];
    };
    const phoneList =
      Array.isArray(body.recipients) && body.recipients.length > 0
        ? Array.from(new Set(body.recipients.map((p) => String(p || "").trim()).filter(Boolean)))
        : [body.phone || savedPhone];

    const created: WhatsAppLogEntry[] = [];
    for (const target of phoneList) {
      created.push(
        await dispatchSingle(
          env,
          body.category || "SYSTEM",
          body.title || "تنبيه إداري",
          body.message || "إشعار من نظام TechnoLabs",
          target
        )
      );
    }

    const existing = await readLogs(env);
    await writeLogs(env, [...created, ...existing]);

    return new Response(
      JSON.stringify({
        success: created.some((l) => l.status !== "FAILED"),
        delivered: created.some((l) => l.status === "SENT"),
        gateway: resolveGateway(env, phoneList[0] || savedPhone),
        log: created[0],
        logs: created,
      }),
      { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }

  if (request.method === "POST" && head === "retry" && routeParts[1]) {
    const targetId = routeParts[1];
    const existing = await readLogs(env);
    const matched = existing.find((entry) => entry.id === targetId);
    if (!matched) {
      return new Response(JSON.stringify({ success: false, error: "Log entry not found" }), {
        status: 404,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }
    const retried = await dispatchSingle(
      env,
      matched.category,
      matched.title,
      matched.message,
      matched.recipientPhone
    );
    const updated = [retried, ...existing.filter((e) => e.id !== targetId)];
    await writeLogs(env, updated);

    return new Response(
      JSON.stringify({
        success: retried.status !== "FAILED",
        delivered: retried.status === "SENT",
        gateway: resolveGateway(env, retried.recipientPhone),
        log: retried,
      }),
      { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }

  return new Response(JSON.stringify({ error: "WhatsApp route not found" }), {
    status: 404,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
};
