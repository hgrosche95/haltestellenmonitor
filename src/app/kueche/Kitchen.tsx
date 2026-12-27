"use client";
import { Silvia } from "../Silvia";

/**
 * Küche im Wohnraum-Stil. Fire HD 8 (und andere Tablets): zwei Seiten
 * „Kochen“ (2 Timer, Rezepte Schritt für Schritt) und „Zuhause“ (Bahn, Heizung,
 * Licht, Musik). Auf sehr breiten Displays (z. B. 1920×720) beides nebeneinander.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HERO } from "@/config";
import type { ClimateResponse, ClimateRoom, DeparturesResponse } from "@/lib/types";
import type { Recipe } from "@/lib/recipes";
import { findDurations } from "@/lib/durations";
import { LeaveButton, LightSheet, XIcon, useLongPress, usePendingAction, useSmartHome, type SmartDevice, type SmartHome } from "../smarthome";
import { useEmptyDishwasher } from "../dishwasher";
import { useDeployReload } from "../useDeployReload";
import { daylightVars } from "../daylight";
import { RoomSheet } from "../designs";
import { LampIcon, NextIcon, PrevIcon } from "../icons";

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

const ALARM_SECS = 5 * 60;
const STALE_SECS = 60 * 60;
const clock = (ms: number) => new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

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

type Update = ReturnType<typeof useTimers>["update"];
const nameOf = (t: Timer, i: number) => t.label || `Timer ${i + 1}`;

/**
 * Kochplatz: ein großer Timer, der aus 3 m lesbar ist. Ein zweiter Timer
 * erscheint nur als kleines Schild oben (antippen = nach vorn holen).
 */
function CookPlace({ timers, now, update }: { timers: Timer[]; now: number; update: Update }) {
  const [pick, setPick] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const reset = usePendingAction();
  const active = timers.map((t, i) => ({ t, i, left: remaining(t, now) })).filter((x) => x.t.endsAt !== null || x.t.left > 0);
  const focus = active.find((x) => x.i === pick) ?? [...active].sort((a, b) => a.left - b.left)[0];
  const other = active.find((x) => x !== focus);
  const free = timers.findIndex((t) => t.endsAt === null && t.left <= 0);

  const start = (m: number) => {
    if (free < 0) return;
    update(free, () => ({ label: "", total: m * 60, endsAt: Date.now() + m * 60_000, left: m * 60 }));
    setPick(free);
    setAdding(false);
  };

  const top = (
    <div className="k-place-top">
      {other && !adding && (
        <button type="button" className="k-other" onClick={() => setPick(other.i)}>
          <i />
          {nameOf(other.t, other.i)} · {other.left <= 0 ? "fertig" : `${other.t.endsAt === null ? "Pause · " : ""}${fmt(other.left)}`}
        </button>
      )}
      <span className="k-bigclock">{clock(now)}</span>
    </div>
  );

  if (!focus || adding) {
    return (
      <section className="k-place">
        {top}
        <div className="k-place-idle">
          <b>{adding ? "Zweiter Timer" : "Timer stellen"}</b>
          <div className="k-presets">
            {PRESETS.map((m) => (
              <button key={m} onClick={() => start(m)}>
                {m}
                <small>min</small>
              </button>
            ))}
          </div>
          {adding && (
            <button className="k-btn" onClick={() => setAdding(false)}>
              Abbrechen
            </button>
          )}
        </div>
      </section>
    );
  }

  const { t, i, left } = focus;
  const running = t.endsAt !== null;
  const progress = t.total ? Math.min(1, Math.max(0, left / t.total)) : 0;
  const R = 190;
  const C = 2 * Math.PI * R;
  const add = (secs: number) =>
    update(i, (x) => {
      if (x.endsAt) return { ...x, endsAt: Math.max(Date.now(), x.endsAt) + secs * 1000, total: x.total + secs };
      const l = Math.max(0, x.left + secs);
      return { ...x, left: l, total: Math.max(x.total, l) };
    });
  /** Abziehen nur, solange danach noch mindestens 1 min übrig bleibt – sonst würde er sofort klingeln */
  const canSub = left > 60;
  const sub = (secs: number) =>
    update(i, (x) => {
      const l = remaining(x, Date.now()) - secs;
      if (l < 1) return x;
      const total = Math.max(l, x.total - secs);
      return x.endsAt ? { ...x, endsAt: x.endsAt - secs * 1000, total } : { ...x, left: l, total };
    });

  return (
    <section className={`k-place${running ? "" : " paused"}${running && left <= 30 ? " last" : running && left <= 120 ? " near" : ""}`}>
      {top}
      <div className="k-dial">
        <svg viewBox="0 0 440 440" aria-hidden>
          <circle cx="220" cy="220" r={R} className="k-dial-track" />
          <circle cx="220" cy="220" r={R} className="k-dial-fill" strokeDasharray={`${C * progress} ${C}`} transform="rotate(-90 220 220)" />
        </svg>
        <span className="k-dial-text">
          <span className="k-dial-name">{nameOf(t, i)}</span>
          <span className="k-dial-time">{fmt(left)}</span>
          <small>{running ? `fertig um ${clock(t.endsAt!)}` : "pausiert"}</small>
        </span>
      </div>
      <div className="k-place-actions">
        <span className="k-adjust">
          <button onClick={() => sub(60)} disabled={!canSub} aria-label="1 Minute abziehen">
            −1
          </button>
          <button onClick={() => add(60)} aria-label="1 Minute dazu">
            +1 min
          </button>
        </span>
        <button
          onClick={() =>
            update(i, (x) => (x.endsAt ? { ...x, endsAt: null, left: remaining(x, Date.now()) } : { ...x, endsAt: Date.now() + x.left * 1000 }))
          }
        >
          {running ? "Pause" : "Weiter"}
        </button>
        {free >= 0 ? (
          <button className="main" onClick={() => setAdding(true)}>
            + Timer 2
          </button>
        ) : reset.pending ? (
          <button className="main" onClick={reset.cancel}>
            Rückgängig · {reset.left}
          </button>
        ) : (
          <button className="main" onClick={() => reset.arm(() => update(i, () => EMPTY))}>
            Löschen
          </button>
        )}
      </div>
      {free >= 0 && (
        <button className="k-place-clear" onClick={() => (reset.pending ? reset.cancel() : reset.arm(() => update(i, () => EMPTY)))}>
          {reset.pending ? `Rückgängig · ${reset.left} s` : "Timer löschen"}
        </button>
      )}
    </section>
  );
}

/** Ganzer Bildschirm gelb, solange ein Timer abgelaufen ist */
function TimerDone({ timers, now, update }: { timers: Timer[]; now: number; update: Update }) {
  const list = timers.map((t, i) => ({ t, i, left: remaining(t, now) }));
  const ring = list.find((x) => x.t.endsAt !== null && x.left <= 0);
  if (!ring) return null;
  const other = list.find((x) => x.i !== ring.i && (x.t.endsAt !== null || x.t.left > 0) && x.left > 0);
  return (
    <div className="k-done" role="alertdialog" aria-label={`${nameOf(ring.t, ring.i)} fertig`}>
      <div className="k-done-text">
        <span>Fertig</span>
        <b>{nameOf(ring.t, ring.i)}</b>
        <small>
          seit {fmt(-ring.left)}
          {other ? ` · ${nameOf(other.t, other.i)} läuft noch ${fmt(other.left)}` : ""}
        </small>
      </div>
      <div className="k-done-actions">
        <button onClick={() => update(ring.i, (x) => ({ ...x, total: 60, endsAt: Date.now() + 60_000, left: 60 }))}>+1 min</button>
        <button className="main" onClick={() => update(ring.i, () => EMPTY)}>
          Aus
        </button>
      </div>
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

/** Ruhige Farbe je Rezept, aus dem Titel abgeleitet – bleibt also immer gleich */
const CARD_COLORS = ["#f4c25b", "#e8a07a", "#9fbf8f", "#8fb3d9", "#c9a6d4", "#e3c08f", "#a9c9c0", "#e6a6a6"];
function recipeColor(title: string) {
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CARD_COLORS[h % CARD_COLORS.length];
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
        <div className="k-empty">
          <b>Noch keine Rezepte</b>
          <span>Am Handy ein Rezept teilen und „Küche“ wählen – oder hier über „Neues Rezept“ eintippen.</span>
        </div>
      ) : (
        <div className="k-cards">
          {recipes.map((r) => (
            <div key={r.id} className="k-card" style={{ "--card-color": recipeColor(r.title) } as React.CSSProperties} onClick={() => onOpen(r)}>
              <i className="k-card-stripe" aria-hidden>
                <em>{r.title.trim().charAt(0).toUpperCase()}</em>
              </i>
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
                {confirm === r.id ? "Löschen?" : <XIcon />}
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
  const [have, setHave] = useState<Set<number>>(() => new Set());
  const toggle = (i: number) =>
    setHave((s0) => {
      const s1 = new Set(s0);
      if (s1.has(i)) s1.delete(i);
      else s1.add(i);
      return s1;
    });
  const total = r.steps.length;
  const text = step < 0 ? null : r.steps[step];
  const durations = text ? findDurations(text) : [];
  const touch = useRef<number | null>(null);

  const go = (d: number) => setStep((s) => Math.min(total - 1, Math.max(-1, s + d)));
  // Zeitangaben im Text hervorheben
  const parts = text && durations.length ? text.split(new RegExp(`(${durations.map((d) => d.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`)) : [text];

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
          <svg className="k-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg> Rezepte
        </button>
        <h2>{r.title}</h2>
        <span className="k-step-no">
          {step < 0 ? (r.ingredients.length ? `${have.size} von ${r.ingredients.length} da` : "Zutaten") : `Schritt ${step + 1} von ${total}`}
        </span>
      </div>
      <div className="k-progress">
        {[-1, ...r.steps.map((_, i) => i)].map((i) => (
          <i key={i} className={i <= step ? "on" : ""} onClick={() => setStep(i)} />
        ))}
      </div>

      <div className="k-recipe-body">
        {step < 0 ? (
          <ul className="k-ingredients">
            {r.servings && <li className="k-muted">{r.servings}</li>}
            {r.ingredients.length ? (
              r.ingredients.map((x, i) => (
                <li key={i} className={have.has(i) ? "have" : undefined} onClick={() => toggle(i)} role="checkbox" aria-checked={have.has(i)}>
                  <span className="k-tick" aria-hidden>
                    <svg viewBox="0 0 24 24">
                      <path d="M5 12.5l4.5 4.5L19 7" />
                    </svg>
                  </span>
                  {x}
                </li>
              ))
            ) : (
              <li className="k-muted">Keine Zutatenliste</li>
            )}
          </ul>
        ) : (
          <p className={`k-step${text && text.length > 260 ? " long" : ""}`}>
            <span>
              {parts.map((x, i) => {
                const d = i % 2 ? durations.find((y) => y.label === x) : undefined;
                return d ? (
                  <button key={i} className="k-dur" onClick={() => startTimer(d.seconds, d.label)} aria-label={`${d.label} Timer starten`}>
                    <svg viewBox="0 0 24 24" aria-hidden>
                      <circle cx="12" cy="13" r="8" />
                      <path d="M12 9v4l2.5 2M9 2h6" />
                    </svg>
                    {x}
                  </button>
                ) : (
                  x
                );
              })}
            </span>
          </p>
        )}
      </div>

      <div className="k-chips">
          {step >= 0 && (
            <button className="k-chip soft" onClick={() => setStep(-1)}>
              Zutaten
            </button>
          )}
      </div>
      <div className="k-recipe-foot">
        <button className="k-nav" disabled={step < 0} onClick={() => go(-1)}>
          <svg className="k-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
          zurück
        </button>
        <button className="k-nav next" disabled={step >= total - 1} onClick={() => go(1)}>
          {step < 0 ? "Los geht's" : "weiter"}
          <svg className="k-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Rechte Spalte                                                       */

/** Spülmaschine: fertig? und Hinweise (Salz, Klarspüler) – alle 5 Minuten */
function useDish() {
  const [hints, setHints] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    // ?dw=… reicht den Testzustand an die API weiter (nur mit Beispieldaten wirksam)
    const dw = new URLSearchParams(location.search).get("dw");
    const url = dw ? `/api/dishwasher?dw=${encodeURIComponent(dw)}` : "/api/dishwasher";
    const load = () =>
      fetch(url, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d) return;
          setHints(Array.isArray(d.hints) ? d.hints : []);
          setDone(Boolean(d.configured) && (Boolean(d.doneAt) || d.state === "finished"));
        })
        .catch(() => {});
    load();
    const id = setInterval(load, 5 * 60_000);
    return () => clearInterval(id);
  }, [nonce]);
  return { hints, done, reload: () => setNonce((n) => n + 1) };
}

/** „Spülmaschine fertig“ mit Knopf zum Wegtippen */
function DishDone({ onEmptied }: { onEmptied: () => void }) {
  const { empty, busy, failed } = useEmptyDishwasher(onEmptied);
  return (
    <span className="k-foot-hint k-dish-done">
      {failed ? "Nicht gespeichert – nochmal" : "Spülmaschine fertig"}
      <button type="button" onClick={empty} disabled={busy}>
        {busy ? "…" : "Ausgeräumt"}
      </button>
    </span>
  );
}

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
              <b className={n && n.leave <= 2 ? "hurry" : ""}>{!n ? (data ? "keine Abfahrt" : "…") : n.leave <= 0 ? "Jetzt los" : `Los in ${n.leave} min`}</b>
              <span className="k-muted">
                {n
                  ? `${n.d.destination} · ab ${clock(n.t)}${n.d.delayMinutes ? ` +${n.d.delayMinutes}` : ""}${next[1] ? ` · danach ${next[1].leave < 60 ? `in ${next[1].leave} min` : `um ${clock(next[1].t)}`}` : ""}`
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
  const [open, setOpen] = useState<string | null>(null);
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
      <div className="k-card-head">
        <b>Heizung</b>
        <span className="k-muted">{climate.data.presence === "AWAY" ? "Abwesend" : "Zuhause"}</span>
      </div>
      {sorted.map((r) => {
        const target = r.id !== undefined && pending[r.id] !== undefined ? pending[r.id] : r.target ?? null;
        return (
          <div key={r.name} className={`k-heat-row${r.heatingPower > 0 ? " on" : ""}${/küche/i.test(r.name) ? " here" : ""}`}>
            <span className="k-heat-name">
              <button className="k-heat-open" onClick={() => setOpen(r.name)} aria-label={`${r.name} einstellen`}>
                {r.name}
              </button>
              {r.manual && pending[r.id!] === undefined ? (
                <small className="k-heat-manual">{r.heatingPower > 0 ? "heizt · " : ""}manuell</small>
              ) : (
                <small>{r.note ?? (r.heatingPower > 0 ? "heizt" : target === null ? "aus" : "Zeitplan")}</small>
              )}
            </span>
            <span className="k-heat-temp">{Number.isFinite(r.temperature) ? `${r.temperature.toFixed(1).replace(".", ",")}°` : "–"}</span>
            <button onClick={() => change(r, -0.5)} disabled={target === null}>
              −
            </button>
            <button
              className={`k-heat-target${r.id !== undefined && pending[r.id] !== undefined ? " pending" : ""}`}
              onClick={() => setOpen(r.name)}
              aria-label={`${r.name}: Soll ${target === null ? "aus" : `${target} Grad`}, einstellen`}
            >
              {target === null ? "aus" : `${String(target).replace(".", ",")}°`}
            </button>
            <button onClick={() => change(r, 0.5)}>+</button>
          </div>
        );
      })}
      {error && <div className="k-error">tado nicht erreichbar</div>}
      {(() => {
        const room = open ? rooms.find((x) => x.name === open) : undefined;
        // über allen Spalten zeigen (die Spalten bilden eigene Ebenen)
        const host = typeof document !== "undefined" ? document.querySelector(".k-root") : null;
        return room && host ? createPortal(
          <RoomSheet
            room={room}
            onClose={() => setOpen(null)}
            onDone={() => {
              setOpen(null);
              climate.load();
            }}
          />,
          host,
        ) : null;
      })()}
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
      <div className="k-music-top">
        <span className="k-music-name">
          <small>{sp.playing ? "spielt" : "pausiert"}</small>
          <b>{sp.name}</b>
        </span>
        <button aria-label="Zurück" onClick={() => b.skip?.(sp.id, -1)}>
          <PrevIcon />
        </button>
        <button className="main" aria-label={sp.playing ? "Pause" : "Abspielen"} onClick={() => b.setPlaying?.(sp.id, !sp.playing)}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path fill="currentColor" d={sp.playing ? "M6 5h4v14H6zm8 0h4v14h-4z" : "M8 5v14l11-7z"} />
          </svg>
        </button>
        <button aria-label="Weiter" onClick={() => b.skip?.(sp.id, 1)}>
          <NextIcon />
        </button>
      </div>
      <div className="k-music-row">
        <button aria-label="Leiser" onClick={() => b.setVolume?.(sp.id, Math.max(0, (sp.volume ?? 20) - 5))}>
          −
        </button>
        <span className="k-vol">
          <i style={{ width: `${sp.volume ?? 0}%` }} />
        </span>
        <span className="k-vol-no">{sp.volume ?? "–"}</span>
        <button aria-label="Lauter" onClick={() => b.setVolume?.(sp.id, Math.min(100, (sp.volume ?? 20) + 5))}>
          +
        </button>
      </div>
    </div>
  );
}

function Lights({ home }: { home: SmartHome }) {
  const [open, setOpen] = useState<string | null>(null);
  const lights = home.state.devices.filter((d) => d.kind !== "speaker");
  if (home.state.status !== "ready" || lights.length === 0) return null;
  const sheet = lights.find((d) => d.id === open);
  return (
    <div className={`k-lights n${Math.min(lights.length, 4)}`}>
      {lights.slice(0, 4).map((d) => (
        <LightTile key={d.id} d={d} onToggle={() => home.bridge.setOn(d.id, !d.on)} onLong={() => d.dimmable && setOpen(d.id)} />
      ))}
      {sheet && (
        <LightSheet
          d={sheet}
          onLevel={(p) => home.bridge.setLevel(sheet.id, p)}
          onOff={() => home.bridge.setOn(sheet.id, false)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function LightTile({ d, onToggle, onLong }: { d: SmartDevice; onToggle: () => void; onLong: () => void }) {
  const press = useLongPress(onToggle, onLong);
  return (
    <button className={`k-light${d.on ? " on" : ""}`} {...press}>
      <LampIcon name={d.name} />
      <span>
        {d.room && <small>{d.room}</small>}
        <b>{d.name}</b>
        <em>{d.on ? (d.dimmable && d.level !== null ? `An · ${d.level} %` : "An") : "Aus"}</em>
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */

export function Kitchen() {
  // Uhrzeit und gespeicherte Küchentimer sind erst auf dem Tablet bekannt.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? <KitchenClient /> : null;
}

function KitchenClient() {
  const [now, setNow] = useState(() => Date.now());
  const { timers, update, startFree } = useTimers();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [view, setView] = useState<{ kind: "list" } | { kind: "new" } | { kind: "recipe"; r: Recipe }>({ kind: "list" });
  const departures = useNext701();
  const dish = useDish();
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
  // Piepen höchstens 5 min lang; nach einer Stunde räumt sich ein vergessener Timer selbst weg
  useAlarm(timers.some((t) => t.endsAt !== null && remaining(t, now) <= 0 && remaining(t, now) > -ALARM_SECS));
  useEffect(() => {
    timers.forEach((t, i) => {
      if (t.endsAt !== null && remaining(t, now) <= -STALE_SECS) update(i, () => EMPTY);
    });
  }, [timers, now, update]);

  // Auf schmaleren Displays (z. B. Fire HD 8) zwei Ansichten: Kochen | Bahn & Heizung
  const [page, setPage] = useState<"cook" | "info">("cook");

  // Rezepte vom Handy: Liste alle 2 min auffrischen, „Auf dem Tablet öffnen“ alle 30 s prüfen
  const lastShow = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const refresh = setInterval(loadRecipes, 2 * 60_000);
    const check = () =>
      api<{ show: { id: string; at: string } | null }>("/api/recipes/show")
        .then(async ({ show }) => {
          const at = show?.at ?? null;
          if (lastShow.current === undefined) {
            lastShow.current = at; // beim Start nichts Altes öffnen
            return;
          }
          if (!show || at === lastShow.current) return;
          lastShow.current = at;
          const d = await api<{ recipes: Recipe[] }>("/api/recipes");
          setRecipes(d.recipes);
          const r = d.recipes.find((x) => x.id === show.id);
          if (r) {
            setPage("cook");
            setView({ kind: "recipe", r });
          }
        })
        .catch(() => {});
    check();
    const poll = setInterval(check, 30_000);
    return () => {
      clearInterval(refresh);
      clearInterval(poll);
    };
  }, [loadRecipes]);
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
    <div className={`k-root${night ? " dark" : ""}`} style={night ? undefined : daylightVars(now)} data-page={page} onPointerDown={() => setTouched(Date.now())}>
      <div className="k-cook">
        <CookPlace timers={timers} now={now} update={update} />

        <section className="k-main">
          {view.kind === "recipe" ? (
            <RecipeView key={view.r.id} r={view.r} onClose={() => setView({ kind: "list" })} startTimer={startFree} />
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
          <Trams data={departures} now={now} />
          <Heating climate={climate} />
        </section>
        <section className="k-side">
          {home && <Lights home={home} />}
          {home && <Music home={home} />}
          {home && <LeaveButton home={home} />}
          {!home && (
            <div className="k-clock">
              {clock(now)}
              <small>{date.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" })}</small>
            </div>
          )}
        </section>
      </div>

      <TimerDone timers={timers} now={now} update={update} />

      <footer className="k-foot">
        <span className="k-foot-info">
          {clock(now)}
          {running.map((x) => (
            <span key={x.i} className={`k-tab-timer${x.left <= 0 ? " ring" : ""}`}>
              {x.t.label || `Timer ${x.i + 1}`} {x.left <= 0 ? "fertig!" : `${x.t.endsAt === null ? "Pause · " : ""}${fmt(x.left)}`}
            </span>
          ))}
          {dish.done && <DishDone onEmptied={dish.reload} />}
          {dish.hints.map((h) => (
            <span key={h} className="k-foot-hint">
              Spülmaschine: {h}
            </span>
          ))}
        </span>
        <Silvia kitchen={{now, ringing, free: page === "cook" && view.kind === "list" && running.length === 0 && now - touched > 30000}} />
        <nav className="k-tabs">
          <button className={page === "cook" ? "on" : ""} onClick={() => setPage("cook")}>
            Kochen
          </button>
          <button className={page === "info" ? "on" : ""} onClick={() => setPage("info")}>
            Zuhause
          </button>
        </nav>
      </footer>
    </div>
  );
}
