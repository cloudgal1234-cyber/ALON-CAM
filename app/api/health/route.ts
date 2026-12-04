import { NextResponse } from "next/server";
import { generateDetailed } from "@/lib/ai";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** Open /api/health in the browser to see whether a real AI answers, and why not if it doesn't. Never prints keys. */
export async function GET() {
  const { text, report } = await generateDetailed({
    system: "ענה במילה אחת בעברית.",
    messages: [{ role: "user", content: "אמור שלום" }],
    maxTokens: 20,
  });
  return NextResponse.json(
    {
      aiWorks: Boolean(text),
      sample: text,
      providers: report,
      redisConfigured: Boolean(
        (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) &&
          (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN),
      ),
      familyCodeSet: Boolean(process.env.FAMILY_CODE),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
