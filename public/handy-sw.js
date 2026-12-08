// Minimaler Service Worker: macht die Handy-Küche installierbar (Startbildschirm, Teilen-Menü).
// Er speichert nichts zwischen – alles kommt immer frisch vom Server.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
