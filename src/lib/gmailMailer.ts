export interface ParsedEmailList {
  valid: string[];
  invalid: string[];
}

export interface MultipartPdfEmailParams {
  to: string[];
  cc?: string[];
  subject: string;
  bodyText: string;
  attachmentFilename: string;
  pdfBytes: Uint8Array;
  fromEmail?: string;
  boundary?: string;
}

const EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/;

/**
 * Parses a comma-, semicolon-, or newline-separated recipient string into
 * deduplicated valid and invalid email arrays.
 */
export function parseAndValidateEmailList(raw: string): ParsedEmailList {
  const tokens = String(raw || "")
    .split(/[,;\n\r]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    const normalized = token.toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);

    if (EMAIL_PATTERN.test(token)) {
      valid.push(token);
    } else {
      invalid.push(token);
    }
  }

  return { valid, invalid };
}

/**
 * Encodes arbitrary binary bytes into standard RFC 4648 Base64 without stack overflow
 * on large PDF buffers. Works in both Node.js and browser environments.
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined" && typeof Buffer.from === "function") {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
  }
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Encodes a UTF-8 string into standard Base64.
 */
export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return uint8ArrayToBase64(bytes);
}

/**
 * Encodes a UTF-8 MIME string into RFC 4648 Base64URL (unpadded) for Gmail API `raw`.
 */
export function toBase64Url(input: string | Uint8Array): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  return uint8ArrayToBase64(bytes)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

/**
 * Encodes non-ASCII email headers (e.g., Arabic subjects) using RFC 2047 UTF-8 Base64 words.
 */
export function encodeMimeHeaderUtf8(value: string): string {
  const sanitized = String(value || "").replace(/[\r\n]+/g, " ").trim();
  if (!sanitized) return "";
  if (/^[\x20-\x7e]+$/.test(sanitized)) {
    return sanitized;
  }
  return `=?UTF-8?B?${utf8ToBase64(sanitized)}?=`;
}

function wrapBase64Lines(base64: string, lineLength = 76): string {
  const lines: string[] = [];
  for (let i = 0; i < base64.length; i += lineLength) {
    lines.push(base64.slice(i, i + lineLength));
  }
  return lines.join("\r\n");
}

function sanitizeAttachmentFilename(filename: string): string {
  const cleaned = String(filename || "TechnoLabs_Report.pdf")
    .replace(/[\r\n"\\/:*?<>|]+/g, "_")
    .trim();
  const ensured = cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
  return ensured || "TechnoLabs_Report.pdf";
}

/**
 * Builds a standards-compliant RFC 2822 multipart/mixed MIME email with a UTF-8 text body
 * and a Base64-encoded PDF attachment, returning both the raw MIME string and the
 * Base64URL-encoded `raw` string required by Gmail API `users.messages.send`.
 */
export function buildMultipartPdfEmailMime(params: MultipartPdfEmailParams): {
  mimeMessage: string;
  rawBase64Url: string;
} {
  if (!Array.isArray(params.to) || params.to.length === 0) {
    throw new Error("At least one valid recipient email address is required.");
  }
  if (!(params.pdfBytes instanceof Uint8Array) || params.pdfBytes.length === 0) {
    throw new Error("PDF attachment bytes cannot be empty.");
  }

  const boundary =
    params.boundary || `technolabs_pdf_boundary_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const safeFilename = sanitizeAttachmentFilename(params.attachmentFilename);
  const encodedFilenameHeader = encodeMimeHeaderUtf8(safeFilename);
  const encodedBody = wrapBase64Lines(utf8ToBase64(params.bodyText || ""));
  const encodedPdf = wrapBase64Lines(uint8ArrayToBase64(params.pdfBytes));

  const headers: string[] = [
    `To: ${params.to.join(", ")}`,
  ];
  if (params.cc && params.cc.length > 0) {
    headers.push(`Cc: ${params.cc.join(", ")}`);
  }
  if (params.fromEmail) {
    headers.push(`From: ${params.fromEmail}`);
  }
  headers.push(
    `Subject: ${encodeMimeHeaderUtf8(params.subject || "التقرير الإداري المجمع — TechnoLabs")}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`
  );

  const parts = [
    headers.join("\r\n"),
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encodedBody,
    "",
    `--${boundary}`,
    `Content-Type: application/pdf; name="${encodedFilenameHeader}"`,
    `Content-Disposition: attachment; filename="${encodedFilenameHeader}"`,
    "Content-Transfer-Encoding: base64",
    "",
    encodedPdf,
    "",
    `--${boundary}--`,
    "",
  ];

  const mimeMessage = parts.join("\r\n");
  return {
    mimeMessage,
    rawBase64Url: toBase64Url(mimeMessage),
  };
}
