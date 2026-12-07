import test from "node:test";
import assert from "node:assert/strict";
import { analyzeInventoryItemForecast, buildSmartPurchasePlan } from "./inventoryForecast";

test("analyzeInventoryItemForecast detects critical low stock, expiry, and predicted stockout", () => {
  const now = new Date("2026-11-16T10:00:00Z");
  const item = {
    id: 1,
    name: "Cobas Glucose HK",
    company: "Roche Diagnostics",
    barcode: "04015630982127",
    expiry: "2026-12-01",
    pack_size: 4,
    lab_boxes: 0,
    lab_carts: 3,
    wh_boxes: 0,
    wh_carts: 2,
  };

  // 10 cartridges consumed over 10 days -> avg 1/day -> 5 total units -> 5 days until stockout
  const events = Array.from({ length: 10 }, (_, idx) => ({
    itemId: 1,
    qty: 1,
    timestamp: new Date(now.getTime() - idx * 24 * 3600 * 1000).toISOString(),
  }));

  const res = analyzeInventoryItemForecast(item, events, now);
  assert.equal(res.totalAvailable, 5);
  assert.ok(res.avgDailyUsage >= 0.9);
  assert.ok(res.daysUntilStockout !== null && res.daysUntilStockout <= 6);
  assert.ok(res.alerts.includes("EXPIRING_SOON"));
  assert.ok(res.alerts.includes("PREDICTED_SHORTAGE"));
  assert.ok(res.recommendedOrderBoxes >= 1);
});

test("buildSmartPurchasePlan sorts most urgent items first and excludes healthy stock", () => {
  const now = new Date("2026-11-16T10:00:00Z");
  const plan = buildSmartPurchasePlan(
    [
      { id: 1, name: "Healthy Kit", expiry: "2028-01-01", pack_size: 4, lab_boxes: 3, wh_boxes: 5 },
      { id: 2, name: "Low Kit", expiry: "2027-06-01", pack_size: 2, lab_carts: 1, wh_carts: 0 },
      { id: 3, name: "Expired & Low", expiry: "2026-10-01", pack_size: 2, lab_carts: 1, wh_carts: 0 },
    ],
    [],
    now
  );
  assert.equal(plan.length, 2);
  assert.equal(plan[0].name, "Expired & Low");
  assert.equal(plan[1].name, "Low Kit");
});
