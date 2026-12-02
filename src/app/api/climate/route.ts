import { NextResponse } from "next/server";
import { isMock } from "@/lib/mock";
import { getClimate } from "@/lib/tado";
import type { ClimateResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Raumklima aus tado X (Server-Cache 15 min, Tagesbudget siehe config) */
export async function GET() {
  if (isMock()) {
    const body: ClimateResponse = {
      updatedAt: new Date().toISOString(),
      configured: true,
      rooms: [
        { id: 1, name: "Wohnzimmer", temperature: 21.4, target: 21, humidity: 48, heatingPower: 0 },
        { id: 2, name: "Büro", manual: true, temperature: 20.2, target: 22, humidity: 45, heatingPower: 60 },
        { id: 3, name: "Schlafzimmer", temperature: 17.8, target: 18, humidity: 55, heatingPower: 35 },
        { id: 4, name: "Küche", temperature: 19.6, target: undefined, humidity: 51, heatingPower: 0, note: "Fenster offen" },
      ],
    };
    return NextResponse.json(body);
  }
  try {
    return NextResponse.json(await getClimate());
  } catch (e) {
    const body: ClimateResponse = { updatedAt: new Date().toISOString(), configured: true, rooms: [], error: String((e as Error).message ?? e) };
    return NextResponse.json(body, { status: 502 });
  }
}
