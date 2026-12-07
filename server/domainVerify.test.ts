import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateDomainReadiness,
  InvalidDomainError,
  isPrivateOrReservedIp,
  validatePublicDomain,
  verifyTechnolabsDomain,
  type HostProbeResult,
} from "./domainVerify";

function makeHost(overrides: Partial<HostProbeResult>): HostProbeResult {
  return {
    hostname: "technolabs.online",
    ipv4: ["188.114.97.3"],
    ipv6: [],
    nameservers: ["danica.ns.cloudflare.com", "quincy.ns.cloudflare.com"],
    cname: [],
    txt: [],
    isCloudflareNs: true,
    tls: {
      valid: true,
      protocol: "TLSv1.3",
      issuer: "Google Trust Services",
      subject: "technolabs.online",
      validFrom: "2026-10-01",
      validTo: "2027-01-01",
      daysRemaining: 45,
      error: null,
    },
    http: {
      status: 200,
      server: "cloudflare",
      cfRay: "abc-FRA",
      cfMitigated: null,
      error: null,
    },
    ...overrides,
  };
}

test("evaluateDomainReadiness passes when Cloudflare NS, apex IP, valid TLS, and HTTP 200 are present", () => {
  const apex = makeHost({});
  const wwwHost = makeHost({ hostname: "www.technolabs.online", cname: ["technolabs-online.pages.dev"] });
  const apiHost = makeHost({ hostname: "api.technolabs.online", ipv4: ["104.21.1.1"] });

  const checks = evaluateDomainReadiness(apex, wwwHost, apiHost);
  assert.equal(checks.find((c) => c.id === "cloudflare_ns")?.status, "pass");
  assert.equal(checks.find((c) => c.id === "apex_dns")?.status, "pass");
  assert.equal(checks.find((c) => c.id === "apex_tls")?.status, "pass");
  assert.equal(checks.find((c) => c.id === "edge_http")?.status, "pass");
});

test("evaluateDomainReadiness flags Cloudflare challenge and missing www CNAME as warnings", () => {
  const apex = makeHost({
    http: { status: 403, server: "cloudflare", cfRay: "xyz", cfMitigated: "challenge", error: null },
  });
  const wwwHost = makeHost({ hostname: "www.technolabs.online", ipv4: [], cname: [] });
  const apiHost = makeHost({ hostname: "api.technolabs.online", ipv4: [], cname: [] });

  const checks = evaluateDomainReadiness(apex, wwwHost, apiHost);
  assert.equal(checks.find((c) => c.id === "edge_http")?.status, "warn");
  assert.equal(checks.find((c) => c.id === "www_dns")?.status, "warn");
});

test("isPrivateOrReservedIp blocks loopback, RFC1918, metadata, and IPv6 local addresses while allowing public IPs", () => {
  assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
  assert.equal(isPrivateOrReservedIp("10.0.0.5"), true);
  assert.equal(isPrivateOrReservedIp("172.16.10.1"), true);
  assert.equal(isPrivateOrReservedIp("192.168.1.10"), true);
  assert.equal(isPrivateOrReservedIp("::1"), true);
  assert.equal(isPrivateOrReservedIp("::ffff:127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("fe80::1"), true);
  assert.equal(isPrivateOrReservedIp("fc00::1"), true);
  assert.equal(isPrivateOrReservedIp("188.114.97.3"), false);
  assert.equal(isPrivateOrReservedIp("1.1.1.1"), false);
});

test("validatePublicDomain accepts public domains and rejects internal/IP/metadata targets", async () => {
  assert.equal(validatePublicDomain("https://technolabs.online/path"), "technolabs.online");
  assert.equal(validatePublicDomain(""), "technolabs.online");

  for (const blocked of [
    "169.254.169.254",
    "127.0.0.1",
    "localhost",
    "metadata.google.internal",
    "service.local",
    "http://10.0.0.1:8080/admin",
    "invalid host name",
  ]) {
    assert.throws(() => validatePublicDomain(blocked), InvalidDomainError);
    await assert.rejects(() => verifyTechnolabsDomain(blocked), InvalidDomainError);
  }
});
