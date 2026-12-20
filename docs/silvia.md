# Silvia in der Anzeige

Die gemeinsame Komponente `src/app/Silvia.tsx` erscheint im Dashboard des Handys, im Grundriss-Kopf und in der Küchenfußzeile. Für Gerätedaten und Befehle benötigt sie die Android-HaBridge im Heimnetz. Browser ohne Bridge können die manuelle Stoppuhr nutzen. Die Web-App sendet keine Home-Assistant-Zugangsdaten an den Server.

Der Fortschritt rechnet ab Einschalten der Steckdose mit 30 Minuten für einen Kaltstart. Er misst keine Temperatur. Der Startzeitpunkt passt nur, wenn die Maschine dabei eingeschaltet ist. Ein früher ablaufender Abschalttimer bleibt unverändert.

## Entwicklung ohne Heimnetz

`npm ci`, dann `MOCK_DATA=1 npm run dev` in einer Linux-Shell. Im normalen Browser ohne Gerätebrücke `/?ha=mock&smarthome=mock` oder `/kueche?ha=mock` aufrufen. Das Dashboard bei 390 × 844 und 1280 × 800 sowie die Küche bei 962 × 601 testen. Die Beispieldaten simulieren die Bestätigung, keinen echten Timerablauf. Für Offline-Tests `?ha=offline` verwenden. Keine lokalen Zugangsdaten oder APKs in die Entwicklungsumgebung kopieren.

## Home Assistant

- Die Entitäten der lokalen Steckdose und die Namen der Helfer stehen in Silvia.tsx.
- Timer-Helfer `timer.silvia_abschaltung` mit Wiederherstellung und Automation `automation.silvia_abschalttimer` aus dem Beispiel unten.
- Template-Sensor `sensor.silvia_einschaltzeit` ohne Einheit mit diesem Zustand

```jinja
{{ as_timestamp(states.switch.kuche_kaffeemaschine_silvia.last_changed) | int if is_state('switch.kuche_kaffeemaschine_silvia', 'on') else 0 }}
```

Der Zeitstempel beschreibt den Wechsel der Steckdose auf Ein. Nach Neustarts oder Verbindungsabbrüchen kann er neu beginnen. Leistungsdaten können verzögert eintreffen. Der Timer ist eine Komfortfunktion. Bei Ausfall des Servers oder der Verbindung kann die Abschaltung ausbleiben, insbesondere wenn der Timer während eines Ausfalls endet. Kein automatischer Start.

```yaml
alias: Silvia Abschalttimer
description: Nur einen ausdrücklich gestarteten Timer ausführen. Beim Ausschalten die Restzeit verwerfen.
mode: queued
triggers:
  - trigger: event
    event_type: timer.finished
    event_data:
      entity_id: timer.silvia_abschaltung
    id: faellig
  - trigger: state
    entity_id: switch.kuche_kaffeemaschine_silvia
    to: "off"
    id: aus
actions:
  - choose:
      - conditions: "{{ trigger.id == 'faellig' and is_state('switch.kuche_kaffeemaschine_silvia', 'on') }}"
        sequence:
          - action: switch.turn_off
            target:
              entity_id: switch.kuche_kaffeemaschine_silvia
      - conditions: "{{ trigger.id == 'aus' and states('timer.silvia_abschaltung') in ['active','paused'] }}"
        sequence:
          - action: timer.cancel
            target:
              entity_id: timer.silvia_abschaltung
```
