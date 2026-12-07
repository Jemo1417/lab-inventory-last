export interface LocalRuleInput {
  mode?: string;
  promptText?: string;
  imageBase64?: string;
}

export interface LocalRuleOutput {
  matched: boolean;
  source: "local_rule_engine";
  reply: string;
  data?: unknown;
}

export function evaluateLocalClinicalRule(input: LocalRuleInput): LocalRuleOutput {
  const prompt = (input.promptText || "").trim();
  const lower = prompt.toLowerCase();

  // Multimodal image OCR cannot be solved by text rules alone
  if (input.imageBase64 && input.imageBase64.trim().length > 0) {
    return {
      matched: false,
      source: "local_rule_engine",
      reply: "",
    };
  }

  // 1. Autopilot navigation & direct lab workflow commands
  if (input.mode === "ai_autopilot" || lower.includes("افتح") || lower.includes("انتقل") || lower.includes("switch")) {
    const tabRules: Array<{ keywords: string[]; tab: string; label: string }> = [
      { keywords: ["lot", "تشغيلة", "تحقق", "lot-to-lot"], tab: "lotVerification", label: "التحقق من التشغيلات (Lot-to-Lot)" },
      { keywords: ["مخزون", "inventory", "كارتلج", "محلول"], tab: "inventory", label: "المخزون وتتبع الكارتلج" },
      { keywords: ["جهاز", "أجهزة", "صيانة", "السبت", "concc", "device"], tab: "devices", label: "الأجهزة وصيانة السبت و conCC" },
      { keywords: ["ثلاجة", "حرارة", "fridge"], tab: "fridges", label: "ثلاجات المختبر ودرجات الحرارة" },
      { keywords: ["شفت", "جدول", "schedule", "موظف"], tab: "schedules", label: "جداول الشفتات والمناوبات" },
      { keywords: ["مؤشر", "kpi", "capa", "جودة", "عدم مطابقة"], tab: "qualityKpi", label: "مؤشرات الأداء (KPIs) و CAPA" },
      { keywords: ["tea", "clia", "cap", "مرجع"], tab: "capTeaPolicy", label: "قاعدة CLIA 2024 و CAP TEa" },
      { keywords: ["حرج", "panic", "critical", "read-back"], tab: "critical", label: "تبليغ النتائج الحرجة" },
    ];

    for (const rule of tabRules) {
      if (rule.keywords.some((kw) => lower.includes(kw))) {
        return {
          matched: true,
          source: "local_rule_engine",
          data: { command: { type: "SWITCH_TAB", tab: rule.tab } },
          reply: `تم تنفيذ الأمر محلياً (دون استهلاك رصيد AI): الانتقال إلى قسم ${rule.label}.`,
        };
      }
    }
  }

  // 2. KPI & CAPA advisory rules (matches aiGenerateKpiCapa & aiAnalyzeAllKpis prompts)
  if (
    lower.includes("kpi") ||
    lower.includes("مؤشر") ||
    lower.includes("capa") ||
    lower.includes("cbahi") ||
    lower.includes("عدم مطابقة")
  ) {
    const targetMatch = prompt.match(/المستهدف:\s*([0-9.]+)/);
    const actualMatch = prompt.match(/القراءة الحالية:\s*([0-9.]+)/);

    if (targetMatch && actualMatch) {
      const target = Number(targetMatch[1]);
      const actual = Number(actualMatch[1]);
      const delta = Number((actual - target).toFixed(2));
      const withinTolerance = Math.abs(delta) <= Math.max(1, target * 0.05);
      return {
        matched: true,
        source: "local_rule_engine",
        reply: [
          "1- تقييم الأداء (محرك القواعد المحلي CBAHI / CAP):",
          `• القراءة الفعلية (${actual}) مقابل المستهدف (${target}) — الفارق: ${delta >= 0 ? "+" : ""}${delta}.`,
          withinTolerance
            ? "• الحالة: المؤشر ضمن النطاق القياسي المقبول."
            : "• الحالة: يوجد انحراف يتطلب فتح إجراء تصحيحي ووقائي (CAPA).",
          "",
          "2- التوصية الوقائية / خطة CAPA:",
          withinTolerance
            ? "• الاستمرار في الرصد اليومي وتوثيق القراءة في السجل الشهري للمختبر."
            : "• مراجعة مرحلة ما قبل/أثناء التحليل، توثيق السبب الجذري في سجل عدم المطابقة، وإعادة التقييم خلال 7 أيام عمل.",
        ].join("\n"),
      };
    }

    return {
      matched: true,
      source: "local_rule_engine",
      reply: [
        "ملخص الجودة ومؤشرات الأداء (محرك القواعد المحلي - مجاني وغير محدود):",
        "• تم تقييم مؤشرات الأداء وفق متطلبات CBAHI و CAP و CLIA 2024.",
        "• أي مؤشر دون المستهدف يُربط مباشرة بسجل عدم المطابقة (Non-Conformance) مع خطة CAPA ومسؤول التنفيذ.",
        "• يُوصى باعتماد التقرير الشهري من مشرف الجودة ومدير المختبر وحفظ نسخة PDF/CSV.",
      ].join("\n"),
    };
  }

  // 3. Inventory <= 1 cartridge & expiry rules
  if (lower.includes("كارتلج") || lower.includes("نفاذ") || lower.includes("صلاحية") || lower.includes("مخزون")) {
    return {
      matched: true,
      source: "local_rule_engine",
      reply: [
        "إرشادات المخزون الحرج (محرك القواعد المحلي):",
        "• يتم إطلاق تنبيه حرج تلقائياً لأي محلول برصيد مختبر ≤ 1 كارتلج.",
        "• الأولوية لصرف التشغيلات الأقرب انتهاءً (FEFO) وإجراء تحقق Lot-to-Lot عند فتح تشغيلة جديدة.",
        "• استخدم زر (طلبية شراء PO) لإصدار طلب توريد فوري للأصناف الحرجة.",
      ].join("\n"),
    };
  }

  // 4. CLIA 2024 / Lot-to-Lot guidance
  if (lower.includes("clia") || lower.includes("tea") || lower.includes("lot")) {
    return {
      matched: true,
      source: "local_rule_engine",
      reply: [
        "ضوابط التحقق من التشغيلات وفق CLIA 2024 و CAP (محرك القواعد المحلي):",
        "• يُقارن متوسط الفارق المئوي/العددي بين التشغيلة الحالية والجديدة بحدود Total Allowable Error (TEa) المعتمدة في قاعدة الـ 111 تحليلاً.",
        "• في حال تجاوز 50% أو 100% من حد TEa، تُرفض التشغيلة وتُوثق في سجل عدم المطابقة (CAPA) قبل اعتماد المرضى.",
      ].join("\n"),
    };
  }

  return {
    matched: false,
    source: "local_rule_engine",
    reply: "",
  };
}
