/**
 * Rezept aus freiem Text (WhatsApp, Notiz, Google-Lens-Text eines Fotos …).
 * Erkennt Überschriften wie „Zutaten“ / „Zubereitung“; ohne Überschriften
 * gelten kurze Zeilen mit Mengenangabe als Zutaten, der Rest als Schritte.
 */

export interface RecipeDraft {
  title: string;
  servings?: string;
  source?: string;
  ingredients: string[];
  steps: string[];
}

const ING_HEAD = /^(zutaten|einkauf|ingredients|für\s+\d+\s+(personen|portionen))\b.*:?$/i;
const STEP_HEAD = /^(zubereitung|anleitung|so geht'?s|schritte|arbeitsschritte|instructions|method|directions|zubereiten)\b.*:?$/i;
const SERVINGS = /(\d+)\s*(personen|portionen|pers\.|stück|servings)/i;
const BULLET = /^\s*(?:[-–•*·▪◦✓✔]|\d+[.)]|\(\d+\)|schritt\s*\d+:?)\s*/i;
const QUANTITY =
  /^(?:ca\.?\s*)?(?:\d+[\d.,/½¼¾⅓⅔-]*|½|¼|¾|⅓|⅔|eine?|einige|etwas|prise|msp\.?|n\.?\s*b\.?)\s*(?:g|kg|ml|l|el|tl|stk\.?|stück|dose[n]?|bund|zehe[n]?|prise[n]?|packung(?:en)?|pck\.?|becher|tasse[n]?|scheibe[n]?|handvoll|msp\.?|cl|dl)?\b/i;

/** erste http(s)-Adresse im Text */
export function findUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0].replace(/[),.;!?]+$/, "") : null;
}

const strip = (l: string) => l.replace(BULLET, "").trim();

export function parseRecipeText(text: string, fallbackTitle = ""): RecipeDraft {
  const lines = text
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^https?:\/\//i.test(l));

  let title = "";
  let servings: string | undefined;
  const ingredients: string[] = [];
  const steps: string[] = [];
  let mode: "none" | "ing" | "step" = "none";
  let sawHeads = false;

  for (const raw of lines) {
    const l = raw.replace(/[*_]{1,2}/g, "").trim();
    const sv = l.match(SERVINGS);
    if (ING_HEAD.test(l)) {
      mode = "ing";
      sawHeads = true;
      if (sv && !servings) servings = `${sv[1]} ${sv[2]}`;
      continue;
    }
    if (STEP_HEAD.test(l)) {
      mode = "step";
      sawHeads = true;
      continue;
    }
    if (!title && mode === "none" && l.length <= 80 && !QUANTITY.test(l)) {
      title = l.replace(/[:.!]+$/, "");
      continue;
    }
    if (sv && !servings && l.length < 40) {
      servings = `${sv[1]} ${sv[2]}`;
      continue;
    }
    if (mode === "ing") ingredients.push(strip(l));
    else if (mode === "step") steps.push(strip(l));
    else {
      // ohne Überschriften: kurze Zeile mit Menge = Zutat
      const s = strip(l);
      if (s.length <= 60 && (QUANTITY.test(s) || /^[-–•*·]/.test(l))) ingredients.push(s);
      else steps.push(s);
    }
  }

  // ohne Überschriften und ohne erkennbare Zutaten: kurze Zeilen am Anfang als Zutaten
  if (!sawHeads && !ingredients.length) {
    while (steps.length > 1 && steps[0].length <= 40 && !/[.!]$/.test(steps[0])) ingredients.push(steps.shift()!);
  }

  return { title: title || fallbackTitle.trim() || "Rezept", servings, ingredients: ingredients.filter(Boolean), steps: steps.filter(Boolean) };
}

/** Text für die Notizen-App: eine Zutat pro Zeile */
export function shoppingText(items: string[]) {
  return items.join("\n");
}
