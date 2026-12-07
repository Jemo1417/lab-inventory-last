import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAntigravityHandoffPrompt,
  buildClientStoredZipBytes,
  buildDriveUrlsFromFileId,
  validateAntigravityShareConfig,
} from "./antigravityShare.ts";

test("validateAntigravityShareConfig handles anyone mode and validates user email strictly", () => {
  const anyRes = validateAntigravityShareConfig({ mode: "anyone" });
  assert.equal(anyRes.ok, true);
  if (anyRes.ok) {
    assert.deepEqual(anyRes.permissionBody, { role: "reader", type: "anyone" });
  }

  const badEmail = validateAntigravityShareConfig({ mode: "user", collaboratorEmail: "not-an-email" });
  assert.equal(badEmail.ok, false);

  const validUser = validateAntigravityShareConfig({
    mode: "user",
    collaboratorEmail: "  dev@technolabs.online ",
  });
  assert.equal(validUser.ok, true);
  if (validUser.ok) {
    assert.deepEqual(validUser.permissionBody, {
      role: "reader",
      type: "user",
      emailAddress: "dev@technolabs.online",
    });
  }
});

test("buildDriveUrlsFromFileId formats view and direct download URLs", () => {
  const urls = buildDriveUrlsFromFileId("file123_abc");
  assert.equal(urls.viewUrl, "https://drive.google.com/file/d/file123_abc/view?usp=sharing");
  assert.equal(urls.downloadUrl, "https://drive.google.com/uc?export=download&id=file123_abc");

  const withWebView = buildDriveUrlsFromFileId("file123_abc", "https://drive.google.com/file/d/file123_abc/view");
  assert.equal(withWebView.viewUrl, "https://drive.google.com/file/d/file123_abc/view");
});

test("buildAntigravityHandoffPrompt includes archive name, Drive links, and live URLs", () => {
  const prompt = buildAntigravityHandoffPrompt({
    liveAppUrl: "https://technolabs.online",
    sharedAppUrl: "https://ais-pre.example.run.app",
    customDomainUrl: "https://technolabs.online",
    driveFileName: "TechnoLabs_App_Package_2026-12-06.zip",
    driveViewUrl: "https://drive.google.com/file/d/abc/view",
    driveDownloadUrl: "https://drive.google.com/uc?export=download&id=abc",
    shareSummary: "أي شخص لديه الرابط",
  });

  assert.ok(prompt.includes("TechnoLabs_App_Package_2026-12-06.zip"));
  assert.ok(prompt.includes("https://drive.google.com/file/d/abc/view"));
  assert.ok(prompt.includes("https://technolabs.online"));
  assert.ok(prompt.includes("npm install && npm run dev"));
});

test("buildClientStoredZipBytes constructs valid PKZIP headers and EOCD footer", () => {
  const bytes = buildClientStoredZipBytes([
    { path: "wrangler.toml", content: 'name = "technolabs-online"\n' },
    { path: "README.md", content: "# TechnoLabs" },
  ]);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(dv.getUint32(0, true), 0x04034b50);
  const eocdOffset = bytes.length - 22;
  assert.equal(dv.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(dv.getUint16(eocdOffset + 10, true), 2);
});
