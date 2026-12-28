import { createHmac, timingSafeEqual } from "node:crypto";
import { store } from "@/lib/store";

export const dynamic = "force-dynamic";
const name = "silvia:latest:v1";
const empty = (status: number) => new Response(null, {status});

export async function POST(req: Request) {
  const key = process.env.ACCESS_KEY;
  if (!key) return empty(503);
  const expected = createHmac("sha256", key).update("silvia-write-v1").digest("hex");
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer [a-f0-9]{64}$/.test(auth) ||
      !timingSafeEqual(Buffer.from(auth.slice(7)), Buffer.from(expected))) return empty(401);
  const input = await req.json().catch(()=>null);
  if (!input) return empty(400);
  const {state,watts,since,cycle,log,stamp} = input;
  if (!["on","off","unavailable","unknown"].includes(state) || !Number.isFinite(watts) ||
      ![since,cycle,stamp].every(Number.isSafeInteger) || typeof log!=="string" ||
      log.length>255 || !/^(?:unknown|unavailable|[0-9|,himpx]+)$/.test(log)) return empty(400);
  const db=store();
  if(!db) return empty(503);
  // Concurrent HA triggers can arrive out of order. Never rewind the pump clock.
  await db.eval(`
    local old = redis.call("GET", KEYS[1])
    if not old or cjson.decode(old).stamp < tonumber(ARGV[1]) then
      redis.call("SET", KEYS[1], ARGV[2], "EX", 75)
    end
    return 1`, [name], [stamp, JSON.stringify({state,watts,since,cycle,log,stamp})]);
  return empty(204);
}

export async function GET() {
  if(!process.env.ACCESS_KEY) return empty(503);
  const data = await store()?.get(name);
  return Response.json(data??null,{headers:{"Cache-Control":"private, no-store"}});
}
