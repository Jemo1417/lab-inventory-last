import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  CloudUpload,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Info,
  Loader2,
  LogOut,
  MessageSquare,
  Pin,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  StickyNote,
  Trash2,
  Users,
} from "lucide-react";
import type { User } from "firebase/auth";
import {
  firebaseAuth,
  getDriveAccessToken,
  initGoogleDriveAuth,
  signInWithGoogleDrive,
  signOutGoogleDrive,
} from "../lib/googleDrive";
import {
  archiveLabNote,
  createLabNote,
  createWorkspaceLink,
  deleteLabNote,
  deleteWorkspaceLink,
  ensureUserProfile,
  subscribeLabNotes,
  subscribeWorkspaceLinks,
  updateLabNote,
  type LabNoteRecord,
  type WorkspaceLinkRecord,
} from "../lib/firebaseDb";
import {
  BLUEPRINT_LIMITS,
  validateLabNoteInput,
  type LabNoteCategory,
  type WorkspaceAppKey,
} from "../lib/firestoreValidation";
import {
  createCalendarEvent,
  createGoogleTask,
  createLabGoogleDoc,
  createLabGoogleForm,
  createLabPresentation,
  createLabSpreadsheet,
  deleteGoogleTask,
  exportInventoryAuditSpreadsheet,
  getGoogleDocPreview,
  getGoogleFormAndResponses,
  getPresentationPreview,
  getSpreadsheetDetails,
  listGoogleChatSpaces,
  listGoogleContacts,
  listGoogleTaskLists,
  listGoogleTasks,
  listUpcomingCalendarEvents,
  openGoogleDrivePicker,
  readSpreadsheetValues,
  sendGoogleChatMessage,
  toggleGoogleTaskStatus,
  WorkspaceApiError,
  type GoogleCalendarEvent,
  type GoogleChatSpace,
  type GoogleContactEntry,
  type GoogleTaskItem,
  type GoogleTaskList,
  type PickedDriveDocument,
  type SheetTabMeta,
} from "../lib/googleWorkspaceApi";
import { buildInventoryAuditWorkbookPayload } from "../lib/inventorySheetsExport";
import {
  buildCalendarEventPayload,
  extractGoogleResourceId,
  GOOGLE_CHAT_CONSOLE_URL,
} from "../lib/workspaceHelpers";
import { FirestoreErrorBoundary } from "./FirestoreErrorBoundary";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { AntigravityDrivePanel } from "./AntigravityDrivePanel";

type WorkspaceSubTab =
  | "drive"
  | "sheets"
  | "calendar"
  | "docs"
  | "slides"
  | "tasks"
  | "forms"
  | "contacts"
  | "picker"
  | "chat"
  | "notes";

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

const SERVICE_TABS: Array<{ id: WorkspaceSubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "drive", label: "تصدير Drive و Antigravity", icon: CloudUpload },
  { id: "sheets", label: "Google Sheets", icon: FileSpreadsheet },
  { id: "calendar", label: "Google Calendar", icon: Calendar },
  { id: "docs", label: "Google Docs", icon: FileText },
  { id: "slides", label: "Google Slides", icon: Presentation },
  { id: "tasks", label: "Google Tasks", icon: CheckSquare },
  { id: "forms", label: "Google Forms", icon: ClipboardList },
  { id: "contacts", label: "Contacts", icon: Users },
  { id: "picker", label: "Google Picker", icon: FolderOpen },
  { id: "chat", label: "Google Chat", icon: MessageSquare },
  { id: "notes", label: "ملاحظات Firestore", icon: StickyNote },
];

const NOTE_CATEGORY_LABELS: Record<LabNoteCategory, string> = {
  shift: "تسليم الشفت",
  qc: "ضبط الجودة QC",
  inventory: "المخزون والكواشف",
  capa: "إجراء تصحيحي CAPA",
};

function defaultDateTimeInputs() {
  const start = new Date(Date.now() + 60 * 60_000);
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 60 * 60_000);
  const fmt = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  return { startLocal: fmt(start), endLocal: fmt(end) };
}

function GoogleWorkspaceHubInner() {
  const [subTab, setSubTab] = useState<WorkspaceSubTab>("sheets");
  const [firebaseUser, setFirebaseUser] = useState<User | null>(firebaseAuth.currentUser);
  const [hasOAuthToken, setHasOAuthToken] = useState<boolean>(() => Boolean(getDriveAccessToken()));
  const [signingIn, setSigningIn] = useState(false);

  // Global feedback banner & mandatory confirmation modal
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<{ message: string; chatConsoleUrl?: string } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // --- Sheets state ---
  const [sheetUrlOrId, setSheetUrlOrId] = useState("");
  const [sheetMeta, setSheetMeta] = useState<{
    spreadsheetId: string;
    title: string;
    spreadsheetUrl: string;
    sheets: SheetTabMeta[];
  } | null>(null);
  const [selectedSheetTitle, setSelectedSheetTitle] = useState("");
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [newSheetTitle, setNewSheetTitle] = useState("TechnoLab Quality & Inventory Snapshot");
  const [sheetsBusy, setSheetsBusy] = useState(false);

  // --- Calendar state ---
  const [calendarEvents, setCalendarEvents] = useState<GoogleCalendarEvent[]>([]);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const initialCalTimes = useMemo(() => defaultDateTimeInputs(), []);
  const [calSummary, setCalSummary] = useState("معايرة أجهزة الكيمياء الحيوية ومراجعة QC");
  const [calLocation, setCalLocation] = useState("المختبر المركزي");
  const [calStart, setCalStart] = useState(initialCalTimes.startLocal);
  const [calEnd, setCalEnd] = useState(initialCalTimes.endLocal);
  const [calDesc, setCalDesc] = useState("");

  // --- Docs state ---
  const [docUrlOrId, setDocUrlOrId] = useState("");
  const [docPreview, setDocPreview] = useState<{
    documentId: string;
    title: string;
    excerpt: string;
    url: string;
  } | null>(null);
  const [newDocTitle, setNewDocTitle] = useState("إجراء تشغيل قياسي SOP — توثيق النتائج الحرجة");
  const [newDocBody, setNewDocBody] = useState(
    "تاريخ الإصدار: " +
      new Date().toISOString().slice(0, 10) +
      "\nالقسم: المختبر الطبي\nالهدف: توثيق خطوات التبليغ الفوري عن النتائج الحرجة خلال 15 دقيقة."
  );
  const [docsBusy, setDocsBusy] = useState(false);

  // --- Slides state ---
  const [slideUrlOrId, setSlideUrlOrId] = useState("");
  const [slidePreview, setSlidePreview] = useState<{
    presentationId: string;
    title: string;
    slideCount: number;
    url: string;
  } | null>(null);
  const [newSlideTitle, setNewSlideTitle] = useState("عرض مراجعة مؤشرات جودة المختبر الشهرية");
  const [newSlideSubtitle, setNewSlideSubtitle] = useState("TechnoLab Clinical Quality Review");
  const [slidesBusy, setSlidesBusy] = useState(false);

  // --- Tasks state ---
  const [taskLists, setTaskLists] = useState<GoogleTaskList[]>([]);
  const [selectedTaskListId, setSelectedTaskListId] = useState("");
  const [tasks, setTasks] = useState<GoogleTaskItem[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskNotes, setNewTaskNotes] = useState("");
  const [tasksBusy, setTasksBusy] = useState(false);

  // --- Forms state ---
  const [formUrlOrId, setFormUrlOrId] = useState("");
  const [formPreview, setFormPreview] = useState<{
    formId: string;
    title: string;
    questionCount: number;
    responseCount: number;
    responderUri: string;
    editUrl: string;
  } | null>(null);
  const [newFormTitle, setNewFormTitle] = useState("نموذج تدقيق جاهزية الاعتماد المختبري");
  const [formsBusy, setFormsBusy] = useState(false);

  // --- Contacts state ---
  const [contacts, setContacts] = useState<GoogleContactEntry[]>([]);
  const [contactSearch, setContactSearch] = useState("");
  const [contactsBusy, setContactsBusy] = useState(false);

  // --- Picker state ---
  const [pickedFiles, setPickedFiles] = useState<PickedDriveDocument[]>([]);
  const [pickerBusy, setPickerBusy] = useState(false);

  // --- Chat state ---
  const [chatSpaces, setChatSpaces] = useState<GoogleChatSpace[]>([]);
  const [selectedSpace, setSelectedSpace] = useState("");
  const [chatMessageText, setChatMessageText] = useState("");
  const [chatBusy, setChatBusy] = useState(false);

  // --- Firestore Lab Notes & Saved Workspace Links ---
  const [labNotes, setLabNotes] = useState<LabNoteRecord[]>([]);
  const [workspaceLinks, setWorkspaceLinks] = useState<WorkspaceLinkRecord[]>([]);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [noteCategory, setNoteCategory] = useState<LabNoteCategory>("shift");
  const [notePinned, setNotePinned] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteBusy, setNoteBusy] = useState(false);

  useEffect(() => {
    const unsub = initGoogleDriveAuth(
      (user) => {
        setFirebaseUser(user);
        setHasOAuthToken(Boolean(getDriveAccessToken()));
      },
      () => {
        setFirebaseUser(firebaseAuth.currentUser);
        setHasOAuthToken(Boolean(getDriveAccessToken()));
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      setLabNotes([]);
      setWorkspaceLinks([]);
      return;
    }
    const unsubNotes = subscribeLabNotes(
      firebaseUser.uid,
      (items) => setLabNotes(items),
      (err) => setErrorBanner({ message: err.message })
    );
    const unsubLinks = subscribeWorkspaceLinks(
      firebaseUser.uid,
      (items) => setWorkspaceLinks(items),
      (err) => setErrorBanner({ message: err.message })
    );
    return () => {
      unsubNotes();
      unsubLinks();
    };
  }, [firebaseUser]);

  const clearFeedback = () => {
    setStatusMessage(null);
    setErrorBanner(null);
  };

  const handleApiError = (err: unknown) => {
    if (err instanceof WorkspaceApiError) {
      if (err.status === 401) {
        setHasOAuthToken(false);
      }
      setErrorBanner({ message: err.message, chatConsoleUrl: err.chatConsoleUrl });
      return;
    }
    setErrorBanner({
      message: err instanceof Error ? err.message : "حدث خطأ غير متوقع أثناء الاتصال بخدمة Google.",
    });
  };

  const handleSignIn = async () => {
    clearFeedback();
    setSigningIn(true);
    try {
      const res = await signInWithGoogleDrive();
      setFirebaseUser(res.user);
      setHasOAuthToken(Boolean(res.accessToken));
      setStatusMessage(`تم تسجيل الدخول بنجاح بحساب ${res.user.email || res.user.displayName || "Google"}.`);
      void ensureUserProfile(res.user).catch(() => {});
    } catch (err) {
      handleApiError(err);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    clearFeedback();
    await signOutGoogleDrive();
    setFirebaseUser(null);
    setHasOAuthToken(false);
    setStatusMessage("تم تسجيل الخروج ومسح رمز الوصول من الذاكرة.");
  };

  const saveLinkToFirestore = useCallback(
    async (
      workspaceApp: WorkspaceAppKey,
      resourceId: string,
      title: string,
      url: string,
      notes = ""
    ) => {
      if (!firebaseUser) return;
      try {
        await createWorkspaceLink(firebaseUser.uid, {
          workspaceApp,
          resourceId,
          title: title.slice(0, BLUEPRINT_LIMITS.LINK_TITLE_MAX),
          url,
          notes: notes.slice(0, BLUEPRINT_LIMITS.LINK_NOTES_MAX),
        });
      } catch {
        // Non-fatal bookmark save
      }
    },
    [firebaseUser]
  );

  const runConfirmed = async () => {
    if (!confirmDialog) return;
    setConfirmBusy(true);
    clearFeedback();
    try {
      await confirmDialog.onConfirm();
      setConfirmDialog(null);
    } catch (err) {
      handleApiError(err);
      setConfirmDialog(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  // --- Handlers: Sheets ---
  const handleInspectSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const id = extractGoogleResourceId(sheetUrlOrId, "sheets");
    if (!id) {
      setErrorBanner({ message: "يرجى إدخال رابط Google Sheets صالح أو معرّف الجدول." });
      return;
    }
    setSheetsBusy(true);
    try {
      const meta = await getSpreadsheetDetails(id);
      setSheetMeta(meta);
      const firstTitle = meta.sheets[0]?.title || "";
      setSelectedSheetTitle(firstTitle);
      if (firstTitle) {
        const rows = await readSpreadsheetValues(meta.spreadsheetId, firstTitle);
        setSheetRows(rows);
      } else {
        setSheetRows([]);
      }
      setStatusMessage(`تم تحميل الجدول "${meta.title}" بنجاح.`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleSelectSheetTab = async (tabTitle: string) => {
    if (!sheetMeta) return;
    setSelectedSheetTitle(tabTitle);
    setSheetsBusy(true);
    clearFeedback();
    try {
      const rows = await readSpreadsheetValues(sheetMeta.spreadsheetId, tabTitle);
      setSheetRows(rows);
    } catch (err) {
      handleApiError(err);
    } finally {
      setSheetsBusy(false);
    }
  };

  const requestCreateLabSheet = () => {
    const title = newSheetTitle.trim();
    if (!title) {
      setErrorBanner({ message: "يرجى إدخال عنوان جدول Google Sheets الجديد." });
      return;
    }
    setConfirmDialog({
      title: "تأكيد إنشاء جدول في Google Sheets",
      description: `سيتم إنشاء جدول بيانات جديد باسم "${title}" في حساب Google الخاص بك وتعبئته بأعمدة مؤشرات المختبر والمخزون.`,
      confirmLabel: "إنشاء الجدول",
      onConfirm: async () => {
        setSheetsBusy(true);
        try {
          const today = new Date().toISOString().slice(0, 10);
          const created = await createLabSpreadsheet(title, "Lab_Summary", [
            ["التاريخ", "القسم", "المؤشر / العنصر", "الحالة", "ملاحظات"],
            [today, "الكيمياء الحيوية", "مراجعة ضبط الجودة QC", "مكتمل", "تم التصدير من TechnoLab"],
            [today, "المخزون", "متابعة صلاحية الكواشف FEFO", "قيد المتابعة", "مزامنة سحابية"],
          ]);
          setSheetUrlOrId(created.spreadsheetId);
          setStatusMessage(`تم إنشاء جدول البيانات "${created.title}" بنجاح.`);
          await saveLinkToFirestore("sheets", created.spreadsheetId, created.title, created.spreadsheetUrl);
        } finally {
          setSheetsBusy(false);
        }
      },
    });
  };

  const requestExportInventoryAuditSheet = () => {
    const title =
      newSheetTitle.trim() ||
      `TechnoLab Inventory Audit & Management Report (${new Date().toISOString().slice(0, 10)})`;
    setConfirmDialog({
      title: "تأكيد تصدير سجل المخزون إلى Google Sheets",
      description: `سيتم إنشاء ملف Google Sheets متكامل باسم "${title}" يحتوي على 3 أوراق عمل (Executive Summary، Inventory Ledger، Audit Trail) من بيانات المخزون الحية وسجل التدقيق لحسابك في Google.`,
      confirmLabel: "تصدير المخزون إلى Sheets",
      onConfirm: async () => {
        setSheetsBusy(true);
        try {
          let localReagents: Array<Record<string, unknown>> = [];
          let localEvents: Array<Record<string, unknown>> = [];
          let masterState: Record<string, unknown> | null = null;
          try {
            const rawInv = window.localStorage.getItem("technolab_inventory_v1");
            if (rawInv) localReagents = JSON.parse(rawInv);
          } catch {
            // fallback empty
          }
          try {
            const rawEv = window.localStorage.getItem("technolab_consumption_events_v1");
            if (rawEv) localEvents = JSON.parse(rawEv);
          } catch {
            // fallback empty
          }
          try {
            const res = await fetch("/api/worker", { cache: "no-store" });
            if (res.ok) {
              const data = (await res.json()) as Record<string, unknown>;
              if (data && !data.empty) masterState = data;
            }
          } catch {
            // proceed with available client reagents
          }

          const workbook = buildInventoryAuditWorkbookPayload({
            reagents: localReagents,
            masterState,
            localConsumptionEvents: localEvents,
            spreadsheetTitle: title,
            preparedBy: firebaseUser?.email || firebaseUser?.displayName || "TechnoLab Operations",
          });

          const exported = await exportInventoryAuditSpreadsheet(workbook);
          setSheetUrlOrId(exported.spreadsheetId);
          setSheetMeta({
            spreadsheetId: exported.spreadsheetId,
            title: exported.title,
            spreadsheetUrl: exported.spreadsheetUrl,
            sheets: exported.sheets,
          });
          const firstTab = exported.sheets[0]?.title;
          if (firstTab) {
            setSelectedSheetTitle(firstTab);
            const rows = await readSpreadsheetValues(exported.spreadsheetId, firstTab);
            setSheetRows(rows);
          }
          setStatusMessage(
            `تم تصدير ${exported.summaryStats.totalItems} صنف مخزون و ${exported.summaryStats.auditEntriesCount} سجل تدقيق إلى Google Sheets بنجاح.`
          );
          await saveLinkToFirestore(
            "sheets",
            exported.spreadsheetId,
            exported.title,
            exported.spreadsheetUrl,
            `تصدير تدقيق المخزون (${exported.summaryStats.totalItems} صنف)`
          );
        } finally {
          setSheetsBusy(false);
        }
      },
    });
  };

  // --- Handlers: Calendar ---
  const handleLoadCalendarEvents = async () => {
    clearFeedback();
    setCalendarBusy(true);
    try {
      const items = await listUpcomingCalendarEvents(15);
      setCalendarEvents(items);
      setStatusMessage(`تم جلب ${items.length} حدثاً قادماً من Google Calendar.`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setCalendarBusy(false);
    }
  };

  const requestCreateCalendarEvent = (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const built = buildCalendarEventPayload({
      summary: calSummary,
      startLocal: calStart,
      endLocal: calEnd,
      location: calLocation,
      description: calDesc,
    });
    if (!built.ok || !built.payload) {
      setErrorBanner({ message: built.error || "يرجى التحقق من بيانات الحدث." });
      return;
    }
    const payload = built.payload;
    setConfirmDialog({
      title: "تأكيد جدولة حدث في Google Calendar",
      description: `سيتم إضافة الحدث "${payload.summary}" إلى تقويمك الأساسي في Google Calendar.`,
      confirmLabel: "تأكيد الجدولة",
      onConfirm: async () => {
        setCalendarBusy(true);
        try {
          const created = await createCalendarEvent(payload);
          setCalendarEvents((prev) => [created, ...prev]);
          setStatusMessage(`تمت إضافة الحدث "${created.summary}" إلى تقويم Google.`);
          if (created.htmlLink && created.id) {
            await saveLinkToFirestore("calendar", created.id, created.summary, created.htmlLink);
          }
        } finally {
          setCalendarBusy(false);
        }
      },
    });
  };

  // --- Handlers: Docs ---
  const handlePreviewDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const id = extractGoogleResourceId(docUrlOrId, "docs");
    if (!id) {
      setErrorBanner({ message: "يرجى إدخال رابط Google Docs صالح أو معرّف المستند." });
      return;
    }
    setDocsBusy(true);
    try {
      const preview = await getGoogleDocPreview(id);
      setDocPreview(preview);
      setStatusMessage(`تمت قراءة المستند "${preview.title}".`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setDocsBusy(false);
    }
  };

  const requestCreateDoc = () => {
    const title = newDocTitle.trim();
    if (!title) {
      setErrorBanner({ message: "عنوان المستند مطلوب." });
      return;
    }
    setConfirmDialog({
      title: "تأكيد إنشاء مستند في Google Docs",
      description: `سيتم إنشاء مستند جديد باسم "${title}" وإدراج النص المحدد داخله في Google Docs.`,
      confirmLabel: "إنشاء المستند",
      onConfirm: async () => {
        setDocsBusy(true);
        try {
          const created = await createLabGoogleDoc(title, newDocBody);
          setDocUrlOrId(created.documentId);
          setDocPreview({
            documentId: created.documentId,
            title: created.title,
            excerpt: newDocBody,
            url: created.url,
          });
          setStatusMessage(`تم إنشاء المستند "${created.title}" بنجاح.`);
          await saveLinkToFirestore("docs", created.documentId, created.title, created.url);
        } finally {
          setDocsBusy(false);
        }
      },
    });
  };

  // --- Handlers: Slides ---
  const handlePreviewSlide = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const id = extractGoogleResourceId(slideUrlOrId, "slides");
    if (!id) {
      setErrorBanner({ message: "يرجى إدخال رابط Google Slides صالح أو معرّف العرض التقديمي." });
      return;
    }
    setSlidesBusy(true);
    try {
      const preview = await getPresentationPreview(id);
      setSlidePreview(preview);
      setStatusMessage(`تم تحميل العرض "${preview.title}" (${preview.slideCount} شريحة).`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setSlidesBusy(false);
    }
  };

  const requestCreateSlide = () => {
    const title = newSlideTitle.trim();
    if (!title) {
      setErrorBanner({ message: "عنوان العرض التقديمي مطلوب." });
      return;
    }
    setConfirmDialog({
      title: "تأكيد إنشاء عرض في Google Slides",
      description: `سيتم إنشاء عرض تقديمي جديد باسم "${title}" في حساب Google Slides الخاص بك.`,
      confirmLabel: "إنشاء العرض",
      onConfirm: async () => {
        setSlidesBusy(true);
        try {
          const created = await createLabPresentation(title, newSlideSubtitle);
          setSlideUrlOrId(created.presentationId);
          setSlidePreview(created);
          setStatusMessage(`تم إنشاء العرض التقديمي "${created.title}" بنجاح.`);
          await saveLinkToFirestore("slides", created.presentationId, created.title, created.url);
        } finally {
          setSlidesBusy(false);
        }
      },
    });
  };

  // --- Handlers: Tasks ---
  const handleLoadTasks = async (overrideListId?: string) => {
    clearFeedback();
    setTasksBusy(true);
    try {
      const lists = await listGoogleTaskLists();
      setTaskLists(lists);
      const activeListId = overrideListId || selectedTaskListId || lists[0]?.id || "";
      setSelectedTaskListId(activeListId);
      if (activeListId) {
        const items = await listGoogleTasks(activeListId);
        setTasks(items);
        setStatusMessage(`تم تحميل ${items.length} مهمة من Google Tasks.`);
      } else {
        setTasks([]);
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setTasksBusy(false);
    }
  };

  const requestCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const title = newTaskTitle.trim();
    if (!title) {
      setErrorBanner({ message: "عنوان المهمة مطلوب." });
      return;
    }
    const targetList = selectedTaskListId || "@default";
    setConfirmDialog({
      title: "تأكيد إضافة مهمة إلى Google Tasks",
      description: `سيتم إضافة المهمة "${title}" إلى قائمة مهامك في Google Tasks.`,
      confirmLabel: "إضافة المهمة",
      onConfirm: async () => {
        setTasksBusy(true);
        try {
          const created = await createGoogleTask(targetList, {
            title,
            notes: newTaskNotes.trim() || undefined,
          });
          setTasks((prev) => [created, ...prev]);
          setNewTaskTitle("");
          setNewTaskNotes("");
          setStatusMessage(`تمت إضافة المهمة "${created.title}".`);
        } finally {
          setTasksBusy(false);
        }
      },
    });
  };

  const requestToggleTask = (task: GoogleTaskItem) => {
    const targetList = selectedTaskListId || "@default";
    const nextActionLabel = task.status === "completed" ? "إعادة فتح" : "إكمال";
    setConfirmDialog({
      title: `تأكيد ${nextActionLabel} المهمة`,
      description: `سيتم تحديث حالة المهمة "${task.title}" في Google Tasks.`,
      confirmLabel: "تأكيد التحديث",
      onConfirm: async () => {
        const updated = await toggleGoogleTaskStatus(targetList, task);
        setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        setStatusMessage(`تم تحديث حالة المهمة "${updated.title}".`);
      },
    });
  };

  const requestDeleteTask = (task: GoogleTaskItem) => {
    const targetList = selectedTaskListId || "@default";
    setConfirmDialog({
      title: "تأكيد حذف مهمة من Google Tasks",
      description: `هل أنت متأكد من حذف المهمة "${task.title}" نهائياً من Google Tasks؟`,
      confirmLabel: "حذف المهمة",
      destructive: true,
      onConfirm: async () => {
        await deleteGoogleTask(targetList, task.id);
        setTasks((prev) => prev.filter((t) => t.id !== task.id));
        setStatusMessage(`تم حذف المهمة "${task.title}".`);
      },
    });
  };

  // --- Handlers: Forms ---
  const handleInspectForm = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const id = extractGoogleResourceId(formUrlOrId, "forms");
    if (!id) {
      setErrorBanner({ message: "يرجى إدخال رابط Google Forms صالح أو معرّف النموذج." });
      return;
    }
    setFormsBusy(true);
    try {
      const info = await getGoogleFormAndResponses(id);
      setFormPreview(info);
      setStatusMessage(`تم فحص النموذج "${info.title}" (${info.responseCount} استجابة).`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setFormsBusy(false);
    }
  };

  const requestCreateForm = () => {
    const title = newFormTitle.trim();
    if (!title) {
      setErrorBanner({ message: "عنوان النموذج مطلوب." });
      return;
    }
    setConfirmDialog({
      title: "تأكيد إنشاء نموذج في Google Forms",
      description: `سيتم إنشاء نموذج جديد باسم "${title}" في Google Forms.`,
      confirmLabel: "إنشاء النموذج",
      onConfirm: async () => {
        setFormsBusy(true);
        try {
          const created = await createLabGoogleForm(title);
          setFormUrlOrId(created.formId);
          setFormPreview({
            formId: created.formId,
            title: created.title,
            questionCount: 0,
            responseCount: 0,
            responderUri: created.responderUri,
            editUrl: created.editUrl,
          });
          setStatusMessage(`تم إنشاء النموذج "${created.title}" بنجاح.`);
          await saveLinkToFirestore("forms", created.formId, created.title, created.editUrl);
        } finally {
          setFormsBusy(false);
        }
      },
    });
  };

  // --- Handlers: Contacts ---
  const handleLoadContacts = async () => {
    clearFeedback();
    setContactsBusy(true);
    try {
      const list = await listGoogleContacts(50);
      setContacts(list);
      setStatusMessage(`تم تحميل ${list.length} جهة اتصال من Google Contacts.`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setContactsBusy(false);
    }
  };

  // --- Handlers: Picker ---
  const handleOpenPicker = async () => {
    clearFeedback();
    setPickerBusy(true);
    try {
      const picked = await openGoogleDrivePicker();
      if (picked) {
        setPickedFiles((prev) => [picked, ...prev.filter((f) => f.id !== picked.id)]);
        setStatusMessage(`تم اختيار الملف "${picked.name}" عبر Google Picker.`);
        if (picked.url.startsWith("https://") && picked.url.includes(".google.com/")) {
          await saveLinkToFirestore("drive", picked.id, picked.name, picked.url, picked.mimeType);
        }
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setPickerBusy(false);
    }
  };

  // --- Handlers: Chat ---
  const handleLoadChatSpaces = async () => {
    clearFeedback();
    setChatBusy(true);
    try {
      const spaces = await listGoogleChatSpaces();
      setChatSpaces(spaces);
      if (spaces[0]?.name) setSelectedSpace(spaces[0].name);
      setStatusMessage(`تم تحميل ${spaces.length} مساحة من Google Chat.`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setChatBusy(false);
    }
  };

  const requestSendChatMessage = (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const text = chatMessageText.trim();
    if (!selectedSpace || !text) {
      setErrorBanner({ message: "يرجى اختيار مساحة Google Chat وكتابة نص الرسالة." });
      return;
    }
    setConfirmDialog({
      title: "تأكيد إرسال رسالة إلى Google Chat",
      description: `سيتم نشر الرسالة التالية في المساحة المحددة (${selectedSpace}): "${text.slice(0, 120)}"`,
      confirmLabel: "إرسال الرسالة",
      onConfirm: async () => {
        setChatBusy(true);
        try {
          await sendGoogleChatMessage(selectedSpace, text);
          setChatMessageText("");
          setStatusMessage("تم إرسال الرسالة إلى مساحة Google Chat بنجاح.");
        } finally {
          setChatBusy(false);
        }
      },
    });
  };

  // --- Handlers: Firestore Lab Notes ---
  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const validated = validateLabNoteInput({
      title: noteTitle,
      content: noteContent,
      category: noteCategory,
      pinned: notePinned,
    });
    if (!validated.ok || !validated.value) {
      setErrorBanner({ message: validated.error || "يرجى استكمال بيانات الملاحظة." });
      return;
    }
    if (!firebaseUser) {
      setErrorBanner({ message: "يرجى تسجيل الدخول بحساب Google أولاً لحفظ الملاحظات في Firestore." });
      return;
    }
    setNoteBusy(true);
    try {
      if (editingNoteId) {
        await updateLabNote(editingNoteId, validated.value);
        setEditingNoteId(null);
        setStatusMessage("تم تحديث الملاحظة في Cloud Firestore.");
      } else {
        await createLabNote(firebaseUser.uid, validated.value);
        setStatusMessage("تم حفظ الملاحظة الجديدة في Cloud Firestore.");
      }
      setNoteTitle("");
      setNoteContent("");
      setNotePinned(false);
    } catch (err) {
      handleApiError(err);
    } finally {
      setNoteBusy(false);
    }
  };

  const requestArchiveNote = (note: LabNoteRecord) => {
    setConfirmDialog({
      title: "تأكيد أرشفة الملاحظة (حالة نهائية)",
      description: `سيتم أرشفة الملاحظة "${note.title}" وإغلاقها ضد التعديل غير الإداري في Cloud Firestore.`,
      confirmLabel: "تأكيد الأرشفة",
      onConfirm: async () => {
        await archiveLabNote(note.id);
        setStatusMessage(`تمت أرشفة الملاحظة "${note.title}".`);
      },
    });
  };

  const requestDeleteNote = (note: LabNoteRecord) => {
    setConfirmDialog({
      title: "تأكيد حذف الملاحظة من Firestore",
      description: `هل أنت متأكد من حذف الملاحظة "${note.title}" نهائياً من قاعدة البيانات السحابية؟`,
      confirmLabel: "حذف نهائي",
      destructive: true,
      onConfirm: async () => {
        await deleteLabNote(note.id);
        setStatusMessage(`تم حذف الملاحظة "${note.title}".`);
      },
    });
  };

  const requestDeleteLink = (link: WorkspaceLinkRecord) => {
    setConfirmDialog({
      title: "تأكيد إزالة الرابط المحفوظ",
      description: `سيتم إزالة الرابط "${link.title}" من قائمة روابط Cloud Firestore (لن يُحذف الملف الأصلي من Google Drive).`,
      confirmLabel: "إزالة الرابط",
      destructive: true,
      onConfirm: async () => {
        await deleteWorkspaceLink(link.id);
        setStatusMessage(`تمت إزالة الرابط "${link.title}".`);
      },
    });
  };

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        (c.organization && c.organization.toLowerCase().includes(q))
    );
  }, [contacts, contactSearch]);

  const needsGoogleAuth = !hasOAuthToken;

  return (
    <div dir="rtl" className="theme-adaptive-workspace max-w-7xl mx-auto w-full px-4 sm:px-6 py-6 pb-20 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            مركز تكامل Google Workspace و Cloud Firestore
          </h1>
          <p className="text-sm text-slate-600">
            ربط مباشر مع Sheets و Calendar و Docs و Slides و Tasks و Forms و Contacts و Google Picker و Chat، مع مزامنة فورية لملاحظات المختبر في Firestore.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!firebaseUser || needsGoogleAuth ? (
            <GoogleSignInButton onClick={handleSignIn} loading={signingIn} />
          ) : (
            <div className="flex items-center gap-3 bg-white border border-slate-200 rounded-lg px-3 py-2">
              <div className="text-xs text-slate-700">
                <div className="font-bold text-slate-900">
                  {firebaseUser.displayName || "حساب Google متصل"}
                </div>
                <div className="text-[11px] text-slate-500">
                  <bdi dir="ltr">{firebaseUser.email}</bdi>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>خروج</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sub-navigation bar */}
      <div
        role="tablist"
        aria-label="خدمات Google Workspace"
        className="flex flex-wrap items-center gap-1 p-1.5 bg-slate-100 rounded-xl max-w-full"
      >
        {SERVICE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                clearFeedback();
                setSubTab(tab.id);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Feedback Alerts */}
      {statusMessage && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-xs font-medium flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 text-red-900 rounded-xl px-4 py-3 text-xs space-y-1.5"
        >
          <p className="font-semibold">{errorBanner.message}</p>
          {errorBanner.chatConsoleUrl && (
            <a
              href={errorBanner.chatConsoleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline font-bold text-red-950 hover:text-red-700"
            >
              <span>فتح صفحة إعداد Google Chat App في Google Cloud Console</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      )}

      {/* Auth prompt callout when signed out on Workspace API tabs */}
      {needsGoogleAuth && subTab !== "notes" && subTab !== "drive" && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-slate-900">
              تسجيل الدخول بحساب Google مطلوب لهذه الخدمة
            </h2>
            <p className="text-xs text-slate-600">
              يُحفظ رمز الوصول في الذاكرة المؤقتة فقط ولا يُخزّن محلياً؛ جميع عمليات التعديل أو الإنشاء تطلب تأكيدك الصريح أولاً.
            </p>
          </div>
          <GoogleSignInButton onClick={handleSignIn} loading={signingIn} />
        </div>
      )}

      {/* ---------------- DRIVE EXPORT & ANTIGRAVITY SHARE TAB ---------------- */}
      {subTab === "drive" && (
        <AntigravityDrivePanel
          hasGoogleAuth={!needsGoogleAuth}
          onRequestGoogleSignIn={handleSignIn}
          onSaveFirestoreLink={firebaseUser ? saveLinkToFirestore : undefined}
          onSuccess={(msg) => {
            clearFeedback();
            setStatusMessage(msg);
          }}
          onError={(msg) => {
            clearFeedback();
            setErrorBanner({ message: msg });
          }}
        />
      )}

      {/* ---------------- SHEETS TAB ---------------- */}
      {subTab === "sheets" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">إنشاء جدول بيانات مختبري جديد</h2>
            <div className="space-y-1">
              <label htmlFor="new-sheet-title" className="block text-xs font-semibold text-slate-700">
                اسم الجدول في Google Sheets
              </label>
              <input
                id="new-sheet-title"
                type="text"
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs text-slate-900"
              />
            </div>
            <div className="space-y-2">
              <button
                type="button"
                disabled={sheetsBusy}
                onClick={requestExportInventoryAuditSheet}
                className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {sheetsBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
                <span>تصدير جرد المخزون للتدقيق والتقارير (3 أوراق)</span>
              </button>

              <button
                type="button"
                disabled={sheetsBusy}
                onClick={requestCreateLabSheet}
                className="w-full h-9 inline-flex items-center justify-center gap-2 rounded-lg border border-sky-700 bg-sky-50 hover:bg-sky-100 text-sky-900 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {sheetsBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>إنشاء جدول ملخص مختبري سريع</span>
              </button>
            </div>

            <hr className="border-slate-200" />

            <form onSubmit={handleInspectSheet} className="space-y-3">
              <h3 className="text-xs font-bold text-slate-900">قراءة جدول Google Sheets موجود</h3>
              <label htmlFor="inspect-sheet-id" className="sr-only">
                رابط أو معرف Google Sheets
              </label>
              <input
                id="inspect-sheet-id"
                type="text"
                dir="ltr"
                value={sheetUrlOrId}
                onChange={(e) => setSheetUrlOrId(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs font-mono text-slate-900"
              />
              <button
                type="submit"
                disabled={sheetsBusy}
                className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 cursor-pointer"
              >
                قراءة الأوراق والبيانات
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                {sheetMeta ? sheetMeta.title : "معاينة بيانات Google Sheets"}
              </h2>
              {sheetMeta && (
                <a
                  href={sheetMeta.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline"
                >
                  <span>فتح في Google Sheets</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>

            {sheetMeta && sheetMeta.sheets.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {sheetMeta.sheets.map((s) => (
                  <button
                    key={s.sheetId}
                    type="button"
                    onClick={() => void handleSelectSheetTab(s.title)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                      selectedSheetTitle === s.title
                        ? "bg-sky-700 text-white border-sky-700"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {s.title}
                  </button>
                ))}
              </div>
            )}

            {sheetRows.length === 0 ? (
              <p className="text-xs text-slate-500 py-6">
                أدخل رابط جدول بيانات أو أنشئ جدولاً جديداً لعرض الأوراق والصفوف هنا (يتم اكتشاف أسماء الأوراق تلقائياً من البيانات الوصفية).
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-300 dark:border-slate-700 rounded-lg">
                <table className="w-full text-xs text-right border-collapse">
                  <thead className="bg-slate-200/90 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-700">
                    <tr>
                      {sheetRows[0].map((cell, i) => (
                        <th key={i} className="px-3 py-2.5 font-extrabold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {cell}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80">
                    {sheetRows.slice(1).map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="bg-white dark:bg-slate-900 even:bg-slate-50/90 dark:even:bg-slate-800/45 hover:bg-sky-50/80 dark:hover:bg-sky-950/45 transition-colors"
                      >
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-2.5 text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- CALENDAR TAB ---------------- */}
      {subTab === "calendar" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={requestCreateCalendarEvent}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-slate-900">جدولة معايرة أو تدقيق في Google Calendar</h2>
            <div className="space-y-1">
              <label htmlFor="cal-summary" className="block text-xs font-semibold text-slate-700">
                عنوان الحدث
              </label>
              <input
                id="cal-summary"
                type="text"
                value={calSummary}
                onChange={(e) => setCalSummary(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="cal-location" className="block text-xs font-semibold text-slate-700">
                الموقع / القسم
              </label>
              <input
                id="cal-location"
                type="text"
                value={calLocation}
                onChange={(e) => setCalLocation(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-900"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="cal-start" className="block text-xs font-semibold text-slate-700">
                  البداية
                </label>
                <input
                  id="cal-start"
                  type="datetime-local"
                  value={calStart}
                  onChange={(e) => setCalStart(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="cal-end" className="block text-xs font-semibold text-slate-700">
                  النهاية
                </label>
                <input
                  id="cal-end"
                  type="datetime-local"
                  value={calEnd}
                  onChange={(e) => setCalEnd(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs tabular-nums"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="cal-desc" className="block text-xs font-semibold text-slate-700">
                وصف إضافي
              </label>
              <textarea
                id="cal-desc"
                rows={2}
                value={calDesc}
                onChange={(e) => setCalDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={calendarBusy}
              className="w-full h-10 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer"
            >
              إضافة الحدث إلى التقويم
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">الأحداث القادمة في Google Calendar</h2>
              <button
                type="button"
                disabled={calendarBusy}
                onClick={() => void handleLoadCalendarEvents()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${calendarBusy ? "animate-spin" : ""}`} />
                <span>تحديث الجدول</span>
              </button>
            </div>

            {calendarEvents.length === 0 ? (
              <p className="text-xs text-slate-500 py-6">
                اضغط "تحديث الجدول" لجلب المواعيد القادمة من تقويم Google الخاص بك.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {calendarEvents.map((ev) => (
                  <li key={ev.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-bold text-slate-900">{ev.summary || "حدث بدون عنوان"}</div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                        <bdi dir="ltr" className="tabular-nums">
                          {ev.start?.dateTime || ev.start?.date || ""}
                        </bdi>
                        {ev.location && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{ev.location}</span>
                          </>
                        )}
                      </div>
                    </div>
                    {ev.htmlLink && (
                      <a
                        href={ev.htmlLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-sky-700 hover:underline shrink-0"
                      >
                        فتح
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* ---------------- DOCS TAB ---------------- */}
      {subTab === "docs" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">إنشاء مستند SOP / تدقيق في Google Docs</h2>
            <div className="space-y-1">
              <label htmlFor="new-doc-title" className="block text-xs font-semibold text-slate-700">
                عنوان المستند
              </label>
              <input
                id="new-doc-title"
                type="text"
                value={newDocTitle}
                onChange={(e) => setNewDocTitle(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="new-doc-body" className="block text-xs font-semibold text-slate-700">
                المحتوى الابتدائي
              </label>
              <textarea
                id="new-doc-body"
                rows={4}
                value={newDocBody}
                onChange={(e) => setNewDocBody(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <button
              type="button"
              disabled={docsBusy}
              onClick={requestCreateDoc}
              className="w-full h-10 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer"
            >
              إنشاء في Google Docs
            </button>

            <hr className="border-slate-200" />

            <form onSubmit={handlePreviewDoc} className="space-y-2.5">
              <label htmlFor="inspect-doc-id" className="block text-xs font-bold text-slate-900">
                قراءة مستند Google Docs موجود
              </label>
              <input
                id="inspect-doc-id"
                type="text"
                dir="ltr"
                value={docUrlOrId}
                onChange={(e) => setDocUrlOrId(e.target.value)}
                placeholder="https://docs.google.com/document/d/..."
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={docsBusy}
                className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
              >
                معاينة النص
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                {docPreview ? docPreview.title : "معاينة Google Docs"}
              </h2>
              {docPreview && (
                <a
                  href={docPreview.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline"
                >
                  <span>تحرير في Google Docs</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
            <pre className="whitespace-pre-wrap text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-4 min-h-48 font-sans leading-relaxed">
              {docPreview ? docPreview.excerpt : "أنشئ مستنداً جديداً أو أدخل رابط مستند لمعاينة فقراته هنا."}
            </pre>
          </div>
        </div>
      )}

      {/* ---------------- SLIDES TAB ---------------- */}
      {subTab === "slides" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">إنشاء عرض تقديمي في Google Slides</h2>
            <div className="space-y-1">
              <label htmlFor="new-slide-title" className="block text-xs font-semibold text-slate-700">
                عنوان العرض
              </label>
              <input
                id="new-slide-title"
                type="text"
                value={newSlideTitle}
                onChange={(e) => setNewSlideTitle(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="new-slide-sub" className="block text-xs font-semibold text-slate-700">
                العنوان الفرعي للشريحة الأولى
              </label>
              <input
                id="new-slide-sub"
                type="text"
                value={newSlideSubtitle}
                onChange={(e) => setNewSlideSubtitle(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <button
              type="button"
              disabled={slidesBusy}
              onClick={requestCreateSlide}
              className="w-full h-10 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer"
            >
              إنشاء في Google Slides
            </button>

            <hr className="border-slate-200" />

            <form onSubmit={handlePreviewSlide} className="space-y-2.5">
              <label htmlFor="inspect-slide-id" className="block text-xs font-bold text-slate-900">
                فحص عرض Google Slides موجود
              </label>
              <input
                id="inspect-slide-id"
                type="text"
                dir="ltr"
                value={slideUrlOrId}
                onChange={(e) => setSlideUrlOrId(e.target.value)}
                placeholder="https://docs.google.com/presentation/d/..."
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={slidesBusy}
                className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
              >
                جلب تفاصيل العرض
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">تفاصيل العرض التقديمي</h2>
            {slidePreview ? (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="text-sm font-bold text-slate-900">{slidePreview.title}</div>
                <div className="text-slate-600">
                  عدد الشرائح: <span className="tabular-nums font-bold">{slidePreview.slideCount}</span>
                </div>
                <a
                  href={slidePreview.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline pt-1"
                >
                  <span>فتح العرض في Google Slides</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-6">
                أنشئ عرضاً تقديمياً جديداً لمراجعة مؤشرات الجودة أو الصق رابط عرض موجود لفحصه.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ---------------- TASKS TAB ---------------- */}
      {subTab === "tasks" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={requestCreateTask}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-slate-900">إضافة مهمة CAPA / صيانة إلى Google Tasks</h2>
            {taskLists.length > 0 && (
              <div className="space-y-1">
                <label htmlFor="task-list-select" className="block text-xs font-semibold text-slate-700">
                  قائمة المهام
                </label>
                <select
                  id="task-list-select"
                  value={selectedTaskListId}
                  onChange={(e) => void handleLoadTasks(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  {taskLists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="space-y-1">
              <label htmlFor="new-task-title" className="block text-xs font-semibold text-slate-700">
                عنوان المهمة
              </label>
              <input
                id="new-task-title"
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="مثال: مراجعة تقرير EQA وإغلاق CAPA رقم 14"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="new-task-notes" className="block text-xs font-semibold text-slate-700">
                تفاصيل إضافية
              </label>
              <textarea
                id="new-task-notes"
                rows={2}
                value={newTaskNotes}
                onChange={(e) => setNewTaskNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={tasksBusy}
              className="w-full h-10 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer"
            >
              إضافة المهمة
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">مهام Google Tasks</h2>
              <button
                type="button"
                disabled={tasksBusy}
                onClick={() => void handleLoadTasks()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${tasksBusy ? "animate-spin" : ""}`} />
                <span>جلب المهام</span>
              </button>
            </div>

            {tasks.length === 0 ? (
              <p className="text-xs text-slate-500 py-6">
                اضغط "جلب المهام" لعرض قوائم مهام Google Tasks وإدارتها.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {tasks.map((task) => (
                  <li key={task.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-semibold ${
                          task.status === "completed" ? "line-through text-slate-400" : "text-slate-900"
                        }`}
                      >
                        {task.title}
                      </div>
                      {task.notes && <p className="text-[11px] text-slate-500 mt-0.5">{task.notes}</p>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => requestToggleTask(task)}
                        className="px-2.5 py-1 rounded border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {task.status === "completed" ? "إعادة فتح" : "إكمال"}
                      </button>
                      <button
                        type="button"
                        aria-label={`حذف المهمة ${task.title}`}
                        onClick={() => requestDeleteTask(task)}
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* ---------------- FORMS TAB ---------------- */}
      {subTab === "forms" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">إنشاء نموذج تدقيق في Google Forms</h2>
            <div className="space-y-1">
              <label htmlFor="new-form-title" className="block text-xs font-semibold text-slate-700">
                عنوان النموذج
              </label>
              <input
                id="new-form-title"
                type="text"
                value={newFormTitle}
                onChange={(e) => setNewFormTitle(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <button
              type="button"
              disabled={formsBusy}
              onClick={requestCreateForm}
              className="w-full h-10 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer"
            >
              إنشاء في Google Forms
            </button>

            <hr className="border-slate-200" />

            <form onSubmit={handleInspectForm} className="space-y-2.5">
              <label htmlFor="inspect-form-id" className="block text-xs font-bold text-slate-900">
                فحص نموذج واستجابات Google Forms
              </label>
              <input
                id="inspect-form-id"
                type="text"
                dir="ltr"
                value={formUrlOrId}
                onChange={(e) => setFormUrlOrId(e.target.value)}
                placeholder="https://docs.google.com/forms/d/..."
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={formsBusy}
                className="w-full h-9 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
              >
                عرض ملخص الاستجابات
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">ملخص النموذج والاستجابات</h2>
            {formPreview ? (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="text-sm font-bold text-slate-900">{formPreview.title}</div>
                <div className="flex flex-wrap items-center gap-3 text-slate-600">
                  <span>
                    الأسئلة: <strong className="tabular-nums">{formPreview.questionCount}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    الاستجابات: <strong className="tabular-nums">{formPreview.responseCount}</strong>
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 pt-1">
                  <a
                    href={formPreview.editUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
                  >
                    <span>تحرير النموذج</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                  <a
                    href={formPreview.responderUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:underline"
                  >
                    <span>رابط التعبئة</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-6">
                أنشئ نموذج تدقيق جديداً أو الصق رابط نموذج موجود لقراءة عدد الأسئلة والاستجابات.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ---------------- CONTACTS TAB ---------------- */}
      {subTab === "contacts" && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">دليل جهات الاتصال (Google Contacts)</h2>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  aria-label="بحث في جهات الاتصال"
                  value={contactSearch}
                  onChange={(e) => setContactSearch(e.target.value)}
                  placeholder="بحث بالاسم أو البريد..."
                  className="h-9 pr-8 pl-3 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={contactsBusy}
                onClick={() => void handleLoadContacts()}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${contactsBusy ? "animate-spin" : ""}`} />
                <span>جلب جهات الاتصال</span>
              </button>
            </div>
          </div>

          {filteredContacts.length === 0 ? (
            <p className="text-xs text-slate-500 py-6">
              اضغط "جلب جهات الاتصال" لعرض أطباء الطوارئ وموظفي المختبر من Google Contacts.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-300 dark:border-slate-700 rounded-lg">
              <table className="w-full text-xs text-right border-collapse">
                <thead className="bg-slate-200/90 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-700">
                  <tr>
                    <th className="px-3 py-2.5 font-extrabold text-slate-900 dark:text-slate-100">الاسم</th>
                    <th className="px-3 py-2.5 font-extrabold text-slate-900 dark:text-slate-100">البريد الإلكتروني</th>
                    <th className="px-3 py-2.5 font-extrabold text-slate-900 dark:text-slate-100">الهاتف</th>
                    <th className="px-3 py-2.5 font-extrabold text-slate-900 dark:text-slate-100">الجهة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80">
                  {filteredContacts.map((c) => (
                    <tr
                      key={c.resourceName}
                      className="bg-white dark:bg-slate-900 even:bg-slate-50/90 dark:even:bg-slate-800/45 hover:bg-sky-50/80 dark:hover:bg-sky-950/45 transition-colors"
                    >
                      <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-slate-100">{c.name}</td>
                      <td className="px-3 py-2.5 text-slate-800 dark:text-slate-200">
                        {c.email ? <bdi dir="ltr">{c.email}</bdi> : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-slate-800 dark:text-slate-200">
                        {c.phone ? (
                          <bdi dir="ltr" className="font-mono tabular-nums">
                            {c.phone}
                          </bdi>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">{c.organization || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ---------------- PICKER TAB ---------------- */}
      {subTab === "picker" && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="text-sm font-bold text-slate-900">اختيار ملفات المختبر عبر Google Picker</h2>
              <p className="text-xs text-slate-600">
                افتح نافذة Google Picker الرسمية لاختيار ملفات Drive و Docs و Sheets وإضافتها تلقائياً إلى روابط Cloud Firestore.
              </p>
            </div>
            <button
              type="button"
              disabled={pickerBusy}
              onClick={() => void handleOpenPicker()}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              {pickerBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderOpen className="w-4 h-4" />}
              <span>فتح Google Picker</span>
            </button>
          </div>

          {pickedFiles.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              لم يتم اختيار ملفات بعد في هذه الجلسة. اضغط "فتح Google Picker" لتحديد ملفاتك من Google Drive.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {pickedFiles.map((file) => (
                <li key={file.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{file.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">{file.mimeType}</div>
                  </div>
                  <a
                    href={file.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline shrink-0"
                  >
                    <span>فتح الملف</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* ---------------- CHAT TAB ---------------- */}
      {subTab === "chat" && (
        <div className="space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-950 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <Info className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>متطلبات Google Chat API</span>
            </div>
            <p className="leading-relaxed">
              يتطلب الاتصال بـ Google Chat حساب <strong>Google Workspace (أعمال أو مؤسسات)</strong> (حسابات <bdi dir="ltr">@gmail.com</bdi> الشخصية غير مدعومة)، بالإضافة إلى إعداد تطبيق Google Chat لمرة واحدة في Google Cloud Console.
            </p>
            <a
              href={GOOGLE_CHAT_CONSOLE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline font-semibold text-amber-950 hover:text-amber-800"
            >
              <span>إعداد تطبيق Google Chat في Google Cloud Console</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">مساحات Google Chat</h2>
                <button
                  type="button"
                  disabled={chatBusy}
                  onClick={() => void handleLoadChatSpaces()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${chatBusy ? "animate-spin" : ""}`} />
                  <span>جلب المساحات</span>
                </button>
              </div>
              {chatSpaces.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  اضغط "جلب المساحات" لعرض غرف المحادثة المرتبطة بحساب Google Workspace.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {chatSpaces.map((sp) => (
                    <li key={sp.name}>
                      <button
                        type="button"
                        onClick={() => setSelectedSpace(sp.name)}
                        className={`w-full text-right px-3 py-2.5 text-xs rounded-lg cursor-pointer ${
                          selectedSpace === sp.name
                            ? "bg-sky-50 text-sky-900 font-bold"
                            : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <div>{sp.displayName || sp.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{sp.name}</div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <form
              onSubmit={requestSendChatMessage}
              className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3"
            >
              <h2 className="text-sm font-bold text-slate-900">إرسال تنبيه مخبري عبر Google Chat</h2>
              <div className="space-y-1">
                <label htmlFor="chat-space-input" className="block text-xs font-semibold text-slate-700">
                  معرف المساحة (Space)
                </label>
                <input
                  id="chat-space-input"
                  type="text"
                  dir="ltr"
                  value={selectedSpace}
                  onChange={(e) => setSelectedSpace(e.target.value)}
                  placeholder="spaces/AAAAAAAAAAA"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="chat-msg-input" className="block text-xs font-semibold text-slate-700">
                  نص التنبيه
                </label>
                <textarea
                  id="chat-msg-input"
                  rows={3}
                  value={chatMessageText}
                  onChange={(e) => setChatMessageText(e.target.value)}
                  placeholder="مثال: تم الانتهاء من معايرة أجهزة الطوارئ وتحديث تقرير الجودة."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={chatBusy}
                className="h-10 px-5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer"
              >
                إرسال إلى Google Chat
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ---------------- FIRESTORE NOTES & SAVED LINKS TAB ---------------- */}
      {subTab === "notes" && (
        <div className="space-y-5">
          <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-700 leading-relaxed">
            <strong>ملاحظة حول Google Keep:</strong> واجهة Google Keep API مخصصة لمديري مؤسسات Google Workspace عبر Domain-Wide Delegation فقط ولا تدعم تسجيل الدخول المباشر للحسابات الفردية؛ لذلك يوفر TechnoLab نظام <strong>ملاحظات المختبر السحابية</strong> بمزامنة فورية عبر <strong>Cloud Firestore</strong> كبديل آمن ومعتمد.
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Create / Edit Note Form */}
            <form
              onSubmit={handleSaveNote}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  {editingNoteId ? "تعديل ملاحظة مخبرية" : "إضافة ملاحظة سحابية (Firestore)"}
                </h2>
                {editingNoteId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNoteId(null);
                      setNoteTitle("");
                      setNoteContent("");
                      setNotePinned(false);
                    }}
                    className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    إلغاء التعديل
                  </button>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="fs-note-title" className="block text-xs font-semibold text-slate-700">
                  العنوان
                </label>
                <input
                  id="fs-note-title"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.NOTE_TITLE_MAX}
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="مثال: تسليم شفت المساء — كواشف الكيمياء"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="fs-note-cat" className="block text-xs font-semibold text-slate-700">
                  التصنيف
                </label>
                <select
                  id="fs-note-cat"
                  value={noteCategory}
                  onChange={(e) => setNoteCategory(e.target.value as LabNoteCategory)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  {Object.entries(NOTE_CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="fs-note-content" className="block text-xs font-semibold text-slate-700">
                  التفاصيل
                </label>
                <textarea
                  id="fs-note-content"
                  rows={4}
                  maxLength={BLUEPRINT_LIMITS.NOTE_CONTENT_MAX}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="اكتب ملاحظات تسليم الشفت أو متابعة إجراءات CAPA..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notePinned}
                  onChange={(e) => setNotePinned(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>تثبيت الملاحظة في الأعلى</span>
              </label>

              <button
                type="submit"
                disabled={noteBusy}
                className="w-full h-10 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {noteBusy ? "جاري الحفظ..." : editingNoteId ? "حفظ التعديلات" : "حفظ في Cloud Firestore"}
              </button>
            </form>

            {/* Real-time Notes & Saved Workspace Links */}
            <div className="lg:col-span-7 space-y-5">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">ملاحظات المختبر المتزامنة</h2>
                  <span className="text-xs text-slate-500 tabular-nums">{labNotes.length}</span>
                </div>

                {!firebaseUser ? (
                  <div className="space-y-3 py-3 text-xs text-slate-600">
                    <p>سجّل الدخول بحساب Google لعرض ومزامنة ملاحظاتك السحابية في Cloud Firestore.</p>
                    <GoogleSignInButton onClick={handleSignIn} loading={signingIn} />
                  </div>
                ) : labNotes.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">
                    لا توجد ملاحظات محفوظة بعد. أضف أول ملاحظة شفت أو QC من النموذج المقابل.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {labNotes.map((note) => (
                      <li key={note.id} className="py-3 space-y-1.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {note.pinned && (
                                <Pin className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                              )}
                              <span className="text-xs font-bold text-slate-900">{note.title}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                              <span>{NOTE_CATEGORY_LABELS[note.category]}</span>
                              <span aria-hidden="true">·</span>
                              <span className={note.status === "archived" ? "text-amber-700" : "text-emerald-700"}>
                                {note.status === "archived" ? "مؤرشفة (مغلقة)" : "مفتوحة"}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {note.status === "open" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingNoteId(note.id);
                                    setNoteTitle(note.title);
                                    setNoteContent(note.content);
                                    setNoteCategory(note.category);
                                    setNotePinned(note.pinned);
                                  }}
                                  className="px-2 py-1 text-[11px] font-semibold text-slate-700 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                                >
                                  تعديل
                                </button>
                                <button
                                  type="button"
                                  aria-label={`أرشفة الملاحظة ${note.title}`}
                                  onClick={() => requestArchiveNote(note)}
                                  className="p-1.5 text-slate-500 hover:text-amber-700 cursor-pointer"
                                >
                                  <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              aria-label={`حذف الملاحظة ${note.title}`}
                              onClick={() => requestDeleteNote(note)}
                              className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                          {note.content}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">
                    روابط Google Workspace المحفوظة (Firestore)
                  </h2>
                  <span className="text-xs text-slate-500 tabular-nums">{workspaceLinks.length}</span>
                </div>
                {workspaceLinks.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">
                    عند إنشاء جدول Sheets أو مستند Docs أو عرض Slides أو اختيار ملف بـ Picker، يُحفظ رابطه هنا تلقائياً لسهولة الرجوع إليه.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {workspaceLinks.map((link) => (
                      <li key={link.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">{link.title}</div>
                          <div className="text-[11px] text-slate-500">
                            <bdi dir="ltr">{link.workspaceApp}</bdi>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline"
                          >
                            <span>فتح</span>
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            aria-label={`إزالة الرابط ${link.title}`}
                            onClick={() => requestDeleteLink(link)}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Dialog for all Workspace & Firestore mutations */}
      {confirmDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="workspace-confirm-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4">
            <h3 id="workspace-confirm-title" className="text-base font-bold text-slate-900">
              {confirmDialog.title}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">{confirmDialog.description}</p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void runConfirmed()}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold cursor-pointer ${
                  confirmDialog.destructive
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-sky-700 hover:bg-sky-800"
                }`}
              >
                {confirmBusy ? "جاري التنفيذ..." : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function GoogleWorkspaceHub() {
  return (
    <FirestoreErrorBoundary sectionLabel="مركز Google Workspace والتخزين السحابي">
      <GoogleWorkspaceHubInner />
    </FirestoreErrorBoundary>
  );
}
