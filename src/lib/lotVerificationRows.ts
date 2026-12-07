export const DEFAULT_LOT_SAMPLE_ROWS = 6;
export const MIN_LOT_SAMPLE_ROWS = 6;
export const MAX_LOT_SAMPLE_ROWS = 50;

export type LotTestType = "quant" | "qual";

export interface LotEvaluationRule {
  testType: LotTestType;
  allowedPct: number | null;
  allowedAbs: number | null;
}

export interface LotSampleRowInput {
  date?: string;
  sampleId?: string;
  previous: string | number | null | undefined;
  newVal: string | number | null | undefined;
  initials?: string;
  supervisorReview?: string;
}

export interface LotSampleRowEvaluation {
  sn: number;
  isComplete: boolean;
  diffUnits: number | null;
  diffPercent: number | null;
  accepted: boolean | null;
}

export interface LotBatchEvaluationSummary {
  totalRows: number;
  evaluatedCount: number;
  passedCount: number;
  failedCount: number;
  avgPrevious: number | null;
  avgNew: number | null;
  avgDiffUnits: number | null;
  avgDiffPercent: number | null;
  averageAccepted: boolean | null;
  allRowsPassed: boolean | null;
  overallStatus: "PENDING" | "PASS" | "FAIL";
  rows: LotSampleRowEvaluation[];
}

export interface NextRowCountResult {
  nextCount: number;
  added: number;
  clamped: boolean;
}

export interface LotExcelFormulaBounds {
  rowCount: number;
  startRow: number;
  endRow: number;
  rangeF: string;
  rangeG: string;
  rangeH: string;
}

function parseFiniteNumeric(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "number") {
    return Number.isFinite(val) ? val : null;
  }
  const trimmed = String(val).trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function evaluateLotSampleRow(
  row: LotSampleRowInput,
  rule: LotEvaluationRule,
  sn = 1
): LotSampleRowEvaluation {
  const prev = parseFiniteNumeric(row.previous);
  const next = parseFiniteNumeric(row.newVal);

  if (prev === null || next === null) {
    return {
      sn,
      isComplete: false,
      diffUnits: null,
      diffPercent: null,
      accepted: null,
    };
  }

  const diffUnits = next - prev;
  const absUnits = Math.abs(diffUnits);
  const diffPercent = prev !== 0 ? ((next - prev) / prev) * 100 : 0;
  const absPercent = Math.abs(diffPercent);

  let accepted = false;
  if (rule.testType === "qual") {
    accepted = prev === next;
  } else {
    const passPct = rule.allowedPct !== null ? absPercent <= rule.allowedPct : false;
    const passAbs = rule.allowedAbs !== null ? absUnits <= rule.allowedAbs : false;
    accepted = passPct || passAbs;
  }

  return {
    sn,
    isComplete: true,
    diffUnits,
    diffPercent,
    accepted,
  };
}

export function evaluateAverageAcceptance(
  avgDiffPercent: number | null,
  avgDiffUnits: number | null,
  rule: LotEvaluationRule,
  failedCount = 0
): boolean | null {
  if (avgDiffPercent === null || avgDiffUnits === null) {
    return null;
  }
  if (rule.testType === "qual") {
    return failedCount === 0;
  }
  const passPct =
    rule.allowedPct !== null ? Math.abs(avgDiffPercent) <= rule.allowedPct : false;
  const passAbs =
    rule.allowedAbs !== null ? Math.abs(avgDiffUnits) <= rule.allowedAbs : false;
  return passPct || passAbs;
}

export function evaluateLotBatch(
  rows: readonly LotSampleRowInput[],
  rule: LotEvaluationRule
): LotBatchEvaluationSummary {
  let sumPrev = 0;
  let sumNew = 0;
  let sumUnits = 0;
  let sumPercent = 0;
  let evaluatedCount = 0;
  let passedCount = 0;
  let failedCount = 0;

  const evaluatedRows = rows.map((row, idx) => {
    const result = evaluateLotSampleRow(row, rule, idx + 1);
    if (result.isComplete && result.diffUnits !== null && result.diffPercent !== null) {
      const prev = parseFiniteNumeric(row.previous);
      const next = parseFiniteNumeric(row.newVal);
      evaluatedCount++;
      if (prev !== null) sumPrev += prev;
      if (next !== null) sumNew += next;
      sumUnits += result.diffUnits;
      sumPercent += result.diffPercent;
      if (result.accepted) {
        passedCount++;
      } else {
        failedCount++;
      }
    }
    return result;
  });

  const avgPrevious = evaluatedCount > 0 ? sumPrev / evaluatedCount : null;
  const avgNew = evaluatedCount > 0 ? sumNew / evaluatedCount : null;
  const avgDiffUnits = evaluatedCount > 0 ? sumUnits / evaluatedCount : null;
  const avgDiffPercent = evaluatedCount > 0 ? sumPercent / evaluatedCount : null;
  const averageAccepted = evaluateAverageAcceptance(
    avgDiffPercent,
    avgDiffUnits,
    rule,
    failedCount
  );
  const allRowsPassed = evaluatedCount > 0 ? failedCount === 0 : null;

  let overallStatus: "PENDING" | "PASS" | "FAIL" = "PENDING";
  if (evaluatedCount > 0 && averageAccepted !== null) {
    overallStatus = averageAccepted ? "PASS" : "FAIL";
  }

  return {
    totalRows: rows.length,
    evaluatedCount,
    passedCount,
    failedCount,
    avgPrevious,
    avgNew,
    avgDiffUnits,
    avgDiffPercent,
    averageAccepted,
    allRowsPassed,
    overallStatus,
    rows: evaluatedRows,
  };
}

export function computeNextRowCount(
  currentCount: number,
  delta: number,
  minRows = MIN_LOT_SAMPLE_ROWS,
  maxRows = MAX_LOT_SAMPLE_ROWS
): NextRowCountResult {
  const safeCurrent = Math.max(minRows, Math.min(maxRows, Math.floor(currentCount || minRows)));
  const safeDelta = Math.trunc(delta || 0);
  const rawNext = safeCurrent + safeDelta;
  const clampedNext = Math.max(minRows, Math.min(maxRows, rawNext));

  return {
    nextCount: clampedNext,
    added: Math.max(0, clampedNext - safeCurrent),
    clamped: clampedNext !== rawNext,
  };
}

export function removeSampleRowAt<T>(
  rows: readonly T[],
  oneBasedSn: number,
  minRows = MIN_LOT_SAMPLE_ROWS
): { rows: T[]; removed: boolean } {
  const index = Math.floor(oneBasedSn) - 1;
  if (rows.length <= minRows || index < minRows || index >= rows.length) {
    return { rows: [...rows], removed: false };
  }
  const next = rows.filter((_, i) => i !== index);
  return { rows: next, removed: true };
}

export interface CustomRowDeltaResult {
  valid: boolean;
  delta: number;
  remaining: number;
  reason?: "INVALID" | "AT_MAX";
}

function normalizeArabicDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function parseCustomRowDelta(
  rawValue: string | number | null | undefined,
  currentCount: number,
  maxRows = MAX_LOT_SAMPLE_ROWS
): CustomRowDeltaResult {
  const safeCurrent = Math.max(MIN_LOT_SAMPLE_ROWS, Math.min(maxRows, Math.floor(currentCount || MIN_LOT_SAMPLE_ROWS)));
  const remaining = Math.max(0, maxRows - safeCurrent);
  if (remaining === 0) {
    return { valid: false, delta: 0, remaining: 0, reason: "AT_MAX" };
  }

  const normalized = normalizeArabicDigits(String(rawValue ?? "")).trim();
  if (!/^\d+$/.test(normalized)) {
    return { valid: false, delta: 0, remaining, reason: "INVALID" };
  }

  const parsed = parseInt(normalized, 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return { valid: false, delta: 0, remaining, reason: "INVALID" };
  }

  return {
    valid: true,
    delta: Math.min(parsed, remaining),
    remaining,
  };
}

export function buildLotExcelFormulaBounds(
  rowCount: number,
  startExcelRow = 19
): LotExcelFormulaBounds {
  const safeCount = Math.max(MIN_LOT_SAMPLE_ROWS, Math.min(MAX_LOT_SAMPLE_ROWS, Math.floor(rowCount || DEFAULT_LOT_SAMPLE_ROWS)));
  const startRow = Math.max(1, Math.floor(startExcelRow));
  const endRow = startRow + safeCount - 1;
  return {
    rowCount: safeCount,
    startRow,
    endRow,
    rangeF: `F${startRow}:F${endRow}`,
    rangeG: `G${startRow}:G${endRow}`,
    rangeH: `H${startRow}:H${endRow}`,
  };
}

export const LOT_DRAFT_STORAGE_KEY = "technolabs_lot_draft_v1";
export const LOT_DRAFT_AUTOSAVE_MS = 30_000;

export interface LotDraftSampleRow {
  date: string;
  sampleId: string;
  previous: string;
  newVal: string;
  initials: string;
  supervisorReview: string;
  diffUnit?: string;
  diffPercent?: string;
  accepted?: string;
}

export interface LotDraftComparisons {
  evaluatedCount: number;
  avgPrevious: string;
  avgNew: string;
  avgDiffUnit: string;
  avgDiffPercent: string;
  avgBadge: string;
  criteriaSummary: string;
  finalDecision: string;
}

export interface LotDraftMeta {
  cat?: string;
  category?: string;
  testId?: string;
  evalMode?: string;
  ruleType?: string;
  rulePct?: string;
  ruleAbs?: string;
  unit?: string;
  curReag?: string;
  newReag?: string;
  curLot?: string;
  newLot?: string;
  expCur?: string;
  expNew?: string;
  qcL1?: string;
  qcL2?: string;
  qcL3?: string;
  ctrlLot1?: string;
  ctrlLot2?: string;
  ctrlLot3?: string;
  expL1?: string;
  expL2?: string;
  expL3?: string;
  c1m?: string;
  c1l?: string;
  c1h?: string;
  c2m?: string;
  c2l?: string;
  c2h?: string;
  c3m?: string;
  c3l?: string;
  c3h?: string;
  tech?: string;
  dateInUse?: string;
  sigSup?: string;
  sigSupDate?: string;
  sigQo?: string;
  sigQoDate?: string;
  sigDir?: string;
  sigDirDate?: string;
}

export interface LotDraftPayload {
  version: 1;
  savedAt: string;
  meta: LotDraftMeta;
  rowCount: number;
  rows: LotDraftSampleRow[];
  comparisons?: LotDraftComparisons;
}

export interface MinimalKeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const MEANINGFUL_META_KEYS: ReadonlyArray<keyof LotDraftMeta> = [
  "curLot",
  "newLot",
  "expCur",
  "expNew",
  "qcL1",
  "qcL2",
  "qcL3",
  "ctrlLot1",
  "ctrlLot2",
  "ctrlLot3",
  "expL1",
  "expL2",
  "expL3",
  "c1m",
  "c1l",
  "c1h",
  "c2m",
  "c2l",
  "c2h",
  "c3m",
  "c3l",
  "c3h",
  "dateInUse",
  "sigSupDate",
  "sigQoDate",
  "sigDirDate",
];

function nonEmpty(val: unknown): boolean {
  return typeof val === "string" ? val.trim().length > 0 : val !== null && val !== undefined && String(val).trim().length > 0;
}

export function hasMeaningfulLotDraftData(draft: LotDraftPayload | null | undefined): boolean {
  if (!draft || typeof draft !== "object") return false;
  if (Number(draft.rowCount) > DEFAULT_LOT_SAMPLE_ROWS) return true;

  if (Array.isArray(draft.rows)) {
    for (const row of draft.rows) {
      if (!row || typeof row !== "object") continue;
      if (
        nonEmpty(row.date) ||
        nonEmpty(row.sampleId) ||
        nonEmpty(row.previous) ||
        nonEmpty(row.newVal) ||
        nonEmpty(row.initials) ||
        nonEmpty(row.supervisorReview)
      ) {
        return true;
      }
    }
  }

  if (draft.meta && typeof draft.meta === "object") {
    for (const key of MEANINGFUL_META_KEYS) {
      if (nonEmpty(draft.meta[key])) return true;
    }
  }

  return false;
}

export function computeLotDraftFingerprint(draft: LotDraftPayload | null | undefined): string {
  if (!draft || typeof draft !== "object") return "";
  return JSON.stringify({
    meta: draft.meta ?? {},
    rowCount: Number(draft.rowCount) || DEFAULT_LOT_SAMPLE_ROWS,
    rows: Array.isArray(draft.rows) ? draft.rows : [],
    comparisons: draft.comparisons ?? null,
  });
}

export function parseLotDraft(raw: string | null | undefined): LotDraftPayload | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LotDraftPayload>;
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.rows)) {
      return null;
    }
    const normalizedRows: LotDraftSampleRow[] = parsed.rows.map((r) => ({
      date: String(r?.date ?? ""),
      sampleId: String(r?.sampleId ?? ""),
      previous: String(r?.previous ?? ""),
      newVal: String(r?.newVal ?? ""),
      initials: String(r?.initials ?? ""),
      supervisorReview: String(r?.supervisorReview ?? ""),
      ...(r?.diffUnit !== undefined ? { diffUnit: String(r.diffUnit) } : {}),
      ...(r?.diffPercent !== undefined ? { diffPercent: String(r.diffPercent) } : {}),
      ...(r?.accepted !== undefined ? { accepted: String(r.accepted) } : {}),
    }));
    const safeRowCount = Math.max(
      MIN_LOT_SAMPLE_ROWS,
      Math.min(MAX_LOT_SAMPLE_ROWS, Math.floor(Number(parsed.rowCount) || normalizedRows.length || DEFAULT_LOT_SAMPLE_ROWS))
    );
    const comparisons: LotDraftComparisons | undefined =
      parsed.comparisons && typeof parsed.comparisons === "object"
        ? {
            evaluatedCount: Number(parsed.comparisons.evaluatedCount) || 0,
            avgPrevious: String(parsed.comparisons.avgPrevious ?? "—"),
            avgNew: String(parsed.comparisons.avgNew ?? "—"),
            avgDiffUnit: String(parsed.comparisons.avgDiffUnit ?? "—"),
            avgDiffPercent: String(parsed.comparisons.avgDiffPercent ?? "—"),
            avgBadge: String(parsed.comparisons.avgBadge ?? "—"),
            criteriaSummary: String(parsed.comparisons.criteriaSummary ?? "—"),
            finalDecision: String(parsed.comparisons.finalDecision ?? "Pending"),
          }
        : undefined;
    const payload: LotDraftPayload = {
      version: 1,
      savedAt: typeof parsed.savedAt === "string" && parsed.savedAt ? parsed.savedAt : new Date().toISOString(),
      meta: parsed.meta && typeof parsed.meta === "object" ? { ...parsed.meta } : {},
      rowCount: safeRowCount,
      rows: normalizedRows,
      ...(comparisons ? { comparisons } : {}),
    };
    return hasMeaningfulLotDraftData(payload) ? payload : null;
  } catch {
    return null;
  }
}

export function saveLotDraftToStorage(
  storage: MinimalKeyValueStorage | null | undefined,
  draft: LotDraftPayload,
  key = LOT_DRAFT_STORAGE_KEY
): { saved: boolean; savedAt: string | null } {
  if (!storage || !hasMeaningfulLotDraftData(draft)) {
    return { saved: false, savedAt: null };
  }
  const payload: LotDraftPayload = {
    ...draft,
    version: 1,
    savedAt: draft.savedAt || new Date().toISOString(),
  };
  try {
    storage.setItem(key, JSON.stringify(payload));
    return { saved: true, savedAt: payload.savedAt };
  } catch {
    return { saved: false, savedAt: null };
  }
}

export function loadLotDraftFromStorage(
  storage: MinimalKeyValueStorage | null | undefined,
  key = LOT_DRAFT_STORAGE_KEY
): LotDraftPayload | null {
  if (!storage) return null;
  try {
    return parseLotDraft(storage.getItem(key));
  } catch {
    return null;
  }
}

export function clearLotDraftFromStorage(
  storage: MinimalKeyValueStorage | null | undefined,
  key = LOT_DRAFT_STORAGE_KEY
): void {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

export function shouldShowRestoreDraftButton(
  storedDraft: LotDraftPayload | null | undefined
): boolean {
  return hasMeaningfulLotDraftData(storedDraft);
}


