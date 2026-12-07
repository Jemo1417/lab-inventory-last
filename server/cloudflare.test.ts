import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateCloudflareSslDiagnostic,
  isPlaceholderAaaaRecord,
  isProtectedEmailRecord,
  resolvePagesProjectName,
} from "./cloudflare";

test("isProtectedEmailRecord protects all iCloud MX/TXT and Resend DKIM/DMARC DNS records", () => {
  assert.equal(isProtectedEmailRecord({ type: "MX", name: "technolabs.online" }), true);
  assert.equal(isProtectedEmailRecord({ type: "TXT", name: "technolabs.online" }), true);
  assert.equal(isProtectedEmailRecord({ type: "TXT", name: "_dmarc.technolabs.online" }), true);
  assert.equal(isProtectedEmailRecord({ type: "TXT", name: "resend._domainkey.technolabs.online" }), true);
  assert.equal(isProtectedEmailRecord({ type: "CNAME", name: "rsend.technolabs.online" }), true);
  assert.equal(isProtectedEmailRecord({ type: "CNAME", name: "send.technolabs.online" }), true);
  assert.equal(isProtectedEmailRecord({ type: "CNAME", name: "sig1._domainkey.technolabs.online" }), true);
});

test("isProtectedEmailRecord allows web CNAME targets (apex & www)", () => {
  assert.equal(isProtectedEmailRecord({ type: "CNAME", name: "technolabs.online" }), false);
  assert.equal(isProtectedEmailRecord({ type: "CNAME", name: "www.technolabs.online" }), false);
});

test("isPlaceholderAaaaRecord detects 100:: dummy records without flagging real IPv6 or email records", () => {
  assert.equal(isPlaceholderAaaaRecord({ type: "AAAA", content: "100::" }), true);
  assert.equal(isPlaceholderAaaaRecord({ type: "AAAA", content: "2a06:98c1:3120::3" }), false);
  assert.equal(isPlaceholderAaaaRecord({ type: "TXT", content: "100::" }), false);
  assert.equal(isProtectedEmailRecord({ type: "AAAA", name: "technolabs.online" }), false);
});

test("resolvePagesProjectName defaults to technolabs-online instead of legacy Worker name or unsafe flags", () => {
  assert.equal(resolvePagesProjectName(undefined, undefined), "technolabs-online");
  assert.equal(resolvePagesProjectName(undefined, "technolab-backend"), "technolabs-online");
  assert.equal(resolvePagesProjectName("technolabs-online", "technolab-backend"), "technolabs-online");
  assert.equal(resolvePagesProjectName("custom-pages", "technolab-backend"), "custom-pages");
  assert.equal(resolvePagesProjectName("--help", "technolab-backend"), "technolabs-online");
  assert.equal(resolvePagesProjectName("../escape", "technolab-backend"), "technolabs-online");
});

test("evaluateCloudflareSslDiagnostic distinguishes Full Strict + Always HTTPS from insecure modes", () => {
  const secure = evaluateCloudflareSslDiagnostic({
    configured: true,
    domain: "technolabs.online",
    zoneStatus: "active",
    sslMode: "strict",
    alwaysUseHttps: "on",
    minTlsVersion: "1.2",
  });
  assert.equal(secure.status, "secure");
  assert.equal(secure.isFullStrict, true);
  assert.equal(secure.isSecure, true);
  assert.equal(secure.needsEnforcement, false);

  const flexible = evaluateCloudflareSslDiagnostic({
    configured: true,
    domain: "technolabs.online",
    sslMode: "flexible",
    alwaysUseHttps: "on",
  });
  assert.equal(flexible.status, "insecure");
  assert.equal(flexible.isFullStrict, false);
  assert.equal(flexible.needsEnforcement, true);

  const nonStrictFull = evaluateCloudflareSslDiagnostic({
    configured: true,
    domain: "technolabs.online",
    sslMode: "full",
    alwaysUseHttps: "on",
  });
  assert.equal(nonStrictFull.status, "insecure");
  assert.equal(nonStrictFull.needsEnforcement, true);

  const httpsOff = evaluateCloudflareSslDiagnostic({
    configured: true,
    domain: "technolabs.online",
    sslMode: "strict",
    alwaysUseHttps: "off",
  });
  assert.equal(httpsOff.status, "insecure");
  assert.equal(httpsOff.isFullStrict, true);
  assert.equal(httpsOff.isAlwaysUseHttps, false);
  assert.equal(httpsOff.needsEnforcement, true);

  const unconfigured = evaluateCloudflareSslDiagnostic({ configured: false });
  assert.equal(unconfigured.status, "unconfigured");
  assert.equal(unconfigured.needsEnforcement, false);
});

test("GitHub Actions CI/CD workflows, Cloudflare Pages Functions, Worker, and DNS automation are synced and valid", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = process.cwd();

  const deployYml = fs.readFileSync(path.join(root, ".github/workflows/deploy-cloudflare.yml"), "utf8");
  assert.match(deployYml, /on:\s*\n\s*push:/);
  assert.match(deployYml, /pages project create technolabs-online/);
  assert.match(deployYml, /pages deploy dist --project-name=technolabs-online/);
  assert.match(deployYml, /scripts\/configure-cloudflare-dns\.mjs/);
  assert.match(deployYml, /\/api\/health/);
  assert.match(deployYml, /if \[ -f package-lock\.json \]/);
  assert.doesNotMatch(deployYml, /cache:\s*"npm"/);

  const ciYml = fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8");
  assert.match(ciYml, /if \[ -f package-lock\.json \]/);
  assert.doesNotMatch(ciYml, /cache:\s*"npm"/);

  const dnsScript = fs.readFileSync(path.join(root, "scripts/configure-cloudflare-dns.mjs"), "utf8");
  assert.match(dnsScript, /technolabs\.online/);
  assert.match(dnsScript, /isProtectedEmailRecord/);
  assert.match(dnsScript, /pages\/projects/);

  const rootWorker = fs.readFileSync(path.join(root, "worker.js"), "utf8");
  assert.doesNotMatch(rootWorker, /gemini-1\.5-flash/);
  assert.match(rootWorker, /gemini-3\.1-flash-lite/);
  assert.match(rootWorker, /52418UD00/);

  const edgeWorker = fs.readFileSync(path.join(root, "functions/api/worker.ts"), "utf8");
  assert.match(edgeWorker, /thinkingLevel:\s*isVisionMode\s*&&\s*modelName\s*===\s*"gemini-3\.1-flash-lite"\s*\?\s*"MINIMAL"\s*:\s*"LOW"/);
  assert.match(edgeWorker, /52418UD00/);

  const rootWrangler = fs.readFileSync(path.join(root, "wrangler.toml"), "utf8");
  assert.doesNotMatch(rootWrangler, /YOUR_KV_NAMESPACE_ID|YOUR_D1_DATABASE_ID/);
  assert.match(rootWrangler, /technolabs\.online/);

  const redirects = fs.readFileSync(path.join(root, "public/_redirects"), "utf8");
  assert.match(redirects, /\/technolabs \/technolabs\/index\.html 200/);

  assert.equal(fs.existsSync(path.join(root, "wrangler.toml")), true);
  assert.equal(fs.existsSync(path.join(root, "public/CNAME")), true);
  assert.equal(fs.existsSync(path.join(root, "public/_headers")), true);
  assert.equal(fs.existsSync(path.join(root, "functions/api/health.ts")), true);
  assert.equal(fs.existsSync(path.join(root, "functions/api/worker.ts")), true);
  assert.equal(fs.existsSync(path.join(root, "functions/api/governance/effective.ts")), true);
  assert.equal(fs.existsSync(path.join(root, "functions/api/admin/[[route]].ts")), true);
});


