"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ClipboardList, MessageCircle } from "lucide-react";
import { mergeItems, type SavedItem } from "@/lib/shared";
import Chat from "./Chat";
import Repository from "./Repository";

const ITEMS_KEY = "alon-cam:items";
const SIZE_KEY = "alon-cam:size";
const CODE_KEY = "alon-cam:code";
type Size = "normal" | "large" | "xl";
const SIZE_PX: Record<Size, string> = { normal: "18px", large: "22px", xl: "27px" };
const SIZE_LABEL: Record<Size, string> = { normal: "רגיל", large: "גדול", xl: "ענק" };

/** off = this device only; needcode = cloud list exists but we have no valid code; ok = synced */
export type SyncStatus = "unknown" | "off" | "needcode" | "wrongcode" | "ok" | "error";

export default function App() {
  const [tab, setTab] = useState<"chat" | "list">("chat");
  const [items, setItems] = useState<SavedItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [size, setSize] = useState<Size>("large");
  const [chatKey, setChatKey] = useState(0);
  const [sync, setSync] = useState<SyncStatus>("unknown");
  const [code, setCode] = useState("");
  const itemsRef = useRef<SavedItem[]>([]);
  const codeRef = useRef("");
  itemsRef.current = items;
  codeRef.current = code;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(ITEMS_KEY);
      if (raw) setItems(JSON.parse(raw));
      const s = localStorage.getItem(SIZE_KEY) as Size | null;
      if (s && s in SIZE_PX) setSize(s);
      setCode(localStorage.getItem(CODE_KEY) ?? "");
    } catch {
      /* ignore corrupt storage */
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
  }, [items, loaded]);

  useEffect(() => {
    document.documentElement.style.fontSize = SIZE_PX[size];
    if (loaded) localStorage.setItem(SIZE_KEY, size);
  }, [size, loaded]);

  const doSync = useCallback(async () => {
    try {
      const res = await fetch("/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-family-code": encodeURIComponent(codeRef.current) },
        body: JSON.stringify({ items: itemsRef.current }),
      });
      const data = (await res.json()) as { enabled: boolean; needCode?: boolean; items?: SavedItem[]; error?: boolean };
      if (!data.enabled) return setSync("off");
      if (res.status === 401) return setSync(codeRef.current ? "wrongcode" : "needcode");
      if (!res.ok || !data.items) return setSync("error");
      const merged = mergeItems(itemsRef.current, data.items);
      if (JSON.stringify(merged) !== JSON.stringify(itemsRef.current)) setItems(merged);
      setSync("ok");
    } catch {
      setSync("error");
    }
  }, []);

  // Sync once loaded, whenever the list or code changes, periodically, and when the tab becomes visible again
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(doSync, 600);
    return () => clearTimeout(t);
  }, [loaded, items, code, doSync]);

  useEffect(() => {
    if (!loaded) return;
    const iv = setInterval(doSync, 30000);
    const onVis = () => document.visibilityState === "visible" && doSync();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [loaded, doSync]);

  const saveCode = (c: string) => {
    const clean = c.trim();
    localStorage.setItem(CODE_KEY, clean);
    setCode(clean);
  };

  const addItem = useCallback((item: SavedItem) => setItems((prev) => [item, ...prev]), []);
  const resolveItem = useCallback(
    (id: string) => setItems((prev) => prev.map((i) => (i.id === id ? { ...i, resolved: true } : i))),
    [],
  );
  const open = items.filter((i) => !i.resolved).length;

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col">
      <header className="sticky top-0 z-20 border-b-2 border-amber-200 bg-amber-50/95 px-3 pt-3 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold text-amber-900">🧓 העוזר הטכני של סבתא</h1>
          <div className="flex items-center gap-1" role="group" aria-label="גודל כתב">
            <span className="text-sm font-medium">כתב:</span>
            {(Object.keys(SIZE_LABEL) as Size[]).map((s) => (
              <button
                key={s}
                onClick={() => setSize(s)}
                aria-pressed={size === s}
                className={`rounded-lg border-2 px-3 py-1 text-sm font-semibold ${
                  size === s ? "border-amber-700 bg-amber-700 text-white" : "border-amber-300 bg-white text-amber-900"
                }`}
              >
                {SIZE_LABEL[s]}
              </button>
            ))}
          </div>
        </div>
        <nav className="mt-3 flex gap-2" aria-label="ניווט ראשי">
          <TabBtn active={tab === "chat"} onClick={() => setTab("chat")}>
            <MessageCircle className="h-6 w-6" /> עזרה בצ'אט
          </TabBtn>
          <TabBtn active={tab === "list"} onClick={() => setTab("list")}>
            <ClipboardList className="h-6 w-6" /> 📋 עד שאלון יבוא ({open})
          </TabBtn>
        </nav>
      </header>

      <main className="flex flex-1 flex-col px-3 pb-6 pt-3">
        {/* Chat stays mounted so switching tabs never loses the conversation */}
        <div className={tab === "chat" ? "flex flex-1 flex-col" : "hidden"}>
          <Chat key={chatKey} onSave={addItem} onNewChat={() => setChatKey((k) => k + 1)} onGoToList={() => setTab("list")} />
        </div>
        {tab === "list" && <Repository items={items} onResolve={resolveItem} sync={sync} onCode={saveCode} />}
      </main>
    </div>
  );
}

function TabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex flex-1 items-center justify-center gap-2 rounded-t-xl border-2 border-b-0 px-3 py-3 text-base font-bold ${
        active ? "border-amber-700 bg-amber-700 text-white" : "border-amber-300 bg-white text-amber-900"
      }`}
    >
      {children}
    </button>
  );
}
