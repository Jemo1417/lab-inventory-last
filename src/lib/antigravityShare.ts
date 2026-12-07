export type AntigravityShareMode = "anyone" | "user";

export interface AntigravityShareConfig {
  mode: AntigravityShareMode;
  collaboratorEmail?: string;
}

export interface AntigravityHandoffParams {
  appName?: string;
  liveAppUrl: string;
  sharedAppUrl: string;
  customDomainUrl: string;
  driveFileName: string;
  driveViewUrl: string;
  driveDownloadUrl: string;
  shareSummary: string;
}

export const DEFAULT_APP_URLS = {
  devAppUrl: "https://ais-dev-adp5cgtv5ppg2ssuckwbz2-458682603893.europe-west3.run.app",
  sharedAppUrl: "https://ais-pre-adp5cgtv5ppg2ssuckwbz2-458682603893.europe-west3.run.app",
  customDomainUrl: "https://technolabs.online",
  pagesUrl: "https://technolabs-online.pages.dev",
} as const;

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateAntigravityShareConfig(
  config: AntigravityShareConfig
): { ok: true; permissionBody: Record<string, string>; label: string } | { ok: false; error: string } {
  if (config.mode === "anyone") {
    return {
      ok: true,
      permissionBody: { role: "reader", type: "anyone" },
      label: "أي شخص لديه الرابط (للقراءة فقط — متوافق مع Antigravity)",
    };
  }

  const email = String(config.collaboratorEmail || "").trim().toLowerCase();
  if (!email || !SIMPLE_EMAIL_REGEX.test(email) || email.length > 180) {
    return {
      ok: false,
      error: "يرجى إدخال بريد إلكتروني صحيح لحساب Google / Antigravity المستهدف للمشاركة.",
    };
  }

  return {
    ok: true,
    permissionBody: {
      role: "reader",
      type: "user",
      emailAddress: email,
    },
    label: `مشاركة خاصة للقراءة فقط مع ${email}`,
  };
}

export function buildDriveUrlsFromFileId(fileId: string, webViewLink?: string): {
  viewUrl: string;
  downloadUrl: string;
} {
  const safeId = encodeURIComponent(fileId);
  const viewUrl =
    webViewLink && /^https:\/\/drive\.google\.com\//.test(webViewLink)
      ? webViewLink
      : `https://drive.google.com/file/d/${safeId}/view?usp=sharing`;
  const downloadUrl = `https://drive.google.com/uc?export=download&id=${safeId}`;
  return { viewUrl, downloadUrl };
}

export function buildAntigravityHandoffPrompt(params: AntigravityHandoffParams): string {
  const title = params.appName || "TechnoLabs Pro";
  return [
    `=== ${title} — Antigravity Handoff Bundle ===`,
    `Archive File: ${params.driveFileName}`,
    `Sharing Scope: ${params.shareSummary}`,
    ``,
    `1) Google Drive Project Package:`,
    `- Open in Drive: ${params.driveViewUrl}`,
    `- Direct ZIP Download: ${params.driveDownloadUrl}`,
    ``,
    `2) Live Application URLs:`,
    `- Primary App URL: ${params.liveAppUrl}`,
    `- Shared Preview URL: ${params.sharedAppUrl}`,
    `- Custom Domain (Cloudflare): ${params.customDomainUrl}`,
    ``,
    `3) Quick Start in Antigravity:`,
    `Download and extract ${params.driveFileName}, copy .env.example -> .env, then run:`,
    `npm install && npm run dev`,
    `Modules: / (Lab Hub) · /lot (Lot Verification v2.5) · /kpi (Quality KPI v3.5)`,
  ].join("\n");
}

function crc32Bytes(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Pure browser-safe PKZIP (method 0 / STORE) fallback generator so archive export still
 * succeeds cleanly when /api/devops/export-zip is unavailable on static hosting.
 */
export function buildClientStoredZipBytes(
  files: Array<{ path: string; content: string }>
): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const cleanPath = file.path.replace(/\\/g, "/").replace(/^\/+/, "");
    const nameBytes = encoder.encode(cleanPath);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32Bytes(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    localParts.push(local, dataBytes);
    centralParts.push(central);
    offset += local.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}
