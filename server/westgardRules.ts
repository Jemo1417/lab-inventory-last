export type WestgardStatus = "ACCEPT" | "WARNING" | "REJECT";

export interface WestgardEvaluation {
  status: WestgardStatus;
  zScore: number;
  zScoreLabel: string;
  violatedRules: string[];
  warningRules: string[];
  summaryAr: string;
  actionRequiredAr: string;
}

export function evaluateWestgardSeries(
  currentResult: number,
  mean: number,
  sd: number,
  previousResults: number[] = []
): WestgardEvaluation {
  if (!Number.isFinite(currentResult) || !Number.isFinite(mean) || !Number.isFinite(sd) || sd <= 0) {
    return {
      status: "WARNING",
      zScore: 0,
      zScoreLabel: "0.00 SD",
      violatedRules: [],
      warningRules: ["INVALID_SD"],
      summaryAr: "قيمة الانحراف المعياري (SD) يجب أن تكون أكبر من صفر لتطبيق قواعد Westgard.",
      actionRequiredAr: "أدخل Mean و SD صحيحين من نشرة الكونترول.",
    };
  }

  const series = [currentResult, ...previousResults.filter((n) => Number.isFinite(n))];
  const zSeries = series.map((val) => (val - mean) / sd);
  const z0 = zSeries[0];
  const roundedZ = Number(z0.toFixed(2));
  const zScoreLabel = `${roundedZ >= 0 ? "+" : ""}${roundedZ.toFixed(2)} SD`;

  const violatedRules: string[] = [];
  const warningRules: string[] = [];

  // 1_3s: Single control value exceeds ±3SD (Random error)
  if (Math.abs(z0) > 3) {
    violatedRules.push("1_3s");
  }

  // 2_2s: Two consecutive control values exceed +2SD or -2SD on the same side (Systematic error)
  if (zSeries.length >= 2) {
    const z1 = zSeries[1];
    if ((z0 > 2 && z1 > 2) || (z0 < -2 && z1 < -2)) {
      violatedRules.push("2_2s");
    }
    // R_4s: Range between two consecutive points exceeds 4SD (one > +2SD and one < -2SD or diff > 4)
    if (Math.abs(z0 - z1) > 4 && z0 * z1 < 0) {
      violatedRules.push("R_4s");
    }
  }

  // 4_1s: Four consecutive control values exceed +1SD or -1SD on the same side
  if (zSeries.length >= 4) {
    const first4 = zSeries.slice(0, 4);
    if (first4.every((z) => z > 1) || first4.every((z) => z < -1)) {
      violatedRules.push("4_1s");
    }
  }

  // 10_x: Ten consecutive control values fall on the same side of the Mean
  if (zSeries.length >= 10) {
    const first10 = zSeries.slice(0, 10);
    if (first10.every((z) => z > 0) || first10.every((z) => z < 0)) {
      violatedRules.push("10_x");
    }
  }

  // 1_2s: Warning rule when |z| > 2 without a rejection violation
  if (Math.abs(z0) > 2 && violatedRules.length === 0) {
    warningRules.push("1_2s");
  }

  if (violatedRules.length > 0) {
    return {
      status: "REJECT",
      zScore: roundedZ,
      zScoreLabel,
      violatedRules,
      warningRules,
      summaryAr: `❌ رفض الكونترول (Westgard Reject: ${violatedRules.join(" + ")}) — SDI: ${zScoreLabel}`,
      actionRequiredAr:
        "أوقف إخراج نتائج المرضى فوراً، أعد تحضير الكونترول، افحص المعايرة (Calibration) والكارتلج ووثق CAPA.",
    };
  }

  if (warningRules.length > 0) {
    return {
      status: "WARNING",
      zScore: roundedZ,
      zScoreLabel,
      violatedRules,
      warningRules,
      summaryAr: `⚠️ تحذير Westgard (${warningRules.join(", ")}) — تجاوز ±2SD (SDI: ${zScoreLabel})`,
      actionRequiredAr:
        "راقب القراءة القادمة وتأكد من عدم تحقق قاعدة 2_2s أو R_4s قبل اعتماد المرضى.",
    };
  }

  return {
    status: "ACCEPT",
    zScore: roundedZ,
    zScoreLabel,
    violatedRules,
    warningRules,
    summaryAr: `✅ مقبول وفق Westgard (In Control) — SDI: ${zScoreLabel}`,
    actionRequiredAr: "النتائج ضمن النطاق المعتمد (±2SD) — جاهز للاعتماد.",
  };
}
