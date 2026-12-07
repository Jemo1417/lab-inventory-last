import {
  ADMIN_REPORT_SECTION_META,
  buildAdminBundlePdfFilename,
  type AdminReportBundle,
} from "./adminReports";
import { buildPdfFromJpegPages, type PdfJpegPageInput } from "./pdfGenerator";

const PAGE_WIDTH = 1240;
const PAGE_HEIGHT = 1754;
const MARGIN = 64;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const RIGHT_X = PAGE_WIDTH - MARGIN;
const FONT_STACK = '"Cairo", "Plus Jakarta Sans", "Segoe UI", Tahoma, sans-serif';
const MONO_STACK = '"JetBrains Mono", ui-monospace, Menlo, monospace';

function createPageCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = PAGE_WIDTH;
  canvas.height = PAGE_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("تعذر تهيئة محرك توليد PDF في المتصفح.");
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.textBaseline = "top";
  return { canvas, ctx };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const clean = String(text || "").trim();
  if (!clean) return ["—"];
  const paragraphs = clean.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const str = String(text || "—").trim();
  if (ctx.measureText(str).width <= maxWidth) return str;
  let out = str;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function drawPageHeader(
  ctx: CanvasRenderingContext2D,
  options: {
    hospitalName: string;
    title: string;
    subtitle: string;
    periodLabel: string;
    seal: string;
  }
): number {
  drawRoundedRect(ctx, MARGIN, 48, CONTENT_WIDTH, 152, 16);
  ctx.fillStyle = "#0f172a";
  ctx.fill();

  ctx.textAlign = "right";
  ctx.fillStyle = "#38bdf8";
  ctx.font = `700 18px ${FONT_STACK}`;
  ctx.fillText(options.hospitalName, RIGHT_X - 28, 70);

  ctx.fillStyle = "#ffffff";
  ctx.font = `800 30px ${FONT_STACK}`;
  ctx.fillText(truncateText(ctx, options.title, CONTENT_WIDTH - 240), RIGHT_X - 28, 102);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = `500 17px ${FONT_STACK}`;
  ctx.fillText(`${options.subtitle}   ·   الفترة: ${options.periodLabel}`, RIGHT_X - 28, 150);

  // Verification seal on left side of banner
  ctx.textAlign = "left";
  ctx.fillStyle = "#94a3b8";
  ctx.font = `600 14px ${FONT_STACK}`;
  ctx.fillText("ختم التحقق الرقمي", MARGIN + 28, 76);

  ctx.fillStyle = "#e2e8f0";
  ctx.font = `600 16px ${MONO_STACK}`;
  ctx.fillText(options.seal, MARGIN + 28, 102);

  ctx.textAlign = "right";
  return 226;
}

function drawPageFooter(
  ctx: CanvasRenderingContext2D,
  bundle: AdminReportBundle,
  pageNumber: number,
  totalPages: number
) {
  ctx.beginPath();
  ctx.moveTo(MARGIN, PAGE_HEIGHT - 84);
  ctx.lineTo(RIGHT_X, PAGE_HEIGHT - 84);
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = "right";
  ctx.fillStyle = "#64748b";
  ctx.font = `600 15px ${FONT_STACK}`;
  ctx.fillText(
    `TechnoLabs Pro — التقارير الإدارية المجمعة · أُعد بواسطة: ${bundle.generatedBy}`,
    RIGHT_X,
    PAGE_HEIGHT - 64
  );

  ctx.textAlign = "left";
  ctx.fillStyle = "#475569";
  ctx.font = `600 15px ${MONO_STACK}`;
  ctx.fillText(
    `Page ${pageNumber} / ${totalPages}   |   ${bundle.generatedAtDisplay}`,
    MARGIN,
    PAGE_HEIGHT - 64
  );
  ctx.textAlign = "right";
}

function drawMetricRow(
  ctx: CanvasRenderingContext2D,
  y: number,
  items: Array<{ label: string; value: string; sub: string; accent: string }>
): number {
  const gap = 16;
  const width = (CONTENT_WIDTH - gap * (items.length - 1)) / items.length;
  const height = 112;

  for (let i = 0; i < items.length; i += 1) {
    const x = RIGHT_X - width * (i + 1) - gap * i;
    drawRoundedRect(ctx, x, y, width, height, 12);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.textAlign = "right";
    ctx.fillStyle = "#475569";
    ctx.font = `700 16px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, items[i].label, width - 28), x + width - 16, y + 16);

    ctx.fillStyle = items[i].accent;
    ctx.font = `800 32px ${FONT_STACK}`;
    ctx.fillText(items[i].value, x + width - 16, y + 44);

    ctx.fillStyle = "#64748b";
    ctx.font = `500 13px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, items[i].sub, width - 28), x + width - 16, y + 84);
  }
  return y + height + 28;
}

interface TableColumn<T> {
  header: string;
  widthRatio: number;
  align?: "right" | "left";
  mono?: boolean;
  getValue: (row: T) => string;
  getColor?: (row: T) => string;
}

function drawRtlTable<T>(
  ctx: CanvasRenderingContext2D,
  startY: number,
  columns: TableColumn<T>[],
  rows: T[],
  emptyMessage: string,
  maxRows = 18
): number {
  let y = startY;
  const colWidths = columns.map((c) => c.widthRatio * CONTENT_WIDTH);

  // Header bar
  drawRoundedRect(ctx, MARGIN, y, CONTENT_WIDTH, 46, 8);
  ctx.fillStyle = "#f1f5f9";
  ctx.fill();
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.stroke();

  let cursorRight = RIGHT_X;
  for (let i = 0; i < columns.length; i += 1) {
    const col = columns[i];
    const w = colWidths[i];
    ctx.fillStyle = "#1e293b";
    ctx.font = `700 15px ${FONT_STACK}`;
    if (col.align === "left") {
      ctx.textAlign = "left";
      ctx.fillText(truncateText(ctx, col.header, w - 18), cursorRight - w + 10, y + 14);
    } else {
      ctx.textAlign = "right";
      ctx.fillText(truncateText(ctx, col.header, w - 18), cursorRight - 10, y + 14);
    }
    cursorRight -= w;
  }
  ctx.textAlign = "right";
  y += 50;

  if (rows.length === 0) {
    drawRoundedRect(ctx, MARGIN, y, CONTENT_WIDTH, 88, 10);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.strokeStyle = "#e2e8f0";
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#64748b";
    ctx.font = `600 18px ${FONT_STACK}`;
    ctx.fillText(emptyMessage, PAGE_WIDTH / 2, y + 32);
    ctx.textAlign = "right";
    return y + 104;
  }

  const visibleRows = rows.slice(0, maxRows);
  const rowHeight = 52;

  for (let rIdx = 0; rIdx < visibleRows.length; rIdx += 1) {
    const row = visibleRows[rIdx];
    if (rIdx % 2 === 1) {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(MARGIN, y, CONTENT_WIDTH, rowHeight);
    }
    ctx.beginPath();
    ctx.moveTo(MARGIN, y + rowHeight);
    ctx.lineTo(RIGHT_X, y + rowHeight);
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.stroke();

    let colRight = RIGHT_X;
    for (let cIdx = 0; cIdx < columns.length; cIdx += 1) {
      const col = columns[cIdx];
      const w = colWidths[cIdx];
      const text = col.getValue(row);
      ctx.fillStyle = col.getColor ? col.getColor(row) : "#0f172a";
      ctx.font = col.mono ? `600 14px ${MONO_STACK}` : `600 15px ${FONT_STACK}`;

      if (col.align === "left") {
        ctx.textAlign = "left";
        ctx.fillText(truncateText(ctx, text, w - 18), colRight - w + 10, y + 17);
      } else {
        ctx.textAlign = "right";
        ctx.fillText(truncateText(ctx, text, w - 18), colRight - 10, y + 17);
      }
      colRight -= w;
    }
    ctx.textAlign = "right";
    y += rowHeight;
  }

  if (rows.length > maxRows) {
    ctx.fillStyle = "#475569";
    ctx.font = `600 14px ${FONT_STACK}`;
    ctx.fillText(
      `+ ${rows.length - maxRows} سجلات إضافية مشمولة ضمن إجمالي المؤشرات أعلاه.`,
      RIGHT_X - 8,
      y + 12
    );
    y += 38;
  }

  return y;
}

function renderCoverPage(bundle: AdminReportBundle, totalPages: number): HTMLCanvasElement {
  const { canvas, ctx } = createPageCanvas();
  const periodLabel = `${bundle.period.startDate} إلى ${bundle.period.endDate}`;

  let y = drawPageHeader(ctx, {
    hospitalName: bundle.hospitalName,
    title: bundle.title,
    subtitle: "ملف التقارير الإدارية التنفيذية المجمّع (PDF)",
    periodLabel,
    seal: bundle.verificationSeal,
  });

  // 4-metric executive summary row
  y = drawMetricRow(ctx, y, [
    {
      label: "أصناف المخزون",
      value: String(bundle.inventory.totalItems),
      sub: `نقص: ${bundle.inventory.lowStockCount} · قرب انتهاء: ${bundle.inventory.expiringSoonCount}`,
      accent: "#0f172a",
    },
    {
      label: "نتائج الطوارئ الحرجة",
      value: String(bundle.critical.totalCount),
      sub: `التزام SLA: ${bundle.critical.slaCompliancePercent}% · متوسط ${bundle.critical.avgResponseMinutes}د`,
      accent: bundle.critical.slaCompliancePercent >= 95 ? "#15803d" : "#b91c1c",
    },
    {
      label: "اختبارات الجودة (EQA)",
      value: `${bundle.eqa.passRatePercent}%`,
      sub: `${bundle.eqa.totalCount} اختبار · CAPA مطلوبة: ${bundle.eqa.capaRequiredCount}`,
      accent: bundle.eqa.unacceptableCount === 0 ? "#0369a1" : "#b45309",
    },
    {
      label: "محتوى الحزمة المجمعة",
      value: `${totalPages} صفحات`,
      sub: `${bundle.selectedSections.length} أقسام تقارير معتمدة`,
      accent: "#0f172a",
    },
  ]);

  // Bundle Table of Contents
  ctx.fillStyle = "#0f172a";
  ctx.font = `800 22px ${FONT_STACK}`;
  ctx.fillText("فهرس التقارير المشمولة في هذه الحزمة", RIGHT_X, y);
  y += 38;

  let pageCounter = 2;
  for (const secKey of bundle.selectedSections) {
    const meta = ADMIN_REPORT_SECTION_META.find((m) => m.key === secKey);
    if (!meta) continue;

    drawRoundedRect(ctx, MARGIN, y, CONTENT_WIDTH, 98, 12);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.textAlign = "right";
    ctx.fillStyle = "#0f172a";
    ctx.font = `800 20px ${FONT_STACK}`;
    ctx.fillText(`${pageCounter - 1}. ${meta.titleAr}`, RIGHT_X - 24, y + 18);

    ctx.fillStyle = "#475569";
    ctx.font = `500 16px ${FONT_STACK}`;
    ctx.fillText(`${meta.subtitleAr}  ·  ${meta.standardRef}`, RIGHT_X - 24, y + 52);

    ctx.textAlign = "left";
    ctx.fillStyle = "#0369a1";
    ctx.font = `700 17px ${FONT_STACK}`;
    ctx.fillText(`صفحة ${pageCounter}`, MARGIN + 24, y + 36);

    ctx.textAlign = "right";
    pageCounter += 1;
    y += 114;
  }

  y += 12;

  // Executive Summary & Recommendations box
  const notesText =
    bundle.executiveNotes ||
    `تم تجميع هذا التقرير الإداري آلياً من قاعدة بيانات المختبر للفترة (${periodLabel}) لدعم مراجعات الإدارة التنفيذية ومتطلبات الاعتماد السريري (CBAHI / CAP / ISO 15189).`;
  ctx.font = `500 18px ${FONT_STACK}`;
  const noteLines = wrapText(ctx, notesText, CONTENT_WIDTH - 48).slice(0, 8);
  const boxHeight = Math.max(136, 72 + noteLines.length * 30);

  drawRoundedRect(ctx, MARGIN, y, CONTENT_WIDTH, boxHeight, 12);
  ctx.fillStyle = "#f0f9ff";
  ctx.fill();
  ctx.strokeStyle = "#bae6fd";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = "#0c4a6e";
  ctx.font = `800 20px ${FONT_STACK}`;
  ctx.fillText("ملخص وملاحظات الإدارة التنفيذية", RIGHT_X - 24, y + 20);

  ctx.fillStyle = "#1e293b";
  ctx.font = `500 18px ${FONT_STACK}`;
  noteLines.forEach((line, idx) => {
    ctx.fillText(line, RIGHT_X - 24, y + 58 + idx * 30);
  });

  y += boxHeight + 30;

  // Metadata Governance Strip
  drawRoundedRect(ctx, MARGIN, y, CONTENT_WIDTH, 168, 12);
  ctx.fillStyle = "#f8fafc";
  ctx.fill();
  ctx.strokeStyle = "#e2e8f0";
  ctx.stroke();

  const metaRows: Array<[string, string]> = [
    ["الفترة الزمنية المختارة", `${bundle.period.labelAr} (${periodLabel})`],
    ["تاريخ ووقت الإصدار", bundle.generatedAtDisplay],
    ["أُعد واعتُمد بواسطة", bundle.generatedBy],
    ["ختم السلامة الرقمية للتقرير", bundle.verificationSeal],
  ];

  metaRows.forEach(([label, val], idx) => {
    const ry = y + 18 + idx * 36;
    ctx.textAlign = "right";
    ctx.fillStyle = "#475569";
    ctx.font = `700 16px ${FONT_STACK}`;
    ctx.fillText(label, RIGHT_X - 22, ry);

    ctx.textAlign = "left";
    ctx.fillStyle = "#0f172a";
    ctx.font = idx === 3 ? `700 16px ${MONO_STACK}` : `700 16px ${FONT_STACK}`;
    ctx.fillText(val, MARGIN + 22, ry);
  });
  ctx.textAlign = "right";

  drawPageFooter(ctx, bundle, 1, totalPages);
  return canvas;
}

function renderInventoryPage(
  bundle: AdminReportBundle,
  pageNumber: number,
  totalPages: number
): HTMLCanvasElement {
  const { canvas, ctx } = createPageCanvas();
  const periodLabel = `${bundle.period.startDate} إلى ${bundle.period.endDate}`;

  let y = drawPageHeader(ctx, {
    hospitalName: bundle.hospitalName,
    title: "ملخص المخزون والكواشف المخبرية (FEFO)",
    subtitle: "تقييم الرصيد الحالي، التنبيهات الحرجة، وتواريخ الصلاحية",
    periodLabel,
    seal: bundle.verificationSeal,
  });

  y = drawMetricRow(ctx, y, [
    { label: "إجمالي الأصناف", value: String(bundle.inventory.totalItems), sub: "كواشف ومستهلكات مسجلة", accent: "#0f172a" },
    { label: "متوفر ومطابق", value: String(bundle.inventory.nominalCount), sub: "فوق الحد الأدنى وساري", accent: "#15803d" },
    { label: "نقص حرج / قرب انتهاء", value: String(bundle.inventory.lowStockCount + bundle.inventory.expiringSoonCount), sub: `نقص: ${bundle.inventory.lowStockCount} · ≤30 يوم: ${bundle.inventory.expiringSoonCount}`, accent: "#b45309" },
    { label: "تشغيلات منتهية", value: String(bundle.inventory.expiredCount), sub: "يتطلب سحب واستبدال فوري", accent: bundle.inventory.expiredCount > 0 ? "#b91c1c" : "#15803d" },
  ]);

  drawRtlTable(
    ctx,
    y,
    [
      { header: "اسم الكاشف / الصنف", widthRatio: 0.28, getValue: (r) => r.name },
      { header: "القسم", widthRatio: 0.13, getValue: (r) => r.category },
      { header: "رقم التشغيلة", widthRatio: 0.14, mono: true, align: "left", getValue: (r) => r.lotNumber },
      { header: "الكمية / الحد", widthRatio: 0.13, mono: true, align: "left", getValue: (r) => `${r.quantity} / ${r.minThreshold} ${r.unit}` },
      { header: "تاريخ الانتهاء", widthRatio: 0.14, mono: true, align: "left", getValue: (r) => r.expiryDate },
      {
        header: "الحالة التشغيلية",
        widthRatio: 0.18,
        getValue: (r) => r.statusLabelAr,
        getColor: (r) =>
          r.status === "expired"
            ? "#b91c1c"
            : r.status === "expiring" || r.status === "low"
              ? "#b45309"
              : "#15803d",
      },
    ],
    bundle.inventory.rows,
    "لا توجد أصناف مخزون مسجلة في النظام."
  );

  drawPageFooter(ctx, bundle, pageNumber, totalPages);
  return canvas;
}

function renderCriticalPage(
  bundle: AdminReportBundle,
  pageNumber: number,
  totalPages: number
): HTMLCanvasElement {
  const { canvas, ctx } = createPageCanvas();
  const periodLabel = `${bundle.period.startDate} إلى ${bundle.period.endDate}`;

  let y = drawPageHeader(ctx, {
    hospitalName: bundle.hospitalName,
    title: "سجل نتائج الطوارئ الحرجة وزمن التبليغ (SLA)",
    subtitle: "توثيق الإبلاغ الفوري Read-Back وفق معيار ≤ 15 دقيقة",
    periodLabel,
    seal: bundle.verificationSeal,
  });

  y = drawMetricRow(ctx, y, [
    { label: "إجمالي البلاغات الحرجة", value: String(bundle.critical.totalCount), sub: "خلال الفترة المختارة", accent: "#0f172a" },
    { label: "نسبة الالتزام بـ SLA", value: `${bundle.critical.slaCompliancePercent}%`, sub: "الهدف المعتمد ≥ 95%", accent: bundle.critical.slaCompliancePercent >= 95 ? "#15803d" : "#b91c1c" },
    { label: "تجاوزات زمن التبليغ", value: String(bundle.critical.slaBreachCount), sub: "بلاغات تجاوزت 15 دقيقة", accent: bundle.critical.slaBreachCount > 0 ? "#b91c1c" : "#15803d" },
    { label: "متوسط زمن الاستجابة", value: `${bundle.critical.avgResponseMinutes} د`, sub: "من إصدار النتيجة للتأكيد", accent: "#0369a1" },
  ]);

  drawRtlTable(
    ctx,
    y,
    [
      { header: "التاريخ والوقت", widthRatio: 0.16, mono: true, align: "left", getValue: (r) => r.timeDisplay },
      { header: "المريض / القسم", widthRatio: 0.22, getValue: (r) => r.patient },
      { header: "التحليل والقيمة الحرجة", widthRatio: 0.24, getValue: (r) => `${r.analyte} (${r.value})` },
      { header: "الطبيب المُبلَّغ", widthRatio: 0.16, getValue: (r) => r.notifiedTo },
      { header: "الزمن", widthRatio: 0.08, mono: true, align: "left", getValue: (r) => `${r.responseMinutes}m` },
      {
        header: "تقييم SLA",
        widthRatio: 0.14,
        getValue: (r) => r.statusLabelAr,
        getColor: (r) => (r.slaMet ? "#15803d" : "#b91c1c"),
      },
    ],
    bundle.critical.rows,
    "لا توجد نتائج طوارئ حرجة مسجلة ضمن الفترة الزمنية المختارة."
  );

  drawPageFooter(ctx, bundle, pageNumber, totalPages);
  return canvas;
}

function renderEqaPage(
  bundle: AdminReportBundle,
  pageNumber: number,
  totalPages: number
): HTMLCanvasElement {
  const { canvas, ctx } = createPageCanvas();
  const periodLabel = `${bundle.period.startDate} إلى ${bundle.period.endDate}`;

  let y = drawPageHeader(ctx, {
    hospitalName: bundle.hospitalName,
    title: "نتائج اختبارات الجودة الخارجية (EQA / PT)",
    subtitle: "تحليل معامل الانحراف المعياري (SDI) ومطابقة برامج CAP / Bio-Rad EQAS",
    periodLabel,
    seal: bundle.verificationSeal,
  });

  y = drawMetricRow(ctx, y, [
    { label: "إجمالي اختبارات EQA", value: String(bundle.eqa.totalCount), sub: "دورات الكفاءة خلال الفترة", accent: "#0f172a" },
    { label: "نسبة القبول والأداء", value: `${bundle.eqa.passRatePercent}%`, sub: `مقبول: ${bundle.eqa.acceptableCount} · مراجعة: ${bundle.eqa.reviewCount}`, accent: bundle.eqa.passRatePercent >= 90 ? "#15803d" : "#b45309" },
    { label: "خارج حدود القبول", value: String(bundle.eqa.unacceptableCount), sub: "|SDI| > 2.0", accent: bundle.eqa.unacceptableCount > 0 ? "#b91c1c" : "#15803d" },
    { label: "خطط CAPA المطلوبة", value: String(bundle.eqa.capaRequiredCount), sub: "إجراءات تصحيحية مرتبطة", accent: bundle.eqa.capaRequiredCount > 0 ? "#b45309" : "#0369a1" },
  ]);

  drawRtlTable(
    ctx,
    y,
    [
      { header: "التاريخ", widthRatio: 0.12, mono: true, align: "left", getValue: (r) => r.dateKey },
      { header: "البرنامج / الدورة", widthRatio: 0.19, getValue: (r) => `${r.program} · ${r.cycle}` },
      { header: "التحليل والطريقة", widthRatio: 0.25, getValue: (r) => `${r.analyte} (${r.method})` },
      { header: "نتيجة المختبر", widthRatio: 0.11, mono: true, align: "left", getValue: (r) => String(r.labValue) },
      { header: "متوسط ± SD", widthRatio: 0.13, mono: true, align: "left", getValue: (r) => `${r.peerMean} ± ${r.peerSd}` },
      {
        header: "SDI",
        widthRatio: 0.07,
        mono: true,
        align: "left",
        getValue: (r) => (r.sdi >= 0 ? `+${r.sdi}` : String(r.sdi)),
        getColor: (r) =>
          r.status === "UNACCEPTABLE" ? "#b91c1c" : r.status === "REVIEW" ? "#b45309" : "#15803d",
      },
      {
        header: "الاعتماد",
        widthRatio: 0.13,
        getValue: (r) => r.statusLabelAr,
        getColor: (r) =>
          r.status === "UNACCEPTABLE" ? "#b91c1c" : r.status === "REVIEW" ? "#b45309" : "#15803d",
      },
    ],
    bundle.eqa.rows,
    "لا توجد نتائج اختبارات جودة خارجية (EQA) ضمن الفترة الزمنية المختارة."
  );

  drawPageFooter(ctx, bundle, pageNumber, totalPages);
  return canvas;
}

async function canvasToJpegPage(canvas: HTMLCanvasElement): Promise<PdfJpegPageInput> {
  const jpegBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("تعذر تحويل صفحة التقرير إلى صورة لملف PDF."))),
      "image/jpeg",
      0.92
    );
  });
  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  return { jpegBytes, widthPx: canvas.width, heightPx: canvas.height };
}

/**
 * Generates a multi-page A4 bundled PDF document for the selected administrative report sections.
 */
export async function renderAdminReportBundleToPdf(bundle: AdminReportBundle): Promise<{
  blob: Blob;
  bytes: Uint8Array;
  pageCount: number;
  filename: string;
}> {
  if (bundle.selectedSections.length === 0) {
    throw new Error("يرجى اختيار تقرير واحد على الأقل لتضمينه في ملف PDF المجمع.");
  }

  const totalPages = 1 + bundle.selectedSections.length;
  const canvases: HTMLCanvasElement[] = [renderCoverPage(bundle, totalPages)];

  let pageNumber = 2;
  for (const section of bundle.selectedSections) {
    if (section === "inventory") {
      canvases.push(renderInventoryPage(bundle, pageNumber, totalPages));
    } else if (section === "critical") {
      canvases.push(renderCriticalPage(bundle, pageNumber, totalPages));
    } else if (section === "eqa") {
      canvases.push(renderEqaPage(bundle, pageNumber, totalPages));
    }
    pageNumber += 1;
  }

  const jpegPages = await Promise.all(canvases.map(canvasToJpegPage));
  const bytes = buildPdfFromJpegPages(jpegPages);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([buffer], { type: "application/pdf" });

  return {
    blob,
    bytes,
    pageCount: jpegPages.length,
    filename: buildAdminBundlePdfFilename(bundle),
  };
}
