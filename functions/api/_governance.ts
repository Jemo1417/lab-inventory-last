// Shared Cloudflare Pages Edge helper for TechnoLabs Admin Governance,
// Shift Handover Photo Sanitization, Admin Token HMAC-SHA256, and KV/D1 persistence.
// Pure Web Standard APIs only (zero Node.js built-ins).

export interface EdgeEnv {
  TECHNOLAB_KV?: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  };
  DB?: {
    prepare(query: string): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      bind(...values: unknown[]): {
        run(): Promise<unknown>;
        first<T = Record<string, unknown>>(): Promise<T | null>;
      };
    };
  };
  GEMINI_API_KEY?: string;
  ADMIN_SESSION_SECRET?: string;
}

export const EDGE_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Admin-Token",
};

export const DEFAULT_ADMIN_EMP_ID = "32726";
export const DEFAULT_ADMIN_PASSWORD = "admin0000";

export const TOP_WORKSPACE_KEYS = ["technolabs", "inventory", "lot", "kpi"] as const;
export const LAB_SCREEN_KEYS = [
  "inventory",
  "devices",
  "critical",
  "bloodBank",
  "smartAudit",
  "refRanges",
  "fridges",
  "suppliers",
  "schedules",
  "policies",
  "lotVerification",
  "qualityKpi",
  "aiAssistant",
  "adminReports",
  "whatsappAlerts",
] as const;
export const FEATURE_FLAG_KEYS = [
  "qr_scanner",
  "vision_ocr",
  "gemini_drawer",
  "add_records",
  "edit_records",
  "delete_records",
  "export_csv",
  "print_pdf",
  "thermal_labels",
  "po_workflow",
  "e_signature",
  "device_import",
  "shift_handover",
  "handover_photo",
  "notifications_tasks",
  "staff_directory",
  "self_password_pin",
] as const;

export const NON_ADMIN_ROLES = ["director", "supervisor", "head_section", "staff"] as const;

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...EDGE_CORS_HEADERS,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

export function sanitizeHandoverPhotosEdge(rawPhotos: unknown): Array<{
  id: string;
  dataUrl: string;
  caption: string;
  capturedAt: string;
}> {
  if (!Array.isArray(rawPhotos)) return [];
  const valid: Array<{ id: string; dataUrl: string; caption: string; capturedAt: string }> = [];
  for (const item of rawPhotos) {
    if (valid.length >= 3) break;
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const dataUrl = typeof obj.dataUrl === "string" ? obj.dataUrl.trim() : "";
    if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) continue;
    if (dataUrl.length > 950_000) continue;
    valid.push({
      id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : `hp_${Date.now()}_${valid.length}`,
      dataUrl,
      caption: typeof obj.caption === "string" ? obj.caption.trim().slice(0, 140) : "",
      capturedAt: typeof obj.capturedAt === "string" ? obj.capturedAt : new Date().toLocaleString("en-GB"),
    });
  }
  return valid;
}

export function createDefaultGovernanceEdge() {
  const defaultWorkspaces: Record<string, boolean> = {};
  for (const k of TOP_WORKSPACE_KEYS) defaultWorkspaces[k] = true;

  const defaultScreens: Record<string, "full" | "readonly" | "hidden"> = {};
  for (const k of LAB_SCREEN_KEYS) {
    defaultScreens[k] = k === "adminReports" || k === "whatsappAlerts" ? "hidden" : "full";
  }

  const defaultFeatures: Record<string, boolean> = {};
  for (const k of FEATURE_FLAG_KEYS) defaultFeatures[k] = true;

  const rolePresets: Record<string, Record<string, unknown>> = {};
  for (const role of NON_ADMIN_ROLES) {
    rolePresets[role] = {
      workspaces: { ...defaultWorkspaces },
      screens: { ...defaultScreens },
      features: {
        ...defaultFeatures,
        delete_records: role === "director" || role === "supervisor",
        po_workflow: role !== "staff",
      },
    };
  }

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    globalPolicy: {
      maintenanceMode: {
        enabled: false,
        message: "النظام في وضع الصيانة المجدولة من قبل إدارة المختبر. يرجى المحاولة بعد قليل.",
      },
      globalReadOnly: {
        enabled: false,
        reason: "وضع القراءة فقط مفعل مؤقتاً أثناء الجرد والتدقيق.",
      },
      idleTimeoutMinutes: 60,
      workspaces: { ...defaultWorkspaces },
      screens: { ...defaultScreens },
      features: { ...defaultFeatures },
    },
    rolePresets,
    userOverrides: {} as Record<string, Record<string, unknown>>,
    broadcast: null as Record<string, unknown> | null,
  };
}

export function normalizeGovernanceEdge(raw: unknown) {
  const defaults = createDefaultGovernanceEdge();
  if (!raw || typeof raw !== "object") return defaults;
  const src = raw as Record<string, unknown>;
  const gp = (src.globalPolicy && typeof src.globalPolicy === "object" ? src.globalPolicy : {}) as Record<string, unknown>;
  const mm = (gp.maintenanceMode && typeof gp.maintenanceMode === "object" ? gp.maintenanceMode : {}) as Record<string, unknown>;
  const gro = (gp.globalReadOnly && typeof gp.globalReadOnly === "object" ? gp.globalReadOnly : {}) as Record<string, unknown>;

  return {
    version: Number(src.version || 1),
    updatedAt: typeof src.updatedAt === "string" ? src.updatedAt : new Date().toISOString(),
    globalPolicy: {
      maintenanceMode: {
        enabled: Boolean(mm.enabled),
        message: typeof mm.message === "string" && mm.message.trim() ? mm.message.trim().slice(0, 280) : defaults.globalPolicy.maintenanceMode.message,
      },
      globalReadOnly: {
        enabled: Boolean(gro.enabled),
        reason: typeof gro.reason === "string" && gro.reason.trim() ? gro.reason.trim().slice(0, 240) : defaults.globalPolicy.globalReadOnly.reason,
      },
      idleTimeoutMinutes: Math.max(0, Math.min(480, Math.round(Number(gp.idleTimeoutMinutes ?? 60)))),
      workspaces: { ...defaults.globalPolicy.workspaces, ...((gp.workspaces as Record<string, boolean>) || {}) },
      screens: { ...defaults.globalPolicy.screens, ...((gp.screens as Record<string, "full" | "readonly" | "hidden">) || {}) },
      features: { ...defaults.globalPolicy.features, ...((gp.features as Record<string, boolean>) || {}) },
    },
    rolePresets: {
      ...defaults.rolePresets,
      ...((src.rolePresets && typeof src.rolePresets === "object" ? src.rolePresets : {}) as Record<string, Record<string, unknown>>),
    },
    userOverrides:
      src.userOverrides && typeof src.userOverrides === "object"
        ? (src.userOverrides as Record<string, Record<string, unknown>>)
        : {},
    broadcast: src.broadcast && typeof src.broadcast === "object" ? (src.broadcast as Record<string, unknown>) : null,
  };
}

const MUTATING_FEATURES = new Set([
  "add_records",
  "edit_records",
  "delete_records",
  "po_workflow",
  "e_signature",
  "device_import",
  "shift_handover",
  "self_password_pin",
]);

export function resolveEffectiveAccessEdge(
  rawConfig: unknown,
  user: { emp_id?: string; role?: string } | null
) {
  const config = normalizeGovernanceEdge(rawConfig);
  const empId = String(user?.emp_id || "").trim();
  const isPrimaryAdmin = empId === DEFAULT_ADMIN_EMP_ID;
  const rawRole = String(user?.role || "").trim();
  const role = isPrimaryAdmin
    ? "admin"
    : (NON_ADMIN_ROLES as readonly string[]).includes(rawRole)
      ? rawRole
      : empId
        ? "staff"
        : "guest";

  const workspaces: Record<string, boolean> = {};
  const screens: Record<string, "full" | "readonly" | "hidden"> = {};
  const features: Record<string, boolean> = {};

  if (isPrimaryAdmin) {
    for (const w of TOP_WORKSPACE_KEYS) workspaces[w] = true;
    for (const s of LAB_SCREEN_KEYS) screens[s] = "full";
    for (const f of FEATURE_FLAG_KEYS) features[f] = true;
    return {
      empId,
      role: "admin",
      isPrimaryAdmin: true,
      suspended: false,
      forcePasswordChange: false,
      maintenanceBlocked: false,
      maintenanceMessage: "",
      globalReadOnly: false,
      globalReadOnlyReason: "",
      idleTimeoutMinutes: 0,
      managedSections: [],
      restrictToManagedSections: false,
      workspaces,
      screens,
      features,
      broadcast: config.broadcast,
      reasons: { workspaces: {}, screens: {}, features: {} },
    };
  }

  const presetKey = (NON_ADMIN_ROLES as readonly string[]).includes(role) ? role : "staff";
  const preset = (config.rolePresets[presetKey] || {}) as Record<string, Record<string, unknown>>;
  const override = (empId ? config.userOverrides[empId] : undefined) as Record<string, unknown> | undefined;

  for (const w of TOP_WORKSPACE_KEYS) {
    let val = config.globalPolicy.workspaces[w] !== false;
    if (preset.workspaces && typeof preset.workspaces[w] === "boolean") val = preset.workspaces[w] as boolean;
    const ovWs = override?.workspaces as Record<string, boolean> | undefined;
    if (ovWs && typeof ovWs[w] === "boolean") val = ovWs[w];
    workspaces[w] = val;
  }

  for (const s of LAB_SCREEN_KEYS) {
    if (s === "adminReports" || s === "whatsappAlerts") {
      screens[s] = "hidden";
      continue;
    }
    let val: "full" | "readonly" | "hidden" = config.globalPolicy.screens[s] || "full";
    if (preset.screens && typeof preset.screens[s] === "string") {
      val = preset.screens[s] as "full" | "readonly" | "hidden";
    }
    const ovSc = override?.screens as Record<string, "full" | "readonly" | "hidden"> | undefined;
    if (ovSc && typeof ovSc[s] === "string") val = ovSc[s];
    if (config.globalPolicy.globalReadOnly.enabled && val === "full") {
      val = "readonly";
    }
    screens[s] = val;
  }

  for (const f of FEATURE_FLAG_KEYS) {
    let val = config.globalPolicy.features[f] !== false;
    if (preset.features && typeof preset.features[f] === "boolean") val = preset.features[f] as boolean;
    const ovFt = override?.features as Record<string, boolean> | undefined;
    if (ovFt && typeof ovFt[f] === "boolean") val = ovFt[f];
    if (config.globalPolicy.globalReadOnly.enabled && MUTATING_FEATURES.has(f)) {
      val = false;
    }
    features[f] = val;
  }

  return {
    empId,
    role,
    isPrimaryAdmin: false,
    suspended: Boolean(override?.suspended),
    forcePasswordChange: Boolean(override?.forcePasswordChange),
    maintenanceBlocked: config.globalPolicy.maintenanceMode.enabled,
    maintenanceMessage: config.globalPolicy.maintenanceMode.message,
    globalReadOnly: config.globalPolicy.globalReadOnly.enabled,
    globalReadOnlyReason: config.globalPolicy.globalReadOnly.reason,
    idleTimeoutMinutes: config.globalPolicy.idleTimeoutMinutes,
    managedSections: Array.isArray(override?.managedSections) ? override.managedSections : [],
    restrictToManagedSections: Boolean(override?.restrictToManagedSections),
    workspaces,
    screens,
    features,
    broadcast: config.broadcast,
    reasons: { workspaces: {}, screens: {}, features: {} },
  };
}

export async function readMasterStateEdge(env: EdgeEnv): Promise<Record<string, unknown>> {
  if (env.TECHNOLAB_KV) {
    const raw = await env.TECHNOLAB_KV.get("master_state");
    if (raw) {
      try {
        return JSON.parse(raw) as Record<string, unknown>;
      } catch {}
    }
  }
  if (env.DB) {
    try {
      const row = await env.DB.prepare("SELECT state_json FROM app_state WHERE state_key = 'master_state'").first<{
        state_json?: string;
      }>();
      if (row?.state_json) {
        return JSON.parse(row.state_json) as Record<string, unknown>;
      }
    } catch {}
  }
  return {};
}

export async function writeMasterStateEdge(env: EdgeEnv, nextState: Record<string, unknown>): Promise<void> {
  const serialized = JSON.stringify(nextState);
  if (env.TECHNOLAB_KV) {
    await env.TECHNOLAB_KV.put("master_state", serialized);
  }
  if (env.DB) {
    try {
      await env.DB.prepare(
        "INSERT INTO app_state (state_key, state_json, updated_at) VALUES ('master_state', ?1, CURRENT_TIMESTAMP) ON CONFLICT(state_key) DO UPDATE SET state_json = ?1, updated_at = CURRENT_TIMESTAMP"
      )
        .bind(serialized)
        .run();
    } catch {}
  }
}

let cachedEphemeralEdgeSecret = "";
function getEphemeralEdgeSecret(): string {
  if (!cachedEphemeralEdgeSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    cachedEphemeralEdgeSecret = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return cachedEphemeralEdgeSecret;
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  if (bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i += 1) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

async function hmacSignHex(secret: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function signAdminTokenEdge(env: EdgeEnv, empId = DEFAULT_ADMIN_EMP_ID): Promise<string> {
  const secret = env.ADMIN_SESSION_SECRET?.trim() || getEphemeralEdgeSecret();
  const exp = Date.now() + 24 * 60 * 60 * 1000;
  const payload = `${empId}.${exp}`;
  const sig = await hmacSignHex(secret, payload);
  return `${payload}.${sig}`;
}

export async function verifyAdminTokenEdge(env: EdgeEnv, request: Request): Promise<boolean> {
  const token =
    request.headers.get("x-admin-token") ||
    (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [empId, expStr, sig] = parts;
  if (empId !== DEFAULT_ADMIN_EMP_ID) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const secret = env.ADMIN_SESSION_SECRET?.trim() || getEphemeralEdgeSecret();
  const expected = await hmacSignHex(secret, `${empId}.${expStr}`);
  return timingSafeEqualStr(sig, expected);
}

export function computeAccreditationReadinessEdge(masterState: Record<string, unknown>) {
  const inv = Array.isArray(masterState.inventory) ? (masterState.inventory as Array<Record<string, unknown>>) : [];
  const fridges = Array.isArray(masterState.fridges) ? (masterState.fridges as Array<Record<string, unknown>>) : [];
  const handovers = Array.isArray(masterState.handovers) ? (masterState.handovers as Array<Record<string, unknown>>) : [];
  const policies = Array.isArray(masterState.policies) ? (masterState.policies as Array<Record<string, unknown>>) : [];
  const lotLogs = Array.isArray(masterState.lotVerifications) ? (masterState.lotVerifications as Array<Record<string, unknown>>) : [];

  const now = Date.now();
  const expiredCount = inv.filter((i) => {
    const t = Date.parse(String(i.expiry || ""));
    return !Number.isNaN(t) && t < now;
  }).length;
  const fefoScore = inv.length === 0 ? 100 : Math.max(0, Math.round(((inv.length - expiredCount) / inv.length) * 100));
  const coldChainScore = fridges.length === 0 ? 100 : 98;
  const policiesScore = policies.length >= 6 ? 100 : Math.round((policies.length / 6) * 100);
  const lotScore = lotLogs.length > 0 ? 100 : 80;
  const handoversWithPhotos = handovers.filter((h) => Array.isArray(h.photos) && h.photos.length > 0).length;

  const pillars = [
    { key: "fefo", label: "امتثال المخزون وصلاحية FEFO", standard: "CBAHI / CAP", score: fefoScore, detail: `${inv.length} صنف (${expiredCount} منتهي)` },
    { key: "cold_chain", label: "استقرار سلسلة التبريد والثلاجات", standard: "CAP / ISO 15189", score: coldChainScore, detail: `${fridges.length} وحدة تبريد` },
    { key: "policies", label: "اكتمال السياسات والإجراءات", standard: "CBAHI / JCI", score: policiesScore, detail: `${policies.length} سياسة معتمدة` },
    { key: "lot", label: "التحقق من التشغيلات (Lot-to-Lot)", standard: "CLIA 2024 TEa", score: lotScore, detail: `${lotLogs.length} سجل تحقق` },
  ];
  const overallPercent = Math.round(pillars.reduce((acc, p) => acc + p.score, 0) / pillars.length);
  return { overallPercent, pillars, handoversWithPhotos, totalHandovers: handovers.length };
}
