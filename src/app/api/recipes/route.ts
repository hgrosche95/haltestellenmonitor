import { NextResponse } from "next/server";
import { addRecipe, deleteRecipe, listRecipes } from "@/lib/recipes";

export const dynamic = "force-dynamic";

/** GET /api/recipes – alle gespeicherten Rezepte */
export async function GET() {
  return NextResponse.json({ recipes: await listRecipes() }, { headers: { "Cache-Control": "no-store" } });
}

/**
 * POST /api/recipes – Rezept speichern
 * { title, servings?, ingredients: string[] | string, steps: string[] | string, source? }
 * (als Text: eine Zeile pro Zutat bzw. Schritt)
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b.title !== "string") return NextResponse.json({ error: "Titel fehlt" }, { status: 400 });
  const lines = (v: unknown) =>
    Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(/\r?\n/) : [];
  const steps = lines(b.steps);
  if (!steps.filter((s) => s.trim()).length) return NextResponse.json({ error: "Mindestens ein Schritt" }, { status: 400 });
  const recipe = await addRecipe({
    title: b.title,
    servings: typeof b.servings === "string" ? b.servings : undefined,
    source: typeof b.source === "string" ? b.source : undefined,
    ingredients: lines(b.ingredients),
    steps,
  });
  return NextResponse.json({ recipe });
}

/** DELETE /api/recipes?id=… */
export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id fehlt" }, { status: 400 });
  await deleteRecipe(id);
  return NextResponse.json({ ok: true });
}
