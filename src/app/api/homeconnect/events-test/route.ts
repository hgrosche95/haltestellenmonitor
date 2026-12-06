import { listenEventsRaw } from "@/lib/homeconnect";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** TEST (wieder entfernen): hört den Home-Connect-Ereignisstrom bis zu 45 s mit */
export async function GET(req: Request) {
  const s = Math.min(45, Math.max(5, Number(new URL(req.url).searchParams.get("s")) || 30));
  try {
    return new Response(await listenEventsRaw(s), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  } catch (e) {
    return new Response(`Fehler: ${(e as Error).message}`, { status: 500 });
  }
}
