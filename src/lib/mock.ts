import { cleanName } from "./efa";
import { STOPS, resolveStop } from "@/config";
import type { CalendarResponse, DeparturesResponse, WeatherResponse } from "./types";

/** Beispieldaten für Entwicklung ohne Netz (MOCK_DATA=1) */

const inMin = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

function dep(line: string, destination: string, plannedIn: number, delay?: number, cancelled = false) {
  return {
    line,
    destination: cleanName(destination),
    planned: inMin(plannedIn),
    estimated: delay === undefined ? undefined : inMin(plannedIn + delay),
    delayMinutes: delay,
    realtime: delay !== undefined,
    cancelled,
    mode: "tram",
  };
}

export function mockDepartures(): DeparturesResponse {
  return {
    updatedAt: new Date().toISOString(),
    stops: [
      {
        label: "Münsterplatz",
        subtitle: resolveStop(STOPS[0]).subtitle,
        walkMinutes: 4,
        maxItems: 2,
        departures: (() => {
          const dest = resolveStop(STOPS[0]).via?.includes("Rath") ? "Dome/Am Hülserhof" : "Vennhauser Allee";
          return [dep("701", dest, 3, 0), dep("701", dest, 5, 0), dep("701", dest, 13, 2), dep("701", dest, 23)];
        })(),
        notices: [],
      },
      {
        label: "St. Vinzenz",
        subtitle: "704 über Hbf",
        walkMinutes: 6,
        maxItems: 2,
        departures: [dep("704", "Universität Ost", 9, 3), dep("704", "Universität Ost", 22), dep("704", "Universität Ost", 32)],
        notices: ["Linie 704: Bauarbeiten am Worringer Platz – Haltestelle verlegt"],
      },
      {
        label: "Dreieck",
        subtitle: "705 / 706 Innenstadt",
        walkMinutes: 10,
        maxItems: 2,
        extended: true,
        departures: [dep("706", "Hamm", 12, 0), dep("705", "Merowingerstraße", 16, 4)],
        notices: [],
      },
      {
        label: "Münsterstr./Feuerwache",
        subtitle: "Bus zum Hbf",
        walkMinutes: 8,
        maxItems: 2,
        extended: true,
        departures: [
          { ...dep("754", "Hauptbahnhof", 11, 1), mode: "bus" },
          { ...dep("SB55", "Hauptbahnhof", 19), mode: "bus" },
        ],
        notices: [],
      },
      {
        label: "Derendorf S",
        subtitle: "S-Bahn → Hbf",
        walkMinutes: 8,
        maxItems: 2,
        extended: true,
        departures: [
          { ...dep("S6", "Köln-Nippes", 10, 2), mode: "sbahn" },
          { ...dep("S1", "Solingen Hbf", 18), mode: "sbahn" },
        ],
        notices: [],
      },
      {
        label: "Derendorf S",
        subtitle: "S-Bahn → Norden",
        walkMinutes: 8,
        maxItems: 2,
        extended: true,
        departures: [
          { ...dep("S11", "Flughafen Terminal", 12), mode: "sbahn" },
          { ...dep("S1", "Dortmund Hbf", 17, 5), mode: "sbahn" },
        ],
        notices: [],
      },
    ],
  };
}

export function mockWeather(): WeatherResponse {
  const probs = [10, 15, 30, 55, 80, 85, 70, 40, 20, 10, 5, 5];
  const start = new Date();
  start.setMinutes(0, 0, 0);
  return {
    updatedAt: new Date().toISOString(),
    location: "Düsseldorf",
    current: { temperature: 4.6, weatherCode: 3, isDay: true },
    today: { min: 1.8, max: 6.9, rainProbabilityMax: 85 },
    hourly: probs.map((p, i) => ({
      time: new Date(start.getTime() + i * 3_600_000).toISOString(),
      rainProbability: p,
      precipitation: p > 50 ? +(p / 60).toFixed(1) : 0,
    })),
  };
}

export function mockCalendar(): CalendarResponse {
  const today = new Date();
  const at = (dayOffset: number, h: number, m = 0) => {
    const d = new Date(today);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  };
  return {
    updatedAt: new Date().toISOString(),
    configured: true,
    events: [
      { title: "Daily Stand-up", start: at(0, 9, 30), end: at(0, 9, 45), allDay: false },
      { title: "Zahnarzt", start: at(0, 16, 15), end: at(0, 17, 0), allDay: false, location: "Nordstraße" },
      { title: "Müll: Papiertonne", start: at(1, 0), allDay: true },
      { title: "Sport", start: at(1, 19), end: at(1, 20, 30), allDay: false },
    ],
  };
}

export const isMock = () => process.env.MOCK_DATA === "1";
