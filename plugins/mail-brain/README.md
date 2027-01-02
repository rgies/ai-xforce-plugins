# Mail Brain – Das intelligente E-Mail-Gedächtnis

„Was haben wir der Beispiel GmbH im Herbst angeboten?“ „Wer hat zuletzt Fehler E42 gemeldet, und was half?“ Mail Brain liest gemeinsame Postfächer wie Vertrieb oder Support ein. KI-Mitarbeiter beantworten daraus Fragen, über alle Postfächer hinweg und mit den E-Mails als Quelle. Auf Wunsch verbindet jeder zusätzlich sein **eigenes Postfach**, das nur er selbst befragen kann.

**Aufwand:** etwa 5 Minuten für das erste Postfach.

## Voraussetzungen
- AI-XForce mit Plugin-Vertrag 12 (Portal und n8n-Kern aktuell, PostgreSQL mit pgvector; Version 1.1 läuft mit Vertrag 10), Rolle Administrator.
- Der Server erreicht `registry.npmjs.org`: Das freie n8n-Zusatzpaket [`n8n-nodes-imap`](https://www.npmjs.com/package/n8n-nodes-imap) installiert das Plugin selbst mit (ab 1.2). n8n allein kann ältere E-Mails nicht nachlesen.
- Ein Postfach mit IMAP-Zugang. Microsoft 365 und Exchange Online erlauben IMAP nicht mehr mit Passwort und gehen deshalb noch nicht.

## Schritt 1 · Sammelpostfächer verbinden
**Hier nur gemeinsame Postfächer:** Jeder, der mit einem berechtigten KI-Mitarbeiter arbeitet, kann nach allen Inhalten fragen. Persönliche verbindet jeder selbst, siehe Schritt 3.

1. *Einstellungen → Plugins → Verfügbar → Mail Brain → Installieren*, Zugriffe bestätigen.
2. Auf der Seite des Plugins **Postfach verbinden**: Adresse, Passwort und IMAP-Server eintragen (Anleitung des Anbieters, Stichwort „IMAP“), dann **Prüfen und verbinden**. Bei Google ein [App-Passwort](https://support.google.com/accounts/answer/185833) anlegen, Server `imap.gmail.com`.
3. Weitere Postfächer genauso, bis zu 20.

| Einstellung | Bedeutung |
|---|---|
| Ältere E-Mails | So weit reicht das Gedächtnis vor dem Verbinden zurück: nur neue, 3, 12, 24 oder 36 Monate. Später verlängern liest den Rest nach; verkürzen löscht nichts. |
| Newsletter und Verteiler | *Auslassen* (Voreinstellung) oder *Mit aufnehmen* |
| Ordner | Gewählt werden der Posteingang und, wenn erkannt, der Ordner für Gesendetes. Unter **Bearbeiten** kreuzt du andere an, höchstens 10. |

Ältere E-Mails kommen im Hintergrund dazu, bei mehreren tausend kann das einige Stunden dauern. Der Status zeigt so lange *Liest ein*. Danach kommen neue alle 10 Minuten dazu.

## Schritt 2 · KI-Mitarbeiter einbinden
In der Personalakte unter *Fähigkeiten* **Mail_Brain_Ask** freigeben. Dann im Chat einfach fragen. Je genauer Name, Firma, Thema oder Zeitraum, desto besser die Antwort.

## Schritt 3 · Persönliche Postfächer erlauben (freiwillig)
1. Administrator: auf der Seite des Plugins unter *Einstellungen und Verbrauch* **Persönliche Postfächer** auf *Erlaubt* stellen (Voreinstellung: aus).
2. Jeder für sich: im Portal unter *Profil → Mein Postfach* das eigene Postfach verbinden, höchstens drei.
3. Im Chat nach dem eigenen Postfach fragen: „Was habe ich Anna **in meinem Postfach** zum Workshop zugesagt?“ Ohne diesen Hinweis suchen KI-Mitarbeiter nur in den gemeinsamen Postfächern.

| Frage | Antwort |
|---|---|
| Wer kann danach fragen? | Nur der Besitzer, nur in einem Chat, in dem er der einzige Mensch ist. Nicht in Aufgaben, Delegationen oder gemeinsamen Gesprächen, auch kein Administrator. |
| Was passiert mit dem Chat? | Sobald etwas aus dem eigenen Postfach einfließt, ist er **privat**: Niemand lässt sich dazuholen, Company Brain, Learning Brain und Langzeitgedächtnis lernen nichts daraus, und jede Aktion mit Wirkung (senden, speichern, ändern) braucht deine Freigabe. |
| Was sieht der Administrator? | Name und Zustand, keine Adresse und keinen Inhalt. Er kann ein Postfach entfernen, zum Beispiel wenn jemand das Unternehmen verlässt. |
| Was passiert beim Abschalten? | Persönliche Postfächer werden nicht mehr gelesen und nicht durchsucht. Gelöscht wird erst beim Entfernen. |

Wer direkten Zugang zu n8n oder zur Datenbank hat, kann Inhalte technisch weiterhin lesen.

## Was das Werkzeug tut
- Sucht nach Bedeutung **und** Wortlaut, auf Wunsch nur bei einer Person oder Firma, in einem Postfach oder Zeitraum.
- Liest die besten Fundstellen samt Verlauf, denn die Antwort steht oft erst in der nächsten E-Mail.
- Antwortet knapp mit Belegen wie `[2]` und nennt dazu Datum, Absender und Betreff. Quellen, die es nicht gibt, fallen weg. Ohne Beleg heißt es „nicht belegt“.
- Es kann nur lesen. In Läufen von außen, etwa durch eine fremde E-Mail, ist es gesperrt.

## Was gespeichert wird
- Absender, Empfänger, Betreff, Datum, der neue Text ohne Zitate (höchstens 20.000 Zeichen) und die Namen der Anhänge, im Suchindex dieser Installation.
- Nie gespeichert: Inhalte von Anhängen, automatische Abwesenheitsnotizen, Absender mit gescheiterter Echtheitsprüfung (DMARC) und, je nach Einstellung, Newsletter.
- Im Postfach ändert sich nichts: Keine E-Mail wird als gelesen markiert, verschoben oder gelöscht.
- Dieselbe E-Mail in zwei Postfächern steht einmal im Gedächtnis.
- **Aufbewahrung:** Voreinstellung 3 Jahre, einstellbar von 1 bis 10. Älteres löscht Mail Brain nachts.
- **Entfernen** eines Postfachs löscht seine E-Mails aus dem Gedächtnis und den gespeicherten Zugang. Wird eine E-Mail im Postfach gelöscht, bleibt sie im Gedächtnis, bis die Aufbewahrung endet.

Der Text der E-Mails geht zum Einlesen an das Embedding-Modell und je Frage in Auszügen an das Systemmodell *Schnell*, also an den dort eingestellten Anbieter.

## Kosten
Grobe Werte mit den Standardmodellen (Preise Dezember 2026):

| Wofür | Kosten |
|---|---|
| Einlesen | rund 0,01 $ je 1.000 E-Mails, einmalig |
| Eine Frage | meist unter 0,002 $, dazu der KI-Mitarbeiter selbst |

Das Tageslimit (Voreinstellung 100 Fragen) gilt für alle KI-Mitarbeiter zusammen. Die Seite des Plugins zeigt Verbrauch und Kosten des Monats.

## Wenn etwas nicht klappt
| Anzeige | Ursache | Lösung |
|---|---|---|
| „In n8n fehlt das freie Zusatzpaket“ | `n8n-nodes-imap` wurde in n8n entfernt oder lädt nicht | *Einstellungen → Plugins → Installiert → Reparieren*, dann noch einmal verbinden |
| „Anmeldung fehlgeschlagen“ | Server, Benutzername oder Passwort falsch; oft ist ein App-Passwort nötig | Angaben prüfen |
| *Gestört* mit Ordnername | Ordner umbenannt, Mailserver nicht erreichbar oder Passwort geändert | Mail Brain versucht es weiter, in immer größeren Abständen (höchstens 6 Stunden); sofort mit **Jetzt lesen** |
| „Speichern fehlgeschlagen“ | Suchindex oder Embedding-Modell nicht erreichbar | nichts zu tun, dieselben E-Mails kommen beim nächsten Versuch |
| „Das Gedächtnis ist voll“ | 50.000 E-Mails erreicht | kürzer aufbewahren oder ein Postfach entfernen |
| *Wird entfernt* bleibt stehen | Löschen wurde unterbrochen | noch einmal **Entfernen** |
| Antwort „nicht belegt“ | Es gibt keine passende E-Mail, oder ein Filter war zu eng | ohne Person oder Zeitraum fragen |

## Daten und Betrieb ohne Portal
- Tabellen *plugin mail-brain · Mailboxes* (Postfächer ohne Passwort) und *· State* (Einstellungen, Verbrauch je Tag). Die E-Mails stehen in den Tabellen des Kern-Workflows *Search Index*.
- Import, Suche und nächtliches Löschen laufen ohne Portal weiter. Grenzen und Takt stehen im Knoten *Configuration* der Workflows *plugin mail-brain · Import* und *· Tool*.
- Entfernen des Plugins ohne Haken *mit Daten* lässt Postfächer und Gedächtnis stehen, gelesen wird dann nichts mehr. Mit Haken verschwindet alles, auch die Zugänge.

## Grenzen
- Anhänge werden nicht gelesen.
- Zählfragen („Wie viele Beschwerden im November?“) beantwortet Mail Brain nur aus den gelesenen Fundstellen, nicht als Statistik.
- Höchstens 50.000 E-Mails je Installation.
- Mail Brain und CRM verbinden ihre Postfächer getrennt.
