/**
 * TechnoLabs Non-Destructive Runtime Enhancement Bridge
 * 1. Routes https://api.technolabs.online calls to local/Pages same-origin /api/worker
 * 2. Queues state mutations offline and auto-replays on reconnect
 * 3. Replaces blocking window.alert() popups with printable, copyable RTL inline result drawers
 * 4. Injects an additive Expiry & <=1 Cartridge Quick Filter Bar in Inventory without altering original logic
 */
(function () {
  if (window.__technoLabBridgeLoaded) return;
  window.__technoLabBridgeLoaded = true;

  var CLOUD_ORIGIN = "https://api.technolabs.online";
  var QUEUE_KEY = "technolab_offline_sync_queue_v1";
  var activeQuickFilter = "all";

  function readQueue() {
    try {
      return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]");
    } catch {
      return [];
    }
  }

  function writeQueue(items) {
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(items.slice(-25)));
    } catch {
      // Ignore storage quota issues
    }
    notifyParentQueue(items.length);
  }

  function notifyParentQueue(count) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(
          { type: "TECHNOLAB_QUEUE_STATUS", count: count, online: navigator.onLine },
          "*"
        );
      }
    } catch {
      // Ignore cross-origin
    }
  }

  var nativeFetch = window.fetch.bind(window);

  async function flushOfflineQueue() {
    if (!navigator.onLine) return;
    var queue = readQueue();
    if (!queue.length) return;
    var remaining = [];
    for (var i = 0; i < queue.length; i++) {
      try {
        var res = await nativeFetch(queue[i].url || "/api/worker", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(queue[i].payload),
        });
        if (!res.ok) remaining.push(queue[i]);
      } catch {
        remaining.push(queue[i]);
      }
    }
    writeQueue(remaining);
  }

  window.fetch = async function (input, init) {
    var url = typeof input === "string" ? input : input && input.url ? input.url : "";
    if (url.indexOf(CLOUD_ORIGIN) === 0) {
      var targetUrl = "/api/worker" + url.slice(CLOUD_ORIGIN.length);
      var method = ((init && init.method) || "GET").toUpperCase();
      var isStateSync = false;
      var rawBodyStr = method === "POST" && init && typeof init.body === "string" ? init.body : "";
      if (rawBodyStr) {
        var isDeltaEndpoint = targetUrl.indexOf("/api/worker/delta") === 0;
        if (isDeltaEndpoint) {
          isStateSync = true;
        } else if (rawBodyStr.indexOf('"ai_analyze"') === -1 && rawBodyStr.indexOf('"staff"') !== -1) {
          isStateSync = true;
        }
      }

      if (!navigator.onLine && isStateSync && rawBodyStr) {
        try {
          var offlinePayload = JSON.parse(rawBodyStr);
          var q = readQueue();
          q.push({ ts: Date.now(), url: targetUrl, payload: offlinePayload });
          writeQueue(q);
          return new Response(
            JSON.stringify({ success: true, queuedOffline: true, pendingCount: q.length }),
            { status: 202, headers: { "Content-Type": "application/json" } }
          );
        } catch {}
      }

      try {
        var res = await nativeFetch(targetUrl, init);
        if (res.ok && isStateSync && readQueue().length > 0) {
          flushOfflineQueue();
        }
        return res;
      } catch (err) {
        if (isStateSync && rawBodyStr) {
          try {
            var errPayload = JSON.parse(rawBodyStr);
            var qErr = readQueue();
            qErr.push({ ts: Date.now(), url: targetUrl, payload: errPayload });
            writeQueue(qErr);
            return new Response(
              JSON.stringify({ success: true, queuedOffline: true, pendingCount: qErr.length }),
              { status: 202, headers: { "Content-Type": "application/json" } }
            );
          } catch {}
        }
        throw err;
      }
    }
    return nativeFetch(input, init);
  };

  window.__tlFlushOfflineQueue = flushOfflineQueue;
  window.__tlGetOfflineQueueCount = function () {
    return readQueue().length;
  };

  window.addEventListener("message", function (event) {
    if (event.origin && event.origin !== window.location.origin) return;
    if (event.data && event.data.type === "TECHNOLAB_FLUSH_QUEUE") {
      flushOfflineQueue();
    } else if (event.data && event.data.type === "TECHNOLAB_FORCE_PULL") {
      if (typeof window.syncWithCloud === "function") {
        window.syncWithCloud(true, false);
      }
    }
  });

  // Real-time Server-Sent Events (SSE) with instant inline delta application (<20ms, zero extra GET)
  var syncEventSource = null;
  var lastSsePulledHash = "";
  var ssePullTimer = null;
  var fastVersionPollTimer = null;

  function startLightweightVersionFallbackPoll() {
    if (fastVersionPollTimer) return;
    fastVersionPollTimer = setInterval(async function () {
      if (window.__tlSseConnected || document.hidden || window.__tlSyncPushInFlight || navigator.onLine === false) {
        return;
      }
      try {
        var res = await nativeFetch("/api/worker/version", { cache: "no-store" });
        if (!res.ok) return;
        var meta = await res.json();
        var incoming = meta && meta.versionHash ? String(meta.versionHash) : "";
        if (!incoming) return;
        var current = String(window.__tlLastCloudVersionHash || "");
        var selfPushed = String(window.__tlLastSelfPushedHash || "");
        if (incoming !== current && incoming !== selfPushed && incoming !== lastSsePulledHash) {
          lastSsePulledHash = incoming;
          if (typeof window.syncWithCloud === "function") {
            window.syncWithCloud(true, false);
          }
        }
      } catch {
        // Ignore transient network poll error
      }
    }, 4000);
  }

  function connectRealtimeSyncStream() {
    startLightweightVersionFallbackPoll();
    if (typeof window.EventSource !== "function") return;
    if (syncEventSource) return;
    try {
      syncEventSource = new EventSource("/api/sync/stream");
      syncEventSource.onopen = function () {
        window.__tlSseConnected = true;
      };
      syncEventSource.addEventListener("sync", function (ev) {
        try {
          var payload = JSON.parse(ev.data || "{}");
          if (payload.type === "connected") {
            window.__tlSseConnected = true;
            return;
          }
          if (payload.type === "state_changed" && payload.versionHash) {
            var turbo = window.TechnoLabSyncTurbo;
            var shouldPull = turbo && typeof turbo.shouldTriggerSsePull === "function"
              ? turbo.shouldTriggerSsePull({
                  incomingHash: payload.versionHash,
                  lastSelfPushedHash: window.__tlLastSelfPushedHash,
                  lastCloudVersionHash: window.__tlLastCloudVersionHash,
                  lastSsePulledHash: lastSsePulledHash,
                  pushInFlight: Boolean(window.__tlSyncPushInFlight),
                })
              : payload.versionHash !== lastSsePulledHash &&
                payload.versionHash !== window.__tlLastSelfPushedHash &&
                payload.versionHash !== window.__tlLastCloudVersionHash &&
                !window.__tlSyncPushInFlight;
            if (!shouldPull) {
              lastSsePulledHash = payload.versionHash;
              return;
            }
            lastSsePulledHash = payload.versionHash;

            // INSTANT PATH: If SSE carries the inline delta patch, apply in-memory in <15ms with ZERO HTTP GET!
            if (
              payload.patch &&
              typeof payload.patch === "object" &&
              !Array.isArray(payload.patch) &&
              typeof window.applyInstantRemoteDelta === "function"
            ) {
              if (ssePullTimer) {
                clearTimeout(ssePullTimer);
                ssePullTimer = null;
              }
              var applied = window.applyInstantRemoteDelta(
                payload.patch,
                payload.versionHash,
                payload.updatedAt
              );
              if (applied) return;
            }

            // FALLBACK PATH (large updates >48KB): pull full snapshot with ultra-short 40ms debounce
            if (ssePullTimer) clearTimeout(ssePullTimer);
            ssePullTimer = setTimeout(function () {
              ssePullTimer = null;
              if (window.__tlSyncPushInFlight) return;
              if (payload.versionHash === window.__tlLastSelfPushedHash || payload.versionHash === window.__tlLastCloudVersionHash) return;
              if (typeof window.syncWithCloud === "function") {
                window.syncWithCloud(true, false);
              }
            }, 40);
          }
        } catch {
          // Ignore malformed SSE payload
        }
      });
      syncEventSource.onerror = function () {
        window.__tlSseConnected = false;
        if (syncEventSource && syncEventSource.readyState === 2) {
          syncEventSource.close();
          syncEventSource = null;
          setTimeout(connectRealtimeSyncStream, 2500);
        }
      };
    } catch {
      window.__tlSseConnected = false;
    }
  }

  // Lightweight GPU/layout performance hints for large clinical grids & tables
  function injectPerformanceStyles() {
    if (document.getElementById("tlTurboPerfStyles")) return;
    var style = document.createElement("style");
    style.id = "tlTurboPerfStyles";
    style.textContent =
      "#inventoryGrid > div, #devicesGrid > div, #fridgesGrid > div, #policiesGrid > div, #suppliersGrid > div {" +
      "  content-visibility: auto;" +
      "  contain-intrinsic-size: 0 260px;" +
      "}" +
      "button, a, input, select { touch-action: manipulation; }";
    document.head.appendChild(style);
  }

  window.__tlOpenAdminDriveCenter = function () {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "TECHNOLAB_OPEN_ADMIN_DRIVE" }, window.location.origin);
      }
    } catch {}
  };

  window.addEventListener("online", function () {
    flushOfflineQueue();
    connectRealtimeSyncStream();
    notifyParentQueue(readQueue().length);
  });
  window.addEventListener("offline", function () {
    notifyParentQueue(readQueue().length);
  });
  window.addEventListener("beforeunload", function () {
    if (syncEventSource) {
      try { syncEventSource.close(); } catch {}
    }
  });

  injectPerformanceStyles();
  connectRealtimeSyncStream();

  // Inline RTL Result Drawer (replaces blocking window.alert() popups)
  function ensureResultDrawer() {
    var existing = document.getElementById("tlInlineResultDrawer");
    if (existing) return existing;

    var drawer = document.createElement("div");
    drawer.id = "tlInlineResultDrawer";
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-modal", "true");
    drawer.style.cssText =
      "position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:flex-start;background:rgba(15,23,42,0.52);backdrop-filter:blur(3px);direction:rtl;";

    drawer.innerHTML =
      '<div style="width:min(540px,100%);height:100%;background:#ffffff;color:#0f172a;display:flex;flex-direction:column;border-left:1px solid #e2e8f0;box-shadow:-12px 0 36px rgba(15,23,42,0.18);">' +
      '  <div style="display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid #e2e8f0;background:#f8fafc;">' +
      '    <div>' +
      '      <p style="font-size:11px;font-weight:700;color:#0284c7;margin:0;">TechnoLabs AI & Quality Report</p>' +
      '      <h3 id="tlDrawerTitle" style="font-size:16px;font-weight:900;margin:2px 0 0 0;color:#0f172a;">نتيجة التحليل والتقرير الفوري</h3>' +
      "    </div>" +
      '    <button id="tlDrawerClose" type="button" aria-label="إغلاق اللوحة" style="width:36px;height:36px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-weight:800;cursor:pointer;">✕</button>' +
      "  </div>" +
      '  <div id="tlDrawerBody" style="flex:1;overflow:auto;padding:20px;font-size:13.5px;line-height:1.8;white-space:pre-wrap;color:#1e293b;"></div>' +
      '  <div style="display:flex;gap:8px;padding:14px 20px;border-top:1px solid #e2e8f0;background:#f8fafc;">' +
      '    <button id="tlDrawerCopy" type="button" style="flex:1;padding:10px 14px;border-radius:8px;background:#0284c7;color:#fff;font-weight:800;font-size:12.5px;border:none;cursor:pointer;">نسخ التقرير</button>' +
      '    <button id="tlDrawerPrint" type="button" style="padding:10px 14px;border-radius:8px;background:#ffffff;color:#0f172a;font-weight:800;font-size:12.5px;border:1px solid #cbd5e1;cursor:pointer;">طباعة</button>' +
      '    <button id="tlDrawerDone" type="button" style="padding:10px 14px;border-radius:8px;background:#0f172a;color:#fff;font-weight:800;font-size:12.5px;border:none;cursor:pointer;">إغلاق</button>' +
      "  </div>" +
      "</div>";

    document.body.appendChild(drawer);

    function closeDrawer() {
      drawer.style.display = "none";
    }
    drawer.addEventListener("click", function (ev) {
      if (ev.target === drawer) closeDrawer();
    });
    document.getElementById("tlDrawerClose").onclick = closeDrawer;
    document.getElementById("tlDrawerDone").onclick = closeDrawer;
    document.getElementById("tlDrawerCopy").onclick = function () {
      var text = document.getElementById("tlDrawerBody").textContent || "";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
        var btn = document.getElementById("tlDrawerCopy");
        btn.textContent = "تم النسخ ✓";
        setTimeout(function () {
          btn.textContent = "نسخ التقرير";
        }, 1600);
      }
    };
    document.getElementById("tlDrawerPrint").onclick = function () {
      window.print();
    };
    return drawer;
  }

  window.alert = function (message) {
    try {
      var drawer = ensureResultDrawer();
      var text = String(message == null ? "" : message);
      var titleEl = document.getElementById("tlDrawerTitle");
      if (text.indexOf("KPI") !== -1 || text.indexOf("CAPA") !== -1) {
        titleEl.textContent = "توصية وتقرير الجودة ومؤشرات الأداء (Gemini AI)";
      } else if (text.indexOf("Lot") !== -1 || text.indexOf("TEa") !== -1) {
        titleEl.textContent = "نتيجة التحقق من التشغيلات (Lot-to-Lot)";
      } else {
        titleEl.textContent = "إشعار نظام TechnoLabs";
      }
      document.getElementById("tlDrawerBody").textContent = text;
      drawer.style.display = "flex";
    } catch {
      // Fallback ignored
    }
  };

  // Additive Expiry & <= 1 Cartridge Quick Filter Bar for Inventory
  function isItemExpired(expiryStr) {
    if (!expiryStr) return false;
    var d = new Date(expiryStr);
    if (isNaN(d.getTime())) return false;
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    return d.getTime() < today.getTime();
  }

  function isItemExpiringSoon(expiryStr) {
    if (!expiryStr) return false;
    var d = new Date(expiryStr);
    if (isNaN(d.getTime())) return false;
    var now = new Date();
    now.setHours(0, 0, 0, 0);
    var diffDays = Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    return diffDays >= 0 && diffDays <= 30;
  }

  function itemLabTotal(item) {
    if (typeof window.getLabTotal === "function") return window.getLabTotal(item);
    return Number(item.lab_boxes || 0) * Number(item.pack_size || 1) + Number(item.lab_carts || 0);
  }

  function getInventoryArray() {
    try {
      if (window.state && Array.isArray(window.state.inventory)) {
        return window.state.inventory;
      }
      var raw = localStorage.getItem("technolab_v8_ai_master");
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed && parsed.inventory) ? parsed.inventory : [];
    } catch {
      return [];
    }
  }

  var lastQuickBarSignature = "";

  function applyQuickFilter(mode) {
    activeQuickFilter = mode;
    if (typeof window.setInvStatusFilter === "function") {
      if (mode === "low") {
        window.setInvStatusFilter("low");
      } else if (mode === "expiring") {
        window.setInvStatusFilter("expiring");
      } else {
        window.setInvStatusFilter("all");
      }
    } else if (typeof window.renderInventory === "function") {
      window.renderInventory();
    }
    if (mode === "expired") {
      var grid = document.getElementById("inventoryGrid");
      var inv = getInventoryArray();
      if (grid) {
        var expiredItems = inv.filter(function (it) {
          return isItemExpired(it.expiry);
        });
        if (!expiredItems.length) {
          grid.innerHTML =
            '<div class="md:col-span-2 bg-white rounded-2xl p-8 text-center text-slate-500 border border-slate-200 font-bold text-xs">لا توجد محاليل منتهية الصلاحية حالياً ✓</div>';
        } else {
          var cards = grid.children;
          for (var i = 0; i < cards.length; i++) {
            var cardText = cards[i].textContent || "";
            var matches = expiredItems.some(function (ei) {
              return ei.name && cardText.indexOf(ei.name) !== -1 && ei.expiry && cardText.indexOf(ei.expiry) !== -1;
            });
            cards[i].style.display = matches ? "" : "none";
          }
        }
      }
    }
    updateQuickFilterBar();
  }

  function updateQuickFilterBar() {
    var invSection = document.getElementById("tabContent-inventory");
    var grid = document.getElementById("inventoryGrid");
    if (!invSection || !grid) return;

    var bar = document.getElementById("tlQuickInventoryBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "tlQuickInventoryBar";
      bar.style.cssText =
        "display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-radius:12px;background:#ffffff;border:1px solid #e2e8f0;";
      invSection.insertBefore(bar, grid);
      lastQuickBarSignature = "";
    }

    var inv = getInventoryArray();
    var lowCount = 0;
    var expSoonCount = 0;
    var expiredCount = 0;
    for (var idx = 0; idx < inv.length; idx++) {
      var item = inv[idx];
      if (itemLabTotal(item) <= 1) lowCount++;
      if (isItemExpiringSoon(item.expiry)) expSoonCount++;
      if (isItemExpired(item.expiry)) expiredCount++;
    }

    var sig = activeQuickFilter + "|" + inv.length + "|" + lowCount + "|" + expSoonCount + "|" + expiredCount;
    if (sig === lastQuickBarSignature && bar.childElementCount > 0) return;
    lastQuickBarSignature = sig;

    var btns = [
      { id: "all", label: "الكل (" + inv.length + ")", tone: "#0f172a" },
      { id: "low", label: "حرج ≤ 1 كارتلج (" + lowCount + ")", tone: "#dc2626" },
      { id: "expiring", label: "قريب الانتهاء ≤ 30 يوم (" + expSoonCount + ")", tone: "#d97706" },
      { id: "expired", label: "منتهي الصلاحية (" + expiredCount + ")", tone: "#991b1b" },
    ];

    bar.innerHTML =
      '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
      '  <span style="font-size:12px;font-weight:800;color:#334155;">فلتر الصلاحية ونفاذ الكارتلج:</span>' +
      btns
        .map(function (b) {
          var isActive = activeQuickFilter === b.id;
          return (
            '<button type="button" data-tl-qfilter="' +
            b.id +
            '" style="padding:6px 12px;border-radius:8px;font-size:12px;font-weight:800;white-space:nowrap;cursor:pointer;border:1px solid ' +
            (isActive ? b.tone : "#cbd5e1") +
            ";background:" +
            (isActive ? b.tone : "#f8fafc") +
            ";color:" +
            (isActive ? "#ffffff" : "#334155") +
            ';">' +
            b.label +
            "</button>"
          );
        })
        .join("") +
      "</div>" +
      '<span style="font-size:11px;font-weight:700;color:#64748b;">تنبيه النفاذ التلقائي مفعل عند ≤ 1 كارتلج</span>';

    var buttons = bar.querySelectorAll("[data-tl-qfilter]");
    for (var j = 0; j < buttons.length; j++) {
      buttons[j].addEventListener("click", function () {
        applyQuickFilter(this.getAttribute("data-tl-qfilter"));
      });
    }
  }

  function initBridge() {
    notifyParentQueue(readQueue().length);
    flushOfflineQueue();

    if (typeof window.renderInventory === "function" && !window.__tlWrappedRenderInventory) {
      var origRenderInventory = window.renderInventory;
      window.renderInventory = function () {
        var res = origRenderInventory.apply(this, arguments);
        updateQuickFilterBar();
        return res;
      };
      window.__tlWrappedRenderInventory = true;
      updateQuickFilterBar();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initBridge);
  } else {
    initBridge();
  }
})();
