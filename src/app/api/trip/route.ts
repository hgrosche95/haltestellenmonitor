import { NextResponse } from "next/server";
import { fetchTripStops } from "@/lib/efa";
import { isMock } from "@/lib/mock";
import type { TripStops } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * GET /api/trip?line=…&code=…&stop=…&planned=…
 * -> die letzten Halte vor der eigenen Haltestelle mit Ankunftszeit (für das Linienband)
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const planned = q.get("planned") ?? "";
  if (isMock()) {
    // Beispiel: Bahn erreicht die Haltestelle zur Planzeit, je 2 min zwischen den Halten
    const t = Date.parse(planned) || Date.now() + 8 * 60_000;
    const names = ["Haeselerstr.", "Heinrichstr.", "Derendorf S", "Rather Str./Hochschule HSD", "Münsterplatz"];
    const body: TripStops = { stops: names.map((name, i) => ({ name, at: new Date(t - (4 - i) * 2 * 60_000).toISOString() })) };
    return NextResponse.json(body);
  }
  const trip = { line: q.get("line") ?? "", code: q.get("code") ?? "", stop: q.get("stop") ?? "", planned };
  if (!trip.line || !trip.code || !trip.stop || !trip.planned) return NextResponse.json({ error: "Angaben fehlen" }, { status: 400 });
  try {
    return NextResponse.json(await fetchTripStops(trip), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message ?? e) }, { status: 502 });
  }
}
