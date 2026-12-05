import { NextResponse } from "next/server";
import { pollDeviceLogin } from "@/lib/homeconnect";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    return NextResponse.json({ status: await pollDeviceLogin() });
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message ?? e) }, { status: 500 });
  }
}
