import {
  EDGE_CORS_HEADERS,
  jsonResponse,
  normalizeGovernanceEdge,
  readMasterStateEdge,
  writeMasterStateEdge,
  type EdgeEnv,
} from "../_governance";

export const onRequestOptions = async () => new Response(null, { headers: EDGE_CORS_HEADERS });

export const onRequestPost = async (context: { request: Request; env: EdgeEnv }) => {
  try {
    const body = (await context.request.json()) as Record<string, unknown>;
    const empId = String(body.emp_id || "").trim();
    const name = String(body.name || empId).trim();
    if (!empId) return jsonResponse({ success: false, error: "emp_id is required" }, 400);

    const master = await readMasterStateEdge(context.env);
    const gov = normalizeGovernanceEdge(master.accessGovernance);
    if (!gov.broadcast) {
      return jsonResponse({ success: true, acknowledged: false });
    }

    const acks = Array.isArray(gov.broadcast.acknowledgedBy)
      ? (gov.broadcast.acknowledgedBy as Array<Record<string, unknown>>)
      : [];
    if (!acks.some((a) => String(a.emp_id || "") === empId)) {
      acks.push({ emp_id: empId, name, acknowledgedAt: new Date().toLocaleString("en-GB") });
      gov.broadcast.acknowledgedBy = acks;
      await writeMasterStateEdge(context.env, { ...master, accessGovernance: gov });
    }

    return jsonResponse({ success: true, acknowledged: true, broadcast: gov.broadcast });
  } catch (err) {
    return jsonResponse({ success: false, error: err instanceof Error ? err.message : "Ack failed" }, 500);
  }
};
