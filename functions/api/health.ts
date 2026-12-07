// Cloudflare Pages Function at /api/health
// Lightweight edge healthcheck for technolabs.online & GitHub Actions post-deploy probes

interface Env {
  TECHNOLAB_KV?: unknown;
  DB?: unknown;
  GEMINI_API_KEY?: string;
  CUSTOM_DOMAIN?: string;
  SYSTEM_VERSION?: string;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export const onRequestOptions = async () => new Response(null, { headers: CORS_HEADERS });

export const onRequestGet = async (context: { env: Env }) => {
  const { env } = context;
  return new Response(
    JSON.stringify({
      ok: true,
      service: "technolabs-online",
      domain: env.CUSTOM_DOMAIN || "technolabs.online",
      runtime: "cloudflare-pages-functions",
      version: env.SYSTEM_VERSION || "TechnoLabs v3.5 Pro / v2.5 Pro",
      bindings: {
        kv: Boolean(env.TECHNOLAB_KV),
        d1: Boolean(env.DB),
        gemini: Boolean(env.GEMINI_API_KEY),
      },
      timestamp: new Date().toISOString(),
    }),
    {
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    }
  );
};
