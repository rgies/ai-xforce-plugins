# Google Kalender

KI-Mitarbeiter lesen und tragen Termine in einen Google Kalender ein. Zugang über ein Google-Dienstkonto; jede Person gibt ihren Kalender in Google selbst für dessen Adresse frei.

## Einrichten
1. *Einstellungen → Plugins → Verfügbar*: Google Kalender installieren.
2. In der Google Cloud Console ein Projekt wählen, die **Google Calendar API** aktivieren und ein Dienstkonto anlegen (keine Rollen nötig). Unter „Schlüssel“ einen JSON-Schlüssel erzeugen.
3. Auf der Plugin-Seite (*Öffnen*) den Schlüssel hochladen. Er wird bei Google geprüft und nur als n8n-Zugang *Google Calendar Service Account* gespeichert.
4. Im Google Kalender unter *Einstellungen → Kalender → Für bestimmte Personen oder Gruppen freigeben* die angezeigte Dienstkonto-Adresse eintragen: „Änderungen an Terminen vornehmen“ für Lesen und Schreiben, „Alle Termindetails anzeigen“ nur zum Lesen.
5. Auf der Plugin-Seite unter *Kalender zuordnen* den KI-Mitarbeiter und die Kalender-ID wählen (Hauptkalender: die Gmail-Adresse). Der Test zeigt „Lesen und Schreiben“, „Nur Lesen“ oder „Nicht freigegeben“.
6. In der Personalakte des KI-Mitarbeiters unter *Fähigkeiten* die Werkzeuge freigeben.

## Werkzeuge
| Werkzeug | Wirkung | Verhalten |
|---|---|---|
| `Google_Calendar_Read` | Lesen | Termine eines Zeitraums (höchstens 31 Tage). Interne Läufe: Titel, Ort, Zeit. Läufe aus E-Mails ohne internen Absender: nur belegte Zeiten. Beschreibung und Teilnehmer nie. |
| `Google_Calendar_Write` | Intern | Legt einen Termin an, ohne Gäste und ohne Google-Benachrichtigung (`sendUpdates=none`), markiert als von AI-XForce angelegt. Nur mit Schreibfreigabe in Google; Freigabe im Portal nach Autonomiestufe (bei externen Absendern immer). |

## Daten
- Tabelle *Google Calendar Links*: KI-Mitarbeiter (`memberId`) → Kalender-ID, Zugriff, Zeitzone, letzter Test.
- Tabelle *Google Calendar Account*: Adresse und Projekt des Dienstkontos, Ergebnis des letzten Schlüsseltests (kein Schlüssel).
- Zugang *Google Calendar Service Account* (n8n-Credential, Typ Google Service Account).

Ohne Portal: Zugang in n8n pflegen und die Zeilen der beiden Tabellen bearbeiten.

## Grenzen
- Einladungen an Gäste sind mit einem Dienstkonto ohne Google Workspace nicht möglich; geplant als späterer Schritt (Wirkung nach außen).
- Ändern und Löschen von Terminen folgt in 1.1 (nur selbst angelegte Termine).
- Ein neuer Schlüssel ersetzt den alten sofort; lehnt Google ihn ab, zeigt die Seite „Schlüssel ungültig“, bis ein gültiger hochgeladen ist.
