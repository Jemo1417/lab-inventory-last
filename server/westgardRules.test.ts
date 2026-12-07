import test from "node:test";
import assert from "node:assert/strict";
import { evaluateWestgardSeries } from "./westgardRules";

test("evaluateWestgardSeries accepts readings within ±2SD", () => {
  const res = evaluateWestgardSeries(98, 96, 2, [95, 97]);
  assert.equal(res.status, "ACCEPT");
  assert.equal(res.zScore, 1);
  assert.equal(res.violatedRules.length, 0);
});

test("evaluateWestgardSeries warns on single 1_2s excursion (>2SD and <=3SD)", () => {
  const res = evaluateWestgardSeries(101, 96, 2, [96, 95]);
  assert.equal(res.status, "WARNING");
  assert.deepEqual(res.warningRules, ["1_2s"]);
  assert.equal(res.violatedRules.length, 0);
});

test("evaluateWestgardSeries rejects on 1_3s (>3SD), 2_2s, R_4s, 4_1s, and 10_x", () => {
  const r13s = evaluateWestgardSeries(103, 96, 2, [96]); // +3.5SD
  assert.equal(r13s.status, "REJECT");
  assert.ok(r13s.violatedRules.includes("1_3s"));

  const r22s = evaluateWestgardSeries(101, 96, 2, [100.5]); // +2.5SD, +2.25SD
  assert.equal(r22s.status, "REJECT");
  assert.ok(r22s.violatedRules.includes("2_2s"));

  const rR4s = evaluateWestgardSeries(100.5, 96, 2, [91.5]); // +2.25SD and -2.25SD -> diff 4.5SD
  assert.equal(rR4s.status, "REJECT");
  assert.ok(rR4s.violatedRules.includes("R_4s"));

  const r41s = evaluateWestgardSeries(98.5, 96, 2, [98.4, 98.3, 98.2]); // 4 consecutive > +1SD
  assert.equal(r41s.status, "REJECT");
  assert.ok(r41s.violatedRules.includes("4_1s"));

  const r10x = evaluateWestgardSeries(97, 96, 2, [97, 97, 97, 97, 97, 97, 97, 97, 97]);
  assert.equal(r10x.status, "REJECT");
  assert.ok(r10x.violatedRules.includes("10_x"));
});
