"use client";

/**
 * Lampen & Steckdosen über Google Home.
 * Die Steuerung läuft in der Android-App (window.HomeBridge); im normalen
 * Browser gibt es die Brücke nicht und die Karte bleibt unsichtbar.
 * Zum Ausprobieren im Browser: ?smarthome=mock
 */

import { useEffect, useRef, useState } from "react";
import { SMART_HOME } from "@/config";

export interface SmartDevice {
  id: string;
  name: string;
  room: string | null;
  kind: "light" | "plug";
  on: boolean | null;
  level: number | null;
  dimmable: boolean;
}

export interface SmartState {
  status: "unavailable" | "loading" | "no_permission" | "no_home" | "ready" | "error";
  devices: SmartDevice[];
  error: string | null;
}

interface HomeBridge {
  getState(): string;
  requestAccess(): void;
  setOn(id: string, on: boolean): void;
  setLevel(id: string, percent: number): void;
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
      { id: "1", name: "Stehlampe", room: "Wohnzimmer", kind: "light", on: true, level: 60, dimmable: true },
      { id: "2", name: "Lichterkette", room: "Wohnzimmer", kind: "plug", on: false, level: null, dimmable: false },
      { id: "3", name: "Deckenlicht", room: "Küche", kind: "light", on: false, level: 100, dimmable: true },
      { id: "4", name: "Schreibtisch", room: "Büro", kind: "light", on: true, level: 35, dimmable: true },
      { id: "5", name: "Kaffeemaschine", room: "Küche", kind: "plug", on: false, level: null, dimmable: false },
      { id: "6", name: "Nachttisch", room: "Schlafzimmer", kind: "light", on: false, level: 20, dimmable: true },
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
  };
}

/* ---------- Hook ---------- */

export function useSmartHome(): { state: SmartState; bridge: HomeBridge } | null {
  const [state, setState] = useState<SmartState | null>(null);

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

  if (!state || typeof window === "undefined" || !window.HomeBridge) return null;
  return { state, bridge: window.HomeBridge };
}

/** Auswahl und Reihenfolge laut config.ts */
function pick(devices: SmartDevice[]): SmartDevice[] {
  const wanted = SMART_HOME.devices.map((n) => n.trim().toLowerCase());
  const list = wanted.length
    ? wanted.flatMap((n) => devices.filter((d) => d.name.trim().toLowerCase() === n))
    : devices;
  return list.slice(0, SMART_HOME.max);
}

/* ---------- Karte (Design B) ---------- */

export function SmartHomeCard() {
  const home = useSmartHome();
  const [open, setOpen] = useState<SmartDevice | null>(null);
  if (!home) return null;
  const { state, bridge } = home;
  const devices = pick(state.devices);
  const onCount = devices.filter((d) => d.on).length;
  const keep = SMART_HOME.keepOnWhenLeaving.map((n) => n.trim().toLowerCase());
  // „Ich gehe“ gilt für alle Geräte aus Google Home, nicht nur die angezeigten
  const leaving = state.devices.filter((d) => d.on && !keep.includes(d.name.trim().toLowerCase()));

  return (
    <div className="b-card b-smart">
      <div className="b-climate-head">
        <b>Licht &amp; Steckdosen</b>
        {state.status === "ready" && (
          <span className="b-head-actions">
            {onCount ? `${onCount} an` : "alles aus"}
            <button
              type="button"
              className="b-pill"
              disabled={leaving.length === 0}
              onClick={() => leaving.forEach((d) => bridge.setOn(d.id, false))}
            >
              Ich gehe
            </button>
          </span>
        )}
      </div>

      {state.status === "no_permission" && (
        <button type="button" className="b-smart-access" onClick={() => bridge.requestAccess()}>
          Zugriff auf Google Home erlauben
        </button>
      )}
      {state.status === "loading" && <div className="x-empty">Verbinde mit Google Home …</div>}
      {state.status === "no_home" && <div className="x-empty">Kein Zuhause freigegeben</div>}
      {state.status === "unavailable" && <div className="x-empty">Google Home auf diesem Gerät nicht verfügbar</div>}
      {state.status === "ready" && devices.length === 0 && <div className="x-empty">Keine Lampen oder Steckdosen gefunden</div>}

      {devices.length > 0 && (
        <div className="b-smart-grid">
          {devices.map((d) => (
            <DeviceTile key={d.id} d={d} onToggle={() => bridge.setOn(d.id, !d.on)} onLong={() => d.dimmable && setOpen(d)} />
          ))}
        </div>
      )}
      {state.error && <div className="b-sheet-error">{state.error}</div>}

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

function LightSheet({
  d,
  onLevel,
  onOff,
  onClose,
}: {
  d: SmartDevice;
  onLevel: (p: number) => void;
  onOff: () => void;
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
            ✕
          </button>
        </div>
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
        <div className="b-sheet-actions">
          <button type="button" onClick={onOff}>
            Aus
          </button>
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
