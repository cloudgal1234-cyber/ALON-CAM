import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { mergeItems, type SavedItem } from "@/lib/shared";

export const runtime = "nodejs";

const KEY = "alon-cam:items";
const REDIS_URL = () => process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const REDIS_TOKEN = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

async function redis(command: unknown[]): Promise<unknown> {
  const res = await fetch(REDIS_URL()!, {
    method: "POST",
    headers: { Authorization: `Bearer ${REDIS_TOKEN()}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Redis ${res.status}`);
  return ((await res.json()) as { result: unknown }).result;
}

function codeOk(givenRaw: string | null): boolean {
  // The client URL-encodes the code (headers must be ASCII); trim stray spaces/newlines on both sides
  let given = givenRaw ?? "";
  try {
    given = decodeURIComponent(given);
  } catch {
    /* keep raw value */
  }
  given = given.trim().normalize("NFC");
  const secret = (process.env.FAMILY_CODE ?? "").trim().normalize("NFC");
  if (!secret || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

const isItem = (x: unknown): x is SavedItem =>
  typeof x === "object" && x !== null && typeof (x as SavedItem).id === "string" && typeof (x as SavedItem).createdAt === "string";

/**
 * Sync endpoint: the client sends its list, the server merges it with the shared
 * list in Redis and returns the result. Without Redis + FAMILY_CODE configured
 * the app simply stays local-only (`enabled: false`).
 */
export async function POST(req: Request) {
  if (!REDIS_URL() || !REDIS_TOKEN() || !process.env.FAMILY_CODE) {
    return NextResponse.json({ enabled: false });
  }
  if (!codeOk(req.headers.get("x-family-code"))) {
    return NextResponse.json({ enabled: true, needCode: true }, { status: 401 });
  }
  try {
    const body = (await req.json()) as { items?: unknown };
    const incoming = Array.isArray(body.items) ? body.items.filter(isItem).slice(0, 500) : [];
    const raw = (await redis(["GET", KEY])) as string | null;
    const stored: SavedItem[] = raw ? (JSON.parse(raw) as unknown[]).filter(isItem) : [];
    const merged = mergeItems(stored, incoming).slice(0, 500);
    await redis(["SET", KEY, JSON.stringify(merged)]);
    return NextResponse.json({ enabled: true, items: merged });
  } catch (err) {
    console.error("items sync error", err);
    return NextResponse.json({ enabled: true, error: true }, { status: 500 });
  }
}
