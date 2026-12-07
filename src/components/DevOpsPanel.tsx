import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  Download,
  GitBranch,
  Globe,
  ShieldCheck,
  ShieldAlert,
  Database,
  LogOut,
  MessageSquare,
  Terminal,
} from "lucide-react";
import {
  deriveDnsPropagationState,
  deriveSslIndicatorState,
  type IndicatorTone,
} from "../lib/devopsStatus";
import {
  buildDeploymentBlueprint,
  isTrustedOAuthOrigin,
} from "../lib/deploymentBlueprint";

interface ReadinessCheck {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

interface HostProbe {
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

interface DomainVerifyResponse {
  domain: string;
  checkedAt: string;
  hosts: {
    apex: HostProbe;
    www: HostProbe;
    api: HostProbe;
  };
  checks: ReadinessCheck[];
}

interface GithubRepoItem {
  fullName: string;
  defaultBranch: string;
  private: boolean;
  url: string;
  updatedAt: string;
}

interface GithubStatusResponse {
  connected: boolean;
  oauthConfigured: boolean;
  callbackUrl: string;
  user: {
    login: string;
    name: string | null;
    avatarUrl: string;
    profileUrl: string;
  } | null;
  repos: GithubRepoItem[];
}

interface RepoDetailResponse {
  repo: string;
  workflows: string[];
  runs: Array<{
    id: number;
    name: string;
    status: string;
    conclusion: string | null;
    url: string;
    createdAt: string;
  }>;
  cname: string | null;
}

interface CloudflareStatusResponse {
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
  dnsRecords?: Array<{
    id: string;
    type: string;
    name: string;
    content: string;
    proxied: boolean;
    ttl: number;
    readOnly?: boolean;
    managedBy?: string | null;
  }>;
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

interface ArtifactItem {
  id: string;
  name: string;
  label: string;
  content: string;
}

interface TableCountsResponse {
  updatedAt: string | null;
  counts: Record<string, number>;
}

interface CloudflareActionResult {
  ok: boolean;
  actions: string[];
  warnings?: string[];
  preservedEmailCount?: number;
  zoneStatus?: string;
  requiredNameservers?: string[];
  pagesSubdomain?: string;
  error?: string;
}

interface CloudflareSslFinding {
  id: string;
  label: string;
  status: "pass" | "fail" | "warn";
  detail: string;
}

interface CloudflareSslDiagnosticResponse {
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

interface CloudflareSslEnforceResponse {
  ok: boolean;
  actions: string[];
  diagnostic?: CloudflareSslDiagnosticResponse;
  error?: string;
}

interface DevOpsPanelProps {
  onAskDevOpsAi?: () => void;
}

export const DevOpsPanel: React.FC<DevOpsPanelProps> = ({ onAskDevOpsAi }) => {
  const [domainInput, setDomainInput] = useState("technolabs.online");
  const [domainData, setDomainData] = useState<DomainVerifyResponse | null>(null);
  const [domainLoading, setDomainLoading] = useState(false);
  const [domainError, setDomainError] = useState<string | null>(null);

  const [githubStatus, setGithubStatus] = useState<GithubStatusResponse | null>(null);
  const [selectedRepo, setSelectedRepo] = useState("");
  const [repoDetail, setRepoDetail] = useState<RepoDetailResponse | null>(null);
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);

  const [cfStatus, setCfStatus] = useState<CloudflareStatusResponse | null>(null);
  const [cfActionResult, setCfActionResult] = useState<CloudflareActionResult | null>(null);
  const [cfConfiguring, setCfConfiguring] = useState(false);
  const [cfCleaningDns, setCfCleaningDns] = useState(false);
  const [cfProvisioningStorage, setCfProvisioningStorage] = useState(false);
  const [cfDeployingPages, setCfDeployingPages] = useState(false);
  const [cfCheckingActivation, setCfCheckingActivation] = useState(false);
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);
  const [pagesProjectName, setPagesProjectName] = useState("technolabs-online");
  const [repoSlugInput, setRepoSlugInput] = useState("");

  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [activeArtifactId, setActiveArtifactId] = useState("workflow");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [tableCounts, setTableCounts] = useState<TableCountsResponse | null>(null);

  const [sslDiagnostic, setSslDiagnostic] = useState<CloudflareSslDiagnosticResponse | null>(null);
  const [sslDiagLoading, setSslDiagLoading] = useState(false);
  const [sslEnforcing, setSslEnforcing] = useState(false);
  const [sslEnforceMessage, setSslEnforceMessage] = useState<string | null>(null);
  const [sslEnforceError, setSslEnforceError] = useState<string | null>(null);

  const browserCallbackUrl =
    typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : "/auth/callback";

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Clipboard unsupported
    }
  };

  const runDomainVerify = useCallback(async (targetDomain: string) => {
    setDomainLoading(true);
    setDomainError(null);
    try {
      const res = await fetch(`/api/domain/verify?domain=${encodeURIComponent(targetDomain)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to verify domain");
      setDomainData(data);
    } catch (err) {
      setDomainError(err instanceof Error ? err.message : "Failed to verify domain");
    } finally {
      setDomainLoading(false);
    }
  }, []);

  const loadGithubAndCloudflare = useCallback(async () => {
    try {
      const [ghRes, cfRes, artRes, tblRes] = await Promise.all([
        fetch("/api/github/status"),
        fetch(`/api/cloudflare/status?project=${encodeURIComponent(pagesProjectName)}`),
        fetch("/api/devops/artifacts"),
        fetch("/api/worker/tables"),
      ]);
      if (ghRes.ok) {
        const gh = (await ghRes.json()) as GithubStatusResponse;
        setGithubStatus(gh);
        if (gh.repos.length > 0 && !selectedRepo) {
          setSelectedRepo(gh.repos[0].fullName);
        }
      }
      if (cfRes.ok) {
        setCfStatus(await cfRes.json());
      }
      if (artRes.ok) {
        const artJson = (await artRes.json()) as { artifacts: ArtifactItem[] };
        setArtifacts(artJson.artifacts || []);
      }
      if (tblRes.ok) {
        setTableCounts(await tblRes.json());
      }
    } catch {
      // Handled per-card
    }
  }, [selectedRepo, pagesProjectName]);

  const runSslStrictDiagnostic = useCallback(async (targetDomain = "technolabs.online") => {
    setSslDiagLoading(true);
    setSslEnforceMessage(null);
    setSslEnforceError(null);
    try {
      const res = await fetch(
        `/api/cloudflare/ssl-diagnostic?domain=${encodeURIComponent(targetDomain)}`
      );
      const data = (await res.json()) as CloudflareSslDiagnosticResponse;
      setSslDiagnostic(data);
    } catch (err) {
      setSslEnforceError(
        err instanceof Error ? err.message : "Failed to run Cloudflare SSL diagnostic."
      );
    } finally {
      setSslDiagLoading(false);
    }
  }, []);

  useEffect(() => {
    runDomainVerify("technolabs.online");
    runSslStrictDiagnostic("technolabs.online");
    loadGithubAndCloudflare();
  }, [runDomainVerify, runSslStrictDiagnostic, loadGithubAndCloudflare]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin, window.location.origin)) {
        return;
      }
      if (event.data?.type === "OAUTH_AUTH_SUCCESS") {
        setOauthNotice("GitHub account connected successfully.");
        loadGithubAndCloudflare();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [loadGithubAndCloudflare]);

  useEffect(() => {
    if (!selectedRepo || !githubStatus?.connected) {
      setRepoDetail(null);
      return;
    }
    const [owner, repo] = selectedRepo.split("/");
    if (!owner || !repo) return;
    fetch(`/api/github/repo/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setRepoDetail(d))
      .catch(() => setRepoDetail(null));
  }, [selectedRepo, githubStatus?.connected]);

  const handleConnectGithub = async () => {
    setOauthNotice(null);
    try {
      const res = await fetch("/api/auth/github/url");
      const data = await res.json();
      if (!res.ok || !data.url) {
        setOauthNotice(
          "Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in AI Studio Secrets, then register the callback URL shown below in your GitHub OAuth App."
        );
        return;
      }
      const popup = window.open(data.url, "github_oauth_popup", "width=620,height=720");
      if (!popup) {
        setOauthNotice("Popup blocked by browser. Please allow popups for this site and click Connect GitHub again.");
      }
    } catch {
      setOauthNotice("Could not initiate GitHub OAuth.");
    }
  };

  const handleLogoutGithub = async () => {
    await fetch("/api/github/logout", { method: "POST" });
    setRepoDetail(null);
    setOauthNotice("GitHub session disconnected.");
    loadGithubAndCloudflare();
  };

  const handleApplyCloudflareSsl = async () => {
    setCfConfiguring(true);
    setCfActionResult(null);
    try {
      const res = await fetch("/api/cloudflare/configure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectName: pagesProjectName }),
      });
      const data = (await res.json()) as CloudflareActionResult;
      setCfActionResult(data);
      if (res.ok && data.ok) {
        loadGithubAndCloudflare();
        runDomainVerify(domainInput);
      }
    } catch (err) {
      setCfActionResult({
        ok: false,
        actions: [],
        error: err instanceof Error ? err.message : "Request failed.",
      });
    } finally {
      setCfConfiguring(false);
    }
  };

  const handleCleanupPlaceholders = async () => {
    setCfCleaningDns(true);
    setCfActionResult(null);
    try {
      const res = await fetch("/api/cloudflare/cleanup-dns", { method: "POST" });
      const data = await res.json();
      setCfActionResult({
        ok: Boolean(data.ok),
        actions:
          data.deletedIds?.length > 0
            ? [`Deleted ${data.deletedIds.length} placeholder AAAA (100::) DNS record(s)`]
            : [],
        warnings:
          data.skipped?.map(
            (s: { name: string; type: string; reason: string }) =>
              `${s.type} ${s.name}: ${s.reason}`
          ) || [],
        error: data.diagnostic || data.error,
      });
      loadGithubAndCloudflare();
      runDomainVerify(domainInput);
    } catch (err) {
      setCfActionResult({
        ok: false,
        actions: [],
        error: err instanceof Error ? err.message : "Cleanup failed.",
      });
    } finally {
      setCfCleaningDns(false);
    }
  };

  const handleDeleteSingleRecord = async (recordId: string) => {
    setDeletingRecordId(recordId);
    setCfActionResult(null);
    try {
      const res = await fetch(`/api/cloudflare/dns/${encodeURIComponent(recordId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      setCfActionResult({
        ok: Boolean(data.ok),
        actions: data.ok ? [`Deleted DNS record ${recordId}`] : [],
        warnings:
          data.skipped?.map(
            (s: { name: string; type: string; reason: string }) =>
              `${s.type} ${s.name}: ${s.reason}`
          ) || [],
        error: data.diagnostic || data.error,
      });
      loadGithubAndCloudflare();
      runDomainVerify(domainInput);
    } catch (err) {
      setCfActionResult({
        ok: false,
        actions: [],
        error: err instanceof Error ? err.message : "Delete failed.",
      });
    } finally {
      setDeletingRecordId(null);
    }
  };

  const handleProvisionStorage = async () => {
    setCfProvisioningStorage(true);
    setCfActionResult(null);
    try {
      const res = await fetch("/api/cloudflare/provision-storage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectName: pagesProjectName }),
      });
      const data = await res.json();
      setCfActionResult({
        ok: Boolean(data.ok),
        actions: data.actions || [],
        warnings: data.warnings || [],
        error: data.error,
      });
      loadGithubAndCloudflare();
    } catch (err) {
      setCfActionResult({
        ok: false,
        actions: [],
        error: err instanceof Error ? err.message : "Storage provisioning failed.",
      });
    } finally {
      setCfProvisioningStorage(false);
    }
  };

  const handleDeployPages = async () => {
    setCfDeployingPages(true);
    setCfActionResult(null);
    try {
      const res = await fetch("/api/cloudflare/deploy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectName: pagesProjectName }),
      });
      const data = await res.json();
      setCfActionResult({
        ok: Boolean(data.ok),
        actions: data.actions || [],
        warnings: data.warnings || [],
        error: data.error,
      });
      loadGithubAndCloudflare();
    } catch (err) {
      setCfActionResult({
        ok: false,
        actions: [],
        error: err instanceof Error ? err.message : "Pages deployment failed.",
      });
    } finally {
      setCfDeployingPages(false);
    }
  };

  const handleActivationCheck = async () => {
    setCfCheckingActivation(true);
    setCfActionResult(null);
    try {
      const res = await fetch("/api/cloudflare/activation-check", { method: "POST" });
      const data = (await res.json()) as CloudflareActionResult;
      setCfActionResult(data);
      loadGithubAndCloudflare();
      runDomainVerify(domainInput);
    } catch (err) {
      setCfActionResult({
        ok: false,
        actions: [],
        error: err instanceof Error ? err.message : "Activation check failed.",
      });
    } finally {
      setCfCheckingActivation(false);
    }
  };

  const handleEnforceSslStrictOnly = async () => {
    setSslEnforcing(true);
    setSslEnforceMessage(null);
    setSslEnforceError(null);
    try {
      const targetDomain = sslDiagnostic?.domain || "technolabs.online";
      const res = await fetch("/api/cloudflare/ssl-enforce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: targetDomain }),
      });
      const data = (await res.json()) as CloudflareSslEnforceResponse;
      if (data.diagnostic) {
        setSslDiagnostic(data.diagnostic);
      }
      if (res.ok && data.ok) {
        setSslEnforceMessage(
          data.actions?.length
            ? data.actions.join(" · ")
            : `Enforced SSL Full (Strict) and Always Use HTTPS for ${targetDomain}.`
        );
        loadGithubAndCloudflare();
        runDomainVerify(domainInput);
      } else {
        setSslEnforceError(
          data.error || "Cloudflare API refused SSL Full (Strict) update."
        );
      }
    } catch (err) {
      setSslEnforceError(
        err instanceof Error ? err.message : "Failed to enforce SSL Full (Strict)."
      );
    } finally {
      setSslEnforcing(false);
    }
  };

  const enforceCloudflareFullStrict = async () => {
    setSslEnforcing(true);
    setSslEnforceMessage(null);
    setSslEnforceError(null);
    try {
      const targetDomain = "technolabs.online";
      const res = await fetch("/api/cloudflare/ssl-enforce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: targetDomain }),
      });
      const data = (await res.json()) as CloudflareSslEnforceResponse;
      if (data.diagnostic) {
        setSslDiagnostic(data.diagnostic);
      }
      if (res.ok && data.ok) {
        setSslEnforceMessage(
          `Successfully set SSL/TLS encryption mode to 'Full Strict' for ${targetDomain} via Cloudflare API.`
        );
        loadGithubAndCloudflare();
        runDomainVerify(targetDomain);
      } else {
        setSslEnforceError(
          data.error || "Cloudflare API refused to set SSL/TLS mode to Full Strict."
        );
      }
    } catch (err) {
      setSslEnforceError(
        err instanceof Error ? err.message : "Failed to set Full Strict SSL mode."
      );
    } finally {
      setSslEnforcing(false);
    }
  };

  const activeArtifact = artifacts.find((a) => a.id === activeArtifactId) || artifacts[0];

  const publicNs = domainData?.hosts.apex.nameservers || [];
  const accountNs = cfStatus?.zone?.nameServers || [];
  const nsMismatch =
    accountNs.length > 0 &&
    publicNs.length > 0 &&
    !accountNs.every((ns) => publicNs.map((p) => p.toLowerCase()).includes(ns.toLowerCase()));
  const bothOnCloudflareNs =
    nsMismatch &&
    publicNs.every((ns) => ns.toLowerCase().endsWith(".ns.cloudflare.com")) &&
    accountNs.every((ns) => ns.toLowerCase().endsWith(".ns.cloudflare.com"));
  const hasPlaceholderAaaa = Boolean(
    cfStatus?.dnsRecords?.some(
      (r) => r.name.toLowerCase() === "technolabs.online" && r.type.toUpperCase() === "AAAA" && r.content.trim() === "100::"
    )
  );
  const registrarTicketText = `Subject: Cloudflare Registrar domain stuck in Pending Nameserver Update (technolabs.online)

Hello Cloudflare Support,
My domain technolabs.online is registered with Cloudflare Registrar in this account (Zone ID: ${cfStatus?.zone?.id || "1c284c1ee716b16462e4ab3bf8e2f46b"}), so nameservers cannot be edited manually in the dashboard.
Public DNS still resolves to: ${publicNs.join(", ") || "danica.ns.cloudflare.com, quincy.ns.cloudflare.com"}
While this zone expects: ${accountNs.join(", ") || "may.ns.cloudflare.com, zahir.ns.cloudflare.com"}

Please sync/update the Cloudflare Registrar registry nameservers for technolabs.online to match my active zone.
Thank you.`;

  const deployBlueprint = buildDeploymentBlueprint({
    repoSlug: repoSlugInput || selectedRepo,
    branch: "main",
    domain: domainInput || "technolabs.online",
    pagesProject: pagesProjectName || "technolabs-online",
  });

  const sslIndicator = deriveSslIndicatorState(sslDiagnostic, sslDiagLoading);
  const dnsIndicator = deriveDnsPropagationState(
    domainData,
    sslDiagnostic,
    sslDiagLoading || domainLoading
  );

  const toneBadgeClasses = (tone: IndicatorTone): string => {
    switch (tone) {
      case "secure":
        return "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/80";
      case "warn":
        return "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100/80";
      case "error":
        return "bg-red-50 text-red-800 border-red-200 hover:bg-red-100/80";
      case "loading":
      default:
        return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

  return (
    <main className="theme-adaptive-workspace max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Cloudflare SSL 'Full (Strict)' Diagnostic & Enforcement Tool */}
      <section
        aria-labelledby="ssl-strict-diagnostic-heading"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id="ssl-strict-diagnostic-heading"
                className="text-base font-bold text-slate-900 flex items-center gap-2"
              >
                {sslDiagnostic?.isSecure ? (
                  <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" aria-hidden="true" />
                )}
                <span>SSL &apos;Full (Strict)&apos; Diagnostic — technolabs.online</span>
              </h2>

              {sslDiagnostic && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
                    sslDiagnostic.status === "secure"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : sslDiagnostic.status === "insecure"
                      ? "bg-red-50 text-red-800 border-red-200"
                      : "bg-amber-50 text-amber-900 border-amber-200"
                  }`}
                >
                  {sslDiagnostic.status === "secure" ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  ) : sslDiagnostic.status === "insecure" ? (
                    <XCircle className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                  )}
                  <span>
                    {sslDiagnostic.status === "secure"
                      ? "Secure: Full (Strict)"
                      : sslDiagnostic.status === "insecure"
                      ? "Insecure — Enforcement Required"
                      : sslDiagnostic.status === "unconfigured"
                      ? "Cloudflare Credentials Missing"
                      : "Diagnostic Error"}
                  </span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600">
              Queries the live Cloudflare Zone settings API for{" "}
              <span className="font-mono font-semibold text-slate-800">
                {sslDiagnostic?.domain || "technolabs.online"}
              </span>{" "}
              to verify edge-to-origin SSL/TLS encryption mode (&quot;strict&quot;) and Always Use HTTPS.
              {sslDiagnostic?.checkedAt
                ? ` · Checked ${new Date(sslDiagnostic.checkedAt).toLocaleTimeString()}`
                : ""}
            </p>
          </div>

          <div id="devops-panel-tools" className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Separate SSL/TLS Encryption Mode Visual Indicator */}
            <div className="relative group shrink-0">
              <div
                tabIndex={0}
                role="status"
                aria-describedby="ssl-indicator-tooltip"
                data-testid="ssl-status-indicator"
                data-tone={sslIndicator.tone}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-help transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${toneBadgeClasses(
                  sslIndicator.tone
                )}`}
              >
                {sslIndicator.tone === "secure" ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                ) : sslIndicator.tone === "warn" ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                ) : sslIndicator.tone === "error" ? (
                  <XCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 text-slate-600 animate-spin shrink-0" aria-hidden="true" />
                )}
                <span className="font-mono text-[11px] tabular-nums">{sslIndicator.label}</span>
              </div>

              <div
                id="ssl-indicator-tooltip"
                role="tooltip"
                className="pointer-events-none opacity-0 invisible group-hover:opacity-100 group-hover:visible group-focus-within:opacity-100 group-focus-within:visible transition-opacity duration-150 absolute top-full left-0 lg:left-auto lg:right-0 mt-2 w-72 p-3 rounded-lg bg-slate-900 text-slate-100 border border-slate-700 shadow-lg z-30 text-left space-y-1.5"
              >
                <div className="text-xs font-semibold text-white">{sslIndicator.tooltipTitle}</div>
                <ul className="space-y-1 text-[11px] text-slate-300 font-mono leading-snug">
                  {sslIndicator.tooltipDetails.map((detail, i) => (
                    <li key={i}>{detail}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Separate DNS Propagation Health Visual Indicator */}
            <div className="relative group shrink-0">
              <div
                tabIndex={0}
                role="status"
                aria-describedby="dns-indicator-tooltip"
                data-testid="dns-status-indicator"
                data-tone={dnsIndicator.tone}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-help transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${toneBadgeClasses(
                  dnsIndicator.tone
                )}`}
              >
                {dnsIndicator.tone === "secure" ? (
                  <Globe className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                ) : dnsIndicator.tone === "warn" ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                ) : dnsIndicator.tone === "error" ? (
                  <XCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 text-slate-600 animate-spin shrink-0" aria-hidden="true" />
                )}
                <span className="font-mono text-[11px] tabular-nums">{dnsIndicator.label}</span>
              </div>

              <div
                id="dns-indicator-tooltip"
                role="tooltip"
                className="pointer-events-none opacity-0 invisible group-hover:opacity-100 group-hover:visible group-focus-within:opacity-100 group-focus-within:visible transition-opacity duration-150 absolute top-full left-0 lg:left-auto lg:right-0 mt-2 w-80 p-3 rounded-lg bg-slate-900 text-slate-100 border border-slate-700 shadow-lg z-30 text-left space-y-1.5"
              >
                <div className="text-xs font-semibold text-white">{dnsIndicator.tooltipTitle}</div>
                <ul className="space-y-1 text-[11px] text-slate-300 font-mono leading-snug">
                  {dnsIndicator.tooltipDetails.map((detail, i) => (
                    <li key={i} className="break-words">{detail}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Consolidated Primary Actions */}
            <button
              type="button"
              onClick={() => {
                const target = domainInput.trim() || "technolabs.online";
                runSslStrictDiagnostic(target);
                runDomainVerify(target);
              }}
              disabled={sslDiagLoading || domainLoading}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${sslDiagLoading || domainLoading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>
                {sslDiagLoading || domainLoading ? "Verifying..." : "Verify Connectivity & SSL"}
              </span>
            </button>

            <button
              type="button"
              onClick={
                sslDiagnostic?.needsEnforcement
                  ? handleEnforceSslStrictOnly
                  : enforceCloudflareFullStrict
              }
              disabled={sslEnforcing || sslDiagLoading}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 rounded-lg text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                sslDiagnostic?.needsEnforcement
                  ? "bg-red-600 hover:bg-red-700"
                  : "bg-slate-900 hover:bg-slate-800"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {sslEnforcing ? "Applying Full Strict..." : "Set SSL 'Full Strict'"}
              </span>
            </button>
          </div>
        </div>

        {sslEnforceMessage && (
          <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-950 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>{sslEnforceMessage}</span>
          </div>
        )}

        {sslEnforceError && (
          <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-900 flex items-center gap-2">
            <XCircle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
            <span>{sslEnforceError}</span>
          </div>
        )}

        {sslDiagnostic && (
          <div className="space-y-4 pt-3 border-t border-slate-200">
            <div
              className={`p-3.5 rounded-lg border text-xs font-medium ${
                sslDiagnostic.isSecure
                  ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                  : sslDiagnostic.status === "insecure"
                  ? "bg-red-50/80 border-red-200 text-red-950"
                  : "bg-amber-50/70 border-amber-200 text-amber-950"
              }`}
            >
              {sslDiagnostic.summary}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                <div className="text-slate-500">SSL/TLS Mode</div>
                <div
                  className={`mt-1 font-mono font-bold text-sm ${
                    sslDiagnostic.isFullStrict ? "text-emerald-700" : "text-red-700"
                  }`}
                >
                  {sslDiagnostic.sslMode}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                <div className="text-slate-500">Always Use HTTPS</div>
                <div
                  className={`mt-1 font-mono font-bold text-sm ${
                    sslDiagnostic.isAlwaysUseHttps ? "text-emerald-700" : "text-red-700"
                  }`}
                >
                  {sslDiagnostic.alwaysUseHttps}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                <div className="text-slate-500">Minimum TLS</div>
                <div className="mt-1 font-mono font-bold text-sm text-slate-900">
                  {sslDiagnostic.minTlsVersion ? `TLS ${sslDiagnostic.minTlsVersion}` : "Default"}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                <div className="text-slate-500">Cloudflare Zone Status</div>
                <div className="mt-1 font-mono font-bold text-sm text-slate-900">
                  {sslDiagnostic.zoneStatus || "—"}
                </div>
              </div>
            </div>

            {sslDiagnostic.findings.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {sslDiagnostic.findings.map((finding) => (
                  <div
                    key={finding.id}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{finding.label}</span>
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold uppercase ${
                          finding.status === "pass"
                            ? "text-emerald-700"
                            : finding.status === "warn"
                            ? "text-amber-700"
                            : "text-red-700"
                        }`}
                      >
                        {finding.status === "pass" ? (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : finding.status === "warn" ? (
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {finding.status}
                      </span>
                    </div>
                    <p className="text-slate-600 leading-relaxed">{finding.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Guided technolabs.online Activation & Email-Safe DNS Card */}
      <section dir="rtl" className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">
              معالج تفعيل الدومين الفوري — technolabs.online
            </h2>
            <p className="text-xs text-slate-600">
              الحفاظ التام على جميع سجلات البريد الإلكتروني الحالية (iCloud MX/TXT/SPF و Resend DKIM) مع إنشاء مشروع Pages وتفعيل Full Strict SSL.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label htmlFor="pagesProjectInput" className="sr-only">
              Cloudflare Pages Project
            </label>
            <input
              id="pagesProjectInput"
              type="text"
              dir="ltr"
              value={pagesProjectName}
              onChange={(e) => setPagesProjectName(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-sky-600 w-44"
              placeholder="technolabs-online"
            />
            {onAskDevOpsAi && (
              <button
                type="button"
                onClick={onAskDevOpsAi}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                <span>اسأل مساعد النشر</span>
              </button>
            )}
            {cfStatus?.configured && hasPlaceholderAaaa && (
              <button
                type="button"
                onClick={handleCleanupPlaceholders}
                disabled={cfCleaningDns}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-300 bg-red-50 text-red-900 text-xs font-semibold hover:bg-red-100 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <span>{cfCleaningDns ? "جاري الحذف..." : "حذف AAAA 100:: الآن"}</span>
              </button>
            )}
            {cfStatus?.configured && (
              <>
                <button
                  type="button"
                  onClick={handleProvisionStorage}
                  disabled={cfProvisioningStorage}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <Database className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                  <span>{cfProvisioningStorage ? "جاري التهيئة..." : "تهيئة D1 و KV"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDeployPages}
                  disabled={cfDeployingPages}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>{cfDeployingPages ? "جاري الرفع..." : "نشر على Pages الآن"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleApplyCloudflareSsl}
                  disabled={cfConfiguring}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{cfConfiguring ? "جاري التفعيل..." : "تفعيل الدومين وضبط Strict SSL الآن"}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {(cfStatus?.error?.includes("Cannot use the access token from location") ||
          cfActionResult?.error?.includes("Cannot use the access token from location")) && (
          <div className="p-4 rounded-lg border border-red-200 bg-red-50 text-xs text-red-950 space-y-1.5">
            <div className="font-bold flex items-center gap-2">
              <XCircle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
              <span>تم حظر التوكن بسبب تقييد عنوان IP (Client IP Address Filtering)</span>
            </div>
            <p className="leading-relaxed">
              عند تعديل <span className="font-mono font-semibold">CLOUDFLARE_API_TOKEN</span> تم تفعيل فلتر IP، لذا رفض Cloudflare اتصال الخادم السحابي (<span className="font-mono">{cfStatus?.error || cfActionResult?.error}</span>).
              افتح <strong>My Profile → API Tokens → Edit</strong> وأزل أي قيود من قسم <strong>Client IP Address Filtering</strong> ثم أعد المحاولة.
            </p>
          </div>
        )}

        {(nsMismatch || cfStatus?.zone?.status === "pending") && (
          <div className="p-4 rounded-lg border border-amber-200 bg-amber-50/70 space-y-3 text-xs">
            <div className="font-semibold text-amber-950 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>
                {bothOnCloudflareNs
                  ? "تعارض خوادم أسماء Cloudflare Registrar — الدومين مقفل على Cloudflare ولا يتأثر بحذف iCloud+، ويلزم طلب مزامنة من دعم Cloudflare:"
                  : `حالة النطاق في حسابك: ${cfStatus?.zone?.status} — يلزم تحديث خوادم الأسماء لإتمام التفعيل:`}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <div className="text-slate-600 font-medium">خوادم الأسماء النشطة حالياً في DNS العام:</div>
                <div className="font-mono text-slate-800">
                  {publicNs.length ? publicNs.join(" · ") : "جاري الفحص..."}
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-amber-950 font-semibold">خوادم الأسماء المطلوبة للـ Zone الحالي:</div>
                <div className="flex flex-wrap gap-2">
                  {accountNs.map((ns) => (
                    <button
                      key={ns}
                      type="button"
                      onClick={() => copyText(`ns_${ns}`, ns)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-amber-300 bg-white font-mono text-slate-900 hover:bg-amber-100/50 cursor-pointer"
                    >
                      <span>{ns}</span>
                      {copiedKey === `ns_${ns}` ? (
                        <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-500" aria-hidden="true" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {bothOnCloudflareNs && (
              <div className="pt-3 border-t border-amber-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-amber-950">
                    01. رسالة تذكرة دعم Cloudflare Registrar جاهزة (انسخها وأرسلها عبر Support → Registrar):
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyText("registrar_ticket", registrarTicketText)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-amber-300 bg-white text-slate-900 font-semibold hover:bg-amber-100/50 cursor-pointer"
                    >
                      {copiedKey === "registrar_ticket" ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                          <span>تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" aria-hidden="true" />
                          <span>نسخ نص التذكرة</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleActivationCheck}
                      disabled={cfCheckingActivation}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-sky-300 bg-sky-50 text-sky-900 font-semibold hover:bg-sky-100 disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${cfCheckingActivation ? "animate-spin" : ""}`} aria-hidden="true" />
                      <span>{cfCheckingActivation ? "جاري الفحص..." : "فحص التفعيل الفوري"}</span>
                    </button>
                    <a
                      href="https://dash.cloudflare.com/?to=/:account/support"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1 rounded bg-slate-900 text-white font-semibold hover:bg-slate-800"
                    >
                      <span>فتح دعم Cloudflare</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>
                </div>
                <pre
                  dir="ltr"
                  className="p-3 rounded border border-amber-200 bg-white font-mono text-[11px] text-slate-800 whitespace-pre-wrap overflow-x-auto"
                >
                  {registrarTicketText}
                </pre>
                <div className="text-[11px] text-amber-900 space-y-1">
                  <div>
                    <strong>02. صلاحيات الرمز (Token):</strong> أضف صلاحيات <span className="font-mono">Pages:Edit</span> و <span className="font-mono">DNS:Edit</span> و <span className="font-mono">Zone Settings:Edit</span> بدون قيود IP ثم اضغط زر التفعيل أعلاه.
                    {hasPlaceholderAaaa && " (سيتم استبدال سجل AAAA 100:: تلقائياً بسجل CNAME موجّه إلى Cloudflare Pages)."}
                  </div>
                  <div>
                    <strong>03. بريد iCloud+:</strong> حذف الدومين من iCloud+ لا يؤثر على خوادم الأسماء، وسجلات البريد في Cloudflare ما زالت محفوظة ويمكنك إعادة ربط iCloud+ لاحقاً بأمان.
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Explicit DNS A / CNAME Configuration Guide in Cloudflare Dashboard */}
        <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2.5 text-xs">
          <div className="font-semibold text-slate-900">
            دليل ضبط سجلات DNS (A / CNAME) في لوحة Cloudflare Dashboard (DNS → Records):
          </div>
          <p className="text-slate-600 leading-relaxed">
            لربط الموقع بـ Cloudflare Pages بدلاً من السجل الوهمي <span className="font-mono">AAAA 100::</span> دون المساس بسجلات البريد (<span className="font-mono">MX / TXT / DKIM</span>)، تأكد من تطابق السجلات التالية (ملاحظة: خروج النطاق من <span className="font-mono">pending</span> يعتمد أيضاً على مزامنة خوادم الأسماء عبر دعم Registrar):
          </p>
          <div dir="ltr" className="overflow-x-auto bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg">
            <table className="w-full text-left text-[11px] font-mono border-collapse">
              <thead>
                <tr className="border-b-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 bg-slate-200/90 dark:bg-slate-800 font-bold">
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Name</th>
                  <th className="py-2.5 px-3">Target / Content</th>
                  <th className="py-2.5 px-3">Proxy Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80 text-slate-900 dark:text-slate-100">
                <tr>
                  <td className="py-2 px-3 font-sans font-semibold text-red-700">Delete if unused</td>
                  <td className="py-2 px-3">AAAA</td>
                  <td className="py-2 px-3">@ (technolabs.online)</td>
                  <td className="py-2 px-3">100::</td>
                  <td className="py-2 px-3">Remove placeholder</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-semibold text-emerald-700">Add / Keep (Pages)</td>
                  <td className="py-2 px-3 font-semibold">CNAME</td>
                  <td className="py-2 px-3">@ (technolabs.online)</td>
                  <td className="py-2 px-3">technolabs-online.pages.dev</td>
                  <td className="py-2 px-3">Proxied (Orange)</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-semibold text-emerald-700">Update (Pages)</td>
                  <td className="py-2 px-3 font-semibold">CNAME</td>
                  <td className="py-2 px-3">www</td>
                  <td className="py-2 px-3">technolabs-online.pages.dev</td>
                  <td className="py-2 px-3">Proxied (Orange)</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans text-slate-600">Optional (Custom Origin)</td>
                  <td className="py-2 px-3">A</td>
                  <td className="py-2 px-3">@</td>
                  <td className="py-2 px-3">Your origin IPv4 (only if not using Pages CNAME)</td>
                  <td className="py-2 px-3">Proxied (Orange)</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {cfActionResult && (
          <div
            className={`p-4 rounded-lg border text-xs space-y-2 ${
              cfActionResult.ok
                ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                : "bg-red-50 border-red-200 text-red-900"
            }`}
          >
            {cfActionResult.error && <div className="font-semibold">{cfActionResult.error}</div>}
            {cfActionResult.actions.length > 0 && (
              <ul className="space-y-1 font-mono text-[11px]">
                {cfActionResult.actions.map((act) => (
                  <li key={act} className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>{act}</span>
                  </li>
                ))}
              </ul>
            )}
            {cfActionResult.warnings && cfActionResult.warnings.length > 0 && (
              <ul className="space-y-1 text-[11px] text-amber-900 pt-1 border-t border-emerald-200/70">
                {cfActionResult.warnings.map((w) => (
                  <li key={w} className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Domain & SSL Live Verification */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-5 h-5 text-sky-600" aria-hidden="true" />
              <span>Domain &amp; SSL/TLS Verification</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Live authoritative DNS, edge TLS certificate, and Cloudflare reachability probe
              {domainData?.checkedAt ? ` · Last checked ${new Date(domainData.checkedAt).toLocaleTimeString()}` : ""}
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runDomainVerify(domainInput);
            }}
            className="flex items-center gap-2"
          >
            <label htmlFor="domainProbeInput" className="sr-only">
              Domain name
            </label>
            <input
              id="domainProbeInput"
              type="text"
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono text-slate-900 focus:outline-none focus:border-sky-600 w-52"
            />
            <button
              type="submit"
              disabled={domainLoading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${domainLoading ? "animate-spin" : ""}`} aria-hidden="true" />
              <span>{domainLoading ? "Checking..." : "Verify Domain & SSL"}</span>
            </button>
          </form>
        </div>

        {domainError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
            {domainError}
          </div>
        )}

        {domainData && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2 border-t border-slate-200">
              {domainData.checks.map((chk) => (
                <div key={chk.id} className="p-4 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{chk.label}</span>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-mono font-semibold uppercase ${
                        chk.status === "pass"
                          ? "text-emerald-700"
                          : chk.status === "warn"
                          ? "text-amber-700"
                          : "text-red-700"
                      }`}
                    >
                      {chk.status === "pass" ? (
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : chk.status === "warn" ? (
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {chk.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 font-mono break-words">{chk.detail}</p>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-700 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-200/90 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                    <th className="py-2.5 px-3 font-extrabold">Host</th>
                    <th className="py-2.5 px-3 font-extrabold">IPv4 / CNAME</th>
                    <th className="py-2.5 px-3 font-extrabold">Nameservers</th>
                    <th className="py-2.5 px-3 font-extrabold">TLS Certificate</th>
                    <th className="py-2.5 px-3 font-extrabold text-right">HTTP Edge</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80 font-mono tabular-nums">
                  {[domainData.hosts.apex, domainData.hosts.www, domainData.hosts.api].map((h) => (
                    <tr key={h.hostname} className="bg-white dark:bg-slate-900 even:bg-slate-50/90 dark:even:bg-slate-800/45 hover:bg-sky-50/80 dark:hover:bg-sky-950/45 transition-colors">
                      <td className="py-2.5 pr-4 font-semibold text-slate-900">{h.hostname}</td>
                      <td className="py-2.5 pr-4 text-slate-700">
                        {h.cname.length ? `CNAME ${h.cname.join(", ")}` : h.ipv4.length ? h.ipv4.join(", ") : "Unresolved"}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-600">
                        {h.nameservers.length ? h.nameservers.join(", ") : "Inherited from apex"}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-700">
                        {h.tls.valid
                          ? `${h.tls.protocol} · ${h.tls.issuer || "Trusted"} (${h.tls.daysRemaining ?? "?"}d)`
                          : h.tls.error || "None"}
                      </td>
                      <td className="py-2.5 text-right text-slate-700">
                        {h.http.status ? `${h.http.status} (${h.http.server || "edge"})` : h.http.error || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* GitHub OAuth & Auto-Deploy + Cloudflare Free Tier Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-sky-600" aria-hidden="true" />
                <span>GitHub OAuth &amp; Actions Pipeline</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Connect your repository to inspect auto-deploy runs and CNAME sync
              </p>
            </div>
            {githubStatus?.connected ? (
              <button
                type="button"
                onClick={handleLogoutGithub}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Disconnect</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectGithub}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Connect GitHub
              </button>
            )}
          </div>

          {oauthNotice && (
            <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-900">
              {oauthNotice}
            </div>
          )}

          {githubStatus?.connected && githubStatus.user ? (
            <div className="space-y-4 pt-3 border-t border-slate-200">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src={githubStatus.user.avatarUrl}
                    alt={githubStatus.user.login}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full border border-slate-200"
                  />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {githubStatus.user.name || githubStatus.user.login}
                    </div>
                    <div className="text-xs text-slate-500 font-mono">@{githubStatus.user.login}</div>
                  </div>
                </div>
                <a
                  href={githubStatus.user.profileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline"
                >
                  <span>Profile</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="repoSelect" className="block text-xs font-semibold text-slate-700">
                  Target Repository
                </label>
                <select
                  id="repoSelect"
                  value={selectedRepo}
                  onChange={(e) => setSelectedRepo(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono bg-white text-slate-900"
                >
                  {githubStatus.repos.map((r) => (
                    <option key={r.fullName} value={r.fullName}>
                      {r.fullName} ({r.defaultBranch})
                    </option>
                  ))}
                </select>
              </div>

              {repoDetail && (
                <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
                  <div className="flex flex-wrap gap-3 text-slate-600">
                    <span>
                      Workflows:{" "}
                      <strong className="font-mono text-slate-900">
                        {repoDetail.workflows.length ? repoDetail.workflows.join(", ") : "None detected yet"}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      CNAME:{" "}
                      <strong className="font-mono text-slate-900">{repoDetail.cname || "Not committed"}</strong>
                    </span>
                  </div>
                  {repoDetail.runs.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-semibold text-slate-700">Recent Workflow Runs</div>
                      {repoDetail.runs.map((run) => (
                        <div
                          key={run.id}
                          className="flex items-center justify-between py-1.5 border-b border-slate-100 last:border-0"
                        >
                          <a
                            href={run.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-sky-700 hover:underline truncate max-w-xs"
                          >
                            {run.name}
                          </a>
                          <span className="font-mono text-slate-600 uppercase">
                            {run.conclusion || run.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="pt-3 border-t border-slate-200 space-y-2.5 text-xs text-slate-600">
              <p>
                Register your GitHub OAuth App at{" "}
                <a
                  href="https://github.com/settings/developers"
                  target="_blank"
                  rel="noreferrer"
                  className="text-sky-600 font-medium hover:underline"
                >
                  github.com/settings/developers
                </a>{" "}
                with this callback URL:
              </p>
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-800">
                <span className="truncate">{githubStatus?.callbackUrl || browserCallbackUrl}</span>
                <button
                  type="button"
                  onClick={() => copyText("cb", githubStatus?.callbackUrl || browserCallbackUrl)}
                  aria-label="Copy OAuth callback URL"
                  className="p-1 text-slate-500 hover:text-slate-900 shrink-0 cursor-pointer"
                >
                  {copiedKey === "cb" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <p className="text-slate-500">
                Required server secrets: <code className="font-mono text-slate-800">GITHUB_CLIENT_ID</code> and{" "}
                <code className="font-mono text-slate-800">GITHUB_CLIENT_SECRET</code>.
              </p>
            </div>
          )}
        </section>

        {/* Cloudflare Zone, SSL & Free Tier D1 Sync */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-600" aria-hidden="true" />
                <span>Cloudflare Pages, SSL &amp; Free Tier D1</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Free Tier optimized · Pages + Functions + KV + 9-table D1 SQL sync
              </p>
            </div>
            {cfStatus?.configured && (
              <button
                type="button"
                onClick={handleApplyCloudflareSsl}
                disabled={cfConfiguring}
                className="px-3.5 py-2 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {cfConfiguring ? "Applying..." : "Enforce Strict SSL & Bind"}
              </button>
            )}
          </div>

          {cfActionResult && !cfActionResult.ok && cfActionResult.error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
              {cfActionResult.error}
            </div>
          )}

          {cfStatus?.configured && cfStatus.zone ? (
            <div className="pt-3 border-t border-slate-200 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-3 font-mono tabular-nums">
                <div>
                  <div className="text-slate-500 font-sans">Zone Status</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{cfStatus.zone.status}</div>
                </div>
                <div>
                  <div className="text-slate-500 font-sans">SSL/TLS Mode</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{cfStatus.zone.sslMode}</div>
                </div>
                <div>
                  <div className="text-slate-500 font-sans">Always HTTPS</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{cfStatus.zone.alwaysUseHttps}</div>
                </div>
              </div>

              {cfStatus.pagesProject && (
                <div className="pt-3 border-t border-slate-200 space-y-1">
                  <div className="text-slate-500">Pages Project</div>
                  <div className="font-mono text-slate-900">
                    {cfStatus.pagesProject.name} · Domains:{" "}
                    {cfStatus.pagesProject.domains.length
                      ? cfStatus.pagesProject.domains.join(", ")
                      : cfStatus.pagesProject.subdomain}
                  </div>
                  {cfStatus.pagesProject.latestDeploymentUrl && (
                    <div className="font-mono text-[11px] text-emerald-700">
                      Live: {cfStatus.pagesProject.latestDeploymentUrl} ({cfStatus.pagesProject.latestDeploymentStatus || "active"})
                    </div>
                  )}
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 grid grid-cols-2 gap-3 font-mono text-[11px]">
                <div>
                  <div className="text-slate-500 font-sans">D1 Database (technolabs_db)</div>
                  <div className="text-slate-900 mt-0.5 truncate">
                    {cfStatus.d1Database ? cfStatus.d1Database.id : "Not provisioned"}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-sans">KV Namespace (TECHNOLAB_KV)</div>
                  <div className="text-slate-900 mt-0.5 truncate">
                    {cfStatus.kvNamespace ? cfStatus.kvNamespace.id : "Not provisioned"}
                  </div>
                </div>
              </div>

              {cfStatus.dnsRecords && cfStatus.dnsRecords.length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-700 max-h-56 overflow-y-auto">
                  <table className="w-full text-left text-[11px] font-mono border-collapse">
                    <thead>
                      <tr className="bg-slate-200/90 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-b-2 border-slate-300 dark:border-slate-700">
                        <th className="py-2 px-2 font-extrabold">Type</th>
                        <th className="py-2 px-2 font-extrabold">Name</th>
                        <th className="py-2 px-2 font-extrabold">Content</th>
                        <th className="py-2 px-2 font-extrabold">Proxy</th>
                        <th className="py-2 px-2 font-extrabold text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80">
                      {cfStatus.dnsRecords.map((rec) => {
                        const isEmailProtected =
                          rec.type === "MX" ||
                          rec.type === "TXT" ||
                          rec.name.startsWith("rsend.") ||
                          rec.name.startsWith("send.") ||
                          rec.name.includes("._domainkey") ||
                          rec.name.startsWith("_dmarc.");
                        return (
                          <tr key={rec.id}>
                            <td className="py-1.5 pr-2 font-semibold text-slate-800">{rec.type}</td>
                            <td className="py-1.5 pr-2 text-slate-700">{rec.name}</td>
                            <td className="py-1.5 pr-2 text-slate-600 truncate max-w-[140px]">
                              {rec.content}
                            </td>
                            <td className="py-1.5 pr-2 text-slate-700">
                              {rec.proxied ? "Proxied" : "DNS Only"}
                            </td>
                            <td className="py-1.5 text-right">
                              {isEmailProtected ? (
                                <span className="text-emerald-700 font-sans">Email Safe</span>
                              ) : rec.readOnly ? (
                                <span className="text-amber-700 font-sans" title={rec.managedBy || "Read-only"}>
                                  Read-Only
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSingleRecord(rec.id)}
                                  disabled={deletingRecordId === rec.id}
                                  className="px-2 py-0.5 rounded border border-red-200 bg-red-50 text-red-800 hover:bg-red-100 font-sans cursor-pointer disabled:opacity-50"
                                >
                                  {deletingRecordId === rec.id ? "..." : "Delete"}
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="pt-3 border-t border-slate-200 space-y-2 text-xs text-slate-600">
              {cfStatus?.error && (
                <p className="text-red-700 font-medium">{cfStatus.error}</p>
              )}
              <p>
                To inspect and configure Zone DNS/SSL and Pages custom domains directly via Cloudflare API, add these
                environment secrets on the server (and in GitHub Repository Secrets for auto-deploy):
              </p>
              <div className="font-mono text-[11px] bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1 text-slate-800">
                <div>CLOUDFLARE_API_TOKEN (Zone DNS Edit + Zone Settings Edit + Pages Edit)</div>
                <div>CLOUDFLARE_ACCOUNT_ID</div>
                <div>CLOUDFLARE_ZONE_ID (Zone ID for technolabs.online)</div>
              </div>
            </div>
          )}

          {/* Local D1 Relational Sync Mirror Counts */}
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                <span>Synced Relational D1 Mirror</span>
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {tableCounts?.updatedAt ? new Date(tableCounts.updatedAt).toLocaleTimeString() : "Awaiting first sync"}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-xs font-mono tabular-nums">
              {Object.entries(
                tableCounts?.counts || {
                  staff: 0,
                  inventory: 0,
                  devices: 0,
                  lot_verifications: 0,
                  cap_tea_analytes: 0,
                  audit_logs: 0,
                  lab_kpis: 0,
                  capa_logs: 0,
                }
              ).map(([table, count]) => (
                <div key={table} className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500 truncate">{table}</div>
                  <div className="text-sm font-semibold text-slate-900">{count}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* GitHub -> Cloudflare Pages Automatic Deployment Blueprint (technolabs.online) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-sky-600" aria-hidden="true" />
              <span>GitHub → Cloudflare Auto-Deploy Pipeline ({deployBlueprint.domain})</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Push to <code className="font-mono text-slate-700">main</code> to automatically run lint, unit tests, D1 schema migration, Pages Functions deploy, and email-safe DNS/SSL sync.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="githubRepoSlugInput" className="sr-only">
              GitHub Repository (owner/repo)
            </label>
            <input
              id="githubRepoSlugInput"
              type="text"
              dir="ltr"
              value={repoSlugInput}
              onChange={(e) => setRepoSlugInput(e.target.value)}
              placeholder={selectedRepo || "your-org/technolabs-online"}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-sky-600 w-60"
            />
          </div>
        </div>

        {/* Cloudflare Pages Build Command Settings */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
            <div className="text-slate-500">Build Command</div>
            <div className="mt-1 font-mono font-bold text-slate-900">
              {deployBlueprint.pagesBuildSettings.buildCommand}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
            <div className="text-slate-500">Build Output Directory</div>
            <div className="mt-1 font-mono font-bold text-slate-900">
              {deployBlueprint.pagesBuildSettings.buildOutputDirectory}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
            <div className="text-slate-500">Node Version / Branch</div>
            <div className="mt-1 font-mono font-bold text-slate-900">
              Node {deployBlueprint.pagesBuildSettings.nodeVersion} · {deployBlueprint.pagesBuildSettings.productionBranch}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
            <div className="text-slate-500">Functions Scope</div>
            <div className="mt-1 font-mono font-bold text-slate-900">
              /api/* ({deployBlueprint.pagesBuildSettings.functionsDirectory}/)
            </div>
          </div>
        </div>

        {/* Exact technolabs.online -> Cloudflare Pages Domain Mapping Steps */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {deployBlueprint.domainMappingSteps.map((item) => (
            <div
              key={item.step}
              className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5"
            >
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-sky-600 text-white font-mono text-[11px] shrink-0">
                  {item.step}
                </span>
                <span>{item.title}</span>
              </div>
              <p className="text-slate-600 leading-relaxed">{item.detail}</p>
              {item.commandOrValue && (
                <div className="px-2.5 py-1.5 rounded bg-white border border-slate-200 font-mono text-[11px] text-slate-800 overflow-x-auto">
                  {item.commandOrValue}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50/50">
            <div className="flex items-center justify-between px-3.5 py-2 bg-slate-100/80 border-b border-slate-200 text-xs">
              <span className="font-semibold text-slate-800">1. Push Repo to GitHub</span>
              <button
                type="button"
                onClick={() => copyText("bp_git", deployBlueprint.gitCommands)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {copiedKey === "bp_git" ? <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                <span>{copiedKey === "bp_git" ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <pre dir="ltr" className="p-3 text-[11px] font-mono text-slate-800 bg-white overflow-x-auto leading-relaxed">
              {deployBlueprint.gitCommands}
            </pre>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50/50">
            <div className="flex items-center justify-between px-3.5 py-2 bg-slate-100/80 border-b border-slate-200 text-xs">
              <span className="font-semibold text-slate-800">2. Set GitHub Actions Secrets</span>
              <button
                type="button"
                onClick={() => copyText("bp_secrets", deployBlueprint.ghSecretsCommands)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {copiedKey === "bp_secrets" ? <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                <span>{copiedKey === "bp_secrets" ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <pre dir="ltr" className="p-3 text-[11px] font-mono text-slate-800 bg-white overflow-x-auto leading-relaxed">
              {deployBlueprint.ghSecretsCommands}
            </pre>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50/50">
            <div className="flex items-center justify-between px-3.5 py-2 bg-slate-100/80 border-b border-slate-200 text-xs">
              <span className="font-semibold text-slate-800">3. Direct Wrangler Deploy &amp; DNS</span>
              <button
                type="button"
                onClick={() => copyText("bp_local", deployBlueprint.localDeployCommands)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {copiedKey === "bp_local" ? <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                <span>{copiedKey === "bp_local" ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <pre dir="ltr" className="p-3 text-[11px] font-mono text-slate-800 bg-white overflow-x-auto leading-relaxed">
              {deployBlueprint.localDeployCommands}
            </pre>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-800 border-b border-slate-200">
                <th className="py-2 px-3 font-semibold">Secret / Variable</th>
                <th className="py-2 px-3 font-semibold">Where to Set</th>
                <th className="py-2 px-3 font-semibold">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {deployBlueprint.secrets.map((sec) => (
                <tr key={sec.name}>
                  <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {sec.name}
                    {!sec.required && <span className="ml-1.5 font-sans text-[10px] text-slate-500">(optional)</span>}
                  </td>
                  <td className="py-2 px-3 font-medium text-sky-700 whitespace-nowrap">{sec.scope}</td>
                  <td className="py-2 px-3 text-slate-600">{sec.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Preserved Excel Templates + Generated Deployment Configs */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Auto-Deployment Configs &amp; Preserved Package Exports
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Zero-cost local clinical rule engine · Free-tier Gemini fallback · All original TechnoLabs files intact
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/technolabs/Lot_to_Lot_Verification_Template_v2.5.xlsx"
              download
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
              <span>Lot-to-Lot Template (.xlsx)</span>
            </a>
            <a
              href="/technolabs/Hayat_Lab_Quality_KPIs_Dashboard_2026.xlsx"
              download
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
              <span>Quality KPIs Dashboard (.xlsx)</span>
            </a>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {artifacts.map((art) => (
            <button
              key={art.id}
              type="button"
              onClick={() => setActiveArtifactId(art.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeArtifactId === art.id
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {art.label}
            </button>
          ))}
        </div>

        {activeArtifact && (
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs">
              <span className="font-mono font-semibold text-slate-700">{activeArtifact.name}</span>
              <button
                type="button"
                onClick={() => copyText(activeArtifact.id, activeArtifact.content)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 font-medium cursor-pointer"
              >
                {copiedKey === activeArtifact.id ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-slate-800 bg-white overflow-x-auto max-h-80 leading-relaxed">
              {activeArtifact.content}
            </pre>
          </div>
        )}
      </section>
    </main>
  );
};
