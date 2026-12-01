import { NextResponse } from "next/server";
import { fetchCalendar } from "@/lib/calendar";
import { isMock, mockCalendar } from "@/lib/mock";

export const dynamic = "force-dynamic";

export async function GET() {
  if (isMock()) return NextResponse.json(mockCalendar());
  try {
    return NextResponse.json(await fetchCalendar());
  } catch (e) {
    return NextResponse.json(
      { updatedAt: new Date().toISOString(), configured: true, events: [], error: String((e as Error).message ?? e) },
      { status: 502 },
    );
  }
}
