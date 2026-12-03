import type { Diagnosis, DeviceId } from "./shared";
import { getDevice } from "./shared";

interface Msg {
  role: "user" | "assistant";
  content: string;
}

const STEPS: Record<DeviceId, string[]> = {
  windows: [
    "בואי נתחיל בדבר הכי פשוט. תסתכלי בפינה הימנית התחתונה של המסך, ליד השעון. את רואה שם סמל קטן של Wi-Fi (כמו כמה קשתות) או של חוט? תספרי לי מה את רואה שם.",
    "בסדר גמור. עכשיו נעשה הפעלה מחדש, זה פותר הרבה בעיות. תלחצי על כפתור התחל (הסמל עם ארבעת הריבועים, בפינה השמאלית התחתונה), אחר כך על כפתור ההפעלה העגול, ובחרי \"הפעל מחדש\". תחכי עד שהמחשב נדלק שוב ותגידי לי.",
    "מעולה. עכשיו תנסי לפתוח את התוכנית שלא עבדה, ותראי אם משהו השתנה. מה קרה?",
  ],
  iphone: [
    "בואי נתחיל בדבר פשוט. תחזיקי את האצבע בפינה הימנית העליונה של המסך, ותחליקי אותה כלפי מטה. אמור להיפתח לך מסך עם כמה כפתורים עגולים. נפתח?",
    "יופי. תסתכלי על הכפתור של ה-Wi-Fi (עיגול עם סמל של קשתות). הוא כחול או אפור?",
    "בסדר. נעשה הפעלה מחדש: תחזיקי את כפתור הצד (בצד ימין) ביחד עם כפתור הגברת העוצמה (בצד שמאל) עד שמופיע מחוון \"החלק לכיבוי\". תחליקי אותו, תחכי חצי דקה, ותדליקי שוב בלחיצה ארוכה על כפתור הצד. הצלחת?",
  ],
  watch: [
    "בואי נתחיל מהבסיס. תסתכלי על השעון: האם המסך דלוק כשאת מרימה את היד, או שהוא שחור? תספרי לי מה את רואה.",
    "בסדר. נבדוק שהשעון מחובר לאייפון. תפתחי באייפון את אפליקציית Mi Fitness (הסמל שלה לרוב עגול וירוק או כתום), ותסתכלי למעלה: כתוב שם שהשעון \"מחובר\"?",
    "נעשה הפעלה מחדש לשעון: תחזיקי את הכפתור שבצד השעון לחוץ כ-10 שניות עד שהמסך נכבה ונדלק מחדש. הצלחת?",
  ],
};

const SIMPLER = "אין בעיה, אסביר את זה אחרת וממש פשוט: ";
const FALLBACK_DEVICE = "קודם תבחרי למעלה על איזה מכשיר מדובר (מחשב, אייפון או שעון), ואז נתחיל. 😊";

export function mockChat(deviceId: DeviceId | null, messages: Msg[]): string {
  if (!deviceId) return FALLBACK_DEVICE;
  const steps = STEPS[deviceId];
  const botTurns = messages.filter((m) => m.role === "assistant").length;
  const last = messages[messages.length - 1]?.content ?? "";
  const lastBot = [...messages].reverse().find((m) => m.role === "assistant")?.content ?? "";
  // Greeting is the first assistant message, so real steps start from index 0 after it.
  const stepIndex = Math.max(0, Math.min(botTurns - 1, steps.length - 1));
  if (last.includes("לא הבנתי") || last.includes("לא מצאתי")) {
    return SIMPLER + lastBot.replace(/^.*?[.!?]\s/, "") + " לוקחים את זה לאט, ואני כאן.";
  }
  if (last.includes("לא עובד")) {
    return "לא נורא בכלל, זה קורה! ננסה דרך אחרת. " + steps[Math.min(stepIndex + 1, steps.length - 1)];
  }
  return steps[stepIndex];
}

/** Heuristic diagnosis used when no API key is configured or the API fails. */
export function mockDiagnosis(deviceId: DeviceId | null, messages: Msg[]): Diagnosis {
  const device = getDevice(deviceId)?.fullName ?? "לא נבחר מכשיר";
  const userMsgs = messages.filter((m) => m.role === "user").map((m) => m.content);
  const firstReal = userMsgs.find((m) => !/^(הצלחתי|לא הבנתי|ניסיתי)/.test(m)) ?? "לא צוין";
  const botSteps = messages
    .filter((m) => m.role === "assistant")
    .slice(1)
    .map((m) => m.content.split(/(?<=[.?!])\s/)[0].slice(0, 140));
  return {
    device,
    goal: firstReal,
    symptoms: userMsgs.length > 1 ? userMsgs.slice(0, 3).join(" | ") : firstReal,
    tried: botSteps,
    hint: "(סיכום אוטומטי ללא AI, כי לא הוגדר מפתח ANTHROPIC_API_KEY.) כדאי לבדוק בעצמך את המכשיר מקרוב: עדכוני מערכת, חיבור רשת והרשאות.",
  };
}
