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
   * Nur Abfahrten von diesen Steigen/Gleisen, z. B. ["1"] – damit wird die
   * Richtung gefiltert. Welche Steige es gibt: /api/departures?debug=1
   * (Zahl in Klammern). "Bstg. 1" / "Gleis 1" zählen als "1".
   */
  platforms?: string[];
  /** Nur Fahrten, deren Ziel einen dieser Begriffe enthält (ohne Groß/Kleinschreibung) */
  destinations?: string[];
  /**
   * Nur Fahrten, deren weiterer Laufweg (nach dieser Haltestelle) eine dieser
   * Haltestellen enthält. Achtung: Der VRR liefert die weiteren Halte derzeit
   * nicht mit – dann wird dieser Filter ignoriert. Besser `platforms` nutzen.
   */
  via?: string[];
  /** Fahrten ausblenden, deren weiterer Laufweg eine dieser Haltestellen enthält (wie `via`) */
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
   * Regel überschreibt subtitle/lines/platforms/destinations. from inklusiv, until exklusiv.
   */
  timeRules?: TimeRule[];
}

export interface TimeRule {
  from?: string;
  until?: string;
  subtitle?: string;
  lines?: string[];
  platforms?: string[];
  destinations?: string[];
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
    // Steig 1 = Richtung Vennhauser Allee (über Berliner Allee), Steig 2 = Richtung Rath/DOME
    platforms: ["1"],
    walkMinutes: 4,
    maxItems: 2,
    timeRules: [
      // morgens zur Arbeit: Richtung Rath
      { until: "08:00", subtitle: "701 Richtung Rath", platforms: ["2"] },
    ],
  },
  {
    label: "St. Vinzenz",
    subtitle: "704 über Hbf",
    name: "Düsseldorf St.-Vinzenz-Krankenhaus",
    stopId: "de:05111:18049",
    lines: ["704"],
    // Steig 1 = über Hbf Richtung Uni, Steig 2 = Richtung Merziger Straße
    platforms: ["1"],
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
    // Steig 1 = Richtung Innenstadt, Steig 2 = stadtauswärts
    platforms: ["1"],
    walkMinutes: 10,
    maxItems: 2,
    extended: true,
  },
  {
    label: "Münsterstr./Feuerwache",
    subtitle: "Bus zum Hbf",
    name: "Düsseldorf Münsterstraße/Feuerwache",
    stopId: "de:05111:18529",
    lines: ["752", "754", "SB55"],
    // Steig 1 = Richtung Hbf, Steig 2 = Richtung Ratingen/Mülheim
    platforms: ["1"],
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
    // Gleis 1 = Richtung Hbf, Gleis 2 = Richtung Norden
    platforms: ["1"],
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
    platforms: ["2"],
    walkMinutes: 15,
    maxItems: 2,
    extended: true,
    timeRules: [
      // morgens: nur Richtung Essen Hbf, dafür in der Standardansicht
      {
        until: "08:00",
        subtitle: "S-Bahn → Essen Hbf",
        // S1 endet in Dortmund, S6 in Essen – beide fahren über Essen Hbf
        destinations: ["Essen", "Dortmund"],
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

/**
 * tado X: angezeigte Räume (Name wie in der tado-App) in dieser Reihenfolge.
 * Leer = alle Räume.
 */
export const HOME_CONNECT = {
  /** Server-Cache: läuft die Maschine, öfter nachsehen */
  cacheRunningMs: 2 * 60_000,
  cacheIdleMs: 10 * 60_000,
  /** Sicherheitsgrenze pro Tag (Home Connect erlaubt 1000 Anfragen) */
  dailyBudget: 800,
};

export const TADO = {
  rooms: ["Wohnzimmer", "Büro", "Schlafzimmer", "Küche"],
  /** Raumdaten höchstens so oft bei tado abfragen (Cache auf dem Server) */
  cacheMs: 15 * 60_000,
  /** Sicherheitsgrenze pro Tag (tado erlaubt ohne Abo 100 Anfragen) */
  dailyBudget: 80,
};

/** Große „Los in X min“-Anzeige oben: nur diese Haltestelle und Linien */
export const HERO = {
  stop: "Münsterplatz",
  lines: ["701"],
};

/**
 * Lampen, Steckdosen & Lautsprecher aus Google Home (nur in der Android-App).
 * devices: Lampen/Steckdosen wie in der Google-Home-App benannt, in dieser
 * Reihenfolge. Leer = alle (höchstens `max`). Lautsprecher erscheinen immer.
 */
export const SMART_HOME = {
  devices: [] as string[],
  max: 12, // auf der Zuhause-Seite ist Platz für mehrere Reihen
  /** „Ich gehe“ schaltet alle Lampen/Steckdosen aus und pausiert Musik – außer diesen (z. B. Router) */
  keepOnWhenLeaving: [] as string[],
};

export interface HaDevice {
  /** Entitäts-ID aus Home Assistant (Einstellungen → Entitäten) */
  entity: string;
  /** Anzeigename auf dem Monitor (Standard: Name aus Home Assistant) */
  name?: string;
  /** Heizzone aus FLOOR_PLAN.zones, z. B. "Wohnzimmer" */
  room?: string;
}

/**
 * Home Assistant (nur in der Android-App, Verbindung siehe docs/android-app.md).
 * Was hier steht, steuert die App über Home Assistant statt über Google Home:
 * Lampen und Steckdosen ersetzen das gleichnamige Gerät aus Google Home,
 * Lautsprecher aus Home Assistant ersetzen alle Lautsprecher aus Google Home.
 * Ist Home Assistant nicht erreichbar, übernimmt wieder Google Home.
 */
export const HOME_ASSISTANT = {
  /** alle Lampen (light.*) automatisch übernehmen */
  allLights: true,
  /** Raum je Lampe (wie in Google Home); ohne Eintrag zählt der Name, sonst Wohnzimmer */
  lightRooms: {
    "light.schlafzimmer": "Schlafzimmer",
    "light.spiegel": "Bad",
    "light.balkon_1": "Balkon",
    "light.balkon_2": "Balkon",
  } as Record<string, string>,
  /** Lautsprecher (media_player.*) */
  speakers: [
    { entity: "media_player.wohnzimmer_wohnzimmer", name: "Sonos Wohnzimmer", room: "Wohnzimmer" },
    { entity: "media_player.esszimmer_esszimmer", name: "Sonos Esszimmer", room: "Küche" },
  ] as HaDevice[],
  /** Steckdosen (switch.*), z. B. die LSC-Steckdose, sobald sie in Home Assistant ist */
  plugs: [
    { entity: "switch.buro_lampe_buro", name: "Lampe Büro", room: "Büro" },
  ] as HaDevice[],
};

/**
 * Grundriss für die Zuhause-Seite (Entwurf „Wohnraum“). Koordinaten im
 * Grundriss-Raster (siehe wohnraum.tsx, Floorplanner-Vorlage).
 * zones: Heizzonen mit tado-Raumname; lamps: Lampen nach Namensteil
 * (klein geschrieben, wie in Google Home); radiators: Heizkörper je tado-Raum.
 */
export const FLOOR_PLAN = {
  zones: [
    { room: "Büro", label: "Büro", x: 948, y: 330 },
    { room: "Wohnzimmer", label: "Wohnzimmer", x: 1250, y: 470 },
    { room: "Küche", label: "Küche & Essen", x: 1300, y: 722 },
    { room: "Schlafzimmer", label: "Schlafzimmer", x: 770, y: 716 },
  ],
  lamps: [
    // match: Teile des Gerätenamens aus Google Home (klein geschrieben)
    { match: ["decke", "wohnzimmer lampe", "wohnzimmerlampe"], room: "Wohnzimmer", x: 1214, y: 300, icon: "pendant" as const },
    { match: ["led", "leiste", "strip"], room: "Wohnzimmer", x: 1365, y: 260, icon: "strip" as const },
    { match: ["schlafzimmer"], room: "Schlafzimmer", x: 575, y: 690, icon: "pendant" as const },
    { match: ["lampe büro"], room: "Büro", x: 1035, y: 247, icon: "pendant" as const },
    { match: ["spiegel"], room: "Bad", x: 1000, y: 720, icon: "pendant" as const },
    // Balkon: Streifen über der Wohnung (vor den Balkontüren von Büro und Wohnzimmer)
    { match: ["balkon 1", "balkon1"], room: "Balkon", x: 925, y: 128, icon: "pendant" as const },
    { match: ["balkon 2", "balkon2"], room: "Balkon", x: 1259, y: 128, icon: "pendant" as const },
  ],
  radiators: [
    { room: "Büro", x: 812, y: 194, w: 110, h: 16 },
    { room: "Wohnzimmer", x: 1320, y: 194, w: 110, h: 16 },
    { room: "Küche", x: 1470, y: 808, w: 110, h: 16 },
    { room: "Schlafzimmer", x: 640, y: 808, w: 120, h: 16 },
  ],
};

/**
 * Solaranlage im Grundriss (Feld links über dem Flur): Sensoren aus Home Assistant,
 * z. B. von der Solarman-Integration. Leer = „noch nicht verbunden“.
 */
export const SOLAR = {
  /** aktuelle Leistung in W */
  powerEntity: "",
  /** Ertrag heute in kWh */
  todayEntity: "",
};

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
