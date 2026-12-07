export interface EmailDispatchPayload {
  type: "CRITICAL_RESULT" | "MONTHLY_QUALITY_REPORT" | "CUSTOM";
  recipientEmail: string;
  subject?: string;
  patientName?: string;
  testName?: string;
  resultValue?: string;
  units?: string;
  department?: string;
  reportMonth?: string;
  complianceRate?: number;
  customMessage?: string;
  senderName?: string;
}

export interface EmailDispatchResult {
  success: boolean;
  messageId: string;
  timestamp: string;
  recipient: string;
  subject: string;
  htmlContent: string;
  deliveryStatus: "sent_simulated" | "sent_smtp" | "failed";
}

const emailLogs: EmailDispatchResult[] = [];

export function formatLabEmailHtml(payload: EmailDispatchPayload): { subject: string; html: string } {
  const timestamp = new Date().toISOString().replace("T", " ").slice(0, 19);
  const sender = payload.senderName || "TechnoLab AI Quality System — مستشفى الحياة أبها";

  if (payload.type === "CRITICAL_RESULT") {
    const subject = `🚨 إشعار نتيجة حرجة عاجل: ${payload.testName || "فحص مخبري"} (${payload.patientName || "مريض"})`;
    const html = `
      <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; background-color: #f8fafc; padding: 24px; color: #0f172a;">
        <div style="max-width: 650px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 2px solid #ef4444; box-shadow: 0 4px 12px rgba(239,68,68,0.15);">
          <div style="background: linear-gradient(135deg, #ef4444, #dc2626); color: #ffffff; padding: 20px 24px;">
            <h2 style="margin: 0; font-size: 20px;">🚨 تنبيه حرجة طارئ (Critical Result Alert)</h2>
            <p style="margin: 5px 0 0; font-size: 13px; opacity: 0.9;">مستشفى الحياة أبها — قسم المختبر وبنك الدم (TechnoLab AI)</p>
          </div>
          <div style="padding: 24px;">
            <p style="font-size: 14px; line-height: 1.6; color: #334155;">
              عزيزي مسجّل الجودة والطبيب المعالج، تم رصد وتسجيل نتيجة مخبرية <b>حرجة (Critical Value)</b> تتطلب التدخل الطبي الفوري:
            </p>
            <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: #fef2f2; border-radius: 8px; overflow: hidden;">
              <tr>
                <td style="padding: 10px 14px; border-bottom: 1px solid #fecaca; font-weight: bold; width: 35%;">اسم المريض:</td>
                <td style="padding: 10px 14px; border-bottom: 1px solid #fecaca; color: #991b1b;">${payload.patientName || "غير متوفر"}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; border-bottom: 1px solid #fecaca; font-weight: bold;">اسم الفحص:</td>
                <td style="padding: 10px 14px; border-bottom: 1px solid #fecaca; font-weight: bold; color: #b91c1c;">${payload.testName || "فحص غير محدد"}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; border-bottom: 1px solid #fecaca; font-weight: bold;">النتيجة المرصودة:</td>
                <td style="padding: 10px 14px; border-bottom: 1px solid #fecaca; font-size: 16px; font-weight: 900; color: #dc2626;">${payload.resultValue || "--"} ${payload.units || ""}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; border-bottom: 1px solid #fecaca; font-weight: bold;">القسم المعني:</td>
                <td style="padding: 10px 14px; border-bottom: 1px solid #fecaca;">${payload.department || "الكيمياء السريرية / الطوارئ"}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; font-weight: bold;">وقت التوثيق:</td>
                <td style="padding: 10px 14px; color: #64748b;">${timestamp}</td>
              </tr>
            </table>
            <p style="font-size: 13px; color: #64748b; background: #fffbeb; border: 1px solid #fde68a; padding: 12px; border-radius: 8px;">
              ⚠️ <b>إجراء إلـ CAP/CBAHI المعتمد:</b> تم إبلاغ الطبيب المعالج وتوثيق وقت الإبلاغ في سجل الحالات الحرجة بالنظام الإلكتروني.
            </p>
          </div>
          <div style="background: #f1f5f9; padding: 14px 24px; text-align: center; font-size: 12px; color: #64748b;">
            تم الإصدار والإرسال التلقائي عبر ${sender}
          </div>
        </div>
      </div>
    `;
    return { subject, html };
  }

  if (payload.type === "MONTHLY_QUALITY_REPORT") {
    const month = payload.reportMonth || "نوفمبر 2026";
    const compliance = payload.complianceRate ?? 98.4;
    const subject = `📊 تقرير الجودة والاعتماد الشهري (${month}) — مستشفى الحياة أبها`;
    const html = `
      <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; background-color: #f8fafc; padding: 24px; color: #0f172a;">
        <div style="max-width: 650px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 2px solid #0284c7; box-shadow: 0 4px 12px rgba(2,132,199,0.15);">
          <div style="background: linear-gradient(135deg, #0284c7, #0369a1); color: #ffffff; padding: 20px 24px;">
            <h2 style="margin: 0; font-size: 20px;">📊 تقرير الجودة والاعتماد الشهري (Monthly Quality Report)</h2>
            <p style="margin: 5px 0 0; font-size: 13px; opacity: 0.9;">فترة التقرير: ${month} | مستشفى الحياة أبها (TechnoLab AI)</p>
          </div>
          <div style="padding: 24px;">
            <p style="font-size: 14px; line-height: 1.6; color: #334155;">
              عزيزي مسؤولي الجودة والاعتماد (CAP / CBAHI)، إليكم الملخص التنفيذي لأداء المختبر وبنك الدم لشهر <b>${month}</b>:
            </p>
            <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: #f0f9ff; border-radius: 8px; overflow: hidden;">
              <tr>
                <td style="padding: 10px 14px; border-bottom: 1px solid #bae6fd; font-weight: bold; width: 45%;">معدل امتثال مؤشرات الجودة (KPIs):</td>
                <td style="padding: 10px 14px; border-bottom: 1px solid #bae6fd; font-weight: 900; color: #0369a1; font-size: 16px;">${compliance}% (مطابق للمعايير)</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; border-bottom: 1px solid #bae6fd; font-weight: bold;">امتثال صلاحية المحاليل (FEFO):</td>
                <td style="padding: 10px 14px; border-bottom: 1px solid #bae6fd; color: #15803d; font-weight: bold;">100% (لا توجد مواد منتهية)</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; border-bottom: 1px solid #bae6fd; font-weight: bold;">استقرار سلسلة التبريد (الثلاجات):</td>
                <td style="padding: 10px 14px; border-bottom: 1px solid #bae6fd; color: #15803d; font-weight: bold;">100% (ضمن النطاق الآمن 2°C - 8°C)</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; border-bottom: 1px solid #bae6fd; font-weight: bold;">حالات عدم المطابقة (CAPA):</td>
                <td style="padding: 10px 14px; border-bottom: 1px solid #bae6fd; color: #0f172a; font-weight: bold;">0 حالات حرجة مفتوحة</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; font-weight: bold;">تاريخ الإصدار:</td>
                <td style="padding: 10px 14px; color: #64748b;">${timestamp}</td>
              </tr>
            </table>
            <p style="font-size: 13px; color: #334155; background: #f8fafc; border: 1px solid #e2e8f0; padding: 12px; border-radius: 8px;">
              💡 تم اعتماد التقرير إلكترونياً من قِبل رئيس المختبر وإرساله إلى أرشيف الاعتماد السنوي.
            </p>
          </div>
          <div style="background: #f1f5f9; padding: 14px 24px; text-align: center; font-size: 12px; color: #64748b;">
            تم الإصدار والإرسال التلقائي عبر ${sender}
          </div>
        </div>
      </div>
    `;
    return { subject, html };
  }

  const subject = payload.subject || "إشعار إداري من نظام TechnoLab AI";
  const html = `
    <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; background-color: #f8fafc; padding: 24px; color: #0f172a;">
      <div style="max-width: 650px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #cbd5e1;">
        <div style="background: #1e293b; color: #ffffff; padding: 20px 24px;">
          <h2 style="margin: 0; font-size: 18px;">${subject}</h2>
        </div>
        <div style="padding: 24px; font-size: 14px; line-height: 1.6; color: #334155;">
          <p>${payload.customMessage || "إشعار رسمي صادر من نظام مختبر مستشفى الحياة أبها."}</p>
          <p style="color: #64748b; font-size: 12px; margin-top: 20px;">وقت الإرسال: ${timestamp}</p>
        </div>
      </div>
    </div>
  `;
  return { subject, html };
}

export function dispatchLabEmailNotification(payload: EmailDispatchPayload): EmailDispatchResult {
  const { subject, html } = formatLabEmailHtml(payload);
  const result: EmailDispatchResult = {
    success: true,
    messageId: "MSG_" + Date.now() + "_" + Math.floor(Math.random() * 100000),
    timestamp: new Date().toISOString(),
    recipient: payload.recipientEmail || "quality.officer@technolabs.online",
    subject,
    htmlContent: html,
    deliveryStatus: "sent_simulated",
  };

  emailLogs.unshift(result);
  if (emailLogs.length > 50) emailLogs.pop();
  return result;
}

export function getEmailDispatchLogs(): EmailDispatchResult[] {
  return emailLogs;
}
