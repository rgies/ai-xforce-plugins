# Zoom

KI-Mitarbeiter legen Zoom-Meetings an, ändern sie, sagen sie ab und melden Gäste an. Nach dem Termin zeigen sie, wer wie lange dabei war und wer trotz Anmeldung fehlte. Damit lässt sich auch ein Webinar als normales Meeting mit Anmeldung durchführen.

**Aufwand:** etwa 10 Minuten.

## Voraussetzungen
- AI-XForce mit Plugin-Vertrag 2, Rolle Administrator.
- n8n ist über eine öffentliche https-Adresse erreichbar (für die Anmeldung bei Zoom).
- Ein Zoom-Konto. Empfehlung: das Konto, in dessen Namen die Meetings stattfinden sollen, bei mehreren Personen ein gemeinsames.

| | Kostenloses Konto (Basis) | Bezahltes Konto (ab Pro) |
|---|---|---|
| Meetings anlegen, ändern, absagen | ja, höchstens 40 Minuten | ja |
| Anmeldung für Gäste, Gästelisten | nein | ja |
| Teilnahme auslesen | nein | ja |

Eine Lizenz für *Zoom Webinars* ist nicht nötig und wird nicht unterstützt.

## Einrichten
*Einstellungen → Plugins → Verfügbar → Zoom → Installieren*, Zugriffe bestätigen. Dann auf der Seite des Plugins:

1. **Zoom-App eintragen:** Im [Zoom App Marketplace](https://marketplace.zoom.us/user/build) *Develop → Build App → General App* anlegen, verwaltet durch den Benutzer (*User-managed*).
   - *Basic Information:* die Weiterleitungs-URL von der Plugin-Seite bei *OAuth Redirect URL* und in der *OAuth Allow List* eintragen.
   - *Scopes:* die zehn Rechte aus der Tabelle unten hinzufügen.
   - *App Credentials (Development):* Client ID und Client Secret auf der Plugin-Seite speichern.
   - Veröffentlichen ist nicht nötig, solange sich das Konto anmeldet, dem die App gehört. Eine vorhandene Zoom-App lässt sich wiederverwenden, wenn die Rechte ergänzt sind.
2. **Bei Zoom anmelden:** Link *In n8n anmelden* öffnen, *Connect my account* wählen, mit dem Zoom-Konto anmelden und zustimmen.
3. **Verbindung prüfen:** zeigt Konto, Lizenz, Teilnehmergrenze und ob Anmeldungen möglich sind.
4. **KI-Mitarbeiter einbinden:** in der Personalakte unter *Fähigkeiten* **Zoom Meeting** freigeben.

| Recht (Scope) | Wofür |
|---|---|
| `user:read:user`, `user:read:settings` | Konto, Lizenz, Teilnehmergrenze |
| `meeting:read:list_meetings`, `meeting:read:meeting` | Meetings auflisten und ansehen |
| `meeting:write:meeting`, `meeting:update:meeting`, `meeting:delete:meeting` | anlegen, ändern, absagen |
| `meeting:read:list_registrants`, `meeting:write:registrant` | Gästeliste lesen, Gäste anmelden |
| `meeting:read:list_past_participants` | Teilnahme nach dem Meeting |

Zoom beendet eine Anmeldung, die 90 Tage niemand benutzt. Ein kurzer Lauf jeden Montag hält sie aktiv.

## Was das Werkzeug tut
Ein Werkzeug `Zoom_Meeting` mit dem Parameter `action`. Das Autonomy Gate leitet die Wirkung daraus ab.

| Aktion | Wirkung | Verhalten |
|---|---|---|
| `list` | Lesen | Kommende Meetings mit Link, mit `past` vergangene; höchstens 50. |
| `read` | Lesen | Ein Meeting mit Beschreibung, Link und Anmeldelink. Den Startlink des Gastgebers nie. |
| `registrants` | Lesen | Angemeldete Gäste mit Name und E-Mail-Adresse. |
| `attendance` | Lesen | Nach dem Meeting: Teilnehmer mit Minuten, dazu Angemeldete, die fehlten. |
| `create` | Intern | Legt ein Meeting an und lädt niemanden ein. Mit `registration` melden sich Gäste über einen Link an und sind sofort bestätigt. |
| `update` | Nach außen | Ändert Titel, Beginn, Dauer oder Beschreibung. Der Link bleibt gleich. |
| `cancel` | Nach außen | Sagt ab. Zoom schreibt den angemeldeten Gästen eine E-Mail. |
| `register` | Nach außen | Meldet bis zu 30 Gäste an. Zoom schickt jedem sofort seinen persönlichen Zugang. |

- **Freigabe:** Ob vorher ein Mensch zustimmt, bestimmt die Autonomiestufe. Bei `update`, `cancel` und `register` muss der KI-Mitarbeiter den Titel des Meetings nennen; er steht in der Freigabe und wird vor dem Ausführen mit Zoom verglichen.
- **Nur eigene:** Ändern und absagen geht nur bei Meetings, die über AI-XForce angelegt wurden. Gäste anmelden geht bei jedem Meeting des Kontos mit Anmeldung.
- **Nichts doppelt:** Gleicher Titel und Beginn wird nicht zweimal angelegt, wer schon angemeldet ist, bekommt keine zweite E-Mail. Antwortet Zoom nicht eindeutig, wiederholt das Plugin nichts.
- **Kalender:** Ein Meeting steht nicht von selbst im Kalender. Hat der KI-Mitarbeiter ein Kalender-Werkzeug, trägt er es dort ein.
- **Uhrzeiten** gelten in der Zeitzone der Installation.

### Beispiel: Webinar als Meeting
1. „Lege für den 20. Januar um 18 Uhr ein Zoom-Meeting ‚AI-XForce live‘ mit Anmeldung an, 90 Minuten.“ Der KI-Mitarbeiter nennt den Anmeldelink.
2. Den Anmeldelink in Einladung, Beitrag oder Landingpage setzen. Name und E-Mail-Adresse fragt Zoom ab.
3. „Wer ist angemeldet?“ und nach dem Termin „Wer war dabei, wer hat gefehlt?“

Die Teilnehmergrenze des Kontos gilt für alle zusammen, auch für den Gastgeber.

## Datenschutz und Kosten
- Wer mit einem KI-Mitarbeiter arbeiten darf, der *Zoom Meeting* nutzt, kann über ihn alle Meetings des Kontos samt Gästelisten erfragen. Das Werkzeug deshalb nur gezielt freigeben. Läufe aus E-Mails externer Absender bekommen nichts.
- Gespeichert werden Titel, Beginn und Dauer der hier angelegten Meetings, nie Gästelisten oder Teilnahme.
- Gäste, die angemeldet werden, sollten davon wissen: Name und E-Mail-Adresse gehen an Zoom.
- Kein Sprachmodell im Plugin, keine Modellkosten. Kosten entstehen nur im Lauf eines KI-Mitarbeiters.

## Grenzen
- Keine Terminserien, Aufzeichnungen oder Zusammenfassungen.
- Teilnahme: höchstens 300 Einträge je Meeting, und nur bis etwa ein Jahr zurück. Wer unter anderem Namen und ohne seinen Anmeldelink beitritt, kann als fehlend erscheinen.
- Zoom erlaubt je Konto 100 neue Meetings am Tag.

## Fehler beheben
| Meldung | Lösung |
|---|---|
| Anmeldung fehlt oder ist abgelaufen | Schritt 2 wiederholen, dann Schritt 3 |
| Der Zoom-App fehlen Rechte (…) | Genannte Rechte in der Zoom-App unter *Scopes* ergänzen, dann Schritt 2 wiederholen |
| Zoom meldet bei der Anmeldung eine ungültige Weiterleitung (*Invalid redirect*) | Weiterleitungs-URL von der Plugin-Seite in der Zoom-App eintragen, auch in der *Allow List* |
| Dafür braucht das Zoom-Konto eine bezahlte Lizenz | Anmeldung und Teilnahme gibt es bei Zoom ab Pro; der Gastgeber muss die Lizenz haben |
| Dieses Meeting hat AI-XForce nicht angelegt | Direkt in Zoom ändern oder absagen |
| Dauer steht überall auf 0 | Zoom wertet noch aus, in einigen Minuten erneut fragen |

## Entfernen
*Einstellungen → Plugins → Installiert → Entfernen*. Meetings bleiben in Zoom bestehen. Die App lässt sich im Zoom App Marketplace unter *Manage* löschen.
