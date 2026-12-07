#!/usr/bin/env node
/**
 * Idempotent Cloudflare DNS, Custom Domain & Full (Strict) SSL configurator
 * for TechnoLabs (technolabs.online -> technolabs-online.pages.dev).
 *
 * Preserves ALL email DNS records (iCloud MX/TXT/SPF, Resend DKIM/DMARC, etc.).
 * Safe to run repeatedly in GitHub Actions or locally via `npm run cf:dns`.
 */

import "dotenv/config";

const CF_API = "https://api.cloudflare.com/client/v4";
const TOKEN = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
const ACCOUNT_ID = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
const CONFIGURED_ZONE_ID = (process.env.CLOUDFLARE_ZONE_ID || "").trim();
const PROJECT_NAME = (process.env.CLOUDFLARE_PAGES_PROJECT || "technolabs-online").trim() || "technolabs-online";
const DOMAIN = (process.env.CUSTOM_DOMAIN || "technolabs.online").trim().toLowerCase() || "technolabs.online";
const WWW_DOMAIN = `www.${DOMAIN}`;

function isProtectedEmailRecord(rec) {
  const type = String(rec.type || "").toUpperCase();
  const name = String(rec.name || "").toLowerCase();
  if (type === "MX" || type === "TXT") return true;
  if (
    name.startsWith("rsend.") ||
    name.startsWith("send.") ||
    name.includes("._domainkey") ||
    name.startsWith("_dmarc.")
  ) {
    return true;
  }
  return false;
}

async function cfFetch(apiPath, init = {}) {
  const res = await fetch(`${CF_API}${apiPath}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    const msg = (data.errors || []).map((e) => e.message).join("; ") || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data.result;
}

async function ensureProxiedCname(zoneId, existingRecords, hostname, target, actions, warnings) {
  const webRecords = existingRecords.filter(
    (r) =>
      String(r.name || "").toLowerCase() === hostname.toLowerCase() &&
      ["A", "AAAA", "CNAME"].includes(String(r.type || "").toUpperCase()) &&
      !isProtectedEmailRecord(r)
  );

  const placeholders = webRecords.filter(
    (r) => String(r.type || "").toUpperCase() === "AAAA" && String(r.content || "").trim() === "100::"
  );
  const realRecords = webRecords.filter(
    (r) => !(String(r.type || "").toUpperCase() === "AAAA" && String(r.content || "").trim() === "100::")
  );

  for (const ph of placeholders) {
    try {
      await cfFetch(`/zones/${zoneId}/dns_records/${ph.id}`, { method: "DELETE" });
      actions.push(`Removed placeholder AAAA (100::) on ${hostname}`);
    } catch (err) {
      warnings.push(`Could not remove placeholder AAAA on ${hostname}: ${err.message}`);
    }
  }

  if (realRecords.length === 0) {
    await cfFetch(`/zones/${zoneId}/dns_records`, {
      method: "POST",
      body: JSON.stringify({
        type: "CNAME",
        name: hostname,
        content: target,
        proxied: true,
        ttl: 1,
      }),
    });
    actions.push(`Created proxied CNAME ${hostname} -> ${target}`);
    return;
  }

  const current = realRecords[0];
  if (
    String(current.type || "").toUpperCase() === "CNAME" &&
    String(current.content || "").toLowerCase() === target.toLowerCase() &&
    Boolean(current.proxied)
  ) {
    actions.push(`Verified proxied CNAME ${hostname} -> ${target}`);
    return;
  }

  if (String(current.type || "").toUpperCase() === "CNAME") {
    await cfFetch(`/zones/${zoneId}/dns_records/${current.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        type: "CNAME",
        name: hostname,
        content: target,
        proxied: true,
        ttl: 1,
      }),
    });
    actions.push(`Updated proxied CNAME ${hostname} -> ${target}`);
  } else {
    warnings.push(`Kept existing ${current.type} record on ${hostname} (${current.content}); replace manually if switching to Pages CNAME`);
  }
}

async function main() {
  if (!TOKEN) {
    console.error("ERROR: CLOUDFLARE_API_TOKEN is required.");
    process.exit(1);
  }

  const actions = [];
  const warnings = [];

  // 1. Resolve Cloudflare Zone
  let zoneInfo = null;
  if (CONFIGURED_ZONE_ID) {
    zoneInfo = await cfFetch(`/zones/${CONFIGURED_ZONE_ID}`);
  } else {
    const zones = await cfFetch(`/zones?name=${encodeURIComponent(DOMAIN)}`);
    zoneInfo = zones[0] || null;
  }
  if (!zoneInfo?.id) {
    throw new Error(`Cloudflare zone '${DOMAIN}' not found for the supplied API token.`);
  }
  const zoneId = zoneInfo.id;

  // 2. Fetch existing DNS records & verify email records are preserved
  const records = await cfFetch(`/zones/${zoneId}/dns_records?per_page=100`);
  const emailCount = records.filter(isProtectedEmailRecord).length;
  actions.push(`Preserved ${emailCount} protected email DNS records (iCloud MX/TXT/SPF & Resend DKIM)`);

  // 3. Verify Pages project & target subdomain
  let pagesSubdomain = `${PROJECT_NAME}.pages.dev`;
  if (ACCOUNT_ID) {
    try {
      const proj = await cfFetch(`/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT_NAME}`);
      pagesSubdomain = proj.subdomain || pagesSubdomain;
      actions.push(`Verified Cloudflare Pages project '${PROJECT_NAME}' (${pagesSubdomain})`);
    } catch {
      try {
        const created = await cfFetch(`/accounts/${ACCOUNT_ID}/pages/projects`, {
          method: "POST",
          body: JSON.stringify({ name: PROJECT_NAME, production_branch: "main" }),
        });
        pagesSubdomain = created.subdomain || pagesSubdomain;
        actions.push(`Created Cloudflare Pages project '${PROJECT_NAME}' (${pagesSubdomain})`);
      } catch (err) {
        warnings.push(`Pages project check/create skipped: ${err.message}`);
      }
    }
  }

  // 4. Ensure Apex (@) and WWW proxied CNAME records point to Cloudflare Pages
  await ensureProxiedCname(zoneId, records, DOMAIN, pagesSubdomain, actions, warnings);
  await ensureProxiedCname(zoneId, records, WWW_DOMAIN, pagesSubdomain, actions, warnings);

  // 5. Bind custom domains on Cloudflare Pages
  if (ACCOUNT_ID) {
    for (const host of [DOMAIN, WWW_DOMAIN]) {
      try {
        await cfFetch(`/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT_NAME}/domains`, {
          method: "POST",
          body: JSON.stringify({ name: host }),
        });
        actions.push(`Bound custom domain '${host}' to Pages project '${PROJECT_NAME}'`);
      } catch (err) {
        if (String(err.message || "").toLowerCase().includes("already")) {
          actions.push(`Verified custom domain '${host}' is bound to Pages project '${PROJECT_NAME}'`);
        } else {
          warnings.push(`Custom domain bind (${host}): ${err.message}`);
        }
      }
    }
  }

  // 6. Enforce SSL/TLS Full (Strict) & Always Use HTTPS
  try {
    await cfFetch(`/zones/${zoneId}/settings/ssl`, {
      method: "PATCH",
      body: JSON.stringify({ value: "strict" }),
    });
    actions.push("Enforced SSL/TLS mode: Full (strict)");
  } catch (err) {
    warnings.push(`SSL mode check skipped: ${err.message}`);
  }

  try {
    await cfFetch(`/zones/${zoneId}/settings/always_use_https`, {
      method: "PATCH",
      body: JSON.stringify({ value: "on" }),
    });
    actions.push("Enforced Always Use HTTPS: on");
  } catch (err) {
    warnings.push(`Always Use HTTPS check skipped: ${err.message}`);
  }

  try {
    await cfFetch(`/zones/${zoneId}/settings/min_tls_version`, {
      method: "PATCH",
      body: JSON.stringify({ value: "1.2" }),
    });
    actions.push("Enforced Minimum TLS Version: 1.2");
  } catch (err) {
    warnings.push(`Minimum TLS Version check skipped: ${err.message}`);
  }

  try {
    await cfFetch(`/zones/${zoneId}/settings/automatic_https_rewrites`, {
      method: "PATCH",
      body: JSON.stringify({ value: "on" }),
    });
    actions.push("Enforced Automatic HTTPS Rewrites: on");
  } catch (err) {
    warnings.push(`Automatic HTTPS Rewrites check skipped: ${err.message}`);
  }

  // 7. Prevent Cloudflare Under Attack / Bot Challenge interstitials from blocking direct opens
  try {
    const sec = await cfFetch(`/zones/${zoneId}/settings/security_level`);
    if (sec?.value === "under_attack" || sec?.value === "high") {
      await cfFetch(`/zones/${zoneId}/settings/security_level`, {
        method: "PATCH",
        body: JSON.stringify({ value: "medium" }),
      });
      actions.push(`Normalized Zone security_level from '${sec.value}' to 'medium' (prevents 403 security verification gate)`);
    } else if (sec?.value) {
      actions.push(`Verified Zone security_level: ${sec.value}`);
    }
  } catch (err) {
    warnings.push(`Security level check skipped: ${err.message}`);
  }

  try {
    const rulesets = await cfFetch(`/zones/${zoneId}/rulesets`);
    const redirectRules = (rulesets || []).filter(
      (rs) => rs.phase === "http_request_dynamic_redirect" || rs.phase === "http_request_redirect"
    );
    if (redirectRules.length > 0) {
      warnings.push(
        `Active Cloudflare Redirect Ruleset(s) detected: ${redirectRules.map((r) => `${r.name} (${r.phase})`).join(", ")} — review in Cloudflare Dashboard -> Rules -> Redirect Rules if unexpected redirects occur.`
      );
    }
  } catch {
    // Token may lack Rulesets read scope
  }

  const summary = {
    ok: true,
    domain: DOMAIN,
    zoneId,
    zoneStatus: zoneInfo.status,
    requiredNameservers: zoneInfo.name_servers || [],
    pagesProject: PROJECT_NAME,
    pagesSubdomain,
    preservedEmailRecords: emailCount,
    actions,
    warnings,
  };

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error("Cloudflare DNS setup failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
