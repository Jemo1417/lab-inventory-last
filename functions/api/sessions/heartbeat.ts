import { EDGE_CORS_HEADERS, jsonResponse, type EdgeEnv } from "../_governance";

export const onRequestOptions = async () => new Response(null, { headers: EDGE_CORS_HEADERS });

export const onRequestPost = async (context: { request: Request; env: EdgeEnv }) => {
  try {
    const body = (await context.request.json()) as Record<string, unknown>;
    const empId = String(body.emp_id || "").trim();
    if (!empId) return jsonResponse({ success: false, error: "emp_id required" }, 400);

    const now = Date.now();
    const entry = {
      emp_id: empId,
      name: String(body.name || empId).trim(),
      role: String(body.role || "staff").trim(),
      activeWorkspace: String(body.activeWorkspace || "technolabs"),
      activeTab: String(body.activeTab || "inventory"),
      lastSeenMs: now,
      lastSeenAt: new Date(now).toLocaleTimeString("en-GB"),
      userAgent: (context.request.headers.get("user-agent") || "").slice(0, 120),
    };

    if (context.env.TECHNOLAB_KV) {
      const raw = await context.env.TECHNOLAB_KV.get("active_sessions_v1");
      let sessions: Array<Record<string, unknown>> = [];
      if (raw) {
        try {
          sessions = JSON.parse(raw) as Array<Record<string, unknown>>;
        } catch {}
      }
      const cutoff = now - 5 * 60 * 1000;
      const filtered = sessions.filter(
        (s) => Number(s.lastSeenMs || 0) >= cutoff && String(s.emp_id || "") !== empId
      );
      filtered.unshift(entry);
      await context.env.TECHNOLAB_KV.put("active_sessions_v1", JSON.stringify(filtered.slice(0, 100)), {
        expirationTtl: 600,
      });
    }

    return jsonResponse({ success: true, session: entry });
  } catch (err) {
    return jsonResponse({ success: false, error: err instanceof Error ? err.message : "Heartbeat failed" }, 500);
  }
};
