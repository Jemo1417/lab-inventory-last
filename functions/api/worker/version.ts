// Cloudflare Pages Function at /api/worker/version
// Returns lightweight state version metadata for zero-overhead polling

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

function computeFastHashEdge(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0") + "_" + text.length.toString(16);
}

export const onRequestGet = async (context: { env: Env }) => {
  const { env } = context;

  if (env.TECHNOLAB_KV) {
    const metaRaw = await env.TECHNOLAB_KV.get("master_state_meta");
    if (metaRaw) {
      return new Response(metaRaw, {
        headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    }
    const kvData = await env.TECHNOLAB_KV.get("master_state");
    if (kvData) {
      return new Response(
        JSON.stringify({
          empty: false,
          versionHash: computeFastHashEdge(kvData),
          updatedAt: new Date().toISOString(),
        }),
        { headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" } }
      );
    }
  }

  if (env.DB) {
    try {
      const row = await env.DB.prepare(
        "SELECT state_json, updated_at FROM app_state WHERE state_key = 'master_state'"
      ).first<{ state_json?: string; updated_at?: string }>();
      if (row && row.state_json) {
        return new Response(
          JSON.stringify({
            empty: false,
            versionHash: computeFastHashEdge(row.state_json),
            updatedAt: row.updated_at || new Date().toISOString(),
          }),
          { headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" } }
        );
      }
    } catch {
      // Ignore if schema not yet migrated
    }
  }

  return new Response(
    JSON.stringify({ empty: true, versionHash: "", updatedAt: null }),
    { headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" } }
  );
};
