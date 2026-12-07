(function (globalScope) {
  function evaluateWestgardSeries(currentResult, mean, sd, previousResults) {
    var cur = Number(currentResult);
    var m = Number(mean);
    var s = Number(sd);
    if (!Number.isFinite(cur) || !Number.isFinite(m) || !Number.isFinite(s) || s <= 0) {
      return {
        status: "WARNING",
        zScore: 0,
        zScoreLabel: "0.00 SD",
        violatedRules: [],
        warningRules: ["INVALID_SD"],
        summaryAr: "قيمة الانحراف المعياري (SD) يجب أن تكون أكبر من صفر لتطبيق قواعد Westgard.",
        actionRequiredAr: "أدخل Mean و SD صحيحين من نشرة الكونترول."
      };
    }

    var prev = Array.isArray(previousResults) ? previousResults.map(Number).filter(Number.isFinite) : [];
    var series = [cur].concat(prev);
    var zSeries = series.map(function (v) { return (v - m) / s; });
    var z0 = zSeries[0];
    var roundedZ = Number(z0.toFixed(2));
    var zScoreLabel = (roundedZ >= 0 ? "+" : "") + roundedZ.toFixed(2) + " SD";

    var violated = [];
    var warnings = [];

    if (Math.abs(z0) > 3) violated.push("1_3s");
    if (zSeries.length >= 2) {
      var z1 = zSeries[1];
      if ((z0 > 2 && z1 > 2) || (z0 < -2 && z1 < -2)) violated.push("2_2s");
      if (Math.abs(z0 - z1) > 4 && z0 * z1 < 0) violated.push("R_4s");
    }
    if (zSeries.length >= 4) {
      var f4 = zSeries.slice(0, 4);
      if (f4.every(function (z) { return z > 1; }) || f4.every(function (z) { return z < -1; })) {
        violated.push("4_1s");
      }
    }
    if (zSeries.length >= 10) {
      var f10 = zSeries.slice(0, 10);
      if (f10.every(function (z) { return z > 0; }) || f10.every(function (z) { return z < 0; })) {
        violated.push("10_x");
      }
    }
    if (Math.abs(z0) > 2 && violated.length === 0) {
      warnings.push("1_2s");
    }

    if (violated.length > 0) {
      return {
        status: "REJECT",
        zScore: roundedZ,
        zScoreLabel: zScoreLabel,
        violatedRules: violated,
        warningRules: warnings,
        summaryAr: "❌ رفض الكونترول (Westgard Reject: " + violated.join(" + ") + ") — SDI: " + zScoreLabel,
        actionRequiredAr: "أوقف إخراج نتائج المرضى فوراً، أعد تحضير الكونترول، افحص المعايرة (Calibration) والكارتلج ووثق CAPA."
      };
    }

    if (warnings.length > 0) {
      return {
        status: "WARNING",
        zScore: roundedZ,
        zScoreLabel: zScoreLabel,
        violatedRules: violated,
        warningRules: warnings,
        summaryAr: "⚠️ تحذير Westgard (" + warnings.join(", ") + ") — تجاوز ±2SD (SDI: " + zScoreLabel + ")",
        actionRequiredAr: "راقب القراءة القادمة وتأكد من عدم تحقق قاعدة 2_2s أو R_4s قبل اعتماد المرضى."
      };
    }

    return {
      status: "ACCEPT",
      zScore: roundedZ,
      zScoreLabel: zScoreLabel,
      violatedRules: violated,
      warningRules: warnings,
      summaryAr: "✅ مقبول وفق Westgard (In Control) — SDI: " + zScoreLabel,
      actionRequiredAr: "النتائج ضمن النطاق المعتمد (±2SD) — جاهز للاعتماد."
    };
  }

  globalScope.evaluateWestgardSeries = evaluateWestgardSeries;
})(typeof window !== "undefined" ? window : globalThis);
