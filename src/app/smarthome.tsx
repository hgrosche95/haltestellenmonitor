"use client";

/**
 * Lampen & Steckdosen über Google Home, wo vorhanden über Home Assistant
 * (siehe homeassistant.tsx).
 * Die Steuerung läuft in der Android-App (window.HomeBridge); im normalen
 * Browser gibt es die Brücke nicht und die Karte bleibt unsichtbar.
 * Zum Ausprobieren im Browser: ?smarthome=mock
 */

import { useEffect, useRef, useState } from "react";
import { SMART_HOME } from "@/config";
import { HA_PREFIX, haCommands, haDevices, useHomeAssistant, type HomeAssistant } from "./homeassistant";

export interface SmartDevice {
  id: string;
  name: string;
  room: string | null;
  kind: "light" | "plug" | "speaker";
  on: boolean | null;
  level: number | null;
  dimmable: boolean;
  /** nur Lautsprecher */
  playing?: boolean | null;
  volume?: number | null;
  media?: boolean;
}

export interface DeviceDiag {
  name: string;
  room: string | null;
  types: string[];
  traits: string[];
  shown: boolean;
  reason: string;
}

export interface SmartState {
  status: "unavailable" | "loading" | "no_permission" | "no_home" | "ready" | "error";
  devices: SmartDevice[];
  error: string | null;
  /** was Google zu jedem Gerät meldet (ab App-Version mit Diagnose) */
  diagnostics?: DeviceDiag[];
}

interface HomeBridge {
  getState(): string;
  requestAccess(): void;
  setOn(id: string, on: boolean): void;
  setLevel(id: string, percent: number): void;
  setPlaying?(id: string, play: boolean): void;
  skip?(id: string, direction: number): void;
  setVolume?(id: string, percent: number): void;
}

declare global {
  interface Window {
    HomeBridge?: HomeBridge;
    Kiosk?: { setDimmed(dimmed: boolean): void; reload(): void };
  }
}

/* ---------- Beispiel-Brücke für den Browser (?smarthome=mock) ---------- */

function installMock() {
  if (window.HomeBridge) return;
  let state: SmartState = {
    status: "ready",
    error: null,
    devices: [
      { id: "1", name: "Deckenlampe", room: "Wohnzimmer", kind: "light", on: true, level: 60, dimmable: true },
      { id: "2", name: "LED-Leiste", room: "Wohnzimmer", kind: "light", on: false, level: 80, dimmable: true },
      { id: "7", name: "Sonos Wohnzimmer", room: "Wohnzimmer", kind: "speaker", on: true, level: null, dimmable: false, playing: true, volume: 25, media: true },
      { id: "8", name: "Sonos Küche", room: "Küche", kind: "speaker", on: false, level: null, dimmable: false, playing: false, volume: 15, media: true },
    ],
  };
  const emit = () => window.dispatchEvent(new CustomEvent("smarthome", { detail: state }));
  const change = (id: string, f: (d: SmartDevice) => SmartDevice) => {
    state = { ...state, devices: state.devices.map((d) => (d.id === id ? f(d) : d)) };
    setTimeout(emit, 250);
  };
  window.HomeBridge = {
    getState: () => JSON.stringify(state),
    requestAccess: () => {},
    setOn: (id, on) => change(id, (d) => ({ ...d, on })),
    setLevel: (id, level) => change(id, (d) => ({ ...d, on: level > 0, level })),
    setPlaying: (id, play) => change(id, (d) => ({ ...d, playing: play })),
    skip: () => {},
    setVolume: (id, volume) => change(id, (d) => ({ ...d, volume })),
  };
}

/* ---------- Hook ---------- */

export function useSmartHome(): { state: SmartState; bridge: HomeBridge } | null {
  const [state, setState] = useState<SmartState | null>(null);
  const ha = useHomeAssistant();

  useEffect(() => {
    if (new URLSearchParams(location.search).get("smarthome") === "mock") installMock();
    const bridge = window.HomeBridge;
    if (!bridge) return;
    try {
      setState(JSON.parse(bridge.getState()) as SmartState);
    } catch {
      /* noch nicht bereit */
    }
    const onEvent = (e: Event) => setState((e as CustomEvent<SmartState>).detail);
    window.addEventListener("smarthome", onEvent);
    return () => window.removeEventListener("smarthome", onEvent);
  }, []);

  const google = state && typeof window !== "undefined" && window.HomeBridge ? { state, bridge: window.HomeBridge } : null;
  const home = ha ? withHomeAssistant(google, ha) : google;
  if (!home) return null;
  // Auch beim Google-Fallback und bei „Wir gehen“ dieselben Lampen ignorieren.
  const devices = home.state.devices.filter(d => {
    if (d.kind !== "light") return true;
    if (d.id.startsWith(HA_PREFIX)) return !["ha:light.spiegel", "ha:light.schlafzimmer"].includes(d.id);
    const name = d.name.toLowerCase().replace(/[ _-]/g, "");
    return !["spiegel","badspiegel","spiegelbad","schlafzimmer","schlafzimmerlampe","lampeschlafzimmer"].includes(name);
  });
  return { ...home, state: {...home.state, devices} };
}

/**
 * Geräte aus Home Assistant ersetzen das gleichnamige Gerät aus Google Home;
 * Lautsprecher aus Home Assistant ersetzen alle aus Google Home (dort heißen
 * die Sonos anders). Der Rest, z. B. eine Lampe ohne IKEA-Gateway, bleibt bei Google Home.
 */
function withHomeAssistant(google: { state: SmartState; bridge: HomeBridge } | null, ha: HomeAssistant) {
  const fromHa = haDevices(ha);
  if (fromHa.length === 0) return google;
  const key = (n: string) => n.trim().toLowerCase();
  const names = new Set(fromHa.map((d) => key(d.name)));
  const haSpeakers = fromHa.some((d) => d.kind === "speaker");
  const fromGoogle =
    google?.state.status === "ready"
      ? google.state.devices.filter((d) => !names.has(key(d.name)) && !(haSpeakers && d.kind === "speaker"))
      : [];
  const cmd = haCommands(ha);
  const isHa = (id: string) => id.startsWith(HA_PREFIX);
  const g = google?.bridge;
  const bridge: HomeBridge = {
    getState: () => JSON.stringify(state),
    requestAccess: () => g?.requestAccess(),
    setOn: (id, on) => (isHa(id) ? cmd.setOn(id, on) : g?.setOn(id, on)),
    setLevel: (id, p) => (isHa(id) ? cmd.setLevel(id, p) : g?.setLevel(id, p)),
    setPlaying: (id, play) => (isHa(id) ? cmd.setPlaying(id, play) : g?.setPlaying?.(id, play)),
    skip: (id, dir) => (isHa(id) ? cmd.skip(id, dir) : g?.skip?.(id, dir)),
    setVolume: (id, p) => (isHa(id) ? cmd.setVolume(id, p) : g?.setVolume?.(id, p)),
  };
  const state: SmartState = {
    status: "ready",
    devices: [...fromGoogle, ...fromHa],
    error: google?.state.status === "ready" ? google.state.error : null,
    diagnostics: google?.state.diagnostics,
  };
  return { state, bridge };
}

export type SmartHome = NonNullable<ReturnType<typeof useSmartHome>>;

/** Auswahl und Reihenfolge laut config.ts */
function pick(devices: SmartDevice[]): SmartDevice[] {
  const wanted = SMART_HOME.devices.map((n) => n.trim().toLowerCase());
  const list = wanted.length
    ? wanted.flatMap((n) => devices.filter((d) => d.name.trim().toLowerCase() === n))
    : devices;
  return list.slice(0, SMART_HOME.max);
}

/* ---------- Bausteine für die Zuhause-Seite ---------- */

export function statusNote(home: SmartHome) {
  const { state, bridge } = home;
  if (state.status === "no_permission")
    return (
      <button type="button" className="b-smart-access" onClick={() => bridge.requestAccess()}>
        Zugriff auf Google Home erlauben
      </button>
    );
  if (state.status === "loading") return <div className="x-empty">Verbinde mit Google Home …</div>;
  if (state.status === "no_home") return <div className="x-empty">Kein Zuhause freigegeben</div>;
  if (state.status === "unavailable") return <div className="x-empty">Google Home auf diesem Gerät nicht verfügbar</div>;
  return null;
}

/**
 * Gefährliche Sammel-Aktionen laufen erst nach ein paar Sekunden.
 * Bis dahin nimmt ein zweites Tippen sie zurück („Rückgängig · 4 s“).
 */
export function usePendingAction(seconds = 5) {
  const [left, setLeft] = useState(0);
  const action = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => {
      if (left > 1) return setLeft(left - 1);
      const fn = action.current;
      action.current = null;
      setLeft(0);
      fn?.();
    }, 1000);
    return () => clearTimeout(id);
  }, [left]);
  return {
    pending: left > 0,
    left,
    arm: (fn: () => void) => {
      action.current = fn;
      setLeft(seconds);
    },
    cancel: () => {
      action.current = null;
      setLeft(0);
    },
  };
}

export function XIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/** „Ich gehe“: alle Lampen/Steckdosen aus, Musik pausieren (außer keepOnWhenLeaving) */
/** Was beim Gehen ausgeht: Lampen, die an sind, und Musik, die läuft (ohne „bleibt an“-Geräte) */
export function leaveTargets(home: SmartHome) {
  const keep = SMART_HOME.keepOnWhenLeaving.map((n) => n.trim().toLowerCase());
  const mine = home.state.devices.filter((d) => !keep.includes(d.name.trim().toLowerCase()));
  return {
    lights: mine.filter((d) => d.kind !== "speaker" && d.on),
    music: mine.filter((d) => d.kind === "speaker" && d.playing),
  };
}

export function LeaveButton({ home }: { home: SmartHome }) {
  const { lights, music } = leaveTargets(home);
  const [done, setDone] = useState(false);
  const pending = usePendingAction();
  // beim Ausführen den aktuellen Stand nehmen, nicht den vom Antippen
  const latest = useRef({ lights, music });
  latest.current = { lights, music };
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => setDone(false), 3000);
    return () => clearTimeout(id);
  }, [done]);

  return (
    <button
      type="button"
      className={`b-leave-btn${done ? " done" : ""}${pending.pending ? " pending" : ""}`}
      disabled={home.state.status !== "ready" || (lights.length === 0 && music.length === 0 && !done && !pending.pending)}
      onClick={() => {
        if (pending.pending) return pending.cancel();
        pending.arm(() => {
          latest.current.lights.forEach((d) => home.bridge.setOn(d.id, false));
          latest.current.music.forEach((d) => home.bridge.setPlaying?.(d.id, false));
          setDone(true);
        });
      }}
    >
      {pending.pending ? `Rückgängig · ${pending.left} s` : done ? "Alles aus – bis später!" : "Alles ausschalten"}
    </button>
  );
}

export function LightsCard({ home }: { home: SmartHome }) {
  const [open, setOpen] = useState<SmartDevice | null>(null);
  const [diagOpen, setDiagOpen] = useState(false);
  const { state, bridge } = home;
  const devices = pick(state.devices.filter((d) => d.kind !== "speaker"));
  const onCount = devices.filter((d) => d.on).length;

  return (
    <div className="b-card b-smart">
      <div className="b-climate-head">
        <b>Licht &amp; Steckdosen</b>
        {state.status === "ready" && (
          <span className="b-head-actions">
            {onCount ? `${onCount} an` : "alles aus"}
            {onCount > 0 && (
              <button type="button" className="b-pill" onClick={() => devices.filter((d) => d.on).forEach((d) => bridge.setOn(d.id, false))}>
                Alle aus
              </button>
            )}
          </span>
        )}
      </div>
      {statusNote(home)}
      {state.status === "ready" && devices.length === 0 && <div className="x-empty">Keine Lampen oder Steckdosen gefunden</div>}
      {devices.length > 0 && (
        <div className="b-smart-grid">
          {devices.map((d) => (
            <DeviceTile key={d.id} d={d} onToggle={() => bridge.setOn(d.id, !d.on)} onLong={() => d.dimmable && setOpen(d)} />
          ))}
        </div>
      )}
      {state.error && <div className="b-sheet-error">{state.error}</div>}
      <div className="b-hint-small">
        {devices.some((d) => d.dimmable) ? "Lange drücken: Helligkeit" : ""}
        {state.diagnostics && (
          <button type="button" className="b-link" onClick={() => setDiagOpen(true)}>
            Geräte-Diagnose
          </button>
        )}
      </div>
      {diagOpen && state.diagnostics && <DiagSheet list={state.diagnostics} onClose={() => setDiagOpen(false)} />}

      {open && (
        <LightSheet
          d={state.devices.find((x) => x.id === open.id) ?? open}
          onLevel={(p) => bridge.setLevel(open.id, p)}
          onOff={() => bridge.setOn(open.id, false)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

export function MusicCard({ home }: { home: SmartHome }) {
  const { state, bridge } = home;
  const speakers = state.devices.filter((d) => d.kind === "speaker");
  if (state.status !== "ready") return null;

  return (
    <div className="b-card b-music">
      <div className="b-climate-head">
        <b>Musik</b>
        <span>{speakers.some((s) => s.playing) ? "läuft" : speakers.length ? "Pause" : ""}</span>
      </div>
      {speakers.length === 0 && <div className="x-empty">Keine Lautsprecher gefunden</div>}
      <div className="b-speakers">
        {speakers.map((s) => {
          const vol = s.volume ?? null;
          const step = (d: number) => vol !== null && bridge.setVolume?.(s.id, Math.max(0, Math.min(100, vol + d)));
          return (
            <div className={`b-speaker${s.playing ? " playing" : ""}`} key={s.id}>
              <div className="b-speaker-info">
                <b>{s.name}</b>
                <span>
                  {s.room && s.room !== s.name ? `${s.room} · ` : ""}
                  {s.playing ? "spielt" : s.playing === false ? "pausiert" : "bereit"}
                </span>
              </div>
              {s.media && (
                <div className="b-transport">
                  <button type="button" aria-label="Zurück" onClick={() => bridge.skip?.(s.id, -1)}>
                    <Icon d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
                  </button>
                  <button type="button" className="main" aria-label={s.playing ? "Pause" : "Abspielen"} onClick={() => bridge.setPlaying?.(s.id, !s.playing)}>
                    {s.playing ? <Icon d="M6 5h4v14H6zm8 0h4v14h-4z" /> : <Icon d="M8 5v14l11-7z" />}
                  </button>
                  <button type="button" aria-label="Weiter" onClick={() => bridge.skip?.(s.id, 1)}>
                    <Icon d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
                  </button>
                </div>
              )}
              {vol !== null && (
                <div className="b-volume">
                  <button type="button" aria-label="Leiser" onClick={() => step(-5)}>
                    −
                  </button>
                  <span className="b-volume-bar">
                    <span style={{ width: `${vol}%` }} />
                  </span>
                  <span className="b-volume-num">{vol}</span>
                  <button type="button" aria-label="Lauter" onClick={() => step(5)}>
                    +
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Alle Geräte, die Google an die App meldet – zur Fehlersuche */
function DiagSheet({ list, onClose }: { list: DeviceDiag[]; onClose: () => void }) {
  return (
    <div className="b-sheet-backdrop" onClick={onClose}>
      <div className="b-sheet b-diag" onClick={(e) => e.stopPropagation()}>
        <div className="b-sheet-head">
          <div>
            <b>Geräte-Diagnose</b>
            <span>{list.length} Geräte von Google Home</span>
          </div>
          <button type="button" className="b-sheet-x" onClick={onClose} aria-label="Schließen">
            <XIcon />
          </button>
        </div>
        <div className="b-diag-list">
          {list.map((d, i) => (
            <div className={`b-diag-row${d.shown ? " shown" : ""}`} key={i}>
              <b>
                {d.name}
                {d.room ? <small> · {d.room}</small> : null}
              </b>
              <span>{d.reason}</span>
              <code>
                Typ: {d.types.join(", ") || "–"} · Traits: {d.traits.join(", ") || "–"}
              </code>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden>
      <path fill="currentColor" d={d} />
    </svg>
  );
}

/** Tippen = an/aus, lange drücken = Helligkeit (bei dimmbaren Lampen) */
function DeviceTile({ d, onToggle, onLong }: { d: SmartDevice; onToggle: () => void; onLong: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longFired = useRef(false);
  const start = () => {
    longFired.current = false;
    timer.current = setTimeout(() => {
      longFired.current = true;
      onLong();
    }, 550);
  };
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const meta = d.on === null ? "unbekannt" : d.on ? (d.dimmable && d.level !== null ? `an · ${d.level} %` : "an") : "aus";
  return (
    <button
      type="button"
      className={`b-dev ${d.kind}${d.on ? " on" : ""}`}
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (!longFired.current) onToggle();
      }}
    >
      <span className="b-dev-icon" aria-hidden>
        {d.kind === "plug" ? <PlugIcon /> : <BulbIcon />}
      </span>
      <span className="b-dev-name">{d.name}</span>
      <span className="b-dev-meta">{meta}</span>
      {d.on && d.dimmable && d.level !== null && <span className="b-dev-level" style={{ width: `${d.level}%` }} />}
    </button>
  );
}

export function LightSheet({
  d,
  onLevel,
  onOff,
  onOn,
  onClose,
}: {
  d: SmartDevice;
  onLevel: (p: number) => void;
  onOff: () => void;
  onOn?: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const id = setTimeout(onClose, 30_000);
    return () => clearTimeout(id);
  }, [d.level, d.on, onClose]);

  return (
    <div className="b-sheet-backdrop" onClick={onClose}>
      <div className="b-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="b-sheet-head">
          <div>
            <b>{d.name}</b>
            <span>
              {d.room ? `${d.room} · ` : ""}
              {d.on ? `an · ${d.level ?? 100} %` : "aus"}
            </span>
          </div>
          <button type="button" className="b-sheet-x" onClick={onClose} aria-label="Schließen">
            <XIcon />
          </button>
        </div>
        {d.dimmable !== false && (
        <div className="b-levels">
          {[10, 30, 60, 100].map((p) => (
            <button
              type="button"
              key={p}
              className={d.on && d.level !== null && Math.abs(d.level - p) < 5 ? "active" : ""}
              onClick={() => onLevel(p)}
            >
              {p} %
            </button>
          ))}
        </div>
        )}
        <div className="b-sheet-actions">
          {d.on || !onOn ? (
            <button
              type="button"
              onClick={() => {
                onOff();
                onClose();
              }}
              disabled={!d.on}
            >
              Aus
            </button>
          ) : (
            <button
              type="button"
              className="primary"
              onClick={() => {
                onOn();
                onClose();
              }}
            >
              An
            </button>
          )}
          <button type="button" onClick={onClose}>
            Fertig
          </button>
        </div>
      </div>
    </div>
  );
}

function BulbIcon() {
  return (
    <svg viewBox="0 0 24 24" width="100%" height="100%">
      <path
        fill="currentColor"
        d="M12 2a7 7 0 0 0-4 12.7V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.3A7 7 0 0 0 12 2zm-3 18h6v1a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-1z"
      />
    </svg>
  );
}

function PlugIcon() {
  return (
    <svg viewBox="0 0 24 24" width="100%" height="100%">
      <path
        fill="currentColor"
        d="M8 2a1 1 0 0 1 1 1v4h6V3a1 1 0 1 1 2 0v4h1a1 1 0 0 1 1 1v3a6 6 0 0 1-5 5.9V21a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1v-4.1A6 6 0 0 1 5 11V8a1 1 0 0 1 1-1h1V3a1 1 0 0 1 1-1z"
      />
    </svg>
  );
}

/** Tippen = onTap, lange drücken (550 ms) = onLong. Props auf einen <button> spreaden. */
export function useLongPress(onTap: () => void, onLong: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longFired = useRef(false);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    onPointerDown: () => {
      longFired.current = false;
      timer.current = setTimeout(() => {
        longFired.current = true;
        onLong();
      }, 550);
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => {
      if (!longFired.current) onTap();
    },
  };
}
