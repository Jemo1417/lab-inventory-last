export interface InventoryForecastItem {
  id: string | number;
  name: string;
  company?: string;
  category?: string;
  barcode?: string;
  lot?: string;
  expiry?: string;
  pack_size?: number;
  lab_boxes?: number;
  lab_carts?: number;
  wh_boxes?: number;
  wh_carts?: number;
}

export interface DispenseEvent {
  itemId?: string | number;
  barcode?: string;
  name?: string;
  qty: number;
  timestamp: string;
}

export type InventoryAlertType =
  | "EXPIRED"
  | "EXPIRING_SOON"
  | "CRITICAL_LOW"
  | "PREDICTED_SHORTAGE";

export interface ItemForecastResult {
  id: string | number;
  name: string;
  company: string;
  labTotal: number;
  whTotal: number;
  totalAvailable: number;
  avgDailyUsage: number;
  daysUntilStockout: number | null;
  daysUntilExpiry: number | null;
  recommendedOrderBoxes: number;
  recommendedOrderCartridges: number;
  alerts: InventoryAlertType[];
  urgencyScore: number;
}

export function getLabUnits(item: InventoryForecastItem): number {
  return Number(item.lab_boxes || 0) * Math.max(1, Number(item.pack_size || 1)) + Number(item.lab_carts || 0);
}

export function getWarehouseUnits(item: InventoryForecastItem): number {
  return Number(item.wh_boxes || 0) * Math.max(1, Number(item.pack_size || 1)) + Number(item.wh_carts || 0);
}

export function analyzeInventoryItemForecast(
  item: InventoryForecastItem,
  historyEntries: DispenseEvent[] = [],
  nowDate: Date = new Date()
): ItemForecastResult {
  const labTotal = getLabUnits(item);
  const whTotal = getWarehouseUnits(item);
  const totalAvailable = labTotal + whTotal;
  const packSize = Math.max(1, Number(item.pack_size || 1));

  // Expiry analysis
  let daysUntilExpiry: number | null = null;
  if (item.expiry && /^\d{4}-\d{2}-\d{2}/.test(item.expiry)) {
    const expMs = new Date(item.expiry.slice(0, 10) + "T00:00:00Z").getTime();
    const todayMs = Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate());
    if (!Number.isNaN(expMs)) {
      daysUntilExpiry = Math.ceil((expMs - todayMs) / (1000 * 3600 * 24));
    }
  }

  // Consumption history over last 30 days
  const thirtyDaysAgoMs = nowDate.getTime() - 30 * 24 * 3600 * 1000;
  const matchingEvents = historyEntries.filter((ev) => {
    const t = Date.parse(ev.timestamp);
    if (Number.isNaN(t) || t < thirtyDaysAgoMs) return false;
    if (ev.itemId !== undefined && String(ev.itemId) === String(item.id)) return true;
    if (item.barcode && ev.barcode && ev.barcode === item.barcode) return true;
    return false;
  });

  const totalDispensed = matchingEvents.reduce((sum, ev) => sum + Math.max(0, Number(ev.qty || 0)), 0);
  let avgDailyUsage = 0;
  if (matchingEvents.length > 0 && totalDispensed > 0) {
    const oldestTs = Math.min(...matchingEvents.map((e) => Date.parse(e.timestamp)));
    const spanDays = Math.max(1, Math.ceil((nowDate.getTime() - oldestTs) / (1000 * 3600 * 24)));
    avgDailyUsage = Number((totalDispensed / Math.min(30, spanDays)).toFixed(2));
  }

  const daysUntilStockout =
    avgDailyUsage > 0 ? Math.max(0, Math.floor(totalAvailable / avgDailyUsage)) : null;

  const alerts: InventoryAlertType[] = [];
  if (daysUntilExpiry !== null && daysUntilExpiry < 0) {
    alerts.push("EXPIRED");
  } else if (daysUntilExpiry !== null && daysUntilExpiry <= 30) {
    alerts.push("EXPIRING_SOON");
  }
  if (labTotal <= 1) {
    alerts.push("CRITICAL_LOW");
  }
  if (daysUntilStockout !== null && daysUntilStockout <= 14) {
    alerts.push("PREDICTED_SHORTAGE");
  }

  // Recommended 30-day stock buffer minus currently available non-expired units
  const thirtyDayNeed = avgDailyUsage > 0 ? Math.ceil(avgDailyUsage * 30) : Math.max(packSize * 2, 4);
  const usableUnits = daysUntilExpiry !== null && daysUntilExpiry < 0 ? 0 : totalAvailable;
  const deficit = Math.max(0, thirtyDayNeed - usableUnits);
  const recommendedOrderCartridges = alerts.length > 0 ? Math.max(packSize, deficit) : 0;
  const recommendedOrderBoxes =
    recommendedOrderCartridges > 0 ? Math.ceil(recommendedOrderCartridges / packSize) : 0;

  let urgencyScore = 0;
  if (alerts.includes("EXPIRED")) urgencyScore += 100;
  if (alerts.includes("CRITICAL_LOW")) urgencyScore += 80;
  if (alerts.includes("PREDICTED_SHORTAGE")) urgencyScore += 50;
  if (alerts.includes("EXPIRING_SOON")) urgencyScore += 40;

  return {
    id: item.id,
    name: item.name,
    company: item.company || "",
    labTotal,
    whTotal,
    totalAvailable,
    avgDailyUsage,
    daysUntilStockout,
    daysUntilExpiry,
    recommendedOrderBoxes,
    recommendedOrderCartridges,
    alerts,
    urgencyScore,
  };
}

export function buildSmartPurchasePlan(
  inventory: InventoryForecastItem[],
  historyEntries: DispenseEvent[] = [],
  nowDate: Date = new Date()
): ItemForecastResult[] {
  return inventory
    .map((it) => analyzeInventoryItemForecast(it, historyEntries, nowDate))
    .filter((res) => res.alerts.length > 0)
    .sort((a, b) => b.urgencyScore - a.urgencyScore);
}
