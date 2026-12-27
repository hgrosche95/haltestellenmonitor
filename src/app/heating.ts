"use client";

import { useEffect, useState } from "react";
import type { ClimateResponse, ClimateRoom } from "@/lib/types";
import { useHomeAssistant, type HaState } from "./homeassistant";

const rooms = [
  ["Wohnzimmer", "_4", "alpstuga_air_quality_monitor", "wohnzimmer"],
  ["Büro", "", "buro_timmerflotte_6", "buro"],
  ["Schlafzimmer", "_3", "schlafzimmer_timmerflotte_4", "schlafzimmer"],
  ["Küche", "_2", "kuche_timmerflotte_9", "kuche"],
] as const;

function numeric(x: unknown) {
  return typeof x === "number" || (typeof x === "string" && x.trim()) ? Number(x) : NaN;
}

export function localClimate(e: HaState["entities"]): ClimateResponse {
  return { configured: true, updatedAt: new Date().toISOString(), rooms: rooms.map(([name,suffix,ikea,key], i) => {
    const entity = "climate.smart_radiator_thermostat_x"+suffix;
    const c = e[entity];
    const value = (id: string) => numeric(e["sensor."+id]?.s);
    const t = value(ikea+"_temperatur");
    const h = value(ikea+"_luftfeuchtigkeit");
    const useIkea = !!ikea && Number.isFinite(t);
    const humidity = useIkea ? h : value("smart_radiator_thermostat_x_luftfeuchtigkeit"+suffix);
    const actual = numeric(c?.a.temperature);
    const memo = "input_text."+key+"_regelwert";
    const [base, applied] = (e[memo]?.s ?? "").split(":").map(Number);
    const corrected = Number.isFinite(base) && applied === actual && base !== actual;
    const available = c?.s === "off" || (c?.s === "heat" && Number.isFinite(actual));
    return {
      name, entity, id: available ? -(i+1) : undefined,
      source: useIkea ? "IKEA" : "tado",
      temperature: useIkea ? t : numeric(c?.a.current_temperature),
      humidity: humidity >= 0 && humidity <= 100 ? Math.round(humidity) : undefined,
      target: available && c.s === "heat" ? (corrected ? base : actual) : undefined,
      correction: corrected ? memo : undefined,
      note: available ? undefined : "Heizung offline",
      heatingPower: 0, // Matter meldet hier keine Ventilöffnung.
    };
  }) };
}

export function useHeating(enabled = true) {
  const ha = useHomeAssistant();
  const [cloud,setCloud] = useState<ClimateResponse | null>(null);
  const [nonce,setNonce] = useState(0);
  const local = !!ha;
  useEffect(() => {
    if (!enabled || local) return;
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch("/api/climate",{cache:"no-store"});
        if (res.ok) {
          const data = await res.json();
          if (alive) setCloud(data);
        }
      } catch { /* Letzten Stand behalten */ }
    };
    // Erst die Android-Brücke starten lassen.
    const start = setTimeout(poll, 1500);
    const interval = setInterval(poll, 15*60_000);
    return () => { alive=false; clearTimeout(start); clearInterval(interval); };
  },[enabled,local,nonce]);
  return { data: ha ? localClimate(ha.state.entities) : cloud, reload: () => setNonce(n=>n+1) };
}

async function post(path: string, body: object) {
  const res = await fetch("/api/climate/"+path, {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body),
  });
  if (!res.ok) throw new Error("tado nicht erreichbar");
}

export async function setRoom(room: ClimateRoom, body: {action:string; temperature?:number}) {
  const id = room.entity;
  if (!id) return post("room",{id:room.id,...body});
  if (body.action === "resume") {
    const res = await fetch("/api/climate",{cache:"no-store"});
    const data: ClimateResponse = await res.json();
    const matches = data.rooms.filter(r=>r.name===room.name);
    if (!res.ok || matches.length!==1 || matches[0].id===undefined) throw new Error("Zeitplan in tado öffnen");
    return post("room",{id:matches[0].id,action:"resume"});
  }
  const bridge = window.HaBridge;
  if (!bridge || room.id === undefined) throw new Error("Heizung offline");
  const off = body.action === "off";
  const temp = body.temperature;
  if (!off && (body.action !== "set" || temp === undefined || !(temp>=5 && temp<=25))) throw new Error("Ungültiges Ziel");
  const read = (): HaState => JSON.parse(bridge.getState());
  const before = read();
  if (before.status !== "ready" || !["heat","off"].includes(before.entities[id]?.s)) throw new Error("Heizung offline");
  const reset = !off && room.correction && numeric(before.entities[id].a.temperature) === temp;
  await new Promise<void>((resolve,reject)=>{
    const finish = (ok:boolean) => {
      window.removeEventListener("homeassistant",check);
      clearTimeout(timer);
      if (ok) resolve(); else reject(new Error("Heizung bestätigt nicht"));
    };
    const check = () => {
      const state = read();
      const c = state.entities[id];
      if (state.status !== "ready") return finish(false);
      if (off ? c?.s==="off" : c?.s==="heat" && numeric(c.a.temperature)===temp &&
        (!reset || state.entities[room.correction!]?.s==="idle")) finish(true);
    };
    const timer = setTimeout(()=>finish(false),10000);
    window.addEventListener("homeassistant",check);
    try {
      if (reset) bridge.callService("input_text","set_value",JSON.stringify({entity_id:room.correction,value:"idle"}));
      else bridge.callService("climate",off?"set_hvac_mode":"set_temperature",
        JSON.stringify({entity_id:id,hvac_mode:off?"off":"heat",temperature:off?undefined:temp}));
      check();
    } catch { finish(false); }
  });
}

export async function setAll(list: ClimateRoom[], action: "off"|"resume") {
  if (action==="off" && list.some(r=>r.entity)) {
    await Promise.all(list.map(r=>setRoom(r,{action})));
  } else await post("all",{action});
}
