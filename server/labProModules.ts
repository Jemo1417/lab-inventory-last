import { evaluateWestgardSeries } from "./westgardRules.ts";

export interface EqaSubmissionInput {
  id?: string;
  program: string;
  cycle: string;
  analyte: string;
  method?: string;
  labValue: number;
  peerMean: number;
  peerSd: number;
  dueDate?: string;
  submittedBy?: string;
  submittedAt?: string;
}

export interface EqaEvaluatedRecord extends EqaSubmissionInput {
  id: string;
  sdi: number;
  absSdi: number;
  status: "ACCEPTABLE" | "REVIEW" | "UNACCEPTABLE";
  statusLabelAr: string;
  requiresCapa: boolean;
  submittedAt: string;
}

export interface StaffCompetencyInput {
  id?: number | string;
  name: string;
  emp_id?: string;
  section?: string;
  scfhsLicenseNo?: string;
  scfhsExpiry?: string;
  competencyDevices?: string[];
  lastAssessmentDate?: string;
  nextAssessmentDate?: string;
}

export interface StaffCompetencyStatus {
  empName: string;
  empId: string;
  section: string;
  scfhsLicenseNo: string;
  scfhsExpiry: string;
  daysToLicenseExpiry: number | null;
  licenseTier: "VALID" | "EXPIRING_90D" | "EXPIRING_30D" | "EXPIRED" | "MISSING";
  competencyDevices: string[];
  nextAssessmentDate: string;
  daysToAssessment: number | null;
  assessmentTier: "CURRENT" | "DUE_SOON" | "OVERDUE" | "UNSCHEDULED";
  requiresAlert: boolean;
  summaryAr: string;
}

export interface CriticalEscalationItem {
  id: number | string;
  kind?: "CRITICAL_VALUE" | "FRIDGE_ALERT";
  patient?: string;
  test?: string;
  value?: string;
  fridgeName?: string;
  createdAtMs?: number;
  slaMinutes?: number;
  acknowledgedAt?: string;
  escalatedAt?: string;
}

export interface CriticalSlaEvaluation {
  id: number | string;
  elapsedSec: number;
  remainingSec: number;
  countdownLabel: string;
  tier: "ACKNOWLEDGED" | "ON_TRACK" | "URGENT_5M" | "OVERDUE";
  shouldEscalateNow: boolean;
}

export interface InstrumentImportRow {
  format: "HL7" | "CSV";
  testName: string;
  deviceName: string;
  lot: string;
  result: number;
  mean: number;
  sd: number;
  performedTests: number;
  qcRepeats: number;
  tatMinutes: number | null;
  westgardStatus: string;
  westgardRules: string[];
  timestamp: string;
}

function parseIsoDateMs(dateStr?: string): number | null {
  const s = String(dateStr || "").trim();
  if (!s) return null;
  const d = new Date(s + (s.length === 10 ? "T00:00:00Z" : ""));
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

function escapeHtml(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * 1. EQA / PT SDI Evaluation & Auto-CAPA Builder (CAP / Bio-Rad EQAS / CBAHI)
 */
export function evaluateEqaSubmission(
  input: EqaSubmissionInput,
  nowDate: Date = new Date()
): EqaEvaluatedRecord {
  const sd = Math.abs(Number(input.peerSd)) > 0 ? Math.abs(Number(input.peerSd)) : 1;
  const sdi = Number(((Number(input.labValue) - Number(input.peerMean)) / sd).toFixed(2));
  const absSdi = Math.abs(sdi);

  let status: EqaEvaluatedRecord["status"] = "ACCEPTABLE";
  let statusLabelAr = `مقبول (SDI: ${sdi >= 0 ? "+" : ""}${sdi}) ✅`;
  if (absSdi > 2.0) {
    status = "UNACCEPTABLE";
    statusLabelAr = `مرفوض خارج حدود القبول (SDI: ${sdi >= 0 ? "+" : ""}${sdi}) 🚨`;
  } else if (absSdi > 1.5) {
    status = "REVIEW";
    statusLabelAr = `تحذير مراجعة أداء (SDI: ${sdi >= 0 ? "+" : ""}${sdi}) ⚠️`;
  }

  return {
    ...input,
    id: input.id || `EQA_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    sdi,
    absSdi,
    status,
    statusLabelAr,
    requiresCapa: status === "UNACCEPTABLE",
    submittedAt: input.submittedAt || nowDate.toISOString(),
  };
}

export function buildAutoCapaFromEqa(
  eqa: EqaEvaluatedRecord,
  existingCapas: Array<{ linkedEqaId?: string }> = []
) {
  if (!eqa.requiresCapa) return null;
  if (existingCapas.some((c) => c.linkedEqaId === eqa.id)) return null;

  return {
    id: Date.now() + Math.floor(Math.random() * 1000),
    linkedEqaId: eqa.id,
    date: String(eqa.submittedAt || new Date().toISOString()).slice(0, 10),
    type: `إخفاق كفاءة خارجية (EQA/PT): ${eqa.analyte} (${eqa.program} - ${eqa.cycle})`,
    desc: `نتيجة المختبر (${eqa.labValue}) انحرفت عن متوسط المجموعة المناظرة (${eqa.peerMean} ± ${eqa.peerSd}) بمقدار SDI = ${eqa.sdi}.`,
    rca: "مراجعة معايرة الجهاز، كفاءة الكاشف والتشغيلة، ظروف حفظ عينة EQA، وخطوات التحضير قبل الإبلاغ.",
    capa: "إعادة فحص العينة الاحتياطية (إن وجدت)، إعادة المعايرة والتحقق بالكونترول الداخلي (Level 1 & 2)، وتوثيق التصحيح لاعتماد المشرف.",
    owner: eqa.submittedBy || "مشرف الجودة",
    status: "مفتوح (EQA CAPA التلقائي) 🚨",
  };
}

/**
 * 2. Critical Value & Cold-Chain Read-Back SLA Countdown & Escalation
 */
export function evaluateCriticalSlaStatus(
  item: CriticalEscalationItem,
  nowMs: number = Date.now()
): CriticalSlaEvaluation {
  if (item.acknowledgedAt) {
    return {
      id: item.id,
      elapsedSec: 0,
      remainingSec: 0,
      countdownLabel: "تم التوثيق ✓",
      tier: "ACKNOWLEDGED",
      shouldEscalateNow: false,
    };
  }

  const slaMin = Math.max(1, Number(item.slaMinutes) || (item.kind === "FRIDGE_ALERT" ? 30 : 15));
  const createdMs = Number(item.createdAtMs);
  if (!Number.isFinite(createdMs) || createdMs <= 0) {
    return {
      id: item.id,
      elapsedSec: 0,
      remainingSec: slaMin * 60,
      countdownLabel: `${String(slaMin).padStart(2, "0")}:00`,
      tier: "ON_TRACK",
      shouldEscalateNow: false,
    };
  }

  const elapsedSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  const totalSlaSec = slaMin * 60;
  const remainingSec = Math.max(0, totalSlaSec - elapsedSec);
  const mm = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const ss = String(remainingSec % 60).padStart(2, "0");

  if (elapsedSec > totalSlaSec) {
    const overMin = Math.ceil((elapsedSec - totalSlaSec) / 60);
    return {
      id: item.id,
      elapsedSec,
      remainingSec: 0,
      countdownLabel: `متأخر +${overMin} د 🚨`,
      tier: "OVERDUE",
      shouldEscalateNow: !item.escalatedAt,
    };
  }

  if (remainingSec <= 300) {
    return {
      id: item.id,
      elapsedSec,
      remainingSec,
      countdownLabel: `${mm}:${ss} ⚠️`,
      tier: "URGENT_5M",
      shouldEscalateNow: false,
    };
  }

  return {
    id: item.id,
    elapsedSec,
    remainingSec,
    countdownLabel: `${mm}:${ss}`,
    tier: "ON_TRACK",
    shouldEscalateNow: false,
  };
}

/**
 * 3. Staff SCFHS License & Annual Device Competency Tracker (CAP GEN.55500)
 */
export function evaluateStaffCompetencies(
  staffList: StaffCompetencyInput[],
  nowDate: Date = new Date()
): {
  records: StaffCompetencyStatus[];
  expiredLicenses: number;
  expiringSoonLicenses: number;
  overdueAssessments: number;
} {
  const todayMidnight = Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate());
  let expiredLicenses = 0;
  let expiringSoonLicenses = 0;
  let overdueAssessments = 0;

  const records: StaffCompetencyStatus[] = (staffList || []).map((s) => {
    const expMs = parseIsoDateMs(s.scfhsExpiry);
    const daysToLicenseExpiry =
      expMs !== null ? Math.ceil((expMs - todayMidnight) / (1000 * 3600 * 24)) : null;

    let licenseTier: StaffCompetencyStatus["licenseTier"] = "MISSING";
    if (daysToLicenseExpiry !== null) {
      if (daysToLicenseExpiry < 0) {
        licenseTier = "EXPIRED";
        expiredLicenses++;
      } else if (daysToLicenseExpiry <= 30) {
        licenseTier = "EXPIRING_30D";
        expiringSoonLicenses++;
      } else if (daysToLicenseExpiry <= 90) {
        licenseTier = "EXPIRING_90D";
        expiringSoonLicenses++;
      } else {
        licenseTier = "VALID";
      }
    }

    const assessMs = parseIsoDateMs(s.nextAssessmentDate);
    const daysToAssessment =
      assessMs !== null ? Math.ceil((assessMs - todayMidnight) / (1000 * 3600 * 24)) : null;

    let assessmentTier: StaffCompetencyStatus["assessmentTier"] = "UNSCHEDULED";
    if (daysToAssessment !== null) {
      if (daysToAssessment < 0) {
        assessmentTier = "OVERDUE";
        overdueAssessments++;
      } else if (daysToAssessment <= 30) {
        assessmentTier = "DUE_SOON";
      } else {
        assessmentTier = "CURRENT";
      }
    }

    const requiresAlert =
      licenseTier === "EXPIRED" ||
      licenseTier === "EXPIRING_30D" ||
      assessmentTier === "OVERDUE";

    const licMsg =
      licenseTier === "EXPIRED"
        ? "بطاقة الهيئة منتهية 🚨"
        : licenseTier === "EXPIRING_30D"
        ? `تنتهي البطاقة خلال ${daysToLicenseExpiry} يوم ⚠️`
        : licenseTier === "EXPIRING_90D"
        ? `تجديد الهيئة خلال ${daysToLicenseExpiry} يوم`
        : licenseTier === "VALID"
        ? "التصنيف المهني ساري ✓"
        : "غير مسجل";

    return {
      empName: s.name,
      empId: String(s.emp_id || "-"),
      section: s.section || "المختبر",
      scfhsLicenseNo: s.scfhsLicenseNo || "",
      scfhsExpiry: s.scfhsExpiry || "",
      daysToLicenseExpiry,
      licenseTier,
      competencyDevices: Array.isArray(s.competencyDevices) ? s.competencyDevices : [],
      nextAssessmentDate: s.nextAssessmentDate || "",
      daysToAssessment,
      assessmentTier,
      requiresAlert,
      summaryAr: licMsg,
    };
  });

  return { records, expiredLicenses, expiringSoonLicenses, overdueAssessments };
}

/**
 * 4. Instrument LIS / QC CSV & HL7 ORU^R01 Importer
 */
export function parseInstrumentImportData(
  rawText: string,
  defaultDevice: string = "Alinity ci"
): {
  format: "HL7" | "CSV";
  rows: InstrumentImportRow[];
  rejectedCount: number;
  totalPerformedTests: number;
  totalQcRepeats: number;
} {
  const text = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!text) {
    return { format: "CSV", rows: [], rejectedCount: 0, totalPerformedTests: 0, totalQcRepeats: 0 };
  }

  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const isHl7 = lines.some((l) => l.startsWith("MSH|") || l.startsWith("OBX|"));
  const rows: InstrumentImportRow[] = [];
  let rejectedCount = 0;
  let totalPerformedTests = 0;
  let totalQcRepeats = 0;

  if (isHl7) {
    let curDevice = defaultDevice;
    let curTs = new Date().toISOString();
    for (const line of lines) {
      if (line.startsWith("MSH|")) {
        const f = line.split("|");
        if (f[2]) curDevice = f[2].trim();
        if (f[6] && /^\d{8,14}/.test(f[6])) {
          const d = f[6];
          curTs = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
        }
      } else if (line.startsWith("OBX|")) {
        const f = line.split("|");
        const idField = (f[3] || "").split("^");
        const testName = (idField[1] || idField[0] || "QC Test").trim();
        const val = Number(f[5]);
        if (!Number.isFinite(val)) continue;
        // Reference range like "96-104" or "mean=100;sd=2"
        const ref = f[7] || "";
        let mean = val;
        let sd = Math.max(0.1, Number((Math.abs(val) * 0.02).toFixed(2)));
        const rangeMatch = ref.match(/(-?\d+(?:\.\d+)?)\s*[-–]\s*(-?\d+(?:\.\d+)?)/);
        if (rangeMatch) {
          const lo = Number(rangeMatch[1]);
          const hi = Number(rangeMatch[2]);
          mean = Number(((lo + hi) / 2).toFixed(3));
          sd = Math.max(0.01, Number(((hi - lo) / 4).toFixed(3)));
        }
        const wg = evaluateWestgardSeries(val, mean, sd);
        if (wg.status === "REJECT") rejectedCount++;
        const perf = 1;
        totalPerformedTests += perf;
        rows.push({
          format: "HL7",
          testName,
          deviceName: curDevice,
          lot: (f[15] || "LIS-HL7").trim(),
          result: val,
          mean,
          sd,
          performedTests: perf,
          qcRepeats: wg.status === "REJECT" ? 1 : 0,
          tatMinutes: null,
          westgardStatus: wg.status,
          westgardRules: wg.violatedRules,
          timestamp: curTs,
        });
      }
    }
    totalQcRepeats = rows.reduce((s, r) => s + r.qcRepeats, 0);
    return { format: "HL7", rows, rejectedCount, totalPerformedTests, totalQcRepeats };
  }

  // CSV mode: optional header line
  let startIdx = 0;
  let headers: string[] = [];
  if (lines.length > 0 && /test|analyte|name|result|mean|sd|lot/i.test(lines[0])) {
    headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
    startIdx = 1;
  }

  const colIndex = (keys: string[], fallbackIdx: number) => {
    for (const k of keys) {
      const idx = headers.findIndex((h) => h.includes(k));
      if (idx !== -1) return idx;
    }
    return fallbackIdx;
  };

  const iTest = headers.length ? colIndex(["test", "analyte", "name"], 0) : 0;
  const iVal = headers.length ? colIndex(["result", "value", "qc"], 1) : 1;
  const iMean = headers.length ? colIndex(["mean", "target"], 2) : 2;
  const iSd = headers.length ? colIndex(["sd", "std"], 3) : 3;
  const iLot = headers.length ? colIndex(["lot", "batch"], 4) : 4;
  const iPerf = headers.length ? colIndex(["performed", "count", "tests"], 5) : 5;
  const iRepeat = headers.length ? colIndex(["repeat", "waste"], 6) : 6;
  const iTat = headers.length ? colIndex(["tat", "minutes"], 7) : 7;
  const iDev = headers.length ? colIndex(["device", "analyzer", "instrument"], 8) : 8;

  for (let idx = startIdx; idx < lines.length; idx++) {
    const cols = lines[idx].split(",").map((c) => c.trim());
    if (cols.length < 2) continue;
    const testName = cols[iTest] || "Unknown Test";
    const val = Number(cols[iVal]);
    const mean = Number(cols[iMean]);
    const sd = Number(cols[iSd]);
    if (!Number.isFinite(val)) continue;

    const effMean = Number.isFinite(mean) ? mean : val;
    const effSd = Number.isFinite(sd) && sd > 0 ? sd : Math.max(0.1, Number((Math.abs(effMean) * 0.02).toFixed(2)));
    const wg = evaluateWestgardSeries(val, effMean, effSd);
    if (wg.status === "REJECT") rejectedCount++;

    const performedTests = Math.max(0, Number(cols[iPerf]) || 0);
    const qcRepeats = Math.max(0, Number(cols[iRepeat]) || (wg.status === "REJECT" ? 1 : 0));
    const tatRaw = Number(cols[iTat]);

    totalPerformedTests += performedTests;
    totalQcRepeats += qcRepeats;

    rows.push({
      format: "CSV",
      testName,
      deviceName: cols[iDev] || defaultDevice,
      lot: cols[iLot] || "CSV-IMP",
      result: val,
      mean: effMean,
      sd: effSd,
      performedTests,
      qcRepeats,
      tatMinutes: Number.isFinite(tatRaw) && tatRaw > 0 ? tatRaw : null,
      westgardStatus: wg.status,
      westgardRules: wg.violatedRules,
      timestamp: new Date().toISOString().slice(0, 10),
    });
  }

  return { format: "CSV", rows, rejectedCount, totalPerformedTests, totalQcRepeats };
}

/**
 * 5. Thermal / Zebra Label Builder (On-Board Vials & Reagent Cartridges)
 */
export function buildThermalLabelHtml(label: {
  title: string;
  company?: string;
  barcode?: string;
  lot?: string;
  packExpiry?: string;
  openedAt?: string;
  onBoardExpiry?: string;
  device?: string;
  operator?: string;
}): string {
  const code = String(label.barcode || label.lot || "TECHNOLAB").trim();
  // Generate deterministic visual barcode bar pattern
  const bars = code
    .split("")
    .map((ch, i) => {
      const w = ((ch.charCodeAt(0) + i) % 3) + 1;
      return `<span style="display:inline-block;width:${w}px;height:28px;background:#0f172a;margin-right:${(i % 2) + 1}px;"></span>`;
    })
    .join("");

  return `
    <div style="width:320px;border:2px solid #0f172a;border-radius:10px;padding:12px;background:#fff;color:#0f172a;font-family:'Cairo',sans-serif;direction:rtl;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px dashed #94a3b8;padding-bottom:6px;margin-bottom:6px;">
        <strong style="font-size:12px;">TechnoLab · مستشفى الحياة أبها</strong>
        <span style="font-size:10px;font-weight:700;background:#e0f2fe;color:#0369a1;padding:2px 6px;border-radius:4px;">${escapeHtml(label.device || "Reagent Label")}</span>
      </div>
      <div style="font-size:14px;font-weight:900;margin-bottom:4px;">${escapeHtml(label.title)}</div>
      <div style="font-size:11px;color:#475569;margin-bottom:6px;">${escapeHtml(label.company || "Laboratory Reagent")}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;font-size:11px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:6px;margin-bottom:8px;">
        <div><strong>LOT:</strong> ${escapeHtml(label.lot || "-")}</div>
        <div><strong>EXP:</strong> ${escapeHtml(label.packExpiry || "-")}</div>
        ${label.openedAt ? `<div><strong>فُتح:</strong> ${escapeHtml(label.openedAt)}</div>` : ""}
        ${label.onBoardExpiry ? `<div style="color:#b91c1c;"><strong>انتهاء الثبات:</strong> ${escapeHtml(label.onBoardExpiry)}</div>` : ""}
      </div>
      <div style="text-align:center;padding:4px 0;">
        <div style="display:inline-flex;align-items:flex-end;justify-content:center;direction:ltr;">${bars}</div>
        <div style="font-family:monospace;font-size:10px;letter-spacing:1.5px;margin-top:2px;">${escapeHtml(code)}</div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:9px;color:#64748b;border-top:1px dashed #cbd5e1;padding-top:4px;margin-top:4px;">
        <span>بواسطة: ${escapeHtml(label.operator || "Lab Staff")}</span>
        <span>${new Date().toISOString().slice(0, 10)}</span>
      </div>
    </div>
  `.trim();
}
