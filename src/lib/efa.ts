import { EFA_BASE_URL, TIMEZONE, type StopConfig } from "@/config";
import type { Departure, StopBoard, TripRef, TripStops } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Abfrage des VRR-Abfahrtsmonitors (EFA, rapidJSON).
 * Die Schnittstelle ist inoffiziell – Feldnamen werden daher defensiv gelesen.
 */
export async function fetchStopBoard(stop: StopConfig): Promise<StopBoard> {
  const raw = await fetchRaw(stop, 40);
  return buildBoard(stop, raw);
}

export async function fetchRaw(stop: StopConfig, limit = 40): Promise<any> {
  const raw = await requestDm(stop.stopId ?? stop.name, Boolean(stop.stopId), limit);
  // Mehrdeutige Namenssuche: EFA liefert dann nur eine Trefferliste ohne Abfahrten.
  // -> beste Haltestelle aus der Liste nehmen und per ID neu abfragen.
  if (!stop.stopId && !raw?.stopEvents?.length && Array.isArray(raw?.locations) && raw.locations.length > 1) {
    const stops = raw.locations.filter((l: any) => l?.type === "stop" && l?.id);
    const best =
      stops.find((l: any) => l.isBest) ??
      stops.sort((a: any, b: any) => (b.matchQuality ?? 0) - (a.matchQuality ?? 0))[0];
    if (best) return requestDm(best.id, true, limit);
  }
  return raw;
}

async function requestDm(name: string, isId: boolean, limit: number): Promise<any> {
  const params = new URLSearchParams({
    outputFormat: "rapidJSON",
    coordOutputFormat: "WGS84[dd.ddddd]",
    language: "de",
    mode: "direct",
    type_dm: isId ? "stop" : "any",
    name_dm: name,
    useRealtime: "1",
    useAllStops: "1",
    includeCompleteStopSeq: "1",
    limit: String(limit),
  });
  const res = await fetch(`${EFA_BASE_URL}/XML_DM_REQUEST?${params}`, {
    headers: { Accept: "application/json", "User-Agent": "haltestellenmonitor (private)" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`EFA HTTP ${res.status}`);
  return res.json();
}

export function buildBoard(stop: StopConfig, raw: any): StopBoard {
  const events: any[] = Array.isArray(raw?.stopEvents) ? raw.stopEvents : [];
  const resolvedName =
    raw?.locations?.[0]?.disassembledName ?? raw?.locations?.[0]?.name ?? undefined;

  const now = Date.now();
  const notices = new Set<string>();

  const departures = events
    .map((ev) => {
      const dep = toDeparture(ev);
      return { ev, dep };
    })
    .filter(({ ev, dep }) => dep && matchesFilter(stop, ev, dep))
    .map(({ ev, dep }) => {
      collectNotices(ev, notices);
      return dep as Departure;
    })
    .filter((d) => {
      const t = Date.parse(d.estimated ?? d.planned);
      const minutes = (t - now) / 60_000;
      // nur Fahrten, die man zu Fuß noch erreicht
      return minutes >= (stop.walkMinutes ?? 0) - 0.5;
    })
    .sort((a, b) => Date.parse(a.estimated ?? a.planned) - Date.parse(b.estimated ?? b.planned))
    // Puffer: das Tablet blendet selbst aus, was man inzwischen nicht mehr erreicht
    .slice(0, (stop.maxItems ?? 5) + 3);

  return {
    label: stop.label,
    subtitle: stop.subtitle,
    walkMinutes: stop.walkMinutes,
    maxItems: stop.maxItems ?? 5,
    extended: stop.extended,
    resolvedName,
    departures,
    notices: [...notices].slice(0, 3),
  };
}

function toDeparture(ev: any): Departure | null {
  const planned: string | undefined = ev?.departureTimePlanned ?? ev?.departureTimeBaseTimetable;
  if (!planned) return null;
  const estimated: string | undefined = ev?.departureTimeEstimated;
  const t = ev?.transportation ?? {};
  const line = String(t.disassembledName ?? t.number ?? t.name ?? "?").trim();
  const destination = cleanName(t.destination?.name ?? ev?.destination?.name ?? "");
  const status: string[] = Array.isArray(ev?.realtimeStatus) ? ev.realtimeStatus : [];
  const cancelled =
    ev?.isCancelled === true ||
    status.some((s) => String(s).toUpperCase().includes("CANCEL"));
  const realtime = Boolean(estimated) || ev?.isRealtimeControlled === true;
  const delayMinutes = estimated
    ? Math.round((Date.parse(estimated) - Date.parse(planned)) / 60_000)
    : undefined;
  const platform =
    ev?.location?.properties?.platformName ??
    ev?.location?.properties?.platform ??
    ev?.location?.disassembledName ??
    undefined;

  const tripCode = t.properties?.tripCode;
  const stopId = ev?.location?.parent?.id ?? ev?.location?.id;
  const trip: TripRef | undefined =
    t.id && tripCode !== undefined && stopId ? { line: String(t.id), code: String(tripCode), stop: String(stopId), planned } : undefined;

  return {
    line,
    destination,
    trip,
    platform: platform ? String(platform) : undefined,
    planned,
    estimated,
    delayMinutes,
    realtime,
    cancelled,
    mode: productToMode(t.product?.class, line),
  };
}

function matchesFilter(stop: StopConfig, ev: any, dep: Departure): boolean {
  if (stop.lines?.length && !stop.lines.includes(dep.line)) return false;
  if (stop.modes?.length && !stop.modes.includes(dep.mode)) return false;

  if (stop.platforms?.length && !stop.platforms.includes(normalizePlatform(dep.platform))) return false;

  const dest = dep.destination.toLowerCase();
  if (stop.destinations?.length && !stop.destinations.some((x) => dest.includes(x.toLowerCase()))) return false;
  if (stop.excludeDestinations?.some((x) => dest.includes(x.toLowerCase()))) return false;

  // via/notVia brauchen die weiteren Halte (onwardLocations). Der VRR liefert die
  // derzeit nicht mit – dann greifen die Filter nicht, statt alles auszublenden.
  const onward: any[] = Array.isArray(ev?.onwardLocations) ? ev.onwardLocations : [];
  if (onward.length && (stop.via?.length || stop.notVia?.length)) {
    const names = [
      ...onward.map((l) => `${l?.name ?? ""} ${l?.disassembledName ?? ""} ${l?.parent?.name ?? ""}`),
      ev?.transportation?.destination?.name ?? "",
      dep.destination,
    ]
      .join(" | ")
      .toLowerCase();
    if (stop.via?.length && !stop.via.some((v) => names.includes(v.toLowerCase()))) return false;
    if (stop.notVia?.some((v) => names.includes(v.toLowerCase()))) return false;
  }
  return true;
}

/** "Bstg. 1", "Gleis 1", "1" -> "1" */
function normalizePlatform(platform: string | undefined): string {
  return (platform ?? "").replace(/^\D+/, "").trim();
}

function collectNotices(ev: any, notices: Set<string>) {
  const infos: any[] = Array.isArray(ev?.infos) ? ev.infos : [];
  for (const info of infos) {
    const text: string | undefined = info?.subtitle ?? info?.title ?? info?.content;
    if (text) notices.add(stripHtml(text).slice(0, 180));
  }
}

function productToMode(cls: unknown, line: string): string {
  // EFA product classes: 0 Zug, 1 S-Bahn, 2 U-Bahn, 3 Stadtbahn, 4 Straßenbahn,
  // 5 Stadtbus, 6 Regionalbus, 7 Schnellbus, 10 AST/Rufbus, 13 Regionalzug
  switch (Number(cls)) {
    case 0:
    case 13:
    case 15:
    case 16:
      return "train";
    case 1:
      return "sbahn";
    case 2:
    case 3:
      return "ubahn";
    case 4:
      return "tram";
    case 5:
    case 6:
    case 7:
    case 10:
      return "bus";
    default:
      if (/^U\s?\d/i.test(line)) return "ubahn";
      if (/^S\s?\d/i.test(line)) return "sbahn";
      return "other";
  }
}

/** Kürzt Ziele für die Anzeige, z. B. "Düsseldorf Hauptbahnhof" -> "Hbf" */
export function cleanName(name: string): string {
  return name
    .replace(/^(D-|Düsseldorf[, ]+)/i, "")
    .replace(/Hauptbahnhof|Hbf\.?/i, "Hbf")
    .replace(/Universität/i, "Uni")
    .replace(/straße\b/i, "str.")
    .trim();
}

function stripHtml(s: string): string {
  return s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/** Haltestellensuche, um die passende stopId zu finden */
export async function findStops(query: string) {
  const params = new URLSearchParams({
    outputFormat: "rapidJSON",
    type_sf: "any",
    name_sf: query,
    anyObjFilter_sf: "2",
    language: "de",
  });
  const res = await fetch(`${EFA_BASE_URL}/XML_STOPFINDER_REQUEST?${params}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`EFA HTTP ${res.status}`);
  const json: any = await res.json();
  const locs: any[] = Array.isArray(json?.locations) ? json.locations : [];
  return locs.slice(0, 10).map((l) => ({
    id: l?.id,
    name: l?.name,
    type: l?.type,
    matchQuality: l?.matchQuality,
  }));
}


/**
 * Haltestellenfolge einer Fahrt bis zur eigenen Haltestelle (XML_STOPSEQCOORD_REQUEST).
 * `before` = wie viele Halte davor. Zeiten: Echtzeit-Ankunft, sonst Plan.
 */
export async function fetchTripStops(trip: TripRef, before = 4): Promise<TripStops> {
  const when = new Date(trip.planned);
  const part = (o: Intl.DateTimeFormatOptions) => when.toLocaleString("en-CA", { timeZone: TIMEZONE, hour12: false, ...o });
  const date = part({ year: "numeric", month: "2-digit", day: "2-digit" }).replace(/-/g, "");
  const time = part({ hour: "2-digit", minute: "2-digit" }).replace(":", "");
  const params = new URLSearchParams({
    outputFormat: "rapidJSON",
    line: trip.line,
    stop: trip.stop,
    tripCode: trip.code,
    date,
    time,
    tStOTType: "all",
    useRealtime: "1",
  });
  const res = await fetch(`${EFA_BASE_URL}/XML_STOPSEQCOORD_REQUEST?${params}`, {
    headers: { Accept: "application/json", "User-Agent": "haltestellenmonitor (private)" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`EFA HTTP ${res.status}`);
  const raw: any = await res.json();
  const seq: any[] = Array.isArray(raw?.leg?.stopSequence) ? raw.leg.stopSequence : [];
  const own = seq.findIndex((l) => (l?.parent?.id ?? l?.id) === trip.stop || String(l?.id ?? "").startsWith(trip.stop + ":"));
  if (own < 0) return { stops: [] };
  return {
    stops: seq
      .slice(Math.max(0, own - before), own + 1)
      .map((l) => ({
        name: cleanName(String(l?.parent?.disassembledName ?? l?.parent?.name ?? l?.name ?? "")),
        at: String(l?.arrivalTimeEstimated ?? l?.departureTimeEstimated ?? l?.arrivalTimePlanned ?? l?.departureTimePlanned ?? ""),
      }))
      .filter((x) => x.name && x.at),
  };
}
