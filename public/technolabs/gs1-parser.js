(function (globalScope) {
  var FNC1 = "\u001d";

  function formatGs1YyMmDd(yymmdd) {
    if (!/^\d{6}$/.test(yymmdd)) return "";
    var yy = Number(yymmdd.slice(0, 2));
    var mm = Number(yymmdd.slice(2, 4));
    var dd = Number(yymmdd.slice(4, 6));
    if (mm < 1 || mm > 12) return "";
    var year = 2000 + yy;
    if (dd === 0) {
      dd = new Date(Date.UTC(year, mm, 0)).getUTCDate();
    }
    var maxDay = new Date(Date.UTC(year, mm, 0)).getUTCDate();
    if (dd < 1 || dd > maxDay) return "";
    return (
      String(year).padStart(4, "0") +
      "-" +
      String(mm).padStart(2, "0") +
      "-" +
      String(dd).padStart(2, "0")
    );
  }

  function isValidGs1Date6(sixDigits) {
    return Boolean(formatGs1YyMmDd(sixDigits));
  }

  function formatJulianYyJjj(yyjjj) {
    if (!/^\d{5}$/.test(yyjjj)) return "";
    var year = 2000 + Number(yyjjj.slice(0, 2));
    var jjj = Number(yyjjj.slice(2, 5));
    if (jjj < 1 || jjj > 366) return "";
    var d = new Date(Date.UTC(year, 0, jjj));
    return (
      String(d.getUTCFullYear()).padStart(4, "0") +
      "-" +
      String(d.getUTCMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getUTCDate()).padStart(2, "0")
    );
  }

  var INVALID_LOT_MAP = {
    "": true,
    "-": true,
    "--": true,
    "N/A": true,
    "NA": true,
    "NONE": true,
    "NULL": true,
    "UNKNOWN": true,
    "LOT": true,
    "BATCH": true,
    "REF": true,
    "LIST": true,
    "LN": true,
    "SN": true,
    "EXP": true,
    "MFG": true,
    "GTIN": true,
    "IVD": true
  };

  function cleanLotNumber(raw) {
    var s = String(raw || "").trim();
    if (!s) return "";
    s = s
      .replace(/[\u001c-\u001f]/g, "")
      .replace(
        /^(?:[\[\(\{\|]\s*(?:LOT|L0T|1OT|LDT|BATCH|CH-?B|10)\s*[\]\)\}\|]\s*[:.#=\-]?|(?:LOT|L0T|1OT|LDT|BATCH|CH-?B)(?:\s*(?:NO\.?|NUM\.?|NUMBER|#))?(?:\s*[:.#=\-]\s*|\s+))/i,
        ""
      )
      .replace(/^[\s:;#=\-\[\(\|]+/, "")
      .replace(/[\s,;:\]\)\|]+$/, "")
      .trim();
    if (!s || s.length < 2 || s.length > 24) return "";
    if (INVALID_LOT_MAP[s.toUpperCase()]) return "";
    if (/^20\d{2}[-/.]\d{1,2}(?:[-/.]\d{1,2})?$/.test(s)) return "";
    return s;
  }

  var MONTHS = {
    JAN: 1, JANUARY: 1,
    FEB: 2, FEBRUARY: 2,
    MAR: 3, MARCH: 3,
    APR: 4, APRIL: 4,
    MAY: 5,
    JUN: 6, JUNE: 6,
    JUL: 7, JULY: 7,
    AUG: 8, AUGUST: 8,
    SEP: 9, SEPT: 9, SEPTEMBER: 9,
    OCT: 10, OCTOBER: 10,
    NOV: 11, NOVEMBER: 11,
    DEC: 12, DECEMBER: 12
  };

  function normalizeIsoDate(input) {
    var val = String(input || "").trim();
    if (!val) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
    if (/^\d{6}$/.test(val)) return formatGs1YyMmDd(val);
    var ymd = val.match(/^(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})$/);
    if (ymd) {
      return ymd[1] + "-" + ymd[2].padStart(2, "0") + "-" + ymd[3].padStart(2, "0");
    }
    var dmy = val.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
    if (dmy) {
      var a = Number(dmy[1]);
      var b = Number(dmy[2]);
      var day = b > 12 && a <= 12 ? b : a;
      var month = b > 12 && a <= 12 ? a : b;
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return dmy[3] + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
      }
    }
    var dmy2 = val.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2})$/);
    if (dmy2) {
      var d2 = Number(dmy2[1]);
      var m2 = Number(dmy2[2]);
      var y2 = 2000 + Number(dmy2[3]);
      if (m2 >= 1 && m2 <= 12 && d2 >= 1 && d2 <= 31) {
        return String(y2) + "-" + String(m2).padStart(2, "0") + "-" + String(d2).padStart(2, "0");
      }
    }
    var ym = val.match(/^(\d{4})[\/.-](\d{1,2})$/);
    if (ym) {
      var yy = Number(ym[1]);
      var mm = Number(ym[2]);
      if (mm >= 1 && mm <= 12) {
        var ld = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
        return String(yy) + "-" + String(mm).padStart(2, "0") + "-" + String(ld).padStart(2, "0");
      }
    }
    var my = val.match(/^(\d{1,2})[\/.-](\d{4})$/);
    if (my) {
      var m3 = Number(my[1]);
      var y3 = Number(my[2]);
      if (m3 >= 1 && m3 <= 12) {
        var ld3 = new Date(Date.UTC(y3, m3, 0)).getUTCDate();
        return String(y3) + "-" + String(m3).padStart(2, "0") + "-" + String(ld3).padStart(2, "0");
      }
    }
    var dMonY = val.toUpperCase().match(/^(\d{1,2})[\s.-]+([A-Z]{3,9})[\s.-]+(\d{2,4})$/);
    if (dMonY && MONTHS[dMonY[2]]) {
      var m4 = MONTHS[dMonY[2]];
      var d4 = Number(dMonY[1]);
      var y4 = dMonY[3].length === 2 ? 2000 + Number(dMonY[3]) : Number(dMonY[3]);
      if (d4 >= 1 && d4 <= 31) {
        return String(y4) + "-" + String(m4).padStart(2, "0") + "-" + String(d4).padStart(2, "0");
      }
    }
    var monY = val.toUpperCase().match(/^([A-Z]{3,9})[\s./-]+(\d{2,4})$/);
    if (monY && MONTHS[monY[1]]) {
      var m5 = MONTHS[monY[1]];
      var y5 = monY[2].length === 2 ? 2000 + Number(monY[2]) : Number(monY[2]);
      var ld5 = new Date(Date.UTC(y5, m5, 0)).getUTCDate();
      return String(y5) + "-" + String(m5).padStart(2, "0") + "-" + String(ld5).padStart(2, "0");
    }
    return "";
  }

  function makeEmptyResult(original) {
    return {
      raw: original,
      isGs1: false,
      isQrStructured: false,
      qrUrl: "",
      barcode: "",
      gtin: "",
      lot: "",
      expiry: "",
      serial: "",
      ref: "",
      name: "",
      company: "",
      category: "",
      pack_size: 0
    };
  }

  function tryParseStructuredQr(cleaned, original) {
    // 1. JSON payload inside QR Code
    if (cleaned.charAt(0) === "{" && cleaned.charAt(cleaned.length - 1) === "}") {
      try {
        var obj = JSON.parse(cleaned);
        if (obj && typeof obj === "object" && !Array.isArray(obj)) {
          var gtinVal = String(obj.gtin || obj.ean || obj.barcode || obj.code || obj.ref || "").trim();
          var lotVal = cleanLotNumber(obj.lot || obj.batch || obj.lotNumber || obj.lot_no || "");
          var expVal = normalizeIsoDate(obj.expiry || obj.exp || obj.expiryDate || obj.expDate || "");
          var nameVal = String(obj.name || obj.reagent || obj.reagentName || obj.product || obj.title || "").trim();
          var compVal = String(obj.company || obj.manufacturer || obj.brand || obj.vendor || "").trim();
          var catVal = String(obj.category || obj.dept || obj.department || "").trim();
          var serVal = String(obj.serial || obj.sn || "").trim();
          var packVal = Number(obj.pack_size || obj.packSize || obj.pack || 0) || 0;
          if (gtinVal || lotVal || expVal || nameVal || compVal) {
            var res = makeEmptyResult(original);
            res.isQrStructured = true;
            res.barcode = gtinVal || original;
            res.gtin = /^\d{8,14}$/.test(gtinVal) ? gtinVal : "";
            res.lot = lotVal;
            res.expiry = expVal;
            res.serial = serVal;
            res.name = nameVal;
            res.company = compVal;
            res.category = catVal;
            res.pack_size = packVal;
            return res;
          }
        }
      } catch (e) {}
    }

    // 2. GS1 Digital Link or URL QR Code
    if (/^https?:\/\//i.test(cleaned)) {
      try {
        var u = new URL(cleaned);
        var pathParts = u.pathname.split("/").filter(Boolean);
        var dlGtin = "";
        var dlLot = "";
        var dlExp = "";
        var dlSerial = "";
        var dlIsGs1 = false;

        for (var i = 0; i < pathParts.length - 1; i++) {
          var seg = pathParts[i];
          var nextSeg = decodeURIComponent(pathParts[i + 1] || "").trim();
          if ((seg === "01" || seg === "02") && /^\d{8,14}$/.test(nextSeg)) {
            dlGtin = nextSeg;
            dlIsGs1 = true;
            i++;
          } else if (seg === "10" && nextSeg) {
            dlLot = cleanLotNumber(nextSeg);
            dlIsGs1 = true;
            i++;
          } else if (seg === "21" && nextSeg) {
            dlSerial = nextSeg;
            dlIsGs1 = true;
            i++;
          } else if (seg === "17" && /^\d{6}$/.test(nextSeg)) {
            dlExp = formatGs1YyMmDd(nextSeg);
            dlIsGs1 = true;
            i++;
          }
        }

        var qp = u.searchParams;
        if (!dlGtin) {
          var qGtin = (qp.get("01") || qp.get("gtin") || qp.get("barcode") || qp.get("code") || qp.get("ref") || "").trim();
          if (qGtin) dlGtin = qGtin;
        }
        if (!dlLot) {
          dlLot = cleanLotNumber(qp.get("10") || qp.get("lot") || qp.get("batch") || "");
        }
        if (!dlExp) {
          var qExp = (qp.get("17") || qp.get("exp") || qp.get("expiry") || "").trim();
          if (qExp) dlExp = normalizeIsoDate(qExp);
        }
        if (!dlSerial) {
          dlSerial = (qp.get("21") || qp.get("sn") || qp.get("serial") || "").trim();
        }
        var qName = (qp.get("name") || qp.get("reagent") || qp.get("product") || "").trim();
        var qCompany = (qp.get("company") || qp.get("brand") || qp.get("mfg") || "").trim();

        var urlRes = makeEmptyResult(original);
        urlRes.isQrStructured = true;
        urlRes.isGs1 = dlIsGs1;
        urlRes.qrUrl = cleaned;
        urlRes.barcode = dlGtin || cleaned;
        urlRes.gtin = /^\d{8,14}$/.test(dlGtin) ? dlGtin : "";
        urlRes.lot = dlLot;
        urlRes.expiry = dlExp;
        urlRes.serial = dlSerial;
        urlRes.name = qName;
        urlRes.company = qCompany;
        return urlRes;
      } catch (e) {}
    }

    // 3. Key-value text QR Code
    if (/(?:^|[;|\n,])\s*(?:NAME|REAGENT|PRODUCT|LOT|BATCH|EXP|EXPIRY|GTIN|BARCODE|REF|COMPANY|BRAND)\s*[:=]/i.test(cleaned)) {
      var kvPairs = cleaned.split(/[;|\n]+/);
      var kvRes = makeEmptyResult(original);
      var hitCount = 0;
      for (var k = 0; k < kvPairs.length; k++) {
        var line = kvPairs[k].trim();
        var sepIdx = line.search(/[:=]/);
        if (sepIdx <= 0) continue;
        var key = line.slice(0, sepIdx).trim().toUpperCase();
        var val = line.slice(sepIdx + 1).trim();
        if (!val) continue;
        if (key === "NAME" || key === "REAGENT" || key === "PRODUCT") { kvRes.name = val; hitCount++; }
        else if (key === "COMPANY" || key === "BRAND" || key === "MANUFACTURER") { kvRes.company = val; hitCount++; }
        else if (key === "CATEGORY" || key === "DEPT") { kvRes.category = val; hitCount++; }
        else if (key === "LOT" || key === "BATCH" || key === "LOT NO") {
          var cLot = cleanLotNumber(val);
          if (cLot) { kvRes.lot = cLot; hitCount++; }
        }
        else if (key === "EXP" || key === "EXPIRY" || key === "EXP DATE") { kvRes.expiry = normalizeIsoDate(val) || val; hitCount++; }
        else if (key === "GTIN" || key === "BARCODE" || key === "EAN" || key === "REF" || key === "CODE" || key === "LN") {
          kvRes.barcode = val;
          if (/^\d{8,14}$/.test(val)) kvRes.gtin = val;
          hitCount++;
        }
        else if (key === "SN" || key === "SERIAL") { kvRes.serial = val; hitCount++; }
        else if (key === "PACK" || key === "PACK_SIZE") { kvRes.pack_size = Number(val) || 0; hitCount++; }
      }
      if (hitCount > 0) {
        kvRes.isQrStructured = true;
        if (!kvRes.barcode) kvRes.barcode = kvRes.gtin || original;
        return kvRes;
      }
    }

    return null;
  }

  function findNextUnparenthesizedAiBoundary(str, startIdx, currentAi) {
    var fncIdx = str.indexOf(FNC1, startIdx);
    if (fncIdx !== -1) return fncIdx;

    var minValLen = (currentAi === "30" || currentAi === "37") ? 1 : 3;
    for (var p = startIdx + minValLen; p < str.length - 1; p++) {
      var two = str.slice(p, p + 2);
      var three = str.slice(p, p + 3);
      if ((two === "01" || two === "02") && p + 16 <= str.length && /^\d{14}$/.test(str.slice(p + 2, p + 16))) {
        return p;
      }
      if (
        (two === "17" || two === "15" || two === "11" || two === "13") &&
        p + 8 <= str.length &&
        isValidGs1Date6(str.slice(p + 2, p + 8))
      ) {
        return p;
      }
      if (
        currentAi !== "240" &&
        currentAi !== "241" &&
        (three === "240" || three === "241") &&
        p + 7 <= str.length &&
        /^(?:0\d[A-Z]\d{2,5}|[A-Z0-9]{4,10})/.test(str.slice(p + 3))
      ) {
        return p;
      }
      if (currentAi !== "10" && two === "10" && p + 6 <= str.length) {
        var rest = str.slice(p + 2);
        if (/^\d{5}[A-Z]{2}\d{2}/.test(rest) || (currentAi === "240" && /^[A-Z0-9]{4,16}$/.test(rest))) {
          return p;
        }
      }
    }
    return str.length;
  }

  function tryParseSpaceSeparatedGs1(cleaned, original) {
    if (!/\s/.test(cleaned)) return null;
    var tokens = cleaned.split(/\s+/).filter(Boolean);
    if (tokens.length < 4) return null;

    var gtin = "";
    var expiry = "";
    var lot = "";
    var serial = "";
    var refCode = "";
    var matchedAis = 0;

    for (var i = 0; i < tokens.length - 1; i++) {
      var ai = tokens[i];
      var val = tokens[i + 1];
      if ((ai === "01" || ai === "02") && /^\d{13,14}$/.test(val)) {
        gtin = val.length === 13 ? "0" + val : val;
        matchedAis++;
        i++;
      } else if ((ai === "17" || ai === "15") && isValidGs1Date6(val)) {
        expiry = formatGs1YyMmDd(val);
        matchedAis++;
        i++;
      } else if ((ai === "11" || ai === "13" || ai === "12" || ai === "16") && isValidGs1Date6(val)) {
        matchedAis++;
        i++;
      } else if (ai === "10" && val.length >= 2 && val.length <= 20) {
        lot = cleanLotNumber(val);
        if (lot) matchedAis++;
        i++;
      } else if (ai === "21" && val.length >= 1) {
        serial = val;
        matchedAis++;
        i++;
      } else if ((ai === "240" || ai === "241") && val.length >= 3) {
        refCode = val;
        matchedAis++;
        i++;
      } else if ((ai === "30" || ai === "37") && /^\d{1,8}$/.test(val)) {
        matchedAis++;
        i++;
      }
    }

    if (matchedAis >= 2 && (gtin || expiry || lot || serial)) {
      var res = makeEmptyResult(original);
      res.isGs1 = true;
      res.barcode = gtin || refCode || original;
      res.gtin = gtin;
      res.lot = lot;
      res.expiry = expiry;
      res.serial = serial;
      res.ref = refCode;
      return res;
    }
    return null;
  }

  function tryParseHibcBarcode(cleaned, original) {
    if (cleaned.indexOf("$$") === -1 && cleaned.charAt(0) !== "+") return null;
    var primaryCode = "";
    var secondaryPart = cleaned;

    if (cleaned.charAt(0) === "+") {
      var slashIdx = cleaned.indexOf("/");
      if (slashIdx !== -1) {
        primaryCode = cleaned.slice(1, slashIdx).trim();
        secondaryPart = cleaned.slice(slashIdx + 1).trim();
      }
    }

    var secMatch = secondaryPart.match(/\$\$(?:([23567])|(\+))(.+)$/);
    if (!secMatch) return null;

    var flag = secMatch[1] || secMatch[2];
    var body = secMatch[3].trim();
    if (body.length > 2) {
      var withoutCheck = body.slice(0, -1);
      if (flag === "3" && /^\d{6}[A-Z0-9]{4,}$/.test(withoutCheck)) {
        body = withoutCheck;
      } else if (flag === "5" && /^\d{5}[A-Z0-9]{4,}$/.test(withoutCheck)) {
        body = withoutCheck;
      } else if (flag === "+" && /^[A-Z0-9]{4,}$/.test(withoutCheck)) {
        body = withoutCheck;
      }
    }

    var expiry = "";
    var lot = "";
    if (flag === "3" && body.length >= 6 && isValidGs1Date6(body.slice(0, 6))) {
      expiry = formatGs1YyMmDd(body.slice(0, 6));
      lot = cleanLotNumber(body.slice(6));
    } else if (flag === "5" && body.length >= 5) {
      expiry = formatJulianYyJjj(body.slice(0, 5));
      lot = cleanLotNumber(body.slice(5));
    } else if (flag === "2" && body.length >= 6) {
      expiry = formatGs1YyMmDd(body.slice(4, 6) + body.slice(0, 2) + body.slice(2, 4));
      lot = cleanLotNumber(body.slice(6));
    } else if (flag === "+") {
      lot = cleanLotNumber(body);
    }

    if (lot || expiry) {
      var res = makeEmptyResult(original);
      res.barcode = primaryCode || original;
      res.lot = lot;
      res.expiry = expiry;
      return res;
    }
    return null;
  }

  function parseGs1Barcode(rawInput) {
    var original = String(rawInput || "").trim();
    var empty = makeEmptyResult(original);
    if (!original) return empty;

    var cleaned = original
      .replace(/<GS>|\[GS\]|\{GS\}|\\x1d|\\u001d/gi, FNC1)
      .replace(/\x1d/g, FNC1)
      .replace(/[\u001c\u001d\u001e\u001f]/g, FNC1);
    if (cleaned.charAt(0) === "]") {
      cleaned = cleaned.replace(/^\][a-zA-Z]\d/i, "").replace(/^\][a-zA-Z]/i, "").trim();
    }
    while (cleaned.charAt(0) === FNC1) {
      cleaned = cleaned.slice(1);
    }

    // 0. Structured QR formats (JSON, GS1 Digital Link / URL, key-value text)
    var qrStructured = tryParseStructuredQr(cleaned, original);
    if (qrStructured) return qrStructured;

    // 1. Parenthesized GS1
    if (/\(\d{2,4}\)/.test(cleaned)) {
      var map = {};
      var re = /\((\d{2,4})\)\s*([^()]*)/g;
      var m;
      while ((m = re.exec(cleaned)) !== null) {
        var val = m[2].replace(new RegExp(FNC1, "g"), "").replace(/\s+/g, "").trim();
        if (m[1] && val && !map[m[1]]) map[m[1]] = val;
      }
      var gtin = map["01"] || map["02"] || "";
      var refCode = map["240"] || map["241"] || "";
      var expiry = formatGs1YyMmDd(map["17"] || map["15"] || "");
      var lot = cleanLotNumber(map["10"] || "");
      var serial = map["21"] || "";
      if (gtin || refCode || expiry || lot || serial) {
        var pRes = makeEmptyResult(original);
        pRes.isGs1 = true;
        pRes.barcode = gtin || refCode || original;
        pRes.gtin = gtin;
        pRes.lot = lot;
        pRes.expiry = expiry;
        pRes.serial = serial;
        pRes.ref = refCode;
        return pRes;
      }
    }

    // 1b. Space-separated GS1 HRI printed under Abbott Alinity barcodes
    var spacedGs1 = tryParseSpaceSeparatedGs1(cleaned, original);
    if (spacedGs1) return spacedGs1;

    // 1c. HIBC secondary/combined IVD barcode
    var hibc = tryParseHibcBarcode(cleaned, original);
    if (hibc) return hibc;

    // 2. Unparenthesized GS1 DataMatrix / GS1-128 stream
    var g = "";
    var ref2 = "";
    var ex = "";
    var lt = "";
    var sn = "";
    var hasKnownAi = false;

    var stream = /^(?:01|02|17|15|11|10|240|241)/.test(cleaned)
      ? cleaned.replace(/[ \t]+/g, "")
      : cleaned;

    var idx = 0;
    var guard = 0;
    while (idx < stream.length && guard < 80) {
      guard++;
      if (stream.charAt(idx) === FNC1) {
        idx++;
        continue;
      }

      var ai2 = stream.slice(idx, idx + 2);
      var ai3 = stream.slice(idx, idx + 3);

      if ((ai2 === "01" || ai2 === "02") && idx + 16 <= stream.length && /^\d{14}$/.test(stream.slice(idx + 2, idx + 16))) {
        g = stream.slice(idx + 2, idx + 16);
        hasKnownAi = true;
        idx += 16;
        continue;
      }
      if ((ai2 === "17" || ai2 === "15") && idx + 8 <= stream.length && isValidGs1Date6(stream.slice(idx + 2, idx + 8))) {
        if (!ex) ex = formatGs1YyMmDd(stream.slice(idx + 2, idx + 8));
        hasKnownAi = true;
        idx += 8;
        continue;
      }
      if (
        (ai2 === "11" || ai2 === "12" || ai2 === "13" || ai2 === "16") &&
        idx + 8 <= stream.length &&
        isValidGs1Date6(stream.slice(idx + 2, idx + 8))
      ) {
        hasKnownAi = true;
        idx += 8;
        continue;
      }
      if (ai2 === "20" && hasKnownAi && idx + 4 <= stream.length && /^\d{2}$/.test(stream.slice(idx + 2, idx + 4))) {
        idx += 4;
        continue;
      }
      if (ai2 === "10" && (hasKnownAi || stream.length >= 6)) {
        var valStart = idx + 2;
        var endIdx = findNextUnparenthesizedAiBoundary(stream, valStart, "10");
        var cleanedLot = cleanLotNumber(stream.slice(valStart, endIdx).replace(new RegExp(FNC1, "g"), "").trim());
        if (cleanedLot) {
          lt = cleanedLot;
          hasKnownAi = true;
        }
        idx = endIdx;
        continue;
      }
      if (ai2 === "21" && hasKnownAi) {
        var snStart = idx + 2;
        var snEnd = findNextUnparenthesizedAiBoundary(stream, snStart, "21");
        sn = stream.slice(snStart, snEnd).replace(new RegExp(FNC1, "g"), "").trim();
        idx = snEnd;
        continue;
      }
      if (
        (ai3 === "240" || ai3 === "241" || ai3 === "242" || ai3 === "243" || ai3 === "250" || ai3 === "251") &&
        (hasKnownAi || stream.indexOf(FNC1) !== -1)
      ) {
        var rStart = idx + 3;
        var rEnd = findNextUnparenthesizedAiBoundary(stream, rStart, ai3);
        var rVal = stream.slice(rStart, rEnd).replace(new RegExp(FNC1, "g"), "").trim();
        if ((ai3 === "240" || ai3 === "241") && !ref2 && rVal) {
          ref2 = rVal;
        }
        hasKnownAi = true;
        idx = rEnd;
        continue;
      }
      if (hasKnownAi && (ai2 === "30" || ai2 === "37" || /^9\d$/.test(ai2))) {
        var vStart = idx + 2;
        idx = findNextUnparenthesizedAiBoundary(stream, vStart, ai2);
        continue;
      }
      if (g && !lt) {
        var impEnd = findNextUnparenthesizedAiBoundary(stream, idx, "10");
        var impVal = stream.slice(idx, impEnd).replace(new RegExp(FNC1, "g"), "").trim();
        if (impVal) {
          lt = impVal;
          idx = impEnd;
          continue;
        }
      }

      if (!hasKnownAi) break;
      idx++;
    }

    if (g || ref2 || ex || lt || sn) {
      var uRes = makeEmptyResult(original);
      uRes.isGs1 = true;
      uRes.barcode = g || ref2 || original;
      uRes.gtin = g;
      uRes.lot = lt;
      uRes.expiry = ex;
      uRes.serial = sn;
      uRes.ref = ref2;
      return uRes;
    }

    var plainRes = makeEmptyResult(original);
    plainRes.barcode = cleaned;
    plainRes.gtin = /^\d{8,14}$/.test(cleaned) ? cleaned : "";
    return plainRes;
  }

  globalScope.parseGs1Barcode = parseGs1Barcode;
  globalScope.normalizeIsoDate = normalizeIsoDate;
  globalScope.cleanLotNumber = cleanLotNumber;
})(typeof window !== "undefined" ? window : globalThis);
