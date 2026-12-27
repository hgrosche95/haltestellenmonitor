# Android-App (Tablet) mit Google Home

Die App im Ordner `android/` zeigt die Anzeige im Vollbild und ersetzt damit
Fully Kiosk. Dazu steuert sie über die **Google Home APIs** die Lampen und
Steckdosen, die schon in der Google-Home-App eingerichtet sind (LSC, Lepro,
IKEA Trådfri …).

Die App ist für den Eigengebrauch gedacht. Eine Registrierung in der Google
Home Developer Console und eine Veröffentlichung im Play Store sind nicht
nötig. Man braucht nur ein Google-Cloud-Projekt mit OAuth-Client, in dem das
eigene Konto als Testnutzer eingetragen ist.

Was die App kann:

- Vollbild ohne Systemleisten; der Bildschirm bleibt an
- Start nach dem Einschalten des Tablets
- Nachtmodus: Die Seite dunkelt den Bildschirm über `window.Kiosk.setDimmed()` ab
- Bei fehlendem Netz versucht sie alle 30 s neu zu laden
- Karte „Licht & Steckdosen“: **Tippen** schaltet an oder aus, **lange
  drücken** öffnet bei dimmbaren Lampen die Helligkeit
- Welche Geräte erscheinen, steht in `src/config.ts` → `SMART_HOME`
  (Namen wie in Google Home; leer heißt die ersten 3)

## 1. Voraussetzungen

- Android Studio (aktuelle Version) auf dem PC
- Tab S8 mit dem Google-Konto, in dessen Google Home die Geräte liegen
- USB-Kabel oder WLAN-Debugging
- Auf dem Tablet: Entwickleroptionen und USB-Debugging aktivieren
  (Einstellungen → Telefoninfo → Softwareinformationen → 7× auf
  „Buildnummer“ tippen)

## 2. Home-APIs-SDK herunterladen

Das SDK liegt nicht im normalen Google-Maven-Repo.

1. Melde dich auf <https://developers.home.google.com/apis/android/sdk> mit
   deinem Google-Konto an.
2. Lade das Android-SDK-Archiv herunter.
3. Entpacke den darin enthaltenen Ordner `com` nach `~/.m2/repository/`.
   - Windows: `C:\Users\<Name>\.m2\repository\com\...`
   - Danach gibt es `~/.m2/repository/com/google/android/gms/play-services-home/<Version>/`.
4. Prüfe die Versionsnummer im Ordnernamen. Weicht sie von `17.12.0` ab, passe
   sie in `android/app/build.gradle.kts` an (beide Zeilen `play-services-home…`).

## 3. Projekt öffnen und Adresse eintragen

1. Öffne in Android Studio **File → Open** und wähle den Ordner `android/` des Repos.
2. Kopiere `android/local.properties.example` nach `android/local.properties`
   und trage die Adresse mit deinem Zugangsschlüssel ein:
   ```
   MONITOR_URL=https://haltestellenmonitorapp.vercel.app/?key=DEIN-PASSWORT
   ```
   `local.properties` wird nicht eingecheckt.
3. Warte den Gradle-Sync ab.
4. Starte die App einmal mit **Run** auf dem Tablet. So entsteht der
   Debug-Schlüssel; „Zugriff erlauben“ funktioniert erst nach Schritt 4.

## 4. Google Cloud: OAuth einrichten (einmalig)

1. **SHA-1 des Debug-Schlüssels holen:** In Android Studio im Gradle-Fenster
   **app → Tasks → android → signingReport** ausführen und den Wert bei `SHA1:`
   kopieren. Falls die Tasks fehlen: Settings → Experimental → „Configure all
   Gradle tasks during Gradle Sync“ aktivieren.
   Alternativ im Terminal unter `android/`: `./gradlew signingReport`.
2. Öffne <https://console.cloud.google.com/>, lege ein neues Projekt an
   (z. B. „Haltestellenmonitor“) und wähle es aus.
3. Unter **APIs & Dienste → OAuth-Zustimmungsbildschirm**:
   - Nutzertyp **Extern** wählen
   - App-Name und deine E-Mail eintragen
   - Bereiche (Scopes) **nicht** hinzufügen
   - Unter **Zielgruppe / Testnutzer** das Google-Konto eintragen, mit dem
     Google Home läuft (ggf. auch das deiner Freundin)
   - Den Status auf **Test** lassen, nicht veröffentlichen
4. Unter **APIs & Dienste → Anmeldedaten → Anmeldedaten erstellen →
   OAuth-Client-ID**:
   - Typ: **Android**
   - Paketname: `de.hgrosche.haltestellenmonitor`
   - SHA-1: der Wert aus Schritt 1
   - Speichern. Eine Client-ID musst du nirgends eintragen, die Zuordnung läuft
     über Paketname und SHA-1.

Wenn du die App später von einem anderen PC aus baust, hat dieser einen
anderen Debug-Schlüssel. Trage dann dessen SHA-1 zusätzlich als weiteren
Android-Client ein.

## 5. Auf dem Tablet

1. Starte die App erneut mit **Run**.
2. Beim ersten Start öffnet sich die Einstellung **„Über anderen Apps
   einblenden“**. Erlaube sie, damit die App nach einem Neustart selbst startet.
3. Tippe in der Karte „Licht & Steckdosen“ auf **„Zugriff auf Google Home
   erlauben“**, wähle Konto und Zuhause und bestätige die Geräte.
4. Danach erscheinen die Geräte. Wenn dort „Keine Lampen oder Steckdosen
   gefunden“ steht, unterstützt Google bei diesen Cloud-Geräten den Zugriff
   noch nicht. Gib mir dann Bescheid, dann schauen wir uns die Logs an
   (Logcat-Filter `SmartHome`).
5. Fully Kiosk kann danach weg. Optional unter **Einstellungen → Akku** die
   App auf „Nicht eingeschränkt“ stellen.

**Raus aus der Anzeige:** vom Rand wischen (die Systemleisten kommen kurz
zurück) und dann den Home-Knopf drücken.

## Home Assistant (optional)

Die App kann Geräte zusätzlich über Home Assistant im Heimnetz steuern. Das
geht meist direkt im Heimnetz und ist schneller als der Weg über Google. Welche
Geräte das sind, steht in `src/config.ts` → `HOME_ASSISTANT`: alle Lampen
(`allLights`), die Lautsprecher (`speakers`) und Steckdosen (`plugs`). Gibt es
eine Geräteart in Home Assistant, ersetzt sie dieselbe Art aus Google Home. Ist
Home Assistant nicht erreichbar, steuert die App wieder über Google Home.

1. In Home Assistant links unten auf dein **Profil** → Reiter **Sicherheit** →
   **Langlebige Zugangs-Token** → **Token erstellen** (Name z. B. „Wandtablet“).
   Das Token wird nur einmal angezeigt.
2. In `android/local.properties` eintragen:
   ```
   HA_URL=http://192.168.178.127
   HA_TOKEN=<das Token>
   ```
3. App neu bauen und starten (**Run**).

Die App hält die Verbindung selbst, nicht die Webseite: Die Anzeige läuft über
HTTPS, Home Assistant lokal nur über HTTP. Ändert sich die Adresse von Home
Assistant, auch `android/app/src/main/res/xml/network_security_config.xml`
anpassen. Fehlersuche: Logcat-Filter `HomeAssistant`.

## Ohne Tablet ausprobieren

Die Karte lässt sich im Browser mit Beispielgeräten ansehen:
`https://haltestellenmonitorapp.vercel.app/?smarthome=mock`
(lokal `MOCK_DATA=1 npm run dev`, dann `/?smarthome=mock`).
Home Assistant mit Beispielwerten: zusätzlich `&ha=mock`.

## Schnittstelle Seite ↔ App

| Seite ruft auf | Wirkung |
|---|---|
| `HomeBridge.getState()` | JSON `{status, devices[], error}` |
| `HomeBridge.requestAccess()` | Google-Dialog „Zugriff erlauben“ |
| `HomeBridge.setOn(id, bool)` | an/aus |
| `HomeBridge.setLevel(id, 1–100)` | Helligkeit in Prozent |
| `Kiosk.setDimmed(bool)` | Nachtmodus abdunkeln |
| `Kiosk.reload()` | Seite neu laden |
| `HaBridge.getState()` | JSON `{status, entities: {id: {s, a}}, error}` |
| `HaBridge.callService(domain, service, json)` | Dienst in Home Assistant aufrufen |

Zustandsänderungen schickt die App als Browser-Event `smarthome`
(`event.detail` = Zustand), Home Assistant als Event `homeassistant`
(höchstens einmal pro Sekunde).

## Heizung und Raumklima

Bei aktiver HaBridge laufen Sollwerte, Ein und Aus einschließlich „Alle aus“ lokal über die vier Matter-Thermostate. Die App wartet auf deren Rückmeldung. Nach erneutem Koppeln die Zuordnung in `src/app/heating.ts` prüfen. Für die Küche dort nach dem Anlernen den Präfix des IKEA-Sensors ergänzen.

Fehlt die IKEA-Temperatur, zeigt die App die Temperatur und Feuchte des Heizkörpers mit dem Hinweis tado. Bei fehlender IKEA-Feuchte bleibt das Feld leer. Bei einer Raumkorrektur zeigt die App das ursprüngliche Ziel aus dem Regelwert-Helfer, solange der korrigierte Sollwert mit dem Thermostat übereinstimmt.

„Zeitplan“ verwendet die tado-Cloud. Der Einzelraum muss dort unter gleichem Namen verfügbar sein. Ohne aktive HaBridge bleibt die bisherige Cloud-Steuerung verfügbar, soweit tado die Räume liefert. Die Matter-Thermostate melden derzeit keine Heizleistung, Fenstererkennung oder Zeitplanaktivität. „Aktiv“ bedeutet eingeschalteter Heizmodus.

Test mit `?ha=mock` im Browser. Im Wohnzimmer sind 21 °C als Raumziel und 22,5 °C als korrigierter Thermostatwert hinterlegt.

## Raumluft im Wohnzimmer

Bei vorhandenen ALPSTUGA-Entitäten erscheint die Karte auf dem Handy und im Grundriss. Der Display-Schalter schaltet nur die Anzeige am Sensor. Für die Farben gilt die vom Gerät gemeldete Luftqualität. Ab 1.000 ppm CO₂ erscheint zusätzlich ein Lüftungshinweis, über 2.000 ppm eine rote Warnung ([UBA-Leitwerte](https://www.umweltbundesamt.de/system/files/medien/4031/bilder/dateien/hygienische_leitwerte_0.pdf)).

Die Android-Brücke stellt mit `requestAirHistory()` eine feste lokale Anfrage an den Home-Assistant-Recorder. Sie liefert das Ereignis `airhistory` mit dem Ende des Zeitfensters und den Messreihen für CO₂ und PM2,5. Jeder Punkt enthält Unixzeit in Millisekunden und Messwert oder null. Bei geöffneter Ansicht werden die Daten minütlich aktualisiert. Nicht verfügbare Zeitabschnitte bleiben leer. Ältere APKs unterstützen nur die aktuellen Werte. Die mock-Ansicht verwendet Beispieldaten.
