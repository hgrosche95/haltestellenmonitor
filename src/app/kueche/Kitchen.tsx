"use client";

/**
 * Küchenleiste – für ein breites Display (z. B. 12,3" 1920×720) in der Theke.
 * Links 2 Timer, Mitte Rezept Schritt für Schritt, rechts Uhr, nächste 701, Musik.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { HERO } from "@/config";
import type { ClimateResponse, ClimateRoom, DeparturesResponse } from "@/lib/types";
import type { Recipe } from "@/lib/recipes";
import { findDurations } from "@/lib/durations";
import { useSmartHome, type SmartHome } from "../smarthome";
import { useDeployReload } from "../useDeployReload";

/* ------------------------------------------------------------------ */
/* Timer                                                               */

interface Timer {
  label: string;
  total: number; // Sekunden
  endsAt: number | null; // läuft, wenn gesetzt
  left: number; // Restzeit, wenn pausiert
}

const EMPTY: Timer = { label: "", total: 0, endsAt: null, left: 0 };
const PRESETS = [3, 5, 6, 10, 15, 20];
const STORE_KEY = "kueche:timers";

function remaining(t: Timer, now: number) {
  return t.endsAt ? Math.ceil((t.endsAt - now) / 1000) : t.left;
}

function fmt(secs: number) {
  const s = Math.max(0, Math.abs(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

function useTimers() {
  const [timers, setTimers] = useState<Timer[]>([EMPTY, EMPTY]);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) setTimers(JSON.parse(raw));
    } catch {
      /* egal */
    }
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(timers));
    } catch {
      /* egal */
    }
  }, [timers]);

  const update = useCallback((i: number, fn: (t: Timer) => Timer) => {
    setTimers((list) => list.map((t, j) => (j === i ? fn(t) : t)));
  }, []);

  /** Startet eine Zeit im ersten freien Timer (oder im ersten, falls beide laufen) */
  const startFree = useCallback((seconds: number, label: string) => {
    setTimers((list) => {
      const now = Date.now();
      let i = list.findIndex((t) => !t.endsAt && t.left <= 0);
      if (i < 0) i = list.findIndex((t) => !t.endsAt);
      if (i < 0) i = 0;
      return list.map((t, j) => (j === i ? { label, total: seconds, endsAt: now + seconds * 1000, left: seconds } : t));
    });
  }, []);

  return { timers, update, startFree };
}

/** Piepen, solange ein Timer abgelaufen ist */
function useAlarm(ringing: boolean) {
  const ctx = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!ringing) return;
    const beep = () => {
      try {
        ctx.current ??= new AudioContext();
        const ac = ctx.current;
        if (ac.state === "suspended") void ac.resume();
        for (let k = 0; k < 3; k++) {
          const o = ac.createOscillator();
          const g = ac.createGain();
          o.frequency.value = 880;
          o.type = "square";
          const t0 = ac.currentTime + k * 0.22;
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
          o.connect(g).connect(ac.destination);
          o.start(t0);
          o.stop(t0 + 0.18);
        }
      } catch {
        /* kein Audio */
      }
    };
    beep();
    const id = setInterval(beep, 1500);
    return () => clearInterval(id);
  }, [ringing]);
}

function TimerCard({ t, i, now, update }: { t: Timer; i: number; now: number; update: ReturnType<typeof useTimers>["update"] }) {
  const left = remaining(t, now);
  const running = t.endsAt !== null;
  const done = running && left <= 0;
  const idle = !running && t.left <= 0;
  const progress = t.total ? Math.min(1, Math.max(0, 1 - left / t.total)) : 0;

  const add = (secs: number) =>
    update(i, (x) => {
      if (x.endsAt) return { ...x, endsAt: Math.max(Date.now(), x.endsAt) + secs * 1000, total: x.total + secs };
      const l = Math.max(0, x.left + secs);
      return { ...x, left: l, total: Math.max(x.total, l) };
    });

  return (
    <div className={`k-timer${done ? " ring" : ""}${running && !done ? " run" : ""}`} onClick={done ? () => update(i, () => EMPTY) : undefined}>
      <div className="k-timer-bar" style={{ width: `${progress * 100}%` }} />
      <div className="k-timer-head">
        <span>{t.label || `Timer ${i + 1}`}</span>
        {!idle && !done && (
          <button className="k-x" onClick={() => update(i, () => EMPTY)} aria-label="Zurücksetzen">
            ✕
          </button>
        )}
      </div>
      {done ? (
        <div className="k-timer-done">
          <b>Fertig!</b>
          <span>Tippen zum Ausschalten · +{fmt(-left)}</span>
        </div>
      ) : idle ? (
        <div className="k-presets">
          {PRESETS.map((m) => (
            <button key={m} onClick={() => update(i, () => ({ label: "", total: m * 60, endsAt: Date.now() + m * 60_000, left: m * 60 }))}>
              {m}
              <small>min</small>
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="k-time">{fmt(left)}</div>
          <div className="k-timer-actions">
            <button onClick={() => add(-30)}>−30 s</button>
            <button
              className="main"
              onClick={() =>
                update(i, (x) => (x.endsAt ? { ...x, endsAt: null, left: remaining(x, Date.now()) } : { ...x, endsAt: Date.now() + x.left * 1000 }))
              }
            >
              {running ? "Pause" : "Weiter"}
            </button>
            <button onClick={() => add(30)}>+30 s</button>
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Rezepte                                                             */

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json" }, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Fehler ${res.status}`);
  return data as T;
}

function RecipeList({ recipes, onOpen, onNew, onDelete }: { recipes: Recipe[]; onOpen: (r: Recipe) => void; onNew: () => void; onDelete: (r: Recipe) => void }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <div className="k-list">
      <div className="k-list-head">
        <h2>Rezepte</h2>
        <button className="k-btn primary" onClick={onNew}>
          + Neues Rezept
        </button>
      </div>
      {recipes.length === 0 ? (
        <p className="k-muted">Noch keine Rezepte. Tippe eins ein oder füge einen Link (z. B. von Chefkoch) ein.</p>
      ) : (
        <div className="k-cards">
          {recipes.map((r) => (
            <div key={r.id} className="k-card" onClick={() => onOpen(r)}>
              <b>{r.title}</b>
              <span>
                {r.steps.length} {r.steps.length === 1 ? "Schritt" : "Schritte"}{r.servings ? ` · ${r.servings}` : ""}
                {r.source ? ` · ${new URL(r.source).hostname.replace(/^www\./, "")}` : ""}
              </span>
              <button
                className={`k-del${confirm === r.id ? " warn" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirm === r.id) onDelete(r);
                  else {
                    setConfirm(r.id);
                    setTimeout(() => setConfirm(null), 3000);
                  }
                }}
              >
                {confirm === r.id ? "Löschen?" : "✕"}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RecipeForm({ onSaved, onCancel }: { onSaved: (r: Recipe) => void; onCancel: () => void }) {
  const [mode, setMode] = useState<"link" | "text">("link");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [servings, setServings] = useState("");
  const [ingredients, setIngredients] = useState("");
  const [steps, setSteps] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { recipe } =
        mode === "link"
          ? await api<{ recipe: Recipe }>("/api/recipes/import", { method: "POST", body: JSON.stringify({ url }) })
          : await api<{ recipe: Recipe }>("/api/recipes", { method: "POST", body: JSON.stringify({ title, servings, ingredients, steps }) });
      onSaved(recipe);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="k-form">
      <div className="k-list-head">
        <div className="k-seg">
          <button className={mode === "link" ? "on" : ""} onClick={() => setMode("link")}>
            Von Webseite
          </button>
          <button className={mode === "text" ? "on" : ""} onClick={() => setMode("text")}>
            Selbst eintippen
          </button>
        </div>
        <button className="k-btn" onClick={onCancel}>
          Abbrechen
        </button>
      </div>
      {mode === "link" ? (
        <div className="k-form-body">
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.chefkoch.de/rezepte/…" inputMode="url" />
          <p className="k-muted">Funktioniert mit den meisten Rezeptseiten (Chefkoch, Lecker, EatSmarter, Blogs …).</p>
        </div>
      ) : (
        <div className="k-form-body grid">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titel, z. B. Linsencurry" />
          <input value={servings} onChange={(e) => setServings(e.target.value)} placeholder="Portionen (optional)" />
          <textarea value={ingredients} onChange={(e) => setIngredients(e.target.value)} placeholder={"Zutaten – eine pro Zeile\n200 g Linsen\n1 Dose Kokosmilch"} />
          <textarea value={steps} onChange={(e) => setSteps(e.target.value)} placeholder={"Schritte – einer pro Zeile\nZwiebeln 5 Minuten anbraten\nLinsen dazu, 20 Minuten köcheln"} />
        </div>
      )}
      {error && <p className="k-error">{error}</p>}
      <button className="k-btn primary big" disabled={busy || (mode === "link" ? !url.trim() : !title.trim() || !steps.trim())} onClick={submit}>
        {busy ? "Lese Rezept …" : mode === "link" ? "Rezept holen" : "Speichern"}
      </button>
    </div>
  );
}

function RecipeView({ r, onClose, startTimer }: { r: Recipe; onClose: () => void; startTimer: (s: number, label: string) => void }) {
  const [step, setStep] = useState(-1); // -1 = Zutaten
  const total = r.steps.length;
  const text = step < 0 ? null : r.steps[step];
  const durations = text ? findDurations(text) : [];
  const touch = useRef<number | null>(null);

  const go = (d: number) => setStep((s) => Math.min(total - 1, Math.max(-1, s + d)));

  return (
    <div
      className="k-recipe"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touch.current === null) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        if (Math.abs(dx) > 70) go(dx < 0 ? 1 : -1);
        touch.current = null;
      }}
    >
      <div className="k-recipe-head">
        <button className="k-btn" onClick={onClose}>
          ‹ Rezepte
        </button>
        <h2>{r.title}</h2>
        <span className="k-muted">{step < 0 ? "Zutaten" : `Schritt ${step + 1} / ${total}`}</span>
      </div>

      <div className="k-recipe-body">
        {step < 0 ? (
          <ul className="k-ingredients">
            {r.servings && <li className="k-muted">{r.servings}</li>}
            {r.ingredients.length ? r.ingredients.map((x, i) => <li key={i}>{x}</li>) : <li className="k-muted">Keine Zutatenliste</li>}
          </ul>
        ) : (
          <p className={`k-step${text && text.length > 260 ? " long" : ""}`}>{text}</p>
        )}
      </div>

      <div className="k-recipe-foot">
        <button className="k-nav" disabled={step < 0} onClick={() => go(-1)}>
          ‹
        </button>
        <div className="k-chips">
          {durations.map((d) => (
            <button key={d.label} className="k-chip" onClick={() => startTimer(d.seconds, d.label)}>
              ⏱ {d.label} starten
            </button>
          ))}
          <div className="k-dots">
            {[-1, ...r.steps.map((_, i) => i)].map((i) => (
              <i key={i} className={i === step ? "on" : ""} onClick={() => setStep(i)} />
            ))}
          </div>
        </div>
        <button className="k-nav" disabled={step >= total - 1} onClick={() => go(1)}>
          ›
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Rechte Spalte                                                       */

function useNext701() {
  const [data, setData] = useState<DeparturesResponse | null>(null);
  useEffect(() => {
    const load = () =>
      fetch("/api/departures", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setData(d))
        .catch(() => {});
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, []);
  return data;
}

const TRAMS = [
  { stop: HERO.stop, lines: HERO.lines },
  { stop: "St. Vinzenz", lines: ["704"] },
];

function Trams({ data, now }: { data: DeparturesResponse | null; now: number }) {
  return (
    <div className="k-tram">
      {TRAMS.map(({ stop: label, lines }) => {
        const stop = data?.stops.find((s) => s.label === label);
        const walk = stop?.walkMinutes ?? 0;
        const next = (stop?.departures ?? [])
          .filter((d) => !d.cancelled && lines.includes(d.line))
          .map((d) => {
            const t = new Date(d.estimated ?? d.planned).getTime();
            return { d, t, leave: Math.floor((t - walk * 60_000 - now) / 60_000) };
          })
          .filter((x) => x.leave >= -1)
          .sort((a, b) => a.t - b.t);
        const n = next[0];
        return (
          <div className="k-tram-row" key={label}>
            <span className={`k-line l${lines[0]}`}>{lines[0]}</span>
            <div className="k-tram-info">
              <b className={n && n.leave <= 2 ? "hurry" : ""}>{!n ? (data ? "keine Abfahrt" : "…") : n.leave <= 0 ? "Jetzt los!" : `in ${n.leave} min los`}</b>
              <span className="k-muted">
                {n
                  ? `${new Date(n.t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}${n.d.delayMinutes ? ` +${n.d.delayMinutes}` : ""} → ${n.d.destination}${next[1] ? ` · dann ${next[1].leave} min` : ""}`
                  : label}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* Heizung: Soll-Temperatur je Raum in 0,5°-Schritten (Befehl geht erst nach kurzer Pause raus, spart tado-Anfragen) */
function useClimate() {
  const [data, setData] = useState<ClimateResponse | null>(null);
  const load = useCallback(() => {
    fetch("/api/climate", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setData(d))
      .catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, 5 * 60_000);
    return () => clearInterval(id);
  }, [load]);
  return { data, load };
}

function Heating({ climate }: { climate: ReturnType<typeof useClimate> }) {
  const [pending, setPending] = useState<Record<number, number | null>>({});
  const [error, setError] = useState(false);
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const rooms = climate.data?.rooms ?? [];
  if (!climate.data?.configured || !rooms.length) return null;

  const send = (r: ClimateRoom, body: object) =>
    fetch("/api/climate/room", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: r.id, ...body }) })
      .then((res) => {
        if (!res.ok) throw new Error();
        setError(false);
      })
      .catch(() => setError(true))
      .finally(() => {
        setPending((p) => {
          const { [r.id!]: _, ...rest } = p;
          return rest;
        });
        climate.load();
      });

  const change = (r: ClimateRoom, delta: number) => {
    if (r.id === undefined) return;
    const id = r.id;
    const cur = pending[id] !== undefined ? pending[id] : r.target ?? null;
    const next = cur === null ? (delta > 0 ? 19 : null) : Math.round((cur + delta) * 2) / 2;
    const value = next === null || next < 5 ? null : Math.min(25, next);
    setPending((p) => ({ ...p, [id]: value }));
    clearTimeout(timers.current[id]);
    timers.current[id] = setTimeout(() => send(r, value === null ? { action: "off" } : { action: "set", temperature: value }), 1500);
  };

  // Küche zuerst
  const sorted = [...rooms].sort((a, b) => Number(/küche/i.test(b.name)) - Number(/küche/i.test(a.name)));

  return (
    <div className="k-heat">
      {sorted.map((r) => {
        const target = r.id !== undefined && pending[r.id] !== undefined ? pending[r.id] : r.target ?? null;
        return (
          <div key={r.name} className={`k-heat-row${r.heatingPower > 0 ? " on" : ""}`}>
            <span className="k-heat-name">
              {r.name}
              <small>{Number.isFinite(r.temperature) ? `${r.temperature.toFixed(1).replace(".", ",")}°` : "–"}</small>
            </span>
            <button onClick={() => change(r, -0.5)} disabled={target === null}>
              −
            </button>
            <span className={`k-heat-target${r.id !== undefined && pending[r.id] !== undefined ? " pending" : ""}`}>
              {target === null ? "aus" : `${String(target).replace(".", ",")}°`}
            </span>
            <button onClick={() => change(r, 0.5)}>+</button>
            {r.manual && pending[r.id!] === undefined ? (
              <button className="k-heat-auto" onClick={() => send(r, { action: "resume" })} title="Zurück zum Zeitplan">
                ⟲
              </button>
            ) : (
              <span className="k-heat-auto" />
            )}
          </div>
        );
      })}
      {error && <div className="k-error">tado nicht erreichbar</div>}
    </div>
  );
}

function Music({ home }: { home: SmartHome }) {
  const speakers = home.state.devices.filter((d) => d.kind === "speaker");
  const sp = speakers.find((d) => /küche/i.test(`${d.name} ${d.room ?? ""}`) && d.playing) ?? speakers.find((d) => d.playing) ?? speakers.find((d) => /küche/i.test(`${d.name} ${d.room ?? ""}`)) ?? speakers[0];
  if (!sp) return null;
  const b = home.bridge;
  return (
    <div className="k-music">
      <div className="k-music-name">♪ {sp.name}</div>
      <div className="k-music-row">
        <button onClick={() => b.skip?.(sp.id, -1)}>⏮</button>
        <button className="main" onClick={() => b.setPlaying?.(sp.id, !sp.playing)}>
          {sp.playing ? "⏸" : "▶"}
        </button>
        <button onClick={() => b.skip?.(sp.id, 1)}>⏭</button>
        <button onClick={() => b.setVolume?.(sp.id, Math.max(0, (sp.volume ?? 20) - 5))}>−</button>
        <span>{sp.volume ?? "–"}</span>
        <button onClick={() => b.setVolume?.(sp.id, Math.min(100, (sp.volume ?? 20) + 5))}>+</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function Kitchen() {
  const [now, setNow] = useState(() => Date.now());
  const { timers, update, startFree } = useTimers();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [view, setView] = useState<{ kind: "list" } | { kind: "new" } | { kind: "recipe"; r: Recipe }>({ kind: "list" });
  const departures = useNext701();
  const climate = useClimate();
  const home = useSmartHome();

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  const loadRecipes = useCallback(() => {
    api<{ recipes: Recipe[] }>("/api/recipes")
      .then((d) => setRecipes(d.recipes))
      .catch(() => {});
  }, []);
  useEffect(loadRecipes, [loadRecipes]);

  const ringing = timers.some((t) => t.endsAt !== null && remaining(t, now) <= 0);
  useAlarm(ringing);

  // Auf schmaleren Displays (z. B. Fire HD 8) zwei Ansichten: Kochen | Bahn & Heizung
  const [page, setPage] = useState<"cook" | "info">("cook");
  const [touched, setTouched] = useState(0);
  useEffect(() => {
    if (ringing) setPage("cook");
  }, [ringing]);
  useEffect(() => {
    if (page !== "info") return;
    const id = setTimeout(() => setPage("cook"), 120_000); // nach 2 min zurück zum Kochen
    return () => clearTimeout(id);
  }, [page, touched]);

  const running = timers
    .map((t, i) => ({ t, i, left: remaining(t, now) }))
    .filter((x) => x.t.endsAt !== null || x.t.left > 0);

  // neues Deployment: nur neu laden, wenn kein Timer läuft, kein Rezept offen ist und 10 min niemand getippt hat
  useDeployReload(() => running.length === 0 && view.kind === "list" && Date.now() - touched > 10 * 60_000);

  const date = new Date(now);
  const night = date.getHours() >= 20 || date.getHours() < 7;

  return (
    <div className={`k-root${night ? " dark" : ""}`} data-page={page} onPointerDown={() => setTouched(Date.now())}>
      <div className="k-cook">
        <section className="k-timers">
          {timers.map((t, i) => (
            <TimerCard key={i} t={t} i={i} now={now} update={update} />
          ))}
        </section>

        <section className="k-main">
          {view.kind === "recipe" ? (
            <RecipeView r={view.r} onClose={() => setView({ kind: "list" })} startTimer={startFree} />
          ) : view.kind === "new" ? (
            <RecipeForm
              onCancel={() => setView({ kind: "list" })}
              onSaved={(r) => {
                loadRecipes();
                setView({ kind: "recipe", r });
              }}
            />
          ) : (
            <RecipeList
              recipes={recipes}
              onOpen={(r) => setView({ kind: "recipe", r })}
              onNew={() => setView({ kind: "new" })}
              onDelete={(r) => api(`/api/recipes?id=${encodeURIComponent(r.id)}`, { method: "DELETE" }).then(loadRecipes, loadRecipes)}
            />
          )}
        </section>
      </div>

      <div className="k-info">
        <section className="k-side">
          <div className="k-clock">
            {date.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}
            <small>{date.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" })}</small>
          </div>
          <Trams data={departures} now={now} />
        </section>
        <section className="k-side">
          <Heating climate={climate} />
          {home && <Music home={home} />}
        </section>
      </div>

      <nav className="k-tabs">
        <button className={page === "cook" ? "on" : ""} onClick={() => setPage("cook")}>
          Kochen
          {page === "info" &&
            running.map((x) => (
              <span key={x.i} className={`k-tab-timer${x.left <= 0 ? " ring" : ""}`}>
                ⏱ {x.t.endsAt === null ? "⏸ " : ""}
                {fmt(x.left)}
              </span>
            ))}
        </button>
        <button className={page === "info" ? "on" : ""} onClick={() => setPage("info")}>
          Bahn & Heizung
          {page === "cook" && <span className="k-tab-clock">{date.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</span>}
        </button>
      </nav>
    </div>
  );
}
