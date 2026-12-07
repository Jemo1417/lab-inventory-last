import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

export interface BundleEntry {
  path: string;
  content: Buffer;
  mtime?: Date;
}

export interface BundleSummary {
  fileCount: number;
  rawBytes: number;
  zipBytes: number;
  excludedCount: number;
  includedPaths: string[];
}

const EXCLUDED_DIRS = new Set([
  "node_modules",
  "dist",
  ".git",
  ".data",
  "data",
  ".playwright-cli",
  ".wrangler",
  ".aistudio",
  ".cache",
  ".vite",
  "tmp",
  "coverage",
]);

const EXACT_SENSITIVE_FILES = new Set([
  ".env",
  ".env.local",
  ".env.development",
  ".env.production",
  ".env.test",
  ".ds_store",
  "thumbs.db",
  "server.js",
]);

const SENSITIVE_EXTENSIONS = [".db", ".sqlite", ".sqlite3", ".log", ".pem", ".key", ".p12", ".pfx"];

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Pure predicate deciding whether a workspace-relative POSIX path is safe & clean
 * to include in the shared repository archive (zero secrets, zero runtime/build junk).
 */
export function shouldIncludeBundlePath(relPosixPath: string): boolean {
  const normalized = relPosixPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..")) return false;

  const segments = normalized.split("/").filter(Boolean);
  if (segments.length === 0) return false;

  // Reject any excluded directory anywhere in the path
  for (let i = 0; i < segments.length - 1; i++) {
    if (EXCLUDED_DIRS.has(segments[i])) {
      return false;
    }
  }

  const baseName = segments[segments.length - 1];
  const lower = baseName.toLowerCase();

  // If the leaf itself is an excluded dir name
  if (EXCLUDED_DIRS.has(baseName)) return false;

  // Always keep .env.example, block all other .env* files
  if (lower === ".env.example") return true;
  if (lower.startsWith(".env")) return false;

  if (EXACT_SENSITIVE_FILES.has(lower)) return false;
  if (SENSITIVE_EXTENSIONS.some((ext) => lower.endsWith(ext))) return false;
  if (lower.includes("service-account") && lower.endsWith(".json")) return false;

  return true;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getUTCFullYear()));
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

/**
 * Builds a valid standard PKZIP (DEFLATE method 8 + CRC32) buffer with zero external dependencies.
 */
export function buildZipArchive(entries: BundleEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  const sorted = [...entries].sort((a, b) => a.path.localeCompare(b.path));

  for (const entry of sorted) {
    const cleanPath = entry.path.replace(/\\/g, "/").replace(/^\/+/, "");
    const nameBuf = Buffer.from(cleanPath, "utf8");
    const rawBuf = entry.content;
    const crc = computeCrc32(rawBuf);
    const deflated = zlib.deflateRawSync(rawBuf, { level: 6 });
    const useDeflate = deflated.length < rawBuf.length;
    const payload = useDeflate ? deflated : rawBuf;
    const method = useDeflate ? 8 : 0;
    const { dosTime, dosDate } = toDosTimeDate(entry.mtime || new Date());

    // Local File Header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // local file header signature
    localHeader.writeUInt16LE(20, 4); // version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag (bit 11)
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, payload);

    // Central Directory Header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // central dir signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset of local header

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralBuffer = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // End of Central Directory signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // start disk
  eocd.writeUInt16LE(sorted.length, 8); // entries on disk
  eocd.writeUInt16LE(sorted.length, 10); // total entries
  eocd.writeUInt32LE(centralBuffer.length, 12); // central dir size
  eocd.writeUInt32LE(offset, 16); // central dir offset
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, centralBuffer, eocd]);
}

export function buildAntigravityHandoffMarkdown(params: {
  exportedAtIso: string;
  fileCount: number;
  liveAppUrl?: string;
  customDomainUrl?: string;
}): string {
  const liveUrl =
    params.liveAppUrl || "https://ais-pre-adp5cgtv5ppg2ssuckwbz2-458682603893.europe-west3.run.app";
  const cfUrl = params.customDomainUrl || "https://technolabs.online";

  return `# TechnoLabs Pro — Antigravity Handoff & Workspace Guide

Generated: ${params.exportedAtIso}
Total Clean Files Included: ${params.fileCount}
Secrets Excluded: \`.env*\` (except \`.env.example\`), \`.data/\`, \`data/\`, \`node_modules/\`, \`dist/\`, \`.git/\`

## Live Application URLs
- **Primary Shared App URL**: ${liveUrl}
- **Custom Domain (Cloudflare)**: ${cfUrl}
- **Cloudflare Pages Preview**: https://technolabs-online.pages.dev
- **Direct Modules**:
  - Lab Hub: \`/\`
  - Lot Verification v2.5: \`/lot\`
  - Lab Quality KPI System v3.5: \`/kpi\`

## Opening & Running in Antigravity
1. Extract this archive into an empty project folder and open it in **Antigravity**.
2. Copy \`.env.example\` to \`.env\` and configure your environment variables (never commit \`.env\`).
3. Install dependencies and start development server on port 3000:
   \`\`\`bash
   npm install
   npm run dev
   \`\`\`
4. Build & verify production output + Cloudflare configuration:
   \`\`\`bash
   npm run lint
   npm test
   npm run cf:verify
   npm run build
   \`\`\`

## Key Architecture Overview
- **Frontend**: React + TypeScript + Tailwind CSS (\`src/\`) + Lab PWA pages (\`public/technolabs/\`)
- **Backend**: Node.js Express + Vite middleware (\`server.ts\`, \`server/\`)
- **Edge Deployment**: Cloudflare Pages Functions (\`functions/api/worker.ts\`), D1 (\`schema.sql\`), KV (\`wrangler.toml\`)
- **Cloud & Auth**: Firebase Auth + Cloud Firestore (\`firebase-applet-config.json\`, \`firestore.rules\`) + Google Workspace REST APIs (\`src/lib/googleDrive.ts\`, \`src/lib/googleWorkspaceApi.ts\`)
`;
}

export function collectCleanProjectEntries(
  rootDir: string,
  options?: { liveAppUrl?: string; customDomainUrl?: string; maxTotalRawBytes?: number }
): { entries: BundleEntry[]; excludedCount: number } {
  const resolvedRoot = path.resolve(rootDir);
  const maxBytes = options?.maxTotalRawBytes ?? 48 * 1024 * 1024;
  const entries: BundleEntry[] = [];
  let totalRawBytes = 0;
  let excludedCount = 0;

  const walk = (currentDir: string) => {
    const dirents = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const dirent of dirents) {
      const fullPath = path.resolve(currentDir, dirent.name);
      if (!fullPath.startsWith(resolvedRoot + path.sep)) {
        excludedCount++;
        continue;
      }

      const relPosix = path.relative(resolvedRoot, fullPath).replace(/\\/g, "/");
      let lstat: fs.Stats;
      try {
        lstat = fs.lstatSync(fullPath);
      } catch {
        excludedCount++;
        continue;
      }

      if (lstat.isSymbolicLink()) {
        excludedCount++;
        continue;
      }

      if (lstat.isDirectory()) {
        if (EXCLUDED_DIRS.has(dirent.name) || !shouldIncludeBundlePath(`${relPosix}/placeholder`)) {
          excludedCount++;
          continue;
        }
        walk(fullPath);
        continue;
      }

      if (!lstat.isFile()) continue;

      if (!shouldIncludeBundlePath(relPosix)) {
        excludedCount++;
        continue;
      }

      if (totalRawBytes + lstat.size > maxBytes) {
        excludedCount++;
        continue;
      }

      const content = fs.readFileSync(fullPath);
      totalRawBytes += content.length;
      entries.push({
        path: relPosix,
        content,
        mtime: lstat.mtime,
      });
    }
  };

  walk(resolvedRoot);

  // Inject fresh ANTIGRAVITY_HANDOFF.md at the root of the archive
  const handoffContent = Buffer.from(
    buildAntigravityHandoffMarkdown({
      exportedAtIso: new Date().toISOString(),
      fileCount: entries.length + 1,
      liveAppUrl: options?.liveAppUrl,
      customDomainUrl: options?.customDomainUrl,
    }),
    "utf8"
  );

  const withoutExistingHandoff = entries.filter((e) => e.path !== "ANTIGRAVITY_HANDOFF.md");
  withoutExistingHandoff.push({
    path: "ANTIGRAVITY_HANDOFF.md",
    content: handoffContent,
    mtime: new Date(),
  });

  return { entries: withoutExistingHandoff, excludedCount };
}

export function buildCleanProjectZip(
  rootDir: string,
  options?: { liveAppUrl?: string; customDomainUrl?: string }
): { zipBuffer: Buffer; summary: BundleSummary } {
  const { entries, excludedCount } = collectCleanProjectEntries(rootDir, options);
  const zipBuffer = buildZipArchive(entries);
  const rawBytes = entries.reduce((sum, e) => sum + e.content.length, 0);

  return {
    zipBuffer,
    summary: {
      fileCount: entries.length,
      rawBytes,
      zipBytes: zipBuffer.length,
      excludedCount,
      includedPaths: entries.map((e) => e.path).sort(),
    },
  };
}
