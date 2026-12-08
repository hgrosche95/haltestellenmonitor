import { store } from "./store";

export interface Recipe {
  id: string;
  title: string;
  servings?: string;
  source?: string; // Link, falls importiert
  ingredients: string[];
  steps: string[];
  createdAt: string;
}

const KEY = "recipes:v1";
// Fallback ohne Redis (lokal): auf globalThis, weil im Dev-Modus jede Route ihr eigenes Modul hat
const mem = ((globalThis as { __recipes?: { list: Recipe[]; show: { id: string; at: string } | null } }).__recipes ??= {
  list: [],
  show: null,
});

export async function listRecipes(): Promise<Recipe[]> {
  const db = store();
  if (!db) return mem.list;
  return (await db.get<Recipe[]>(KEY)) ?? [];
}

async function save(list: Recipe[]) {
  const db = store();
  if (!db) {
    mem.list = list;
    return;
  }
  await db.set(KEY, list);
}

export async function addRecipe(r: Omit<Recipe, "id" | "createdAt">): Promise<Recipe> {
  const recipe: Recipe = {
    ...r,
    title: r.title.trim().slice(0, 120) || "Rezept",
    ingredients: r.ingredients.map((s) => s.trim()).filter(Boolean).slice(0, 80),
    steps: r.steps.map((s) => s.trim()).filter(Boolean).slice(0, 60),
    id: Math.random().toString(36).slice(2, 10),
    createdAt: new Date().toISOString(),
  };
  const list = await listRecipes();
  await save([recipe, ...list].slice(0, 100));
  return recipe;
}

export async function updateRecipe(id: string, r: Omit<Recipe, "id" | "createdAt">): Promise<Recipe | null> {
  const list = await listRecipes();
  const old = list.find((x) => x.id === id);
  if (!old) return null;
  const next: Recipe = {
    ...old,
    ...r,
    title: r.title.trim().slice(0, 120) || old.title,
    ingredients: r.ingredients.map((s) => s.trim()).filter(Boolean).slice(0, 80),
    steps: r.steps.map((s) => s.trim()).filter(Boolean).slice(0, 60),
  };
  await save(list.map((x) => (x.id === id ? next : x)));
  return next;
}

/** „Auf dem Tablet öffnen“: das Küchentablet fragt das regelmäßig ab */
const SHOW = "recipes:show";
export async function setShow(id: string) {
  const db = store();
  const v = { id, at: new Date().toISOString() };
  if (db) await db.set(SHOW, v, { ex: 3600 });
  else mem.show = v;
}
export async function getShow(): Promise<{ id: string; at: string } | null> {
  const db = store();
  return db ? ((await db.get<{ id: string; at: string }>(SHOW)) ?? null) : mem.show;
}

export async function deleteRecipe(id: string) {
  const list = await listRecipes();
  await save(list.filter((r) => r.id !== id));
}

/* ------------------------------------------------------------------ */
/* Import: schema.org/Recipe aus JSON-LD (Chefkoch & die meisten Seiten) */

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };

export function clean(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

function isRecipe(node: unknown): node is Record<string, unknown> {
  if (!node || typeof node !== "object") return false;
  const t = (node as Record<string, unknown>)["@type"];
  return t === "Recipe" || (Array.isArray(t) && t.includes("Recipe"));
}

function findRecipe(node: unknown): Record<string, unknown> | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipe(n);
      if (r) return r;
    }
    return null;
  }
  if (!node || typeof node !== "object") return null;
  if (isRecipe(node)) return node;
  const graph = (node as Record<string, unknown>)["@graph"];
  return graph ? findRecipe(graph) : null;
}

function instructions(x: unknown): string[] {
  if (!x) return [];
  if (typeof x === "string") {
    // ein langer Text: an Absätzen/Zeilen trennen
    return x
      .split(/\n+|(?<=\.)\s{2,}/)
      .map(clean)
      .filter(Boolean);
  }
  if (Array.isArray(x)) return x.flatMap(instructions);
  if (typeof x === "object") {
    const o = x as Record<string, unknown>;
    if (o.itemListElement) return instructions(o.itemListElement); // HowToSection
    if (typeof o.text === "string") return [clean(o.text)];
    if (typeof o.name === "string") return [clean(o.name)];
  }
  return [];
}

export function parseRecipeHtml(html: string, source?: string): Omit<Recipe, "id" | "createdAt"> | null {
  const blocks = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) ?? [];
  for (const block of blocks) {
    const json = block.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "");
    let data: unknown;
    try {
      data = JSON.parse(json);
    } catch {
      continue;
    }
    const r = findRecipe(data);
    if (!r) continue;
    const ingredients = (Array.isArray(r.recipeIngredient) ? r.recipeIngredient : []).map((s) => clean(String(s)));
    const steps = instructions(r.recipeInstructions);
    if (!steps.length && !ingredients.length) continue;
    const y = r.recipeYield;
    return {
      title: clean(String(r.name ?? "Rezept")),
      servings: y ? clean(Array.isArray(y) ? String(y[0]) : String(y)) : undefined,
      source,
      ingredients,
      steps,
    };
  }
  return null;
}

/** Nur öffentliche http(s)-Adressen (kein localhost / interne IPs) */
export function safeUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return null;
    if (/^(\d+\.){3}\d+$/.test(h) || h.includes(":")) return null; // IP-Literale
    return u;
  } catch {
    return null;
  }
}

export { findDurations } from "./durations";
