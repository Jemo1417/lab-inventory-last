export interface CatalogReagent {
  code: string;
  company: "Abbott Diagnostics" | "Bio-Rad Laboratories" | string;
  name: string;
  category: "كيمياء حيوية" | "الهرمونات" | "أمراض دم" | "POCT" | "بنك الدم" | "أخرى";
  pack_size: number;
  lotTestId?: string;
  barcodes: string[];
  aliases: string[];
}

export const BUILTIN_REAGENT_CATALOG: CatalogReagent[] = [
  // ================= ABBOTT DIAGNOSTICS (ALINITY ci: ALINITY c & ALINITY i) =================
  {
    code: "ABBOTT-CTNI",
    company: "Abbott Diagnostics",
    name: "Alinity i STAT High Sensitive Troponin-I",
    category: "الهرمونات",
    pack_size: 2,
    lotTestId: "CTNI",
    barcodes: ["00884999038110", "3P25", "08P13", "08P1320", "08P1322", "08P1330"],
    aliases: ["troponin i", "ctni", "alinity ci troponin", "alinity troponin", "alinity i stat high sensitive troponin-i", "alinity i troponin", "architect troponin", "ابوت", "تروبونين"],
  },
  {
    code: "ABBOTT-BNP",
    company: "Abbott Diagnostics",
    name: "Alinity i BNP Reagent Kit",
    category: "الهرمونات",
    pack_size: 2,
    lotTestId: "BNP",
    barcodes: ["00884999038127", "8K28", "08P24", "08P2420", "08P2422"],
    aliases: ["bnp", "alinity ci bnp", "alinity i bnp", "alinity bnp", "architect bnp", "ابوت"],
  },
  {
    code: "ABBOTT-B12",
    company: "Abbott Diagnostics",
    name: "Alinity i Vitamin B12",
    category: "الهرمونات",
    pack_size: 2,
    lotTestId: "VITB12",
    barcodes: ["00884999038134", "7K61", "07P67", "07P6720", "07P6722"],
    aliases: ["b12", "vitamin b12", "alinity ci b12", "alinity i b12", "alinity b12", "architect b12", "فيتامين ب12", "ابوت"],
  },
  {
    code: "ABBOTT-HBSAG",
    company: "Abbott Diagnostics",
    name: "Alinity i HBsAg Qualitative II",
    category: "بنك الدم",
    pack_size: 2,
    lotTestId: "HBSAG",
    barcodes: ["00884999038141", "2G22", "08P08", "08P0820", "08P0822"],
    aliases: ["hbsag", "hepatitis b", "alinity ci hbsag", "alinity i hbsag", "alinity hbsag", "architect hbsag", "فيروس ب", "ابوت"],
  },
  {
    code: "ABBOTT-HCV",
    company: "Abbott Diagnostics",
    name: "Alinity i Anti-HCV",
    category: "بنك الدم",
    pack_size: 2,
    lotTestId: "HCV",
    barcodes: ["00884999038158", "6C37", "08P06", "08P0620", "08P0622"],
    aliases: ["hcv", "anti-hcv", "alinity ci hcv", "alinity i anti-hcv", "alinity hcv", "architect hcv", "فيروس سي", "ابوت"],
  },
  {
    code: "ABBOTT-HIV",
    company: "Abbott Diagnostics",
    name: "Alinity i HIV Ag/Ab Combo",
    category: "بنك الدم",
    pack_size: 2,
    lotTestId: "HIV",
    barcodes: ["00884999038165", "4J27", "08P07", "08P0720", "08P0722"],
    aliases: ["hiv", "hiv combo", "alinity ci hiv", "alinity i hiv", "alinity hiv", "architect hiv", "ابوت"],
  },
  {
    code: "ABBOTT-PSA",
    company: "Abbott Diagnostics",
    name: "Alinity i Total PSA",
    category: "الهرمونات",
    pack_size: 2,
    lotTestId: "PSA",
    barcodes: ["00884999038172", "7K70", "07P92", "07P9220", "07P9222"],
    aliases: ["psa", "total psa", "alinity ci psa", "alinity i total psa", "alinity psa", "architect psa", "ابوت"],
  },
  {
    code: "ABBOTT-GLUC",
    company: "Abbott Diagnostics",
    name: "Alinity c Glucose",
    category: "كيمياء حيوية",
    pack_size: 4,
    lotTestId: "GLUC",
    barcodes: ["3L82", "3L8221", "3L8241", "07P55", "07P5520", "07P5530"],
    aliases: ["glucose", "gluc", "alinity ci glucose", "alinity c glucose", "alinity glucose", "architect glucose", "جلوكوز", "سكر"],
  },
  {
    code: "ABBOTT-CREA",
    company: "Abbott Diagnostics",
    name: "Alinity c Creatinine",
    category: "كيمياء حيوية",
    pack_size: 4,
    lotTestId: "CREA",
    barcodes: ["3L81", "3L8120", "7D64", "08P65", "08P6520", "04S95", "04S9520"],
    aliases: ["creatinine", "crea", "alinity ci creatinine", "alinity c creatinine", "alinity creatinine", "architect creatinine", "كرياتينين"],
  },
  {
    code: "ABBOTT-UREA",
    company: "Abbott Diagnostics",
    name: "Alinity c Urea Nitrogen (BUN)",
    category: "كيمياء حيوية",
    pack_size: 4,
    lotTestId: "UREA",
    barcodes: ["7D75", "7D7521", "07P16", "07P1620", "07P1630"],
    aliases: ["urea", "bun", "urea nitrogen", "alinity ci urea", "alinity c urea nitrogen", "alinity urea", "architect urea", "يوريا"],
  },
  {
    code: "ABBOTT-ALT",
    company: "Abbott Diagnostics",
    name: "Alinity c Alanine Aminotransferase (ALT)",
    category: "كيمياء حيوية",
    pack_size: 4,
    lotTestId: "ALT",
    barcodes: ["7D56", "7D5621", "08P17", "08P1720", "08P1730"],
    aliases: ["alt", "sgpt", "alanine aminotransferase", "alinity ci alt", "alinity c alt", "alinity alt", "architect alt"],
  },
  {
    code: "ABBOTT-AST",
    company: "Abbott Diagnostics",
    name: "Alinity c Aspartate Aminotransferase (AST)",
    category: "كيمياء حيوية",
    pack_size: 4,
    lotTestId: "AST",
    barcodes: ["7D81", "7D8121", "08P18", "08P1820", "08P1830"],
    aliases: ["ast", "sgot", "aspartate aminotransferase", "alinity ci ast", "alinity c ast", "alinity ast", "architect ast"],
  },
  {
    code: "ABBOTT-CHOL",
    company: "Abbott Diagnostics",
    name: "Alinity c Cholesterol",
    category: "كيمياء حيوية",
    pack_size: 4,
    lotTestId: "CHOL",
    barcodes: ["7D62", "7D6221", "07P76", "07P7620", "07P7630"],
    aliases: ["cholesterol", "chol", "alinity ci cholesterol", "alinity c cholesterol", "alinity cholesterol", "architect cholesterol", "كوليسترول"],
  },
  {
    code: "ABBOTT-TRIG",
    company: "Abbott Diagnostics",
    name: "Alinity c Triglycerides",
    category: "كيمياء حيوية",
    pack_size: 4,
    lotTestId: "TRIG",
    barcodes: ["7D74", "7D7421", "07P77", "07P7720", "07P7730"],
    aliases: ["triglycerides", "trig", "alinity ci triglycerides", "alinity c triglycerides", "alinity triglycerides", "architect triglycerides", "دهون ثلاثية"],
  },
  {
    code: "ABBOTT-CRP",
    company: "Abbott Diagnostics",
    name: "Alinity c CRP Vario",
    category: "كيمياء حيوية",
    pack_size: 2,
    lotTestId: "CRP",
    barcodes: ["6K26", "6K2630", "07P56", "07P5620", "07P5630"],
    aliases: ["crp", "crp vario", "c-reactive protein", "alinity ci crp", "alinity c crp vario", "alinity crp", "architect crp"],
  },
  {
    code: "ABBOTT-TSH",
    company: "Abbott Diagnostics",
    name: "Alinity i TSH",
    category: "الهرمونات",
    pack_size: 2,
    lotTestId: "TSH",
    barcodes: ["7K62", "7K6225", "07P48", "07P4820", "07P4822"],
    aliases: ["tsh", "thyroid stimulating hormone", "alinity ci tsh", "alinity i tsh", "alinity tsh", "architect tsh", "الغدة الدرقية"],
  },
  {
    code: "ABBOTT-FT4",
    company: "Abbott Diagnostics",
    name: "Alinity i Free T4",
    category: "الهرمونات",
    pack_size: 2,
    lotTestId: "FT4",
    barcodes: ["7K65", "7K6525", "07P70", "07P7020", "07P7022"],
    aliases: ["ft4", "free t4", "thyroxine", "alinity ci ft4", "alinity i free t4", "alinity ft4", "architect ft4"],
  },
  {
    code: "ABBOTT-FERR",
    company: "Abbott Diagnostics",
    name: "Alinity i Ferritin",
    category: "الهرمونات",
    pack_size: 2,
    lotTestId: "FERR",
    barcodes: ["7K59", "7K5925", "07P65", "07P6520", "07P6522"],
    aliases: ["ferritin", "ferr", "alinity ci ferritin", "alinity i ferritin", "alinity ferritin", "architect ferritin", "فيريتين"],
  },
  {
    code: "ABBOTT-VITD",
    company: "Abbott Diagnostics",
    name: "Alinity i 25-OH Vitamin D",
    category: "الهرمونات",
    pack_size: 2,
    lotTestId: "VITD",
    barcodes: ["5P02", "5P0225", "08P45", "08P4520", "08P4522"],
    aliases: ["vitamin d", "25-oh vitamin d", "alinity ci vitamin d", "alinity i 25-oh vitamin d", "alinity vitamin d", "architect vitamin d", "فيتامين د"],
  },
  {
    code: "ABBOTT-HBA1C",
    company: "Abbott Diagnostics",
    name: "Alinity c Hemoglobin A1c",
    category: "كيمياء حيوية",
    pack_size: 2,
    lotTestId: "HBA1C",
    barcodes: ["4P52", "4P5221", "08P43", "08P4320", "08P4330"],
    aliases: ["hba1c", "a1c", "hemoglobin a1c", "alinity ci hba1c", "alinity c hemoglobin a1c", "alinity hba1c", "architect hba1c", "تراكمي"],
  },
  {
    code: "ABBOTT-CA",
    company: "Abbott Diagnostics",
    name: "Alinity c Calcium",
    category: "كيمياء حيوية",
    pack_size: 4,
    lotTestId: "CA",
    barcodes: ["3L79", "3L7921", "07P57", "07P5720", "07P5730"],
    aliases: ["calcium", "ca", "alinity ci calcium", "alinity c calcium", "alinity calcium", "architect calcium", "كالسيوم"],
  },
  {
    code: "ABBOTT-ALB",
    company: "Abbott Diagnostics",
    name: "Alinity c Albumin BCG",
    category: "كيمياء حيوية",
    pack_size: 4,
    lotTestId: "ALB",
    barcodes: ["7D53", "7D5321", "08P02", "08P0220", "08P0230"],
    aliases: ["albumin", "alb", "alinity ci albumin", "alinity c albumin bcg", "alinity albumin", "architect albumin", "البيومين"],
  },
  {
    code: "ABBOTT-TBIL",
    company: "Abbott Diagnostics",
    name: "Alinity c Total Bilirubin",
    category: "كيمياء حيوية",
    pack_size: 4,
    lotTestId: "TBIL",
    barcodes: ["6L45", "6L4521", "04V15", "04V1520", "07P32", "07P3220"],
    aliases: ["bilirubin", "total bilirubin", "tbil", "alinity ci bilirubin", "alinity c total bilirubin", "alinity bilirubin", "architect bilirubin", "بيليروبين"],
  },
  {
    code: "ABBOTT-URIC",
    company: "Abbott Diagnostics",
    name: "Alinity c Uric Acid",
    category: "كيمياء حيوية",
    pack_size: 4,
    lotTestId: "URIC",
    barcodes: ["3P39", "3P3921", "08P56", "08P5620", "08P5630"],
    aliases: ["uric acid", "uric", "alinity ci uric acid", "alinity c uric acid", "alinity uric acid", "architect uric acid", "حمض البول"],
  },
  {
    code: "ABBOTT-MG",
    company: "Abbott Diagnostics",
    name: "Alinity c Magnesium",
    category: "كيمياء حيوية",
    pack_size: 2,
    lotTestId: "MG",
    barcodes: ["3P68", "3P6821", "08P19", "08P1920", "08P1930"],
    aliases: ["magnesium", "mg", "alinity ci magnesium", "alinity c magnesium", "alinity magnesium", "architect magnesium", "مغنيسيوم"],
  },
  {
    code: "ABBOTT-LDH",
    company: "Abbott Diagnostics",
    name: "Alinity c Lactate Dehydrogenase (LDH)",
    category: "كيمياء حيوية",
    pack_size: 2,
    lotTestId: "LDH",
    barcodes: ["2P56", "2P5621", "07P74", "07P7420", "07P7430"],
    aliases: ["ldh", "lactate dehydrogenase", "alinity ci ldh", "alinity c ldh", "alinity ldh", "architect ldh"],
  },
  {
    code: "ABBOTT-FT3",
    company: "Abbott Diagnostics",
    name: "Alinity i Free T3",
    category: "الهرمونات",
    pack_size: 2,
    lotTestId: "FT3",
    barcodes: ["7K63", "7K6325", "07P69", "07P6920", "07P6922"],
    aliases: ["ft3", "free t3", "triiodothyronine", "alinity ci ft3", "alinity i free t3", "alinity ft3", "architect ft3"],
  },
  {
    code: "ABBOTT-PRL",
    company: "Abbott Diagnostics",
    name: "Alinity i Prolactin",
    category: "الهرمونات",
    pack_size: 2,
    lotTestId: "PRL",
    barcodes: ["7K76", "7K7625", "07P66", "07P6620", "07P6622"],
    aliases: ["prolactin", "prl", "alinity ci prolactin", "alinity i prolactin", "alinity prolactin", "architect prolactin", "برولاكتين"],
  },
  {
    code: "BIORAD-L1L2",
    company: "Bio-Rad Laboratories",
    name: "Lyphochek Assayed Chemistry Control L1 & L2",
    category: "كيمياء حيوية",
    pack_size: 12,
    lotTestId: "TRIG",
    barcodes: ["00729099007313", "731"],
    aliases: ["lyphochek", "chemistry control", "qc control", "كونترول"],
  },
  {
    code: "BIORAD-IMMUNO",
    company: "Bio-Rad Laboratories",
    name: "Bio-Rad Lyphochek Immunoassay Plus Control",
    category: "الهرمونات",
    pack_size: 12,
    lotTestId: "TSH",
    barcodes: ["00729099003704", "370"],
    aliases: ["immunoassay plus", "lyphochek immunoassay"],
  },
  {
    code: "BIORAD-HBA1C",
    company: "Bio-Rad Laboratories",
    name: "Bio-Rad D-10 Hemoglobin A1c Kit",
    category: "كيمياء حيوية",
    pack_size: 1,
    lotTestId: "HBA1C",
    barcodes: ["2200101", "220-0101"],
    aliases: ["d-10", "d10", "biorad hba1c"],
  },
  {
    code: "BIORAD-COAG",
    company: "Bio-Rad Laboratories",
    name: "Bio-Rad Lyphochek Coagulation Control L1-L3",
    category: "بنك الدم",
    pack_size: 12,
    lotTestId: "PT",
    barcodes: ["00729099007443", "744"],
    aliases: ["coagulation control", "pt control", "aptt control", "سيولة"],
  },
];

export function normalizeBarcodeVariants(code: string): string[] {
  const s = String(code || "").trim().replace(/\s+/g, "").toUpperCase();
  if (!s) return [];
  const list = [s];
  const noDash = s.replace(/-/g, "");
  if (noDash !== s) list.push(noDash);
  if (/^0\d{13}$/.test(noDash)) list.push(noDash.slice(1));
  if (/^\d{13}$/.test(noDash)) list.push("0" + noDash);
  // Abbott Alinity 7-char REF/LN codes like 07P5520 / 08P1322 -> also match 5-char assay prefix (07P55 / 08P13)
  if (/^0\d[A-Z]\d{4}$/.test(noDash)) {
    list.push(noDash.slice(0, 5));
  }
  return list;
}

export function lookupBuiltInReagentCatalog(
  queryOrBarcode: string,
  catalog: CatalogReagent[] = BUILTIN_REAGENT_CATALOG
): CatalogReagent | null {
  const raw = String(queryOrBarcode || "").trim();
  if (!raw) return null;

  const variants = normalizeBarcodeVariants(raw);
  for (const item of catalog) {
    const itemCodes = item.barcodes.flatMap((b) => normalizeBarcodeVariants(b));
    if (variants.some((v) => itemCodes.includes(v))) {
      return item;
    }
  }

  const lower = raw.toLowerCase();
  for (const item of catalog) {
    if (
      item.code.toLowerCase() === lower ||
      item.name.toLowerCase() === lower ||
      item.aliases.some((a) => a.toLowerCase() === lower)
    ) {
      return item;
    }
  }
  return null;
}

export function searchReagentCatalog(
  query: string,
  companyFilter = "ALL",
  catalog: CatalogReagent[] = BUILTIN_REAGENT_CATALOG
): CatalogReagent[] {
  const q = String(query || "").trim().toLowerCase();
  return catalog.filter((item) => {
    if (companyFilter && companyFilter !== "ALL") {
      if (!item.company.toLowerCase().includes(companyFilter.toLowerCase())) {
        return false;
      }
    }
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.company.toLowerCase().includes(q) ||
      item.code.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.barcodes.some((b) => b.toLowerCase().includes(q)) ||
      item.aliases.some((a) => a.toLowerCase().includes(q))
    );
  });
}
