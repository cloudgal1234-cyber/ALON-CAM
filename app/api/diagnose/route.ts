import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { getDevice, type DeviceId, type Diagnosis } from "@/lib/shared";
import { mockDiagnosis } from "@/lib/mock";

export const runtime = "nodejs";

const MODEL = "claude-sonnet-5-5";

interface Msg {
  role: "user" | "assistant";
  content: string;
}

export async function POST(req: Request) {
  const { deviceId, messages } = (await req.json()) as { deviceId: DeviceId | null; messages: Msg[] };
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return NextResponse.json({ diagnosis: mockDiagnosis(deviceId, messages), mock: true });

  const deviceName = getDevice(deviceId)?.fullName ?? "לא נבחר מכשיר";
  const transcript = messages.map((m) => `${m.role === "user" ? "סבתא" : "עוזר"}: ${m.content}`).join("\n");

  try {
    const client = new Anthropic({ apiKey: key });
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 900,
      system:
        "אתה מנתח שיחות תמיכה טכנית. תקבל שיחה בין סבתא לעוזר טכני, ותכתוב דוח אבחון תמציתי וטכני לנכד שלה אלון. החזר JSON תקין בלבד, בלי טקסט נוסף ובלי גדר קוד, במבנה: " +
        '{"goal": string, "symptoms": string, "tried": string[], "hint": string}. ' +
        "goal: מה סבתא ניסתה לעשות. symptoms: התקלה בפועל, בשפה טכנית וקצרה. tried: רשימת הצעדים שכבר נוסו בצ'אט ולא עזרו (משפט קצר לכל צעד, ללא הצעדים שהצליחו). hint: כיוון טכני משוער לפתרון עבור אלון, כולל פקודה או נתיב הגדרות אם רלוונטי. הכל בעברית.",
      messages: [{ role: "user", content: `מכשיר: ${deviceName}\n\nשיחה:\n${transcript}` }],
    });
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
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
    console.error("diagnose error", err);
    return NextResponse.json({ diagnosis: mockDiagnosis(deviceId, messages), mock: true });
  }
}
