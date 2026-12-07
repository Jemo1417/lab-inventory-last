import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildWaMeUrl,
  getWhatsAppGatewayStatus,
  getWhatsAppLogs,
  normalizeWhatsAppPhone,
  retryWhatsAppNotification,
  sendWhatsAppNotification,
  truncateForCallMeBot,
} from "./whatsappNotifier";

test("normalizeWhatsAppPhone converts local Saudi formats, 96605 typos, and Arabic digits", () => {
  assert.equal(normalizeWhatsAppPhone("0505610803"), "966505610803");
  assert.equal(normalizeWhatsAppPhone("+966 50 561 0803"), "966505610803");
  assert.equal(normalizeWhatsAppPhone("+966 050 561 0803"), "966505610803");
  assert.equal(normalizeWhatsAppPhone("00966505610803"), "966505610803");
  assert.equal(normalizeWhatsAppPhone("٠٥٠٥٦١٠٨٠٣"), "966505610803");
});

test("truncateForCallMeBot caps oversized messages cleanly for GET requests", () => {
  const longText = "A".repeat(1500);
  const truncated = truncateForCallMeBot(longText, 950);
  assert.ok(truncated.length <= 950);
  assert.ok(truncated.includes("تم الاختصار"));
});

test("getWhatsAppGatewayStatus accurately identifies unconfigured vs CallMeBot vs Meta Cloud", () => {
  const unconfigured = getWhatsAppGatewayStatus({});
  assert.equal(unconfigured.configured, false);
  assert.equal(unconfigured.provider, "direct_wa_link");

  const callmebot = getWhatsAppGatewayStatus({ CALLMEBOT_APIKEY: "abc123" }, "0505610803");
  assert.equal(callmebot.configured, true);
  assert.equal(callmebot.provider, "callmebot");
  assert.equal(callmebot.targetPhone, "966505610803");

  const meta = getWhatsAppGatewayStatus({
    WHATSAPP_PHONE_NUMBER_ID: "123456789",
    WHATSAPP_API_TOKEN: "EAAG...",
  });
  assert.equal(meta.configured, true);
  assert.equal(meta.provider, "meta_cloud");
});

test("sendWhatsAppNotification records SIMULATED with valid waMeUrl when unconfigured", async () => {
  const tmpFile = path.join(os.tmpdir(), `wa_test_${Date.now()}_1.json`);
  try {
    const entry = await sendWhatsAppNotification(
      "QC",
      "Test Alert",
      "Control Glucose OK",
      "0505610803",
      { env: {}, logFile: tmpFile }
    );
    assert.ok(entry);
    assert.equal(entry.status, "SIMULATED");
    assert.equal(entry.deliveryMode, "DIRECT_LINK_READY");
    assert.equal(entry.recipientPhone, "966505610803");
    assert.ok(entry.waMeUrl?.startsWith("https://wa.me/966505610803?text="));
    const logs = getWhatsAppLogs(tmpFile);
    assert.equal(logs.length, 1);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

test("sendWhatsAppNotification detects CallMeBot HTTP 200 invalid apikey errors and handles retry", async () => {
  const tmpFile = path.join(os.tmpdir(), `wa_test_${Date.now()}_2.json`);
  try {
    let calls = 0;
    const mockFetch: typeof fetch = (async () => {
      calls++;
      if (calls === 1) {
        return new Response("<b>APIKey is invalid</b>", { status: 200 });
      }
      return new Response("Message queued OK", { status: 200 });
    }) as typeof fetch;

    const failedEntry = await sendWhatsAppNotification(
      "COLD_CHAIN",
      "Fridge Alert",
      "Temp 11C",
      "0505610803",
      { env: { CALLMEBOT_APIKEY: "bad_key" }, fetchFn: mockFetch, logFile: tmpFile }
    );
    assert.ok(failedEntry);
    assert.equal(failedEntry.status, "FAILED");
    assert.equal(failedEntry.deliveryMode, "GATEWAY_ERROR");

    const retried = await retryWhatsAppNotification(failedEntry.id, {
      env: { CALLMEBOT_APIKEY: "test_key" },
      fetchFn: mockFetch,
      logFile: tmpFile,
    });
    assert.ok(retried);
    assert.equal(retried.status, "SENT");
    assert.equal(retried.deliveryMode, "AUTO_GATEWAY");
    assert.ok(buildWaMeUrl("966505610803", "hi").includes("wa.me/966505610803"));
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});
