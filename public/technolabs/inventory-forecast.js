(function (globalScope) {
  function getLabUnits(item) {
    return Number(item.lab_boxes || 0) * Math.max(1, Number(item.pack_size || 1)) + Number(item.lab_carts || 0);
  }
  function getWhUnits(item) {
    return Number(item.wh_boxes || 0) * Math.max(1, Number(item.pack_size || 1)) + Number(item.wh_carts || 0);
  }

  function analyzeInventoryItemForecast(item, historyEntries, nowDate) {
    var now = nowDate instanceof Date ? nowDate : new Date();
    var hist = Array.isArray(historyEntries) ? historyEntries : [];
    var labTotal = getLabUnits(item);
    var whTotal = getWhUnits(item);
    var totalAvailable = labTotal + whTotal;
    var packSize = Math.max(1, Number(item.pack_size || 1));

    var daysUntilExpiry = null;
    if (item.expiry && /^\d{4}-\d{2}-\d{2}/.test(item.expiry)) {
      var expMs = new Date(item.expiry.slice(0, 10) + "T00:00:00Z").getTime();
      var todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      if (!Number.isNaN(expMs)) {
        daysUntilExpiry = Math.ceil((expMs - todayMs) / (1000 * 3600 * 24));
      }
    }

    var thirtyDaysAgoMs = now.getTime() - 30 * 24 * 3600 * 1000;
    var matching = hist.filter(function (ev) {
      var t = Date.parse(ev.timestamp);
      if (Number.isNaN(t) || t < thirtyDaysAgoMs) return false;
      if (ev.itemId !== undefined && String(ev.itemId) === String(item.id)) return true;
      if (item.barcode && ev.barcode && ev.barcode === item.barcode) return true;
      return false;
    });

    var totalDispensed = matching.reduce(function (s, ev) { return s + Math.max(0, Number(ev.qty || 0)); }, 0);
    var avgDailyUsage = 0;
    if (matching.length > 0 && totalDispensed > 0) {
      var oldestTs = Math.min.apply(null, matching.map(function (e) { return Date.parse(e.timestamp); }));
      var spanDays = Math.max(1, Math.ceil((now.getTime() - oldestTs) / (1000 * 3600 * 24)));
      avgDailyUsage = Number((totalDispensed / Math.min(30, spanDays)).toFixed(2));
    }

    var daysUntilStockout = avgDailyUsage > 0 ? Math.max(0, Math.floor(totalAvailable / avgDailyUsage)) : null;

    var alerts = [];
    if (daysUntilExpiry !== null && daysUntilExpiry < 0) alerts.push("EXPIRED");
    else if (daysUntilExpiry !== null && daysUntilExpiry <= 30) alerts.push("EXPIRING_SOON");
    if (labTotal <= 1) alerts.push("CRITICAL_LOW");
    if (daysUntilStockout !== null && daysUntilStockout <= 14) alerts.push("PREDICTED_SHORTAGE");

    var thirtyDayNeed = avgDailyUsage > 0 ? Math.ceil(avgDailyUsage * 30) : Math.max(packSize * 2, 4);
    var usableUnits = daysUntilExpiry !== null && daysUntilExpiry < 0 ? 0 : totalAvailable;
    var deficit = Math.max(0, thirtyDayNeed - usableUnits);
    var recommendedOrderCartridges = alerts.length > 0 ? Math.max(packSize, deficit) : 0;
    var recommendedOrderBoxes = recommendedOrderCartridges > 0 ? Math.ceil(recommendedOrderCartridges / packSize) : 0;

    var urgencyScore = 0;
    if (alerts.indexOf("EXPIRED") !== -1) urgencyScore += 100;
    if (alerts.indexOf("CRITICAL_LOW") !== -1) urgencyScore += 80;
    if (alerts.indexOf("PREDICTED_SHORTAGE") !== -1) urgencyScore += 50;
    if (alerts.indexOf("EXPIRING_SOON") !== -1) urgencyScore += 40;

    return {
      id: item.id,
      name: item.name,
      company: item.company || "",
      labTotal: labTotal,
      whTotal: whTotal,
      totalAvailable: totalAvailable,
      avgDailyUsage: avgDailyUsage,
      daysUntilStockout: daysUntilStockout,
      daysUntilExpiry: daysUntilExpiry,
      recommendedOrderBoxes: recommendedOrderBoxes,
      recommendedOrderCartridges: recommendedOrderCartridges,
      alerts: alerts,
      urgencyScore: urgencyScore
    };
  }

  function buildSmartPurchasePlan(inventory, historyEntries, nowDate) {
    return (Array.isArray(inventory) ? inventory : [])
      .map(function (it) { return analyzeInventoryItemForecast(it, historyEntries, nowDate); })
      .filter(function (res) { return res.alerts.length > 0; })
      .sort(function (a, b) { return b.urgencyScore - a.urgencyScore; });
  }

  globalScope.analyzeInventoryItemForecast = analyzeInventoryItemForecast;
  globalScope.buildSmartPurchasePlan = buildSmartPurchasePlan;
})(typeof window !== "undefined" ? window : globalThis);
