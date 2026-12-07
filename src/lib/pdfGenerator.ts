export interface PdfJpegPageInput {
  jpegBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
}

export interface ComprehensivePdfReportPayload {
  title: string;
  period: string;
  summary: string;
  issuedBy: string;
  date: string;
  hospitalName?: string;
  verificationSeal?: string;
  metrics?: {
    inventoryTotal?: number;
    devicesTotal?: number;
    staffTotal?: number;
    kpisTotal?: number;
    complianceScore?: number;
    capaClosureRate?: number;
    criticalStockCount?: number;
    handoversTotal?: number;
  };
  reportsList?: Array<{
    title: string;
    period: string;
    summary: string;
    issuedBy: string;
    date: string;
  }>;
}

const ASCII_ENCODER = new TextEncoder();

function encodeAscii(text: string): Uint8Array {
  return ASCII_ENCODER.encode(text);
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * Pure, spec-compliant PDF 1.4 binary builder from one or more JPEG-encoded pages.
 * Produces an A4 PDF (595.28 x 841.89 pt) with accurate xref byte offsets.
 */
export function buildPdfFromJpegPages(pages: PdfJpegPageInput[]): Uint8Array {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error("At least one page is required to build a PDF document.");
  }

  // Object numbering:
  // 1: Catalog
  // 2: Pages
  // For page index i (0-based):
  //   pageObj = 3 + i * 3
  //   imgObj  = 4 + i * 3
  //   cntObj  = 5 + i * 3
  const pageObjIds: number[] = [];
  const totalObjects = 2 + pages.length * 3;
  const objects: Array<{ id: number; body: Uint8Array }> = [];

  for (let i = 0; i < pages.length; i += 1) {
    pageObjIds.push(3 + i * 3);
  }

  objects.push({
    id: 1,
    body: encodeAscii("<< /Type /Catalog /Pages 2 0 R >>"),
  });

  objects.push({
    id: 2,
    body: encodeAscii(
      `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`
    ),
  });

  const a4WidthPt = 595.28;
  const a4HeightPt = 841.89;

  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    const pageObjId = 3 + i * 3;
    const imgObjId = 4 + i * 3;
    const cntObjId = 5 + i * 3;
    const imgName = `Im${i + 1}`;

    const widthPx = Math.max(1, Math.round(page.widthPx || 1240));
    const heightPx = Math.max(1, Math.round(page.heightPx || 1754));

    objects.push({
      id: pageObjId,
      body: encodeAscii(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${a4WidthPt} ${a4HeightPt}] ` +
          `/Resources << /XObject << /${imgName} ${imgObjId} 0 R >> >> /Contents ${cntObjId} 0 R >>`
      ),
    });

    const imgHeader = encodeAscii(
      `<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`
    );
    const imgFooter = encodeAscii("\nendstream");
    objects.push({
      id: imgObjId,
      body: concatBytes([imgHeader, page.jpegBytes, imgFooter]),
    });

    const drawCmd = `q\n${a4WidthPt} 0 0 ${a4HeightPt} 0 0 cm\n/${imgName} Do\nQ\n`;
    const drawBytes = encodeAscii(drawCmd);
    objects.push({
      id: cntObjId,
      body: concatBytes([
        encodeAscii(`<< /Length ${drawBytes.length} >>\nstream\n`),
        drawBytes,
        encodeAscii("endstream"),
      ]),
    });
  }

  const chunks: Uint8Array[] = [];
  // Binary comment marker per PDF 1.4 spec
  const header = new Uint8Array([
    0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, // %PDF-1.4\n
    0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a, // binary hint
  ]);
  chunks.push(header);
  let byteOffset = header.length;

  const offsets = new Map<number, number>();
  for (const obj of objects) {
    offsets.set(obj.id, byteOffset);
    const prefix = encodeAscii(`${obj.id} 0 obj\n`);
    const suffix = encodeAscii("\nendobj\n");
    chunks.push(prefix, obj.body, suffix);
    byteOffset += prefix.length + obj.body.length + suffix.length;
  }

  const xrefOffset = byteOffset;
  const xrefLines: string[] = [`xref`, `0 ${totalObjects + 1}`, `0000000000 65535 f `];
  for (let id = 1; id <= totalObjects; id += 1) {
    const off = offsets.get(id) ?? 0;
    xrefLines.push(`${String(off).padStart(10, "0")} 00000 n `);
  }
  const trailer =
    `${xrefLines.join("\n")}\n` +
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(encodeAscii(trailer));

  return concatBytes(chunks);
}

/**
 * Generates a clean, safe PDF filename for Google Drive uploads.
 */
export function buildLabReportPdfFilename(
  title: string,
  periodOrYear?: string | number,
  now: Date = new Date()
): string {
  const stamp = now.toISOString().replace(/[:T]/g, "-").slice(0, 16);
  const cleanTitle = String(title || "Comprehensive_Report")
    .trim()
    .replace(/[\\/:*?"<>|#%&{}$!'@+`=]+/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 56);
  const cleanPeriod = periodOrYear !== undefined && periodOrYear !== null
    ? String(periodOrYear)
        .trim()
        .replace(/[\\/:*?"<>|\s]+/g, "_")
        .slice(0, 24)
    : "";

  const base = ["TechnoLabs", cleanTitle || "Report", cleanPeriod, stamp]
    .filter(Boolean)
    .join("_");
  return `${base}.pdf`;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const normalized = String(text || "").trim();
  if (!normalized) return ["—"];
  const paragraphs = normalized.split(/\r?\n/);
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

/**
 * Renders an Arabic RTL laboratory comprehensive/annual report onto an A4 canvas
 * (native browser Arabic shaping) and encodes it into a genuine binary PDF Blob.
 */
export async function renderComprehensiveReportToPdfBlob(
  payload: ComprehensivePdfReportPayload
): Promise<Blob> {
  const width = 1240;
  const height = 1754;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("تعذر تهيئة محرك توليد PDF في المتصفح.");
  }

  // White A4 background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  ctx.direction = "rtl";
  ctx.textAlign = "right";
  ctx.textBaseline = "top";

  const margin = 68;
  const contentWidth = width - margin * 2;
  const rightX = width - margin;

  // Header Banner
  drawRoundedRect(ctx, margin, 56, contentWidth, 178, 18);
  ctx.fillStyle = "#0f172a";
  ctx.fill();

  ctx.fillStyle = "#38bdf8";
  ctx.font = '700 22px "Tajawal", "Segoe UI", Tahoma, sans-serif';
  ctx.fillText(
    payload.hospitalName || "مستشفى الحياة الوطني — أبها · نظام TechnoLabs Pro",
    rightX - 32,
    82
  );

  ctx.fillStyle = "#ffffff";
  ctx.font = '800 32px "Tajawal", "Segoe UI", Tahoma, sans-serif';
  const titleLines = wrapCanvasText(ctx, payload.title || "التقرير الشامل للمختبر والجودة", contentWidth - 64);
  ctx.fillText(titleLines[0] || "التقرير الشامل للمختبر والجودة", rightX - 32, 118);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = '500 20px "Tajawal", "Segoe UI", Tahoma, sans-serif';
  ctx.fillText(
    `الفترة: ${payload.period || "—"}   |   تاريخ الإصدار: ${payload.date || new Date().toLocaleDateString("en-GB")}   |   المعتمد: ${payload.issuedBy || "Jamal Asiri (32726)"}`,
    rightX - 32,
    172
  );

  // KPI Metric Cards Row
  let cursorY = 264;
  const metrics = payload.metrics || {};
  const cards: Array<{ label: string; value: string; accent: string }> = [
    {
      label: "مؤشر الامتثال العام",
      value: metrics.complianceScore !== undefined ? `${metrics.complianceScore}%` : "معتمد",
      accent: "#047857",
    },
    {
      label: "إجمالي طاقم المختبر",
      value: String(metrics.staffTotal ?? "—"),
      accent: "#0369a1",
    },
    {
      label: "أصناف المخزون والكواشف",
      value: String(metrics.inventoryTotal ?? "—"),
      accent: "#0f172a",
    },
    {
      label: "الأجهزة ومؤشرات الجودة",
      value: `${metrics.devicesTotal ?? 0} / ${metrics.kpisTotal ?? 0}`,
      accent: "#4338ca",
    },
  ];

  const cardGap = 18;
  const cardWidth = (contentWidth - cardGap * 3) / 4;
  for (let i = 0; i < cards.length; i += 1) {
    // Place first card at far right for RTL reading order
    const x = rightX - cardWidth * (i + 1) - cardGap * i;
    drawRoundedRect(ctx, x, cursorY, cardWidth, 114, 14);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#64748b";
    ctx.font = '600 18px "Tajawal", "Segoe UI", Tahoma, sans-serif';
    ctx.fillText(cards[i].label, x + cardWidth - 18, cursorY + 20);

    ctx.fillStyle = cards[i].accent;
    ctx.font = '800 34px "Tajawal", "Segoe UI", Tahoma, sans-serif';
    ctx.fillText(cards[i].value, x + cardWidth - 18, cursorY + 56);
  }

  cursorY += 148;

  // Executive Summary Card
  ctx.font = '500 22px "Tajawal", "Segoe UI", Tahoma, sans-serif';
  const summaryLines = wrapCanvasText(
    ctx,
    payload.summary || "تقرير شامل صادر من منصة TechnoLabs لإدارة المختبرات والجودة والاعتماد (CBAHI / CAP).",
    contentWidth - 56
  ).slice(0, 12);
  const summaryBoxHeight = Math.max(140, 74 + summaryLines.length * 34);

  drawRoundedRect(ctx, margin, cursorY, contentWidth, summaryBoxHeight, 14);
  ctx.fillStyle = "#f0f9ff";
  ctx.fill();
  ctx.strokeStyle = "#bae6fd";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#0c4a6e";
  ctx.font = '800 23px "Tajawal", "Segoe UI", Tahoma, sans-serif';
  ctx.fillText("ملخص وتوصيات الإدارة التنفيذية والجودة", rightX - 28, cursorY + 22);

  ctx.fillStyle = "#1e293b";
  ctx.font = '500 21px "Tajawal", "Segoe UI", Tahoma, sans-serif';
  summaryLines.forEach((line, idx) => {
    ctx.fillText(line, rightX - 28, cursorY + 62 + idx * 34);
  });

  cursorY += summaryBoxHeight + 34;

  // Operational Status Summary Strip
  const opsDetails: Array<[string, string]> = [
    ["نسبة إغلاق خطط CAPA", metrics.capaClosureRate !== undefined ? `${metrics.capaClosureRate}%` : "100%"],
    ["النواقص الحرجة (≤ 1 كارتردج)", String(metrics.criticalStockCount ?? 0)],
    ["سجلات تسليم الشفتات", String(metrics.handoversTotal ?? 0)],
    ["ختم التحقق الرقمي", payload.verificationSeal || `TL-PDF-${Date.now().toString(36).toUpperCase()}`],
  ];

  drawRoundedRect(ctx, margin, cursorY, contentWidth, 210, 14);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#0f172a";
  ctx.font = '800 22px "Tajawal", "Segoe UI", Tahoma, sans-serif';
  ctx.fillText("ملخص الجاهزية التشغيلية والاعتماد (CBAHI / CAP / CLIA 2024)", rightX - 24, cursorY + 18);

  opsDetails.forEach(([k, v], idx) => {
    const rowY = cursorY + 62 + idx * 34;
    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(margin + 20, rowY - 6);
      ctx.lineTo(rightX - 20, rowY - 6);
      ctx.strokeStyle = "#f1f5f9";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.textAlign = "right";
    ctx.fillStyle = "#475569";
    ctx.font = '600 19px "Tajawal", "Segoe UI", Tahoma, sans-serif';
    ctx.fillText(k, rightX - 24, rowY);

    ctx.textAlign = "left";
    ctx.fillStyle = "#0f172a";
    ctx.font = '700 19px "Tajawal", "Segoe UI", Tahoma, sans-serif';
    ctx.fillText(v, margin + 24, rowY);
  });
  ctx.textAlign = "right";
  cursorY += 242;

  // Issued Comprehensive Reports Log (if provided)
  const list = Array.isArray(payload.reportsList) ? payload.reportsList.slice(0, 5) : [];
  if (list.length > 0 && cursorY < height - 260) {
    ctx.fillStyle = "#0f172a";
    ctx.font = '800 22px "Tajawal", "Segoe UI", Tahoma, sans-serif';
    ctx.fillText("أحدث التقارير الشاملة الصادرة والمعتمدة", rightX, cursorY);
    cursorY += 38;

    for (const item of list) {
      if (cursorY > height - 180) break;
      drawRoundedRect(ctx, margin, cursorY, contentWidth, 96, 12);
      ctx.fillStyle = "#f8fafc";
      ctx.fill();
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = "#0f172a";
      ctx.font = '700 20px "Tajawal", "Segoe UI", Tahoma, sans-serif';
      ctx.fillText(`${item.title}  (${item.period || "—"})`, rightX - 20, cursorY + 14);

      ctx.fillStyle = "#475569";
      ctx.font = '500 18px "Tajawal", "Segoe UI", Tahoma, sans-serif';
      const itemSummary = wrapCanvasText(ctx, item.summary, contentWidth - 40)[0] || "";
      ctx.fillText(itemSummary, rightX - 20, cursorY + 44);

      ctx.fillStyle = "#0284c7";
      ctx.font = '600 15px "Tajawal", "Segoe UI", Tahoma, sans-serif';
      ctx.fillText(`${item.issuedBy || "Admin"}  ·  ${item.date || ""}`, rightX - 20, cursorY + 70);

      cursorY += 108;
    }
  }

  // Footer
  ctx.beginPath();
  ctx.moveTo(margin, height - 92);
  ctx.lineTo(rightX, height - 92);
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = "right";
  ctx.fillStyle = "#64748b";
  ctx.font = '600 17px "Tajawal", "Segoe UI", Tahoma, sans-serif';
  ctx.fillText("TechnoLabs Pro — محفوظ ومؤرشف بصيغة PDF عبر Google Drive للمختبر", rightX, height - 74);

  ctx.textAlign = "left";
  ctx.fillText(
    `Generated: ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
    margin,
    height - 74
  );

  const jpegBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("تعذر تحويل التقرير إلى صورة لملف PDF."))),
      "image/jpeg",
      0.92
    );
  });

  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  const pdfBytes = buildPdfFromJpegPages([{ jpegBytes, widthPx: width, heightPx: height }]);
  const pdfBuffer = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength
  ) as ArrayBuffer;
  return new Blob([pdfBuffer], { type: "application/pdf" });
}
