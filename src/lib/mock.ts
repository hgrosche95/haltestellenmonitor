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
    trip: { line: `mock-${line}`, code: "1", stop: "mock", planned: inMin(plannedIn) },
  };
}

export function mockDepartures(): DeparturesResponse {
  const sb = (line: string, d: string, m: number, delay?: number) => ({ ...dep(line, d, m, delay), mode: "sbahn" });
  const bus = (line: string, d: string, m: number, delay?: number) => ({ ...dep(line, d, m, delay), mode: "bus" });

  const stops = STOPS.map((configured) => {
    const st = resolveStop(configured);
    let departures;
    switch (st.subtitle) {
      case "701 Richtung Rath":
        departures = [dep("701", "Dome/Am Hülserhof", 3, 0), dep("701", "Dome/Am Hülserhof", 6, 1), dep("701", "Dome/Am Hülserhof", 16)];
        break;
      case "701 Richtung Vennhauser Allee":
        departures = [dep("701", "Vennhauser Allee", 3, 0), dep("701", "Vennhauser Allee", 5, 0), dep("701", "Vennhauser Allee", 13, 2), dep("701", "Vennhauser Allee", 23)];
        break;
      case "704 über Hbf":
        departures = [dep("704", "Universität Ost", 9, 3), dep("704", "Universität Ost", 22), dep("704", "Universität Ost", 32)];
        break;
      case "705 / 706 Innenstadt":
        departures = [dep("706", "Hamm", 12, 0), dep("705", "Merowingerstraße", 16, 4)];
        break;
      case "Bus zum Hbf":
        departures = [bus("754", "Hauptbahnhof", 11, 1), bus("SB55", "Hauptbahnhof", 19)];
        break;
      case "S-Bahn → Hbf":
        departures = [sb("S6", "Köln-Nippes", 17, 2), sb("S1", "Solingen Hbf", 25)];
        break;
      case "S-Bahn → Essen Hbf":
        departures = [sb("S6", "Essen Hbf", 18, 2), sb("S6", "Essen Hbf", 38)];
        break;
      default:
        departures = [sb("S11", "Flughafen Terminal", 19), sb("S1", "Dortmund Hbf", 24, 5)];
    }
    return {
      label: st.label,
      subtitle: st.subtitle,
      walkMinutes: st.walkMinutes,
      maxItems: st.maxItems ?? 2,
      extended: st.extended,
      departures,
      notices: st.subtitle === "704 über Hbf" ? ["Linie 704: Bauarbeiten am Worringer Platz – Haltestelle verlegt"] : [],
    };
  });

  return { updatedAt: new Date().toISOString(), stops };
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
      temperature: +(4.6 + Math.sin(i / 3) * 2).toFixed(1),
    })),
    day: Array.from({ length: 18 }, (_, i) => {
      const t = new Date();
      t.setHours(6 + i, 0, 0, 0);
      const p = [5, 5, 5, 10, 10, 15, 20, 30, 55, 70, 80, 75, 60, 40, 20, 10, 10, 5][i];
      return { time: t.toISOString(), rainProbability: p, precipitation: p > 50 ? +(p / 60).toFixed(1) : 0 };
    }),
    tomorrow: Array.from({ length: 10 }, (_, i) => {
      const t = new Date();
      t.setDate(t.getDate() + 1);
      t.setHours(8 + i, 0, 0, 0);
      const p = [5, 10, 10, 20, 45, 70, 75, 60, 30, 15][i];
      return { time: t.toISOString(), rainProbability: p, precipitation: p > 50 ? +(p / 60).toFixed(1) : 0 };
    }),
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
      { title: "Sport", start: at(1, 19), end: at(1, 20, 30), allDay: false },
    ],
  };
}

export const isMock = () => process.env.MOCK_DATA === "1";
