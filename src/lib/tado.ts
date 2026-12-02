import { TADO, TIMEZONE } from "@/config";
import { store } from "./store";
import type { ClimateResponse, ClimateRoom } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * tado X über die (inoffizielle) hops-API.
 * Login per Device-Code-Flow (offiziell von tado dokumentiert), Refresh-Token
 * rotiert bei jeder Erneuerung und wird daher im Store gespeichert.
 */

const CLIENT_ID = "1bb50063-6b0c-4d11-bd99-387f4a91cc46";
const AUTH = "https://login.tado.com/oauth2";
const K = {
  refresh: "tado:refresh",
  access: "tado:access",
  home: "tado:home",
  device: "tado:device",
  cache: "tado:rooms:v2",
  budget: (day: string) => `tado:budget:${day}`,
};

export class TadoNotConnected extends Error {}

function db() {
  const s = store();
  if (!s) throw new Error("Kein Speicher eingerichtet (Upstash Redis in Vercel verbinden)");
  return s;
}

/* ---------------- Login (Device Code Flow) ---------------- */

export async function startDeviceLogin() {
  const res = await fetch(`${AUTH}/device_authorize?${new URLSearchParams({ client_id: CLIENT_ID, scope: "offline_access" })}`, {
    method: "POST",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`tado device_authorize HTTP ${res.status}`);
  const j: any = await res.json();
  await db().set(K.device, j.device_code, { ex: j.expires_in ?? 300 });
  return {
    userCode: j.user_code as string,
    verificationUrl: (j.verification_uri_complete ?? j.verification_uri) as string,
    expiresIn: j.expires_in as number,
    interval: (j.interval as number) ?? 5,
  };
}

/** Fragt einmal ab, ob der Login bestätigt wurde. */
export async function pollDeviceLogin(): Promise<"pending" | "done" | "expired"> {
  const deviceCode = await db().get<string>(K.device);
  if (!deviceCode) return "expired";
  const res = await fetch(
    `${AUTH}/token?${new URLSearchParams({
      client_id: CLIENT_ID,
      device_code: deviceCode,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    })}`,
    { method: "POST", cache: "no-store" },
  );
  const j: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (j?.error === "authorization_pending" || j?.error === "slow_down") return "pending";
    if (j?.error === "expired_token") return "expired";
    throw new Error(`tado token: ${j?.error ?? res.status}`);
  }
  await saveTokens(j);
  await db().del(K.device, K.home, K.cache);
  return "done";
}

async function saveTokens(j: any) {
  const s = db();
  await s.set(K.refresh, j.refresh_token);
  await s.set(K.access, j.access_token, { ex: Math.max(60, (j.expires_in ?? 600) - 60) });
}

async function accessToken(): Promise<string> {
  const s = db();
  const cached = await s.get<string>(K.access);
  if (cached) return cached;
  const refresh = await s.get<string>(K.refresh);
  if (!refresh) throw new TadoNotConnected("tado nicht verbunden");
  const res = await fetch(
    `${AUTH}/token?${new URLSearchParams({ client_id: CLIENT_ID, grant_type: "refresh_token", refresh_token: refresh })}`,
    { method: "POST", cache: "no-store" },
  );
  const j: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (j?.error === "invalid_grant") {
      await s.del(K.refresh, K.access);
      throw new TadoNotConnected("tado-Anmeldung abgelaufen – bitte neu verbinden");
    }
    throw new Error(`tado refresh: ${j?.error ?? res.status}`);
  }
  await saveTokens(j);
  return j.access_token;
}

export async function isConnected() {
  const s = store();
  return Boolean(s && (await s.get(K.refresh)));
}

/* ---------------- API-Aufrufe mit Tagesbudget ---------------- */

function today() {
  return new Date().toLocaleDateString("en-CA", { timeZone: TIMEZONE });
}

async function useBudget() {
  const key = K.budget(today());
  const n = await db().incr(key);
  if (n === 1) await db().expire(key, 2 * 86_400);
  if (n > TADO.dailyBudget) throw new Error(`Tageslimit für tado-Abfragen erreicht (${TADO.dailyBudget})`);
}

async function api(url: string, init?: { method?: string; body?: unknown }): Promise<any> {
  await useBudget();
  const token = await accessToken();
  const res = await fetch(url, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 401) {
    await db().del(K.access);
    throw new Error("tado 401 – Token ungültig");
  }
  if (!res.ok) throw new Error(`tado HTTP ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function homeId(): Promise<number> {
  const cached = await db().get<number>(K.home);
  if (cached) return cached;
  const me = await api("https://my.tado.com/api/v2/me");
  const id = me?.homes?.[0]?.id;
  if (!id) throw new Error("Kein tado-Zuhause gefunden");
  await db().set(K.home, id);
  return id;
}

export async function fetchRoomsRaw(): Promise<any> {
  const id = await homeId();
  return api(`https://hops.tado.com/homes/${id}/rooms?ngsw-bypass=true`);
}

/* ---------------- Raumdaten für die Anzeige ---------------- */

export function mapRooms(raw: any): ClimateRoom[] {
  const list: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.rooms) ? raw.rooms : [];
  const rooms = list.map((r): ClimateRoom & { _name: string } => {
    const sensor = r?.sensorDataPoints ?? {};
    const temp = sensor.insideTemperature?.value ?? sensor.insideTemperature?.celsius;
    const power = String(r?.setting?.power ?? "").toUpperCase();
    const target = r?.setting?.temperature?.value ?? r?.setting?.temperature?.celsius;
    const open = r?.openWindow && (r.openWindow.activated ?? r.openWindow.detected ?? true);
    // tado-Raumnamen können überzählige Leerzeichen enthalten (z. B. "Schlafzimmer ")
    const name = String(r?.name ?? r?.roomName ?? "?").replace(/\s+/g, " ").trim();
    return {
      _name: name,
      id: typeof r?.id === "number" ? r.id : typeof r?.roomId === "number" ? r.roomId : undefined,
      manual: Boolean(r?.manualControlTermination),
      name,
      temperature: typeof temp === "number" ? temp : NaN,
      target: power === "OFF" || typeof target !== "number" ? undefined : target,
      humidity: sensor.humidity?.percentage,
      heatingPower: Number(r?.heatingPower?.percentage ?? 0),
      note: open ? "Fenster offen" : undefined,
    };
  });
  const wanted = TADO.rooms;
  const picked = wanted.length
    ? wanted
        .map((w) => rooms.find((r) => r._name.toLowerCase() === w.trim().toLowerCase()))
        .filter((r): r is NonNullable<typeof r> => Boolean(r))
    : rooms;
  return picked.map(({ _name: _unused, ...r }) => r);
}

/** Raumklima mit Server-Cache, damit das tado-Limit sicher eingehalten wird. */
export async function getClimate(): Promise<ClimateResponse> {
  const s = store();
  if (!s) return { updatedAt: new Date().toISOString(), configured: false, rooms: [], error: "Kein Speicher eingerichtet" };
  if (!(await isConnected())) return { updatedAt: new Date().toISOString(), configured: false, rooms: [] };

  const cached = await s.get<ClimateResponse>(K.cache);
  if (cached && Date.now() - Date.parse(cached.updatedAt) < TADO.cacheMs) return cached;

  try {
    const rooms = mapRooms(await fetchRoomsRaw());
    const body: ClimateResponse = { updatedAt: new Date().toISOString(), configured: true, rooms };
    await s.set(K.cache, body, { ex: 24 * 3600 });
    return body;
  } catch (e) {
    if (e instanceof TadoNotConnected) return { updatedAt: new Date().toISOString(), configured: false, rooms: [], error: e.message };
    // bei Fehlern lieber alte Daten zeigen
    if (cached) return { ...cached, error: String((e as Error).message ?? e) };
    throw e;
  }
}

/* ---------------- Steuerung ---------------- */

export type RoomAction =
  | { action: "set"; temperature: number }
  | { action: "off" }
  | { action: "resume" };

/**
 * Ändert einen Raum (gilt bis zum nächsten Zeitblock im tado-Zeitplan)
 * bzw. setzt ihn auf den Zeitplan zurück. Kostet 1 Abfrage; der Cache wird
 * direkt angepasst, statt neu abzufragen.
 */
export async function controlRoom(roomId: number, a: RoomAction) {
  const id = await homeId();
  const url = `https://hops.tado.com/homes/${id}/rooms/${roomId}/manualControl?ngsw-bypass=true`;
  if (a.action === "resume") {
    await api(url, { method: "DELETE" });
  } else {
    const temperature = a.action === "set" ? Math.min(25, Math.max(5, Math.round(a.temperature * 2) / 2)) : 0;
    await api(url, {
      method: "POST",
      body: {
        setting:
          a.action === "off"
            ? { power: "OFF", isBoost: false }
            : { power: "ON", isBoost: false, temperature: { value: temperature, valuePrecision: 0.1 } },
        termination: { type: "NEXT_TIME_BLOCK" },
      },
    });
  }

  // Cache optimistisch anpassen
  const s = db();
  const cached = await s.get<ClimateResponse>(K.cache);
  if (cached) {
    const rooms = cached.rooms.map((r) => {
      if (r.id !== roomId) return r;
      if (a.action === "off") return { ...r, target: undefined, heatingPower: 0, manual: true };
      if (a.action === "set") return { ...r, target: Math.round(a.temperature * 2) / 2, manual: true };
      return { ...r, manual: false };
    });
    // nach "Zeitplan fortsetzen" ist der neue Sollwert unbekannt -> Cache bald erneuern lassen
    const updatedAt =
      a.action === "resume" ? new Date(Date.now() - TADO.cacheMs + 60_000).toISOString() : cached.updatedAt;
    await s.set(K.cache, { ...cached, rooms, updatedAt }, { ex: 24 * 3600 });
  }
}

/** Alle Räume auf einmal (tado X „Schnellaktionen“): aus (Frostschutz) oder zurück zum Zeitplan. */
export async function controlAll(action: "off" | "resume") {
  const id = await homeId();
  await api(`https://hops.tado.com/homes/${id}/quickActions/${action === "off" ? "allOff" : "resumeSchedule"}?ngsw-bypass=true`, {
    method: "POST",
  });

  const s = db();
  const cached = await s.get<ClimateResponse>(K.cache);
  if (cached) {
    const rooms = cached.rooms.map((r) =>
      action === "off" ? { ...r, target: undefined, heatingPower: 0, manual: true } : { ...r, manual: false },
    );
    // nach „Zeitplan“ sind die Sollwerte unbekannt -> Cache bald erneuern
    const updatedAt =
      action === "resume" ? new Date(Date.now() - TADO.cacheMs + 60_000).toISOString() : cached.updatedAt;
    await s.set(K.cache, { ...cached, rooms, updatedAt }, { ex: 24 * 3600 });
  }
}
