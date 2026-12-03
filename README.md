# Haltestellenmonitor

Digitale Haltestellenanzeige für ein Wand-Tablet: Echtzeit-Abfahrten (VRR/Rheinbahn) mit Verspätungen, Regenwahrscheinlichkeit und Termine aus Google Calendar – im LED-Look.

![Standardansicht](docs/mockup-tablet.png)

<details><summary>Erweiterte Ansicht</summary>

![Erweiterte Ansicht](docs/mockup-erweitert.png)
</details>

## Features

- **Abfahrten** von beliebig vielen Haltestellen über die EFA-Schnittstelle des VRR, inkl. Verspätung (`+3`), Ausfällen und Countdown.
- **Fußweg** pro Haltestelle (`walkMinutes`): groß „los in X min“ neben der Abfahrtszeit; Verbindungen, die man nicht mehr schafft, werden ausgeblendet. `≈` heißt: keine Echtzeitdaten, nur Fahrplan.
- **Filter** pro Haltestelle: nach Linie (`lines`), Richtung über den Steig/das Gleis (`platforms`) und Fahrtziel (`destinations`). `via`/`notVia` (Fahrt hält danach noch an …) greifen nur, wenn der VRR die weiteren Halte mitliefert – das tut er derzeit nicht.
- **Standard- und erweiterte Ansicht:** Haltestellen mit `extended: true` erscheinen erst per Button; die Ansicht springt nach 90 s automatisch zurück.
- **Zeitabhängige Richtung** (`timeRules`): z. B. 701 vor 8 Uhr Richtung Rath, danach Richtung Vennhauser Allee.
- **Nachtmodus** (`SLEEP` in der Config): ab 20:00 schwarz, Mo–Fr ab 6:30 und Sa/So ab 8:00 wieder an. Antippen zeigt die Anzeige für 60 s (wahlweise Doppeltipp: `tapsToWake: 2`). Im Nachtmodus werden keine Daten abgefragt.
- **Wetter** über [Open-Meteo](https://open-meteo.com) (kostenlos, kein Key): Temperatur, Regenwahrscheinlichkeit der nächsten 12 h als Balken, Schirm-Hinweis ab 50 %.
- **Termine** aus einer oder mehreren privaten iCal-Adressen (heute + morgen, inkl. Serienterminen).
- **Störungsmeldungen** als Laufschrift.
- Robust für Dauerbetrieb: behält bei Netzfehlern die letzten Daten, zeigt „Keine Verbindung seit …“, lädt sich alle 6 h neu.

## Setup

```bash
npm install
cp .env.example .env.local   # ICAL_URLS eintragen
npm run dev                  # http://localhost:3000
```

Ohne Netz / zum Gestalten: `MOCK_DATA=1 npm run dev` zeigt Beispieldaten.

### Haltestellen einstellen

Alles in [`src/config.ts`](src/config.ts). Zum Prüfen der Filter:

- `GET /api/departures?debug=1` – zeigt zusätzlich die **ungefilterte** Abfahrtsliste und die gefundene Haltestelle (die Zahl in Klammern ist der Steig für `platforms`)
- `GET /api/stopfinder?q=Düsseldorf Münsterplatz` – liefert Haltestellen-IDs; falls die Namenssuche die falsche Haltestelle trifft, die ID als `stopId` in die Config eintragen

### Google Kalender

Google Calendar → Einstellungen → Kalender auswählen → **„Privatadresse im iCal-Format“** kopieren und als `ICAL_URLS` setzen (mehrere mit Komma). Die Adresse ist wie ein Passwort: nur in `.env.local` bzw. den Vercel-Umgebungsvariablen, nie im Repo.

## Deployment

**Vercel:** Repo importieren, `ICAL_URLS` als Environment Variable setzen, fertig.

**Selbst gehostet (Pi/Server):** `npm run build && npm start` (Port 3000), oder per Docker mit einem Node-22-Image.

## Android-App mit Google Home (Lampen & Steckdosen)

Statt Fully Kiosk gibt es unter `android/` eine eigene App: Vollbild, Start nach dem Einschalten, und sie steuert die Geräte aus Google Home. Einrichtung: [docs/android-app.md](docs/android-app.md).

## Tablet (Fully Kiosk Browser)

1. Fully Kiosk Browser installieren (Fire-Tablets: APK von fully-kiosk.com)
2. Start-URL = deine Deployment-URL
3. Empfohlen: *Web Content Settings → Enable Fullscreen*, *Device Management → Keep Screen On*, *Screen Off Timer / Schedule* für die Nacht, *Reload on Network Reconnect*
4. Für echtes Abdunkeln im Nachtmodus: *Advanced Web Settings → Enable JavaScript Interface* aktivieren – dann setzt die App die Display-Helligkeit nachts auf 0 (ohne das bleibt nur ein schwarzes Bild bei eingeschalteter Hintergrundbeleuchtung)
5. Gegen Akku-Aufblähen: Smarte Steckdose mit Ladezeitplan bzw. Akkuschutz (Samsung) aktivieren

## Hinweis zur Datenquelle

Die EFA-Schnittstelle (`efa.vrr.de`) ist öffentlich nutzbar, aber nicht offiziell dokumentiert. Bitte moderat abfragen (Standard: alle 30 s). Feldnamen werden defensiv gelesen; falls sich das Format ändert, ist `src/lib/efa.ts` die einzige Stelle zum Anpassen.

## tado X (Raumklima)

1. **Speicher anlegen:** Vercel → Projekt → *Storage* → *Create Database* → **Upstash for Redis** (kostenloser Plan) → mit dem Projekt verbinden. Vercel setzt die Umgebungsvariablen automatisch.
2. **Zugangsschutz:** Unter *Settings → Environment Variables* `ACCESS_KEY` mit einem eigenen geheimen Wert anlegen, dann neu deployen.
3. **Verbinden:** `https://<deine-app>/setup/tado?key=<ACCESS_KEY>` öffnen → „Mit tado verbinden“ → Code auf der tado-Seite bestätigen.
4. **Tablet:** Monitor einmalig mit `?key=<ACCESS_KEY>` öffnen – danach merkt sich das Gerät den Zugang.

Räume und Abfrage-Budget stehen in `src/config.ts` (`TADO`). Die Raumdaten werden auf dem Server 15 min zwischengespeichert; zusätzlich gilt ein Tageslimit von 80 Abfragen (tado erlaubt ohne Abo 100). Prüfen: `/api/tado/status` bzw. `/api/tado/status?test=1` (kostet eine Abfrage).

## Küchenleiste (`/kueche`)

Ansicht für ein breites Display (z. B. 12,3" 1920×720) in der Küche:
2 Timer mit Schnellwahl, Rezepte Schritt für Schritt (Zeitangaben wie „20 Minuten“
lassen sich direkt als Timer starten), Uhr, nächste 701 und Musiksteuerung (in der App).

Rezepte: „Neues Rezept“ → Link einer Rezeptseite einfügen (liest schema.org-Rezepte,
z. B. Chefkoch) oder selbst eintippen. Gespeichert in Upstash Redis (`recipes:v1`).
API: `GET/POST/DELETE /api/recipes`, `POST /api/recipes/import {url}`.
