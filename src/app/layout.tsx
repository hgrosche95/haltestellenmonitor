import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/bricolage-grotesque/standard.css";
import "./globals.css";
import "./designs.css";
import "./wohnraum.css";
import "./mobile.css";
import "./silvia.css";
import "./air.css";

export const metadata: Metadata = {
  title: "Haltestellenmonitor",
  description: "Abfahrten, Regen und Termine auf einen Blick",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Abfahrten", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#f5f3ef",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
