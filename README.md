# AI-XForce Plugins

Geprüfter Katalog der Plugins für [AI-XForce](https://github.com/rgies/ai-xforce-community). Eine AI-XForce-Installation zeigt diese Liste unter *Einstellungen → Plugins* und installiert nur Plugins von hier, jeweils festgelegt auf eine Prüfsumme. Andere Quellen lassen sich nicht installieren.

| Plugin | Stufe | Werkzeuge |
|---|---|---|
| [Google Kalender](plugins/google-calendar/README.md) | Offiziell | `Google_Calendar` |
| [Google Drive](plugins/google-drive/README.md) | Offiziell | `Google_Drive`, `Google_Drive_Doc`, `Google_Drive_Sheet` |
| [ICS-Kalender](plugins/ics-calendar/README.md) | Offiziell | `Ics_Calendar` |
| [Bildgenerator](plugins/image/README.md) | Offiziell | `Image_Generate` |
| [CRM](plugins/crm/README.md) | Offiziell | `Crm`, Menüpunkt *CRM* |
| [LinkedIn](plugins/linkedin/README.md) | Offiziell | `LinkedIn_Post_Publish`, `LinkedIn_Stats_Read`, Menüpunkt *LinkedIn* |
| [Mail Brain](plugins/mail-brain/README.md) | Offiziell | `Mail_Brain_Ask` |
| [WhatsApp](plugins/whatsapp/README.md) | Offiziell | `Whatsapp_Send`, Auslöser *WhatsApp-Nachrichten* |
| [Zoom](plugins/zoom/README.md) | Offiziell | `Zoom_Meeting` |

## Aufbau
- `plugins/<id>/plugin.json`: Quelle des Plugins (Paketformat 1, Plugin-Vertrag 12, siehe [Workforce-Integration](https://github.com/rgies/ai-xforce-community/blob/main/docs/workforce-integration.md#plugin-paket-format-1-plugin-vertrag-12)); optional `icon.png` (PNG, quadratisch, höchstens 128×128 Pixel und 12 KB).
- `plugins.json`: Autor, Lizenz und Stufe (`official` oder `community`) je Plugin; nur Maintainer ändern diese Datei.
- `dist/` und `catalog.json`: erzeugt mit `node tools/build.mjs`. Die Prüfsumme gilt der kanonischen Form `JSON.stringify(JSON.parse(Paket))`. Ältere Versionen bleiben in `dist/` und stehen im Katalog unter `previous` (Reparatur und Rückfall); nie löschen.
- `tests/`: Tests je Plugin, ohne n8n und ohne externe Dienste (`node --test tests/*.test.mjs`).
- `tools/google_oauth.py`: Bausteine für Plugins mit eigener Google-Verbindung (OAuth-Zugang, Seitenabschnitte, Client per n8n-API).

## Ein Plugin aufnehmen (auch von Dritten)
Per Pull Request mit `plugins/<id>/plugin.json`, README des Plugins, Tests und dem gebauten `dist/` bzw. `catalog.json`.

**Automatisch (CI, `node tools/build.mjs --check`, gleiche Regeln wie die Plugins API):**
1. Paketformat, Version `x.y.z`, Plugin-Vertrag höchstens 12; README vorhanden.
2. Kernbezüge nur über `requires` und nur aus der öffentlichen Kernschnittstelle (Autonomy Gate, Personnel lesend, Portal-Header-Auth, n8n-API, die drei n8n-Adressen; ab Vertrag 4 Plugin Files, ab Vertrag 5 Model Image, ab Vertrag 6 Plugin Ingress und Model Transcribe, ab Vertrag 8 Model Text, ab Vertrag 9 Search Index, ab Vertrag 11 Web Search); keine fest eingetragenen n8n-IDs.
   Modelle nur über Kern-Workflows (Vertrag 5, gilt für alle Verträge): keine Modell- oder KI-Knoten (Chat-Modelle, Embeddings, OpenAI, Gemini, Anthropic, Agent, Chains) und keine eigenen Zugänge zu Modellanbietern.
   Zusatzpakete für n8n (`packages`, ab Vertrag 12): npm-Pakete `n8n-nodes-…` mit fester Version; jeder Knoten, den n8n nicht mitbringt, gehört zu einem davon. Der Kern installiert sie vor dem Plugin.
   Zugriffe (`access`): je Liste höchstens 20 Texte, `internet` bis 253, `coreData` bis 120, `notes` bis 200 Zeichen; sonst zeigt das Portal die Liste vor dem Installieren nicht an.
3. Werkzeuge deklarativ (ab Vertrag 2), Name mit der Plugin-ID (`Google_Calendar` ↔ `google-calendar`), keine reservierten Parameter (`mcpContextHeader`, `xforce`, `mode`, `approvalId`, `tool`, `target`, `effect`, `args`, `display`), Wirkung `read`/`internal`/`external` oder je Parameterwert; der Ziel-Workflow ist nur vom Autonomy Gate aufrufbar.
4. Werkzeugbeschreibung beginnt mit genau einem kurzen Satz (höchstens 120 Zeichen) für die Fähigkeitenansicht der Personalakte, dann Leerzeile, dann die Regeln für den Agenten (nur hier geprüft, die Plugins API prüft es nicht).
5. Plugin-Seite genau unter `ai-xforce/plugin/<id>` mit der Header-Auth des Portals und ohne gespeicherte Läufe; öffentliche Endpunkte nur unter `…/public/` und in `access.public` genannt.
   Auslöser (`triggers[]`, ab Vertrag 6): Art mit der Plugin-ID, höchstens fünf; der Workflow startet KI-Mitarbeiter nur über Plugin Ingress und speichert keine Läufe. Welcher KI-Mitarbeiter läuft, bestimmt der Kern, nie das Plugin.
   Hauptmenüpunkt (`menu`, ab Vertrag 7): höchstens sechs Unterseiten und je ein Satz, was Lesen, Bearbeiten und Verwalten erlauben (`levels`).
   Reiter im Profil (`profile`, ab Vertrag 10): nur ein Name bis 30 Zeichen; den Inhalt liefert die Plugin-Seite.

**Beim Review (Maintainer):**
6. Öffentliche Endpunkte prüfen die Echtheit jeder Anfrage (z. B. Signatur über den Rohinhalt), bevor sie den Inhalt auswerten, und verwerfen Anfragen ohne Signaturkopf oder mit Übergröße schon in der Webhook-Option *Only Run If* (sonst legt n8n je Anfrage einen Lauf mit dem ganzen Inhalt an). Reguläre Ausdrücke auf fremden Texten laufen linear.
   Code-Knoten und HTTP-Aufrufe vollständig gelesen: keine Daten an andere Ziele als die in `access` genannten, keine Geheimnisse in Tabellen, Antworten oder gespeicherten Läufen.
   Zusatzpakete: Lizenz, Herausgeber und Quelltext genau der genannten Version gelesen, ebenso bei jeder neuen Version; nur, was n8n selbst nicht kann.
7. Werkzeugbeschreibung erklärt Wirkung und Grenzen selbst (der Agent sieht nur sie); allgemein formuliert, ohne Annahmen über andere Plugins.
8. Plugin-Daten in eigenen Tabellen und Zugängen, ohne Portal in n8n pflegbar; Identität und Herkunft nur aus `xforce`.
   Mit Search Index (ab Vertrag 9): Die Bereiche (`scopes`) einer Suche stammen nur aus eigenen Tabellen oder aus `xforce`, nie aus Parametern des Agenten; Läufe von außen (`xforce.external`) bekommen keine internen Texte.
   Eigene Workflows ruft ein Plugin nur über einen Ausdruck auf (`={{ '{{PLUGIN_WORKFLOW:<key>}}' }}`): Die Plugins API veröffentlicht alle gleichzeitig, einen festen Verweis auf einen noch unveröffentlichten lehnt n8n ab. Legt ein Plugin im Betrieb selbst Workflows oder Zugänge an, nennt `managed` (ab Vertrag 8) die Tabelle mit den IDs.
   Verbindungen zu Fremddiensten (Google, Microsoft …) stellt jedes Plugin selbst her (eigener Zugang, Einrichtung auf der Plugin-Seite); keine Verbindung aus dem Kern oder aus einem anderen Plugin.
9. Mit Hauptmenüpunkt: Die Seite bietet nur an, was die Stufe des Betrachters erlaubt, prüft sie bei jeder Schreibaktion erneut und beantwortet auch den Aufruf ohne `page` (Einrichtungsseite).
10. Mit Reiter im Profil: Der Aufruf mit `profile: true` zeigt und ändert nur, was der Person in `viewer` gehört; Einrichtung und Daten anderer sind darüber nicht erreichbar. Persönliches liefert ein Werkzeug nur bei `xforce.personalChat`, mit `xforcePrivate: true` in jedem Ergebnis, das Inhalte daraus enthält.
11. Hauptversion erhöht, wenn Werkzeuge entfallen oder sich das Datenmodell anders als durch neue Spalten ändert.

Plugins laufen in n8n mit vollem Vertrauen. Schutz sind diese Prüfung, die feste Prüfsumme und die Bestätigung der angezeigten Zugriffe beim Installieren.

## Lizenz
Apache License 2.0 für dieses Repository. Plugins von Dritten tragen ihre im Katalog genannte Lizenz.
