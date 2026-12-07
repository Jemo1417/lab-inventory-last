import {
  classifyInventoryItemForAudit,
  type NormalizedAuditInventoryRow,
} from "./inventoryAuditHelpers";

export interface InventoryAuditSourceInput {
  reagents?: Array<Record<string, unknown>> | null;
  masterState?: Record<string, unknown> | null;
  localConsumptionEvents?: Array<Record<string, unknown>> | null;
  spreadsheetTitle?: string;
  preparedBy?: string;
  facilityName?: string;
  filterLabel?: string;
  referenceDate?: Date;
}

export interface InventoryAuditSheetTabData {
  tabTitle: string;
  rows: Array<Array<string | number>>;
}

export interface InventoryAuditWorkbookPayload {
  title: string;
  generatedAtIso: string;
  preparedBy: string;
  summaryStats: {
    totalItems: number;
    totalUnits: number;
    nominalCount: number;
    lowStockCount: number;
    expiringSoonCount: number;
    expiredCount: number;
    auditEntriesCount: number;
  };
  tabs: [
    InventoryAuditSheetTabData,
    InventoryAuditSheetTabData,
    InventoryAuditSheetTabData,
  ];
}

export interface CreatedSheetTabMeta {
  sheetId: number;
  title: string;
}

function asRecords(val: unknown): Array<Record<string, unknown>> {
  return Array.isArray(val)
    ? (val.filter((x) => x && typeof x === "object") as Array<Record<string, unknown>>)
    : [];
}

/**
 * Prevents spreadsheet formula injection (CSV/Sheets injection) on untrusted text cells
 * while preserving numeric values and intentional dashboard formulas constructed by our builder.
 */
export function sanitizeSheetTextCell(value: unknown): string {
  const s = String(value ?? "").replace(/\r?\n/g, " ").trim();
  if (!s) return "";
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function normalizeAuditTrailRows(
  masterState: Record<string, unknown> | null | undefined,
  localConsumptionEvents: Array<Record<string, unknown>> | null | undefined
): Array<Array<string | number>> {
  const rows: Array<Array<string | number>> = [
    ["Timestamp", "User / Staff", "Event Type", "Reagent / Details", "Source"],
  ];

  const masterLogs = asRecords(masterState?.auditLogs);
  for (const log of masterLogs.slice(0, 250)) {
    const ts = sanitizeSheetTextCell(log.time || log.created_at || log.timestamp || "—");
    const user = sanitizeSheetTextCell(log.user || log.user_info || log.emp_id || "Lab Staff");
    const action = sanitizeSheetTextCell(log.action || log.text || log.details || "");
    if (!action) continue;
    rows.push([ts, user, "System Audit", action, "Worker Database"]);
  }

  const consumption = asRecords(localConsumptionEvents);
  for (const ev of consumption.slice(-150).reverse()) {
    const ts = sanitizeSheetTextCell(ev.date || ev.timestamp || "—");
    const name = sanitizeSheetTextCell(ev.reagentName || ev.reagentId || "Reagent");
    const cat = sanitizeSheetTextCell(ev.category || "Inventory");
    const units = Math.max(0, Number(ev.units || 0));
    rows.push([
      ts,
      "Active Session",
      "Stock Adjustment (-)",
      `${name} (${cat}) — Consumed ${units} unit(s)`,
      sanitizeSheetTextCell(ev.source || "Inventory Dashboard"),
    ]);
  }

  if (rows.length === 1) {
    rows.push([
      new Date().toISOString().slice(0, 19).replace("T", " "),
      "System",
      "Snapshot Export",
      "No stock adjustments or audit log events recorded yet.",
      "TechnoLabs Pro",
    ]);
  }

  return rows;
}

export function mergeInventoryAuditRows(
  reagents: Array<Record<string, unknown>> | null | undefined,
  masterState: Record<string, unknown> | null | undefined,
  refDate: Date
): NormalizedAuditInventoryRow[] {
  const primary = asRecords(reagents);
  const secondary = asRecords(masterState?.inventory);

  // Combine both sources by unique key (id or lot+name) without duplicating identical items
  const combined: NormalizedAuditInventoryRow[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (raw: Record<string, unknown>, idx: number, sourceTag: string) => {
    const normalized = classifyInventoryItemForAudit(raw, refDate, idx, sourceTag);
    const dedupeKey = `${normalized.name.toLowerCase()}::${normalized.lotNumber.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    combined.push(normalized);
  };

  primary.forEach((item, idx) => pushUnique(item, idx, "Inventory Dashboard"));
  secondary.forEach((item, idx) => pushUnique(item, idx, "Central Lab Archive"));

  return combined;
}

/**
 * Builds a complete 3-tab Google Sheets audit & management workbook payload
 * with dynamic Google Sheets summary formulas (COUNTA, SUM, COUNTIF).
 */
export function buildInventoryAuditWorkbookPayload(
  input: InventoryAuditSourceInput
): InventoryAuditWorkbookPayload {
  const ref = input.referenceDate ?? new Date();
  const dateStamp = ref.toISOString().slice(0, 10);
  const generatedAtIso = ref.toISOString();
  const title =
    (input.spreadsheetTitle || "").trim() ||
    `TechnoLab Inventory Audit & Management Report (${dateStamp})`;
  const preparedBy = (input.preparedBy || "").trim() || "Clinical Laboratory Operations";
  const facilityName =
    (input.facilityName || "").trim() || "Al Hayat National Hospital — Abha (TechnoLabs Pro)";
  const filterLabel = (input.filterLabel || "").trim() || "All Categories / Full Inventory";

  const items = mergeInventoryAuditRows(input.reagents, input.masterState, ref);

  let totalUnits = 0;
  let nominalCount = 0;
  let lowStockCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;

  const categoryTotals = new Map<string, { items: number; units: number; alerts: number }>();

  for (const item of items) {
    totalUnits += item.quantity;
    if (item.status === "expired") expiredCount += 1;
    else if (item.status === "expiring") expiringSoonCount += 1;
    else if (item.status === "low") lowStockCount += 1;
    else nominalCount += 1;

    const prev = categoryTotals.get(item.category) || { items: 0, units: 0, alerts: 0 };
    prev.items += 1;
    prev.units += item.quantity;
    if (item.status !== "nominal") prev.alerts += 1;
    categoryTotals.set(item.category, prev);
  }

  const ledgerLastRow = Math.max(2, items.length + 1);

  // Tab 1: Executive Summary (uses dynamic Sheets formulas referencing 'Inventory Ledger')
  const summaryRows: Array<Array<string | number>> = [
    ["Management Metric / KPI", "Value", "Audit Formula / Reference", "Compliance Note"],
    ["Facility", sanitizeSheetTextCell(facilityName), "Metadata", "CBAHI / CAP Readiness"],
    ["Report Scope", sanitizeSheetTextCell(filterLabel), "Filter Scope", "Export Snapshot"],
    ["Export Timestamp (UTC)", generatedAtIso, "ISO-8601", "Immutable Audit Stamp"],
    ["Prepared By", sanitizeSheetTextCell(preparedBy), "Operator", "Authorized Staff"],
    [
      "Total Tracked Reagent Lots",
      `=COUNTA('Inventory Ledger'!A2:A${ledgerLastRow})`,
      "Dynamic Count",
      `${items.length} line item(s) exported`,
    ],
    [
      "Total Stock Units on Hand",
      `=SUM('Inventory Ledger'!H2:H${ledgerLastRow})`,
      "Dynamic Sum",
      `${totalUnits} total physical unit(s)`,
    ],
    [
      "Nominal / Compliant Lots",
      `=COUNTIF('Inventory Ledger'!M2:M${ledgerLastRow},"Nominal")`,
      "FEFO Compliant",
      `${nominalCount} compliant item(s)`,
    ],
    [
      "Low Stock Alerts (<= Min)",
      `=COUNTIF('Inventory Ledger'!M2:M${ledgerLastRow},"Low Stock")`,
      "Reorder Trigger",
      `${lowStockCount} item(s) require PO`,
    ],
    [
      "Expiring Soon (<= 30 Days)",
      `=COUNTIF('Inventory Ledger'!M2:M${ledgerLastRow},"Expiring Soon")`,
      "FEFO Watch",
      `${expiringSoonCount} lot(s) expiring within 30 days`,
    ],
    [
      "Expired Lots (Quarantine Required)",
      `=COUNTIF('Inventory Ledger'!M2:M${ledgerLastRow},"Expired")`,
      "Immediate Action",
      `${expiredCount} expired lot(s) flagged`,
    ],
    ["", "", "", ""],
    ["Category Breakdown", "Item Count", "Total Units", "Attention / Alert Count"],
  ];

  for (const [cat, agg] of Array.from(categoryTotals.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    summaryRows.push([sanitizeSheetTextCell(cat), agg.items, agg.units, agg.alerts]);
  }

  // Tab 2: Inventory Ledger
  const ledgerRows: Array<Array<string | number>> = [
    [
      "Item ID",
      "Reagent Name",
      "Category",
      "Lot Number",
      "Barcode / Symbology",
      "Supplier",
      "Storage Temp",
      "Current Qty",
      "Min Threshold",
      "Unit",
      "Expiry Date",
      "Days to Expiry",
      "Audit Status",
      "Management Action",
      "Data Source",
    ],
  ];

  for (const item of items) {
    ledgerRows.push([
      sanitizeSheetTextCell(item.id),
      sanitizeSheetTextCell(item.name),
      sanitizeSheetTextCell(item.category),
      sanitizeSheetTextCell(item.lotNumber),
      sanitizeSheetTextCell(item.barcodeLabel),
      sanitizeSheetTextCell(item.supplier),
      sanitizeSheetTextCell(item.storageTemp),
      item.quantity,
      item.minThreshold,
      sanitizeSheetTextCell(item.unit),
      sanitizeSheetTextCell(item.expiryDate),
      item.daysToExpiry === null ? "—" : item.daysToExpiry,
      item.auditStatusEn,
      sanitizeSheetTextCell(item.recommendedAction),
      sanitizeSheetTextCell(item.sourceTag),
    ]);
  }

  // Tab 3: Audit Trail
  const auditRows = normalizeAuditTrailRows(input.masterState, input.localConsumptionEvents);

  return {
    title,
    generatedAtIso,
    preparedBy,
    summaryStats: {
      totalItems: items.length,
      totalUnits,
      nominalCount,
      lowStockCount,
      expiringSoonCount,
      expiredCount,
      auditEntriesCount: Math.max(0, auditRows.length - 1),
    },
    tabs: [
      { tabTitle: "Executive Summary", rows: summaryRows },
      { tabTitle: "Inventory Ledger", rows: ledgerRows },
      { tabTitle: "Audit Trail", rows: auditRows },
    ],
  };
}

/**
 * Builds Google Sheets batchUpdate formatting requests matched by exact sheetId
 * returned from spreadsheet creation (never assuming hardcoded sheet IDs).
 */
export function buildSpreadsheetFormatRequests(
  createdSheets: CreatedSheetTabMeta[]
): Array<Record<string, unknown>> {
  const requests: Array<Record<string, unknown>> = [];

  for (const sheet of createdSheets) {
    // 1. Freeze top header row
    requests.push({
      updateSheetProperties: {
        properties: {
          sheetId: sheet.sheetId,
          gridProperties: { frozenRowCount: 1 },
        },
        fields: "gridProperties.frozenRowCount",
      },
    });

    // 2. Clean bold dark-slate header styling on row 1
    requests.push({
      repeatCell: {
        range: {
          sheetId: sheet.sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.06, green: 0.09, blue: 0.16 },
            textFormat: {
              foregroundColor: { red: 1, green: 1, blue: 1 },
              bold: true,
              fontSize: 10,
            },
            horizontalAlignment: "LEFT",
            verticalAlignment: "MIDDLE",
          },
        },
        fields:
          "userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment)",
      },
    });

    // 3. Auto-resize columns to fit exported content cleanly
    requests.push({
      autoResizeDimensions: {
        dimensions: {
          sheetId: sheet.sheetId,
          dimension: "COLUMNS",
          startIndex: 0,
          endIndex: 16,
        },
      },
    });
  }

  return requests;
}
