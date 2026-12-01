import { NextResponse } from "next/server";
import { STOPS, resolveStop } from "@/config";
import { buildBoard, fetchRaw } from "@/lib/efa";
import { isMock, mockDepartures } from "@/lib/mock";
import type { DeparturesResponse, StopBoard } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * GET /api/departures          -> gefilterte Abfahrten aller Haltestellen
 * GET /api/departures?debug=1  -> zusätzlich ungefilterte Rohliste (zum Einstellen der Filter)
 */
export async function GET(req: Request) {
  if (isMock()) return NextResponse.json(mockDepartures());
  const debug = new URL(req.url).searchParams.get("debug") === "1";

  const stops = await Promise.all(
    STOPS.map(async (configured): Promise<StopBoard & { debug?: unknown }> => {
      const stop = resolveStop(configured);
      try {
        const raw = await fetchRaw(stop);
        const board = buildBoard(stop, raw);
        if (!debug) return board;
        const unfiltered = buildBoard({ ...stop, lines: undefined, via: undefined, notVia: undefined, platforms: undefined, destinations: undefined, modes: undefined, walkMinutes: 0, maxItems: 40 }, raw);
        return {
          ...board,
          debug: {
            locations: raw?.locations?.map((l: { id?: string; name?: string }) => ({ id: l.id, name: l.name })),
            allDepartures: unfiltered.departures.map((d) => `${d.line} → ${d.destination} (${d.platform ?? "?"})`),
            firstEventOnward: raw?.stopEvents?.[0]?.onwardLocations?.map((l: { name?: string }) => l.name),
          },
        };
      } catch (e) {
        return { label: stop.label, subtitle: stop.subtitle, walkMinutes: stop.walkMinutes, maxItems: stop.maxItems ?? 5, extended: stop.extended, departures: [], notices: [], error: String((e as Error).message ?? e) };
      }
    }),
  );

  const body: DeparturesResponse = { updatedAt: new Date().toISOString(), stops };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
