"use client";

/**
 * Handy-Küche (/handy): Rezepte sammeln und daraus einkaufen.
 * Rezepte kommen per Teilen (Link oder Text), Link, eingefügtem Text oder Eintippen herein.
 * Beim Rezept hakt man ab, was schon da ist; der Rest geht per Kopieren/Teilen in die Notizen-App.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Recipe } from "@/lib/recipes";
import { findUrl, parseRecipeText, shoppingText, type RecipeDraft } from "@/lib/recipeText";

type View =
  | { kind: "list" }
  | { kind: "recipe"; id: string; fresh?: boolean }
  | { kind: "add" }
  | { kind: "edit"; draft: RecipeDraft; id?: string; note?: string };

export interface Shared {
  title?: string;
  text?: string;
  url?: string;
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json" }, cache: "no-store" });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(j.error ?? `Fehler ${res.status}`), { status: res.status });
  return j as T;
}

const host = (u?: string) => {
  try {
    return u ? new URL(u).hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
};

export function Handy({ shared }: { shared?: Shared | null }) {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [view, setView] = useState<View>({ kind: "list" });
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");

  const load = useCallback(() => call<{ recipes: Recipe[] }>("/api/recipes").then((j) => setRecipes(j.recipes)), []);
  useEffect(() => {
    load().catch(() => setRecipes([]));
  }, [load]);

  // App-Hülle für „Zum Startbildschirm“ und das Teilen-Menü
  useEffect(() => {
    navigator.serviceWorker?.register("/handy-sw.js", { scope: "/handy" }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(id);
  }, [toast]);

  // Zurück-Taste des Handys: eine Ebene zurück statt App schließen
  // (nur ein Eintrag pro Ausflug aus der Liste, damit „Zurück“ nie doppelt nötig ist)
  const inList = view.kind === "list";
  useEffect(() => {
    if (inList) return;
    history.pushState({ ...history.state, h: 1 }, "");
    const back = () => setView({ kind: "list" });
    addEventListener("popstate", back);
    return () => {
      removeEventListener("popstate", back);
      if (history.state?.h) history.back();
    };
  }, [inList]);

  const importUrl = useCallback(
    async (url: string, text = "", title = "") => {
      setBusy("Rezept wird geholt …");
      try {
        const { recipe } = await call<{ recipe: Recipe }>("/api/recipes/import", { method: "POST", body: JSON.stringify({ url }) });
        await load();
        setView({ kind: "recipe", id: recipe.id, fresh: true });
      } catch (e) {
        // keine Rezeptdaten auf der Seite (z. B. Instagram): Text nutzen oder nur den Link speichern
        const draft = parseRecipeText(text.replace(url, ""), title);
        setView({
          kind: "edit",
          draft: { ...draft, title: draft.title === "Rezept" ? title || host(url) : draft.title, source: url },
          note: `${(e as Error).message} Ergänze, was fehlt – oder speichere nur den Link.`,
        });
      } finally {
        setBusy("");
      }
    },
    [load],
  );

  // geteilt aus einer anderen App
  useEffect(() => {
    if (!shared) return;
    const text = [shared.text, shared.url].filter(Boolean).join("\n");
    const url = shared.url || findUrl(text);
    history.replaceState(null, "", "/handy");
    if (url) importUrl(url, text, shared.title ?? "");
    else if (text.trim()) setView({ kind: "edit", draft: parseRecipeText(text, shared.title ?? ""), note: "Aus dem geteilten Text erkannt – bitte kurz prüfen." });
  }, [shared, importUrl]);

  const save = async (draft: RecipeDraft, id?: string) => {
    setBusy("Speichere …");
    try {
      const { recipe } = await call<{ recipe: Recipe }>(id ? `/api/recipes?id=${encodeURIComponent(id)}` : "/api/recipes", {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(draft),
      });
      await load();
      setView({ kind: "recipe", id: recipe.id, fresh: !id });
    } catch (e) {
      setToast((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const current = view.kind === "recipe" ? recipes?.find((r) => r.id === view.id) : undefined;

  return (
    <div className="h-root">
      <div className="h-blobs" aria-hidden />
      <div className="h-page">
        {view.kind === "list" && (
          <ListView
            recipes={recipes}
            onOpen={(r) => setView({ kind: "recipe", id: r.id })}
            onAdd={() => setView({ kind: "add" })}
          />
        )}
        {view.kind === "add" && (
          <AddView
            onBack={() => setView({ kind: "list" })}
            onUrl={(u) => importUrl(u)}
            onText={(t) => {
              const url = findUrl(t);
              if (url && t.replace(url, "").trim().length < 20) importUrl(url, t);
              else setView({ kind: "edit", draft: { ...parseRecipeText(t), source: url ?? undefined }, note: "Erkannt – bitte kurz prüfen." });
            }}
            onManual={() => setView({ kind: "edit", draft: { title: "", ingredients: [], steps: [] } })}
          />
        )}
        {view.kind === "edit" && (
          <EditView
            key={view.id ?? "new"}
            draft={view.draft}
            note={view.note}
            isNew={!view.id}
            onBack={() => setView(view.id ? { kind: "recipe", id: view.id } : { kind: "list" })}
            onSave={(d) => save(d, view.id)}
          />
        )}
        {view.kind === "recipe" && current && (
          <RecipeView
            r={current}
            fresh={view.fresh}
            onBack={() => setView({ kind: "list" })}
            onEdit={() =>
              setView({
                kind: "edit",
                id: current.id,
                draft: { title: current.title, servings: current.servings, source: current.source, ingredients: current.ingredients, steps: current.steps },
              })
            }
            onDelete={async () => {
              if (!confirm(`„${current.title}“ löschen? Es verschwindet auch vom Küchentablet.`)) return;
              await call(`/api/recipes?id=${encodeURIComponent(current.id)}`, { method: "DELETE" }).catch(() => {});
              await load();
              setView({ kind: "list" });
            }}
            toast={setToast}
          />
        )}
        {view.kind === "recipe" && !current && <p className="h-empty">{recipes ? "Rezept nicht gefunden." : "Lade …"}</p>}
      </div>
      {busy && (
        <div className="h-busy" role="status">
          <span className="h-spin" aria-hidden />
          {busy}
        </div>
      )}
      {toast && (
        <div className="h-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

/* ---------------- Liste ---------------- */

function ListView({ recipes, onOpen, onAdd }: { recipes: Recipe[] | null; onOpen: (r: Recipe) => void; onAdd: () => void }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (recipes ?? []).filter((r) => !s || r.title.toLowerCase().includes(s) || r.ingredients.some((i) => i.toLowerCase().includes(s)));
  }, [recipes, q]);

  return (
    <>
      <header className="h-head">
        <h1>Küche</h1>
        <span>{recipes ? `${recipes.length} ${recipes.length === 1 ? "Rezept" : "Rezepte"} · auch auf dem Tablet` : "Lade …"}</span>
      </header>
      <button type="button" className="h-primary h-add" onClick={onAdd}>
        <span aria-hidden>+</span> Rezept hinzufügen
      </button>
      {(recipes?.length ?? 0) > 4 && (
        <input className="h-input h-search" type="search" placeholder="Suchen – Name oder Zutat" value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      <div className="h-list">
        {shown.map((r) => (
          <button type="button" key={r.id} className="h-card h-item" onClick={() => onOpen(r)}>
            <b>{r.title}</b>
            <small>
              {[r.ingredients.length ? `${r.ingredients.length} ${r.ingredients.length === 1 ? "Zutat" : "Zutaten"}` : null, r.servings, host(r.source)].filter(Boolean).join(" · ")}
            </small>
          </button>
        ))}
        {recipes && !recipes.length && (
          <div className="h-card h-help">
            <b>Noch keine Rezepte</b>
            <p>Am einfachsten: In Chrome, Chefkoch oder Instagram auf „Teilen“ tippen und „Küche“ wählen.</p>
          </div>
        )}
      </div>
    </>
  );
}

/* ---------------- Hinzufügen ---------------- */

function AddView({ onBack, onUrl, onText, onManual }: { onBack: () => void; onUrl: (u: string) => void; onText: (t: string) => void; onManual: () => void }) {
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [err, setErr] = useState("");

  const paste = async () => {
    try {
      const t = (await navigator.clipboard.readText()).trim();
      if (!t) return setErr("Die Zwischenablage ist leer.");
      const u = findUrl(t);
      if (u && t.replace(u, "").trim().length < 20) onUrl(u);
      else setText(t);
    } catch {
      setErr("Kein Zugriff auf die Zwischenablage – lange ins Feld tippen und „Einfügen“ wählen.");
    }
  };

  return (
    <>
      <BackBar onBack={onBack} title="Rezept hinzufügen" />
      <button type="button" className="h-primary" onClick={paste}>
        Aus der Zwischenablage einfügen
      </button>
      {err && <p className="h-err">{err}</p>}

      <section className="h-card h-sec">
        <h2>Link</h2>
        <p>Chefkoch, Lecker, Kitchen Stories und die meisten Rezeptseiten werden komplett übernommen.</p>
        <form
          className="h-row"
          onSubmit={(e) => {
            e.preventDefault();
            const u = findUrl(url) ?? (url.trim() ? `https://${url.trim()}` : "");
            if (u) onUrl(u);
          }}
        >
          <input className="h-input" inputMode="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button type="submit" className="h-dark" disabled={!url.trim()}>
            Holen
          </button>
        </form>
      </section>

      <section className="h-card h-sec">
        <h2>Text</h2>
        <p>Aus WhatsApp, einer Notiz oder von einem Foto: in Google Lens „Text kopieren“ und hier einfügen.</p>
        <textarea className="h-input h-area" rows={6} placeholder={"Linsen-Dal\nZutaten:\n250 g rote Linsen\n…\nZubereitung:\n…"} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="button" className="h-dark h-wide" disabled={!text.trim()} onClick={() => onText(text)}>
          Rezept erkennen
        </button>
      </section>

      <button type="button" className="h-ghost h-wide" onClick={onManual}>
        Selbst eintippen
      </button>
    </>
  );
}

/* ---------------- Bearbeiten ---------------- */

function EditView({
  draft,
  note,
  isNew,
  onBack,
  onSave,
}: {
  draft: RecipeDraft;
  note?: string;
  isNew: boolean;
  onBack: () => void;
  onSave: (d: RecipeDraft) => void;
}) {
  const [title, setTitle] = useState(draft.title);
  const [servings, setServings] = useState(draft.servings ?? "");
  const [ing, setIng] = useState(draft.ingredients.join("\n"));
  const [steps, setSteps] = useState(draft.steps.filter((s) => s !== "Anleitung im Link").join("\n"));
  const [source, setSource] = useState(draft.source ?? "");
  const split = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
  const empty = !split(ing).length && !split(steps).length;

  return (
    <>
      <BackBar onBack={onBack} title={isNew ? "Neues Rezept" : "Rezept bearbeiten"} />
      {note && <p className="h-note">{note}</p>}
      <form
        className="h-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ title, servings, source: source.trim() || undefined, ingredients: split(ing), steps: split(steps) });
        }}
      >
        <label>
          Name
          <input className="h-input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Linsen-Dal" />
        </label>
        <label>
          Portionen
          <input className="h-input" value={servings} onChange={(e) => setServings(e.target.value)} placeholder="z. B. 4 Portionen" />
        </label>
        <label>
          Zutaten <small>eine pro Zeile</small>
          <textarea className="h-input h-area" rows={7} value={ing} onChange={(e) => setIng(e.target.value)} />
        </label>
        <label>
          Zubereitung <small>ein Schritt pro Zeile</small>
          <textarea className="h-input h-area" rows={7} value={steps} onChange={(e) => setSteps(e.target.value)} />
        </label>
        <label>
          Link <small>optional</small>
          <input className="h-input" inputMode="url" value={source} onChange={(e) => setSource(e.target.value)} placeholder="https://…" />
        </label>
        <button type="submit" className="h-primary" disabled={!title.trim() || (empty && !source.trim())}>
          {empty && source.trim() ? "Nur den Link speichern" : "Speichern"}
        </button>
      </form>
    </>
  );
}

/* ---------------- Rezept & Einkaufen ---------------- */

function RecipeView({
  r,
  fresh,
  onBack,
  onEdit,
  onDelete,
  toast,
}: {
  r: Recipe;
  fresh?: boolean;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  toast: (t: string) => void;
}) {
  // was schon da ist, merkt sich jedes Handy für sich
  const key = `handy:have:${r.id}`;
  const [have, setHave] = useState<Set<number>>(new Set());
  useEffect(() => {
    try {
      setHave(new Set(JSON.parse(localStorage.getItem(key) ?? "[]")));
    } catch {
      setHave(new Set());
    }
  }, [key]);
  const toggle = (i: number) =>
    setHave((h) => {
      const n = new Set(h);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      localStorage.setItem(key, JSON.stringify([...n]));
      return n;
    });

  const missing = r.ingredients.filter((_, i) => !have.has(i));
  const text = shoppingText(missing);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${missing.length} ${missing.length === 1 ? "Zutat" : "Zutaten"} kopiert – in eure Notiz einfügen`);
    } catch {
      toast("Kopieren ging nicht – bitte „Teilen“ nehmen");
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ text });
      } catch {
        /* abgebrochen */
      }
    } else copy();
  };
  const showOnTablet = async () => {
    try {
      await call("/api/recipes/show", { method: "POST", body: JSON.stringify({ id: r.id }) });
      toast("Das Küchentablet öffnet das Rezept gleich");
    } catch {
      toast("Tablet nicht erreicht – nochmal versuchen");
    }
  };

  return (
    <>
      <BackBar onBack={onBack} title="Rezepte" />
      {fresh && (
        <p className="h-saved">
          <span aria-hidden>✓</span> Gespeichert – liegt jetzt auch auf dem Küchentablet
        </p>
      )}
      <header className="h-rhead">
        <h1>{r.title}</h1>
        <span>
          {[r.servings, r.ingredients.length ? `${r.ingredients.length} ${r.ingredients.length === 1 ? "Zutat" : "Zutaten"}` : null, r.steps.length ? `${r.steps.length} ${r.steps.length === 1 ? "Schritt" : "Schritte"}` : null].filter(Boolean).join(" · ")}
        </span>
        {r.source && (
          <a href={r.source} target="_blank" rel="noreferrer">
            Original auf {host(r.source)} öffnen
          </a>
        )}
      </header>

      {r.ingredients.length > 0 && (
        <section className="h-card h-sec">
          <h2>Einkaufen</h2>
          <p>Antippen, was ihr schon da habt.</p>
          <ul className="h-ing">
            {r.ingredients.map((x, i) => (
              <li key={i}>
                <button type="button" className={have.has(i) ? "have" : ""} onClick={() => toggle(i)} aria-pressed={have.has(i)}>
                  <span className="h-box" aria-hidden>
                    {have.has(i) && (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12l5 5 9-10" />
                      </svg>
                    )}
                  </span>
                  <span>{x}</span>
                  {have.has(i) && <em>da</em>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.steps.length > 0 && (
        <section className="h-card h-sec">
          <h2>Zubereitung</h2>
          <ol className="h-steps">
            {r.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </section>
      )}

      <div className="h-actions">
        <button type="button" className="h-ghost" onClick={showOnTablet}>
          Auf dem Küchentablet öffnen
        </button>
        <div className="h-row">
          <button type="button" className="h-ghost" onClick={onEdit}>
            Bearbeiten
          </button>
          <button type="button" className="h-ghost h-danger" onClick={onDelete}>
            Löschen
          </button>
        </div>
      </div>

      {r.ingredients.length > 0 && (
        <div className="h-dock">
          <span>
            <b>{missing.length ? `${missing.length} fehlen` : "Alles da"}</b>
            <small>{missing.length ? "für eure Einkaufsnotiz" : "nichts zu kaufen"}</small>
          </span>
          <button type="button" className="h-ghost" onClick={copy} disabled={!missing.length}>
            Kopieren
          </button>
          <button type="button" className="h-dark" onClick={share} disabled={!missing.length}>
            Teilen
          </button>
        </div>
      )}
    </>
  );
}

function BackBar({ onBack, title }: { onBack: () => void; title: string }) {
  return (
    <div className="h-back">
      <button type="button" onClick={() => history.back()} onKeyDown={(e) => e.key === "Escape" && onBack()} aria-label="Zurück">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </button>
      <span>{title}</span>
    </div>
  );
}
