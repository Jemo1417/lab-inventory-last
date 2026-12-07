import test from "node:test";
import assert from "node:assert/strict";
import { formatLabEmailHtml, dispatchLabEmailNotification, getEmailDispatchLogs } from "./emailDispatcher.ts";

test("formatLabEmailHtml formats critical result email correctly", () => {
  const res = formatLabEmailHtml({
    type: "CRITICAL_RESULT",
    recipientEmail: "amr@technolabs.online",
    patientName: "محمد القحطاني",
    testName: "Troponin-I",
    resultValue: "5.4 ng/mL",
    department: "الطوارئ",
  });
  assert.ok(res.subject.includes("Troponin-I"));
  assert.ok(res.html.includes("محمد القحطاني"));
  assert.ok(res.html.includes("5.4 ng/mL"));
});

test("formatLabEmailHtml formats monthly quality report email correctly", () => {
  const res = formatLabEmailHtml({
    type: "MONTHLY_QUALITY_REPORT",
    recipientEmail: "quality@technolabs.online",
    reportMonth: "نوفمبر 2026",
    complianceRate: 99.2,
  });
  assert.ok(res.subject.includes("نوفمبر 2026"));
  assert.ok(res.html.includes("99.2%"));
});

test("dispatchLabEmailNotification successfully logs email and returns result", () => {
  const result = dispatchLabEmailNotification({
    type: "CUSTOM",
    recipientEmail: "test@technolabs.online",
    subject: "اختبار البريد",
    customMessage: "رسالة اختبار",
  });
  assert.equal(result.success, true);
  assert.equal(result.recipient, "test@technolabs.online");
  const logs = getEmailDispatchLogs();
  assert.ok(logs.length > 0);
});
