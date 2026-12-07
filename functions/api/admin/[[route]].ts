import {
  computeAccreditationReadinessEdge,
  createDefaultGovernanceEdge,
  DEFAULT_ADMIN_EMP_ID,
  DEFAULT_ADMIN_PASSWORD,
  EDGE_CORS_HEADERS,
  jsonResponse,
  normalizeGovernanceEdge,
  readMasterStateEdge,
  signAdminTokenEdge,
  timingSafeEqualStr,
  verifyAdminTokenEdge,
  writeMasterStateEdge,
  type EdgeEnv,
} from "../_governance";

export const onRequestOptions = async () => new Response(null, { headers: EDGE_CORS_HEADERS });

export const onRequest = async (context: {
  request: Request;
  env: EdgeEnv;
  params: { route?: string | string[] };
}) => {
  const { request, env, params } = context;
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") return new Response(null, { headers: EDGE_CORS_HEADERS });

  const segments = Array.isArray(params.route)
    ? params.route
    : typeof params.route === "string"
      ? params.route.split("/").filter(Boolean)
      : [];
  const route = segments.join("/");

  // 1. POST /api/admin/auth
  if (route === "auth" && method === "POST") {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const empId = String(body.emp_id || "").trim();
    const password = String(body.password || "").trim();
    if (empId !== DEFAULT_ADMIN_EMP_ID) {
      return jsonResponse({ success: false, error: "غير مصرح: هذه الواجهة مخصصة للأدمن فقط (32726)." }, 403);
    }
    const master = await readMasterStateEdge(env);
    const savedPwds = (master.staffPasswords && typeof master.staffPasswords === "object"
      ? master.staffPasswords
      : {}) as Record<string, string>;
    const expected = savedPwds[DEFAULT_ADMIN_EMP_ID] || DEFAULT_ADMIN_PASSWORD;
    if (!timingSafeEqualStr(password, expected)) {
      return jsonResponse({ success: false, error: "كلمة مرور الأدمن غير صحيحة." }, 401);
    }
    const token = await signAdminTokenEdge(env, DEFAULT_ADMIN_EMP_ID);
    return jsonResponse({ success: true, token, emp_id: DEFAULT_ADMIN_EMP_ID });
  }

  // All remaining /api/admin/* endpoints require verified Admin HMAC token
  const authed = await verifyAdminTokenEdge(env, request);
  if (!authed) {
    return jsonResponse({ success: false, error: "جلسة الأدمن غير صالحة أو منتهية." }, 401);
  }

  // 2. GET / POST /api/admin/governance
  if (route === "governance" && method === "GET") {
    const master = await readMasterStateEdge(env);
    const governance = normalizeGovernanceEdge(master.accessGovernance);
    const readiness = computeAccreditationReadinessEdge(master);
    return jsonResponse({ success: true, governance, readiness });
  }

  if (route === "governance" && method === "POST") {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const master = await readMasterStateEdge(env);
    const normalized = normalizeGovernanceEdge(body.governance || body);
    normalized.updatedAt = new Date().toISOString();
    normalized.version = Number(normalized.version || 0) + 1;
    await writeMasterStateEdge(env, { ...master, accessGovernance: normalized });
    return jsonResponse({
      success: true,
      governance: normalized,
      readiness: computeAccreditationReadinessEdge(master),
    });
  }

  // 3. POST /api/admin/governance/reset
  if (route === "governance/reset" && method === "POST") {
    const master = await readMasterStateEdge(env);
    const fresh = createDefaultGovernanceEdge();
    await writeMasterStateEdge(env, { ...master, accessGovernance: fresh });
    return jsonResponse({ success: true, governance: fresh });
  }

  // 4. POST /api/admin/broadcast
  if (route === "broadcast" && method === "POST") {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const master = await readMasterStateEdge(env);
    const gov = normalizeGovernanceEdge(master.accessGovernance);
    const message = String(body.message || "").trim().slice(0, 320);
    if (!message || body.clear) {
      gov.broadcast = null;
    } else {
      gov.broadcast = {
        id: `bc_${Date.now()}`,
        message,
        tone: ["info", "warning", "urgent"].includes(String(body.tone)) ? String(body.tone) : "info",
        requireAck: Boolean(body.requireAck),
        createdAt: new Date().toLocaleString("en-GB"),
        createdBy: "Jamal Asiri (32726)",
        acknowledgedBy: [],
      };
    }
    gov.updatedAt = new Date().toISOString();
    await writeMasterStateEdge(env, { ...master, accessGovernance: gov });
    return jsonResponse({ success: true, broadcast: gov.broadcast, governance: gov });
  }

  // 5. GET /api/admin/sessions & POST /api/admin/sessions/revoke
  if (route === "sessions" && method === "GET") {
    let sessions: Array<Record<string, unknown>> = [];
    if (env.TECHNOLAB_KV) {
      const raw = await env.TECHNOLAB_KV.get("active_sessions_v1");
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
          const cutoff = Date.now() - 5 * 60 * 1000;
          sessions = parsed.filter((s) => Number(s.lastSeenMs || 0) >= cutoff);
        } catch {}
      }
    }
    return jsonResponse({ success: true, sessions });
  }

  if (route === "sessions/revoke" && method === "POST") {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const targetEmpId = String(body.targetEmpId || "ALL").trim();
    let remaining: Array<Record<string, unknown>> = [];
    if (env.TECHNOLAB_KV) {
      const raw = await env.TECHNOLAB_KV.get("active_sessions_v1");
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
          remaining = parsed.filter((s) => {
            const id = String(s.emp_id || "");
            if (id === DEFAULT_ADMIN_EMP_ID) return true;
            if (targetEmpId === "ALL") return false;
            return id !== targetEmpId;
          });
          await env.TECHNOLAB_KV.put("active_sessions_v1", JSON.stringify(remaining), { expirationTtl: 600 });
        } catch {}
      }
    }
    return jsonResponse({ success: true, delivered: 0, sessions: remaining });
  }

  // 6. POST /api/admin/ai-executive-brief
  if (route === "ai-executive-brief" && method === "POST") {
    const master = await readMasterStateEdge(env);
    const readiness = computeAccreditationReadinessEdge(master);
    const inv = Array.isArray(master.inventory) ? master.inventory : [];
    const handovers = Array.isArray(master.handovers) ? (master.handovers as Array<Record<string, unknown>>) : [];
    if (!env.GEMINI_API_KEY) {
      return jsonResponse({
        success: true,
        model: "local_summary",
        readiness,
        brief:
          `• الجاهزية الكلية للاعتماد: ${readiness.overallPercent}%.\n` +
          `• الأصناف المسجلة بالمخزون: ${inv.length} صنف.\n` +
          `• تسليمات الشفت المسجلة: ${handovers.length} (منها ${readiness.handoversWithPhotos} موثّقة بالصور).\n` +
          `• لتفعيل التحليل التنفيذي المتقدم عبر Gemini على Cloudflare Pages، أضف GEMINI_API_KEY في متغيرات مشروع Pages.`,
      });
    }

    const prompt = [
      "أعد موجزاً تنفيذياً سريرياً وإدارياً مختصراً باللغة العربية لمدير المختبر (جمال عسيري):",
      `- جاهزية الاعتماد الكلية: ${readiness.overallPercent}%`,
      ...readiness.pillars.map((p) => `- ${p.label} (${p.standard}): ${p.score}% (${p.detail})`),
      `- عدد الأصناف بالمخزون: ${inv.length}`,
      `- عدد تسليمات الشفت: ${handovers.length} (منها ${readiness.handoversWithPhotos} موثقة بالصور)`,
      "أعطني 4 نقاط مركزة: أبرز خطر تشغيلي اليوم، تقليل الهدر، رفع جاهزية CAP/CBAHI، وخلاصة الشفتات.",
    ].join("\n");

    const aiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent?key=${env.GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      }
    );
    const aiJson = (await aiRes.json().catch(() => ({}))) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const reply = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text || "تعذر توليد الموجز حالياً.";
    return jsonResponse({ success: true, brief: reply, model: "gemini-4-hydrogen", readiness });
  }

  return jsonResponse({ success: false, error: `Unknown admin edge route: /api/admin/${route}` }, 404);
};
