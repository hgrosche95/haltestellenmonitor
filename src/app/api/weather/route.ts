import { NextResponse } from "next/server";
import { fetchWeather } from "@/lib/weather";
import { isMock, mockWeather } from "@/lib/mock";

export const dynamic = "force-dynamic";

export async function GET() {
  if (isMock()) return NextResponse.json(mockWeather());
  try {
    return NextResponse.json(await fetchWeather());
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message ?? e) }, { status: 502 });
  }
}
