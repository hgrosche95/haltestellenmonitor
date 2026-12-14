/**
 * Hintergrund nach Tageszeit (nur im hellen Farbschema): morgens kühler und
 * heller, mittags der normale warme Ton, abends Bernstein. Zwischen den
 * Stützpunkten wird stufenlos gemischt, die Farbe wandert also über den Tag.
 */

type RGBA = [number, number, number, number];
interface Palette {
  bg: RGBA;
  /** Farbflecken: oben links, unten rechts, oben rechts */
  blobs: [RGBA, RGBA, RGBA];
}

const MORNING: Palette = {
  bg: [228, 226, 220, 1],
  blobs: [
    [255, 236, 190, 0.55],
    [150, 170, 190, 0.35],
    [255, 255, 255, 0.85],
  ],
};
const DAY: Palette = {
  bg: [232, 221, 208, 1],
  blobs: [
    [255, 214, 130, 0.6],
    [140, 110, 90, 0.45],
    [255, 255, 255, 0.7],
  ],
};
const EVENING: Palette = {
  bg: [224, 203, 180, 1],
  blobs: [
    [244, 170, 90, 0.55],
    [150, 90, 60, 0.5],
    [255, 230, 200, 0.5],
  ],
};

/** Stunde (mit Nachkomma) → Palette */
const STOPS: [number, Palette][] = [
  [6, MORNING],
  [9.5, DAY],
  [16, DAY],
  [19.5, EVENING],
];

const mix = (a: RGBA, b: RGBA, t: number): RGBA => a.map((v, i) => v + (b[i] - v) * t) as RGBA;
const css = ([r, g, b, a]: RGBA) => `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a.toFixed(2)})`;

function paletteAt(hour: number): Palette {
  if (hour <= STOPS[0][0]) return STOPS[0][1];
  for (let i = 1; i < STOPS.length; i++) {
    const [h1, p1] = STOPS[i];
    if (hour <= h1) {
      const [h0, p0] = STOPS[i - 1];
      const t = (hour - h0) / (h1 - h0);
      return { bg: mix(p0.bg, p1.bg, t), blobs: p0.blobs.map((c, j) => mix(c, p1.blobs[j], t)) as Palette["blobs"] };
    }
  }
  return STOPS[STOPS.length - 1][1];
}

/** CSS-Variablen --bg und --blobs für den Zeitpunkt (minutengenau) */
export function daylightVars(now: number): React.CSSProperties {
  const d = new Date(now);
  // ?stunde=19.5 zum Ausprobieren
  const forced = typeof location !== "undefined" ? Number(new URLSearchParams(location.search).get("stunde") ?? NaN) : NaN;
  const p = paletteAt(Number.isFinite(forced) ? forced : d.getHours() + d.getMinutes() / 60);
  const [tl, br, tr] = p.blobs;
  return {
    "--bg": css(p.bg),
    "--blobs": `radial-gradient(44% 55% at 22% 30%, ${css(tl)}, transparent 70%), radial-gradient(48% 65% at 92% 92%, ${css(br)}, transparent 70%), radial-gradient(40% 52% at 80% 6%, ${css(tr)}, transparent 70%)`,
  } as React.CSSProperties;
}
