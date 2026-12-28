import { NextResponse, type NextRequest } from "next/server";

/**
 * Einfacher Zugangsschutz: Ist ACCESS_KEY gesetzt, braucht jeder Aufruf
 * einmalig ?key=<ACCESS_KEY>. Danach merkt sich das Gerät den Zugang per Cookie
 * (1 Jahr). Ohne ACCESS_KEY ist die Seite offen (z. B. lokal).
 */
const COOKIE = "hm_key";

export function middleware(req: NextRequest) {
  // The ingestion route validates its own write-only credential.
  if (req.nextUrl.pathname === "/api/silvia" && req.method === "POST") return NextResponse.next();
  const key = process.env.ACCESS_KEY;
  if (!key) return NextResponse.next();

  if (req.cookies.get(COOKIE)?.value === key) return NextResponse.next();

  const url = req.nextUrl;
  if (url.searchParams.get("key") === key) {
    const clean = url.clone();
    clean.searchParams.delete("key");
    const res = NextResponse.redirect(clean);
    res.cookies.set(COOKIE, key, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 365 * 24 * 3600,
    });
    return res;
  }

  if (url.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Kein Zugang" }, { status: 401 });
  }
  return new NextResponse(
    "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><title>Kein Zugang</title>" +
      "<body style='font-family:system-ui;padding:10vh 8vw;color:#333'><h1>Kein Zugang</h1>" +
      "<p>Bitte den Link mit Zugangsschlüssel öffnen (…?key=…).</p></body>",
    { status: 401, headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

export const config = {
  matcher: ["/((?!_next/|favicon|icon\\.svg|manifest\\.webmanifest|handy\\.webmanifest|handy-icon|handy-sw\\.js).*)"],
};
