"use client";

/**
 * Handy-Ansicht des Entwurfs „Wohnraum“ (schmale Bildschirme bis 700 px):
 * vier Tabs mit fester Leiste unten – Übersicht, Unterwegs, Zuhause, Rezepte.
 * Gleiche Daten und Farben wie an der Wand, nur untereinander statt nebeneinander.
 */

import { useEffect, useRef, useState } from "react";
import { HERO } from "@/config";
import type { ClimateRoom, StopBoard } from "@/lib/types";
import { dateLong, fmtTime, groupEvents, prepare, rainSummary, weatherWord, weekday, type Dep, type ViewModel } from "./designs";
import { LeaveButton, type SmartDevice, type SmartHome } from "./smarthome";
import { LampIcon } from "./icons";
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
  const go = (t: Tab) => {
    setTab(t);
    scroller.current?.scrollTo({ top: 0 });
  };

  return (
    <div className="m" data-theme={vm.theme} ref={scroller}>
      <div className="m-page">
        {tab === "start" && <StartTab vm={vm} home={home} go={go} />}
        {tab === "travel" && <TravelTab vm={vm} />}
        {tab === "home" && <HomeTab vm={vm} home={home} />}
      </div>
      {/* Rezepte: die Handy-Küche (/handy) als eigener Tab, mit Leiste darüber */}
      {tab === "recipes" && (
        <div className="m-recipes">
          <Handy />
        </div>
      )}
      <nav className="m-nav" aria-label="Seiten">
        <TabButton on={tab === "start"} onClick={() => go("start")} label="Übersicht" icon="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z" />
        <TabButton on={tab === "travel"} onClick={() => go("travel")} label="Unterwegs" icon="M5 3h14v14H5zM5 11h14M8 21l2-4M16 21l-2-4" />
        <TabButton on={tab === "home"} onClick={() => go("home")} label="Zuhause" icon="M3 11l9-7 9 7v10h-6v-6H9v6H3z" />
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

/* ---------------- Übersicht ---------------- */

function useHero(vm: ViewModel) {
  const all = (vm.stops ?? [])
    .filter((st) => st.label === HERO.stop)
    .flatMap((st) => prepare(st, vm.now).filter((d) => !d.cancelled && HERO.lines.includes(d.line)).map((d) => ({ st, d })));
  return all.sort((x, y) => x.d.leaveMins - y.d.leaveMins)[0];
}

function StartTab({ vm, home, go }: { vm: ViewModel; home: SmartHome | null; go: (t: Tab) => void }) {
  const w = vm.weather && !vm.weather.error && vm.weather.hourly ? vm.weather : null;
  const rain = w ? rainSummary(w, vm.umbrellaThreshold) : null;
  const hero = useHero(vm);
  // je Haltestelle die nächste Fahrt außer der gelben
  const next = (vm.stops ?? [])
    .map((st) => ({ st, d: prepare(st, vm.now).find((d) => !(hero && hero.st === st && hero.d.key === d.key)) }))
    .filter((x): x is { st: StopBoard; d: Dep } => Boolean(x.d))
    .slice(0, 3);
  const lights = (home?.state.devices.filter((d) => d.kind !== "speaker") ?? []).sort((a, b) => Number(Boolean(b.on)) - Number(Boolean(a.on)));
  const speaker = home?.state.devices.filter((d) => d.kind === "speaker").sort((a, b) => Number(Boolean(b.playing)) - Number(Boolean(a.playing)))[0];

  return (
    <>
      <header className="m-head">
        <div>
          <span className="m-muted">
            {weekday(vm.now)}, {dateLong(vm.now)}
          </span>
          <h1>{fmtTime(vm.now)}</h1>
        </div>
        {w && (
          <div className="m-temp">
            <b>{Math.round(w.current.temperature)}°</b>
            <span className="m-muted">{weatherWord(w.current.weatherCode)}</span>
          </div>
        )}
      </header>

      {hero && (
        <button type="button" className={`m-hero ${hero.d.state}`} onClick={() => go("travel")}>
          <span className="m-hero-top">
            <span className="m-badge inv">{hero.d.line}</span>
            <b>{hero.d.destination}</b>
            <span>ab {hero.d.depClock}</span>
          </span>
          <span className="m-hero-big">{hero.d.state === "go" ? "Jetzt los" : `Los in ${hero.d.leaveMins} min`}</span>
          <span className="m-hero-sub">
            ab {hero.st.label} · {hero.st.walkMinutes ?? 0} min zu Fuß
            {hero.d.delay ? ` · +${hero.d.delay}` : ""}
          </span>
        </button>
      )}

      {next.length > 0 && (
        <section className="m-card m-list">
          {next.map(({ st, d }) => (
            <button type="button" className="m-dep" key={`${st.label}|${d.key}`} onClick={() => go("travel")}>
              <span className="m-badge">{d.line}</span>
              <b className={d.cancelled ? "m-strike" : undefined}>{d.destination}</b>
              <Leave d={d} />
            </button>
          ))}
        </section>
      )}
      {!vm.stops && <p className="m-muted">Lade Abfahrten …</p>}

      {rain && <p className="m-pill">{rain.text}</p>}

      {home && (lights.length > 0 || speaker) && (
        <section className="m-card">
          <div className="m-card-head">
            <h2>Zuhause</h2>
            <button type="button" className="m-link" onClick={() => go("home")}>
              Alle Räume ›
            </button>
          </div>
          {lights.length > 0 && (
            <div className="m-tiles">
              {lights.slice(0, 4).map((d) => (
                <LampTile key={d.id} d={d} home={home} />
              ))}
            </div>
          )}
          {speaker && <MiniPlayer d={speaker} home={home} />}
        </section>
      )}

      {vm.climate && vm.climate.rooms.length > 0 && (
        <section className="m-card">
          <div className="m-card-head">
            <h2>Heizung</h2>
            <span className="m-muted">Soll-Temperatur</span>
          </div>
          {vm.climate.rooms.map((r) => (
            <HeatRow key={r.id ?? r.name} room={r} onDone={() => vm.reloadClimate?.()} />
          ))}
        </section>
      )}
    </>
  );
}

function Leave({ d }: { d: Dep }) {
  if (d.state === "cancelled") return <span className="m-leave late">fällt aus</span>;
  if (d.state === "go") return <span className="m-leave late">Jetzt los</span>;
  if (d.leaveMins >= 60) return <span className="m-leave">{fmtTime(Date.now() + d.leaveMins * 60_000)}</span>;
  return (
    <span className={`m-leave${d.state === "soon" ? " late" : ""}`}>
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
        <h1 className="m-title">Unterwegs</h1>
        <span className="m-muted">Stand {fmtTime(vm.now)}</span>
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
          <section className="m-card m-list" key={`${st.label}|${st.subtitle}`}>
            <h2 className="m-cap">{st.label}</h2>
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
                <Leave d={d} />
              </div>
            ))}
          </section>
        );
      })}
      {!vm.stops && <p className="m-muted">Lade Abfahrten …</p>}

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

function HomeTab({ vm, home }: { vm: ViewModel; home: SmartHome | null }) {
  const lights = home?.state.devices.filter((d) => d.kind !== "speaker") ?? [];
  const speakers = (home?.state.devices.filter((d) => d.kind === "speaker") ?? []).sort((a, b) => Number(Boolean(b.playing)) - Number(Boolean(a.playing)));
  const onCount = lights.filter((d) => d.on).length;
  const playing = speakers.some((s) => s.playing);
  const rooms = vm.climate?.rooms ?? [];

  return (
    <>
      <header className="m-head">
        <div>
          <h1 className="m-title">Zuhause</h1>
          <span className="m-muted">
            {home ? (onCount ? `${onCount} ${onCount > 1 ? "Lampen" : "Lampe"} an` : "Licht aus") : "Nur in der Tablet-App"}
            {playing ? " · Musik läuft" : ""}
          </span>
        </div>
        {home && <LeaveButton home={home} />}
      </header>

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

      {home && lights.length > 0 && (
        <>
          <h2 className="m-cap m-out">Licht</h2>
          <div className="m-tiles">
            {lights.map((d) => (
              <LampTile key={d.id} d={d} home={home} big />
            ))}
          </div>
        </>
      )}

      {rooms.length > 0 && (
        <section className="m-card">
          <div className="m-card-head">
            <h2>Heizung</h2>
            <span className="m-muted">{vm.climate?.presence === "AWAY" ? "Abwesend" : "Soll-Temperatur"}</span>
          </div>
          {rooms.map((r) => (
            <HeatRow key={r.id ?? r.name} room={r} onDone={() => vm.reloadClimate?.()} />
          ))}
        </section>
      )}
    </>
  );
}

/** Lampe: Antippen schaltet, eingeschaltet und dimmbar mit Regler */
function LampTile({ d, home, big }: { d: SmartDevice; home: SmartHome; big?: boolean }) {
  const [level, setLevel] = useState(d.level ?? 100);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => setLevel(d.level ?? 100), [d.level]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const slider = big && d.on && d.dimmable;
  const sub = d.on ? (d.dimmable && d.level !== null ? `${d.level} %` : "an") : d.on === null ? "offline" : "aus";

  return (
    <div className={`m-lamp${d.on ? " on" : ""}${slider ? " wide" : ""}`}>
      <button type="button" className="m-lamp-btn" onClick={() => home.bridge.setOn(d.id, !d.on)} disabled={d.on === null} aria-pressed={Boolean(d.on)}>
        <LampIcon name={d.name} />
        <span>
          <b>{d.name}</b>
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

/** Heizung eines Raums: − / + stellt in 0,5°-Schritten, gesendet wird 1,5 s nach dem letzten Tippen */
function HeatRow({ room, onDone }: { room: ClimateRoom; onDone: () => void }) {
  const [target, setTarget] = useState<number | null>(room.target ?? null);
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setTarget(room.target ?? null);
  }, [room.target]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const send = async (temperature: number) => {
    if (room.id === undefined) return;
    setMsg("Sende …");
    try {
      const res = await fetch("/api/climate/room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: room.id, action: "set", temperature }),
      });
      if (!res.ok) throw new Error();
      setMsg(`Auf ${fmtC(temperature)}° gestellt`);
      onDone();
    } catch {
      setMsg("tado nicht erreichbar");
    } finally {
      editing.current = false;
    }
  };

  const step = (d: number) => {
    editing.current = true;
    const next = Math.min(25, Math.max(5, Math.round(((target ?? 19) + (target === null ? 0 : d)) * 2) / 2));
    setTarget(next);
    setMsg("");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => send(next), 1500);
  };

  const info =
    msg ||
    [
      Number.isFinite(room.temperature) ? `ist ${fmtC(room.temperature)}°` : null,
      room.note ?? (target === null ? "aus" : room.heatingPower > 0 ? "heizt" : room.manual ? "manuell" : "nach Zeitplan"),
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <div className="m-heat">
      <span className="m-heat-name">
        <b>{room.name}</b>
        <small className={room.heatingPower > 0 && !msg ? "m-late" : "m-muted"}>{info}</small>
      </span>
      <button type="button" className="m-round" aria-label={`${room.name} kälter`} disabled={target === null || room.id === undefined} onClick={() => step(-0.5)}>
        −
      </button>
      <b className="m-heat-val">{target === null ? "aus" : `${fmtC(target)}°`}</b>
      <button type="button" className="m-round" aria-label={`${room.name} wärmer`} disabled={room.id === undefined} onClick={() => step(0.5)}>
        +
      </button>
    </div>
  );
}
