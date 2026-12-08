import type { Metadata, Viewport } from "next";
import { Handy } from "./Handy";
import "./handy.css";

export const metadata: Metadata = { title: "Küche", manifest: "/handy.webmanifest" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#e8ddd0" };

/** Handy-Küche: /handy */
export default function Page() {
  return <Handy />;
}
