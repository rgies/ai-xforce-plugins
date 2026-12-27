# LinkedIn

Beiträge auf dem eigenen Profil und der Unternehmensseite veröffentlichen, sofort oder zum Termin, und sehen, wie sie wirken. KI-Mitarbeiter legen Beiträge vor und lesen die Kennzahlen; veröffentlicht wird nur, was ein Mensch freigegeben hat.

**Aufwand:** etwa 10 Minuten. Für Unternehmensseite und Kennzahlen kommt die Prüfung durch LinkedIn dazu, die dauern kann.

## Voraussetzungen
- AI-XForce mit Plugin-Vertrag 7, Rolle Administrator.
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
| Lesen | Beiträge, Entwürfe und Kennzahlen ansehen |
| Bearbeiten | zusätzlich Entwürfe schreiben und ändern, vorhandene Beiträge verfolgen |
| Verwalten | zusätzlich veröffentlichen, planen und löschen, **im Namen des verbundenen Kontos** |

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
- **Selbst geschriebene Beiträge:** *Vorhandenen Beitrag verfolgen* mit dem Link zum Beitrag.
- **Takt:** Neue Apps dürfen je Konto 100 Abrufe am Tag, ein Profilbeitrag braucht neun. Deshalb jede Nacht höchstens acht Profilbeiträge: neue täglich, nach 14 Tagen alle 3 Tage, nach 90 Tagen alle 14 Tage, nach einem Jahr nicht mehr. Nach der Freigabe des *Standard Tier* durch LinkedIn lässt sich `maxPosts` im Workflow *plugin linkedin · Stats* erhöhen.

## Datenschutz, Regeln und Kosten
- Gespeichert werden eigene Beitragstexte und Summen, nie Personen, die reagiert haben. LinkedIn verbietet, solche Daten für Kundenlisten, CRM oder Leads zu nutzen.
- Bilder und PDF gehen schon beim Vorlegen zu LinkedIn; sichtbar werden sie erst mit dem Beitrag.
- **Kennzahlen und KI:** *LinkedIn_Stats_Read* gibt eigene Summen an das Sprachmodell des KI-Mitarbeiters. Die [KI-Regeln für LinkedIn-Daten](https://learn.microsoft.com/en-us/linkedin/marketing/developer-ai-policy) schränken KI-Eingaben ein und nennen Statistiken nicht ausdrücklich. Wer das vermeiden will, gibt das Werkzeug nicht frei; die Seiten im Portal brauchen es nicht.
- Kein Sprachmodell im Plugin, keine Modellkosten. Kosten entstehen nur im Lauf eines KI-Mitarbeiters.

## Fehler beheben
| Meldung | Lösung |
|---|---|
| Anmeldung fehlt oder ist abgelaufen | Schritt 2 und 3 wiederholen. |
| LinkedIn erlaubt das mit dieser App oder Rolle nicht | Produkt der App prüfen; für die Unternehmensseite muss das Konto dort Administrator sein. |
| Tageslimit erreicht | Bis morgen warten. |
| LinkedIn-Schnittstelle abgelaufen | Plugin aktualisieren (LinkedIn schaltet jede Version nach etwa einem Jahr ab). |

## Entfernen
*Einstellungen → Plugins → Installiert → Entfernen*. Veröffentlichte Beiträge bleiben auf LinkedIn. Geplante Beiträge gehen dann nicht mehr online.
