/* TechnoLabs Pro — Bulk Device & Historical Maintenance Log CSV Import Engine */
(function (globalScope) {
  "use strict";

  const MAX_IMPORT_ROWS = 500;

  const ARABIC_INDIC_MAP = {
    "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
    "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
    "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
    "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9"
  };

  function normalizeDigits(input) {
    return String(input == null ? "" : input).replace(/[٠-٩۰-۹]/g, function (ch) {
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
    let tabs = 0;
    let inQuotes = false;
    for (let i = 0; i < firstNonEmpty.length; i += 1) {
      const ch = firstNonEmpty[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes) {
        if (ch === ",") commas += 1;
        else if (ch === ";") semicolons += 1;
        else if (ch === "\t") tabs += 1;
      }
    }
    if (tabs > commas && tabs > semicolons) return "\t";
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

  function classifyDeviceHeader(cell) {
    const h = normalizeHeader(cell);
    if (!h) return null;

    if (
      h === "device" ||
      h === "device name" ||
      h === "name" ||
      h === "instrument" ||
      h === "analyzer" ||
      h === "الجهاز" ||
      h.includes("اسم الجهاز") ||
      h.includes("اسم وموديل") ||
      h.includes("موديل الجهاز")
    ) {
      return "name";
    }
    if (
      h === "serial" ||
      h === "serial number" ||
      h === "sn" ||
      h === "asset id" ||
      h.includes("الرقم التسلسلي") ||
      h.includes("التسلسلي") ||
      h.includes("سيريال")
    ) {
      return "serial";
    }
    if (
      h === "dept" ||
      h === "department" ||
      h === "section" ||
      h === "القسم" ||
      h.includes("القسم المخبري") ||
      h.includes("الشعبة")
    ) {
      return "dept";
    }
    if (
      h === "date" ||
      h === "maintenance date" ||
      h === "maint date" ||
      h === "log date" ||
      h === "التاريخ" ||
      h.includes("تاريخ الصيانة") ||
      h.includes("تاريخ السجل")
    ) {
      return "maintDate";
    }
    if (
      h === "type" ||
      h === "maintenance type" ||
      h === "maint type" ||
      h === "category" ||
      h.includes("نوع الصيانة") ||
      h.includes("تصنيف الصيانة")
    ) {
      return "maintType";
    }
    if (
      h === "saturdaymaint" ||
      h === "saturday maintenance" ||
      h === "maintenance" ||
      h === "maintenance notes" ||
      h === "maintenance log" ||
      h === "notes" ||
      h === "status" ||
      h.includes("صيانة السبت") ||
      h.includes("صيانة يوم السبت") ||
      h.includes("سجل الصيانة") ||
      h.includes("ملاحظات الصيانة") ||
      h.includes("تفاصيل الصيانة") ||
      h.includes("حالة الصيانة")
    ) {
      return "saturdayMaint";
    }
    if (
      h === "calcontrol" ||
      h === "cal control" ||
      h === "calibration" ||
      h === "qc" ||
      h === "concc" ||
      h.includes("الكال") ||
      h.includes("الكونترول") ||
      h.includes("كاليبريتور") ||
      h.includes("المعايرة")
    ) {
      return "calControl";
    }
    if (
      h === "reagents" ||
      h === "reagent" ||
      h === "kits" ||
      h.includes("المحاليل") ||
      h.includes("الكواشف")
    ) {
      return "reagents";
    }
    if (
      h === "technician" ||
      h === "engineer" ||
      h === "performed by" ||
      h === "updated by" ||
      h === "by" ||
      h.includes("الفني") ||
      h.includes("المهندس") ||
      h.includes("بواسطة") ||
      h.includes("المنفذ")
    ) {
      return "technician";
    }
    return null;
  }

  function normalizeMaintenanceDate(raw) {
    const cleaned = normalizeDigits(raw == null ? "" : raw).trim();
    if (!cleaned) return "";

    const isoMatch = cleaned.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (isoMatch) {
      const yyyy = isoMatch[1];
      const mm = isoMatch[2].padStart(2, "0");
      const dd = isoMatch[3].padStart(2, "0");
      return yyyy + "-" + mm + "-" + dd;
    }

    const dmyMatch = cleaned.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (dmyMatch) {
      const dd = dmyMatch[1].padStart(2, "0");
      const mm = dmyMatch[2].padStart(2, "0");
      const yyyy = dmyMatch[3];
      return yyyy + "-" + mm + "-" + dd;
    }

    return cleaned;
  }

  function normalizeDepartment(raw) {
    const val = String(raw || "").trim();
    if (!val) return "الكيمياء الحيوية (Core Lab)";
    const lower = val.toLowerCase();
    if (lower.includes("hematology") || lower.includes("أمراض الدم") || lower.includes("امراض الدم")) {
      return "أمراض الدم (Hematology)";
    }
    if (lower.includes("blood bank") || lower.includes("بنك الدم")) {
      return "بنك الدم (Blood Bank)";
    }
    if (lower.includes("hormone") || lower.includes("immuno") || lower.includes("الهرمونات") || lower.includes("المناعة")) {
      return "الهرمونات والمناعة";
    }
    if (lower.includes("poct") || lower.includes("gas") || lower.includes("غازات الدم")) {
      return "غازات الدم (POCT)";
    }
    if (lower.includes("chemistry") || lower.includes("core lab") || lower.includes("الكيمياء")) {
      return "الكيمياء الحيوية (Core Lab)";
    }
    return val;
  }

  function isGenericSerial(serial) {
    const s = normalizeDigits(serial).trim().toLowerCase();
    return !s || s === "-" || s === "—" || s === "n/a" || s === "sn-lab";
  }

  function sortMaintenanceLogsNewestFirst(logs) {
    return logs.slice().sort(function (a, b) {
      const da = String(a.date || "");
      const db = String(b.date || "");
      if (da === db) return 0;
      return db.localeCompare(da);
    });
  }

  function mergeDevicesFromCsv(existingDevices, csvText, options) {
    const opts = options || {};
    const defaultTechnician = String(opts.defaultTechnician || "استيراد CSV").trim() || "استيراد CSV";
    const nowMs = typeof opts.nowMs === "number" ? opts.nowMs : Date.now();
    const rows = parseCsvRows(csvText);

    const cloned = Array.isArray(existingDevices)
      ? existingDevices.map(function (dev) {
          return Object.assign({}, dev, {
            maintenanceLogs: Array.isArray(dev.maintenanceLogs)
              ? dev.maintenanceLogs.map(function (entry) { return Object.assign({}, entry); })
              : []
          });
        })
      : [];

    if (rows.length === 0) {
      return {
        devices: cloned,
        addedDevices: 0,
        updatedDevices: 0,
        addedLogs: 0,
        skippedCount: 0,
        totalRowsProcessed: 0,
        previewRows: [],
        errors: ["الملف فارغ ولا يحتوي على بيانات أجهزة أو سجلات صيانة."]
      };
    }

    const headerMap = {};
    let headerHits = 0;
    rows[0].forEach(function (cell, idx) {
      const key = classifyDeviceHeader(cell);
      if (key && headerMap[key] === undefined) {
        headerMap[key] = idx;
        headerHits += 1;
      }
    });

    const hasHeader = headerHits >= 2;
    const rawDataRows = hasHeader ? rows.slice(1) : rows;

    if (rawDataRows.length === 0) {
      return {
        devices: cloned,
        addedDevices: 0,
        updatedDevices: 0,
        addedLogs: 0,
        skippedCount: 0,
        totalRowsProcessed: 0,
        previewRows: [],
        errors: ["الملف يحتوي على صف العناوين فقط دون صفوف بيانات."]
      };
    }

    const errors = [];
    let dataRows = rawDataRows;
    if (rawDataRows.length > MAX_IMPORT_ROWS) {
      errors.push("تم استيراد أول " + MAX_IMPORT_ROWS + " صف فقط لحماية أداء المتصفح.");
      dataRows = rawDataRows.slice(0, MAX_IMPORT_ROWS);
    }

    function colIdx(key, fallback) {
      if (hasHeader) {
        return headerMap[key] !== undefined ? headerMap[key] : null;
      }
      return fallback;
    }

    const touchedExistingIds = {};
    const newlyAddedIds = {};
    let addedDevices = 0;
    let addedLogs = 0;
    let skippedCount = 0;
    const previewRows = [];

    dataRows.forEach(function (cols, rowIdx) {
      function getCell(key, fallback) {
        const idx = colIdx(key, fallback);
        if (idx === null || idx < 0 || idx >= cols.length) return "";
        return String(cols[idx] == null ? "" : cols[idx]).trim();
      }

      const rawName = getCell("name", 0);
      const rawSerial = getCell("serial", 1);
      const rawDept = getCell("dept", 2);
      const rawSaturdayMaint = getCell("saturdayMaint", 3);
      const rawCalControl = getCell("calControl", 4);
      const rawMaintDate = hasHeader ? getCell("maintDate", -1) : getCell("maintDate", 5);
      const rawMaintType = hasHeader ? getCell("maintType", -1) : getCell("maintType", 6);
      const rawTechnician = hasHeader ? getCell("technician", -1) : getCell("technician", 7);
      const rawReagents = hasHeader ? getCell("reagents", -1) : getCell("reagents", 8);

      if (!rawName) {
        skippedCount += 1;
        errors.push("تم تجاهل الصف " + (rowIdx + (hasHeader ? 2 : 1)) + " لعدم وجود اسم الجهاز.");
        return;
      }

      const cleanSerial = rawSerial || "SN-LAB";
      const cleanDept = normalizeDepartment(rawDept);
      const cleanDate = normalizeMaintenanceDate(rawMaintDate);
      const cleanMaintType = rawMaintType || (cleanDate ? "صيانة دورية / تاريخية" : "صيانة يوم السبت");
      const cleanTechnician = rawTechnician || defaultTechnician;
      const cleanSummary = rawSaturdayMaint || (cleanDate ? "تم توثيق سجل صيانة تاريخي ✓" : "مجدولة ليوم السبت + تحضير كال جديد conCC");
      const cleanCalControl = rawCalControl || "تحضير كال جديد conCC + الكونترولات المعتمدة";

      const normSerialKey = normalizeDigits(cleanSerial).trim().toLowerCase();
      const normNameKey = rawName.trim().toLowerCase();

      let targetIdx = cloned.findIndex(function (dev) {
        if (!isGenericSerial(cleanSerial) && !isGenericSerial(dev.serial)) {
          if (normalizeDigits(dev.serial).trim().toLowerCase() === normSerialKey) return true;
        }
        return String(dev.name || "").trim().toLowerCase() === normNameKey;
      });

      let actionType = "updated";
      if (targetIdx < 0) {
        const newId = nowMs + rowIdx + 1;
        const newDev = {
          id: newId,
          name: rawName,
          serial: cleanSerial,
          dept: cleanDept,
          saturdayMaint: cleanDate ? (cleanSummary + " (" + cleanDate + ")") : cleanSummary,
          calControl: cleanCalControl,
          reagents: rawReagents || "",
          updatedBy: cleanTechnician,
          maintenanceLogs: []
        };
        cloned.unshift(newDev);
        newlyAddedIds[newId] = true;
        targetIdx = 0;
        addedDevices += 1;
        actionType = "added";
      } else {
        const existing = cloned[targetIdx];
        if (!newlyAddedIds[existing.id] && !touchedExistingIds[existing.id]) {
          touchedExistingIds[existing.id] = true;
        }
        if (rawSerial && isGenericSerial(existing.serial)) existing.serial = rawSerial;
        if (rawDept) existing.dept = cleanDept;
        if (rawCalControl) existing.calControl = rawCalControl;
        if (rawReagents) existing.reagents = rawReagents;
        if (rawSaturdayMaint) {
          existing.saturdayMaint = cleanDate ? (cleanSummary + " (" + cleanDate + ")") : cleanSummary;
        }
        if (rawTechnician) existing.updatedBy = cleanTechnician;
      }

      const targetDevice = cloned[targetIdx];
      if (!Array.isArray(targetDevice.maintenanceLogs)) {
        targetDevice.maintenanceLogs = [];
      }

      const shouldRecordLog = Boolean(cleanDate || rawMaintType || rawSaturdayMaint);
      let logAddedForRow = false;
      if (shouldRecordLog) {
        const logDate = cleanDate || new Date(nowMs).toISOString().slice(0, 10);
        const dedupeKey = [
          logDate.toLowerCase(),
          cleanMaintType.toLowerCase(),
          cleanSummary.toLowerCase()
        ].join("|");

        const alreadyExists = targetDevice.maintenanceLogs.some(function (entry) {
          const entryKey = [
            String(entry.date || "").toLowerCase(),
            String(entry.type || "").toLowerCase(),
            String(entry.summary || "").toLowerCase()
          ].join("|");
          return entryKey === dedupeKey;
        });

        if (!alreadyExists) {
          targetDevice.maintenanceLogs.push({
            id: "mlog_" + nowMs + "_" + rowIdx,
            date: logDate,
            type: cleanMaintType,
            summary: cleanSummary,
            technician: cleanTechnician,
            calControl: rawCalControl || ""
          });
          targetDevice.maintenanceLogs = sortMaintenanceLogsNewestFirst(targetDevice.maintenanceLogs);
          addedLogs += 1;
          logAddedForRow = true;

          // Keep latest maintenance summary synced to top card banner
          const latest = targetDevice.maintenanceLogs[0];
          if (latest) {
            targetDevice.saturdayMaint = latest.date
              ? (latest.summary + " (" + latest.date + ")")
              : latest.summary;
          }
        }
      }

      previewRows.push({
        name: targetDevice.name,
        serial: targetDevice.serial,
        dept: targetDevice.dept,
        date: cleanDate || "-",
        type: cleanMaintType,
        summary: cleanSummary,
        technician: cleanTechnician,
        action: actionType,
        logAdded: logAddedForRow
      });
    });

    const updatedDevices = Object.keys(touchedExistingIds).length;
    const totalRowsProcessed = previewRows.length;

    if (totalRowsProcessed === 0 && errors.length === 0) {
      errors.push("لم يتم العثور على صفوف صالحة لاستيراد الأجهزة أو سجلات الصيانة.");
    }

    return {
      devices: cloned,
      addedDevices: addedDevices,
      updatedDevices: updatedDevices,
      addedLogs: addedLogs,
      skippedCount: skippedCount,
      totalRowsProcessed: totalRowsProcessed,
      previewRows: previewRows,
      errors: errors
    };
  }

  function buildDeviceCsvTemplate() {
    const rows = [
      [
        "الجهاز",
        "الرقم التسلسلي",
        "القسم",
        "تاريخ الصيانة",
        "نوع الصيانة",
        "صيانة السبت الأسبوعية / ملاحظات الصيانة",
        "الكال والكونترول (conCC)",
        "الفني / المهندس",
        "المحاليل المرتبطة"
      ],
      [
        "Cobas c311",
        "SN-C311-01",
        "الكيمياء الحيوية (Core Lab)",
        "2026-03-07",
        "صيانة يوم السبت",
        "تنظيف الإبر والمجسات وفحص حوض التفاعل بنجاح ✓",
        "conCC Pass + PreciControl Multi 1&2",
        "جمال عسيري",
        "كواشف الكيمياء الحيوية"
      ],
      [
        "Cobas c311",
        "SN-C311-01",
        "الكيمياء الحيوية (Core Lab)",
        "2026-03-14",
        "صيانة يوم السبت",
        "صيانة أسبوعية كاملة ومعايرة المصباح الضوئي ✓",
        "conCC محضّر جديد + QC مقبول",
        "فيصل يحيى",
        "كواشف الكيمياء الحيوية"
      ],
      [
        "Alinity ci",
        "SN-ALN-CI-08",
        "الكيمياء الحيوية والهرمونات",
        "2026-03-14",
        "صيانة وقائية (PM)",
        "غسيل مسارات الكواشف والتحقق من دقة السحب ✓",
        "Troponin-I & TSH QC مقبول",
        "جمال عسيري",
        "محاليل Abbott Alinity ci"
      ]
    ];

    return "\uFEFF" + rows.map(function (r) {
      return r.map(function (cell) {
        return '"' + String(cell == null ? "" : cell).replace(/"/g, '""') + '"';
      }).join(",");
    }).join("\n");
  }

  function buildDeviceCsvConfirmationSummary(importResult) {
    const res = importResult || {};
    const newDevicesCount = Math.max(0, Number(res.addedDevices) || 0);
    const existingUpdatesCount = Math.max(0, Number(res.updatedDevices) || 0);
    const addedLogsCount = Math.max(0, Number(res.addedLogs) || 0);
    const skippedCount = Math.max(0, Number(res.skippedCount) || 0);
    const totalRowsProcessed = Math.max(0, Number(res.totalRowsProcessed) || 0);
    const canConfirm = totalRowsProcessed > 0 && (newDevicesCount > 0 || existingUpdatesCount > 0 || addedLogsCount > 0);

    let detailText = "";
    if (!canConfirm) {
      detailText = "لا توجد تعديلات أو أجهزة جديدة صالحة للاعتماد في هذه الجلسة.";
    } else if (newDevicesCount > 0 && existingUpdatesCount > 0) {
      detailText =
        "سيتم إضافة (" + newDevicesCount + ") جهاز جديد وتحديث (" + existingUpdatesCount + ") جهاز قائم مع دمج (" + addedLogsCount + ") سجل صيانة تاريخي.";
    } else if (newDevicesCount > 0) {
      detailText =
        "سيتم إضافة (" + newDevicesCount + ") جهاز جديد إلى سجل المختبر مع (" + addedLogsCount + ") سجل صيانة تاريخي دون تعديل أي أجهزة قائمة.";
    } else {
      detailText =
        "سيتم تحديث بيانات (" + existingUpdatesCount + ") جهاز قائم وإضافة (" + addedLogsCount + ") سجل صيانة تاريخي دون إنشاء أجهزة جديدة.";
    }

    return {
      canConfirm: canConfirm,
      headline: "هل أنت متأكد من اعتماد استيراد الأجهزة وسجلات الصيانة؟",
      detailText: detailText,
      newDevicesCount: newDevicesCount,
      existingUpdatesCount: existingUpdatesCount,
      addedLogsCount: addedLogsCount,
      skippedCount: skippedCount,
      totalRowsProcessed: totalRowsProcessed
    };
  }

  globalScope.TechnoLabDeviceCsvImport = {
    normalizeDigits: normalizeDigits,
    detectCsvDelimiter: detectCsvDelimiter,
    parseCsvRows: parseCsvRows,
    normalizeMaintenanceDate: normalizeMaintenanceDate,
    normalizeDepartment: normalizeDepartment,
    mergeDevicesFromCsv: mergeDevicesFromCsv,
    buildDeviceCsvTemplate: buildDeviceCsvTemplate,
    buildDeviceCsvConfirmationSummary: buildDeviceCsvConfirmationSummary
  };
})(typeof window !== "undefined" ? window : globalThis);
