export const VOLATILE_SYNC_KEYS = new Set([
  "activeUser",
  "_cloudUpdatedAt",
  "_cloudHash",
  "_explicitPasswordResetEmpId",
  "_explicitClearArchive",
]);

export function fnv1aHash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function snapshotStateKeyHashes(
  state: Record<string, unknown> | null | undefined
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!state || typeof state !== "object") return result;
  for (const key of Object.keys(state)) {
    if (VOLATILE_SYNC_KEYS.has(key)) continue;
    try {
      result[key] = fnv1aHash(JSON.stringify(state[key]));
    } catch {
      result[key] = String(Date.now());
    }
  }
  return result;
}

export interface StateDeltaPlan {
  mode: "noop" | "delta" | "full";
  changedKeys: string[];
  patch: Record<string, unknown>;
  nextKeyHashes: Record<string, string>;
}

export function computeStateDelta(
  prevKeyHashes: Record<string, string> | null | undefined,
  nextState: Record<string, unknown>,
  options?: { forceFull?: boolean; maxDeltaKeys?: number }
): StateDeltaPlan {
  const nextKeyHashes = snapshotStateKeyHashes(nextState);
  const maxDeltaKeys = options?.maxDeltaKeys ?? 6;

  if (
    options?.forceFull ||
    !prevKeyHashes ||
    Object.keys(prevKeyHashes).length === 0 ||
    Boolean(nextState._explicitPasswordResetEmpId) ||
    nextState._explicitClearArchive === true
  ) {
    return {
      mode: "full",
      changedKeys: Object.keys(nextKeyHashes),
      patch: {},
      nextKeyHashes,
    };
  }

  const changedKeys: string[] = [];
  const allKeys = new Set([...Object.keys(prevKeyHashes), ...Object.keys(nextKeyHashes)]);
  let hasRemovedKey = false;

  for (const key of allKeys) {
    if (VOLATILE_SYNC_KEYS.has(key)) continue;
    const prevHash = prevKeyHashes[key];
    const nextHash = nextKeyHashes[key];
    if (prevHash !== nextHash) {
      if (nextHash === undefined) {
        hasRemovedKey = true;
      }
      changedKeys.push(key);
    }
  }

  if (changedKeys.length === 0) {
    return { mode: "noop", changedKeys: [], patch: {}, nextKeyHashes };
  }

  const totalKeys = Math.max(1, Object.keys(nextKeyHashes).length);
  if (hasRemovedKey || changedKeys.length > maxDeltaKeys || changedKeys.length / totalKeys >= 0.6) {
    return { mode: "full", changedKeys, patch: {}, nextKeyHashes };
  }

  const patch: Record<string, unknown> = {};
  for (const key of changedKeys) {
    patch[key] = nextState[key];
  }
  return { mode: "delta", changedKeys, patch, nextKeyHashes };
}

export function shouldTriggerSsePull(input: {
  incomingHash?: string | null;
  lastSelfPushedHash?: string | null;
  lastCloudVersionHash?: string | null;
  lastSsePulledHash?: string | null;
  pushInFlight?: boolean;
}): boolean {
  const incoming = String(input.incomingHash || "").trim();
  if (!incoming) return false;
  if (input.pushInFlight) return false;
  if (incoming === String(input.lastSelfPushedHash || "").trim()) return false;
  if (incoming === String(input.lastCloudVersionHash || "").trim()) return false;
  if (incoming === String(input.lastSsePulledHash || "").trim()) return false;
  return true;
}

export function buildConditionalPullHeaders(lastVersionHash?: string | null): Record<string, string> {
  const clean = String(lastVersionHash || "").trim().replace(/^"+|"+$/g, "");
  if (!clean) return {};
  return { "If-None-Match": `"${clean}"` };
}

const KEY_TO_TABS_MAP: Record<string, string[]> = {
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

export function mapChangedKeysToRenderTabs(changedKeys: string[]): string[] {
  const tabs = new Set<string>();
  for (const key of changedKeys || []) {
    const mapped = KEY_TO_TABS_MAP[key];
    if (mapped) {
      for (const tab of mapped) tabs.add(tab);
    }
  }
  return Array.from(tabs);
}

export function applyRemoteDeltaPatch<T extends Record<string, unknown>>(
  currentState: T,
  patch: Record<string, unknown> | null | undefined
): { nextState: T; appliedKeys: string[] } {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    return { nextState: currentState, appliedKeys: [] };
  }

  const nextState: Record<string, unknown> = { ...currentState };
  const appliedKeys: string[] = [];

  for (const key of Object.keys(patch)) {
    if (VOLATILE_SYNC_KEYS.has(key) || key === "__proto__" || key === "constructor" || key === "prototype") {
      continue;
    }
    const incomingVal = patch[key];
    if (key === "staffPasswords" || key === "barcodeCatalog") {
      const prevObj =
        nextState[key] && typeof nextState[key] === "object" && !Array.isArray(nextState[key])
          ? (nextState[key] as Record<string, unknown>)
          : {};
      const incObj =
        incomingVal && typeof incomingVal === "object" && !Array.isArray(incomingVal)
          ? (incomingVal as Record<string, unknown>)
          : {};
      nextState[key] = { ...prevObj, ...incObj };
      appliedKeys.push(key);
    } else {
      nextState[key] = incomingVal;
      appliedKeys.push(key);
    }
  }

  return { nextState: nextState as T, appliedKeys };
}

