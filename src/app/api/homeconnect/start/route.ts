import { NextResponse } from "next/server";
import { startDeviceLogin } from "@/lib/homeconnect";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    return NextResponse.json(await startDeviceLogin());
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message ?? e) }, { status: 500 });
  }
}
