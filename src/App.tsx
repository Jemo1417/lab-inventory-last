import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Lock, MessageSquare, ShieldAlert } from "lucide-react";
import { GeminiChatDrawer, type ChatRole } from "./components/GeminiChatDrawer";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { InventoryDashboard } from "./components/InventoryDashboard";
import { QualityKpisWorkspace } from "./components/QualityKpisWorkspace";
import { WelcomeOverlay } from "./components/WelcomeOverlay";
import { ThemeToggle } from "./components/ThemeToggle";
import { MobileBottomNav } from "./components/MobileBottomNav";
import {
  WORKSPACE_TAB_ITEMS,
  resolveInitialTabFromSearch,
  type WorkspaceTab,
} from "./lib/mobileNavigation";

const DevOpsPanel = lazy(() => import("./components/DevOpsPanel").then((m) => ({ default: m.DevOpsPanel })));
const AdminCommandCenter = lazy(() =>
  import("./components/AdminCommandCenter").then((m) => ({ default: m.AdminCommandCenter }))
);
const AdminReportsWorkspace = lazy(() =>
  import("./components/AdminReportsWorkspace").then((m) => ({ default: m.AdminReportsWorkspace }))
);
const LabNetworkMapWorkspace = lazy(() =>
  import("./components/LabNetworkMapWorkspace").then((m) => ({ default: m.LabNetworkMapWorkspace }))
);
const GoogleWorkspaceHub = lazy(() =>
  import("./components/GoogleWorkspaceHub").then((m) => ({ default: m.GoogleWorkspaceHub }))
);
const SettingsPanel = lazy(() => import("./components/SettingsPanel").then((m) => ({ default: m.SettingsPanel })));
const AiPredictiveLabWorkspace = lazy(() =>
  import("./components/AiPredictiveLabWorkspace").then((m) => ({ default: m.AiPredictiveLabWorkspace }))
);
import {
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  dispatchThemeChange,
  normalizeThemeMode,
  persistThemeMode,
  resolveInitialTheme,
  toggleThemeMode,
  type ThemeMode,
} from "./lib/themePreference";
import {
  getSafeLocalStorage,
  markWelcomeOverlaySeen,
  shouldShowWelcomeOverlay,
  type WelcomeFeatureTabId,
} from "./lib/welcomeOnboarding";
import type { EffectiveUserAccess } from "./lib/governanceCatalog";
import {
  getDriveConnectionInfo,
  initGoogleDriveAuth,
  signInGoogleOwnerForRecovery,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  uploadPdfBlobToLabDrive,
} from "./lib/googleDrive";
import {
  buildLabReportPdfFilename,
  renderComprehensiveReportToPdfBlob,
  type ComprehensivePdfReportPayload,
} from "./lib/pdfGenerator";

const TAB_ITEMS = WORKSPACE_TAB_ITEMS;

interface ActiveAuthSnapshot {
  authenticated: boolean;
  emp_id: string;
  name: string;
  role: string;
  isJamalAdmin: boolean;
}

function readStoredAuthSnapshot(): ActiveAuthSnapshot {
  try {
    const raw = window.sessionStorage.getItem("technolab_auth_session_v1");
    if (!raw) return { authenticated: false, emp_id: "", name: "", role: "guest", isJamalAdmin: false };
    const parsed = JSON.parse(raw) as { emp_id?: string; name?: string; role?: string };
    const empId = String(parsed?.emp_id || "").trim();
    return {
      authenticated: Boolean(empId),
      emp_id: empId,
      name: String(parsed?.name || "").trim(),
      role: String(parsed?.role || (empId === "32726" ? "admin" : "staff")).trim(),
      isJamalAdmin: empId === "32726",
    };
  } catch {
    return { authenticated: false, emp_id: "", name: "", role: "guest", isJamalAdmin: false };
  }
}

function readStoredAdminToken(): string {
  try {
    return window.sessionStorage.getItem("technolab_admin_token_v1") || "";
  } catch {
    return "";
  }
}

export default function App() {
  const isEmbeddedCriticalTrends =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("embed") === "critical-trends";

  if (isEmbeddedCriticalTrends) {
    return <QualityKpisWorkspace embeddedTrendsOnly />;
  }

  return <AppShell />;
}

function WorkspaceSuspenseFallback() {
  return (
    <div dir="rtl" className="flex-1 flex flex-col items-center justify-center gap-3 py-16 px-4 text-slate-600 dark:text-slate-300">
      <Loader2 className="w-7 h-7 text-sky-600 dark:text-sky-400 animate-spin" aria-hidden="true" />
      <p className="text-sm font-semibold">جاري تحميل الوحدة...</p>
    </div>
  );
}

function AppShell() {
  const initialTab: WorkspaceTab =
    typeof window !== "undefined"
      ? resolveInitialTabFromSearch(window.location.search)
      : "technolabs";

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [mobileMoreOpen, setMobileMoreOpen] = useState<boolean>(false);
  const [mountedTabs, setMountedTabs] = useState<Record<WorkspaceTab, boolean>>({
    technolabs: initialTab === "technolabs",
    inventory: initialTab === "inventory",
    lot: initialTab === "lot",
    kpi: initialTab === "kpi",
    reports: initialTab === "reports",
    maps: initialTab === "maps",
    workspace: initialTab === "workspace",
    aiPredictive: initialTab === "aiPredictive",
    settings: initialTab === "settings",
    adminDrive: initialTab === "adminDrive",
    devops: initialTab === "devops",
  });
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatRole, setChatRole] = useState<ChatRole>("quality");
  const [isGithubAuthenticated, setIsGithubAuthenticated] = useState<boolean>(false);
  const [githubUser, setGithubUser] = useState<{ login: string; name: string | null; avatarUrl: string } | null>(null);
  const [authUser, setAuthUser] = useState<ActiveAuthSnapshot>(() => readStoredAuthSnapshot());
  const [adminToken, setAdminToken] = useState<string>(() => readStoredAdminToken());
  const [effectiveAccess, setEffectiveAccess] = useState<EffectiveUserAccess | null>(null);
  const [ackingBroadcast, setAckingBroadcast] = useState(false);
  const [revokedNotice, setRevokedNotice] = useState<string>("");
  const [showWelcomeOverlay, setShowWelcomeOverlay] = useState<boolean>(() =>
    shouldShowWelcomeOverlay({
      storage: getSafeLocalStorage(),
      search: typeof window !== "undefined" ? window.location.search : "",
      isEmbedded: false,
    })
  );

  const handleDismissWelcome = useCallback(() => {
    markWelcomeOverlaySeen(getSafeLocalStorage());
    setShowWelcomeOverlay(false);
  }, []);

  const handleSelectWelcomeFeature = useCallback((tabId: WelcomeFeatureTabId) => {
    markWelcomeOverlaySeen(getSafeLocalStorage());
    setShowWelcomeOverlay(false);
    setMountedTabs((prev) => (prev[tabId] ? prev : { ...prev, [tabId]: true }));
    setActiveTab(tabId);
  }, []);

  const [theme, setTheme] = useState<ThemeMode>(() => resolveInitialTheme());
  const themeRef = useRef<ThemeMode>(theme);
  themeRef.current = theme;

  const isJamalAdmin = authUser.isJamalAdmin;
  const isJamalAdminRef = useRef<boolean>(isJamalAdmin);
  isJamalAdminRef.current = isJamalAdmin;
  const authUserRef = useRef<ActiveAuthSnapshot>(authUser);
  authUserRef.current = authUser;
  const technolabsFrameRef = useRef<HTMLIFrameElement | null>(null);
  const lotFrameRef = useRef<HTMLIFrameElement | null>(null);

  const pushThemeToIframes = useCallback((nextTheme: ThemeMode) => {
    const payload = { type: "TECHNOLAB_THEME_SYNC", theme: nextTheme };
    try {
      technolabsFrameRef.current?.contentWindow?.postMessage(payload, window.location.origin);
    } catch {
      // Non-fatal frame messaging error
    }
    try {
      lotFrameRef.current?.contentWindow?.postMessage(payload, window.location.origin);
    } catch {
      // Non-fatal frame messaging error
    }
  }, []);

  const applyAndPersistTheme = useCallback(
    (nextTheme: ThemeMode, shouldBroadcast = true) => {
      setTheme(nextTheme);
      applyThemeToDocument(nextTheme);
      persistThemeMode(nextTheme);
      pushThemeToIframes(nextTheme);
      if (shouldBroadcast) {
        dispatchThemeChange(nextTheme);
      }
    },
    [pushThemeToIframes]
  );

  const handleToggleTheme = useCallback(() => {
    applyAndPersistTheme(toggleThemeMode(themeRef.current));
  }, [applyAndPersistTheme]);

  useEffect(() => {
    applyThemeToDocument(theme);
    pushThemeToIframes(theme);
  }, [theme, pushThemeToIframes]);

  useEffect(() => {
    const onThemeCustomEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ theme?: unknown }>).detail;
      const normalized = normalizeThemeMode(detail?.theme);
      if (normalized && normalized !== themeRef.current) {
        setTheme(normalized);
        applyThemeToDocument(normalized);
        pushThemeToIframes(normalized);
      }
    };
    const onStorageChange = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY) {
        const normalized = normalizeThemeMode(event.newValue);
        if (normalized && normalized !== themeRef.current) {
          setTheme(normalized);
          applyThemeToDocument(normalized);
          pushThemeToIframes(normalized);
        }
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, onThemeCustomEvent);
    window.addEventListener("storage", onStorageChange);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeCustomEvent);
      window.removeEventListener("storage", onStorageChange);
    };
  }, [pushThemeToIframes]);

  const pushGovernanceToIframe = useCallback((eff: EffectiveUserAccess | null) => {
    if (!eff) return;
    try {
      technolabsFrameRef.current?.contentWindow?.postMessage(
        { type: "TECHNOLAB_GOVERNANCE_SYNC", effective: eff },
        window.location.origin
      );
    } catch {
      // Non-fatal frame messaging error
    }
  }, []);

  const pushDriveStatusToIframe = useCallback((targetWindow?: Window | null) => {
    const info = getDriveConnectionInfo();
    const target = targetWindow || technolabsFrameRef.current?.contentWindow;
    if (!target) return;
    try {
      target.postMessage(
        {
          type: "TECHNOLAB_DRIVE_STATUS",
          connected: info.connected,
          email: info.email,
          displayName: info.displayName,
          folderName: info.folderName,
        },
        window.location.origin
      );
    } catch {
      // Non-fatal frame messaging error
    }
  }, []);

  useEffect(() => {
    const unsub = initGoogleDriveAuth(
      () => pushDriveStatusToIframe(),
      () => pushDriveStatusToIframe()
    );
    return () => unsub();
  }, [pushDriveStatusToIframe]);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", onQuotaExceeded);
    return () => window.removeEventListener("gmp-quota-exceeded", onQuotaExceeded);
  }, []);

  const refreshEffectiveAccess = useCallback(
    async (empIdOverride?: string, roleOverride?: string) => {
      const targetEmp = empIdOverride !== undefined ? empIdOverride : authUserRef.current.emp_id;
      const targetRole = roleOverride !== undefined ? roleOverride : authUserRef.current.role;
      try {
        const qs = new URLSearchParams();
        if (targetEmp) qs.set("emp_id", targetEmp);
        if (targetRole) qs.set("role", targetRole);
        const res = await fetch(`/api/governance/effective?${qs.toString()}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.effective) {
          setEffectiveAccess(data.effective);
          pushGovernanceToIframe(data.effective);
        }
      } catch {
        // Non-fatal network fetch
      }
    },
    [pushGovernanceToIframe]
  );

  const triggerManualOfflineSync = () => {
    try {
      technolabsFrameRef.current?.contentWindow?.postMessage(
        { type: "TECHNOLAB_FLUSH_QUEUE" },
        window.location.origin
      );
    } catch {
      // Non-fatal frame messaging error
    }
  };

  const triggerLabCloudPull = () => {
    void refreshEffectiveAccess();
    try {
      technolabsFrameRef.current?.contentWindow?.postMessage(
        { type: "TECHNOLAB_FORCE_PULL" },
        window.location.origin
      );
    } catch {
      // Non-fatal frame messaging error
    }
  };

  const jumpToLabInnerTab = (tabId: string) => {
    selectWorkspaceTab("technolabs");
    window.setTimeout(() => {
      try {
        technolabsFrameRef.current?.contentWindow?.postMessage(
          { type: "OPEN_LAB_TAB", tab: tabId },
          window.location.origin
        );
      } catch {}
    }, 60);
  };

  const checkGithubAuth = async () => {
    try {
      const res = await fetch("/api/github/status");
      if (res.ok) {
        const data = await res.json();
        setIsGithubAuthenticated(Boolean(data.connected));
        setGithubUser(data.user || null);
      }
    } catch {
      setIsGithubAuthenticated(false);
    }
  };

  const selectWorkspaceTab = (tab: WorkspaceTab) => {
    setMountedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
    setActiveTab(tab);
  };

  // Subscribe to real-time SSE stream for instant (<150ms) governance, broadcast & remote session logout
  useEffect(() => {
    void refreshEffectiveAccess();
    let es: EventSource | null = null;
    try {
      const qs = new URLSearchParams();
      if (authUser.emp_id) qs.set("emp_id", authUser.emp_id);
      if (authUser.name) qs.set("name", authUser.name);
      if (authUser.role) qs.set("role", authUser.role);
      qs.set("screen", activeTab);
      es = new EventSource(`/api/sync/stream?${qs.toString()}`);
      es.addEventListener("sync", (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data);
          if (payload?.type === "policy_updated" || payload?.type === "broadcast_updated") {
            void refreshEffectiveAccess();
          } else if (payload?.type === "session_revoked") {
            const target = String(payload.targetEmpId || "").trim();
            const cur = authUserRef.current;
            if (!cur.isJamalAdmin && cur.authenticated && (target === "ALL_NON_ADMIN" || target === cur.emp_id)) {
              setRevokedNotice(String(payload.reason || "تم إنهاء جلستك من قِبل مدير النظام."));
              try {
                technolabsFrameRef.current?.contentWindow?.postMessage(
                  { type: "TECHNOLAB_FORCE_LOGOUT", reason: payload.reason },
                  window.location.origin
                );
              } catch {}
            }
          }
        } catch {
          // Ignore malformed SSE payload
        }
      });
    } catch {
      // SSE unsupported fallback
    }
    return () => {
      if (es) es.close();
    };
  }, [authUser.emp_id, authUser.role, authUser.name, refreshEffectiveAccess]);

  // Send periodic lightweight session heartbeat for Admin's Active Sessions Radar
  useEffect(() => {
    if (!authUser.authenticated || !authUser.emp_id) return;
    const sendBeat = () => {
      void fetch("/api/sessions/heartbeat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emp_id: authUser.emp_id,
          name: authUser.name,
          role: authUser.role,
          activeScreen: activeTab,
        }),
      }).catch(() => {});
    };
    sendBeat();
    const timer = window.setInterval(sendBeat, 45_000);
    return () => window.clearInterval(timer);
  }, [authUser.authenticated, authUser.emp_id, authUser.name, authUser.role, activeTab]);

  useEffect(() => {
    checkGithubAuth();
    const onMessage = async (event: MessageEvent) => {
      if (event.origin && event.origin !== window.location.origin) return;
      if (event.data?.type === "TECHNOLAB_THEME_SYNC") {
        const incoming = normalizeThemeMode(event.data.theme);
        if (incoming && incoming !== themeRef.current) {
          applyAndPersistTheme(incoming);
        }
      } else if (event.data?.type === "TECHNOLAB_QUEUE_STATUS") {
        setQueuedCount(Number(event.data.count || 0));
      } else if (event.data?.type === "OAUTH_AUTH_SUCCESS") {
        checkGithubAuth();
      } else if (event.data?.type === "TECHNOLAB_OPEN_ADMIN_DRIVE") {
        if (!isJamalAdminRef.current) return;
        setMountedTabs((prev) => ({ ...prev, adminDrive: true }));
        setActiveTab("adminDrive");
      } else if (event.data?.type === "TECHNOLAB_AUTH_STATUS") {
        const empId = String(event.data.emp_id || "").trim();
        const authed = Boolean(event.data.authenticated && empId);
        const nextJamal = Boolean(authed && event.data.isJamalAdmin && empId === "32726");
        const nextSnapshot: ActiveAuthSnapshot = {
          authenticated: authed,
          emp_id: authed ? empId : "",
          name: authed ? String(event.data.name || "").trim() : "",
          role: authed ? String(event.data.role || (nextJamal ? "admin" : "staff")).trim() : "guest",
          isJamalAdmin: nextJamal,
        };
        setAuthUser(nextSnapshot);
        if (authed) setRevokedNotice("");
        void refreshEffectiveAccess(nextSnapshot.emp_id, nextSnapshot.role);

        if (nextJamal) {
          const incomingToken = typeof event.data.adminToken === "string" ? event.data.adminToken : "";
          if (incomingToken) {
            setAdminToken(incomingToken);
            try {
              window.sessionStorage.setItem("technolab_admin_token_v1", incomingToken);
            } catch {}
          } else {
            setAdminToken(readStoredAdminToken());
          }
        } else {
          setAdminToken("");
          try {
            window.sessionStorage.removeItem("technolab_admin_token_v1");
          } catch {}
        }
      } else if (event.data?.type === "TECHNOLAB_REQUEST_NOTIFICATIONS") {
        let permission: string = "unsupported";
        try {
          if (typeof window.Notification !== "undefined") {
            permission =
              window.Notification.permission === "granted"
                ? "granted"
                : await window.Notification.requestPermission();
            if (permission === "granted") {
              new window.Notification("إشعارات TechnoLabs مفعلة ✓", {
                body: "ستصلك تنبيهات بداية الشفت و Westgard QC وحرارة الثلاجات فورياً.",
                icon: "/technolabs/technolab-logo.png",
                dir: "rtl",
                lang: "ar",
              });
            }
          }
        } catch {
          permission = typeof window.Notification !== "undefined" ? window.Notification.permission : "unsupported";
        }
        try {
          (event.source as Window | null)?.postMessage(
            {
              type: "TECHNOLAB_NOTIFICATION_STATUS",
              permission,
              supported: typeof window.Notification !== "undefined",
              requestId: event.data.requestId || null,
            },
            window.location.origin
          );
        } catch {
          // Ignore cross-origin reply error
        }
      } else if (event.data?.type === "TECHNOLAB_SEND_BROWSER_NOTIFICATION") {
        try {
          if (typeof window.Notification !== "undefined" && window.Notification.permission === "granted") {
            const title = String(event.data.title || "TechnoLabs Pro");
            const body = String(event.data.body || "");
            const tag = String(event.data.tag || "technolab-alert");
            const reg = navigator.serviceWorker
              ? await navigator.serviceWorker.getRegistration().catch(() => null)
              : null;
            if (reg && typeof reg.showNotification === "function") {
              await reg.showNotification(title, {
                body,
                icon: "/technolabs/technolab-logo.png",
                badge: "/technolabs/technolab-logo.png",
                tag,
                dir: "rtl",
                lang: "ar",
                data: { tab: event.data.tab || "inventory" },
              });
            } else {
              new window.Notification(title, {
                body,
                icon: "/technolabs/technolab-logo.png",
                tag,
                dir: "rtl",
                lang: "ar",
              });
            }
          }
        } catch {
          // Non-fatal browser notification error
        }
      } else if (event.data?.type === "TECHNOLAB_DRIVE_GET_STATUS") {
        pushDriveStatusToIframe(event.source as Window | null);
      } else if (event.data?.type === "TECHNOLAB_DRIVE_CONNECT") {
        const replyWindow = event.source as Window | null;
        try {
          const res = await signInWithGoogleDrive();
          pushDriveStatusToIframe(replyWindow);
          replyWindow?.postMessage(
            {
              type: "TECHNOLAB_DRIVE_CONNECT_RESULT",
              ok: true,
              email: res.user.email || null,
              displayName: res.user.displayName || null,
              folderName: getDriveConnectionInfo().folderName,
              requestId: event.data.requestId || null,
            },
            window.location.origin
          );
        } catch (err) {
          replyWindow?.postMessage(
            {
              type: "TECHNOLAB_DRIVE_CONNECT_RESULT",
              ok: false,
              error: err instanceof Error ? err.message : "تعذر ربط حساب Google Drive.",
              requestId: event.data.requestId || null,
            },
            window.location.origin
          );
        }
      } else if (event.data?.type === "TECHNOLAB_DRIVE_DISCONNECT") {
        const replyWindow = event.source as Window | null;
        try {
          await signOutGoogleDrive();
        } catch {
          // Non-fatal sign-out error
        }
        pushDriveStatusToIframe(replyWindow);
      } else if (event.data?.type === "TECHNOLAB_DRIVE_UPLOAD_REPORT_PDF") {
        const replyWindow = event.source as Window | null;
        const requestId = event.data.requestId || null;
        try {
          const report = (event.data.report || {}) as ComprehensivePdfReportPayload;
          const pdfBlob = await renderComprehensiveReportToPdfBlob(report);
          const fileName = buildLabReportPdfFilename(report.title || "Comprehensive_Report", report.period);
          const result = await uploadPdfBlobToLabDrive({
            fileName,
            pdfBlob,
            autoSignIn: event.data.autoSignIn !== false,
          });
          pushDriveStatusToIframe(replyWindow);
          replyWindow?.postMessage(
            {
              type: "TECHNOLAB_DRIVE_UPLOAD_RESULT",
              ok: true,
              requestId,
              file: result.file,
              folderName: result.folderName,
              accountEmail: result.accountEmail,
              pdfSizeBytes: result.pdfSizeBytes,
            },
            window.location.origin
          );
        } catch (err) {
          pushDriveStatusToIframe(replyWindow);
          replyWindow?.postMessage(
            {
              type: "TECHNOLAB_DRIVE_UPLOAD_RESULT",
              ok: false,
              requestId,
              error: err instanceof Error ? err.message : "تعذر رفع التقرير بصيغة PDF إلى Google Drive.",
            },
            window.location.origin
          );
        }
      } else if (event.data?.type === "TECHNOLAB_REQUEST_OWNER_GOOGLE_ID_TOKEN") {
        const replyWindow = event.source as Window | null;
        const requestId = event.data.requestId || null;
        try {
          const verified = await signInGoogleOwnerForRecovery();
          replyWindow?.postMessage(
            {
              type: "TECHNOLAB_OWNER_GOOGLE_ID_TOKEN_RESULT",
              ok: true,
              requestId,
              idToken: verified.idToken,
              email: verified.email,
            },
            window.location.origin
          );
        } catch (err) {
          replyWindow?.postMessage(
            {
              type: "TECHNOLAB_OWNER_GOOGLE_ID_TOKEN_RESULT",
              ok: false,
              requestId,
              error: err instanceof Error ? err.message : "تم إلغاء أو تعذر التحقق عبر حساب Google.",
            },
            window.location.origin
          );
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [refreshEffectiveAccess, pushDriveStatusToIframe, applyAndPersistTheme]);

  const handleAckBroadcast = async () => {
    if (!authUser.emp_id) return;
    setAckingBroadcast(true);
    try {
      const res = await fetch("/api/broadcast/ack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emp_id: authUser.emp_id, name: authUser.name || authUser.emp_id }),
      });
      if (res.ok) {
        await refreshEffectiveAccess();
      }
    } finally {
      setAckingBroadcast(false);
    }
  };

  // Strict Admin-Only Isolation + Dynamic Workspace Visibility from Admin Governance
  const isAdminAuthorized = isJamalAdmin;
  const visibleTabs = TAB_ITEMS.filter((tab) => {
    if (tab.jamalOnly) return isAdminAuthorized;
    if (isAdminAuthorized) return true;
    if (tab.wsKey && effectiveAccess) {
      return effectiveAccess.workspaces[tab.wsKey] !== false;
    }
    return true;
  });

  const allowGeminiDrawer = isAdminAuthorized || !effectiveAccess || effectiveAccess.features.gemini_drawer !== false;

  useEffect(() => {
    if (!isAdminAuthorized && (activeTab === "devops" || activeTab === "adminDrive")) {
      setActiveTab("technolabs");
      setChatRole("quality");
      return;
    }
    if (!isAdminAuthorized && visibleTabs.length > 0 && !visibleTabs.some((t) => t.id === activeTab)) {
      setActiveTab(visibleTabs[0].id);
    }
  }, [isAdminAuthorized, activeTab, visibleTabs]);

  useEffect(() => {
    if (!allowGeminiDrawer && chatOpen) {
      setChatOpen(false);
    }
  }, [allowGeminiDrawer, chatOpen]);

  const openDevOpsChat = () => {
    if (!isAdminAuthorized) return;
    setChatRole("devops");
    setChatOpen(true);
  };

  const activeBroadcast = effectiveAccess?.broadcast || null;
  const isBlockedNonAdmin =
    !isAdminAuthorized &&
    authUser.authenticated &&
    Boolean(effectiveAccess?.maintenanceBlocked || effectiveAccess?.suspended);

  const activeTabMeta = visibleTabs.find((t) => t.id === activeTab) || visibleTabs[0];

  const handleMobileQuickScan = () => {
    if (activeTab === "inventory") {
      window.dispatchEvent(new CustomEvent("technolabs:open-barcode-scanner"));
      return;
    }
    selectWorkspaceTab("technolabs");
    window.setTimeout(() => {
      try {
        technolabsFrameRef.current?.contentWindow?.postMessage(
          { type: "OPEN_QUICK_BARCODE_SCANNER" },
          window.location.origin
        );
      } catch {
        // Non-fatal frame messaging error
      }
    }, 120);
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {mapsQuotaExceeded && (
        <div
          role="alert"
          className="bg-amber-50 dark:bg-amber-950/80 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm"
        >
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{" "}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 dark:text-amber-200 hover:text-amber-800 dark:hover:text-white"
            >
              maps developer site
            </a>{" "}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Live Admin Broadcast Banner (with optional mandatory staff read acknowledgement) */}
      {activeBroadcast && (
        <div
          role="status"
          dir="rtl"
          className={`w-full px-4 py-2 text-xs font-bold flex flex-wrap items-center justify-center gap-3 border-b ${
            activeBroadcast.tone === "urgent"
              ? "bg-red-700 text-white border-red-800"
              : activeBroadcast.tone === "warning"
                ? "bg-amber-400 text-slate-950 border-amber-500"
                : "bg-sky-700 text-white border-sky-800"
          }`}
        >
          <span>تعميم الإدارة: {activeBroadcast.message}</span>
          {activeBroadcast.requireAck && !isAdminAuthorized && authUser.authenticated && !effectiveAccess?.broadcastAcknowledged && (
            <button
              type="button"
              onClick={handleAckBroadcast}
              disabled={ackingBroadcast}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white text-slate-900 hover:bg-slate-100 text-[11px] font-extrabold cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>{ackingBroadcast ? "جاري التأكيد..." : "تأكيد القراءة"}</span>
            </button>
          )}
          {activeBroadcast.requireAck && !isAdminAuthorized && effectiveAccess?.broadcastAcknowledged && (
            <span className="text-[11px] opacity-90">تم تأكيد القراءة ✓</span>
          )}
        </div>
      )}

      {revokedNotice && !authUser.authenticated && (
        <div
          role="alert"
          dir="rtl"
          className="w-full px-4 py-2 bg-red-50 dark:bg-red-950/70 border-b border-red-200 dark:border-red-800 text-red-900 dark:text-red-200 text-xs font-bold text-center"
        >
          {revokedNotice}
        </div>
      )}

      {/* Top Bar (Unified Compact Header on Mobile, Full Navigation Bar on Desktop) */}
      <header className="sticky top-0 z-40 pt-safe bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 h-13 md:h-14 flex items-center justify-between gap-2 md:gap-3 lg:gap-4 transition-colors duration-200">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            if (visibleTabs.length > 0) selectWorkspaceTab(visibleTabs[0].id);
          }}
          className="flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 min-w-0"
        >
          <img
            src="/technolabs/technolab-logo.png"
            alt="TechnoLab Logo"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover border border-sky-700/30 dark:border-sky-400/30 shadow-sm shrink-0"
          />
          <div className="flex flex-col leading-tight min-w-0">
            <span className="font-extrabold tracking-tight text-blue-950 dark:text-sky-100 text-sm sm:text-base">
              TechnoLab
            </span>
            {activeTabMeta && (
              <span className="md:hidden text-[11px] font-bold text-sky-700 dark:text-sky-400 truncate max-w-[140px]">
                {activeTabMeta.mobileLabel}
              </span>
            )}
          </div>
        </a>

        <nav
          aria-label="Workspace modules"
          className="hidden md:flex items-center gap-3 xl:gap-4 overflow-x-auto no-scrollbar min-w-0 text-[13px] font-medium"
        >
          {visibleTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectWorkspaceTab(tab.id)}
                className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? "border-sky-600 dark:border-sky-400 text-sky-700 dark:text-sky-300 font-semibold"
                    : "border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {isGithubAuthenticated && githubUser && (
            <div className="hidden lg:flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-200">
              <img
                src={githubUser.avatarUrl}
                alt={githubUser.login}
                referrerPolicy="no-referrer"
                className="w-5 h-5 rounded-full"
              />
              <span>@{githubUser.login}</span>
            </div>
          )}
          {allowGeminiDrawer && !isBlockedNonAdmin && (
            <button
              type="button"
              onClick={() => {
                if (activeTab === "devops" && isAdminAuthorized) setChatRole("devops");
                setChatOpen(true);
              }}
              aria-label="مساعد Gemini الذكي"
              title="مساعد Gemini الذكي"
              className="md:hidden h-10 px-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/70 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 flex items-center gap-1.5 text-xs font-extrabold cursor-pointer active:scale-95 transition-transform"
            >
              <MessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>AI</span>
            </button>
          )}
          <ThemeToggle theme={theme} onToggle={handleToggleTheme} />
          <button
            type="button"
            onClick={() => selectWorkspaceTab("settings")}
            title="إعدادات التفضيلات"
            className={`hidden md:flex h-9 px-3 rounded-lg border transition-colors cursor-pointer items-center justify-center whitespace-nowrap shrink-0 ${
              activeTab === "settings"
                ? "bg-sky-50 dark:bg-sky-950/70 border-sky-300 dark:border-sky-600 text-sky-700 dark:text-sky-300"
                : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            }`}
          >
            <span className="text-xs font-bold">الإعدادات</span>
          </button>
          <PWAInstallButton
            onFallbackAction={isAdminAuthorized ? () => selectWorkspaceTab("devops") : undefined}
            fallbackLabel="Verify Domain"
          />
        </div>
      </header>

      {/* Maintenance Mode / Suspended Account Lock Screen (Never blocks Admin 32726) */}
      {isBlockedNonAdmin ? (
        <main className="flex-1 flex items-center justify-center p-6" dir="rtl">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 mx-auto flex items-center justify-center">
              {effectiveAccess?.suspended ? (
                <ShieldAlert className="w-6 h-6 text-red-600 dark:text-red-400" aria-hidden="true" />
              ) : (
                <Lock className="w-6 h-6 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              )}
            </div>
            <h1 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              {effectiveAccess?.suspended ? "تم تجميد هذا الحساب مؤقتاً" : "النظام في وضع الصيانة المجدولة"}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {effectiveAccess?.suspended
                ? "تم إيقاف صلاحية الدخول لهذا الحساب من قِبل مدير المختبر. يرجى التواصل مع الإدارة."
                : effectiveAccess?.maintenanceMessage}
            </p>
            <button
              type="button"
              onClick={() => {
                try {
                  technolabsFrameRef.current?.contentWindow?.postMessage(
                    { type: "TECHNOLAB_FORCE_LOGOUT", reason: "" },
                    window.location.origin
                  );
                } catch {}
                window.sessionStorage.removeItem("technolab_auth_session_v1");
                window.location.reload();
              }}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
            >
              تبديل الحساب / تسجيل الخروج
            </button>
          </div>
        </main>
      ) : (
        /* Main Content Viewport (iframes kept mounted once visited for 0ms instant switching) */
        <div className="flex-1 flex flex-col">
          {mountedTabs.technolabs && (
            <iframe
              ref={technolabsFrameRef}
              onLoad={() => {
                pushGovernanceToIframe(effectiveAccess);
                pushThemeToIframes(themeRef.current);
              }}
              title="TechnoLabs v3.5 Pro Clinical Laboratory Suite"
              src="/technolabs/?embedded=1"
              allow="camera *; clipboard-write *"
              className={
                activeTab === "technolabs"
                  ? "w-full flex-1 border-0 min-h-[calc(100dvh-7.5rem)] md:min-h-[calc(100dvh-3.5rem)]"
                  : "hidden"
              }
            />
          )}

          {mountedTabs.inventory && (
            <div className={activeTab === "inventory" ? "flex-1 flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom,0px))] md:pb-0" : "hidden"}>
              <InventoryDashboard />
            </div>
          )}

          {mountedTabs.lot && (
            <iframe
              ref={lotFrameRef}
              onLoad={() => pushThemeToIframes(themeRef.current)}
              title="Lot-to-Lot Verification v2.5 Pro"
              src="/lot?embedded=1"
              className={
                activeTab === "lot"
                  ? "w-full flex-1 border-0 min-h-[calc(100dvh-7.5rem)] md:min-h-[calc(100dvh-3.5rem)]"
                  : "hidden"
              }
            />
          )}

          {mountedTabs.kpi && (
            <div className={activeTab === "kpi" ? "flex-1 flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom,0px))] md:pb-0" : "hidden"}>
              <QualityKpisWorkspace />
            </div>
          )}

          {mountedTabs.reports && (
            <div className={activeTab === "reports" ? "flex-1 flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom,0px))] md:pb-0" : "hidden"}>
              <Suspense fallback={<WorkspaceSuspenseFallback />}>
                <AdminReportsWorkspace
                  currentUserName={authUser.name}
                  currentUserEmpId={authUser.emp_id}
                />
              </Suspense>
            </div>
          )}

          {mountedTabs.maps && (
            <div className={activeTab === "maps" ? "flex-1 flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom,0px))] md:pb-0" : "hidden"}>
              <Suspense fallback={<WorkspaceSuspenseFallback />}>
                <LabNetworkMapWorkspace />
              </Suspense>
            </div>
          )}

          {mountedTabs.workspace && (
            <div className={activeTab === "workspace" ? "flex-1 flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom,0px))] md:pb-0" : "hidden"}>
              <Suspense fallback={<WorkspaceSuspenseFallback />}>
                <GoogleWorkspaceHub />
              </Suspense>
            </div>
          )}

          {mountedTabs.aiPredictive && (
            <div className={activeTab === "aiPredictive" ? "flex-1 flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom,0px))] md:pb-0" : "hidden"}>
              <Suspense fallback={<WorkspaceSuspenseFallback />}>
                <AiPredictiveLabWorkspace />
              </Suspense>
            </div>
          )}

          {mountedTabs.settings && (
            <div className={activeTab === "settings" ? "flex-1 flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom,0px))] md:pb-0" : "hidden"}>
              <Suspense fallback={<WorkspaceSuspenseFallback />}>
                <SettingsPanel />
              </Suspense>
            </div>
          )}

          {activeTab === "adminDrive" && isAdminAuthorized && (
            <div className="flex-1 flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom,0px))] md:pb-0">
              <Suspense fallback={<WorkspaceSuspenseFallback />}>
                <AdminCommandCenter
                  adminToken={adminToken}
                  currentUserEmpId={authUser.emp_id}
                  onAdminTokenRefreshed={(nextToken) => {
                    setAdminToken(nextToken);
                    try {
                      window.sessionStorage.setItem("technolab_admin_token_v1", nextToken);
                    } catch {}
                  }}
                  onJumpToLabTab={jumpToLabInnerTab}
                  onOpenDevOps={() => selectWorkspaceTab("devops")}
                  onSyncTrigger={triggerLabCloudPull}
                />
              </Suspense>
            </div>
          )}

          {activeTab === "devops" && isAdminAuthorized && (
            <div className="flex-1 flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom,0px))] md:pb-0">
              <Suspense fallback={<WorkspaceSuspenseFallback />}>
                <DevOpsPanel onAskDevOpsAi={openDevOpsChat} />
              </Suspense>
            </div>
          )}
        </div>
      )}

      {/* Unobtrusive Multi-Turn Gemini Chat Trigger (governed by Admin feature flag) */}
      {allowGeminiDrawer && !chatOpen && !isBlockedNonAdmin && (
        <button
          type="button"
          onClick={() => {
            if (activeTab === "devops" && isAdminAuthorized) setChatRole("devops");
            setChatOpen(true);
          }}
          className={`hidden md:inline-flex fixed bottom-4 ${
            activeTab === "maps" ? "left-4" : "right-4"
          } z-40 items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-xs font-semibold shadow-md hover:bg-slate-800 dark:hover:bg-sky-500 whitespace-nowrap shrink-0 cursor-pointer border border-slate-700/60 dark:border-sky-400/40`}
        >
          <MessageSquare className="w-4 h-4 text-sky-400 dark:text-white" aria-hidden="true" />
          <span>مساعد Gemini</span>
        </button>
      )}

      {allowGeminiDrawer && (
        <GeminiChatDrawer
          open={chatOpen}
          onClose={() => setChatOpen(false)}
          activeRole={chatRole}
          onRoleChange={setChatRole}
          allowDevOps={isAdminAuthorized}
        />
      )}

      <OfflineIndicator queuedCount={queuedCount} onManualSync={triggerManualOfflineSync} />

      {!isBlockedNonAdmin && (
        <MobileBottomNav
          visibleTabs={visibleTabs}
          activeTab={activeTab}
          moreOpen={mobileMoreOpen}
          onMoreOpenChange={setMobileMoreOpen}
          onSelectTab={selectWorkspaceTab}
          onQuickScan={handleMobileQuickScan}
          allowGeminiDrawer={allowGeminiDrawer}
          onOpenGemini={() => {
            if (activeTab === "devops" && isAdminAuthorized) setChatRole("devops");
            setChatOpen(true);
          }}
        />
      )}

      {!isBlockedNonAdmin && (
        <WelcomeOverlay
          open={showWelcomeOverlay}
          userName={authUser.name}
          onDismiss={handleDismissWelcome}
          onSelectFeature={handleSelectWelcomeFeature}
        />
      )}
    </div>
  );
}

