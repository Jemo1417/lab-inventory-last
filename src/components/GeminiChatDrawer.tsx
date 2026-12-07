import React, { useEffect, useRef, useState } from "react";
import { MessageSquare, Send, Trash2, X } from "lucide-react";

export type ChatRole = "quality" | "inventory" | "devops";
export type ChatModelPreference = "gemini-4-hydrogen" | "gemini-3.1-flash-lite";

interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  model?: string;
  source?: string;
  timestamp: string;
}

interface GeminiChatDrawerProps {
  open: boolean;
  onClose: () => void;
  activeRole: ChatRole;
  onRoleChange: (role: ChatRole) => void;
  allowDevOps?: boolean;
}

const ROLE_OPTIONS: Array<{ id: ChatRole; label: string; quickPrompts: string[] }> = [
  {
    id: "quality",
    label: "الجودة و CLIA",
    quickPrompts: [
      "اشرح قواعد CLIA 2024 TEa لتحليل الكرياتينين والجلوكوز",
      "صغ خطة CAPA لتأخر زمن إنجاز عينات الطوارئ (TAT)",
    ],
  },
  {
    id: "inventory",
    label: "المخزون ≤ 1",
    quickPrompts: [
      "كيف أتعامل مع تنبيه <= 1 كارتردج عند وجود تشغيلة جديدة؟",
      "رتب أولويات الفحص قبل انتهاء صلاحية الكواشف بـ 30 يوماً",
    ],
  },
  {
    id: "devops",
    label: "نشر Cloudflare",
    quickPrompts: [
      "ما سبب بقاء الدومين pending وكيف أنقل خوادم الأسماء بأمان؟",
      "كيف أتحقق أن سجلات البريد iCloud و Resend لم تتأثر بالتعديل؟",
    ],
  },
];

const MODEL_OPTIONS: Array<{ id: ChatModelPreference; label: string }> = [
  { id: "gemini-4-hydrogen", label: "قياسي · hydrogen" },
  { id: "gemini-3.1-flash-lite", label: "سريع · flash-lite" },
];

function formatSourceLabel(source?: string, model?: string): string {
  if (source === "local_rule_engine") return "محرك محلي مجاني";
  if (source === "local_fallback") return "احتياطي محلي مجاني";
  return model || "gemini-4-hydrogen";
}

export const GeminiChatDrawer: React.FC<GeminiChatDrawerProps> = ({
  open,
  onClose,
  activeRole,
  onRoleChange,
  allowDevOps = false,
}) => {
  const [modelPreference, setModelPreference] = useState<ChatModelPreference>("gemini-4-hydrogen");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open]);

  if (!open) return null;

  const visibleRoles = allowDevOps
    ? ROLE_OPTIONS
    : ROLE_OPTIONS.filter((r) => r.id !== "devops");
  const currentRoleConfig =
    visibleRoles.find((r) => r.id === activeRole) || visibleRoles[0];

  const sendMessage = async (textOverride?: string) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || sending) return;

    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    const nextHistory = messages.map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          history: nextHistory,
          chatRole: activeRole,
          modelPreference,
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        model?: string;
        source?: string;
        error?: string;
      };

      if (!res.ok && !data.reply) {
        throw new Error(data.error || "تعذر إتمام الطلب");
      }

      if (data.error) {
        setErrorMsg(data.error);
      }

      const modelMsg: ChatMessage = {
        id: `m_${Date.now()}`,
        role: "model",
        text: data.reply || "لم يتم استلام رد من المساعد.",
        model: data.model,
        source: data.source,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => [...prev, modelMsg]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "حدث خطأ غير متوقع أثناء المحادثة.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-stretch justify-end bg-slate-950/50 dark:bg-slate-950/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="مساعد TechnoLabs الذكي"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        dir="rtl"
        className="mobile-sheet-enter w-full md:max-w-md bg-white dark:bg-slate-900 h-[92dvh] md:h-full rounded-t-3xl md:rounded-none border-t md:border-t-0 md:border-r border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl transition-colors pb-safe"
      >
        <div className="md:hidden flex justify-center pt-2.5 pb-0.5">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
        </div>
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">مساعد TechnoLabs الذكي</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                محادثة متعددة الأدوار · قواعد محلية + Gemini مجاني
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setErrorMsg(null);
                }}
                aria-label="مسح سجل المحادثة"
                className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق المحادثة"
              className="w-10 h-10 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-100/80 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Role & Speed Selectors */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
            {visibleRoles.map((opt) => {
              const active = activeRole === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onRoleChange(opt.id)}
                  className={`flex-1 px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-600 dark:text-slate-300 font-medium whitespace-nowrap">وضع الاستجابة:</span>
            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
              {MODEL_OPTIONS.map((m) => {
                const active = modelPreference === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setModelPreference(m.id)}
                    className={`px-2.5 py-1 rounded-md font-mono text-[11px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm font-semibold"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Scrollable Thread */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-4 py-2">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                أنت تتحدث الآن مع <strong>{currentRoleConfig.label}</strong>. يتم فحص الأوامر السريرية محلياً أولاً بدون تكلفة، مع حفظ سياق الجولات التالية عبر Gemini المجاني.
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">اقتراحات سريعة للبدء:</div>
                {currentRoleConfig.quickPrompts.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendMessage(q)}
                    className="w-full text-right p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col space-y-1 ${
                  msg.role === "user" ? "items-start" : "items-end"
                }`}
              >
                <div
                  className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === "user"
                      ? "bg-sky-600 dark:bg-sky-500 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700"
                  }`}
                >
                  {msg.text}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 px-1">
                  <span>{msg.role === "user" ? "أنت" : "المساعد"}</span>
                  <span aria-hidden="true">·</span>
                  {msg.role === "model" && (
                    <>
                      <span className="font-mono">{formatSourceLabel(msg.source, msg.model)}</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span className="font-mono tabular-nums">{msg.timestamp}</span>
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="flex items-end flex-col space-y-1">
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                جاري إعداد الرد...
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200">
              {errorMsg}
            </div>
          )}
          <div ref={threadEndRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-end gap-2"
        >
          <label htmlFor="geminiChatInput" className="sr-only">
            اكتب رسالتك
          </label>
          <textarea
            id="geminiChatInput"
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder="اسأل عن الجودات، النواقص، أو تفعيل الدومين..."
            className="flex-1 resize-none rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-base md:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-600 dark:focus:border-sky-400"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white text-xs font-bold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>إرسال</span>
          </button>
        </form>
      </div>
    </div>
  );
};
