import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet, onRequestOptions } from "./stream";

test("Pages Function /api/sync/stream returns valid text/event-stream headers and connected event", async () => {
  const res = await onRequestGet({ env: {} });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "text/event-stream; charset=utf-8");
  assert.match(res.headers.get("cache-control") || "", /no-cache/);

  const text = await res.text();
  assert.match(text, /retry:\s*30000/);
  assert.match(text, /event:\s*connected/);
  assert.match(text, /"runtime":"cloudflare-pages-edge"/);
});

test("Pages Function /api/sync/stream includes versionHash from KV metadata when present", async () => {
  const res = await onRequestGet({
    env: {
      TECHNOLAB_KV: {
        async get(key: string) {
          return key === "master_state_meta" ? JSON.stringify({ versionHash: "abc12345" }) : null;
        },
      },
    },
  });
  const text = await res.text();
  assert.match(text, /"versionHash":"abc12345"/);
});

test("Pages Function /api/sync/stream handles CORS preflight OPTIONS", async () => {
  const res = await onRequestOptions();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
});
