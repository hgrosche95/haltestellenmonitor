import { RAIN_HOURS, TIMEZONE, WEATHER_LOCATION } from "@/config";
import type { WeatherResponse } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Wetter über Open-Meteo (kostenlos, kein API-Key) */
export async function fetchWeather(): Promise<WeatherResponse> {
  const params = new URLSearchParams({
    latitude: String(WEATHER_LOCATION.latitude),
    longitude: String(WEATHER_LOCATION.longitude),
    current: "temperature_2m,weather_code,is_day",
    hourly: "precipitation_probability,precipitation,temperature_2m",
    daily: "temperature_2m_min,temperature_2m_max,precipitation_probability_max",
    timezone: TIMEZONE,
    forecast_days: "2",
    timeformat: "unixtime",
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const j: any = await res.json();

  const times: number[] = j.hourly?.time ?? [];
  const probs: number[] = j.hourly?.precipitation_probability ?? [];
  const precs: number[] = j.hourly?.precipitation ?? [];
  const temps: number[] = j.hourly?.temperature_2m ?? [];
  const nowSec = Date.now() / 1000;
  // aktuelle Stunde mitnehmen
  const startIdx = Math.max(0, times.findIndex((t) => t + 3600 > nowSec));

  const hourly = times.slice(startIdx, startIdx + RAIN_HOURS).map((t, i) => ({
    time: new Date(t * 1000).toISOString(),
    rainProbability: probs[startIdx + i] ?? 0,
    precipitation: precs[startIdx + i] ?? 0,
    temperature: temps[startIdx + i],
  }));

  // mit timezone beginnt die Stundenreihe um 0 Uhr Ortszeit: 6 bis 23 Uhr von heute
  const day = times.slice(6, 24).map((t, i) => ({
    time: new Date(t * 1000).toISOString(),
    rainProbability: probs[6 + i] ?? 0,
    precipitation: precs[6 + i] ?? 0,
  }));

  const tomorrow = times.slice(32, 42).map((t, i) => ({
    time: new Date(t * 1000).toISOString(),
    rainProbability: probs[32 + i] ?? 0,
    precipitation: precs[32 + i] ?? 0,
  }));

  return {
    updatedAt: new Date().toISOString(),
    location: WEATHER_LOCATION.name,
    current: {
      temperature: j.current?.temperature_2m ?? NaN,
      weatherCode: j.current?.weather_code ?? 0,
      isDay: j.current?.is_day === 1,
    },
    today: {
      min: j.daily?.temperature_2m_min?.[0] ?? NaN,
      max: j.daily?.temperature_2m_max?.[0] ?? NaN,
      rainProbabilityMax: j.daily?.precipitation_probability_max?.[0] ?? 0,
    },
    hourly,
    day,
    tomorrow,
  };
}
