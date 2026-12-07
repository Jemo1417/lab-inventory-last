import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDeploymentBlueprint,
  isTrustedOAuthOrigin,
  sanitizeBranchName,
  sanitizePagesProjectSlug,
  sanitizeRepoSlug,
} from "./deploymentBlueprint";

test("sanitizeRepoSlug accepts owner/repo and GitHub URLs while rejecting unsafe strings", () => {
  assert.equal(sanitizeRepoSlug("jamalasiri/technolabs-online"), "jamalasiri/technolabs-online");
  assert.equal(
    sanitizeRepoSlug("https://github.com/jamalasiri/technolabs-online.git"),
    "jamalasiri/technolabs-online"
  );
  assert.equal(sanitizeRepoSlug("bad slug; rm -rf /"), "your-org/technolabs-online");
  assert.equal(sanitizeRepoSlug(""), "your-org/technolabs-online");
});

test("sanitizePagesProjectSlug and sanitizeBranchName block CLI flag injection", () => {
  assert.equal(sanitizePagesProjectSlug("TechnoLabs-Online"), "technolabs-online");
  assert.equal(sanitizePagesProjectSlug("--malicious"), "technolabs-online");
  assert.equal(sanitizePagesProjectSlug("bad project"), "technolabs-online");
  assert.equal(sanitizeBranchName("main"), "main");
  assert.equal(sanitizeBranchName("release/v3.5"), "release/v3.5");
  assert.equal(sanitizeBranchName("bad..branch"), "main");
});

test("isTrustedOAuthOrigin permits technolabs.online, pages.dev, run.app, localhost, and same-origin", () => {
  assert.equal(isTrustedOAuthOrigin("https://technolabs.online", "https://technolabs.online"), true);
  assert.equal(isTrustedOAuthOrigin("https://www.technolabs.online", "https://technolabs.online"), true);
  assert.equal(isTrustedOAuthOrigin("https://technolabs-online.pages.dev", "https://technolabs.online"), true);
  assert.equal(
    isTrustedOAuthOrigin("https://ais-dev-abc.europe-west3.run.app", "https://ais-dev-abc.europe-west3.run.app"),
    true
  );
  assert.equal(isTrustedOAuthOrigin("http://localhost:3000", "http://localhost:3000"), true);
  assert.equal(isTrustedOAuthOrigin("https://evil-example.com", "https://technolabs.online"), false);
  assert.equal(isTrustedOAuthOrigin("javascript:alert(1)", "https://technolabs.online"), false);
});

test("buildDeploymentBlueprint produces complete GitHub, Secrets, and Cloudflare Pages commands", () => {
  const bp = buildDeploymentBlueprint({
    repoSlug: "jamal/technolabs-online",
    branch: "main",
    domain: "technolabs.online",
    pagesProject: "technolabs-online",
  });

  assert.equal(bp.repoSlug, "jamal/technolabs-online");
  assert.equal(bp.domain, "technolabs.online");
  assert.equal(bp.pagesSubdomain, "technolabs-online.pages.dev");
  assert.equal(bp.pagesBuildSettings.buildCommand, "npm run build");
  assert.equal(bp.pagesBuildSettings.buildOutputDirectory, "dist");
  assert.equal(bp.pagesBuildSettings.nodeVersion, "22");
  assert.equal(bp.pagesBuildSettings.routesFile, "public/_routes.json");
  assert.equal(bp.domainMappingSteps.length, 4);
  assert.match(bp.domainMappingSteps[1].detail, /technolabs\.online/);
  assert.match(bp.domainMappingSteps[2].detail, /technolabs-online\.pages\.dev/);
  assert.match(bp.gitCommands, /git remote add origin https:\/\/github\.com\/jamal\/technolabs-online\.git/);
  assert.match(bp.gitCommands, /git push -u origin main/);
  assert.match(bp.ghSecretsCommands, /gh secret set CLOUDFLARE_API_TOKEN --repo jamal\/technolabs-online/);
  assert.match(bp.ghSecretsCommands, /gh secret set CLOUDFLARE_ACCOUNT_ID --repo jamal\/technolabs-online/);
  assert.match(bp.ghSecretsCommands, /gh secret set CLOUDFLARE_ZONE_ID --repo jamal\/technolabs-online/);
  assert.match(bp.localDeployCommands, /npm run cf:verify/);
  assert.match(bp.localDeployCommands, /wrangler pages deploy dist --project-name=technolabs-online --branch=main/);
  assert.match(bp.localDeployCommands, /npm run cf:dns/);
  assert.ok(bp.secrets.some((s) => s.name === "CLOUDFLARE_API_TOKEN"));
  assert.ok(bp.secrets.some((s) => s.name === "GEMINI_API_KEY"));
});

test("Cloudflare Pages configuration files (.node-version, _routes.json, wrangler.toml, CLOUDFLARE_DEPLOYMENT.md) are present and consistent", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = process.cwd();

  const nodeVer = fs.readFileSync(path.join(root, ".node-version"), "utf8").trim();
  assert.equal(nodeVer, "22");

  const routes = JSON.parse(fs.readFileSync(path.join(root, "public/_routes.json"), "utf8"));
  assert.equal(routes.version, 1);
  assert.deepEqual(routes.include, ["/api/*"]);

  const wrangler = fs.readFileSync(path.join(root, "wrangler.toml"), "utf8");
  assert.match(wrangler, /name\s*=\s*"technolabs-online"/);
  assert.match(wrangler, /pages_build_output_dir\s*=\s*"dist"/);
  assert.match(wrangler, /compatibility_flags\s*=\s*\["nodejs_compat"\]/);
  assert.match(wrangler, /CUSTOM_DOMAIN\s*=\s*"technolabs\.online"/);

  const guide = fs.readFileSync(path.join(root, "CLOUDFLARE_DEPLOYMENT.md"), "utf8");
  assert.match(guide, /npm run build/);
  assert.match(guide, /technolabs\.online/);
  assert.match(guide, /technolabs-online\.pages\.dev/);
  assert.match(guide, /Full \(strict\)/);
});
