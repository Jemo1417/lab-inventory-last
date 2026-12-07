import test from "node:test";
import assert from "node:assert/strict";
import {
  ACCREDITATION_CATALOG,
  COMPREHENSIVE_LAB_POLICIES,
  countPoliciesByAccreditation,
  filterAndSortPolicies,
  groupPoliciesByAccreditation,
  mergeComprehensivePolicies,
  normalizePolicyAccreditation,
} from "./policyRules";

test("comprehensive lab policies cover all 6 accreditation frameworks", () => {
  const counts = countPoliciesByAccreditation(COMPREHENSIVE_LAB_POLICIES);
  assert.equal(counts.ALL, COMPREHENSIVE_LAB_POLICIES.length);
  for (const meta of ACCREDITATION_CATALOG) {
    assert.ok(counts[meta.key] >= 2, `Expected at least 2 policies for ${meta.key}`);
  }
});

test("filterAndSortPolicies isolates each accreditation separately", () => {
  for (const meta of ACCREDITATION_CATALOG) {
    const isolated = filterAndSortPolicies(COMPREHENSIVE_LAB_POLICIES, {
      accreditation: meta.key,
    });
    assert.ok(isolated.length > 0);
    assert.ok(isolated.every((p) => p.accreditation === meta.key));
  }
});

test("filterAndSortPolicies filters by Arabic or English search text", () => {
  const bloodBankResults = filterAndSortPolicies(COMPREHENSIVE_LAB_POLICIES, {
    accreditation: "AABB",
    search: "التوافق",
  });
  assert.equal(bloodBankResults.length, 1);
  assert.equal(bloodBankResults[0].code, "AABB-BB.1");
});

test("groupPoliciesByAccreditation separates policies into dedicated accreditation groups", () => {
  const groups = groupPoliciesByAccreditation(COMPREHENSIVE_LAB_POLICIES);
  assert.equal(groups.length, ACCREDITATION_CATALOG.length);
  for (const g of groups) {
    assert.ok(g.items.every((item) => item.accreditation === g.meta.key));
  }
});

test("mergeComprehensivePolicies enriches legacy policies and preserves custom or archived exclusions", () => {
  const legacyOnly = [
    { id: 1, code: "CBAHI-LB.1", title: "سياسة قديمة", standard: "CBAHI / CAP", owner: "Jamal" },
    { id: 999, code: "CAP-CUSTOM.1", title: "سياسة مخصصة", standard: "CAP", owner: "Faisal" },
  ];
  const merged = mergeComprehensivePolicies(legacyOnly, ["AABB-BB.9"]);
  assert.ok(merged.some((p) => p.code === "CAP-CUSTOM.1"));
  assert.ok(merged.some((p) => p.code === "CBAHI-LB.12"));
  assert.ok(!merged.some((p) => p.code === "AABB-BB.9"));
  const enrichedLegacy = merged.find((p) => p.code === "CBAHI-LB.1");
  assert.ok(enrichedLegacy && enrichedLegacy.steps.length > 0);
});

test("normalizePolicyAccreditation infers accreditation from legacy code or standard", () => {
  assert.equal(normalizePolicyAccreditation({ code: "AABB-BB.4", standard: "AABB / CBAHI" }), "AABB");
  assert.equal(normalizePolicyAccreditation({ code: "SFDA-MD.1", standard: "SFDA" }), "SFDA");
  assert.equal(normalizePolicyAccreditation({ code: "CAP-COM.50000", standard: "CAP" }), "CAP");
  assert.equal(normalizePolicyAccreditation({ code: "ISO-15189-7.3", standard: "ISO" }), "ISO 15189");
  assert.equal(normalizePolicyAccreditation({ code: "CLIA-TEA.88", standard: "CLIA" }), "CLIA / OSHA");
});
