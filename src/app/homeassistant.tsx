"use client";

/**
 * Home Assistant im Heimnetz.
 * Die Verbindung hält die Android-App (window.HaBridge), weil die Anzeige über
 * HTTPS läuft und Home Assistant lokal nur HTTP spricht. Im normalen Browser
 * gibt es die Brücke nicht; dann bleibt alles bei Google Home.
 * Welche Geräte über Home Assistant laufen, steht in config.ts (HOME_ASSISTANT).
 * Zum Ausprobieren im Browser: ?ha=mock
 */

import { useEffect, useState } from "react";
import { HOME_ASSISTANT, type HaDevice } from "@/config";
import type { SmartDevice } from "./smarthome";

export interface HaEntity {
  /** Zustand, z. B. "on", "playing", "unavailable" */
  s: string;
  /** Attribute, z. B. brightness, volume_level, friendly_name */
  a: Record<string, unknown>;
}

export interface HaState {
  status: "unconfigured" | "connecting" | "ready" | "error";
  entities: Record<string, HaEntity>;
  error: string | null;
}

interface HaBridge {
  reconnect?(): void;
  requestAirHistory?(): void;
  getState(): string;
  callService(domain: string, service: string, data: string): void;
}

declare global {
  interface Window {
    HaBridge?: HaBridge;
  }
}

/* ---------- Beispiel-Brücke für den Browser (?ha=mock) ---------- */

function installMock(offline = false) {
  if (window.HaBridge) return;
  let state: HaState = {
    status: offline ? "error" : "ready",
    error: offline ? "nicht erreichbar" : null,
    entities: {
      "switch.kuche_kaffeemaschine_silvia": { s: "on", a: {} },
      "sensor.kuche_kaffeemaschine_silvia_leistung": { s: "1062", a: {} },
      "sensor.silvia_einschaltzeit": { s: String(Date.now()/1000 - 1650), a: {} },
      "climate.smart_radiator_thermostat_x": { s:"heat",a:{temperature:20,current_temperature:22.4} },
      "climate.smart_radiator_thermostat_x_2": { s:"heat",a:{temperature:20,current_temperature:19.8} },
      "climate.smart_radiator_thermostat_x_3": { s:"off",a:{temperature:19,current_temperature:17.6} },
      "climate.smart_radiator_thermostat_x_4": { s:"heat",a:{temperature:22.5,current_temperature:26.8} },
      "input_text.wohnzimmer_regelwert": {s:"21.0:22.5",a:{}},
      "sensor.alpstuga_air_quality_monitor_kohlendioxid": {s:"523",a:{}},
      "sensor.alpstuga_air_quality_monitor_pm25": {s:"7",a:{}},
      "sensor.alpstuga_air_quality_monitor_luftqualitat": {s:"good",a:{}},
      "switch.alpstuga_air_quality_monitor_display": {s:"on",a:{}},
      "sensor.alpstuga_air_quality_monitor_temperatur": {s:"20.1",a:{}},
      "sensor.alpstuga_air_quality_monitor_luftfeuchtigkeit": {s:"48.9",a:{}},
      "switch.buro_lampe_buro": {s:"off",a:{}},
      "sensor.kuche_timmerflotte_9_temperatur": {s:"22.1",a:{}},
      "sensor.kuche_timmerflotte_9_luftfeuchtigkeit": {s:"55.2",a:{}},
      "sensor.buro_timmerflotte_6_temperatur": {s:"20.4",a:{}},
      "sensor.buro_timmerflotte_6_luftfeuchtigkeit": {s:"51.4",a:{}},
      "sensor.schlafzimmer_timmerflotte_4_temperatur": {s:"18.1",a:{}},
      "sensor.schlafzimmer_timmerflotte_4_luftfeuchtigkeit": {s:"62.7",a:{}},
      "sensor.smart_radiator_thermostat_x_luftfeuchtigkeit_2": {s:"50.1",a:{}},
      "sensor.silvia_heizzyklus": { s: "0", a: {} },
      "input_boolean.silvia_wochenplan": { s: "off", a: {} },
      "input_datetime.silvia_zielzeit": { s: "08:00:00", a: {} },
      "automation.silvia_wochenplan": { s: "on", a: {} },
      "automation.silvia_abschalttimer": { s: "on", a: {} },
      "timer.silvia_abschaltung": { s: "idle", a: {} },
      "light.wohnzimmer_lampe": { s: "on", a: { friendly_name: "Wohnzimmer Lampe", brightness: 153, supported_color_modes: ["color_temp", "hs"] } },
      "light.schlafzimmer": { s: "off", a: { friendly_name: "Schlafzimmer", supported_color_modes: ["color_temp", "hs"] } },
      "light.spiegel": { s: "off", a: { friendly_name: "Spiegel", supported_color_modes: ["onoff"] } },
      "light.balkon_1": { s: "on", a: { friendly_name: "Balkon 1", brightness: 255, supported_color_modes: ["brightness"] } },
      "light.balkon_2": { s: "off", a: { friendly_name: "Balkon 2", supported_color_modes: ["brightness"] } },
      "media_player.wohnzimmer_wohnzimmer": { s: "playing", a: { friendly_name: "Wohnzimmer", volume_level: 0.25 } },
      "media_player.esszimmer_esszimmer": { s: "paused", a: { friendly_name: "Esszimmer", volume_level: 0.15 } },
    },
  };
  const set = (id: string, s: string | null, a: Record<string, unknown> = {}) => {
    const e = state.entities[id];
    if (!e) return;
    state = { ...state, entities: { ...state.entities, [id]: { s: s ?? e.s, a: { ...e.a, ...a } } } };
    setTimeout(() => window.dispatchEvent(new CustomEvent("homeassistant", { detail: state })), 250);
  };
  window.HaBridge = {
    getState: () => JSON.stringify(state),
    reconnect() {
      state = {...state, status:"connecting", error:null};
      window.dispatchEvent(new CustomEvent("homeassistant", {detail:state}));
      setTimeout(() => {
        state = {...state, status:"ready"};
        window.dispatchEvent(new CustomEvent("homeassistant", {detail:state}));
      }, 800);
    },
    requestAirHistory() {
      const end=Date.now();
      const points=(values:number[])=>values.map((v,i)=>[end-(values.length-1-i)*3600000,v]);
      const co2=points([580,640,788,980,1100,850,675,590,570,548,490,470,510,550,750,610,585,552,670,780,870,915,755,610,523]);
      const pm=points([7,6,9,12,24,17,9,8,7,5,4,6,8,7,12,10,7,6,8,13,16,10,9,8,7]);
      window.dispatchEvent(new CustomEvent("airhistory",{detail:{co2,pm,end}}));
    },
    callService: (_domain, service, json) => {
      const d = JSON.parse(json) as { entity_id: string; brightness_pct?: number; volume_level?: number };
      const id = d.entity_id;
      if (_domain === "climate") {
        const { hvac_mode, temperature } = JSON.parse(json);
        return set(id,hvac_mode,temperature===undefined ? {} : { temperature });
      }
      if (_domain === "input_text") return set(id, JSON.parse(json).value);
      if (id === "input_datetime.silvia_zielzeit") return set(id, JSON.parse(json).time);
      if (id === "timer.silvia_abschaltung") {
        if (service === "start") set(id, "active", { finishes_at: new Date(Date.now()+Number(JSON.parse(json).duration)*1000).toISOString() });
        if (service === "cancel") set(id, "idle");
        return;
      }
      if (id === "switch.kuche_kaffeemaschine_silvia") {
        const on = service === "turn_on";
        set("sensor.kuche_kaffeemaschine_silvia_leistung", on ? "1062" : "0");
        set("sensor.silvia_einschaltzeit", on ? String(Date.now()/1000) : "0");
        if (!on) set("timer.silvia_abschaltung", "idle");
      }
      if (service === "turn_on") set(id, "on", d.brightness_pct !== undefined ? { brightness: Math.round(d.brightness_pct * 2.55) } : {});
      else if (service === "turn_off") set(id, "off");
      else if (service === "media_play") set(id, "playing");
      else if (service === "media_pause") set(id, "paused");
      else if (service === "volume_set") set(id, null, { volume_level: d.volume_level });
    },
  };
}

/* ---------- Hook ---------- */

export interface HomeAssistant {
  state: HaState;
  call: (domain: string, service: string, data: Record<string, unknown>) => void;
}

/** Verbindung zu Home Assistant; null, solange sie nicht steht (dann gilt Google Home) */
export function useHomeAssistant(): HomeAssistant | null {
  const [state, setState] = useState<HaState | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(location.search).get("ha");
    if (q === "mock" || q === "offline") installMock(q === "offline");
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

  if (!state || state.status !== "ready" || typeof window === "undefined" || !window.HaBridge) return null;
  const bridge = window.HaBridge;
  return { state, call: (domain, service, data) => bridge.callService(domain, service, JSON.stringify(data)) };
}

/**
 * Verbindungszustand der Brücke, auch wenn sie gerade nicht steht
 * (useHomeAssistant gibt dann null zurück). null: keine Android-App.
 */
export function useHaStatus(): HaState["status"] | null {
  const [status, setStatus] = useState<HaState["status"] | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("ha");
    if (q === "mock" || q === "offline") installMock(q === "offline");
    const bridge = window.HaBridge;
    if (!bridge) return;
    try {
      setStatus((JSON.parse(bridge.getState()) as HaState).status);
    } catch {
      /* noch nicht bereit */
    }
    const onEvent = (e: Event) => setStatus((e as CustomEvent<HaState>).detail.status);
    window.addEventListener("homeassistant", onEvent);
    return () => window.removeEventListener("homeassistant", onEvent);
  }, []);
  return status;
}

/* ---------- Geräte für die Zuhause-Seite ---------- */

/** Geräte-IDs aus Home Assistant beginnen mit "ha:", damit die Befehle richtig landen */
export const HA_PREFIX = "ha:";

const gone = (e: HaEntity | undefined): e is undefined => !e || e.s === "unavailable" || e.s === "unknown";
const nameOf = (cfg: HaDevice | undefined, e: HaEntity, id: string) =>
  cfg?.name ?? (typeof e.a.friendly_name === "string" ? e.a.friendly_name : id);

/** Lampen, Steckdosen und Lautsprecher aus Home Assistant im Format der Zuhause-Seite */
export function haDevices(ha: HomeAssistant): SmartDevice[] {
  const { entities } = ha.state;
  const out: SmartDevice[] = [];

  if (HOME_ASSISTANT.allLights) {
    for (const [id, e] of Object.entries(entities)) {
      if (!id.startsWith("light.") || gone(e)) continue;
      const modes = Array.isArray(e.a.supported_color_modes) ? (e.a.supported_color_modes as string[]) : [];
      const b = typeof e.a.brightness === "number" ? e.a.brightness : null;
      out.push({
        id: HA_PREFIX + id,
        name: nameOf(undefined, e, id),
        room: HOME_ASSISTANT.lightRooms[id] ?? null,
        kind: "light",
        on: e.s === "on",
        level: e.s === "on" && b !== null ? Math.max(1, Math.round(b / 2.55)) : null,
        dimmable: modes.some((m) => m !== "onoff"),
      });
    }
  }

  for (const cfg of HOME_ASSISTANT.plugs) {
    const e = entities[cfg.entity];
    if (gone(e)) continue;
    out.push({ id: HA_PREFIX + cfg.entity, name: nameOf(cfg, e, cfg.entity), room: cfg.room ?? null, kind: "plug", on: e.s === "on", level: null, dimmable: false });
  }

  for (const cfg of HOME_ASSISTANT.speakers) {
    const e = entities[cfg.entity];
    if (gone(e)) continue;
    out.push({
      id: HA_PREFIX + cfg.entity,
      name: nameOf(cfg, e, cfg.entity),
      room: cfg.room ?? null,
      kind: "speaker",
      on: e.s !== "off",
      level: null,
      dimmable: false,
      playing: e.s === "playing",
      volume: typeof e.a.volume_level === "number" ? Math.round(e.a.volume_level * 100) : null,
      media: true,
    });
  }
  return out;
}

/** Befehle der Zuhause-Seite in Home-Assistant-Dienste übersetzen */
export function haCommands(ha: HomeAssistant) {
  const entity = (id: string) => id.slice(HA_PREFIX.length);
  const domain = (id: string) => entity(id).split(".")[0];
  return {
    setOn(id: string, on: boolean) {
      const d = domain(id);
      // Sonos lässt sich nicht ausschalten, nur anhalten
      if (d === "media_player") return ha.call(d, on ? "media_play" : "media_pause", { entity_id: entity(id) });
      ha.call(d, on ? "turn_on" : "turn_off", { entity_id: entity(id) });
    },
    setLevel(id: string, percent: number) {
      if (percent <= 0) return ha.call("light", "turn_off", { entity_id: entity(id) });
      ha.call("light", "turn_on", { entity_id: entity(id), brightness_pct: Math.round(percent) });
    },
    setPlaying(id: string, play: boolean) {
      ha.call("media_player", play ? "media_play" : "media_pause", { entity_id: entity(id) });
    },
    skip(id: string, direction: number) {
      ha.call("media_player", direction < 0 ? "media_previous_track" : "media_next_track", { entity_id: entity(id) });
    },
    setVolume(id: string, percent: number) {
      ha.call("media_player", "volume_set", { entity_id: entity(id), volume_level: Math.max(0, Math.min(100, percent)) / 100 });
    },
  };
}
