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
  hourly: { time: string; rainProbability: number; precipitation: number }[];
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
