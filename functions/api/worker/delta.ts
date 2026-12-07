import {
  DEFAULT_ADMIN_EMP_ID,
  EDGE_CORS_HEADERS,
  jsonResponse,
  readMasterStateEdge,
  resolveEffectiveAccessEdge,
  sanitizeHandoverPhotosEdge,
  writeMasterStateEdge,
  type EdgeEnv,
} from "../_governance";

export const onRequestOptions = async () => new Response(null, { headers: EDGE_CORS_HEADERS });

export const onRequestPost = async (context: { request: Request; env: EdgeEnv }) => {
  try {
    const body = (await context.request.json()) as Record<string, unknown>;
    const patch = body.patch as Record<string, unknown> | undefined;
    const actor = String(body.actorEmpId || "").trim();
    if (!patch || typeof patch !== "object") {
      return jsonResponse({ success: false, error: "Invalid delta patch" }, 400);
    }

    const current = await readMasterStateEdge(context.env);
    if (actor && actor !== DEFAULT_ADMIN_EMP_ID) {
      const eff = resolveEffectiveAccessEdge(current.accessGovernance, { emp_id: actor });
      if (eff.maintenanceBlocked || eff.suspended || eff.globalReadOnly) {
        return jsonResponse(
          {
            success: false,
            error: eff.maintenanceBlocked
              ? eff.maintenanceMessage
              : eff.suspended
                ? "حسابك موقوف مؤقتاً بواسطة الأدمن."
                : eff.globalReadOnlyReason,
          },
          403
        );
      }
    }

    const nextPatch: Record<string, unknown> = { ...patch };
    if (Array.isArray(nextPatch.handovers)) {
      nextPatch.handovers = (nextPatch.handovers as Array<Record<string, unknown>>).map((h) => ({
        ...h,
        photos: sanitizeHandoverPhotosEdge(h.photos),
      }));
    }

    const mergedState = { ...current, ...nextPatch };
    const updatedAt = new Date().toISOString();
    await writeMasterStateEdge(context.env, mergedState);
    const serialized = JSON.stringify(mergedState);
    let h = 2166136261;
    for (let i = 0; i < serialized.length; i++) {
      h ^= serialized.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const versionHash = (h >>> 0).toString(16).padStart(8, "0") + "_" + serialized.length.toString(16);
    if (context.env.TECHNOLAB_KV) {
      await context.env.TECHNOLAB_KV.put(
        "master_state_meta",
        JSON.stringify({ empty: false, versionHash, updatedAt })
      ).catch(() => {});
    }
    return jsonResponse({ success: true, saved: true, versionHash, updatedAt, patchedKeys: Object.keys(nextPatch) });
  } catch (err) {
    return jsonResponse({ success: false, error: err instanceof Error ? err.message : "Delta sync failed" }, 500);
  }
};
