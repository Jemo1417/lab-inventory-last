import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface D1ProjectedTables {
  app_state: { state_key: string; updated_at: string };
  staff: Array<Record<string, unknown>>;
  inventory: Array<Record<string, unknown>>;
  devices: Array<Record<string, unknown>>;
  lot_verifications: Array<Record<string, unknown>>;
  cap_tea_analytes: Array<Record<string, unknown>>;
  audit_logs: Array<Record<string, unknown>>;
  lab_kpis: Array<Record<string, unknown>>;
  capa_logs: Array<Record<string, unknown>>;
}

export interface StoredDatabase {
  master_state: Record<string, unknown> | null;
  tables: D1ProjectedTables;
  updatedAt: string;
  versionHash?: string;
}

export interface StoredDatabaseVersion {
  empty: boolean;
  updatedAt: string;
  versionHash: string;
}

const EMPTY_TABLES: D1ProjectedTables = {
  app_state: { state_key: "master_state", updated_at: "" },
  staff: [],
  inventory: [],
  devices: [],
  lot_verifications: [],
  cap_tea_analytes: [],
  audit_logs: [],
  lab_kpis: [],
  capa_logs: [],
};

export function computeStateHash(payload: Record<string, unknown>): string {
  // Ignore volatile UI-only activeUser field when comparing synced state
  const normalized = { ...payload };
  delete normalized.activeUser;
  const serialized = JSON.stringify(normalized);
  return crypto.createHash("sha256").update(serialized).digest("hex").slice(0, 16);
}

export function projectMasterStateToTables(payload: Record<string, unknown>): D1ProjectedTables {
  const now = new Date().toISOString();
  const asArray = (val: unknown): Array<Record<string, unknown>> =>
    Array.isArray(val) ? (val.filter((x) => x && typeof x === "object") as Array<Record<string, unknown>>) : [];

  const staff = asArray(payload.staff).map((s) => ({
    emp_id: String(s.emp_id ?? ""),
    name: String(s.name ?? ""),
    phone: String(s.phone ?? ""),
    hiring_date: String(s.hiring ?? s.hiring_date ?? ""),
    email: String(s.email ?? ""),
    section: String(s.section ?? ""),
    role: String(s.role ?? "staff"),
  }));

  const inventory = asArray(payload.inventory).map((i) => ({
    id: i.id,
    name: String(i.name ?? ""),
    barcode: String(i.barcode ?? ""),
    company: String(i.company ?? ""),
    category: String(i.category ?? ""),
    lot: String(i.lot ?? ""),
    expiry: String(i.expiry ?? ""),
    pack_size: Number(i.pack_size ?? 1),
    lab_boxes: Number(i.lab_boxes ?? 0),
    lab_carts: Number(i.lab_carts ?? 0),
    wh_boxes: Number(i.wh_boxes ?? 0),
    wh_carts: Number(i.wh_carts ?? 0),
    updated_at: now,
  }));

  const devices = asArray(payload.devices).map((d) => ({
    id: d.id,
    name: String(d.name ?? ""),
    serial: String(d.serial ?? ""),
    dept: String(d.dept ?? ""),
    saturday_maint: String(d.saturday_maint ?? d.saturdayMaint ?? ""),
    cal_control: String(d.cal_control ?? d.calControl ?? ""),
    reagents: String(d.reagents ?? ""),
    updated_at: now,
  }));

  const lot_verifications = asArray(payload.lotVerifications ?? payload.lotLogs).map((l) => ({
    test_id: String(l.test_id ?? l.testId ?? ""),
    test_name: String(l.test_name ?? l.testName ?? ""),
    category: String(l.category ?? ""),
    tea_limit: String(l.tea_limit ?? l.teaLimit ?? ""),
    current_lot: String(l.current_lot ?? l.currentLot ?? ""),
    new_lot: String(l.new_lot ?? l.newLot ?? ""),
    final_status: String(l.final_status ?? l.finalStatus ?? ""),
    created_at: String(l.created_at ?? now),
  }));

  const cap_tea_analytes = asArray(payload.capTeaCustom ?? payload.customAnalytes).map((a) => ({
    id: String(a.id ?? ""),
    cat: String(a.cat ?? ""),
    name: String(a.name ?? ""),
    unit: String(a.unit ?? ""),
    pct: a.pct ?? null,
    abs_limit: a.abs_limit ?? null,
    text_limit: String(a.text_limit ?? a.text ?? ""),
    is_custom: 1,
  }));

  const audit_logs = asArray(payload.auditLogs ?? payload.audit).slice(-200).map((a) => ({
    user_info: String(a.user ?? a.user_info ?? ""),
    action: String(a.action ?? a.text ?? ""),
    created_at: String(a.time ?? a.created_at ?? now),
  }));

  const lab_kpis = asArray(payload.labKpis ?? payload.kpis).map((k) => ({
    id: String(k.id ?? ""),
    code: String(k.code ?? ""),
    name: String(k.name ?? ""),
    phase: String(k.phase ?? ""),
    standard: String(k.standard ?? ""),
    target: Number(k.target ?? 0),
    actual: Number(k.actual ?? 0),
    unit: String(k.unit ?? "%"),
    updated_at: now,
  }));

  const capa_logs = asArray(payload.capaLogs ?? payload.capa).map((c) => ({
    event_date: String(c.event_date ?? c.date ?? ""),
    event_type: String(c.event_type ?? c.type ?? ""),
    description: String(c.description ?? c.desc ?? ""),
    corrective_action: String(c.corrective_action ?? c.action ?? ""),
    status: String(c.status ?? "مغلق ومعتمد ✓"),
  }));

  return {
    app_state: { state_key: "master_state", updated_at: now },
    staff,
    inventory,
    devices,
    lot_verifications,
    cap_tea_analytes,
    audit_logs,
    lab_kpis,
    capa_logs,
  };
}

const DATA_DIR = path.resolve(process.cwd(), ".data");
const DB_FILE = path.join(DATA_DIR, "technolab-db.json");

let cachedDb: StoredDatabase | null = null;

export function readStoredDatabase(): StoredDatabase {
  if (cachedDb) return cachedDb;
  try {
    if (!fs.existsSync(DB_FILE)) {
      cachedDb = { master_state: null, tables: EMPTY_TABLES, updatedAt: "", versionHash: "" };
      return cachedDb;
    }
    const raw = fs.readFileSync(DB_FILE, "utf8");
    const parsed = JSON.parse(raw) as StoredDatabase;
    const versionHash =
      parsed.versionHash || (parsed.master_state ? computeStateHash(parsed.master_state) : "");
    cachedDb = {
      master_state: parsed.master_state ?? null,
      tables: parsed.tables ?? EMPTY_TABLES,
      updatedAt: parsed.updatedAt ?? "",
      versionHash,
    };
    return cachedDb;
  } catch {
    return { master_state: null, tables: EMPTY_TABLES, updatedAt: "", versionHash: "" };
  }
}

export function getStoredDatabaseVersion(): StoredDatabaseVersion {
  const db = readStoredDatabase();
  return {
    empty: !db.master_state,
    updatedAt: db.updatedAt || "",
    versionHash: db.versionHash || "",
  };
}

export function mergeProtectedStateFields(
  currentMasterState: Record<string, unknown> | null,
  payload: Record<string, unknown>
): Record<string, unknown> {
  const cleanPayload: Record<string, unknown> = { ...payload };
  const resetEmpId =
    typeof cleanPayload._explicitPasswordResetEmpId === "string"
      ? cleanPayload._explicitPasswordResetEmpId.trim()
      : "";
  const explicitClearArchive = cleanPayload._explicitClearArchive === true;
  delete cleanPayload._explicitPasswordResetEmpId;
  delete cleanPayload._explicitClearArchive;

  const existingPasswords =
    currentMasterState?.staffPasswords && typeof currentMasterState.staffPasswords === "object"
      ? (currentMasterState.staffPasswords as Record<string, string>)
      : {};
  const incomingPasswords =
    cleanPayload.staffPasswords && typeof cleanPayload.staffPasswords === "object"
      ? (cleanPayload.staffPasswords as Record<string, string>)
      : {};
  const mergedPasswords: Record<string, string> = { ...existingPasswords, ...incomingPasswords };
  if (resetEmpId) {
    delete mergedPasswords[resetEmpId];
  }
  cleanPayload.staffPasswords = mergedPasswords;

  if (!explicitClearArchive && Array.isArray(currentMasterState?.deletedArchive)) {
    const incomingArr = Array.isArray(cleanPayload.deletedArchive) ? cleanPayload.deletedArchive : [];
    if (incomingArr.length === 0 && currentMasterState.deletedArchive.length > 0) {
      cleanPayload.deletedArchive = currentMasterState.deletedArchive;
    }
  }

  // Preserve Admin system controls & contact numbers across routine client syncs
  if (!cleanPayload.adminControls && currentMasterState?.adminControls) {
    cleanPayload.adminControls = currentMasterState.adminControls;
  }
  if (!cleanPayload.adminPhone) {
    cleanPayload.adminPhone = currentMasterState?.adminPhone || "0505610803";
  }
  if (!cleanPayload.labPhone) {
    cleanPayload.labPhone = currentMasterState?.labPhone || "0543296054";
  }
  if (!cleanPayload.waLabPhone) {
    cleanPayload.waLabPhone = currentMasterState?.waLabPhone || "966543296054";
  }

  return cleanPayload;
}

let pendingDiskJson: string | null = null;
let diskWriteInFlight = false;

function scheduleAtomicDiskFlush(serializedDb: string) {
  pendingDiskJson = serializedDb;
  if (diskWriteInFlight) return;
  diskWriteInFlight = true;

  const flushNext = () => {
    const nextPayload = pendingDiskJson;
    pendingDiskJson = null;
    if (!nextPayload) {
      diskWriteInFlight = false;
      return;
    }
    const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
    fs.promises
      .mkdir(DATA_DIR, { recursive: true })
      .then(() => fs.promises.writeFile(tmpFile, nextPayload, "utf8"))
      .then(() => fs.promises.rename(tmpFile, DB_FILE))
      .catch(() => {
        try {
          fs.writeFileSync(DB_FILE, nextPayload, "utf8");
        } catch {}
      })
      .finally(() => {
        if (pendingDiskJson) {
          flushNext();
        } else {
          diskWriteInFlight = false;
        }
      });
  };

  flushNext();
}

export function saveMasterState(
  payload: Record<string, unknown>
): StoredDatabase & { unchanged?: boolean } {
  const current = readStoredDatabase();
  const cleanPayload = mergeProtectedStateFields(current.master_state, payload);

  const nextHash = computeStateHash(cleanPayload);
  if (current.master_state && current.versionHash === nextHash) {
    return { ...current, unchanged: true };
  }

  const updatedAt = new Date().toISOString();
  const tables = projectMasterStateToTables(cleanPayload);
  const nextDb: StoredDatabase = {
    master_state: { ...cleanPayload, _cloudUpdatedAt: updatedAt, _cloudHash: nextHash },
    tables,
    updatedAt,
    versionHash: nextHash,
  };
  cachedDb = nextDb;
  // Non-blocking atomic disk write for ultra-fast sync response times
  scheduleAtomicDiskFlush(JSON.stringify(nextDb));
  return { ...nextDb, unchanged: false };
}
