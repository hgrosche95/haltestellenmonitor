// ohne Server-Abhängigkeiten, damit es auch im Browser läuft

/** Erkennt Zeitangaben in einem Schritt, z. B. „10 Minuten“, „ca. 1 Std.“, „20–25 Min.“ */
export function findDurations(step: string): { label: string; seconds: number }[] {
  const out: { label: string; seconds: number }[] = [];
  const re = /(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|bis)\s*(\d+(?:[.,]\d+)?))?\s*(Stunden|Stunde|Std\.?|h\b|Minuten|Minute|Min\.?|Sekunden|Sek\.?)/gi;
  for (const m of step.matchAll(re)) {
    const n = parseFloat((m[2] ?? m[1]).replace(",", "."));
    const unit = m[3].toLowerCase();
    const secs = unit.startsWith("st") || unit === "h" ? n * 3600 : unit.startsWith("sek") ? n : n * 60;
    if (secs >= 10 && secs <= 6 * 3600) out.push({ label: m[0].trim(), seconds: Math.round(secs) });
  }
  return out.slice(0, 3);
}
