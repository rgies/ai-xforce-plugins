# Google Kalender

KI-Mitarbeiter lesen Termine, tragen neue in Google Kalender ein und ändern oder löschen die selbst angelegten, zum Beispiel in einen Teamkalender „Vertrieb“, einen Firmenkalender und den eigenen Kalender. Der Zugang läuft über ein **Google-Dienstkonto**: ein technisches Google-Konto deiner Installation. Jede Person gibt ihren Kalender in Google selbst für dieses Konto frei; AI-XForce sieht nur Kalender, die so freigegeben sind.

**Aufwand:** einmal pro Installation etwa 5 Minuten (Schritt 1), danach pro Kalender etwa 1 Minute (Schritt 2 und 3).

## Voraussetzungen
- AI-XForce mit Plugin-Vertrag 2, Rolle Administrator.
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
6. Die heruntergeladene Datei löschen. Der Schlüssel liegt danach nur noch als n8n-Zugang *plugin google-calendar · Service Account* vor.

Die Hinweise der Cloud Console zu Dienstkontoschlüsseln sind allgemein: Google deaktiviert einen Schlüssel automatisch, wenn er öffentlich auftaucht. Deshalb die Datei nie weitergeben.

## Schritt 2 · Kalender freigeben und zuordnen (je Kalender)
1. [Google-Kalender-Einstellungen](https://calendar.google.com/calendar/u/0/r/settings) öffnen → links unter *Einstellungen für meine Kalender* den Kalender wählen.
2. *Geteilt mit* → *Personen und Gruppen hinzufügen* → die Adresse des Dienstkontos einfügen (auf der Plugin-Seite *Kopieren*).
3. Berechtigung wählen und *Senden*:
   - **Änderungen an Terminen vornehmen** – Lesen und Eintragen.
   - **Alle Termindetails anzeigen** – nur Lesen.
   Dass Google die Adresse nicht benachrichtigen kann, ist normal.
4. Auf der Plugin-Seite bei *Schritt 2* den KI-Mitarbeiter, einen kurzen **Namen** (z. B. „Vertrieb“), die **Kalender-ID** und das **Recht** (*Nur lesen* oder *Lesen und Eintragen*) wählen → *Zuordnen und testen*. Die ID des Hauptkalenders ist die Adresse des Google-Kontos (z. B. `name@gmail.com`); bei weiteren Kalendern steht sie in deren Einstellungen unter *Kalender integrieren*.
5. Erwartet in der Liste: **Lesen und Eintragen** (bzw. **Nur Lesen**). Google braucht manchmal eine Minute, bis eine neue Freigabe wirkt; dann *Testen* erneut klicken.

Ein KI-Mitarbeiter kann bis zu 10 Kalender haben. Unter dem Namen spricht er einen Kalender an; ein zweiter Eintrag mit demselben Namen ersetzt die Zuordnung. Das Recht in der Zuordnung legt fest, was er darf, auch wenn Google mehr erlaubt. Namen über alle Kalender-Plugins hinweg eindeutig halten.

## Schritt 3 · Werkzeuge freigeben
In der Personalakte des KI-Mitarbeiters unter *Fähigkeiten* **Google Calendar** freigeben. Lesen läuft ohne Rückfrage. Ob Termine ohne Rückfrage eingetragen werden, bestimmt seine Autonomiestufe; bei Läufen aus E-Mails externer Absender fragt AI-XForce immer nach.

## Was das Werkzeug tut
Ein Werkzeug `Google_Calendar` mit dem Parameter `action`. Das Autonomy Gate leitet die Wirkung aus der Aktion ab.

| Aktion | Wirkung | Verhalten |
|---|---|---|
| `read` | Lesen | Termine eines Zeitraums (höchstens 31 Tage). Mit `calendar` ein Kalender, ohne alle zugeordneten. Interne Läufe: Titel, Ort, Zeit je Kalender. Läufe aus E-Mails ohne internen Absender: nur belegte Zeiten, zusammengeführt und ohne Kalendernamen. Beschreibung und Teilnehmer nie. |
| `create` | Intern | Legt einen Termin an, ohne Gäste und ohne Benachrichtigung durch Google, markiert als von AI-XForce angelegt. Nur bei Recht *Lesen und Eintragen* und Schreibfreigabe in Google. `calendar` ist nötig, wenn mehrere Kalender beschreibbar sind. |
| `update` | Intern | Ändert Titel, Beginn, Ende, Ort oder Notiz eines Termins (nur die angegebenen Felder), ohne Benachrichtigung. |
| `delete` | Intern | Löscht einen Termin, ohne Benachrichtigung. |

`update` und `delete` brauchen die `id` aus `read`. `read` liefert eine `id` nur bei Terminen, die AI-XForce angelegt hat; direkt vor der Ausführung prüft das Plugin dieses Merkmal erneut. Termine anderer Herkunft bleiben unberührt. Es gelten dieselben Rechte wie bei `create`; ob vorher eine Freigabe nötig ist, bestimmt die Autonomiestufe.

Ein unbekannter Kalendername liefert die Liste der zugeordneten Namen. Die Werkzeugbeschreibung weist den KI-Mitarbeiter an, bei Fragen zur Verfügbarkeit alle verfügbaren Kalender-Werkzeuge zu prüfen.

## Wenn etwas nicht klappt
| Anzeige | Ursache | Lösung |
|---|---|---|
| Schlüssel „Das ist kein Schlüssel eines Google-Dienstkontos“ | Falsche Datei, z. B. OAuth-Client statt Dienstkonto | In Schritt 1.4 den Schlüssel am **Dienstkonto** erzeugen, Typ JSON |
| „Calendar API im Google-Cloud-Projekt nicht aktiviert“ | Schritt 1.2 fehlt oder anderes Projekt gewählt | API im Projekt des Dienstkontos aktivieren, Schlüssel erneut prüfen |
| „Google lehnt den Schlüssel ab“ | Schlüssel gelöscht oder deaktiviert | Neuen Schlüssel erzeugen und hochladen |
| Cloud Console: Schlüsselerstellung deaktiviert | Organisationsrichtlinie `iam.disableServiceAccountKeyCreation` (nur Google-Workspace-Organisationen) | Admin der Organisation fragen oder ein Projekt ohne diese Richtlinie nutzen |
| „Nicht freigegeben“ | Freigabe fehlt, falsche Kalender-ID oder Freigabe noch nicht aktiv | Schritt 2 prüfen, eine Minute warten, *Testen*; die Meldung zeigt Googles Antwort |
| Adresse lässt sich in Google nicht hinzufügen | Google Workspace erlaubt keine Freigabe nach außen | Admin-Konsole → Kalender → Freigabeeinstellungen |
| „Nur Lesen – Google erlaubt kein Eintragen“ | Recht *Lesen und Eintragen*, in Google aber nur „Alle Termindetails anzeigen“ | In Google auf „Änderungen an Terminen vornehmen“ ändern, *Testen* |
| Agent meldet „… ist mir nicht zugeordnet“ | Kalendername falsch oder Zuordnung fehlt | Namen in der Liste prüfen oder Zuordnung anlegen |
| Agent meldet „Mir ist kein Kalender zugeordnet“ | Schritt 2.4 fehlt für diesen KI-Mitarbeiter | Zuordnung anlegen |

## Updates
Innerhalb von 2.x: *Einstellungen → Plugins → Installiert → Aktualisieren*; Schlüssel und Zuordnungen bleiben erhalten. Ab 2.2 braucht das Plugin AI-XForce mit Plugin-Vertrag 2 (das Autonomy Gate liefert den geprüften Laufkontext); ältere Installationen zeigen 2.2 ausgegraut, bis der Kern aktualisiert ist. Geht ein Update schief, stellt das Portal die bisherige Version automatisch wieder her; *Vorige Version* geht einen Schritt zurück.

Von 1.x auf 2.0: 2.0 ändert Werkzeug und Tabelle (ein Werkzeug statt zwei, mehrere benannte Kalender je KI-Mitarbeiter). Ein Update wird nicht unterstützt: Plugin mit *Entfernen inkl. Daten* (purge) löschen, 2.0 installieren und Schlüssel sowie Zuordnungen neu einrichten.

## Daten und Betrieb ohne Portal
- Zugang *plugin google-calendar · Service Account* (n8n-Credential, Typ Google Service Account, Bereich Kalender).
- Tabelle *plugin google-calendar · Links*: je Zeile KI-Mitarbeiter (`memberId`), Name, Kalender-ID, gewünschtes Recht (`allow`: `read`/`write`), Googles Freigabe beim letzten Test (`access`: `write`/`read`/`none`), Zeitzone, letzter Test.
- Tabelle *plugin google-calendar · Account*: Adresse und Projekt des Dienstkontos, Ergebnis des letzten Schlüsseltests (kein Schlüssel).

Ohne Portal den Zugang in n8n pflegen und die Zeilen der beiden Tabellen bearbeiten.

## Grenzen
- Keine Einladungen an Gäste: Mit einem Dienstkonto ohne Google Workspace verschickt Google keine Einladungen. Geplant als späterer Schritt mit Wirkung nach außen.
- Termine, die nicht von AI-XForce angelegt wurden, lassen sich nicht ändern oder löschen.
- Abonnierte bzw. per URL importierte Kalender erreicht das Dienstkonto nicht, weil sie nur im Konto der abonnierenden Person existieren. Dafür ist ein eigenes Plugin für ICS-Adressen vorgesehen.
- Ein neuer Schlüssel ersetzt den alten sofort; lehnt Google ihn ab, zeigt die Seite „Schlüssel ungültig“, bis ein gültiger hochgeladen ist.
- Warum kein „Mit Google anmelden“ (OAuth)? Es bräuchte pro Installation ebenfalls ein Cloud-Projekt mit Zustimmungsbildschirm und OAuth-Client, Verbindungen liefen im Testmodus nach 7 Tagen ab, und veröffentlichte Apps ohne Google-Prüfung zeigen jeder Person eine Warnung. Das Dienstkonto ist einmal eingerichtet und läuft dauerhaft.
