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

// Tried in order: model names get retired, so keep several (aliases first).
const GEMINI_MODELS = [
  process.env.GEMINI_MODEL,
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-flash-latest",
  "gemini-3.5-flash",
].filter((m, i, a): m is string => Boolean(m) && a.indexOf(m) === i);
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
  const errors: string[] = [];
  const deadline = Date.now() + 25000;
  for (const model of GEMINI_MODELS) {
    for (let attempt = 0; attempt < 2 && Date.now() < deadline; attempt++) {
      try {
        return await geminiOnce(req, key, model);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${model}: ${msg.slice(0, 160)}`);
        // Retry the same model once only for temporary overload; otherwise move on
        if (!/ 503|ate limit|UNAVAILABLE/.test(msg)) break;
        await new Promise((r) => setTimeout(r, 700));
      }
    }
  }
  throw new Error(errors.join(" || "));
}

async function geminiOnce(req: AiRequest, key: string, model: string): Promise<string> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    signal: AbortSignal.timeout(9000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: req.system }] },
      contents: normalize(req.messages).map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.content }],
      })),
      generationConfig: {
        // Headroom in case the model spends some tokens thinking; the prompt keeps answers short anyway
        maxOutputTokens: Math.max(req.maxTokens, 1024),
        temperature: 0.4,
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

/** Tries Gemini (free tier), then Anthropic. Reports what happened for each configured provider. */
export async function generateDetailed(req: AiRequest): Promise<{ text: string | null; report: Record<string, string> }> {
  const report: Record<string, string> = {
    gemini: process.env.GEMINI_API_KEY ? "key present" : "no GEMINI_API_KEY",
    anthropic: process.env.ANTHROPIC_API_KEY ? "key present" : "no ANTHROPIC_API_KEY",
  };
  const providers: [string, () => Promise<string>][] = [];
  if (process.env.GEMINI_API_KEY) providers.push(["gemini", () => viaGemini(req, process.env.GEMINI_API_KEY!.trim())]);
  if (process.env.ANTHROPIC_API_KEY) providers.push(["anthropic", () => viaAnthropic(req, process.env.ANTHROPIC_API_KEY!.trim())]);
  for (const [name, run] of providers) {
    try {
      const text = await run();
      if (text) {
        report[name] = "ok";
        return { text, report };
      }
      report[name] = "empty answer";
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      report[name] = msg.slice(0, 600);
      console.error(`AI provider ${name} failed:`, msg);
    }
  }
  return { text: null, report };
}

/** Returns null when no provider is configured or all fail. */
export async function generate(req: AiRequest): Promise<string | null> {
  return (await generateDetailed(req)).text;
}
