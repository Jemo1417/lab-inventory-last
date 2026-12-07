import test from "node:test";
import assert from "node:assert/strict";
import { evaluateLocalClinicalRule } from "./clinicalRules";

test("autopilot navigation command resolves locally without API calls", () => {
  const res = evaluateLocalClinicalRule({
    mode: "ai_autopilot",
    promptText: "افتح شاشة التحقق من التشغيلات Lot-to-Lot",
  });
  assert.equal(res.matched, true);
  assert.equal(res.source, "local_rule_engine");
  assert.deepEqual(res.data, { command: { type: "SWITCH_TAB", tab: "lotVerification" } });
});

test("KPI CAPA rule evaluates numeric actual vs target locally", () => {
  const res = evaluateLocalClinicalRule({
    mode: "chat",
    promptText: "حلل مؤشر الأداء: (Sample Rejection Rate)، المستهدف: 2، القراءة الحالية: 4.5",
  });
  assert.equal(res.matched, true);
  assert.match(res.reply, /CAPA/);
  assert.match(res.reply, /4\.5/);
});

test("multimodal image requests bypass local rules so Gemini can inspect image", () => {
  const res = evaluateLocalClinicalRule({
    mode: "reagent_box",
    imageBase64: "data:image/jpeg;base64,AAAA",
  });
  assert.equal(res.matched, false);
});
