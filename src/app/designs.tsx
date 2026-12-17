"use client";

/**
 * Drei alternative Gestaltungen der Anzeige (?design=a | b | c).
 * Alle nutzen dasselbe ViewModel aus Board.tsx – nur Layout und Stil unterscheiden sich.
 */

import { WohnraumView } from "./wohnraum";
import { useEffect, useRef, useState } from "react";
import { HERO } from "@/config";
import { LeaveButton, LightsCard, MusicCard, usePendingAction, useSmartHome, type SmartHome } from "./smarthome";
import type { CalendarEvent, ClimateResponse, ClimateRoom, Departure, DishwasherResponse, StopBoard, TripRef, WeatherResponse } from "@/lib/types";

const TZ = "Europe/Berlin";

export type DesignId = "a" | "b" | "c" | "w";

export interface ViewModel {
  now: number;
  theme: "light" | "dark";
  stops: StopBoard[] | null;
  hiddenLabels: string[];
  extendedView: boolean;
  toggleExtended: () => void;
  weather: WeatherResponse | null;
  events: CalendarEvent[] | null;
  calendarConfigured: boolean;
  notices: string[];
  status: string;
  umbrellaThreshold: number;
  climate?: ClimateResponse | null;
  reloadClimate?: () => void;
  dishwasher?: DishwasherResponse | null;
  reloadDishwasher?: () => void;
  /** wann die Abfahrten zuletzt geladen wurden (0 = noch nie) */
  stopsAt?: number;
  /** Heizung noch nicht geladen */
  climateLoading?: boolean;
}

/* ---------------- gemeinsame Aufbereitung ---------------- */

export interface Dep {
  key: string;
  line: string;
  mode: string;
  destination: string;
  cancelled: boolean;
  state: "go" | "soon" | "normal" | "cancelled";
  leaveMins: number;
  depMins: number;
  depClock: string;
  plannedClock?: string;
  delay?: number;
  realtime: boolean;
  trip?: TripRef;
}

export function prepare(stop: StopBoard, now: number): Dep[] {
  const walk = stop.walkMinutes ?? 0;
  return stop.departures
    .filter((d) => d.cancelled || Date.parse(d.estimated ?? d.planned) - walk * 60_000 >= now)
    .slice(0, stop.maxItems)
    .map((d: Departure, i) => {
      const t = Date.parse(d.estimated ?? d.planned);
      const depMins = Math.max(0, Math.floor((t - now) / 60_000));
      const leaveMins = Math.floor((t - walk * 60_000 - now) / 60_000);
      const late = d.realtime && (d.delayMinutes ?? 0) > 0;
      return {
        key: `${d.line}-${d.planned}-${i}`,
        line: d.line,
        mode: d.mode,
        destination: d.destination,
        cancelled: d.cancelled,
        state: d.cancelled ? "cancelled" : leaveMins <= 0 ? "go" : leaveMins <= 2 ? "soon" : "normal",
        leaveMins,
        depMins,
        depClock: fmtTime(t),
        plannedClock: late ? fmtTime(Date.parse(d.planned)) : undefined,
        delay: late ? d.delayMinutes : undefined,
        realtime: d.realtime,
        trip: d.trip,
      };
    });
}

function leaveLabel(d: Dep): string {
  if (d.state === "cancelled") return "Fällt aus";
  if (d.state === "go") return "Jetzt los";
  if (d.leaveMins >= 60) return `Los um ${fmtTime(Date.now() + d.leaveMins * 60_000)}`;
  return `Los in ${d.leaveMins} min`;
}

export function fmtTime(t: number) {
  return new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
}
export function fmtHour(iso: string) {
  return new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", timeZone: TZ }).replace(/\D+$/, "");
}
function dayKey(t: number) {
  return new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });
}
export function weekday(t: number) {
  return new Date(t).toLocaleDateString("de-DE", { weekday: "long", timeZone: TZ });
}
export function dateLong(t: number) {
  return new Date(t).toLocaleDateString("de-DE", { day: "numeric", month: "long", timeZone: TZ });
}

export function groupEvents(events: CalendarEvent[], now: number) {
  const today = dayKey(now);
  const groups: { label: string; items: (CalendarEvent & { past: boolean })[] }[] = [];
  for (const e of events) {
    if (!e.allDay && Date.parse(e.end ?? e.start) < now - 30 * 60_000) continue;
    const k = dayKey(Date.parse(e.start)) < today ? today : dayKey(Date.parse(e.start));
    const label = k === today ? "Heute" : "Morgen";
    let g = groups.find((x) => x.label === label);
    if (!g) groups.push((g = { label, items: [] }));
    g.items.push({ ...e, past: !e.allDay && Date.parse(e.end ?? e.start) < now });
  }
  return groups;
}

export function rainSummary(w: WeatherResponse, threshold: number) {
  const next3 = w.hourly.slice(0, 3).reduce((m, h) => Math.max(m, h.rainProbability), 0);
  const peak = w.hourly.reduce((b, h) => (h.rainProbability > b.rainProbability ? h : b), w.hourly[0]);
  let text = "Trocken in den nächsten Stunden";
  if (next3 >= threshold) text = "Schirm mitnehmen";
  else if (peak && peak.rainProbability >= threshold) text = `Regen ab ca. ${fmtHour(peak.time)} Uhr`;
  return { next3, peak, text, wet: next3 >= threshold };
}

export function weatherWord(code: number): string {
  if (code === 0) return "Klar";
  if (code <= 2) return "Leicht bewölkt";
  if (code === 3) return "Bedeckt";
  if (code === 45 || code === 48) return "Nebel";
  if (code >= 51 && code <= 57) return "Nieselregen";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "Regen";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "Schnee";
  if (code >= 95) return "Gewitter";
  return "";
}

function Bars({ w, threshold, labels = true }: { w: WeatherResponse; threshold: number; labels?: boolean }) {
  return (
    <div className="x-bars-wrap">
      <div className="x-bars">
        {w.hourly.map((h) => (
          <div className="x-bar" key={h.time}>
            <div
              className={`x-bar-fill${h.rainProbability >= threshold ? " wet" : ""}`}
              style={{ height: `${Math.max(4, h.rainProbability)}%` }}
            />
          </div>
        ))}
      </div>
      {labels && (
        <div className="x-bar-hours">
          {w.hourly.map((h, i) => (
            <span key={h.time}>{i % 3 === 0 ? fmtHour(h.time) : ""}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function MoreButton({ vm, className }: { vm: ViewModel; className: string }) {
  if (!vm.hiddenLabels.length) return null;
  return (
    <button className={className} onClick={vm.toggleExtended}>
      {vm.extendedView ? "Weniger anzeigen" : `Mehr: ${vm.hiddenLabels.join(" · ")}`}
    </button>
  );
}

export function DesignView({ design, vm }: { design: DesignId; vm: ViewModel }) {
  if (design === "a") return <DesignA vm={vm} />;
  if (design === "b") return <DesignB vm={vm} />;
  if (design === "w") return <WohnraumView vm={vm} />;
  return <DesignC vm={vm} />;
}

/* =====================================================================
 * A – „Bahnsteig“: klare Abfahrtstafel wie an modernen Haltestellen.
 *     Kopfleiste mit Uhr + Wetter, darunter Tabellen je Haltestelle,
 *     Termine als Leiste unten.
 * ===================================================================== */

function DesignA({ vm }: { vm: ViewModel }) {
  const w = vm.weather && !vm.weather.error && vm.weather.hourly ? vm.weather : null;
  const rain = w ? rainSummary(w, vm.umbrellaThreshold) : null;
  const groups = vm.events ? groupEvents(vm.events, vm.now) : [];
  const many = (vm.stops?.length ?? 0) > 2;

  return (
    <main className="dA" data-theme={vm.theme}>
      <header className="a-head">
        <div className="a-clock">{fmtTime(vm.now)}</div>
        <div className="a-date">
          <b>{weekday(vm.now)}</b>
          <span>{dateLong(vm.now)}</span>
        </div>
        {w && rain && (
          <div className="a-weather">
            <div className="a-temp">{Math.round(w.current.temperature)}°</div>
            <div className="a-wtext">
              <b className={rain.wet ? "wet" : ""}>{rain.text}</b>
              <span>
                {weatherWord(w.current.weatherCode)} · {Math.round(w.today.min)}° / {Math.round(w.today.max)}° · Regen {rain.next3}%
              </span>
            </div>
            <div className="a-bars">
              <Bars w={w} threshold={vm.umbrellaThreshold} labels={false} />
            </div>
          </div>
        )}
      </header>

      <section className={`a-boards${many ? " many" : ""}`}>
        {vm.stops?.map((st) => (
          <div className="a-board" key={`${st.label}|${st.subtitle}`}>
            <div className="a-board-head">
              <h2>{st.label}</h2>
              <span>
                {st.subtitle} · {st.walkMinutes ?? 0} min zu Fuß
              </span>
            </div>
            <div className="a-cols">
              <span>Linie</span>
              <span>Ziel</span>
              <span className="r">Abfahrt</span>
              <span className="r">Losgehen</span>
            </div>
            {prepare(st, vm.now).map((d) => (
              <div className={`a-row ${d.state}`} key={d.key}>
                <span className={`a-line m-${d.mode}`}>{d.line}</span>
                <span className="a-dest">{d.destination}</span>
                <span className="a-dep r">
                  {d.cancelled ? (
                    "—"
                  ) : (
                    <>
                      <b>{d.depClock}</b>
                      {d.delay ? <i className="late">+{d.delay}</i> : !d.realtime ? <i className="sched">Plan</i> : null}
                    </>
                  )}
                </span>
                <span className="a-leave r">{leaveLabel(d)}</span>
              </div>
            ))}
            {st.error && <div className="x-empty">Keine Daten</div>}
            {!st.error && prepare(st, vm.now).length === 0 && <div className="x-empty">Keine erreichbare Verbindung</div>}
          </div>
        ))}
        {!vm.stops && <div className="x-empty">Lade Abfahrten …</div>}
      </section>

      <footer className="a-foot">
        <div className="a-cal">
          {vm.calendarConfigured && groups.length === 0 && <span className="a-cal-empty">Heute und morgen keine Termine</span>}
          {groups.map((g) =>
            g.items.slice(0, 4).map((e, i) => (
              <span className={`a-ev${e.past ? " past" : ""}`} key={`${g.label}-${i}`}>
                <em>{g.label === "Heute" ? (e.allDay ? "Heute" : fmtTime(Date.parse(e.start))) : `Morgen${e.allDay ? "" : " " + fmtTime(Date.parse(e.start))}`}</em>
                {e.title}
              </span>
            )),
          )}
        </div>
        <MoreButton vm={vm} className="a-more" />
      </footer>
      {vm.notices.length > 0 && <div className="a-notice">⚠ {vm.notices[0]}</div>}
      <div className="x-status">{vm.status}</div>
    </main>
  );
}

/* =====================================================================
 * B – „Widgets“: ruhige, abgerundete Karten. Oben eine große
 *     „Nächste Verbindung“-Karte, darunter kompakte Listen.
 *     Rechts schmale Spalte mit Uhr, Wetter, Terminen.
 * ===================================================================== */

/**
 * B mit zwei Seiten: links Abfahrten/Wetter/Termine, nach links wischen
 * (oder unten antippen) für „Zuhause“: Licht, Steckdosen, Musik, Heizung.
 */
function DesignB({ vm }: { vm: ViewModel }) {
  const home = useSmartHome();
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

  const slide = (p: number): React.CSSProperties => ({
    transform: `translateX(${(p - page) * 100}%)`,
    transition: "transform 0.35s ease, background-color 0.6s, color 0.6s",
  });

  return (
    <div
      className="b-pager"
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
        // ein Wisch soll keinen Knopf auslösen
        if (swiped.current) {
          e.stopPropagation();
          e.preventDefault();
          swiped.current = false;
        }
      }}
    >
      <DeparturesPage vm={vm} style={slide(0)} />
      {hasHome && <HomePage vm={vm} home={home} style={slide(1)} />}
      {hasHome && (
        <nav className="b-dots" data-theme={vm.theme}>
          <button type="button" className={page === 0 ? "on" : ""} onClick={() => setPage(0)}>
            Abfahrten
          </button>
          <button type="button" className={page === 1 ? "on" : ""} onClick={() => setPage(1)}>
            Zuhause
          </button>
        </nav>
      )}
    </div>
  );
}

function HomePage({ vm, home, style }: { vm: ViewModel; home: SmartHome | null; style?: React.CSSProperties }) {
  return (
    <main className="dB b-home" data-theme={vm.theme} style={style}>
      <section className="b-main">
        <div className="b-home-head">
          <div>
            <div className="b-home-title">Zuhause</div>
            <div className="b-date">
              {fmtTime(vm.now)} · {weekday(vm.now)}, {dateLong(vm.now)}
            </div>
          </div>
          {home && <LeaveButton home={home} />}
        </div>
        {home ? (
          <LightsCard home={home} />
        ) : (
          <div className="b-card">
            <div className="x-empty">Licht, Steckdosen und Musik gibt es in der Tablet-App.</div>
          </div>
        )}
      </section>
      <aside className="b-side">
        <ClimateCard vm={vm} />
        {home && <MusicCard home={home} />}
      </aside>
    </main>
  );
}

function DeparturesPage({ vm, style }: { vm: ViewModel; style?: React.CSSProperties }) {
  const w = vm.weather && !vm.weather.error && vm.weather.hourly ? vm.weather : null;
  const rain = w ? rainSummary(w, vm.umbrellaThreshold) : null;
  const groups = vm.events ? groupEvents(vm.events, vm.now) : [];
  // volle Liste (3×2 Karten) nur in der erweiterten Ansicht
  const many = vm.extendedView && (vm.stops?.length ?? 0) > 2;

  // Große Anzeige oben: nur die nächste erreichbare Bahn laut HERO (config.ts)
  const all = (vm.stops ?? [])
    .filter((st) => st.label === HERO.stop)
    .flatMap((st) => prepare(st, vm.now).filter((d) => !d.cancelled && HERO.lines.includes(d.line)).map((d) => ({ st, d })));
  const hero = all.sort((x, y) => x.d.leaveMins - y.d.leaveMins)[0];
  // Standardansicht: nur die nächsten Termine, Rest in der erweiterten Ansicht
  const nextEvents = groups.flatMap((g) => g.items.filter((e) => !e.past).map((e) => ({ ...e, day: g.label }))).slice(0, 2);

  return (
    <main className={`dB${many ? " wide" : " far"}`} data-theme={vm.theme} style={style}>
      <section className="b-main">
        {hero && !many && (
          <div className={`b-hero ${hero.d.state}`}>
            <div className="b-hero-top">
              <span className={`b-line m-${hero.d.mode}`}>{hero.d.line}</span>
              <span className="b-hero-dest">{hero.d.destination}</span>
              <span className="b-hero-stop">ab {hero.st.label}</span>
            </div>
            <div className="b-hero-big">
              {hero.d.state === "go" ? (
                <span>Jetzt los</span>
              ) : (
                <>
                  <small>Los in</small>
                  <span>{hero.d.leaveMins}</span>
                  <small>min</small>
                </>
              )}
            </div>
            <div className="b-hero-sub">
              Abfahrt {hero.d.depClock}
              {hero.d.delay ? <b className="late"> · +{hero.d.delay} min verspätet</b> : hero.d.realtime ? " · pünktlich" : " · laut Fahrplan"}
              {" · "}
              {hero.st.walkMinutes} min Fußweg
            </div>
          </div>
        )}

        {!many && (
          <div className="b-far">
            {vm.stops?.map((st) => {
              // die Fahrt aus der großen Karte nicht noch einmal zeigen
              const deps = prepare(st, vm.now).filter((d) => !(hero && hero.st === st && hero.d.key === d.key));
              const d = deps[0];
              const next = deps[1];
              return (
                <div className={`b-far-row ${d?.state ?? ""}`} key={`${st.label}|${st.subtitle}`}>
                  {d ? (
                    <>
                      <span className={`b-line m-${d.mode}`}>{d.line}</span>
                      <div className="b-far-text">
                        <div className="b-far-dest">{d.destination}</div>
                        <div className="b-far-sub">
                          {st.label}
                          {d.cancelled ? null : <> · ab {d.depClock}</>}
                          {d.delay ? <b className="late"> +{d.delay}</b> : !d.realtime && !d.cancelled ? " (Plan)" : null}
                          {next && !next.cancelled && <> · danach {next.leaveMins < 60 ? `in ${next.leaveMins} min` : `um ${next.depClock}`}</>}
                        </div>
                      </div>
                      <div className="b-far-leave">
                        {d.state === "cancelled" ? (
                          <b className="late">fällt aus</b>
                        ) : d.state === "go" ? (
                          <b>Jetzt los</b>
                        ) : d.leaveMins >= 60 ? (
                          <>
                            <small>Los um</small>
                            <b>{fmtTime(vm.now + d.leaveMins * 60_000)}</b>
                          </>
                        ) : (
                          <>
                            <small>Los in</small>
                            <b>{d.leaveMins}</b>
                            <small>min</small>
                          </>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="b-far-text">
                      <div className="b-far-sub">{st.label}</div>
                      <div className="x-empty">{st.error ? "Keine Daten" : "Keine weitere erreichbare Verbindung"}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {many && (
        <div className="b-lists many">
          {vm.stops?.map((st) => (
            <div className="b-card" key={`${st.label}|${st.subtitle}`}>
              <div className="b-card-head">
                <b>{st.label}</b>
                <span>{st.subtitle}</span>
              </div>
              {prepare(st, vm.now).map((d) => (
                <div className={`b-row ${d.state}`} key={d.key}>
                  <span className="b-top">
                  <span className={`b-line m-${d.mode}`}>{d.line}</span>
                  <span className="b-dest">
                    {d.destination}
                    <small>
                      {d.cancelled ? "fällt aus" : `Abfahrt ${d.depClock}`}
                      {d.delay ? <b className="late"> +{d.delay}</b> : null}
                    </small>
                  </span>
                  </span>
                  <span className="b-meta">
                    {d.cancelled ? (
                      <b className="late">fällt aus</b>
                    ) : (
                      <>
                        ab {d.depClock}
                        {d.delay ? <b className="late"> +{d.delay}</b> : !d.realtime ? " (Plan)" : null}
                      </>
                    )}
                  </span>
                  <span className="b-leave">{d.state === "go" ? "Jetzt los" : d.state === "cancelled" ? "—" : <>Los in<b>{d.leaveMins}</b></>}</span>
                </div>
              ))}
              {!st.error && prepare(st, vm.now).length === 0 && <div className="x-empty">Keine erreichbare Verbindung</div>}
            </div>
          ))}
        </div>
        )}
        {many ? (
          <button className="b-more" onClick={vm.toggleExtended}>
            <span className="b-mini-clock">{fmtTime(vm.now)}</span>Weniger anzeigen
          </button>
        ) : (
          <MoreButton vm={vm} className="b-more" />
        )}
      </section>

      <aside className="b-side">
        <div className="b-card b-clockweather">
          <div className="b-cw-top">
            <div>
              <div className="b-time">{fmtTime(vm.now)}</div>
              <div className="b-date">
                {weekday(vm.now)}, {dateLong(vm.now)}
              </div>
            </div>
            {w && (
              <div className="b-cw-temp">
                <b>{Math.round(w.current.temperature)}°</b>
                <span>{weatherWord(w.current.weatherCode)}</span>
              </div>
            )}
          </div>
          {w && rain && (
            <>
              <Bars w={w} threshold={vm.umbrellaThreshold} />
              <div className={`b-hint${rain.wet ? " wet" : ""}`}>
                {rain.text} · Regen {rain.next3}%
              </div>
            </>
          )}
        </div>

        <div className="b-card b-cal">
          <div className="b-cal-title">Termine</div>
          {vm.calendarConfigured && nextEvents.length === 0 && <div className="x-empty">Keine Termine</div>}
          {nextEvents.map((e, i) => (
            <div className="b-ev" key={i}>
              <span>
                {e.day === "Heute" ? "" : "Morgen "}
                {e.allDay ? (e.day === "Heute" ? "Heute" : "") : fmtTime(Date.parse(e.start))}
              </span>
              <b>{e.title}</b>
            </div>
          ))}
          {groups.reduce((n, g) => n + g.items.filter((e) => !e.past).length, 0) > nextEvents.length && (
            <div className="b-cal-more">
              + {groups.reduce((n, g) => n + g.items.filter((e) => !e.past).length, 0) - nextEvents.length} weitere
            </div>
          )}
        </div>
      </aside>
      {vm.notices.length > 0 && <div className="b-notice">{vm.notices[0]}</div>}
      <div className="x-status">{vm.status}</div>
    </main>
  );
}

function ClimateCard({ vm }: { vm: ViewModel }) {
  const [openRoom, setOpenRoom] = useState<ClimateRoom | null>(null);
  if (!vm.climate) return null;
  return (
    <>
      <div className="b-card b-climate">
        <div className="b-climate-head">
          <b>Raumklima</b>
          <span className="b-head-actions">
            {vm.climate.presence && (vm.climate.presence === "AWAY" ? "Abwesend" : "Zuhause")}
            <ClimateAllButtons rooms={vm.climate.rooms} onDone={() => vm.reloadClimate?.()} />
          </span>
        </div>
        <div className="b-rooms">
          {vm.climate.rooms.map((r) => (
            <button
              type="button"
              className={`b-room${r.heatingPower > 0 ? " heating" : ""}${r.target === undefined ? " off" : ""}`}
              key={r.name}
              onClick={() => r.id !== undefined && setOpenRoom(r)}
            >
              <span className="b-room-name">{r.name}</span>
              <span className="b-room-temp">{Number.isFinite(r.temperature) ? `${r.temperature.toFixed(1).replace(".", ",")}°` : "–"}</span>
              <span className="b-room-meta">
                {r.note ? r.note : r.target === undefined ? "aus" : r.heatingPower > 0 ? `heizt auf ${r.target}°` : `Soll ${r.target}°`}
              </span>
              {r.manual && <span className="b-room-manual">manuell</span>}
              {r.heatingPower > 0 && <span className="b-room-power" style={{ width: `${r.heatingPower}%` }} />}
            </button>
          ))}
        </div>
      </div>
      {openRoom && (
        <RoomSheet
          room={openRoom}
          onClose={() => setOpenRoom(null)}
          onDone={() => {
            setOpenRoom(null);
            vm.reloadClimate?.();
          }}
        />
      )}
    </>
  );
}

/**
 * „Alle aus“ (läuft erst nach 5 s, bis dahin rückgängig) und „Zeitplan“,
 * sobald ein Raum manuell gesteuert ist.
 */
export function ClimateAllButtons({ rooms, onDone, pill = "b-pill" }: { rooms: ClimateRoom[]; onDone: () => void; pill?: string }) {
  const pending = usePendingAction();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const allOff = rooms.length > 0 && rooms.every((r) => r.target === undefined);
  const anyManual = rooms.some((r) => r.manual);

  const send = async (action: "off" | "resume") => {
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch("/api/climate/all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error();
      onDone();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {anyManual && (
        <button type="button" className={pill} disabled={busy} onClick={() => send("resume")}>
          Zeitplan
        </button>
      )}
      {!allOff && (
        <button
          type="button"
          className={`${pill}${pending.pending ? " warn" : ""}`}
          disabled={busy}
          onClick={() => (pending.pending ? pending.cancel() : pending.arm(() => void send("off")))}
        >
          {pending.pending ? `Rückgängig · ${pending.left} s` : failed ? "Fehler – nochmal" : "Alle aus"}
        </button>
      )}
    </>
  );
}

/** Steuerfenster für einen Raum (tado X) */
export function RoomSheet({ room, onClose, onDone }: { room: ClimateRoom; onClose: () => void; onDone: () => void }) {
  const [target, setTarget] = useState<number>(room.target ?? 20);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // schließt sich nach 30 s ohne Bedienung von selbst
  useEffect(() => {
    const id = setTimeout(onClose, 30_000);
    return () => clearTimeout(id);
  }, [target, onClose]);

  const send = async (body: object) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/climate/room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: room.id, ...body }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? `Fehler ${res.status}`);
      onDone();
    } catch (e) {
      setError(String((e as Error).message ?? e));
      setBusy(false);
    }
  };

  const step = (d: number) => setTarget((t) => Math.min(25, Math.max(5, Math.round((t + d) * 2) / 2)));
  const fmt = (n: number) => n.toFixed(1).replace(".", ",");

  return (
    <div className="b-sheet-backdrop" onClick={onClose}>
      <div className="b-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="b-sheet-head">
          <div>
            <b>{room.name}</b>
            <span>
              Aktuell {Number.isFinite(room.temperature) ? fmt(room.temperature) : "–"}°
              {room.humidity !== undefined ? ` · ${room.humidity}% Luftfeuchte` : ""}
            </span>
          </div>
          <button type="button" className="b-sheet-x" onClick={onClose} aria-label="Schließen">
            ✕
          </button>
        </div>

        <div className="b-sheet-dial">
          <button type="button" onClick={() => step(-0.5)} disabled={busy} aria-label="Kälter">
            −
          </button>
          <div className="b-sheet-target">
            <small>Soll</small>
            <span>{fmt(target)}°</span>
          </div>
          <button type="button" onClick={() => step(0.5)} disabled={busy} aria-label="Wärmer">
            +
          </button>
        </div>

        <div className="b-sheet-actions">
          <button type="button" className="primary" disabled={busy} onClick={() => send({ action: "set", temperature: target })}>
            {busy ? "Sende …" : `Auf ${fmt(target)}° stellen`}
          </button>
          <button type="button" disabled={busy} onClick={() => send({ action: "off" })}>
            Aus
          </button>
          <button type="button" disabled={busy || !room.manual} onClick={() => send({ action: "resume" })}>
            Zeitplan fortsetzen
          </button>
        </div>
        <div className="b-sheet-note">Gilt bis zum nächsten Zeitblock im tado-Zeitplan.</div>
        {error && <div className="b-sheet-error">{error}</div>}
      </div>
    </div>
  );
}

/* =====================================================================
 * C – „Editorial“: typografisch, ohne Kästen. Große Ziffern,
 *     feine Linien, viel Weißraum. Uhr groß links oben,
 *     Haltestellen als Zeilen, Wetter + Termine als Fußzeile.
 * ===================================================================== */

function DesignC({ vm }: { vm: ViewModel }) {
  const w = vm.weather && !vm.weather.error && vm.weather.hourly ? vm.weather : null;
  const rain = w ? rainSummary(w, vm.umbrellaThreshold) : null;
  const groups = vm.events ? groupEvents(vm.events, vm.now) : [];
  const many = (vm.stops?.length ?? 0) > 2;

  return (
    <main className="dC" data-theme={vm.theme}>
      <header className="c-head">
        <div className="c-clock">{fmtTime(vm.now)}</div>
        <div className="c-date">
          {weekday(vm.now)}
          <br />
          {dateLong(vm.now)}
        </div>
        {w && rain && (
          <div className="c-weather">
            <span className="c-temp">{Math.round(w.current.temperature)}°</span>
            <span className="c-wtext">
              {weatherWord(w.current.weatherCode)}, {Math.round(w.today.min)}–{Math.round(w.today.max)}°
              <br />
              <b className={rain.wet ? "wet" : ""}>{rain.text}</b>
            </span>
          </div>
        )}
      </header>

      <section className={`c-stops${many ? " many" : ""}`}>
        {vm.stops?.map((st) => (
          <div className="c-stop" key={`${st.label}|${st.subtitle}`}>
            <div className="c-stop-name">
              <h2>{st.label}</h2>
              <span>{st.subtitle}</span>
              <span>{st.walkMinutes} min zu Fuß</span>
            </div>
            <div className="c-deps">
              {prepare(st, vm.now).map((d) => (
                <div className={`c-dep ${d.state}`} key={d.key}>
                  <div className="c-num">
                    {d.state === "go" ? <span className="c-go">jetzt</span> : d.state === "cancelled" ? "–" : d.leaveMins}
                  </div>
                  <div className="c-meta">
                    <span className="c-leave">{d.state === "go" ? "losgehen" : d.state === "cancelled" ? "fällt aus" : "min bis los"}</span>
                    <span className="c-line">
                      <b>{d.line}</b> {d.destination}
                    </span>
                    <span className="c-time">
                      {d.plannedClock && <s>{d.plannedClock}</s>} {d.depClock}
                      {d.delay ? <b className="late"> +{d.delay}</b> : null}
                    </span>
                  </div>
                </div>
              ))}
              {!st.error && prepare(st, vm.now).length === 0 && <div className="x-empty">Keine erreichbare Verbindung</div>}
            </div>
          </div>
        ))}
      </section>

      <footer className="c-foot">
        {w && (
          <div className="c-rain">
            <span className="c-label">Regen</span>
            <Bars w={w} threshold={vm.umbrellaThreshold} />
          </div>
        )}
        <div className="c-cal">
          <span className="c-label">Termine</span>
          {vm.calendarConfigured && groups.length === 0 && <span className="x-empty">Keine</span>}
          {groups.map((g) => (
            <div key={g.label} className="c-cal-group">
              <i>{g.label}</i>
              {g.items.slice(0, 3).map((e, i) => (
                <span key={i} className={e.past ? "past" : ""}>
                  {e.allDay ? "" : fmtTime(Date.parse(e.start)) + " "}
                  {e.title}
                </span>
              ))}
            </div>
          ))}
        </div>
        <MoreButton vm={vm} className="c-more" />
      </footer>
      {vm.notices.length > 0 && <div className="c-notice">{vm.notices[0]}</div>}
      <div className="x-status">{vm.status}</div>
    </main>
  );
}
