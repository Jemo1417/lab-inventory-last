import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildCleanProjectZip,
  buildZipArchive,
  computeCrc32,
  shouldIncludeBundlePath,
} from "./projectBundle.ts";

test("computeCrc32 matches standard IEEE 802.3 vector", () => {
  assert.equal(computeCrc32(Buffer.from("123456789", "utf8")), 0xcbf43926);
});

test("shouldIncludeBundlePath blocks secrets, local DBs, and build caches while allowing dotfiles like .env.example and .github workflows", () => {
  assert.equal(shouldIncludeBundlePath("src/App.tsx"), true);
  assert.equal(shouldIncludeBundlePath(".env.example"), true);
  assert.equal(shouldIncludeBundlePath(".github/workflows/deploy-cloudflare.yml"), true);
  assert.equal(shouldIncludeBundlePath("wrangler.toml"), true);
  assert.equal(shouldIncludeBundlePath("schema.sql"), true);

  assert.equal(shouldIncludeBundlePath(".env"), false);
  assert.equal(shouldIncludeBundlePath(".env.local"), false);
  assert.equal(shouldIncludeBundlePath(".env.production"), false);
  assert.equal(shouldIncludeBundlePath(".data/technolabs.db"), false);
  assert.equal(shouldIncludeBundlePath("data/master.json"), false);
  assert.equal(shouldIncludeBundlePath("node_modules/react/index.js"), false);
  assert.equal(shouldIncludeBundlePath("dist/index.html"), false);
  assert.equal(shouldIncludeBundlePath(".git/config"), false);
  assert.equal(shouldIncludeBundlePath(".playwright-cli/page.png"), false);
  assert.equal(shouldIncludeBundlePath("secrets/service-account-prod.json"), false);
  assert.equal(shouldIncludeBundlePath("../outside.txt"), false);
});

test("buildZipArchive writes valid PKZIP local headers and End-of-Central-Directory footer", () => {
  const zip = buildZipArchive([
    { path: "hello.txt", content: Buffer.from("TechnoLabs Archive Test Content ".repeat(8), "utf8") },
    { path: "nested/config.json", content: Buffer.from('{"ok":true}', "utf8") },
  ]);

  // Local file header magic PK\x03\x04
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  // End of Central Directory signature PK\x05\x06 within final 22 bytes
  const eocdOffset = zip.length - 22;
  assert.equal(zip.readUInt32LE(eocdOffset), 0x06054b50);
  // Total entries in EOCD = 2
  assert.equal(zip.readUInt16LE(eocdOffset + 10), 2);
});

test("buildCleanProjectZip filters secrets from temporary project tree and injects ANTIGRAVITY_HANDOFF.md", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tl-bundle-"));
  try {
    fs.mkdirSync(path.join(tmpDir, "src"), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, ".github", "workflows"), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, ".data"), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, "node_modules", "pkg"), { recursive: true });

    fs.writeFileSync(path.join(tmpDir, "package.json"), '{"name":"technolabs-test"}', "utf8");
    fs.writeFileSync(path.join(tmpDir, ".env.example"), "GEMINI_API_KEY=\n", "utf8");
    fs.writeFileSync(path.join(tmpDir, ".env"), "GEMINI_API_KEY=TOP_SECRET_123\n", "utf8");
    fs.writeFileSync(path.join(tmpDir, ".data", "technolabs.db"), "binary-db", "utf8");
    fs.writeFileSync(path.join(tmpDir, "node_modules", "pkg", "index.js"), "module.exports={};", "utf8");
    fs.writeFileSync(path.join(tmpDir, "src", "main.tsx"), "console.log('hi');", "utf8");
    fs.writeFileSync(path.join(tmpDir, ".github", "workflows", "ci.yml"), "name: CI\n", "utf8");

    const { zipBuffer, summary } = buildCleanProjectZip(tmpDir, {
      liveAppUrl: "https://example.run.app",
    });

    assert.equal(zipBuffer.readUInt32LE(0), 0x04034b50);
    assert.ok(summary.includedPaths.includes("package.json"));
    assert.ok(summary.includedPaths.includes(".env.example"));
    assert.ok(summary.includedPaths.includes("src/main.tsx"));
    assert.ok(summary.includedPaths.includes(".github/workflows/ci.yml"));
    assert.ok(summary.includedPaths.includes("ANTIGRAVITY_HANDOFF.md"));

    assert.equal(summary.includedPaths.includes(".env"), false);
    assert.equal(summary.includedPaths.some((p) => p.startsWith(".data/")), false);
    assert.equal(summary.includedPaths.some((p) => p.startsWith("node_modules/")), false);
    assert.ok(summary.excludedCount >= 3);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("buildCleanProjectZip packages real TechnoLabs workspace without secrets", () => {
  const rootDir = path.resolve(process.cwd());
  const { zipBuffer, summary } = buildCleanProjectZip(rootDir);

  assert.equal(zipBuffer.readUInt32LE(0), 0x04034b50);
  assert.ok(summary.fileCount >= 25, `Expected >=25 files, got ${summary.fileCount}`);
  assert.ok(summary.includedPaths.includes("package.json"));
  assert.ok(summary.includedPaths.includes("server.ts"));
  assert.ok(summary.includedPaths.includes("wrangler.toml"));
  assert.ok(summary.includedPaths.includes("schema.sql"));
  assert.ok(summary.includedPaths.includes("ANTIGRAVITY_HANDOFF.md"));
  assert.equal(summary.includedPaths.includes(".env"), false);
  assert.equal(summary.includedPaths.some((p) => p.startsWith("node_modules/")), false);
  assert.equal(summary.includedPaths.some((p) => p.startsWith(".data/")), false);
});
