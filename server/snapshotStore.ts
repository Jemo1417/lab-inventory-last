import fs from "node:fs";
import path from "node:path";
import type { Response } from "express";
import {
  computeSnapshotChecksum,
  DEFAULT_ADMIN_EMP_ID,
  extractStateCounts,
  type SnapshotSummary,
} from "./adminTurboCore.ts";
import { mergePartialSnapshotSections } from "./accessGovernance.ts";
import { readStoredDatabase, saveMasterState } from "./stateStore.ts";

const SNAPSHOT_DIR = path.resolve(process.cwd(), ".data", "snapshots");
const MAX_SNAPSHOTS = 25;

interface StoredSnapshotFile extends SnapshotSummary {
  master_state: Record<string, unknown>;
}

export interface ActiveSessionInfo {
  sessionId: string;
  emp_id: string;
  name: string;
  role: string;
  section: string;
  activeScreen: string;
  connectedAt: string;
  lastSeenAt: string;
  deviceLabel: string;
  isPrimaryAdmin: boolean;
}

// Live SSE real-time sync hub
interface SseClient {
  id: number;
  res: Response;
  connectedAt: number;
  emp_id?: string;
  name?: string;
  role?: string;
  section?: string;
  activeScreen?: string;
  lastSeenAt: number;
  deviceLabel: string;
}

let nextClientId = 1;
const sseClients = new Map<number, SseClient>();
const activeHeartbeats = new Map<string, ActiveSessionInfo>();
let totalSyncPushes = 0;
let lastPushLatencyMs = 0;
let lastBroadcastAt = "";

function simplifyDeviceLabel(ua: string): string {
  const s = String(ua || "").toLowerCase();
  if (s.includes("iphone") || s.includes("ipad")) return "iOS / Safari";
  if (s.includes("android")) return "Android Mobile";
  if (s.includes("edg")) return "Desktop Edge";
  if (s.includes("chrome")) return "Desktop Chrome";
  if (s.includes("firefox")) return "Desktop Firefox";
  if (s.includes("safari")) return "Desktop Safari";
  return "Web Client";
}

export function registerSyncStreamClient(
  res: Response,
  meta?: { emp_id?: string; name?: string; role?: string; section?: string; activeScreen?: string; userAgent?: string }
): number {
  const id = nextClientId++;
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") {
    res.flushHeaders();
  }

  const now = Date.now();
  const db = readStoredDatabase();
  const hello = JSON.stringify({
    type: "connected",
    clientId: id,
    versionHash: db.versionHash || "",
    updatedAt: db.updatedAt || "",
    connectedClients: sseClients.size + 1,
  });
  res.write(`event: sync\ndata: ${hello}\n\n`);

  sseClients.set(id, {
    id,
    res,
    connectedAt: now,
    lastSeenAt: now,
    emp_id: meta?.emp_id ? String(meta.emp_id).trim() : undefined,
    name: meta?.name ? String(meta.name).trim() : undefined,
    role: meta?.role ? String(meta.role).trim() : undefined,
    section: meta?.section ? String(meta.section).trim() : undefined,
    activeScreen: meta?.activeScreen ? String(meta.activeScreen).trim() : "technolabs",
    deviceLabel: simplifyDeviceLabel(meta?.userAgent || ""),
  });
  return id;
}

export function unregisterSyncStreamClient(id: number): void {
  sseClients.delete(id);
}

export function recordSessionHeartbeat(input: {
  sessionId?: string;
  emp_id: string;
  name?: string;
  role?: string;
  section?: string;
  activeScreen?: string;
  userAgent?: string;
}): ActiveSessionInfo {
  const empId = String(input.emp_id || "").trim();
  const key = input.sessionId ? String(input.sessionId).trim() : `emp_${empId || "guest"}`;
  const nowIso = new Date().toISOString();
  const existing = activeHeartbeats.get(key);
  const info: ActiveSessionInfo = {
    sessionId: key,
    emp_id: empId || "guest",
    name: String(input.name || existing?.name || (empId === DEFAULT_ADMIN_EMP_ID ? "Jamal Asiri" : "مستخدم متصل")).trim(),
    role: String(input.role || existing?.role || (empId === DEFAULT_ADMIN_EMP_ID ? "admin" : "staff")).trim(),
    section: String(input.section || existing?.section || "CORE LAB").trim(),
    activeScreen: String(input.activeScreen || existing?.activeScreen || "inventory").trim(),
    connectedAt: existing?.connectedAt || nowIso,
    lastSeenAt: nowIso,
    deviceLabel: simplifyDeviceLabel(input.userAgent || existing?.deviceLabel || ""),
    isPrimaryAdmin: empId === DEFAULT_ADMIN_EMP_ID,
  };
  activeHeartbeats.set(key, info);
  return info;
}

export function listActiveSessions(): ActiveSessionInfo[] {
  const cutoff = Date.now() - 5 * 60 * 1000; // active within 5 minutes
  const byKey = new Map<string, ActiveSessionInfo>();

  for (const [key, hb] of activeHeartbeats.entries()) {
    const seenMs = new Date(hb.lastSeenAt).getTime();
    if (Number.isFinite(seenMs) && seenMs >= cutoff) {
      byKey.set(hb.emp_id !== "guest" ? `emp:${hb.emp_id}` : key, hb);
    } else {
      activeHeartbeats.delete(key);
    }
  }

  for (const client of sseClients.values()) {
    const empId = client.emp_id || "";
    const dedupeKey = empId ? `emp:${empId}` : `sse:${client.id}`;
    if (!byKey.has(dedupeKey)) {
      byKey.set(dedupeKey, {
        sessionId: `sse_${client.id}`,
        emp_id: empId || "guest",
        name: client.name || (empId === DEFAULT_ADMIN_EMP_ID ? "Jamal Asiri" : "متصفح متصل (SSE)"),
        role: client.role || (empId === DEFAULT_ADMIN_EMP_ID ? "admin" : "guest"),
        section: client.section || "—",
        activeScreen: client.activeScreen || "technolabs",
        connectedAt: new Date(client.connectedAt).toISOString(),
        lastSeenAt: new Date(client.lastSeenAt).toISOString(),
        deviceLabel: client.deviceLabel,
        isPrimaryAdmin: empId === DEFAULT_ADMIN_EMP_ID,
      });
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.isPrimaryAdmin !== b.isPrimaryAdmin) return a.isPrimaryAdmin ? -1 : 1;
    return b.lastSeenAt.localeCompare(a.lastSeenAt);
  });
}

export function broadcastGovernanceEvent(
  type: "policy_updated" | "broadcast_updated" | "session_revoked",
  data: Record<string, unknown>
): number {
  const payload = JSON.stringify({
    type,
    ...data,
    timestamp: new Date().toISOString(),
    connectedClients: sseClients.size,
  });

  let delivered = 0;
  for (const [id, client] of sseClients.entries()) {
    try {
      client.res.write(`event: sync\ndata: ${payload}\n\n`);
      delivered += 1;
    } catch {
      sseClients.delete(id);
    }
  }
  return delivered;
}

export function revokeUserSessions(targetEmpId: string, reason = "تم إنهاء الجلسة بواسطة الأدمن"): number {
  const cleanTarget = String(targetEmpId || "").trim();
  if (cleanTarget === DEFAULT_ADMIN_EMP_ID) return 0;

  if (cleanTarget === "ALL_NON_ADMIN") {
    for (const [key, hb] of activeHeartbeats.entries()) {
      if (!hb.isPrimaryAdmin) activeHeartbeats.delete(key);
    }
  } else {
    for (const [key, hb] of activeHeartbeats.entries()) {
      if (hb.emp_id === cleanTarget) activeHeartbeats.delete(key);
    }
  }

  return broadcastGovernanceEvent("session_revoked", {
    targetEmpId: cleanTarget,
    reason,
  });
}

const MAX_INLINE_SSE_PATCH_BYTES = 48 * 1024;

export function broadcastSyncUpdate(eventData: {
  versionHash: string;
  updatedAt: string;
  reason?: string;
  pushLatencyMs?: number;
  patch?: Record<string, unknown>;
}): number {
  totalSyncPushes += 1;
  if (typeof eventData.pushLatencyMs === "number") {
    lastPushLatencyMs = Math.max(1, Math.round(eventData.pushLatencyMs));
  }
  lastBroadcastAt = eventData.updatedAt || new Date().toISOString();

  let inlinePatch: Record<string, unknown> | undefined;
  let patchedKeys: string[] | undefined;
  if (eventData.patch && typeof eventData.patch === "object" && !Array.isArray(eventData.patch)) {
    const keys = Object.keys(eventData.patch);
    if (keys.length > 0) {
      patchedKeys = keys;
      try {
        const serializedPatch = JSON.stringify(eventData.patch);
        if (Buffer.byteLength(serializedPatch, "utf8") <= MAX_INLINE_SSE_PATCH_BYTES) {
          inlinePatch = eventData.patch;
        }
      } catch {
        // Omit inline patch if non-serializable
      }
    }
  }

  const payload = JSON.stringify({
    type: "state_changed",
    versionHash: eventData.versionHash,
    updatedAt: lastBroadcastAt,
    reason: eventData.reason || "sync",
    connectedClients: sseClients.size,
    ...(patchedKeys ? { patchedKeys } : {}),
    ...(inlinePatch ? { patch: inlinePatch } : {}),
  });

  let delivered = 0;
  for (const [id, client] of sseClients.entries()) {
    try {
      client.res.write(`event: sync\ndata: ${payload}\n\n`);
      delivered += 1;
    } catch {
      sseClients.delete(id);
    }
  }
  return delivered;
}

// Keep-alive ping so proxies/browsers keep SSE connections open
setInterval(() => {
  if (sseClients.size === 0) return;
  for (const [id, client] of sseClients.entries()) {
    try {
      client.res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      sseClients.delete(id);
    }
  }
}, 20_000).unref();

export function getSyncMetrics() {
  const db = readStoredDatabase();
  const payloadBytes = db.master_state ? Buffer.byteLength(JSON.stringify(db.master_state), "utf8") : 0;
  return {
    connectedClients: sseClients.size,
    activeSessionsCount: listActiveSessions().length,
    totalSyncPushes,
    lastPushLatencyMs,
    lastBroadcastAt: lastBroadcastAt || db.updatedAt || "",
    versionHash: db.versionHash || "",
    updatedAt: db.updatedAt || "",
    payloadBytes,
    payloadKb: Math.round((payloadBytes / 1024) * 10) / 10,
    counts: extractStateCounts(db.master_state),
  };
}

function ensureSnapshotDir() {
  if (!fs.existsSync(SNAPSHOT_DIR)) {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
  }
}

export function listSnapshots(): SnapshotSummary[] {
  ensureSnapshotDir();
  const files = fs.readdirSync(SNAPSHOT_DIR).filter((f) => f.endsWith(".json"));
  const summaries: SnapshotSummary[] = [];
  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(SNAPSHOT_DIR, file), "utf8");
      const parsed = JSON.parse(raw) as StoredSnapshotFile;
      if (parsed && parsed.id) {
        summaries.push({
          id: parsed.id,
          label: parsed.label,
          createdAt: parsed.createdAt,
          createdBy: parsed.createdBy,
          versionHash: parsed.versionHash,
          sha256: parsed.sha256,
          sizeBytes: parsed.sizeBytes,
          counts: parsed.counts,
        });
      }
    } catch {
      // Skip corrupted snapshot file
    }
  }
  return summaries.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
}

export function createSnapshot(label?: string, createdBy = "Jamal Asiri (32726)"): SnapshotSummary {
  ensureSnapshotDir();
  const db = readStoredDatabase();
  if (!db.master_state) {
    throw new Error("لا توجد بيانات مخبرية محفوظة بعد لإنشاء نقطة استعادة.");
  }
  const now = new Date();
  const id = `snap_${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`;
  const serializedState = JSON.stringify(db.master_state);
  const summary: SnapshotSummary = {
    id,
    label: (label || "").trim() || `لقطة نظام ${now.toLocaleString("en-GB")}`,
    createdAt: now.toISOString(),
    createdBy: createdBy.trim() || "Jamal Asiri (32726)",
    versionHash: db.versionHash || "",
    sha256: computeSnapshotChecksum(db.master_state),
    sizeBytes: Buffer.byteLength(serializedState, "utf8"),
    counts: extractStateCounts(db.master_state),
  };

  const fullDoc: StoredSnapshotFile = {
    ...summary,
    master_state: db.master_state,
  };

  fs.writeFileSync(path.join(SNAPSHOT_DIR, `${id}.json`), JSON.stringify(fullDoc), "utf8");

  // Enforce retention limit
  const all = listSnapshots();
  if (all.length > MAX_SNAPSHOTS) {
    for (const old of all.slice(MAX_SNAPSHOTS)) {
      try {
        fs.unlinkSync(path.join(SNAPSHOT_DIR, `${old.id}.json`));
      } catch {}
    }
  }

  return summary;
}

export function getSnapshotPayload(id: string): StoredSnapshotFile | null {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return null;
  const fullPath = path.join(SNAPSHOT_DIR, `${safeId}.json`);
  if (!fs.existsSync(fullPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(fullPath, "utf8")) as StoredSnapshotFile;
  } catch {
    return null;
  }
}

export function restoreSnapshot(id: string): {
  restored: SnapshotSummary;
  versionHash: string;
  updatedAt: string;
} {
  const snap = getSnapshotPayload(id);
  if (!snap || !snap.master_state) {
    throw new Error("نقطة الاستعادة غير موجودة أو تالفة.");
  }
  const saved = saveMasterState(snap.master_state);
  broadcastSyncUpdate({
    versionHash: saved.versionHash || "",
    updatedAt: saved.updatedAt,
    reason: "snapshot_restore",
  });
  return {
    restored: {
      id: snap.id,
      label: snap.label,
      createdAt: snap.createdAt,
      createdBy: snap.createdBy,
      versionHash: snap.versionHash,
      sha256: snap.sha256,
      sizeBytes: snap.sizeBytes,
      counts: snap.counts,
    },
    versionHash: saved.versionHash || "",
    updatedAt: saved.updatedAt,
  };
}

export function restoreSnapshotPartial(
  id: string,
  sectionKeys: string[]
): {
  restored: SnapshotSummary;
  restoredSections: string[];
  versionHash: string;
  updatedAt: string;
} {
  const snap = getSnapshotPayload(id);
  if (!snap || !snap.master_state) {
    throw new Error("نقطة الاستعادة غير موجودة أو تالفة.");
  }
  const db = readStoredDatabase();
  const current = (db.master_state || {}) as Record<string, unknown>;
  const { nextState, restoredSections } = mergePartialSnapshotSections(current, snap.master_state, sectionKeys);
  if (restoredSections.length === 0) {
    throw new Error("يرجى اختيار قسم واحد على الأقل للاستعادة الجزئية.");
  }

  const existingLogs = Array.isArray(nextState.auditLogs) ? nextState.auditLogs : [];
  const saved = saveMasterState({
    ...nextState,
    auditLogs: [
      {
        user: "Jamal Asiri (32726) [ADMIN]",
        action: `استعادة جزئية من نقطة "${snap.label}" للأقسام: ${restoredSections.join(" · ")}`,
        time: new Date().toLocaleString("en-GB"),
      },
      ...existingLogs.slice(0, 299),
    ],
  });
  broadcastSyncUpdate({
    versionHash: saved.versionHash || "",
    updatedAt: saved.updatedAt,
    reason: "snapshot_partial_restore",
  });
  return {
    restored: {
      id: snap.id,
      label: snap.label,
      createdAt: snap.createdAt,
      createdBy: snap.createdBy,
      versionHash: snap.versionHash,
      sha256: snap.sha256,
      sizeBytes: snap.sizeBytes,
      counts: snap.counts,
    },
    restoredSections,
    versionHash: saved.versionHash || "",
    updatedAt: saved.updatedAt,
  };
}

export function deleteSnapshot(id: string): boolean {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return false;
  const fullPath = path.join(SNAPSHOT_DIR, `${safeId}.json`);
  if (!fs.existsSync(fullPath)) return false;
  fs.unlinkSync(fullPath);
  return true;
}
