"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useHomeAssistant } from "./homeassistant";

const plug = "switch.kuche_kaffeemaschine_silvia";
const timer = "timer.silvia_abschaltung";
const warmupMs = 30 * 60_000;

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

export function Silvia({ quick = false }: { quick?: boolean }) {
  const ha = useHomeAssistant();
  const e = ha?.state.entities;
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
  const warmup = on && since > 0 && since <= now;
  const left = Math.max(0, since + warmupMs - now);
  const earlyStop = active && automation && finish < since + warmupMs;
  const progress = warmup && (
    <div className="sv-warm">
      <b>{left === 0 ? "Vorwärmzeit erreicht" : left < 60_000 ? "Noch unter 1 Min." :
        "Bereit in ca. " + Math.ceil(left / 60_000) + " Min."}</b>
      <progress aria-label="Geschätzte Vorwärmzeit" max={warmupMs} value={warmupMs - left} />
      {earlyStop && left > 0 && <em>Timer schaltet vorher aus</em>}
    </div>
  );
  useEffect(() => {
    if (!open && !(quick && on)) return;
    setNow(Date.now());
    const sync = () => setNow(Date.now());
    const id = setInterval(sync, open || showTimer ? 1000 : 5000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [open, quick, on, showTimer, since]);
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
  const offline = hasBridge ? "Offline" : "Stoppuhr";
  const status = !online ? offline : !on ? "Aus" : w >= 800 ? "Heizt" : w >= 30 && w <= 80 ? "Pumpe?" : "Ein";
  const lastTap = useRef(-Infinity);
  if (quick && !hasBridge && !ha) return null;
  const launch = (
    <button type="button" ref={trigger} className={"sv-launch"+(on?" sv-on":"")} aria-haspopup="dialog"
      onClick={() => {setNow(Date.now());setOpen(true);}}>
      <Cup/><b>Silvia</b><span>{status}{on ? " · "+watts : ""}</span>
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
        {pending ? "Schaltet …" : on ? "Ausschalten" : "Einschalten"}
      </button>
      {progress}
      {error && <small role="alert">Keine Bestätigung. Bitte an der Steckdose prüfen.</small>}
    </section> : launch}
    {open && createPortal(<dialog className="sv" ref={panel} aria-label="Rancilio Silvia"
      onCancel={ev=>{ev.preventDefault();setOpen(false);}}
      onClick={ev=>{ev.stopPropagation();if(ev.target===panel.current)setOpen(false);}}
      onPointerDown={ev=>ev.stopPropagation()} onTouchStart={ev=>ev.stopPropagation()} onTouchEnd={ev=>ev.stopPropagation()}>
      <div className="sv-body">
        <header><Cup/><h2>Rancilio Silvia</h2><button aria-label="Schließen" onClick={()=>setOpen(false)}>×</button></header>
        {online ? <>
          <section className="sv-power">
            <div><small>Steckdose {on?"ein":"aus"}{on && since>0 && since<=now ? " · seit "+Math.floor((now-since)/60000)+" Min." : ""}</small>
              <strong>{watts}</strong></div>
            <button disabled={!!pending} onClick={()=>on ? send("turn_off") : setConfirm(!confirm)}>
              {on?"Ausschalten":confirm?"Abbrechen":"Einschalten"}
            </button>
          </section>
          {progress}
          {warmup && <small>30 Min. ab Steckdose ein · Schätzung ohne Temperaturmessung</small>}
          {confirm && !on && <section className="sv-confirm">
            Nur vor Ort und beaufsichtigt einschalten. Wasserstand und Schalter geprüft?
            <button disabled={!!pending} onClick={()=>send("turn_on")}>Jetzt einschalten</button>
          </section>}
          <small>{on && w >= 800 ? "Heizung aktiv · " : ""}Wattwerte können verzögert sein.</small>
          {on && <section className="sv-time">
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
        <Espresso/>
        <small>Die Stoppuhr endet beim Schließen. Der Abschalttimer läuft in Home Assistant weiter.</small>
      </div>
    </dialog>,document.body)}
  </>;
}
