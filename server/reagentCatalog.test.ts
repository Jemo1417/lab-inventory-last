import test from "node:test";
import assert from "node:assert/strict";
import {
  BUILTIN_REAGENT_CATALOG,
  lookupBuiltInReagentCatalog,
  searchReagentCatalog,
} from "./reagentCatalog";

test("BUILTIN_REAGENT_CATALOG includes Abbott Diagnostics reagents and excludes Roche and Sysmex", () => {
  const companies = new Set(BUILTIN_REAGENT_CATALOG.map((r) => r.company));
  assert.ok(companies.has("Abbott Diagnostics"));
  assert.equal(companies.has("Roche Diagnostics"), false);
  assert.equal(companies.has("Sysmex"), false);
});

test("lookupBuiltInReagentCatalog matches Abbott 14-digit GTIN variants cleanly", () => {
  const gtMatch = lookupBuiltInReagentCatalog("00884999038110");
  assert.equal(gtMatch?.code, "ABBOTT-CTNI");
  assert.equal(gtMatch?.lotTestId, "CTNI");
});

test("searchReagentCatalog filters by company and Abbott reagent aliases", () => {
  const abbottList = searchReagentCatalog("troponin", "Abbott");
  assert.equal(abbottList.length, 1);
  assert.equal(abbottList[0].code, "ABBOTT-CTNI");
  assert.equal(abbottList[0].category, "الهرمونات");
});
