import type { Metadata, Viewport } from "next";
import "@fontsource/vt323/400.css";
import "./globals.css";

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
  themeColor: "#050505",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
