import Anthropic from "@anthropic-ai/sdk";

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiRequest {
  system: string;
  messages: AiMessage[];
  maxTokens: number;
  /** Ask the model for a JSON-only answer */
  json?: boolean;
}

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

/** The API needs the conversation to start with a user turn and alternate roles. */
function normalize(messages: AiMessage[]): AiMessage[] {
  const out: AiMessage[] = [];
  for (const m of messages) {
    if (!out.length && m.role !== "user") continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += "\n" + m.content;
    else out.push({ ...m });
  }
  return out;
}

async function viaGemini(req: AiRequest, key: string): Promise<string> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: req.system }] },
      contents: normalize(req.messages).map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.content }],
      })),
      generationConfig: {
        maxOutputTokens: req.maxTokens,
        temperature: 0.4,
        // Keep answers short and fast: no hidden "thinking" budget
        thinkingConfig: { thinkingBudget: 0 },
        ...(req.json ? { responseMimeType: "application/json" } : {}),
      },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
}

async function viaAnthropic(req: AiRequest, key: string): Promise<string> {
  const client = new Anthropic({ apiKey: key });
  const res = await client.messages.create({
    model: ANTHROPIC_MODEL,
    max_tokens: req.maxTokens,
    system: req.system,
    messages: normalize(req.messages),
  });
  return res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
}

/** Tries Gemini (free tier), then Anthropic. Returns null when no provider is configured or all fail. */
export async function generate(req: AiRequest): Promise<string | null> {
  const providers: (() => Promise<string>)[] = [];
  if (process.env.GEMINI_API_KEY) providers.push(() => viaGemini(req, process.env.GEMINI_API_KEY!));
  if (process.env.ANTHROPIC_API_KEY) providers.push(() => viaAnthropic(req, process.env.ANTHROPIC_API_KEY!));
  for (const run of providers) {
    try {
      const text = await run();
      if (text) return text;
    } catch (err) {
      console.error("AI provider failed:", err);
    }
  }
  return null;
}
