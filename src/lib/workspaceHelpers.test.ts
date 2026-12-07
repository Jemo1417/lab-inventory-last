import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCalendarEventPayload,
  extractGoogleResourceId,
  formatRouteDistance,
  formatRouteDuration,
  formatWorkspaceApiError,
  GOOGLE_CHAT_CONSOLE_URL,
  isMapsQuotaExceededError,
  resolveGooglePickerOrigin,
} from "./workspaceHelpers";

test("extractGoogleResourceId parses full Google URLs and raw IDs safely", () => {
  assert.equal(
    extractGoogleResourceId(
      "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0",
      "sheets"
    ),
    "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms"
  );
  assert.equal(
    extractGoogleResourceId("https://docs.google.com/document/d/AbCdEf1234567890/edit", "docs"),
    "AbCdEf1234567890"
  );
  assert.equal(
    extractGoogleResourceId("https://docs.google.com/presentation/d/SlIdEs_9876543210/edit", "slides"),
    "SlIdEs_9876543210"
  );
  assert.equal(
    extractGoogleResourceId("https://docs.google.com/forms/d/FoRmId_1234567890/edit", "forms"),
    "FoRmId_1234567890"
  );
  assert.equal(extractGoogleResourceId("raw_valid_id_12345", "sheets"), "raw_valid_id_12345");
  assert.equal(extractGoogleResourceId("bad id / ../", "sheets"), null);
});

test("buildCalendarEventPayload validates required summary and chronological timestamps", () => {
  const ok = buildCalendarEventPayload({
    summary: "معايرة جهاز Cobas c311",
    startLocal: "2026-11-21T08:00",
    endLocal: "2026-11-21T09:30",
    location: "قسم الكيمياء الحيوية",
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.payload?.summary, "معايرة جهاز Cobas c311");

  const reversed = buildCalendarEventPayload({
    summary: "اجتماع الجودة",
    startLocal: "2026-11-21T10:00",
    endLocal: "2026-11-21T09:00",
  });
  assert.equal(reversed.ok, false);
});

test("route formatting and Maps quota detector avoid false positives", () => {
  assert.equal(formatRouteDistance(850), "850 م");
  assert.equal(formatRouteDistance(12_450), "12.4 كم");
  assert.equal(formatRouteDuration(45 * 60_000), "45 دقيقة");
  assert.equal(formatRouteDuration(95 * 60_000), "1 س 35 د");

  assert.equal(isMapsQuotaExceededError({ status: "RESOURCE_EXHAUSTED" }), true);
  assert.equal(isMapsQuotaExceededError(new Error("OVER_QUERY_LIMIT")), true);
  assert.equal(isMapsQuotaExceededError({ status: 429 }), true);
  assert.equal(isMapsQuotaExceededError(new Error("ZERO_RESULTS")), false);
  assert.equal(isMapsQuotaExceededError(new Error("Network offline")), false);
});

test("Google Picker origin and Chat 404 Console URL formatting", () => {
  assert.equal(
    resolveGooglePickerOrigin({
      origin: "https://child.example.com",
      ancestorOrigins: ["https://mid.example.com", "https://top.example.com"],
    }),
    "https://top.example.com"
  );
  assert.equal(resolveGooglePickerOrigin({ origin: "https://app.example.com" }), "https://app.example.com");

  const chatErr = formatWorkspaceApiError(
    "Google Chat",
    404,
    "Google Chat app not found. To create a Chat app, you must turn on the Chat API..."
  );
  assert.equal(chatErr.chatConsoleUrl, GOOGLE_CHAT_CONSOLE_URL);
});
