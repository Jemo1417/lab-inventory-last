/**
 * Validation constraints synchronized verbatim with firebase-blueprint.json
 * and firestore.rules so outgoing client writes always obey schema bounds.
 */

export const BLUEPRINT_LIMITS = {
  ID_MAX: 128,
  DISPLAY_NAME_MAX: 100,
  DEPARTMENT_MAX: 80,
  NOTE_TITLE_MAX: 120,
  NOTE_CONTENT_MAX: 2000,
  SITE_LABEL_MAX: 120,
  PLACE_ID_MIN: 5,
  PLACE_ID_MAX: 256,
  SITE_NOTES_MAX: 500,
  RESOURCE_ID_MAX: 256,
  LINK_TITLE_MAX: 140,
  LINK_URL_MIN: 8,
  LINK_URL_MAX: 512,
  LINK_NOTES_MAX: 300,
} as const;

export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const PLACE_ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const RESOURCE_ID_PATTERN = /^[a-zA-Z0-9_\-\.]+$/;
export const GOOGLE_URL_PATTERN = /^https:\/\/[a-zA-Z0-9\-\.]+\.google\.com\/.*$/;

export const VALID_NOTE_CATEGORIES = ["shift", "qc", "inventory", "capa"] as const;
export type LabNoteCategory = (typeof VALID_NOTE_CATEGORIES)[number];

export const VALID_NOTE_STATUSES = ["open", "archived"] as const;
export type LabNoteStatus = (typeof VALID_NOTE_STATUSES)[number];

export const VALID_SITE_TYPES = [
  "collection_hub",
  "referral_lab",
  "hospital",
  "courier_depot",
] as const;
export type LabSiteType = (typeof VALID_SITE_TYPES)[number];

export const VALID_COURIER_PRIORITIES = ["routine", "stat"] as const;
export type CourierPriority = (typeof VALID_COURIER_PRIORITIES)[number];

export const VALID_SITE_STATUSES = ["active", "inactive"] as const;
export type LabSiteStatus = (typeof VALID_SITE_STATUSES)[number];

export const VALID_WORKSPACE_APPS = [
  "sheets",
  "docs",
  "slides",
  "forms",
  "drive",
  "calendar",
  "tasks",
] as const;
export type WorkspaceAppKey = (typeof VALID_WORKSPACE_APPS)[number];

export interface ValidationResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

export function isValidFirestoreId(id: string): boolean {
  return (
    typeof id === "string" &&
    id.length >= 1 &&
    id.length <= BLUEPRINT_LIMITS.ID_MAX &&
    ID_PATTERN.test(id)
  );
}

export function generateSafeDocId(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_\-]/g, "").slice(0, 24) || "doc";
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${safePrefix}_${ts}_${rand}`;
}

export interface LabNoteInput {
  title: string;
  content: string;
  category: LabNoteCategory;
  pinned?: boolean;
}

export function validateLabNoteInput(input: LabNoteInput): ValidationResult<{
  title: string;
  content: string;
  category: LabNoteCategory;
  pinned: boolean;
}> {
  const title = String(input.title ?? "").trim();
  const content = String(input.content ?? "").trim();

  if (!title) {
    return { ok: false, error: "عنوان الملاحظة مطلوب." };
  }
  if (title.length > BLUEPRINT_LIMITS.NOTE_TITLE_MAX) {
    return {
      ok: false,
      error: `عنوان الملاحظة يجب ألا يتجاوز ${BLUEPRINT_LIMITS.NOTE_TITLE_MAX} حرفاً.`,
    };
  }
  if (!content) {
    return { ok: false, error: "محتوى الملاحظة مطلوب." };
  }
  if (content.length > BLUEPRINT_LIMITS.NOTE_CONTENT_MAX) {
    return {
      ok: false,
      error: `محتوى الملاحظة يجب ألا يتجاوز ${BLUEPRINT_LIMITS.NOTE_CONTENT_MAX} حرفاً.`,
    };
  }
  if (!VALID_NOTE_CATEGORIES.includes(input.category)) {
    return { ok: false, error: "تصنيف الملاحظة غير صالح." };
  }

  return {
    ok: true,
    value: {
      title,
      content,
      category: input.category,
      pinned: Boolean(input.pinned),
    },
  };
}

export interface LabSiteInput {
  label: string;
  siteType: LabSiteType;
  googlePlaceId: string;
  courierPriority: CourierPriority;
  notes?: string;
  status?: LabSiteStatus;
}

export function validateLabSiteInput(input: LabSiteInput): ValidationResult<{
  label: string;
  siteType: LabSiteType;
  googlePlaceId: string;
  courierPriority: CourierPriority;
  notes: string;
  status: LabSiteStatus;
}> {
  const label = String(input.label ?? "").trim();
  const googlePlaceId = String(input.googlePlaceId ?? "").trim();
  const notes = String(input.notes ?? "").trim();
  const status: LabSiteStatus = input.status ?? "active";

  if (!label) {
    return { ok: false, error: "اسم الموقع أو نقطة سحب العينات مطلوب." };
  }
  if (label.length > BLUEPRINT_LIMITS.SITE_LABEL_MAX) {
    return {
      ok: false,
      error: `اسم الموقع يجب ألا يتجاوز ${BLUEPRINT_LIMITS.SITE_LABEL_MAX} حرفاً.`,
    };
  }
  if (!VALID_SITE_TYPES.includes(input.siteType)) {
    return { ok: false, error: "نوع الموقع غير صالح." };
  }
  if (
    googlePlaceId.length < BLUEPRINT_LIMITS.PLACE_ID_MIN ||
    googlePlaceId.length > BLUEPRINT_LIMITS.PLACE_ID_MAX ||
    !PLACE_ID_PATTERN.test(googlePlaceId)
  ) {
    return {
      ok: false,
      error: "يرجى اختيار موقع فعلي من خرائط Google للحصول على معرف Google Place ID صالح.",
    };
  }
  if (!VALID_COURIER_PRIORITIES.includes(input.courierPriority)) {
    return { ok: false, error: "أولوية نقل العينات غير صالحة." };
  }
  if (!VALID_SITE_STATUSES.includes(status)) {
    return { ok: false, error: "حالة الموقع غير صالحة." };
  }
  if (notes.length > BLUEPRINT_LIMITS.SITE_NOTES_MAX) {
    return {
      ok: false,
      error: `ملاحظات الموقع يجب ألا تتجاوز ${BLUEPRINT_LIMITS.SITE_NOTES_MAX} حرفاً.`,
    };
  }

  return {
    ok: true,
    value: {
      label,
      siteType: input.siteType,
      googlePlaceId,
      courierPriority: input.courierPriority,
      notes,
      status,
    },
  };
}

export interface WorkspaceLinkInput {
  workspaceApp: WorkspaceAppKey;
  resourceId: string;
  title: string;
  url: string;
  notes?: string;
}

export function validateWorkspaceLinkInput(input: WorkspaceLinkInput): ValidationResult<{
  workspaceApp: WorkspaceAppKey;
  resourceId: string;
  title: string;
  url: string;
  notes: string;
}> {
  const resourceId = String(input.resourceId ?? "").trim();
  const title = String(input.title ?? "").trim();
  const url = String(input.url ?? "").trim();
  const notes = String(input.notes ?? "").trim();

  if (!VALID_WORKSPACE_APPS.includes(input.workspaceApp)) {
    return { ok: false, error: "تطبيق Google Workspace غير صالح." };
  }
  if (
    !resourceId ||
    resourceId.length > BLUEPRINT_LIMITS.RESOURCE_ID_MAX ||
    !RESOURCE_ID_PATTERN.test(resourceId)
  ) {
    return { ok: false, error: "معرف ملف Google Workspace غير صالح." };
  }
  if (!title || title.length > BLUEPRINT_LIMITS.LINK_TITLE_MAX) {
    return {
      ok: false,
      error: `عنوان الرابط مطلوب وألا يتجاوز ${BLUEPRINT_LIMITS.LINK_TITLE_MAX} حرفاً.`,
    };
  }
  if (
    url.length < BLUEPRINT_LIMITS.LINK_URL_MIN ||
    url.length > BLUEPRINT_LIMITS.LINK_URL_MAX ||
    !GOOGLE_URL_PATTERN.test(url)
  ) {
    return {
      ok: false,
      error: "يجب أن يكون الرابط عنوان HTTPS رسمي تابع لنطاق google.com.",
    };
  }
  if (notes.length > BLUEPRINT_LIMITS.LINK_NOTES_MAX) {
    return {
      ok: false,
      error: `الوصف يجب ألا يتجاوز ${BLUEPRINT_LIMITS.LINK_NOTES_MAX} حرفاً.`,
    };
  }

  return {
    ok: true,
    value: {
      workspaceApp: input.workspaceApp,
      resourceId,
      title,
      url,
      notes,
    },
  };
}

export function sanitizeUserDisplayName(rawName: string | null | undefined, fallback = "TechnoLab User"): string {
  const cleaned = String(rawName ?? "").trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
}
