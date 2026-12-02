import { NextResponse } from "next/server";
import { isMock } from "@/lib/mock";
import type { ClimateResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Raumklima (tado). Vorerst nur Beispieldaten – die echte tado-Anbindung
 * (Device-Code-Login, max. ~100 Abfragen/Tag ohne Abo) folgt.
 */
export async function GET() {
  if (isMock()) {
    const body: ClimateResponse = {
      updatedAt: new Date().toISOString(),
      configured: true,
      presence: "HOME",
      rooms: [
        { name: "Wohnzimmer", temperature: 21.4, target: 21, humidity: 48, heatingPower: 0 },
        { name: "Schlafzimmer", temperature: 17.8, target: 18, humidity: 55, heatingPower: 35 },
        { name: "Bad", temperature: 20.2, target: 23, humidity: 63, heatingPower: 80 },
        { name: "Küche", temperature: 19.6, target: undefined, humidity: 51, heatingPower: 0, note: "Fenster offen" },
      ],
    };
    return NextResponse.json(body);
  }
  const body: ClimateResponse = { updatedAt: new Date().toISOString(), configured: false, rooms: [] };
  return NextResponse.json(body);
}
