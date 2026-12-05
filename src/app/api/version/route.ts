import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Kennung des laufenden Deployments; ändert sie sich, laden die Tablets neu. */
export function GET() {
  const version = process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "dev";
  return NextResponse.json({ version }, { headers: { "Cache-Control": "no-store" } });
}
