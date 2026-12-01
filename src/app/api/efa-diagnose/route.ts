import { NextResponse } from "next/server";
import { EFA_BASE_URL } from "@/config";

export const dynamic = "force-dynamic";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * GET /api/efa-diagnose?id=de:05111:18044
 * Testet mehrere Parameter-Varianten der EFA-Abfrage und fasst die Antworten zusammen.
 */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "de:05111:18044";
  const base = { outputFormat: "rapidJSON", language: "de", type_dm: "stop", name_dm: id, limit: "6" };
  const variants: Record<string, Record<string, string>> = {
    minimal: { mode: "direct" },
    realtime: { mode: "direct", useRealtime: "1" },
    allStops: { mode: "direct", useRealtime: "1", useAllStops: "1" },
    stopSeq: { mode: "direct", useRealtime: "1", includeCompleteStopSeq: "1" },
    full: { mode: "direct", useRealtime: "1", useAllStops: "1", includeCompleteStopSeq: "1" },
    coord: { mode: "direct", useRealtime: "1", coordOutputFormat: "WGS84[dd.ddddd]" },
  };
  const out: Record<string, unknown> = {};
  for (const [name, extra] of Object.entries(variants)) {
    try {
      const res = await fetch(`${EFA_BASE_URL}/XML_DM_REQUEST?${new URLSearchParams({ ...base, ...extra })}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      const text = await res.text();
      let j: any = null;
      try { j = JSON.parse(text); } catch { /* kein JSON */ }
      out[name] = j
        ? {
            status: res.status,
            keys: Object.keys(j),
            locations: j.locations?.map((l: any) => `${l.id} ${l.name} ${l.type}`),
            stopEvents: j.stopEvents?.length ?? 0,
            sample: j.stopEvents?.slice(0, 3).map((e: any) => ({
              line: e.transportation?.number,
              dest: e.transportation?.destination?.name,
              planned: e.departureTimePlanned,
              est: e.departureTimeEstimated,
              onward: e.onwardLocations?.slice(0, 5).map((l: any) => l.name),
            })),
            systemMessages: j.systemMessages,
          }
        : { status: res.status, body: text.slice(0, 500) };
    } catch (e) {
      out[name] = { error: String((e as Error).message ?? e) };
    }
  }
  return NextResponse.json(out);
}
