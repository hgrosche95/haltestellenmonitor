/**
 * Zentrale Konfiguration des Haltestellenmonitors.
 * Haltestellen, Filter, Wetter-Standort und Refresh-Intervalle hier anpassen.
 */

export interface StopConfig {
  /** Anzeigename auf dem Monitor */
  label: string;
  /** Untertitel, z. B. Richtung */
  subtitle?: string;
  /**
   * Name für die EFA-Suche (Ort + Haltestelle). Falls die Suche die falsche
   * Haltestelle findet: stopId setzen (siehe /api/stopfinder?q=...).
   */
  name: string;
  /** Optional: eindeutige EFA-Haltestellen-ID, z. B. "20018235" */
  stopId?: string;
  /** Nur diese Linien anzeigen (leer = alle) */
  lines?: string[];
  /**
   * Nur Fahrten, deren weiterer Laufweg (nach dieser Haltestelle) eine dieser
   * Haltestellen enthält – damit wird die Richtung gefiltert.
   * Vergleich: enthält-Suche, ohne Groß/Kleinschreibung.
   */
  via?: string[];
  /** Fahrten ausblenden, deren weiterer Laufweg eine dieser Haltestellen enthält */
  notVia?: string[];
  /** Nur diese Verkehrsmittel: tram | ubahn | bus | sbahn | train */
  modes?: string[];
  /** Fahrten ausblenden, deren Ziel einen dieser Begriffe enthält */
  excludeDestinations?: string[];
  /**
   * Fußweg zur Haltestelle in Minuten. Daraus wird "Los in X min" berechnet;
   * Fahrten, die man nicht mehr erreicht, werden ausgeblendet.
   */
  walkMinutes?: number;
  /** Maximale Anzahl angezeigter Abfahrten */
  maxItems?: number;
  /** true = nur in der erweiterten Ansicht (Button) sichtbar */
  extended?: boolean;
  /**
   * Zeitabhängige Regeln (Uhrzeit Europe/Berlin, "HH:MM"). Die erste passende
   * Regel überschreibt subtitle/lines/via. from inklusiv, until exklusiv.
   */
  timeRules?: TimeRule[];
}

export interface TimeRule {
  from?: string;
  until?: string;
  subtitle?: string;
  lines?: string[];
  via?: string[];
  notVia?: string[];
  modes?: string[];
  /** false = in der Standardansicht, true = nur in der erweiterten */
  extended?: boolean;
}

export const STOPS: StopConfig[] = [
  {
    label: "Münsterplatz",
    subtitle: "701 Richtung Vennhauser Allee",
    name: "Düsseldorf Münsterplatz",
    stopId: "de:05111:18044",
    lines: ["701"],
    via: ["Berliner Allee"],
    walkMinutes: 4,
    maxItems: 2,
    timeRules: [
      // morgens zur Arbeit: Richtung Rath
      { until: "08:00", subtitle: "701 Richtung Rath", via: ["Rath"] },
    ],
  },
  {
    label: "St. Vinzenz",
    subtitle: "704 über Hbf",
    name: "Düsseldorf St.-Vinzenz-Krankenhaus",
    stopId: "de:05111:18049",
    lines: ["704"],
    via: ["Hauptbahnhof"],
    walkMinutes: 6,
    maxItems: 2,
    // vor 8 Uhr nur in der erweiterten Ansicht (dafür S-Bahn nach Essen)
    timeRules: [{ until: "08:00", extended: true }],
  },
  {
    label: "Dreieck",
    subtitle: "705 / 706 Innenstadt",
    name: "Düsseldorf Dreieck",
    stopId: "de:05111:18043",
    lines: ["705", "706"],
    // Richtung Innenstadt = hält danach noch an Nordstraße/Schadowstraße
    via: ["Nordstr", "Schadowstr"],
    walkMinutes: 10,
    maxItems: 2,
    extended: true,
  },
  {
    label: "Münsterstr./Feuerwache",
    subtitle: "Bus zum Hbf",
    name: "Düsseldorf Münsterstraße/Feuerwache",
    lines: ["752", "754", "SB55"],
    via: ["Hauptbahnhof", "Hbf"],
    walkMinutes: 8,
    maxItems: 2,
    extended: true,
  },
  {
    label: "Derendorf S",
    subtitle: "S-Bahn → Hbf",
    name: "Düsseldorf Derendorf S",
    stopId: "de:05111:18285",
    modes: ["sbahn"],
    via: ["Hauptbahnhof", "Hbf"],
    walkMinutes: 15,
    maxItems: 2,
    extended: true,
  },
  {
    label: "Derendorf S",
    subtitle: "S-Bahn → Norden",
    name: "Düsseldorf Derendorf S",
    stopId: "de:05111:18285",
    modes: ["sbahn"],
    notVia: ["Hauptbahnhof", "Hbf"],
    walkMinutes: 15,
    maxItems: 2,
    extended: true,
    timeRules: [
      // morgens: nur Richtung Essen Hbf, dafür in der Standardansicht
      {
        until: "08:00",
        subtitle: "S-Bahn → Essen Hbf",
        via: ["Essen Hbf", "Essen Hauptbahnhof"],
        notVia: [],
        extended: false,
      },
    ],
  },
];

/** Standort für die Wetterdaten (Düsseldorf-Derendorf/Pempelfort) */
export const WEATHER_LOCATION = {
  name: "Düsseldorf",
  latitude: 51.238,
  longitude: 6.786,
};

/** Wie viele Stunden das Regen-Balkendiagramm zeigt */
export const RAIN_HOURS = 12;

/** Ab welcher Regenwahrscheinlichkeit ein Schirm-Hinweis erscheint */
export const UMBRELLA_THRESHOLD = 50;

/** Kalender: wie viele Tage voraus anzeigen (1 = heute + morgen) */
export const CALENDAR_DAYS_AHEAD = 1;

/**
 * Nachtmodus: Bildschirm schwarz ab `start` bis zur Weckzeit des jeweiligen
 * Morgens (Mo–Fr `wakeWeekday`, Sa/So `wakeWeekend`). Antippen zeigt die
 * Anzeige für `tapWakeMs` an. `tapsToWake`: 1 = einfacher Tipp, 2 = Doppeltipp.
 */
export const SLEEP = {
  enabled: true,
  start: "20:00",
  wakeWeekday: "06:30",
  wakeWeekend: "08:00",
  tapWakeMs: 60_000,
  tapsToWake: 1 as 1 | 2,
};

/** Ist gerade Nachtmodus? (Uhrzeit Europe/Berlin) */
export function isSleepTime(now: Date, sleep = SLEEP): boolean {
  if (!sleep.enabled) return false;
  const hhmm = now.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TIMEZONE });
  if (hhmm >= sleep.start) return true;
  const weekday = now.toLocaleDateString("en-US", { weekday: "short", timeZone: TIMEZONE });
  const wake = weekday === "Sat" || weekday === "Sun" ? sleep.wakeWeekend : sleep.wakeWeekday;
  return hhmm < wake;
}

/** Nach wie vielen ms die erweiterte Ansicht automatisch zurückspringt */
export const EXTENDED_VIEW_TIMEOUT = 90_000;

/** Refresh-Intervalle in Millisekunden */
export const REFRESH = {
  departures: 30_000,
  weather: 15 * 60_000,
  calendar: 10 * 60_000,
};

export const TIMEZONE = "Europe/Berlin";

/** EFA-Endpunkt des VRR (inoffiziell, öffentlich genutzt) */
export const EFA_BASE_URL = "https://efa.vrr.de/vrr";

/** Wendet zeitabhängige Regeln an (Uhrzeit in Europe/Berlin) */
export function resolveStop(stop: StopConfig, now = new Date()): StopConfig {
  if (!stop.timeRules?.length) return stop;
  const hhmm = now.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TIMEZONE });
  const rule = stop.timeRules.find(
    (r) => (!r.from || hhmm >= r.from) && (!r.until || hhmm < r.until),
  );
  return rule ? { ...stop, ...rule } : stop;
}
