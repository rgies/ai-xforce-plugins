# ICS-Kalender

KI-Mitarbeiter lesen abonnierte Kalender über ihre private ICS- bzw. Webcal-Adresse, zum Beispiel einen privaten Kalender, der im Google Kalender nur importiert ist, einen iCloud-Kalender oder einen Outlook-Kalender. Nur lesend; Google ist nicht nötig.

**Aufwand:** etwa 1 Minute je Kalender.

## Voraussetzungen
- AI-XForce mit Plugin-Vertrag 2, Rolle Administrator.
- Die private ICS-Adresse des Kalenders. Sie beginnt mit `https://` oder `webcal://`.

## Installieren
*Einstellungen → Plugins → Verfügbar → ICS-Kalender → Installieren*, Zugriffe bestätigen. Danach *Installiert → Öffnen*.

## Schritt 1 · Adresse holen
- **Google Kalender:** Einstellungen → links den Kalender wählen → *Kalender integrieren* → *Privatadresse im iCal-Format*.
- **Apple iCloud:** Kalender-App → Kalender teilen → *Öffentlicher Kalender* → Adresse kopieren.
- **Outlook / Microsoft 365:** Einstellungen → Kalender → *Freigegebene Kalender* → *Kalender veröffentlichen* → ICS-Link.

Die Adresse ist wie ein Passwort: Wer sie kennt, sieht den Kalender. Nicht weitergeben.

## Schritt 2 · Zuordnen
Auf der Plugin-Seite KI-Mitarbeiter, einen kurzen **Namen** (z. B. „Privat“), die **ICS-Adresse** und die Zeitzone für Termine ohne eigene Zeitzone wählen → *Zuordnen und testen*. Erwartet in der Liste: „… Termine gefunden“.

- Bis zu 10 Kalender je KI-Mitarbeiter; ein Eintrag mit demselben Namen ersetzt die Zuordnung (Adresse neu eintragen).
- Den Namen so wählen, dass er sich von den Kalendern anderer Kalender-Werkzeuge (z. B. Google Kalender) unterscheidet; der KI-Mitarbeiter spricht Kalender über den Namen an.
- Die Adresse wird nach dem Speichern nie wieder angezeigt, nur der Hostname.

**Ändern:** *Bearbeiten* in der Zeile öffnet Name und Zeitzone; *Speichern und testen* prüft gleich mit. *Neue ICS-Adresse* leer lassen, um die gespeicherte zu behalten. Eine neue Adresse wird nur übernommen, wenn sie lesbar ist, sonst bleibt die bisherige. Der KI-Mitarbeiter bleibt, für einen anderen eine neue Zuordnung anlegen. Nennen Aufgaben, Skills oder Personalakten den Kalender beim Namen, sie nach dem Umbenennen anpassen. Den Knopf zeigt das Portal ab 2026-12-29.

## Schritt 3 · Werkzeug freigeben
In der Personalakte des KI-Mitarbeiters unter *Fähigkeiten* **Ics Calendar** freigeben. Lesen braucht keine Freigabe.

## Was das Werkzeug tut
`Ics_Calendar` (Wirkung Lesen): Termine eines Zeitraums (höchstens 31 Tage, ohne Angabe die nächsten 7 Tage). Mit `calendar` ein Kalender, ohne alle zugeordneten. Serientermine, Ausnahmen, verschobene Einzeltermine, ganztägige Termine und Zeitzonen (auch Windows-Namen aus Outlook) werden ausgewertet. Interne Läufe: Titel, Ort, Zeit je Kalender. Läufe aus E-Mails ohne internen Absender: nur belegte Zeiten, zusammengeführt und ohne Kalendernamen. Beschreibung und Teilnehmer nie.

Die Werkzeugbeschreibung weist den KI-Mitarbeiter an, bei Fragen zur Verfügbarkeit alle verfügbaren Kalender-Werkzeuge zu prüfen; mit dem Google-Kalender-Plugin zusammen sieht er so beide.

## Wenn etwas nicht klappt
| Anzeige | Ursache | Lösung |
|---|---|---|
| „Adresse ungültig“ | Nicht `https://`/`webcal://`, IP-Adresse oder interner Hostname | Die öffentliche ICS-Adresse des Anbieters verwenden |
| „Nicht abrufbar (HTTP 404)“ | Adresse falsch oder zurückgesetzt | Adresse beim Anbieter neu kopieren |
| „Adresse leitet weiter“ | Der Anbieter leitet auf eine andere Adresse um | Die endgültige Adresse eintragen (Weiterleitungen folgt das Plugin aus Sicherheitsgründen nicht) |
| „Keine Kalenderdatei (ICS)“ | Adresse zeigt auf eine Webseite statt auf die Datei | Die ICS-/iCal-Adresse verwenden, nicht den Link zur Kalenderansicht |
| Termine fehlen oder sind verschoben | Kalender ohne Zeitzonenangabe | Zeitzone in der Zuordnung setzen |
| Agent meldet „… nicht zugeordnet“ | Name falsch oder Zuordnung fehlt | Namen in der Liste prüfen |

## Daten und Betrieb ohne Portal
- Tabelle *plugin ics-calendar · Links*: je Zeile KI-Mitarbeiter (`memberId`), Name, Adresse (`url`), Hostname, Zeitzone, Ergebnis des letzten Tests.
- Läufe beider Workflows werden nicht gespeichert, weil sie die Adresse tragen. Wer n8n verwaltet, kann die Tabelle sehen.

## Grenzen
- Nur lesend; ICS-Abos lassen sich nicht beschreiben. Termine anlegen geht über das Google-Kalender-Plugin.
- Aktualität wie beim Anbieter: Das Plugin lädt die Datei bei jedem Aufruf frisch, der Anbieter aktualisiert sie aber teils nur alle paar Minuten bis Stunden.
- Die Adresse liegt in einer Plugin-Tabelle, nicht in einem n8n-Credential: n8n kann einem HTTP-Knoten den Zugang nicht je Aufruf wechseln. Schutz sind die feste Anzeige nur des Hostnamens und die nicht gespeicherten Läufe.
- Seltene Serienregeln (`BYSETPOS`, `BYWEEKNO`, `BYYEARDAY`, stündliche Serien) werden nicht ausgewertet; solche Serien erscheinen nur mit ihrem ersten Termin.
