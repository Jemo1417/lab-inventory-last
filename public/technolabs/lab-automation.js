(function (global) {
  const AR_DAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  const EN_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  function computeRoiCropBox(videoWidth, videoHeight, widthRatio = 0.62, heightRatio = 0.56, maxOutputEdge = 720) {
    const vw = Math.max(160, Math.round(Number(videoWidth) || 1280));
    const vh = Math.max(120, Math.round(Number(videoHeight) || 720));
    const wr = Math.min(0.95, Math.max(0.3, widthRatio));
    const hr = Math.min(0.95, Math.max(0.3, heightRatio));

    const sw = Math.max(120, Math.round(vw * wr));
    const sh = Math.max(90, Math.round(vh * hr));
    const sx = Math.max(0, Math.round((vw - sw) / 2));
    const sy = Math.max(0, Math.round((vh - sh) / 2));

    const scale = Math.min(1, maxOutputEdge / Math.max(sw, sh));
    return {
      sx,
      sy,
      sw,
      sh,
      targetWidth: Math.max(120, Math.round(sw * scale)),
      targetHeight: Math.max(90, Math.round(sh * scale)),
    };
  }

  const GENERIC_LAB_TOKENS = new Set([
    "kit", "kits", "reagent", "reagents", "level", "levels", "the", "and", "for", "with",
    "abbott", "architect", "alinity", "biorad", "bio", "rad", "diagnostics", "diagnostic",
    "laboratories", "laboratory", "lab", "roche", "cobas", "sysmex", "siemens", "beckman",
    "coulter", "ortho", "stat", "high", "sensitive", "ultra", "total", "free", "direct",
    "assayed", "unassayed", "control", "controls", "calibrator", "calibrators", "cal",
    "solution", "solutions", "pack", "packs", "cartridge", "cartridges", "cassette",
    "cassettes", "vial", "vials", "combo", "qualitative", "quantitative", "gen", "system",
    "buffer", "diluent", "wash", "cleaner", "ii", "iii", "plus"
  ]);

  function normalizeSearchTokens(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]+/gu, " ")
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2 && !GENERIC_LAB_TOKENS.has(t));
  }

  function tokensMatch(a, b) {
    if (a === b) return true;
    if (a.length >= 5 && b.length >= 5) {
      return a.startsWith(b) || b.startsWith(a);
    }
    return false;
  }

  const REAGENT_BRAND_RULES = [
    [/\babbott\b|\balinity\b|\barchitect\b|\bi-?stat\b|\bcell-?dyn\b|\baxsym\b/i, "Abbott Diagnostics"],
    [/\bbio[\s-]?rad\b|\blyphochek\b|\bliquichek\b|\bd-10\b|\bbio-?plex\b/i, "Bio-Rad Laboratories"],
    [/\broche\b|\bcobas\b|\belec?sys\b|\baccu-?chek\b|\btina-?quant\b/i, "Roche Diagnostics"],
    [/\bsiemens\b|\batellica\b|\badvia\b|\bdimension\b|\bimmulite\b|\brapidpoint\b/i, "Siemens Healthineers"],
    [/\bbeckman\b|\bcoulter\b|\bdxc\b|\bdxi\b|\bunicel\b|\bau(?:480|680|5800)\b/i, "Beckman Coulter"],
    [/\bortho\b|\bquidelortho\b|\bvitros\b/i, "Ortho Clinical Diagnostics"],
    [/\bsysmex\b|\bcellpack\b|\bstromatolyser\b|\bsulfolyser\b|\bxn-?\d/i, "Sysmex"],
    [/\bmindray\b/i, "Mindray"],
    [/\bsnibe\b|\bmaglumi\b/i, "Snibe Diagnostics"],
    [/\bstago\b|\bsta-?r\b/i, "Diagnostica Stago"],
    [/\bwerfen\b|\binstrumentation\s*laboratory\b|\bhemosil\b|\bacl\s*top\b/i, "Werfen / Instrumentation Laboratory"],
    [/\bdiasorin\b|\bliaison\b/i, "DiaSorin"],
    [/\bradiometer\b|\babl\s*(?:80|90|800)\b|\baqt\s*90\b/i, "Radiometer"],
    [/\brandox\b/i, "Randox Laboratories"],
    [/\bhuman\b(?:\s*diagnostics|\s*gesellschaft)?/i, "HUMAN Diagnostics"],
    [/\bnova\s*biomedical\b/i, "Nova Biomedical"],
    [/\bbiomerieux\b|\bbiomérieux\b|\bvidas\b|\bvitek\b/i, "bioMérieux"],
    [/\bhoriba\b|\babx\b/i, "HORIBA Medical"],
    [/\btosoh\b|\baia-?\d/i, "Tosoh Bioscience"],
    [/\bsebia\b/i, "Sebia"],
    [/\bspinreact\b/i, "Spinreact"],
    [/\bdiasys\b/i, "DiaSys Diagnostic Systems"],
    [/\bbiosystems\b/i, "BioSystems"],
    [/\belitech\b/i, "ELITechGroup"],
    [/\blinear\s*chemicals?\b/i, "Linear Chemicals"],
    [/\bfortress\s*diagnostics\b/i, "Fortress Diagnostics"],
    [/\bcypress\s*diagnostics\b/i, "Cypress Diagnostics"],
    [/\bspectrum\s*diagnostics\b/i, "Spectrum Diagnostics"],
    [/\bthermo\s*(?:fisher|scientific)\b/i, "Thermo Fisher Scientific"],
    [/\bmerck\b|\bsigma[\s-]?aldrich\b|\bmillipore\b/i, "Merck / Sigma-Aldrich"],
    [/\bsd\s*biosensor\b|\bstandard\s*[qf]\b/i, "SD Biosensor"],
    [/\bfujifilm\b|\bdri-?chem\b/i, "FUJIFILM"],
    [/\berba\b/i, "Erba Mannheim"],
    [/\bagappe\b/i, "Agappe Diagnostics"],
    [/\bdirui\b/i, "Dirui Industrial"],
    [/\bautobio\b/i, "Autobio Diagnostics"],
    [/\bgetein\b/i, "Getein Biotech"],
    [/\bmaccura\b/i, "Maccura Biotechnology"],
  ];

  const PLACEHOLDER_TEXT_RE =
    /^(?:-|–|—|n\/?a|none|null|undefined|unknown|ivd|ce|ref|lot|exp|غير\s*معروف|غير\s*واضح)$/i;

  function detectCanonicalBrand(text, barcodeHint) {
    const s = String(text || "").trim();
    if (s && !PLACEHOLDER_TEXT_RE.test(s)) {
      for (const [re, canonical] of REAGENT_BRAND_RULES) {
        if (re.test(s)) return canonical;
      }
    }
    const code = String(barcodeHint || "").trim().replace(/\s+/g, "");
    if (code) {
      if (/(?:^|\(01\)|01)(?:0038074|00884999)\d{5,}/i.test(code) || /^0[4789][PSVT]\d{2,4}(?:-\d{2})?$/i.test(code)) {
        return "Abbott Diagnostics";
      }
      if (/(?:^|\(01\)|01)04015630\d{5,}/i.test(code)) return "Roche Diagnostics";
      if (/(?:^|\(01\)|01)(?:00037062|00658483|00729099)\d{5,}/i.test(code)) return "Bio-Rad Laboratories";
      if (/(?:^|\(01\)|01)00630414\d{5,}/i.test(code)) return "Siemens Healthineers";
    }
    return "";
  }

  function normalizeCompanyValue(rawCompany, nameHint, barcodeHint) {
    const cleaned = String(rawCompany || "")
      .replace(/^(?:manufacturer|company|brand|mfr)\s*[:\-–]\s*/i, "")
      .replace(/\s+/g, " ")
      .trim();
    if (cleaned && !PLACEHOLDER_TEXT_RE.test(cleaned)) {
      const canonical = detectCanonicalBrand(cleaned);
      if (canonical) return canonical;
      if (cleaned.length >= 2 && /[A-Za-z\u0600-\u06FF]{2,}/.test(cleaned)) return cleaned;
    }
    return detectCanonicalBrand(nameHint, barcodeHint);
  }

  function inferClinicalCategory(rawCat, nameHint) {
    const validCats = ["كيمياء حيوية", "الهرمونات", "أمراض دم", "POCT", "بنك الدم", "أخرى"];
    const c = String(rawCat || "").trim();
    if (validCats.includes(c) && c !== "أخرى") return c;
    const lc = c.toLowerCase();
    if (lc.includes("chem") || lc.includes("كيمياء") || lc.includes("biochem")) return "كيمياء حيوية";
    if (lc.includes("hormon") || lc.includes("immuno") || lc.includes("هرمون") || lc.includes("مناعة")) return "الهرمونات";
    if (lc.includes("hema") || lc.includes("cbc") || lc.includes("أمراض دم")) return "أمراض دم";
    if (lc.includes("blood bank") || lc.includes("coag") || lc.includes("serolog") || lc.includes("بنك") || lc.includes("سيولة")) return "بنك الدم";
    if (lc.includes("poct") || lc.includes("gas")) return "POCT";

    const name = String(nameHint || "").trim();
    if (!name) return c === "أخرى" ? "أخرى" : "كيمياء حيوية";
    if (/\b(?:hbsag|anti-?hbs|anti-?hbc|hbeag|anti-?hcv|hcv|hiv|syphilis|rpr|hav|cmv|rubella|toxo|blood\s*group|anti-?[abd]|coombs|pt\b|inr|aptt|d-?dimer|fibrinogen|hemosil|coag|sta-?r)\b/i.test(name)) {
      return "بنك الدم";
    }
    if (/\b(?:tsh|ft3|ft4|free\s*t[34]|total\s*t[34]|troponin|hs-?tni|bnp|nt-?probnp|vitamin\s*d|25-?oh|vitamin\s*b12|b12|folate|ferritin|prolactin|lh|fsh|estradiol|progesterone|testosterone|beta-?hcg|bhcg|hcg|psa|afp|cea|ca\s*125|ca\s*19-?9|cortisol|insulin|pth|procalcitonin|pct|amh|immunoassay|alinity\s*i|elecsys|maglumi|liaison)\b/i.test(name)) {
      return "الهرمونات";
    }
    if (/\b(?:cbc|cellpack|stromatolyser|sulfolyser|lyse|diluent|retic|hemoglobin|esr|hematology|cell-?dyn|sysmex)\b/i.test(name)) {
      return "أمراض دم";
    }
    if (/\b(?:poct|blood\s*gas|i-?stat|abl\s*\d|rapidpoint|epoc|accu-?chek|rapid\s*test)\b/i.test(name)) {
      return "POCT";
    }
    return "كيمياء حيوية";
  }

  function hasConflictingClinicalQualifier(a, b) {
    const sa = String(a || "").toLowerCase();
    const sb = String(b || "").toLowerCase();
    const exclusivePairs = [
      [/\bdirect\b/, /\btotal\b/],
      [/\bfree\b/, /\btotal\b/],
      [/\b(?:ft3|t3)\b/, /\b(?:ft4|t4)\b/],
      [/\bhdl\b/, /\bldl\b/],
      [/\balt\b/, /\bast\b/],
      [/\bigg\b/, /\bigm\b/],
    ];
    for (const [r1, r2] of exclusivePairs) {
      if ((r1.test(sa) && !r2.test(sa) && r2.test(sb) && !r1.test(sb)) ||
          (r2.test(sa) && !r1.test(sa) && r1.test(sb) && !r2.test(sb))) {
        return true;
      }
    }
    return false;
  }

  function extractBrandIdentity(text, explicitCompany = "") {
    const canonical = detectCanonicalBrand(`${explicitCompany} ${text}`);
    if (canonical) return canonical.toLowerCase();
    return String(explicitCompany || "")
      .toLowerCase()
      .replace(/\b(?:diagnostics?|laboratories?|medical|healthcare|systems?|inc\.?|ltd\.?|gmbh|s\.?a\.?|corp\.?|co\.?)\b/g, " ")
      .replace(/[^a-z0-9\u0600-\u06ff]+/g, " ")
      .trim();
  }

  function hasConflictingBrand(textA, textB, companyA = "", companyB = "") {
    const brandA = extractBrandIdentity(textA, companyA);
    const brandB = extractBrandIdentity(textB, companyB);
    if (!brandA || !brandB) return false;
    if (brandA === brandB) return false;
    if (brandA.includes(brandB) || brandB.includes(brandA)) return false;
    return true;
  }

  const PLATFORM_PREFIX_RE = /\b(alinity|architect|cobas|elecsys|atellica|advia|dimension|immulite|vitros|maglumi|dxc|dxi|unicel|sysmex|mindray|liaison|hemosil|sta-?r)\b/i;

  function fuzzyMatchByName(queryName, list, queryCompanyHint = "") {
    const tokens = normalizeSearchTokens(queryName);
    if (tokens.length === 0 || !Array.isArray(list)) return null;
    let best = null;
    for (const item of list) {
      const itemName = String(item?.name || "");
      const itemCompany = String(item?.company || "");
      if (hasConflictingBrand(queryName, itemName, queryCompanyHint, itemCompany)) continue;
      if (hasConflictingClinicalQualifier(queryName, itemName)) continue;

      const itemTokens = normalizeSearchTokens(itemName);
      if (itemTokens.length === 0) continue;
      let overlap = 0;
      for (const t of tokens) {
        if (itemTokens.some((it) => tokensMatch(t, it))) {
          overlap++;
        }
      }
      const queryCoverage = overlap / tokens.length;
      const itemCoverage = overlap / itemTokens.length;
      const minQueryCoverage = tokens.length >= 2 ? 0.75 : 1.0;
      if (overlap >= 1 && queryCoverage >= minQueryCoverage && itemCoverage >= 0.5) {
        const score = (queryCoverage * 0.65) + (itemCoverage * 0.35);
        if (!best || score > best.score) {
          best = { item, score };
        }
      }
    }
    return best ? best.item : null;
  }

  function isStrongBarcodeMatch(a, b) {
    const sa = String(a || "").trim().replace(/\s+/g, "");
    const sb = String(b || "").trim().replace(/\s+/g, "");
    if (!sa || !sb) return false;
    if (sa === sb) return true;
    if (("0" + sa) === sb || sa === ("0" + sb)) return true;
    if (Math.min(sa.length, sb.length) >= 8 && (sa.endsWith(sb) || sb.endsWith(sa))) return true;
    return false;
  }

  function normalizePhoneDigits(phone, fallback = "966505610803") {
    let clean = String(phone || fallback)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .replace(/[^0-9]/g, "");
    if (clean.startsWith("00")) clean = clean.slice(2);
    if (/^9660(5\d{8})$/.test(clean)) clean = clean.replace(/^9660(5\d{8})$/, "966$1");
    else if (/^05\d{8}$/.test(clean)) clean = "966" + clean.slice(1);
    else if (/^5\d{8}$/.test(clean)) clean = "966" + clean;
    return clean || "966505610803";
  }

  function matchReagentFromVisionOrScan(input) {
    const rawBarcode = String(input?.rawBarcode || input?.visionData?.barcode || "").trim();
    const parseFn = global.parseGs1Barcode;
    const parsedGs1 = rawBarcode && typeof parseFn === "function"
      ? parseFn(rawBarcode)
      : { raw: rawBarcode, isGs1: false, barcode: rawBarcode, gtin: "", lot: "", expiry: "", serial: "" };

    const catalog =
      (Array.isArray(input?.catalog) && input.catalog.length > 0 ? input.catalog : null) ||
      global.BUILTIN_REAGENT_CATALOG ||
      global.TECHNOLAB_REAGENT_CATALOG ||
      [];
    const inventory = Array.isArray(input?.inventory) ? input.inventory : [];
    const learnedMap = input?.barcodeCatalog || {};

    const barcodeCandidates = [
      parsedGs1.barcode,
      parsedGs1.gtin,
      parsedGs1.ref || "",
      rawBarcode,
      String(input?.visionData?.barcode || "").trim(),
    ].filter(Boolean);

    let learnedMatch = null;
    for (const code of barcodeCandidates) {
      if (learnedMap[code]) {
        learnedMatch = learnedMap[code];
        break;
      }
    }

    const visionName =
      String(input?.visionData?.name || "").trim() ||
      String(parsedGs1?.name || "").trim();
    const visionCompany = normalizeCompanyValue(
      input?.visionData?.company || parsedGs1?.company || "",
      visionName,
      parsedGs1.barcode || rawBarcode
    );

    let catalogMatch = null;
    let catalogMatchedByBarcode = false;
    const lookupCatalogFn = global.lookupBuiltInReagentCatalog;
    for (const code of barcodeCandidates) {
      if (typeof lookupCatalogFn === "function") {
        catalogMatch = lookupCatalogFn(code);
        if (catalogMatch) {
          catalogMatchedByBarcode = true;
          break;
        }
      }
    }

    if (!catalogMatch && visionName) {
      if (typeof lookupCatalogFn === "function") {
        const aliasHit = lookupCatalogFn(visionName);
        if (
          aliasHit &&
          !hasConflictingBrand(visionName, aliasHit.name || "", visionCompany, aliasHit.company || "") &&
          !hasConflictingClinicalQualifier(visionName, aliasHit.name || "")
        ) {
          catalogMatch = aliasHit;
        }
      }
      if (!catalogMatch) catalogMatch = fuzzyMatchByName(visionName, catalog, visionCompany);
    }

    let inventoryMatch = null;
    let inventoryMatchedByBarcode = false;
    if (barcodeCandidates.length > 0) {
      inventoryMatch =
        inventory.find((item) => {
          const itemBar = String(item?.barcode || "").trim();
          return Boolean(itemBar && barcodeCandidates.some((c) => isStrongBarcodeMatch(c, itemBar)));
        }) || null;
      if (inventoryMatch) inventoryMatchedByBarcode = true;
    }
    const targetNameForInv =
      visionName ||
      learnedMatch?.name ||
      catalogMatch?.name ||
      "";
    if (!inventoryMatch && targetNameForInv) {
      inventoryMatch = fuzzyMatchByName(targetNameForInv, inventory, visionCompany || catalogMatch?.company || "");
    }

    const exactBarcodeHit = Boolean(inventoryMatchedByBarcode || learnedMatch || catalogMatchedByBarcode);
    const visionBrandId = extractBrandIdentity(visionName, visionCompany);
    const invBrandId = inventoryMatch
      ? extractBrandIdentity(inventoryMatch.name || "", inventoryMatch.company || "")
      : "";
    const sameBrandInventoryLink = Boolean(
      inventoryMatch &&
        !hasConflictingBrand(visionName, inventoryMatch.name || "", visionCompany, inventoryMatch.company || "") &&
        (Boolean(visionBrandId && invBrandId && visionBrandId === invBrandId) ||
          (!visionBrandId && !PLATFORM_PREFIX_RE.test(visionName)))
    );

    const visionPlatformMatch = visionName.match(PLATFORM_PREFIX_RE);
    const visionPlatform = visionPlatformMatch ? visionPlatformMatch[1].toLowerCase() : "";
    const preferVisionOverFuzzy =
      !exactBarcodeHit &&
      Boolean(visionName) &&
      (!sameBrandInventoryLink ||
        (Boolean(visionPlatform) && !(inventoryMatch?.name || "").toLowerCase().includes(visionPlatform)));

    const resolvedName =
      (inventoryMatchedByBarcode ? inventoryMatch?.name : "") ||
      learnedMatch?.name ||
      (catalogMatchedByBarcode ? catalogMatch?.name : "") ||
      (preferVisionOverFuzzy ? visionName : "") ||
      (sameBrandInventoryLink ? inventoryMatch?.name : "") ||
      visionName ||
      catalogMatch?.name ||
      "";

    const resolvedBarcode =
      parsedGs1.barcode ||
      parsedGs1.gtin ||
      String(input?.visionData?.barcode || "").trim() ||
      String(input?.visionData?.ref_number || "").trim() ||
      (exactBarcodeHit || sameBrandInventoryLink ? inventoryMatch?.barcode || catalogMatch?.barcodes?.[0] || "" : "");

    const resolvedCompany = normalizeCompanyValue(
      (inventoryMatchedByBarcode ? inventoryMatch?.company : "") ||
        learnedMatch?.company ||
        (catalogMatchedByBarcode ? catalogMatch?.company : "") ||
        visionCompany ||
        (sameBrandInventoryLink ? inventoryMatch?.company : "") ||
        (!visionName ? catalogMatch?.company : "") ||
        "",
      resolvedName,
      resolvedBarcode
    );

    const rawResolvedCat =
      (inventoryMatchedByBarcode ? inventoryMatch?.category : "") ||
      learnedMatch?.category ||
      (catalogMatchedByBarcode ? catalogMatch?.category : "") ||
      (input?.visionData?.category && input.visionData.category !== "أخرى" ? String(input.visionData.category).trim() : "") ||
      (sameBrandInventoryLink ? inventoryMatch?.category : "") ||
      catalogMatch?.category ||
      String(input?.visionData?.category || parsedGs1?.category || "").trim();

    const resolvedCategory = inferClinicalCategory(rawResolvedCat, resolvedName);

    const cleanLotFn =
      typeof global.cleanLotNumber === "function"
        ? global.cleanLotNumber
        : (v) => String(v || "").trim();

    const resolvedLot =
      cleanLotFn(parsedGs1.lot) ||
      cleanLotFn(input?.visionData?.lot) ||
      (exactBarcodeHit || sameBrandInventoryLink ? inventoryMatch?.lot || "" : "");

    const resolvedExpiry =
      parsedGs1.expiry ||
      String(input?.visionData?.expiry || "").trim() ||
      (exactBarcodeHit || sameBrandInventoryLink ? inventoryMatch?.expiry || "" : "");

    const packSize =
      Number(input?.visionData?.pack_size) > 1
        ? Number(input?.visionData?.pack_size)
        : Number(inventoryMatch?.pack_size) ||
          Number(learnedMatch?.pack_size) ||
          Number(catalogMatch?.pack_size) ||
          Number(input?.visionData?.pack_size) ||
          1;

    const testsPerKit =
      Number(input?.visionData?.tests_per_kit) > 0
        ? Math.round(Number(input?.visionData?.tests_per_kit))
        : Number(inventoryMatch?.tests_per_kit) || 0;

    const labQty = inventoryMatch
      ? (Number(inventoryMatch.lab_boxes || 0) * (Number(inventoryMatch.pack_size || 1) || 1)) +
        Number(inventoryMatch.lab_carts || 0)
      : 0;
    const whQty = inventoryMatch
      ? (Number(inventoryMatch.wh_boxes || 0) * (Number(inventoryMatch.pack_size || 1) || 1)) +
        Number(inventoryMatch.wh_carts || 0)
      : 0;

    return {
      recognized: Boolean(resolvedName || resolvedBarcode || inventoryMatch),
      sourceEngine: input?.sourceEngine || (rawBarcode ? "BARCODE_ROI" : "AI_VISION_LABEL"),
      parsedGs1,
      inventoryMatch,
      catalogMatch,
      matchedByBarcode: Boolean(inventoryMatchedByBarcode || learnedMatch || catalogMatchedByBarcode),
      resolved: {
        name: resolvedName,
        company: resolvedCompany,
        category: resolvedCategory,
        barcode: resolvedBarcode,
        lot: resolvedLot,
        expiry: resolvedExpiry,
        pack_size: Math.max(1, packSize),
        tests_per_kit: testsPerKit,
        ref_number: String(input?.visionData?.ref_number || "").trim(),
        storage_temp: String(input?.visionData?.storage_temp || "").trim(),
        analyzer_platform: String(input?.visionData?.analyzer_platform || "").trim(),
        reagent_type: String(input?.visionData?.reagent_type || "").trim(),
        volume_spec: String(input?.visionData?.volume_spec || "").trim(),
        notes: String(input?.visionData?.notes || "").trim(),
        labQty,
        whQty,
        onboardDays: Number(inventoryMatch?.onboard_days) || 28,
        lotTestId: catalogMatch?.lotTestId || "",
      },
    };
  }

  function resolveActiveShiftWindow(nowDate = new Date()) {
    const hour = nowDate.getHours();
    const dayIdx = nowDate.getDay();
    if (hour >= 7 && hour < 15) {
      return {
        code: "MORNING",
        labelAr: "الشفت الصباحي (07:00 - 15:00)",
        dayNameAr: AR_DAYS[dayIdx],
        dayNameEn: EN_DAYS[dayIdx],
        hour,
      };
    }
    if (hour >= 15 && hour < 23) {
      return {
        code: "EVENING",
        labelAr: "الشفت المسائي (15:00 - 23:00)",
        dayNameAr: AR_DAYS[dayIdx],
        dayNameEn: EN_DAYS[dayIdx],
        hour,
      };
    }
    return {
      code: "NIGHT",
      labelAr: "الشفت الليلي (23:00 - 07:00)",
      dayNameAr: AR_DAYS[dayIdx],
      dayNameEn: EN_DAYS[dayIdx],
      hour,
    };
  }

  function doesShiftPeriodMatch(periodStr, windowCode) {
    const p = String(periodStr || "").toLowerCase();
    if (!p) return false;
    if (windowCode === "MORNING") {
      return /صباح|morning|07|08|7:|8:|am\b|15:00|3\s*pm/.test(p) && !/مسائ|evening|ليلي|night/.test(p);
    }
    if (windowCode === "EVENING") {
      return /مسائ|عصر|evening|afternoon|15:|16:|3:|4:|23:00/.test(p) && !/صباح|morning|ليلي|night/.test(p);
    }
    return /ليلي|night|23:|00:|11\s*pm|7\s*am/.test(p);
  }

  function doesShiftDayMatch(daysStr, win) {
    const d = String(daysStr || "").trim().toLowerCase();
    if (!d || /يومي|daily|الكل|all|طوال/.test(d)) return true;
    if (d.includes(win.dayNameAr.toLowerCase()) || d.includes(win.dayNameEn.toLowerCase().slice(0, 3))) {
      return true;
    }
    const dayIdx = AR_DAYS.indexOf(win.dayNameAr);
    if (dayIdx >= 0 && dayIdx <= 4 && /أحد.*خميس|sun.*thu|أسبوع العمل/.test(d)) return true;
    if ((dayIdx === 5 || dayIdx === 6) && /جمعة|سبت|fri|sat|نهاية الأسبوع|weekend/.test(d)) return true;
    return false;
  }

  function mapCategoryToTargetSection(category, sectionHint) {
    if (sectionHint && String(sectionHint).trim()) return String(sectionHint).trim().toUpperCase();
    const cat = String(category || "").toUpperCase();
    if (cat === "BLOOD_BANK" || cat.includes("BLOOD")) return "BLOOD BANK";
    if (cat === "COLD_CHAIN") return "CORE LAB & BLOOD BANK";
    if (cat === "QC" || cat === "KPI_CAPA") return "CORE LAB & QUALITY";
    return "CORE LAB";
  }

  function isSectionCompatible(staffSection, bench, targetSection) {
    const s = `${staffSection} ${bench}`.toLowerCase();
    const t = targetSection.toLowerCase();
    if (t.includes("blood") && t.includes("core")) {
      return s.includes("blood") || s.includes("بنك") || s.includes("core") || s.includes("كيمياء") || s.includes("lab");
    }
    if (t.includes("blood")) return s.includes("blood") || s.includes("بنك");
    if (t.includes("quality")) return s.includes("core") || s.includes("quality") || s.includes("admin") || s.includes("supervisor");
    return s.includes("core") || s.includes("كيمياء") || s.includes("هرمون") || s.includes("cbc") || s.includes("admin") || s.includes("lab");
  }

  function resolveShiftRecipientsForCategory(input) {
    const nowDate = input?.nowDate || new Date();
    const shiftWindow = resolveActiveShiftWindow(nowDate);
    const targetSection = mapCategoryToTargetSection(input?.category || "SYSTEM", input?.sectionHint);
    const staff = Array.isArray(input?.staff) ? input.staff : [];
    const shifts = Array.isArray(input?.shifts) ? input.shifts : [];

    const staffByEmpId = new Map();
    for (const member of staff) {
      if (member && member.emp_id) staffByEmpId.set(String(member.emp_id).trim(), member);
    }

    const matchedOnDuty = [];
    const seenEmp = new Set();

    for (const sh of shifts) {
      if (!sh) continue;
      if (!doesShiftPeriodMatch(sh.period, shiftWindow.code)) continue;
      if (!doesShiftDayMatch(sh.days, shiftWindow)) continue;
      const empId = String(sh.emp_id || "").trim();
      const staffMember = staffByEmpId.get(empId);
      if (!staffMember || !staffMember.phone || /^0500000000$/.test(staffMember.phone)) continue;
      const bench = String(sh.bench || "").trim();
      const section = String(staffMember.section || "").trim();
      if (!isSectionCompatible(section, bench, targetSection)) continue;
      if (seenEmp.has(empId)) continue;
      seenEmp.add(empId);
      matchedOnDuty.push({
        name: staffMember.name,
        emp_id: empId,
        phone: normalizePhoneDigits(staffMember.phone, input?.fallbackPhone),
        section,
        role: String(staffMember.role || "staff"),
        bench,
      });
    }

    if (matchedOnDuty.length === 0 && staff.length > 0) {
      const sectionStaff = staff.filter((m) => {
        if (!m.phone || /^0500000000$/.test(m.phone)) return false;
        return isSectionCompatible(String(m.section || ""), "", targetSection);
      });
      for (const m of sectionStaff.slice(0, 2)) {
        if (seenEmp.has(String(m.emp_id))) continue;
        seenEmp.add(String(m.emp_id));
        matchedOnDuty.push({
          name: m.name,
          emp_id: String(m.emp_id),
          phone: normalizePhoneDigits(m.phone, input?.fallbackPhone),
          section: String(m.section || ""),
          role: String(m.role || "staff"),
          bench: "تغطية القسم",
        });
      }
    }

    const supervisor =
      staff.find((m) => m.role === "supervisor" && m.phone && m.phone !== "0500000000") ||
      staff.find((m) => m.role === "admin" && m.phone);

    const supervisorFallback = supervisor
      ? {
          name: supervisor.name,
          emp_id: String(supervisor.emp_id),
          phone: normalizePhoneDigits(supervisor.phone, input?.fallbackPhone),
          role: String(supervisor.role || "supervisor"),
        }
      : undefined;

    const phoneSet = new Set();
    for (const r of matchedOnDuty) phoneSet.add(r.phone);
    if (
      supervisorFallback &&
      (["QC", "COLD_CHAIN", "BLOOD_BANK", "KPI_CAPA", "STAT", "INVENTORY"].includes(String(input?.category).toUpperCase()) ||
        phoneSet.size === 0)
    ) {
      phoneSet.add(supervisorFallback.phone);
    }
    if (phoneSet.size === 0) {
      phoneSet.add(normalizePhoneDigits(input?.fallbackPhone || "966505610803"));
    }

    const targetPhones = Array.from(phoneSet);
    const namesSummary =
      matchedOnDuty.length > 0
        ? matchedOnDuty.map((m) => `${m.name} (${m.bench || m.section})`).join("، ")
        : supervisorFallback?.name || "مسؤول المختبر";

    return {
      shiftWindow,
      targetSection,
      matchedOnDuty,
      supervisorFallback,
      targetPhones,
      routeSummaryAr: `${shiftWindow.labelAr} • القسم: ${targetSection} • المستلمون: ${namesSummary}`,
    };
  }

  function buildShiftStartChecklist(stateLike, nowDate = new Date()) {
    const shiftWindow = resolveActiveShiftWindow(nowDate);
    const isSaturday = nowDate.getDay() === 6;
    const isoToday = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, "0")}-${String(
      nowDate.getDate()
    ).padStart(2, "0")}`;

    const fridges = Array.isArray(stateLike?.fridges) ? stateLike.fridges : [];
    const lowItems = (stateLike?.inventory || []).filter((i) => {
      const qty = (Number(i.lab_boxes || 0) * (Number(i.pack_size || 1) || 1)) + Number(i.lab_carts || 0);
      return qty <= 1;
    });
    const ops = global.TechnoLabClinicalOps;
    const expiringVials = (stateLike?.onBoardVials || []).filter((v) => {
      if (!ops || typeof ops.evaluateOnBoardStability !== "function") return false;
      const ev = ops.evaluateOnBoardStability(v, nowDate);
      return ev.status === "EXPIRING_SOON" || ev.status === "EXPIRED";
    });

    const tasks = [
      {
        id: "chk_fridge_temp",
        title: `فحص وتسجيل حرارة الثلاجات والفريزر (${fridges.length} وحدات)`,
        category: "COLD_CHAIN",
        priority: "HIGH",
        autoHint: fridges.map((f) => `${f.name}: ${f.temp || "-"}`).join(" | ") || "تحقق من القراءات بين 2-8°C",
      },
      {
        id: "chk_daily_qc",
        title: "تشغيل واعتماد الكونترول اليومي (Westgard QC)",
        category: "QC",
        priority: "HIGH",
        autoHint:
          Number(stateLike?.dailyQcCountToday || 0) > 0
            ? `تم تسجيل ${stateLike.dailyQcCountToday} قراءة QC اليوم`
            : "لم تُسجّل قراءات كونترول لهذا الشفت بعد",
      },
      {
        id: "chk_inventory_onboard",
        title: "مراجعة النواقص الحرجة وصلاحية العبوات المفتوحة على الأجهزة",
        category: "INVENTORY",
        priority: lowItems.length > 0 || expiringVials.length > 0 ? "URGENT" : "NORMAL",
        autoHint: `نواقص حرجة: ${lowItems.length} | عبوات قاربت على الانتهاء: ${expiringVials.length}`,
      },
    ];

    if (isSaturday) {
      tasks.push({
        id: "chk_saturday_maint",
        title: "صيانة يوم السبت الأسبوعية وتحضير كاليبريتور conCC",
        category: "DEVICE",
        priority: stateLike?.saturdayMaintDoneDate === isoToday ? "DONE" : "URGENT",
        autoHint:
          stateLike?.saturdayMaintDoneDate === isoToday
            ? "تمت أرشفة صيانة السبت اليوم ✓"
            : "مطلوب استكمال التنظيف الأسبوعي وتوثيق التحضير",
      });
    }

    return { shiftWindow, dateIso: isoToday, tasks };
  }

  function buildAutoCapaFromWestgard(params) {
    const qcEntry = params?.qcEntry;
    const existingCapas = Array.isArray(params?.existingCapas) ? params.existingCapas : [];
    const nowDate = params?.nowDate || new Date();
    if (!qcEntry || qcEntry.id === undefined) return { created: false, reason: "INVALID_QC_ENTRY" };

    const rules = Array.isArray(qcEntry.westgardRules) ? qcEntry.westgardRules : [];
    const isReject =
      String(qcEntry.westgardStatus).toUpperCase() === "REJECT" ||
      rules.some((r) => ["1_3s", "2_2s", "R_4s", "4_1s", "10_x"].includes(r));

    if (!isReject) return { created: false, reason: "WITHIN_ACCEPTABLE_CONTROL" };
    if (existingCapas.some((c) => c.linkedQcId !== undefined && String(c.linkedQcId) === String(qcEntry.id))) {
      return { created: false, reason: "DUPLICATE_CAPA_FOR_QC" };
    }

    const hasSystematic = rules.some((r) => ["2_2s", "4_1s", "10_x"].includes(r));
    const dateIso = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, "0")}-${String(
      nowDate.getDate()
    ).padStart(2, "0")}`;
    const rulesStr = rules.length > 0 ? rules.join(", ") : "1_3s / Westgard REJECT";
    const devLabel = qcEntry.deviceName ? `على جهاز ${qcEntry.deviceName}` : "";

    const rca = hasSystematic
      ? `انحراف منهجي (Systematic Error) حسب قاعدة ${rulesStr} (SDI: ${qcEntry.zScore || "-"}). الأسباب المحتملة: تحلل المحلول/الكاليبريتور، تغير استقرار الكاشف على الجهاز، أو حاجة لإعادة المعايرة.`
      : `خطأ عشوائي (Random Error) حسب قاعدة ${rulesStr} (SDI: ${qcEntry.zScore || "-"}). الأسباب المحتملة: فقاعة هواء، عدم تجانس عينة الكونترول بعد الذوبان، أو تلوث إبرة السحب.`;

    const capa = hasSystematic
      ? "1) إيقاف اعتماد نتائج المرضى لهذا الفحص فوراً. 2) إعادة معايرة الفحص أو استبدال عبوة الكاشف/الكاليبريتور. 3) إعادة تشغيل مستويي الكونترول وتوثيق القبول قبل تحرير النتائج."
      : "1) إيقاف تحرير النتائج الحرجة مؤقتاً. 2) تحضير أمبولة كونترول طازجة والتأكد من خلوها من الفقاعات وإعادة القياس. 3) فحص إبرة السحب والمضخة عند تكرار الانحراف.";

    return {
      created: true,
      record: {
        id: Date.now(),
        linkedQcId: qcEntry.id,
        date: dateIso,
        type: `إنذار Westgard تلقائي (${rulesStr})`,
        westgardRules: rules,
        errorClassification: hasSystematic ? "SYSTEMATIC" : "RANDOM",
        desc: `رفض كونترول ${qcEntry.testName} ${devLabel} (تشغيلة: ${qcEntry.lot || "-"}) — القراءة: ${qcEntry.result} مقابل المتوسط ${qcEntry.mean} ± ${qcEntry.sd} (${qcEntry.zScore || "-"})`.trim(),
        rca,
        capa,
        owner: qcEntry.submittedBy || "فريق الجودة",
        supervisorTarget: "فيصل يحيى (32731) - مشرف المختبر",
        status: "مفتوح — إجراء تصحيحي مطلوب ⚠️",
      },
    };
  }

  function extractPhoneFromContact(contact, fallback = "966505610803") {
    const digits = String(contact || "").match(/(?:966|05|\+966)[0-9\s-]{7,14}/);
    return normalizePhoneDigits(digits ? digits[0] : fallback, fallback);
  }

  function createDraftPurchaseOrder(params) {
    const nowDate = params?.nowDate || new Date();
    const dateCompact = `${nowDate.getFullYear()}${String(nowDate.getMonth() + 1).padStart(2, "0")}${String(
      nowDate.getDate()
    ).padStart(2, "0")}`;
    const suffix = String(nowDate.getTime()).slice(-4);

    const items = (params?.smartPlan || []).map((p) => {
      const company = String(p.company || "Abbott Diagnostics").trim() || "Abbott Diagnostics";
      const alerts = Array.isArray(p.alerts) ? p.alerts : [];
      const reasonTag = alerts.includes("EXPIRED")
        ? "منتهي الصلاحية"
        : alerts.includes("CRITICAL_LOW")
        ? "نقص حرج (<= 1 كارتلج)"
        : p.daysUntilStockout !== null && p.daysUntilStockout !== undefined
        ? `نفاذ متوقع خلال ${p.daysUntilStockout} يوم`
        : "طلبية تعويضية";

      return {
        name: p.name,
        company,
        labTotal: Number(p.labTotal ?? 0),
        whTotal: Number(p.whTotal ?? 0),
        daysUntilStockout: p.daysUntilStockout ?? null,
        orderBoxes: Math.max(1, Number(p.recommendedOrderBoxes || 1)),
        orderCartridges: Math.max(1, Number(p.recommendedOrderCartridges || 4)),
        reasonTag,
      };
    });

    const primaryCompany = items[0]?.company || "Abbott Diagnostics";
    const suppliers = Array.isArray(params?.suppliers) ? params.suppliers : [];
    const matchedSupplier =
      suppliers.find((s) => String(s.company || "").toLowerCase().includes(primaryCompany.toLowerCase().split(" ")[0])) ||
      suppliers[0];

    const supplierCompany = matchedSupplier?.company || "Abbott Diagnostics";
    const supplierContact = matchedSupplier?.contact || "0500001122";

    return {
      id: `po_${nowDate.getTime()}_${suffix}`,
      poNumber: `PO-${dateCompact}-${suffix}`,
      createdAt: nowDate.toISOString(),
      updatedAt: nowDate.toISOString(),
      status: "DRAFT",
      supplierCompany,
      supplierContact,
      supplierPhone: extractPhoneFromContact(supplierContact),
      requestedBy: params?.requestedBy || "Jamal Asiri",
      supervisorApprovedBy: "",
      supervisorApprovedAt: "",
      directorApprovedBy: "",
      directorApprovedAt: "",
      dispatchedAt: "",
      receivedAt: "",
      notes: params?.notes || "طلبية تلقائية مبنية على معدل الاستهلاك اليومي والصلاحية",
      items,
    };
  }

  function advancePurchaseOrderState(po, action, actor, nowDate = new Date()) {
    const role = String(actor?.role || "staff").toLowerCase();
    const actorStamp = `${actor?.name || "System"}${actor?.emp_id ? ` (${actor.emp_id})` : ""}`;
    const nowIso = nowDate.toISOString();

    if (action === "SUBMIT_FOR_APPROVAL") {
      return { ok: true, po: { ...po, status: "PENDING_SUPERVISOR", updatedAt: nowIso } };
    }
    if (action === "SUPERVISOR_APPROVE") {
      if (!["supervisor", "admin", "director"].includes(role)) {
        return { ok: false, errorAr: "اعتماد المشرف متاح للمشرف أو الأدمن أو المدير فقط.", po };
      }
      return {
        ok: true,
        po: { ...po, status: "PENDING_DIRECTOR", supervisorApprovedBy: actorStamp, supervisorApprovedAt: nowIso, updatedAt: nowIso },
      };
    }
    if (action === "FINAL_APPROVE") {
      if (!["admin", "director"].includes(role)) {
        return { ok: false, errorAr: "الاعتماد النهائي لطلبية الشراء مخصص للأدمن أو مدير المختبر فقط.", po };
      }
      return {
        ok: true,
        po: {
          ...po,
          status: "APPROVED",
          supervisorApprovedBy: po.supervisorApprovedBy || actorStamp,
          supervisorApprovedAt: po.supervisorApprovedAt || nowIso,
          directorApprovedBy: actorStamp,
          directorApprovedAt: nowIso,
          updatedAt: nowIso,
        },
      };
    }
    if (action === "MARK_DISPATCHED") {
      if (po.status !== "APPROVED" && po.status !== "DISPATCHED") {
        return { ok: false, errorAr: "يلزم اعتماد طلبية الشراء نهائياً قبل إرسالها للمورد.", po };
      }
      return {
        ok: true,
        po: { ...po, status: "DISPATCHED", dispatchedAt: po.dispatchedAt || nowIso, updatedAt: nowIso },
      };
    }
    if (action === "MARK_RECEIVED") {
      return { ok: true, po: { ...po, status: "RECEIVED", receivedAt: nowIso, updatedAt: nowIso } };
    }
    return { ok: false, errorAr: "إجراء غير مدعوم.", po };
  }

  function buildSupplierPoWhatsAppMessage(po) {
    const itemLines = (po.items || [])
      .map(
        (it, idx) =>
          `${idx + 1}. *${it.name}* (${it.company})\n   • المطلوب: *${it.orderBoxes} علبة* (${it.orderCartridges} كارتلج) — السبب: ${it.reasonTag}`
      )
      .join("\n");

    return [
      `📦 *أمر شراء رسمي — مختبر مستشفى الحياة أبها*`,
      `رقم الطلب: *${po.poNumber}*`,
      `المورد: ${po.supplierCompany}`,
      `إعداد: ${po.requestedBy}`,
      po.supervisorApprovedBy ? `اعتماد المشرف: ${po.supervisorApprovedBy}` : "",
      po.directorApprovedBy ? `الاعتماد النهائي: ${po.directorApprovedBy}` : "",
      ``,
      `🧪 *الأصناف المطلوبة:*`,
      itemLines || "- لا توجد أصناف محددة",
      ``,
      `📝 ملاحظات: ${po.notes || "-"}`,
      `نرجو تأكيد التوفر وموعد التوريد. (TechnoLabs System)`,
    ]
      .filter((line) => line !== "")
      .join("\n");
  }

  function buildOnBoardExpiryDigest(vials, nowDate = new Date()) {
    const ops = global.TechnoLabClinicalOps;
    const expired = [];
    const expiringSoon = [];
    const active = [];

    for (const vial of vials || []) {
      const evalRes =
        ops && typeof ops.evaluateOnBoardStability === "function"
          ? ops.evaluateOnBoardStability(vial, nowDate)
          : { remainingDays: vial.stabilityDays || 28, pctRemaining: 100, status: "ACTIVE", labelAr: "ثابت على الجهاز" };
      if (evalRes.status === "EXPIRED") expired.push({ vial, evalRes });
      else if (evalRes.status === "EXPIRING_SOON") expiringSoon.push({ vial, evalRes });
      else active.push({ vial, evalRes });
    }

    const lines = [
      ...expired.map((x) => `🚨 منتهي: ${x.vial.reagentName} (${x.vial.device || "Analyzer"} | Lot: ${x.vial.lot || "-"})`),
      ...expiringSoon.map(
        (x) =>
          `⚠️ متبقي ${x.evalRes.remainingDays} يوم: ${x.vial.reagentName} (${x.vial.device || "Analyzer"} | Lot: ${x.vial.lot || "-"})`
      ),
    ];

    return {
      expiredCount: expired.length,
      expiringSoonCount: expiringSoon.length,
      activeCount: active.length,
      requiresAlert: expired.length > 0 || expiringSoon.length > 0,
      summaryText: lines.join("\n"),
      expired,
      expiringSoon,
      active,
    };
  }

  function parseReagentLabelText(rawText, opts = {}) {
    const text = String(rawText || "").replace(/\r/g, "\n");
    const lines = text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    const cleanLotFn =
      typeof global.cleanLotNumber === "function"
        ? global.cleanLotNumber
        : (v) => String(v || "").trim();

    // 0. Check for GS1 human-readable lines printed below 2D DataMatrix / linear barcode on Alinity cartons
    let gs1Lot = "";
    let gs1Expiry = "";
    let gs1Barcode = "";
    if (typeof global.parseGs1Barcode === "function") {
      const gs1LineCandidates = lines.filter((l) =>
        /\(01\)|\(10\)|\(17\)|\b01\s+\d{13,14}\b|\b17\s+\d{6}\s+10\b/.test(l)
      );
      const collapsedText = lines.join(" ");
      if (/\(01\)|\(10\)|\(17\)|\b01\s+\d{13,14}\b/.test(collapsedText)) {
        gs1LineCandidates.push(collapsedText);
      }
      for (const cand of gs1LineCandidates) {
        const parsed = global.parseGs1Barcode(cand);
        if (parsed && (parsed.isGs1 || parsed.lot || parsed.expiry)) {
          if (!gs1Lot && parsed.lot) gs1Lot = cleanLotFn(parsed.lot);
          if (!gs1Expiry && parsed.expiry) gs1Expiry = parsed.expiry;
          if (!gs1Barcode && (parsed.gtin || parsed.barcode)) gs1Barcode = parsed.gtin || parsed.barcode;
        }
      }
    }

    let company = detectCanonicalBrand(text);

    // 2. LOT number detection (GS1 AI 10, boxed [LOT]/L0T/1OT/LDT, stacked multi-line LOT\nCODE, Abbott Alinity 9-char pattern)
    let lot = gs1Lot;
    if (!lot) {
      const ai10Match = text.match(/\(\s*10\s*\)\s*([A-Z0-9][A-Z0-9\-/]{2,19})/i);
      if (ai10Match && ai10Match[1]) lot = cleanLotFn(ai10Match[1]);
    }
    if (!lot) {
      const lotMatch = text.match(
        /(?:[\[\|\(\{]?\s*(?:\bLOT\b|\bL0T\b|\b1OT\b|\bLDT\b|\bBATCH\b|\bCH-?B\b)\s*[\]\|\)\}]?)(?:\s*(?:NO\.?|NUM\.?|#))?[ \t]*[:.#=\-]?[ \t]*(?:\n[ \t]*)?([A-Z0-9][A-Z0-9\-/]{3,19})/i
      );
      if (lotMatch && lotMatch[1]) lot = cleanLotFn(lotMatch[1]);
    }
    if (!lot) {
      const abbottLotRegex = /\b(\d{5}[A-Z]{2}\d{2,3}|\d{5}[A-Z]\d{3})\b/g;
      let m;
      while ((m = abbottLotRegex.exec(text)) !== null) {
        const prefixWindow = text.slice(Math.max(0, m.index - 12), m.index);
        if (/(?:REF|LIST|LN|SN|GTIN|CAT)\s*[:.#-]?\s*$/i.test(prefixWindow)) continue;
        const cand = cleanLotFn(m[1]);
        if (cand) {
          lot = cand;
          break;
        }
      }
    }

    let expiry = gs1Expiry;
    const pad2 = (n) => String(n).padStart(2, "0");
    const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (!expiry) {
      const expContextMatch = text.match(
        /(?:[\[\|\(]?\s*(?:\bEXP\b|\bEXPIRY\b|\bUSE\s*BY\b|\bED\b)\s*[\]\|\)]?)[ \t]*[:.#=\-]?[ \t]*(?:\n[ \t]*)?([^\n]{5,24})/i
      );
      const expScope = (expContextMatch && expContextMatch[1]) || text.replace(/\bMFG\b[^\n]*/gi, "");
      const isoFull = expScope.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
      const isoYm = expScope.match(/\b(20\d{2})[-/.](\d{1,2})\b/);
      const dmyFull = expScope.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/);
      const myShort = expScope.match(/\b(\d{1,2})[-/.](20\d{2})\b/);
      const monYear = expScope.match(/\b(\d{1,2}\s+)?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)[A-Z]*[\s./-]+(20\d{2}|\d{2})\b/i);
      if (isoFull) {
        const y = Number(isoFull[1]), m = Number(isoFull[2]), d = Number(isoFull[3]);
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) expiry = `${y}-${pad2(m)}-${pad2(d)}`;
      } else if (isoYm) {
        const y = Number(isoYm[1]), m = Number(isoYm[2]);
        if (m >= 1 && m <= 12) expiry = `${y}-${pad2(m)}-${pad2(lastDay(y, m))}`;
      } else if (dmyFull) {
        const a = Number(dmyFull[1]), b = Number(dmyFull[2]), y = Number(dmyFull[3]);
        const m = b > 12 ? a : b;
        const d = b > 12 ? b : a;
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) expiry = `${y}-${pad2(m)}-${pad2(d)}`;
      } else if (myShort) {
        const m = Number(myShort[1]), y = Number(myShort[2]);
        if (m >= 1 && m <= 12) expiry = `${y}-${pad2(m)}-${pad2(lastDay(y, m))}`;
      } else if (monYear && typeof global.normalizeIsoDate === "function") {
        expiry = global.normalizeIsoDate(monYear[0]);
      }
    }

    let barcode = gs1Barcode;
    const gtinMatch = text.match(/(?:\bGTIN\b|\bBARCODE\b|\bEAN\b)\s*[:.#-]?\s*(\d{8,14})/i);
    const rawGtin14 = text.match(/\b(0\d{12,13})\b/);
    const refMatch = text.match(/(?:[\[\|\(]?\s*(?:\bREF\b|\bLIST\b|\bLN\b|\bCAT\b|\bCODE\b)\s*[\]\|\)]?)\s*[:.#-]?\s*([A-Z0-9]{4,14})(?:-\d{2})?/i);
    const alinityRefMatch = text.match(/\b(0\d[P-V]\d{2,4}(?:-\d{2})?)\b/i);
    if (!barcode) {
      if (gtinMatch && gtinMatch[1]) barcode = gtinMatch[1].trim();
      else if (rawGtin14 && rawGtin14[1]) barcode = rawGtin14[1].trim();
      else if (refMatch && refMatch[1]) barcode = refMatch[1].trim().toUpperCase();
      else if (alinityRefMatch && alinityRefMatch[1]) barcode = alinityRefMatch[1].replace(/-/g, "").toUpperCase();
    }

    if (!company && barcode) {
      company = detectCanonicalBrand("", barcode);
    }

    if (lot && barcode && lot.toUpperCase() === barcode.toUpperCase()) {
      lot = "";
    }

    let pack_size = 1;
    let tests_per_kit = 0;
    const packTestsMatch = text.match(/\b(\d{1,2})\s*[xX×]\s*(\d{2,4})\s*(?:tests?|determinations?)\b/i);
    const packMatch = text.match(/\b(\d{1,2})\s*[xX×]\s*(\d{2,4})\b/);
    const totalTestsMatch = text.match(/\b(\d{2,5})\s*(?:tests?|determinations?)\b/i);
    const vialsMatch = text.match(/\b(\d{1,2})\s*(?:cartridges|vials|packs|cassettes)\b/i);
    if (packTestsMatch) {
      pack_size = Math.max(1, Number(packTestsMatch[1]));
      tests_per_kit = pack_size * Number(packTestsMatch[2]);
    } else if (packMatch && packMatch[1]) {
      pack_size = Math.max(1, Number(packMatch[1]));
    } else if (vialsMatch && vialsMatch[1]) {
      pack_size = Math.max(1, Number(vialsMatch[1]));
    }
    if (!tests_per_kit && totalTestsMatch && totalTestsMatch[1]) {
      tests_per_kit = Number(totalTestsMatch[1]);
    }

    const catalogList = opts.catalog && opts.catalog.length > 0 ? opts.catalog : global.BUILTIN_REAGENT_CATALOG || global.TECHNOLAB_REAGENT_CATALOG || [];
    const invList = opts.inventory || [];

    const isSkipHeaderLine = (line) =>
      /^(?:abbott(?:\s*diagnostics)?|bio[\s-]?rad(?:\s*laboratories)?|roche(?:\s*diagnostics)?|sysmex|siemens(?:\s*healthineers)?|beckman(?:\s*coulter)?|ortho(?:\s*clinical\s*diagnostics)?|mindray|snibe(?:\s*diagnostics)?|diasorin|radiometer|werfen|stago)$/i.test(
        line
      ) ||
      /^(?:abbott\s*diagnostics|bio[\s-]?rad|roche\s*diagnostics|siemens\s*healthineers|[\[\|\(]?(?:lot|l0t|1ot|ldt|exp|ref|list|ln|gtin|sn|mfg|ivd|ce|storage|store\s*at)[\]\|\)]?)\b/i.test(
        line
      ) ||
      /^\(\d{2,4}\)/.test(line) ||
      /^\d+\s*[xX×]\s*\d+/i.test(line) ||
      /^\d+\s*(?:tests?|cartridges|vials|ml)\b/i.test(line);

    const isStandalonePlatformLine = (line) =>
      /^(?:alinity\s*[cihs]?|architect(?:\s*(?:c|i|ci)\d*)?|cobas(?:\s*[ce]\s*\d*)?|elecsys|atellica(?:\s*(?:ch|im))?|advia|dimension|immulite|vitros|maglumi|liaison)$/i.test(
        line
      );

    let candidateName = "";
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (isSkipHeaderLine(line)) continue;
      if (line.length >= 3 && /[A-Za-z\u0600-\u06FF]{2,}/.test(line)) {
        const cleanLine = line.replace(/\s+/g, " ").trim();
        if (isStandalonePlatformLine(cleanLine)) {
          for (let j = i + 1; j < Math.min(lines.length, i + 4); j++) {
            const nextLine = lines[j];
            if (isSkipHeaderLine(nextLine)) continue;
            if (/^[A-Za-z\u0600-\u06FF0-9\-\s/().+]{2,}$/.test(nextLine) && /[A-Za-z\u0600-\u06FF]{2,}/.test(nextLine)) {
              candidateName = `${cleanLine} ${nextLine.replace(/\s+/g, " ").trim()}`;
              break;
            }
          }
          if (candidateName) break;
        }
        if (cleanLine.length >= 4 && /[A-Za-z\u0600-\u06FF]{3,}/.test(cleanLine)) {
          candidateName = cleanLine;
          break;
        }
      }
    }

    let matched = matchReagentFromVisionOrScan({
      rawBarcode: barcode,
      visionData: candidateName ? { name: candidateName, company, lot, expiry, barcode, pack_size, tests_per_kit } : null,
      inventory: invList,
      catalog: catalogList,
    });

    if (!matched.inventoryMatch && !matched.catalogMatch) {
      for (const line of lines) {
        if (isSkipHeaderLine(line)) continue;
        const probe = matchReagentFromVisionOrScan({
          rawBarcode: barcode,
          visionData: { name: line, company, lot, expiry, barcode, pack_size, tests_per_kit },
          inventory: invList,
          catalog: catalogList,
        });
        if (probe.inventoryMatch || probe.catalogMatch) {
          matched = probe;
          break;
        }
      }
    }

    const r = matched.resolved || {};
    const finalName = r.name || candidateName;
    const finalCompany = normalizeCompanyValue(company || r.company || "", finalName, barcode || r.barcode || "");
    const finalCategory = inferClinicalCategory(r.category, finalName);

    return {
      name: finalName,
      company: finalCompany,
      category: finalCategory,
      lot: lot || r.lot || "",
      expiry: expiry || r.expiry || "",
      barcode: barcode || r.barcode || "",
      pack_size: pack_size > 1 ? pack_size : r.pack_size || 1,
      tests_per_kit: tests_per_kit > 0 ? tests_per_kit : r.tests_per_kit || 0,
      matchedFromCatalog: Boolean(matched.catalogMatch || matched.inventoryMatch),
    };
  }

  global.TechnoLabAutomation = {
    computeRoiCropBox,
    matchReagentFromVisionOrScan,
    normalizeCompanyValue,
    inferClinicalCategory,
    resolveActiveShiftWindow,
    resolveShiftRecipientsForCategory,
    buildShiftStartChecklist,
    buildAutoCapaFromWestgard,
    extractPhoneFromContact,
    createDraftPurchaseOrder,
    advancePurchaseOrderState,
    buildSupplierPoWhatsAppMessage,
    buildOnBoardExpiryDigest,
    parseReagentLabelText,
  };
})(typeof window !== "undefined" ? window : globalThis);
