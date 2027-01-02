# CRM

Ein einfaches CRM im Hauptmenü des Portals: Wer ist heute dran, bei welchem Unternehmen läuft was, mit wem, was ist der nächste Schritt, und was ist noch offen? Menschen und KI-Mitarbeiter arbeiten mit denselben Vorgängen. Fehlt eine Information, steht sie als **offene Frage** im CRM und lässt sich dort direkt beantworten.

**Aufwand:** etwa 2 Minuten, mit E-Mail-Abgleich 5.

## Voraussetzungen
- AI-XForce mit Plugin-Vertrag 12 (ab Version 1.14; ältere Versionen laufen mit Vertrag 8), Rolle Administrator.
- Der Server erreicht `registry.npmjs.org`: Das freie n8n-Zusatzpaket [`n8n-nodes-imap`](https://www.npmjs.com/package/n8n-nodes-imap) installiert das Plugin selbst mit (ab 1.14).
- Zuerst AI-XForce aktualisieren (Portal und n8n-Kern), dann das Plugin. Die Startseite *Heute dran* (ab 1.7) braucht ein Portal ab dem 30.12.2026, die LinkedIn-Schritte (ab 1.8) und *Abgeben* (ab 1.10) eines ab dem 31.12.2026; ein älteres zeigt Hinweis oder Eintrag ohne Entwurf, alles andere läuft.
- Für den E-Mail-Abgleich: ein Postfach mit IMAP-Zugang. Microsoft 365 und Exchange Online erlauben IMAP nicht mehr mit Passwort und gehen deshalb noch nicht.

## Installieren
*Einstellungen → Plugins → Verfügbar → CRM → Installieren*, Zugriffe bestätigen. Danach steht **CRM** im Hauptmenü (Administratoren und Systembetreuer sofort, alle anderen nach Schritt 1).

## Schritt 1 · Benutzer berechtigen
*Einstellungen → Benutzer → … → Berechtigungen*, Abschnitt *Plugins*:

| Recht | Erlaubt |
|---|---|
| Keine | Der Menüpunkt fehlt. |
| Lesen | Unternehmen, Vorgänge, Fragen und Kontakte ansehen |
| Bearbeiten | zusätzlich anlegen, ändern und Fragen beantworten |
| Verwalten | zusätzlich Vorgänge und Kontakte endgültig löschen |

## Schritt 2 · KI-Mitarbeiter (freiwillig)
In der Personalakte unter *Fähigkeiten* **Crm** freigeben. Lesen braucht keine Freigabe; ob der KI-Mitarbeiter allein schreiben darf, bestimmt seine Autonomiestufe.

**Achtung:** Das Recht am Menüpunkt gilt für Menschen im Portal, nicht für Fragen an einen KI-Mitarbeiter. Wer mit einem KI-Mitarbeiter arbeiten darf, der *Crm* nutzt, kann über ihn Kundendaten erfragen. *Crm* deshalb nur KI-Mitarbeitern in Teams geben, deren Mitglieder die Kundendaten sehen dürfen.

## Schritt 3 · E-Mail-Abgleich (freiwillig)
Das CRM hält sich selbst aus deinen E-Mails aktuell, nachts, stündlich oder sofort: Es trägt Ereignisse in den Verlauf ein, rückt Stufe und nächsten Schritt nach, legt neue Anfragen mit Kontakt an und stellt eine Frage, wenn etwas Wichtiges fehlt.

1. *Einstellungen → Plugins → CRM → Neues Postfach verbinden*: Adresse, Passwort und IMAP-Server eintragen (Anleitung des Anbieters, Stichwort „IMAP“), dann **Prüfen und verbinden**. Bei Google (Gmail, Workspace) ein [App-Passwort](https://support.google.com/accounts/answer/185833) anlegen, Server `imap.gmail.com`.
2. Weitere Postfächer genauso, bis zu 20. Später ändern: **Bearbeiten** beim Postfach (für die ersten vier; weitere noch einmal eintragen; in älteren Portalen stehen die Knöpfe unter der Liste). Das Formular ist ausgefüllt, ein leeres Passwort bleibt unverändert. Nur für einen anderen Server oder Benutzernamen ist es erneut nötig.
3. *Ordner:* Beim Verbinden wählt das CRM den Posteingang und den Ordner für Gesendetes aus, denn mit deinen Antworten und Angeboten kennt es beide Seiten. Unter **Bearbeiten** kreuzt du andere an, höchstens 10. Fehlt in n8n das Zusatzpaket `n8n-nodes-imap` (etwa von Hand entfernt), liest das CRM zunächst nur den Posteingang, und du trägst die Ordner unter **Bearbeiten** mit Komma getrennt ein, z. B. `INBOX, Gesendete Objekte` oder `INBOX, [Gmail]/Gesendet`; der Name muss genau stimmen.
4. *E-Mails von Unbekannten:* „Prüfen“ legt neue Anfragen an. „Nicht auswerten“ beachtet nur Kontakte, die schon im CRM stehen; das passt für Postfächer mit viel Privatem.

5. *Takt und Kosten:* In Schritt 4, **KI-Auswertung → Einstellen**, wählst du, wann neue E-Mails ausgewertet werden:

| Takt | Wann | Passt für |
|---|---|---|
| Nachts (Voreinstellung) | 1:45 Uhr | ruhigen Verlauf, geringste Kosten |
| Stündlich | zur Minute 15 | Teams, die im Lauf des Tages nachsehen |
| Sofort | etwa eine Minute nach Eingang | Vertriebsteams, die mit aktuellen Daten arbeiten |

Ohne neue E-Mails gibt es keinen Modellaufruf und keine Kosten. Bei *Stündlich* und *Sofort* fasst das CRM nachts zusammen, was am selben Tag zum selben Vorgang kam. Fragen des Abgleichs, die der Verlauf inzwischen beantwortet, schließt es ebenfalls. Einträge von Menschen und KI-Mitarbeitern fasst es nie an.

Das **Tageslimit für Modellaufrufe** (Voreinstellung 40) begrenzt die Kosten; was darüber hinausgeht, wartet bis nach Mitternacht. *Letzte Abgleiche* zeigt die Kosten je Lauf und im laufenden Monat. Grundlage ist die Preistabelle der Installation (Standard-Tarif, US-Dollar), die Rechnung des Anbieters kann abweichen. Zur Größenordnung: Mit einem kleinen Modell kostet ein Aufruf meist deutlich unter 0,001 $.

### Ältere E-Mails nachlesen (ab 1.12, freiwillig)
Damit das CRM nicht leer startet: Unter **Ältere E-Mails** wählst du beim Verbinden oder später unter **Bearbeiten**, wie weit es vor dem Verbinden einmalig zurückliest: *Nur neue* (Voreinstellung), *3 Monate* oder *12 Monate*.

| Frage | Antwort |
|---|---|
| Was entsteht? | Kontakte, Vorgänge mit Stufe und Verlauf, Autor ist „E-Mail-Import“, mit dem Datum der E-Mail. |
| Was entsteht nicht? | Keine nächsten Schritte, Termine oder Fragen. In *Heute dran* erscheint davon nichts; in den Listen steht „Aus älteren E-Mails“, bis etwas Neues dazukommt oder du einen nächsten Schritt einträgst. |
| Und schon vorhandene Vorgänge? | Sie bekommen nur Einträge im Verlauf. Stufe, nächster Schritt und Termin bleiben. |
| Wie lange dauert es? | Es läuft im Hintergrund, Monat für Monat, bei vielen E-Mails über Stunden oder einige Tage. Den Stand zeigt die Liste der Postfächer. Von 1:30 bis 3:00 Uhr macht es Pause. |
| Was kostet es? | Je Firma und Monat mit E-Mails ein Modellaufruf, mit einem kleinen Modell grob 0,001 $. Höchstens 1.000 Aufrufe am Tag, sie zählen nicht zum Tageslimit. Die Kosten stehen bei *Letzte Abgleiche* und *KI-Auswertung*. |

*Gut zu wissen:*
- Verlängern liest nur den älteren Teil nach, ein neuer Ordner kommt ganz dazu. *Nur neue* bricht einen laufenden Import ab; was schon eingetragen ist, bleibt.
- Liegt ein Thema aus den letzten Wochen noch offen, trage den nächsten Schritt in der Akte ein. Danach läuft der Vorgang wie jeder andere.
- Wem ihr nur geschrieben habt, ohne dass etwas zurückkam, legt der Import nicht als neuen Kontakt an. Benachrichtigungen von LinkedIn übergeht er.
- Ist die *Lage je Unternehmen* eingeschaltet, schreibt das CRM sie danach für die neuen Unternehmen, im Rahmen des Tageslimits über mehrere Nächte.

### Was sonst gilt
Ohne diese Einstellung liest das CRM ab dem Tag der Verbindung. Ältere E-Mails, die du später in einen ausgewählten Ordner verschiebst, übergeht es. **Jetzt abgleichen** in der Liste der Postfächer startet sofort einen Lauf; *Letzte Abgleiche* zeigt, was dabei herauskam.

**Was der Abgleich darf und was nicht**
- Er liest nur: Nichts wird als gelesen markiert, verschoben, gelöscht oder beantwortet.
- Er ergänzt nur: Vorhandene Kontaktdaten bleiben. Gelöscht wird nichts, außer beim nächtlichen Zusammenfassen seiner eigenen Einträge. Ersetzt er einen nächsten Schritt, steht der alte im Eintrag.
- Stufen rückt er nur vor. Ob ein Vorgang *Bezahlt* oder *Beendet* ist, entscheidest du: Dazu stellt er eine offene Frage.
- Jeder Eintrag nennt seine E-Mail als Quelle, Autor ist „E-Mail-Abgleich“. Dieselbe E-Mail wird nie zweimal eingetragen, auch nicht aus zwei Postfächern.

**Original-E-Mail ansehen** (ab 1.13)
- **Original-E-Mail anzeigen** in *Heute dran* und im Verlauf öffnet die E-Mail, aus der ein Eintrag stammt, direkt im Portal: Absender, Empfänger, Datum, Namen der Anhänge und der ganze Text mit Zitaten. In *Heute dran* ist es die jüngste E-Mail des Kunden.
- Das CRM holt sie auf Klick aus dem verbundenen Postfach, egal bei welchem Anbieter und in welchem Ordner sie inzwischen liegt. Gespeichert wird sie nicht, als gelesen markiert auch nicht. Das dauert meist wenige Sekunden und kostet nichts.
- Ansehen kann sie jeder, der das CRM lesen darf, aber nur E-Mails, die schon zu einem Eintrag gehören.
- *Voraussetzungen:* Portal ab 2027-01-02 (ein älteres zeigt den Knopf nicht), verbundenes Postfach. Anhänge öffnest du im Mailprogramm. Benachrichtigungen von LinkedIn lassen sich so nicht öffnen, weil sie Anmelde-Links enthalten.
- *Von Hand oder von KI-Mitarbeitern eingetragen:* Solche Einträge haben keine Kennung und deshalb keinen Knopf. Wer sie kennt (Kopfzeile *Message-ID*), trägt sie in n8n in `Entries.mailId` ein.

**Datenschutz und Kosten**
- Interne E-Mails (eigene Postfächer, alle KI-Mitarbeiter und Adressen derselben Firmen-Domains), Newsletter, automatische Antworten und Absender mit gescheiterter Echtheitsprüfung sortiert das Plugin ohne Sprachmodell aus. Davon bleiben nur Zeitpunkt und Grund.
- Von den übrigen speichert es Absender, Betreff und den neuen Text ohne Zitate (höchstens 3.000 Zeichen, bei älteren E-Mails 1.500, nie Anhänge) bis zum nächsten Abgleich. Dann geht der Text an das Systemmodell *Schnell* und wird hier gelöscht. Vermerke ohne Inhalt verschwinden nach 30 Tagen.
- Ein Aufruf je Firma mit neuen E-Mails, dazu nachts einer je Vorgang, in dem es etwas zusammenzufassen gibt. Höchstens so viele am Tag, wie das Tageslimit erlaubt.
- E-Mails sind fremder Inhalt. Das Modell hat keine Werkzeuge, es macht nur Vorschläge, die das Plugin prüft. Eine gefälschte E-Mail kann trotzdem einen falschen Eintrag auslösen: Vor Zahlungen oder Zusagen die Quelle ansehen.

## Lage je Unternehmen
Oben in der Akte steht in höchstens drei Sätzen, worum es geht, was offen ist und was als Nächstes ansteht. Fehlt einem laufenden Vorgang der nächste Schritt, macht die KI einen **Vorschlag**; eingetragen wird er nicht.

- *Einschalten:* *Einstellungen → Plugins → CRM → KI-Auswertung → Einstellen → Lage je Unternehmen*. Mit verbundenem Postfach ist sie von Anfang an eingeschaltet, sonst aus. Beim Speichern beginnt der erste Lauf sofort, danach läuft er jede Nacht um 2:05 Uhr.
- *Kosten:* ein Modellaufruf je Unternehmen, aber nur, wenn sich seit der letzten Lage etwas geändert hat. Je Lauf höchstens das halbe Tageslimit, laufende Kunden zuerst; bei vielen Unternehmen dauert der erste Durchgang deshalb mehrere Nächte. Mit einem kleinen Modell meist deutlich unter 0,001 $ je Aufruf.
- *Was das Modell sieht:* Vorgänge, die neuesten 12 Einträge, offene Fragen, Namen und Funktionen. Keine E-Mail-Adressen, keine Telefonnummern.
- *Grenzen:* Eine Lage mit einer Zahl, die nicht im CRM steht, wird verworfen. Trotzdem kann eine Zusammenfassung danebenliegen: Verbindlich sind Vorgänge und Verlauf. Kam nach der letzten Lage etwas dazu, steht „seitdem gab es Neues“ dabei. Unternehmen, bei denen nichts läuft und nur ein Eintrag steht, bekommen keine.

## Heute dran
Die Startseite beantwortet eine Frage: Bei welchen Kunden musst du heute selbst etwas tun? Ein Eintrag nach dem anderen: E-Mail senden oder erledigen, der nächste öffnet sich.

**Den nächsten Schritt hält das CRM selbst aktuell** (ab 1.9). Kommt etwas Neues, etwa eine E-Mail, eine Notiz oder die Antwort auf eine offene Frage, setzt es Schritt und Termin neu. Im Verlauf steht jede Änderung mit dem alten Schritt und dem Grund (Autor *CRM*). Ein vereinbarter Termin bleibt, solange er noch gilt. Ruht das Thema laut Verlauf, legt es den Vorgang in 90 Tagen wieder vor. Stimmt ein Schritt nicht, änderst du ihn in der Akte unter *Bearbeiten*.

**Wann ein Vorgang dran ist** (feste Regeln):

| Anlass | Wann |
|---|---|
| Termin gesetzt | am Tag des Termins |
| Kunde hat geschrieben, wir sind am Zug | sofort nach dem E-Mail-Abgleich |
| Wir warten auf den Kunden | nach 7 Tagen ohne Antwort |
| Eigener Schritt ohne Termin | nach 2 Tagen |
| Das CRM konnte keinen nächsten Schritt ableiten | sofort, mit der Frage, was zu tun ist |
| *Abgerechnet* ohne nächsten Schritt | nach 30 Tagen, mit dem Knopf *Bezahlt* |

**Was du tun kannst**
- **E-Mail senden:** Der Entwurf lässt sich direkt ändern. Der Knopf öffnet dein Mailprogramm mit dem fertigen Text, verschickt wird erst dort. Ohne Antwort ist der Kunde nach 7 Tagen wieder dran. Mit verbundenem Postfach trägt der Abgleich die gesendete E-Mail ein; findet er am nächsten Tag keine, fragt das CRM nach.
- **Erledigt:** Der Schritt steht im Verlauf, auf Wunsch mit deiner Notiz. Das CRM setzt gleich den nächsten und sagt, wann der Kunde wieder dran ist. Das gilt auch, wenn du außerhalb des CRM geantwortet hast; mit verbundenem Postfach merkt es das beim nächsten Abgleich selbst.
- **Abgeben** (ab 1.10, bei E-Mails ab 1.13.3): Den Schritt übernimmt auf Wunsch ein KI-Mitarbeiter, ein Team oder ein Kollege, siehe unten. Nur bei Terminen und offenen Zahlungen gibt es den Knopf nicht.
- **Später:** morgen, in 1 Woche oder in 1 Monat. **Ruht:** in 90 Tagen; meldet sich der Kunde vorher, ist er sofort wieder dran.

**Einen Schritt abgeben** (ab 1.10, für alle mit Recht auf Aufgaben)
1. *Abgeben* öffnet das gewohnte Fenster *Neue Aufgabe*, ausgefüllt mit Schritt, Kunde und den letzten Einträgen, ohne E-Mail-Adressen und Telefonnummern. Deine *Notiz dazu* steht vorn in der Beschreibung. Du wählst, wer es übernimmt, und startest. Gibt es einen E-Mail-Entwurf, geht er mit, samt dem, was noch offen ist.
2. Der Vorgang ist dann abgegeben und zeigt den Stand der Aufgabe: ausgegraut in der Liste, solange ein KI-Mitarbeiter daran arbeitet (neuere Portale), sonst unter **Abgegeben**. Schreibt der Kunde inzwischen, kommt der Vorgang trotzdem wieder dran.
3. Ist das Ergebnis da, steht es oben in *Heute dran*: **Abnehmen** oder mit einem Satz **Zurückgeben**, dann geht die Arbeit gleich weiter. Ein Team legt dir vorher Ziel und Vorgehen zur Freigabe vor.
4. Nach der Abnahme steht das Ergebnis in der Akte, und das CRM setzt den nächsten Schritt. War es eine E-Mail, steht sie mit dem übernommenen Text ganz oben (*Pia hat die E-Mail vorbereitet, noch nicht verschickt*): Senden tust du sie selbst.

*Gut zu wissen:* Abgegeben wird nur auf deinen Klick. Mehr als die mitgeschickten Einträge sieht ein KI-Mitarbeiter nur mit der Fähigkeit *Crm*; mit ihr erkennt er auch, was schon vergeben ist. Das Ergebnis kommt in die Akte, sobald jemand mit dem Recht *Bearbeiten*, der die Aufgabe sehen darf, *Heute dran* öffnet. **Zurückholen** löst nur die Verbindung; die Aufgabe beendest du unter *Aufgaben*. Ein Lauf kostet so viel wie jede andere Aufgabe, das Ausfüllen nichts.

**Nächste Schritte und Entwürfe** macht das Systemmodell *Schnell*, nachts um 2:20 Uhr, nach einem Abgleich mit neuen Einträgen und nach einer Aktion im CRM. Ist es ausgeschaltet, fragt die Seite nach dem nächsten Schritt.
- *Einschalten und Ton:* *Einstellungen → Plugins → CRM → KI-Auswertung → Einstellen*. Unter **So schreiben wir** stehen Ton, Du oder Sie und Gruß, am besten mit zwei, drei typischen Sätzen. Du oder Sie lässt sich je Kontakt festlegen (*Anrede*); der Abgleich ergänzt es aus E-Mails. Den Namen unter dem Gruß setzt das CRM ein: der Vorname dessen, der die Seite öffnet.
- *Kosten:* ein Modellaufruf je Vorgang mit Neuigkeiten und einer je fälligem Entwurf, im Tageslimit enthalten. In der Erprobung rund 0,0002 $ je Aufruf.
- *Was das Modell sieht:* Vorgang, die neuesten 8 Einträge, offene Fragen, Name und Funktion. Keine E-Mail-Adressen, keine Telefonnummern.
- *Grenzen:* Ein Entwurf oder Schritt mit einer Zahl, die nicht im CRM steht, wird verworfen. Lücken in eckigen Klammern füllst du aus. Vor dem Senden lesen: Der Entwurf kennt nur, was im CRM steht. Mahnungen schreibt das CRM nicht.

## LinkedIn: wenn ein Kunde sich dort meldet
Das CRM begleitet Geschäfte. Neue Menschen finden und ansprechen ist Sache des Plugins *LinkedIn* (Seite *Kontakte*); wird daraus ein mögliches Geschäft, legst du die Person hier wie jeden anderen Kontakt an. Die beiden Plugins sind unabhängig voneinander.

**Wer sich meldet, ist sofort dran.** Mit verbundenem Postfach liest der E-Mail-Abgleich die Benachrichtigungen von LinkedIn, ohne Sprachmodell:

| Benachrichtigung | Im CRM |
|---|---|
| Kommentar zu deinem Beitrag | Wortlaut im Verlauf, Antwortentwurf, Link zum Kommentar |
| Nachricht an dich | Eintrag mit Link zum Gespräch; den Wortlaut schickt LinkedIn nicht mit, du fügst ihn für einen Entwurf ein |
| Reaktionen, angenommene Anfragen und alles andere | wird nicht ausgewertet |

- *Voraussetzung:* Das Postfach, an das LinkedIn schreibt, ist verbunden, und bei LinkedIn sind unter *Einstellungen → Benachrichtigungen* E-Mails für Kommentare und Nachrichten eingeschaltet, einzeln statt als Zusammenfassung.
- *Zuordnung:* über den Namen, bei Nachrichten auch über das Profil. Gibt es den Namen mehrmals, stellt der Abgleich eine offene Frage. Ohne laufenden Vorgang mit dieser Person wird nichts eingetragen.
- *Antworten:* **Kopieren und LinkedIn öffnen** kopiert den Entwurf, trägt ihn in den Verlauf ein und öffnet die Seite. Gesendet wird von dir. Nächster Schritt und Termin bleiben stehen; ohne nächsten Schritt wartet das CRM 7 Tage auf die Antwort.
- *Kosten:* ein Aufruf des Systemmodells *Schnell* je Entwurf, Größenordnung wie bei E-Mails.
- *Regeln:* Das Plugin greift nie auf LinkedIn zu und nutzt keine Daten des Plugins *LinkedIn*. Die Entwürfe enthalten keine Angebote.
- *Grenze:* Ob du wirklich gesendet hast, sieht das CRM nicht. Ändert LinkedIn seine Betreffzeilen, braucht das Plugin ein Update.

## So arbeitest du damit
- **Unternehmen:** ein Eintrag je Firma. Zuerst laufende Themen nach Termin, dann frühere (die jüngsten oben), dann reine Kontakte. Die Suche findet auch Personen; wer zu keiner Firma gehört, steht für sich.
- **Akte eines Unternehmens** (Klick darauf): Personen, Vorgänge, offene Fragen und ein gemeinsamer Verlauf über alle Vorgänge, rechts der nächste Schritt. Neue Vorgänge und Personen legst du direkt dort an.
- **Vorgänge:** ein Thema mit einem Kontakt, einer Stufe, einem nächsten Schritt und einem Termin. Oben stehen die Kennzahlen, der Balken zeigt die Stufe. Überfällige Termine sind markiert, beendete Vorgänge stehen am Ende; suchen und nach Stufe filtern geht über der Liste.
- **Akte** (Klick auf einen Vorgang): oben die Stufenleiste, darunter offene Fragen und Verlauf, rechts nächster Schritt und Kontakt. Beim Antworten lassen sich nächster Schritt und Termin gleich mit ändern. *Eintrag hinzufügen* hält Telefonate, E-Mails, Termine, Notizen und neue Fragen fest.
- **Offene Fragen:** alle unbeantworteten Fragen an einem Ort, die Zahl steht am Reiter. Eine Antwort landet mit Name und Datum im Verlauf des Vorgangs.
- **Kontakte:** alle Personen alphabetisch nach Name, mit *Anrede* für die Entwürfe und *LinkedIn-Profil*.
- **Stufen:** Kontakt, Interesse, Angebot, Beauftragt, Geleistet, Abgerechnet, Bezahlt, Beendet. Jeder Wechsel steht im Verlauf. *Bezahlt* und *Beendet* gelten als abgeschlossen.

### Woher die Unternehmen kommen
Es gibt nichts anzulegen oder zu verknüpfen: Alle Kontakte mit derselben Firma bilden ein Unternehmen. Bei neuen Kontakten erkennt das CRM die Firma auch ohne Rechtsform („Beispiel“ statt „Beispiel GmbH“) und, wenn sie fehlt, an der Domain der E-Mail-Adresse. Das gilt für dich, KI-Mitarbeiter und den E-Mail-Abgleich, aber nur bei einem eindeutigen Treffer und nie bei Adressen wie `gmail.com`.

Steht ein Unternehmen doppelt in der Liste, öffne eines davon, wähle **Bearbeiten** und gib ihm den Namen des anderen: Beide werden zusammengeführt. Das lässt sich nur von Hand wieder trennen (Firma bei den einzelnen Kontakten ändern).

## Was das Werkzeug tut
`Crm`: `search`, `read`, `questions` (Wirkung Lesen); `create`, `update`, `log`, `answer` (Wirkung Intern). Löschen können KI-Mitarbeiter nicht.

- Vorhandene Kontakte werden an E-Mail oder Name erkannt, ein laufender Vorgang mit gleichem Titel wird nicht doppelt angelegt.
- `search` ohne Suchwort zeigt laufende Vorgänge, `stage` auch abgeschlossene einer Stufe.
- Dieselbe Frage wird zu einem Vorgang nur einmal gestellt; ist sie beantwortet, bekommt der KI-Mitarbeiter die Antwort zurück.
- In Läufen von außen, etwa durch eine fremde E-Mail, ist das CRM gesperrt.
- Das Werkzeug braucht kein Sprachmodell und kostet nichts extra.

## Wenn etwas nicht klappt
| Anzeige | Ursache | Lösung |
|---|---|---|
| Menüpunkt *CRM* fehlt | Recht fehlt oder gerade erst vergeben | Schritt 1; danach die Seite neu laden (bis zu 1 Minute) |
| „Dafür fehlt die Berechtigung.“ | Recht wurde inzwischen geändert | Seite neu laden |
| Postfach: „Anmeldung fehlgeschlagen“ | Server, Benutzername oder Passwort falsch; oft ist ein App-Passwort nötig | Postfach bearbeiten und das richtige Passwort eintragen |
| Postfach „Gestört“: Verbindung unterbrochen | Mailserver nicht erreichbar oder Passwort geändert | Der nächste Abgleich versucht es erneut und holt Versäumtes nach; sofort mit *Jetzt abgleichen* |
| Postfach „Prüfen“: noch nichts gelesen aus einem Ordner | nach drei Tagen ohne E-Mail, meist ein falscher Ordnername | Postfach bearbeiten und den richtigen Ordner auswählen; die übrigen Ordner laufen weiter |
| Postfach „Prüfen“: Ältere E-Mails … | Zusatzpaket `n8n-nodes-imap` fehlt, Ordner umbenannt oder Mailserver nicht erreichbar | Paket: *Einstellungen → Plugins → Installiert → Reparieren*, sonst Ursache beheben; das CRM versucht es von selbst weiter, in Abständen von höchstens 6 Stunden. Neue E-Mails laufen weiter |
| Abgleich „Teilweise“ | Das Sprachmodell hat für einzelne Firmen nicht geantwortet | nichts zu tun, bis zu drei Versuche |
| *Heute dran*: „Gesendet? Im Postfach nicht gefunden“ | E-Mail nicht abgeschickt, der Ordner für Gesendetes ist nicht ausgewählt, oder der Abgleich hielt sie für unwichtig | senden oder *Ist raus*; Ordner unter *Bearbeiten* beim Postfach prüfen |
| *Heute dran*: Feld statt E-Mail-Entwurf | Entwürfe aus, Tageslimit erreicht oder der Entwurf wurde verworfen | *KI-Auswertung → Einstellen*; sonst selbst schreiben |
| *Heute dran*: Knopf *Abgeben* fehlt | Der Schritt ist ein Termin oder eine offene Zahlung, der Vorgang ist schon abgegeben, oder dir fehlt das Recht auf Aufgaben | *Benutzer → Berechtigungen → Aufgaben* prüfen |
| *Abgegeben*: „Aufgabe nicht verfügbar“ | Aufgabe gelöscht, oder du darfst sie nicht sehen | *Zurückholen*, dann ist der Schritt wieder bei dir |
| „Diese E-Mail liegt in keinem verbundenen Postfach mehr.“ | gelöscht, oder das Postfach ist nicht verbunden | im Mailprogramm nachsehen |
| Original-E-Mail anzeigen: „Postfach ist gerade nicht erreichbar …“ | Mailserver, Passwort oder fehlendes Zusatzpaket | Postfach auf der Einrichtungsseite prüfen; Paket `n8n-nodes-imap` fehlt: *Einstellungen → Plugins → Installiert → Reparieren* |
| KI-Mitarbeiter: „Mehrere Kontakte passen“ | Name mehrfach vorhanden | Person mit Firma oder E-Mail nennen |
| KI-Mitarbeiter: „in Läufen von außen nicht verfügbar“ | Lauf kam von einem fremden Absender | gewollt; intern beauftragen |

## Daten und Betrieb ohne Portal
- Tabellen *plugin crm · Contacts*, *· Deals*, *· Entries*, auch direkt in n8n pflegbar: `Deals.contactId` und `Entries.dealId` verweisen auf die `id`, Datumsfelder sind Text `JJJJ-MM-TT`, eine offene Frage ist ein Eintrag mit `kind` = `Frage` und leerem `answer`. Ein Unternehmen hat keine eigene Tabelle: Es sind alle Zeilen in *Contacts* mit derselben `company`; eine Zeile ohne `name` trägt seine eigenen Angaben (Zentrale, Notiz). `brief`, `briefKey` und `briefAt` schreibt nur der Workflow *plugin crm · Briefs*; geleert entsteht die Lage in der nächsten Nacht neu. In *Deals* stehen seit 1.7 zusätzlich `stepAt` (seit wann der nächste Schritt gilt), `mailedAt` (E-Mail geöffnet, noch nicht im Postfach gefunden) sowie `draft` und `draftKey` (schreibt nur der Workflow *plugin crm · Drafts*), seit 1.10 `task` (abgegebene Aufgabe als JSON; geleert ist der Schritt wieder bei euch); in *Contacts* `salutation` (`Du`, `Sie` oder leer).
- E-Mail-Abgleich: *· Mailboxes* (Postfächer ohne Passwort), *· Mails* (vorgemerkte E-Mails), *· MailRuns* (Protokoll); `Entries.mailId` ist die Kennung der E-Mail. Je Postfach gibt es einen Workflow *plugin crm · Postfach …*, nicht von Hand ändern. Uhrzeit und Grenzen stehen im Workflow *plugin crm · Mail Sync*. Ältere E-Mails liest *plugin crm · History*, Lesestand in `Mailboxes.historyState`; wartende stehen mit `status` = `history` in *Mails*, höchstens ein Monat auf einmal, und werden nach der Auswertung geleert.
- Das Plugin läuft ohne Portal weiter, auch der Abgleich; KI-Mitarbeiter nutzen es dann wie gewohnt.
- Löschen eines Kontakts entfernt ihn samt Vorgängen und Verlauf endgültig. In Sicherungen der Datenbank bleibt er bis zu deren Ablauf.
- Entfernen des Plugins ohne Haken *mit Daten* lässt Tabellen und Postfächer stehen; gelesen wird dann nichts mehr. Nach einer Neuinstallation verbindet der nächste Abgleich die Postfächer wieder. Mit Haken verschwinden auch die gespeicherten Zugänge.

## Grenzen
- Eine Stufenliste für alle; keine Beträge, keine Umsatzprognose, keine Konzernstrukturen; eine Person gehört zu höchstens einem Unternehmen.
- Verlaufseinträge lassen sich nicht nachträglich ändern; einen Fehler mit einem neuen Eintrag richtigstellen.
- Der E-Mail-Abgleich liest keine Anhänge und keine Kalender; Termine kann ein KI-Mitarbeiter eintragen.
- Gedacht für einige tausend Einträge: Jeder Aufruf liest die drei Tabellen ganz. Listen zeigen höchstens 500 Zeilen, ein Verlauf die neuesten 200.
