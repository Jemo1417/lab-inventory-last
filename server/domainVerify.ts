import dns from "node:dns";
import net from "node:net";
import tls from "node:tls";

const PUBLIC_DOMAIN_REGEX =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export class InvalidDomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidDomainError";
  }
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = String(rawIp || "").trim().toLowerCase();
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIp(mapped);
    }
  }

  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8 current network
    if (a === 10) return true; // 10.0.0.0/8 RFC1918
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // fc00::/7 unique local
    if (/^fe[89ab]/.test(ip)) return true; // fe80::/10 link-local
    if (ip.startsWith("ff")) return true; // multicast
    return false;
  }

  return true;
}

export function validatePublicDomain(rawDomain: string): string {
  const cleaned = String(rawDomain || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "")
    .replace(/\.$/, "")
    .toLowerCase();

  if (!cleaned) return "technolabs.online";

  if (
    net.isIP(cleaned) !== 0 ||
    cleaned === "localhost" ||
    cleaned.endsWith(".localhost") ||
    cleaned.endsWith(".local") ||
    cleaned.endsWith(".internal") ||
    cleaned.endsWith(".arpa") ||
    !PUBLIC_DOMAIN_REGEX.test(cleaned)
  ) {
    throw new InvalidDomainError("Domain must be a valid public hostname.");
  }

  return cleaned;
}

export interface HostProbeResult {
  hostname: string;
  ipv4: string[];
  ipv6: string[];
  nameservers: string[];
  cname: string[];
  txt: string[];
  isCloudflareNs: boolean;
  tls: {
    valid: boolean;
    protocol: string | null;
    issuer: string | null;
    subject: string | null;
    validFrom: string | null;
    validTo: string | null;
    daysRemaining: number | null;
    error: string | null;
  };
  http: {
    status: number | null;
    server: string | null;
    cfRay: string | null;
    cfMitigated: string | null;
    error: string | null;
  };
}

export interface ReadinessCheckItem {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export function evaluateDomainReadiness(
  apex: HostProbeResult,
  wwwHost: HostProbeResult,
  apiHost: HostProbeResult
): ReadinessCheckItem[] {
  const checks: ReadinessCheckItem[] = [];

  checks.push({
    id: "cloudflare_ns",
    label: "Cloudflare Authoritative Nameservers",
    status: apex.isCloudflareNs ? "pass" : "fail",
    detail: apex.isCloudflareNs
      ? `Delegated to ${apex.nameservers.join(", ")}`
      : `Current NS (${apex.nameservers.join(", ") || "none"}) do not match *.ns.cloudflare.com`,
  });

  checks.push({
    id: "apex_dns",
    label: "Apex Domain Resolution (technolabs.online)",
    status: apex.ipv4.length > 0 || apex.ipv6.length > 0 ? "pass" : "fail",
    detail:
      apex.ipv4.length > 0
        ? `Resolving via ${apex.ipv4.join(", ")}`
        : "No A or AAAA records resolved for technolabs.online",
  });

  checks.push({
    id: "apex_tls",
    label: "HTTPS & Edge TLS Certificate",
    status:
      apex.tls.valid && (apex.tls.daysRemaining ?? 0) > 14
        ? "pass"
        : apex.tls.valid
        ? "warn"
        : "fail",
    detail: apex.tls.valid
      ? `${apex.tls.protocol || "TLS"} · Issuer: ${apex.tls.issuer || "Cloudflare"} · ${apex.tls.daysRemaining ?? 0}d left`
      : apex.tls.error || "TLS handshake failed",
  });

  const wwwResolves = wwwHost.ipv4.length > 0 || wwwHost.cname.length > 0;
  checks.push({
    id: "www_dns",
    label: "WWW Subdomain (www.technolabs.online)",
    status: wwwResolves ? "pass" : "warn",
    detail: wwwResolves
      ? `Resolving (${wwwHost.cname[0] || wwwHost.ipv4.join(", ")})`
      : "No CNAME/A record resolved yet for www.technolabs.online",
  });

  const apiResolves = apiHost.ipv4.length > 0 || apiHost.cname.length > 0;
  checks.push({
    id: "api_dns",
    label: "Worker / API Subdomain (api.technolabs.online)",
    status: apiResolves ? "pass" : "warn",
    detail: apiResolves
      ? `Resolving (${apiHost.cname[0] || apiHost.ipv4.join(", ")})`
      : "Optional if using same-origin Cloudflare Pages Functions (/api/worker)",
  });

  const cfChallengeActive = apex.http.cfMitigated === "challenge" || apex.http.status === 403;
  checks.push({
    id: "edge_http",
    label: "Cloudflare Edge HTTP Reachability",
    status:
      apex.http.status && apex.http.status < 400
        ? "pass"
        : cfChallengeActive
        ? "warn"
        : "fail",
    detail: cfChallengeActive
      ? `HTTP ${apex.http.status} (Cloudflare Bot/Managed Challenge active · Ray ${apex.http.cfRay || "n/a"})`
      : apex.http.status
      ? `HTTP ${apex.http.status} (${apex.http.server || "edge"})`
      : apex.http.error || "Edge probe unreachable",
  });

  return checks;
}

async function safeDns<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

function probeTls(hostname: string): Promise<HostProbeResult["tls"]> {
  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host: hostname,
        port: 443,
        servername: hostname,
        rejectUnauthorized: false,
        timeout: 4500,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          const authorized = socket.authorized;
          const protocol = socket.getProtocol() || null;
          const validFrom = cert?.valid_from || null;
          const validTo = cert?.valid_to || null;
          let daysRemaining: number | null = null;
          if (validTo) {
            const expMs = new Date(validTo).getTime();
            if (!Number.isNaN(expMs)) {
              daysRemaining = Math.floor((expMs - Date.now()) / (1000 * 60 * 60 * 24));
            }
          }
          const pickStr = (v: string | string[] | undefined): string | null =>
            Array.isArray(v) ? v[0] ?? null : v ?? null;
          const issuer =
            typeof cert?.issuer === "object"
              ? pickStr(cert.issuer.O) || pickStr(cert.issuer.CN)
              : null;
          const subject =
            typeof cert?.subject === "object" ? pickStr(cert.subject.CN) : null;
          socket.end();
          resolve({
            valid: Boolean(cert && (authorized || (daysRemaining !== null && daysRemaining > 0))),
            protocol,
            issuer,
            subject,
            validFrom,
            validTo,
            daysRemaining,
            error: null,
          });
        } catch (err) {
          socket.destroy();
          resolve({
            valid: false,
            protocol: null,
            issuer: null,
            subject: null,
            validFrom: null,
            validTo: null,
            daysRemaining: null,
            error: err instanceof Error ? err.message : "TLS inspection failed",
          });
        }
      }
    );

    socket.on("timeout", () => {
      socket.destroy();
      resolve({
        valid: false,
        protocol: null,
        issuer: null,
        subject: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
        error: "TLS handshake timeout",
      });
    });

    socket.on("error", (err) => {
      resolve({
        valid: false,
        protocol: null,
        issuer: null,
        subject: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
        error: err.message,
      });
    });
  });
}

async function probeHttp(hostname: string): Promise<HostProbeResult["http"]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`https://${hostname}`, {
      method: "HEAD",
      redirect: "manual",
      signal: controller.signal,
    });
    clearTimeout(timer);
    return {
      status: res.status,
      server: res.headers.get("server"),
      cfRay: res.headers.get("cf-ray"),
      cfMitigated: res.headers.get("cf-mitigated"),
      error: null,
    };
  } catch (err) {
    return {
      status: null,
      server: null,
      cfRay: null,
      cfMitigated: null,
      error: err instanceof Error ? err.message : "HTTP probe failed",
    };
  }
}

export async function probeHost(hostname: string): Promise<HostProbeResult> {
  const safeHost = validatePublicDomain(hostname);
  const resolver = dns.promises;
  const [ipv4, ipv6, nameservers, cname, txtRaw, lookedUp] = await Promise.all([
    safeDns(() => resolver.resolve4(safeHost), []),
    safeDns(() => resolver.resolve6(safeHost), []),
    safeDns(() => resolver.resolveNs(safeHost), []),
    safeDns(() => resolver.resolveCname(safeHost), []),
    safeDns(() => resolver.resolveTxt(safeHost), []),
    safeDns(() => resolver.lookup(safeHost, { all: true }), []),
  ]);

  const txt = txtRaw.map((parts) => parts.join(""));
  const isCloudflareNs = nameservers.some((ns) => ns.toLowerCase().endsWith(".ns.cloudflare.com"));

  const allResolvedIps = Array.from(
    new Set([...ipv4, ...ipv6, ...lookedUp.map((entry) => entry.address)])
  );
  const hasPrivateIp = allResolvedIps.some((ip) => isPrivateOrReservedIp(ip));
  const hasDnsTarget = ipv4.length > 0 || ipv6.length > 0 || cname.length > 0;

  const [tlsResult, httpResult] =
    hasDnsTarget && !hasPrivateIp && allResolvedIps.length > 0
      ? await Promise.all([probeTls(safeHost), probeHttp(safeHost)])
      : [
          {
            valid: false,
            protocol: null,
            issuer: null,
            subject: null,
            validFrom: null,
            validTo: null,
            daysRemaining: null,
            error: hasPrivateIp
              ? "Blocked (resolved to non-public IP address)"
              : "Skipped (host has no DNS A/AAAA/CNAME record)",
          },
          {
            status: null,
            server: null,
            cfRay: null,
            cfMitigated: null,
            error: hasPrivateIp
              ? "Blocked (resolved to non-public IP address)"
              : "Skipped (host has no DNS record)",
          },
        ];

  return {
    hostname: safeHost,
    ipv4,
    ipv6,
    nameservers,
    cname,
    txt,
    isCloudflareNs,
    tls: tlsResult,
    http: httpResult,
  };
}

export async function verifyTechnolabsDomain(domain = "technolabs.online") {
  const cleanDomain = validatePublicDomain(domain);
  const [apex, wwwHost, apiHost] = await Promise.all([
    probeHost(cleanDomain),
    probeHost(`www.${cleanDomain}`),
    probeHost(`api.${cleanDomain}`),
  ]);

  return {
    domain: cleanDomain,
    checkedAt: new Date().toISOString(),
    hosts: { apex, www: wwwHost, api: apiHost },
    checks: evaluateDomainReadiness(apex, wwwHost, apiHost),
  };
}
