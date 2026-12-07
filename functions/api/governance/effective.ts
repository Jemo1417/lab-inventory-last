import {
  EDGE_CORS_HEADERS,
  jsonResponse,
  readMasterStateEdge,
  resolveEffectiveAccessEdge,
  type EdgeEnv,
} from "../_governance";

export const onRequestOptions = async () => new Response(null, { headers: EDGE_CORS_HEADERS });

export const onRequestGet = async (context: { request: Request; env: EdgeEnv }) => {
  const url = new URL(context.request.url);
  const empId = String(url.searchParams.get("emp_id") || "").trim();
  const roleParam = String(url.searchParams.get("role") || "").trim();

  const master = await readMasterStateEdge(context.env);
  let resolvedRole = roleParam;
  if (!resolvedRole && empId && Array.isArray(master.staff)) {
    const matched = (master.staff as Array<Record<string, unknown>>).find(
      (s) => String(s.emp_id || "").trim() === empId
    );
    if (matched?.role) resolvedRole = String(matched.role);
  }

  const effective = resolveEffectiveAccessEdge(master.accessGovernance, {
    emp_id: empId,
    role: resolvedRole,
  });

  return jsonResponse({ success: true, effective });
};
