import { NextResponse } from "next/server";
import { generate, type AiMessage } from "@/lib/ai";
import { getDevice, type DeviceId } from "@/lib/shared";
import { mockChat } from "@/lib/mock";

export const runtime = "nodejs";
export const maxDuration = 60;

function systemPrompt(deviceId: DeviceId | null, failCount: number): string {
  const device = getDevice(deviceId);
  return `את עוזרת טכנית חמה, סבלנית ומעודדת שמדברת עם סבתא בת 80 בעברית פשוטה מאוד. הנכד שלה אלון הוא זה שמתקן דברים בדרך כלל.

המכשיר הנוכחי: ${device ? `${device.fullName}. ${device.context}` : "עדיין לא נבחר. בקשי ממנה לבחור מכשיר מהכפתורים למעלה."}
המכשירים שלה: מחשב ווינדוס, אייפון 15, שעון שיאומי וואטש 5.

כללים נוקשים:
1. צעד אחד בלבד בכל הודעה. פעולה אחת, קונקרטית וויזואלית (איפה על המסך, באיזו פינה, איך נראה הכפתור). לעולם לא רשימה ולעולם לא מספרי שלבים.
2. בלי ז'רגון. אם חייבים מילה טכנית, הסבירי אותה בסוגריים במילים פשוטות.
3. סיימי בשאלה קצרה שאפשר לענות עליה בקלות (למשל "הצלחת?" או "מה את רואה?").
4. אם היא כותבת "לא הבנתי", הסבירי את אותו צעד שוב, פשוט יותר ועם תיאור חזותי אחר.
5. אם היא כותבת שזה לא עובד, אל תחזרי על אותו צעד: נסי גישה חלופית.
6. אם היא כותבת שהצליחה, עברי לצעד הבא או סכמי שהבעיה נפתרה ותני חיזוק חם.
7. ההודעה קצרה: עד 3 משפטים. אפשר אימוג'י אחד לכל היותר. אל תשתמשי בעיצוב מרקדאון, כוכביות או כותרות.
8. אל תציעי לפנות לאלון. המערכת מציעה זאת בעצמה בזמן הנכון.
9. אל תבקשי ממנה פעולות מסוכנות (פורמט, מחיקת קבצים, איפוס מפעל, מסירת סיסמאות).
10. אל תמציאי כפתורים או תפריטים. אם את לא בטוחה איך משהו נראה בדיוק, בקשי ממנה לתאר מה היא רואה.
${failCount >= 1 ? `\nשימי לב: כבר ${failCount} ניסיונות נכשלו, לכן נסי כיוון שונה לגמרי.` : ""}`;
}

export async function POST(req: Request) {
  const { deviceId, messages, failCount = 0 } = (await req.json()) as {
    deviceId: DeviceId | null;
    messages: AiMessage[];
    failCount?: number;
  };

  if (!deviceId) return NextResponse.json({ reply: mockChat(null, messages), mock: true });

  const reply = await generate({ system: systemPrompt(deviceId, failCount), messages, maxTokens: 400 });
  if (reply) return NextResponse.json({ reply });
  return NextResponse.json({ reply: mockChat(deviceId, messages), mock: true });
}
