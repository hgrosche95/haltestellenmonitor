"use client";
import { Air } from "./Air";
import { HeatStep } from "./HeatStep";
import { setRoom } from "@/app/heating";
import { Silvia } from "./Silvia";

/**
 * Handy-Ansicht des Entwurfs „Wohnraum“ (schmale Bildschirme bis 700 px):
 * vier Tabs mit fester Leiste unten – Übersicht, Unterwegs, Zuhause, Rezepte.
 * Gleiche Daten und Farben wie an der Wand, nur untereinander statt nebeneinander.
 */

import { useEffect, useRef, useState } from "react";
import { FLOOR_PLAN, HERO } from "@/config";
import type { ClimateRoom, StopBoard } from "@/lib/types";
import { ClimateAllButtons, dateLong, fmtTime, groupEvents, prepare, rainSummary, weatherWord, weekday, type Dep, type ViewModel } from "./designs";
import { LeaveButton, type SmartDevice, type SmartHome } from "./smarthome";
import { WeatherIcon, LampIcon } from "./icons";
import { useHaStatus } from "./homeassistant";
import { zoneOfLamp } from "./wohnraum";
import { Handy } from "./handy/Handy";
import "./handy/handy.css";

type Tab = "start" | "travel" | "home" | "recipes";

/** true auf schmalen Bildschirmen (Handy hochkant) */
export function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(max-width: 700px), (max-height: 500px)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

export function MobileView({ vm, home }: { vm: ViewModel; home: SmartHome | null }) {
  const [tab, setTab] = useState<Tab>("start");
  const scroller = useRef<HTMLDivElement>(null);
  const [detail, setDetail] = useState(false);
  const previousScroll = useRef(0);
  const showLiving = () => {
    previousScroll.current = scroller.current?.scrollTop ?? 0;
    setDetail(true);
    scroller.current?.scrollTo({top:0});
  };
  const go = (t: Tab) => {
    setDetail(false);
    setTab(t);
    scroller.current?.scrollTo({ top: 0 });
  };
  const haStatus = useHaStatus();

  return (
    <div className={`m${detail || tab === "start" ? " m-fusion" : ""}`} data-theme={vm.theme} ref={scroller}>
      <div className="m-page">
        {tab !== "recipes" && <OfflineBanner status={haStatus} viaGoogle={Boolean(home?.state.devices.length)} />}
        {detail ? (
          <LivingRoom vm={vm} home={home} back={() => {
            setDetail(false);
            requestAnimationFrame(() => scroller.current?.scrollTo({top:previousScroll.current}));
          }} />
        ) : <>
          {tab === "start" && <StartTab vm={vm} home={home} go={go} showLiving={showLiving} />}
          {tab === "travel" && <TravelTab vm={vm} />}
          {tab === "home" && <HomeTab vm={vm} home={home} showLiving={showLiving} />}
        </>}
      </div>
      {/* Rezepte: die Handy-Küche (/handy) als eigener Tab, mit Leiste darüber */}
      {tab === "recipes" && (
        <div className="m-recipes">
          <Handy />
        </div>
      )}
      <nav className="m-nav" aria-label="Seiten">
        <TabButton on={!detail && tab === "start"} onClick={() => go("start")} label="Übersicht" icon="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z" />
        <TabButton on={tab === "travel"} onClick={() => go("travel")} label="Monitor" icon="M5 3h14v14H5zM5 11h14M8 21l2-4M16 21l-2-4" />
        <TabButton on={detail || tab === "home"} onClick={() => go("home")} label="Dashboard" icon="M3 11l9-7 9 7v10h-6v-6H9v6H3z" />
        <TabButton on={tab === "recipes"} onClick={() => go("recipes")} label="Rezepte" icon="M6 3h11a2 2 0 0 1 2 2v16H7a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1zM5 17a2 2 0 0 1 2-2h12M9 7h6M9 11h4" />
      </nav>
    </div>
  );
}

function TabButton({ on, onClick, label, icon }: { on: boolean; onClick: () => void; label: string; icon: string }) {
  return (
    <button type="button" className={on ? "on" : ""} onClick={onClick} aria-current={on ? "page" : undefined}>
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d={icon} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      {label}
    </button>
  );
}

/** Vibriert kurz beim Tippen (Android; im Browser ohne Wirkung, wenn nicht unterstützt) */
const buzz = () => {
  try {
    navigator.vibrate?.(10);
  } catch {
    /* egal */
  }
};

function OfflineBanner({ status, viaGoogle }: { status: ReturnType<typeof useHaStatus>; viaGoogle: boolean }) {
  const [visible, show] = useState(false);
  const [retrying, retry] = useState(false);
  useEffect(() => {
    if (status === "ready" || !status || status === "unconfigured") {
      show(false);
      retry(false);
      return;
    }
    const timer = setTimeout(() => show(true), status === "error" ? 2200 : 8000);
    return () => clearTimeout(timer);
  }, [status]);
  useEffect(() => {
    if (!retrying) return;
    const timer = setTimeout(() => retry(false), 1800);
    return () => clearTimeout(timer);
  }, [retrying]);
  if (!visible || status === "ready") return null;
  const waiting = retrying || status === "connecting";
  const canRetry = typeof window.HaBridge?.reconnect === "function";
  return (
    <div className="m-offline" role="status">
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M2 8.5a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0M12 19h.01M3 3l18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span>
        <b>{waiting ? "Verbinde mit Zuhause …" : "Zuhause nicht erreichbar"}</b>
        <small>{viaGoogle ? "Lampen laufen gerade über Google Home" : "Lampen und Musik gerade nicht schaltbar"}</small>
      </span>
      {canRetry ? <button type="button" disabled={waiting} onClick={() => {
        retry(true);
        window.HaBridge?.reconnect?.();
      }}>
        {waiting ? "Verbinde …" : "Erneut"}
      </button> : <small>App aktualisieren</small>}
    </div>
  );
}

/** Abfahrten älter als 2 Minuten gelten als veraltet */
const isStale = (vm: ViewModel) => Boolean(vm.stopsAt) && vm.now - (vm.stopsAt ?? 0) > 120_000;

function StaleChip({ vm }: { vm: ViewModel }) {
  const mins = Math.round((vm.now - (vm.stopsAt ?? 0)) / 60_000);
  return (
    <span className="m-stale-chip">
      Stand {fmtTime(vm.stopsAt ?? 0)} · vor {mins} min
    </span>
  );
}

function Skeleton({ rows, label }: { rows: number; label: string }) {
  return (
    <section className="m-card" aria-busy="true" aria-label={label}>
      <span className="m-cap">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div className="m-sk-row" key={i}>
          <i className="m-sk" style={{ width: 34 }} />
          <i className="m-sk" style={{ width: 110 + (i % 2) * 30 }} />
          <i className="m-sk" style={{ width: 54, marginLeft: "auto" }} />
        </div>
      ))}
    </section>
  );
}

/* ---------------- Übersicht ---------------- */

function useHero(vm: ViewModel) {
  const all = (vm.stops ?? [])
    .filter((st) => st.label === HERO.stop)
    .flatMap((st) => prepare(st, vm.now).filter((d) => !d.cancelled && HERO.lines.includes(d.line)).map((d) => ({ st, d })));
  return all.sort((x, y) => x.d.leaveMins - y.d.leaveMins)[0];
}

function Skyline() {
  return <svg className="m-rhine" viewBox="0 0 270 109" aria-hidden="true">
    <circle cx="185" cy="50" r="37" fill="#fff5ce" />
    <path fill="#ad603f" opacity=".45" d="M0 79V61h13V48h10v13h9V45h14v13h8v-9h15v9h9V43h10v13h13V38h11v18h9V44h8v8h10V38h9v12h17v23h16V45h9v6h6v-8h8v14h20V32h9v18h16v6h17v25Z" />
    <path fill="#ae5d40" d="M155 77l3-46-5-7h6V2h2v22h6l-5 7 3 46M209 76V39l4-16 4 16v37m2 0V43l4-15 4 15v33"/>
    <path fill="#e69f61" d="M0 73l270 7v29H0Z"/>
    <path stroke="#fff1bc" strokeWidth="1.5" d="M56 87h51m25 11h29m10-11h39m-20 6h32M145 83h33"/>
    <g stroke="currentColor" fill="none">
      <path strokeWidth="3" d="M0 65l270 11M94 21v67M238 45v45"/>
      <path d="M46 66l48-45 48 50M63 68l31-47 31 49M80 68l14-47 14 49M207 74l31-29 31 31M222 74l16-29 16 31"/>
    </g>
    <path fill="#854a31" d="M165 109q60-31 105-29v29Z"/>
    <path fill="#42342d" d="M212 109q34-20 58-19v19Z"/>
  </svg>;
}

type PhoneProps = {vm: ViewModel; home: SmartHome | null; showLiving: () => void};

function StartTab({ vm, home, go, showLiving }: PhoneProps & { go: (t: Tab) => void }) {
  const w = vm.weather && !vm.weather.error && vm.weather.hourly ? vm.weather : null;
  const rain = w ? rainSummary(w, vm.umbrellaThreshold) : null;
  const hero = useHero(vm);
  // je Haltestelle die nächste Fahrt außer der gelben
  const next = (vm.stops ?? [])
    .map((st) => ({ st, d: prepare(st, vm.now).find((d) => !(hero && hero.st === st && hero.d.key === d.key)) }))
    .filter((x): x is { st: StopBoard; d: Dep } => Boolean(x.d))
    .slice(0, 3);
  const lights = home?.state.devices.filter((d) => d.kind !== "speaker") ?? [];
  const speaker = home?.state.devices.filter((d) => d.kind === "speaker").sort((a, b) => Number(Boolean(b.playing)) - Number(Boolean(a.playing)))[0];

  const hour = new Date(vm.now).getHours();
  const priority = ["Wohnzimmer","Büro"].map(room=>lights.find(d=>zoneOfLamp(d)===room))
    .filter((d): d is SmartDevice => !!d);
  const ordered = [...priority, ...lights.filter(d=>!priority.includes(d))];
  const tiles = (list: SmartDevice[]) => home && list.length > 0 && (
    <div className="m-tiles">
      {list.map(d=><LampTile key={d.id} d={d} home={home} />)}
    </div>
  );
  return (
    <>
      <header className="m-head">
        <div>
          <span className="m-muted">{weekday(vm.now)}, {dateLong(vm.now)} · {fmtTime(vm.now)}</span>
          <h1>{hour < 5 ? "Gute Nacht" : hour < 11 ? "Guten Morgen" : hour < 18 ? "Guten Tag" : "Guten Abend"}</h1>
        </div>
        {w && <div className="m-temp" aria-label={weatherWord(w.current.weatherCode)}>
          <WeatherIcon code={w.current.weatherCode}/><b>{Math.round(w.current.temperature)}°</b>
        </div>}
      </header>
      {hero && (
        <button type="button" className={`m-hero ${hero.d.state}`} onClick={() => go("travel")}>
          <Skyline />
          <span className="m-hero-top">
            <span className="m-badge inv">{hero.d.line}</span>
            <b>{hero.st.label}</b>
            <span>{hero.d.depClock}{hero.d.delay ? ` · +${hero.d.delay}` : ""}</span>
          </span>
          <span className="m-hero-big">{isStale(vm) ? "Stand veraltet" : hero.d.state === "go" ? "Jetzt los" : `In ${hero.d.leaveMins} Min. los`}</span>
          <span className="m-hero-sub">{hero.d.destination}<br/>{hero.st.walkMinutes ?? 0} Min. zu Fuß</span>
        </button>
      )}
      {!vm.stops && <Skeleton rows={3} label="Abfahrten · lädt" />}
      <div className="m-quick-pair">
        <Silvia quick />
        <Air phone dark={vm.theme==="dark"} />
      </div>
      {tiles(ordered.slice(0,2))}
      {vm.climateLoading && <Skeleton rows={2} label="Heizung · lädt" />}
      {vm.climate && vm.climate.rooms.length > 0 && (
        <section className="m-card m-thermostats" aria-label="Heizung">
          {vm.climate.rooms.map(r=>(
            <HeatRow key={r.name} room={r} onDone={() => vm.reloadClimate?.()}
              onOpen={r.name === "Wohnzimmer" ? showLiving : undefined} />
          ))}
        </section>
      )}
      {vm.climate && vm.climate.rooms.length > 0 && <div className="m-heat-all wide">
        <button className="m-link" type="button" onClick={()=>go("home")}>Alle Räume ›</button>
        <ClimateAllButtons rooms={vm.climate.rooms} onDone={() => vm.reloadClimate?.()} pill="m-chip" />
      </div>}
      {tiles(ordered.slice(2))}
      {home && speaker && <section className="m-card"><MiniPlayer d={speaker} home={home}/></section>}
      {next.length > 0 && (
        <section className={`m-card m-list${isStale(vm) ? " m-stale" : ""}`}>
          {isStale(vm) && <StaleChip vm={vm} />}
          {next.map(({ st, d }) => (
            <button type="button" className="m-dep" key={`${st.label}|${d.key}`} onClick={() => go("travel")}>
              <span className="m-badge">{d.line}</span>
              <b className={d.cancelled ? "m-strike" : undefined}>{d.destination}</b>
              <Leave d={d} approx={isStale(vm)} />
            </button>
          ))}
        </section>
      )}


      {rain && <p className="m-pill">{rain.text}</p>}

    </>
  );
}

function Leave({ d, approx }: { d: Dep; approx?: boolean }) {
  if (d.state === "cancelled") return <span className="m-leave late">fällt aus</span>;
  if (d.state === "go") return <span className="m-leave late">Jetzt los</span>;
  if (d.leaveMins >= 60) return <span className="m-leave">{fmtTime(Date.now() + d.leaveMins * 60_000)}</span>;
  return (
    <span className={`m-leave${d.state === "soon" ? " late" : ""}`}>
      {approx ? "~" : ""}
      {d.leaveMins}
      <small> min</small>
    </span>
  );
}

/* ---------------- Unterwegs ---------------- */

function TravelTab({ vm }: { vm: ViewModel }) {
  const hero = useHero(vm);
  const w = vm.weather && !vm.weather.error && vm.weather.hourly ? vm.weather : null;
  const rain = w ? rainSummary(w, vm.umbrellaThreshold) : null;
  const groups = vm.events ? groupEvents(vm.events, vm.now) : [];
  const upcoming = groups.flatMap((g) => g.items.filter((e) => !e.past).map((e) => ({ ...e, day: g.label }))).slice(0, 3);

  return (
    <>
      <header className="m-head">
        <h1 className="m-title">Monitor</h1>
        {vm.stopsAt ? <span className="m-muted">Stand {fmtTime(vm.stopsAt)}</span> : null}
      </header>

      {hero && (
        <div className={`m-hero small ${hero.d.state}`}>
          <span className="m-badge inv">{hero.d.line}</span>
          <span className="m-hero-mid">
            <b>{hero.d.destination}</b>
            <span>
              ab {hero.d.depClock} · {hero.st.walkMinutes ?? 0} min zu Fuß
            </span>
          </span>
          <span className="m-hero-num">
            {hero.d.state === "go" ? (
              <>
                <small>jetzt</small>los
              </>
            ) : (
              <>
                <small>los in</small>
                {hero.d.leaveMins}
              </>
            )}
          </span>
        </div>
      )}

      {vm.stops?.map((st) => {
        const deps = prepare(st, vm.now).filter((d) => !(hero && hero.st === st && hero.d.key === d.key));
        return (
          <section className={`m-card m-list${isStale(vm) ? " m-stale" : ""}`} key={`${st.label}|${st.subtitle}`}>
            <div className="m-card-head">
              <h2 className="m-cap">{st.label}</h2>
              {isStale(vm) && <StaleChip vm={vm} />}
            </div>
            {deps.length === 0 && <p className="m-muted">{st.error ? "Keine Daten" : "Keine erreichbare Verbindung"}</p>}
            {deps.slice(0, 4).map((d) => (
              <div className="m-dep" key={d.key}>
                <span className="m-badge">{d.line}</span>
                <span className="m-dep-text">
                  <b className={d.cancelled ? "m-strike" : undefined}>{d.destination}</b>
                  <span className="m-muted">
                    {d.cancelled ? "fällt aus" : `ab ${d.depClock}`}
                    {d.delay ? <b className="m-late"> +{d.delay}</b> : !d.realtime && !d.cancelled ? " (Plan)" : null}
                  </span>
                </span>
                <Leave d={d} approx={isStale(vm)} />
              </div>
            ))}
          </section>
        );
      })}
      {!vm.stops && <Skeleton rows={4} label="Abfahrten · lädt" />}

      {w && rain && (
        <section className="m-card">
          <div className="m-card-head">
            <h2>Wetter</h2>
            <span className="m-muted">
              {Math.round(w.today.min)}° bis {Math.round(w.today.max)}°
            </span>
          </div>
          <p className="m-rain">{rain.text}</p>
        </section>
      )}

      {upcoming.length > 0 && (
        <section className="m-card">
          <h2 className="m-cap">Termine</h2>
          {upcoming.map((e, i) => (
            <p className="m-ev" key={i}>
              <b>{e.allDay ? e.day : `${e.day === "Heute" ? "" : "Morgen "}${fmtTime(Date.parse(e.start))}`}</b>
              <span>{e.title}</span>
            </p>
          ))}
        </section>
      )}

      {vm.notices.map((n) => (
        <p className="m-pill" key={n}>
          {n}
        </p>
      ))}
    </>
  );
}

/* ---------------- Zuhause ---------------- */

function LivingRoom({vm, home, back}: Omit<PhoneProps, "showLiving"> & {back: () => void}) {
  const room = vm.climate?.rooms.find(r=>r.name==="Wohnzimmer");
  const devices = home?.state.devices ?? [];
  const lamps = devices.filter(d=>d.kind!=="speaker" && zoneOfLamp(d)==="Wohnzimmer");
  const speakers = devices.filter(d=>d.kind==="speaker" && d.room==="Wohnzimmer");
  return <>
    <header className="m-detail-head">
      <button className="m-round" type="button" aria-label="Zurück" onClick={back}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M15 5l-7 7 7 7"/></svg>
      </button>
      <h1>Wohnzimmer</h1>
    </header>
    <section className="m-card m-controls">
      {room && <HeatRow room={room} label="Heizung" onDone={()=>vm.reloadClimate?.()} />}
      {home && lamps.map(d=><LampRow key={d.id} d={d} home={home} />)}
      {!room && !lamps.length && <span className="m-muted">Keine Geräte erreichbar</span>}
    </section>
    <Air phone inline dark={vm.theme==="dark"}/>
    {home && speakers.map(d=><section key={d.id} className="m-card"><Player d={d} home={home}/></section>)}
  </>;
}

function HomeTab({ vm, home, showLiving }: PhoneProps) {
  const lights = home?.state.devices.filter((d) => d.kind !== "speaker") ?? [];
  const speakers = (home?.state.devices.filter((d) => d.kind === "speaker") ?? []).sort((a, b) => Number(Boolean(b.playing)) - Number(Boolean(a.playing)));
  const onCount = lights.filter((d) => d.on).length;
  const playing = speakers.some((s) => s.playing);
  const rooms = vm.climate?.rooms ?? [];
  const [open, setOpen] = useState<string | null>(null);

  return (
    <>
      <header className="m-head">
        <div>
          <h1 className="m-title">Dashboard</h1>
          <span className="m-muted">
            {home ? (onCount ? `${onCount} ${onCount > 1 ? "Lampen" : "Lampe"} an` : "Licht aus") : "Nur in der Tablet-App"}
            {playing ? " · Musik läuft" : ""}
          </span>
        </div>
        {home && <LeaveButton home={home} />}
      </header>

      {rooms.length > 0 && (
        <div className="m-heat-all wide">
          <span className="m-muted">Heizung</span>
          <ClimateAllButtons rooms={rooms} onDone={() => vm.reloadClimate?.()} pill="m-chip" />
        </div>
      )}

      <Silvia />
      {home && speakers.length > 0 && (
        <section className="m-card">
          <Player d={speakers[0]} home={home} />
          {speakers.slice(1).map((s) => (
            <div className="m-other" key={s.id}>
              <span>
                {s.name} · {s.playing ? "spielt" : "pausiert"}
              </span>
              <button type="button" className="m-chip" onClick={() => home.bridge.setPlaying?.(s.id, !s.playing)}>
                {s.playing ? "Pause" : "Abspielen"}
              </button>
            </div>
          ))}
        </section>
      )}

      {vm.climateLoading && <Skeleton rows={3} label="Räume · lädt" />}
      {roomList(lights, rooms).map((r) => (
        <RoomRow
          key={r.name}
          label={r.label}
          lamps={r.lamps}
          climate={r.climate}
          home={home}
          open={open === r.name}
          onToggle={r.name==="Wohnzimmer" ? showLiving : () => setOpen(open === r.name ? null : r.name)}
          onHeatDone={() => vm.reloadClimate?.()}
        />
      ))}
    </>
  );
}

/** Räume in Grundriss-Reihenfolge; Bad, Balkon usw. kommen dazu, sobald dort eine Lampe ist */
function roomList(lights: SmartDevice[], climate: ClimateRoom[]) {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const names = [...FLOOR_PLAN.zones.map((z) => z.room)];
  for (const d of lights) {
    const z = zoneOfLamp(d);
    if (!names.some((n) => same(n, z))) names.push(z);
  }
  for (const c of climate) if (!names.some((n) => same(n, c.name))) names.push(c.name);
  return names
    .map((name) => ({
      name,
      label: FLOOR_PLAN.zones.find((z) => same(z.room, name))?.label ?? name,
      lamps: lights.filter((d) => same(zoneOfLamp(d), name)),
      climate: climate.find((c) => same(c.name, name)),
    }))
    .filter((r) => r.lamps.length > 0 || r.climate);
}

/** Ein Raum als Zeile: Name, Temperatur, das Wichtigste als Etikett; Antippen klappt Lampen und Heizung auf */
function RoomRow({
  label,
  lamps,
  climate,
  home,
  open,
  onToggle,
  onHeatDone,
}: {
  label: string;
  lamps: SmartDevice[];
  climate?: ClimateRoom;
  home: SmartHome | null;
  open: boolean;
  onToggle: () => void;
  onHeatDone: () => void;
}) {
  const on = lamps.filter((d) => d.on).length;
  const chips: { k: string; text: string }[] = [];
  if (climate?.note && /fenster/i.test(climate.note)) chips.push({ k: "cool", text: "Fenster offen" });
  else if (climate && climate.heatingPower > 0) chips.push({ k: "heat", text: climate.target ? `heizt auf ${fmtC(climate.target)}°` : "heizt" });
  if (climate?.entity && climate.target!==undefined) chips.push({k:"heat",text:"Soll "+fmtC(climate.target)+"°"});
  if (on) chips.push({ k: "light", text: `${on} ${on > 1 ? "Lampen" : "Lampe"} an` });

  return (
    <section className={`m-card m-room${open ? " open" : ""}`}>
      <button type="button" className="m-room-head" onClick={onToggle} aria-expanded={label === "Wohnzimmer" ? undefined : open}>
        <span className="m-room-name">
          <b>{label}</b>
          <span className="m-chips">
            {chips.length ? (
              chips.map((c) => (
                <span key={c.k} className={`m-chip-s ${c.k}`}>
                  {c.text}
                </span>
              ))
            ) : (
              <small className="m-muted">alles aus</small>
            )}
          </span>
        </span>
        {climate && Number.isFinite(climate.temperature) && <span className="m-room-temp">{fmtC(climate.temperature)}°{climate.humidity!==undefined && <small className="m-muted">{climate.humidity} % · {climate.source??"tado"}</small>}</span>}
        <svg className="m-room-arrow" viewBox="0 0 24 24" aria-hidden>
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="m-room-body">
          {home && lamps.map((d) => <LampRow key={d.id} d={d} home={home} />)}
          {climate && <HeatRow room={climate} label="Heizung" onDone={onHeatDone} />}
          {!home && lamps.length > 0 && <p className="m-muted">Lampen nur in der Tablet-App</p>}
        </div>
      )}
    </section>
  );
}

/**
 * Schalten mit Rückmeldung: sofort „schaltet …“, und wenn die Lampe nach
 * 5 Sekunden nicht umgesprungen ist, „nicht geschaltet – nochmal?“.
 */
function useSwitch(d: SmartDevice, home: SmartHome) {
  const [want, setWant] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (want !== null && Boolean(d.on) === want) {
      clearTimeout(timer.current);
      setWant(null);
    }
  }, [d.on, want]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const toggle = () => {
    buzz();
    const next = failed && want !== null ? want : !d.on;
    setFailed(false);
    setWant(next);
    home.bridge.setOn(d.id, next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFailed(true), 5000);
  };
  const pending = want !== null && !failed;
  return { toggle, pending, failed: failed && want !== null };
}

/** Lampe als Zeile im aufgeklappten Raum: Name, Dimmer (wenn an und dimmbar), Schalter */
function LampRow({ d, home }: { d: SmartDevice; home: SmartHome }) {
  const sw = useSwitch(d, home);
  const [level, setLevel] = useState(d.level ?? 100);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => setLevel(d.level ?? 100), [d.level]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className={`m-lamprow${sw.failed ? " failed" : ""}`}>
      <span className="m-lamprow-name">
        <b>{d.name}</b>
        {(sw.pending || sw.failed || d.on === null) && (
          <small>{sw.failed ? "nicht geschaltet – nochmal?" : sw.pending ? "schaltet …" : "offline"}</small>
        )}
      </span>
      {d.on && d.dimmable && (
        <input
          type="range"
          min={1}
          max={100}
          value={level}
          aria-label={`${d.name} Helligkeit`}
          onChange={(e) => {
            const v = Number(e.target.value);
            setLevel(v);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => home.bridge.setLevel(d.id, v), 250);
          }}
        />
      )}
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(d.on)}
        aria-label={d.name}
        className={`m-switch${d.on ? " on" : ""}${sw.pending ? " busy" : ""}`}
        disabled={d.on === null}
        onClick={sw.toggle}
      >
        <i />
      </button>
    </div>
  );
}

/** Lampe: Antippen schaltet, eingeschaltet und dimmbar mit Regler */
function LampTile({ d, home, big }: { d: SmartDevice; home: SmartHome; big?: boolean }) {
  const [level, setLevel] = useState(d.level ?? 100);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => setLevel(d.level ?? 100), [d.level]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const sw = useSwitch(d, home);
  const slider = big && d.on && d.dimmable;
  const sub = sw.failed
    ? "nicht geschaltet – nochmal?"
    : sw.pending
      ? "schaltet …"
      : d.on
        ? d.dimmable && d.level !== null
          ? `${d.level} %`
          : "an"
        : d.on === null
          ? "offline"
          : "aus";

  return (
    <div className={`m-lamp${d.on ? " on" : ""}${slider ? " wide" : ""}${sw.pending ? " busy" : ""}${sw.failed ? " failed" : ""}`}>
      <button type="button" className="m-lamp-btn" onClick={sw.toggle} disabled={d.on === null} aria-pressed={Boolean(d.on)} aria-label={`${d.name} · ${sub}`}>
        <LampIcon name={d.name} />
        <span>
          <b>{d.name.replace(/^(Wohnzimmer) Lampe$|^Lampe (Büro)$/i, "$1$2")}</b>
          <small>
            {big && d.room ? `${d.room} · ` : ""}
            {sub}
          </small>
        </span>
      </button>
      {slider && (
        <input
          type="range"
          min={1}
          max={100}
          value={level}
          aria-label={`${d.name} Helligkeit`}
          onChange={(e) => {
            const v = Number(e.target.value);
            setLevel(v);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => home.bridge.setLevel(d.id, v), 250);
          }}
        />
      )}
    </div>
  );
}

function PlayIcon({ playing }: { playing: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path fill="currentColor" d={playing ? "M6 5h4v14H6zm8 0h4v14h-4z" : "M8 5v14l11-7z"} />
    </svg>
  );
}

function MiniPlayer({ d, home }: { d: SmartDevice; home: SmartHome }) {
  return (
    <div className="m-mini">
      <span>
        <small className="m-muted">
          {d.playing ? "spielt" : "pausiert"}
          {d.volume != null ? ` · Lautstärke ${d.volume}` : ""}
        </small>
        <b>{d.name}</b>
      </span>
      <button type="button" className="m-round dark" aria-label={d.playing ? "Pause" : "Abspielen"} onClick={() => home.bridge.setPlaying?.(d.id, !d.playing)}>
        <PlayIcon playing={Boolean(d.playing)} />
      </button>
    </div>
  );
}

function Player({ d, home }: { d: SmartDevice; home: SmartHome }) {
  const [vol, setVol] = useState(d.volume ?? 0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => setVol(d.volume ?? 0), [d.volume]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className="m-player">
      <div className="m-player-top">
        <span>
          <small className="m-muted">{d.playing ? "spielt" : d.playing === false ? "pausiert" : "bereit"}</small>
          <b>{d.name}</b>
        </span>
        {d.media && (
          <button type="button" className="m-round" aria-label="Zurück" onClick={() => home.bridge.skip?.(d.id, -1)}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path fill="currentColor" d="M18 5v14L8 12zM6 5h2v14H6z" />
            </svg>
          </button>
        )}
        <button type="button" className="m-round dark" aria-label={d.playing ? "Pause" : "Abspielen"} onClick={() => home.bridge.setPlaying?.(d.id, !d.playing)}>
          <PlayIcon playing={Boolean(d.playing)} />
        </button>
        {d.media && (
          <button type="button" className="m-round" aria-label="Weiter" onClick={() => home.bridge.skip?.(d.id, 1)}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path fill="currentColor" d="M6 5v14l10-7zM16 5h2v14h-2z" />
            </svg>
          </button>
        )}
      </div>
      {d.volume != null && home.bridge.setVolume && (
        <label className="m-vol">
          <span className="m-muted">Lautstärke</span>
          <input
            type="range"
            min={0}
            max={100}
            value={vol}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVol(v);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => home.bridge.setVolume?.(d.id, v), 250);
            }}
          />
          <b>{vol}</b>
        </label>
      )}
    </div>
  );
}

const fmtC = (n: number) => n.toLocaleString("de-DE", { minimumFractionDigits: n % 1 ? 1 : 0, maximumFractionDigits: 1 });

/** Heizung eines Raums: − / + stellt in 0,5°-Schritten, gesendet wird 550 ms nach dem letzten Tippen */
function HeatRow({ room, label, onDone, onOpen }: { onOpen?: () => void; room: ClimateRoom; label?: string; onDone: () => void }) {
  const [target, setTarget] = useState<number | null>(room.target ?? null);
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [busy, setBusy] = useState(false);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setTarget(room.target ?? null);
  }, [room.target]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const send = async (temperature: number | null) => {
    if (room.id === undefined) return;
    setBusy(true);
    setMsg("Sende …");
    try {
      await setRoom(room, temperature === null ? {action:"off"} : {action:"set",temperature});
      setMsg(temperature === null ? "Heizung aus" : `Auf ${fmtC(temperature)}° gestellt`);
      onDone();
    } catch {
      setTarget(room.target??null);
      setMsg("Heizung nicht erreichbar");
    } finally {
      setBusy(false);
      editing.current = false;
    }
  };

  const step = (d: number) => {
    buzz();
    editing.current = true;
    const next = Math.min(25, Math.max(5, Math.round(((target ?? 19) + (target === null ? 0 : d)) * 2) / 2));
    setTarget(next);
    setMsg("");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => send(next), 550);
  };

  useEffect(()=>{ if(!msg) return; const id=setTimeout(()=>setMsg(""),4500); return ()=>clearTimeout(id); },[msg]);
  const info =
    msg ||
    [
      Number.isFinite(room.temperature) ? `ist ${fmtC(room.temperature)}°` : null,
      room.humidity !== undefined ? room.humidity+" %" : null,
      room.note ?? (label ? room.source : null),
    ]
      .filter(Boolean)
      .join(" · ");

  const title = <>
    <b>{label ?? room.name}{onOpen && " ›"}</b>
    <small aria-live="polite" className={room.heatingPower > 0 && !msg ? "m-late" : "m-muted"}>{info}</small>
  </>;
  return (
    <div className="m-heat">
      {onOpen ? <button type="button" className="m-heat-name" onClick={onOpen}>{title}</button>
        : <span className="m-heat-name">{title}</span>}
      <button type="button" className="m-heat-off" aria-label={`${room.name} Heizung ausschalten`}
        disabled={busy || room.id === undefined || target === null}
        onClick={() => {
          clearTimeout(timer.current);
          buzz();
          editing.current = true;
          setTarget(null);
          void send(null);
        }}>
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M12 2v10M7 5a9 9 0 1 0 10 0"/></svg>
      </button>
      <HeatStep type="button" className="m-round" aria-label={`${room.name} kälter`} disabled={busy || target === null || room.id === undefined} step={() => step(-0.5)}>−</HeatStep>
      <b className="m-heat-val">{target === null ? (room.id === undefined ? "–" : "Aus") : `${fmtC(target)}°`}</b>
      <HeatStep type="button" className="m-round" aria-label={`${room.name} wärmer`} disabled={busy || room.id === undefined} step={() => step(0.5)}>+</HeatStep>
    </div>
  );
}
