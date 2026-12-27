"use client";
import { Air } from "./Air";
import { setRoom } from "@/app/heating";
import { Silvia } from "./Silvia";

/**
 * Entwurf „Wohnraum“ (Standard): zwei Seiten zum Wischen.
 * „Monitor“ = Abfahrten, Wetter, Termine; „Dashboard“ = Grundriss der Wohnung
 * mit Heizzonen, Heizkörpern und Lampen, dazu Musik und Heizung.
 */

import { useEffect, useRef, useState } from "react";
import { FLOOR_PLAN, HERO, SOLAR } from "@/config";
import { useHomeAssistant } from "./homeassistant";
import type { ClimateRoom, DishwasherResponse, StopBoard, TripRef, TripStops, WeatherResponse } from "@/lib/types";
import {
  ClimateAllButtons,
  dateLong,
  fmtHour,
  fmtTime,
  groupEvents,
  prepare,
  rainSummary,
  weatherWord,
  weekday,
  type Dep,
  type ViewModel,
} from "./designs";
import { useEmptyDishwasher } from "./dishwasher";
import { LightSheet, leaveTargets, statusNote, useLongPress, useSmartHome, type SmartDevice, type SmartHome } from "./smarthome";
import { MobileView, useIsPhone } from "./mobile";
import { daylightVars } from "./daylight";
import { DishIcon, DropIcon, WeatherIcon, LampIcon, PendantIcon, RadiatorIcon, ScheduleIcon, StripIcon, WindowIcon } from "./icons";

/* ---------------- Seitenwechsel ---------------- */

export function WohnraumView({ vm }: { vm: ViewModel }) {
  const home = useSmartHome();
  const phone = useIsPhone();
  const hasHome = Boolean(home || vm.climate);
  const [page, setPage] = useState(0);
  const [touched, setTouched] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  // nach 2 Minuten ohne Bedienung zurück zu den Abfahrten
  useEffect(() => {
    if (page === 0) return;
    const id = setTimeout(() => setPage(0), 120_000);
    return () => clearTimeout(id);
  }, [page, touched]);
  useEffect(() => {
    if (!hasHome) setPage(0);
  }, [hasHome]);

  // Handy hochkant: eigene Ansicht mit Tabs statt Wischen
  if (phone) return <MobileView vm={vm} home={home} />;

  const slide = (p: number): React.CSSProperties => ({
    transform: `translateX(${(p - page) * 100}%)`,
    transition: "transform 0.35s ease, background-color 0.6s, color 0.6s",
  });
  const nav = hasHome ? (
    <nav className="w-nav">
      <button type="button" className={page === 0 ? "on" : ""} onClick={() => setPage(0)}>
        Monitor
      </button>
      <button type="button" className={page === 1 ? "on" : ""} onClick={() => setPage(1)}>
        Dashboard
      </button>
    </nav>
  ) : null;

  return (
    <div
      className="w-pager"
      onPointerDown={(e) => {
        start.current = { x: e.clientX, y: e.clientY };
        swiped.current = false;
        setTouched(Date.now());
      }}
      onPointerUp={(e) => {
        const s0 = start.current;
        start.current = null;
        if (!s0 || !hasHome) return;
        const dx = e.clientX - s0.x;
        const dy = e.clientY - s0.y;
        if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          swiped.current = true;
          setPage(dx < 0 ? 1 : 0);
        }
      }}
      onClickCapture={(e) => {
        if (swiped.current) {
          e.stopPropagation();
          e.preventDefault();
          swiped.current = false;
        }
      }}
    >
      <TravelPage vm={vm} nav={nav} style={slide(0)} />
      {hasHome && <HomePage vm={vm} home={home} nav={nav} style={slide(1)} onGone={() => setPage(0)} />}
    </div>
  );
}

/* ---------------- Unterwegs ---------------- */

function LeaveNumber({ d, small }: { d: Dep; small?: boolean }) {
  if (d.state === "cancelled") return <b className="w-late">fällt aus</b>;
  if (d.state === "go") return <b className="w-go">Jetzt los</b>;
  if (d.leaveMins >= 60)
    return (
      <>
        <small>los um</small>
        <b>{fmtTime(Date.now() + d.leaveMins * 60_000)}</b>
      </>
    );
  return (
    <>
      <small>{small ? "danach" : "los in"}</small>
      <b className={d.state === "soon" ? "w-soon" : undefined}>
        <RollNum v={d.leaveMins} />
      </b>
      <small>min</small>
    </>
  );
}

function DepMeta({ st, d }: { st: StopBoard; d: Dep }) {
  return (
    <>
      {st.label}
      {!d.cancelled && <> · ab <DepTime d={d} /></>}
      {!d.delay && !d.realtime && !d.cancelled ? " (Plan)" : null}
    </>
  );
}

/** Abfahrtszeit; bei Verspätung steht die Planzeit durchgestrichen davor */
function DepTime({ d }: { d: Dep }) {
  if (!d.plannedClock) return <>{d.depClock}</>;
  return (
    <>
      <s className="w-was">{d.plannedClock}</s> <b className="w-late">{d.depClock}</b>
    </>
  );
}

/** Halte vor der eigenen Haltestelle für das Linienband, alle 30 s neu */
function useTripStops(trip?: TripRef): TripStops["stops"] | null {
  const key = trip ? `${trip.line}|${trip.code}|${trip.planned}` : "";
  const [data, setData] = useState<{ key: string; stops: TripStops["stops"] } | null>(null);
  useEffect(() => {
    if (!trip) return;
    let alive = true;
    const load = () =>
      fetch(`/api/trip?${new URLSearchParams({ ...trip })}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j: TripStops | null) => {
          if (alive && j?.stops?.length) setData({ key, stops: j.stops });
        })
        .catch(() => {});
    load();
    const id = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return data?.key === key ? data.stops : null;
}

/** Linienband: die letzten Halte bis zur eigenen Haltestelle, die Bahn als Punkt dazwischen */
function LineBand({ d, now, children }: { d: Dep; now: number; children: React.ReactNode }) {
  const stops = useTripStops(d.trip);
  if (!stops || stops.length < 2) return <>{children}</>;
  const t = stops.map((s) => Date.parse(s.at));
  const last = stops.length - 1;
  const far = now < t[0];
  let pos = last;
  if (far) pos = 0;
  else
    for (let i = 0; i < last; i++)
      if (now < t[i + 1]) {
        pos = i + Math.max(0, Math.min(1, (now - t[i]) / Math.max(1, t[i + 1] - t[i])));
        break;
      }
  const left = t.slice(0, last).filter((x) => x > now).length;
  const label = far ? `noch mehr als ${last} Stationen` : left > 1 ? `noch ${left} Stationen` : left === 1 ? "noch 1 Station" : now < t[last] ? "fährt gleich ein" : "ist da";
  const x = (i: number) => 15 + (i * 81) / last;
  return (
    <div className="w-band">
      <span className="w-band-label">{label}</span>
      <div className="w-band-track" aria-hidden>
        <span className="w-band-line" />
        <span className="w-band-rest" style={{ left: `${far ? 2 : x(pos)}%` }} />
        {stops.map((s, i) => (
          <span key={i} className={`w-band-stop${i === last ? " own" : t[i] <= now ? " passed" : ""}`} style={{ left: `${x(i)}%` }}>
            <i />
            <em>{s.name}</em>
          </span>
        ))}
        <span className={`w-band-tram${far ? " far" : ""}`} style={{ left: `${far ? 2 : x(pos)}%` }}>
          {d.line}
        </span>
      </div>
    </div>
  );
}

/** Die nächste Bahn für die gelbe Kachel (und die „Wir gehen“-Leiste) */
function heroOf(vm: ViewModel) {
  return (vm.stops ?? [])
    .filter((st) => st.label === HERO.stop)
    .flatMap((st) => prepare(st, vm.now).filter((d) => !d.cancelled && HERO.lines.includes(d.line)).map((d) => ({ st, d })))
    .sort((x, y) => x.d.leaveMins - y.d.leaveMins)[0];
}

function TravelPage({ vm, nav, style }: { vm: ViewModel; nav: React.ReactNode; style?: React.CSSProperties }) {
  const w = vm.weather && !vm.weather.error && vm.weather.hourly ? vm.weather : null;
  const rain = w ? rainSummary(w, vm.umbrellaThreshold) : null;
  const groups = vm.events ? groupEvents(vm.events, vm.now) : [];
  const upcoming = groups.flatMap((g) => g.items.filter((e) => !e.past).map((e) => ({ ...e, day: g.label })));
  const nextEvents = upcoming.slice(0, 2);
  const wide = vm.extendedView;
  // Hinweis unten antippen: ganzer Text, schließt nach 12 s von selbst
  const [noticeOpen, setNoticeOpen] = useState(false);
  useEffect(() => {
    if (!noticeOpen) return;
    const id = setTimeout(() => setNoticeOpen(false), 12_000);
    return () => clearTimeout(id);
  }, [noticeOpen]);

  const hero = heroOf(vm);

  return (
    <main className={`dW${wide ? " wide" : ""}`} data-theme={vm.theme} style={{ ...(vm.theme === "dark" ? null : daylightVars(vm.now)), ...style }}>
      <section className="w-main">
        {!wide && hero && (
          <div className={`w-hero ${hero.d.state}`}>
            <div className="w-hero-top">
              <span className="w-badge light">{hero.d.line}</span>
              <span className="w-hero-dest">{hero.d.destination}</span>
              <span className="w-hero-meta">
                ab {hero.st.label} · <DepTime d={hero.d} />
                {hero.d.delay ? null : hero.d.realtime ? " · pünktlich" : " · laut Plan"}
              </span>
            </div>
            <div className="w-hero-big">
              <span>
                {hero.d.state === "go" ? (
                  "Jetzt los"
                ) : (
                  <>
                    Los in <RollNum v={hero.d.leaveMins} /> min
                  </>
                )}
              </span>
              <span className="w-hero-walk">{hero.st.walkMinutes ?? 0} min zu Fuß</span>
            </div>
            {/* Linienband: wo die Bahn gerade ist. Ohne Daten der Balken (voll = 10 min bis „los“) */}
            <LineBand d={hero.d} now={vm.now}>
              {hero.d.state !== "go" && (
                <span className="w-hero-bar" aria-hidden>
                  <span style={{ width: `${Math.min(100, Math.max(4, hero.d.leaveMins * 10))}%` }} />
                </span>
              )}
            </LineBand>
          </div>
        )}

        {!wide && (
          <div className="w-rows">
            {vm.stops?.flatMap((st) => {
              const deps = prepare(st, vm.now).filter((d) => !(hero && hero.st === st && hero.d.key === d.key));
              const key = `${st.label}|${st.subtitle}`;
              if (!deps[0])
                return [
                  <article className="w-row" key={key}>
                    <span className="w-row-text">
                      <span>{st.label}</span>
                      <b className="w-empty">{st.error ? "Keine Daten" : "Keine weitere erreichbare Verbindung"}</b>
                    </span>
                  </article>,
                ];
              // die Haltestelle der gelben Kachel bekommt eine Zeile, die andere zwei
              const count = hero && hero.st !== st && (vm.stops?.length ?? 0) <= 2 ? 2 : 1;
              return deps.slice(0, count).map((d, i) => {
                const next = i === count - 1 ? deps[i + 1] : undefined;
                // deutlichere Trennlinie zwischen den Haltestellen (701 / 704)
                const groupEnd = i === count - 1;
                return (
                  <article className={`w-row${groupEnd ? " w-group-end" : ""}`} key={`${key}|${d.key}`}>
                    <span className="w-badge">{d.line}</span>
                    <span className="w-row-text">
                      <b className={d.cancelled ? "w-strike" : undefined}>{d.destination}</b>
                      <span>
                        <DepMeta st={st} d={d} />
                      </span>
                    </span>
                    <span className="w-leave">
                      <LeaveNumber d={d} />
                    </span>
                    {next && !next.cancelled && (
                      <span className="w-leave w-next">
                        <LeaveNumber d={next} small />
                      </span>
                    )}
                  </article>
                );
              });
            })}
            {!vm.stops && <div className="w-empty">Lade Abfahrten …</div>}
          </div>
        )}

        {wide && (
          <div className="w-grid">
            {vm.stops?.map((st) => (
              <div className="w-card" key={`${st.label}|${st.subtitle}`}>
                <div className="w-card-head">
                  <b>{st.label}</b>
                  <span>{st.subtitle}</span>
                </div>
                {prepare(st, vm.now).map((d) => (
                  <div className="w-grid-row" key={d.key}>
                    <span className="w-badge">{d.line}</span>
                    <span className="w-row-text">
                      <b className={d.cancelled ? "w-strike" : undefined}>{d.destination}</b>
                      <span>
                        {d.cancelled ? "fällt aus" : <>ab <DepTime d={d} /></>}
                      </span>
                    </span>
                    <span className="w-leave">
                      <LeaveNumber d={d} />
                    </span>
                  </div>
                ))}
                {!st.error && prepare(st, vm.now).length === 0 && <div className="w-empty">Keine erreichbare Verbindung</div>}
              </div>
            ))}
          </div>
        )}
      </section>

      {!wide && (
        <aside className="w-side">
          <section className={`w-card w-clock${rain && rainToday(w!, vm.now, vm.umbrellaThreshold) ? " rainy" : ""}`}>
            <div className="w-clock-top">
              <span className="w-time">{fmtTime(vm.now)}</span>
              <span className="w-date">
                {weekday(vm.now)}
                <br />
                {dateLong(vm.now)}
              </span>
            </div>
            {w && rain && (
              <>
                <div className="w-weather">
                  <WeatherIcon code={w.current.weatherCode} />
                  <b>{Math.round(w.current.temperature)}°</b>
                  <span>
                    <b>{weatherWord(w.current.weatherCode)}</b>
                    <span>
                      {Math.round(w.today.min)}° bis {Math.round(w.today.max)}°
                    </span>
                  </span>
                </div>
                <RainDay w={w} now={vm.now} threshold={vm.umbrellaThreshold} fallback={rain.text} />
              </>
            )}
          </section>
          <section className="w-card w-cal">
            <span className="w-label">Heute &amp; morgen</span>
            {vm.calendarConfigured && nextEvents.length === 0 && <span className="w-empty">Keine Termine</span>}
            {nextEvents.map((e, i) => (
              <span className="w-ev" key={i}>
                <b className={e.day === "Heute" ? undefined : "w-muted"}>
                  {e.allDay ? e.day : e.day === "Heute" ? fmtTime(Date.parse(e.start)) : `Morgen ${fmtTime(Date.parse(e.start))}`}
                </b>
                <span>{e.title}</span>
              </span>
            ))}
            {upcoming.length > nextEvents.length && <span className="w-more-ev">+ {upcoming.length - nextEvents.length} weitere</span>}
          </section>
        </aside>
      )}

      <footer className="w-foot">
        {vm.hiddenLabels.length > 0 ? (
          <button type="button" className="w-btn" onClick={vm.toggleExtended}>
            {wide ? (
              <>
                <b>{fmtTime(vm.now)}</b> Weniger anzeigen
              </>
            ) : (
              "Alle Haltestellen"
            )}
          </button>
        ) : (
          <span />
        )}
        {vm.dishwasher && <DishwasherPills dw={vm.dishwasher} />}
        {vm.notices.length > 0 ? (
          <button type="button" className="w-notice" onClick={() => setNoticeOpen((o) => !o)} aria-expanded={noticeOpen}>
            <span>{vm.notices[0]}</span>
            {vm.notices.length > 1 && <b>+{vm.notices.length - 1}</b>}
          </button>
        ) : (
          <span className="w-spacer" />
        )}
        {noticeOpen && vm.notices.length > 0 && (
          <div className="w-notice-pop" role="dialog" onClick={() => setNoticeOpen(false)}>
            {vm.notices.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </div>
        )}
        {nav}
      </footer>
      <div className="x-status">{vm.status}</div>
    </main>
  );
}

const EVENING_HOUR = 19;

/** Regnet es heute noch (oder abends: morgen tagsüber)? Dann färbt sich die Uhr-Karte leicht blau. */
function rainToday(w: WeatherResponse, now: number, threshold: number) {
  const evening = new Date(now).getHours() >= EVENING_HOUR && (w.tomorrow?.length ?? 0) >= 2;
  const day = (evening ? w.tomorrow : w.day) ?? [];
  return day.some((h) => (evening || Date.parse(h.time) + 3_600_000 > now) && h.rainProbability >= threshold);
}

/**
 * Zahl, die beim Wechsel nach oben wegrollt (8 → 7).
 * Die alte Zahl bleibt kurz stehen und schiebt sich mit der neuen nach oben.
 */
function RollNum({ v }: { v: number }) {
  const last = useRef(v);
  const [from, setFrom] = useState<number | null>(null);
  useEffect(() => {
    if (last.current === v) return;
    setFrom(last.current);
    last.current = v;
    const id = setTimeout(() => setFrom(null), 700);
    return () => clearTimeout(id);
  }, [v]);
  if (from === null) return <>{v}</>;
  return (
    <span className="w-roll" aria-label={String(v)}>
      <span className="w-roll-col" aria-hidden>
        <span>{from}</span>
        <span>{v}</span>
      </span>
      <span className="w-roll-size" aria-hidden>
        {v}
      </span>
    </span>
  );
}

/** Regen heute von 6 bis 24 Uhr als Balkenstreifen mit Jetzt-Linie, abends morgen 8 bis 18 Uhr */
function RainDay({ w, now, threshold, fallback }: { w: WeatherResponse; now: number; threshold: number; fallback: string }) {
  // ab 19 Uhr interessiert der nächste Tag: morgen 8 bis 18 Uhr
  const evening = new Date(now).getHours() >= EVENING_HOUR && (w.tomorrow?.length ?? 0) >= 2;
  const day = (evening ? w.tomorrow : w.day) ?? [];
  if (day.length < 2) return <div className="w-hint">{fallback}</div>;
  const t0 = Date.parse(day[0].time);
  const span = Date.parse(day[day.length - 1].time) + 3_600_000 - t0;
  const nowPct = ((now - t0) / span) * 100;
  const showNow = !evening && nowPct > 0 && nowPct < 100;
  const hourAt = (pct: number) => String(new Date(t0).getHours() + Math.round(((pct / 100) * span) / 3_600_000));

  // Text: ab jetzt bis Mitternacht
  const rest = day.filter((h) => Date.parse(h.time) + 3_600_000 > now);
  const wetNow = rest[0] && rest[0].rainProbability >= threshold;
  const firstWet = rest.find((h) => h.rainProbability >= threshold);
  const firstDry = wetNow ? rest.find((h) => h.rainProbability < threshold) : undefined;
  let text: string;
  let wet = false;
  if (evening) {
    const first = day.find((h) => h.rainProbability >= threshold);
    wet = Boolean(first);
    text = !first
      ? "Morgen tagsüber trocken"
      : first === day[0]
        ? "Morgen früh schon Regen – Schirm einpacken"
        : `Morgen ab ca. ${fmtHour(first.time)} Uhr Regen – Schirm einpacken`;
  } else if (rest.length === 0) text = fallback;
  else if (wetNow) {
    wet = true;
    text = firstDry ? `Regen bis ca. ${fmtHour(firstDry.time)} Uhr – Schirm mitnehmen` : "Regen bis in die Nacht – Schirm mitnehmen";
  } else if (firstWet) {
    wet = true;
    text = `Trocken bis ca. ${fmtHour(firstWet.time)} Uhr, dann Regen`;
  } else text = "Heute bleibt es trocken";
  const max = Math.max(...day.map((h) => h.rainProbability));

  return (
    <>
      <span className="w-rain-label">{evening ? "Regen morgen" : "Regen heute"}</span>
      <div className="w-rain">
        <div
          className="w-rain-bars"
          role="img"
          aria-label={`${evening ? "Regen morgen" : "Regen heute"}: ${text}, höchstens ${max} Prozent`}
          style={{ gridTemplateColumns: `repeat(${day.length}, minmax(0, 1fr))` }}
        >
          {day.map((h) => {
            const p = h.rainProbability;
            const past = !evening && Date.parse(h.time) + 3_600_000 <= now;
            return (
              <span
                key={h.time}
                className={`${p >= threshold ? "wet" : p >= threshold / 2 ? "damp" : ""}${past ? " past" : ""}`}
                style={{ height: `${Math.max(6, p)}%` }}
              />
            );
          })}
          {showNow && <i className="w-rain-now" style={{ left: `${nowPct}%` }} aria-hidden />}
        </div>
        <div className="w-rain-axis" aria-hidden>
          {(evening ? [0, 50, 100] : [0, 100 / 3, 200 / 3, 100]).map((pct) =>
            showNow && Math.abs(pct - nowPct) < 9 ? null : (
              <span key={pct} style={{ left: `${pct}%` }}>
                {hourAt(pct)}
              </span>
            ),
          )}
          {showNow && <b style={{ left: `${nowPct}%` }}>jetzt</b>}
        </div>
      </div>
      <div className={`w-hint${wet ? " wet" : ""}`}>{text}</div>
    </>
  );
}

/* ---------------- Zuhause ---------------- */

function HomePage({
  vm,
  home,
  nav,
  style,
  onGone,
}: {
  vm: ViewModel;
  home: SmartHome | null;
  nav: React.ReactNode;
  style?: React.CSSProperties;
  onGone: () => void;
}) {
  const [openRoom, setOpenRoom] = useState<string | null>(null);
  const [openLamp, setOpenLamp] = useState<SmartDevice | null>(null);
  const rooms = vm.climate?.rooms ?? [];
  const lights = home?.state.devices.filter((d) => d.kind !== "speaker") ?? [];
  const heating = rooms.filter((r) => r.heatingPower > 0).map((r) => r.name);
  const paused = rooms.filter((r) => r.note);

  return (
    <main className="dW w-home" data-theme={vm.theme} style={{ ...(vm.theme === "dark" ? null : daylightVars(vm.now)), ...style }}>
      <section className="w-card w-plan-card">
        <div className="w-plan-head">
          <span>
            <h1>Die Wohnung</h1>
          </span>
          <Silvia />
        </div>
        {home && statusNote(home)}
        <div className="w-plan-wrap">
          <FloorPlan
            dark={vm.theme==="dark"}
            rooms={rooms}
            lights={lights}
            onRoom={(name) => setOpenRoom(name)}
            onToggle={(d) => setOpenLamp(d)}
            onLong={(d) => home?.bridge.setOn(d.id, !d.on)}
          />
        </div>
      </section>

      <aside className="w-side">
        {home && <MusicCard home={home} />}
        {vm.dishwasher && <DishwasherCard dw={vm.dishwasher} now={vm.now} onEmptied={vm.reloadDishwasher} />}
        {vm.climate && (
          <section className="w-card w-heat">
            <div className="w-heat-head">
              <b>Heizung</b>
              <span>{vm.climate.presence === "AWAY" ? "Abwesend" : vm.climate.presence ? "Zuhause" : ""}</span>
            </div>
            <p>
              {rooms[0]?.entity ? "Lokal · "+rooms.filter(r=>r.target!==undefined).length+" von "+rooms.length+" aktiv." : heating.length ? `${listDe(heating)} ${heating.length > 1 ? "heizen" : "heizt"}.` : "Gerade heizt nichts."}
              {paused.map((r) => ` ${r.name}: ${r.note}.`).join("")}
            </p>
            <div className="w-heat-actions">
              <ClimateAllButtons rooms={rooms} onDone={() => vm.reloadClimate?.()} />
            </div>
          </section>
        )}
        {!home && (
          <section className="w-card">
            <span className="w-empty">Licht und Musik gibt es in der Tablet-App.</span>
          </section>
        )}
      </aside>

      <footer className="w-foot">
        <GoBar vm={vm} home={home} rooms={rooms} onGone={onGone} />
        {nav}
      </footer>

      {openRoom && (
        <RoomWindow
          zone={openRoom}
          room={rooms.find((r) => r.name.toLowerCase() === openRoom.toLowerCase())}
          lamps={lampsIn(openRoom, lights)}
          home={home}
          dw={/küche/i.test(openRoom) ? vm.dishwasher : null}
          now={vm.now}
          onClose={() => setOpenRoom(null)}
          onClimate={() => vm.reloadClimate?.()}
          onDwEmptied={vm.reloadDishwasher}
        />
      )}
      {openLamp && home && (
        <LightSheet
          d={home.state.devices.find((x) => x.id === openLamp.id) ?? openLamp}
          onLevel={(p) => home.bridge.setLevel(openLamp.id, p)}
          onOff={() => home.bridge.setOn(openLamp.id, false)}
          onOn={() => home.bridge.setOn(openLamp.id, true)}
          onClose={() => setOpenLamp(null)}
        />
      )}
    </main>
  );
}

/* ---------------- Wir gehen ---------------- */

/** „Küche“ → „Küchenfenster“, „Büro“ → „Bürofenster“ */
const windowName = (room: string) => `${room.replace(/che$/, "chen")}fenster`;

const GONE_SECS = 8;

/**
 * Leiste unten im Dashboard: nächste Bahn, was noch an ist, „Wir gehen“.
 * Antippen schaltet Licht und Musik aus, zeigt 8 s lang „Rückgängig“ und
 * wechselt dann zum Monitor (Abfahrten). Die Heizung regelt tado per Geofencing.
 */
function GoBar({ vm, home, rooms, onGone }: { vm: ViewModel; home: SmartHome | null; rooms: ClimateRoom[]; onGone: () => void }) {
  const [gone, setGone] = useState<{ lights: SmartDevice[]; music: SmartDevice[] } | null>(null);
  const [left, setLeft] = useState(0);
  const goneRef = useRef(onGone);
  goneRef.current = onGone;

  useEffect(() => {
    if (!gone) return;
    if (left <= 0) {
      setGone(null);
      goneRef.current();
      return;
    }
    const id = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [gone, left]);

  const hero = heroOf(vm);
  const lightsOn = home?.state.devices.filter((d) => d.kind !== "speaker" && d.on).length ?? 0;
  const playing = home?.state.devices.some((d) => d.kind === "speaker" && d.playing) ?? false;
  const windows = rooms.filter((r) => r.note && /fenster/i.test(r.note)).map((r) => windowName(r.name));

  if (gone) {
    const l = gone.lights.length > 0;
    const m = gone.music.length > 0;
    const what = l && m ? "Licht und Musik aus" : l ? "Licht aus" : m ? "Musik aus" : "Es war schon alles aus";
    return (
      <div className="w-gobar gone" role="status">
        <button type="button" className="w-go-msg" onClick={() => setLeft(0)} aria-label="Zum Monitor">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7" />
          </svg>
          <span>
            {what}
            {windows.length > 0 && (
              <>
                {" · "}
                <em>
                  {listDe(windows)} {windows.length > 1 ? "sind" : "ist"} noch offen
                </em>
              </>
            )}
          </span>
        </button>
        <button
          type="button"
          className="w-go-btn soft"
          onClick={() => {
            gone.lights.forEach((d) => home?.bridge.setOn(d.id, true));
            gone.music.forEach((d) => home?.bridge.setPlaying?.(d.id, true));
            setGone(null);
          }}
        >
          Rückgängig · {left}
        </button>
      </div>
    );
  }

  return (
    <div className="w-gobar">
      {hero && (
        <button type="button" className={`w-go-tram ${hero.d.state}`} onClick={onGone} aria-label="Abfahrten zeigen">
          <b>{hero.d.line}</b>
          <span>
            {hero.d.state === "go" ? "Jetzt los" : hero.d.leaveMins >= 60 ? `los um ${fmtTime(vm.now + hero.d.leaveMins * 60_000)}` : `los in ${hero.d.leaveMins} min`}
          </span>
        </button>
      )}
      <span className="w-go-state">
        <span className="time">{fmtTime(vm.now)}</span>
        {lightsOn > 0 && (
          <span className="lamp">
            {lightsOn} {lightsOn > 1 ? "Lampen" : "Lampe"} an
          </span>
        )}
        {playing && <span className="music">Musik läuft</span>}
        {windows.map((w) => (
          <span className="win" key={w}>
            {w} offen
          </span>
        ))}
        {home && lightsOn === 0 && !playing && windows.length === 0 && <span>Alles aus</span>}
      </span>
      {home && (
        <button
          type="button"
          className="w-go-btn"
          disabled={home.state.status !== "ready"}
          onClick={() => {
            const t = leaveTargets(home);
            t.lights.forEach((d) => home.bridge.setOn(d.id, false));
            t.music.forEach((d) => home.bridge.setPlaying?.(d.id, false));
            setGone(t);
            setLeft(GONE_SECS);
          }}
        >
          Wir gehen
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      )}
    </div>
  );
}

function listDe(xs: string[]) {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} und ${xs[xs.length - 1]}`;
}

function MusicCard({ home }: { home: SmartHome }) {
  const { state, bridge } = home;
  const speakers = state.devices.filter((d) => d.kind === "speaker");
  if (state.status !== "ready" || speakers.length === 0) return null;
  const [main, ...rest] = [...speakers].sort((a, b) => Number(Boolean(b.playing)) - Number(Boolean(a.playing)));
  const vol = main.volume ?? null;
  const step = (d: number) => vol !== null && bridge.setVolume?.(main.id, Math.max(0, Math.min(100, vol + d)));

  return (
    <section className="w-card w-music">
      <div className="w-music-top">
        <span className="w-music-art" aria-hidden>
          <span />
          <i />
        </span>
        <span className="w-music-name">
          <small>{main.playing ? "spielt" : main.playing === false ? "pausiert" : "bereit"}</small>
          <b>{main.name}</b>
        </span>
      </div>
      <div className="w-music-ctrl">
        {vol !== null && (
          <>
            <button type="button" aria-label="Leiser" onClick={() => step(-5)}>
              −
            </button>
            <span className="w-vol" aria-label={`Lautstärke ${vol}`}>
              <span style={{ width: `${vol}%` }} />
              <em>{vol}</em>
            </span>
            <button type="button" aria-label="Lauter" onClick={() => step(5)}>
              +
            </button>
          </>
        )}
        <button type="button" className="main" aria-label={main.playing ? "Pause" : "Abspielen"} onClick={() => bridge.setPlaying?.(main.id, !main.playing)}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path fill="currentColor" d={main.playing ? "M6 5h4v14H6zm8 0h4v14h-4z" : "M8 5v14l11-7z"} />
          </svg>
        </button>
      </div>
      {rest.map((s) => (
        <div className="w-music-other" key={s.id}>
          <span>
            {s.name} · {s.playing ? "spielt" : "pausiert"}
          </span>
          <button type="button" onClick={() => bridge.setPlaying?.(s.id, !s.playing)}>
            {s.playing ? "Pause" : "Abspielen"}
          </button>
        </div>
      ))}
    </section>
  );
}

/* ---------------- Spülmaschine ---------------- */

const dwDone = (dw: DishwasherResponse) => Boolean(dw.doneAt) || dw.state === "finished";

function fmtDur(sec: number) {
  const m = Math.max(1, Math.round(sec / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} h`;
}

/** Unterwegs: nur wenn etwas zu tun ist */
function DishwasherPills({ dw }: { dw: DishwasherResponse }) {
  if (!dwDone(dw) && dw.hints.length === 0) return null;
  return (
    <>
      {dwDone(dw) && (
        <span className="w-pill done">
          <DishIcon />
          Spülmaschine fertig
        </span>
      )}
      {dw.hints.map((h) => (
        <span className="w-pill" key={h}>
          {h}
        </span>
      ))}
    </>
  );
}

/** Zuhause: Karte, solange sie läuft, fertig ist oder etwas fehlt */
function DishwasherCard({ dw, now, onEmptied }: { dw: DishwasherResponse; now: number; onEmptied?: () => void }) {
  const done = dwDone(dw);
  const { empty, busy: emptying, failed } = useEmptyDishwasher(onEmptied);
  // Stand älter als 20 min (Tablet offline o. Ä.): nicht mehr als „läuft“ zeigen
  const fresh = now - Date.parse(dw.updatedAt) < 20 * 60_000;
  const busy = fresh && (dw.state === "running" || dw.state === "paused" || dw.state === "delayed");
  if (!done && !busy && dw.state !== "action" && dw.state !== "error" && dw.hints.length === 0) return null;

  // Restzeit seit der letzten Abfrage weiterzählen
  const age = Math.max(0, (now - Date.parse(dw.updatedAt)) / 1000);
  const left = dw.remainingSec !== undefined ? Math.max(0, dw.remainingSec - age) : undefined;
  const startIn = dw.startInSec !== undefined ? Math.max(0, dw.startInSec - age) : undefined;

  let big: string;
  let side: React.ReactNode = null;
  if (done) {
    big = failed ? "Fertig – nicht gespeichert, nochmal" : "Fertig – ausräumen";
    side = (
      <button type="button" className="w-dw-empty" onClick={empty} disabled={emptying}>
        {emptying ? "…" : "Ausgeräumt"}
      </button>
    );
  }
  else if (dw.state === "delayed") big = startIn !== undefined ? `startet um ${fmtTime(now + startIn * 1000)}` : "Startzeit gesetzt";
  else if (dw.state === "paused") big = "pausiert";
  else if (dw.state === "action") big = "Bitte an der Maschine nachsehen";
  else if (dw.state === "error") big = "Störung – an der Maschine nachsehen";
  else if (left !== undefined) {
    big = `noch ${fmtDur(left)}`;
    side = (
      <span className="w-dw-eta">
        fertig
        <br />
        ca. {fmtTime(now + left * 1000)}
      </span>
    );
  } else big = "läuft";

  return (
    <section className={`w-card w-dw${done ? " done" : ""}`}>
      <div className="w-dw-top">
        <span className="w-dw-icon">
          <DishIcon />
        </span>
        <span className="w-dw-text">
          <small>Spülmaschine{dw.program ? ` · ${dw.program}` : ""}</small>
          <b>{big}</b>
        </span>
        {side}
      </div>
      {busy && dw.progress !== undefined && (
        <span className="w-dw-bar" role="img" aria-label={`${dw.progress} Prozent`}>
          <span style={{ width: `${Math.min(100, Math.max(3, dw.progress))}%` }} />
        </span>
      )}
      {dw.hints.map((h) => (
        <span className="w-dw-hint" key={h}>
          {h}
        </span>
      ))}
    </section>
  );
}

/* ---------------- Grundriss ---------------- */

// Raster der Floorplanner-Vorlage (Pixel des Screenshots)
const VX = 490;
const VY = 60;
const VW = 1145;
const VH = 780;
/** Bodenflächen der Heizzonen (tado-Raumname) für den Zustands-Schimmer */
const ROOM_SHAPES: Record<string, string> = {
  Büro: "M800 193H1096V436H800Z",
  Wohnzimmer: "M1104 193H1447V425H1545L1560 520H1104Z",
  Küche: "M1099 524H1561L1617 826H1099Z",
  Schlafzimmer: "M504 626H901V826H504Z",
  Bad: "M909 584H1091V826H909Z",
  Balkon: "M799 72H1448V184H799Z",
};
/** Fenster (door = Balkontür) je tado-Raum, damit „Fenster offen“ das richtige Fenster färbt */
const WINDOWS = [
  { room: "Büro", x1: 860, x2: 990, y: 188, door: true },
  { room: "Wohnzimmer", x1: 1193, x2: 1325, y: 188, door: true },
  { room: "Schlafzimmer", x1: 615, x2: 700, y: 830 },
  { room: "Schlafzimmer", x1: 782, x2: 855, y: 830 },
  { room: "Küche", x1: 1125, x2: 1195, y: 830 },
  { room: "Küche", x1: 1390, x2: 1460, y: 830 },
];
const at = (x: number, y: number): React.CSSProperties => ({ left: `${((x - VX) / VW) * 100}%`, top: `${((y - VY) / VH) * 100}%` });

function FloorPlan({
  dark,
  rooms,
  lights,
  onRoom,
  onToggle,
  onLong,
}: {
  dark: boolean;
  rooms: ClimateRoom[];
  lights: SmartDevice[];
  onRoom: (zone: string) => void;
  onToggle: (d: SmartDevice) => void;
  onLong: (d: SmartDevice) => void;
}) {
  const room = (name: string) => rooms.find((r) => r.name.toLowerCase() === name.toLowerCase());
  const placed = FLOOR_PLAN.lamps.flatMap((l) => {
    const d = lights.find((x) => nameMatches(x.name, l.match));
    return d ? [{ ...l, d }] : [];
  });
  const unplaced = lights.filter((d) => !placed.some((p) => p.d.id === d.id));

  // Zustand je Raum: heizt / Fenster offen / Licht an – als Schimmer auf dem Boden
  const state = (name: string): "cool" | "heat" | null => {
    const r = room(name);
    if (!r) return null;
    if (r.note && /fenster/i.test(r.note)) return "cool";
    return r.heatingPower > 0 ? "heat" : null;
  };
  // alle Schimmer sind immer da und blenden nur ein und aus (weicher Übergang statt Springen)
  const glows = FLOOR_PLAN.radiators.flatMap((r) => {
    if (!ROOM_SHAPES[r.room]) return [];
    const k = state(r.room);
    return (["heat", "cool"] as const).map((kind) => ({ id: `fp-${kind}-${norm(r.room)}`, k: kind, on: k === kind, room: r.room, cx: r.x + r.w / 2, cy: r.y + r.h / 2 }));
  });
  const lit = placed.flatMap((p) => (ROOM_SHAPES[p.room] ? [{ id: `fp-light-${norm(p.d.id)}`, on: p.d.on, room: p.room, cx: p.x, cy: p.y }] : []));
  const seen = new Set([...glows.filter((g) => g.on).map((g) => g.k), ...(lit.some((g) => g.on) ? ["light"] : [])]);

  return (
    <div className="w-plan-box">
    <div className="w-plan" style={{ aspectRatio: `${VW} / ${VH}` }}>
      <svg viewBox={`${VX} ${VY} ${VW} ${VH}`} aria-hidden>
        <defs>
          {glows.map((g) => (
            <radialGradient key={g.id} id={g.id} gradientUnits="userSpaceOnUse" cx={g.cx} cy={g.cy} r={g.k === "cool" ? 340 : 260}>
              <stop offset="0" className={`w-glow-${g.k}`} />
              <stop offset="1" className={`w-glow-${g.k} end`} />
            </radialGradient>
          ))}
          {lit.map((g) => (
            <radialGradient key={g.id} id={g.id} gradientUnits="userSpaceOnUse" cx={g.cx} cy={g.cy} r={230}>
              <stop offset="0" className="w-glow-light" />
              <stop offset=".55" className="w-glow-light mid" />
              <stop offset="1" className="w-glow-light end" />
            </radialGradient>
          ))}
          {Object.entries(ROOM_SHAPES).map(([k, d]) => (
            <clipPath key={k} id={`fp-clip-${norm(k)}`}>
              <path d={d} />
            </clipPath>
          ))}
        </defs>
        <path className="w-floor hall" d="M795 188H1452V420H1548L1622 830H500V535H795Z" />
        {Object.values(ROOM_SHAPES).map((d) => (
          <path key={d} className="w-floor" d={d} />
        ))}
        {[...glows, ...lit].map((g) => (
          <rect key={g.id} className={`w-glow${g.on ? "" : " off"}`} x={VX} y={VY} width={VW} height={VH} fill={`url(#${g.id})`} clipPath={`url(#fp-clip-${norm(g.room)})`} />
        ))}
        {/* nur die großen Möbel als feine Linien (nach Floorplanner-Vorlage und Fotos) */}
        <g className="w-furniture">
          <rect x="800" y="200" width="58" height="92" rx="4" />
          <rect x="800" y="298" width="58" height="92" rx="4" />
          <rect x="510" y="630" width="110" height="160" rx="10" />
          <path d="M518 666H612" />
          <rect x="862" y="628" width="42" height="192" rx="3" />
          <path d="M1103 216h76v124h58v80h-134z" />
          <ellipse cx="1217" cy="287" rx="24" ry="47" />
          <rect x="1375" y="262" width="36" height="138" rx="3" />
          <rect x="1097" y="598" width="221" height="74" rx="6" />
          <rect x="1198" y="770" width="188" height="50" rx="5" />
          <path d="M1580 600L1615 790L1585 795L1551 605Z" />
          <path d="M1545 627L1572 777L1498 790L1471 640Z" />
        </g>
        {/* Heizkörper: ein Strich, der glüht, solange er heizt */}
        {FLOOR_PLAN.radiators.map((r) => {
          const hot = (room(r.room)?.heatingPower ?? 0) > 0;
          const y = r.y + r.h / 2;
          return <path key={r.room} className={`w-rad${hot ? " hot" : ""}`} d={`M${r.x + 10} ${y}H${r.x + r.w - 10}`} />;
        })}
        <path className="w-planned" d="M1100 210V420M815 440H1080" />
        <g className="w-walls">
          <path d="M795 188H1452V420H1548L1622 830H500V535H795Z" />
          <path d="M500 622H770M850 622H905V830M905 580V622M905 580H970M1045 580H1095V830" />
        </g>
        <rect className="w-pillar" x="1090" y="430" width="20" height="20" rx="3" />
        <rect className="w-pillar" x="1358" y="418" width="190" height="20" rx="4" />
        {/* Kaminofen */}
        <rect className="w-pillar" x="1396" y="449" width="46" height="46" rx="6" />
        {/* Fenster und Balkontüren als Rahmen in der Wand; offenes Fenster blau */}
        {WINDOWS.map((w) => {
          const open = state(w.room) === "cool";
          const h = w.door ? 16 : 12;
          return (
            <g key={`${w.x1}-${w.y}`} className={`w-win${open ? " open" : ""}`}>
              <rect x={w.x1} y={w.y - h / 2} width={w.x2 - w.x1} height={h} />
              <path d={`M${w.x1} ${w.y}H${w.x2}${w.door ? `M${(w.x1 + w.x2) / 2} ${w.y - h / 2}V${w.y + h / 2}` : ""}`} />
            </g>
          );
        })}
        <path className="w-balcony" d="M795 186V68H1452V186" />
        <path className="w-door" d="M500 548V610" />
        <path className="w-entry" d="M514 579h22m-8-8 8 8-8 8" />
      </svg>

      {FLOOR_PLAN.zones.map((z) => {
        const r = room(z.room);
        const k = state(z.room);
        const lamp = placed.some((p) => p.room === z.room && p.d.on);
        const note = r
          ? r.note ?? (r.target !== undefined && r.heatingPower > 0 ? `heizt auf ${r.target}°` : undefined)
          : undefined;
        return (
          <button
            type="button"
            key={z.room}
            className={`w-zone-label${k ? ` ${k}` : lamp ? " lit" : ""}${r?.note || r?.target === undefined ? " idle" : ""}`}
            style={at(z.x, z.y)}
            onClick={() => onRoom(z.room)}
          >
            <span>{z.label}</span>
            {r && <b>{Number.isFinite(r.temperature) ? `${r.temperature.toFixed(1).replace(".", ",")}°` : "–"}</b>}
            {r?.humidity !== undefined && <span className="w-humidity">{r.humidity} % · {r.source ?? "tado"}</span>}
            {note && <em>{note}</em>}
          </button>
        );
      })}
      <span className="w-place" style={at(926, 598)}>
        Bad
      </span>
      <span className="w-place" style={at(1100, 80)}>
        Balkon
      </span>
      <div className="air-stack"><SolarTile /><Air dark={dark} /></div>

      {placed.map(({ d, x, y, icon }) => (
        <Lamp key={d.id} d={d} icon={icon} style={at(x, y)} onToggle={() => onToggle(d)} onLong={() => onLong(d)} />
      ))}
      {/* Lampen ohne feste Stelle: in ihren Raum, unter den Raumnamen */}
      {unplaced.map((d) => {
        const zone = FLOOR_PLAN.zones.find((z) => z.room === zoneOfLamp(d)) ?? FLOOR_PLAN.zones[1];
        const i = unplaced.filter((u) => zoneOfLamp(u) === zone.room).indexOf(d);
        return (
          <Lamp key={d.id} d={d} icon="pendant" style={at(zone.x - 40 + i * 100, zone.y + 140)} onToggle={() => onToggle(d)} onLong={() => onLong(d)} />
        );
      })}
    </div>
      {seen.size > 0 && (
        <div className="w-legend" aria-hidden>
          {seen.has("heat") && <span className="heat">heizt</span>}
          {seen.has("cool") && <span className="cool">Fenster offen</span>}
          {seen.has("light") && <span className="light">Licht an</span>}
        </div>
      )}
    </div>
  );
}

/** Solar im Grundriss: Leistung jetzt und Ertrag heute aus Home Assistant */
function SolarTile() {
  const ha = useHomeAssistant();
  const num = (id: string) => {
    const v = id ? Number(ha?.state.entities[id]?.s) : NaN;
    return Number.isFinite(v) ? v : null;
  };
  const power = num(SOLAR.powerEntity);
  const today = num(SOLAR.todayEntity);
  const live = power !== null || today !== null;
  return (
    <div className={`w-solar${power ? " on" : ""}`}>
      <span className="w-solar-head">
        <SunIcon /> Solar
      </span>
      {live ? (
        <>
          <b>{power !== null ? `${Math.round(power)} W` : "–"}</b>
          {today !== null && <em>heute {today.toLocaleString("de-DE", { maximumFractionDigits: 1 })} kWh</em>}
        </>
      ) : (
        <em>noch nicht verbunden</em>
      )}
    </div>
  );
}

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function Lamp({
  d,
  icon,
  style,
  onToggle,
  onLong,
}: {
  d: SmartDevice;
  icon: "pendant" | "strip";
  style?: React.CSSProperties;
  onToggle: () => void;
  onLong: () => void;
}) {
  const press = useLongPress(onToggle, onLong);
  const label = d.on ? (d.dimmable && d.level !== null ? `${d.name} · ${d.level} %` : d.name) : d.name;
  return (
    <button type="button" className={`w-lamp${d.on ? " on" : ""}${style ? "" : " inline"}`} style={style} aria-label={label} {...press}>
      <span className="w-lamp-dot">{icon === "strip" ? <StripIcon /> : <PendantIcon />}</span>
      {/* im Grundriss reicht der Kreis; nicht platzierte Lampen brauchen den Namen */}
      {!style && <span className="w-lamp-name">{label}</span>}
    </button>
  );
}

/* ---------------- Raumfenster ---------------- */

/** Vergleich ohne Groß-/Kleinschreibung, Leer- und Bindestriche: „Wohnzimmer-Lampe“ = „wohnzimmerlampe“ */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9äöüß]/g, "");
const nameMatches = (name: string, match: string[]) => match.some((m) => norm(name).includes(norm(m)));

/**
 * Zu welchem Raum im Grundriss gehört eine Lampe? Erst die feste Zuordnung aus
 * FLOOR_PLAN.lamps, dann der Raum aus Google Home. Lampen ohne passenden Raum
 * landen im Wohnzimmer – dort stehen sie auch auf der Karte (offener Wohnbereich).
 */
export function zoneOfLamp(d: SmartDevice): string {
  const fixed = FLOOR_PLAN.lamps.find((l) => nameMatches(d.name, l.match));
  if (fixed) return fixed.room;
  const r = norm(d.room ?? "");
  const byRoom = r && FLOOR_PLAN.zones.find((z) => r.includes(norm(z.room)) || norm(z.room).includes(r));
  return byRoom ? byRoom.room : "Wohnzimmer";
}

/** Lampen eines Raums für das Raumfenster */
function lampsIn(zone: string, lights: SmartDevice[]) {
  return lights.filter((d) => norm(zoneOfLamp(d)) === norm(zone));
}

function dwLine(dw: DishwasherResponse, now: number) {
  const age = Math.max(0, (now - Date.parse(dw.updatedAt)) / 1000);
  const fresh = age < 20 * 60;
  let text = "bereit";
  if (dwDone(dw)) text = "fertig – ausräumen";
  else if (fresh && dw.state === "running") text = dw.remainingSec !== undefined ? `läuft · noch ${fmtDur(Math.max(0, dw.remainingSec - age))}` : "läuft";
  else if (fresh && dw.state === "delayed") text = "Startzeit gesetzt";
  else if (fresh && dw.state === "paused") text = "pausiert";
  else if (dw.state === "off" || dw.connected === false) text = "aus";
  else if (dw.state === "error" || dw.state === "action") text = "bitte nachsehen";
  return [text, ...dw.hints].join(" · ");
}

const fmtC = (n: number) => n.toFixed(1).replace(".", ",");
const LEVELS = [25, 50, 75, 100];

function RoomWindow({
  zone,
  room,
  lamps,
  home,
  dw,
  now,
  onClose,
  onClimate,
  onDwEmptied,
}: {
  zone: string;
  room?: ClimateRoom;
  lamps: SmartDevice[];
  home: SmartHome | null;
  dw?: DishwasherResponse | null;
  now: number;
  onClose: () => void;
  onClimate: () => void;
  onDwEmptied?: () => void;
}) {
  const dwEmpty = useEmptyDishwasher(onDwEmptied);
  const label = FLOOR_PLAN.zones.find((z) => z.room === zone)?.label ?? zone;
  const [target, setTarget] = useState<number | null>(room?.target ?? null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [touch, setTouch] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => { setTarget(room?.target ?? null); }, [room?.target]);

  // nach 45 s ohne Bedienung schließen
  useEffect(() => {
    const id = setTimeout(onClose, 45_000);
    return () => clearTimeout(id);
  }, [touch, onClose]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const send = async (body: {action:string;temperature?:number}, note: string) => {
    if (room?.id === undefined) return;
    setBusy(true);
    setMsg("Sende …");
    try {
      await setRoom(room,body);
      setMsg(note);
      onClimate();
    } catch {
      setTarget(room.target ?? null);
      setMsg("Heizung nicht erreichbar – nochmal versuchen");
    } finally {
      setBusy(false);
    }
  };

  const step = (d: number) => {
    setTouch((n) => n + 1);
    const next = Math.min(25, Math.max(5, Math.round(((target ?? 19) + (target === null ? 0 : d)) * 2) / 2));
    setTarget(next);
    setMsg("");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => send({ action: "set", temperature: next }, `Auf ${fmtC(next)}° gestellt`), 1500);
  };

  const lampsOn = lamps.filter((d) => d.on).length;
  const facts = [
    room && Number.isFinite(room.temperature) ? `${fmtC(room.temperature)}°` : null,
    room?.humidity !== undefined ? `${room.humidity} % Luftfeuchte` : null,
    lamps.length ? `${lampsOn} von ${lamps.length} ${lamps.length > 1 ? "Lampen" : "Lampe"} an` : null,
  ].filter(Boolean);
  const windowOpen = /fenster/i.test(room?.note ?? "");
  const twoCols = lamps.length > 0 || Boolean(dw);

  return (
    <div className="b-sheet-backdrop" onClick={onClose}>
      <div
        className={`b-sheet w-rw${twoCols ? " two" : ""}`}
        role="dialog"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={() => setTouch((n) => n + 1)}
      >
        <div className="b-sheet-head">
          <div>
            <b>{label}</b>
            <span>{facts.join(" · ") || "Keine Geräte"}</span>
          </div>
          <button type="button" className="b-sheet-x" onClick={onClose} aria-label="Schließen">
            ✕
          </button>
        </div>

        <div className="w-rw-body">
          <div className="w-rw-col">
            {room ? (
              <>
                <span className="w-rw-title">
                  <RadiatorIcon /> Heizung
                </span>
                <div className="w-rw-dial">
                  <button type="button" onClick={() => step(-0.5)} disabled={busy || room.id===undefined || target === null} aria-label="Kälter">
                    −
                  </button>
                  <span className="w-rw-target">
                    <small>Soll</small>
                    <b>{target === null ? "aus" : `${fmtC(target)}°`}</b>
                  </span>
                  <button type="button" disabled={busy || room.id===undefined} onClick={() => step(0.5)} aria-label="Wärmer">
                    +
                  </button>
                </div>
                <span className="w-rw-note">
                  {msg ||
                    (room.manual ? "manuell eingestellt – bis zum nächsten Zeitblock" : target === null ? "Heizung ist aus – mit + wieder einschalten" : room.heatingPower > 0 ? `heizt gerade (${room.heatingPower} %)` : room.entity ? "Lokal · Zeitplan über tado" : "nach Zeitplan")}
                </span>
                <div className="w-rw-pair">
                  <button
                    type="button"
                    disabled={busy || target === null}
                    onClick={() => {
                      clearTimeout(timer.current);
                      setTarget(null);
                      send({ action: "off" }, "Heizung aus");
                    }}
                  >
                    Aus
                  </button>
                  <button
                    type="button"
                    disabled={busy || room.id===undefined || (!room.entity && !room.manual)}
                    onClick={() => {
                      clearTimeout(timer.current);
                      send({ action: "resume" }, "Zeitplan läuft wieder");
                    }}
                  >
                    <ScheduleIcon /> Zeitplan
                  </button>
                </div>
              </>
            ) : (
              <span className="w-rw-note">Hier gibt es keine Heizung.</span>
            )}
            {room && (room.humidity !== undefined || room.note) && (
              <>
                <span className="w-rw-title">Sensoren</span>
                {room.note !== undefined && (
                  <div className="w-rw-row">
                    <WindowIcon />
                    <span>Fenster</span>
                    <em className={windowOpen ? "warn" : ""}>{windowOpen ? "offen" : room.note}</em>
                  </div>
                )}
                {room.humidity !== undefined && (
                  <div className="w-rw-row">
                    <DropIcon />
                    <span>Luftfeuchte</span>
                    <em>{room.humidity} %</em>
                  </div>
                )}
              </>
            )}
          </div>

          {twoCols && (
            <div className="w-rw-col">
              {lamps.length > 0 && <span className="w-rw-title">Licht</span>}
              {lamps.map((d) => (
                <div key={d.id} className={`w-rw-lamp${d.on ? " on" : ""}`}>
                  <span className="w-rw-dot">
                    <LampIcon name={d.name} />
                  </span>
                  <span className="w-rw-name">
                    <b>{d.name}</b>
                    <small>{d.on ? (d.dimmable && d.level !== null ? `an · ${d.level} %` : "an") : "aus"}</small>
                  </span>
                  <button type="button" className="w-rw-toggle" onClick={() => home?.bridge.setOn(d.id, !d.on)} disabled={!home}>
                    {d.on ? "Aus" : "An"}
                  </button>
                  {d.dimmable && d.on && (
                    <div className="w-rw-levels" role="group" aria-label={`Helligkeit ${d.name}`}>
                      {LEVELS.map((p) => (
                        <button
                          type="button"
                          key={p}
                          className={(d.level ?? 0) >= p - 12 ? "lit" : ""}
                          onClick={() => home?.bridge.setLevel(d.id, p)}
                          aria-label={`${p} Prozent`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {dw && (
                <>
                  <span className="w-rw-title">Geräte</span>
                  <div className="w-rw-row dev">
                    <DishIcon />
                    <span className="w-rw-name">
                      <b>Spülmaschine</b>
                      <small className={dwDone(dw) || dw.hints.length ? "warn" : ""}>{dwLine(dw, now)}</small>
                    </span>
                    {dwDone(dw) && (
                      <button type="button" className="w-rw-toggle" onClick={dwEmpty.empty} disabled={dwEmpty.busy}>
                        {dwEmpty.busy ? "…" : "Ausgeräumt"}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <div className="w-rw-foot">
          {lampsOn > 0 && home && (
            <button type="button" onClick={() => lamps.forEach((d) => d.on && home.bridge.setOn(d.id, false))}>
              Licht im Raum aus
            </button>
          )}
          <button type="button" className="primary" onClick={onClose}>
            Fertig
          </button>
        </div>
      </div>
    </div>
  );
}
