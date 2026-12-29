# Google Kalender

KI-Mitarbeiter lesen Termine, tragen neue in Google Kalender ein und ändern oder löschen die selbst angelegten, zum Beispiel in einen Teamkalender „Vertrieb“, einen Firmenkalender und den eigenen Kalender. Die Anmeldung bei Google richtet das Plugin selbst ein (OAuth, eigene Verbindung). Welche Kalender ein KI-Mitarbeiter davon nutzen darf und mit welchem Recht, legt die Zuordnung in diesem Plugin fest.

**Aufwand:** Google-Verbindung einmal (etwa 10 Minuten, mit vorhandenem OAuth-Client 2 Minuten), danach pro Kalender etwa 30 Sekunden.

## Voraussetzungen
- AI-XForce mit Plugin-Vertrag 2, Rolle Systemadministrator.
- Ein Google-Konto für die Google Cloud Console (OAuth-Client, kostenlos).
- Das Google-Konto, mit dem die KI-Mitarbeiter arbeiten. Empfehlung: ein eigenes Konto für die KI-Mitarbeiter (z. B. agenten@firma.de), damit Termine nicht im Namen einer Einzelperson entstehen. Das Konto muss die Kalender sehen, die die KI-Mitarbeiter nutzen sollen: eigene, mit ihm geteilte oder abonnierte.

## Installieren
*Einstellungen → Plugins → Verfügbar → Google Kalender → Installieren*, Zugriffe bestätigen. Danach *Installiert → Öffnen*.

## Schritt 1 · Google-Verbindung (einmal je Plugin)
Das Plugin hat seine eigene Google-Verbindung; das System Setup bleibt anbieterneutral. Die Plugin-Seite führt durch beide Teile:
1. **OAuth-Client eintragen:** In der [Google Cloud Console](https://console.cloud.google.com/) ein Projekt wählen oder anlegen und die Google Calendar API aktivieren. Unter *Google Auth Platform* die Zielgruppe *Extern* (mit Google Workspace *Intern*) wählen und die App **In Produktion** veröffentlichen, sonst läuft die Anmeldung nach 7 Tagen ab. Unter *Clients* einen Client vom Typ *Webanwendung* anlegen, als Weiterleitungs-URI die Adresse von der Plugin-Seite eintragen. Client-ID und Client-Secret auf der Plugin-Seite eintragen → *Speichern*. Einen Client aus einem anderen Google-Plugin kann man wiederverwenden (dieselbe Weiterleitungs-URI, dort nur die weitere API aktivieren).
2. **Mit Google verbinden:** Den Link „In n8n verbinden“ öffnen, im Zugang *plugin google-calendar · Google* „Sign in with Google“ wählen, mit dem gewünschten Google-Konto anmelden und alle Bereiche erlauben. Danach zeigt die Plugin-Seite „Verbunden“ und das Konto.

Empfehlung: ein eigenes Google-Konto für die KI-Mitarbeiter (z. B. agenten@firma.de), damit neue Termine und Dateien nicht im Namen einer Einzelperson entstehen. Konto wechseln: Schritt 2 mit dem anderen Konto; die Zuordnungen bleiben. Die Warnung „Google hat diese App nicht überprüft“ ist bei der eigenen Installation normal.

## Schritt 2 · Kalender zuordnen (je Kalender)
1. Fehlt ein Kalender in der Auswahl, ihn in Google Kalender mit dem verbundenen Konto teilen (Berechtigung **Änderungen an Terminen vornehmen** zum Eintragen, **Alle Termindetails anzeigen** nur zum Lesen) oder dort abonnieren. Auch per URL importierte Kalender erscheinen in der Auswahl.
2. Auf der Plugin-Seite den KI-Mitarbeiter, einen kurzen **Namen** (z. B. „Vertrieb“), den **Kalender** und das **Recht** (*Nur lesen* oder *Lesen und Eintragen*) wählen → *Zuordnen und testen*.
3. Erwartet in der Liste: **Lesen und Eintragen** (bzw. **Nur Lesen**).

Ein KI-Mitarbeiter kann bis zu 10 Kalender haben. Unter dem Namen spricht er einen Kalender an; ein zweiter Eintrag mit demselben Namen ersetzt die Zuordnung. Das Recht in der Zuordnung legt fest, was er darf, auch wenn Google mehr erlaubt. Namen über alle Kalender-Plugins hinweg eindeutig halten.

**Ändern:** *Bearbeiten* in der Zeile öffnet Name, Kalender und Recht der Zuordnung; *Speichern und testen* prüft sie gleich mit. Der KI-Mitarbeiter bleibt, für einen anderen eine neue Zuordnung anlegen. Nennen Aufgaben, Skills oder Personalakten den Kalender beim Namen, sie nach dem Umbenennen anpassen. Den Knopf zeigt das Portal ab 2026-12-29; ein älteres führt die Liste ohne ihn.

## Schritt 3 · Werkzeuge freigeben
In der Personalakte des KI-Mitarbeiters unter *Fähigkeiten* **Google Calendar** freigeben. Lesen läuft ohne Rückfrage. Ob Termine ohne Rückfrage eingetragen werden, bestimmt seine Autonomiestufe; bei Läufen aus E-Mails externer Absender fragt AI-XForce immer nach.

## Was das Werkzeug tut
Ein Werkzeug `Google_Calendar` mit dem Parameter `action`. Das Autonomy Gate leitet die Wirkung aus der Aktion ab.

| Aktion | Wirkung | Verhalten |
|---|---|---|
| `read` | Lesen | Termine eines Zeitraums (höchstens 31 Tage). Mit `calendar` ein Kalender, ohne alle zugeordneten. Interne Läufe: Titel, Ort, Zeit je Kalender. Läufe aus E-Mails ohne internen Absender: nur belegte Zeiten, zusammengeführt und ohne Kalendernamen. Beschreibung und Teilnehmer nie. |
| `create` | Intern | Legt einen Termin an, ohne Gäste und ohne Benachrichtigung durch Google, markiert als von AI-XForce angelegt. Nur bei Recht *Lesen und Eintragen* und Schreibrecht des verbundenen Google-Kontos. `calendar` ist nötig, wenn mehrere Kalender beschreibbar sind. |
| `update` | Intern | Ändert Titel, Beginn, Ende, Ort oder Notiz eines Termins (nur die angegebenen Felder), ohne Benachrichtigung. |
| `delete` | Intern | Löscht einen Termin, ohne Benachrichtigung. |

`update` und `delete` brauchen die `id` aus `read`. `read` liefert eine `id` nur bei Terminen, die AI-XForce angelegt hat; direkt vor der Ausführung prüft das Plugin dieses Merkmal erneut. Termine anderer Herkunft bleiben unberührt. Es gelten dieselben Rechte wie bei `create`; ob vorher eine Freigabe nötig ist, bestimmt die Autonomiestufe.

Ein unbekannter Kalendername liefert die Liste der zugeordneten Namen. Die Werkzeugbeschreibung weist den KI-Mitarbeiter an, bei Fragen zur Verfügbarkeit alle verfügbaren Kalender-Werkzeuge zu prüfen.

## Wenn etwas nicht klappt
| Anzeige | Ursache | Lösung |
|---|---|---|
| „Einrichtung offen“ / „Nicht verbunden“ | OAuth-Client fehlt, in n8n nicht angemeldet oder Anmeldung abgelaufen | Schritt 1 bzw. 2 auf der Plugin-Seite |
| Anmeldung läuft nach 7 Tagen ab | Zustimmungsbildschirm in der Google Cloud Console steht auf „Testen“ | Auf „In Produktion“ stellen, neu verbinden |
| Google meldet bei der Anmeldung `redirect_uri_mismatch` | Weiterleitungs-URI fehlt im OAuth-Client | Adresse von der Plugin-Seite im Client eintragen |
| Kalender fehlt in der Auswahl | Das verbundene Konto sieht ihn nicht | In Google Kalender mit dem Konto teilen oder abonnieren, Seite neu öffnen |
| „Im verbundenen Google-Konto nicht sichtbar“ | Freigabe entfernt oder anderes Konto verbunden | Kalender wieder teilen, *Testen* |
| „Nur Lesen – Google erlaubt kein Eintragen“ | Recht *Lesen und Eintragen*, das Konto darf in Google aber nur lesen | In Google auf „Änderungen an Terminen vornehmen“ ändern, *Testen* |
| Agent meldet „… ist mir nicht zugeordnet“ | Kalendername falsch oder Zuordnung fehlt | Namen in der Liste prüfen oder Zuordnung anlegen |
| Agent meldet „Mir ist kein Kalender zugeordnet“ | Schritt 2 fehlt für diesen KI-Mitarbeiter | Zuordnung anlegen |

## Updates
Innerhalb von 2.x: *Einstellungen → Plugins → Installiert → Aktualisieren*; Zuordnungen bleiben erhalten. Geht ein Update schief, stellt das Portal die bisherige Version automatisch wieder her; *Vorige Version* geht einen Schritt zurück.

**2.2 → 2.3 (Dienstkonto → eigene OAuth-Verbindung):** Nach dem Update auf der Plugin-Seite Schritt 1 und 2 ausführen, danach jede Zuordnung einmal *Testen*: Kalender, die bisher nur für das Dienstkonto freigegeben waren, muss jetzt das verbundene Konto sehen. Werkzeug, Tabelle *Links* und Personalakten bleiben unverändert. Das alte n8n-Credential *plugin google-calendar · Service Account* und die Tabelle *plugin google-calendar · Account* nutzt 2.3 nicht mehr (neu ist der Zugang *plugin google-calendar · Google*). Beide erst nach der Abnahme von 2.3 in n8n löschen und den JSON-Schlüssel des Dienstkontos bis dahin aufheben: Ein Rückfall auf 2.2 (*Vorige Version*) legt ein leeres Dienstkonto-Credential an, der Kalender läuft dann erst wieder, wenn der Schlüssel neu hochgeladen ist. Ablauf ohne Ausfall: OAuth-Client vorher in der Google Cloud Console anlegen, dann Update, Schritt 1 und 2 auf der Plugin-Seite und *Testen* in einem Zug.

Von 1.x auf 2.x: Ein Update wird nicht unterstützt: Plugin mit *Entfernen inkl. Daten* (purge) löschen, aktuelle Version installieren und Zuordnungen neu einrichten.

## Daten und Betrieb ohne Portal
- Zugang *plugin google-calendar · Google* (n8n-Credential, Typ Google OAuth2 API, Bereich Kalender).
- Tabelle *plugin google-calendar · Links*: je Zeile KI-Mitarbeiter (`memberId`), Name, Kalender-ID, gewünschtes Recht (`allow`: `read`/`write`), Googles Recht beim letzten Test (`access`: `write`/`read`/`none`), Zeitzone, letzter Test.

Ohne Portal im Zugang Client-ID und -Secret eintragen, in n8n verbinden und die Zeilen der Tabelle bearbeiten.

## Grenzen
- Keine Einladungen an Gäste. Mit OAuth wäre das möglich; geplant als späterer Schritt mit Wirkung nach außen.
- Termine, die nicht von AI-XForce angelegt wurden, lassen sich nicht ändern oder löschen.
- Die Verbindung sieht alle Kalender des verbundenen Kontos; die Grenze ziehen die Zuordnungen, geprüft bei jedem Aufruf. Neue Termine entstehen im Namen dieses Kontos.
- Kalender außerhalb von Google (z. B. iCloud) ohne Abo im verbundenen Konto: dafür gibt es das Plugin ICS-Kalender.
