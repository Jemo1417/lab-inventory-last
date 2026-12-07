(function (globalScope) {
  var VOLATILE_SYNC_KEYS = {
    activeUser: true,
    _cloudUpdatedAt: true,
    _cloudHash: true,
    _explicitPasswordResetEmpId: true,
    _explicitClearArchive: true,
  };

  function fnv1aHash(text) {
    var str = String(text == null ? "" : text);
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  function snapshotStateKeyHashes(state) {
    var result = {};
    if (!state || typeof state !== "object") return result;
    var keys = Object.keys(state);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (VOLATILE_SYNC_KEYS[key]) continue;
      try {
        result[key] = fnv1aHash(JSON.stringify(state[key]));
      } catch {
        result[key] = String(Date.now());
      }
    }
    return result;
  }

  function computeStateDelta(prevKeyHashes, nextState, options) {
    var opts = options || {};
    var nextKeyHashes = snapshotStateKeyHashes(nextState);
    var maxDeltaKeys = typeof opts.maxDeltaKeys === "number" ? opts.maxDeltaKeys : 6;

    if (
      opts.forceFull ||
      !prevKeyHashes ||
      Object.keys(prevKeyHashes).length === 0 ||
      Boolean(nextState && nextState._explicitPasswordResetEmpId) ||
      Boolean(nextState && nextState._explicitClearArchive === true)
    ) {
      return {
        mode: "full",
        changedKeys: Object.keys(nextKeyHashes),
        patch: {},
        nextKeyHashes: nextKeyHashes,
      };
    }

    var allKeysMap = {};
    var prevKeys = Object.keys(prevKeyHashes);
    var nextKeys = Object.keys(nextKeyHashes);
    for (var i = 0; i < prevKeys.length; i++) allKeysMap[prevKeys[i]] = true;
    for (var j = 0; j < nextKeys.length; j++) allKeysMap[nextKeys[j]] = true;

    var changedKeys = [];
    var hasRemovedKey = false;
    var allKeys = Object.keys(allKeysMap);
    for (var k = 0; k < allKeys.length; k++) {
      var key = allKeys[k];
      if (VOLATILE_SYNC_KEYS[key]) continue;
      if (prevKeyHashes[key] !== nextKeyHashes[key]) {
        if (nextKeyHashes[key] === undefined) hasRemovedKey = true;
        changedKeys.push(key);
      }
    }

    if (changedKeys.length === 0) {
      return { mode: "noop", changedKeys: [], patch: {}, nextKeyHashes: nextKeyHashes };
    }

    var totalKeys = Math.max(1, nextKeys.length);
    if (hasRemovedKey || changedKeys.length > maxDeltaKeys || changedKeys.length / totalKeys >= 0.6) {
      return { mode: "full", changedKeys: changedKeys, patch: {}, nextKeyHashes: nextKeyHashes };
    }

    var patch = {};
    for (var m = 0; m < changedKeys.length; m++) {
      var ck = changedKeys[m];
      patch[ck] = nextState[ck];
    }
    return { mode: "delta", changedKeys: changedKeys, patch: patch, nextKeyHashes: nextKeyHashes };
  }

  function shouldTriggerSsePull(input) {
    var cfg = input || {};
    var incoming = String(cfg.incomingHash || "").trim();
    if (!incoming) return false;
    if (cfg.pushInFlight) return false;
    if (incoming === String(cfg.lastSelfPushedHash || "").trim()) return false;
    if (incoming === String(cfg.lastCloudVersionHash || "").trim()) return false;
    if (incoming === String(cfg.lastSsePulledHash || "").trim()) return false;
    return true;
  }

  function buildConditionalPullHeaders(lastVersionHash) {
    var clean = String(lastVersionHash || "").trim().replace(/^"+|"+$/g, "");
    if (!clean) return {};
    return { "If-None-Match": '"' + clean + '"' };
  }

  var KEY_TO_TABS_MAP = {
    inventory: ["inventory", "smartAudit", "adminReports"],
    dispenseHistory: ["inventory", "adminReports"],
    onBoardVials: ["inventory", "devices"],
    barcodeCatalog: ["inventory"],
    devices: ["devices", "smartAudit", "adminReports"],
    controls: ["devices", "smartAudit"],
    qcLogs: ["devices", "smartAudit", "qualityKpi"],
    criticalResults: ["critical", "smartAudit", "adminReports"],
    bloodBankUnits: ["bloodBank", "adminReports"],
    refRanges: ["refRanges"],
    fridges: ["fridges", "smartAudit", "adminReports"],
    fridgeHistory: ["fridges", "adminReports"],
    suppliers: ["suppliers", "inventory"],
    schedules: ["schedules"],
    staff: ["schedules", "adminReports"],
    policies: ["policies", "smartAudit"],
    kpis: ["qualityKpi", "adminReports", "smartAudit"],
    lotArchive: ["lotVerification", "adminReports"],
    signatures: ["lotVerification"],
    auditLogs: ["adminReports", "whatsappAlerts"],
    safetyChecks: ["smartAudit", "adminReports"],
    ptCycles: ["qualityKpi", "adminReports"],
    competencies: ["schedules", "adminReports"],
    kitAnalytics: ["inventory", "qualityKpi"],
    deletedArchive: ["adminReports"],
  };

  function mapChangedKeysToRenderTabs(changedKeys) {
    var seen = {};
    var out = [];
    if (!Array.isArray(changedKeys)) return out;
    for (var i = 0; i < changedKeys.length; i++) {
      var list = KEY_TO_TABS_MAP[changedKeys[i]];
      if (!list) continue;
      for (var j = 0; j < list.length; j++) {
        if (!seen[list[j]]) {
          seen[list[j]] = true;
          out.push(list[j]);
        }
      }
    }
    return out;
  }

  function applyRemoteDeltaPatch(currentState, patch) {
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      return { nextState: currentState, appliedKeys: [] };
    }
    var nextState = Object.assign({}, currentState);
    var appliedKeys = [];
    var keys = Object.keys(patch);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (VOLATILE_SYNC_KEYS[key] || key === "__proto__" || key === "constructor" || key === "prototype") {
        continue;
      }
      var incomingVal = patch[key];
      if (key === "staffPasswords" || key === "barcodeCatalog") {
        var prevObj =
          nextState[key] && typeof nextState[key] === "object" && !Array.isArray(nextState[key])
            ? nextState[key]
            : {};
        var incObj =
          incomingVal && typeof incomingVal === "object" && !Array.isArray(incomingVal)
            ? incomingVal
            : {};
        nextState[key] = Object.assign({}, prevObj, incObj);
        appliedKeys.push(key);
      } else {
        nextState[key] = incomingVal;
        appliedKeys.push(key);
      }
    }
    return { nextState: nextState, appliedKeys: appliedKeys };
  }

  globalScope.TechnoLabSyncTurbo = {
    fnv1aHash: fnv1aHash,
    snapshotStateKeyHashes: snapshotStateKeyHashes,
    computeStateDelta: computeStateDelta,
    shouldTriggerSsePull: shouldTriggerSsePull,
    buildConditionalPullHeaders: buildConditionalPullHeaders,
    applyRemoteDeltaPatch: applyRemoteDeltaPatch,
    mapChangedKeysToRenderTabs: mapChangedKeysToRenderTabs,
  };
})(typeof window !== "undefined" ? window : globalThis);

