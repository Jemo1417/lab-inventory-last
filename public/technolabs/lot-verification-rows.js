(function (globalScope) {
  const DEFAULT_LOT_SAMPLE_ROWS = 6;
  const MIN_LOT_SAMPLE_ROWS = 6;
  const MAX_LOT_SAMPLE_ROWS = 50;

  function parseFiniteNumeric(val) {
    if (val === null || val === undefined) return null;
    if (typeof val === "number") {
      return Number.isFinite(val) ? val : null;
    }
    const trimmed = String(val).trim();
    if (trimmed === "") return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function evaluateLotSampleRow(row, rule, sn) {
    const prev = parseFiniteNumeric(row && row.previous);
    const next = parseFiniteNumeric(row && row.newVal);
    if (prev === null || next === null) {
      return {
        sn: sn || 1,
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
    if (rule && rule.testType === "qual") {
      accepted = prev === next;
    } else {
      const passPct = rule && rule.allowedPct !== null ? absPercent <= rule.allowedPct : false;
      const passAbs = rule && rule.allowedAbs !== null ? absUnits <= rule.allowedAbs : false;
      accepted = passPct || passAbs;
    }

    return {
      sn: sn || 1,
      isComplete: true,
      diffUnits,
      diffPercent,
      accepted,
    };
  }

  function evaluateAverageAcceptance(avgDiffPercent, avgDiffUnits, rule, failedCount) {
    if (avgDiffPercent === null || avgDiffUnits === null) {
      return null;
    }
    if (rule && rule.testType === "qual") {
      return (failedCount || 0) === 0;
    }
    const passPct =
      rule && rule.allowedPct !== null ? Math.abs(avgDiffPercent) <= rule.allowedPct : false;
    const passAbs =
      rule && rule.allowedAbs !== null ? Math.abs(avgDiffUnits) <= rule.allowedAbs : false;
    return passPct || passAbs;
  }

  function evaluateLotBatch(rows, rule) {
    let sumPrev = 0;
    let sumNew = 0;
    let sumUnits = 0;
    let sumPercent = 0;
    let evaluatedCount = 0;
    let passedCount = 0;
    let failedCount = 0;

    const evaluatedRows = (rows || []).map((row, idx) => {
      const res = evaluateLotSampleRow(row, rule, idx + 1);
      if (res.isComplete && res.diffUnits !== null && res.diffPercent !== null) {
        const prev = parseFiniteNumeric(row && row.previous);
        const next = parseFiniteNumeric(row && row.newVal);
        evaluatedCount++;
        if (prev !== null) sumPrev += prev;
        if (next !== null) sumNew += next;
        sumUnits += res.diffUnits;
        sumPercent += res.diffPercent;
        if (res.accepted) passedCount++;
        else failedCount++;
      }
      return res;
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

    let overallStatus = "PENDING";
    if (evaluatedCount > 0 && averageAccepted !== null) {
      overallStatus = averageAccepted ? "PASS" : "FAIL";
    }

    return {
      totalRows: (rows || []).length,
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

  function computeNextRowCount(currentCount, delta, minRows, maxRows) {
    const min = typeof minRows === "number" ? minRows : MIN_LOT_SAMPLE_ROWS;
    const max = typeof maxRows === "number" ? maxRows : MAX_LOT_SAMPLE_ROWS;
    const safeCurrent = Math.max(min, Math.min(max, Math.floor(currentCount || min)));
    const safeDelta = Math.trunc(delta || 0);
    const rawNext = safeCurrent + safeDelta;
    const clampedNext = Math.max(min, Math.min(max, rawNext));
    return {
      nextCount: clampedNext,
      added: Math.max(0, clampedNext - safeCurrent),
      clamped: clampedNext !== rawNext,
    };
  }

  function normalizeArabicDigits(input) {
    return String(input || "")
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  }

  function parseCustomRowDelta(rawValue, currentCount, maxRows) {
    const max = typeof maxRows === "number" ? maxRows : MAX_LOT_SAMPLE_ROWS;
    const safeCurrent = Math.max(MIN_LOT_SAMPLE_ROWS, Math.min(max, Math.floor(currentCount || MIN_LOT_SAMPLE_ROWS)));
    const remaining = Math.max(0, max - safeCurrent);
    if (remaining === 0) {
      return { valid: false, delta: 0, remaining: 0, reason: "AT_MAX" };
    }
    const normalized = normalizeArabicDigits(rawValue).trim();
    if (!/^\d+$/.test(normalized)) {
      return { valid: false, delta: 0, remaining, reason: "INVALID" };
    }
    const parsed = parseInt(normalized, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      return { valid: false, delta: 0, remaining, reason: "INVALID" };
    }
    return { valid: true, delta: Math.min(parsed, remaining), remaining };
  }

  function buildLotExcelFormulaBounds(rowCount, startExcelRow) {
    const startRow = Math.max(1, Math.floor(typeof startExcelRow === "number" ? startExcelRow : 19));
    const safeCount = Math.max(
      MIN_LOT_SAMPLE_ROWS,
      Math.min(MAX_LOT_SAMPLE_ROWS, Math.floor(rowCount || DEFAULT_LOT_SAMPLE_ROWS))
    );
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

  function buildSnCellHtml(sn) {
    if (sn > MIN_LOT_SAMPLE_ROWS) {
      return (
        `<span class="tl-row-sn-wrap">` +
        `<span class="tl-row-sn-num">${sn}</span>` +
        `<button type="button" class="tl-lot-row-remove no-print" onclick="removeLotSampleRow(${sn})" ` +
        `aria-label="حذف صف العينة رقم ${sn} (Remove sample row ${sn})" title="حذف صف العينة رقم ${sn}">&times;</button>` +
        `</span>`
      );
    }
    return `<span class="tl-row-sn-num">${sn}</span>`;
  }

  const SAMPLE_ROW_COLS = ["sn", "date", "sample-id", "prev", "new", "diff-u", "diff-p", "acc", "init", "sup"];

  function createSampleRowElement(doc, sn) {
    const tr = doc.createElement("tr");
    tr.setAttribute("data-lot-row", String(sn));
    tr.innerHTML =
      `<td data-col="sn" style="font-weight:700;">${buildSnCellHtml(sn)}</td>` +
      `<td data-col="date"><input type="date" id="tl-row-date-${sn}" aria-label="Sample ${sn} Date"></td>` +
      `<td data-col="sample-id"><input type="text" id="tl-row-id-${sn}" placeholder="Sample ID" aria-label="Sample ${sn} ID"></td>` +
      `<td data-col="prev"><input type="number" step="any" id="tl-row-prev-${sn}" oninput="calcLotRows()" placeholder="Previous" aria-label="Sample ${sn} Previous Result"></td>` +
      `<td data-col="new"><input type="number" step="any" id="tl-row-new-${sn}" oninput="calcLotRows()" placeholder="New" aria-label="Sample ${sn} New Result"></td>` +
      `<td data-col="diff-u" id="tl-row-diffu-${sn}" style="font-weight:600;">—</td>` +
      `<td data-col="diff-p" id="tl-row-diffp-${sn}" style="font-weight:700;">—</td>` +
      `<td data-col="acc" id="tl-row-acc-${sn}" style="font-weight:800;">—</td>` +
      `<td data-col="init"><input type="text" id="tl-row-init-${sn}" placeholder="Initials" aria-label="Sample ${sn} Initials"></td>` +
      `<td data-col="sup"><input type="text" id="tl-row-sup-${sn}" placeholder="Review" aria-label="Sample ${sn} Supervisor Review"></td>`;
    return tr;
  }

  function renumberSampleRows(tbody) {
    if (!tbody) return 0;
    const trs = Array.from(tbody.querySelectorAll("tr"));
    trs.forEach((tr, idx) => {
      const sn = idx + 1;
      tr.setAttribute("data-lot-row", String(sn));
      const cells = tr.children;
      if (cells.length < 10) return;

      for (let c = 0; c < SAMPLE_ROW_COLS.length; c++) {
        cells[c].setAttribute("data-col", SAMPLE_ROW_COLS[c]);
      }

      cells[0].innerHTML = buildSnCellHtml(sn);

      const dateInput = cells[1].querySelector("input");
      if (dateInput) {
        dateInput.id = `tl-row-date-${sn}`;
        dateInput.setAttribute("aria-label", `Sample ${sn} Date`);
      }

      const idInput = cells[2].querySelector("input");
      if (idInput) {
        idInput.id = `tl-row-id-${sn}`;
        idInput.setAttribute("aria-label", `Sample ${sn} ID`);
      }

      const prevInput = cells[3].querySelector("input");
      if (prevInput) {
        prevInput.id = `tl-row-prev-${sn}`;
        prevInput.setAttribute("aria-label", `Sample ${sn} Previous Result`);
      }

      const newInput = cells[4].querySelector("input");
      if (newInput) {
        newInput.id = `tl-row-new-${sn}`;
        newInput.setAttribute("aria-label", `Sample ${sn} New Result`);
      }

      cells[5].id = `tl-row-diffu-${sn}`;
      cells[6].id = `tl-row-diffp-${sn}`;
      cells[7].id = `tl-row-acc-${sn}`;

      const initInput = cells[8].querySelector("input");
      if (initInput) {
        initInput.id = `tl-row-init-${sn}`;
        initInput.setAttribute("aria-label", `Sample ${sn} Initials`);
      }

      const supInput = cells[9].querySelector("input");
      if (supInput) {
        supInput.id = `tl-row-sup-${sn}`;
        supInput.setAttribute("aria-label", `Sample ${sn} Supervisor Review`);
      }
    });
    return trs.length;
  }

  const LOT_DRAFT_STORAGE_KEY = "technolabs_lot_draft_v1";
  const LOT_DRAFT_AUTOSAVE_MS = 30000;
  const MEANINGFUL_META_KEYS = [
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

  function nonEmptyDraftVal(val) {
    return typeof val === "string"
      ? val.trim().length > 0
      : val !== null && val !== undefined && String(val).trim().length > 0;
  }

  function hasMeaningfulLotDraftData(draft) {
    if (!draft || typeof draft !== "object") return false;
    if (Number(draft.rowCount) > DEFAULT_LOT_SAMPLE_ROWS) return true;

    if (Array.isArray(draft.rows)) {
      for (let i = 0; i < draft.rows.length; i++) {
        const row = draft.rows[i];
        if (!row || typeof row !== "object") continue;
        if (
          nonEmptyDraftVal(row.date) ||
          nonEmptyDraftVal(row.sampleId) ||
          nonEmptyDraftVal(row.previous) ||
          nonEmptyDraftVal(row.newVal) ||
          nonEmptyDraftVal(row.initials) ||
          nonEmptyDraftVal(row.supervisorReview)
        ) {
          return true;
        }
      }
    }

    if (draft.meta && typeof draft.meta === "object") {
      for (let i = 0; i < MEANINGFUL_META_KEYS.length; i++) {
        if (nonEmptyDraftVal(draft.meta[MEANINGFUL_META_KEYS[i]])) return true;
      }
    }

    return false;
  }

  function computeLotDraftFingerprint(draft) {
    if (!draft || typeof draft !== "object") return "";
    return JSON.stringify({
      meta: draft.meta || {},
      rowCount: Number(draft.rowCount) || DEFAULT_LOT_SAMPLE_ROWS,
      rows: Array.isArray(draft.rows) ? draft.rows : [],
      comparisons: draft.comparisons || null,
    });
  }

  function parseLotDraft(raw) {
    if (!raw || typeof raw !== "string") return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.rows)) {
        return null;
      }
      const normalizedRows = parsed.rows.map((r) => {
        const row = {
          date: String((r && r.date) || ""),
          sampleId: String((r && r.sampleId) || ""),
          previous: String((r && r.previous) || ""),
          newVal: String((r && r.newVal) || ""),
          initials: String((r && r.initials) || ""),
          supervisorReview: String((r && r.supervisorReview) || ""),
        };
        if (r && r.diffUnit !== undefined) row.diffUnit = String(r.diffUnit);
        if (r && r.diffPercent !== undefined) row.diffPercent = String(r.diffPercent);
        if (r && r.accepted !== undefined) row.accepted = String(r.accepted);
        return row;
      });
      const safeRowCount = Math.max(
        MIN_LOT_SAMPLE_ROWS,
        Math.min(MAX_LOT_SAMPLE_ROWS, Math.floor(Number(parsed.rowCount) || normalizedRows.length || DEFAULT_LOT_SAMPLE_ROWS))
      );
      const payload = {
        version: 1,
        savedAt: typeof parsed.savedAt === "string" && parsed.savedAt ? parsed.savedAt : new Date().toISOString(),
        meta: parsed.meta && typeof parsed.meta === "object" ? Object.assign({}, parsed.meta) : {},
        rowCount: safeRowCount,
        rows: normalizedRows,
      };
      if (parsed.comparisons && typeof parsed.comparisons === "object") {
        payload.comparisons = {
          evaluatedCount: Number(parsed.comparisons.evaluatedCount) || 0,
          avgPrevious: String(parsed.comparisons.avgPrevious || "—"),
          avgNew: String(parsed.comparisons.avgNew || "—"),
          avgDiffUnit: String(parsed.comparisons.avgDiffUnit || "—"),
          avgDiffPercent: String(parsed.comparisons.avgDiffPercent || "—"),
          avgBadge: String(parsed.comparisons.avgBadge || "—"),
          criteriaSummary: String(parsed.comparisons.criteriaSummary || "—"),
          finalDecision: String(parsed.comparisons.finalDecision || "Pending"),
        };
      }
      return hasMeaningfulLotDraftData(payload) ? payload : null;
    } catch {
      return null;
    }
  }

  function saveLotDraftToStorage(storage, draft, key) {
    const storageKey = key || LOT_DRAFT_STORAGE_KEY;
    if (!storage || !hasMeaningfulLotDraftData(draft)) {
      return { saved: false, savedAt: null };
    }
    const payload = Object.assign({}, draft, {
      version: 1,
      savedAt: (draft && draft.savedAt) || new Date().toISOString(),
    });
    try {
      storage.setItem(storageKey, JSON.stringify(payload));
      return { saved: true, savedAt: payload.savedAt };
    } catch {
      return { saved: false, savedAt: null };
    }
  }

  function loadLotDraftFromStorage(storage, key) {
    const storageKey = key || LOT_DRAFT_STORAGE_KEY;
    if (!storage) return null;
    try {
      return parseLotDraft(storage.getItem(storageKey));
    } catch {
      return null;
    }
  }

  function clearLotDraftFromStorage(storage, key) {
    const storageKey = key || LOT_DRAFT_STORAGE_KEY;
    if (!storage) return;
    try {
      storage.removeItem(storageKey);
    } catch {
      // ignore storage errors
    }
  }

  function shouldShowRestoreDraftButton(storedDraft) {
    return hasMeaningfulLotDraftData(storedDraft);
  }

  globalScope.TechnoLabLotRows = {
    DEFAULT_LOT_SAMPLE_ROWS,
    MIN_LOT_SAMPLE_ROWS,
    MAX_LOT_SAMPLE_ROWS,
    LOT_DRAFT_STORAGE_KEY,
    LOT_DRAFT_AUTOSAVE_MS,
    evaluateLotSampleRow,
    evaluateAverageAcceptance,
    evaluateLotBatch,
    computeNextRowCount,
    parseCustomRowDelta,
    buildLotExcelFormulaBounds,
    createSampleRowElement,
    renumberSampleRows,
    hasMeaningfulLotDraftData,
    computeLotDraftFingerprint,
    parseLotDraft,
    saveLotDraftToStorage,
    loadLotDraftFromStorage,
    clearLotDraftFromStorage,
    shouldShowRestoreDraftButton,
  };
})(typeof window !== "undefined" ? window : globalThis);
