(function (root) {
  const ACCREDITATION_CATALOG = [
    {
      key: "CBAHI",
      label: "اعتماد سباهي (CBAHI)",
      shortLabel: "CBAHI",
      description: "المركز السعودي لاعتماد المنشآت الصحية — معايير المختبر وبنك الدم (LB)",
      badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
      borderClass: "border-emerald-200",
      headerBgClass: "bg-emerald-50/90 text-emerald-900",
      activeBtnClass: "bg-emerald-600 text-white border-emerald-600 shadow-sm",
    },
    {
      key: "CAP",
      label: "اعتماد الكلية الأمريكية (CAP)",
      shortLabel: "CAP",
      description: "الكلية الأمريكية لعلم الأمراض — قوائم التحقق (GEN / COM / CHM / HEM / MIC)",
      badgeClass: "bg-sky-100 text-sky-800 border-sky-300",
      borderClass: "border-sky-200",
      headerBgClass: "bg-sky-50/90 text-sky-900",
      activeBtnClass: "bg-sky-600 text-white border-sky-600 shadow-sm",
    },
    {
      key: "AABB",
      label: "اعتماد بنك الدم (AABB)",
      shortLabel: "AABB",
      description: "معايير طب نقل الدم وحفظ وصرف الوحدات واليقظة الدموية",
      badgeClass: "bg-rose-100 text-rose-800 border-rose-300",
      borderClass: "border-rose-200",
      headerBgClass: "bg-rose-50/90 text-rose-900",
      activeBtnClass: "bg-rose-600 text-white border-rose-600 shadow-sm",
    },
    {
      key: "SFDA",
      label: "هيئة الغذاء والدواء (SFDA)",
      shortLabel: "SFDA",
      description: "اشتراطات الأجهزة الطبية والكواشف (MDMA) وسلامة الدم والاستدعاءات",
      badgeClass: "bg-amber-100 text-amber-800 border-amber-300",
      borderClass: "border-amber-200",
      headerBgClass: "bg-amber-50/90 text-amber-900",
      activeBtnClass: "bg-amber-600 text-white border-amber-600 shadow-sm",
    },
    {
      key: "ISO 15189",
      label: "المواصفة الدولية (ISO 15189)",
      shortLabel: "ISO 15189",
      description: "نظم إدارة الجودة والكفاءة الفنية وضبط الوثائق والتحقق من الطرق",
      badgeClass: "bg-indigo-100 text-indigo-800 border-indigo-300",
      borderClass: "border-indigo-200",
      headerBgClass: "bg-indigo-50/90 text-indigo-900",
      activeBtnClass: "bg-indigo-600 text-white border-indigo-600 shadow-sm",
    },
    {
      key: "CLIA / OSHA",
      label: "معايير CLIA / OSHA",
      shortLabel: "CLIA / OSHA",
      description: "الحدود المرجعية للخطأ الكلي المسموح (TEa) والسلامة الكيميائية والمهنية",
      badgeClass: "bg-purple-100 text-purple-800 border-purple-300",
      borderClass: "border-purple-200",
      headerBgClass: "bg-purple-50/90 text-purple-900",
      activeBtnClass: "bg-purple-600 text-white border-purple-600 shadow-sm",
    },
  ];

  const COMPREHENSIVE_LAB_POLICIES = [
    // ================= CBAHI =================
    {
      id: 1,
      code: "CBAHI-LB.15",
      title: "سياسة إدارة المخزون وتنبيه الكارتلج الواحد (<=1) والصلاحية (FEFO)",
      accreditation: "CBAHI",
      standard: "CBAHI LB.15",
      department: "المستودع والمخزون",
      owner: "Jamal Asiri",
      version: "v3.5",
      reviewDate: "2026-11-01",
      status: "معتمد وساري",
      summary: "تنظيم استلام وصرف الكواشف والمحاليل المخبرية وفق قاعدة الأقدم انتهاءً يصرف أولاً (FEFO) مع إطلاق تنبيه آلي عند انخفاض الرصيد إلى كارتلج واحد أو أقل.",
      steps: [
        "جرد دوري يومي لرصيد المعمل والمستودع عبر بطاقات الكارتلج.",
        "إطلاق إشعار طلب تعبئة فوري فور وصول الرصيد إلى (<= 1 كارتلج) أو قرب انتهاء الصلاحية خلال 30 يوماً.",
        "ربط استلام أي تشغيلة جديدة (New Lot) بسجل التحقق Lot-to-Lot قبل استخدامها سريرياً."
      ],
    },
    {
      id: 2,
      code: "CBAHI-LB.12",
      title: "بروتوكول الصيانة الوقائية وصيانة يوم السبت الأسبوعية وتحضير كال conCC",
      accreditation: "CBAHI",
      standard: "CBAHI LB.12",
      department: "الأجهزة والصيانة",
      owner: "Jamal Asiri & Faisal Yahya",
      version: "v3.5",
      reviewDate: "2026-11-01",
      status: "معتمد وساري",
      summary: "تحديد إجراءات الصيانة اليومية والأسبوعية والشهرية لجميع أجهزة المختبر، مع إلزامية صيانة السبت الأسبوعية وتحضير الكاليبريتور conCC وتوثيقها إلكترونياً.",
      steps: [
        "تنفيذ الصيانة الأسبوعية كل يوم سبت لجميع أجهزة الكيمياء والهرمونات والدم.",
        "تحضير محلول المعايرة conCC وفق تعليمات الشركة المصنعة وحفظه بدرجة الحرارة المعتمدة.",
        "التحقق من تمرير الكونترول الداخلي واعتماده عبر سلسلة الاعتماد الثلاثية قبل بدء تشغيل عينات المرضى."
      ],
    },
    {
      id: 4,
      code: "CBAHI-LB.1",
      title: "سياسة حوكمة المختبر والهيكل التنظيمي ومصفوفة الصلاحيات",
      accreditation: "CBAHI",
      standard: "CBAHI LB.1",
      department: "الإدارة والجودة",
      owner: "Dr. Amr & Jamal Asiri",
      version: "v3.0",
      reviewDate: "2026-10-15",
      status: "معتمد وساري",
      summary: "تحديد خطوط السلطة والمسؤولية بين مدير المختبر والمشرف ومدير الجودة والأخصائيين وضبط صلاحيات التعديل والاعتماد في النظام.",
      steps: [
        "تحديد المهام الحصرية لمدير المختبر، مشرف المختبر، وضابط الجودة.",
        "توثيق تفويض الصلاحيات داخل مصفوفة الصلاحيات الإلكترونية ومنع التعديل غير المصرح به.",
        "مراجعة الهيكل التنظيمي وسجل التوقيعات المعتمدة سنوياً."
      ],
    },
    {
      id: 5,
      code: "CBAHI-LB.3",
      title: "سياسة تأهيل وكفاءة الموظفين والتدريب المستمر (Competency Assessment)",
      accreditation: "CBAHI",
      standard: "CBAHI LB.3",
      department: "الموارد البشرية والجودة",
      owner: "Jamal Asiri",
      version: "v2.4",
      reviewDate: "2026-09-20",
      status: "معتمد وساري",
      summary: "التحقق من كفاءة جميع فنيي وأخصائيي المختبر عند التعيين وبعد 6 أشهر ثم سنوياً على جميع الأجهزة والاختبارات التي يؤدونها.",
      steps: [
        "إتمام عناصر الكفاءة الستة لكل موظف (الملاحظة المباشرة، مراجعة السجلات، فحص العينات العمياء، الصيانة، الإبلاغ، والاختبار النظري).",
        "عدم تكليف أي موظف بتشغيل جهاز أو اعتماد نتيجة قبل توثيق اجتياز التدريب.",
        "حفظ ملفات التدريب والتراخيص المهنية (SCFHS) محدثة في سجل الموظفين."
      ],
    },
    {
      id: 6,
      code: "CBAHI-LB.5",
      title: "سياسة السلامة الحيوية ومكافحة العدوى والتعامل مع النفايات والانسكابات",
      accreditation: "CBAHI",
      standard: "CBAHI LB.5",
      department: "السلامة الحيوية",
      owner: "Faisal Yahya",
      version: "v3.1",
      reviewDate: "2026-10-01",
      status: "معتمد وساري",
      summary: "تطبيق الاحتياطات القياسية (PPE)، فرز النفايات الطبية، واستخدام حقيبة الانسكابات البيولوجية لحماية العاملين والمرضى.",
      steps: [
        "الالتزام التام بارتداء المعطف المخبري والقفازات وحماية الوجه داخل مناطق الفحص.",
        "منع الأكل والشرب أو حفظ المواد الشخصية في ثلاجات العينات والكواشف.",
        "تفعيل بروتوكول Spill Kit فوراً عند حدوث أي تسرب لعينة حيوية وتوثيقه في سجل الحوادث."
      ],
    },
    {
      id: 7,
      code: "CBAHI-LB.8",
      title: "سياسة جمع العينات، الترميز (Barcode)، وشروط رفض العينات",
      accreditation: "CBAHI",
      standard: "CBAHI LB.8",
      department: "الاستقبال وسحب العينات",
      owner: "Faisal Yahya",
      version: "v2.8",
      reviewDate: "2026-10-10",
      status: "معتمد وساري",
      summary: "ضمان صحة التحقق من هوية المريض بمعرفين (الاسم الرباعي + رقم الملف الطبي) ومعايير قبول ورفض العينات قبل التحليل.",
      steps: [
        "مطابقة معرفي المريض عند السحب وقبل لصق الباركود.",
        "رفض العينات المتجلطة، المتحللة بشدة (Hemolyzed)، غير المرقمة، أو ذات الحجم غير الكافي.",
        "تسجيل جميع حالات الرفض في مؤشر جودة المرحلة قبل التحليلية وإشعار القسم الطالب فوراً."
      ],
    },
    {
      id: 8,
      code: "CBAHI-LB.10",
      title: "سياسة الإبلاغ الفوري عن النتائج الحرجة (Critical Values & Read-Back)",
      accreditation: "CBAHI",
      standard: "CBAHI LB.10",
      department: "جميع الأقسام التحليلية",
      owner: "Jamal Asiri",
      version: "v3.2",
      reviewDate: "2026-11-05",
      status: "معتمد وساري",
      summary: "ضمان إبلاغ الطبيب المعالج أو التمريض المسؤول بالنتائج الحرجة خلال مدة لا تتجاوز 15 دقيقة مع توثيق إعادة القراءة (Read-Back).",
      steps: [
        "التحقق الفني الفوري من النتيجة الحرجة ومطابقتها مع الكونترول والدلتا شيك.",
        "الاتصال بالقسم أو الطبيب خلال <= 15 دقيقة وتدوين الاسم الثلاثي للمستلم.",
        "توثيق تأكيد Read-Back في نافذة النتائج الحرجة وحساب نسبة الامتثال في مؤشرات KPI."
      ],
    },
    {
      id: 9,
      code: "CBAHI-LB.18",
      title: "سياسة مراقبة درجات حرارة الثلاجات والمجمدات والحاضنات",
      accreditation: "CBAHI",
      standard: "CBAHI LB.18",
      department: "ضبط الجودة والمخزن البارد",
      owner: "Jamal Asiri",
      version: "v2.9",
      reviewDate: "2026-10-20",
      status: "معتمد وساري",
      summary: "مراقبة درجات حرارة الثلاجات (2-8°C) والمجمدات (-20°C) والحاضنات (37°C) مرتين يومياً وتفعيل خطة الطوارئ عند الخروج عن المدى.",
      steps: [
        "تسجيل قراءتي الصباح والمساء يومياً في سجل الثلاجات.",
        "في حال خروج الحرارة عن المدى المسموح: نقل المواد فوراً لثلاجة بديلة وفتح نموذج CAPA.",
        "التحقق السنوي من معايرة موازين الحرارة (NIST Traceable)."
      ],
    },
    {
      id: 10,
      code: "CBAHI-LB.20",
      title: "سياسة إشراف المختبر على اختبارات نقطة الرعاية (POCT)",
      accreditation: "CBAHI",
      standard: "CBAHI LB.20",
      department: "POCT والطوارئ",
      owner: "Faisal Yahya",
      version: "v2.2",
      reviewDate: "2026-09-30",
      status: "معتمد وساري",
      summary: "إحكام الرقابة المخبرية على أجهزة قياس السكر والغازات والإنزيمات المحمولة في الأقسام السريرية وتدريب التمريض عليها.",
      steps: [
        "حصر جميع أجهزة POCT وصلاحيات المستخدمين المصرح لهم.",
        "إلزامية تشغيل الكونترول اليومي قبل فحص المرضى.",
        "مقارنة نتائج POCT دورياً مع أجهزة المختبر المركزي."
      ],
    },

    // ================= CAP =================
    {
      id: 11,
      code: "CAP-GEN.20316",
      title: "برنامج إدارة الجودة الشاملة (QMP)، مؤشرات الـ KPI، وسجل OVR/CAPA",
      accreditation: "CAP",
      standard: "CAP GEN.20316",
      department: "الجودة الشاملة",
      owner: "Jamal Asiri",
      version: "v3.6",
      reviewDate: "2026-11-10",
      status: "معتمد وساري",
      summary: "متابعة مؤشرات الأداء لجميع مراحل الفحص (قبل التحليلية، التحليلية، بعد التحليلية) وفتح إجراءات تصحيحية ووقائية عند أي انحراف.",
      steps: [
        "قياس وتحديث مؤشرات KPI الشهرية ومقارنتها بالهدف المعياري.",
        "تحليل الأسباب الجذرية (Root Cause Analysis) لأي حدث OVR أو انخفاض KPI.",
        "اعتماد خطة CAPA ومتابعة فعاليتها خلال 30 يوماً ورفع ملف الاعتماد الشهري."
      ],
    },
    {
      id: 12,
      code: "CAP-COM.30450",
      title: "سياسة التحقق من التشغيلات الجديدة للكواشف (Lot-to-Lot Verification)",
      accreditation: "CAP",
      standard: "CAP COM.30450",
      department: "الكيمياء والدم والهرمونات",
      owner: "Jamal Asiri",
      version: "v3.0",
      reviewDate: "2026-11-01",
      status: "معتمد وساري",
      summary: "اختبار مقارنة كل تشغيلة كاشف جديدة بالتشغيلة الحالية باستخدام عينات مرضى ومواد كونترول والتحقق من بقاء الفروق ضمن حدود TEa المعتمدة.",
      steps: [
        "اختيار التحليل من مرجع CAP TEa لتحميل الحد المسموح به تلقائياً.",
        "تشغيل 3 إلى 5 عينات متوازية بين التشغيلة الحالية والجديدة عبر مستويات التركيز.",
        "توثيق القبول والاعتماد من المشرف ومدير المختبر قبل نقل التشغيلة الجديدة للعمل الروتيني."
      ],
    },
    {
      id: 13,
      code: "CAP-COM.50000",
      title: "سياسة ضبط الجودة الداخلي اليومي (IQC) وقواعد ويستجارد وسلسلة الاعتماد الثلاثي",
      accreditation: "CAP",
      standard: "CAP COM.50000",
      department: "جميع الأقسام التحليلية",
      owner: "Jamal Asiri & Faisal Yahya",
      version: "v3.6",
      reviewDate: "2026-11-12",
      status: "معتمد وساري",
      summary: "تطبيق قواعد Westgard (1_2s, 1_3s, 2_2s, R_4s, 4_1s, 10_x) على القراءات اليومية مع اعتماد ثلاثي متسلسل (فني -> مشرف -> مدير المختبر).",
      steps: [
        "تسجيل نتائج الكونترول اليومية في النظام وحساب Z-Score / SDI.",
        "توقف تشغيل عينات المرضى عند أي خرق لقواعد الرفض وتنفيذ الإجراء التصحيحي.",
        "تمرير الاعتماد من الفني إلى المشرف (فيصل) ثم مدير المختبر (د. عمرو) مع توثيق المتابعة."
      ],
    },
    {
      id: 14,
      code: "CAP-COM.01100",
      title: "سياسة اختبار الكفاءة الخارجي (PT / EQA) ومعالجة النتائج خارج النطاق",
      accreditation: "CAP",
      standard: "CAP COM.01100",
      department: "الجودة الشاملة",
      owner: "Jamal Asiri",
      version: "v2.5",
      reviewDate: "2026-10-05",
      status: "معتمد وساري",
      summary: "تحليل عينات الكفاءة الخارجية (CAP/EQA) بنفس طريقة عينات المرضى الروتينية تماماً والتحقيق الفوري في أي نتيجة أقل من 80% أو خارج ±2 SDI.",
      steps: [
        "حظر مقارنة عينات PT مع مختبرات أخرى قبل إغلاق موعد الإرسال.",
        "مراجعة النتائج فور صدور التقرير وإعداد تقرير تحقيق لأي خلل أو انحراف.",
        "توقيع مدير المختبر وضابط الجودة على جميع تقارير EQA وحفظها لمدة سنتين على الأقل."
      ],
    },
    {
      id: 15,
      code: "CAP-CHM.13000",
      title: "سياسة المعايرة (Calibration)، التحقق من الخطية (AMR)، والنطاقات المرجعية",
      accreditation: "CAP",
      standard: "CAP CHM.13000",
      department: "الكيمياء الحيوية والهرمونات",
      owner: "Jamal Asiri",
      version: "v2.7",
      reviewDate: "2026-10-12",
      status: "معتمد وساري",
      summary: "تنظيم مواعيد المعايرة وإعادة التحقق من مدى القياس التحليلي (AMR) كل 6 أشهر وعند تغيير الكاشف أو الصيانة الرئيسية.",
      steps: [
        "إجراء المعايرة عند تغير رقم التشغيلة، الصيانة الجذرية، أو انحراف الكونترول.",
        "التحقق من الخطية على 3 مستويات على الأقل (Low, Mid, High) كل 6 أشهر.",
        "مراجعة النطاقات المرجعية والحدود الحرجة وتحديثها في النظام الطبي."
      ],
    },
    {
      id: 16,
      code: "CAP-HEM.20100",
      title: "سياسة فحص مسحات الدم المحيطية (Manual Differential) ومعايير المراجعة",
      accreditation: "CAP",
      standard: "CAP HEM.20100",
      department: "أمراض الدم والتخثر",
      owner: "Dr. Amr",
      version: "v2.3",
      reviewDate: "2026-09-18",
      status: "معتمد وساري",
      summary: "تحديد القيم الموجبة لمراجعة مسحة الدم يدوياً بواسطة الأخصائي واستشاري أمراض الدم وضبط صبغات ليشمان/رايت.",
      steps: [
        "فحص المسحة تلقائياً عند ظهور تحذيرات Blast أو انخفاض الصفائح < 100 أو ارتفاع WBC > 30.",
        "مقارنة نتائج المراجعة اليدوية بين الأخصائيين دورياً لتوحيد التقدير المجهري.",
        "التحقق اليومي من صبغة المسحات وأجهزة التخثر (PT/INR/APTT)."
      ],
    },
    {
      id: 17,
      code: "CAP-MIC.11060",
      title: "سياسة ضبط جودة الأوساط الزراعية وصبغة جرام واختبارات الحساسية (CLSI)",
      accreditation: "CAP",
      standard: "CAP MIC.11060",
      department: "الأحياء الدقيقة",
      owner: "Faisal Yahya",
      version: "v2.4",
      reviewDate: "2026-09-25",
      status: "معتمد وساري",
      summary: "اختبار العقامة والنمو لكل تشغيلة أوساط زراعية جديدة وضبط جودة صبغة جرام أسبوعياً وأقراص المضادات الحيوية بسلالات ATCC.",
      steps: [
        "اختبار كل تشغيلة جديدة من الأطباق الزراعية بسلالات مرجعية معروفة قبل الاستخدام.",
        "تسجيل جودة صبغة جرام باستخدام شريحة Positive/Negative Control في كل يوم عمل.",
        "تطبيق معايير CLSI المحدثة لتفسير حساسية المضادات الحيوية والإبلاغ عن البكتيريا المقاومة (MDRO)."
      ],
    },

    // ================= AABB =================
    {
      id: 3,
      code: "AABB-BB.4",
      title: "سياسة حفظ وصرف وحدات الدم ومكوناته ومراقبة سلسلة التبريد",
      accreditation: "AABB",
      standard: "AABB BB.4",
      department: "بنك الدم",
      owner: "Dr. Amr & Jamal Asiri",
      version: "v3.5",
      reviewDate: "2026-11-01",
      status: "معتمد وساري",
      summary: "حفظ كريات الدم الحمراء عند (1-6°C) والبلازما المجمدة عند (<= -18°C) والصفائح عند (20-24°C) مع هز مستمر وضبط إجراءات الصرف الآمن.",
      steps: [
        "مراقبة مستمرة لثلاجات بنك الدم مع إنذار صوتي وضوئي عند تجاوز نطاق 1-6°C.",
        "فحص الوحدة بصرياً قبل الصرف للتأكد من خلوها من التجلطات، تغير اللون، أو التسريب.",
        "عدم إعادة أي وحدة دم خرجت من البنك وتجاوزت 30 دقيقة خارج التبريد المعتمد."
      ],
    },
    {
      id: 18,
      code: "AABB-BB.1",
      title: "سياسة تحديد فصائل الدم (ABO/Rh) وتحري الأجسام المضادة والتوافق (Crossmatch)",
      accreditation: "AABB",
      standard: "AABB BB.1",
      department: "بنك الدم",
      owner: "Dr. Amr",
      version: "v3.1",
      reviewDate: "2026-10-22",
      status: "معتمد وساري",
      summary: "إلزامية الفحص الأمامي والخلفي لفصيلة الدم (Forward & Reverse Grouping) وإجراء التحري والمطابقة قبل صرف أي وحدة للمريض.",
      steps: [
        "التحقق من سحب عينة التوافق قبل <= 72 ساعة من النقل للمرضى المتلقين حديثاً.",
        "مقارنة الفصيلة الحالية مع السجل التاريخي للمريض لمنع أخطاء التطابق (WBIT).",
        "إجراء فحص الكومبس غير المباشر عند وجود أجسام مضادة غير متوقعة."
      ],
    },
    {
      id: 19,
      code: "AABB-BB.6",
      title: "سياسة التحقق المزدوج عند استلام وصرف وحدات الدم ومعرف المريض",
      accreditation: "AABB",
      standard: "AABB BB.6",
      department: "بنك الدم",
      owner: "Faisal Yahya",
      version: "v2.6",
      reviewDate: "2026-10-14",
      status: "معتمد وساري",
      summary: "تطبيق مبدأ التحقق بواسطة شخصين (Two-Person Verification) لرقم الوحدة وفصيلة الدم وهوية المريض قبل خروج الوحدة من بنك الدم.",
      steps: [
        "مطابقة أمر النقل الطبي مع بطاقة الوحدة ورقم الملف الطبي للمريض.",
        "توقيع الموظف الصارف والموظف أو الممرض المستلم في سجل الصرف بالوقت والتاريخ الدقيق.",
        "توثيق بروتوكول الصرف الإسعافي للدم (O Negative Uncrossmatched) بإذن الطبيب المعالج."
      ],
    },
    {
      id: 20,
      code: "AABB-BB.9",
      title: "سياسة التقصي والإبلاغ عن تفاعلات نقل الدم العكسية (Transfusion Reactions)",
      accreditation: "AABB",
      standard: "AABB BB.9",
      department: "بنك الدم والجودة",
      owner: "Dr. Amr & Jamal Asiri",
      version: "v2.8",
      reviewDate: "2026-10-30",
      status: "معتمد وساري",
      summary: "الإجراء الطارئ والفحص المخبري الفوري عند الاشتباه بحدوث تفاعل نقل دم أثناء أو بعد النقل وإبلاغ لجنة نقل الدم.",
      steps: [
        "إيقاف النقل فوراً واستعادة كيس الدم والأنبوب مع عينة دم وبول حديثة من المريض.",
        "إجراء الفحص الكتابي (Clerical Check)، الفحص البصري للتحلل، وفحص DAT.",
        "توثيق التقرير النهائي من مدير المختبر في ملف المريض وسجل اليقظة الدموية."
      ],
    },

    // ================= SFDA =================
    {
      id: 21,
      code: "SFDA-MD.1",
      title: "سياسة التحقق من ترخيص وتوريد الأجهزة الطبية والكواشف (MDMA)",
      accreditation: "SFDA",
      standard: "SFDA MDMA",
      department: "المشتريات والموردين",
      owner: "Jamal Asiri",
      version: "v2.5",
      reviewDate: "2026-10-08",
      status: "معتمد وساري",
      summary: "اشتراط توفر شهادة الإذن بالتسويق (MDMA) الصادرة من الهيئة العامة للغذاء والدواء لجميع أجهزة المختبر والكواشف قبل التعاقد أو الاستلام.",
      steps: [
        "تحديث قائمة الشركات الموردة وتوثيق أرقام التواصل ومندوبي الصيانة المعتمدين.",
        "التحقق من رقم ترخيص MDMA وشروط التخزين والنقل المبرد عند استلام الكواشف.",
        "تقييم أداء الموردين سنوياً من حيث سرعة الاستجابة وجودة الدعم الفني."
      ],
    },
    {
      id: 22,
      code: "SFDA-MD.4",
      title: "سياسة الاستجابة لاستدعاءات التشغيلات (Recalls) والإبلاغ عن الحوادث (NCMDR)",
      accreditation: "SFDA",
      standard: "SFDA NCMDR",
      department: "الأجهزة والجودة",
      owner: "Jamal Asiri",
      version: "v2.3",
      reviewDate: "2026-10-18",
      status: "معتمد وساري",
      summary: "آلية حصر وعزل أي تشغيلة كاشف أو جهاز شمله إنذار أو سحب (Field Safety Notice / Recall) والإبلاغ عبر المركز الوطني لبلاغات الأجهزة.",
      steps: [
        "البحث الفوري في المخزون وسجل التحقق عن رقم التشغيلة المشمولة بالاستدعاء وعزلها.",
        "تقييم الأثر السريري على نتائج المرضى الصادرة خلال فترة استخدام التشغيلة.",
        "رفع البلاغ للهيئة العامة للغذاء والدواء خلال 48 ساعة عند وقوع خلل جسيم بالجهاز."
      ],
    },
    {
      id: 23,
      code: "SFDA-BB.2",
      title: "سياسة فحص الأمراض المعدية ومتطلبات مأمونية الدم (SFDA Blood Safety)",
      accreditation: "SFDA",
      standard: "SFDA BB.2",
      department: "بنك الدم والسيرولوجي",
      owner: "Dr. Amr",
      version: "v2.9",
      reviewDate: "2026-10-25",
      status: "معتمد وساري",
      summary: "التحقق من خلو كافة وحدات الدم المستلمة أو المنقولة من الفيروسات المعدية (HIV, HBV, HCV, Syphilis, Malaria) وفق اشتراطات SFDA.",
      steps: [
        "عدم الإفراج عن أي وحدة دم من الحجر (Quarantine) إلا بعد سلبية جميع فحوصات الأمراض المعدية.",
        "مراجعة نتائج فحوصات الحمض النووي (NAT) والسيرولوجي وتوثيق الملصق المعتمد.",
        "إتلاف الوحدات الإيجابية أو المشتبه بها وفق مسار العزل الآمن المعتمد."
      ],
    },

    // ================= ISO 15189 =================
    {
      id: 24,
      code: "ISO-15189-4.1",
      title: "سياسة الحياد والسرية الطبية وحماية خصوصية بيانات المرضى",
      accreditation: "ISO 15189",
      standard: "ISO 15189:2022 §4.1-4.2",
      department: "الإدارة وأمن المعلومات",
      owner: "Jamal Asiri",
      version: "v2.1",
      reviewDate: "2026-11-02",
      status: "معتمد وساري",
      summary: "التزام جميع منسوبي المختبر بالسرية المهنية، عدم الإفصاح عن نتائج المرضى لغير المخولين، وحماية الوصول إلى الحسابات بكلمات مرور شخصية.",
      steps: [
        "تسجيل دخول كل موظف برقم وظيفي وكلمة مرور خاصة قابلة للتعديل والتشفير.",
        "حظر تداول بيانات المرضى عبر قنوات غير رسمية أو ترك الشاشات مفتوحة دون مراقبة.",
        "توقيع تعهد السرية والحياد السنوي ضمن ملف الموظف."
      ],
    },
    {
      id: 25,
      code: "ISO-15189-5.5",
      title: "سياسة التحقق والاعتماد للطرق التحليلية (Method Verification) وحساب الارتياب",
      accreditation: "ISO 15189",
      standard: "ISO 15189:2022 §7.3",
      department: "الجودة والبحث العلمي",
      owner: "Jamal Asiri & Dr. Amr",
      version: "v2.2",
      reviewDate: "2026-10-11",
      status: "معتمد وساري",
      summary: "إجراء دراسات الدقة (Precision)، التحيز (Bias)، الخطية، وتقدير الارتياب في القياس (Measurement Uncertainty) قبل تدشين أي جهاز أو فحص جديد.",
      steps: [
        "تنفيذ بروتوكول التحقق من الدقة (Within-run & Between-run CV%) ومقارنتها بادعاء المصنع.",
        "توثيق عدم تأثر الطريقة بالتداخلات الشائعة وحساب ارتياب القياس للفحوصات الكمية.",
        "اعتماد ملف التحقق من مدير المختبر قبل إتاحة الفحص للطلب السريري."
      ],
    },
    {
      id: 26,
      code: "ISO-15189-7.3",
      title: "سياسة التحكم بالوثائق والسجلات المخبرية والأرشفة واسترجاع المحذوفات",
      accreditation: "ISO 15189",
      standard: "ISO 15189:2022 §8.3-8.4",
      department: "ضبط الوثائق والجودة",
      owner: "Jamal Asiri",
      version: "v3.0",
      reviewDate: "2026-11-08",
      status: "معتمد وساري",
      summary: "ضمان اعتماد ومراجعة جميع السياسات والأدلة القياسية دورياً، مع منع الفقدان من خلال سجل التدقيق الشامل وأرشيف المحذوفات الحصري.",
      steps: [
        "ترقيم وإصدار كل سياسة برمز فريد، رقم نسخة، وتاريخ مراجعة محدد.",
        "تسجيل كافة عمليات التعديل والحذف في سجل التدقيق الآلي (Audit Trail).",
        "حفظ السجلات المحذوفة في أرشيف الحوكمة لدى مدير النظام مع إمكانية الاسترجاع."
      ],
    },

    // ================= CLIA / OSHA =================
    {
      id: 27,
      code: "CLIA-TEA.88",
      title: "سياسة الحدود المرجعية للخطأ الكلي المسموح به (CLIA / CAP TEa Master)",
      accreditation: "CLIA / OSHA",
      standard: "CLIA'88 / 2024 TEa",
      department: "المرجع التحليلي الموحد",
      owner: "Jamal Asiri",
      version: "v3.5",
      reviewDate: "2026-11-01",
      status: "معتمد وساري",
      summary: "اعتماد جدول معايير الخطأ الكلي المسموح به (TEa) المحدث لـ 111 تحليلاً مخبرياً كمرجع إلزامي لتقييم Lot-to-Lot واختبارات الكفاءة ومعايرة الأجهزة.",
      steps: [
        "الرجوع إلى تبويب سياسة ومرجع CAP TEa المدمج داخل نافذة السياسات.",
        "تطبيق حد نصف الـ TEa كحد إنذار مبكر (50% TEa) في مقارنات التشغيلات.",
        "تحديث المعايير فور صدور تعديلات CLIA / CAP السنوية."
      ],
    },
    {
      id: 28,
      code: "OSHA-LAB.2",
      title: "سياسة السلامة الكيميائية (SDS/MSDS) وإصابات الوخز بالإبر (Needlestick)",
      accreditation: "CLIA / OSHA",
      standard: "OSHA 29 CFR 1910.1030",
      department: "السلامة المهنية",
      owner: "Faisal Yahya",
      version: "v2.4",
      reviewDate: "2026-09-15",
      status: "معتمد وساري",
      summary: "توفير صحائف بيانات السلامة الكيميائية (SDS)، اختبار محطات غسل العين والدش الطارئ أسبوعياً، وبروتوكول التعامل الفوري مع إصابات الوخز.",
      steps: [
        "اختبار تدفق محطة غسيل العين أسبوعياً وتوثيقه في سجل السلامة.",
        "تخزين الأحماض والقلويات والمواد القابلة للاشتعال في خزائن مقاومة ومفصولة.",
        "عند الوخز: الغسل الفوري بالماء والصابون، التبليغ خلال ساعة لعيادة الموظفين، وفتح نموذج OVR."
      ],
    },
  ];

  const ACCREDITATION_SET = new Set(ACCREDITATION_CATALOG.map((a) => a.key));

  function normalizePolicyAccreditation(policy) {
    const p = policy || {};
    const explicit = String(p.accreditation || "").trim();
    if (ACCREDITATION_SET.has(explicit)) return explicit;
    const source = `${explicit} ${p.code || ""} ${p.standard || ""}`.toUpperCase();
    if (source.includes("AABB")) return "AABB";
    if (source.includes("SFDA")) return "SFDA";
    if (source.includes("ISO")) return "ISO 15189";
    if (source.includes("CLIA") || source.includes("OSHA")) return "CLIA / OSHA";
    if (source.startsWith("CAP-") || (source.includes("CAP") && !source.includes("CBAHI"))) return "CAP";
    if (source.includes("CBAHI")) return "CBAHI";
    if (source.includes("CAP")) return "CAP";
    return "CBAHI";
  }

  function normalizePolicyRecord(policy) {
    const p = policy || {};
    const accreditation = normalizePolicyAccreditation(p);
    return {
      id: p.id != null ? p.id : Date.now(),
      code: String(p.code || "SOP-LAB"),
      title: String(p.title || "سياسة مختبرية"),
      accreditation,
      standard: String(p.standard || accreditation),
      department: String(p.department || "جميع الأقسام"),
      owner: String(p.owner || "إدارة الجودة"),
      version: String(p.version || "v1.0"),
      reviewDate: String(p.reviewDate || "2026-11-01"),
      status: String(p.status || "معتمد وساري"),
      summary: String(p.summary || ""),
      steps: Array.isArray(p.steps) ? p.steps.map(String) : [],
    };
  }

  function mergeComprehensivePolicies(existingPolicies, archivedCodesOrIds) {
    const archivedSet = new Set(
      (Array.isArray(archivedCodesOrIds) ? archivedCodesOrIds : []).map((x) =>
        String(x).trim().toUpperCase()
      )
    );
    const existingList = Array.isArray(existingPolicies) ? existingPolicies : [];
    const canonicalByCode = new Map();
    for (const p of COMPREHENSIVE_LAB_POLICIES) {
      canonicalByCode.set(p.code.toUpperCase(), p);
    }

    const seenCodes = new Set();
    const result = [];

    for (const raw of existingList) {
      const codeKey = String(raw.code || "").trim().toUpperCase();
      const canonical = canonicalByCode.get(codeKey);
      const merged = canonical
        ? {
            ...canonical,
            ...raw,
            accreditation: raw.accreditation || canonical.accreditation,
            department: raw.department || canonical.department,
            version: raw.version || canonical.version,
            reviewDate: raw.reviewDate || canonical.reviewDate,
            status: raw.status || canonical.status,
            summary: raw.summary || canonical.summary,
            steps: Array.isArray(raw.steps) && raw.steps.length > 0 ? raw.steps : canonical.steps,
          }
        : raw;
      const normalized = normalizePolicyRecord(merged);
      if (codeKey) seenCodes.add(codeKey);
      result.push(normalized);
    }

    for (const canonical of COMPREHENSIVE_LAB_POLICIES) {
      const codeKey = canonical.code.toUpperCase();
      if (seenCodes.has(codeKey)) continue;
      if (archivedSet.has(codeKey) || archivedSet.has(String(canonical.id).toUpperCase())) continue;
      result.push(canonical);
      seenCodes.add(codeKey);
    }

    return result;
  }

  function filterAndSortPolicies(policies, options) {
    const opts = options || {};
    const accFilter = String(opts.accreditation || "ALL").trim();
    const query = String(opts.search || "").trim().toLowerCase();
    const sortBy = opts.sortBy || "accreditation";

    const normalized = (Array.isArray(policies) ? policies : []).map(normalizePolicyRecord);
    const filtered = normalized.filter((p) => {
      if (accFilter !== "ALL" && p.accreditation !== accFilter) return false;
      if (query) {
        const hay = `${p.code} ${p.title} ${p.accreditation} ${p.standard} ${p.department} ${p.owner} ${p.summary}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const accOrder = new Map(ACCREDITATION_CATALOG.map((meta, idx) => [meta.key, idx]));
    return filtered.sort((a, b) => {
      if (sortBy === "code") return a.code.localeCompare(b.code, "en");
      if (sortBy === "newest") return Number(b.id) - Number(a.id);
      const oa = accOrder.has(a.accreditation) ? accOrder.get(a.accreditation) : 99;
      const ob = accOrder.has(b.accreditation) ? accOrder.get(b.accreditation) : 99;
      if (oa !== ob) return oa - ob;
      return a.code.localeCompare(b.code, "en");
    });
  }

  function groupPoliciesByAccreditation(policies) {
    const normalized = (Array.isArray(policies) ? policies : []).map(normalizePolicyRecord);
    const buckets = new Map();
    for (const meta of ACCREDITATION_CATALOG) buckets.set(meta.key, []);
    for (const p of normalized) {
      const list = buckets.get(p.accreditation) || [];
      list.push(p);
      buckets.set(p.accreditation, list);
    }
    return ACCREDITATION_CATALOG.map((meta) => ({
      meta,
      items: (buckets.get(meta.key) || []).sort((a, b) => a.code.localeCompare(b.code, "en")),
    })).filter((g) => g.items.length > 0);
  }

  function countPoliciesByAccreditation(policies) {
    const counts = { ALL: 0 };
    for (const meta of ACCREDITATION_CATALOG) counts[meta.key] = 0;
    for (const raw of Array.isArray(policies) ? policies : []) {
      const acc = normalizePolicyAccreditation(raw);
      counts.ALL += 1;
      counts[acc] = (counts[acc] || 0) + 1;
    }
    return counts;
  }

  function getAccreditationMeta(key) {
    return ACCREDITATION_CATALOG.find((a) => a.key === key) || ACCREDITATION_CATALOG[0];
  }

  root.TechnoLabPolicies = {
    ACCREDITATION_CATALOG,
    COMPREHENSIVE_LAB_POLICIES,
    normalizePolicyAccreditation,
    normalizePolicyRecord,
    mergeComprehensivePolicies,
    filterAndSortPolicies,
    groupPoliciesByAccreditation,
    countPoliciesByAccreditation,
    getAccreditationMeta,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
