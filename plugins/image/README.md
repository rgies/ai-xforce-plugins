# Bildgenerator

KI-Mitarbeiter generieren Bilder nach euren Stilvorlagen und eurer CI, auf Wunsch auf Basis eines Ausgangsbilds (zum Beispiel ein Porträt, das im Bild erhalten bleiben soll). Genutzt werden die Bildmodelle der Anbieter, die im System Setup eingerichtet sind (OpenAI, Google Gemini); das Plugin hat keinen eigenen Zugang. Das Ergebnis ist ein Smart File des Auftrags.

**Aufwand:** etwa 5 Minuten (CI und Stilvorlagen anpassen).

## Voraussetzungen
- AI-XForce mit Plugin-Vertrag 5 (Kern-Workflow *Model Image*), Rolle Administrator.
- Mindestens ein Anbieter mit Bildmodellen unter *System Setup → KI-Anbieter* (OpenAI oder Google Gemini).

## Installieren
*Einstellungen → Plugins → Verfügbar → Bildgenerator → Installieren*, Zugriffe bestätigen. Danach *Installiert → Öffnen*: Beim ersten Öffnen legt die Seite die Einstellungen und fünf Standard-Stilvorlagen an.

## Schritt 1 · Bildmodelle
Zwei Auswahlen: **Neu generieren** (nur aus der Beschreibung) und **Mit Ausgangsbild generieren** (meist teurer; nur Modelle, die ein Ausgangsbild annehmen). Standard ist das *Systemmodell Bild*; ein Wechsel unter *System Setup → KI-Modelle* gilt dann auch hier.

## Schritt 2 · CI
Gilt für alle Stilvorlagen: **Schrift Headline**, **Branding** (Text im Bild, z. B. die Domain; leer = kein Branding), **Schrift Branding** und **Textregeln**. Ein leeres Feld lässt seine Zeile im Prompt weg.

## Schritt 3 · Stilvorlagen
Je Stilvorlage: **Name** (danach und nach dem Stil wählt der Agent, daher den Verwendungszweck nennen, z. B. `social`, `blog`), **Format** (Seitenverhältnis oder „Agent wählt“), **Branding** (Ja, Nein, „Agent wählt“), **Stil** (steht im Prompt direkt nach dem Motiv; `{Format}` wird durch das Format ersetzt) und optional ein **festes Ausgangsbild** (https-Adresse) mit einer **Anweisung** dazu (z. B. „die Person unverändert erhalten“). Ein Ausgangsbild, das der Agent mitgibt, ersetzt das feste. Höchstens 30 Stilvorlagen.

Die **Prompt-Vorschau** zeigt für die erste bzw. gerade bearbeitete Stilvorlage genau den Prompt, den das Bildmodell erhält.

## Schritt 4 · Werkzeug freigeben
In der Personalakte des KI-Mitarbeiters unter *Fähigkeiten* **Image Generate** freigeben. Wirkung intern (legt ein Smart File an).

## Was das Werkzeug tut
`Image_Generate` mit `prompt` (nur die Bildidee, ohne Titel), `style` (Stilvorlage; leer oder unbekannt = der Agent bekommt die Auswahl, ohne Bild und ohne Kosten; bei nur einer Stilvorlage gilt diese), optional `headline`, `image` (Smart File `asset:UUID` aus dem Auftrag als Ausgangsbild), `format` und `branding` (nur wenn die Stilvorlage sie dem Agenten überlässt).

Der Prompt wird aus Bausteinen zusammengesetzt, getrennt durch eine Leerzeile; leere Bausteine entfallen:
1. Motiv des Agenten
2. Stil der Stilvorlage (mit Formatzeile)
3. „Sichtbarer Bildtext und Typografie:“ (nur mit Headline oder Branding)
4. `Headline: "…" — Schrift: …` (nur mit Headline)
5. `Branding: "…" — Schrift: …` (nur bei Stilvorlagen mit Branding und gesetztem Branding-Text)
6. Textregeln
7. bei festem Ausgangsbild der Stilvorlage deren Anweisung im Block `<photo_preservation>`

Das Bild entsteht über den Kern-Workflow *Model Image*, das Ergebnis wird über *Plugin Files* als Smart File abgelegt (7 Tage); der Agent gibt die Referenz `asset:UUID` weiter.

## Wenn etwas nicht klappt
| Anzeige | Ursache | Lösung |
|---|---|---|
| „Kein Bildmodell“ | Kein Anbieter mit Bildmodellen eingerichtet | Schlüssel unter *System Setup → KI-Anbieter* eintragen |
| „Modell prüfen“ / „nicht verfügbar“ | Der Anbieter des gewählten Modells ist nicht mehr eingerichtet | Anderes Modell wählen oder Schlüssel wieder eintragen |
| „… keine Smart Files …“ | Lauf ohne Smart Files (z. B. zeitgesteuerter Auftrag) | Im Chat oder in einem Auftrag mit Smart Files nutzen |
| „festes Ausgangsbild … ließ sich nicht laden“ | Adresse falsch, leitet weiter oder ist nicht öffentlich | Die endgültige https-Adresse des Bilds eintragen (Weiterleitungen folgt das Plugin nicht) |
| „Die headline steht auch im prompt …“ | Der Titel käme doppelt ins Bild | Der Agent formuliert das Motiv ohne Titel und ruft erneut auf |
| „Das Bildmodell hat kein Bild geliefert …“ | Ablehnung durch das Modell (z. B. Inhaltsrichtlinien) oder Anbieterfehler | Motiv umformulieren bzw. später erneut versuchen |

## Daten und Betrieb ohne Portal
- Tabelle *plugin image · Settings*: eine Zeile mit `modelNew`, `modelReference` (`system` = Systemmodell Bild), `titleFont`, `brand`, `brandFont`, `rules`.
- Tabelle *plugin image · Styles*: je Zeile `name`, `format` (`agent` = Agent wählt), `branding` (`yes`, `no`, `agent`), `style`, `image`, `imageNote`.
- Läufe beider Workflows werden nicht gespeichert (Prompts und Bilder).

## Grenzen
- Nur in Läufen mit Smart Files (Chat, E-Mail, Teamplan); zeitgesteuerte Aufträge ohne Smart Files werden abgelehnt.
- Feste Ausgangsbilder nur über https mit öffentlichem Hostnamen, ohne Weiterleitungen, höchstens 20 MiB.
