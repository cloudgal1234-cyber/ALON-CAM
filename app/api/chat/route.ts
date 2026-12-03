import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { getDevice, type DeviceId } from "@/lib/shared";
import { mockChat } from "@/lib/mock";

export const runtime = "nodejs";

const MODEL = "claude-sonnet-5-5";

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
${failCount >= 1 ? `\nשימי לב: כבר ${failCount} ניסיונות נכשלו, לכן נסי כיוון שונה לגמרי.` : ""}`;
}

interface Msg {
  role: "user" | "assistant";
  content: string;
}

export async function POST(req: Request) {
  const body = (await req.json()) as { deviceId: DeviceId | null; messages: Msg[]; failCount?: number };
  const { deviceId, messages, failCount = 0 } = body;

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    return NextResponse.json({ reply: mockChat(deviceId, messages), mock: true });
  }

  try {
    const client = new Anthropic({ apiKey: key });
    // API requires first message to be from the user; drop the local greeting.
    const trimmed = [...messages];
    while (trimmed.length && trimmed[0].role !== "user") trimmed.shift();
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 400,
      system: systemPrompt(deviceId, failCount),
      messages: trimmed,
    });
    const reply = res.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim();
    return NextResponse.json({ reply: reply || mockChat(deviceId, messages) });
  } catch (err) {
    console.error("chat error", err);
    return NextResponse.json({ reply: mockChat(deviceId, messages), mock: true });
  }
}
