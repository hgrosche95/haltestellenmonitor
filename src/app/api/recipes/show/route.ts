import { NextResponse } from "next/server";
import { getShow, setShow } from "@/lib/recipes";

export const dynamic = "force-dynamic";

/** GET: welches Rezept das Küchentablet zeigen soll ({ id, at } oder null) */
export async function GET() {
  return NextResponse.json({ show: await getShow() }, { headers: { "Cache-Control": "no-store" } });
}

/** POST { id }: Rezept auf dem Küchentablet öffnen */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { id?: unknown } | null;
  if (typeof b?.id !== "string" || !b.id) return NextResponse.json({ error: "id fehlt" }, { status: 400 });
  await setShow(b.id);
  return NextResponse.json({ ok: true });
}
