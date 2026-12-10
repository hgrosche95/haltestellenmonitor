"use client";

/**
 * Home Assistant im Heimnetz.
 * Die Verbindung hält die Android-App (window.HaBridge), weil die Anzeige über
 * HTTPS läuft und Home Assistant lokal nur HTTP spricht. Im normalen Browser
 * gibt es die Brücke nicht und alles hier bleibt unsichtbar.
 * Zum Ausprobieren im Browser: ?ha=mock
 */

import { useEffect, useState } from "react";
import { HOME_ASSISTANT, type HaSensor } from "@/config";

export interface HaEntity {
  /** Zustand, z. B. "home", "21.5", "playing" */
  s: string;
  /** Attribute, z. B. unit_of_measurement, friendly_name */
  a: Record<string, unknown>;
}

export interface HaState {
  status: "unconfigured" | "connecting" | "ready" | "error";
  entities: Record<string, HaEntity>;
  error: string | null;
}

interface HaBridge {
  getState(): string;
  callService(domain: string, service: string, data: string): void;
}

declare global {
  interface Window {
    HaBridge?: HaBridge;
  }
}

/* ---------- Beispiel-Brücke für den Browser (?ha=mock) ---------- */

function installMock() {
  if (window.HaBridge) return;
  const state: HaState = {
    status: "ready",
    error: null,
    entities: {
      "person.h_grosche": { s: "home", a: { friendly_name: "Henrik" } },
      "sensor.solar_leistung": { s: "412", a: { unit_of_measurement: "W", friendly_name: "Solar" } },
      "sensor.wohnzimmer_co2": { s: "860", a: { unit_of_measurement: "ppm", friendly_name: "CO₂ Wohnzimmer" } },
    },
  };
  window.HaBridge = {
    getState: () => JSON.stringify(state),
    callService: (domain, service, data) => console.info("HA mock", domain, service, data),
  };
}

/* ---------- Hook ---------- */

export function useHomeAssistant(): { state: HaState; call: (domain: string, service: string, data: object) => void } | null {
  const [state, setState] = useState<HaState | null>(null);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("ha") === "mock") installMock();
    const bridge = window.HaBridge;
    if (!bridge) return;
    try {
      setState(JSON.parse(bridge.getState()) as HaState);
    } catch {
      /* noch nicht bereit */
    }
    const onEvent = (e: Event) => setState((e as CustomEvent<HaState>).detail);
    window.addEventListener("homeassistant", onEvent);
    return () => window.removeEventListener("homeassistant", onEvent);
  }, []);

  if (!state || state.status === "unconfigured" || typeof window === "undefined" || !window.HaBridge) return null;
  const bridge = window.HaBridge;
  return { state, call: (domain, service, data) => bridge.callService(domain, service, JSON.stringify(data)) };
}

export type HomeAssistant = NonNullable<ReturnType<typeof useHomeAssistant>>;

/* ---------- Anzeige ---------- */

const PERSON_WORDS: Record<string, string> = { home: "zu Hause", not_home: "unterwegs" };

/** Text für einen Sensor, z. B. "412 W", "zu Hause"; null = (noch) nicht da */
export function sensorText(sensor: HaSensor, e: HaEntity | undefined): string | null {
  if (!e || e.s === "unavailable" || e.s === "unknown") return null;
  if (sensor.entity.startsWith("person.") || sensor.entity.startsWith("device_tracker.")) return PERSON_WORDS[e.s] ?? e.s;
  const n = Number(e.s);
  const unit = (e.a.unit_of_measurement as string | undefined) ?? "";
  if (Number.isFinite(n)) {
    const digits = sensor.digits ?? (Math.abs(n) >= 100 ? 0 : 1);
    return `${n.toLocaleString("de-DE", { maximumFractionDigits: digits })}${unit ? ` ${unit}` : ""}`;
  }
  return e.s;
}

/** Karte „Zuhause“: die in config.ts gewählten Werte aus Home Assistant */
export function HaSensorsCard({ ha }: { ha: HomeAssistant }) {
  const rows = HOME_ASSISTANT.sensors
    .map((s) => ({ s, text: sensorText(s, ha.state.entities[s.entity]) }))
    .filter((r): r is { s: HaSensor; text: string } => r.text !== null);
  if (ha.state.status === "ready" && rows.length === 0) return null;

  return (
    <section className="w-card w-heat w-ha">
      <div className="w-heat-head">
        <b>Zuhause</b>
        <span>{ha.state.status === "ready" ? "" : ha.state.status === "connecting" ? "verbinde …" : "offline"}</span>
      </div>
      <dl className="w-ha-list">
        {rows.map(({ s, text }) => (
          <div key={s.entity}>
            <dt>{s.label}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
