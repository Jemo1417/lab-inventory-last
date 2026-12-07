import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ClipboardCheck,
  Cloud,
  Database,
  Download,
  FileBarChart2,
  History,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  ShieldAlert,
  Sliders,
  Trash2,
  Users,
  Zap,
} from "lucide-react";
import { GoogleDriveVault } from "./GoogleDriveVault";
import {
  AdminSuperControls,
  type AdminControlsState,
  type DeletedArchiveEntry,
} from "./AdminSuperControls";
import { AdminUserGovernancePanel } from "./AdminUserGovernancePanel";
import { AdminPasswordRecoveryPanel } from "./AdminPasswordRecoveryPanel";
import { AnnualReportModal } from "./AnnualReportModal";
import { PermissionToggleSwitch } from "./PermissionToggleSwitch";
import { PARTIAL_SNAPSHOT_SECTIONS } from "../lib/governanceCatalog";
import {
  ANNUAL_REPORTS_PERMISSION_KEY,
  hasAnnualReportsPermission,
} from "../lib/annualReport";

type AdminSection = "screens" | "ops" | "controls" | "plan" | "rbac" | "drive" | "snapshots" | "audit" | "sync";

interface AdminCommandCenterProps {
  adminToken: string;
  currentUserEmpId?: string;
  grantedPermissions?: string[];
  onAdminTokenRefreshed?: (token: string) => void;
  onJumpToLabTab?: (tabId: string) => void;
  onOpenDevOps?: () => void;
  onSyncTrigger?: () => void;
}

interface StaffItem {
  id?: number | string;
  emp_id: string;
  name: string;
  phone?: string;
  section?: string;
  role: "admin" | "director" | "supervisor" | "head_section" | "staff";
  permissions?: string[];
}

interface SnapshotItem {
  id: string;
  label: string;
  createdAt: string;
  createdBy: string;
  versionHash: string;
  sha256: string;
  sizeBytes: number;
  counts: {
    staff: number;
    inventory: number;
    devices: number;
    kpis: number;
    auditLogs: number;
  };
}

interface SyncMetricsData {
  connectedClients: number;
  totalSyncPushes: number;
  lastPushLatencyMs: number;
  lastBroadcastAt: string;
  versionHash: string;
  updatedAt: string;
  payloadKb: number;
  counts: {
    staff: number;
    inventory: number;
    devices: number;
    kpis: number;
    auditLogs: number;
  };
}

type PlanHorizon = "daily" | "devices" | "quality" | "rbac" | "supply" | "infra";

interface AdminPlanTaskItem {
  id: string;
  horizon: PlanHorizon;
  cadence: string;
  title: string;
  description: string;
  targetTab: string;
  priority: "high" | "medium";
  impact: string;
}

const PLAN_STORAGE_KEY = "technolab_admin_plan_done_v2";

const DEFAULT_CONTROLS: AdminControlsState = {
  adminPhone: "0505610803",
  labPhone: "0543296054",
  waRoutingMode: "both",
  maintenanceReadOnly: false,
  lockStaffInventoryEdit: false,
  lockStaffShiftEdit: false,
  enforceStrictCriticalReadBack: true,
  autoWhatsappOnCritical: true,
  autoWhatsappOnColdChain: true,
  autoWhatsappOnLowStock: true,
  globalAnnouncement: "",
  globalAnnouncementTone: "info",
};

// Exact 12 real TechnoLabs permission keys used by public/technolabs/index.html & AdminCommandCenter
const PERMISSION_MODULES = [
  { key: "manage_inventory", label: "المخزون والمحاليل" },
  { key: "devices_maint", label: "الأجهزة وصيانة السبت" },
  { key: "critical_results", label: "النتائج الحرجة" },
  { key: "smart_audit", label: "الجرد الذكي" },
  { key: "edit_ranges", label: "القيم المرجعية" },
  { key: "fridges_temp", label: "الثلاجات والحرارة" },
  { key: "suppliers_mgmt", label: "الموردون والطلبيات" },
  { key: "shifts_edit", label: "تعديل الشفتات" },
  { key: "approve_shifts", label: "اعتماد الشفتات" },
  { key: "policies_mgmt", label: "السياسات و CBAHI" },
  { key: "admin_reports", label: "التقارير الشاملة" },
  { key: "annual_reports_mgmt", label: "إدارة التقارير السنوية" },
] as const;

const ADMIN_PLAN_TASKS: AdminPlanTaskItem[] = [
  {
    id: "daily_cold_chain",
    horizon: "daily",
    cadence: "يومياً — بداية الشفت",
    title: "اعتماد درجات حرارة الثلاجات وسلسلة التبريد (2-8°C / -30°C)",
    description: "التحقق من ثبات جميع ثلاجات المختبر وبنك الدم وإغلاق أي انحراف حراري مع توثيق الإجراء الفوري.",
    targetTab: "fridges",
    priority: "high",
    impact: "حماية الكواشف وبنك الدم وفق معيار CBAHI LB.12",
  },
  {
    id: "daily_critical_values",
    horizon: "daily",
    cadence: "يومياً — متابعة فورية",
    title: "تدقيق تبليغ النتائج الحرجة (Read-Back ≤ 15 دقيقة)",
    description: "مراجعة سجل النتائج الحرجة والتأكد من توثيق اسم الطبيب المستلم ووقت التبليغ وإعادة القراءة 100%.",
    targetTab: "critical",
    priority: "high",
    impact: "تحقيق مؤشر السلامة IPSG.2 وتقليص المخاطر السريرية",
  },
  {
    id: "daily_blood_bank",
    horizon: "daily",
    cadence: "يومياً — 08:00 صباحاً",
    title: "مراجعة مخزون بنك الدم والوحدات القريبة من الانتهاء",
    description: "فحص فصائل الدم المتوفرة وحالة الـ Crossmatch وتنبيه الوحدات التي تنتهي خلال ≤ 5 أيام.",
    targetTab: "bloodBank",
    priority: "high",
    impact: "ضمان الجاهزية للحالات الطارئة وتصفير هدر وحدات الدم",
  },
  {
    id: "daily_biosafety_shift",
    horizon: "daily",
    cadence: "يومياً / أسبوعياً",
    title: "فحص السلامة الحيوية وتسليم الورديات (Handover)",
    description: "مراجعة قائمة فحص غسيل العين وكابينة السلامة والنفايات الطبية واستلام ملاحظات الشفت السابق.",
    targetTab: "fridges",
    priority: "medium",
    impact: "بيئة عمل آمنة ومطابقة لمتطلبات مكافحة العدوى",
  },
  {
    id: "dev_saturday_maint",
    horizon: "devices",
    cadence: "أسبوعياً — كل يوم سبت",
    title: "اعتماد صيانة السبت الأسبوعية وتحضير كاليبريتور conCC",
    description: "التأكد من إتمام الصيانة الوقائية لجميع أجهزة الكيمياء والهرمونات والدم وتحضير الكاليبريتور والكونترول.",
    targetTab: "devices",
    priority: "high",
    impact: "منع الأعطال المفاجئة وخفض تكرار الـ QC غير المبرر",
  },
  {
    id: "dev_lot_verification",
    horizon: "devices",
    cadence: "عند كل تشغيلة جديدة",
    title: "اعتماد وتوقيع تقارير التحقق من التشغيلات (Lot-to-Lot)",
    description: "مقارنة التشغيلات الجديدة بالقديمة وفق حدود CLIA 2024 TEa والتوقيع الإلكتروني الرسمي للأدمن.",
    targetTab: "lotVerification",
    priority: "high",
    impact: "جاهزية فورية لملفات التفتيش CAP / CBAHI",
  },
  {
    id: "dev_onboard_stability",
    horizon: "devices",
    cadence: "أسبوعياً",
    title: "مراقبة استقرار الكواشف المفتوحة على الأجهزة (On-Board)",
    description: "متابعة أعمار الكواشف المفتوحة واستبدال أي كاشف منتهي الصلاحية قبل تشغيل العينات.",
    targetTab: "devices",
    priority: "medium",
    impact: "دقة النتائج المخبرية وتجنب انحرافات Westgard",
  },
  {
    id: "qual_kpi_capa",
    horizon: "quality",
    cadence: "شهرياً",
    title: "مراجعة مؤشرات الأداء الشهرية (KPIs) وإغلاق خطط CAPA",
    description: "تحليل نسب الرفض وزمن الإنجاز (TAT) والأخطاء قبل/أثناء/بعد التحليل وإغلاق خطط التصحيح المفتوحة.",
    targetTab: "qualityKpi",
    priority: "high",
    impact: "رفع درجة الامتثال الكلي للاعتماد فوق 95%",
  },
  {
    id: "qual_pt_eqa",
    horizon: "quality",
    cadence: "ربع سنوياً",
    title: "متابعة دورات الكفاءة الخارجية (CAP PT / EQA)",
    description: "تتبع مواعيد استلام وإرسال عينات الاختبار الخارجي وتوثيق الدرجات وفتح CAPA لأي نتيجة < 80%.",
    targetTab: "qualityKpi",
    priority: "high",
    impact: "الحفاظ على ترخيص المختبر والاعتماد الدولي",
  },
  {
    id: "qual_policies_ref",
    horizon: "quality",
    cadence: "ربع سنوياً",
    title: "تحديث السياسات والإجراءات (SOPs) والقيم المرجعية",
    description: "مراجعة مكتبة السياسات المعتمدة (CBAHI/CAP) والتحقق من مطابقة القيم المرجعية لأحدث التوصيات.",
    targetTab: "policies",
    priority: "medium",
    impact: "توحيد الأداء بين جميع الأخصائيين وتقليل التباين",
  },
  {
    id: "qual_accreditation_dossier",
    horizon: "quality",
    cadence: "شهرياً / قبل التقييم",
    title: "إصدار ملف الاعتماد الموحد (PDF + SHA-256) وأرشفته في Drive",
    description: "توليد التقرير التنفيذي الموحد بختم التحقق الرقمي وحفظه مباشرة في مجلد Google Drive الرسمي.",
    targetTab: "__drive__",
    priority: "high",
    impact: "تقديم ملف تفتيش متكامل للمقيّمين في أقل من دقيقة",
  },
  {
    id: "rbac_matrix_audit",
    horizon: "rbac",
    cadence: "شهرياً / عند التعيين",
    title: "تدقيق مصفوفة الصلاحيات الـ 12 لكل موظف (RBAC)",
    description: "مراجعة صلاحيات جميع الموظفين وحصر لوحة الأدمن والتحكم الكامل بحساب جمال (32726) فقط.",
    targetTab: "__rbac__",
    priority: "high",
    impact: "أمن معلومات طبي صارم ومنع التعديلات غير المصرح بها",
  },
  {
    id: "rbac_scfhs_competency",
    horizon: "rbac",
    cadence: "شهرياً",
    title: "متابعة تراخيص الهيئة (SCFHS) وتقييم الكفاءات الست",
    description: "التنبيه قبل انتهاء رخصة أي أخصائي بـ 30 يوماً وتوثيق التقييم السنوي للكفاءة على الأجهزة.",
    targetTab: "__rbac__",
    priority: "high",
    impact: "استيفاء معيار الموارد البشرية CBAHI HR & CAP COM",
  },
  {
    id: "rbac_shifts_security",
    horizon: "rbac",
    cadence: "أسبوعياً / شهرياً",
    title: "اعتماد جداول الشفتات ومراجعة سجل التدقيق وكلمات المرور",
    description: "نشر جدول المناوبات ومراجعة سجل Audit Log للعمليات الحساسة وتحديث كلمات المرور عند الحاجة.",
    targetTab: "__controls__",
    priority: "medium",
    impact: "شفافية إدارية كاملة وتغطية متوازنة لجميع الورديات",
  },
  {
    id: "sup_critical_stock",
    horizon: "supply",
    cadence: "يومياً",
    title: "مراقبة الكواشف الحرجة (≤ 1 كارتردج) وقريبة الانتهاء (FEFO)",
    description: "رصد الأصناف منخفضة الرصيد أو القريبة من الانتهاء خلال 30 يوماً وتوجيه الصرف وفق الأقدم انتهاءً.",
    targetTab: "inventory",
    priority: "high",
    impact: "منع توقف التحاليل الطارئة وخفض الهدر المالي",
  },
  {
    id: "sup_smart_audit_po",
    horizon: "supply",
    cadence: "أسبوعياً",
    title: "إجراء الجرد الذكي بالباركود واعتماد أوامر الشراء للموردين",
    description: "مطابقة المخزون الفعلي بالنظام وتوليد أوامر الشراء التنبؤية وإرسالها للموردين عبر واتساب.",
    targetTab: "smartAudit",
    priority: "medium",
    impact: "دقة مخزون > 99% وسرعة توريد بدون انقطاع",
  },
  {
    id: "sup_cost_analytics",
    horizon: "supply",
    cadence: "شهرياً",
    title: "تحليل استهلاك الكواشف وتكرار الـ QC وتقارير الأدمن",
    description: "مقارنة عدد التحاليل المبلغة بعدد الكواشف المستهلكة لخفض التكلفة لكل تحليل وإصدار التقرير الشهري.",
    targetTab: "adminReports",
    priority: "medium",
    impact: "ترشيد الميزانية ورفع الكفاءة التشغيلية للمختبر",
  },
  {
    id: "infra_drive_backup",
    horizon: "infra",
    cadence: "أسبوعياً",
    title: "حفظ النسخة الاحتياطية الكاملة وجرد CSV على Google Drive",
    description: "رفع نسخة JSON الشاملة وجرد المخزون CSV وسجل التدقيق إلى مجلد TechnoLabs Pro في Google Drive.",
    targetTab: "__drive__",
    priority: "high",
    impact: "حماية سحابية مزدوجة خارج الخادم ضد أي طارئ",
  },
  {
    id: "infra_snapshots_archive",
    horizon: "infra",
    cadence: "قبل أي تحديث كبير",
    title: "إدارة نقاط الاستعادة (Snapshots) وأرشيف المحذوفات",
    description: "إنشاء لقطة مرجعية بختم SHA-256 ومراجعة أرشيف السجلات المحذوفة لإمكانية الاسترجاع الفوري.",
    targetTab: "__snapshots__",
    priority: "high",
    impact: "صفر فقدان بيانات واسترجاع كامل خلال ثوانٍ",
  },
  {
    id: "infra_whatsapp_sync_domain",
    horizon: "infra",
    cadence: "أسبوعياً",
    title: "فحص تنبيهات واتساب (0505610803 / 0543296054) والمزامنة والنطاق",
    description: "اختبار وصول تنبيهات واتساب لرقم الأدمن ورقم المختبر وفحص قناة المزامنة اللحظية SSE وحالة technolabs.online.",
    targetTab: "__controls__",
    priority: "high",
    impact: "استمرارية التشغيل 24/7 واستجابة فورية للطوارئ",
  },
];

const HORIZON_META: Record<PlanHorizon, { label: string; subtitle: string }> = {
  daily: { label: "1. التشغيل اليومي والسلامة السريرية", subtitle: "الثلاجات، النتائج الحرجة، بنك الدم، السلامة" },
  devices: { label: "2. الأجهزة والمعايرات والصيانة", subtitle: "صيانة السبت conCC، Lot-to-Lot، On-Board" },
  quality: { label: "3. الجودة والاعتماد (CBAHI / CAP)", subtitle: "مؤشرات KPIs، خطط CAPA، PT/EQA، السياسات" },
  rbac: { label: "4. الطاقم والصلاحيات والأمن السيبراني", subtitle: "مصفوفة RBAC الـ 12، SCFHS، الشفتات، كلمات المرور" },
  supply: { label: "5. المخزون الذكي والموردين والميزانية", subtitle: "النواقص، FEFO، الجرد الذكي، أوامر الشراء" },
  infra: { label: "6. البنية التحتية والنسخ والاتصالات", subtitle: "Google Drive، Snapshots، واتساب 0505610803 و 0543296054" },
};

function readCompletedTasks(): string[] {
  try {
    const raw = localStorage.getItem(PLAN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export const AdminCommandCenter: React.FC<AdminCommandCenterProps> = ({
  adminToken,
  currentUserEmpId,
  grantedPermissions,
  onAdminTokenRefreshed,
  onJumpToLabTab,
  onOpenDevOps,
  onSyncTrigger,
}) => {
  const [section, setSection] = useState<AdminSection>("screens");
  const [annualReportModalOpen, setAnnualReportModalOpen] = useState(false);
  const [masterState, setMasterState] = useState<Record<string, unknown> | null>(null);
  const [controls, setControls] = useState<AdminControlsState>(DEFAULT_CONTROLS);
  const [deletedArchive, setDeletedArchive] = useState<DeletedArchiveEntry[]>([]);
  const [snapshots, setSnapshots] = useState<SnapshotItem[]>([]);
  const [metrics, setMetrics] = useState<SyncMetricsData | null>(null);
  const [sseConnected, setSseConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ text: string; tone: "success" | "error" | "info" } | null>(null);

  // Admin unlock prompt if HMAC token is missing/expired
  const [needsUnlock, setNeedsUnlock] = useState(!adminToken);
  const [unlockPwd, setUnlockPwd] = useState("");
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockErr, setUnlockErr] = useState("");
  const [showForgotRecovery, setShowForgotRecovery] = useState(false);

  // Admin Plan state
  const [completedTasks, setCompletedTasks] = useState<string[]>(() => readCompletedTasks());
  const [horizonFilter, setHorizonFilter] = useState<"all" | PlanHorizon>("all");

  // RBAC Staff Editor state
  const [staffSearch, setStaffSearch] = useState("");
  const [staffRoleFilter, setStaffRoleFilter] = useState<"all" | StaffItem["role"]>("all");
  const [savingEmpId, setSavingEmpId] = useState<string | null>(null);
  const [newStaff, setNewStaff] = useState({
    name: "",
    emp_id: "",
    section: "CORE LAB",
    phone: "",
    role: "staff" as StaffItem["role"],
  });
  const [addingStaff, setAddingStaff] = useState(false);
  const [pendingDeleteStaff, setPendingDeleteStaff] = useState<StaffItem | null>(null);

  // Snapshots state (Full + Granular Partial Section Restore)
  const [snapshotLabel, setSnapshotLabel] = useState("");
  const [creatingSnap, setCreatingSnap] = useState(false);
  const [pendingSnapConfirm, setPendingSnapConfirm] = useState<{
    type: "restore" | "restore_partial" | "delete";
    snap: SnapshotItem;
  } | null>(null);
  const [partialSections, setPartialSections] = useState<string[]>(["inventory"]);
  const [snapActionBusy, setSnapActionBusy] = useState(false);

  // Audit log filter state
  const [auditQuery, setAuditQuery] = useState("");
  const [auditCat, setAuditCat] = useState("all");

  // Force broadcast busy
  const [broadcasting, setBroadcasting] = useState(false);

  // Live domain & Cloudflare status
  const [infraStatus, setInfraStatus] = useState<{
    checkedAt: string;
    apexHttpStatus: number | null;
    nameservers: string[];
    cfConnected: boolean;
    zoneStatus: string;
    sslMode: string;
  } | null>(null);
  const [checkingInfra, setCheckingInfra] = useState(false);

  useEffect(() => {
    setNeedsUnlock(!adminToken);
  }, [adminToken]);

  const adminHeaders = useCallback(
    (json = false): HeadersInit => ({
      ...(json ? { "Content-Type": "application/json" } : {}),
      ...(adminToken ? { "x-admin-token": adminToken } : {}),
    }),
    [adminToken]
  );

  const showBanner = useCallback((text: string, tone: "success" | "error" | "info" = "info") => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr && curr.text === text ? null : curr));
    }, 4500);
  }, []);

  const handleUnlockSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setUnlockBusy(true);
    setUnlockErr("");
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emp_id: "32726", password: unlockPwd.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.token) {
        setUnlockErr(data.error || "كلمة مرور الأدمن غير صحيحة.");
        return;
      }
      setUnlockPwd("");
      setNeedsUnlock(false);
      onAdminTokenRefreshed?.(data.token);
      if (data.controls) setControls(data.controls);
      showBanner("تم التحقق من هوية الأدمن (32726) وفتح صلاحيات التحكم الكامل.", "success");
    } catch {
      setUnlockErr("تعذر الاتصال بالخادم للتحقق.");
    } finally {
      setUnlockBusy(false);
    }
  };

  const checkLiveInfra = useCallback(async () => {
    setCheckingInfra(true);
    try {
      const [domRes, cfRes] = await Promise.all([
        fetch("/api/domain/verify?domain=technolabs.online", { cache: "no-store" }),
        fetch("/api/cloudflare/status", { cache: "no-store" }),
      ]);
      const dom = domRes.ok ? await domRes.json() : null;
      const cf = cfRes.ok ? await cfRes.json() : null;
      setInfraStatus({
        checkedAt: new Date().toLocaleTimeString("en-GB"),
        apexHttpStatus: dom?.hosts?.apex?.http?.status ?? null,
        nameservers: Array.isArray(dom?.hosts?.apex?.nameservers) ? dom.hosts.apex.nameservers : [],
        cfConnected: Boolean(cf?.connected),
        zoneStatus: cf?.zone?.status || "unknown",
        sslMode: cf?.zone?.sslMode || "unknown",
      });
    } catch {
      // Non-fatal
    } finally {
      setCheckingInfra(false);
    }
  }, []);

  const fetchAllAdminData = useCallback(async () => {
    try {
      const [stateRes, metricsRes] = await Promise.all([
        fetch("/api/worker", { cache: "no-store" }),
        fetch("/api/sync/metrics", { cache: "no-store" }),
      ]);
      if (stateRes.ok) {
        const st = (await stateRes.json()) as Record<string, unknown>;
        if (st && !st.empty) {
          setMasterState(st);
          if (Array.isArray(st.deletedArchive)) {
            setDeletedArchive(st.deletedArchive as DeletedArchiveEntry[]);
          }
        }
      }
      if (metricsRes.ok) {
        const mt = (await metricsRes.json()) as SyncMetricsData;
        setMetrics(mt);
      }

      if (adminToken) {
        const [snapRes, ctrlRes] = await Promise.all([
          fetch("/api/admin/snapshots", { cache: "no-store", headers: adminHeaders() }),
          fetch("/api/admin/controls", { cache: "no-store", headers: adminHeaders() }),
        ]);
        if (snapRes.status === 403 || ctrlRes.status === 403) {
          setNeedsUnlock(true);
        } else {
          if (snapRes.ok) {
            const sn = (await snapRes.json()) as { snapshots?: SnapshotItem[] };
            setSnapshots(Array.isArray(sn.snapshots) ? sn.snapshots : []);
          }
          if (ctrlRes.ok) {
            const ct = (await ctrlRes.json()) as {
              controls?: AdminControlsState;
              deletedArchive?: DeletedArchiveEntry[];
            };
            if (ct.controls) setControls(ct.controls);
            if (Array.isArray(ct.deletedArchive)) setDeletedArchive(ct.deletedArchive);
          }
        }
      }
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [adminToken, adminHeaders]);

  useEffect(() => {
    void fetchAllAdminData();
    void checkLiveInfra();

    let es: EventSource | null = null;
    try {
      es = new EventSource("/api/sync/stream");
      es.addEventListener("sync", () => {
        setSseConnected(true);
        void fetchAllAdminData();
      });
      es.onopen = () => setSseConnected(true);
      es.onerror = () => setSseConnected(false);
    } catch {
      setSseConnected(false);
    }
    return () => {
      es?.close();
    };
  }, [fetchAllAdminData, checkLiveInfra]);

  const togglePlanTask = (taskId: string) => {
    setCompletedTasks((prev) => {
      const next = prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId];
      try {
        localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handlePlanJump = (targetTab: string) => {
    if (targetTab === "__drive__") {
      setSection("drive");
      return;
    }
    if (targetTab === "__rbac__") {
      setSection("rbac");
      return;
    }
    if (targetTab === "__snapshots__") {
      setSection("snapshots");
      return;
    }
    if (targetTab === "__controls__") {
      setSection("controls");
      return;
    }
    onJumpToLabTab?.(targetTab);
  };

  const staffList: StaffItem[] = useMemo(() => {
    if (!masterState || !Array.isArray(masterState.staff)) return [];
    return masterState.staff as StaffItem[];
  }, [masterState]);

  const activeUserEmpId = (currentUserEmpId || "32726").trim() || "32726";
  const canManageAnnualReports = useMemo(
    () =>
      hasAnnualReportsPermission({
        grantedPermissions,
        staffList,
        activeUserEmpId,
      }),
    [grantedPermissions, staffList, activeUserEmpId]
  );

  useEffect(() => {
    if (!canManageAnnualReports && annualReportModalOpen) {
      setAnnualReportModalOpen(false);
    }
  }, [canManageAnnualReports, annualReportModalOpen]);

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return staffList.filter((s) => {
      if (staffRoleFilter !== "all" && (s.role || "staff") !== staffRoleFilter) return false;
      if (!q) return true;
      return (
        String(s.name || "").toLowerCase().includes(q) ||
        String(s.emp_id || "").toLowerCase().includes(q) ||
        String(s.section || "").toLowerCase().includes(q)
      );
    });
  }, [staffList, staffSearch, staffRoleFilter]);

  const handleUpdateStaffMember = async (
    empId: string,
    patch: { role?: StaffItem["role"]; permissions?: string[]; phone?: string }
  ) => {
    setSavingEmpId(empId);
    const previousStaff = masterState && Array.isArray(masterState.staff)
      ? (masterState.staff as StaffItem[])
      : null;

    if (previousStaff) {
      const optimisticStaff = previousStaff.map((member) =>
        String(member.emp_id).trim() === String(empId).trim()
          ? {
              ...member,
              ...(patch.role ? { role: patch.role } : {}),
              ...(Array.isArray(patch.permissions) ? { permissions: patch.permissions } : {}),
              ...(typeof patch.phone === "string" ? { phone: patch.phone } : {}),
            }
          : member
      );
      setMasterState((prev) => (prev ? { ...prev, staff: optimisticStaff } : prev));
    }

    try {
      const res = await fetch("/api/admin/staff-permissions", {
        method: "POST",
        headers: adminHeaders(true),
        body: JSON.stringify({ emp_id: empId, ...patch }),
      });
      const data = await res.json();
      if (res.status === 403) {
        if (previousStaff) {
          setMasterState((prev) => (prev ? { ...prev, staff: previousStaff } : prev));
        }
        setNeedsUnlock(true);
        return;
      }
      if (!res.ok || !data.success) {
        throw new Error(data.error || "تعذر حفظ صلاحيات الموظف");
      }
      setMasterState((prev) => (prev ? { ...prev, staff: data.staff } : prev));
      showBanner(`تم تحديث صلاحيات الموظف (${empId}) ومزامنتها فورياً.`, "success");
      onSyncTrigger?.();
    } catch (err) {
      if (previousStaff) {
        setMasterState((prev) => (prev ? { ...prev, staff: previousStaff } : prev));
      }
      showBanner(err instanceof Error ? err.message : "خطأ أثناء التحديث", "error");
    } finally {
      setSavingEmpId(null);
    }
  };

  const handleAddStaff = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!newStaff.name.trim() || !newStaff.emp_id.trim()) {
      showBanner("الرجاء إدخال اسم الموظف والرقم الوظيفي.", "error");
      return;
    }
    setAddingStaff(true);
    try {
      const res = await fetch("/api/admin/staff-permissions", {
        method: "POST",
        headers: adminHeaders(true),
        body: JSON.stringify({
          action: "add_staff",
          ...newStaff,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "تعذر إضافة الموظف");
      }
      setMasterState((prev) => (prev ? { ...prev, staff: data.staff } : prev));
      setNewStaff({ name: "", emp_id: "", section: "CORE LAB", phone: "", role: "staff" });
      showBanner(`تمت إضافة الموظف "${newStaff.name}" ومزامنته عبر جميع الأجهزة.`, "success");
      onSyncTrigger?.();
    } catch (err) {
      showBanner(err instanceof Error ? err.message : "فشل الإضافة", "error");
    } finally {
      setAddingStaff(false);
    }
  };

  const handleConfirmDeleteStaff = async () => {
    if (!pendingDeleteStaff) return;
    setSavingEmpId(pendingDeleteStaff.emp_id);
    try {
      const res = await fetch("/api/admin/staff-permissions", {
        method: "POST",
        headers: adminHeaders(true),
        body: JSON.stringify({ action: "delete_staff", emp_id: pendingDeleteStaff.emp_id }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "فشل حذف الموظف");
      setMasterState((prev) => (prev ? { ...prev, staff: data.staff } : prev));
      if (Array.isArray(data.deletedArchive)) setDeletedArchive(data.deletedArchive);
      showBanner(`تم حذف الموظف "${pendingDeleteStaff.name}" وحفظه في أرشيف الاسترجاع.`, "info");
      setPendingDeleteStaff(null);
      onSyncTrigger?.();
    } catch (err) {
      showBanner(err instanceof Error ? err.message : "خطأ", "error");
    } finally {
      setSavingEmpId(null);
    }
  };

  const handleResetStaffPassword = async (empId: string, empName: string) => {
    setSavingEmpId(empId);
    try {
      const res = await fetch("/api/admin/staff-permissions", {
        method: "POST",
        headers: adminHeaders(true),
        body: JSON.stringify({ action: "reset_password", emp_id: empId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "فشل إعادة التعيين");
      showBanner(`تمت إعادة تعيين كلمة المرور للموظف ${empName} (${empId}) بنجاح.`, "success");
      onSyncTrigger?.();
    } catch (err) {
      showBanner(err instanceof Error ? err.message : "خطأ", "error");
    } finally {
      setSavingEmpId(null);
    }
  };

  const handleCreateSnapshot = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setCreatingSnap(true);
    try {
      const res = await fetch("/api/admin/snapshots", {
        method: "POST",
        headers: adminHeaders(true),
        body: JSON.stringify({
          label: snapshotLabel.trim() || `نقطة استعادة يدوية — ${new Date().toLocaleTimeString("en-GB")}`,
          createdBy: "Jamal Asiri (32726)",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "تعذر إنشاء نقطة الاستعادة");
      setSnapshots(Array.isArray(data.snapshots) ? data.snapshots : []);
      setSnapshotLabel("");
      showBanner(`تم إنشاء نقطة الاستعادة "${data.snapshot.label}" بختم SHA-256.`, "success");
    } catch (err) {
      showBanner(err instanceof Error ? err.message : "فشل الإنشاء", "error");
    } finally {
      setCreatingSnap(false);
    }
  };

  const executeSnapshotConfirm = async () => {
    if (!pendingSnapConfirm) return;
    setSnapActionBusy(true);
    try {
      if (pendingSnapConfirm.type === "restore") {
        const res = await fetch(`/api/admin/snapshots/${encodeURIComponent(pendingSnapConfirm.snap.id)}/restore`, {
          method: "POST",
          headers: adminHeaders(),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || "فشل الاستعادة");
        showBanner(`تمت استعادة النظام بالكامل إلى "${pendingSnapConfirm.snap.label}" ومزامنة جميع الأجهزة فوراً.`, "success");
        await fetchAllAdminData();
        onSyncTrigger?.();
      } else if (pendingSnapConfirm.type === "restore_partial") {
        const res = await fetch(
          `/api/admin/snapshots/${encodeURIComponent(pendingSnapConfirm.snap.id)}/restore-partial`,
          {
            method: "POST",
            headers: adminHeaders(true),
            body: JSON.stringify({ sections: partialSections }),
          }
        );
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || "فشل الاستعادة الجزئية");
        showBanner(
          `تمت الاستعادة الجزئية بنجاح للأقسام: ${(data.restoredSections || []).join(" · ")}`,
          "success"
        );
        await fetchAllAdminData();
        onSyncTrigger?.();
      } else {
        const res = await fetch(`/api/admin/snapshots/${encodeURIComponent(pendingSnapConfirm.snap.id)}`, {
          method: "DELETE",
          headers: adminHeaders(),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || "فشل الحذف");
        setSnapshots(Array.isArray(data.snapshots) ? data.snapshots : []);
        showBanner(`تم حذف نقطة الاستعادة "${pendingSnapConfirm.snap.label}".`, "info");
      }
      setPendingSnapConfirm(null);
    } catch (err) {
      showBanner(err instanceof Error ? err.message : "تعذر تنفيذ الإجراء", "error");
    } finally {
      setSnapActionBusy(false);
    }
  };

  const handleForceBroadcast = async () => {
    setBroadcasting(true);
    try {
      const res = await fetch("/api/sync/broadcast", {
        method: "POST",
        headers: adminHeaders(),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.metrics) setMetrics(data.metrics);
        showBanner(`تم بث إشارة المزامنة الفورية إلى ${data.delivered} جهاز متصل بنجاح.`, "success");
        onSyncTrigger?.();
      } else if (res.status === 403) {
        setNeedsUnlock(true);
      }
    } catch {
      showBanner("تعذر إرسال بث المزامنة.", "error");
    } finally {
      setBroadcasting(false);
    }
  };

  const auditRows = useMemo(() => {
    const rawLogs = Array.isArray(masterState?.auditLogs)
      ? (masterState.auditLogs as Array<Record<string, unknown>>)
      : [];
    const q = auditQuery.trim().toLowerCase();
    return rawLogs
      .map((entry) => {
        const user = String(entry.user ?? entry.user_info ?? "النظام");
        const action = String(entry.action ?? entry.text ?? "");
        const time = String(entry.time ?? entry.created_at ?? "—");
        const lower = action.toLowerCase();
        const cat =
          lower.includes("drive") || lower.includes("نسخة") || lower.includes("استعادة")
            ? "backup"
            : lower.includes("محلول") || lower.includes("مخزون") || lower.includes("صرف")
              ? "inventory"
              : lower.includes("موظف") || lower.includes("صلاح") || lower.includes("مرور") || lower.includes("إدارة")
                ? "admin"
                : lower.includes("kpi") || lower.includes("capa") || lower.includes("تشغيلة")
                  ? "quality"
                  : "general";
        return { user, action, time, cat };
      })
      .filter((r) => {
        if (!r.action) return false;
        if (auditCat !== "all" && r.cat !== auditCat) return false;
        if (!q) return true;
        return r.user.toLowerCase().includes(q) || r.action.toLowerCase().includes(q) || r.time.toLowerCase().includes(q);
      });
  }, [masterState, auditQuery, auditCat]);

  const exportAuditCsv = () => {
    const escCell = (v: string) => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = [
      ["الوقت", "المستخدم", "التصنيف", "العملية"].join(","),
      ...auditRows.map((r) => [r.time, r.user, r.cat, r.action].map(escCell).join(",")),
    ];
    const blob = new Blob([`\uFEFF${lines.join("\n")}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `TechnoLabs_AuditLog_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const labHealthSummary = useMemo(() => {
    const inv = Array.isArray(masterState?.inventory) ? (masterState.inventory as Array<Record<string, unknown>>) : [];
    const capas = Array.isArray(masterState?.capaLogs) ? (masterState.capaLogs as Array<Record<string, unknown>>) : [];
    const devices = Array.isArray(masterState?.devices) ? (masterState.devices as Array<Record<string, unknown>>) : [];
    const now = Date.now();
    let criticalStock = 0;
    let expiringSoon = 0;
    for (const item of inv) {
      const pack = Math.max(1, Number(item.pack_size || 1));
      const labUnits = Number(item.lab_boxes || 0) * pack + Number(item.lab_carts || 0);
      if (labUnits <= 1) criticalStock += 1;
      if (typeof item.expiry === "string" && item.expiry.trim()) {
        const expMs = new Date(item.expiry).getTime();
        if (Number.isFinite(expMs)) {
          const days = Math.ceil((expMs - now) / 86400000);
          if (days <= 30) expiringSoon += 1;
        }
      }
    }
    const openCapas = capas.filter((c) => !String(c.status || "").includes("مغلق")).length;
    return {
      criticalStock,
      expiringSoon,
      openCapas,
      devicesCount: devices.length,
    };
  }, [masterState]);

  const planPercent = Math.round((completedTasks.length / ADMIN_PLAN_TASKS.length) * 100);

  const resetAdminPlanCycle = () => {
    setCompletedTasks([]);
    try {
      localStorage.removeItem(PLAN_STORAGE_KEY);
    } catch {}
    showBanner("تم تصفير قائمة خطة الأدمن لبدء دورة متابعة جديدة.", "info");
  };

  const navItems: Array<{ id: AdminSection; label: string; icon: React.ReactNode }> = [
    { id: "screens", label: "التحكم في الشاشات والخواص", icon: <Sliders className="w-4 h-4" aria-hidden="true" /> },
    { id: "ops", label: "الجلسات والأمان والذكاء", icon: <Shield className="w-4 h-4" aria-hidden="true" /> },
    { id: "controls", label: "الاتصالات والأرشيف", icon: <Lock className="w-4 h-4" aria-hidden="true" /> },
    { id: "rbac", label: "الموظفون والصلاحيات", icon: <Users className="w-4 h-4" aria-hidden="true" /> },
    { id: "plan", label: "خطة الأدمن الشاملة (20)", icon: <ClipboardCheck className="w-4 h-4" aria-hidden="true" /> },
    { id: "drive", label: "حفظ الملفات على Drive", icon: <Cloud className="w-4 h-4" aria-hidden="true" /> },
    { id: "snapshots", label: "النسخ الاحتياطي والاستعادة", icon: <Database className="w-4 h-4" aria-hidden="true" /> },
    { id: "audit", label: "سجل التدقيق الشامل", icon: <History className="w-4 h-4" aria-hidden="true" /> },
    { id: "sync", label: "سرعة المزامنة والنطاق", icon: <Zap className="w-4 h-4" aria-hidden="true" /> },
  ];

  // If Admin HMAC session token needs verification (e.g. page reload), prompt clean Admin password verification
  if (needsUnlock) {
    return (
      <div className="flex-1 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-4 py-12 flex items-center justify-center transition-colors" dir="rtl">
        {showForgotRecovery ? (
          <AdminPasswordRecoveryPanel
            onCancel={() => setShowForgotRecovery(false)}
            onRecovered={(token, message) => {
              setShowForgotRecovery(false);
              setUnlockPwd("");
              setUnlockErr("");
              setNeedsUnlock(false);
              onAdminTokenRefreshed?.(token);
              showBanner(message, "success");
            }}
          />
        ) : (
          <form
            onSubmit={handleUnlockSubmit}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-6 shadow-sm space-y-4"
          >
            <div className="flex items-center gap-2.5">
              <Lock className="w-5 h-5 text-sky-700 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <div>
                <h1 className="text-base font-extrabold text-slate-900 dark:text-slate-100">تأكيد جلسة الأدمن الحصرية (32726)</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">هذه الصفحة مخفية تماماً عن المستخدمين ومحصورة بمدير النظام فقط.</p>
              </div>
            </div>

            {unlockErr && (
              <div role="alert" className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs font-semibold text-red-800 dark:text-red-200">
                {unlockErr}
              </div>
            )}

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">كلمة مرور الأدمن</span>
              <input
                type="password"
                required
                autoFocus
                value={unlockPwd}
                onChange={(e) => setUnlockPwd(e.target.value)}
                placeholder="أدخل كلمة مرور الأدمن"
                aria-label="كلمة مرور الأدمن"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-sky-600"
              />
            </label>

            <button
              type="submit"
              disabled={unlockBusy}
              className="w-full py-2.5 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {unlockBusy ? "جاري التحقق..." : "فتح مركز القيادة الإداري"}
            </button>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">هل نسيت كلمة مرور حساب الأدمن؟</span>
              <button
                type="button"
                onClick={() => {
                  setUnlockErr("");
                  setShowForgotRecovery(true);
                }}
                className="font-bold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
              >
                نسيت كلمة المرور؟
              </button>
            </div>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="theme-adaptive-workspace flex-1 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-4 sm:px-6 py-6 pb-20 transition-colors" dir="rtl">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Clean Admin Workspace Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-800">حصرية للأدمن فقط (Jamal Asiri · 32726)</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums" dir="ltr">الأدمن: {controls.adminPhone}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums" dir="ltr">المختبر: {controls.labPhone}</span>
              <span aria-hidden="true">·</span>
              <span className={sseConnected ? "text-emerald-700 font-semibold" : "text-amber-700 font-semibold"}>
                {sseConnected ? "مزامنة لحظية نشطة (SSE)" : "مزامنة قياسية"}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              مركز القيادة والتحكم الشامل للأدمن
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canManageAnnualReports && (
              <button
                type="button"
                data-testid="generate-annual-report-btn"
                onClick={() => setAnnualReportModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 text-xs font-semibold cursor-pointer whitespace-nowrap shadow-xs"
              >
                <FileBarChart2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>توليد التقرير السنوي</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleForceBroadcast}
              disabled={broadcasting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <Zap className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              <span>{broadcasting ? "جاري البث..." : "مزامنة فورية لكل الأجهزة"}</span>
            </button>
            {onOpenDevOps && (
              <button
                type="button"
                onClick={onOpenDevOps}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Shield className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                <span>نطاق Cloudflare و GitHub</span>
              </button>
            )}
          </div>
        </div>

        {/* Top KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">إنجاز خطة الأدمن الشاملة</p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{planPercent}%</p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              {completedTasks.length} من {ADMIN_PLAN_TASKS.length} محور إداري
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">الأجهزة المتصلة لحظياً</p>
            <p className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
              {metrics?.connectedClients ?? (sseConnected ? 1 : 0)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              زمن الاستجابة:{" "}
              <span dir="ltr" className="inline-block font-mono">
                {metrics?.lastPushLatencyMs ? `${metrics.lastPushLatencyMs} ms` : "< 15 ms"}
              </span>
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">طاقم المختبر والمخزون</p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {metrics?.counts.staff ?? staffList.length} / {metrics?.counts.inventory ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">موظف · صنف كاشف مسجل</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">نقاط الاستعادة وأرشيف الحذف</p>
            <p className="text-2xl font-extrabold text-sky-700 mt-1 tabular-nums">
              {snapshots.length} / {deletedArchive.length}
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              حجم القاعدة: <span dir="ltr" className="inline-block font-mono">{metrics?.payloadKb ?? 0} KB</span>
            </p>
          </div>
        </div>

        {/* Toast Notification */}
        {toast && (
          <div
            role="status"
            className={`rounded-lg border px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
              toast.tone === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : toast.tone === "error"
                  ? "bg-red-50 border-red-200 text-red-900"
                  : "bg-sky-50 border-sky-200 text-sky-900"
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
              aria-label="إغلاق الإشعار"
            >
              ✕
            </button>
          </div>
        )}

        {/* Quick Admin Operations Bar + Live Clinical Risk Radar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <button
              type="button"
              onClick={() => onJumpToLabTab?.("inventory")}
              className="text-right hover:underline cursor-pointer"
            >
              <span className="text-slate-500">كواشف حرجة (≤1): </span>
              <span className={`font-bold tabular-nums ${labHealthSummary.criticalStock > 0 ? "text-red-700" : "text-emerald-700"}`}>
                {labHealthSummary.criticalStock}
              </span>
            </button>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <button
              type="button"
              onClick={() => onJumpToLabTab?.("inventory")}
              className="text-right hover:underline cursor-pointer"
            >
              <span className="text-slate-500">قريبة الانتهاء (≤30 يوم): </span>
              <span className={`font-bold tabular-nums ${labHealthSummary.expiringSoon > 0 ? "text-amber-700" : "text-emerald-700"}`}>
                {labHealthSummary.expiringSoon}
              </span>
            </button>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <button
              type="button"
              onClick={() => onJumpToLabTab?.("qualityKpi")}
              className="text-right hover:underline cursor-pointer"
            >
              <span className="text-slate-500">CAPA مفتوحة: </span>
              <span className={`font-bold tabular-nums ${labHealthSummary.openCapas > 0 ? "text-amber-700" : "text-emerald-700"}`}>
                {labHealthSummary.openCapas}
              </span>
            </button>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <button
              type="button"
              onClick={() => onJumpToLabTab?.("devices")}
              className="text-right hover:underline cursor-pointer"
            >
              <span className="text-slate-500">الأجهزة المسجلة: </span>
              <span className="font-bold text-slate-900 tabular-nums">{labHealthSummary.devicesCount}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSection("drive")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 hover:bg-sky-100 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Cloud className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
              <span>حفظ فوري على Drive</span>
            </button>
            <button
              type="button"
              onClick={() => setSection("snapshots")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
              <span>نقطة استعادة سريعة</span>
            </button>
            <button
              type="button"
              onClick={() => onJumpToLabTab?.("adminReports")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Activity className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>تقارير الأدمن الشاملة</span>
            </button>
          </div>
        </div>

        {/* Section Segmented Navigation */}
        <div
          role="tablist"
          aria-label="أقسام مركز الأدمن"
          className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-200/70 rounded-xl"
        >
          {navItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSection(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                  active ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* SECTION 0A: FULL SCREEN & FEATURE GOVERNANCE ENGINE (PACKAGES 1 & 3) */}
        {section === "screens" && (
          <AdminUserGovernancePanel
            mode="screens"
            adminToken={adminToken}
            staffList={staffList}
            onPolicySaved={() => {
              void fetchAllAdminData();
              onSyncTrigger?.();
            }}
            onStatusMessage={showBanner}
          />
        )}

        {/* SECTION 0B: LIVE SESSIONS, EMERGENCY LOCKS, BROADCAST, ACCREDITATION & AI COPILOT (PACKAGES 2, 5, 6) */}
        {section === "ops" && (
          <AdminUserGovernancePanel
            mode="ops"
            adminToken={adminToken}
            staffList={staffList}
            onPolicySaved={() => {
              void fetchAllAdminData();
              onSyncTrigger?.();
            }}
            onStatusMessage={showBanner}
          />
        )}

        {/* SECTION 1: GOD-MODE SYSTEM CONTROLS, CONTACTS & ARCHIVE */}
        {section === "controls" && (
          <AdminSuperControls
            adminToken={adminToken}
            controls={controls}
            deletedArchive={deletedArchive}
            onControlsSaved={(next) => {
              setControls(next);
              onSyncTrigger?.();
            }}
            onArchiveUpdated={(next) => {
              setDeletedArchive(next);
              void fetchAllAdminData();
              onSyncTrigger?.();
            }}
            onJumpToLabTab={onJumpToLabTab}
            onStatusMessage={showBanner}
          />
        )}

        {/* SECTION 2: COMPLETE 6-PILLAR, 20-TASK ADMIN MASTER PLAN */}
        {section === "plan" && (
          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    الخطة التطويرية والتشغيلية الشاملة لحساب الأدمن (جمال عسيري · 32726)
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    تغطي جميع جوانب المختبر الـ 6 بدون استثناء: التشغيل اليومي، الأجهزة، الجودة والاعتماد، الموارد البشرية و RBAC، المخزون، والبنية التحتية و Google Drive.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(["all", "daily", "devices", "quality", "rbac", "supply", "infra"] as const).map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setHorizonFilter(h)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        horizonFilter === h
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {h === "all"
                        ? "كل المحاور (20)"
                        : h === "daily"
                          ? "اليومي والسلامة"
                          : h === "devices"
                            ? "الأجهزة"
                            : h === "quality"
                              ? "الجودة والاعتماد"
                              : h === "rbac"
                                ? "الطاقم و RBAC"
                                : h === "supply"
                                  ? "المخزون والميزانية"
                                  : "Drive والاتصالات"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="font-semibold text-slate-700">نسبة تنفيذ خطة الأدمن الشاملة</span>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-sky-700 tabular-nums">
                      {completedTasks.length}/{ADMIN_PLAN_TASKS.length} ({planPercent}%)
                    </span>
                    {completedTasks.length > 0 && (
                      <button
                        type="button"
                        onClick={resetAdminPlanCycle}
                        className="text-[11px] text-slate-500 hover:text-slate-900 underline cursor-pointer"
                      >
                        بدء دورة جديدة
                      </button>
                    )}
                  </div>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full bg-sky-600 transition-all duration-200" style={{ width: `${planPercent}%` }} />
                </div>
              </div>
            </div>

            {(["daily", "devices", "quality", "rbac", "supply", "infra"] as const)
              .filter((h) => horizonFilter === "all" || horizonFilter === h)
              .map((horizon) => {
                const tasks = ADMIN_PLAN_TASKS.filter((t) => t.horizon === horizon);
                const meta = HORIZON_META[horizon];
                return (
                  <div key={horizon} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{meta.label}</h3>
                        <p className="text-xs text-slate-500">{meta.subtitle}</p>
                      </div>
                      <span className="text-xs font-mono text-slate-600 tabular-nums">
                        {tasks.filter((t) => completedTasks.includes(t.id)).length}/{tasks.length} مكتمل
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {tasks.map((task) => {
                        const done = completedTasks.includes(task.id);
                        return (
                          <div
                            key={task.id}
                            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                          >
                            <label className="flex items-start gap-3 cursor-pointer flex-1">
                              <input
                                type="checkbox"
                                checked={done}
                                onChange={() => togglePlanTask(task.id)}
                                className="mt-1 w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                              />
                              <div className="space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span
                                    className={`text-sm font-bold ${
                                      done ? "line-through text-slate-400" : "text-slate-900"
                                    }`}
                                  >
                                    {task.title}
                                  </span>
                                  <span className="text-[11px] text-slate-500">
                                    · {task.cadence} · {task.priority === "high" ? "أولوية قصوى" : "أولوية متوسطة"}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-600">{task.description}</p>
                                <p className="text-[11px] text-emerald-700 font-medium">الأثر: {task.impact}</p>
                              </div>
                            </label>

                            <button
                              type="button"
                              onClick={() => handlePlanJump(task.targetTab)}
                              className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:border-sky-400 hover:text-sky-700 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              تنفيذ الآن
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
          </div>
        )}

        {/* SECTION 3: STAFF & GRANULAR 11-PERMISSION RBAC */}
        {section === "rbac" && (
          <div className="space-y-5">
            <form onSubmit={handleAddStaff} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-sky-600" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900">إضافة موظف جديد إلى النظام</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <input
                  type="text"
                  required
                  value={newStaff.name}
                  onChange={(e) => setNewStaff((p) => ({ ...p, name: e.target.value }))}
                  placeholder="الاسم الكامل"
                  aria-label="اسم الموظف الجديد"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500"
                />
                <input
                  type="text"
                  required
                  value={newStaff.emp_id}
                  onChange={(e) => setNewStaff((p) => ({ ...p, emp_id: e.target.value }))}
                  placeholder="الرقم الوظيفي"
                  aria-label="الرقم الوظيفي"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500 tabular-nums"
                />
                <input
                  type="tel"
                  dir="ltr"
                  value={newStaff.phone}
                  onChange={(e) => setNewStaff((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="05xxxxxxxx"
                  aria-label="رقم جوال الموظف"
                  className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500 text-left"
                />
                <input
                  type="text"
                  value={newStaff.section}
                  onChange={(e) => setNewStaff((p) => ({ ...p, section: e.target.value }))}
                  placeholder="القسم (CORE LAB)"
                  aria-label="القسم"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500"
                />
                <select
                  value={newStaff.role}
                  onChange={(e) => setNewStaff((p) => ({ ...p, role: e.target.value as StaffItem["role"] }))}
                  aria-label="الدور الوظيفي"
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500"
                >
                  <option value="staff">أخصائي مختبر (Specialist)</option>
                  <option value="head_section">رئيس قسم (Head Section)</option>
                  <option value="supervisor">مشرف جودة (Supervisor)</option>
                  <option value="director">مدير مختبر (Director)</option>
                  <option value="admin">مدير نظام (Admin)</option>
                </select>
                <button
                  type="submit"
                  disabled={addingStaff}
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {addingStaff ? "جاري الإضافة..." : "إضافة ومزامنة"}
                </button>
              </div>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">مصفوفة الصلاحيات الفعلية للنظام (12 صلاحية RBAC)</h3>
                  <p className="text-xs text-slate-500">
                    اختر تصنيف أي موظف (بما في ذلك Head Section) لتحديث دوره وصلاحياته لحظياً عبر جميع الأجهزة.
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={staffRoleFilter}
                    onChange={(e) => setStaffRoleFilter(e.target.value as "all" | StaffItem["role"])}
                    aria-label="تصفية حسب التصنيف الوظيفي"
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 focus:bg-white"
                  >
                    <option value="all">جميع التصنيفات ({staffList.length})</option>
                    <option value="head_section">
                      Head Section ({staffList.filter((s) => s.role === "head_section").length})
                    </option>
                    <option value="supervisor">Supervisor</option>
                    <option value="director">Director</option>
                    <option value="admin">Admin</option>
                    <option value="staff">Specialist</option>
                  </select>
                  <input
                    type="search"
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                    placeholder="ابحث بالاسم أو الرقم الوظيفي..."
                    aria-label="بحث في الموظفين"
                    className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500 w-52"
                  />
                </div>
              </div>

              {loading ? (
                <div className="p-8 text-center text-xs text-slate-500">جاري تحميل قائمة الموظفين...</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs border-collapse">
                    <thead className="bg-slate-200/90 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                      <tr>
                        <th className="py-3 px-4 font-extrabold">الموظف</th>
                        <th className="py-3 px-4 font-extrabold">الدور</th>
                        <th className="py-3 px-4 font-extrabold">الصلاحيات الفعلية داخل التطبيق</th>
                        <th className="py-3 px-4 font-extrabold text-left">إدارة الحساب</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80">
                      {filteredStaff.map((member) => {
                        const isPrimaryAdmin = String(member.emp_id).trim() === "32726";
                        const perms = Array.isArray(member.permissions) ? member.permissions : [];
                        const busy = savingEmpId === member.emp_id;
                        return (
                          <tr key={member.emp_id} className="bg-white dark:bg-slate-900 even:bg-slate-50/90 dark:even:bg-slate-800/45 hover:bg-sky-50/80 dark:hover:bg-sky-950/45 transition-colors align-top">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="font-bold text-slate-900">{member.name}</p>
                                {member.role === "head_section" && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-bold">
                                    Head Section
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                                #{member.emp_id} · {member.section || "LAB"}
                              </p>
                              {member.phone && (
                                <p className="text-[11px] text-slate-500 font-mono tabular-nums" dir="ltr">
                                  {member.phone}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <select
                                disabled={isPrimaryAdmin || busy}
                                value={member.role || "staff"}
                                aria-label={`تغيير دور ${member.name}`}
                                onChange={(e) =>
                                  handleUpdateStaffMember(member.emp_id, {
                                    role: e.target.value as StaffItem["role"],
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 disabled:bg-slate-100"
                              >
                                <option value="admin">Admin</option>
                                <option value="director">Director</option>
                                <option value="supervisor">Supervisor</option>
                                <option value="head_section">Head Section</option>
                                <option value="staff">Specialist</option>
                              </select>
                            </td>
                            <td className="py-3 px-4">
                              <div className="space-y-2 max-w-2xl">
                                <div className="flex items-center justify-between text-[10px] text-slate-500">
                                  <span>تفعيل / تعطيل الصلاحيات لحظياً</span>
                                  <span className="font-mono font-semibold tabular-nums text-slate-700">
                                    {
                                      PERMISSION_MODULES.filter((mod) =>
                                        isPrimaryAdmin && mod.key !== ANNUAL_REPORTS_PERMISSION_KEY
                                          ? true
                                          : perms.includes(mod.key)
                                      ).length
                                    }
                                    /{PERMISSION_MODULES.length} مفعّلة
                                  </span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-1.5">
                                  {PERMISSION_MODULES.map((mod) => {
                                    const isAnnualReportsMod = mod.key === ANNUAL_REPORTS_PERMISSION_KEY;
                                    const checked =
                                      isPrimaryAdmin && !isAnnualReportsMod ? true : perms.includes(mod.key);
                                    const isDisabled = (isPrimaryAdmin && !isAnnualReportsMod) || busy;
                                    return (
                                      <PermissionToggleSwitch
                                        key={mod.key}
                                        label={mod.label}
                                        ariaLabel={`${mod.label} — ${member.name}`}
                                        checked={checked}
                                        disabled={isDisabled}
                                        accent={isAnnualReportsMod ? "emerald" : "sky"}
                                        lockedTitle={
                                          isPrimaryAdmin && !isAnnualReportsMod
                                            ? "صلاحية أساسية محمية لحساب الأدمن الرئيسي (32726)"
                                            : undefined
                                        }
                                        onToggle={() => {
                                          if (isPrimaryAdmin && isAnnualReportsMod) {
                                            const corePerms = PERMISSION_MODULES.map((m) => m.key).filter(
                                              (k) => k !== ANNUAL_REPORTS_PERMISSION_KEY
                                            );
                                            const next = checked
                                              ? corePerms
                                              : [...corePerms, ANNUAL_REPORTS_PERMISSION_KEY];
                                            void handleUpdateStaffMember(member.emp_id, { permissions: next });
                                            return;
                                          }
                                          const next = checked
                                            ? perms.filter((p) => p !== mod.key)
                                            : [...perms, mod.key];
                                          void handleUpdateStaffMember(member.emp_id, { permissions: next });
                                        }}
                                      />
                                    );
                                  })}
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-left">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleResetStaffPassword(member.emp_id, member.name)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-amber-50 hover:border-amber-300 text-slate-700 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  <KeyRound className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                                  <span>تصفير المرور</span>
                                </button>
                                {!isPrimaryAdmin && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setPendingDeleteStaff(member)}
                                    aria-label={`أرشفة وحذف ${member.name}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>أرشفة</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* SECTION 4: GOOGLE DRIVE VAULT */}
        {section === "drive" && (
          <GoogleDriveVault
            adminToken={adminToken}
            masterState={masterState}
            onDatabaseRestored={() => {
              void fetchAllAdminData();
              onSyncTrigger?.();
            }}
            onStatusMessage={showBanner}
          />
        )}

        {/* SECTION 5: SNAPSHOTS & POINT-IN-TIME RECOVERY */}
        {section === "snapshots" && (
          <div className="space-y-5">
            <form
              onSubmit={handleCreateSnapshot}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
            >
              <input
                type="text"
                value={snapshotLabel}
                onChange={(e) => setSnapshotLabel(e.target.value)}
                placeholder="اسم نقطة الاستعادة (مثال: قبل جرد نهاية الشهر)"
                aria-label="اسم نقطة الاستعادة"
                className="flex-1 px-3.5 py-2.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500"
              />
              <button
                type="submit"
                disabled={creatingSnap}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-4 h-4 text-sky-400" aria-hidden="true" />
                <span>{creatingSnap ? "جاري الحفظ..." : "إنشاء نقطة استعادة فورية"}</span>
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">خزنة نقاط الاستعادة المحفوظة على الخادم</h3>
                <span className="text-xs text-slate-500 tabular-nums">{snapshots.length} نقطة متاحة</span>
              </div>

              {snapshots.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-700">لا توجد نقاط استعادة محفوظة بعد</p>
                  <p className="text-xs text-slate-500">
                    أنشئ أول نقطة استعادة قبل أي تعديل كبير لتتمكن من الرجوع إليها بنقرة واحدة في أي وقت.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs border-collapse">
                    <thead className="bg-slate-200/90 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                      <tr>
                        <th className="py-3 px-4 font-extrabold">الوصف</th>
                        <th className="py-3 px-4 font-extrabold">التاريخ</th>
                        <th className="py-3 px-4 font-extrabold">المحتوى</th>
                        <th className="py-3 px-4 font-extrabold">ختم SHA-256</th>
                        <th className="py-3 px-4 font-extrabold text-left">الإجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80">
                      {snapshots.map((snap) => (
                        <tr key={snap.id} className="bg-white dark:bg-slate-900 even:bg-slate-50/90 dark:even:bg-slate-800/45 hover:bg-sky-50/80 dark:hover:bg-sky-950/45 transition-colors">
                          <td className="py-3 px-4 font-bold text-slate-900">{snap.label}</td>
                          <td className="py-3 px-4 text-slate-600 tabular-nums">
                            {new Date(snap.createdAt).toLocaleString("en-GB")}
                          </td>
                          <td className="py-3 px-4 text-slate-600 tabular-nums">
                            {snap.counts.inventory} كاشف · {snap.counts.staff} موظف · {snap.counts.devices} جهاز
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500">{snap.sha256.slice(0, 12)}</td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setPendingSnapConfirm({ type: "restore_partial", snap })}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <Sliders className="w-3 h-3" aria-hidden="true" />
                                <span>استعادة جزئية</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingSnapConfirm({ type: "restore", snap })}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                <span>استعادة كاملة</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingSnapConfirm({ type: "delete", snap })}
                                aria-label={`حذف نقطة الاستعادة ${snap.label}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                                <span>حذف</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* SECTION 6: SEARCHABLE AUDIT LOG */}
        {section === "audit" && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  type="search"
                  value={auditQuery}
                  onChange={(e) => setAuditQuery(e.target.value)}
                  placeholder="ابحث في سجل العمليات..."
                  aria-label="بحث في سجل التدقيق"
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500 w-56"
                />
                <select
                  value={auditCat}
                  onChange={(e) => setAuditCat(e.target.value)}
                  aria-label="تصنيف السجل"
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white"
                >
                  <option value="all">جميع التصنيفات ({auditRows.length})</option>
                  <option value="inventory">المخزون والكواشف</option>
                  <option value="quality">الجودة والتشغيلات</option>
                  <option value="admin">الإدارة والصلاحيات</option>
                  <option value="backup">النسخ الاحتياطي و Drive</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={exportAuditCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>تصدير CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSection("drive")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>أرشفة على Drive</span>
                </button>
              </div>
            </div>

            {auditRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">لا توجد سجلات مطابقة لخيارات البحث الحالية.</div>
            ) : (
              <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                <table className="w-full text-right text-xs border-collapse">
                  <thead className="bg-slate-200/95 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 sticky top-0">
                    <tr>
                      <th className="py-3 px-4 font-extrabold">الوقت</th>
                      <th className="py-3 px-4 font-extrabold">المنفذ</th>
                      <th className="py-3 px-4 font-extrabold">التفاصيل</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-700/80">
                    {auditRows.slice(0, 120).map((row, idx) => (
                      <tr key={`${row.time}-${idx}`} className="bg-white dark:bg-slate-900 even:bg-slate-50/90 dark:even:bg-slate-800/45 hover:bg-sky-50/80 dark:hover:bg-sky-950/45 transition-colors">
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                          {row.time}
                        </td>
                        <td className="py-2.5 px-4 font-semibold text-slate-800 whitespace-nowrap">{row.user}</td>
                        <td className="py-2.5 px-4 text-slate-700">{row.action}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* SECTION 7: REAL-TIME SYNC & DOMAIN MONITOR */}
        {section === "sync" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-slate-900">محرك المزامنة اللحظية (SSE + ETag 304)</h3>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchAllAdminData()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>تحديث القراءات</span>
                </button>
              </div>

              <dl className="divide-y divide-slate-100 text-xs">
                <div className="py-2.5 flex justify-between">
                  <dt className="text-slate-500">حالة قناة البث الفوري (SSE)</dt>
                  <dd className={`font-bold ${sseConnected ? "text-emerald-700" : "text-amber-700"}`}>
                    {sseConnected ? "متصل لحظياً (< 150ms)" : "جاري إعادة الاتصال"}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between">
                  <dt className="text-slate-500">الأجهزة المتصلة حالياً</dt>
                  <dd className="font-mono font-bold tabular-nums">{metrics?.connectedClients ?? 1}</dd>
                </div>
                <div className="py-2.5 flex justify-between">
                  <dt className="text-slate-500">آخر زمن حفظ على الخادم</dt>
                  <dd className="font-mono font-bold tabular-nums" dir="ltr">
                    {metrics?.lastPushLatencyMs ? `${metrics.lastPushLatencyMs} ms` : "< 10 ms"}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between">
                  <dt className="text-slate-500">بصمة الإصدار (Version Hash)</dt>
                  <dd className="font-mono text-slate-700">{metrics?.versionHash || "—"}</dd>
                </div>
                <div className="py-2.5 flex justify-between">
                  <dt className="text-slate-500">حجم قاعدة البيانات المضغوطة</dt>
                  <dd className="font-mono font-bold tabular-nums" dir="ltr">{metrics?.payloadKb ?? 0} KB</dd>
                </div>
                <div className="py-2.5 flex justify-between">
                  <dt className="text-slate-500">آخر تحديث متزامن</dt>
                  <dd className="font-mono tabular-nums text-slate-700">
                    {metrics?.updatedAt ? new Date(metrics.updatedAt).toLocaleString("en-GB") : "—"}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-sky-600" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-slate-900">النطاق Cloudflare و SSL وخطوط النشر</h3>
                </div>
                <button
                  type="button"
                  onClick={() => void checkLiveInfra()}
                  disabled={checkingInfra}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingInfra ? "animate-spin" : ""}`} aria-hidden="true" />
                  <span>فحص حي</span>
                </button>
              </div>

              <dl className="divide-y divide-slate-100 text-xs">
                <div className="py-2 flex justify-between">
                  <dt className="text-slate-500">نطاق الإنتاج</dt>
                  <dd className="font-mono font-bold text-slate-900">technolabs.online</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-slate-500">استجابة HTTP الحية</dt>
                  <dd className="font-mono font-bold tabular-nums text-emerald-700">
                    {infraStatus?.apexHttpStatus ? `HTTP ${infraStatus.apexHttpStatus}` : "جاري الفحص..."}
                  </dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-slate-500">خوادم الأسماء (DNS NS)</dt>
                  <dd className="font-mono text-[11px] text-slate-700">
                    {infraStatus?.nameservers?.length ? infraStatus.nameservers.join(" · ") : "—"}
                  </dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-slate-500">حالة Cloudflare / SSL</dt>
                  <dd className="font-semibold text-slate-800">
                    {infraStatus?.cfConnected
                      ? `${infraStatus.zoneStatus} · SSL: ${infraStatus.sslMode}`
                      : "بحاجة لتوثيق Cloudflare Token في إعدادات البيئة"}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Modal for Snapshot Restore / Partial Restore / Delete */}
      {pendingSnapConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="snapConfirmTitle"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 flex-1">
                <h3 id="snapConfirmTitle" className="text-sm font-bold text-slate-900">
                  {pendingSnapConfirm.type === "restore"
                    ? "تأكيد الاستعادة الكاملة للنظام"
                    : pendingSnapConfirm.type === "restore_partial"
                      ? "الاستعادة الجزئية الدقيقة حسب القسم"
                      : "تأكيد حذف نقطة الاستعادة"}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {pendingSnapConfirm.type === "restore"
                    ? `سيتم استرجاع جميع بيانات المختبر إلى حالة "${pendingSnapConfirm.snap.label}" وبث التحديث فوراً لجميع الأجهزة المتصلة.`
                    : pendingSnapConfirm.type === "restore_partial"
                      ? `اختر الأقسام التي تريد استعادتها فقط من "${pendingSnapConfirm.snap.label}" دون المساس ببقية البيانات الحديثة:`
                      : `هل أنت متأكد من حذف نقطة الاستعادة "${pendingSnapConfirm.snap.label}" نهائياً؟`}
                </p>

                {pendingSnapConfirm.type === "restore_partial" && (
                  <div className="pt-2 space-y-1.5 max-h-56 overflow-y-auto">
                    {PARTIAL_SNAPSHOT_SECTIONS.map((sec) => {
                      const checked = partialSections.includes(sec.key);
                      return (
                        <label
                          key={sec.key}
                          className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer py-1 px-2 rounded hover:bg-slate-50"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setPartialSections((prev) =>
                                e.target.checked
                                  ? Array.from(new Set([...prev, sec.key]))
                                  : prev.filter((k) => k !== sec.key)
                              );
                            }}
                            className="w-4 h-4 rounded border-slate-300 text-indigo-600"
                          />
                          <span className="font-semibold">{sec.label}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPendingSnapConfirm(null)}
                disabled={snapActionBusy}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={executeSnapshotConfirm}
                disabled={
                  snapActionBusy ||
                  (pendingSnapConfirm.type === "restore_partial" && partialSections.length === 0)
                }
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  pendingSnapConfirm.type === "delete"
                    ? "bg-red-600 hover:bg-red-700"
                    : pendingSnapConfirm.type === "restore_partial"
                      ? "bg-indigo-600 hover:bg-indigo-700"
                      : "bg-sky-600 hover:bg-sky-700"
                }`}
              >
                {snapActionBusy
                  ? "جاري التنفيذ..."
                  : pendingSnapConfirm.type === "delete"
                    ? "تأكيد الحذف"
                    : pendingSnapConfirm.type === "restore_partial"
                      ? `استعادة (${partialSections.length}) قسم`
                      : "تأكيد الاستعادة الكاملة"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Staff Archive/Delete */}
      {pendingDeleteStaff && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="staffDeleteConfirmTitle"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h3 id="staffDeleteConfirmTitle" className="text-sm font-bold text-slate-900">
                  تأكيد أرشفة وحذف الموظف
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  هل أنت متأكد من إزالة الموظف "{pendingDeleteStaff.name}" (#{pendingDeleteStaff.emp_id})؟ سيتم حفظ نسخة كاملة من بياناته في أرشيف المحذوفات لإمكانية الاسترجاع في أي وقت.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPendingDeleteStaff(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteStaff}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                تأكيد الأرشفة والحذف
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Annual Report Generation Modal (strictly gated by annual_reports_mgmt permission) */}
      {canManageAnnualReports && (
        <AnnualReportModal
          open={annualReportModalOpen}
          masterState={masterState}
          generatedBy={`Jamal Asiri (${activeUserEmpId})`}
          onClose={() => setAnnualReportModalOpen(false)}
          onReportGenerated={(report, format) => {
            showBanner(
              `تم توليد التقرير السنوي لعام ${report.year} (${format.toUpperCase()}) بنجاح — ختم التحقق: ${report.verificationSeal}`,
              "success"
            );
          }}
        />
      )}
    </div>
  );
};
