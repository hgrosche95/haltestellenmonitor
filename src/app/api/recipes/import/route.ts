import { NextResponse } from "next/server";
import { addRecipe, parseRecipeHtml, safeUrl } from "@/lib/recipes";

export const dynamic = "force-dynamic";

/** POST /api/recipes/import { url } – liest ein Rezept von einer Webseite (schema.org/Recipe) */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { url?: unknown } | null;
  const url = typeof b?.url === "string" ? safeUrl(b.url) : null;
  if (!url) return NextResponse.json({ error: "Bitte einen gültigen Link (https://…) angeben" }, { status: 400 });

  let html: string;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Mobile Safari/537.36",
        "Accept-Language": "de-DE,de;q=0.9",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return NextResponse.json({ error: `Seite antwortet mit ${res.status}` }, { status: 502 });
    html = (await res.text()).slice(0, 3_000_000);
  } catch {
    return NextResponse.json({ error: "Seite nicht erreichbar" }, { status: 502 });
  }

  const parsed = parseRecipeHtml(html, url.toString());
  if (!parsed) {
    return NextResponse.json(
      { error: "Auf der Seite habe ich kein Rezept gefunden. Du kannst es stattdessen eintippen." },
      { status: 422 },
    );
  }
  const recipe = await addRecipe(parsed);
  return NextResponse.json({ recipe });
}
