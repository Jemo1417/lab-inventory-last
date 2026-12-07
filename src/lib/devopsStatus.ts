export type IndicatorTone = "secure" | "warn" | "error" | "loading";

export interface DiagnosticFindingLike {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export interface SslDiagnosticInput {
  configured: boolean;
  domain: string;
  zoneStatus?: string;
  sslMode: string;
  alwaysUseHttps: string;
  minTlsVersion?: string;
  isFullStrict: boolean;
  isAlwaysUseHttps: boolean;
  isSecure: boolean;
  status: "secure" | "insecure" | "unconfigured" | "error";
  error?: string;
}

export interface DomainVerifyInput {
  domain: string;
  checkedAt?: string;
  hosts?: {
    apex?: {
      ipv4?: string[];
      ipv6?: string[];
      nameservers?: string[];
      isCloudflareNs?: boolean;
    };
    www?: {
      ipv4?: string[];
      cname?: string[];
    };
  };
  checks: DiagnosticFindingLike[];
}

export interface VisualIndicatorState {
  tone: IndicatorTone;
  label: string;
  tooltipTitle: string;
  tooltipDetails: string[];
}

export function deriveSslIndicatorState(
  sslDiagnostic: SslDiagnosticInput | null,
  loading: boolean
): VisualIndicatorState {
  if (loading && !sslDiagnostic) {
    return {
      tone: "loading",
      label: "SSL: Checking...",
      tooltipTitle: "Querying Cloudflare SSL/TLS Settings",
      tooltipDetails: ["Fetching zone encryption mode and Always Use HTTPS status..."],
    };
  }

  if (!sslDiagnostic || sslDiagnostic.status === "unconfigured") {
    return {
      tone: "warn",
      label: "SSL: Unconfigured",
      tooltipTitle: "Cloudflare SSL Credentials Missing",
      tooltipDetails: [
        sslDiagnostic?.error || "Configure CLOUDFLARE_API_TOKEN to inspect live SSL/TLS mode.",
      ],
    };
  }

  if (sslDiagnostic.status === "error") {
    return {
      tone: "error",
      label: "SSL: Diagnostic Error",
      tooltipTitle: "Cloudflare SSL Diagnostic Failed",
      tooltipDetails: [sslDiagnostic.error || "Unable to read Cloudflare Zone SSL settings."],
    };
  }

  const modeLabel = sslDiagnostic.sslMode || "unknown";
  const httpsLabel = sslDiagnostic.isAlwaysUseHttps ? "On" : sslDiagnostic.alwaysUseHttps || "Off";
  const tlsLabel = sslDiagnostic.minTlsVersion ? `TLS ${sslDiagnostic.minTlsVersion}` : "Default TLS";

  if (sslDiagnostic.isFullStrict && sslDiagnostic.isAlwaysUseHttps) {
    return {
      tone: "secure",
      label: "SSL: Full (Strict)",
      tooltipTitle: `Edge-to-Origin Encrypted (${sslDiagnostic.domain})`,
      tooltipDetails: [
        `Encryption Mode: ${modeLabel} (Origin cert validated)`,
        `Always Use HTTPS: ${httpsLabel}`,
        `Minimum TLS: ${tlsLabel}`,
      ],
    };
  }

  if (sslDiagnostic.isFullStrict && !sslDiagnostic.isAlwaysUseHttps) {
    return {
      tone: "warn",
      label: "SSL: Strict (HTTPS Redirect Off)",
      tooltipTitle: `Partial HTTPS Enforcement (${sslDiagnostic.domain})`,
      tooltipDetails: [
        `Encryption Mode: ${modeLabel}`,
        `Always Use HTTPS: ${httpsLabel} (Redirect required)`,
        `Minimum TLS: ${tlsLabel}`,
      ],
    };
  }

  return {
    tone: "error",
    label: `SSL: ${modeLabel} (Weak)`,
    tooltipTitle: `Insecure SSL/TLS Mode (${sslDiagnostic.domain})`,
    tooltipDetails: [
      `Encryption Mode: ${modeLabel} (Expected strict)`,
      `Always Use HTTPS: ${httpsLabel}`,
      `Minimum TLS: ${tlsLabel}`,
    ],
  };
}

export function deriveDnsPropagationState(
  domainData: DomainVerifyInput | null,
  sslDiagnostic: SslDiagnosticInput | null,
  loading: boolean
): VisualIndicatorState {
  if (loading && !domainData && !sslDiagnostic) {
    return {
      tone: "loading",
      label: "DNS: Probing...",
      tooltipTitle: "Probing Public DNS & Cloudflare Zone",
      tooltipDetails: ["Checking authoritative nameservers, apex A/AAAA, and www CNAME..."],
    };
  }

  const checks = domainData?.checks || [];
  const nsCheck = checks.find((c) => c.id === "cloudflare_ns");
  const apexCheck = checks.find((c) => c.id === "apex_dns");
  const wwwCheck = checks.find((c) => c.id === "www_dns");
  const edgeCheck = checks.find((c) => c.id === "edge_http");

  const zoneStatus = sslDiagnostic?.zoneStatus?.toLowerCase();
  const domainName = domainData?.domain || sslDiagnostic?.domain || "technolabs.online";

  const tooltipDetails: string[] = [];
  if (zoneStatus) {
    tooltipDetails.push(`Cloudflare Zone: ${zoneStatus}`);
  } else if (sslDiagnostic && !sslDiagnostic.configured) {
    tooltipDetails.push("Cloudflare Zone: API credentials missing");
  }
  if (nsCheck) tooltipDetails.push(`Nameservers: ${nsCheck.detail}`);
  if (apexCheck) tooltipDetails.push(`Apex (${domainName}): ${apexCheck.detail}`);
  if (wwwCheck) tooltipDetails.push(`WWW Subdomain: ${wwwCheck.detail}`);
  if (edgeCheck) tooltipDetails.push(`Edge HTTP: ${edgeCheck.detail}`);

  if (tooltipDetails.length === 0) {
    tooltipDetails.push("Run Verify Connectivity & SSL to probe live DNS records.");
  }

  // Missing both live DNS checks and zone status
  if (!domainData && !zoneStatus) {
    return {
      tone: "warn",
      label: "DNS: Awaiting Probe",
      tooltipTitle: `DNS Status (${domainName})`,
      tooltipDetails,
    };
  }

  // Only Cloudflare zone status available (live DNS probe still running or failed)
  if (!domainData && zoneStatus) {
    if (loading) {
      return {
        tone: "loading",
        label: "DNS: Probing...",
        tooltipTitle: `Probing Live DNS (${domainName})`,
        tooltipDetails,
      };
    }
    return {
      tone: zoneStatus === "active" ? "warn" : "warn",
      label: zoneStatus === "active" ? "DNS: Zone Active (Unprobed)" : `DNS: Zone ${zoneStatus}`,
      tooltipTitle: `Cloudflare Zone Status (${domainName})`,
      tooltipDetails,
    };
  }

  // Critical failures: Apex does not resolve or authoritative NS not delegated
  if (apexCheck?.status === "fail") {
    return {
      tone: "error",
      label: "DNS: Unresolved",
      tooltipTitle: `DNS Resolution Failing (${domainName})`,
      tooltipDetails,
    };
  }

  if (nsCheck?.status === "fail") {
    return {
      tone: "error",
      label: "DNS: NS Mismatch",
      tooltipTitle: `Authoritative Nameservers Not Propagated (${domainName})`,
      tooltipDetails,
    };
  }

  // Partial propagation / warnings
  const zoneNotActive = Boolean(zoneStatus && zoneStatus !== "active");
  const hasNonCriticalWarn =
    wwwCheck?.status === "warn" || edgeCheck?.status === "warn" || zoneNotActive;

  if (hasNonCriticalWarn) {
    return {
      tone: "warn",
      label: "DNS: Propagating",
      tooltipTitle: `Partial DNS Propagation (${domainName})`,
      tooltipDetails,
    };
  }

  if (nsCheck?.status === "pass" && apexCheck?.status === "pass") {
    return {
      tone: "secure",
      label: "DNS: Propagated",
      tooltipTitle: `Global DNS & Cloudflare Active (${domainName})`,
      tooltipDetails,
    };
  }

  return {
    tone: "warn",
    label: "DNS: Partial",
    tooltipTitle: `DNS Verification Summary (${domainName})`,
    tooltipDetails,
  };
}
