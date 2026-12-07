/**
 * Pure helper utilities for Google Workspace APIs and Google Maps Platform.
 */

export const GOOGLE_CHAT_CONSOLE_URL =
  "https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=test-38250";

export type GoogleFileKind = "sheets" | "docs" | "slides" | "forms";

/**
 * Extracts a clean Google file ID from either a raw ID or a full Google Docs/Sheets/Slides/Forms URL.
 */
export function extractGoogleResourceId(rawInput: string, kind: GoogleFileKind): string | null {
  const trimmed = String(rawInput ?? "").trim();
  if (!trimmed) return null;

  const urlPatterns: Record<GoogleFileKind, RegExp> = {
    sheets: /\/spreadsheets\/d\/([a-zA-Z0-9_\-]+)/,
    docs: /\/document\/d\/([a-zA-Z0-9_\-]+)/,
    slides: /\/presentation\/d\/([a-zA-Z0-9_\-]+)/,
    forms: /\/forms\/d\/(?:e\/)?([a-zA-Z0-9_\-]+)/,
  };

  const match = trimmed.match(urlPatterns[kind]);
  if (match && match[1]) {
    return match[1];
  }

  // Raw file ID check (no spaces, slashes, or query characters)
  if (/^[a-zA-Z0-9_\-]{10,160}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export interface CalendarEventDraft {
  summary: string;
  startLocal: string;
  endLocal: string;
  location?: string;
  description?: string;
}

export function buildCalendarEventPayload(draft: CalendarEventDraft): {
  ok: boolean;
  error?: string;
  payload?: {
    summary: string;
    location?: string;
    description?: string;
    start: { dateTime: string };
    end: { dateTime: string };
  };
} {
  const summary = String(draft.summary ?? "").trim();
  if (!summary) {
    return { ok: false, error: "عنوان الحدث في التقويم مطلوب." };
  }

  const startDate = new Date(draft.startLocal);
  const endDate = new Date(draft.endLocal);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return { ok: false, error: "يرجى إدخال تاريخ ووقت بداية ونهاية صالحين." };
  }
  if (endDate.getTime() <= startDate.getTime()) {
    return { ok: false, error: "وقت النهاية يجب أن يكون بعد وقت البداية." };
  }

  return {
    ok: true,
    payload: {
      summary,
      location: draft.location?.trim() || undefined,
      description: draft.description?.trim() || undefined,
      start: { dateTime: startDate.toISOString() },
      end: { dateTime: endDate.toISOString() },
    },
  };
}

/**
 * Formats Google Maps Routes API distanceMeters into clean Arabic metric copy.
 */
export function formatRouteDistance(distanceMeters: number | null | undefined): string {
  const meters = Number(distanceMeters ?? 0);
  if (!Number.isFinite(meters) || meters <= 0) return "0 م";
  if (meters < 1000) return `${Math.round(meters)} م`;
  return `${(meters / 1000).toFixed(1)} كم`;
}

/**
 * Formats Google Maps Routes API durationMillis into clean Arabic duration copy.
 */
export function formatRouteDuration(durationMillis: number | null | undefined): string {
  const ms = Number(durationMillis ?? 0);
  if (!Number.isFinite(ms) || ms <= 0) return "أقل من دقيقة";
  const totalMinutes = Math.max(1, Math.round(ms / 60_000));
  if (totalMinutes < 60) return `${totalMinutes} دقيقة`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours} س ${mins} د` : `${hours} ساعة`;
}

/**
 * Tier 2 Google Maps Platform quota error detector.
 * Strictly avoids false positives on 0-result queries or generic offline errors.
 */
export function isMapsQuotaExceededError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === "object" && err !== null) {
    const rec = err as Record<string, unknown>;
    if (rec.status === 429 || rec.code === 429) return true;
    if (rec.status === "RESOURCE_EXHAUSTED" || rec.status === "OVER_QUERY_LIMIT") return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("OVER_QUERY_LIMIT") ||
    msg.includes("OverQuotaMapError") ||
    msg.includes("QuotaExceededError") ||
    /\b429\b/.test(msg)
  );
}

/**
 * Resolves the exact parent origin required by Google Picker in embedded iframes.
 */
export function resolveGooglePickerOrigin(loc: {
  origin: string;
  ancestorOrigins?: ArrayLike<string>;
}): string {
  if (loc.ancestorOrigins && loc.ancestorOrigins.length > 0) {
    return loc.ancestorOrigins[loc.ancestorOrigins.length - 1];
  }
  return loc.origin;
}

/**
 * Formats Google Workspace REST errors with actionable guidance,
 * specifically surfacing Google Chat's Workspace account & Cloud Console setup requirements.
 */
export function formatWorkspaceApiError(
  serviceName: string,
  status: number,
  rawBody: string
): { message: string; chatConsoleUrl?: string } {
  const lower = rawBody.toLowerCase();
  if (status === 401) {
    return {
      message: `انتهت جلسة Google أو لم يتم منح الصلاحية المطلوبة لـ ${serviceName}. يرجى إعادة تسجيل الدخول بحساب Google.`,
    };
  }
  if (serviceName === "Google Chat") {
    if (
      status === 404 ||
      lower.includes("chat app not found") ||
      lower.includes("not found")
    ) {
      return {
        message:
          "لم يتم العثور على تطبيق Google Chat في مشروع Google Cloud. يلزم حساب Google Workspace (أعمال/مؤسسات) وإكمال إعداد التطبيق في Google Cloud Console.",
        chatConsoleUrl: GOOGLE_CHAT_CONSOLE_URL,
      };
    }
    if (status === 403) {
      return {
        message:
          "خدمة Google Chat API تتطلب حساب Google Workspace (أعمال أو مؤسسات) مفعّل به Chat وتهيئة تطبيق Chat في Google Cloud Console (حسابات @gmail.com الشخصية غير مدعومة).",
        chatConsoleUrl: GOOGLE_CHAT_CONSOLE_URL,
      };
    }
  }
  if (status === 403) {
    return {
      message: `تم رفض الوصول إلى ${serviceName} (403). تأكد من الموافقة على الصلاحيات عند تسجيل الدخول بحساب Google.`,
    };
  }
  return {
    message: `تعذر إتمام الطلب عبر ${serviceName} (رمز ${status}).`,
  };
}
