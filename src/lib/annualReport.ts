export const ANNUAL_REPORTS_PERMISSION_KEY = "annual_reports_mgmt" as const;
export const ANNUAL_REPORTS_PERMISSION_LABEL = "إدارة التقارير السنوية" as const;

export interface PermissionAwareStaffRecord {
  emp_id?: string | number;
  name?: string;
  role?: string;
  section?: string;
  permissions?: string[];
  scfhsExpiry?: string;
}

export interface AnnualReportData {
  year: number;
  title: string;
  notes: string;
  generatedAtIso: string;
  generatedAtDisplay: string;
  generatedBy: string;
  hospitalName: string;
  staffTotal: number;
  staffByRole: Record<string, number>;
  expiringLicensesCount: number;
  inventoryTotal: number;
  criticalStockCount: number;
  expiringSoonCount: number;
  devicesTotal: number;
  kpisTotal: number;
  openCapaCount: number;
  closedCapaCount: number;
  capaClosureRatePercent: number;
  criticalResultsTotal: number;
  handoversTotal: number;
  handoversWithPhotosCount: number;
  auditLogsCount: number;
  annualComplianceScore: number;
  verificationSeal: string;
}

/**
 * Strictly checks whether the active user has been granted the `annual_reports_mgmt` permission.
 * Never grants implicitly by role alone — requires the explicit permission key to be present.
 */
export function hasAnnualReportsPermission(params: {
  grantedPermissions?: readonly string[] | null;
  staffList?: ReadonlyArray<PermissionAwareStaffRecord> | null;
  activeUserEmpId?: string | number | null;
}): boolean {
  if (Array.isArray(params.grantedPermissions)) {
    return params.grantedPermissions.includes(ANNUAL_REPORTS_PERMISSION_KEY);
  }
  const staff = Array.isArray(params.staffList) ? params.staffList : [];
  const targetId = String(params.activeUserEmpId ?? "").trim();
  if (!targetId) return false;

  const member = staff.find((s) => String(s?.emp_id ?? "").trim() === targetId);
  if (!member || !Array.isArray(member.permissions)) return false;
  return member.permissions.includes(ANNUAL_REPORTS_PERMISSION_KEY);
}

function asArray(val: unknown): Array<Record<string, unknown>> {
  return Array.isArray(val) ? (val as Array<Record<string, unknown>>) : [];
}

function computeDeterministicSeal(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < seed.length; i += 1) {
    const c = seed.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const part2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `TL-AR-${part1}-${part2}`.toUpperCase();
}

export function buildAnnualReportData(
  masterState: Record<string, unknown> | null | undefined,
  options: {
    year: number;
    title?: string;
    notes?: string;
    generatedBy?: string;
    now?: Date;
  }
): AnnualReportData {
  const now = options.now ?? new Date();
  const year = Number.isFinite(options.year) ? Math.trunc(options.year) : now.getFullYear();
  const state = masterState || {};

  const staff = asArray(state.staff);
  const inventory = asArray(state.inventory);
  const devices = asArray(state.devices);
  const kpis = asArray(state.kpis ?? state.qualityKpis);
  const capas = asArray(state.capaLogs ?? state.capas);
  const criticalResults = asArray(state.criticalLogs ?? state.criticalResults);
  const handovers = asArray(state.shiftHandovers ?? state.handovers);
  const auditLogs = asArray(state.auditLogs ?? state.logs);

  const staffByRole: Record<string, number> = {
    admin: 0,
    director: 0,
    supervisor: 0,
    head_section: 0,
    staff: 0,
  };
  let expiringLicensesCount = 0;
  const nowMs = now.getTime();
  for (const s of staff) {
    const role = String(s.role || "staff");
    staffByRole[role] = (staffByRole[role] || 0) + 1;
    if (typeof s.scfhsExpiry === "string" && s.scfhsExpiry.trim()) {
      const expMs = new Date(s.scfhsExpiry).getTime();
      if (Number.isFinite(expMs)) {
        const days = Math.ceil((expMs - nowMs) / 86400000);
        if (days <= 60) expiringLicensesCount += 1;
      }
    }
  }

  let criticalStockCount = 0;
  let expiringSoonCount = 0;
  for (const item of inventory) {
    const pack = Math.max(1, Number(item.pack_size || 1));
    const labUnits = Number(item.lab_boxes || 0) * pack + Number(item.lab_carts || 0);
    if (labUnits <= 1) criticalStockCount += 1;
    if (typeof item.expiry === "string" && item.expiry.trim()) {
      const expMs = new Date(item.expiry).getTime();
      if (Number.isFinite(expMs)) {
        const days = Math.ceil((expMs - nowMs) / 86400000);
        if (days <= 30) expiringSoonCount += 1;
      }
    }
  }

  let closedCapaCount = 0;
  let openCapaCount = 0;
  for (const c of capas) {
    const statusText = String(c.status || "").toLowerCase();
    if (statusText.includes("مغلق") || statusText.includes("closed") || statusText.includes("done")) {
      closedCapaCount += 1;
    } else {
      openCapaCount += 1;
    }
  }
  const totalCapa = closedCapaCount + openCapaCount;
  const capaClosureRatePercent = totalCapa > 0 ? Math.round((closedCapaCount / totalCapa) * 100) : 100;

  let handoversWithPhotosCount = 0;
  for (const h of handovers) {
    if (
      (Array.isArray(h.photos) && h.photos.length > 0) ||
      (typeof h.photoDataUrl === "string" && h.photoDataUrl.trim().length > 0) ||
      (typeof h.photo === "string" && h.photo.trim().length > 0)
    ) {
      handoversWithPhotosCount += 1;
    }
  }

  // Deterministic clinical compliance score (0..100)
  const stockPenalty = Math.min(25, criticalStockCount * 3 + expiringSoonCount * 2);
  const capaPenalty = Math.min(25, openCapaCount * 5);
  const licensePenalty = Math.min(15, expiringLicensesCount * 4);
  const annualComplianceScore = Math.max(0, Math.min(100, 100 - stockPenalty - capaPenalty - licensePenalty));

  const generatedAtIso = now.toISOString();
  const generatedAtDisplay = now.toLocaleString("en-GB");
  const title = (options.title || "").trim() || `التقرير السنوي الشامل لإدارة المختبر — عام ${year}`;
  const notes = (options.notes || "").trim();
  const generatedBy = (options.generatedBy || "").trim() || "Jamal Asiri (32726)";

  const sealSeed = [
    year,
    staff.length,
    inventory.length,
    devices.length,
    totalCapa,
    criticalResults.length,
    handovers.length,
    auditLogs.length,
    annualComplianceScore,
  ].join("|");

  return {
    year,
    title,
    notes,
    generatedAtIso,
    generatedAtDisplay,
    generatedBy,
    hospitalName: "مستشفى الحياة الوطني — أبها (TechnoLabs Pro)",
    staffTotal: staff.length,
    staffByRole,
    expiringLicensesCount,
    inventoryTotal: inventory.length,
    criticalStockCount,
    expiringSoonCount,
    devicesTotal: devices.length,
    kpisTotal: kpis.length,
    openCapaCount,
    closedCapaCount,
    capaClosureRatePercent,
    criticalResultsTotal: criticalResults.length,
    handoversTotal: handovers.length,
    handoversWithPhotosCount,
    auditLogsCount: auditLogs.length,
    annualComplianceScore,
    verificationSeal: computeDeterministicSeal(sealSeed),
  };
}

function escapeCsvCell(val: string | number): string {
  const str = String(val ?? "");
  return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function buildAnnualReportCsv(report: AnnualReportData): string {
  const rows: Array<[string, string | number]> = [
    ["عنوان التقرير", report.title],
    ["السنة التقريرية", report.year],
    ["المنشأة", report.hospitalName],
    ["تاريخ الإصدار", report.generatedAtDisplay],
    ["أُعد بواسطة", report.generatedBy],
    ["ختم التحقق الرقمي", report.verificationSeal],
    ["مؤشر الامتثال السنوي (%)", `${report.annualComplianceScore}%`],
    ["إجمالي طاقم المختبر", report.staffTotal],
    ["تراخيص SCFHS قريبة الانتهاء (<=60 يوم)", report.expiringLicensesCount],
    ["إجمالي أصناف المخزون والكواشف", report.inventoryTotal],
    ["الكواشف الحرجة (<=1 كارتردج)", report.criticalStockCount],
    ["الكواشف قريبة الانتهاء (<=30 يوم)", report.expiringSoonCount],
    ["إجمالي الأجهزة المسجلة", report.devicesTotal],
    ["مؤشرات الجودة المسجلة (KPIs)", report.kpisTotal],
    ["خطط CAPA المغلقة", report.closedCapaCount],
    ["خطط CAPA المفتوحة", report.openCapaCount],
    ["نسبة إغلاق CAPA (%)", `${report.capaClosureRatePercent}%`],
    ["سجل النتائج الحرجة", report.criticalResultsTotal],
    ["سجلات تسليم الشفتات", report.handoversTotal],
    ["تسليمات شفت موثقة بالصور", report.handoversWithPhotosCount],
    ["سجلات التدقيق (Audit Log)", report.auditLogsCount],
    ["ملاحظات الإدارة", report.notes || "—"],
  ];

  const lines = [
    ["البند", "القيمة"].map(escapeCsvCell).join(","),
    ...rows.map((r) => r.map(escapeCsvCell).join(",")),
  ];
  return `\uFEFF${lines.join("\n")}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildAnnualReportHtml(report: AnnualReportData): string {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(report.title)}</title>
  <style>
    body { font-family: "Tajawal", "Segoe UI", Tahoma, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 32px; }
    .sheet { max-width: 900px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 32px; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
    h1 { margin: 0 0 6px; font-size: 22px; }
    .meta { font-size: 12px; color: #475569; line-height: 1.7; }
    .seal { font-family: monospace; font-size: 12px; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 8px 12px; border-radius: 8px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; background: #f8fafc; }
    .card-label { font-size: 11px; color: #64748b; }
    .card-val { font-size: 22px; font-weight: 800; margin-top: 4px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 10px 12px; text-align: right; }
    th { background: #f1f5f9; font-weight: 700; color: #334155; }
    .notes { margin-top: 20px; padding: 14px; border-radius: 10px; background: #f0f9ff; border: 1px solid #bae6fd; font-size: 13px; }
    .footer { margin-top: 28px; padding-top: 14px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; }
    @media print { body { background: #fff; padding: 0; } .sheet { border: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1>${escapeHtml(report.title)}</h1>
        <div class="meta">
          <div>${escapeHtml(report.hospitalName)}</div>
          <div>السنة التقريرية: ${report.year} · تاريخ الإصدار: ${escapeHtml(report.generatedAtDisplay)} · أُعد بواسطة: ${escapeHtml(report.generatedBy)}</div>
        </div>
      </div>
      <div class="seal">
        <div>ختم التحقق الرقمي</div>
        <strong>${escapeHtml(report.verificationSeal)}</strong>
      </div>
    </div>

    <div class="grid">
      <div class="card">
        <div class="card-label">مؤشر الامتثال السنوي</div>
        <div class="card-val">${report.annualComplianceScore}%</div>
      </div>
      <div class="card">
        <div class="card-label">إجمالي طاقم المختبر</div>
        <div class="card-val">${report.staffTotal}</div>
      </div>
      <div class="card">
        <div class="card-label">أصناف الكواشف والمخزون</div>
        <div class="card-val">${report.inventoryTotal}</div>
      </div>
      <div class="card">
        <div class="card-label">نسبة إغلاق CAPA</div>
        <div class="card-val">${report.capaClosureRatePercent}%</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>محور التقييم السنوي</th>
          <th>المؤشر الفعلي</th>
          <th>التفاصيل التشغيلية</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>الموارد البشرية وتراخيص SCFHS</td>
          <td>${report.staffTotal} موظف</td>
          <td>تراخيص قريبة الانتهاء (≤ 60 يوم): ${report.expiringLicensesCount}</td>
        </tr>
        <tr>
          <td>المخزون وسلسلة الإمداد (FEFO)</td>
          <td>${report.inventoryTotal} صنف</td>
          <td>نواقص حرجة (≤ 1): ${report.criticalStockCount} · قريبة الانتهاء (≤ 30 يوم): ${report.expiringSoonCount}</td>
        </tr>
        <tr>
          <td>الأجهزة والتحقق والجودة (CBAHI / CAP)</td>
          <td>${report.devicesTotal} جهاز · ${report.kpisTotal} مؤشر KPI</td>
          <td>CAPA مغلقة: ${report.closedCapaCount} · CAPA مفتوحة: ${report.openCapaCount}</td>
        </tr>
        <tr>
          <td>السلامة السريرية وتسليم الورديات</td>
          <td>${report.criticalResultsTotal} نتيجة حرجة</td>
          <td>تسليمات الشفت: ${report.handoversTotal} (موثقة بالصور: ${report.handoversWithPhotosCount})</td>
        </tr>
        <tr>
          <td>الحوكمة وسجل التدقيق (Audit Trail)</td>
          <td>${report.auditLogsCount} عملية موثقة</td>
          <td>مستوى الصلاحية المطلوبة: ${ANNUAL_REPORTS_PERMISSION_LABEL} (${ANNUAL_REPORTS_PERMISSION_KEY})</td>
        </tr>
      </tbody>
    </table>

    ${report.notes ? `<div class="notes"><strong>ملاحظات وتوصيات الإدارة:</strong><p style="margin:6px 0 0">${escapeHtml(report.notes)}</p></div>` : ""}

    <div class="footer">
      <span>TechnoLabs Pro — نظام إدارة التقارير السنوية</span>
      <span>Seal: ${escapeHtml(report.verificationSeal)}</span>
    </div>
  </div>
</body>
</html>`;
}
