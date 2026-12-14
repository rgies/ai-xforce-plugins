# Google Kalender

KI-Mitarbeiter lesen Termine und tragen neue in einen Google Kalender ein. Der Zugang läuft über ein **Google-Dienstkonto**: ein technisches Google-Konto deiner Installation. Jede Person gibt ihren Kalender in Google selbst für dieses Konto frei; AI-XForce sieht nur Kalender, die so freigegeben sind.

**Aufwand:** einmal pro Installation etwa 5 Minuten (Schritt 1), danach pro Kalender etwa 1 Minute (Schritt 2 und 3).

## Voraussetzungen
- AI-XForce mit Plugin-Unterstützung, Rolle Administrator.
- Ein Google-Konto für die Google Cloud Console. Kosten entstehen für die Calendar API nicht.
- Für jeden Kalender: Zugriff auf dessen Einstellungen (Inhaber oder „Änderungen vornehmen und Freigabe verwalten“).

## Installieren
*Einstellungen → Plugins → Verfügbar → Google Kalender → Installieren*, Zugriffe bestätigen. Danach *Installiert → Öffnen*. Die Plugin-Seite führt durch die folgenden Schritte und verlinkt direkt die richtigen Google-Seiten.

## Schritt 1 · Schlüssel des Dienstkontos (einmalig)
1. [Google Cloud Console](https://console.cloud.google.com/) öffnen und oben ein Projekt wählen oder anlegen (z. B. „ai-xforce“).
2. [Google Calendar API aktivieren](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) → *Aktivieren*.
3. [Dienstkonto anlegen](https://console.cloud.google.com/iam-admin/serviceaccounts/create): Name z. B. „ai-xforce-kalender“, Rollen und Zugriff überspringen, *Fertig*.
4. Das Dienstkonto in der Liste öffnen → Reiter *Schlüssel* → *Schlüssel hinzufügen* → *Neuen Schlüssel erstellen* → *JSON* → *Erstellen*. Die Datei wird heruntergeladen.
5. Auf der Plugin-Seite bei *Schritt 1* die Datei wählen → *Prüfen und speichern*. Erwartet: Schlüssel „gültig“ und die *Adresse zum Freigeben*.
6. Die heruntergeladene Datei löschen. Der Schlüssel liegt danach nur noch als n8n-Zugang *Google Calendar Service Account* vor.

Die Hinweise der Cloud Console zu Dienstkontoschlüsseln sind allgemein: Google deaktiviert einen Schlüssel automatisch, wenn er öffentlich auftaucht. Deshalb die Datei nie weitergeben.

## Schritt 2 · Kalender freigeben und zuordnen (je Kalender)
1. [Google-Kalender-Einstellungen](https://calendar.google.com/calendar/u/0/r/settings) öffnen → links unter *Einstellungen für meine Kalender* den Kalender wählen.
2. *Geteilt mit* → *Personen und Gruppen hinzufügen* → die Adresse des Dienstkontos einfügen (auf der Plugin-Seite *Kopieren*).
3. Berechtigung wählen und *Senden*:
   - **Änderungen an Terminen vornehmen** – Lesen und Eintragen.
   - **Alle Termindetails anzeigen** – nur Lesen.
   Dass Google die Adresse nicht benachrichtigen kann, ist normal.
4. Auf der Plugin-Seite bei *Schritt 2* den KI-Mitarbeiter und die **Kalender-ID** wählen → *Zuordnen und testen*. Die ID des Hauptkalenders ist die Adresse des Google-Kontos (z. B. `name@gmail.com`); bei weiteren Kalendern steht sie in deren Einstellungen unter *Kalender integrieren*.
5. Erwartet in der Liste: **Lesen und Schreiben** (bzw. **Nur Lesen**). Google braucht manchmal eine Minute, bis eine neue Freigabe wirkt; dann *Testen* erneut klicken.

Jeder KI-Mitarbeiter nutzt genau einen Kalender; eine neue Zuordnung ersetzt die alte.

## Schritt 3 · Werkzeuge freigeben
In der Personalakte des KI-Mitarbeiters unter *Fähigkeiten* **Google Calendar Read** und **Google Calendar Write** freigeben. Ob Termine ohne Rückfrage eingetragen werden, bestimmt seine Autonomiestufe; bei Läufen aus E-Mails externer Absender fragt AI-XForce immer nach.

## Was die Werkzeuge tun
| Werkzeug | Wirkung | Verhalten |
|---|---|---|
| `Google_Calendar_Read` | Lesen | Termine eines Zeitraums (höchstens 31 Tage). Interne Läufe: Titel, Ort, Zeit. Läufe aus E-Mails ohne internen Absender: nur belegte Zeiten. Beschreibung und Teilnehmer nie. |
| `Google_Calendar_Write` | Intern | Legt einen Termin an, ohne Gäste und ohne Benachrichtigung durch Google, markiert als von AI-XForce angelegt. Nur mit Schreibfreigabe in Google. |

## Wenn etwas nicht klappt
| Anzeige | Ursache | Lösung |
|---|---|---|
| Schlüssel „Das ist kein Schlüssel eines Google-Dienstkontos“ | Falsche Datei, z. B. OAuth-Client statt Dienstkonto | In Schritt 1.4 den Schlüssel am **Dienstkonto** erzeugen, Typ JSON |
| „Calendar API im Google-Cloud-Projekt nicht aktiviert“ | Schritt 1.2 fehlt oder anderes Projekt gewählt | API im Projekt des Dienstkontos aktivieren, Schlüssel erneut prüfen |
| „Google lehnt den Schlüssel ab“ | Schlüssel gelöscht oder deaktiviert | Neuen Schlüssel erzeugen und hochladen |
| Cloud Console: Schlüsselerstellung deaktiviert | Organisationsrichtlinie `iam.disableServiceAccountKeyCreation` (nur Google-Workspace-Organisationen) | Admin der Organisation fragen oder ein Projekt ohne diese Richtlinie nutzen |
| „Nicht freigegeben“ | Freigabe fehlt, falsche Kalender-ID oder Freigabe noch nicht aktiv | Schritt 2 prüfen, eine Minute warten, *Testen*; die Meldung zeigt Googles Antwort |
| Adresse lässt sich in Google nicht hinzufügen | Google Workspace erlaubt keine Freigabe nach außen | Admin-Konsole → Kalender → Freigabeeinstellungen |
| „Nur Lesen“, obwohl Eintragen gewünscht | Berechtigung „Alle Termindetails anzeigen“ | Auf „Änderungen an Terminen vornehmen“ ändern, *Testen* |
| Agent meldet „Mir ist kein Kalender zugeordnet“ | Schritt 2.4 fehlt für diesen KI-Mitarbeiter | Zuordnung anlegen |

## Daten und Betrieb ohne Portal
- Zugang *Google Calendar Service Account* (n8n-Credential, Typ Google Service Account, Bereich Kalender).
- Tabelle *Google Calendar Links*: KI-Mitarbeiter (`memberId`) → Kalender-ID, Zugriff, Zeitzone, letzter Test.
- Tabelle *Google Calendar Account*: Adresse und Projekt des Dienstkontos, Ergebnis des letzten Schlüsseltests (kein Schlüssel).

Ohne Portal den Zugang in n8n pflegen und die Zeilen der beiden Tabellen bearbeiten.

## Grenzen
- Keine Einladungen an Gäste: Mit einem Dienstkonto ohne Google Workspace verschickt Google keine Einladungen. Geplant als späterer Schritt mit Wirkung nach außen.
- Ändern und Löschen von Terminen folgt in einer späteren Version (nur selbst angelegte Termine).
- Ein neuer Schlüssel ersetzt den alten sofort; lehnt Google ihn ab, zeigt die Seite „Schlüssel ungültig“, bis ein gültiger hochgeladen ist.
- Warum kein „Mit Google anmelden“ (OAuth)? Es bräuchte pro Installation ebenfalls ein Cloud-Projekt mit Zustimmungsbildschirm und OAuth-Client, Verbindungen liefen im Testmodus nach 7 Tagen ab, und veröffentlichte Apps ohne Google-Prüfung zeigen jeder Person eine Warnung. Das Dienstkonto ist einmal eingerichtet und läuft dauerhaft.
