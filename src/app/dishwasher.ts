"use client";

import { useState } from "react";

/** „Ausgeräumt“ an den Server melden; danach den Zustand neu laden */
export function useEmptyDishwasher(onDone?: () => void) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const empty = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch("/api/dishwasher", { method: "POST" });
      if (!res.ok) throw new Error();
      onDone?.();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return { empty, busy, failed };
}
