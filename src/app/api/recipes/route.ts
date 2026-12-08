import { NextResponse } from "next/server";
import { addRecipe, deleteRecipe, listRecipes, updateRecipe } from "@/lib/recipes";

export const dynamic = "force-dynamic";

/** GET /api/recipes – alle gespeicherten Rezepte */
export async function GET() {
  return NextResponse.json({ recipes: await listRecipes() }, { headers: { "Cache-Control": "no-store" } });
}

const lines = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(/\r?\n/) : []);

/** prüft die Felder (gleich für Anlegen und Ändern) */
function body(b: Record<string, unknown> | null) {
  if (!b || typeof b.title !== "string" || !b.title.trim()) return { error: "Titel fehlt" } as const;
  const source = typeof b.source === "string" && /^https?:\/\//.test(b.source) ? b.source : undefined;
  const steps = lines(b.steps).filter((s) => s.trim());
  const ingredients = lines(b.ingredients);
  // nur ein Link (z. B. Instagram) ist auch ok – die Anleitung steht dann dort
  if (!steps.length && !ingredients.some((s) => s.trim()) && !source) {
    return { error: "Bitte Zutaten oder Schritte eintragen" } as const;
  }
  return {
    data: {
      title: b.title,
      servings: typeof b.servings === "string" && b.servings.trim() ? b.servings.trim() : undefined,
      source,
      ingredients,
      steps: steps.length ? steps : source ? ["Anleitung im Link"] : [],
    },
  } as const;
}

/**
 * POST /api/recipes – Rezept speichern
 * { title, servings?, ingredients: string[] | string, steps: string[] | string, source? }
 * (als Text: eine Zeile pro Zutat bzw. Schritt)
 */
export async function POST(req: Request) {
  const r = body((await req.json().catch(() => null)) as Record<string, unknown> | null);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ recipe: await addRecipe(r.data) });
}

/** PUT /api/recipes?id=… – Rezept ändern (gleiche Felder wie POST) */
export async function PUT(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id fehlt" }, { status: 400 });
  const r = body((await req.json().catch(() => null)) as Record<string, unknown> | null);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const recipe = await updateRecipe(id, r.data);
  return recipe ? NextResponse.json({ recipe }) : NextResponse.json({ error: "Rezept nicht gefunden" }, { status: 404 });
}

/** DELETE /api/recipes?id=… */
export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id fehlt" }, { status: 400 });
  await deleteRecipe(id);
  return NextResponse.json({ ok: true });
}
