import React, { useState, useEffect, useMemo } from "react";
import {
  Package,
  Search,
  Plus,
  AlertTriangle,
  Clock,
  CheckCircle2,
  TrendingDown,
  Minus,
  Layers,
  QrCode,
  FileSpreadsheet,
  ExternalLink,
  Copy,
  Check,
  Loader2,
  X,
} from "lucide-react";
import { queueOfflineAdjustment, getQueuedAdjustments, clearQueueItems } from "../lib/syncQueue";
import { BarcodeScannerModal } from "./BarcodeScannerModal";
import { ReagentConsumptionChart } from "./ReagentConsumptionChart";
import {
  extractConsumptionEventsFromWorkerState,
  mergeConsumptionEvents,
  toIsoDateKey,
  type ConsumptionEvent,
} from "../lib/reagentConsumption";
import type { DecodedReagentPayload } from "../lib/inventoryBarcode";
import {
  firebaseAuth,
  getDriveAccessToken,
  initGoogleDriveAuth,
  signInWithGoogleDrive,
} from "../lib/googleDrive";
import { exportInventoryAuditSpreadsheet } from "../lib/googleWorkspaceApi";
import { buildInventoryAuditWorkbookPayload } from "../lib/inventorySheetsExport";
import { createWorkspaceLink, ensureUserProfile } from "../lib/firebaseDb";
import { BLUEPRINT_LIMITS } from "../lib/firestoreValidation";

export interface ReagentItem {
  id: string;
  name: string;
  category: "Biochemistry" | "Hematology" | "Immunology" | "Blood Bank" | "Other";
  lotNumber: string;
  barcode?: string;
  symbology?: string;
  storageTemp: string;
  supplier: string;
  quantity: number;
  minThreshold: number;
  expiryDate: string;
  unit: string;
}

const INITIAL_REAGENTS: ReagentItem[] = [
  {
    id: "r-101",
    name: "Cobas Glucose HK Liquid",
    category: "Biochemistry",
    lotNumber: "LOT-81614",
    storageTemp: "2°C - 8°C",
    supplier: "Roche Diagnostics",
    quantity: 6,
    minThreshold: 2,
    expiryDate: "2027-06-30",
    unit: "Kits"
  },
  {
    id: "r-102",
    name: "Sysmex Cellpack DCL",
    category: "Hematology",
    lotNumber: "SYS-99412",
    storageTemp: "15°C - 30°C",
    supplier: "Sysmex Corporation",
    quantity: 1,
    minThreshold: 2,
    expiryDate: "2026-12-15",
    unit: "Boxes"
  },
  {
    id: "r-103",
    name: "Abbott Alinity i Troponin-I Reagent",
    category: "Immunology",
    lotNumber: "ABB-44120",
    storageTemp: "2°C - 8°C",
    supplier: "Abbott Diagnostics",
    quantity: 3,
    minThreshold: 2,
    expiryDate: "2026-11-28",
    unit: "Kits"
  },
  {
    id: "r-104",
    name: "Bio-Rad Liquichek Urine Control Level 1",
    category: "Biochemistry",
    lotNumber: "BR-55102",
    storageTemp: "2°C - 8°C",
    supplier: "Bio-Rad Laboratories",
    quantity: 0,
    minThreshold: 1,
    expiryDate: "2026-10-10",
    unit: "Vials"
  },
  {
    id: "r-105",
    name: "Ortho BioVue ID-Micro Typing System",
    category: "Blood Bank",
    lotNumber: "OBV-77134",
    storageTemp: "18°C - 25°C",
    supplier: "Ortho Clinical Diagnostics",
    quantity: 8,
    minThreshold: 3,
    expiryDate: "2027-03-15",
    unit: "Boxes"
  }
];

export function InventoryDashboard() {
  const [reagents, setReagents] = useState<ReagentItem[]>(() => {
    try {
      const saved = localStorage.getItem("technolab_inventory_v1");
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return INITIAL_REAGENTS;
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
  const [isSyncing, setIsSyncing] = useState(false);

  const [localConsumptionEvents, setLocalConsumptionEvents] = useState<ConsumptionEvent[]>(() => {
    try {
      const saved = localStorage.getItem("technolab_consumption_events_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback to empty
    }
    return [];
  });
  const [workerConsumptionEvents, setWorkerConsumptionEvents] = useState<ConsumptionEvent[]>([]);
  const [workerMasterState, setWorkerMasterState] = useState<Record<string, unknown> | null>(null);

  // Google Sheets Audit Export state
  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);
  const [sheetsTitle, setSheetsTitle] = useState(() =>
    `TechnoLab Inventory Audit & Management Report (${new Date().toISOString().slice(0, 10)})`
  );
  const [exportFilteredOnly, setExportFilteredOnly] = useState(false);
  const [includeWorkerArchive, setIncludeWorkerArchive] = useState(true);
  const [saveLinkToCloud, setSaveLinkToCloud] = useState(true);
  const [hasGoogleToken, setHasGoogleToken] = useState(() => Boolean(getDriveAccessToken()));
  const [googleUserEmail, setGoogleUserEmail] = useState<string | null>(
    () => firebaseAuth.currentUser?.email ?? null
  );
  const [exportingSheet, setExportingSheet] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [exportedSheetResult, setExportedSheetResult] = useState<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    title: string;
    totalItems: number;
    alertsCount: number;
    auditEntriesCount: number;
    savedToFirestore: boolean;
  } | null>(null);
  const [copiedSheetUrl, setCopiedSheetUrl] = useState(false);

  // Form state for new reagent
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<ReagentItem["category"]>("Biochemistry");
  const [newLot, setNewLot] = useState("");
  const [newBarcode, setNewBarcode] = useState("");
  const [newSymbology, setNewSymbology] = useState("");
  const [newStorage, setNewStorage] = useState("2°C - 8°C");
  const [newSupplier, setNewSupplier] = useState("Roche");
  const [newQty, setNewQty] = useState(5);
  const [newMin, setNewMin] = useState(2);
  const [newExpiry, setNewExpiry] = useState("2027-12-31");
  const [newUnit, setNewUnit] = useState("Kits");

  const refreshPendingCount = async () => {
    try {
      const items = await getQueuedAdjustments();
      setPendingSyncCount(items.length);
    } catch {
      setPendingSyncCount(0);
    }
  };

  const flushSyncQueue = async () => {
    if (!navigator.onLine || isSyncing) return;
    setIsSyncing(true);
    try {
      const items = await getQueuedAdjustments();
      if (!items.length) {
        setPendingSyncCount(0);
        setIsSyncing(false);
        return;
      }
      const res = await fetch("/api/inventory/sync-queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const ids = items.map((i) => i.id!).filter(Boolean);
        await clearQueueItems(ids);
        await refreshPendingCount();
      }
    } catch {
      // Keep queued if network fails
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    const onOpenScanner = () => setIsScannerOpen(true);
    window.addEventListener("technolabs:open-barcode-scanner", onOpenScanner);
    return () => window.removeEventListener("technolabs:open-barcode-scanner", onOpenScanner);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("technolab_inventory_v1", JSON.stringify(reagents));
    } catch {
      // storage error
    }
  }, [reagents]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "technolab_consumption_events_v1",
        JSON.stringify(localConsumptionEvents.slice(-500))
      );
    } catch {
      // storage error
    }
  }, [localConsumptionEvents]);

  useEffect(() => {
    let active = true;
    const loadWorkerHistory = async () => {
      try {
        const res = await fetch("/api/worker", { cache: "no-store" });
        if (!res.ok) return;
        const payload = await res.json();
        const stateObj = (payload?.data ?? payload) as Record<string, unknown>;
        if (active && stateObj && typeof stateObj === "object" && !stateObj.empty) {
          setWorkerMasterState(stateObj);
        }
        const extracted = extractConsumptionEventsFromWorkerState(stateObj);
        if (active && extracted.length > 0) {
          setWorkerConsumptionEvents(extracted);
        }
      } catch {
        // Non-blocking fallback when offline or worker history unavailable
      }
    };
    loadWorkerHistory();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsub = initGoogleDriveAuth(
      (user, token) => {
        setHasGoogleToken(Boolean(token));
        setGoogleUserEmail(user.email || user.displayName || null);
      },
      () => {
        setHasGoogleToken(Boolean(getDriveAccessToken()));
        setGoogleUserEmail(firebaseAuth.currentUser?.email ?? null);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    refreshPendingCount();
    const handleOnline = () => {
      setIsOnline(true);
      flushSyncQueue();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    if (navigator.onLine) {
      flushSyncQueue();
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const handleAdjustQuantity = async (id: string, delta: number) => {
    const targetReagent = reagents.find((item) => item.id === id);
    const consumedUnits =
      delta < 0 && targetReagent && targetReagent.quantity > 0
        ? Math.min(targetReagent.quantity, Math.abs(delta))
        : 0;

    setReagents((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          const nextQty = Math.max(0, item.quantity + delta);
          return { ...item, quantity: nextQty };
        }
        return item;
      })
    );

    if (consumedUnits > 0 && targetReagent) {
      const todayKey = toIsoDateKey(new Date());
      if (todayKey) {
        const newEvent: ConsumptionEvent = {
          id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          date: todayKey,
          reagentId: targetReagent.id,
          reagentName: targetReagent.name,
          category: targetReagent.category,
          units: consumedUnits,
          source: "live",
        };
        setLocalConsumptionEvents((prev) => [...prev, newEvent]);
      }
    }

    const action = { type: "ADJUST_QUANTITY", payload: { id, delta } };
    if (navigator.onLine) {
      try {
        const res = await fetch("/api/inventory/sync-queue", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: [action] }),
        });
        if (res.ok) {
          return;
        }
      } catch {}
    }
    await queueOfflineAdjustment(action);
    await refreshPendingCount();
  };

  const allConsumptionEvents = useMemo(
    () => mergeConsumptionEvents(workerConsumptionEvents, localConsumptionEvents),
    [workerConsumptionEvents, localConsumptionEvents]
  );

  const handleApplyDecodedBarcode = (decoded: DecodedReagentPayload) => {
    if (decoded.name) setNewName(decoded.name);
    if (decoded.category) setNewCategory(decoded.category);
    if (decoded.lotNumber) setNewLot(decoded.lotNumber);
    if (decoded.gtin || decoded.barcode) setNewBarcode(decoded.gtin || decoded.barcode);
    setNewSymbology(decoded.formatLabel);
    if (decoded.storageTemp) setNewStorage(decoded.storageTemp);
    if (decoded.supplier) setNewSupplier(decoded.supplier);
    if (decoded.expiryDate) setNewExpiry(decoded.expiryDate);
    if (decoded.quantity !== undefined) setNewQty(decoded.quantity);
    if (decoded.unit) setNewUnit(decoded.unit);
    setIsScannerOpen(false);
    setIsAddModalOpen(true);
  };

  const handleAddReagent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newLot.trim()) return;

    const newItem: ReagentItem = {
      id: `r-${Date.now()}`,
      name: newName.trim(),
      category: newCategory,
      lotNumber: newLot.trim(),
      ...(newBarcode.trim() ? { barcode: newBarcode.trim() } : {}),
      ...(newSymbology.trim() ? { symbology: newSymbology.trim() } : {}),
      storageTemp: newStorage,
      supplier: newSupplier.trim(),
      quantity: Number(newQty) || 0,
      minThreshold: Number(newMin) || 1,
      expiryDate: newExpiry,
      unit: newUnit.trim() || "Kits",
    };

    setReagents((prev) => [newItem, ...prev]);
    setIsAddModalOpen(false);
    setNewName("");
    setNewLot("");
    setNewBarcode("");
    setNewSymbology("");

    const action = { type: "ADD_REAGENT", payload: newItem };
    if (navigator.onLine) {
      try {
        const res = await fetch("/api/inventory/sync-queue", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: [action] }),
        });
        if (res.ok) {
          return;
        }
      } catch {}
    }
    await queueOfflineAdjustment(action);
    await refreshPendingCount();
  };

  const categories = ["All", "Biochemistry", "Hematology", "Immunology", "Blood Bank", "Other"];

  const filteredReagents = reagents.filter((item) => {
    const matchesCategory = selectedCategory === "All" || item.category === selectedCategory;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      item.name.toLowerCase().includes(q) ||
      item.lotNumber.toLowerCase().includes(q) ||
      item.supplier.toLowerCase().includes(q) ||
      (item.barcode ? item.barcode.toLowerCase().includes(q) : false);
    return matchesCategory && matchesSearch;
  });

  // KPI Calculations
  const totalItems = reagents.length;
  const lowStockCount = reagents.filter((i) => i.quantity <= i.minThreshold).length;
  
  const today = new Date();
  const thirtyDaysLater = new Date();
  thirtyDaysLater.setDate(today.getDate() + 30);

  const expiringSoonCount = reagents.filter((i) => {
    const exp = new Date(i.expiryDate);
    return exp >= today && exp <= thirtyDaysLater;
  }).length;

  const expiredCount = reagents.filter((i) => {
    const exp = new Date(i.expiryDate);
    return exp < today;
  }).length;

  const isFilterActive = selectedCategory !== "All" || searchQuery.trim().length > 0;

  const handleOpenSheetsModal = () => {
    setSheetError(null);
    setExportFilteredOnly(false);
    setSheetsTitle(
      `TechnoLab Inventory Audit & Management Report (${new Date().toISOString().slice(0, 10)})`
    );
    setSheetsModalOpen(true);
  };

  const handleConfirmExportToGoogleSheets = async () => {
    setSheetError(null);
    setExportingSheet(true);
    try {
      let currentMaster = workerMasterState;
      if (includeWorkerArchive && !currentMaster && navigator.onLine) {
        try {
          const workerRes = await fetch("/api/worker", { cache: "no-store" });
          if (workerRes.ok) {
            const data = (await workerRes.json()) as Record<string, unknown>;
            if (data && !data.empty) {
              currentMaster = data;
              setWorkerMasterState(data);
            }
          }
        } catch {
          // Proceed with local dashboard inventory if offline
        }
      }

      const targetReagents = (exportFilteredOnly ? filteredReagents : reagents) as unknown as Array<
        Record<string, unknown>
      >;
      const filterLabel = exportFilteredOnly
        ? `Filtered View (${selectedCategory}${searchQuery.trim() ? ` · "${searchQuery.trim()}"` : ""})`
        : "Full Laboratory Inventory";

      const workbookPayload = buildInventoryAuditWorkbookPayload({
        reagents: targetReagents,
        masterState: includeWorkerArchive ? currentMaster : null,
        localConsumptionEvents: localConsumptionEvents as unknown as Array<Record<string, unknown>>,
        spreadsheetTitle: sheetsTitle,
        preparedBy: googleUserEmail || "Clinical Laboratory Operations",
        filterLabel,
      });

      if (!getDriveAccessToken()) {
        const signedIn = await signInWithGoogleDrive();
        setHasGoogleToken(Boolean(signedIn.accessToken));
        setGoogleUserEmail(signedIn.user.email || signedIn.user.displayName || null);
      }

      const exported = await exportInventoryAuditSpreadsheet(workbookPayload, {
        autoSignIn: true,
      });

      let savedToFirestore = false;
      const fbUser = firebaseAuth.currentUser;
      if (saveLinkToCloud && fbUser) {
        try {
          await ensureUserProfile(fbUser);
          await createWorkspaceLink(fbUser.uid, {
            workspaceApp: "sheets",
            resourceId: exported.spreadsheetId,
            title: exported.title.slice(0, BLUEPRINT_LIMITS.LINK_TITLE_MAX),
            url: exported.spreadsheetUrl,
            notes: `Audit export: ${exported.summaryStats.totalItems} item(s), ${exported.summaryStats.auditEntriesCount} audit event(s).`,
          });
          savedToFirestore = true;
        } catch {
          // Non-fatal Firestore bookmark save
        }
      }

      const alertsCount =
        exported.summaryStats.lowStockCount +
        exported.summaryStats.expiringSoonCount +
        exported.summaryStats.expiredCount;

      setExportedSheetResult({
        spreadsheetId: exported.spreadsheetId,
        spreadsheetUrl: exported.spreadsheetUrl,
        title: exported.title,
        totalItems: exported.summaryStats.totalItems,
        alertsCount,
        auditEntriesCount: exported.summaryStats.auditEntriesCount,
        savedToFirestore,
      });
      setSheetsModalOpen(false);
    } catch (err) {
      setSheetError(
        err instanceof Error ? err.message : "Failed to export inventory report to Google Sheets."
      );
    } finally {
      setExportingSheet(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-sky-400 mb-1">
            <span>Clinical Laboratory Operations</span>
            <span>·</span>
            <span>Active Inventory System</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Reagent & Stock Management
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Real-time tracking of diagnostic reagents, storage conditions, lot numbers, and expiration schedules.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleOpenSheetsModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-600/30 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 font-semibold text-sm hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            <span>Export to Google Sheet</span>
          </button>
          <button
            type="button"
            onClick={() => setIsScannerOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold text-sm hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <QrCode className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <span>Scan QR / Barcode</span>
          </button>
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add New Reagent</span>
          </button>
        </div>
      </div>

      {exportedSheetResult && (
        <div
          role="status"
          className="p-4 rounded-2xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 flex flex-col md:flex-row md:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-emerald-950 dark:text-emerald-100 text-sm">
                Exported to Google Sheets: {exportedSheetResult.title}
              </div>
              <div className="text-emerald-900 dark:text-emerald-200">
                3 tabs created (Executive Summary, Inventory Ledger, Audit Trail) ·{" "}
                <span className="font-mono font-semibold">{exportedSheetResult.totalItems}</span> items ·{" "}
                <span className="font-mono font-semibold">{exportedSheetResult.alertsCount}</span> alert(s) ·{" "}
                <span className="font-mono font-semibold">{exportedSheetResult.auditEntriesCount}</span> audit log(s)
                {exportedSheetResult.savedToFirestore ? " · Saved to Cloud Firestore" : ""}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={exportedSheetResult.spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Open Google Sheet</span>
            </a>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(exportedSheetResult.spreadsheetUrl);
                setCopiedSheetUrl(true);
                window.setTimeout(() => setCopiedSheetUrl(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-900 dark:text-emerald-200 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer whitespace-nowrap"
            >
              {copiedSheetUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSheetUrl ? "Copied" : "Copy Link"}</span>
            </button>
            <button
              type="button"
              aria-label="Dismiss Google Sheet notification"
              onClick={() => setExportedSheetResult(null)}
              className="p-1.5 rounded-lg text-emerald-800 dark:text-emerald-300 hover:bg-emerald-200/60 dark:hover:bg-emerald-900/60 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* PWA IndexedDB Sync-Queue Offline & Background Sync Banner */}
      <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs ${
        isOnline
          ? pendingSyncCount > 0
            ? "bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800 text-sky-950 dark:text-sky-200"
            : "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-950 dark:text-emerald-200"
          : "bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200"
      }`}>
        <div className="flex items-center gap-2.5 font-medium">
          <span className={`w-3 h-3 rounded-full shrink-0 ${isOnline ? (pendingSyncCount > 0 ? "bg-sky-500 animate-pulse" : "bg-emerald-500") : "bg-amber-500 animate-ping"}`} />
          <span>
            {isOnline
              ? pendingSyncCount > 0
                ? `Online · Syncing ${pendingSyncCount} queued offline adjustment(s) to Cloudflare D1...`
                : "Online · PWA IndexedDB sync-queue synchronized with Cloudflare D1."
              : `Offline Mode · ${pendingSyncCount} inventory adjustment(s) queued securely in IndexedDB 'sync-queue' (will auto-flush upon reconnection).`}
          </span>
        </div>
        {pendingSyncCount > 0 && isOnline && (
          <button
            type="button"
            onClick={flushSyncQueue}
            disabled={isSyncing}
            className="px-3.5 py-1.5 rounded-xl bg-sky-600 text-white font-semibold hover:bg-sky-700 transition cursor-pointer disabled:opacity-60 whitespace-nowrap self-start sm:self-auto"
          >
            {isSyncing ? "Syncing..." : `Sync Queue Now (${pendingSyncCount})`}
          </button>
        )}
      </div>

      {/* KPI Summary Grid (Compact 2x2 on Mobile, 4 Columns on Desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-400 uppercase tracking-wider truncate">Total Reagents</p>
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">{totalItems}</p>
          </div>
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-400 uppercase tracking-wider truncate">Low Stock Alerts</p>
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">{lowStockCount}</p>
          </div>
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <TrendingDown className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-400 uppercase tracking-wider truncate">Expiring in 30d</p>
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-amber-700 dark:text-orange-400 mt-1">{expiringSoonCount}</p>
          </div>
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-orange-50 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-400 uppercase tracking-wider truncate">Expired Lots</p>
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1">{expiredCount}</p>
          </div>
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>
      </div>

      {/* 30-Day Reagent Consumption Line Chart (Recharts) */}
      <ReagentConsumptionChart
        reagents={reagents}
        events={allConsumptionEvents}
        selectedCategory={selectedCategory}
      />

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            placeholder="Search by reagent name, lot number, or supplier..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-600 dark:focus:border-sky-400 transition-all font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                selectedCategory === cat
                  ? "bg-slate-900 dark:bg-sky-600 text-white shadow-sm"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile Smart Reagent Cards (< md) */}
      <div className="md:hidden space-y-3" data-testid="inventory-mobile-cards">
        {filteredReagents.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
            <Layers className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No reagents found matching your filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory("All");
              }}
              className="text-xs text-blue-600 dark:text-sky-400 hover:underline font-semibold cursor-pointer py-1.5 px-3"
            >
              Reset search filters
            </button>
          </div>
        ) : (
          filteredReagents.map((item) => {
            const expDate = new Date(item.expiryDate);
            const isExpired = expDate < today;
            const isExpiringSoon = !isExpired && expDate <= thirtyDaysLater;
            const isLowStock = item.quantity <= item.minThreshold;

            return (
              <article
                key={`mobile-${item.id}`}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 leading-snug">
                      {item.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="font-semibold text-sky-700 dark:text-sky-400">{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.supplier}</span>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {isExpired ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-200 border border-rose-300 dark:border-rose-700">
                        <AlertTriangle className="w-3 h-3" />
                        <span>Expired</span>
                      </span>
                    ) : isExpiringSoon ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
                        <Clock className="w-3 h-3" />
                        <span>Expiring</span>
                      </span>
                    ) : isLowStock ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-orange-100 dark:bg-orange-950/80 text-orange-900 dark:text-orange-200 border border-orange-300 dark:border-orange-700">
                        <TrendingDown className="w-3 h-3" />
                        <span>Low Stock</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Nominal</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                  <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl px-2.5 py-2">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">LOT</div>
                    <div className="font-mono font-bold text-slate-800 dark:text-slate-100 truncate tabular-nums">
                      {item.lotNumber}
                    </div>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl px-2.5 py-2">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">EXP</div>
                    <div className="font-mono font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                      {item.expiryDate}
                    </div>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl px-2.5 py-2">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">Storage</div>
                    <div className="font-mono font-bold text-slate-800 dark:text-slate-100 truncate tabular-nums">
                      {item.storageTemp}
                    </div>
                  </div>
                </div>

                {/* Glove-friendly 44x44px Stock Stepper */}
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{item.unit}</span>{" "}
                    <span className="font-mono tabular-nums">(Min: {item.minThreshold})</span>
                  </div>
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAdjustQuantity(item.id, -1)}
                      className="w-11 h-11 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 active:scale-95 flex items-center justify-center transition cursor-pointer"
                      title="Decrease stock"
                      aria-label={`Decrease stock for ${item.name}`}
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span
                      className={`font-mono font-extrabold text-lg tabular-nums min-w-[2.5rem] text-center ${
                        isLowStock ? "text-amber-700 dark:text-amber-400" : "text-slate-900 dark:text-slate-100"
                      }`}
                    >
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAdjustQuantity(item.id, 1)}
                      className="w-11 h-11 rounded-xl border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 active:scale-95 flex items-center justify-center transition cursor-pointer"
                      title="Increase stock"
                      aria-label={`Increase stock for ${item.name}`}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Reagents Table (Desktop >= md, High-Contrast Light & Dark) */}
      <div className="hidden md:block bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold uppercase tracking-wider">
                <th className="py-3.5 px-6">Reagent & Category</th>
                <th className="py-3.5 px-4">Lot Number</th>
                <th className="py-3.5 px-4">Storage Temp</th>
                <th className="py-3.5 px-4">Supplier</th>
                <th className="py-3.5 px-4 text-center">Stock Level</th>
                <th className="py-3.5 px-4">Expiration Date</th>
                <th className="py-3.5 px-6 text-right">Status / Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-700/90 text-sm">
              {filteredReagents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-600 dark:text-slate-300">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <Layers className="w-8 h-8 text-slate-400 dark:text-slate-500" />
                      <p className="font-medium text-slate-700 dark:text-slate-200">No reagents found matching your filter.</p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          setSelectedCategory("All");
                        }}
                        className="text-xs text-blue-600 dark:text-sky-400 hover:underline font-semibold cursor-pointer"
                      >
                        Reset search filters
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredReagents.map((item) => {
                  const expDate = new Date(item.expiryDate);
                  const isExpired = expDate < today;
                  const isExpiringSoon = !isExpired && expDate <= thirtyDaysLater;
                  const isLowStock = item.quantity <= item.minThreshold;

                  return (
                    <tr
                      key={item.id}
                      className="odd:bg-white even:bg-slate-50/80 dark:odd:bg-slate-900 dark:even:bg-slate-800/45 hover:bg-sky-50/75 dark:hover:bg-sky-950/45 transition-colors"
                    >
                      <td className="py-4 px-6">
                        <div className="font-bold text-slate-900 dark:text-slate-100">{item.name}</div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{item.category}</div>
                      </td>
                      <td className="py-4 px-4 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                        <div>{item.lotNumber}</div>
                        {item.barcode && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-400 font-normal mt-0.5 truncate max-w-[160px]" title={item.barcode}>
                            {item.symbology ? `${item.symbology}: ` : ""}{item.barcode}
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-600 tabular-nums">
                          {item.storageTemp}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {item.supplier}
                      </td>
                      <td className="py-4 px-4 text-center">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleAdjustQuantity(item.id, -1)}
                            className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                            title="Decrease stock"
                            aria-label={`Decrease stock for ${item.name}`}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className={`font-mono font-bold text-sm tabular-nums w-8 text-center ${isLowStock ? "text-amber-700 dark:text-amber-400" : "text-slate-900 dark:text-slate-100"}`}>
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAdjustQuantity(item.id, 1)}
                            className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                            title="Increase stock"
                            aria-label={`Increase stock for ${item.name}`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">{item.unit} (Min: {item.minThreshold})</div>
                      </td>
                      <td className="py-4 px-4 font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                        {item.expiryDate}
                      </td>
                      <td className="py-4 px-6 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {isExpired ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-200 border border-rose-300 dark:border-rose-700">
                              <AlertTriangle className="w-3 h-3" />
                              <span>Expired</span>
                            </span>
                          ) : isExpiringSoon ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
                              <Clock className="w-3 h-3" />
                              <span>Expiring Soon</span>
                            </span>
                          ) : isLowStock ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-orange-100 dark:bg-orange-950/80 text-orange-900 dark:text-orange-200 border border-orange-300 dark:border-orange-700">
                              <TrendingDown className="w-3 h-3" />
                              <span>Low Stock</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Nominal</span>
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Reagent Modal (Bottom Sheet on Mobile, Centered Dialog on Desktop) */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="mobile-sheet-enter bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl max-w-lg w-full p-5 sm:p-6 pb-safe shadow-2xl border-t sm:border border-slate-200 dark:border-slate-700 space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Register New Reagent Lot</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setIsScannerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-sky-800 bg-blue-50 dark:bg-sky-950/60 text-blue-700 dark:text-sky-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-sky-900/60 transition-colors cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Scan QR / GS1</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  aria-label="Close register reagent modal"
                  className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 text-lg font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <form onSubmit={handleAddReagent} className="space-y-4 text-xs font-medium">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1">Reagent Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Cobas Cholesterol CHOD-PAP"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-600 dark:focus:border-sky-400 text-slate-900 dark:text-slate-100 text-sm font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as ReagentItem["category"])}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-600 dark:focus:border-sky-400 text-slate-900 dark:text-slate-100 text-sm font-semibold"
                  >
                    <option value="Biochemistry">Biochemistry</option>
                    <option value="Hematology">Hematology</option>
                    <option value="Immunology">Immunology</option>
                    <option value="Blood Bank">Blood Bank</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Lot Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., LOT-99120"
                    value={newLot}
                    onChange={(e) => setNewLot(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-600 dark:focus:border-sky-400 text-slate-900 dark:text-slate-100 text-sm font-semibold uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1">
                  GTIN / QR / DataMatrix Code {newSymbology ? `(${newSymbology})` : "(Optional)"}
                </label>
                <input
                  type="text"
                  placeholder="Scanned QR code, GTIN, or GS1 DataMatrix value"
                  value={newBarcode}
                  onChange={(e) => setNewBarcode(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-600 dark:focus:border-sky-400 text-slate-900 dark:text-slate-100 text-xs font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Storage Temperature</label>
                  <input
                    type="text"
                    value={newStorage}
                    onChange={(e) => setNewStorage(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-600 dark:focus:border-sky-400 text-slate-900 dark:text-slate-100 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Supplier</label>
                  <input
                    type="text"
                    value={newSupplier}
                    onChange={(e) => setNewSupplier(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-600 dark:focus:border-sky-400 text-slate-900 dark:text-slate-100 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Initial Qty</label>
                  <input
                    type="number"
                    min="0"
                    value={newQty}
                    onChange={(e) => setNewQty(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-600 dark:focus:border-sky-400 text-slate-900 dark:text-slate-100 text-sm font-semibold font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Min Threshold</label>
                  <input
                    type="number"
                    min="0"
                    value={newMin}
                    onChange={(e) => setNewMin(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-600 dark:focus:border-sky-400 text-slate-900 dark:text-slate-100 text-sm font-semibold font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1">Unit</label>
                  <input
                    type="text"
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-600 dark:focus:border-sky-400 text-slate-900 dark:text-slate-100 text-sm font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1">Expiration Date *</label>
                <input
                  type="date"
                  required
                  value={newExpiry}
                  onChange={(e) => setNewExpiry(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-600 dark:focus:border-sky-400 text-slate-900 dark:text-slate-100 text-sm font-semibold font-mono"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs hover:bg-blue-700 transition-colors shadow-sm cursor-pointer"
                >
                  Save & Register Reagent
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        reagents={reagents}
        onApplyToNewReagent={handleApplyDecodedBarcode}
        onFilterByScan={(query) => setSearchQuery(query)}
        onQuickAdjustStock={handleAdjustQuantity}
      />

      {/* Explicit Confirmation Modal for Exporting Inventory Data to Google Sheets */}
      {sheetsModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sheets-export-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 id="sheets-export-modal-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Export Inventory Audit Workbook to Google Sheets
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Creates a structured 3-tab Google Sheet for management reporting and audit compliance.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={exportingSheet}
                aria-label="Close export modal"
                onClick={() => setSheetsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label
                  htmlFor="inv-sheet-title-input"
                  className="block font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Google Spreadsheet Title
                </label>
                <input
                  id="inv-sheet-title-input"
                  type="text"
                  value={sheetsTitle}
                  onChange={(e) => setSheetsTitle(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium"
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3.5 space-y-2">
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  Worksheet Tabs Included:
                </div>
                <ul className="list-disc pl-5 space-y-1 text-slate-700 dark:text-slate-300">
                  <li>
                    <strong>Executive Summary</strong>: Live Google Sheets KPI formulas (Total Lots, Total Units, Low Stock, Expiring &le; 30d, Expired) + Category Breakdown
                  </li>
                  <li>
                    <strong>Inventory Ledger</strong>: Full reagent audit table (Lot, Barcode, Storage Temp, Stock vs Threshold, FEFO Days Remaining, Action)
                  </li>
                  <li>
                    <strong>Audit Trail</strong>: Stock adjustments &amp; system audit log timestamps
                  </li>
                </ul>
              </div>

              <div className="space-y-2 pt-1">
                {isFilterActive && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <label className="flex-1 flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        name="inv-export-scope"
                        checked={!exportFilteredOnly}
                        onChange={() => setExportFilteredOnly(false)}
                      />
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        All Reagents ({reagents.length})
                      </span>
                    </label>
                    <label className="flex-1 flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        name="inv-export-scope"
                        checked={exportFilteredOnly}
                        onChange={() => setExportFilteredOnly(true)}
                      />
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        Filtered View ({filteredReagents.length})
                      </span>
                    </label>
                  </div>
                )}

                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeWorkerArchive}
                    onChange={(e) => setIncludeWorkerArchive(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>
                    Merge Central Lab Inventory &amp; Audit Logs from Worker Database
                  </span>
                </label>

                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveLinkToCloud}
                    onChange={(e) => setSaveLinkToCloud(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>
                    Save Google Sheet link to Cloud Firestore Workspace Bookmarks
                  </span>
                </label>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">
                  {hasGoogleToken
                    ? `Connected as ${googleUserEmail || "Google Account"}`
                    : "You will be prompted to authorize Google Sheets in your browser."}
                </span>
                <span
                  className={`px-2.5 py-1 rounded text-[11px] font-bold whitespace-nowrap shrink-0 ${
                    hasGoogleToken
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                      : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300"
                  }`}
                >
                  {hasGoogleToken ? "Authorized" : "Sign-in Required"}
                </span>
              </div>

              {sheetError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 font-medium"
                >
                  {sheetError}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={exportingSheet}
                onClick={() => setSheetsModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={exportingSheet || !sheetsTitle.trim()}
                onClick={() => void handleConfirmExportToGoogleSheets()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {exportingSheet && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {exportingSheet
                    ? "Exporting Workbook..."
                    : hasGoogleToken
                      ? "Confirm & Export to Google Sheets"
                      : "Sign in & Export to Google Sheets"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
