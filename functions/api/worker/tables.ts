// Cloudflare Pages Function at /api/worker/tables
// Exposes relational D1/KV table counts for DevOps & Quality verification

interface Env {
  TECHNOLAB_KV?: {
    get(key: string): Promise<string | null>;
  };
  DB?: {
    prepare(query: string): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
    };
  };
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export const onRequestOptions = async () => new Response(null, { headers: CORS_HEADERS });

export const onRequestGet = async (context: { env: Env }) => {
  const { env } = context;
  const counts: Record<string, number> = {
    staff: 0,
    inventory: 0,
    devices: 0,
    lot_verifications: 0,
    cap_tea_analytes: 0,
    audit_logs: 0,
    lab_kpis: 0,
    capa_logs: 0,
  };
  let updatedAt: string | null = null;

  if (env.TECHNOLAB_KV) {
    const raw = await env.TECHNOLAB_KV.get("master_state");
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        counts.staff = Array.isArray(parsed.staff) ? parsed.staff.length : 0;
        counts.inventory = Array.isArray(parsed.inventory) ? parsed.inventory.length : 0;
        counts.devices = Array.isArray(parsed.devices) ? parsed.devices.length : 0;
        counts.lot_verifications = Array.isArray(parsed.lotHistory) ? parsed.lotHistory.length : 0;
        counts.cap_tea_analytes = Array.isArray(parsed.capTea) ? parsed.capTea.length : 0;
        counts.audit_logs = Array.isArray(parsed.logs) ? parsed.logs.length : 0;
        counts.lab_kpis = Array.isArray(parsed.kpis) ? parsed.kpis.length : 0;
        counts.capa_logs = Array.isArray(parsed.capa) ? parsed.capa.length : 0;
        updatedAt = new Date().toISOString();
      } catch {
        // Ignore malformed cache
      }
    }
  }

  return new Response(JSON.stringify({ updatedAt, counts }), {
    headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
};
