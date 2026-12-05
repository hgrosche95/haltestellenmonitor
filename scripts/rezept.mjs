#!/usr/bin/env node
/**
 * Trägt ein Rezept in die Küche (/kueche) ein.
 *
 *   npm run rezept -- rezept.txt            eintragen
 *   npm run rezept -- rezept.txt --probe    nur anzeigen, nichts senden
 *
 * Die Datei ist entweder JSON ({ title, servings?, ingredients[], steps[] })
 * oder Text, wie ihn ein Chat liefert:
 *
 *   Low-Carb-Quarkbrot
 *   Untertitel (optional)
 *   Zutaten / INGREDIENTS
 *   • 250 g Magerquark
 *   Schritte / STEPS
 *   1. Ofen vorheizen: Ofen auf 175 °C …
 *   Notizen / NOTES (optional, wird als „Tipp“ angehängt)
 *
 * Adresse und Zugangsschlüssel kommen aus MONITOR_URL (Umgebung) oder
 * android/local.properties. Der Schlüssel wird nie ausgegeben.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const probe = args.includes("--probe");
const file = args.find((a) => !a.startsWith("--"));

if (!file) {
  console.error("Aufruf: npm run rezept -- <datei.txt|datei.json> [--probe]");
  process.exit(1);
}

/* ---------- Rezept lesen ---------- */

const raw = readFileSync(file, "utf8").replace(/^﻿/, "");
const recipe = file.toLowerCase().endsWith(".json") ? fromJson(JSON.parse(raw)) : fromText(raw);

if (!recipe.title || recipe.steps.length === 0) {
  console.error("Kein Titel oder keine Schritte erkannt. Mit --probe prüfen, was gelesen wird.");
  process.exit(1);
}

function fromJson(j) {
  const list = (v) => (Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(/\r?\n/) : []).map(tidy).filter(Boolean);
  return { title: tidy(j.title ?? ""), servings: j.servings ? tidy(j.servings) : undefined, ingredients: list(j.ingredients), steps: list(j.steps) };
}

function fromText(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const heads = {
    ingredients: /^(zutaten|ingredients)\b[:\s]*$/i,
    steps: /^(schritte|zubereitung|anleitung|steps|instructions)\b[:\s]*$/i,
    notes: /^(notizen|hinweise|tipps?|notes)\b[:\s]*$/i,
    servings: /^(portionen|menge|ergibt|servings)\b[:\s]*(.*)$/i,
  };
  const r = { title: "", servings: undefined, ingredients: [], steps: [], notes: [] };
  let part = "head";
  for (const line of lines) {
    if (!line) continue;
    const s = line.match(heads.servings);
    if (s && s[2]) {
      r.servings = tidy(s[2]);
      continue;
    }
    const h = Object.entries(heads).find(([k, re]) => k !== "servings" && re.test(line));
    if (h) {
      part = h[0];
      continue;
    }
    const item = line.replace(/^([•\-*–]|\d+[.)])\s*/, "");
    if (part === "head") {
      if (!r.title) r.title = tidy(line.replace(/^#+\s*/, ""));
      continue; // Untertitel ignorieren
    }
    if (part === "ingredients") r.ingredients.push(tidy(item));
    else if (part === "steps") r.steps.push(step(item));
    else r.notes.push(tidy(item));
  }
  if (r.notes.length) r.steps.push(`Tipp: ${r.notes.join(" ")}`);
  return { title: r.title, servings: r.servings, ingredients: r.ingredients.filter(Boolean), steps: r.steps.filter(Boolean) };
}

/** „Backen: … bleibt. (55 Minuten)“ → „Backen: … bleibt. 55 Minuten.“ – Zeit bleibt für den Timer-Knopf im Text */
function step(s) {
  return tidy(s).replace(/\s*\((\d+(?:[.,]\d+)?\s*(?:Minuten|Minute|Min\.?|Stunden|Stunde|Std\.?|Sekunden))\)\s*$/i, " – $1.");
}

function tidy(s) {
  return String(s)
    .replace(/\b(\d+(?:[.,]\d+)?|ein|eine|1\/2|½)\s+teaspoons?\b/gi, "$1 TL")
    .replace(/\b(\d+(?:[.,]\d+)?|ein|eine|1\/2|½)\s+tablespoons?\b/gi, "$1 EL")
    .replace(/\s+/g, " ")
    .trim();
}

/* ---------- anzeigen ---------- */

console.log(`\n${recipe.title}${recipe.servings ? `  (${recipe.servings})` : ""}`);
console.log(`\nZutaten (${recipe.ingredients.length}):`);
recipe.ingredients.forEach((x) => console.log(`  • ${x}`));
console.log(`\nSchritte (${recipe.steps.length}):`);
recipe.steps.forEach((x, i) => console.log(`  ${i + 1}. ${x}`));
console.log("");

if (probe) {
  console.log("Probelauf – nichts gesendet.");
  process.exit(0);
}

/* ---------- senden ---------- */

const monitorUrl = process.env.MONITOR_URL ?? readLocalProperty("MONITOR_URL");
if (!monitorUrl) {
  console.error("MONITOR_URL fehlt (Umgebung oder android/local.properties).");
  process.exit(1);
}
const start = new URL(monitorUrl);
const base = start.origin;

// Mit ?key=… anmelden; die Seite setzt dann das Zugangs-Cookie
let cookie = "";
if (start.searchParams.has("key")) {
  const res = await fetch(start, { redirect: "manual" });
  cookie = (res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie") ?? ""])
    .map((c) => c.split(";")[0])
    .filter((c) => c.startsWith("hm_key="))
    .join("; ");
  if (!cookie) {
    console.error(`Anmeldung fehlgeschlagen (HTTP ${res.status}). Stimmt der Schlüssel in MONITOR_URL?`);
    process.exit(1);
  }
}

const headers = { "content-type": "application/json", ...(cookie ? { cookie } : {}) };
const existing = await fetch(`${base}/api/recipes`, { headers }).then((r) => (r.ok ? r.json() : { recipes: [] }));
if (existing.recipes?.some((r) => r.title.trim().toLowerCase() === recipe.title.toLowerCase()) && !args.includes("--doppelt")) {
  console.error(`„${recipe.title}“ gibt es schon in der Küche. Mit --doppelt trotzdem eintragen.`);
  process.exit(1);
}

const res = await fetch(`${base}/api/recipes`, { method: "POST", headers, body: JSON.stringify(recipe) });
const out = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`Fehler ${res.status}: ${out.error ?? "unbekannt"}`);
  process.exit(1);
}
console.log(`Eingetragen: „${out.recipe?.title ?? recipe.title}“ – erscheint auf dem Tablet unter Rezepte.`);

function readLocalProperty(key) {
  const p = join(root, "android", "local.properties");
  if (!existsSync(p)) return undefined;
  const line = readFileSync(p, "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${key}=`));
  return line?.slice(key.length + 1).trim();
}
