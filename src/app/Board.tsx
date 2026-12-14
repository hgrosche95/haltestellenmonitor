"use client";

import { useEffect, useRef, useState } from "react";
import { isSleepTime, type SLEEP } from "@/config";
import { DesignView, type DesignId } from "./designs";
import { useDeployReload } from "./useDeployReload";
import { useIsPhone } from "./mobile";
import type {
  DishwasherResponse,
  CalendarEvent,
  CalendarResponse,
  ClimateResponse,
  Departure,
  DeparturesResponse,
  StopBoard,
  WeatherResponse,
} from "@/lib/types";

const TZ = "Europe/Berlin";

interface Props {
  refresh: { departures: number; weather: number; calendar: number };
  umbrellaThreshold: number;
  extendedTimeout: number;
  sleep: typeof SLEEP;
  mock: boolean;
  /** Alternative Gestaltung (?design=a|b|c), sonst klassisch */
  design?: DesignId;
}

/** Holt JSON periodisch; behält bei Fehlern die letzten guten Daten. */
function usePoll<T>(url: string, intervalMs: number, enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [lastOk, setLastOk] = useState<number>(0);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        const json = (await res.json()) as T;
        if (!alive) return;
        if (res.ok) {
          setData(json);
          setLastOk(Date.now());
        }
      } catch {
        /* Netzwerkfehler: alte Daten behalten */
      }
    };
    load();
    const id = setInterval(load, intervalMs);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [url, intervalMs, enabled, nonce]);

  return { data, lastOk, reload: () => setNonce((n) => n + 1) };
}

function useNow(stepMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(id);
  }, [stepMs]);
  return now;
}

export function Board({ refresh, umbrellaThreshold, extendedTimeout, sleep, mock, design }: Props) {
  const now = useNow(1000);
  const [extendedView, setExtendedView] = useState(false);

  // ---- Nachtmodus ----
  const [wokenUntil, setWokenUntil] = useState(0);
  const sleepTime = isSleepTime(new Date(now), sleep);
  // am Handy kein schwarzer Nachtbildschirm, nur das dunkle Farbschema
  const phone = useIsPhone();
  const asleep = sleepTime && !phone && now >= wokenUntil;
  const taps = useRef<number[]>([]);
  const onSleepTap = () => {
    const t = Date.now();
    taps.current = [...taps.current.filter((x) => t - x < 450), t];
    if (taps.current.length >= sleep.tapsToWake) {
      taps.current = [];
      setWokenUntil(t + sleep.tapWakeMs);
    }
  };
  useFullyScreen(asleep);
  // tagsüber hell, in der Nachtmodus-Zeit (z. B. nach Antippen) dunkel
  const theme = sleepTime ? "dark" : "light";
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // erweiterte Ansicht springt nach einer Weile automatisch zurück
  useEffect(() => {
    if (!extendedView) return;
    const id = setTimeout(() => setExtendedView(false), extendedTimeout);
    return () => clearTimeout(id);
  }, [extendedView, extendedTimeout]);
  // im Nachtmodus keine Abfragen; beim Aufwecken wird sofort neu geladen
  const deps = usePoll<DeparturesResponse>("/api/departures", refresh.departures, !asleep);
  const weather = usePoll<WeatherResponse>("/api/weather", refresh.weather, !asleep);
  const cal = usePoll<CalendarResponse>("/api/calendar", refresh.calendar, !asleep);
  // tado: sparsam abfragen (Limit ~100/Tag ohne Abo) – alle 15 min
  const climate = usePoll<ClimateResponse>("/api/climate", 15 * 60_000, !asleep && Boolean(design));
  // Spülmaschine: Server cached 2–10 min, hier jede Minute nachsehen ist kostenlos
  const [dwUrl] = useState(() =>
    mock && typeof location !== "undefined" && new URLSearchParams(location.search).get("dw")
      ? `/api/dishwasher?dw=${new URLSearchParams(location.search).get("dw")}`
      : "/api/dishwasher",
  );
  const dishwasher = usePoll<DishwasherResponse>(dwUrl, 60_000, !asleep && Boolean(design));

  // Seite alle 6 h neu laden (gegen Speicherlecks)
  useEffect(() => {
    const id = setTimeout(() => location.reload(), 6 * 3_600_000);
    return () => clearTimeout(id);
  }, []);

  // neues Deployment? Dann nach wenigen Minuten neu laden, damit Updates von selbst aufs Tablet kommen
  useDeployReload();

  const notices = deps.data?.stops.flatMap((s) => s.notices) ?? [];
  // erweiterte Ansicht mit vielen Haltestellen nutzt die volle Breite
  const wide = extendedView && (deps.data?.stops.length ?? 0) > 4;
  const stale = deps.lastOk > 0 && now - deps.lastOk > refresh.departures * 4;

  if (design) {
    const all = deps.data?.stops ?? null;
    const visible = all ? (extendedView ? all : all.filter((st) => !st.extended)) : null;
    const hidden = all ? [...new Set(all.filter((st) => st.extended).map((h) => h.label))] : [];
    return (
      <>
        <DesignView
          design={design}
          vm={{
            now,
            theme,
            stops: visible,
            hiddenLabels: hidden,
            extendedView,
            toggleExtended: () => setExtendedView((v) => !v),
            weather: weather.data,
            events: cal.data?.events ?? null,
            calendarConfigured: cal.data?.configured ?? false,
            notices,
            status: `${mock ? "Beispieldaten · " : ""}${stale ? `Keine Verbindung seit ${fmtTime(deps.lastOk)}` : deps.lastOk ? `Stand ${fmtTime(deps.lastOk)}` : ""}`,
            umbrellaThreshold,
            climate: climate.data?.configured ? climate.data : null,
            reloadClimate: climate.reload,
            dishwasher: dishwasher.data?.configured ? dishwasher.data : null,
            reloadDishwasher: dishwasher.reload,
            stopsAt: deps.lastOk,
            climateLoading: climate.data === null,
          }}
        />
        {asleep && <div className="sleep-overlay" onClick={onSleepTap} aria-label="Antippen zum Aktivieren" />}
        {!asleep && sleepTime && !phone && (
          <div className="wake-badge">Nachtmodus · aus in {Math.max(1, Math.ceil((wokenUntil - now) / 1000))} s</div>
        )}
      </>
    );
  }

  return (
    <main className={`screen${wide ? " wide" : ""}`} data-theme={theme}>
      <section className="col stops-area">
        {(() => {
          const all = deps.data?.stops ?? [];
          const visible = extendedView ? all : all.filter((st) => !st.extended);
          const hidden = all.filter((st) => st.extended);
          return (
            <>
              <div
                className={`stops${visible.length > 2 ? " stops-grid" : ""}${visible.length > 4 ? " stops-grid-3" : ""}`}
              >
                {deps.data
                  ? visible.map((st) => <StopPanel key={`${st.label}|${st.subtitle}`} stop={st} now={now} />)
                  : <div className="panel stop"><div className="empty">Lade Abfahrten …</div></div>}
              </div>
              {hidden.length > 0 && (
                <button className="view-toggle" onClick={() => setExtendedView((v) => !v)}>
                  {extendedView && wide && <span className="mini-clock">{fmtTime(now)}</span>}
                  {extendedView
                    ? "◂ Zurück zur Standardansicht"
                    : `Mehr anzeigen: ${[...new Set(hidden.map((h) => h.label))].join(", ")} ▸`}
                </button>
              )}
            </>
          );
        })()}
      </section>

      <aside className="col">
        <Clock now={now}>
          <div className={`status${stale ? " stale" : ""}`}>
            {mock ? "BEISPIELDATEN · " : ""}
            {stale
              ? `Keine Verbindung seit ${fmtTime(deps.lastOk)}`
              : deps.lastOk
                ? `Stand ${fmtTime(deps.lastOk)}`
                : ""}
          </div>
        </Clock>
        <WeatherPanel data={weather.data} threshold={umbrellaThreshold} />
        <CalendarPanel data={cal.data} now={now} />
      </aside>

      {asleep && <div className="sleep-overlay" onClick={onSleepTap} aria-label="Antippen zum Aktivieren" />}
      {!asleep && sleepTime && !phone && (
        <div className="wake-badge">Nachtmodus · aus in {Math.max(1, Math.ceil((wokenUntil - now) / 1000))} s</div>
      )}

      {notices.length > 0 && (
        <div className="ticker">
          <span className="ticker-inner">{notices.join("   ✦   ")}</span>
        </div>
      )}

    </main>
  );
}

/**
 * Optional: Wenn die Seite im Fully Kiosk Browser läuft und dort das
 * JavaScript-Interface aktiviert ist, wird die Display-Helligkeit im
 * Nachtmodus auf 0 gesetzt (sonst bleibt die Hintergrundbeleuchtung an).
 */
function useFullyScreen(asleep: boolean) {
  const saved = useRef<number | null>(null);
  useEffect(() => {
    // eigene Android-App
    if (window.Kiosk) {
      try {
        window.Kiosk.setDimmed(asleep);
      } catch {
        /* Brücke nicht verfügbar */
      }
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fully = (window as any).fully;
    if (!fully?.setScreenBrightness) return;
    try {
      if (asleep) {
        saved.current = Number(fully.getScreenBrightness?.() ?? 128);
        fully.setScreenBrightness(0);
      } else if (saved.current !== null) {
        fully.setScreenBrightness(saved.current);
        saved.current = null;
      }
    } catch {
      /* Fully-API nicht verfügbar */
    }
  }, [asleep]);
}

/* ---------------- Abfahrten ---------------- */

function StopPanel({ stop, now }: { stop: StopBoard; now: number }) {
  const walk = stop.walkMinutes ?? 0;
  // Nur Fahrten, die man zu Fuß noch erreicht – sekundengenau, unabhängig vom Server-Refresh
  const reachable = stop.departures
    .filter((d) => d.cancelled || Date.parse(d.estimated ?? d.planned) - walk * 60_000 >= now)
    .slice(0, stop.maxItems);
  return (
    <div className="panel stop">
      <div className="stop-head">
        <div className="stop-name">{stop.label}</div>
        <div className="stop-sub">
          {stop.subtitle}
          {walk > 0 && (
            <span className="walk-info"> · {walk} min Fußweg</span>
          )}
        </div>
      </div>
      <div className="rows">
        {stop.error && <div className="empty error">Keine Daten: {stop.error}</div>}
        {!stop.error && reachable.length === 0 && (
          <div className="empty">Keine erreichbare Verbindung</div>
        )}
        {reachable.map((d, i) => (
          <DepartureRow key={`${d.line}-${d.planned}-${i}`} d={d} now={now} walk={walk} />
        ))}
      </div>
    </div>
  );
}

function DepartureRow({ d, now, walk }: { d: Departure; now: number; walk: number }) {
  const t = Date.parse(d.estimated ?? d.planned);
  const depMins = Math.floor((t - now) / 60_000);
  const leaveMins = Math.floor((t - walk * 60_000 - now) / 60_000);
  const late = d.realtime && d.delayMinutes !== undefined && d.delayMinutes > 0;

  let leave: React.ReactNode;
  let leaveClass = "leave";
  if (d.cancelled) {
    leave = <span className="cancel-tag">fällt aus</span>;
  } else if (leaveMins <= 0) {
    leave = <span className="pulse">Jetzt los!</span>;
    leaveClass += " go";
  } else if (leaveMins <= 2) {
    leave = <>Los in {leaveMins} min</>;
    leaveClass += " soon";
  } else if (leaveMins < 60) {
    leave = <>Los in {leaveMins} min</>;
  } else {
    leave = <>Los um {fmtTime(t - walk * 60_000)}</>;
  }

  return (
    <div className={`row${d.cancelled ? " cancelled" : ""}`}>
      <span className="row-main">
        <span className="row-top">
          <span className={`badge mode-${d.mode}`}>{d.line}</span>
          <span className="dest">{d.destination}</span>
        </span>
        <span className={leaveClass}>{leave}</span>
      </span>
      <span className="depart">
        {!d.cancelled && (
          <>
            <span className="depart-label">Abfahrt</span>
            <span className="depart-time">
              {depMins < 60 ? `${Math.max(depMins, 0)} min` : fmtTime(t)}
              {!d.realtime && <span className="scheduled-mark" title="ohne Echtzeit"> ≈</span>}
            </span>
            <span className="depart-clock">
              {late && <span className="planned-time">{fmtTime(Date.parse(d.planned))}</span>}
              <span className={late ? "late-time" : undefined}>{fmtTime(t)}</span>
              {late && <span className="delay"> +{d.delayMinutes}</span>}
            </span>
          </>
        )}
      </span>
    </div>
  );
}

/* ---------------- Uhr ---------------- */

function Clock({ now, children }: { now: number; children?: React.ReactNode }) {
  const d = new Date(now);
  const weekday = d.toLocaleDateString("de-DE", { weekday: "long", timeZone: TZ });
  const date = d.toLocaleDateString("de-DE", { day: "numeric", month: "long", timeZone: TZ });
  return (
    <div className="panel clock">
      <div className="clock-time">{fmtTime(now)}</div>
      <div className="clock-date">
        <strong>{weekday}</strong>
        {date}
      </div>
      {children}
    </div>
  );
}

/* ---------------- Wetter ---------------- */

function WeatherPanel({ data, threshold }: { data: WeatherResponse | null; threshold: number }) {
  if (!data || data.error || !data.hourly) {
    return <div className="panel"><div className="empty">{data?.error ? "Wetter nicht verfügbar" : "Lade Wetter …"}</div></div>;
  }
  const next = data.hourly.slice(0, 3);
  const peak = next.reduce((m, h) => Math.max(m, h.rainProbability), 0);
  const peakAll = data.hourly.reduce((best, h) => (h.rainProbability > best.rainProbability ? h : best), data.hourly[0]);
  const needUmbrella = peak >= threshold;

  return (
    <div className="panel">
      <div className="weather-top">
        <WeatherIcon code={data.current.weatherCode} isDay={data.current.isDay} />
        <div>
          <div className="temp">{Math.round(data.current.temperature)}°</div>
          <div className="temp-range">
            {Math.round(data.today.min)}° / {Math.round(data.today.max)}°
          </div>
        </div>
        <div className={`umbrella${needUmbrella ? "" : " dry"}`}>
          <b>{peak}%</b>
          {needUmbrella ? "☂ Schirm mitnehmen" : "Regen nächste 3 h"}
        </div>
      </div>

      <div className="rain-chart">
        <div className="rain-label">
          <span>Regenwahrscheinlichkeit</span>
          {peakAll && peakAll.rainProbability >= threshold && (
            <span>max. {peakAll.rainProbability}% um {fmtHour(peakAll.time)} Uhr</span>
          )}
        </div>
        <div className="bars">
          {data.hourly.map((h) => (
            <div className="bar" key={h.time} title={`${h.rainProbability}%`}>
              <div
                className={`bar-fill${h.rainProbability < threshold ? " low" : ""}`}
                style={{ height: `${Math.max(3, h.rainProbability)}%` }}
              />
            </div>
          ))}
        </div>
        <div className="bar-hours">
          {data.hourly.map((h, i) => (
            <span key={h.time}>{i % 3 === 0 ? fmtHour(h.time) : ""}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function WeatherIcon({ code, isDay }: { code: number; isDay: boolean }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 3, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const cloud = <path {...common} d="M18 44h28a9 9 0 0 0 0-18 13 13 0 0 0-25-3 10 10 0 0 0-3 21z" />;
  let extra: React.ReactNode = null;
  let body: React.ReactNode = cloud;

  if (code === 0 || code === 1) {
    body = isDay ? (
      <g {...common}>
        <circle cx="32" cy="32" r="10" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <line key={a} x1="32" y1="12" x2="32" y2="16" transform={`rotate(${a} 32 32)`} />
        ))}
      </g>
    ) : (
      <path {...common} d="M40 14a18 18 0 1 0 10 30A15 15 0 0 1 40 14z" />
    );
  } else if (code === 45 || code === 48) {
    extra = <g {...common}><line x1="14" y1="52" x2="50" y2="52" /><line x1="20" y1="58" x2="44" y2="58" /></g>;
  } else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    extra = <g {...common}><line x1="24" y1="50" x2="21" y2="58" /><line x1="33" y1="50" x2="30" y2="58" /><line x1="42" y1="50" x2="39" y2="58" /></g>;
  } else if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    extra = <g fill="currentColor"><circle cx="23" cy="54" r="2.2" /><circle cx="32" cy="57" r="2.2" /><circle cx="41" cy="54" r="2.2" /></g>;
  } else if (code >= 95) {
    extra = <path {...common} d="M34 46l-6 8h8l-5 8" />;
  }

  return (
    <svg className="weather-icon" viewBox="0 0 64 64" aria-hidden>
      {body}
      {extra}
    </svg>
  );
}

/* ---------------- Kalender ---------------- */

function CalendarPanel({ data, now }: { data: CalendarResponse | null; now: number }) {
  if (data && !data.configured) {
    return (
      <div className="panel calendar">
        <div className="cal-title">Termine</div>
        <div className="empty">ICAL_URLS nicht gesetzt</div>
      </div>
    );
  }
  const events = data?.events ?? [];
  const todayKey = dayKey(now);
  const groups = new Map<string, CalendarEvent[]>();
  for (const e of events) {
    // laufende ganztägige Termine von gestern als "heute" zeigen
    const startKey = dayKey(Date.parse(e.start));
    const k = startKey < todayKey ? todayKey : startKey;
    if (!e.allDay && Date.parse(e.end ?? e.start) < now - 30 * 60_000) continue; // vorbei
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }

  return (
    <div className="panel calendar">
      <div className="cal-title">Termine</div>
      {!data && <div className="empty">Lade Termine …</div>}
      {data && groups.size === 0 && <div className="empty">Heute und morgen frei</div>}
      {[...groups.entries()].map(([k, list]) => (
        <div key={k}>
          <div className="cal-day">{k === todayKey ? "Heute" : "Morgen"}</div>
          {list.map((e, i) => {
            const past = !e.allDay && Date.parse(e.end ?? e.start) < now;
            return (
              <div className={`cal-event${past ? " past" : ""}`} key={`${e.start}-${i}`}>
                <span className="cal-time">{e.allDay ? "ganzt." : fmtTime(Date.parse(e.start))}</span>
                <span>
                  {e.title}
                  {e.location && <span className="cal-loc"> · {e.location}</span>}
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/* ---------------- Helfer ---------------- */

function fmtTime(t: number) {
  return new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

function fmtHour(iso: string) {
  return new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", timeZone: TZ }).replace(/\D+$/, "") ;
}

function dayKey(t: number) {
  return new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });
}
