"use client";

import { useEffect, useRef } from "react";

/**
 * Prüft alle 5 min /api/version. Gibt es ein neues Deployment, lädt die Seite neu –
 * aber nur, wenn `idle()` gerade true liefert (sonst beim nächsten Durchlauf).
 */
export function useDeployReload(idle: () => boolean = () => true) {
  const idleRef = useRef(idle);
  idleRef.current = idle;
  useEffect(() => {
    let first: string | null = null;
    const check = async () => {
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        if (!res.ok) return;
        const { version } = (await res.json()) as { version: string };
        if (first === null) first = version;
        else if (version !== first && idleRef.current()) location.reload();
      } catch {
        // offline: beim nächsten Mal erneut versuchen
      }
    };
    check();
    const id = setInterval(check, 5 * 60_000);
    return () => clearInterval(id);
  }, []);
}
