// Cloudflare Pages Function at /api/sync/stream
// Provides a valid text/event-stream endpoint on Cloudflare Pages so EventSource
// clients never receive an HTML SPA fallback or MIME-type abort error.

interface Env {
  TECHNOLAB_KV?: {
    get(key: string): Promise<string | null>;
  };
}

const SSE_HEADERS: Record<string, string> = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  "Access-Control-Allow-Origin": "*",
  "X-Accel-Buffering": "no",
};

export const onRequestOptions = async () =>
  new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });

export const onRequestGet = async (context: { env?: Env }) => {
  let versionHash = "";
  try {
    if (context?.env?.TECHNOLAB_KV) {
      const metaRaw = await context.env.TECHNOLAB_KV.get("master_state_meta");
      if (metaRaw) {
        const parsed = JSON.parse(metaRaw) as { versionHash?: string };
        versionHash = String(parsed?.versionHash || "");
      }
    }
  } catch {
    // Non-fatal metadata lookup
  }

  const connectedPayload = JSON.stringify({
    type: "connected",
    runtime: "cloudflare-pages-edge",
    versionHash,
    timestamp: new Date().toISOString(),
  });

  // Advise the browser EventSource to reconnect gently every 30s on serverless edge
  const body = `retry: 30000\nevent: connected\ndata: ${connectedPayload}\n\n`;

  return new Response(body, {
    status: 200,
    headers: SSE_HEADERS,
  });
};
