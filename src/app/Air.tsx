"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useHomeAssistant } from "./homeassistant";

type Point = [number, number | null];
type History = {end: number; co2?: Point[]; pm?: Point[]};
const day = 86_400_000;
const prefix = "sensor.alpstuga_air_quality_monitor_";
const display = "switch.alpstuga_air_quality_monitor_display";
const ratings: Record<string, [string,string]> = {
  good: ["Gut","green"], fair:["Mäßig","yellow"], moderate:["Mäßig","yellow"],
  poor:["Schlecht","orange"], very_poor:["Sehr schlecht","red"], extremely_poor:["Extrem schlecht","red"],
};

function useHistory(open: boolean) {
  const [data,setData] = useState<History>();
  const [error,setError] = useState("");
  useEffect(()=>{
    if (!open) return;
    setData(undefined);
    setError("");
    if (!window.HaBridge?.requestAirHistory) {
      setError("Für den Verlauf bitte die Android-App aktualisieren.");
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    function failed() { setError("Verlauf nicht erreichbar. Neuer Versuch in einer Minute."); }
    function received(event: Event) {
      clearTimeout(timer);
      const next = (event as CustomEvent<History|null>).detail;
      if (!next?.end) return failed();
      setError("");
      setData(next);
    }
    function request() {
      if (document.hidden) return;
      clearTimeout(timer);
      timer = setTimeout(failed,18_000);
      try { window.HaBridge?.requestAirHistory?.(); } catch { failed(); }
    }
    window.addEventListener("airhistory",received);
    document.addEventListener("visibilitychange",request);
    request();
    const loop = setInterval(request,60_000);
    return ()=>{
      clearInterval(loop);
      clearTimeout(timer);
      window.removeEventListener("airhistory",received);
      document.removeEventListener("visibilitychange",request);
    };
  },[open]);
  return {data,error};
}

// Recorder returns changes. Hold each state until the next report, never bridge missing data.
function series(points: Point[],end: number) {
  const start = end-day;
  const segments: [number,number][][] = [];
  let line: [number,number][] = [];
  let max = 0;
  let min = Infinity;
  for (let i=0;i<points.length;i++) {
    const [time,value] = points[i];
    const until = Math.min(end,points[i+1]?.[0] ?? end);
    if (until<start || time>end) continue;
    if (value===null || !Number.isFinite(value)) { line=[]; continue; }
    if (!line.length) segments.push(line);
    max=Math.max(max,value);
    min=Math.min(min,value);
    line.push([Math.max(time,start),value],[until,value]);
  }
  const span = Math.max(1,max-min);
  const paths = segments.map(s=>s.map(([t,v],i)=>
    (i?"L":"M")+((t-start)*300/day).toFixed(2)+" "+(85-(v-min)*72/span).toFixed(2)).join(""));
  return {paths,max,min};
}

function Plot({history,kind,value}: {history?:History;kind:"co2"|"pm";value:string}) {
  const co2=kind==="co2";
  const label=co2?"Kohlendioxid · CO₂":"Feinstaub · PM2,5";
  const color=co2?"#22765f":"#ad6029";
  const graph=useMemo(()=>history && series(history[kind]??[],history.end),[history,kind]);
  return <div className="plot">
    <div className="split"><div className="label">{label}</div>
      {!!graph?.paths.length && <span className="hint">Max. {graph.max.toLocaleString("de-DE")}</span>}
    </div>
    <div className="reading">{value} <span>{co2?"ppm":"µg/m³"}</span></div>
    {graph && (graph.paths.length ? <>
      <svg viewBox="0 0 300 100" className="graph" preserveAspectRatio="none" role="img"
        aria-label={label+" · 24 Stunden, Minimum "+graph.min+", Maximum "+graph.max}>
        <path d="M0 13H300M0 49H300M0 85H300" stroke="currentColor" opacity=".18" strokeDasharray="3 4"/>
        {graph.paths.map((d,i)=><path key={i} d={d} fill="none" stroke={color} strokeWidth="1.8"
          strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>)}
      </svg>
      <div className="axes"><span>−24 h</span><span>−18 h</span><span>−12 h</span><span>−6 h</span><b>Jetzt</b></div>
    </> : <span className="hint">Noch keine Messwerte im Verlauf</span>)}
  </div>;
}

export function Air({phone=false,dark=false,inline=false}:{phone?:boolean;dark?:boolean;inline?:boolean}) {
  const ha=useHomeAssistant();
  const entities=ha?.state.entities;
  const dialog=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false);
  const [pending,setPending]=useState("");
  const [failed,setFailed]=useState(false);
  const screen=entities?.[display]?.s;
  const available=!!entities?.[prefix+"kohlendioxid"] || !!entities?.[prefix+"pm25"];
  const {data,error}=useHistory((open || inline) && available);
  useEffect(()=>{
    if (!available) {setOpen(false);return;}
    if (!open) return;
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[open,available]);
  useEffect(()=>{
    if (!pending) return;
    if (screen===pending) {setPending("");return;}
    const timer=setTimeout(()=>{setPending("");setFailed(true);},8000);
    return ()=>clearTimeout(timer);
  },[pending,screen]);
  if (!available) return null;
  function toggle() {
    if (!ha || pending || (screen!=="on" && screen!=="off")) return;
    const next=screen==="on"?"off":"on";
    setFailed(false);
    setPending(next);
    try { ha.call("switch","turn_"+next,{entity_id:display}); }
    catch { setPending("");setFailed(true); }
  }
  function fmt(key:string,digits=0) {
    const raw=entities?.[prefix+key]?.s;
    return raw?.trim() && Number.isFinite(Number(raw)) ? Number(raw).toFixed(digits).replace(".",",") : "–";
  }
  const co2=fmt("kohlendioxid"),pm=fmt("pm25");
  const sensor=ratings[entities?.[prefix+"luftqualitat"]?.s??""]??["Unbekannt","gray"];
  const ventilate=Number(co2)>=1000;
  const [status,tone]=co2==="–" && pm==="–" ? ["Offline","gray"] :
    Number(co2)>2000 ? ["CO₂ hoch","red"] :
    ventilate && !["orange","red"].includes(sensor[1]) ? ["Lüften","yellow"] : sensor;
  const icon=<svg className="air-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
    <path d="M2 8h10a3 3 0 1 0-3-3M2 12h17a2.8 2.8 0 1 0-2.7-3.6M4 16h10a2.8 2.8 0 1 1-2.8 2.8"/>
  </svg>;
  const badge=<span className="good"><i className="dot"/>{status}</span>;
  return <>
    {inline ? <button className="m-air-history" type="button" data-tone={tone} aria-haspopup="dialog" onClick={()=>setOpen(true)}>
      <span className="m-air-split"><strong>{fmt("temperatur",1)} °C</strong>{fmt("luftfeuchtigkeit")} % Feuchte</span>
      <span className="m-air-split">{badge}<span>Details ›</span></span>
      <Plot kind="co2" value={co2} history={data}/>
      {!data && <span role="status">{error || "Verlauf wird geladen …"}</span>}
      <span className="m-air-split">Feinstaub PM2,5 <b>{pm} µg/m³</b></span>
    </button> : <button className={"air-card "+(phone?"phone":"wall")} data-tone={tone} aria-haspopup="dialog" onClick={()=>setOpen(true)}>
      {phone ? <>
        <span className="symbol">{icon}</span>
        <span><span className="ac">Raumluft</span>{badge}
          <span className="phonevals">CO₂ {co2} ppm<br/>PM2,5 {pm} µg/m³</span></span>
        <span className="arrow">›</span>
      </> : <>
        <span className="ac">{icon}Raumluft<span className="arrow">›</span></span>
        {badge}
        <span className="numbers">CO₂ <b>{co2} <small>ppm</small></b></span>
        <span className="numbers">PM2,5 <b>{pm} <small>µg/m³</small></b></span>
      </>}
    </button>}
    {open && createPortal(<dialog className="air-detail" ref={dialog} data-theme={dark?"dark":"light"} data-tone={tone}
      aria-label="Raumluft im Wohnzimmer" onCancel={()=>setOpen(false)}
      onPointerDown={e=>e.stopPropagation()} onPointerUp={e=>e.stopPropagation()}
      onClick={e=>{e.stopPropagation();if(e.target===dialog.current)setOpen(false);}}>
      <div className="air-body">
        <header><div><div className="eyebrow">WOHNZIMMER</div><h1>Raumluft</h1></div>
          <div className="airStatus">{badge}</div><button aria-label="Schließen" onClick={()=>setOpen(false)}>×</button></header>
        {ventilate && <p className="air-tip">CO₂ erhöht · Wohnzimmer lüften</p>}
        <div className="split topline"><b>Letzte 24 Stunden</b><span className="hint">IKEA ALPSTUGA</span></div>
        <div className="plots">
          <Plot history={data} kind="co2" value={co2}/>
          <Plot history={data} kind="pm" value={pm}/>
        </div>
        {(error || !data) && <p className="hint" role="status">{error || "Verlauf wird geladen …"}</p>}
        <div className="split tempbox">
          <div><div className="hint">Temperatur</div><b>{fmt("temperatur",1)} °C</b></div>
          <div><div className="hint">Luftfeuchtigkeit</div><b>{fmt("luftfeuchtigkeit")} %</b></div>
        </div>
        <div className="split airScreen">Display am Sensor
          {screen==="on" || screen==="off" ? <button className="toggle" role="switch" aria-label="Display am Sensor"
            aria-checked={screen==="on"} disabled={!!pending} onClick={toggle}><i/></button> : <small>Offline</small>}
        </div>
        {failed && <p role="alert">Display hat nicht reagiert.</p>}
        {data && <footer className="hint">Verlauf bis {new Date(data.end).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"})} · Lücken ohne Messwerte</footer>}
      </div>
    </dialog>,document.body)}
  </>;
}
