import { NextResponse } from "next/server";
import { findStops } from "@/lib/efa";

export const dynamic = "force-dynamic";

/** GET /api/stopfinder?q=Düsseldorf Münsterplatz -> Haltestellen-IDs für die config */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q");
  if (!q) return NextResponse.json({ error: "Parameter q fehlt" }, { status: 400 });
  try {
    return NextResponse.json(await findStops(q));
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message ?? e) }, { status: 502 });
  }
}
