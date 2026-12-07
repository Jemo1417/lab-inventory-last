export type AdminReportSectionKey = "inventory" | "critical" | "eqa";
export type DateRangePreset = "7d" | "30d" | "quarter" | "year" | "custom";

export interface ReportDateRange {
  preset: DateRangePreset;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  labelAr: string;
}

export interface InventoryReportRow {
  id: string;
  name: string;
  category: string;
  lotNumber: string;
  supplier: string;
  quantity: number;
  minThreshold: number;
  unit: string;
  expiryDate: string;
  daysToExpiry: number | null;
  status: "expired" | "expiring" | "low" | "nominal";
  statusLabelAr: string;
}

export interface CriticalEmergencyRow {
  id: string;
  dateKey: string; // YYYY-MM-DD
  timeDisplay: string;
  patient: string;
  department: string;
  analyte: string;
  value: string;
  notifiedTo: string;
  notifiedBy: string;
  responseMinutes: number;
  slaLimitMinutes: number;
  slaMet: boolean;
  statusLabelAr: string;
}

export interface EqaQualityRow {
  id: string;
  dateKey: string; // YYYY-MM-DD
  program: string;
  cycle: string;
  analyte: string;
  method: string;
  labValue: number;
  peerMean: number;
  peerSd: number;
  sdi: number;
  status: "ACCEPTABLE" | "REVIEW" | "UNACCEPTABLE";
  statusLabelAr: string;
  requiresCapa: boolean;
  submittedBy: string;
}

export interface AdminReportBundle {
  title: string;
  hospitalName: string;
  period: ReportDateRange;
  selectedSections: AdminReportSectionKey[];
  generatedAtIso: string;
  generatedAtDisplay: string;
  generatedBy: string;
  executiveNotes: string;
  verificationSeal: string;
  estimatedPagesCount: number;
  inventory: {
    rows: InventoryReportRow[];
    totalItems: number;
    lowStockCount: number;
    expiringSoonCount: number;
    expiredCount: number;
    nominalCount: number;
  };
  critical: {
    rows: CriticalEmergencyRow[];
    totalCount: number;
    slaMetCount: number;
    slaBreachCount: number;
    slaCompliancePercent: number;
    avgResponseMinutes: number;
  };
  eqa: {
    rows: EqaQualityRow[];
    totalCount: number;
    acceptableCount: number;
    reviewCount: number;
    unacceptableCount: number;
    passRatePercent: number;
    capaRequiredCount: number;
  };
}

export interface AdminReportSourceInput {
  masterState?: Record<string, unknown> | null;
  localInventory?: Array<Record<string, unknown>> | null;
  selectedSections: AdminReportSectionKey[];
  period: ReportDateRange;
  title?: string;
  executiveNotes?: string;
  generatedBy?: string;
  referenceDate?: Date;
}

export const ADMIN_REPORT_SECTION_META: ReadonlyArray<{
  key: AdminReportSectionKey;
  titleAr: string;
  subtitleAr: string;
  standardRef: string;
}> = [
  {
    key: "inventory",
    titleAr: "ملخص المخزون والكواشف",
    subtitleAr: "حالة الكواشف، النواقص الحرجة، التشغيلات وتواريخ الصلاحية (FEFO)",
    standardRef: "CBAHI LB.12 / CAP GEN.40490",
  },
  {
    key: "critical",
    titleAr: "سجل نتائج الطوارئ الحرجة",
    subtitleAr: "بلاغات القيم الحرجة وزمن الاستجابة (Read-Back SLA ≤ 15 دقيقة)",
    standardRef: "CBAHI LB.24 / CAP GEN.41320",
  },
  {
    key: "eqa",
    titleAr: "نتائج اختبارات الجودة (EQA)",
    subtitleAr: "تقييم الكفاءة الخارجية (CAP / Bio-Rad EQAS)، معامل الانحراف SDI وخطط CAPA",
    standardRef: "CAP COM.01400 / ISO 15189",
  },
];

const CANONICAL_SECTION_ORDER: readonly AdminReportSectionKey[] = [
  "inventory",
  "critical",
  "eqa",
];

function ensureUniqueIds<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.map((row, idx) => {
    const base = String(row.id || `row-${idx + 1}`).trim() || `row-${idx + 1}`;
    let candidate = base;
    let suffix = 2;
    while (seen.has(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    seen.add(candidate);
    return candidate === row.id ? row : { ...row, id: candidate };
  });
}

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(base: Date, deltaDays: number): Date {
  const copy = new Date(base.getTime());
  copy.setDate(copy.getDate() + deltaDays);
  return copy;
}

export function computeDateRangeFromPreset(
  preset: DateRangePreset,
  referenceDate: Date = new Date()
): ReportDateRange {
  const ref = new Date(referenceDate.getTime());
  ref.setHours(12, 0, 0, 0);
  const endDate = formatIsoDate(ref);

  if (preset === "7d") {
    return {
      preset,
      startDate: formatIsoDate(addDays(ref, -6)),
      endDate,
      labelAr: "آخر 7 أيام",
    };
  }
  if (preset === "30d") {
    return {
      preset,
      startDate: formatIsoDate(addDays(ref, -29)),
      endDate,
      labelAr: "آخر 30 يوماً",
    };
  }
  if (preset === "quarter") {
    return {
      preset,
      startDate: formatIsoDate(addDays(ref, -89)),
      endDate,
      labelAr: "الربع الأخير (90 يوماً)",
    };
  }
  if (preset === "year") {
    return {
      preset,
      startDate: `${ref.getFullYear()}-01-01`,
      endDate,
      labelAr: `السنة الحالية (${ref.getFullYear()})`,
    };
  }
  return {
    preset: "custom",
    startDate: formatIsoDate(addDays(ref, -29)),
    endDate,
    labelAr: "فترة زمنية مخصصة",
  };
}

export function isValidDateRange(startDate: string, endDate: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return false;
  }
  return startDate <= endDate;
}

export function normalizeDateKey(raw: unknown): string | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return formatIsoDate(new Date(raw));
  }
  const str = String(raw ?? "").trim();
  if (!str) return null;

  const iso = str.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const gb = str.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (gb) {
    return `${gb[3]}-${gb[2].padStart(2, "0")}-${gb[1].padStart(2, "0")}`;
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return formatIsoDate(parsed);
  }
  return null;
}

function asRecords(val: unknown): Array<Record<string, unknown>> {
  return Array.isArray(val)
    ? (val.filter((item) => item && typeof item === "object") as Array<Record<string, unknown>>)
    : [];
}

function buildSeedInventory(ref: Date): InventoryReportRow[] {
  const seeds = [
    {
      id: "inv-seed-1",
      name: "Cobas Glucose HK Liquid",
      category: "Biochemistry",
      lotNumber: "LOT-81614",
      supplier: "Roche Diagnostics",
      quantity: 6,
      minThreshold: 2,
      unit: "Kits",
      expiryDate: formatIsoDate(addDays(ref, 190)),
    },
    {
      id: "inv-seed-2",
      name: "Sysmex Cellpack DCL Diluent",
      category: "Hematology",
      lotNumber: "SYS-99412",
      supplier: "Sysmex Corporation",
      quantity: 1,
      minThreshold: 2,
      unit: "Boxes",
      expiryDate: formatIsoDate(addDays(ref, 42)),
    },
    {
      id: "inv-seed-3",
      name: "Alinity i High-Sensitive Troponin-I",
      category: "Immunology",
      lotNumber: "ABB-44120",
      supplier: "Abbott Diagnostics",
      quantity: 3,
      minThreshold: 2,
      unit: "Kits",
      expiryDate: formatIsoDate(addDays(ref, 12)),
    },
    {
      id: "inv-seed-4",
      name: "Bio-Rad Liquichek Chemistry Control L1",
      category: "Biochemistry",
      lotNumber: "BR-55102",
      supplier: "Bio-Rad Laboratories",
      quantity: 0,
      minThreshold: 1,
      unit: "Vials",
      expiryDate: formatIsoDate(addDays(ref, -14)),
    },
    {
      id: "inv-seed-5",
      name: "Ortho BioVue ID-Micro Typing Cards",
      category: "Blood Bank",
      lotNumber: "OBV-77134",
      supplier: "Ortho Clinical Diagnostics",
      quantity: 8,
      minThreshold: 3,
      unit: "Boxes",
      expiryDate: formatIsoDate(addDays(ref, 125)),
    },
    {
      id: "inv-seed-6",
      name: "Stago STA-NeoPTimal PT/INR Reagent",
      category: "Coagulation",
      lotNumber: "STG-30819",
      supplier: "Diagnostica Stago",
      quantity: 2,
      minThreshold: 2,
      unit: "Kits",
      expiryDate: formatIsoDate(addDays(ref, 24)),
    },
  ];
  return seeds.map((s) => classifyInventoryItem(s, ref));
}

function classifyInventoryItem(
  raw: Record<string, unknown>,
  ref: Date,
  fallbackIndex = 0
): InventoryReportRow {
  const pack = Math.max(1, Number(raw.pack_size || 1));
  const quantity =
    raw.quantity !== undefined && raw.quantity !== null
      ? Math.max(0, Number(raw.quantity) || 0)
      : Math.max(0, Number(raw.lab_boxes || 0) * pack + Number(raw.lab_carts || 0));
  const minThreshold =
    raw.minThreshold !== undefined && raw.minThreshold !== null
      ? Math.max(0, Number(raw.minThreshold) || 1)
      : Math.max(1, Number(raw.min_level || raw.minLevel || 2));

  const expiryDate = normalizeDateKey(raw.expiryDate ?? raw.expiry) || "—";
  let daysToExpiry: number | null = null;
  if (expiryDate !== "—") {
    const expMs = Date.parse(`${expiryDate}T12:00:00Z`);
    const refMs = Date.UTC(ref.getFullYear(), ref.getMonth(), ref.getDate(), 12, 0, 0);
    if (Number.isFinite(expMs)) {
      daysToExpiry = Math.round((expMs - refMs) / 86400000);
    }
  }

  let status: InventoryReportRow["status"] = "nominal";
  let statusLabelAr = "متوفر ومطابق";
  if (daysToExpiry !== null && daysToExpiry < 0) {
    status = "expired";
    statusLabelAr = "منتهي الصلاحية";
  } else if (daysToExpiry !== null && daysToExpiry <= 30) {
    status = "expiring";
    statusLabelAr = `ينتهي خلال ${daysToExpiry} يوم`;
  } else if (quantity <= minThreshold) {
    status = "low";
    statusLabelAr = quantity === 0 ? "نفاد مخزون" : "نقص حرج";
  }

  return {
    id: String(raw.id ?? `inv-${fallbackIndex + 1}`),
    name: String(raw.name || "كاشف مخبري غير مسمى"),
    category: String(raw.category || raw.dept || "Core Lab"),
    lotNumber: String(raw.lotNumber || raw.lot || "—"),
    supplier: String(raw.supplier || raw.company || "—"),
    quantity,
    minThreshold,
    unit: String(raw.unit || "كارتردج"),
    expiryDate,
    daysToExpiry,
    status,
    statusLabelAr,
  };
}

function buildSeedCriticalEmergencyRows(ref: Date): CriticalEmergencyRow[] {
  const templates = [
    {
      daysAgo: 1,
      time: "08:14",
      patient: "MRN-482910 (طوارئ الباطنية)",
      department: "ER - طوارئ",
      analyte: "Serum Potassium (K+)",
      value: "6.8 mmol/L",
      notifiedTo: "د. عبدالله القحطاني",
      notifiedBy: "أ. سارة العسيري",
      responseMinutes: 6,
    },
    {
      daysAgo: 3,
      time: "14:32",
      patient: "MRN-482104 (العناية المركزة)",
      department: "ICU - العناية المركزة",
      analyte: "Troponin-I High Sens",
      value: "1.42 ng/mL",
      notifiedTo: "د. فيصل الشهري",
      notifiedBy: "أ. محمد الغامدي",
      responseMinutes: 9,
    },
    {
      daysAgo: 5,
      time: "22:48",
      patient: "MRN-481772 (طوارئ القلب)",
      department: "ER - طوارئ",
      analyte: "Hemoglobin (Hb)",
      value: "5.7 g/dL",
      notifiedTo: "د. نورة الدوسري",
      notifiedBy: "أ. خالد المالكي",
      responseMinutes: 19,
    },
    {
      daysAgo: 9,
      time: "11:05",
      patient: "MRN-480915 (طوارئ الأطفال)",
      department: "PED-ER - طوارئ الأطفال",
      analyte: "Blood Glucose",
      value: "1.9 mmol/L",
      notifiedTo: "د. ريم الحربي",
      notifiedBy: "أ. سارة العسيري",
      responseMinutes: 5,
    },
    {
      daysAgo: 14,
      time: "17:20",
      patient: "MRN-479640 (جناح الجراحة)",
      department: "SURG - الجراحة",
      analyte: "Coagulation INR",
      value: "5.8 Ratio",
      notifiedTo: "د. طارق الزهراني",
      notifiedBy: "أ. محمد الغامدي",
      responseMinutes: 11,
    },
    {
      daysAgo: 21,
      time: "03:18",
      patient: "MRN-478812 (طوارئ الباطنية)",
      department: "ER - طوارئ",
      analyte: "Arterial Lactate",
      value: "5.4 mmol/L",
      notifiedTo: "د. عبدالله القحطاني",
      notifiedBy: "أ. خالد المالكي",
      responseMinutes: 17,
    },
    {
      daysAgo: 36,
      time: "16:40",
      patient: "MRN-476321 (العناية المركزة)",
      department: "ICU - العناية المركزة",
      analyte: "Platelets (PLT)",
      value: "16 ×10³/µL",
      notifiedTo: "د. فيصل الشهري",
      notifiedBy: "أ. سارة العسيري",
      responseMinutes: 8,
    },
    {
      daysAgo: 64,
      time: "09:55",
      patient: "MRN-472190 (الطوارئ)",
      department: "ER - طوارئ",
      analyte: "Serum Sodium (Na+)",
      value: "117 mmol/L",
      notifiedTo: "د. نورة الدوسري",
      notifiedBy: "أ. محمد الغامدي",
      responseMinutes: 12,
    },
  ];

  return templates.map((t, idx) => {
    const dateKey = formatIsoDate(addDays(ref, -t.daysAgo));
    const slaMet = t.responseMinutes <= 15;
    return {
      id: `crit-seed-${idx + 1}`,
      dateKey,
      timeDisplay: `${dateKey} ${t.time}`,
      patient: t.patient,
      department: t.department,
      analyte: t.analyte,
      value: t.value,
      notifiedTo: t.notifiedTo,
      notifiedBy: t.notifiedBy,
      responseMinutes: t.responseMinutes,
      slaLimitMinutes: 15,
      slaMet,
      statusLabelAr: slaMet ? "ضمن SLA (≤ 15د)" : "تجاوز SLA (> 15د)",
    };
  });
}

function buildSeedEqaRows(ref: Date): EqaQualityRow[] {
  const templates = [
    {
      daysAgo: 2,
      program: "CAP Surveys",
      cycle: "C-2026-Q4",
      analyte: "Glucose (Chemistry)",
      method: "Alinity ci (Alinity c) / Hexokinase",
      labValue: 102.4,
      peerMean: 100.8,
      peerSd: 2.6,
      submittedBy: "أ. سارة العسيري",
    },
    {
      daysAgo: 4,
      program: "Bio-Rad EQAS",
      cycle: "Cycle-24-M11",
      analyte: "Potassium (K+)",
      method: "Alinity c ICT / ISE",
      labValue: 4.52,
      peerMean: 4.46,
      peerSd: 0.08,
      submittedBy: "أ. محمد الغامدي",
    },
    {
      daysAgo: 8,
      program: "CAP Surveys",
      cycle: "HE-2026-C",
      analyte: "Hemoglobin (CBC)",
      method: "Sysmex XN-1000 / SLS",
      labValue: 13.8,
      peerMean: 13.5,
      peerSd: 0.18,
      submittedBy: "أ. خالد المالكي",
    },
    {
      daysAgo: 15,
      program: "Bio-Rad EQAS",
      cycle: "IM-2026-11",
      analyte: "TSH (Immunoassay)",
      method: "Alinity ci (Alinity i) / CMIA",
      labValue: 3.42,
      peerMean: 2.95,
      peerSd: 0.21,
      submittedBy: "أ. سارة العسيري",
    },
    {
      daysAgo: 23,
      program: "CAP Surveys",
      cycle: "CG-2026-B",
      analyte: "Prothrombin Time (INR)",
      method: "STA Compact Max",
      labValue: 2.14,
      peerMean: 2.11,
      peerSd: 0.09,
      submittedBy: "أ. محمد الغامدي",
    },
    {
      daysAgo: 44,
      program: "RIQAS Clinical",
      cycle: "RQ-2026-09",
      analyte: "Creatinine Enzymatic",
      method: "Alinity ci (Alinity c)",
      labValue: 1.48,
      peerMean: 1.45,
      peerSd: 0.06,
      submittedBy: "أ. خالد المالكي",
    },
    {
      daysAgo: 72,
      program: "CAP Surveys",
      cycle: "BB-2026-Q3",
      analyte: "ABO / Rh & Antibody Screen",
      method: "Ortho BioVue Gel",
      labValue: 100,
      peerMean: 100,
      peerSd: 1,
      submittedBy: "أ. سارة العسيري",
    },
  ];

  return templates.map((t, idx) => normalizeEqaRecord({ ...t, id: `eqa-seed-${idx + 1}`, submittedAt: formatIsoDate(addDays(ref, -t.daysAgo)) }, idx));
}

function normalizeEqaRecord(raw: Record<string, unknown>, idx: number): EqaQualityRow {
  const labValue = Number(raw.labValue ?? raw.result ?? 0);
  const peerMean = Number(raw.peerMean ?? raw.mean ?? labValue);
  const peerSd = Math.abs(Number(raw.peerSd ?? raw.sd ?? 1)) || 1;
  const computedSdi = Number(((labValue - peerMean) / peerSd).toFixed(2));
  const sdi = Number.isFinite(Number(raw.sdi)) ? Number(Number(raw.sdi).toFixed(2)) : computedSdi;
  const absSdi = Math.abs(sdi);

  let status: EqaQualityRow["status"] = "ACCEPTABLE";
  let statusLabelAr = "مقبول";
  if (absSdi > 2.0) {
    status = "UNACCEPTABLE";
    statusLabelAr = "مرفوض — يتطلب CAPA";
  } else if (absSdi > 1.5) {
    status = "REVIEW";
    statusLabelAr = "مراجعة أداء";
  }

  const dateKey =
    normalizeDateKey(raw.submittedAt ?? raw.date ?? raw.dueDate ?? raw.created_at) ||
    formatIsoDate(new Date());

  return {
    id: String(raw.id ?? `eqa-${idx + 1}`),
    dateKey,
    program: String(raw.program || "CAP / EQAS"),
    cycle: String(raw.cycle || "Cycle-2026"),
    analyte: String(raw.analyte || raw.test || "Unknown Analyte"),
    method: String(raw.method || raw.device || "Core Analyzer"),
    labValue: Number.isFinite(labValue) ? labValue : 0,
    peerMean: Number.isFinite(peerMean) ? peerMean : 0,
    peerSd,
    sdi,
    status,
    statusLabelAr,
    requiresCapa: status === "UNACCEPTABLE" || Boolean(raw.requiresCapa),
    submittedBy: String(raw.submittedBy || raw.by || "مشرف الجودة"),
  };
}

function normalizeCriticalRecord(raw: Record<string, unknown>, idx: number, ref: Date): CriticalEmergencyRow {
  const dateKey =
    normalizeDateKey(raw.createdAtMs ?? raw.time ?? raw.date ?? raw.created_at) || formatIsoDate(ref);
  const slaLimitMinutes = Math.max(1, Number(raw.slaMinutes || 15));

  let responseMinutes = Number(raw.responseMinutes ?? raw.tatMinutes);
  if (!Number.isFinite(responseMinutes)) {
    const createdMs = Number(raw.createdAtMs);
    const ackMs = typeof raw.acknowledgedAt === "string" ? Date.parse(raw.acknowledgedAt) : NaN;
    if (Number.isFinite(createdMs) && Number.isFinite(ackMs) && ackMs >= createdMs) {
      responseMinutes = Math.max(1, Math.round((ackMs - createdMs) / 60000));
    } else if (raw.escalatedAt) {
      responseMinutes = slaLimitMinutes + 5;
    } else {
      responseMinutes = 8;
    }
  }

  const slaMet = !raw.escalatedAt && responseMinutes <= slaLimitMinutes;
  const rawTest = String(raw.test || raw.analyte || "Critical Value").trim();
  const rawValue = String(raw.value || "").trim();

  return {
    id: String(raw.id ?? `crit-${idx + 1}`),
    dateKey,
    timeDisplay: String(raw.time || dateKey),
    patient: String(raw.patient || "مريض طوارئ"),
    department: String(raw.department || raw.ward || "ER / ICU"),
    analyte: rawTest,
    value: rawValue || rawTest,
    notifiedTo: String(raw.notifiedTo || raw.physician || "الطبيب المناوب"),
    notifiedBy: String(raw.by || raw.notifiedBy || "أخصائي المختبر"),
    responseMinutes,
    slaLimitMinutes,
    slaMet,
    statusLabelAr: slaMet ? `ضمن SLA (≤ ${slaLimitMinutes}د)` : `تجاوز SLA (> ${slaLimitMinutes}د)`,
  };
}

function computeSeal(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < seed.length; i += 1) {
    const c = seed.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const p2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `TL-ADM-${p1}-${p2}`.toUpperCase();
}

/**
 * Pure aggregation & time-range filtering engine for the Administrative Reports screen.
 * Combines live server/local records with deterministic clinical baseline datasets when empty.
 */
export function buildAdminReportBundle(input: AdminReportSourceInput): AdminReportBundle {
  const ref = input.referenceDate ? new Date(input.referenceDate.getTime()) : new Date();
  const state = input.masterState || {};
  const { startDate, endDate } = input.period;

  // 1. Inventory rows (merge master_state.inventory + localInventory; fallback to seed if none)
  const rawInvMaster = asRecords(state.inventory);
  const rawInvLocal = asRecords(input.localInventory);
  const combinedInvRaw = rawInvMaster.length > 0 ? rawInvMaster : rawInvLocal;
  const inventoryRows = ensureUniqueIds(
    combinedInvRaw.length > 0
      ? combinedInvRaw.map((item, idx) => classifyInventoryItem(item, ref, idx))
      : buildSeedInventory(ref)
  );

  let lowStockCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  let nominalCount = 0;
  for (const row of inventoryRows) {
    if (row.status === "expired") expiredCount += 1;
    else if (row.status === "expiring") expiringSoonCount += 1;
    else if (row.status === "low") lowStockCount += 1;
    else nominalCount += 1;
  }

  // 2. Critical Emergency Results rows (filter by selected date range)
  const rawCrit = asRecords(state.criticalLogs ?? state.criticalResults);
  const allCritRows = ensureUniqueIds(
    rawCrit.length > 0
      ? rawCrit.map((rec, idx) => normalizeCriticalRecord(rec, idx, ref))
      : buildSeedCriticalEmergencyRows(ref)
  );
  const filteredCritRows = allCritRows
    .filter((row) => row.dateKey >= startDate && row.dateKey <= endDate)
    .sort((a, b) => (a.dateKey < b.dateKey ? 1 : a.dateKey > b.dateKey ? -1 : 0));

  const slaMetCount = filteredCritRows.filter((r) => r.slaMet).length;
  const slaBreachCount = filteredCritRows.length - slaMetCount;
  const slaCompliancePercent =
    filteredCritRows.length > 0
      ? Number(((slaMetCount / filteredCritRows.length) * 100).toFixed(1))
      : 100;
  const avgResponseMinutes =
    filteredCritRows.length > 0
      ? Number(
          (
            filteredCritRows.reduce((acc, r) => acc + r.responseMinutes, 0) /
            filteredCritRows.length
          ).toFixed(1)
        )
      : 0;

  // 3. EQA Quality Test Results rows (filter by selected date range)
  const rawEqa = asRecords(state.eqaLogs ?? state.eqaResults ?? state.ptLogs);
  const allEqaRows = ensureUniqueIds(
    rawEqa.length > 0
      ? rawEqa.map((rec, idx) => normalizeEqaRecord(rec, idx))
      : buildSeedEqaRows(ref)
  );
  const filteredEqaRows = allEqaRows
    .filter((row) => row.dateKey >= startDate && row.dateKey <= endDate)
    .sort((a, b) => (a.dateKey < b.dateKey ? 1 : a.dateKey > b.dateKey ? -1 : 0));

  const acceptableCount = filteredEqaRows.filter((r) => r.status === "ACCEPTABLE").length;
  const reviewCount = filteredEqaRows.filter((r) => r.status === "REVIEW").length;
  const unacceptableCount = filteredEqaRows.filter((r) => r.status === "UNACCEPTABLE").length;
  const capaRequiredCount = filteredEqaRows.filter((r) => r.requiresCapa).length;
  const passRatePercent =
    filteredEqaRows.length > 0
      ? Number((((acceptableCount + reviewCount) / filteredEqaRows.length) * 100).toFixed(1))
      : 100;

  const selectedSet = new Set(input.selectedSections);
  const uniqueSections: AdminReportSectionKey[] = CANONICAL_SECTION_ORDER.filter((sec) =>
    selectedSet.has(sec)
  );

  const estimatedPagesCount = uniqueSections.length > 0 ? 1 + uniqueSections.length : 0;
  const title =
    (input.title || "").trim() ||
    `التقرير الإداري المجمع للمختبر (${startDate} إلى ${endDate})`;
  const generatedBy = (input.generatedBy || "").trim() || "إدارة المختبر — TechnoLabs Pro";
  const generatedAtIso = ref.toISOString();
  const generatedAtDisplay = ref.toLocaleString("en-GB", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  const verificationSeal = computeSeal(
    [
      startDate,
      endDate,
      uniqueSections.join("+"),
      inventoryRows.length,
      filteredCritRows.length,
      filteredEqaRows.length,
      slaCompliancePercent,
      passRatePercent,
    ].join("|")
  );

  return {
    title,
    hospitalName: "مستشفى الحياة الوطني — أبها · نظام TechnoLabs Pro",
    period: input.period,
    selectedSections: uniqueSections,
    generatedAtIso,
    generatedAtDisplay,
    generatedBy,
    executiveNotes: (input.executiveNotes || "").trim(),
    verificationSeal,
    estimatedPagesCount,
    inventory: {
      rows: inventoryRows,
      totalItems: inventoryRows.length,
      lowStockCount,
      expiringSoonCount,
      expiredCount,
      nominalCount,
    },
    critical: {
      rows: filteredCritRows,
      totalCount: filteredCritRows.length,
      slaMetCount,
      slaBreachCount,
      slaCompliancePercent,
      avgResponseMinutes,
    },
    eqa: {
      rows: filteredEqaRows,
      totalCount: filteredEqaRows.length,
      acceptableCount,
      reviewCount,
      unacceptableCount,
      passRatePercent,
      capaRequiredCount,
    },
  };
}

export function buildAdminBundlePdfFilename(bundle: AdminReportBundle): string {
  const secTag = bundle.selectedSections.length > 0 ? bundle.selectedSections.join("-") : "summary";
  const start = bundle.period.startDate.replace(/[^0-9-]/g, "");
  const end = bundle.period.endDate.replace(/[^0-9-]/g, "");
  return `TechnoLabs_AdminReport_${secTag}_${start}_to_${end}.pdf`;
}

export function buildDefaultReportEmailSubject(bundle: AdminReportBundle): string {
  const sectionTitles = bundle.selectedSections.map((key) => {
    const meta = ADMIN_REPORT_SECTION_META.find((m) => m.key === key);
    return meta ? meta.titleAr : key;
  });
  return `التقرير الإداري المجمع للمختبر (${bundle.period.startDate} إلى ${bundle.period.endDate}) — ${sectionTitles.join(" + ")}`;
}

export function buildDefaultReportEmailBody(bundle: AdminReportBundle): string {
  const lines: string[] = [
    "السلام عليكم ورحمة الله وبركاته،",
    "",
    `مرفق ملف PDF المجمّع للتقارير الإدارية لمختبر ${bundle.hospitalName} للفترة من ${bundle.period.startDate} إلى ${bundle.period.endDate}.`,
    "",
    "ملخص المؤشرات المشمولة في التقرير:",
  ];

  if (bundle.selectedSections.includes("inventory")) {
    lines.push(
      `- ملخص المخزون والكواشف: إجمالي ${bundle.inventory.totalItems} صنف (نقص حرج: ${bundle.inventory.lowStockCount}، قريبة الانتهاء: ${bundle.inventory.expiringSoonCount}، منتهية: ${bundle.inventory.expiredCount}).`
    );
  }
  if (bundle.selectedSections.includes("critical")) {
    lines.push(
      `- سجل نتائج الطوارئ الحرجة: إجمالي ${bundle.critical.totalCount} بلاغ (الالتزام بزمن SLA ≤ 15 دقيقة: ${bundle.critical.slaCompliancePercent}%، متوسط الاستجابة: ${bundle.critical.avgResponseMinutes} دقيقة).`
    );
  }
  if (bundle.selectedSections.includes("eqa")) {
    lines.push(
      `- نتائج اختبارات الجودة الخارجية (EQA): إجمالي ${bundle.eqa.totalCount} اختبار (نسبة النجاح: ${bundle.eqa.passRatePercent}%، اختبارات تتطلب CAPA: ${bundle.eqa.capaRequiredCount}).`
    );
  }

  if (bundle.executiveNotes) {
    lines.push("", `ملاحظات الإدارة: ${bundle.executiveNotes}`);
  }

  lines.push(
    "",
    `ختم التحقق الرقمي: ${bundle.verificationSeal}`,
    `أُعد بواسطة: ${bundle.generatedBy}`,
    `تاريخ الإصدار: ${bundle.generatedAtDisplay}`
  );

  return lines.join("\n");
}
