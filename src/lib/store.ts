import { Redis } from "@upstash/redis";

/**
 * Kleiner Key-Value-Speicher (Upstash Redis über die Vercel-Integration).
 * Vercel setzt je nach Integration KV_REST_API_* oder UPSTASH_REDIS_REST_*.
 */
let client: Redis | null | undefined;

export function store(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  client = url && token ? new Redis({ url, token }) : null;
  return client;
}
