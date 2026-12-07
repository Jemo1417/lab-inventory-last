import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";
import { firebaseApp, firebaseAuth } from "./googleDrive";
import {
  generateSafeDocId,
  sanitizeUserDisplayName,
  validateLabNoteInput,
  validateLabSiteInput,
  validateWorkspaceLinkInput,
  type CourierPriority,
  type LabNoteCategory,
  type LabNoteInput,
  type LabNoteStatus,
  type LabSiteInput,
  type LabSiteStatus,
  type LabSiteType,
  type WorkspaceAppKey,
  type WorkspaceLinkInput,
} from "./firestoreValidation";

/* CRITICAL: Always pass firebaseConfig.firestoreDatabaseId */
export const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = firebaseAuth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

void testConnection();

export interface LabNoteRecord {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  category: LabNoteCategory;
  status: LabNoteStatus;
  pinned: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface LabSiteRecord {
  id: string;
  ownerId: string;
  label: string;
  siteType: LabSiteType;
  googlePlaceId: string;
  courierPriority: CourierPriority;
  notes: string;
  status: LabSiteStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface WorkspaceLinkRecord {
  id: string;
  ownerId: string;
  workspaceApp: WorkspaceAppKey;
  resourceId: string;
  title: string;
  url: string;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

function timestampToMs(ts?: Timestamp | null): number {
  if (!ts || typeof ts.toMillis !== "function") return 0;
  return ts.toMillis();
}

export async function ensureUserProfile(user: User, department = "Clinical Laboratory"): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, "users", user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = sanitizeUserDisplayName(user.displayName || user.email?.split("@")[0]);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        department: department.slice(0, 80),
        role: "staff",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeLabNotes(
  ownerId: string,
  onData: (notes: LabNoteRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "lab_notes";
  const q = query(collection(db, path), where("ownerId", "==", ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: LabNoteRecord[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<LabNoteRecord, "id">),
      }));
      items.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt);
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createLabNote(ownerId: string, input: LabNoteInput): Promise<string> {
  const validated = validateLabNoteInput(input);
  if (!validated.ok || !validated.value) {
    throw new Error(validated.error || "بيانات الملاحظة غير صالحة.");
  }
  const noteId = generateSafeDocId("note");
  const path = `lab_notes/${noteId}`;
  try {
    await setDoc(doc(db, "lab_notes", noteId), {
      ownerId,
      title: validated.value.title,
      content: validated.value.content,
      category: validated.value.category,
      status: "open",
      pinned: validated.value.pinned,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return noteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLabNote(
  noteId: string,
  input: LabNoteInput
): Promise<void> {
  const validated = validateLabNoteInput(input);
  if (!validated.ok || !validated.value) {
    throw new Error(validated.error || "بيانات الملاحظة غير صالحة.");
  }
  const path = `lab_notes/${noteId}`;
  try {
    await updateDoc(doc(db, "lab_notes", noteId), {
      title: validated.value.title,
      content: validated.value.content,
      category: validated.value.category,
      pinned: validated.value.pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function archiveLabNote(noteId: string): Promise<void> {
  const path = `lab_notes/${noteId}`;
  try {
    await updateDoc(doc(db, "lab_notes", noteId), {
      status: "archived",
      pinned: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLabNote(noteId: string): Promise<void> {
  const path = `lab_notes/${noteId}`;
  try {
    await deleteDoc(doc(db, "lab_notes", noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeLabSites(
  ownerId: string,
  onData: (sites: LabSiteRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "lab_sites";
  const q = query(collection(db, path), where("ownerId", "==", ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: LabSiteRecord[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<LabSiteRecord, "id">),
      }));
      items.sort((a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createLabSite(ownerId: string, input: LabSiteInput): Promise<string> {
  const validated = validateLabSiteInput(input);
  if (!validated.ok || !validated.value) {
    throw new Error(validated.error || "بيانات الموقع غير صالحة.");
  }
  const siteId = generateSafeDocId("site");
  const path = `lab_sites/${siteId}`;
  try {
    await setDoc(doc(db, "lab_sites", siteId), {
      ownerId,
      label: validated.value.label,
      siteType: validated.value.siteType,
      googlePlaceId: validated.value.googlePlaceId,
      courierPriority: validated.value.courierPriority,
      notes: validated.value.notes,
      status: validated.value.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return siteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleLabSiteStatus(siteId: string, nextStatus: LabSiteStatus): Promise<void> {
  const path = `lab_sites/${siteId}`;
  try {
    await updateDoc(doc(db, "lab_sites", siteId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLabSite(siteId: string): Promise<void> {
  const path = `lab_sites/${siteId}`;
  try {
    await deleteDoc(doc(db, "lab_sites", siteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeWorkspaceLinks(
  ownerId: string,
  onData: (links: WorkspaceLinkRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "workspace_links";
  const q = query(collection(db, path), where("ownerId", "==", ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: WorkspaceLinkRecord[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<WorkspaceLinkRecord, "id">),
      }));
      items.sort((a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createWorkspaceLink(
  ownerId: string,
  input: WorkspaceLinkInput
): Promise<string> {
  const validated = validateWorkspaceLinkInput(input);
  if (!validated.ok || !validated.value) {
    throw new Error(validated.error || "بيانات الرابط غير صالحة.");
  }
  const linkId = generateSafeDocId("wlink");
  const path = `workspace_links/${linkId}`;
  try {
    await setDoc(doc(db, "workspace_links", linkId), {
      ownerId,
      workspaceApp: validated.value.workspaceApp,
      resourceId: validated.value.resourceId,
      title: validated.value.title,
      url: validated.value.url,
      notes: validated.value.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return linkId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteWorkspaceLink(linkId: string): Promise<void> {
  const path = `workspace_links/${linkId}`;
  try {
    await deleteDoc(doc(db, "workspace_links", linkId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
