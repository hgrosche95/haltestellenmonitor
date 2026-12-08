import type { Metadata, Viewport } from "next";
import { Handy } from "../Handy";
import "../handy.css";

export const metadata: Metadata = { title: "Küche", manifest: "/handy.webmanifest" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#e8ddd0" };

/** Ziel des Android-Teilen-Menüs (share_target im handy.webmanifest) */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  return <Handy shared={{ title: one(p.title), text: one(p.text), url: one(p.url) }} />;
}
