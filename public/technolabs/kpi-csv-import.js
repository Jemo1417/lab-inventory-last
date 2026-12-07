/* TechnoLabs Pro — KPI Excel/CSV Auto-Import Engine */
(function (globalScope) {
  "use strict";

  const ARABIC_INDIC_MAP = {
    "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
    "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
    "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
    "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
    "٫": ".", "٬": ","
  };

  function normalizeDigits(input) {
    return String(input == null ? "" : input).replace(/[٠-٩۰-۹٫٬]/g, function (ch) {
      return ARABIC_INDIC_MAP[ch] || ch;
    });
  }

  function detectCsvDelimiter(csvText) {
    const firstNonEmpty = String(csvText || "")
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .find(function (line) { return line.trim().length > 0; });
    if (!firstNonEmpty) return ",";

    let commas = 0;
    let semicolons = 0;
    let inQuotes = false;
    for (let i = 0; i < firstNonEmpty.length; i += 1) {
      const ch = firstNonEmpty[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes) {
        if (ch === ",") commas += 1;
        else if (ch === ";") semicolons += 1;
      }
    }
    return semicolons > commas ? ";" : ",";
  }

  function parseCsvRows(csvText) {
    const clean = String(csvText == null ? "" : csvText).replace(/^\uFEFF/, "");
    if (!clean.trim()) return [];

    const delimiter = detectCsvDelimiter(clean);
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < clean.length; i += 1) {
      const ch = clean[i];
      const next = clean[i + 1];

      if (inQuotes) {
        if (ch === '"') {
          if (next === '"') {
            field += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
        continue;
      }

      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field.trim());
        field = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(field.trim());
        if (row.some(function (cell) { return cell.length > 0; })) rows.push(row);
        row = [];
        field = "";
        i += 1;
      } else if (ch === "\n" || ch === "\r") {
        row.push(field.trim());
        if (row.some(function (cell) { return cell.length > 0; })) rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }

    row.push(field.trim());
    if (row.some(function (cell) { return cell.length > 0; })) rows.push(row);
    return rows;
  }

  function normalizeHeader(cell) {
    return normalizeDigits(cell)
      .toLowerCase()
      .replace(/[\u064B-\u065F]/g, "")
      .replace(/[^\p{L}\p{N}\s/%_-]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function classifyHeader(cell) {
    const h = normalizeHeader(cell);
    if (!h) return null;

    if (h === "code" || h === "kpi code" || h === "id" || h.includes("رمز المؤشر") || h.includes("الكود")) {
      return "code";
    }
    if (
      h === "name" ||
      h === "kpi name" ||
      h === "indicator" ||
      h.includes("اسم مؤشر") ||
      h.includes("اسم المؤشر") ||
      h.includes("المؤشر")
    ) {
      return "name";
    }
    if (h === "phase" || h === "category" || h === "section" || h.includes("المرحلة") || h.includes("القسم")) {
      return "phase";
    }
    if (h === "standard" || h === "reference" || h.includes("المعيار")) {
      return "standard";
    }
    if (h === "dir" || h === "direction" || h.includes("اتجاه") || h.includes("الاتجاه")) {
      return "dir";
    }
    if (h === "target" || h === "goal" || h.includes("المستهدف") || h.includes("الهدف")) {
      return "target";
    }
    if (h === "prev" || h === "previous" || h.includes("الشهر السابق") || h.includes("السابق")) {
      return "prev";
    }
    if (
      h === "actual" ||
      h === "value" ||
      h === "current" ||
      h.includes("القراءة الفعلية") ||
      h.includes("الفعلي") ||
      h.includes("القراءة")
    ) {
      return "actual";
    }
    if (h === "unit" || h.includes("الوحدة")) {
      return "unit";
    }
    return null;
  }

  function parseNumericCell(raw) {
    const cleaned = normalizeDigits(raw == null ? "" : raw).trim();
    if (!cleaned || cleaned === "-" || cleaned === "—") {
      return { value: null, dirHint: null, unitHint: null };
    }

    let dirHint = null;
    if (/^(<=|≤|<|min|أقل)/i.test(cleaned)) dirHint = "min";
    else if (/^(>=|≥|>|max|أعلى|أكبر)/i.test(cleaned)) dirHint = "max";

    let unitHint = null;
    if (cleaned.includes("%")) unitHint = "%";
    else if (/(min|دقيقة|د)/i.test(cleaned)) unitHint = "min";

    const match = cleaned.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
    if (!match) {
      return { value: null, dirHint: dirHint, unitHint: unitHint };
    }
    const num = Number(match[0]);
    return {
      value: Number.isFinite(num) ? num : null,
      dirHint: dirHint,
      unitHint: unitHint
    };
  }

  function inferDirection(name, explicitDirRaw, targetDirHint) {
    const raw = normalizeHeader(explicitDirRaw || "");
    if (raw === "min" || raw.includes("اقل") || raw.includes("أقل") || raw.includes("<=") || raw.includes("≤")) {
      return "min";
    }
    if (raw === "max" || raw.includes("اعلى") || raw.includes("أعلى") || raw.includes(">=") || raw.includes("≥")) {
      return "max";
    }
    if (targetDirHint) return targetDirHint;

    const lowerName = String(name || "").toLowerCase();
    const minKeywords = [
      "rejection", "hemolysis", "wastage", "corrected", "error", "delay",
      "مرفوضة", "انحلال", "إتلاف", "اتلاف", "معدلة", "مصححة", "أخطاء", "اخطاء"
    ];
    return minKeywords.some(function (kw) { return lowerName.includes(kw); }) ? "min" : "max";
  }

  function normalizePhase(raw) {
    const val = String(raw || "").trim();
    if (!val) return "Analytical (المرحلة التحليلية)";
    const lower = val.toLowerCase();
    if (lower.includes("pre-analytical") || lower.includes("ما قبل التحليل")) {
      return "Pre-Analytical (ما قبل التحليل)";
    }
    if (lower.includes("post-analytical") || lower.includes("ما بعد التحليل")) {
      return "Post-Analytical (ما بعد التحليل)";
    }
    if (lower.includes("blood bank") || lower.includes("بنك الدم")) {
      return "Blood Bank (بنك الدم)";
    }
    if (lower.includes("safety") || lower.includes("customer") || lower.includes("السلامة") || lower.includes("الرضا")) {
      return "Safety & Customer (السلامة والرضا)";
    }
    if (lower.includes("analytical") || lower.includes("المرحلة التحليلية")) {
      return "Analytical (المرحلة التحليلية)";
    }
    return val;
  }

  function mergeKpiListFromCsv(existingKpis, csvText, nowMs) {
    const ts = typeof nowMs === "number" ? nowMs : Date.now();
    const rows = parseCsvRows(csvText);
    const cloned = Array.isArray(existingKpis)
      ? existingKpis.map(function (item) { return Object.assign({}, item); })
      : [];

    if (rows.length === 0) {
      return {
        kpis: cloned,
        importedCount: 0,
        updatedCount: 0,
        addedCount: 0,
        skippedCount: 0,
        errors: ["الملف فارغ ولا يحتوي على بيانات قابلة للاستيراد."]
      };
    }

    const headerMap = {};
    let headerHits = 0;
    rows[0].forEach(function (cell, idx) {
      const key = classifyHeader(cell);
      if (key && headerMap[key] === undefined) {
        headerMap[key] = idx;
        headerHits += 1;
      }
    });

    const hasHeader = headerHits >= 2;
    const dataRows = hasHeader ? rows.slice(1) : rows;

    function colIdx(key, fallback) {
      if (hasHeader) {
        return headerMap[key] !== undefined ? headerMap[key] : null;
      }
      return fallback;
    }

    if (dataRows.length === 0) {
      return {
        kpis: cloned,
        importedCount: 0,
        updatedCount: 0,
        addedCount: 0,
        skippedCount: 0,
        errors: ["الملف يحتوي على صف العناوين فقط دون صفوف مؤشرات أداء."]
      };
    }

    let updatedCount = 0;
    let addedCount = 0;
    let skippedCount = 0;
    const errors = [];

    dataRows.forEach(function (cols, rowIdx) {
      function getCell(key, fallback) {
        const idx = colIdx(key, fallback);
        if (idx === null || idx < 0 || idx >= cols.length) return "";
        return String(cols[idx] == null ? "" : cols[idx]).trim();
      }

      const rawCode = getCell("code", 0);
      const rawName = getCell("name", 1);
      const rawPhase = getCell("phase", 2);
      const rawStandard = getCell("standard", 3);
      const rawDir = hasHeader ? getCell("dir", -1) : "";
      const parsedTarget = parseNumericCell(getCell("target", 4));
      const parsedPrev = parseNumericCell(getCell("prev", 5));
      const parsedActual = parseNumericCell(getCell("actual", 6));
      const rawUnit = getCell("unit", 7);

      if (!rawCode && !rawName) {
        skippedCount += 1;
        return;
      }

      const normalizedCodeKey = normalizeDigits(rawCode).toUpperCase();
      const normalizedNameKey = rawName.toLowerCase();

      const existingIdx = cloned.findIndex(function (item) {
        const itemCode = normalizeDigits(item.code || item.id).toUpperCase();
        if (normalizedCodeKey && itemCode === normalizedCodeKey) return true;
        if (!normalizedCodeKey && normalizedNameKey && String(item.name || "").trim().toLowerCase() === normalizedNameKey) {
          return true;
        }
        return false;
      });

      if (existingIdx >= 0) {
        const current = cloned[existingIdx];
        const nextActual = parsedActual.value !== null ? parsedActual.value : current.actual;
        const nextPrev =
          parsedPrev.value !== null
            ? parsedPrev.value
            : parsedActual.value !== null && parsedActual.value !== current.actual
              ? current.actual
              : current.prev;
        const nextTarget = parsedTarget.value !== null ? parsedTarget.value : current.target;
        const nextDir =
          rawDir || parsedTarget.dirHint
            ? inferDirection(rawName || current.name, rawDir, parsedTarget.dirHint)
            : current.dir;

        cloned[existingIdx] = Object.assign({}, current, {
          code: rawCode || current.code,
          name: rawName || current.name,
          phase: rawPhase ? normalizePhase(rawPhase) : current.phase,
          standard: rawStandard || current.standard,
          dir: nextDir,
          target: nextTarget,
          prev: nextPrev,
          actual: nextActual,
          unit: rawUnit || parsedActual.unitHint || parsedTarget.unitHint || current.unit || "%"
        });
        updatedCount += 1;
        return;
      }

      const resolvedName = rawName || rawCode;
      const resolvedCode = rawCode || ("KPI-" + String(cloned.length + 1).padStart(2, "0"));
      if (parsedActual.value === null && parsedTarget.value === null) {
        skippedCount += 1;
        errors.push("تم تجاهل الصف " + (rowIdx + (hasHeader ? 2 : 1)) + " (" + resolvedCode + ") لعدم احتوائه على قيمة رقمية صالحة.");
        return;
      }

      const dir = inferDirection(resolvedName, rawDir, parsedTarget.dirHint);
      const targetVal = parsedTarget.value !== null ? parsedTarget.value : (dir === "min" ? 2.0 : 95.0);
      const actualVal = parsedActual.value !== null ? parsedActual.value : targetVal;
      const prevVal = parsedPrev.value !== null ? parsedPrev.value : actualVal;

      cloned.push({
        id: resolvedCode.replace(/\s+/g, "_") || ("KPI_IMP_" + ts + "_" + rowIdx),
        code: resolvedCode,
        name: resolvedName,
        phase: normalizePhase(rawPhase),
        standard: rawStandard || "CBAHI / CAP",
        dir: dir,
        target: targetVal,
        prev: prevVal,
        actual: actualVal,
        unit: rawUnit || parsedActual.unitHint || parsedTarget.unitHint || "%"
      });
      addedCount += 1;
    });

    const importedCount = updatedCount + addedCount;
    if (importedCount === 0 && errors.length === 0) {
      errors.push("لم يتم العثور على صفوف صالحة لتعبئة سجل مؤشرات الأداء (KPI).");
    }

    return {
      kpis: cloned,
      importedCount: importedCount,
      updatedCount: updatedCount,
      addedCount: addedCount,
      skippedCount: skippedCount,
      errors: errors
    };
  }

  globalScope.TechnoLabKpiCsvImport = {
    normalizeDigits: normalizeDigits,
    detectCsvDelimiter: detectCsvDelimiter,
    parseCsvRows: parseCsvRows,
    mergeKpiListFromCsv: mergeKpiListFromCsv
  };
})(typeof window !== "undefined" ? window : globalThis);
