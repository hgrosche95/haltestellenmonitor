import { NextResponse } from "next/server";
import { getDishwasher, hasClient, HomeConnectNotConnected, isConnected } from "@/lib/homeconnect";
import { isMock } from "@/lib/mock";
import type { DishwasherResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Spülmaschine (Home Connect), Server-Cache 2–10 min */
export async function GET(req: Request) {
  const now = new Date().toISOString();
  if (isMock()) {
    // ?dw=finished|off zum Ausprobieren der anderen Zustände
    const dw = new URL(req.url).searchParams.get("dw");
    const body: DishwasherResponse =
      dw === "finished"
        ? { updatedAt: now, configured: true, connected: true, state: "finished", doneAt: now, hints: ["Salz nachfüllen"] }
        : dw === "off"
          ? { updatedAt: now, configured: true, connected: false, state: "off", hints: [] }
          : { updatedAt: now, configured: true, connected: true, state: "running", program: "Eco 50°", remainingSec: 72 * 60, progress: 64, hints: [] };
    return NextResponse.json(body);
  }
  const off: DishwasherResponse = { updatedAt: now, configured: false, state: "unknown", hints: [] };
  if (!hasClient() || !(await isConnected().catch(() => false))) return NextResponse.json(off);
  try {
    return NextResponse.json(await getDishwasher());
  } catch (e) {
    if (e instanceof HomeConnectNotConnected) return NextResponse.json({ ...off, error: e.message });
    return NextResponse.json({ ...off, configured: true, error: String((e as Error).message ?? e) }, { status: 502 });
  }
}
