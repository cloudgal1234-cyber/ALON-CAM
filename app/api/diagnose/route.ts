import { NextResponse } from "next/server";
import { generate, type AiMessage } from "@/lib/ai";
import { getDevice, type DeviceId, type Diagnosis } from "@/lib/shared";
import { mockDiagnosis } from "@/lib/mock";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const { deviceId, messages } = (await req.json()) as { deviceId: DeviceId | null; messages: AiMessage[] };
  const deviceName = getDevice(deviceId)?.fullName ?? "לא נבחר מכשיר";
  const transcript = messages.map((m) => `${m.role === "user" ? "סבתא" : "עוזר"}: ${m.content}`).join("\n");

  const text = await generate({
    system:
      "אתה מנתח שיחות תמיכה טכנית. תקבל שיחה בין סבתא לעוזר טכני, ותכתוב דוח אבחון תמציתי וטכני לנכד שלה אלון. החזר JSON תקין בלבד, בלי טקסט נוסף ובלי גדר קוד, במבנה: " +
      '{"goal": string, "symptoms": string, "tried": string[], "hint": string}. ' +
      "goal: מה סבתא ניסתה לעשות. symptoms: התקלה בפועל, בשפה טכנית וקצרה. tried: רשימת הצעדים שכבר נוסו בצ'אט ולא עזרו (משפט קצר לכל צעד, ללא הצעדים שהצליחו). hint: כיוון טכני משוער לפתרון עבור אלון, כולל נתיב הגדרות אם רלוונטי. הכל בעברית.",
    messages: [{ role: "user", content: `מכשיר: ${deviceName}\n\nשיחה:\n${transcript}` }],
    maxTokens: 900,
    json: true,
  });

  if (text) {
    try {
      const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
      const diagnosis: Diagnosis = {
        device: deviceName,
        goal: String(json.goal ?? ""),
        symptoms: String(json.symptoms ?? ""),
        tried: Array.isArray(json.tried) ? json.tried.map(String) : [],
        hint: String(json.hint ?? ""),
      };
      return NextResponse.json({ diagnosis });
    } catch (err) {
      console.error("diagnose parse error", err);
    }
  }
  return NextResponse.json({ diagnosis: mockDiagnosis(deviceId, messages), mock: true });
}
