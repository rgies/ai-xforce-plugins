# AI-XForce Plugins

Geprüfter Katalog der Plugins für [AI-XForce](https://github.com/rgies/ai-xforce-community). Eine AI-XForce-Installation zeigt diese Liste unter *Einstellungen → Plugins* und installiert nur Plugins von hier, jeweils festgelegt auf eine Prüfsumme. Andere Quellen lassen sich nicht installieren.

| Plugin | Stufe | Werkzeuge |
|---|---|---|
| [Google Kalender](plugins/google-calendar/README.md) | Offiziell | `Google_Calendar` |

## Aufbau
- `plugins/<id>/plugin.json`: Quelle des Plugins (Paketformat 1, siehe [Workforce-Integration](https://github.com/rgies/ai-xforce-community/blob/main/docs/workforce-integration.md#plugin-paket-format-1)).
- `plugins.json`: Autor, Lizenz und Stufe (`official` oder `community`) je Plugin; nur Maintainer ändern diese Datei.
- `dist/` und `catalog.json`: erzeugt mit `node tools/build.mjs`. Die Prüfsumme gilt der kanonischen Form `JSON.stringify(JSON.parse(Paket))`.
- `tests/`: Tests je Plugin, ohne n8n und ohne externe Dienste (`node --test tests/*.test.mjs`).

## Ein Plugin aufnehmen (auch von Dritten)
Per Pull Request mit `plugins/<id>/plugin.json`, README des Plugins, Tests und dem gebauten `dist/` bzw. `catalog.json`. Ein Maintainer prüft vor dem Merge:
1. Paketformat und CI (`node tools/build.mjs --check`, Tests).
2. Kernbezüge nur über `requires`; Webhooks nur unter `ai-xforce/plugin/<id>`; Werkzeugnamen `<Objekt>_<Aktion>` (ein Werkzeug mit mehreren Aktionen: `<Objekt>` plus Parameter `action` und Wirkung je Aktion); Werkzeuge nur über das Autonomy Gate mit passender Wirkung (`read`, `internal`, `external`).
3. Code-Knoten und HTTP-Aufrufe vollständig gelesen: keine Daten an andere Ziele als die in `access` genannten, keine Geheimnisse in Tabellen, Antworten oder gespeicherten Läufen.
4. Plugin-Daten in eigenen Tabellen und Zugängen, ohne Portal in n8n pflegbar.

Plugins laufen in n8n mit vollem Vertrauen. Schutz sind diese Prüfung, die feste Prüfsumme und die Bestätigung der angezeigten Zugriffe beim Installieren.

## Lizenz
Apache License 2.0 für dieses Repository. Plugins von Dritten tragen ihre im Katalog genannte Lizenz.
