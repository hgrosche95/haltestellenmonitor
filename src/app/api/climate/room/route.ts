import { NextResponse } from "next/server";
import { controlRoom, type RoomAction } from "@/lib/tado";
import { isMock } from "@/lib/mock";

export const dynamic = "force-dynamic";

/**
 * POST /api/climate/room
 * { id, action: "set", temperature } | { id, action: "off" } | { id, action: "resume" }
 */
export async function POST(req: Request) {
  let body: { id?: unknown; action?: unknown; temperature?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ungültige Anfrage" }, { status: 400 });
  }
  const id = Number(body.id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Raum-ID fehlt" }, { status: 400 });

  let action: RoomAction;
  if (body.action === "set") {
    const t = Number(body.temperature);
    if (!Number.isFinite(t) || t < 5 || t > 25) return NextResponse.json({ error: "Temperatur 5–25 °C" }, { status: 400 });
    action = { action: "set", temperature: t };
  } else if (body.action === "off") action = { action: "off" };
  else if (body.action === "resume") action = { action: "resume" };
  else return NextResponse.json({ error: "Unbekannte Aktion" }, { status: 400 });

  if (isMock()) return NextResponse.json({ ok: true, mock: true });
  try {
    await controlRoom(id, action);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message ?? e) }, { status: 502 });
  }
}
