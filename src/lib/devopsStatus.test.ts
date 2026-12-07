import test from "node:test";
import assert from "node:assert/strict";
import {
  deriveDnsPropagationState,
  deriveSslIndicatorState,
  type DomainVerifyInput,
  type SslDiagnosticInput,
} from "./devopsStatus";

const healthySsl: SslDiagnosticInput = {
  configured: true,
  domain: "technolabs.online",
  zoneStatus: "active",
  sslMode: "strict",
  alwaysUseHttps: "on",
  minTlsVersion: "1.2",
  isFullStrict: true,
  isAlwaysUseHttps: true,
  isSecure: true,
  status: "secure",
};

const healthyDns: DomainVerifyInput = {
  domain: "technolabs.online",
  checks: [
    { id: "cloudflare_ns", label: "NS", status: "pass", detail: "Delegated to ns.cloudflare.com" },
    { id: "apex_dns", label: "Apex", status: "pass", detail: "Resolving via 104.21.1.1" },
    { id: "www_dns", label: "WWW", status: "pass", detail: "Resolving (technolabs-online.pages.dev)" },
    { id: "edge_http", label: "HTTP", status: "pass", detail: "HTTP 200 (cloudflare)" },
  ],
};

test("deriveSslIndicatorState returns secure when strict + alwaysUseHttps enabled", () => {
  const state = deriveSslIndicatorState(healthySsl, false);
  assert.equal(state.tone, "secure");
  assert.equal(state.label, "SSL: Full (Strict)");
  assert.ok(state.tooltipDetails.some((line) => line.includes("strict")));
  assert.ok(state.tooltipDetails.some((line) => line.includes("TLS 1.2")));
});

test("deriveSslIndicatorState returns warn when strict but Always Use HTTPS is off", () => {
  const state = deriveSslIndicatorState(
    { ...healthySsl, alwaysUseHttps: "off", isAlwaysUseHttps: false, isSecure: false, status: "insecure" },
    false
  );
  assert.equal(state.tone, "warn");
  assert.equal(state.label, "SSL: Strict (HTTPS Redirect Off)");
});

test("deriveSslIndicatorState returns error when SSL mode is flexible or full non-strict", () => {
  const state = deriveSslIndicatorState(
    { ...healthySsl, sslMode: "flexible", isFullStrict: false, isSecure: false, status: "insecure" },
    false
  );
  assert.equal(state.tone, "error");
  assert.equal(state.label, "SSL: flexible (Weak)");
});

test("deriveSslIndicatorState returns warn when Cloudflare credentials are missing", () => {
  const state = deriveSslIndicatorState(
    { ...healthySsl, configured: false, status: "unconfigured", error: "Token missing" },
    false
  );
  assert.equal(state.tone, "warn");
  assert.equal(state.label, "SSL: Unconfigured");
});

test("deriveDnsPropagationState returns secure when live DNS checks pass and zone is active", () => {
  const state = deriveDnsPropagationState(healthyDns, healthySsl, false);
  assert.equal(state.tone, "secure");
  assert.equal(state.label, "DNS: Propagated");
  assert.ok(state.tooltipDetails.some((line) => line.includes("Cloudflare Zone: active")));
});

test("deriveDnsPropagationState returns warn (Propagating) when www subdomain or zone status is pending", () => {
  const partialDns: DomainVerifyInput = {
    domain: "technolabs.online",
    checks: [
      { id: "cloudflare_ns", label: "NS", status: "pass", detail: "Delegated" },
      { id: "apex_dns", label: "Apex", status: "pass", detail: "Resolving" },
      { id: "www_dns", label: "WWW", status: "warn", detail: "No CNAME resolved yet" },
    ],
  };
  const state = deriveDnsPropagationState(partialDns, healthySsl, false);
  assert.equal(state.tone, "warn");
  assert.equal(state.label, "DNS: Propagating");

  const pendingZoneState = deriveDnsPropagationState(
    healthyDns,
    { ...healthySsl, zoneStatus: "pending" },
    false
  );
  assert.equal(pendingZoneState.tone, "warn");
  assert.equal(pendingZoneState.label, "DNS: Propagating");
});

test("deriveDnsPropagationState returns error when apex resolution or authoritative NS fails", () => {
  const failedApex: DomainVerifyInput = {
    domain: "technolabs.online",
    checks: [
      { id: "cloudflare_ns", label: "NS", status: "pass", detail: "Delegated" },
      { id: "apex_dns", label: "Apex", status: "fail", detail: "No A or AAAA records" },
    ],
  };
  assert.equal(deriveDnsPropagationState(failedApex, healthySsl, false).tone, "error");
  assert.equal(deriveDnsPropagationState(failedApex, healthySsl, false).label, "DNS: Unresolved");

  const failedNs: DomainVerifyInput = {
    domain: "technolabs.online",
    checks: [
      { id: "cloudflare_ns", label: "NS", status: "fail", detail: "Not Cloudflare NS" },
      { id: "apex_dns", label: "Apex", status: "pass", detail: "Resolving" },
    ],
  };
  assert.equal(deriveDnsPropagationState(failedNs, healthySsl, false).tone, "error");
  assert.equal(deriveDnsPropagationState(failedNs, healthySsl, false).label, "DNS: NS Mismatch");
});

test("deriveDnsPropagationState returns loading while initial probes run", () => {
  const state = deriveDnsPropagationState(null, null, true);
  assert.equal(state.tone, "loading");
  assert.equal(state.label, "DNS: Probing...");
});
