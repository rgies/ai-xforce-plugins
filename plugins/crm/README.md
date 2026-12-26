# CRM

Ein einfaches CRM im Hauptmenü des Portals: Wer ist der Kontakt, worum geht es, was ist der nächste Schritt, und was ist noch offen? Menschen und KI-Mitarbeiter arbeiten mit denselben Vorgängen. Fehlt eine Information, steht sie als **offene Frage** im CRM und lässt sich dort direkt beantworten.

**Aufwand:** etwa 2 Minuten.

## Voraussetzungen
- AI-XForce mit Plugin-Vertrag 7, Rolle Administrator.
- Ab Version 1.1 zuerst das Portal aktualisieren, dann das Plugin: Ein älteres Portal zeigt die Seiten schlichter und in der Liste keine Termine.

## Installieren
*Einstellungen → Plugins → Verfügbar → CRM → Installieren*, Zugriffe bestätigen. Danach steht **CRM** im Hauptmenü (Administratoren und Systembetreuer sofort, alle anderen nach Schritt 1).

## Schritt 1 · Benutzer berechtigen
*Einstellungen → Benutzer → … → Berechtigungen*, Abschnitt *Plugins*:

| Recht | Erlaubt |
|---|---|
| Keine | Der Menüpunkt fehlt. |
| Lesen | Vorgänge, Fragen und Kontakte ansehen |
| Bearbeiten | zusätzlich anlegen, ändern und Fragen beantworten |
| Verwalten | zusätzlich Vorgänge und Kontakte endgültig löschen |

## Schritt 2 · KI-Mitarbeiter (freiwillig)
In der Personalakte unter *Fähigkeiten* **Crm** freigeben. Lesen braucht keine Freigabe; ob der KI-Mitarbeiter allein schreiben darf, bestimmt seine Autonomiestufe.

**Achtung:** Das Recht am Menüpunkt gilt für Menschen im Portal, nicht für Fragen an einen KI-Mitarbeiter. Wer mit einem KI-Mitarbeiter arbeiten darf, der *Crm* nutzt, kann über ihn Kundendaten erfragen. *Crm* deshalb nur KI-Mitarbeitern in Teams geben, deren Mitglieder die Kundendaten sehen dürfen.

## So arbeitest du damit
- **Vorgänge:** ein Thema mit einem Kontakt, einer Stufe, einem nächsten Schritt und einem Termin. Oben stehen die Kennzahlen, der Balken zeigt die Stufe. Überfällige Termine sind markiert, beendete Vorgänge stehen am Ende; suchen und nach Stufe filtern geht über der Liste.
- **Akte** (Klick auf einen Vorgang): oben die Stufenleiste, darunter offene Fragen und Verlauf, rechts nächster Schritt und Kontakt. Beim Antworten lassen sich nächster Schritt und Termin gleich mit ändern. *Eintrag hinzufügen* hält Telefonate, E-Mails, Termine, Notizen und neue Fragen fest.
- **Offene Fragen:** alle unbeantworteten Fragen an einem Ort, die Zahl steht am Reiter. Eine Antwort landet mit Name und Datum im Verlauf des Vorgangs.
- **Kontakte:** Personen und Firmen mit ihren Vorgängen.
- **Stufen:** Kontakt, Interesse, Angebot, Beauftragt, Geleistet, Abgerechnet, Bezahlt, Beendet. Jeder Wechsel steht im Verlauf. *Bezahlt* und *Beendet* gelten als abgeschlossen.

## Was das Werkzeug tut
`Crm`: `search`, `read`, `questions` (Wirkung Lesen); `create`, `update`, `log`, `answer` (Wirkung Intern). Löschen können KI-Mitarbeiter nicht.

- Vorhandene Kontakte werden an E-Mail oder Name erkannt, ein laufender Vorgang mit gleichem Titel wird nicht doppelt angelegt.
- Dieselbe Frage wird zu einem Vorgang nur einmal gestellt; ist sie beantwortet, bekommt der KI-Mitarbeiter die Antwort zurück.
- In Läufen von außen, etwa durch eine fremde E-Mail, ist das CRM gesperrt.
- Kein Sprachmodell, keine zusätzlichen Kosten.

## Wenn etwas nicht klappt
| Anzeige | Ursache | Lösung |
|---|---|---|
| Menüpunkt *CRM* fehlt | Recht fehlt oder gerade erst vergeben | Schritt 1; danach die Seite neu laden (bis zu 1 Minute) |
| „Dafür fehlt die Berechtigung.“ | Recht wurde inzwischen geändert | Seite neu laden |
| KI-Mitarbeiter: „Mehrere Kontakte passen“ | Name mehrfach vorhanden | Person mit Firma oder E-Mail nennen |
| KI-Mitarbeiter: „in Läufen von außen nicht verfügbar“ | Lauf kam von einem fremden Absender | gewollt; intern beauftragen |

## Daten und Betrieb ohne Portal
- Tabellen *plugin crm · Contacts*, *· Deals*, *· Entries*, auch direkt in n8n pflegbar: `Deals.contactId` und `Entries.dealId` verweisen auf die `id`, Datumsfelder sind Text `JJJJ-MM-TT`, eine offene Frage ist ein Eintrag mit `kind` = `Frage` und leerem `answer`.
- Das Plugin läuft ohne Portal weiter; KI-Mitarbeiter nutzen es dann wie gewohnt.
- Löschen eines Kontakts entfernt ihn samt Vorgängen und Verlauf endgültig. In Sicherungen der Datenbank bleibt er bis zu deren Ablauf.
- Entfernen des Plugins ohne Haken *mit Daten* lässt die Tabellen stehen.

## Grenzen
- Eine Stufenliste für alle; keine Beträge, keine Umsatzprognose, keine eigene Firmenverwaltung.
- Verlaufseinträge lassen sich nicht nachträglich ändern; einen Fehler mit einem neuen Eintrag richtigstellen.
- E-Mails und Termine werden nicht von selbst erkannt; ein KI-Mitarbeiter kann sie eintragen.
- Gedacht für einige tausend Einträge: Jeder Aufruf liest die drei Tabellen ganz. Listen zeigen höchstens 500 Zeilen, ein Verlauf die neuesten 200.
