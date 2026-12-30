# Silvia in der Anzeige

Die gemeinsame Komponente `src/app/Silvia.tsx` erscheint im Dashboard des Handys, im Grundriss-Kopf und in der Küchenfußzeile. Für Gerätedaten und Befehle benötigt sie die Android-HaBridge im Heimnetz. Browser ohne Bridge können die manuelle Stoppuhr nutzen. Die Web-App sendet keine Home-Assistant-Zugangsdaten an den Server.

Der Fortschritt rechnet ab Einschalten der Steckdose mit 20 Minuten für einen Kaltstart. Er misst keine Temperatur. Der Startzeitpunkt passt nur, wenn die Maschine dabei eingeschaltet ist. Ein früher ablaufender Abschalttimer bleibt unverändert.

## Heizzyklus und Pumpenzeit

In Home Assistant zwei Template-Sensoren ohne Einheit in dieser Reihenfolge erstellen. Der Verlauf hält die letzten 18 Zustandswechsel (h Heizung, p Pumpe, m Zwischenwert, i Leerlauf, x aus oder unklar) mit Unixzeit und Tageszählern. Neustarts oder mehr als 18 Wechsel können den sichtbaren Verlauf verkürzen. Keine rückwirkende Erfassung. Erst das Ende eines Pumpensignals zählt. 1–8 Sekunden gelten als vermuteter Leerbezug, 15–45 als Kaffee, alle übrigen und abgebrochene als unklar. Die drei Zähler im dritten Feld sind durch Kommas getrennt. Die persönliche Startkorrektur beeinflusst nur die Anzeige. Der erste gemeldete Pumpenwert bestimmt den Start, die Zeit bis zur ersten Meldung bleibt unbekannt. Gleichzeitiges Heizen kann Pumpenläufe verdecken oder verkürzt erscheinen lassen.

### Silvia Verlauf

```jinja
{# Statuswechsel mit Unixsekunden, Tageszähler ab Einrichtung #}
{% set day = now().strftime('%Y%m%d') %}
{% set prev = (this.state if this is defined else '').split('|') %}
{% set same = prev|length == 4 and prev[0] == day %}
{% set log = prev[3].split(',') if prev|length == 4 else [] %}
{% set w = states('sensor.kuche_kaffeemaschine_silvia_leistung')|float(-1) %}
{% set sw = states('switch.kuche_kaffeemaschine_silvia') %}
{% set ma = states('sensor.kuche_kaffeemaschine_silvia_stromstarke')|float(-1) %}
{% set prevkind = log[-1][-1:] if log else '' %}
{% set t = as_timestamp(now())|int %}
{% set switch = states.switch.kuche_kaffeemaschine_silvia %}
{% set armed = sw == 'on' and t - as_timestamp(switch.last_changed) >= 10 %}
{% set combined = 1080 <= w <= 1180 and 4750 <= ma <= 5150 %}
{% set pumping = armed and (30 <= w <= 80 or combined or (prevkind == 'p' and 1075 <= w <= 1180 and (ma >= 4700 or w > 1090))) %}
{% set kind = 'x' if sw != 'on' or w < 0 else 'p' if pumping else 'h' if 800 <= w <= 1180 else 'i' if w < 10 or (not armed and w <= 80) else 'm' if w < 800 else 'x' %}
{% set counts = prev[2].split(',') if same else [] %}
{% set heats = prev[1]|int(0) if same else 0 %}
{% set shots = counts[0]|int(0) if counts|length == 3 else 0 %}
{% set flushes = counts[1]|int(0) if counts|length == 3 else 0 %}
{% set other = counts[2]|int(0) if counts|length == 3 else 0 %}
{# Bei kurzer Heizlücke den vorläufigen Abschluss wieder zurücknehmen. #}
{% if same and kind == 'p' and prevkind == 'h' and log|length >= 2 and log[-2][-1:] == 'p' and t - log[-1][:-1]|int <= 6 %}
  {% set duration = log[-1][:-1]|int - log[-2][:-1]|int %}
  {% if 1 <= duration <= 8 %}
    {% set flushes = [0,flushes-1]|max %}
  {% elif 15 <= duration <= 45 %}
    {% set shots = [0,shots-1]|max %}
  {% else %}
    {% set other = [0,other-1]|max %}
  {% endif %}
  {% set heats = [0,heats-1]|max %}
  {% set log = log[:-1] %}
  {% set prevkind = 'p' %}
{% endif %}
{% set change = prevkind != kind %}
{% set entries = (log + ([t|string ~ kind] if change else []))[-18:] %}
{% if change and prevkind == 'p' %}
  {% set seconds = t - log[-1][:-1]|int(0) %}
  {% if sw != 'on' or w < 0 %}
    {% set other = other + 1 %}
  {% elif 1 <= seconds <= 8 %}
    {% set flushes = flushes + 1 %}
  {% elif 15 <= seconds <= 45 %}
    {% set shots = shots + 1 %}
  {% else %}
    {% set other = other + 1 %}
  {% endif %}
{% endif %}
{{ day }}|{{ heats + (1 if change and kind == 'h' else 0) }}|{{ shots }},{{ flushes }},{{ other }}|{{ entries|join(',') }}
```

### Silvia Heizzyklus

```jinja
{% set log = states('sensor.silvia_verlauf').split('|')[-1].split(',') %}
{% set last = log[-1] %}
{% set mid = log|length >= 3 and log[-2][-1:] == 'm' %}
{% set heat = log[-3 if mid else -2] if log|length >= 2 else '' %}
{% set start = heat[:-1]|int(0) %}
{% set stop = last[:-1]|int(0) %}
{% set edge = log[-2][:-1]|int(0) if mid else stop %}
{% if last[-1:] == 'h' %}
  {{ -stop }}
{% elif last[-1:] == 'i' and heat[-1:] == 'h' and 30 <= stop-start <= 90 and 0 <= stop-edge <= 15 %}
  {{ edge }}
{% else %}
  0
{% endif %}
```

Nach 20 Minuten Vorwärmen zählt das letzte passende Heizende seit dem Einschalten. Bei erkanntem Leerbezug und laufender Heizung wird zunächst mit 60 Sekunden Heizdauer gerechnet. Maßgeblich für Grün ist das erkannte Heizende. Die 30 Sekunden Bezugsfenster ab 30, 60 oder 90 Sekunden Wartezeit sind eine Schätzung, nach Dampfbezug nicht verwenden. Die Küche öffnet den Assistenten einmal je Einschaltzeit, wenn die Rezeptliste 30 Sekunden unberührt ist und kein Timer läuft oder pausiert. Ein klingelnder Timer hat Vorrang.

## Wochenplan

Die Helfer `input_boolean.silvia_wochenplan` (anfangs aus) und `input_datetime.silvia_zielzeit` (nur Zeit, zunächst 08:00) speichern den Plan zentral. Die [Automation](silvia-wochenplan.json) mit der Entity-ID `automation.silvia_wochenplan` läuft auf dem Futro. Montag bis Freitag beziehen sich auf die Zielzeit in Home Assistant. Sie stellt vor dem Einschalten den vorhandenen Abschalttimer auf 45 Minuten. Änderungen am Plan beenden keinen laufenden Bezug und schalten die Steckdose nicht aus.

Nur unter Aufsicht nutzen. Der Plan prüft weder Wasserstand noch die mechanischen Schalter. Der Abschalttimer ist keine ausfallsichere Abschaltung.

## Entwicklung ohne Heimnetz

`npm ci`, dann `MOCK_DATA=1 npm run dev` in einer Linux-Shell. Im normalen Browser ohne Gerätebrücke `/?ha=mock&smarthome=mock` oder `/kueche?ha=mock` aufrufen. Das Dashboard bei 390 × 844 und 1280 × 800 sowie die Küche bei 962 × 601 testen. Die Beispieldaten simulieren die Bestätigung, keinen echten Timerablauf. Für Offline-Tests `?ha=offline` verwenden. Keine lokalen Zugangsdaten oder APKs in die Entwicklungsumgebung kopieren.

## Home Assistant

- Die Entitäten der lokalen Steckdose und die Namen der Helfer stehen in Silvia.tsx.
- Timer-Helfer `timer.silvia_abschaltung` mit Wiederherstellung und Automation `automation.silvia_abschalttimer` aus dem Beispiel unten.
- Template-Sensor `sensor.silvia_einschaltzeit` ohne Einheit mit diesem Zustand

```jinja
{{ as_timestamp(states.switch.kuche_kaffeemaschine_silvia.last_changed) | int if is_state('switch.kuche_kaffeemaschine_silvia', 'on') else 0 }}
```

Der Zeitstempel beschreibt den Wechsel der Steckdose auf Ein. Nach Neustarts oder Verbindungsabbrüchen kann er neu beginnen. Leistungsdaten können verzögert eintreffen. Der Timer ist eine Komfortfunktion. Bei Ausfall des Servers oder der Verbindung kann die Abschaltung ausbleiben, insbesondere wenn der Timer während eines Ausfalls endet.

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

## Fully Kiosk

Ohne Android-Brücke fragt nur die Küchenansicht den letzten Stand bei /api/silvia ab. Schalten und Wochenplan bleiben lokal in der Android-App. Die Anzeige benötigt den normalen App-Zugang. Bei laufender Maschine aktualisiert Home Assistant den Stand bei Phasenwechseln und alle 30 Sekunden, die Küche liest ihn etwa jede Sekunde. Bei ausgeschalteter Maschine verfällt der Stand. Keine HA-Zugangsdaten an Vercel senden.

REST-Befehl in configuration.yaml. SECRET durch den hexadezimalen HMAC-SHA256 über silvia-write-v1 mit ACCESS_KEY als Schlüssel ersetzen. Bei Schlüsselwechsel neu einrichten. Siehe silvia-anzeige.json für die Automation.

```yaml
rest_command:
  silvia_anzeige:
    url: "https://haltestellenmonitorapp.vercel.app/api/silvia"
    method: POST
    headers:
      authorization: "Bearer SECRET"
    content_type: "application/json"
    timeout: 8
    payload: >-
      {{ dict(
        state=states('switch.kuche_kaffeemaschine_silvia'),
        watts=states('sensor.kuche_kaffeemaschine_silvia_leistung')|float(-1),
        since=states('sensor.silvia_einschaltzeit')|int(0),
        cycle=states('sensor.silvia_heizzyklus')|int(0),
        log=states('sensor.silvia_verlauf'),
        stamp=(as_timestamp(now())*1000)|int
      ) | to_json }}
```

Der kombinierte Start ist eine Schätzung aus Strom und Leistung dieser Steckdose. Bei gleichzeitigem Heizen kann er ausbleiben oder falsch auslösen. Korrektur 0–8 Sekunden pro Gerät. Die Prognose im Leerlauf nutzt 14 Minuten Heizpause und 45 Sekunden Heizen aus dem Verlauf vom 28.12. Sie wird durch tatsächliche Signale ersetzt. Nach Dampfbezug und bei anderen Lasten nicht als Temperaturmessung verwenden.

Die ersten 10 Sekunden nach Einschalten zählen keine Pumpensignale. Heizlücken bis 6 Sekunden zwischen Pumpensignalen werden zusammengeführt. Automatische Zeiten bleiben Schätzungen. Die Startkorrektur beträgt in der Küche einmalig 5 Sekunden zusätzlich zum alten Wert, auf dem Handy standardmäßig 5 Sekunden (vorherige +3 werden auf +5 angepasst). Manuelle Zeiten bleiben unverändert.
