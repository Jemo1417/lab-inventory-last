// TechnoLab V10.0 Pro — Full Offline PWA + Real Gemini AI Hub + Executive Charts + Accreditation PDF
const CACHE_NAME = "technolab-cache-v10.0-pro";
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./lot_verification_app_v2.5.html",
  "./lab_quality_kpi_system_v3.5.html",
  "./technolabs.css?v=9.7",
  "./zxing.min.js",
  "./barcode-detector-wasm.js?v=9.7",
  "./zxing_reader.wasm",
  "./barcode-fast-engine.js?v=9.7",
  "./gs1-parser.js?v=9.7",
  "./reagent-catalog.js?v=9.7",
  "./westgard-rules.js",
  "./inventory-forecast.js",
  "./policies-catalog.js",
  "./clinical-ops.js",
  "./lab-automation.js?v=9.7",
  "./lab-pro-modules.js?v=9.7",
  "./pro-upgrade-suite.js?v=10.0",
  "./ocr-fallback.js?v=9.7",
  "./ocr/tesseract.min.js",
  "./ocr/worker.min.js",
  "./ocr/tesseract-core-simd-lstm.wasm.js",
  "./ocr/tesseract-core-simd-lstm.wasm",
  "./ocr/tesseract-core-lstm.wasm.js",
  "./ocr/tesseract-core-lstm.wasm",
  "./ocr/eng.traineddata.gz",
  "./bridge.js?v=9.7",
  "./technolab-logo.png",
  "./manifest.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(STATIC_ASSETS.map((asset) => cache.add(asset)))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const payload = event.data;
  if (!payload || payload.type !== "SHOW_LAB_NOTIFICATION") return;
  const title = String(payload.title || "TechnoLabs Pro");
  const options = {
    body: String(payload.body || ""),
    icon: "./technolab-logo.png",
    badge: "./technolab-logo.png",
    tag: String(payload.tag || "technolab-alert"),
    renotify: true,
    dir: "rtl",
    lang: "ar",
    data: {
      tab: payload.tab || "inventory",
      url: payload.url || "./",
    },
  };
  event.waitUntil(self.registration.showNotification(title, options).catch(() => {}));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetTab = event.notification?.data?.tab || "inventory";
  const targetUrl = `./index.html?tab=${encodeURIComponent(targetTab)}`;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if (client.url.includes("/technolabs") && "focus" in client) {
          client.postMessage({ type: "OPEN_LAB_TAB", tab: targetTab });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Never intercept live API sync / WhatsApp / Gemini requests
  if (url.pathname.startsWith("/api/") || url.origin !== self.location.origin) {
    return;
  }

  // Network-first (no-store) for HTML navigation with full offline fallback
  if (req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html")) {
    event.respondWith(
      fetch(req, { cache: "no-store" })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match("./index.html")))
    );
    return;
  }

  // Stale-while-revalidate for JS, CSS, and image assets
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
