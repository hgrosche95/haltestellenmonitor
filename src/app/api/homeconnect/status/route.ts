import { NextResponse } from "next/server";
import { hasClient, isConnected } from "@/lib/homeconnect";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Einrichtung prüfen (keine Home-Connect-Abfrage) */
export async function GET() {
  return NextResponse.json({
    storage: Boolean(store()),
    client: hasClient(),
    connected: await isConnected().catch(() => false),
  });
}
