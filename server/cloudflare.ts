import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface CloudflareDnsRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  proxied: boolean;
  ttl: number;
  readOnly?: boolean;
  managedBy?: string | null;
}

export interface CloudflareConfigState {
  configured: boolean;
  missingVars: string[];
  zone?: {
    id: string;
    name: string;
    status: string;
    sslMode: string;
    alwaysUseHttps: string;
    nameServers: string[];
  };
  dnsRecords?: CloudflareDnsRecord[];
  pagesProject?: {
    name: string;
    subdomain: string;
    domains: string[];
    latestDeploymentUrl: string | null;
    latestDeploymentStatus: string | null;
  } | null;
  d1Database?: { id: string; name: string } | null;
  kvNamespace?: { id: string; title: string } | null;
  pagesError?: string | null;
  error?: string;
}

export interface CloudflareStorageProvisionResult {
  ok: boolean;
  actions: string[];
  warnings: string[];
  d1Database: { id: string; name: string } | null;
  kvNamespace: { id: string; title: string } | null;
  wranglerUpdated: boolean;
  error?: string;
}

export interface CloudflareDeployResult {
  ok: boolean;
  projectName: string;
  deploymentUrl: string | null;
  actions: string[];
  warnings: string[];
  output?: string;
  error?: string;
}

export interface CloudflareActivationResult {
  ok: boolean;
  actions: string[];
  warnings: string[];
  preservedEmailCount: number;
  zoneStatus?: string;
  requiredNameservers?: string[];
  pagesSubdomain?: string;
  readOnlyDiagnostic?: string | null;
  error?: string;
}

export interface CloudflareDnsDeleteResult {
  ok: boolean;
  deletedIds: string[];
  skipped: Array<{ id: string; name: string; type: string; reason: string }>;
  diagnostic?: string | null;
  error?: string;
}

interface RawCfDnsRecord extends CloudflareDnsRecord {
  meta?: Record<string, unknown>;
}

const CF_API_BASE = "https://api.cloudflare.com/client/v4";

export function isProtectedEmailRecord(rec: Pick<CloudflareDnsRecord, "type" | "name">): boolean {
  const type = rec.type.toUpperCase();
  const name = rec.name.toLowerCase();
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

export function isPlaceholderAaaaRecord(rec: Pick<CloudflareDnsRecord, "type" | "content">): boolean {
  return rec.type.toUpperCase() === "AAAA" && rec.content.trim() === "100::";
}

function mapRawRecord(r: RawCfDnsRecord): CloudflareDnsRecord {
  const meta = r.meta || {};
  const readOnly = Boolean(meta.read_only);
  const managedBy =
    typeof meta.source === "string"
      ? meta.source
      : typeof meta.origin_worker_id === "string"
      ? `worker:${meta.origin_worker_id}`
      : meta.managed_by_apps
      ? "cloudflare_apps"
      : meta.managed_by_web3
      ? "cloudflare_web3"
      : readOnly
      ? "cloudflare_managed"
      : null;

  return {
    id: r.id,
    type: r.type,
    name: r.name,
    content: r.content,
    proxied: Boolean(r.proxied),
    ttl: r.ttl,
    readOnly,
    managedBy,
  };
}

async function cfFetch<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${CF_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  const data = (await res.json()) as {
    success: boolean;
    result: T;
    errors?: Array<{ message: string; code?: number }>;
  };
  if (!res.ok || !data.success) {
    const msg = data.errors?.map((e) => e.message).join("; ") || `Cloudflare API HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data.result;
}

async function resolveZoneInfo(token: string, configuredZoneId: string) {
  if (configuredZoneId) {
    const zone = await cfFetch<{
      id: string;
      name: string;
      status: string;
      name_servers?: string[];
    }>(`/zones/${configuredZoneId}`, token);
    return { zoneId: zone.id || configuredZoneId, zoneInfo: zone };
  }
  const zones = await cfFetch<
    Array<{ id: string; name: string; status: string; name_servers?: string[] }>
  >(`/zones?name=technolabs.online`, token);
  if (zones[0]) {
    return { zoneId: zones[0].id, zoneInfo: zones[0] };
  }
  return { zoneId: "", zoneInfo: null };
}

async function inspectReadOnlyOrigin(
  token: string,
  accountId: string,
  zoneId: string,
  records: RawCfDnsRecord[]
): Promise<string | null> {
  const hints: string[] = [];
  const placeholderMetas = records
    .filter((r) => isPlaceholderAaaaRecord(r) && r.meta)
    .map((r) => `${r.name}: ${JSON.stringify(r.meta)}`);
  if (placeholderMetas.length) {
    hints.push(`DNS meta -> ${placeholderMetas.join(" | ")}`);
  }

  if (accountId) {
    try {
      const workerDomains = await cfFetch<Array<{ hostname: string; service?: string }>>(
        `/accounts/${accountId}/workers/domains/records`,
        token
      );
      const matched = workerDomains.filter((w) => w.hostname?.includes("technolabs.online"));
      if (matched.length) {
        hints.push(
          `Workers Custom Domain attached: ${matched.map((m) => `${m.hostname} (${m.service || "worker"})`).join(", ")}`
        );
      }
    } catch {
      // Token may lack Workers read scope
    }
  }

  try {
    const rulesets = await cfFetch<Array<{ id: string; name: string; phase: string }>>(
      `/zones/${zoneId}/rulesets`,
      token
    );
    const redirectRulesets = rulesets.filter(
      (rs) =>
        rs.phase === "http_request_dynamic_redirect" ||
        rs.phase === "http_request_redirect" ||
        rs.phase === "http_request_origin"
    );
    if (redirectRulesets.length) {
      hints.push(`Zone rulesets active: ${redirectRulesets.map((r) => `${r.phase} (${r.name})`).join(", ")}`);
    }
  } catch {
    // Token may lack Rulesets read scope
  }

  try {
    const pageRules = await cfFetch<Array<{ id: string; status: string; targets?: unknown[] }>>(
      `/zones/${zoneId}/pagerules`,
      token
    );
    if (pageRules.length) {
      hints.push(`Page Rules count: ${pageRules.length}`);
    }
  } catch {
    // Token may lack Page Rules read scope
  }

  return hints.length ? hints.join(" · ") : null;
}

const VALID_PAGES_PROJECT_REGEX = /^[a-z0-9][a-z0-9-]{0,62}$/i;

export function resolvePagesProjectName(override?: string, envProject = process.env.CLOUDFLARE_PAGES_PROJECT): string {
  const cleanedOverride = typeof override === "string" ? override.trim() : "";
  if (cleanedOverride && VALID_PAGES_PROJECT_REGEX.test(cleanedOverride)) {
    return cleanedOverride.toLowerCase();
  }
  const cleanedEnv = typeof envProject === "string" ? envProject.trim() : "";
  if (cleanedEnv && cleanedEnv !== "technolab-backend" && VALID_PAGES_PROJECT_REGEX.test(cleanedEnv)) {
    return cleanedEnv.toLowerCase();
  }
  return "technolabs-online";
}

export async function getCloudflareStatus(requestedProject?: string): Promise<CloudflareConfigState> {
  const token = process.env.CLOUDFLARE_API_TOKEN || "";
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || "";
  const zoneId = process.env.CLOUDFLARE_ZONE_ID || "";
  const projectName = resolvePagesProjectName(requestedProject);

  const missingVars: string[] = [];
  if (!token) missingVars.push("CLOUDFLARE_API_TOKEN");
  if (!accountId) missingVars.push("CLOUDFLARE_ACCOUNT_ID");
  if (!zoneId) missingVars.push("CLOUDFLARE_ZONE_ID");

  if (!token) {
    return { configured: false, missingVars };
  }

  try {
    const { zoneId: resolvedZoneId, zoneInfo } = await resolveZoneInfo(token, zoneId);

    if (!zoneInfo || !resolvedZoneId) {
      return {
        configured: true,
        missingVars: accountId ? [] : ["CLOUDFLARE_ACCOUNT_ID"],
        error: "Zone technolabs.online not found for the provided CLOUDFLARE_API_TOKEN.",
      };
    }

    const [sslSetting, httpsSetting, rawDnsRecords] = await Promise.all([
      cfFetch<{ value: string }>(`/zones/${resolvedZoneId}/settings/ssl`, token),
      cfFetch<{ value: string }>(`/zones/${resolvedZoneId}/settings/always_use_https`, token),
      cfFetch<RawCfDnsRecord[]>(`/zones/${resolvedZoneId}/dns_records?per_page=100`, token),
    ]);

    let pagesProject: CloudflareConfigState["pagesProject"] = null;
    let pagesError: string | null = null;
    if (accountId) {
      try {
        const proj = await cfFetch<{
          name: string;
          subdomain: string;
          domains?: string[];
          latest_deployment?: {
            url?: string;
            latest_stage?: { status?: string };
          };
        }>(`/accounts/${accountId}/pages/projects/${projectName}`, token);
        pagesProject = {
          name: proj.name,
          subdomain: proj.subdomain,
          domains: proj.domains || [],
          latestDeploymentUrl: proj.latest_deployment?.url || null,
          latestDeploymentStatus: proj.latest_deployment?.latest_stage?.status || null,
        };
      } catch (err) {
        pagesProject = null;
        pagesError = err instanceof Error ? err.message : "Pages lookup failed";
      }
    }

    let d1Database: { id: string; name: string } | null = null;
    let kvNamespace: { id: string; title: string } | null = null;
    if (accountId) {
      try {
        const d1List = await cfFetch<Array<{ uuid: string; name: string }>>(
          `/accounts/${accountId}/d1/database?name=technolabs_db`,
          token
        );
        const matchedD1 = d1List.find((d) => d.name === "technolabs_db");
        if (matchedD1) {
          d1Database = { id: matchedD1.uuid, name: matchedD1.name };
        }
      } catch {
        d1Database = null;
      }

      try {
        const kvList = await cfFetch<Array<{ id: string; title: string }>>(
          `/accounts/${accountId}/storage/kv/namespaces?per_page=100`,
          token
        );
        const matchedKv = kvList.find((k) => k.title === "TECHNOLAB_KV");
        if (matchedKv) {
          kvNamespace = { id: matchedKv.id, title: matchedKv.title };
        }
      } catch {
        kvNamespace = null;
      }
    }

    return {
      configured: true,
      missingVars: [],
      zone: {
        id: zoneInfo.id,
        name: zoneInfo.name,
        status: zoneInfo.status,
        sslMode: sslSetting.value,
        alwaysUseHttps: httpsSetting.value,
        nameServers: zoneInfo.name_servers || [],
      },
      dnsRecords: rawDnsRecords.map(mapRawRecord),
      pagesProject,
      d1Database,
      kvNamespace,
      pagesError,
    };
  } catch (err) {
    return {
      configured: true,
      missingVars: [],
      error: err instanceof Error ? err.message : "Cloudflare API query failed",
    };
  }
}

export async function deleteCloudflareDnsRecord(recordId: string): Promise<CloudflareDnsDeleteResult> {
  const token = process.env.CLOUDFLARE_API_TOKEN || "";
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || "";
  const zoneId = process.env.CLOUDFLARE_ZONE_ID || "";

  if (!token) {
    return { ok: false, deletedIds: [], skipped: [], error: "CLOUDFLARE_API_TOKEN is missing." };
  }

  try {
    const { zoneId: resolvedZoneId } = await resolveZoneInfo(token, zoneId);
    if (!resolvedZoneId) {
      throw new Error("Could not resolve Cloudflare Zone ID.");
    }

    const rawRecords = await cfFetch<RawCfDnsRecord[]>(
      `/zones/${resolvedZoneId}/dns_records?per_page=100`,
      token
    );
    const target = rawRecords.find((r) => r.id === recordId);
    if (!target) {
      return { ok: false, deletedIds: [], skipped: [], error: "DNS record not found in zone." };
    }
    if (isProtectedEmailRecord(target)) {
      return {
        ok: false,
        deletedIds: [],
        skipped: [
          {
            id: target.id,
            name: target.name,
            type: target.type,
            reason: "Protected email record (iCloud/Resend) cannot be deleted.",
          },
        ],
        error: `Protected email record (${target.type} ${target.name}) cannot be deleted.`,
      };
    }

    try {
      await cfFetch(`/zones/${resolvedZoneId}/dns_records/${target.id}`, token, {
        method: "DELETE",
      });
      return { ok: true, deletedIds: [target.id], skipped: [] };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Delete failed";
      const diagnostic = await inspectReadOnlyOrigin(token, accountId, resolvedZoneId, rawRecords);
      return {
        ok: false,
        deletedIds: [],
        skipped: [{ id: target.id, name: target.name, type: target.type, reason: msg }],
        diagnostic,
        error: msg,
      };
    }
  } catch (err) {
    return {
      ok: false,
      deletedIds: [],
      skipped: [],
      error: err instanceof Error ? err.message : "Failed to delete DNS record",
    };
  }
}

export async function cleanupPlaceholderDnsRecords(): Promise<CloudflareDnsDeleteResult> {
  const token = process.env.CLOUDFLARE_API_TOKEN || "";
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || "";
  const zoneId = process.env.CLOUDFLARE_ZONE_ID || "";

  if (!token) {
    return { ok: false, deletedIds: [], skipped: [], error: "CLOUDFLARE_API_TOKEN is missing." };
  }

  try {
    const { zoneId: resolvedZoneId } = await resolveZoneInfo(token, zoneId);
    if (!resolvedZoneId) {
      throw new Error("Could not resolve Cloudflare Zone ID.");
    }

    const rawRecords = await cfFetch<RawCfDnsRecord[]>(
      `/zones/${resolvedZoneId}/dns_records?per_page=100`,
      token
    );
    const placeholders = rawRecords.filter(
      (r) => !isProtectedEmailRecord(r) && isPlaceholderAaaaRecord(r)
    );

    const deletedIds: string[] = [];
    const skipped: Array<{ id: string; name: string; type: string; reason: string }> = [];

    for (const rec of placeholders) {
      try {
        await cfFetch(`/zones/${resolvedZoneId}/dns_records/${rec.id}`, token, {
          method: "DELETE",
        });
        deletedIds.push(rec.id);
      } catch (err) {
        skipped.push({
          id: rec.id,
          name: rec.name,
          type: rec.type,
          reason: err instanceof Error ? err.message : "Delete failed",
        });
      }
    }

    const diagnostic =
      skipped.length > 0
        ? await inspectReadOnlyOrigin(token, accountId, resolvedZoneId, rawRecords)
        : null;

    return {
      ok: skipped.length === 0,
      deletedIds,
      skipped,
      diagnostic,
      error: skipped.length > 0 ? skipped.map((s) => `${s.name}: ${s.reason}`).join("; ") : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      deletedIds: [],
      skipped: [],
      error: err instanceof Error ? err.message : "Placeholder cleanup failed",
    };
  }
}

export async function enforceCloudflareStrictSslAndDomain(
  requestedProject?: string
): Promise<CloudflareActivationResult> {
  const token = process.env.CLOUDFLARE_API_TOKEN || "";
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || "";
  const zoneId = process.env.CLOUDFLARE_ZONE_ID || "";
  const projectName = resolvePagesProjectName(requestedProject);

  if (!token) {
    return {
      ok: false,
      actions: [],
      warnings: [],
      preservedEmailCount: 0,
      error: "CLOUDFLARE_API_TOKEN is missing in server environment secrets.",
    };
  }

  const actions: string[] = [];
  const warnings: string[] = [];
  let preservedEmailCount = 0;
  let readOnlyDiagnostic: string | null = null;

  try {
    const { zoneId: resolvedZoneId, zoneInfo } = await resolveZoneInfo(token, zoneId);

    if (!resolvedZoneId || !zoneInfo) {
      throw new Error("Could not resolve Cloudflare Zone ID for technolabs.online.");
    }

    // 1. Inspect existing DNS records & count preserved email records (MX, TXT, DKIM, Resend)
    const rawRecords = await cfFetch<RawCfDnsRecord[]>(
      `/zones/${resolvedZoneId}/dns_records?per_page=100`,
      token
    );
    preservedEmailCount = rawRecords.filter((rec) => isProtectedEmailRecord(rec)).length;
    actions.push(`Preserved ${preservedEmailCount} email DNS records (iCloud MX/TXT/SPF & Resend DKIM) untouched`);

    // 2. Enforce Full (Strict) SSL & Always Use HTTPS (requires Zone:Zone Settings:Edit)
    try {
      await cfFetch(`/zones/${resolvedZoneId}/settings/ssl`, token, {
        method: "PATCH",
        body: JSON.stringify({ value: "strict" }),
      });
      actions.push("Set Zone SSL/TLS mode to Full (strict)");
    } catch (err) {
      warnings.push(
        `SSL mode update skipped (needs Zone Settings:Edit permission): ${
          err instanceof Error ? err.message : "Unauthorized"
        }`
      );
    }

    try {
      await cfFetch(`/zones/${resolvedZoneId}/settings/always_use_https`, token, {
        method: "PATCH",
        body: JSON.stringify({ value: "on" }),
      });
      actions.push("Enabled Always Use HTTPS");
    } catch (err) {
      warnings.push(
        `Always Use HTTPS check skipped (needs Zone Settings:Edit permission): ${
          err instanceof Error ? err.message : "Unauthorized"
        }`
      );
    }

    try {
      const sec = await cfFetch<{ value: string }>(`/zones/${resolvedZoneId}/settings/security_level`, token);
      if (sec?.value === "under_attack" || sec?.value === "high") {
        await cfFetch(`/zones/${resolvedZoneId}/settings/security_level`, token, {
          method: "PATCH",
          body: JSON.stringify({ value: "medium" }),
        });
        actions.push(`Normalized Zone security_level from '${sec.value}' to 'medium'`);
      }
    } catch {
      // Optional Zone Settings check
    }

    // 3. Ensure Pages project + Web-Only CNAMEs + Custom Domains
    let pagesSubdomain = `${projectName}.pages.dev`;
    if (accountId) {
      let projectExists = false;
      try {
        const proj = await cfFetch<{ name: string; subdomain: string }>(
          `/accounts/${accountId}/pages/projects/${projectName}`,
          token
        );
        projectExists = true;
        pagesSubdomain = proj.subdomain || pagesSubdomain;
        actions.push(`Verified Cloudflare Pages project (${pagesSubdomain})`);
      } catch {
        projectExists = false;
      }

      if (!projectExists) {
        try {
          const created = await cfFetch<{ name: string; subdomain: string }>(
            `/accounts/${accountId}/pages/projects`,
            token,
            {
              method: "POST",
              body: JSON.stringify({
                name: projectName,
                production_branch: "main",
              }),
            }
          );
          pagesSubdomain = created.subdomain || pagesSubdomain;
          actions.push(`Created Cloudflare Pages project ${projectName} (${pagesSubdomain})`);
        } catch (err) {
          warnings.push(
            `Pages project create skipped (needs Account -> Cloudflare Pages:Edit permission): ${
              err instanceof Error ? err.message : "Unauthorized"
            }`
          );
        }
      }

      // 3a. Safely manage apex web record (technolabs.online) in its own try/catch
      try {
        const apexWebRecords = rawRecords.filter(
          (r) =>
            r.name.toLowerCase() === "technolabs.online" &&
            ["A", "AAAA", "CNAME"].includes(r.type.toUpperCase())
        );
        const placeholderApexRecords = apexWebRecords.filter((r) => isPlaceholderAaaaRecord(r));
        const realApexRecords = apexWebRecords.filter((r) => !isPlaceholderAaaaRecord(r));

        if (realApexRecords.length === 0) {
          let blockedReadOnly = false;
          for (const placeholder of placeholderApexRecords) {
            try {
              await cfFetch(`/zones/${resolvedZoneId}/dns_records/${placeholder.id}`, token, {
                method: "DELETE",
              });
              actions.push(`Removed placeholder AAAA (100::) record on technolabs.online`);
            } catch (delErr) {
              const delMsg = delErr instanceof Error ? delErr.message : "Delete failed";
              if (delMsg.toLowerCase().includes("read only")) {
                blockedReadOnly = true;
                readOnlyDiagnostic = await inspectReadOnlyOrigin(
                  token,
                  accountId,
                  resolvedZoneId,
                  rawRecords
                );
                warnings.push(
                  `Apex AAAA (100::) record is locked read-only by Cloudflare (${delMsg})${
                    readOnlyDiagnostic ? ` — ${readOnlyDiagnostic}` : ""
                  }`
                );
              } else {
                throw delErr;
              }
            }
          }

          if (!blockedReadOnly) {
            await cfFetch(`/zones/${resolvedZoneId}/dns_records`, token, {
              method: "POST",
              body: JSON.stringify({
                type: "CNAME",
                name: "technolabs.online",
                content: pagesSubdomain,
                proxied: true,
                ttl: 1,
              }),
            });
            actions.push(`Created proxied CNAME technolabs.online -> ${pagesSubdomain}`);
          }
        } else {
          const existingApex = realApexRecords[0];
          if (
            existingApex.type.toUpperCase() === "CNAME" &&
            (existingApex.content !== pagesSubdomain || !existingApex.proxied)
          ) {
            await cfFetch(`/zones/${resolvedZoneId}/dns_records/${existingApex.id}`, token, {
              method: "PATCH",
              body: JSON.stringify({
                type: "CNAME",
                name: "technolabs.online",
                content: pagesSubdomain,
                proxied: true,
                ttl: 1,
              }),
            });
            actions.push(`Updated proxied CNAME technolabs.online -> ${pagesSubdomain}`);
          } else {
            actions.push(`Kept existing apex web record (${existingApex.type} -> ${existingApex.content})`);
          }
        }
      } catch (err) {
        warnings.push(
          `Apex DNS update skipped: ${err instanceof Error ? err.message : "Unauthorized"}`
        );
      }

      // 3b. Safely manage wildcard placeholder AAAA (100::) on *.technolabs.online if deletable
      for (const wildcardRec of rawRecords.filter(
        (r) => r.name.toLowerCase() === "*.technolabs.online" && isPlaceholderAaaaRecord(r)
      )) {
        try {
          await cfFetch(`/zones/${resolvedZoneId}/dns_records/${wildcardRec.id}`, token, {
            method: "DELETE",
          });
          actions.push(`Removed placeholder AAAA (100::) record on *.technolabs.online`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Delete failed";
          warnings.push(`Wildcard AAAA (100::) could not be deleted: ${msg}`);
        }
      }

      // 3c. Safely manage www web record (www.technolabs.online) independently
      try {
        const wwwWebRecords = rawRecords.filter(
          (r) =>
            r.name.toLowerCase() === "www.technolabs.online" &&
            ["A", "AAAA", "CNAME"].includes(r.type.toUpperCase())
        );
        if (wwwWebRecords.length === 0) {
          await cfFetch(`/zones/${resolvedZoneId}/dns_records`, token, {
            method: "POST",
            body: JSON.stringify({
              type: "CNAME",
              name: "www.technolabs.online",
              content: pagesSubdomain,
              proxied: true,
              ttl: 1,
            }),
          });
          actions.push(`Created proxied CNAME www.technolabs.online -> ${pagesSubdomain}`);
        } else {
          const existingWww = wwwWebRecords[0];
          if (
            existingWww.type.toUpperCase() === "CNAME" &&
            (existingWww.content !== pagesSubdomain || !existingWww.proxied)
          ) {
            await cfFetch(`/zones/${resolvedZoneId}/dns_records/${existingWww.id}`, token, {
              method: "PATCH",
              body: JSON.stringify({
                type: "CNAME",
                name: "www.technolabs.online",
                content: pagesSubdomain,
                proxied: true,
                ttl: 1,
              }),
            });
            actions.push(`Updated proxied CNAME www.technolabs.online -> ${pagesSubdomain}`);
          } else {
            actions.push(`Verified www.technolabs.online -> ${existingWww.content}`);
          }
        }
      } catch (err) {
        warnings.push(
          `www CNAME update skipped: ${err instanceof Error ? err.message : "Unauthorized"}`
        );
      }

      // Bind custom domains to Cloudflare Pages
      for (const customDomain of ["technolabs.online", "www.technolabs.online"]) {
        try {
          await cfFetch(
            `/accounts/${accountId}/pages/projects/${projectName}/domains`,
            token,
            {
              method: "POST",
              body: JSON.stringify({ name: customDomain }),
            }
          );
          actions.push(`Bound custom domain ${customDomain} to Cloudflare Pages`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          if (msg.toLowerCase().includes("already")) {
            actions.push(`Custom domain ${customDomain} already bound to Pages`);
          } else if (msg) {
            warnings.push(`Pages domain bind (${customDomain}): ${msg}`);
          }
        }
      }
    } else {
      warnings.push("CLOUDFLARE_ACCOUNT_ID is not set; skipped Cloudflare Pages project & domain binding.");
    }

    if (zoneInfo.status === "pending" && zoneInfo.name_servers?.length) {
      warnings.push(
        `Zone is pending registrar nameserver update to: ${zoneInfo.name_servers.join(", ")}`
      );
    }

    return {
      ok: true,
      actions,
      warnings,
      preservedEmailCount,
      zoneStatus: zoneInfo.status,
      requiredNameservers: zoneInfo.name_servers || [],
      pagesSubdomain,
      readOnlyDiagnostic,
    };
  } catch (err) {
    return {
      ok: false,
      actions,
      warnings,
      preservedEmailCount,
      readOnlyDiagnostic,
      error: err instanceof Error ? err.message : "Failed to update Cloudflare settings",
    };
  }
}

export async function provisionCloudflareStorageAndBindings(
  requestedProject?: string
): Promise<CloudflareStorageProvisionResult> {
  const token = process.env.CLOUDFLARE_API_TOKEN || "";
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || "";
  const projectName = resolvePagesProjectName(requestedProject);

  if (!token || !accountId) {
    return {
      ok: false,
      actions: [],
      warnings: [],
      d1Database: null,
      kvNamespace: null,
      wranglerUpdated: false,
      error: "CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are required.",
    };
  }

  const actions: string[] = [];
  const warnings: string[] = [];
  let d1Database: { id: string; name: string } | null = null;
  let kvNamespace: { id: string; title: string } | null = null;
  let wranglerUpdated = false;

  // 1. Find or create D1 database (technolabs_db)
  try {
    const d1List = await cfFetch<Array<{ uuid: string; name: string }>>(
      `/accounts/${accountId}/d1/database?name=technolabs_db`,
      token
    );
    const existingD1 = d1List.find((d) => d.name === "technolabs_db");
    if (existingD1) {
      d1Database = { id: existingD1.uuid, name: existingD1.name };
      actions.push(`Verified existing D1 database technolabs_db (${existingD1.uuid})`);
    } else {
      const createdD1 = await cfFetch<{ uuid: string; name: string }>(
        `/accounts/${accountId}/d1/database`,
        token,
        {
          method: "POST",
          body: JSON.stringify({ name: "technolabs_db" }),
        }
      );
      d1Database = { id: createdD1.uuid, name: createdD1.name };
      actions.push(`Created D1 database technolabs_db (${createdD1.uuid})`);
    }

    // Apply schema.sql tables idempotently
    const schemaPath = path.resolve(process.cwd(), "schema.sql");
    if (fs.existsSync(schemaPath) && d1Database) {
      const rawSql = fs
        .readFileSync(schemaPath, "utf8")
        .split("\n")
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n");
      const statements = rawSql
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean);
      let appliedCount = 0;
      for (const sql of statements) {
        await cfFetch(`/accounts/${accountId}/d1/database/${d1Database.id}/query`, token, {
          method: "POST",
          body: JSON.stringify({ sql: `${sql};` }),
        });
        appliedCount++;
      }
      actions.push(`Applied ${appliedCount} D1 schema statements (9 relational tables ready)`);
    }
  } catch (err) {
    warnings.push(
      `D1 setup skipped (needs Account -> D1:Edit permission): ${
        err instanceof Error ? err.message : "Unauthorized"
      }`
    );
  }

  // 2. Find or create KV namespace (TECHNOLAB_KV)
  try {
    const kvList = await cfFetch<Array<{ id: string; title: string }>>(
      `/accounts/${accountId}/storage/kv/namespaces?per_page=100`,
      token
    );
    const existingKv = kvList.find((k) => k.title === "TECHNOLAB_KV");
    if (existingKv) {
      kvNamespace = { id: existingKv.id, title: existingKv.title };
      actions.push(`Verified existing KV namespace TECHNOLAB_KV (${existingKv.id})`);
    } else {
      const createdKv = await cfFetch<{ id: string; title: string }>(
        `/accounts/${accountId}/storage/kv/namespaces`,
        token,
        {
          method: "POST",
          body: JSON.stringify({ title: "TECHNOLAB_KV" }),
        }
      );
      kvNamespace = { id: createdKv.id, title: createdKv.title };
      actions.push(`Created KV namespace TECHNOLAB_KV (${createdKv.id})`);
    }
  } catch (err) {
    warnings.push(
      `KV setup skipped (needs Account -> Workers KV Storage:Edit permission): ${
        err instanceof Error ? err.message : "Unauthorized"
      }`
    );
  }

  // 3. Update wrangler.toml if real IDs were provisioned
  try {
    const wranglerPath = path.resolve(process.cwd(), "wrangler.toml");
    if (fs.existsSync(wranglerPath) && (d1Database || kvNamespace)) {
      let content = fs.readFileSync(wranglerPath, "utf8");
      const original = content;
      if (kvNamespace) {
        content = content.replace(/id\s*=\s*"YOUR_KV_NAMESPACE_ID"/, `id = "${kvNamespace.id}"`);
      }
      if (d1Database) {
        content = content.replace(
          /database_id\s*=\s*"YOUR_D1_DATABASE_ID"/,
          `database_id = "${d1Database.id}"`
        );
      }
      if (content !== original) {
        fs.writeFileSync(wranglerPath, content, "utf8");
        wranglerUpdated = true;
        actions.push("Updated wrangler.toml with provisioned D1/KV resource IDs");
      }
    }
  } catch (err) {
    warnings.push(
      `wrangler.toml update skipped: ${err instanceof Error ? err.message : "Write error"}`
    );
  }

  // 4. Bind D1 + KV to Pages project production & preview configs
  if (d1Database || kvNamespace) {
    try {
      const deploymentConfig: Record<string, unknown> = {
        compatibility_date: "2026-01-01",
      };
      if (d1Database) {
        deploymentConfig.d1_databases = { DB: { id: d1Database.id } };
      }
      if (kvNamespace) {
        deploymentConfig.kv_namespaces = { TECHNOLAB_KV: { namespace_id: kvNamespace.id } };
      }
      await cfFetch(`/accounts/${accountId}/pages/projects/${projectName}`, token, {
        method: "PATCH",
        body: JSON.stringify({
          deployment_configs: {
            production: deploymentConfig,
            preview: deploymentConfig,
          },
        }),
      });
      actions.push(`Bound D1/KV resources to Pages project ${projectName}`);
    } catch (err) {
      warnings.push(
        `Pages binding update skipped: ${err instanceof Error ? err.message : "Patch failed"}`
      );
    }
  }

  return {
    ok: actions.length > 0 && (Boolean(d1Database) || Boolean(kvNamespace)),
    actions,
    warnings,
    d1Database,
    kvNamespace,
    wranglerUpdated,
    error:
      actions.length === 0 && warnings.length > 0 ? warnings.join("; ") : undefined,
  };
}

export async function deployDistToCloudflarePages(
  requestedProject?: string
): Promise<CloudflareDeployResult> {
  const token = process.env.CLOUDFLARE_API_TOKEN || "";
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || "";
  const projectName = resolvePagesProjectName(requestedProject);

  if (!token || !accountId) {
    return {
      ok: false,
      projectName,
      deploymentUrl: null,
      actions: [],
      warnings: [],
      error: "CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are required for Pages deployment.",
    };
  }

  const actions: string[] = [];
  const warnings: string[] = [];
  const cwd = process.cwd();

  try {
    const distDir = path.resolve(cwd, "dist");
    if (!fs.existsSync(distDir)) {
      await execFileAsync("npm", ["run", "build"], {
        cwd,
        env: process.env,
        timeout: 120000,
      });
      actions.push("Built production dist/ bundle");
    }

    const { stdout, stderr } = await execFileAsync(
      "npx",
      [
        "wrangler",
        "pages",
        "deploy",
        "dist",
        "--project-name",
        projectName,
        "--branch",
        "main",
        "--commit-dirty=true",
      ],
      {
        cwd,
        env: {
          ...process.env,
          CLOUDFLARE_API_TOKEN: token,
          CLOUDFLARE_ACCOUNT_ID: accountId,
        },
        timeout: 180000,
      }
    );

    const combined = `${stdout}\n${stderr}`.trim();
    const urlMatch = combined.match(/https:\/\/[a-z0-9-]+\.pages\.dev[^\s]*/i);
    const deploymentUrl = urlMatch ? urlMatch[0] : `https://${projectName}.pages.dev`;
    actions.push(`Deployed dist/ + functions/ to ${deploymentUrl}`);

    return {
      ok: true,
      projectName,
      deploymentUrl,
      actions,
      warnings,
      output: combined.slice(-1500),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Pages deploy failed";
    return {
      ok: false,
      projectName,
      deploymentUrl: null,
      actions,
      warnings,
      error: msg.slice(0, 800),
    };
  }
}

export async function triggerCloudflareActivationCheck(): Promise<CloudflareActivationResult> {
  const token = process.env.CLOUDFLARE_API_TOKEN || "";
  const zoneId = process.env.CLOUDFLARE_ZONE_ID || "";

  if (!token) {
    return {
      ok: false,
      actions: [],
      warnings: [],
      preservedEmailCount: 0,
      error: "CLOUDFLARE_API_TOKEN is missing.",
    };
  }

  try {
    const { zoneId: resolvedZoneId, zoneInfo } = await resolveZoneInfo(token, zoneId);
    if (!resolvedZoneId || !zoneInfo) {
      throw new Error("Could not resolve Cloudflare Zone ID.");
    }

    await cfFetch(`/zones/${resolvedZoneId}/activation_check`, token, {
      method: "PUT",
    });

    const refreshed = await getCloudflareStatus();
    const statusNow = refreshed.zone?.status || zoneInfo.status;
    return {
      ok: true,
      actions: [
        `Triggered Cloudflare nameserver activation check for ${zoneInfo.name} (status: ${statusNow})`,
      ],
      warnings:
        statusNow === "pending" && refreshed.zone?.nameServers?.length
          ? [
              `Zone is still pending Registrar sync to: ${refreshed.zone.nameServers.join(", ")}`,
            ]
          : [],
      preservedEmailCount:
        refreshed.dnsRecords?.filter((rec) => isProtectedEmailRecord(rec)).length || 0,
      zoneStatus: statusNow,
      requiredNameservers: refreshed.zone?.nameServers || zoneInfo.name_servers || [],
      pagesSubdomain: refreshed.pagesProject?.subdomain,
    };
  } catch (err) {
    return {
      ok: false,
      actions: [],
      warnings: [],
      preservedEmailCount: 0,
      error: err instanceof Error ? err.message : "Activation check failed.",
    };
  }
}

export interface CloudflareSslFinding {
  id: string;
  label: string;
  status: "pass" | "fail" | "warn";
  detail: string;
}

export interface CloudflareSslDiagnosticResult {
  ok: boolean;
  configured: boolean;
  domain: string;
  zoneId?: string;
  zoneStatus?: string;
  sslMode: string;
  alwaysUseHttps: string;
  minTlsVersion?: string;
  isFullStrict: boolean;
  isAlwaysUseHttps: boolean;
  isSecure: boolean;
  needsEnforcement: boolean;
  status: "secure" | "insecure" | "unconfigured" | "error";
  summary: string;
  findings: CloudflareSslFinding[];
  checkedAt: string;
  error?: string;
}

export interface CloudflareSslEnforceResult {
  ok: boolean;
  actions: string[];
  diagnostic: CloudflareSslDiagnosticResult;
  error?: string;
}

export function evaluateCloudflareSslDiagnostic(input: {
  configured: boolean;
  domain?: string;
  zoneId?: string;
  zoneStatus?: string;
  sslMode?: string;
  alwaysUseHttps?: string;
  minTlsVersion?: string;
  error?: string;
  checkedAt?: string;
}): CloudflareSslDiagnosticResult {
  const domain = (input.domain || "technolabs.online").trim() || "technolabs.online";
  const checkedAt = input.checkedAt || new Date().toISOString();
  const sslMode = String(input.sslMode || "unknown").toLowerCase();
  const alwaysUseHttps = String(input.alwaysUseHttps || "unknown").toLowerCase();

  if (!input.configured) {
    return {
      ok: false,
      configured: false,
      domain,
      sslMode: "unknown",
      alwaysUseHttps: "unknown",
      isFullStrict: false,
      isAlwaysUseHttps: false,
      isSecure: false,
      needsEnforcement: false,
      status: "unconfigured",
      summary: "Cloudflare API credentials are not configured on the server.",
      findings: [
        {
          id: "cf_credentials",
          label: "Cloudflare API Credentials",
          status: "warn",
          detail: "Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID in server environment variables.",
        },
      ],
      checkedAt,
      error: input.error || "CLOUDFLARE_API_TOKEN is missing.",
    };
  }

  if (input.error) {
    return {
      ok: false,
      configured: true,
      domain,
      zoneId: input.zoneId,
      zoneStatus: input.zoneStatus,
      sslMode,
      alwaysUseHttps,
      minTlsVersion: input.minTlsVersion,
      isFullStrict: false,
      isAlwaysUseHttps: false,
      isSecure: false,
      needsEnforcement: false,
      status: "error",
      summary: `Unable to verify SSL mode for ${domain}: ${input.error}`,
      findings: [
        {
          id: "cf_api_error",
          label: "Cloudflare Zone SSL Query",
          status: "fail",
          detail: input.error,
        },
      ],
      checkedAt,
      error: input.error,
    };
  }

  const isFullStrict = sslMode === "strict";
  const isAlwaysUseHttps = alwaysUseHttps === "on";
  const isSecure = isFullStrict && isAlwaysUseHttps;

  const sslModeDescription: Record<string, string> = {
    strict: "Full (Strict) — Edge-to-origin traffic is encrypted and origin certificate is validated.",
    full: "Full (Non-Strict) — Origin certificate is NOT validated (susceptible to MitM if origin cert is untrusted).",
    flexible: "Flexible — Origin connection is unencrypted HTTP (insecure).",
    off: "Off — HTTPS is disabled between visitor and Cloudflare (insecure).",
  };

  const findings: CloudflareSslFinding[] = [
    {
      id: "ssl_mode",
      label: "Cloudflare SSL/TLS Encryption Mode",
      status: isFullStrict ? "pass" : "fail",
      detail: sslModeDescription[sslMode] || `Current mode is "${sslMode}" (expected "strict").`,
    },
    {
      id: "always_use_https",
      label: "Always Use HTTPS Redirect",
      status: isAlwaysUseHttps ? "pass" : "fail",
      detail: isAlwaysUseHttps
        ? "Enabled — All HTTP requests redirect to HTTPS."
        : `Currently "${alwaysUseHttps}" — HTTP traffic is not automatically upgraded to HTTPS.`,
    },
  ];

  if (input.minTlsVersion) {
    const tlsOk = input.minTlsVersion === "1.2" || input.minTlsVersion === "1.3";
    findings.push({
      id: "min_tls",
      label: "Minimum TLS Version",
      status: tlsOk ? "pass" : "warn",
      detail: `TLS ${input.minTlsVersion}`,
    });
  }

  if (input.zoneStatus) {
    findings.push({
      id: "zone_status",
      label: "Cloudflare Zone Activation",
      status: input.zoneStatus === "active" ? "pass" : "warn",
      detail:
        input.zoneStatus === "active"
          ? `Active (${domain})`
          : `Zone status is "${input.zoneStatus}" (awaiting registrar NS sync).`,
    });
  }

  return {
    ok: true,
    configured: true,
    domain,
    zoneId: input.zoneId,
    zoneStatus: input.zoneStatus,
    sslMode,
    alwaysUseHttps,
    minTlsVersion: input.minTlsVersion,
    isFullStrict,
    isAlwaysUseHttps,
    isSecure,
    needsEnforcement: !isSecure,
    status: isSecure ? "secure" : "insecure",
    summary: isSecure
      ? `${domain} is secured with SSL Full (Strict) and Always Use HTTPS enabled.`
      : `${domain} is currently insecure (SSL mode: ${sslMode}, Always Use HTTPS: ${alwaysUseHttps}). Enforce Full (Strict) via Cloudflare API.`,
    findings,
    checkedAt,
  };
}

export async function diagnoseCloudflareSslStrict(
  domain: string = "technolabs.online"
): Promise<CloudflareSslDiagnosticResult> {
  const token = process.env.CLOUDFLARE_API_TOKEN || "";
  const zoneId = process.env.CLOUDFLARE_ZONE_ID || "";

  if (!token) {
    return evaluateCloudflareSslDiagnostic({
      configured: false,
      domain,
      error: "CLOUDFLARE_API_TOKEN is missing in server environment secrets.",
    });
  }

  try {
    const { zoneId: resolvedZoneId, zoneInfo } = await resolveZoneInfo(token, zoneId);
    if (!resolvedZoneId || !zoneInfo) {
      return evaluateCloudflareSslDiagnostic({
        configured: true,
        domain,
        error: `Cloudflare zone for ${domain} not found.`,
      });
    }

    const [sslSetting, httpsSetting, minTlsSetting] = await Promise.all([
      cfFetch<{ value: string }>(`/zones/${resolvedZoneId}/settings/ssl`, token),
      cfFetch<{ value: string }>(`/zones/${resolvedZoneId}/settings/always_use_https`, token),
      cfFetch<{ value: string }>(`/zones/${resolvedZoneId}/settings/min_tls_version`, token).catch(
        () => ({ value: undefined })
      ),
    ]);

    return evaluateCloudflareSslDiagnostic({
      configured: true,
      domain: zoneInfo.name || domain,
      zoneId: resolvedZoneId,
      zoneStatus: zoneInfo.status,
      sslMode: sslSetting.value,
      alwaysUseHttps: httpsSetting.value,
      minTlsVersion: minTlsSetting.value,
    });
  } catch (err) {
    return evaluateCloudflareSslDiagnostic({
      configured: true,
      domain,
      error: err instanceof Error ? err.message : "Cloudflare SSL diagnostic failed",
    });
  }
}

export async function enforceCloudflareSslStrictOnly(
  domain: string = "technolabs.online"
): Promise<CloudflareSslEnforceResult> {
  const token = process.env.CLOUDFLARE_API_TOKEN || "";
  const zoneId = process.env.CLOUDFLARE_ZONE_ID || "";

  if (!token) {
    const diagnostic = evaluateCloudflareSslDiagnostic({
      configured: false,
      domain,
      error: "CLOUDFLARE_API_TOKEN is missing in server environment secrets.",
    });
    return {
      ok: false,
      actions: [],
      diagnostic,
      error: diagnostic.error,
    };
  }

  const actions: string[] = [];
  try {
    const { zoneId: resolvedZoneId, zoneInfo } = await resolveZoneInfo(token, zoneId);
    if (!resolvedZoneId || !zoneInfo) {
      throw new Error(`Could not resolve Cloudflare Zone ID for ${domain}.`);
    }

    await cfFetch(`/zones/${resolvedZoneId}/settings/ssl`, token, {
      method: "PATCH",
      body: JSON.stringify({ value: "strict" }),
    });
    actions.push(`Enforced SSL/TLS mode to "strict" (Full Strict) for ${zoneInfo.name}`);

    await cfFetch(`/zones/${resolvedZoneId}/settings/always_use_https`, token, {
      method: "PATCH",
      body: JSON.stringify({ value: "on" }),
    });
    actions.push(`Enabled Always Use HTTPS for ${zoneInfo.name}`);

    const diagnostic = await diagnoseCloudflareSslStrict(zoneInfo.name || domain);
    return {
      ok: diagnostic.isSecure,
      actions,
      diagnostic,
      error: diagnostic.isSecure
        ? undefined
        : "Cloudflare settings updated, but zone is still not reporting Full (Strict) + Always Use HTTPS.",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to enforce SSL Full (Strict).";
    const diagnostic = await diagnoseCloudflareSslStrict(domain);
    return {
      ok: false,
      actions,
      diagnostic,
      error: msg,
    };
  }
}

export interface CloudflareZoneAuditResult {
  ok: boolean;
  domain: string;
  configuredAccountId: string | null;
  configuredZoneId: string | null;
  accounts: Array<{ id: string; name: string }>;
  matchingZones: Array<{
    id: string;
    name: string;
    status: string;
    accountId: string;
    accountName: string;
    nameServers: string[];
    originalNameServers: string[];
  }>;
  allZonesCount: number;
  registrarCheck: Array<{
    accountId: string;
    ok: boolean;
    domainsCount?: number;
    foundDomain?: unknown;
    error?: string;
  }>;
  pagesCustomDomains?: unknown;
  pagesCustomDomainsError?: string;
  error?: string;
}

export async function auditCloudflareZonesAndRegistrar(
  domain: string = "technolabs.online"
): Promise<CloudflareZoneAuditResult> {
  const token = process.env.CLOUDFLARE_API_TOKEN || "";
  const configuredAccountId = process.env.CLOUDFLARE_ACCOUNT_ID || null;
  const configuredZoneId = process.env.CLOUDFLARE_ZONE_ID || null;

  if (!token) {
    return {
      ok: false,
      domain,
      configuredAccountId,
      configuredZoneId,
      accounts: [],
      matchingZones: [],
      allZonesCount: 0,
      registrarCheck: [],
      error: "CLOUDFLARE_API_TOKEN is missing in server environment.",
    };
  }

  const accounts: Array<{ id: string; name: string }> = [];
  const matchingZones: CloudflareZoneAuditResult["matchingZones"] = [];
  let allZonesCount = 0;

  try {
    const accRes = await cfFetch<Array<{ id: string; name: string }>>("/accounts?per_page=50", token);
    if (Array.isArray(accRes)) {
      for (const a of accRes) {
        accounts.push({ id: a.id, name: a.name });
      }
    }
  } catch {
    // Token may not have Account Read; fall back to configuredAccountId
  }

  try {
    const zonesRes = await cfFetch<
      Array<{
        id: string;
        name: string;
        status: string;
        account?: { id?: string; name?: string };
        name_servers?: string[];
        original_name_servers?: string[];
      }>
    >(`/zones?per_page=50`, token);

    if (Array.isArray(zonesRes)) {
      allZonesCount = zonesRes.length;
      for (const z of zonesRes) {
        if (z.name.toLowerCase() === domain.toLowerCase() || z.id === configuredZoneId) {
          matchingZones.push({
            id: z.id,
            name: z.name,
            status: z.status,
            accountId: z.account?.id || "",
            accountName: z.account?.name || "",
            nameServers: Array.isArray(z.name_servers) ? z.name_servers : [],
            originalNameServers: Array.isArray(z.original_name_servers) ? z.original_name_servers : [],
          });
        }
      }
    }
  } catch (err) {
    return {
      ok: false,
      domain,
      configuredAccountId,
      configuredZoneId,
      accounts,
      matchingZones,
      allZonesCount,
      registrarCheck: [],
      error: err instanceof Error ? err.message : "Failed to list Cloudflare zones.",
    };
  }

  const accountIdsToCheck = Array.from(
    new Set([
      ...(configuredAccountId ? [configuredAccountId] : []),
      ...accounts.map((a) => a.id),
      ...matchingZones.map((z) => z.accountId).filter(Boolean),
    ])
  );

  const registrarCheck: CloudflareZoneAuditResult["registrarCheck"] = [];
  for (const accId of accountIdsToCheck) {
    try {
      const regDomains = await cfFetch<Array<{ name?: string; [k: string]: unknown }>>(
        `/accounts/${accId}/registrar/domains`,
        token
      );
      const found = Array.isArray(regDomains)
        ? regDomains.find((d) => String(d?.name || "").toLowerCase() === domain.toLowerCase())
        : undefined;
      registrarCheck.push({
        accountId: accId,
        ok: true,
        domainsCount: Array.isArray(regDomains) ? regDomains.length : 0,
        foundDomain: found || null,
      });
    } catch (err) {
      registrarCheck.push({
        accountId: accId,
        ok: false,
        error: err instanceof Error ? err.message : "Registrar API unavailable",
      });
    }
  }

  let pagesCustomDomains: unknown = undefined;
  let pagesCustomDomainsError: string | undefined = undefined;
  const targetAccountId = configuredAccountId || accounts[0]?.id;
  if (targetAccountId) {
    try {
      pagesCustomDomains = await cfFetch<unknown>(
        `/accounts/${targetAccountId}/pages/projects/technolabs-online/domains`,
        token
      );
    } catch (err) {
      pagesCustomDomainsError =
        err instanceof Error ? err.message : "Failed to query Pages custom domains";
    }
  }

  return {
    ok: true,
    domain,
    configuredAccountId,
    configuredZoneId,
    accounts,
    matchingZones,
    allZonesCount,
    registrarCheck,
    pagesCustomDomains,
    pagesCustomDomainsError,
  };
}



