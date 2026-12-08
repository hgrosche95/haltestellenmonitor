import { HOME_CONNECT, TIMEZONE } from "@/config";
import { store } from "./store";
import type { DishwasherResponse } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Spülmaschine über die offizielle Home-Connect-API (Siemens/Bosch/Neff).
 * Client-ID und Secret kommen aus HOMECONNECT_CLIENT_ID / HOMECONNECT_CLIENT_SECRET,
 * der Login läuft einmalig per Device-Flow über /setup/homeconnect,
 * die Tokens liegen im Store (Upstash Redis).
 */

const BASE = "https://api.home-connect.com";
const K = {
  refresh: "hc:refresh",
  access: "hc:access",
  device: "hc:device",
  haId: "hc:haId",
  cache: "hc:dishwasher:v1",
  done: "hc:doneAt",
  ran: "hc:ran",
  doneDoor: "hc:doneDoor",
  emptied: "hc:emptied",
  hints: "hc:hints",
  hintsAt: "hc:hintsAt",
  hintEvents: "hc:hintEvents",
  budget: (day: string) => `hc:budget:${day}`,
};

export class HomeConnectNotConnected extends Error {}

const clientId = () => process.env.HOMECONNECT_CLIENT_ID ?? "";
const clientSecret = () => process.env.HOMECONNECT_CLIENT_SECRET ?? "";
export const hasClient = () => Boolean(clientId() && clientSecret());

function db() {
  const s = store();
  if (!s) throw new Error("Kein Speicher eingerichtet (Upstash Redis in Vercel verbinden)");
  return s;
}

async function form(path: string, body: Record<string, string>) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const j: any = await res.json().catch(() => ({}));
  return { ok: res.ok, j };
}

/* ---------------- Login (Device Flow) ---------------- */

export async function startDeviceLogin() {
  if (!hasClient()) throw new Error("HOMECONNECT_CLIENT_ID und HOMECONNECT_CLIENT_SECRET fehlen in Vercel");
  const { ok, j } = await form("/security/oauth/device_authorization", { client_id: clientId(), scope: "IdentifyAppliance Monitor" });
  if (!ok) throw new Error(`Home Connect: ${j?.error_description ?? j?.error ?? "Login-Start fehlgeschlagen"}`);
  await db().set(K.device, j.device_code, { ex: j.expires_in ?? 300 });
  return {
    userCode: j.user_code as string,
    verificationUrl: (j.verification_uri_complete ?? j.verification_uri) as string,
    expiresIn: j.expires_in as number,
    interval: (j.interval as number) ?? 5,
  };
}

export async function pollDeviceLogin(): Promise<"pending" | "done" | "expired"> {
  const deviceCode = await db().get<string>(K.device);
  if (!deviceCode) return "expired";
  const { ok, j } = await form("/security/oauth/token", {
    grant_type: "device_code",
    device_code: deviceCode,
    client_id: clientId(),
    client_secret: clientSecret(),
  });
  if (!ok) {
    if (j?.error === "authorization_pending" || j?.error === "slow_down") return "pending";
    if (j?.error === "expired_token" || j?.error === "access_denied") return "expired";
    throw new Error(`Home Connect: ${j?.error_description ?? j?.error ?? "Token-Fehler"}`);
  }
  await saveTokens(j);
  await db().del(K.device, K.haId, K.cache);
  return "done";
}

async function saveTokens(j: any) {
  const s = db();
  if (j.refresh_token) await s.set(K.refresh, j.refresh_token);
  await s.set(K.access, j.access_token, { ex: Math.max(60, (j.expires_in ?? 3600) - 300) });
}

async function accessToken(): Promise<string> {
  const s = db();
  const cached = await s.get<string>(K.access);
  if (cached) return cached;
  const refresh = await s.get<string>(K.refresh);
  if (!refresh) throw new HomeConnectNotConnected("Home Connect nicht verbunden");
  const { ok, j } = await form("/security/oauth/token", {
    grant_type: "refresh_token",
    refresh_token: refresh,
    client_secret: clientSecret(),
  });
  if (!ok) {
    if (j?.error === "invalid_grant") {
      await s.del(K.refresh, K.access);
      throw new HomeConnectNotConnected("Home-Connect-Anmeldung abgelaufen – bitte neu verbinden");
    }
    throw new Error(`Home Connect refresh: ${j?.error ?? "Fehler"}`);
  }
  await saveTokens(j);
  return j.access_token;
}

export async function isConnected() {
  const s = store();
  return Boolean(s && (await s.get(K.refresh)));
}

/* ---------------- Abfragen ---------------- */

function today() {
  return new Date().toLocaleDateString("en-CA", { timeZone: TIMEZONE });
}

class ApiError extends Error {
  constructor(
    public status: number,
    public key: string,
  ) {
    super(`Home Connect HTTP ${status}${key ? ` (${key})` : ""}`);
  }
}

async function api(path: string): Promise<any> {
  const key = K.budget(today());
  const n = await db().incr(key);
  if (n === 1) await db().expire(key, 2 * 86_400);
  if (n > HOME_CONNECT.dailyBudget) throw new Error(`Tageslimit für Home-Connect-Abfragen erreicht (${HOME_CONNECT.dailyBudget})`);
  const token = await accessToken();
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.bsh.sdk.v1+json" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 401) await db().del(K.access);
  const j: any = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, j?.error?.key ?? "");
  return j?.data ?? j;
}

const PROGRAMS: Record<string, string> = {
  Eco50: "Eco 50°",
  Auto1: "Auto 35–45°",
  Auto2: "Auto 45–65°",
  Auto3: "Auto 65–75°",
  Quick45: "Schnell 45°",
  Quick65: "Schnell 65°",
  Intensiv70: "Intensiv 70°",
  Intensiv45: "Intensiv 45°",
  IntensivPower: "Intensiv Power",
  Normal45: "Normal 45°",
  Normal65: "Normal 65°",
  Glas40: "Glas 40°",
  GlassCare: "Glas",
  NightWash: "Nacht",
  PreRinse: "Vorspülen",
  Kurz60: "Kurz 60°",
  Super60: "Super 60°",
  MachineCare: "Maschinenpflege",
  AutoHalfLoad: "Auto halbe Beladung",
  ExpressSparkle65: "Express 65°",
  MagicDaily: "Täglich",
  SteamFresh: "Dampf",
  MaximumCleaning: "Maximale Reinigung",
  MixedLoad: "Gemischt",
};
export const programName = (key?: string) => (key ? (PROGRAMS[key.split(".").pop()!] ?? key.split(".").pop()) : undefined);

const STATES: Record<string, DishwasherResponse["state"]> = {
  Inactive: "off",
  Ready: "ready",
  DelayedStart: "delayed",
  Run: "running",
  Pause: "paused",
  ActionRequired: "action",
  Finished: "finished",
  Error: "error",
  Aborting: "running",
};

const val = (items: any[] | undefined, key: string) => items?.find((x) => x.key === key)?.value;

async function dishwasherId(): Promise<{ haId: string; connected: boolean } | null> {
  const list = await api("/api/homeappliances");
  const dw = (list?.homeappliances ?? []).find((a: any) => a.type === "Dishwasher");
  if (!dw) return null;
  await db().set(K.haId, dw.haId);
  return { haId: dw.haId, connected: Boolean(dw.connected) };
}

async function fetchDishwasher(): Promise<DishwasherResponse> {
  const s = db();
  const now = new Date().toISOString();
  const base: DishwasherResponse = { updatedAt: now, configured: true, state: "unknown", hints: [] };
  const app = await dishwasherId();
  if (!app) return { ...base, error: "Keine Spülmaschine im Home-Connect-Konto gefunden" };

  let doneAt = (await s.get<string>(K.done)) ?? undefined;
  // Siemens meldet „Fertig“ oft nur kurz und geht dann auf „Bereit“ oder schaltet ab.
  // Darum merken wir uns, dass sie lief, und werten das Ende selbst.
  const ran = Boolean(await s.get<string>(K.ran));
  if (!app.connected) {
    if (ran && !doneAt) {
      doneAt = now;
      await s.set(K.done, doneAt, { ex: 24 * 3600 });
    }
    await s.del(K.ran);
    return { ...base, connected: false, state: "off", doneAt, hints: (await s.get<string[]>(K.hints)) ?? [] };
  }

  const status = await api(`/api/homeappliances/${app.haId}/status`);
  const items: any[] = status?.status ?? [];
  const op = String(val(items, "BSH.Common.Status.OperationState") ?? "").split(".").pop() ?? "";
  const door = String(val(items, "BSH.Common.Status.DoorState") ?? "").split(".").pop();
  const state = STATES[op] ?? "unknown";
  const out: DishwasherResponse = { ...base, connected: true, state };

  if (state === "running" || state === "paused" || state === "delayed") {
    try {
      const prog = await api(`/api/homeappliances/${app.haId}/programs/active`);
      out.program = programName(prog?.key);
      const opts: any[] = prog?.options ?? [];
      out.remainingSec = val(opts, "BSH.Common.Option.RemainingProgramTime");
      out.progress = val(opts, "BSH.Common.Option.ProgramProgress");
      out.startInSec = val(opts, "BSH.Common.Option.StartInRelative");
    } catch {
      // 404/409 = gerade kein aktives Programm (z. B. kurz nach dem Ende) – Zustand trotzdem melden
    }
  }

  const busy = state === "running" || state === "paused" || state === "delayed";
  // „Ausgeräumt“ am Tablet getippt: bis zum nächsten Programm nicht wieder „fertig“ melden
  const emptied = busy ? undefined : ((await s.get<string>(K.emptied)) ?? undefined);
  if (busy) await s.del(K.emptied);
  if (emptied && state === "finished") out.state = "ready";
  const ended = !emptied && (state === "finished" || (ran && (state === "ready" || state === "off")));
  if (busy) await s.set(K.ran, now, { ex: 12 * 3600 });
  else if (ran && ended) await s.del(K.ran);
  // „fertig – ausräumen“, bis sich die Tür danach einmal ändert
  // (Siemens öffnet sie am Ende teils selbst: dann zählt erst das Schließen)
  const doneDoor = (await s.get<string>(K.doneDoor)) ?? undefined;
  if (ended && !doneAt) {
    doneAt = now;
    await s.set(K.doneDoor, door ?? "", { ex: 24 * 3600 });
  } else if (doneAt && doneDoor !== undefined && door && door !== doneDoor) doneAt = undefined;
  else if (doneAt && doneDoor === undefined && door === "Open") doneAt = undefined;
  if (busy) doneAt = undefined;
  if (doneAt && Date.now() - Date.parse(doneAt) > 24 * 3_600_000) doneAt = undefined;
  if (doneAt) await s.set(K.done, doneAt, { ex: 24 * 3600 });
  else await Promise.all([s.del(K.done), s.del(K.doneDoor)]);
  out.doneAt = doneAt;
  out.hints = await readHints(app.haId).catch(() => []);
  out.hintsCheckedAt = (await s.get<string>(K.hintsAt)) ?? undefined;
  out.hintEvents = (await s.get<{ key: string; value: string }[]>(K.hintEvents)) ?? undefined;
  return out;
}

/* ---------------- Hinweise (Salz, Klarspüler) ---------------- */

const HINTS: Record<string, string> = {
  SaltNearlyEmpty: "Salz nachfüllen",
  RinseAidNearlyEmpty: "Klarspüler nachfüllen",
  MachineCareReminder: "Maschinenpflege fällig",
};
const HINT_EVERY_MS = 30 * 60_000;

/**
 * Salz und Klarspüler gibt es nur als Ereignis, nicht als abfragbaren Status.
 * Beim Verbinden schickt Home Connect aber alle noch offenen Hinweise einmal mit.
 * Darum hören wir alle 30 Minuten ein paar Sekunden in den Ereignisstrom.
 */
async function readHints(haId: string): Promise<string[]> {
  const s = db();
  const at = await s.get<string>(K.hintsAt);
  const saved = (await s.get<string[]>(K.hints)) ?? [];
  if (at && Date.now() - Date.parse(at) < HINT_EVERY_MS) return saved;

  const key = K.budget(today());
  if ((await s.incr(key)) > HOME_CONNECT.dailyBudget) return saved;
  const token = await accessToken();
  const ctrl = new AbortController();
  let timer = setTimeout(() => ctrl.abort(), 5000);
  const found = new Set<string>();
  const raw: { key: string; value: string }[] = [];
  let buf = "";
  let complete = false;
  const parse = (block: string) => {
    if (!/^event:\s*EVENT/m.test(block)) return false;
    try {
      for (const it of JSON.parse(block.match(/^data:(.*)$/m)?.[1] ?? "{}").items ?? []) {
        raw.push({ key: String(it.key).split(".").pop() ?? "", value: String(it.value).split(".").pop() ?? "" });
        const label = HINTS[String(it.key).split(".").pop() ?? ""];
        if (label && String(it.value).endsWith(".Present")) found.add(label);
      }
    } catch {}
    return true;
  };
  try {
    const res = await fetch(`${BASE}/api/homeappliances/${haId}/events`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
      cache: "no-store",
      signal: ctrl.signal,
    });
    if (!res.ok || !res.body) return saved;
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    complete = true; // bis 5 s nichts kommt, heißt: keine offenen Hinweise
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true }).replace(/\r/g, "");
      let cut: number;
      while ((cut = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, cut);
        buf = buf.slice(cut + 2);
        if (!parse(block)) continue;
        // nach dem ersten Hinweis nur noch kurz auf weitere warten
        clearTimeout(timer);
        timer = setTimeout(() => ctrl.abort(), 1500);
      }
    }
  } catch (e) {
    if ((e as Error).name !== "AbortError") complete = false;
  } finally {
    clearTimeout(timer);
  }
  parse(buf);
  if (!complete) return saved;
  const hints = [...found];
  await s.set(K.hints, hints);
  await s.set(K.hintsAt, new Date().toISOString());
  await s.set(K.hintEvents, raw);
  return hints;
}

/** Am Tablet „Ausgeräumt“ getippt: Fertig-Meldung sofort weg, auch im Cache */
export async function markEmptied(): Promise<DishwasherResponse | null> {
  const s = db();
  // nur 2 h merken: läuft nachts ein neues Programm, während kein Tablet nachfragt,
  // soll dessen Ende morgens wieder als „fertig“ erscheinen
  await s.set(K.emptied, new Date().toISOString(), { ex: 2 * 3600 });
  await Promise.all([s.del(K.done), s.del(K.doneDoor), s.del(K.ran)]);
  const cached = await s.get<DishwasherResponse>(K.cache);
  if (!cached) return null;
  const { doneAt: _d, ...rest } = cached;
  const body: DishwasherResponse = { ...rest, state: cached.state === "finished" ? "ready" : cached.state };
  await s.set(K.cache, body, { ex: 24 * 3600 });
  return body;
}

/** Zustand mit Server-Cache (läuft: 2 min, sonst 10 min) */
export async function getDishwasher(): Promise<DishwasherResponse> {
  const s = db();
  const cached = await s.get<DishwasherResponse>(K.cache);
  if (cached) {
    const busy = cached.state === "running" || cached.state === "paused" || cached.state === "delayed";
    const maxAge = busy ? HOME_CONNECT.cacheRunningMs : HOME_CONNECT.cacheIdleMs;
    if (Date.now() - Date.parse(cached.updatedAt) < maxAge) return cached;
  }
  try {
    const body = await fetchDishwasher();
    await s.set(K.cache, body, { ex: 24 * 3600 });
    return body;
  } catch (e) {
    if (e instanceof HomeConnectNotConnected) throw e;
    if (cached) {
      const error = String((e as Error).message ?? e);
      // alter Stand darf nicht ewig „läuft“ zeigen
      if (Date.now() - Date.parse(cached.updatedAt) > 15 * 60_000) {
        const { program: _p, remainingSec: _r, progress: _g, startInSec: _s, ...rest } = cached;
        return { ...rest, state: "unknown", error };
      }
      return { ...cached, error };
    }
    throw e;
  }
}

