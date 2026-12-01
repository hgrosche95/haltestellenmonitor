import ical from "node-ical";
import { CALENDAR_DAYS_AHEAD, TIMEZONE } from "@/config";
import type { CalendarEvent, CalendarResponse } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

export function calendarUrls(): string[] {
  return (process.env.ICAL_URLS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Termine von heute bis Ende des Folgetags aus privaten iCal-Feeds */
export async function fetchCalendar(): Promise<CalendarResponse> {
  const urls = calendarUrls();
  if (!urls.length) {
    return { updatedAt: new Date().toISOString(), configured: false, events: [] };
  }

  const { from, to } = window_();
  const events: CalendarEvent[] = [];

  const results = await Promise.allSettled(
    urls.map(async (url) => {
      const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`iCal HTTP ${res.status}`);
      return ical.sync.parseICS(await res.text());
    }),
  );

  const errors: string[] = [];
  for (const r of results) {
    if (r.status === "rejected") {
      errors.push(String(r.reason?.message ?? r.reason));
      continue;
    }
    for (const item of Object.values(r.value) as any[]) {
      if (item?.type !== "VEVENT") continue;
      events.push(...expand(item, from, to));
    }
  }

  events.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  return {
    updatedAt: new Date().toISOString(),
    configured: true,
    events: events.slice(0, 12),
    error: errors.length ? errors.join("; ") : undefined,
  };
}

function window_() {
  // Beginn des heutigen Tages in Europe/Berlin
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const offset = berlinOffsetMinutes(now);
  const from = new Date(Date.parse(`${parts}T00:00:00Z`) - offset * 60_000);
  const to = new Date(from.getTime() + (CALENDAR_DAYS_AHEAD + 1) * 86_400_000);
  return { from, to };
}

function berlinOffsetMinutes(d: Date): number {
  const s = d.toLocaleString("en-US", { timeZone: TIMEZONE, timeZoneName: "shortOffset" });
  const m = s.match(/GMT([+-]\d+)(?::(\d+))?/);
  if (!m) return 60;
  const h = Number(m[1]);
  return h * 60 + Math.sign(h) * Number(m[2] ?? 0);
}

function expand(item: any, from: Date, to: Date): CalendarEvent[] {
  const allDay = item.datetype === "date" || item.start?.dateOnly === true;
  const durationMs =
    item.end && item.start ? new Date(item.end).getTime() - new Date(item.start).getTime() : 0;
  const base = {
    title: String(item.summary?.val ?? item.summary ?? "(ohne Titel)"),
    location: item.location ? String(item.location?.val ?? item.location) : undefined,
    allDay,
  };

  const out: CalendarEvent[] = [];
  const push = (start: Date) => {
    const end = new Date(start.getTime() + durationMs);
    // überlappt das Fenster?
    if (end.getTime() > from.getTime() && start.getTime() < to.getTime()) {
      out.push({ ...base, start: start.toISOString(), end: end.toISOString() });
    }
  };

  if (item.rrule) {
    const exdates = new Set(
      Object.values(item.exdate ?? {}).map((d: any) => new Date(d).toISOString().slice(0, 16)),
    );
    const overrides = item.recurrences ?? {};
    const lookback = new Date(from.getTime() - Math.max(durationMs, 0));
    for (const occ of item.rrule.between(lookback, to, true) as Date[]) {
      const key = occ.toISOString().slice(0, 10);
      if (exdates.has(occ.toISOString().slice(0, 16))) continue;
      const override = overrides[key];
      if (override) {
        out.push(...expand({ ...override, rrule: undefined }, from, to));
        continue;
      }
      push(occ);
    }
  } else if (item.start) {
    push(new Date(item.start));
  }
  return out;
}
