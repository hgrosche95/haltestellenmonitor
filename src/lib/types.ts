export interface Departure {
  line: string;
  destination: string;
  platform?: string;
  /** Geplante Abfahrt (ISO, UTC) */
  planned: string;
  /** Prognostizierte Abfahrt laut Echtzeit (ISO, UTC), falls vorhanden */
  estimated?: string;
  /** Verspätung in Minuten (nur wenn Echtzeit vorhanden) */
  delayMinutes?: number;
  realtime: boolean;
  cancelled: boolean;
  /** Verkehrsmittel: tram | ubahn | bus | sbahn | train | other */
  mode: string;
  /** Kennung der Fahrt für /api/trip (Haltestellenfolge) */
  trip?: TripRef;
}

export interface TripRef {
  line: string;
  code: string;
  stop: string;
  /** Planzeit an dieser Haltestelle (ISO), daraus Datum/Uhrzeit für den VRR */
  planned: string;
}

/** Haltestellen vor (und inkl.) der eigenen, mit Ankunftszeit (Echtzeit, sonst Plan) */
export interface TripStops {
  stops: { name: string; at: string }[];
}

export interface StopBoard {
  label: string;
  subtitle?: string;
  /** Fußweg zur Haltestelle in Minuten */
  walkMinutes?: number;
  /** Anzahl anzuzeigender Abfahrten (Server liefert ein paar mehr als Puffer) */
  maxItems: number;
  /** nur in der erweiterten Ansicht */
  extended?: boolean;
  resolvedName?: string;
  departures: Departure[];
  notices: string[];
  error?: string;
}

export interface DeparturesResponse {
  updatedAt: string;
  stops: StopBoard[];
}

export interface WeatherResponse {
  updatedAt: string;
  location: string;
  current: { temperature: number; weatherCode: number; isDay: boolean };
  today: { min: number; max: number; rainProbabilityMax: number };
  hourly: { time: string; rainProbability: number; precipitation: number; temperature?: number }[];
  /** heute 6 bis 24 Uhr, eine Stunde je Eintrag (für den Regenstreifen) */
  day?: { time: string; rainProbability: number; precipitation: number }[];
  /** morgen 8 bis 18 Uhr (für den Abend) */
  tomorrow?: { time: string; rainProbability: number; precipitation: number }[];
  error?: string;
}

export interface CalendarEvent {
  title: string;
  start: string;
  end?: string;
  allDay: boolean;
  location?: string;
}

export interface CalendarResponse {
  updatedAt: string;
  configured: boolean;
  events: CalendarEvent[];
  error?: string;
}

export interface ClimateRoom {
  entity?: string;
  source?: "IKEA" | "tado";
  correction?: string;
  /** Cloud-ID oder negativer lokaler Schlüssel */
  id?: number;
  name: string;
  /** true = manuell übersteuert (nicht im Zeitplan) */
  manual?: boolean;
  /** Ist-Temperatur in °C */
  temperature: number;
  /** Soll-Temperatur in °C, undefined = aus */
  target?: number;
  humidity?: number;
  /** Heizleistung 0–100 % */
  heatingPower: number;
  /** z. B. "Fenster offen" */
  note?: string;
}

export interface ClimateResponse {
  updatedAt: string;
  configured: boolean;
  /** HOME | AWAY laut tado-Geofencing */
  presence?: "HOME" | "AWAY";
  rooms: ClimateRoom[];
  error?: string;
}

export interface DishwasherResponse {
  updatedAt: string;
  /** Client-ID gesetzt und Login erfolgt */
  configured: boolean;
  /** Maschine im WLAN erreichbar (aus = nicht verbunden) */
  connected?: boolean;
  state: "off" | "ready" | "delayed" | "running" | "paused" | "action" | "finished" | "error" | "unknown";
  /** Programm in Klartext, z. B. „Eco 50°“ */
  program?: string;
  remainingSec?: number;
  progress?: number;
  startInSec?: number;
  /** fertig und seitdem Tür noch nicht geöffnet */
  doneAt?: string;
  /** z. B. „Salz nachfüllen“ (nur wenn Home Connect es liefert) */
  hints: string[];
  /** wann Salz/Klarspüler zuletzt bei Home Connect nachgesehen wurde, und was dort stand */
  hintsCheckedAt?: string;
  hintEvents?: { key: string; value: string }[];
  error?: string;
}
