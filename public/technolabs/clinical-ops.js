(function (global) {
  function getLabQty(item) {
    return (Number(item?.lab_boxes || 0) * (Number(item?.pack_size || 1) || 1)) + Number(item?.lab_carts || 0);
  }
  function getWhQty(item) {
    return (Number(item?.wh_boxes || 0) * (Number(item?.pack_size || 1) || 1)) + Number(item?.wh_carts || 0);
  }
  function parseIsoDayMs(dateStr) {
    const s = String(dateStr || "").trim();
    if (!s) return null;
    const d = new Date(s + (s.length === 10 ? "T00:00:00Z" : ""));
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }
  function toLatinTemp(val) {
    return String(val || "")
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .replace(/[−–—]/g, "-");
  }

  function rankInventoryLotsFefo(inventory, queryOrItem, nowDate = new Date()) {
    const todayMidnight = Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate());
    const targetName =
      typeof queryOrItem === "string" ? queryOrItem.trim().toLowerCase() : String(queryOrItem?.name || "").trim().toLowerCase();
    const targetBarcode =
      typeof queryOrItem === "string" ? queryOrItem.trim().toLowerCase() : String(queryOrItem?.barcode || "").trim().toLowerCase();
    const shortTargetName = targetName.split("(")[0].trim();

    const matching = (inventory || []).filter((item) => {
      const n = String(item.name || "").trim().toLowerCase();
      const b = String(item.barcode || "").trim().toLowerCase();
      if (targetBarcode && b && b === targetBarcode) return true;
      if (shortTargetName && n.includes(shortTargetName)) return true;
      return false;
    });

    return matching
      .map((item) => {
        const expMs = parseIsoDayMs(item.expiry);
        const isExpired = expMs !== null ? expMs < todayMidnight : false;
        const daysUntilExpiry = expMs !== null ? Math.ceil((expMs - todayMidnight) / (1000 * 3600 * 24)) : 99999;
        return {
          item,
          labQty: getLabQty(item),
          whQty: getWhQty(item),
          expMs: expMs ?? Number.MAX_SAFE_INTEGER,
          isExpired,
          daysUntilExpiry,
        };
      })
      .sort((a, b) => {
        if (a.isExpired !== b.isExpired) return a.isExpired ? 1 : -1;
        return a.expMs - b.expMs;
      });
  }

  function pickBestLotForDispense(inventory, targetItem, nowDate = new Date()) {
    const ranked = rankInventoryLotsFefo(inventory, targetItem, nowDate);
    const validWithLabStock = ranked.filter((r) => !r.isExpired && r.labQty > 0);
    const best = validWithLabStock[0] || ranked.find((r) => r.labQty > 0) || ranked[0] || null;
    if (!best) {
      return { bestLot: null, isUsingOldestLot: true, newerLotWarningAr: "", rankedLots: ranked };
    }
    const targetExp = parseIsoDayMs(targetItem?.expiry) ?? Number.MAX_SAFE_INTEGER;
    const bestIsOlder = String(best.item.id) !== String(targetItem?.id) && best.expMs < targetExp;
    const newerLotWarningAr = bestIsOlder
      ? `⚠️ تنبيه FEFO: التشغيلة الأقدم (${best.item.lot || "-"} — صلاحية ${best.item.expiry || "-"}) متوفرة في المختبر (${best.labQty} كارتلج) ويُفضّل صرفها أولاً.`
      : "";
    return {
      bestLot: best.item,
      isUsingOldestLot: !bestIsOlder,
      newerLotWarningAr,
      rankedLots: ranked,
    };
  }

  function buildLeveyJenningsSeries(workflows, testName, fallbackMean = 100, fallbackSd = 2) {
    const cleanName = String(testName || "").trim();
    const filtered = (workflows || [])
      .filter((w) => !cleanName || cleanName === "ALL" || String(w.testName || "").toLowerCase() === cleanName.toLowerCase())
      .slice(0, 30)
      .reverse();

    const refMean = filtered[0]?.mean && Number.isFinite(Number(filtered[0].mean)) ? Number(filtered[0].mean) : fallbackMean;
    const refSd = filtered[0]?.sd && Number(filtered[0].sd) > 0 ? Number(filtered[0].sd) : fallbackSd;

    let outOfControlCount = 0;
    let warningCount = 0;
    let maxConsecutiveSameSide = 0;
    let curSide = 0;
    let curRun = 0;

    const points = filtered.map((w, idx) => {
      const m = Number(w.mean) || refMean;
      const s = Number(w.sd) > 0 ? Number(w.sd) : refSd;
      const val = Number(w.result);
      const z = Number.isFinite(val) && s > 0 ? Number(((val - m) / s).toFixed(2)) : 0;
      const absZ = Math.abs(z);
      let zone = "PASS";
      if (absZ > 3 || w.westgardStatus === "REJECT") {
        zone = "REJECT";
        outOfControlCount++;
      } else if (absZ > 2 || w.westgardStatus === "WARNING") {
        zone = "WARN";
        warningCount++;
      }
      const side = z > 0 ? 1 : z < 0 ? -1 : 0;
      if (side !== 0 && side === curSide) curRun++;
      else {
        curSide = side;
        curRun = side === 0 ? 0 : 1;
      }
      if (curRun > maxConsecutiveSameSide) maxConsecutiveSameSide = curRun;

      return {
        index: idx + 1,
        label: String(w.timestamp || `#${idx + 1}`).slice(0, 16),
        result: val,
        mean: m,
        sd: s,
        zScore: z,
        zone,
        westgardStatus: w.westgardStatus || (zone === "REJECT" ? "REJECT" : zone === "WARN" ? "WARNING" : "ACCEPT"),
        rules: Array.isArray(w.westgardRules) ? w.westgardRules : [],
      };
    });

    return { testName: cleanName || "ALL", mean: refMean, sd: refSd, points, outOfControlCount, warningCount, maxConsecutiveSameSide };
  }

  function evaluateStatSampleStatus(sample, nowMs = Date.now()) {
    const targetMin = Number(sample?.targetMin) > 0 ? Number(sample.targetMin) : 45;
    let elapsedMin = Number(sample?.elapsedMin) || 0;
    let elapsedSec = Math.round(elapsedMin * 60);

    if (typeof sample?.createdAtMs === "number" && Number.isFinite(sample.createdAtMs)) {
      elapsedSec = Math.max(0, Math.floor((nowMs - sample.createdAtMs) / 1000));
      elapsedMin = Number((elapsedSec / 60).toFixed(1));
    }

    const remainingSec = Math.max(0, targetMin * 60 - elapsedSec);
    const remainingMin = Number((remainingSec / 60).toFixed(1));
    const pct = Math.min(100, Math.round((elapsedSec / (targetMin * 60)) * 100));

    let tier = "ON_TRACK";
    let statusLabelAr = `ضمن الوقت الآمن (متبقي ${Math.ceil(remainingMin)} د) 🟢`;
    if (elapsedSec > targetMin * 60) {
      tier = "OVERDUE";
      const overMin = Math.ceil((elapsedSec - targetMin * 60) / 60);
      statusLabelAr = `متأخر عن الهدف بـ ${overMin} دقيقة! 🚨`;
    } else if (elapsedSec >= 35 * 60) {
      tier = "WARNING";
      statusLabelAr = `تنبيه اقتراب المهلة (${Math.ceil(remainingMin)} د متبقية) ⚠️`;
    }
    return { elapsedMin, elapsedSec, remainingMin, remainingSec, targetMin, pct, tier, statusLabelAr };
  }

  function evaluateOnBoardStability(vial, nowDate = new Date()) {
    const stabilityDays = Math.max(1, Number(vial?.stabilityDays) || 28);
    const openedMs = parseIsoDayMs(vial?.openedAt);
    const todayMidnight = Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate());
    if (openedMs === null) {
      return { daysElapsed: 0, remainingDays: stabilityDays, pctRemaining: 100, status: "ACTIVE", labelAr: `صالح (${stabilityDays} يوم)` };
    }
    const daysElapsed = Math.max(0, Math.floor((todayMidnight - openedMs) / (1000 * 3600 * 24)));
    const remainingDays = stabilityDays - daysElapsed;
    const pctRemaining = Math.max(0, Math.min(100, Math.round((remainingDays / stabilityDays) * 100)));

    if (remainingDays <= 0) {
      return { daysElapsed, remainingDays: 0, pctRemaining: 0, status: "EXPIRED", labelAr: `منتهي الثبات على الجهاز (مضى ${daysElapsed} يوم) 🚨` };
    }
    if (remainingDays <= 3) {
      return { daysElapsed, remainingDays, pctRemaining, status: "EXPIRING_SOON", labelAr: `قارب انتهاء الثبات (متبقي ${remainingDays} أيام) ⚠️` };
    }
    return { daysElapsed, remainingDays, pctRemaining, status: "ACTIVE", labelAr: `ثابت على الجهاز (متبقي ${remainingDays} يوم ✓)` };
  }

  function classifyBloodUnits(units, nowDate = new Date()) {
    const todayMidnight = Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate());
    let expiringSoonCount = 0;
    let expiredCount = 0;
    let compatibleCount = 0;
    const byAboRh = {};

    const classified = (units || []).map((u) => {
      const expMs = parseIsoDayMs(u.expiry);
      const daysLeft = expMs !== null ? Math.ceil((expMs - todayMidnight) / (1000 * 3600 * 24)) : 99;
      let urgency = "SAFE";
      if (daysLeft < 0) {
        urgency = "EXPIRED";
        expiredCount++;
      } else if (daysLeft <= 5) {
        urgency = "URGENT_5D";
        expiringSoonCount++;
      }
      const groupKey = String(u.aboRh || "Unknown").trim();
      byAboRh[groupKey] = (byAboRh[groupKey] || 0) + 1;
      if (String(u.crossmatchStatus || "").toLowerCase().includes("compatible")) {
        compatibleCount++;
      }
      return { ...u, daysLeft, urgency };
    });

    return { totalUnits: classified.length, expiringSoonCount, expiredCount, compatibleCount, byAboRh, classified };
  }

  function calculateKitUsageMetrics(inventory, dispenseHistory, reportedTestsByName = {}, qcRepeatCountsByName = {}) {
    let totalExpectedTests = 0;
    let totalReportedTests = 0;
    let totalQcRepeats = 0;

    const perItem = (inventory || []).map((item) => {
      const testsPerKit = Math.max(1, Number(item.tests_per_kit) || 100);
      const dispensedCarts = (dispenseHistory || [])
        .filter(
          (d) =>
            (d.itemId !== undefined && String(d.itemId) === String(item.id)) ||
            (d.barcode && item.barcode && d.barcode === item.barcode) ||
            (d.name && d.name === item.name)
        )
        .reduce((acc, d) => acc + Math.max(1, Number(d.qty) || 1), 0);

      const expectedTests = dispensedCarts * testsPerKit;
      const reportedTests = Number(reportedTestsByName[item.name] || 0);
      const qcRepeats = Number(qcRepeatCountsByName[item.name] || 0);
      const effectiveUsed = reportedTests + qcRepeats;
      const utilizationPct = expectedTests > 0 ? Math.min(100, Math.round((reportedTests / expectedTests) * 100)) : 0;
      const wasteTests = Math.max(0, expectedTests - effectiveUsed);
      const wastePct = expectedTests > 0 ? Math.round((wasteTests / expectedTests) * 100) : 0;

      totalExpectedTests += expectedTests;
      totalReportedTests += reportedTests;
      totalQcRepeats += qcRepeats;

      return { id: item.id, name: item.name, dispensedCarts, testsPerKit, expectedTests, reportedTests, qcRepeats, utilizationPct, wasteTests, wastePct };
    });

    const overallUtilizationPct = totalExpectedTests > 0 ? Math.min(100, Math.round((totalReportedTests / totalExpectedTests) * 100)) : 0;
    const overallWastePct =
      totalExpectedTests > 0
        ? Math.max(0, Math.round(((totalExpectedTests - (totalReportedTests + totalQcRepeats)) / totalExpectedTests) * 100))
        : 0;

    return { totalExpectedTests, totalReportedTests, totalQcRepeats, overallUtilizationPct, overallWastePct, perItem };
  }

  function evaluateFridgeTempRange(fridgeName, rangeStr, tempStr) {
    const numMatch = toLatinTemp(tempStr).match(/-?\d+(\.\d+)?/);
    if (!numMatch) {
      return { valueC: null, minC: null, maxC: null, inRange: true, severity: "OK", reasonAr: "تعذر استخراج رقم درجة الحرارة" };
    }
    const valueC = parseFloat(numMatch[0]);
    const cleanRange = toLatinTemp(rangeStr);

    if (/أقل|<|<=|under|below/i.test(cleanRange)) {
      const boundMatch = cleanRange.match(/-?\d+(\.\d+)?/);
      const maxC = boundMatch ? parseFloat(boundMatch[0]) : -20;
      const inRange = valueC <= maxC;
      return {
        valueC,
        minC: null,
        maxC,
        inRange,
        severity: inRange ? "OK" : "CRITICAL",
        reasonAr: inRange ? `ضمن النطاق الآمن (≤ ${maxC}°C)` : `انحراف حراري حرج في ${fridgeName}: القراءة ${valueC}°C تجاوزت الحد الأقصى ${maxC}°C!`,
      };
    }

    const bounds = cleanRange.match(/-?\d+(\.\d+)?/g);
    if (bounds && bounds.length >= 2) {
      const a = parseFloat(bounds[0]);
      const b = parseFloat(bounds[1]);
      const minC = Math.min(a, b);
      const maxC = Math.max(a, b);
      const inRange = valueC >= minC && valueC <= maxC;
      return {
        valueC,
        minC,
        maxC,
        inRange,
        severity: inRange ? "OK" : "CRITICAL",
        reasonAr: inRange
          ? `ضمن النطاق الآمن (${minC}°C إلى ${maxC}°C)`
          : `انحراف حراري حرج في ${fridgeName}: القراءة ${valueC}°C خارج النطاق (${minC}°C إلى ${maxC}°C)!`,
      };
    }

    const inRange = valueC >= 2 && valueC <= 8;
    return {
      valueC,
      minC: 2,
      maxC: 8,
      inRange,
      severity: inRange ? "OK" : "CRITICAL",
      reasonAr: inRange ? "ضمن النطاق القياسي (2°C - 8°C)" : `انحراف حراري: ${valueC}°C خارج (2°C - 8°C)`,
    };
  }

  function evaluateCompetencyRecord(elements, dueDate, nowDate = new Date()) {
    const keys = [
      "directObservation",
      "recordReview",
      "ptBlindSamples",
      "writtenKnowledge",
      "preventiveMaint",
      "safetyCompliance",
    ];
    const completedCount = keys.filter((k) => Boolean(elements && elements[k])).length;
    const pct = Math.round((completedCount / 6) * 100);
    const dueMs = parseIsoDayMs(dueDate);
    const todayMidnight = Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate());
    const daysLeft = dueMs !== null ? Math.ceil((dueMs - todayMidnight) / (1000 * 3600 * 24)) : 999;
    return {
      completedCount,
      totalElements: 6,
      pct,
      daysLeft,
      isExpired: daysLeft < 0,
      isExpiringSoon: daysLeft >= 0 && daysLeft <= 30,
      isComplete: completedCount === 6,
    };
  }

  global.TechnoLabClinicalOps = {
    rankInventoryLotsFefo,
    pickBestLotForDispense,
    buildLeveyJenningsSeries,
    evaluateStatSampleStatus,
    evaluateOnBoardStability,
    classifyBloodUnits,
    calculateKitUsageMetrics,
    evaluateFridgeTempRange,
    evaluateCompetencyRecord,
  };
})(typeof window !== "undefined" ? window : globalThis);
