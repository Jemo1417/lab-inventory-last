// Cloudflare Pages Function at /api/inventory/sync-queue
// Persists offline PWA reagent adjustments and additions into Cloudflare KV & D1

interface Env {
  TECHNOLAB_KV?: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string): Promise<void>;
  };
  DB?: {
    prepare(query: string): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      bind(...values: unknown[]): { run(): Promise<unknown> };
    };
  };
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export const onRequestOptions = async () => new Response(null, { headers: CORS_HEADERS });

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const { request, env } = context;

  try {
    const body = (await request.json()) as {
      items?: Array<{ type?: string; payload?: Record<string, unknown> }>;
    };
    const items = body?.items;
    if (!Array.isArray(items)) {
      return new Response(JSON.stringify({ error: "Invalid items array" }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    let currentMaster: Record<string, unknown> = {};
    if (env.TECHNOLAB_KV) {
      const rawKv = await env.TECHNOLAB_KV.get("master_state");
      if (rawKv) {
        try {
          currentMaster = JSON.parse(rawKv) as Record<string, unknown>;
        } catch {}
      }
    } else if (env.DB) {
      try {
        const row = await env.DB.prepare(
          "SELECT state_json FROM app_state WHERE state_key = 'master_state'"
        ).first<{ state_json?: string }>();
        if (row?.state_json) {
          currentMaster = JSON.parse(row.state_json) as Record<string, unknown>;
        }
      } catch {}
    }

    let inventory = Array.isArray(currentMaster.inventory)
      ? [...(currentMaster.inventory as Array<Record<string, unknown>>)]
      : [];

    for (const action of items) {
      if (action?.type === "ADJUST_QUANTITY") {
        const id = action.payload?.id;
        const delta = Number(action.payload?.delta || 0);
        inventory = inventory.map((item) => {
          if (String(item.id) === String(id)) {
            const currentQty =
              Number(item.lab_boxes || 0) * Number(item.pack_size || 1) + Number(item.lab_carts || 0);
            const nextQty = Math.max(0, currentQty + delta);
            return { ...item, lab_boxes: nextQty, lab_carts: 0, updated_at: new Date().toISOString() };
          }
          return item;
        });
      } else if (action?.type === "ADD_REAGENT") {
        const newItem = action.payload || {};
        if (newItem.id && newItem.name) {
          const entry = {
            id: newItem.id,
            name: newItem.name,
            company: newItem.supplier || newItem.company || "—",
            barcode: newItem.barcode || newItem.lotNumber || newItem.lot || "",
            category: newItem.category || "Biochemistry",
            lot: newItem.lotNumber || newItem.lot || "",
            expiry: newItem.expiryDate || newItem.expiry || "",
            pack_size: Number(newItem.pack_size || 1),
            lab_boxes: Number(newItem.quantity ?? 5),
            lab_carts: 0,
            wh_boxes: 0,
            wh_carts: 0,
            updated_at: new Date().toISOString(),
          };
          const existingIdx = inventory.findIndex((item) => String(item.id) === String(newItem.id));
          if (existingIdx >= 0) {
            inventory[existingIdx] = { ...inventory[existingIdx], ...entry };
          } else {
            inventory.unshift(entry);
          }
        }
      }
    }

    const nextMaster = { ...currentMaster, inventory };
    const serialized = JSON.stringify(nextMaster);
    const updatedAt = new Date().toISOString();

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
      } catch {
        // Ignore if D1 table not migrated yet
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        flushedCount: items.length,
        updatedAt,
        versionHash: `edge_${serialized.length}`,
      }),
      { headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Inventory sync failed" }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }
};
