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
  /**
   * Fußweg zur Haltestelle in Minuten. Daraus wird "Los in X min" berechnet;
   * Fahrten, die man nicht mehr erreicht, werden ausgeblendet.
   */
  walkMinutes?: number;
  /** Maximale Anzahl angezeigter Abfahrten */
  maxItems?: number;
}

export const STOPS: StopConfig[] = [
  {
    label: "Münsterplatz",
    subtitle: "701 über Berliner Allee",
    name: "Düsseldorf Münsterplatz",
    lines: ["701"],
    via: ["Berliner Allee"],
    walkMinutes: 4,
    maxItems: 2,
  },
  {
    label: "St. Vinzenz",
    subtitle: "704 über Hbf",
    name: "Düsseldorf St.-Vinzenz-Krankenhaus",
    lines: ["704"],
    via: ["Hauptbahnhof"],
    walkMinutes: 6,
    maxItems: 2,
  },
  {
    label: "Dreieck",
    subtitle: "705 / 706 Innenstadt",
    name: "Düsseldorf Dreieck",
    lines: ["705", "706"],
    // Richtung Innenstadt = hält danach noch an Nordstraße/Schadowstraße
    via: ["Nordstr", "Schadowstr"],
    walkMinutes: 10,
    maxItems: 2,
  },
  {
    label: "Münsterstr./Feuerwache",
    subtitle: "Bus zum Hbf",
    name: "Düsseldorf Münsterstraße/Feuerwache",
    lines: ["752", "754", "SB55"],
    via: ["Hauptbahnhof", "Hbf"],
    walkMinutes: 8,
    maxItems: 2,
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
