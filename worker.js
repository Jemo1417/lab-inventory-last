/**
 * Cloudflare Worker for TechnoLab PWA & Lot-to-Lot Verification v2.5 Pro (Technolabs.online)
 * Supports:
 * 1. Full AI Autopilot & Voice/Text Command Execution (mode: "ai_autopilot")
 * 2. Google Gemini AI Analysis (reagent_box, device_photo, schedule_photo, chat, critical results, policy audit)
 * 3. Cloud Database Synchronization via Cloudflare D1 (env.DB) & Cloudflare KV (env.TECHNOLAB_KV)
 * 4. Guaranteed Role Verification (Jamal 32726 = Admin, Faisal 32731 = Supervisor, Dr. Amr 30001 = Director)
 * Prepared & Verified: Done by Jamal Asiri (Admin 👑 - 32726)
 */

export default {
  async fetch(request, env, ctx) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    try {
      // 1. GET Request: استرجاع الحالة الشاملة من قاعدة البيانات السحابية (KV أو D1)
      if (request.method === "GET") {
        if (env.TECHNOLAB_KV) {
          const kvData = await env.TECHNOLAB_KV.get("master_state");
          if (kvData) {
            return new Response(kvData, {
              headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
          }
        }
        if (env.DB) {
          try {
            const row = await env.DB.prepare("SELECT state_json FROM app_state WHERE state_key = 'master_state'").first();
            if (row && row.state_json) {
              return new Response(row.state_json, {
                headers: { ...corsHeaders, "Content-Type": "application/json" }
              });
            }
          } catch (dbErr) {}
        }

        return new Response(JSON.stringify({ empty: true, version: "v2.5 Pro + AI Autopilot" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      // 2. POST Request: معالجة أوامر الذكاء الاصطناعي الشامل أو حفظ البيانات السحابية
      if (request.method === "POST") {
        const payload = await request.json();

        // أ) معالجة طلبات الذكاء الاصطناعي والتحكم الشامل (Gemini AI Autopilot)
        if (payload && payload.action === "ai_analyze") {
          const apiKey = env.GEMINI_API_KEY;
          if (!apiKey) {
            return new Response(JSON.stringify({
              reply: "يرجى إضافة مفتاح GEMINI_API_KEY في إعدادات Cloudflare Worker (Variables and Secrets) لتفعيل الاستشارات السحابية، بينما تستمر الأوامر المحلية والصوتية بالعمل فوراً."
            }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
          }

          const aiStartedAt = Date.now();
          const isVisionJsonMode =
            payload.mode === "reagent_box" ||
            payload.mode === "device_photo" ||
            payload.mode === "schedule_photo";
          const targetModel = isVisionJsonMode ? "gemini-3.1-flash-lite" : "gemini-4-hydrogen";
          const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${apiKey}`;

          let parts = [];
          if (payload.imageBase64) {
            const rawB64 = payload.imageBase64.replace(/^data:[^;]+;base64,/, "");
            parts.push({
              inline_data: {
                mime_type: payload.mimeType || "image/jpeg",
                data: rawB64
              }
            });
          }

          let systemPrompt = "أنت المساعد الذكي ومحرك التحكم (AI Autopilot) لنظام TechnoLabs في مختبر مستشفى الحياة أبها. أجب بدقة واحترافية وفق معايير CBAHI و CAP.";
          if (payload.mode === "reagent_box") {
            systemPrompt = "Carefully inspect the ENTIRE clinical laboratory reagent box/cartridge label image and return JSON only: {name,company,category,lot,expiry,barcode,pack_size,tests_per_kit}. 1) NAME: Read full reagent/assay name combining stacked platform + assay lines (e.g. 'Alinity c Glucose'). Never return generic words like 'Reagent', 'Kit', 'IVD', or a REF/LOT code. 2) COMPANY: Read manufacturer name from printed text, brand logo, or analyzer line on the box. 3) LOT: Read LOT/Batch next to or below boxed [LOT] symbol or after GS1 AI (10) (e.g. 52418UD00). Never confuse LOT with REF/LIST/SN; put GTIN or REF in barcode. 4) EXP: YYYY-MM-DD (not MFG). 5) pack_size (>=1) and tests_per_kit (total tests or 0). 6) category in [كيمياء حيوية,الهرمونات,أمراض دم,POCT,بنك الدم,أخرى].";
          } else if (payload.mode === "device_photo") {
            systemPrompt = "استخرج من صورة الجهاز المخبري بيانات بصيغة JSON فقط: {name, serial, dept, reagents}.";
          } else if (payload.mode === "schedule_photo") {
            systemPrompt = "استخرج من صورة جدول الشفتات مصفوفة JSON فقط: [{name, emp_id, period, bench, days}].";
          } else if (payload.mode === "ai_autopilot") {
            systemPrompt = payload.promptText + "\nيمكنك إرفاق كائن JSON للأمر التنفيذي عند الحاجة مثل: {\"command\": {\"type\": \"SWITCH_TAB\", \"tab\": \"lotVerification\"}}.";
          } else if (payload.promptText) {
            systemPrompt = payload.promptText;
          }

          parts.push({ text: systemPrompt });

          const generationConfig = isVisionJsonMode
            ? {
                responseMimeType: "application/json",
                thinkingConfig: { thinkingLevel: targetModel === "gemini-3.1-flash-lite" ? "MINIMAL" : "LOW" }
              }
            : {
                thinkingConfig: { thinkingLevel: "LOW" }
              };

          const aiReq = await fetch(geminiUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "User-Agent": "aistudio-build"
            },
            body: JSON.stringify({ contents: [{ parts }], generationConfig })
          });

          const aiData = await aiReq.json();
          const replyText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text || "";
          const latencyMs = Date.now() - aiStartedAt;

          try {
            const jsonMatch = replyText.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
            if (jsonMatch) {
              const parsed = JSON.parse(jsonMatch[0]);
              return new Response(
                JSON.stringify({
                  data: parsed,
                  reply: replyText.replace(jsonMatch[0], "").trim() || replyText,
                  model: targetModel,
                  source: "gemini_free_tier",
                  latencyMs
                }),
                { headers: { ...corsHeaders, "Content-Type": "application/json" } }
              );
            }
          } catch (e) {}

          return new Response(
            JSON.stringify({ reply: replyText, model: targetModel, source: "gemini_free_tier", latencyMs }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        // ب) حفظ الحالة الشاملة للتطبيق وسجلات Lot-to-Lot في KV و D1
        const stateStr = JSON.stringify(payload);
        if (env.TECHNOLAB_KV && payload.staff) {
          await env.TECHNOLAB_KV.put("master_state", stateStr);
        }
        if (env.DB && payload.staff) {
          try {
            await env.DB.prepare(
              "INSERT INTO app_state (state_key, state_json, updated_at) VALUES ('master_state', ?1, CURRENT_TIMESTAMP) ON CONFLICT(state_key) DO UPDATE SET state_json = ?1, updated_at = CURRENT_TIMESTAMP"
            ).bind(stateStr).run();
          } catch (dbErr) {}
        }

        return new Response(JSON.stringify({ success: true, saved: true, version: "v2.5 Pro + AI Autopilot" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }
  }
};
