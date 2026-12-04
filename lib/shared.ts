export type DeviceId = "windows" | "iphone" | "watch";

export interface Device {
  id: DeviceId;
  emoji: string;
  label: string; // button label
  fullName: string; // used in reports
  context: string; // fed to the AI
}

export const DEVICES: Device[] = [
  {
    id: "windows",
    emoji: "💻",
    label: "מחשב ווינדוס",
    fullName: "מחשב ווינדוס (Windows PC / Laptop)",
    context:
      "מחשב נייד או נייח עם Windows (כנראה Windows 10 או 11). דברי על שורת המשימות למטה, כפתור התחל בפינה, אייקוני ה-Wi-Fi והעוצמה ליד השעון, ולוח המקשים.",
  },
  {
    id: "iphone",
    emoji: "📱",
    label: "אייפון 15",
    fullName: "אייפון 15 (iPhone 15, iOS)",
    context:
      "אייפון 15 עם iOS. אין כפתור בית: חוזרים למסך הבית בהחלקה מלמטה למעלה. מרכז הבקרה נפתח בהחלקה מהפינה הימנית העליונה כלפי מטה. כפתור הצד בצד ימין, כפתורי עוצמה בצד שמאל.",
  },
  {
    id: "watch",
    emoji: "⌚",
    label: "שעון שיאומי 5",
    fullName: "שעון חכם שיאומי וואטש 5 (Xiaomi Watch 5, אפליקציית Mi Fitness)",
    context:
      "שעון חכם Xiaomi Watch 5 המחובר לאייפון דרך אפליקציית Mi Fitness (Xiaomi Wear). כפתור צד פיזי אחד או שניים בצד השעון. חיבור בלוטות' לטלפון, סנכרון דרך האפליקציה.",
  },
];

export const getDevice = (id: DeviceId | null) => DEVICES.find((d) => d.id === id) ?? null;

export type Role = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  /** Show quick-reply chips under this bot message */
  chips?: boolean;
  /** True when the answer came from the offline demo script instead of a real AI */
  mock?: boolean;
}

export interface Diagnosis {
  device: string;
  goal: string;
  symptoms: string;
  tried: string[];
  hint: string;
}

export type ItemTag = "unresolved" | "not_urgent";

export interface SavedItem {
  id: string;
  createdAt: string; // ISO
  deviceId: DeviceId | null;
  tag: ItemTag;
  title: string;
  diagnosis: Diagnosis;
  resolved: boolean;
}

export const TAG_LABEL: Record<ItemTag, string> = {
  unresolved: "לא נפתר בצ'אט",
  not_urgent: "לא דחוף",
};

export const GREETING =
  "שלום סבתא! 😊 אני העוזר הטכני שלך. תבחרי למעלה על איזה מכשיר מדובר, ותספרי לי במילים שלך מה לא עובד. אני אעזור צעד אחד בכל פעם, ברוגע.";

export function diagnosisToText(d: Diagnosis): string {
  return [
    `*מכשיר:* ${d.device}`,
    `*מה סבתא ניסתה לעשות:* ${d.goal}`,
    `*התקלה בפועל:* ${d.symptoms}`,
    `*מה כבר ניסינו בצ'אט ולא עזר:*`,
    ...(d.tried.length ? d.tried.map((t) => `• ${t}`) : ["• (עדיין לא נוסה כלום)"]),
    `*כיוון משוער לפתרון:* ${d.hint}`,
  ].join("\n");
}

export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Union by id; an item counts as resolved if any copy says so. Newest list order first. */
export function mergeItems(a: SavedItem[], b: SavedItem[]): SavedItem[] {
  const map = new Map<string, SavedItem>();
  for (const item of [...a, ...b]) {
    const prev = map.get(item.id);
    map.set(item.id, prev ? { ...prev, ...item, resolved: prev.resolved || item.resolved } : item);
  }
  return [...map.values()].sort((x, y) => y.createdAt.localeCompare(x.createdAt));
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
