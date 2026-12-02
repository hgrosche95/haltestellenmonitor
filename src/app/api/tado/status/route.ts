import { NextResponse } from "next/server";
import { fetchRoomsRaw, isConnected, mapRooms } from "@/lib/tado";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * GET /api/tado/status          -> Speicher/Verbindung prüfen (keine tado-Abfrage)
 * GET /api/tado/status?test=1   -> zusätzlich einmal Räume abrufen (kostet 1 Abfrage)
 */
export async function GET(req: Request) {
  const test = new URL(req.url).searchParams.get("test") === "1";
  const out: Record<string, unknown> = { storage: Boolean(store()), connected: await isConnected().catch(() => false) };
  if (test && out.connected) {
    try {
      const raw = await fetchRoomsRaw();
      out.roomNames = (Array.isArray(raw) ? raw : raw?.rooms ?? []).map((r: { name?: string }) => r.name);
      out.mapped = mapRooms(raw);
      out.sample = Array.isArray(raw) ? raw[0] : raw?.rooms?.[0];
    } catch (e) {
      out.error = String((e as Error).message ?? e);
    }
  }
  return NextResponse.json(out);
}
