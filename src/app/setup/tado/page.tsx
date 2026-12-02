"use client";

import { useEffect, useRef, useState } from "react";

/** Einmalige Verbindung mit tado X (Device-Code-Login). */
export default function TadoSetup() {
  const [status, setStatus] = useState<{ storage?: boolean; connected?: boolean } | null>(null);
  const [login, setLogin] = useState<{ userCode: string; verificationUrl: string; interval: number } | null>(null);
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const refreshStatus = () => fetch("/api/tado/status").then((r) => r.json()).then(setStatus).catch(() => {});
  useEffect(() => {
    refreshStatus();
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  const start = async () => {
    setMsg("");
    const r = await fetch("/api/tado/start", { method: "POST" });
    const j = await r.json();
    if (!r.ok) return setMsg(j.error ?? "Fehler");
    setLogin(j);
    window.open(j.verificationUrl, "_blank");
    timer.current = setInterval(async () => {
      const p = await fetch("/api/tado/poll", { method: "POST" }).then((x) => x.json());
      if (p.status === "done") {
        clearInterval(timer.current!);
        setLogin(null);
        setMsg("Verbunden ✓ – die Raumklima-Karte erscheint jetzt auf dem Monitor.");
        refreshStatus();
      } else if (p.status === "expired" || p.error) {
        clearInterval(timer.current!);
        setLogin(null);
        setMsg(p.error ?? "Code abgelaufen – bitte erneut starten.");
      }
    }, Math.max(5, j.interval) * 1000);
  };

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 560, margin: "8vh auto", padding: 24, lineHeight: 1.5, color: "#1b1d1f" }}>
      <h1 style={{ fontSize: 28 }}>tado X verbinden</h1>
      <p>Speicher: {status ? (status.storage ? "✓ eingerichtet" : "✗ fehlt – Upstash Redis in Vercel verbinden") : "…"}</p>
      <p>tado: {status ? (status.connected ? "✓ verbunden" : "nicht verbunden") : "…"}</p>
      {status?.storage && !login && (
        <button onClick={start} style={{ fontSize: 18, padding: "12px 20px", borderRadius: 12, border: 0, background: "#0f766e", color: "#fff" }}>
          {status.connected ? "Neu verbinden" : "Mit tado verbinden"}
        </button>
      )}
      {login && (
        <div style={{ background: "#f1f5f4", padding: 16, borderRadius: 12 }}>
          <p>
            Bestätige auf der tado-Seite (öffnet sich in neuem Tab) den Code:
          </p>
          <p style={{ fontSize: 36, fontWeight: 800, letterSpacing: 4, margin: "8px 0" }}>{login.userCode}</p>
          <p>
            Falls kein Tab aufging: <a href={login.verificationUrl} target="_blank" rel="noreferrer">tado-Login öffnen</a>
          </p>
          <p>Warte auf Bestätigung …</p>
        </div>
      )}
      {msg && <p style={{ fontWeight: 600 }}>{msg}</p>}
      <p><a href="/">← zum Monitor</a></p>
    </main>
  );
}
