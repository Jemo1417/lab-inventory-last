import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";
import {
  buildAntigravityHandoffPrompt,
  buildClientStoredZipBytes,
  buildDriveUrlsFromFileId,
  DEFAULT_APP_URLS,
  validateAntigravityShareConfig,
  type AntigravityShareConfig,
} from "./antigravityShare";

export const SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive.metadata.readonly",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/documents",
  "https://www.googleapis.com/auth/presentations",
  "https://www.googleapis.com/auth/tasks",
  "https://www.googleapis.com/auth/chat.spaces.readonly",
  "https://www.googleapis.com/auth/chat.messages.create",
  "https://www.googleapis.com/auth/forms.body",
  "https://www.googleapis.com/auth/forms.responses.readonly",
  "https://www.googleapis.com/auth/contacts.readonly",
] as const;

const DRIVE_FOLDER_NAME = "TechnoLabs Pro - Lab Archive";

export const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(firebaseApp);
const auth = firebaseAuth;

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}

// Strictly in-memory OAuth access token cache (never persisted to localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export function initGoogleDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function signInWithGoogleDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error("تعذر استلام رمز الوصول لحساب Google. يرجى المحاولة مرة أخرى.");
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export async function signInGoogleOwnerForRecovery(): Promise<{
  idToken: string;
  email: string;
}> {
  const ownerProvider = new GoogleAuthProvider();
  ownerProvider.setCustomParameters({ prompt: "select_account" });
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, ownerProvider);
    const idToken = await result.user.getIdToken(true);
    const email = result.user.email || "";
    if (!idToken || !email) {
      throw new Error("تعذر استلام هوية حساب Google الموثّقة.");
    }
    return { idToken, email };
  } finally {
    isSigningIn = false;
  }
}

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error("انتهت جلسة حساب Google. يرجى إعادة تسجيل الدخول بحساب Google.");
  }
  return res;
}

export async function ensureTechnoLabsDriveFolder(token: string): Promise<string> {
  const query = encodeURIComponent(
    `name='${DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const searchRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&pageSize=5`,
    token
  );
  if (!searchRes.ok) {
    throw new Error(`تعذر البحث عن مجلد TechnoLabs في Google Drive (${searchRes.status})`);
  }
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string; name: string }> };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await driveFetch("https://www.googleapis.com/drive/v3/files?fields=id,name", token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder",
    }),
  });
  if (!createRes.ok) {
    throw new Error(`تعذر إنشاء مجلد TechnoLabs في Google Drive (${createRes.status})`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function listTechnoLabsDriveFiles(token: string, folderId?: string): Promise<DriveFileItem[]> {
  const q = folderId
    ? `'${folderId}' in parents and trashed=false`
    : `trashed=false and mimeType!='application/vnd.google-apps.folder'`;
  const url =
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}` +
    `&orderBy=modifiedTime desc&pageSize=40` +
    `&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)`;
  const res = await driveFetch(url, token);
  if (!res.ok) {
    throw new Error(`تعذر جلب قائمة ملفات Google Drive (${res.status})`);
  }
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function uploadBlobToGoogleDrive(
  token: string,
  options: {
    fileName: string;
    mimeType: string;
    content: string | Blob;
    folderId?: string;
    existingFileId?: string;
  }
): Promise<DriveFileItem> {
  const metadata: Record<string, unknown> = {
    name: options.fileName,
    mimeType: options.mimeType,
  };
  if (options.folderId && !options.existingFileId) {
    metadata.parents = [options.folderId];
  }

  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  const fileBlob =
    options.content instanceof Blob
      ? options.content
      : new Blob([options.content], { type: options.mimeType });
  form.append("file", fileBlob);

  const endpoint = options.existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(options.existingFileId)}?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink`;

  const res = await driveFetch(endpoint, token, {
    method: options.existingFileId ? "PATCH" : "POST",
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`فشل رفع الملف إلى Google Drive (${res.status}): ${errText.slice(0, 140)}`);
  }

  return (await res.json()) as DriveFileItem;
}

export async function downloadDriveFileText(token: string, fileId: string): Promise<string> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    token
  );
  if (!res.ok) {
    throw new Error(`تعذر تحميل محتوى الملف من Google Drive (${res.status})`);
  }
  return await res.text();
}

export async function deleteDriveFileById(token: string, fileId: string): Promise<void> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    token,
    { method: "DELETE" }
  );
  if (!res.ok && res.status !== 204) {
    throw new Error(`تعذر حذف الملف من Google Drive (${res.status})`);
  }
}

export function getDriveConnectionInfo(): {
  connected: boolean;
  email: string | null;
  displayName: string | null;
  folderName: string;
} {
  const currentUser = auth.currentUser;
  const connected = Boolean(cachedAccessToken);
  return {
    connected,
    email: connected ? currentUser?.email ?? null : null,
    displayName: connected ? currentUser?.displayName ?? null : null,
    folderName: DRIVE_FOLDER_NAME,
  };
}

export async function uploadPdfBlobToLabDrive(options: {
  fileName: string;
  pdfBlob: Blob;
  autoSignIn?: boolean;
}): Promise<{
  file: DriveFileItem;
  folderName: string;
  accountEmail: string | null;
  accountName: string | null;
  pdfSizeBytes: number;
}> {
  let token = cachedAccessToken;
  let user = auth.currentUser;

  if (!token) {
    if (!options.autoSignIn) {
      throw new Error("يرجى ربط حساب Google Drive للمختبر أولاً.");
    }
    const signedIn = await signInWithGoogleDrive();
    token = signedIn.accessToken;
    user = signedIn.user;
  }

  const folderId = await ensureTechnoLabsDriveFolder(token);
  const safeFileName = options.fileName.toLowerCase().endsWith(".pdf")
    ? options.fileName
    : `${options.fileName}.pdf`;

  const uploaded = await uploadBlobToGoogleDrive(token, {
    fileName: safeFileName,
    mimeType: "application/pdf",
    content: options.pdfBlob,
    folderId,
  });

  return {
    file: uploaded,
    folderName: DRIVE_FOLDER_NAME,
    accountEmail: user?.email ?? null,
    accountName: user?.displayName ?? null,
    pdfSizeBytes: options.pdfBlob.size,
  };
}

/**
 * Sends a MIME-encoded raw email (with PDF attachment) directly via the Gmail API
 * using the authenticated user's in-memory OAuth access token.
 */
export async function sendRawEmailViaGmail(options: {
  rawBase64Url: string;
  autoSignIn?: boolean;
}): Promise<{
  id: string;
  threadId?: string;
  senderEmail: string | null;
}> {
  let token = cachedAccessToken;
  let user = auth.currentUser;

  if (!token) {
    if (!options.autoSignIn) {
      throw new Error("يرجى تسجيل الدخول بحساب Google (Gmail) أولاً لإرسال التقرير مباشرة.");
    }
    const signedIn = await signInWithGoogleDrive();
    token = signedIn.accessToken;
    user = signedIn.user;
  }

  const res = await driveFetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    token,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ raw: options.rawBase64Url }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    if (res.status === 403) {
      throw new Error(
        "لم يتم منح صلاحية الإرسال عبر Gmail. يرجى إعادة تسجيل الدخول بحساب Google والموافقة على إذن الإرسال."
      );
    }
    throw new Error(`فشل إرسال البريد الإلكتروني عبر Gmail (${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = (await res.json()) as { id: string; threadId?: string };
  return {
    id: data.id,
    threadId: data.threadId,
    senderEmail: user?.email ?? null,
  };
}

export interface AntigravityExportResult {
  file: DriveFileItem;
  viewUrl: string;
  downloadUrl: string;
  shareSummary: string;
  handoffPrompt: string;
  folderName: string;
  fileCount: number | null;
  zipBytes: number;
  usedFallbackArchive: boolean;
}

/**
 * Grants read-only sharing permissions on a TechnoLabs-created Google Drive file
 * so it can be opened directly inside Antigravity or shared by link/email.
 */
export async function shareDriveFileForAntigravity(options: {
  file: DriveFileItem;
  shareConfig: AntigravityShareConfig;
  token?: string;
}): Promise<AntigravityExportResult> {
  const token = options.token || cachedAccessToken;
  if (!token) {
    throw new Error("يرجى تسجيل الدخول بحساب Google أولاً للمشاركة عبر Google Drive.");
  }

  const validated = validateAntigravityShareConfig(options.shareConfig);
  if (!validated.ok) {
    throw new Error(validated.error);
  }

  const permUrl =
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(options.file.id)}/permissions` +
    `?sendNotificationEmail=${options.shareConfig.mode === "user" ? "true" : "false"}&fields=id,type,role,emailAddress`;

  const permRes = await driveFetch(permUrl, token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(validated.permissionBody),
  });

  if (!permRes.ok) {
    const errText = await permRes.text().catch(() => "");
    throw new Error(`تعذر تحديث صلاحيات المشاركة في Google Drive (${permRes.status}): ${errText.slice(0, 160)}`);
  }

  // Refresh webViewLink metadata cleanly from Drive
  let viewLink = options.file.webViewLink;
  try {
    const metaRes = await driveFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(options.file.id)}?fields=id,name,webViewLink,size`,
      token
    );
    if (metaRes.ok) {
      const meta = (await metaRes.json()) as { webViewLink?: string };
      if (meta.webViewLink) viewLink = meta.webViewLink;
    }
  } catch {
    // Fallback to constructed Drive view link below
  }

  const { viewUrl, downloadUrl } = buildDriveUrlsFromFileId(options.file.id, viewLink);
  const currentOrigin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : DEFAULT_APP_URLS.sharedAppUrl;
  const liveAppUrl = currentOrigin.includes("localhost") ? DEFAULT_APP_URLS.sharedAppUrl : currentOrigin;

  const handoffPrompt = buildAntigravityHandoffPrompt({
    liveAppUrl,
    sharedAppUrl: DEFAULT_APP_URLS.sharedAppUrl,
    customDomainUrl: DEFAULT_APP_URLS.customDomainUrl,
    driveFileName: options.file.name,
    driveViewUrl: viewUrl,
    driveDownloadUrl: downloadUrl,
    shareSummary: validated.label,
  });

  return {
    file: { ...options.file, webViewLink: viewUrl },
    viewUrl,
    downloadUrl,
    shareSummary: validated.label,
    handoffPrompt,
    folderName: DRIVE_FOLDER_NAME,
    fileCount: null,
    zipBytes: Number(options.file.size || 0),
    usedFallbackArchive: false,
  };
}

/**
 * Downloads a clean, zero-secret ZIP of the application repository from /api/devops/export-zip
 * (with automatic browser-side fallback via /api/devops/artifacts on static deployments).
 */
export async function fetchCleanAppZipPackage(): Promise<{
  blob: Blob;
  fileName: string;
  fileCount: number | null;
  usedFallbackArchive: boolean;
}> {
  const stamp = new Date().toISOString().slice(0, 10);
  const defaultName = `TechnoLabs_App_Package_${stamp}.zip`;

  try {
    const res = await fetch("/api/devops/export-zip", { cache: "no-store" });
    const ct = res.headers.get("content-type") || "";
    if (res.ok && (ct.includes("application/zip") || ct.includes("octet-stream"))) {
      const blob = await res.blob();
      const filesHeader = Number(res.headers.get("X-Bundle-Files") || 0);
      return {
        blob,
        fileName: defaultName,
        fileCount: Number.isFinite(filesHeader) && filesHeader > 0 ? filesHeader : null,
        usedFallbackArchive: false,
      };
    }
  } catch {
    // Fall through to client-side deployment bundle fallback
  }

  // Fallback for static-only hosts without Node Express ZIP streaming
  const artifactsRes = await fetch("/api/devops/artifacts", { cache: "no-store" }).catch(() => null);
  const files: Array<{ path: string; content: string }> = [];
  if (artifactsRes && artifactsRes.ok) {
    const data = (await artifactsRes.json()) as {
      artifacts?: Array<{ name?: string; content?: string }>;
    };
    for (const art of data.artifacts || []) {
      if (art.name && typeof art.content === "string" && art.content.length > 0) {
        files.push({ path: art.name, content: art.content });
      }
    }
  }
  files.push({
    path: "ANTIGRAVITY_HANDOFF.md",
    content: buildAntigravityHandoffPrompt({
      liveAppUrl: DEFAULT_APP_URLS.sharedAppUrl,
      sharedAppUrl: DEFAULT_APP_URLS.sharedAppUrl,
      customDomainUrl: DEFAULT_APP_URLS.customDomainUrl,
      driveFileName: defaultName,
      driveViewUrl: "(سيتم التحديث بعد الرفع)",
      driveDownloadUrl: "(سيتم التحديث بعد الرفع)",
      shareSummary: "حزمة الإعداد والربط",
    }),
  });

  const zipBytes = buildClientStoredZipBytes(files);
  const blobBuffer = zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength) as ArrayBuffer;
  return {
    blob: new Blob([blobBuffer], { type: "application/zip" }),
    fileName: defaultName,
    fileCount: files.length,
    usedFallbackArchive: true,
  };
}

/**
 * Full one-click pipeline (must follow explicit user confirmation):
 * Packages clean app files -> Uploads ZIP to Google Drive Lab Archive -> Shares for Antigravity.
 */
export async function exportAppPackageToGoogleDrive(options: {
  shareConfig: AntigravityShareConfig;
  autoSignIn?: boolean;
}): Promise<AntigravityExportResult> {
  const validated = validateAntigravityShareConfig(options.shareConfig);
  if (!validated.ok) {
    throw new Error(validated.error);
  }

  let token = cachedAccessToken;
  if (!token) {
    if (!options.autoSignIn) {
      throw new Error("يرجى تسجيل الدخول بحساب Google أولاً لتصدير ملفات التطبيق إلى Drive.");
    }
    const signedIn = await signInWithGoogleDrive();
    token = signedIn.accessToken;
  }

  const [{ blob, fileName, fileCount, usedFallbackArchive }, folderId] = await Promise.all([
    fetchCleanAppZipPackage(),
    ensureTechnoLabsDriveFolder(token),
  ]);

  const uploaded = await uploadBlobToGoogleDrive(token, {
    fileName,
    mimeType: "application/zip",
    content: blob,
    folderId,
  });

  const shared = await shareDriveFileForAntigravity({
    file: uploaded,
    shareConfig: options.shareConfig,
    token,
  });

  return {
    ...shared,
    fileCount,
    zipBytes: blob.size,
    usedFallbackArchive,
  };
}



