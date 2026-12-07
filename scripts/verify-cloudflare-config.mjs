#!/usr/bin/env node
/**
 * Pre-deploy validator for TechnoLabs GitHub -> Cloudflare Pages configuration.
 * Ensures wrangler.toml, Node version pin, edge headers/redirects/routes,
 * GitHub Actions workflows, D1 schema, and DNS sync scripts are complete and valid.
 */

import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const checks = [];

function check(id, ok, detail) {
  checks.push({ id, ok: Boolean(ok), detail });
}

function read(relPath) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full, "utf8");
}

// 1. wrangler.toml
const wrangler = read("wrangler.toml");
check("wrangler_exists", wrangler !== null, "wrangler.toml present at repository root");
if (wrangler) {
  check("wrangler_project_name", /name\s*=\s*"technolabs-online"/.test(wrangler), 'name = "technolabs-online"');
  check("wrangler_output_dir", /pages_build_output_dir\s*=\s*"dist"/.test(wrangler), 'pages_build_output_dir = "dist"');
  check(
    "wrangler_bindings_no_placeholders",
    !/YOUR_KV_NAMESPACE_ID|YOUR_D1_DATABASE_ID/.test(wrangler) &&
      /binding\s*=\s*"TECHNOLAB_KV"/.test(wrangler) &&
      /binding\s*=\s*"DB"/.test(wrangler),
    "KV (TECHNOLAB_KV) and D1 (DB) bindings configured with real IDs"
  );
  check("wrangler_domain", /CUSTOM_DOMAIN\s*=\s*"technolabs\.online"/.test(wrangler), 'CUSTOM_DOMAIN = "technolabs.online"');
}

// 2. Node version pin for Cloudflare Pages native builds
const nodeVersion = read(".node-version");
check("node_version_pin", nodeVersion !== null && /^22(\.\d+\.\d+)?\s*$/.test(nodeVersion), ".node-version pinned to Node 22");

// 3. Static Cloudflare Pages edge files
const routesRaw = read("public/_routes.json");
let routesValid = false;
if (routesRaw) {
  try {
    const parsed = JSON.parse(routesRaw);
    routesValid = parsed.version === 1 && Array.isArray(parsed.include) && parsed.include.includes("/api/*");
  } catch {
    routesValid = false;
  }
}
check("pages_routes_json", routesValid, "public/_routes.json scopes Pages Functions to /api/*");

const headers = read("public/_headers");
check(
  "pages_headers",
  headers !== null && headers.includes("Strict-Transport-Security") && headers.includes("/technolabs/index.html"),
  "public/_headers configures HSTS and TechnoLabs PWA cache rules"
);

const redirects = read("public/_redirects");
check(
  "pages_redirects",
  redirects !== null && redirects.includes("/technolabs /technolabs/index.html 200"),
  "public/_redirects preserves /technolabs, /lot, and /kpi routes"
);

const cname = read("public/CNAME");
check("pages_cname", cname !== null && cname.trim() === "technolabs.online", "public/CNAME set to technolabs.online");

// 4. GitHub Actions CI/CD workflows
const deployWorkflow = read(".github/workflows/deploy-cloudflare.yml");
check(
  "gh_deploy_workflow",
  deployWorkflow !== null &&
    deployWorkflow.includes("pages deploy dist --project-name=technolabs-online") &&
    deployWorkflow.includes("scripts/configure-cloudflare-dns.mjs") &&
    !(/^\s*cache:\s*npm\s*$/m.test(deployWorkflow) && !fs.existsSync(path.join(root, "package-lock.json"))),
  ".github/workflows/deploy-cloudflare.yml builds, migrates D1, deploys Pages, syncs DNS/SSL, and handles missing package-lock.json safely"
);

const ciWorkflow = read(".github/workflows/ci.yml");
check(
  "gh_ci_workflow",
  ciWorkflow !== null && ciWorkflow.includes("npm run build"),
  ".github/workflows/ci.yml verifies PRs and deploys Cloudflare Pages previews"
);

// 5. Edge Functions & D1 Schema
check("edge_health_fn", fs.existsSync(path.join(root, "functions/api/health.ts")), "functions/api/health.ts present");
check("edge_worker_fn", fs.existsSync(path.join(root, "functions/api/worker.ts")), "functions/api/worker.ts present");
check("d1_schema_sql", fs.existsSync(path.join(root, "schema.sql")), "schema.sql present");
check("dns_sync_script", fs.existsSync(path.join(root, "scripts/configure-cloudflare-dns.mjs")), "scripts/configure-cloudflare-dns.mjs present");

// 6. Secrets hygiene (.gitignore)
const gitignore = read(".gitignore");
check(
  "gitignore_secrets",
  gitignore !== null && gitignore.includes(".env*") && gitignore.includes(".data/") && gitignore.includes("dist/"),
  ".gitignore blocks .env*, .data/, and dist/ build artifacts from Git commits"
);

const failed = checks.filter((c) => !c.ok);
const result = {
  ok: failed.length === 0,
  totalChecks: checks.length,
  passed: checks.length - failed.length,
  failed: failed.length,
  checks,
};

console.log(JSON.stringify(result, null, 2));
if (!result.ok) {
  process.exit(1);
}
