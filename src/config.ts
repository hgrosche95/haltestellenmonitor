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
  /** Fahrten ausblenden, deren Ziel einen dieser Begriffe enthält */
  excludeDestinations?: string[];
  /** Fahrten ausblenden, die in weniger als X Minuten fahren (Fußweg) */
  minMinutes?: number;
  /** Maximale Anzahl angezeigter Abfahrten */
  maxItems?: number;
}

export const STOPS: StopConfig[] = [
  {
    label: "Münsterplatz",
    subtitle: "Richtung Innenstadt",
    name: "Düsseldorf Münsterplatz",
    via: [
      "Hauptbahnhof",
      "Heinrich-Heine-Allee",
      "Jan-Wellem-Platz",
      "Schadowstr",
      "Graf-Adolf-Platz",
      "Steinstr",
      "Nordstr",
    ],
    maxItems: 5,
  },
  {
    label: "St. Vinzenz-Krankenhaus",
    subtitle: "704 über Hauptbahnhof",
    name: "Düsseldorf St.-Vinzenz-Krankenhaus",
    lines: ["704"],
    via: ["Hauptbahnhof"],
    maxItems: 4,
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

/** Refresh-Intervalle in Millisekunden */
export const REFRESH = {
  departures: 30_000,
  weather: 15 * 60_000,
  calendar: 10 * 60_000,
};

export const TIMEZONE = "Europe/Berlin";

/** EFA-Endpunkt des VRR (inoffiziell, öffentlich genutzt) */
export const EFA_BASE_URL = "https://efa.vrr.de/vrr";
