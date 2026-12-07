import { getDriveAccessToken, signInWithGoogleDrive } from "./googleDrive";
import {
  formatWorkspaceApiError,
  resolveGooglePickerOrigin,
} from "./workspaceHelpers";
import {
  buildSpreadsheetFormatRequests,
  type InventoryAuditWorkbookPayload,
} from "./inventorySheetsExport";

export class WorkspaceApiError extends Error {
  chatConsoleUrl?: string;
  status?: number;

  constructor(message: string, status?: number, chatConsoleUrl?: string) {
    super(message);
    this.name = "WorkspaceApiError";
    this.status = status;
    this.chatConsoleUrl = chatConsoleUrl;
  }
}

async function wsFetch<T>(
  serviceName: string,
  url: string,
  init?: RequestInit
): Promise<T> {
  const token = getDriveAccessToken();
  if (!token) {
    throw new WorkspaceApiError(
      `يرجى تسجيل الدخول بحساب Google أولاً لاستخدام ${serviceName}.`,
      401
    );
  }

  const headers = new Headers(init?.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    const raw = await res.text().catch(() => "");
    const formatted = formatWorkspaceApiError(serviceName, res.status, raw);
    throw new WorkspaceApiError(formatted.message, res.status, formatted.chatConsoleUrl);
  }

  if (res.status === 204) {
    return {} as T;
  }
  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// 1. Google Sheets API
// ---------------------------------------------------------------------------
export interface SheetTabMeta {
  sheetId: number;
  title: string;
}

export async function getSpreadsheetDetails(spreadsheetId: string): Promise<{
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: SheetTabMeta[];
}> {
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const data = await wsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(
    "Google Sheets",
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`
  );

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || "Untitled Spreadsheet",
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets: (data.sheets || [])
      .map((s) => ({
        sheetId: s.properties?.sheetId ?? 0,
        title: s.properties?.title || "Sheet1",
      })),
  };
}

export async function readSpreadsheetValues(
  spreadsheetId: string,
  sheetTitle: string,
  cellWindow = "A1:H30"
): Promise<string[][]> {
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const escapedTitle = sheetTitle.replace(/'/g, "''");
  const range = encodeURIComponent(`'${escapedTitle}'!${cellWindow}`);
  const data = await wsFetch<{ values?: string[][] }>(
    "Google Sheets",
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${range}`
  );
  return Array.isArray(data.values) ? data.values : [];
}

export async function createLabSpreadsheet(
  title: string,
  sheetTitle: string,
  rows: string[][]
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const created = await wsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
  }>("Google Sheets", "https://sheets.googleapis.com/v4/spreadsheets", {
    method: "POST",
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: sheetTitle } }],
    }),
  });

  if (rows.length > 0) {
    const safeId = encodeURIComponent(created.spreadsheetId);
    const escapedSheet = sheetTitle.replace(/'/g, "''");
    const range = encodeURIComponent(`'${escapedSheet}'!A1`);
    await wsFetch(
      "Google Sheets",
      `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${range}?valueInputOption=USER_ENTERED`,
      {
        method: "PUT",
        body: JSON.stringify({ values: rows }),
      }
    );
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    title: created.properties?.title || title,
  };
}

export async function exportInventoryAuditSpreadsheet(
  payload: InventoryAuditWorkbookPayload,
  options?: { autoSignIn?: boolean }
): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheets: SheetTabMeta[];
  summaryStats: InventoryAuditWorkbookPayload["summaryStats"];
}> {
  if (!getDriveAccessToken() && options?.autoSignIn) {
    await signInWithGoogleDrive();
  }

  const created = await wsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>("Google Sheets", "https://sheets.googleapis.com/v4/spreadsheets", {
    method: "POST",
    body: JSON.stringify({
      properties: { title: payload.title },
      sheets: payload.tabs.map((tab, index) => ({
        properties: {
          title: tab.tabTitle,
          index,
        },
      })),
    }),
  });

  const safeId = encodeURIComponent(created.spreadsheetId);
  const createdSheets: SheetTabMeta[] = (created.sheets || []).map((s, idx) => ({
    sheetId: s.properties?.sheetId ?? idx,
    title: s.properties?.title || payload.tabs[idx]?.tabTitle || `Sheet${idx + 1}`,
  }));

  // Write all 3 worksheet tabs in one values:batchUpdate request
  const dataRanges = payload.tabs.map((tab, idx) => {
    const actualTitle = createdSheets[idx]?.title || tab.tabTitle;
    const escapedTitle = actualTitle.replace(/'/g, "''");
    return {
      range: `'${escapedTitle}'!A1`,
      majorDimension: "ROWS",
      values: tab.rows,
    };
  });

  await wsFetch(
    "Google Sheets",
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values:batchUpdate`,
    {
      method: "POST",
      body: JSON.stringify({
        valueInputOption: "USER_ENTERED",
        data: dataRanges,
      }),
    }
  );

  // Apply header styling, frozen header row, and auto-resized columns using exact created sheetIds
  const formatRequests = buildSpreadsheetFormatRequests(createdSheets);
  if (formatRequests.length > 0) {
    await wsFetch(
      "Google Sheets",
      `https://sheets.googleapis.com/v4/spreadsheets/${safeId}:batchUpdate`,
      {
        method: "POST",
        body: JSON.stringify({ requests: formatRequests }),
      }
    ).catch(() => {
      // Non-fatal formatting enhancement; data rows are already saved
    });
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    title: created.properties?.title || payload.title,
    sheets: createdSheets,
    summaryStats: payload.summaryStats,
  };
}

// ---------------------------------------------------------------------------
// 2. Google Calendar API
// ---------------------------------------------------------------------------
export interface GoogleCalendarEvent {
  id: string;
  summary: string;
  location?: string;
  description?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

export async function listUpcomingCalendarEvents(maxResults = 15): Promise<GoogleCalendarEvent[]> {
  const nowIso = encodeURIComponent(new Date().toISOString());
  const data = await wsFetch<{ items?: GoogleCalendarEvent[] }>(
    "Google Calendar",
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${nowIso}&singleEvents=true&orderBy=startTime&maxResults=${maxResults}`
  );
  return Array.isArray(data.items) ? data.items : [];
}

export async function createCalendarEvent(payload: {
  summary: string;
  location?: string;
  description?: string;
  start: { dateTime: string };
  end: { dateTime: string };
}): Promise<GoogleCalendarEvent> {
  return wsFetch<GoogleCalendarEvent>(
    "Google Calendar",
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

// ---------------------------------------------------------------------------
// 3. Google Docs API
// ---------------------------------------------------------------------------
export async function createLabGoogleDoc(
  title: string,
  bodyText: string
): Promise<{ documentId: string; title: string; url: string }> {
  const created = await wsFetch<{ documentId: string; title?: string }>(
    "Google Docs",
    "https://docs.googleapis.com/v1/documents",
    {
      method: "POST",
      body: JSON.stringify({ title }),
    }
  );

  if (bodyText.trim()) {
    const safeId = encodeURIComponent(created.documentId);
    await wsFetch(
      "Google Docs",
      `https://docs.googleapis.com/v1/documents/${safeId}:batchUpdate`,
      {
        method: "POST",
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: bodyText,
              },
            },
          ],
        }),
      }
    );
  }

  return {
    documentId: created.documentId,
    title: created.title || title,
    url: `https://docs.google.com/document/d/${created.documentId}/edit`,
  };
}

export async function getGoogleDocPreview(documentId: string): Promise<{
  documentId: string;
  title: string;
  excerpt: string;
  url: string;
}> {
  const safeId = encodeURIComponent(documentId.trim());
  const data = await wsFetch<{
    documentId: string;
    title?: string;
    body?: {
      content?: Array<{
        paragraph?: {
          elements?: Array<{ textRun?: { content?: string } }>;
        };
      }>;
    };
  }>("Google Docs", `https://docs.googleapis.com/v1/documents/${safeId}`);

  const lines: string[] = [];
  for (const el of data.body?.content || []) {
    const text = (el.paragraph?.elements || [])
      .map((pe) => pe.textRun?.content || "")
      .join("")
      .trim();
    if (text) lines.push(text);
    if (lines.length >= 16) break;
  }

  return {
    documentId: data.documentId,
    title: data.title || "Untitled Document",
    excerpt: lines.join("\n") || "المستند فارغ حالياً.",
    url: `https://docs.google.com/document/d/${data.documentId}/edit`,
  };
}

// ---------------------------------------------------------------------------
// 4. Google Slides API
// ---------------------------------------------------------------------------
export async function createLabPresentation(
  title: string,
  subtitle: string
): Promise<{ presentationId: string; title: string; slideCount: number; url: string }> {
  const created = await wsFetch<{
    presentationId: string;
    title?: string;
    slides?: Array<{ objectId: string; pageElements?: Array<{ objectId: string; shape?: { placeholder?: { type?: string } } }> }>;
  }>("Google Slides", "https://slides.googleapis.com/v1/presentations", {
    method: "POST",
    body: JSON.stringify({ title }),
  });

  const firstSlide = created.slides?.[0];
  const requests: Array<Record<string, unknown>> = [];
  for (const el of firstSlide?.pageElements || []) {
    const pType = el.shape?.placeholder?.type;
    if (pType === "CENTERED_TITLE" || pType === "TITLE") {
      requests.push({ insertText: { objectId: el.objectId, text: title } });
    } else if (pType === "SUBTITLE") {
      requests.push({ insertText: { objectId: el.objectId, text: subtitle } });
    }
  }

  if (requests.length > 0) {
    const safeId = encodeURIComponent(created.presentationId);
    await wsFetch(
      "Google Slides",
      `https://slides.googleapis.com/v1/presentations/${safeId}:batchUpdate`,
      {
        method: "POST",
        body: JSON.stringify({ requests }),
      }
    );
  }

  return {
    presentationId: created.presentationId,
    title: created.title || title,
    slideCount: created.slides?.length ?? 1,
    url: `https://docs.google.com/presentation/d/${created.presentationId}/edit`,
  };
}

export async function getPresentationPreview(presentationId: string): Promise<{
  presentationId: string;
  title: string;
  slideCount: number;
  url: string;
}> {
  const safeId = encodeURIComponent(presentationId.trim());
  const data = await wsFetch<{
    presentationId: string;
    title?: string;
    slides?: Array<{ objectId: string }>;
  }>("Google Slides", `https://slides.googleapis.com/v1/presentations/${safeId}`);

  return {
    presentationId: data.presentationId,
    title: data.title || "Untitled Presentation",
    slideCount: data.slides?.length ?? 0,
    url: `https://docs.google.com/presentation/d/${data.presentationId}/edit`,
  };
}

// ---------------------------------------------------------------------------
// 5. Google Tasks API
// ---------------------------------------------------------------------------
export interface GoogleTaskList {
  id: string;
  title: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  due?: string;
  status: "needsAction" | "completed";
}

export async function listGoogleTaskLists(): Promise<GoogleTaskList[]> {
  const data = await wsFetch<{ items?: GoogleTaskList[] }>(
    "Google Tasks",
    "https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=20"
  );
  return Array.isArray(data.items) ? data.items : [];
}

export async function listGoogleTasks(taskListId: string): Promise<GoogleTaskItem[]> {
  const safeListId = encodeURIComponent(taskListId.trim());
  const data = await wsFetch<{ items?: GoogleTaskItem[] }>(
    "Google Tasks",
    `https://tasks.googleapis.com/tasks/v1/lists/${safeListId}/tasks?showCompleted=true&maxResults=30`
  );
  return Array.isArray(data.items) ? data.items : [];
}

export async function createGoogleTask(
  taskListId: string,
  payload: { title: string; notes?: string; due?: string }
): Promise<GoogleTaskItem> {
  const safeListId = encodeURIComponent(taskListId.trim());
  return wsFetch<GoogleTaskItem>(
    "Google Tasks",
    `https://tasks.googleapis.com/tasks/v1/lists/${safeListId}/tasks`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function toggleGoogleTaskStatus(
  taskListId: string,
  task: GoogleTaskItem
): Promise<GoogleTaskItem> {
  const safeListId = encodeURIComponent(taskListId.trim());
  const safeTaskId = encodeURIComponent(task.id.trim());
  const nextStatus = task.status === "completed" ? "needsAction" : "completed";
  return wsFetch<GoogleTaskItem>(
    "Google Tasks",
    `https://tasks.googleapis.com/tasks/v1/lists/${safeListId}/tasks/${safeTaskId}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        id: task.id,
        status: nextStatus,
        completed: nextStatus === "completed" ? new Date().toISOString() : null,
      }),
    }
  );
}

export async function deleteGoogleTask(taskListId: string, taskId: string): Promise<void> {
  const safeListId = encodeURIComponent(taskListId.trim());
  const safeTaskId = encodeURIComponent(taskId.trim());
  await wsFetch(
    "Google Tasks",
    `https://tasks.googleapis.com/tasks/v1/lists/${safeListId}/tasks/${safeTaskId}`,
    { method: "DELETE" }
  );
}

// ---------------------------------------------------------------------------
// 6. Google Forms API
// ---------------------------------------------------------------------------
export async function createLabGoogleForm(
  title: string
): Promise<{ formId: string; title: string; responderUri: string; editUrl: string }> {
  const created = await wsFetch<{
    formId: string;
    info?: { title?: string };
    responderUri?: string;
  }>("Google Forms", "https://forms.googleapis.com/v1/forms", {
    method: "POST",
    body: JSON.stringify({
      info: { title, documentTitle: title },
    }),
  });

  return {
    formId: created.formId,
    title: created.info?.title || title,
    responderUri:
      created.responderUri || `https://docs.google.com/forms/d/${created.formId}/viewform`,
    editUrl: `https://docs.google.com/forms/d/${created.formId}/edit`,
  };
}

export async function getGoogleFormAndResponses(formId: string): Promise<{
  formId: string;
  title: string;
  questionCount: number;
  responseCount: number;
  responderUri: string;
  editUrl: string;
}> {
  const safeFormId = encodeURIComponent(formId.trim());
  const form = await wsFetch<{
    formId: string;
    info?: { title?: string };
    items?: unknown[];
    responderUri?: string;
  }>("Google Forms", `https://forms.googleapis.com/v1/forms/${safeFormId}`);

  const responses = await wsFetch<{ responses?: unknown[] }>(
    "Google Forms",
    `https://forms.googleapis.com/v1/forms/${safeFormId}/responses`
  );

  return {
    formId: form.formId,
    title: form.info?.title || "Untitled Form",
    questionCount: Array.isArray(form.items) ? form.items.length : 0,
    responseCount: Array.isArray(responses.responses) ? responses.responses.length : 0,
    responderUri: form.responderUri || `https://docs.google.com/forms/d/${form.formId}/viewform`,
    editUrl: `https://docs.google.com/forms/d/${form.formId}/edit`,
  };
}

// ---------------------------------------------------------------------------
// 7. Google Contacts (People API)
// ---------------------------------------------------------------------------
export interface GoogleContactEntry {
  resourceName: string;
  name: string;
  email?: string;
  phone?: string;
  organization?: string;
}

export async function listGoogleContacts(pageSize = 50): Promise<GoogleContactEntry[]> {
  const data = await wsFetch<{
    connections?: Array<{
      resourceName: string;
      names?: Array<{ displayName?: string }>;
      emailAddresses?: Array<{ value?: string }>;
      phoneNumbers?: Array<{ value?: string }>;
      organizations?: Array<{ name?: string; title?: string }>;
    }>;
  }>(
    "Google Contacts",
    `https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers,organizations&pageSize=${pageSize}`
  );

  return (data.connections || []).map((person) => ({
    resourceName: person.resourceName,
    name: person.names?.[0]?.displayName || person.emailAddresses?.[0]?.value || "جهة اتصال",
    email: person.emailAddresses?.[0]?.value,
    phone: person.phoneNumbers?.[0]?.value,
    organization: person.organizations?.[0]?.name || person.organizations?.[0]?.title,
  }));
}

// ---------------------------------------------------------------------------
// 8. Google Chat API
// ---------------------------------------------------------------------------
export interface GoogleChatSpace {
  name: string;
  displayName?: string;
  spaceType?: string;
}

export async function listGoogleChatSpaces(): Promise<GoogleChatSpace[]> {
  const data = await wsFetch<{ spaces?: GoogleChatSpace[] }>(
    "Google Chat",
    "https://chat.googleapis.com/v1/spaces?pageSize=25"
  );
  return Array.isArray(data.spaces) ? data.spaces : [];
}

export async function sendGoogleChatMessage(
  spaceName: string,
  text: string
): Promise<{ name: string; createTime?: string }> {
  const normalizedSpace = spaceName.trim().replace(/^\/+/, "");
  if (!/^spaces\/[a-zA-Z0-9_\-]+$/.test(normalizedSpace)) {
    throw new WorkspaceApiError("معرف مساحة Google Chat غير صالح.");
  }
  return wsFetch<{ name: string; createTime?: string }>(
    "Google Chat",
    `https://chat.googleapis.com/v1/${normalizedSpace}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ text }),
    }
  );
}

// ---------------------------------------------------------------------------
// 9. Google Picker API (Client-side widget; NO developer key)
// ---------------------------------------------------------------------------
export interface PickedDriveDocument {
  id: string;
  name: string;
  mimeType: string;
  url: string;
}

interface GapiWindow extends Window {
  gapi?: {
    load: (api: string, callback: () => void) => void;
  };
  google?: {
    picker?: {
      ViewId: { DOCS: string };
      Action: { PICKED: string; CANCEL: string };
      PickerBuilder: new () => {
        addView: (view: string) => unknown;
        setOAuthToken: (token: string) => unknown;
        setCallback: (cb: (data: { action: string; docs?: Array<{ id?: string; name?: string; mimeType?: string; url?: string }> }) => void) => unknown;
        setOrigin: (origin: string) => unknown;
        build: () => { setVisible: (visible: boolean) => void };
      };
    };
  };
}

let pickerScriptPromise: Promise<void> | null = null;

function ensureGooglePickerLoaded(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google Picker متاح في المتصفح فقط."));
  }
  const w = window as unknown as GapiWindow;
  if (w.google?.picker?.PickerBuilder) {
    return Promise.resolve();
  }
  if (!pickerScriptPromise) {
    pickerScriptPromise = new Promise<void>((resolve, reject) => {
      const loadPickerModule = () => {
        if (!w.gapi) {
          reject(new Error("تعذر تهيئة مكتبة Google API Picker."));
          return;
        }
        w.gapi.load("picker", () => resolve());
      };

      const existing = document.querySelector<HTMLScriptElement>(
        'script[src="https://apis.google.com/js/api.js"]'
      );
      if (existing && w.gapi) {
        loadPickerModule();
        return;
      }

      const script = document.createElement("script");
      script.src = "https://apis.google.com/js/api.js";
      script.async = true;
      script.onload = loadPickerModule;
      script.onerror = () => reject(new Error("تعذر تحميل سكريبت Google Picker."));
      document.head.appendChild(script);
    });
  }
  return pickerScriptPromise;
}

export async function openGoogleDrivePicker(): Promise<PickedDriveDocument | null> {
  const accessToken = getDriveAccessToken();
  if (!accessToken) {
    throw new WorkspaceApiError("يرجى تسجيل الدخول بحساب Google أولاً لفتح Google Picker.", 401);
  }

  await ensureGooglePickerLoaded();
  const w = window as unknown as GapiWindow;
  const pickerApi = w.google?.picker;
  if (!pickerApi) {
    throw new WorkspaceApiError("مكتبة Google Picker غير جاهزة حالياً.");
  }

  const pickerOrigin = resolveGooglePickerOrigin(window.location);

  return new Promise<PickedDriveDocument | null>((resolve) => {
    const builder = new pickerApi.PickerBuilder() as {
      addView: (v: string) => unknown;
      setOAuthToken: (t: string) => unknown;
      setCallback: (cb: (data: { action: string; docs?: Array<{ id?: string; name?: string; mimeType?: string; url?: string }> }) => void) => unknown;
      setOrigin: (o: string) => unknown;
      build: () => { setVisible: (vis: boolean) => void };
    };
    builder.addView(pickerApi.ViewId.DOCS);
    builder.setOAuthToken(accessToken);
    builder.setOrigin(pickerOrigin);
    builder.setCallback((data) => {
      if (data.action === pickerApi.Action.PICKED && data.docs?.[0]) {
        const doc = data.docs[0];
        resolve({
          id: doc.id || "",
          name: doc.name || "Untitled File",
          mimeType: doc.mimeType || "application/octet-stream",
          url: doc.url || `https://drive.google.com/file/d/${doc.id || ""}/view`,
        });
      } else if (data.action === pickerApi.Action.CANCEL) {
        resolve(null);
      }
    });
    const picker = builder.build();
    picker.setVisible(true);
  });
}
