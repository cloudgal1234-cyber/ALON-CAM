"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, MessageCircle } from "lucide-react";
import type { SyncStatus } from "./App";
import { DEVICES, TAG_LABEL, diagnosisToText, getDevice, whatsappUrl, type ItemTag, type SavedItem } from "@/lib/shared";

type Filter = "all" | ItemTag;

function SyncBanner({ sync, onCode }: { sync: SyncStatus; onCode: (c: string) => void }) {
  const [val, setVal] = useState("");
  if (sync === "ok") return <p className="rounded-xl bg-emerald-50 p-2 text-center text-base text-emerald-900">☁️ הרשימה מסונכרנת בין כל המכשירים</p>;
  if (sync === "off")
    return <p className="rounded-xl bg-stone-100 p-2 text-center text-base text-stone-700">הרשימה נשמרת רק במכשיר הזה</p>;
  if (sync === "error")
    return <p className="rounded-xl bg-red-50 p-2 text-center text-base text-red-900">אין חיבור כרגע. הרשימה נשמרת במכשיר ותסתנכרן בהמשך.</p>;
  if (sync === "needcode" || sync === "wrongcode")
    return (
      <form
        className="flex flex-col gap-2 rounded-2xl border-2 border-sky-400 bg-sky-50 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          onCode(val);
        }}
      >
        <label className="text-base font-bold" htmlFor="fam-code">
          כדי לראות את הרשימה בכל המכשירים, תכניסי את קוד המשפחה
        </label>
        {sync === "wrongcode" && <p className="text-base font-semibold text-red-700">הקוד לא נכון, נסי שוב.</p>}
        <div className="flex gap-2">
          <input
            id="fam-code"
            value={val}
            onChange={(e) => setVal(e.target.value)}
            className="min-w-0 flex-1 rounded-xl border-2 border-sky-500 bg-white px-3 py-2 text-lg"
            autoComplete="off"
          />
          <button type="submit" className="rounded-xl bg-sky-700 px-4 text-lg font-bold text-white">
            אישור
          </button>
        </div>
      </form>
    );
  return null;
}

export default function Repository({
  items,
  onResolve,
  sync,
  onCode,
}: {
  items: SavedItem[];
  onResolve: (id: string) => void;
  sync: SyncStatus;
  onCode: (c: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);

  const active = items.filter((i) => !i.resolved);
  const done = items.filter((i) => i.resolved);
  const shown = active.filter((i) => filter === "all" || i.tag === filter);
  const count = (t: ItemTag) => active.filter((i) => i.tag === t).length;

  const allText = () =>
    `היי אלון, הנה הרשימה של סבתא ל"עד שאלון יבוא" (${active.length} דברים):\n\n` +
    active
      .map((i, n) => `━━ ${n + 1}. [${TAG_LABEL[i.tag]}] ━━\n${diagnosisToText(i.diagnosis)}`)
      .join("\n\n");

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-2xl font-bold">📋 עד שאלון יבוא</h2>
      <SyncBanner sync={sync} onCode={onCode} />

      {active.length > 0 && (
        <a
          href={whatsappUrl(allText())}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-2xl bg-green-600 px-4 py-4 text-center text-xl font-bold text-white"
        >
          שלחי לאלון את כל הרשימה בוואטסאפ
        </a>
      )}

      <div className="grid grid-cols-3 gap-2" role="group" aria-label="סינון">
        <FilterBtn on={filter === "all"} onClick={() => setFilter("all")}>
          הכל ({active.length})
        </FilterBtn>
        <FilterBtn on={filter === "unresolved"} onClick={() => setFilter("unresolved")}>
          לא נפתר בצ'אט ({count("unresolved")})
        </FilterBtn>
        <FilterBtn on={filter === "not_urgent"} onClick={() => setFilter("not_urgent")}>
          לא דחוף ({count("not_urgent")})
        </FilterBtn>
      </div>

      {shown.length === 0 && (
        <p className="rounded-2xl bg-white p-6 text-center text-lg">
          אין כרגע כלום ברשימה. {active.length === 0 ? "איזה כיף! 🌷" : "נסי סינון אחר."}
        </p>
      )}

      {shown.map((item) => (
        <ItemCard
          key={item.id}
          item={item}
          open={openId === item.id}
          onToggle={() => setOpenId(openId === item.id ? null : item.id)}
          onResolve={() => onResolve(item.id)}
        />
      ))}

      {done.length > 0 && (
        <div>
          <button onClick={() => setShowDone(!showDone)} className="text-base underline underline-offset-4">
            {showDone ? "הסתר" : "הצג"} דברים שאלון כבר סידר ({done.length})
          </button>
          {showDone && (
            <ul className="mt-2 flex flex-col gap-2">
              {done.map((i) => (
                <li key={i.id} className="rounded-xl bg-stone-100 p-3 text-base text-stone-600 line-through">
                  {getDevice(i.deviceId)?.emoji ?? "📝"} {i.title}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function FilterBtn({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-xl border-2 px-1 py-2 text-base font-bold leading-tight ${
        on ? "border-amber-700 bg-amber-700 text-white" : "border-amber-300 bg-white"
      }`}
    >
      {children}
    </button>
  );
}

function ItemCard({ item, open, onToggle, onResolve }: { item: SavedItem; open: boolean; onToggle: () => void; onResolve: () => void }) {
  const device = getDevice(item.deviceId) ?? DEVICES.find((d) => item.diagnosis.device.includes(d.label));
  const date = new Date(item.createdAt).toLocaleDateString("he-IL", { day: "numeric", month: "long", year: "numeric" });
  const unresolved = item.tag === "unresolved";
  return (
    <article className="rounded-2xl border-4 border-amber-300 bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-lg font-bold">
            <span aria-hidden>{device?.emoji ?? "📝"}</span> {device?.label ?? "כללי"}
          </p>
          <p className="text-sm text-stone-600">{date}</p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-sm font-bold ${
            unresolved ? "bg-red-100 text-red-900" : "bg-sky-100 text-sky-900"
          }`}
        >
          {TAG_LABEL[item.tag]}
        </span>
      </div>
      <p className="my-2 text-lg">{item.title}</p>

      <button onClick={onToggle} aria-expanded={open} className="flex items-center gap-1 text-base font-semibold text-indigo-800">
        {open ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />} אבחון טכני מלא
      </button>
      {open && (
        <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-stone-100 p-3 font-[inherit] text-base">
          {diagnosisToText(item.diagnosis)}
        </pre>
      )}

      <div className="mt-3 flex flex-col gap-2">
        <a
          href={whatsappUrl(`היי אלון, הנה משהו מהרשימה של סבתא:\n\n${diagnosisToText(item.diagnosis)}`)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 rounded-xl border-2 border-green-700 bg-green-50 px-3 py-3 text-base font-bold text-green-900"
        >
          <MessageCircle className="h-5 w-5" /> שלחי את זה לאלון בוואטסאפ
        </a>
        <button
          onClick={onResolve}
          className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-4 py-4 text-xl font-bold text-white"
        >
          <CheckCircle2 className="h-6 w-6" /> אלון סידר את זה! ✓
        </button>
      </div>
    </article>
  );
}
