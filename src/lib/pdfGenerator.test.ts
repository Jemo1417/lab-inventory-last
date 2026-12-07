import test from "node:test";
import assert from "node:assert/strict";
import { buildLabReportPdfFilename, buildPdfFromJpegPages } from "./pdfGenerator";

test("buildPdfFromJpegPages produces valid spec-compliant PDF 1.4 binary for single and multi-page inputs", () => {
  const fakeJpeg1 = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0xff, 0xd9]);
  const fakeJpeg2 = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x11, 0x22, 0x33, 0xff, 0xd9]);

  const singlePdf = buildPdfFromJpegPages([{ jpegBytes: fakeJpeg1, widthPx: 1240, heightPx: 1754 }]);
  const singleText = new TextDecoder("latin1").decode(singlePdf);

  assert.ok(singleText.startsWith("%PDF-1.4\n"));
  assert.ok(singleText.includes("/Type /Catalog /Pages 2 0 R"));
  assert.ok(singleText.includes("/Count 1"));
  assert.ok(singleText.includes("/Filter /DCTDecode"));
  assert.ok(singleText.includes("/MediaBox [0 0 595.28 841.89]"));
  assert.ok(singleText.includes("xref\n0 6\n"));
  assert.ok(singleText.includes("trailer\n<< /Size 6 /Root 1 0 R >>"));
  assert.ok(singleText.trimEnd().endsWith("%%EOF"));

  // Multi-page PDF checks exact /Count 2 and object count
  const multiPdf = buildPdfFromJpegPages([
    { jpegBytes: fakeJpeg1, widthPx: 1240, heightPx: 1754 },
    { jpegBytes: fakeJpeg2, widthPx: 1240, heightPx: 1754 },
  ]);
  const multiText = new TextDecoder("latin1").decode(multiPdf);
  assert.ok(multiText.includes("/Count 2"));
  assert.ok(multiText.includes("/Kids [3 0 R 6 0 R]"));
  assert.ok(multiText.includes("xref\n0 9\n"));
  assert.ok(multiText.trimEnd().endsWith("%%EOF"));

  assert.throws(() => buildPdfFromJpegPages([]), /At least one page/);
});

test("buildLabReportPdfFilename always returns safe .pdf filenames", () => {
  const fixedDate = new Date("2026-11-20T15:30:00.000Z");
  const name1 = buildLabReportPdfFilename("التقرير الشامل الشهري: للمختبر / 2026", "نوفمبر 2026", fixedDate);
  assert.ok(name1.endsWith(".pdf"));
  assert.ok(!/[\\/:*?"<>|]/.test(name1));
  assert.ok(name1.startsWith("TechnoLabs_"));
  assert.ok(name1.includes("2026-11-20-15-30"));

  const name2 = buildLabReportPdfFilename("   ", undefined, fixedDate);
  assert.equal(name2, "TechnoLabs_Report_2026-11-20-15-30.pdf");
});
