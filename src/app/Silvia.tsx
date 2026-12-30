"use client";

import { useEffect, useRef, useState } from "react";
import { useSilviaDisplay } from "./useSilviaDisplay";
import { createPortal } from "react-dom";
import { useHomeAssistant, type HomeAssistant } from "./homeassistant";

const plug = "switch.kuche_kaffeemaschine_silvia";
const timer = "timer.silvia_abschaltung";
const warmupMs = 20 * 60_000;
const waits = [30, 60, 90];
const planId = "input_boolean.silvia_wochenplan";
const timeId = "input_datetime.silvia_zielzeit";

function WeekPlan({ha}: {ha: HomeAssistant}) {
  const entities = ha.state.entities;
  const enabled = entities[planId]?.s;
  const target = entities[timeId]?.s?.slice(0,5);
  const [edit,setEdit] = useState(target);
  const [pending,setPending] = useState("");
  const [error,setError] = useState(false);
  useEffect(()=>setEdit(target),[target]);
  useEffect(()=>{
    if (!pending) return;
    if (pending === enabled || pending === target) { setPending(""); return; }
    const id = setTimeout(()=>{setPending("");setError(true);},8000);
    return ()=>clearTimeout(id);
  },[pending,enabled,target]);
  if (!["on","off"].includes(enabled) || !/^\d\d:\d\d$/.test(target??"")) return null;
  const active = enabled === "on";
  const ready = entities["automation.silvia_wochenplan"]?.s === "on" &&
    entities["automation.silvia_abschalttimer"]?.s === "on";
  const changed = edit !== target;
  const [hour,min] = (edit||target).split(":").map(Number);
  const minutes = hour*60+min-warmupMs/60000;
  const start = clock((minutes+1440)%1440);
  function save() {
    setError(false);
    setPending(changed ? edit : active?"off":"on");
    try {
      if (changed) ha.call("input_datetime","set_datetime",{entity_id:timeId,time:edit+":00"});
      else ha.call("input_boolean",active?"turn_off":"turn_on",{entity_id:planId});
    } catch { setPending("");setError(true); }
  }
  return <section className="sv-time">
    <b>Mo–Fr · {active?"Plan an":"Plan aus"}</b>
    <div><label htmlFor="silvia-time">Bereit um</label>
      <input id="silvia-time" type="time" value={edit??""} disabled={!!pending} onChange={ev=>setEdit(ev.target.value)}/>
      <button disabled={!!pending || !edit || (!ready && !active)} onClick={save}>
        {pending?"Speichert …":changed?"Speichern":active?"Deaktivieren":"Aktivieren"}</button></div>
    <small>{ready ? "Start um "+start+(minutes<0?" am Vortag":"")+" · Aus nach 45 Min." : "Plan nicht verfügbar"}</small>
    <p className="sv-note">Nur unter Aufsicht nutzen. Vor jedem Start Wasserstand und Schalter prüfen. Der Plan wiederholt sich wöchentlich.</p>
    {error && <p role="alert">Keine Bestätigung. Plan prüfen.</p>}
  </section>;
}

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return [Math.floor(s/60), s%60].map(n => String(n).padStart(2, "0")).join(":");
}

function Cup() {
  return <svg width="26" height="26" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" aria-hidden>
    <path d="M4 10h16v6a8 7 0 0 1-16 0zM20 11h2a3.5 3.5 0 0 1 0 7h-2M3 25h20M9 7c2-2-2-3 0-5m6 5c2-2-2-3 0-5"/>
  </svg>;
}

function Espresso() {
  const [start, setStart] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const running = start !== null;
  useEffect(() => {
    if (start === null) return;
    const id = setInterval(() => setElapsed(performance.now()-start),100);
    return () => clearInterval(id);
  }, [start]);
  return <section className="sv-shot">
    <div><small>Bezugszeit · manuell</small><strong>{clock(elapsed/1000)}</strong></div>
    <button onClick={() => {
      if (start === null) { setElapsed(0); setStart(performance.now()); }
      else { setElapsed(performance.now()-start); setStart(null); }
    }}>{running ? "Stopp" : elapsed ? "Neu starten" : "Start"}</button>
  </section>;
}

const windowSeconds = 30;

function readLog(raw?:string) {
  const [,heats,pumps,events] = (raw??"").split("|");
  const points = (events??"").split(",").filter(v=>/^\d{10}[himpx]$/.test(v))
    .map(v=>({time:Number(v.slice(0,-1))*1000,kind:v.slice(-1)}));
  const counts=pumps?.split(",");
  const stats=counts?.length===3 ? counts : null;
  const lastPump=points.map(p=>p.kind).lastIndexOf("p");
  const start=points[lastPump], end=points[lastPump+1];
  const seconds=start && end ? (end.time-start.time)/1000 : 0;
  const flush=seconds>=1 && seconds<=8 && end.kind!=="x";
  const label=flush?"Vermutlicher Leerbezug":seconds>=15 && seconds<=45 && end.kind!=="x"?"Vermutlicher Kaffee":"Pumpensignal";
  return {heats,stats,points,seconds,flush,label,end};
}

function Trend({log,now}:{log:ReturnType<typeof readLog>;now:number}) {
  const pos=(t:number)=>Math.max(0,Math.min(360,360+(t-now)/5000));
  const time=(t:number)=>new Date(t).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"});
  return <section className="sv-time sv-trend">
    <b>Heizverlauf · 30 Min.</b>
    {log.points.length ? <>
      <svg viewBox="0 0 360 112" role="img" aria-label="Erkannte Heizphasen und Pumpensignale in den letzten 30 Minuten">
        <path stroke="#dfd5c9" d="M0 22H360M0 54H360M0 86H360"/>
        {log.points.map(({time:t,kind},i)=>{
          const end=log.points[i+1]?.time??now;
          if(pos(end)<=0 || t>now || !["h","p"].includes(kind))return null;
          const heat=kind==="h";
          return <rect key={i} x={pos(t)} y={heat?18:60} width={Math.max(2,pos(end)-pos(t))} height={heat?68:26} rx="2" fill={heat?"#c37724":"#7859ad"}/>;
        })}
        {[0,1,2,3].map(i=><text key={i} fontSize="13" fill="#624f42" x={120*i} y="107" textAnchor={i===0?"start":i===3?"end":"middle"}>{time(now-(3-i)*600000)}</text>)}
      </svg>
      <small><b style={{color:"#985110"}}>■ Heizung</b>　<b style={{color:"#624299"}}>■ Pumpe</b></small>
      {log.seconds>0 && log.seconds<=120 && <p>{log.label} · ca. {log.seconds} s</p>}
      <details><summary>Tagesstatistik</summary>
        {log.stats ? <>
          <div className="sv-counts">{["Kaffee","Leerbezüge","Unklar"].map((name,i)=>
            <span key={name}><b>{log.stats![i]}</b>{name}</span>)}</div>
          <small>{log.heats} Heizphasen · Schätzung nach Pumpendauer</small>
        </> : <small>Noch keine aufgeschlüsselten Daten</small>}
      </details>
    </> : <p>Warte auf Verlaufsdaten</p>}
  </section>;
}
export function Silvia({ quick = false, kitchen }: { quick?: boolean; kitchen?: {now:number;free:boolean;ringing:boolean} }) {
  const ha = useHomeAssistant();
  const display = useSilviaDisplay(!!kitchen && !ha);
  const e = ha?.state.entities ?? display;
  const state = e?.[plug]?.s;
  const on = state === "on";
  const online = on || state === "off";
  const raw = e?.["sensor.kuche_kaffeemaschine_silvia_leistung"]?.s;
  const w = raw?.trim() ? Number(raw) : NaN;
  const watts = Number.isFinite(w) && w >= 0 ? Math.round(w).toLocaleString("de-DE")+" W" : "– W";
  const since = Number(e?.["sensor.silvia_einschaltzeit"]?.s)*1000;
  const countdown = e?.[timer];
  const finish = Date.parse(String(countdown?.a.finishes_at));
  const active = countdown?.s === "active";
  const automation = e?.["automation.silvia_abschalttimer"]?.s === "on";
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [pending, setPending] = useState<"on"|"off"|"active"|"idle"|null>(null);
  const [error, setError] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const showTimer = quick && on && active && Number.isFinite(finish);
  const log = readLog(e?.["sensor.silvia_verlauf"]?.s);
  const event = log.points[log.points.length-1];
  const pump = on && event?.kind==="p" && event.time>=since && event.time<=now+2000 ? event.time : 0;
  const offsetKey=kitchen?"silvia:kitchen-offset-v2":"silvia:offset-v2";
  const [offset,setOffset]=useState(5);
  useEffect(()=>{
    try {
      const saved=localStorage.getItem(offsetKey);
      const old=localStorage.getItem("silvia:offset");
      const n=saved!==null ? Number(saved) : kitchen ? Number(old)+5 :
        old===null || Number(old)===3 ? 5 : Number(old);
      if(Number.isInteger(n) && n>=0 && n<=13)setOffset(n);
    }catch{}
  },[offsetKey]);
  const [manual,setManual] = useState(0);
  const [ignored,setIgnored] = useState(0);
  const [stopped,setStopped] = useState<{at:number;seconds:number}|null>(null);
  const shot = manual || (pump>ignored && now-pump<120000 ? pump-offset*1000 : 0);
  const [tick,setTick] = useState(Date.now);
  useEffect(()=>{
    if(!open || !shot)return;
    const sync=()=>setTick(Date.now());
    sync();
    const id=setInterval(sync,200);
    return ()=>clearInterval(id);
  },[open,shot]);
  useEffect(()=>{if(!open || !online || !on){setManual(0);setStopped(null);}},[open,online,on]);
  const elapsed = Math.max(0,Math.floor((tick-shot)/1000));
  const endedAt=log.end?.time??0;
  const manualResult=stopped && now-stopped.at<10000 ? stopped.seconds : null;
  const autoResult=endedAt-log.seconds*1000>Math.max(ignored,since) &&
    log.seconds>=9 && log.seconds<=120 && now-endedAt<10000 && log.end?.kind!=="x"
    ? log.seconds+offset : null;
  const result=!shot && on ? manualResult??autoResult : null;
  function tapShot(){
    if(shot){
      setStopped({at:Date.now(),seconds:Math.max(0,Math.floor((Date.now()-shot)/1000))});
      setIgnored(Date.now());
      setManual(0);
    }else{
      const t=Date.now();
      setTick(t);setManual(t);setStopped(null);
    }
  }
  const seen=useRef(0);
  const kitchenNow = kitchen?.now??0;
  const eligible = kitchen && kitchen.free && on && since>0 && kitchenNow>=since+warmupMs;
  useEffect(()=>{
    if(!eligible || open || document.hidden || document.querySelector("dialog[open]"))return;
    if(seen.current===since)return;
    try{if(localStorage.getItem("silvia:shown")===String(since))return;}catch{}
    seen.current=since;
    setNow(Date.now());setOpen(true);
  },[eligible,open,since,kitchenNow]);

  useEffect(()=>{
    if(open && kitchen && since>0 && on){
      seen.current=since;
      try{localStorage.setItem("silvia:shown",String(since));}catch{}
    }
    if(kitchen?.ringing)setOpen(false);
  },[open,kitchen?.ringing,since,on,!!kitchen]);
  const warmup = on && since > 0 && since <= now;
  const [wait, setWait] = useState(60);
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem("silvia:wait"));
      if (waits.includes(saved)) setWait(saved);
    } catch { /* Speicher im WebView optional */ }
  }, []);
  const cycle = Number(e?.["sensor.silvia_heizzyklus"]?.s) * 1000;
  const age = Math.floor((now-cycle)/1000);
  const valid = cycle >= since && age >= 0 && w >= 0 && w < 10 && warmup;
  const windowOpen = valid && age >= wait && age < wait + windowSeconds;
  const timing = valid && age < wait + windowSeconds;
  // Only a measured heating edge can open the green window.
  const heatingAge = cycle<0 ? Math.floor((now+cycle)/1000) : -1;
  const afterFlush = log.flush && log.end.time>=since && now-log.end.time<120000 && cycle<log.end.time;
  const estimateHeat = afterFlush ? 60 : 45;
  const predicted = heatingAge>=0 && heatingAge<90 && w>=800 ? Math.max(0,estimateHeat-heatingAge)+wait :
    valid && !timing && age<840 ? 840-age+45+wait : 0;
  const context = afterFlush ? (w>=800 ? "Leerbezug · heizt nach" : "Leerbezug · warte auf Heizung") :
    w>=800 ? "Heizt" : "Nächstes Fenster";
  const cycleText = !Number.isFinite(cycle) || !Number.isFinite(w) ? "Zyklusdaten fehlen" :
    predicted ? (afterFlush?"Leerbezug · ":"")+"Bezug in ca. "+clock(predicted) :
    afterFlush ? context :
    w >= 800 ? "Heizt · Zyklus läuft" :
    !valid ? "Ab Heizstart ca. "+clock(45+wait)+" bis zum Fenster" :
    age < wait ? "Bezugsfenster in " + (wait-age) + " s" :
    windowOpen ? "Bezugsfenster · noch " + (wait+windowSeconds-age) + " s" :
    "Heizstart erwartet · dann ca. "+clock(45+wait);
  const left = Math.max(0, since + warmupMs - now);
  const earlyStop = active && automation && finish < since + warmupMs;
  const progress = result!==null ? <div className="sv-warm">Letzter Bezug · ca. {clock(result)}</div> :
    pump && shot ? <div className="sv-warm">Pumpe · ca. {clock(Math.max(0,(now-shot)/1000))}</div> : warmup && (
    <div className="sv-warm">
      <b>{left === 0 ? "Vorwärmzeit erreicht" : left < 60_000 ? "Noch unter 1 Min." :
        "Bereit in ca. " + Math.ceil(left / 60_000) + " Min."}</b>
      {left > 0 ? <progress aria-label="Geschätzte Vorwärmzeit" max={warmupMs} value={warmupMs - left} /> :
        <div className={"sv-cycle"+(windowOpen?" ready":"")}>
          <b>{cycleText}</b>
          {timing && <progress aria-label="Geschätztes Bezugsfenster" max={windowOpen?windowSeconds:wait}
            value={windowOpen?wait+windowSeconds-age:age} />}
          {timing && <small>Schätzung · nur im Brühmodus</small>}
        </div>}
      {earlyStop && left > 0 && <em>Timer schaltet vorher aus</em>}
    </div>
  );
  useEffect(() => {
    if (!open && !(quick && on)) return;
    setNow(Date.now());
    const sync = () => setNow(Date.now());
    const id = setInterval(sync, 500);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [open, quick, on, since]);
  useEffect(() => {
    if (!open) return;
    const dialog = panel.current!;
    dialog.showModal();
    return () => {dialog.close(); trigger.current?.focus();};
  }, [open]);
  useEffect(() => {
    if (!pending) return;
    if (pending === state || pending === countdown?.s) { setPending(null); return; }
    const id = setTimeout(() => {setError(true);setPending(null);},8000);
    return () => clearTimeout(id);
  }, [state, countdown?.s, pending]);
  useEffect(() => {setConfirm(false);}, [state,open]);

  function send(action: "turn_on"|"turn_off"|"start"|"cancel", minutes = 0) {
    if (!ha || pending || !online) return;
    const timing = action === "start" || action === "cancel";
    setError(false);
    setPending(action === "start" ? "active" : action === "cancel" ? "idle" : action === "turn_on" ? "on" : "off");
    setConfirm(false);
    try {
      ha.call(timing ? "timer" : "switch", action, {
        entity_id: timing ? timer : plug,
        ...(minutes ? {duration: minutes*60} : {}),
      });
    } catch { setPending(null); setError(true); }
  }
  const [hasBridge, setHasBridge] = useState(false);
  useEffect(() => setHasBridge(Boolean(window.HaBridge)), []);
  const offline = hasBridge || kitchen ? "Offline" : "Stoppuhr";
  const status = !online ? offline : !on ? "Aus" : w >= 800 ? "Heizt" : w >= 30 && w <= 80 ? "Pumpe?" : "Ein";
  const lastTap = useRef(-Infinity);
  if (quick && !hasBridge && !ha) return null;
  const launch = (
    <button type="button" ref={trigger} className={"sv-launch"+(on?" sv-on":"")} aria-haspopup="dialog"
      onClick={() => {setNow(Date.now());setOpen(true);}}>
      <Cup/><b>Silvia</b><span>{quick && pending ? "Schaltet …" : status}{on ? " · "+watts : ""}</span>
      {showTimer && <span className="sv-remaining">
        {!automation ? "Abschaltung inaktiv" : finish > now ? "Aus in "+clock(Math.ceil((finish-now)/1000)) : "Status prüfen"}
      </span>}
    </button>
  );
  return <>
    {quick ? <section className="sv-quick" aria-label="Kaffeemaschine">
      {launch}
      <button type="button" className="sv-power-toggle" disabled={!online || !!pending}
        aria-label={on ? "Silvia ausschalten" : "Silvia einschalten"}
        onClick={() => {
          // Ein schneller Doppeltipp darf die bestätigte Aktion nicht umkehren.
          const time = performance.now();
          if (time - lastTap.current < 750) return;
          lastTap.current = time;
          send(on ? "turn_off" : "turn_on");
        }}>
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M12 2v10M7 5a9 9 0 1 0 10 0"/>
        </svg>
      </button>
      {progress}
      {e?.[planId]?.s === "on" && <div className="sv-schedule">
        Mo–Fr · {automation && e?.["automation.silvia_wochenplan"]?.s==="on" && /^\d\d:\d\d/.test(e?.[timeId]?.s??"")
          ? "Bereit um "+e[timeId].s.slice(0,5) : "Plan prüfen"}
      </div>}
      {error && <small role="alert">Keine Bestätigung. Bitte an der Steckdose prüfen.</small>}
    </section> : launch}
    {open && createPortal(<dialog className={"sv"+(warmup?" sv-wide":"")} ref={panel} aria-label="Rancilio Silvia"
      onCancel={ev=>{ev.preventDefault();setOpen(false);}}
      onClick={ev=>{ev.stopPropagation();if(ev.target===panel.current)setOpen(false);}}
      onPointerDown={ev=>ev.stopPropagation()} onTouchStart={ev=>ev.stopPropagation()} onTouchEnd={ev=>ev.stopPropagation()}>
      <div className="sv-body">
        <header><Cup/><h2>Rancilio Silvia</h2><button aria-label="Schließen" onClick={()=>setOpen(false)}>×</button></header>
        {online ? <>
          <section className="sv-power">
            <div><small>Steckdose {on?"ein":"aus"}{on && since>0 && since<=now ? " · seit "+Math.floor((now-since)/60000)+" Min." : ""}</small>
              <strong>{watts}</strong></div>
            {ha ? <button disabled={!!pending} onClick={()=>on ? send("turn_off") : setConfirm(!confirm)}>
              {on?"Ausschalten":confirm?"Abbrechen":"Einschalten"}
            </button> : <small>Nur Anzeige</small>}
          </section>
          {warmup && <>
          <section className={"sv-guide "+(shot?"brewing":windowOpen?"ready":"")}>
            <small>{shot ? manual?"Manuelle Stoppuhr":"Pumpe erkannt · geschätzt" : predicted && !left ? context+" · Schätzung" : "Nur im Brühmodus · Schätzung"}</small>
            {result!==null ? <><h3>Letzter Bezug</h3><strong>{clock(result)}</strong><small>{manualResult!==null?"Manuell gestoppt":"Geschätzte Bezugszeit"}</small></> : <>
            <h3>{shot?"Bezugszeit":left>0?"Vorwärmen":windowOpen?"Jetzt beziehen":timing?"Noch warten":predicted?"Bezug in ca.":cycleText}</h3>
            {!shot && !left && predicted>0 && <strong>{clock(predicted)}</strong>}
            {(shot || timing || left>0) ? <strong>{clock(shot?elapsed:left>0?Math.ceil(left/1000):windowOpen?wait+windowSeconds-age:wait-age)}</strong> : null}
            {!shot && <small>{left>0?"bis zur Vorwärmzeit":timing?(windowOpen?"im Bezugsfenster":"bis zum Bezugsfenster"):"20 Min. Vorwärmzeit erreicht"}{valid?" · Heizende vor "+clock(age):""}</small>}
            </>}
            <button onClick={tapShot}>{shot?"Uhr stoppen":"Stoppuhr starten"}</button>
            {earlyStop && left>0 && <small>Timer schaltet vorher aus</small>}
          </section>
          <Trend log={log} now={now}/>
          </>}
          {warmup && <section className="sv-time">
            <b>Heizzyklus-Assistent</b>
            <p className="sv-note">Nach 20 Min. Vorwärmen · keine Temperaturmessung. Wartezeit ab Heizende für das 30-Sekunden-Fenster. Nach Dampfbezug nicht verwenden.</p>
            <div>{waits.map(n => <button key={n} aria-pressed={wait===n} onClick={()=>{
              setWait(n);
              try { localStorage.setItem("silvia:wait",String(n)); } catch { /* nur Sitzung */ }
            }}>{n} s</button>)}</div>
          </section>}
          {on && <section className="sv-time">
            <label>Startkorrektur · +{offset} s
              <input style={{width:"100%"}} type="range" min="0" max="13" value={offset}
                onChange={ev=>{const n=Number(ev.target.value);setOffset(n);try{localStorage.setItem(offsetKey,String(n));}catch{}}}/>
            </label>
            <p className="sv-note">Nur für den automatischen Start auf diesem Gerät. Bei verspäteter Erkennung Sekunden hinzufügen.</p>
          </section>}
          {confirm && !on && <section className="sv-confirm">
            Nur vor Ort und beaufsichtigt einschalten. Wasserstand und Schalter geprüft?
            <button disabled={!!pending} onClick={()=>send("turn_on")}>Jetzt einschalten</button>
          </section>}
          {!warmup && <small>Wattwerte können verzögert sein.</small>}
          {on && ha && <section className="sv-time">
            <b>Automatisch ausschalten</b>
            {active || countdown?.s==="paused" ?
              <div><span>{active && Number.isFinite(finish) ? "In "+clock((finish-now)/1000) : active?"Timer aktiv":"Pausiert"}</span>
              <button disabled={!!pending} onClick={()=>send("cancel")}>Abbrechen</button></div>
              : automation && countdown?.s==="idle" ? <div>{[15,30,45,60].map(n=>
                <button key={n} disabled={!!pending} onClick={()=>send("start",n)}>{n} Min.</button>)}</div> : null}
            {(!automation || !["active","paused","idle"].includes(countdown?.s??"")) && <p>Abschaltung nicht verfügbar</p>}
          </section>}
        </> : <p>Keine Verbindung zu Home Assistant. Die Stoppuhr funktioniert auch offline.</p>}
        {pending && <small role="status">Warte auf Bestätigung …</small>}
        {error && <p role="alert">Keine Bestätigung. Bitte an der Steckdose prüfen.</p>}
        {ha && <WeekPlan ha={ha}/>}
        {!warmup && <Espresso/>}
        <small>Auch Leerbezüge können die Uhr starten. Gleichzeitiges Heizen kann die Pumpe verdecken. Die manuelle Uhr endet beim Schließen. Der Abschalttimer läuft in Home Assistant weiter.</small>
      </div>
    </dialog>,document.body)}
  </>;
}
