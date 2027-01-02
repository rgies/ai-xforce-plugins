# LinkedIn

Beiträge auf dem eigenen Profil und der Unternehmensseite veröffentlichen, sofort oder zum Termin, und sehen, wie sie wirken. KI-Mitarbeiter legen Beiträge vor und lesen die Kennzahlen; veröffentlicht wird nur, was ein Mensch freigegeben hat.

Dazu **Kontakte**: fünf neue Menschen, die zu euch passen, wer euch neu folgt und wer eure Beiträge mag oder kommentiert, jeweils mit Einschätzung und einem Textvorschlag.

**Aufwand:** etwa 10 Minuten. Für Unternehmensseite und Kennzahlen kommt die Prüfung durch LinkedIn dazu, die dauern kann.

## Voraussetzungen
- AI-XForce mit Plugin-Vertrag 11, Rolle Administrator.
- n8n ist über eine öffentliche https-Adresse erreichbar (für die Anmeldung bei LinkedIn).
- Eine LinkedIn-Unternehmensseite, die ihr verwaltet. LinkedIn verlangt sie für jede App, auch wenn nur auf dem Profil veröffentlicht wird.

## Welche LinkedIn-App?
| Produkt der App | Kann | Freigabe |
|---|---|---|
| **Community Management API** (empfohlen) | Profil, Unternehmensseite und Kennzahlen | prüft LinkedIn; die App darf keine anderen Produkte haben |
| **Share on LinkedIn** und **Sign In with LinkedIn using OpenID Connect** | nur Profil, keine Kennzahlen | sofort |

Tipp: Mit der zweiten Variante anfangen und nach der Freigabe in Schritt 1 wechseln. Beiträge und Entwürfe bleiben.

## Einrichten
*Einstellungen → Plugins → Verfügbar → LinkedIn → Installieren*, Zugriffe bestätigen. Dann auf der Seite des Plugins:

1. **LinkedIn-App eintragen:** Im [LinkedIn Developer Portal](https://www.linkedin.com/developers/apps) eine App anlegen, das Produkt wählen und unter *Auth* die Weiterleitungs-URL von der Plugin-Seite eintragen. Client ID und Client Secret auf der Plugin-Seite speichern.
2. **Bei LinkedIn anmelden:** Link *In n8n anmelden* öffnen, *Connect my account* wählen und mit dem Konto anmelden, auf dessen Profil die Beiträge erscheinen sollen.
3. **Verbindung prüfen:** zeigt Profil, Unternehmensseite und ob Kennzahlen freigegeben sind. Verwaltet das Konto mehrere Seiten, dort eine wählen.
4. **Benutzer berechtigen** (*Einstellungen → Benutzer → … → Berechtigungen*):

| Recht | Erlaubt |
|---|---|
| Keine | Der Menüpunkt fehlt. |
| Lesen | Beiträge, Entwürfe, Kennzahlen und Kontakte ansehen |
| Bearbeiten | zusätzlich Entwürfe schreiben und ändern, vorhandene Beiträge verfolgen, Kontakte bearbeiten und aktualisieren |
| Verwalten | zusätzlich veröffentlichen, planen und löschen, **im Namen des verbundenen Kontos**, und die Kontaktsuche einstellen |

5. **KI-Mitarbeiter (freiwillig):** in der Personalakte unter *Fähigkeiten* **LinkedIn_Post_Publish** (Beiträge vorlegen) und **LinkedIn_Stats_Read** (Kennzahlen lesen) freigeben.

**Alle 60 Tage neu anmelden:** So lange gilt eine LinkedIn-Anmeldung. Zehn Tage vorher erscheint ein Hinweis; dann Schritt 2 und 3 wiederholen.

## Beiträge
- **Formate:** Text, Text mit einem Bild (PNG, JPEG) oder Karussell (PDF, je Seite eine Karte). Dateien gibt ein KI-Mitarbeiter mit; im Portal entstehen Textbeiträge. Videos gehen noch nicht, die Dateiablage nimmt sie nicht an.
- **Freigabe:** Ein KI-Mitarbeiter löst eine Freigabe in der Nachrichtenzentrale aus. Auf Autonomiestufe 5 gibt es dort keine; dann liegt der Beitrag als Entwurf unter *LinkedIn → Entwürfe und Termine*. LinkedIn untersagt, KI-Texte ohne Beteiligung eines Menschen zu veröffentlichen.
- **Termin:** wird auf fünf Minuten genau eingehalten. Kommt die Freigabe mehr als eine Stunde nach dem Termin, wird daraus ein Entwurf. Ändert jemand ohne „Verwalten“ einen geplanten Text, ist der Termin aufgehoben.
- **Ohne gültige Anmeldung** bleibt ein Termin stehen und wird stündlich erneut versucht, nach 12 Stunden gilt er als verpasst.
- **Stand „Unklar“:** LinkedIn hat nicht eindeutig geantwortet. Bitte im Profil nachsehen und das Ergebnis eintragen; von selbst wiederholt das Plugin nie, damit nichts doppelt erscheint.

## Kennzahlen
Jede Nacht um 5:40 Uhr: Aufrufe, erreichte Personen, Reaktionen, Kommentare, Reposts, Gespeichert, Link-Klicks, Profilaufrufe und neue Follower je Beitrag, dazu das ganze Profil der letzten 28 Tage. *Aktualisieren* holt die Zahlen eines Beitrags sofort. Für Unternehmensseiten liefert LinkedIn „Gespeichert“, Profilaufrufe und Follower je Beitrag nicht.

- **Interaktion:** Reaktionen, Kommentare, Reposts und Gespeichert je Aufruf.
- **„2,4× üblich“:** Aufrufe im Vergleich zum mittleren Wert der letzten 30 Beiträge auf demselben Ziel; ab fünf Beiträgen, die mindestens sieben Tage online sind.
- **Für KI-Mitarbeiter:** `LinkedIn_Stats_Read` nennt ab zehn Beiträgen, die mindestens sieben Tage online sind, auch das Übliche und die stärksten, schwächsten und meistdiskutierten Beiträge des letzten Jahres. Das ist eine Anregung für den nächsten Beitrag, kein Beweis: Bei wenigen Beiträgen wirken Zeitpunkt und Zufall stark mit.
- **Selbst geschriebene Beiträge:** *Vorhandenen Beitrag verfolgen* mit dem Link zum Beitrag.
- **Takt:** Neue Apps dürfen je Konto 100 Abrufe am Tag, ein Profilbeitrag braucht neun. Deshalb jede Nacht höchstens acht Profilbeiträge: neue täglich, nach 14 Tagen alle 3 Tage, nach 90 Tagen alle 14 Tage, nach einem Jahr nicht mehr. Nach der Freigabe des *Standard Tier* durch LinkedIn lässt sich `maxPosts` im Workflow *plugin linkedin · Stats* erhöhen.

## Kontakte
Der Reiter *Kontakte* funktioniert auch ohne LinkedIn-App und Anmeldung. Gesendet wird immer auf LinkedIn und von euch: *Kopieren und LinkedIn öffnen* legt den Text in die Zwischenablage und öffnet das Profil oder den Kommentar.

| Liste | Woher | Einrichten |
|---|---|---|
| **Neue Vorschläge** | Websuche nach öffentlichen LinkedIn-Profilen, die KI wählt aus und begründet | *Suche einstellen* |
| **Likes und Kommentare** | LinkedIn-Mails im verbundenen Postfach, oder das Lesezeichen | Einrichtungsseite |
| **Neue Follower** | das Lesezeichen (LinkedIn verschickt dazu in der Regel keine E-Mail) | Einrichtungsseite |

- **Suche einstellen:** Funktionen, Region, Branche, Themen, Ausschlüsse, Aktivität, Anzahl, Schreibstil. Jede Suche nimmt reihum andere Funktionen und Themen.
- **Worum es mir geht:** ein bis zwei Sätze über euch. Jeder Textvorschlag besteht aus Anrede mit Bezug zur Person, einem Satz daraus und einer Frage. Ohne diese Angabe fehlt der Person der Grund, warum ihr schreibt. Wird sie oder der Schreibstil geändert, schreibt das Plugin die offenen Texte neu (ein Aufruf, unter 1 US-Cent).
- **Takt:** täglich, alle drei Tage, wöchentlich, alle zwei Wochen (morgens um 6:20 Uhr) oder aus. *Jetzt aktualisieren* geht immer. Aufgefüllt wird bis zur eingestellten Zahl: Liegen noch alle Vorschläge offen, wird nicht gesucht.
- **Passt nicht:** Die Person wird ein Jahr lang nicht wieder vorgeschlagen.
- **Lesezeichen:** auf der Einrichtungsseite kopieren und am Computer als Adresse eines neuen Lesezeichens einfügen. Auf LinkedIn die Follower, die Mitteilungen oder die Liste der Reaktionen an einem Beitrag öffnen, anklicken, unter *Von LinkedIn übernehmen* einfügen. Es kopiert nur, was ihr gerade seht (höchstens 25 Personen), und verschickt nichts. In der LinkedIn-App auf dem Handy gibt es keine Lesezeichen.
- **Postfach:** IMAP-Zugang des Postfachs, in dem die LinkedIn-Mails ankommen. Abgerufen werden nur E-Mails von linkedin.com im Posteingang, nichts wird verändert. Auf LinkedIn unter *Einstellungen → Benachrichtigungen* für Kommentare und Reaktionen die E-Mail einschalten.

**Grenzen:** Die Websuche kennt nur öffentliche Angaben und ist nicht immer aktuell; die Firmengröße steht selten dabei. Vor dem Schreiben das Profil ansehen.

## Datenschutz, Regeln und Kosten
- **LinkedIn-Schnittstelle:** Daraus speichert das Plugin eigene Beitragstexte und Summen, nie Personen. LinkedIn verbietet, diese Daten für Kundenlisten, CRM oder Leads zu nutzen.
- **Kontakte:** kommen nicht aus der Schnittstelle. Gespeichert werden Name, Funktion, Firma, Ort, Profiladresse, bei Kommentaren der Text. Nach *Erledigt* oder *Passt nicht* bleiben nur Name und Profil. Gelöscht wird nach 90 Tagen, entschiedene Vorschläge nach einem Jahr. Wer Daten fremder Personen speichert, muss sie nach Art. 14 DSGVO in der Regel informieren; bitte mit eurem Datenschutz klären.
- **Was an die KI geht:** Suchparameter und bekannte Profilkennungen an die Websuche, Suchergebnisse, Namen und Kommentare an das Systemmodell *Schnell*. Läufe der Websuche speichert n8n nach seinen üblichen Fristen, die des Plugins nicht.
- Bilder und PDF gehen schon beim Vorlegen zu LinkedIn; sichtbar werden sie erst mit dem Beitrag.
- **Kennzahlen und KI:** *LinkedIn_Stats_Read* gibt eigene Summen an das Sprachmodell des KI-Mitarbeiters. Die [KI-Regeln für LinkedIn-Daten](https://learn.microsoft.com/en-us/linkedin/marketing/developer-ai-policy) schränken KI-Eingaben ein und nennen Statistiken nicht ausdrücklich. Wer das vermeiden will, gibt das Werkzeug nicht frei; die Seiten im Portal brauchen es nicht.
- **Kosten:** Beiträge und Kennzahlen kosten nichts. Kontakte: rund 3,5 US-Cent je Suche (höchstens zwei je Aktualisierung) und unter 1 US-Cent je Auswertung. Den Monat zeigt die Seite; die Suche ist dort ein Richtwert.

## Fehler beheben
| Meldung | Lösung |
|---|---|
| Anmeldung fehlt oder ist abgelaufen | Schritt 2 und 3 wiederholen. |
| LinkedIn erlaubt das mit dieser App oder Rolle nicht | Produkt der App prüfen; für die Unternehmensseite muss das Konto dort Administrator sein. |
| Tageslimit erreicht | Bis morgen warten. |
| Keine neuen passenden Personen gefunden | Region weiter fassen, mehr Funktionen oder Themen eintragen, Ausschlüsse lockern. |
| Kontakte: Nicht geklappt | *Jetzt aktualisieren*. Bleibt es dabei, unter *System Setup* den OpenAI-Schlüssel prüfen. |
| LinkedIn-Schnittstelle abgelaufen | Plugin aktualisieren (LinkedIn schaltet jede Version nach etwa einem Jahr ab). |

## Entfernen
*Einstellungen → Plugins → Installiert → Entfernen*. Veröffentlichte Beiträge bleiben auf LinkedIn. Geplante Beiträge gehen dann nicht mehr online.
