import { NextResponse } from "next/server";
import { controlAll } from "@/lib/tado";
import { isMock } from "@/lib/mock";

export const dynamic = "force-dynamic";

/** POST /api/climate/all  { action: "off" | "resume" } – alle Räume */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { action?: unknown };
  if (body.action !== "off" && body.action !== "resume") {
    return NextResponse.json({ error: "Unbekannte Aktion" }, { status: 400 });
  }
  if (isMock()) return NextResponse.json({ ok: true, mock: true });
  try {
    await controlAll(body.action);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message ?? e) }, { status: 502 });
  }
}
