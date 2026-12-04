"use client";

import { useEffect, useRef, useState } from "react";
import { Bookmark, Check, Copy, HelpCircle, Loader2, Mic, MicOff, Plus, Send, X, XCircle } from "lucide-react";
import {
  DEVICES,
  GREETING,
  diagnosisToText,
  getDevice,
  uid,
  whatsappUrl,
  type ChatMessage,
  type DeviceId,
  type Diagnosis,
  type ItemTag,
  type SavedItem,
} from "@/lib/shared";

interface Props {
  onSave: (item: SavedItem) => void;
  onNewChat: () => void;
  onGoToList: () => void;
}

const OFFER_TEXT =
  "ניסינו כמה דברים ביחד וזה עדיין עקשן. אל דאגה בכלל! בואי נשלח לאלון סיכום מסודר של מה שכבר בדקנו כדי שהוא יפתור את זה בשנייה.";
const FRUSTRATED = /תקוע|נמאס|מתסכל|עצבנ|לא מסתדר|אין סיכוי|מוותרת|לא יוצא/;

// Minimal typing for the Web Speech API (not in lib.dom everywhere)
interface SpeechRec {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function Chat({ onSave, onNewChat, onGoToList }: Props) {
  const [deviceId, setDeviceId] = useState<DeviceId | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([{ id: "greet", role: "assistant", content: GREETING }]);
  const [input, setInput] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [failCount, setFailCount] = useState(0);
  const [offered, setOffered] = useState(false);
  const [modal, setModal] = useState<{ diagnosis: Diagnosis | null; copied: boolean } | null>(null);
  const [listening, setListening] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [voiceSupported, setVoiceSupported] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<SpeechRec | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading, offered]);

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    setVoiceSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const userTurns = messages.filter((m) => m.role === "user").length;
  const lastChipsId = [...messages].reverse().find((m) => m.chips)?.id;

  async function send(text: string, kind: "normal" | "ok" | "unclear" | "fail" = "normal") {
    const clean = text.trim();
    if (!clean || loading) return;
    const userMsg: ChatMessage = { id: uid(), role: "user", content: clean };
    const next = [...messages, userMsg];
    setMessages(next);
    setInput("");

    const newFail = kind === "fail" ? failCount + 1 : failCount;
    setFailCount(newFail);

    const frustrated = userTurns >= 2 && FRUSTRATED.test(clean);
    if ((newFail >= 2 || frustrated) && !offered) {
      setOffered(true);
      setMessages([...next, { id: uid(), role: "assistant", content: OFFER_TEXT }]);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId,
          failCount: newFail,
          messages: next.map(({ role, content }) => ({ role, content })),
        }),
      });
      const data = (await res.json()) as { reply: string; mock?: boolean };
      setMessages([...next, { id: uid(), role: "assistant", content: data.reply, chips: Boolean(deviceId), mock: data.mock }]);
    } catch {
      setMessages([
        ...next,
        { id: uid(), role: "assistant", content: "אופס, משהו השתבש בחיבור. נסי שוב בעוד רגע, או לחצי על הכפתור להכנת הודעה לאלון.", chips: false },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function diagnose(): Promise<Diagnosis> {
    const res = await fetch("/api/diagnose", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId, messages: messages.map(({ role, content }) => ({ role, content })) }),
    });
    return ((await res.json()) as { diagnosis: Diagnosis }).diagnosis;
  }

  function persist(diagnosis: Diagnosis, tag: ItemTag) {
    onSave({
      id: uid(),
      createdAt: new Date().toISOString(),
      deviceId,
      tag,
      title: diagnosis.goal.slice(0, 80) || "ללא כותרת",
      diagnosis,
      resolved: false,
    });
  }

  async function escalate() {
    if (userTurns === 0) {
      setToast("ספרי לי קודם מה הבעיה, ואז אכין הודעה לאלון.");
      return;
    }
    setModal({ diagnosis: null, copied: false });
    try {
      const d = await diagnose();
      setModal({ diagnosis: d, copied: false });
      persist(d, "unresolved");
    } catch {
      setModal(null);
      setToast("לא הצלחתי להכין את ההודעה. נסי שוב בעוד רגע.");
    }
  }

  async function saveChatNotUrgent() {
    if (userTurns === 0) {
      setToast("כתבי קודם מה הבעיה (או השתמשי בשורת ההוספה המהירה למטה).");
      return;
    }
    try {
      persist(await diagnose(), "not_urgent");
      setToast("נשמר ברשימה! נטפל בזה ברוגע כשאלון יבוא.");
    } catch {
      setToast("לא הצלחתי לשמור. נסי שוב.");
    }
  }

  function saveNote() {
    const n = note.trim();
    if (!n) return;
    persist(
      {
        device: getDevice(deviceId)?.fullName ?? "לא צוין מכשיר",
        goal: n,
        symptoms: n,
        tried: [],
        hint: "הערה שנוספה ידנית על ידי סבתא, ללא ניסיון פתרון בצ'אט.",
      },
      "not_urgent",
    );
    setNote("");
    setToast("נשמר ברשימה! נטפל בזה ברוגע כשאלון יבוא.");
  }

  function toggleVoice() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setToast("הדפדפן הזה לא תומך בהקלטה קולית. אפשר לכתוב במקום.");
      return;
    }
    const rec = new Ctor();
    rec.lang = "he-IL";
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      const text = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join(" ");
      setInput(text);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => {
      setListening(false);
      setToast("לא שמעתי טוב. נסי שוב או כתבי.");
    };
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setModal((m) => (m ? { ...m, copied: true } : m));
    } catch {
      setToast("לא הצלחתי להעתיק. אפשר לסמן את הטקסט ולהעתיק ידנית.");
    }
  }

  const device = getDevice(deviceId);
  const reportText = modal?.diagnosis ? diagnosisToText(modal.diagnosis) : "";

  return (
    <div className="flex flex-1 flex-col gap-3">
      {/* Device selection */}
      <section aria-label="בחירת מכשיר">
        <p className="mb-1 text-base font-bold">על איזה מכשיר מדובר?</p>
        <div className="grid grid-cols-3 gap-2">
          {DEVICES.map((d) => (
            <button
              key={d.id}
              onClick={() => setDeviceId(d.id)}
              aria-pressed={deviceId === d.id}
              className={`flex flex-col items-center gap-1 rounded-2xl border-4 px-1 py-3 text-base font-bold leading-tight ${
                deviceId === d.id ? "border-emerald-700 bg-emerald-100 text-emerald-950" : "border-amber-300 bg-white"
              }`}
            >
              <span className="text-3xl" aria-hidden>
                {d.emoji}
              </span>
              {d.label}
            </button>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={saveChatNotUrgent}
          className="flex items-center gap-2 rounded-xl border-2 border-sky-700 bg-sky-50 px-3 py-2 text-base font-semibold text-sky-900"
        >
          <Bookmark className="h-5 w-5" /> שמור לאחר כך - לא דחוף
        </button>
        <button
          onClick={onNewChat}
          className="flex items-center gap-2 rounded-xl border-2 border-amber-700 bg-white px-3 py-2 text-base font-semibold text-amber-900"
        >
          <Plus className="h-5 w-5" /> התחל שיחה חדשה
        </button>
      </div>

      {/* Messages */}
      <section aria-live="polite" className="flex flex-1 flex-col gap-3 rounded-2xl bg-white/70 p-3">
        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col gap-2 ${m.role === "user" ? "items-start" : "items-end"}`}>
            <div
              className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-lg ${
                m.role === "user" ? "bg-sky-600 text-white" : "border-2 border-amber-300 bg-amber-50"
              }`}
            >
              {m.content}
            </div>
            {m.mock && m.chips && (
              <p className="text-sm text-stone-500">⚙️ תשובת הדגמה (ה-AI האמיתי לא מחובר: חסר מפתח, או שהמפתח נדחה)</p>
            )}
            {m.chips && m.id === lastChipsId && !loading && !offered && (
              <div className="flex w-full flex-col gap-2">
                <Chip tone="green" onClick={() => send("הצלחתי, מה השלב הבא?", "ok")}>
                  <Check className="h-6 w-6" /> הצלחתי! מה הלאה?
                </Chip>
                <Chip tone="amber" onClick={() => send("לא הבנתי / לא מצאתי. אפשר להסביר את הצעד הזה עוד יותר פשוט?", "unclear")}>
                  <HelpCircle className="h-6 w-6" /> לא הבנתי / לא מצאתי
                </Chip>
                <Chip tone="red" onClick={() => send("ניסיתי וזה לא עובד. יש דרך אחרת?", "fail")}>
                  <XCircle className="h-6 w-6" /> ניסיתי וזה לא עובד
                </Chip>
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 self-end rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-3 text-lg">
            <Loader2 className="h-5 w-5 animate-spin" /> חושב...
          </div>
        )}
        {offered && (
          <div className="rounded-2xl border-4 border-emerald-600 bg-emerald-50 p-4 text-center">
            <p className="mb-3 text-lg font-bold">בואי נעזור לאלון לעזור לך 💚</p>
            <button
              onClick={escalate}
              className="w-full rounded-2xl bg-emerald-700 px-4 py-4 text-xl font-bold text-white"
            >
              הכיני הודעה לאלון
            </button>
          </div>
        )}
        <div ref={bottomRef} />
      </section>

      {/* Input */}
      <section className="sticky bottom-0 -mx-3 flex flex-col gap-2 border-t-2 border-amber-200 bg-amber-50/95 px-3 pb-3 pt-2 backdrop-blur">
        <button
          onClick={toggleVoice}
          disabled={!voiceSupported}
          className={`flex items-center justify-center gap-3 rounded-2xl px-4 py-4 text-xl font-bold text-white disabled:opacity-40 ${
            listening ? "animate-pulse bg-red-600" : "bg-indigo-700"
          }`}
        >
          {listening ? <MicOff className="h-7 w-7" /> : <Mic className="h-7 w-7" />}
          {listening ? "מקשיבה... לחצי כשסיימת" : "דברי אליי"}
        </button>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={device ? `מה קורה עם ${device.label}?` : "כתבי כאן..."}
            aria-label="הודעה"
            className="min-w-0 flex-1 rounded-2xl border-4 border-amber-400 bg-white px-4 py-3 text-xl"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            aria-label="שלחי"
            className="flex items-center gap-2 rounded-2xl bg-emerald-700 px-5 text-xl font-bold text-white disabled:opacity-40"
          >
            <Send className="h-6 w-6 -scale-x-100" /> שלחי
          </button>
        </form>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            saveNote();
          }}
        >
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="הוספה מהירה לרשימה: משהו שיכול לחכות לאלון"
            aria-label="הוספה מהירה, לא דחוף"
            className="min-w-0 flex-1 rounded-xl border-2 border-sky-400 bg-white px-3 py-2 text-base"
          />
          <button
            type="submit"
            disabled={!note.trim()}
            className="rounded-xl border-2 border-sky-700 bg-sky-50 px-3 text-base font-semibold text-sky-900 disabled:opacity-40"
          >
            שמרי (לא דחוף)
          </button>
        </form>

        <button onClick={escalate} className="self-center text-base text-stone-600 underline underline-offset-4">
          עדיין לא מסתדרת? הכן הודעה לאלון
        </button>
      </section>

      {toast && (
        <div
          role="status"
          className="fixed inset-x-3 bottom-28 z-40 mx-auto max-w-xl rounded-2xl bg-emerald-800 px-4 py-4 text-center text-lg font-semibold text-white shadow-xl"
        >
          {toast}{" "}
          {toast.startsWith("נשמר") && (
            <button onClick={onGoToList} className="mr-2 underline">
              לרשימה
            </button>
          )}
        </div>
      )}

      {/* Escalation modal */}
      {modal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="הודעה לאלון"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center"
        >
          <div className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-start justify-between gap-2">
              <h2 className="text-2xl font-bold">ההודעה לאלון</h2>
              <button onClick={() => setModal(null)} aria-label="סגרי" className="rounded-full border-2 p-2">
                <X className="h-6 w-6" />
              </button>
            </div>
            {!modal.diagnosis ? (
              <p className="flex items-center gap-2 py-8 text-lg">
                <Loader2 className="h-6 w-6 animate-spin" /> מכין סיכום לאלון...
              </p>
            ) : (
              <>
                <pre className="mb-4 whitespace-pre-wrap rounded-2xl bg-stone-100 p-4 font-[inherit] text-base">{reportText}</pre>
                <p className="mb-3 rounded-xl bg-emerald-50 p-3 text-base font-semibold text-emerald-900">
                  ✓ נשמר ב"עד שאלון יבוא" בסימון "לא נפתר בצ'אט".
                </p>
                <a
                  href={whatsappUrl(`היי אלון, סבתא צריכה עזרה 💛\n\n${reportText}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mb-3 block rounded-2xl bg-green-600 px-4 py-4 text-center text-xl font-bold text-white"
                >
                  שלחי לאלון בוואטסאפ
                </a>
                <button
                  onClick={() => copy(reportText)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border-4 border-stone-700 px-4 py-4 text-xl font-bold"
                >
                  <Copy className="h-6 w-6" /> {modal.copied ? "ההודעה הועתקה ✓" : "העתקי הודעה"}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Chip({ tone, onClick, children }: { tone: "green" | "amber" | "red"; onClick: () => void; children: React.ReactNode }) {
  const cls = {
    green: "border-emerald-700 bg-emerald-100 text-emerald-950",
    amber: "border-amber-600 bg-amber-100 text-amber-950",
    red: "border-red-700 bg-red-100 text-red-950",
  }[tone];
  return (
    <button onClick={onClick} className={`flex items-center justify-center gap-2 rounded-2xl border-4 px-4 py-4 text-xl font-bold ${cls}`}>
      {children}
    </button>
  );
}
