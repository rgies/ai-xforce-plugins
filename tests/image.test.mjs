// Plugin image (Bildgenerator): Promptbau, Werkzeug und Plugin-Seite, Code-Knoten direkt aus dem Paket (ohne n8n, ohne Netz).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate } from "../tools/build.mjs";

const p = JSON.parse(readFileSync(new URL("../plugins/image/plugin.json", import.meta.url), "utf8"));
const wf = (key) => p.workflows.find((w) => w.key === key).workflow;
const node = (key, name) => wf(key).nodes.find((n) => n.name === name);
function run(key, name, input, nodes = {}) {
  const items = (rows) => rows.map((x) => (x && x.json ? x : { json: x }));
  const $ = (n) => ({ isExecuted: n in nodes, first: () => items(nodes[n])[0], all: () => items(nodes[n]) });
  return new Function("$input", "$", node(key, name).parameters.jsCode)({ first: () => items(input)[0], all: () => items(input) }, $);
}
const shared = new Function(readFileSync(new URL("../plugins/image/src/shared.js", import.meta.url), "utf8") + "; return { buildPrompt, DEFAULT_CI, DEFAULT_STYLES, FORMAT_LINE };")();
const ctx = { version: 1, memberId: 3, external: false };
const settings = { id: 1, modelNew: "system", modelReference: "gemini-nano-banana-2.1", titleFont: "Inter Bold", brand: "beispiel.de", brandFont: "Arial", rules: "Nur Headline und Branding als Text." };
const styles = [
  { id: 1, name: "social", format: "4:5", branding: "yes", style: shared.FORMAT_LINE + "\n\nCineastisch.", image: "", imageNote: "" },
  { id: 2, name: "portrait", format: "4:5", branding: "yes", style: shared.FORMAT_LINE + "\n\nPorträt.", image: "https://bilder.beispiel.de/person.jpg", imageNote: "Person unverändert erhalten." },
  { id: 3, name: "frei", format: "agent", branding: "agent", style: shared.FORMAT_LINE + "\n\nFrei.", image: "", imageNote: "" },
];
const plan = (args, s = [settings], st = styles) => run("Generate", "Plan", [], { Start: [{ ...args, xforce: ctx, mcpContextHeader: "h" }], "Read Settings": s, "Read Styles": st })[0].json;

test("Paket: Vertrag 5, nur Model Image und Plugin Files, Prüfliste des Katalogs", () => {
  assert.deepEqual(validate(p, "image"), []);
  assert.equal(p.pluginApi, 5);
  assert.deepEqual(p.requires, ["WORKFLOW:Autonomy Gate", "CREDENTIAL:Portal Header Auth", "WORKFLOW:Plugin Files", "WORKFLOW:Model Image"]);
  assert.equal(p.tools[0].name, "Image_Generate");
  assert.match(p.tools[0].description.split("\n\n")[0], /– zusätzliche LLM Kosten\.$/);
  for (const w of p.workflows) assert.equal(w.workflow.settings.saveDataSuccessExecution, "none", w.key);
  assert.ok(!JSON.stringify(p).includes("credentials\":{\"openAiApi"), "kein eigener Zugang zu Modellanbietern");
});

test("Katalogprüfung: Modell-Knoten und eigene Zugänge zu Modellanbietern abgelehnt", () => {
  const bad = structuredClone(p); bad.workflows[0].workflow.nodes.push({ name: "LLM", type: "@n8n/n8n-nodes-langchain.lmChatOpenAi", parameters: {} });
  assert.ok(validate(bad, "image").some((e) => /Modell-Knoten/.test(e)));
  const cred = structuredClone(p); cred.credentials = [{ key: "Own", type: "googlePalmApi", data: {} }];
  assert.ok(validate(cred, "image").some((e) => /Modellanbietern/.test(e)));
  const old = structuredClone(p); old.pluginApi = 4;
  assert.ok(validate(old, "image").some((e) => /Model Image/.test(e)), "Model Image erst ab Vertrag 5");
});

test("Promptbau: Bausteine in fester Reihenfolge, leere entfallen, Format und Branding", () => {
  const ci = { titleFont: "Inter Bold", brand: "beispiel.de", brandFont: "Arial", rules: "Regeln." };
  assert.equal(shared.buildPrompt(ci, styles[0], { prompt: "  Ein Team.  ", headline: "Zukunft" }),
    'Ein Team.\n\nVollflächiges Bild 4:5. Kein Rand, kein Rahmen, keine Balken.\n\nCineastisch.\n\nSichtbarer Bildtext und Typografie:\n\nHeadline: "Zukunft" — Schrift: Inter Bold\n\nBranding: "beispiel.de" — Schrift: Arial\n\nRegeln.');
  assert.equal(shared.buildPrompt({ ...ci, brand: "" }, styles[0], { prompt: "Ein Team." }), "Ein Team.\n\nVollflächiges Bild 4:5. Kein Rand, kein Rahmen, keine Balken.\n\nCineastisch.\n\nRegeln.", "ohne Headline und Branding keine Bildtext-Zeilen");
  assert.match(shared.buildPrompt(ci, styles[2], { prompt: "x", format: "1:1", branded: false }), /Bild 1:1\./);
  assert.doesNotMatch(shared.buildPrompt(ci, styles[2], { prompt: "x", branded: false }), /Branding/);
  assert.match(shared.buildPrompt(ci, styles[2], { prompt: "x", branded: true }), /Bild 16:9\.[\s\S]*Branding: "beispiel.de"/);
  assert.ok(shared.buildPrompt(ci, styles[1], { prompt: "x" }).endsWith("Regeln.\n<photo_preservation>\nPerson unverändert erhalten.\n</photo_preservation>"), "festes Ausgangsbild: Anweisung am Ende");
  assert.ok(!shared.buildPrompt(ci, styles[1], { prompt: "x", fromAgent: true }).includes("photo_preservation"), "Ausgangsbild vom Agenten ersetzt das feste samt Anweisung");
});

test("Werkzeug: Stilvorlage, Ausgangsbild, Modellwahl, verständliche Fehler", () => {
  const none = plan({ prompt: "Ein Team.", style: "", headline: "" });
  assert.equal(none.route, "error", "ohne Stilvorlage kein Bild, sondern die Auswahl");
  assert.match(none.error, /style fehlt[\s\S]*keine Kosten/);
  assert.deepEqual(none.styles[1], { name: "portrait", format: "4:5", branding: "yes", fixedImage: true, style: "Porträt." });
  assert.deepEqual(run("Generate", "Result", [{ json: none }], { Plan: [none] })[0].json, { ok: false, error: none.error, styles: none.styles }, "Auswahl erreicht den Agenten");
  assert.equal(plan({ prompt: "Ein Team." }, [settings], [styles[0]]).style, "social", "einzige Stilvorlage gilt ohne Angabe");
  const a = plan({ prompt: "Ein Team.", style: "frei" });
  assert.deepEqual([a.route, a.style, a.model, a.format], ["none", "frei", "system", "16:9"]);
  assert.match(plan({ prompt: "Fünf Personen. Titel oben: „Die Marketing-Crew von morgen“", style: "social", headline: "Die Marketing Crew von morgen" }).error, /doppelt ins Bild/);
  assert.equal(plan({ prompt: "Ein Team plant die Zukunft.", style: "social", headline: "Zukunft" }).route, "none", "kurze Headline darf im Motiv vorkommen");
  const b = plan({ prompt: "Ein Team.", style: "Portrait" });
  assert.deepEqual([b.route, b.model, b.url], ["fixed", "gemini-nano-banana-2.1", "https://bilder.beispiel.de/person.jpg"]);
  const c = plan({ prompt: "Ein Team.", style: "portrait", image: "asset:0F1E2D3C-4B5A-6978-8796-A5B4C3D2E1F0" });
  assert.deepEqual([c.route, c.assetId], ["agent", "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0"]);
  assert.ok(!c.prompt.includes("photo_preservation"));
  assert.equal(plan({ prompt: "x", style: "frei", format: "1:1", branding: true }).format, "1:1");
  assert.deepEqual(plan({ prompt: "", style: "" }).styles.map((t) => t.name), ["frei", "portrait", "social"], "Aufruf ganz ohne Angaben liefert die Auswahl");
  assert.match(plan({ prompt: " ", style: "frei" }).error, /prompt fehlt/);
  const unknown = plan({ prompt: "x", style: "gibtsnicht" });
  assert.match(unknown.error, /unbekannt/); assert.deepEqual(unknown.styles.map((t) => t.name), ["frei", "portrait", "social"]);
  assert.match(plan({ prompt: "x", style: "frei", format: "7:3" }).error, /format ungültig/);
  assert.match(plan({ prompt: "x", style: "frei", image: "https://x.de/a.png" }).error, /asset:UUID/);
  assert.match(plan({ prompt: "x", style: "intern" }, [settings], [{ ...styles[1], name: "intern", image: "https://intranet/a.png" }]).error, /keine gültige https-Adresse/);
  assert.match(plan({ prompt: "x" }, [settings], []).error, /keine Stilvorlage/);
  const d = plan({ prompt: "x", style: "blog" }, [], []);
  assert.equal(d.model, "system", "Seite nie geöffnet: Standardwerte und Standard-Stilvorlagen");
  assert.match(d.prompt, /Bild 16:9\./);
  assert.match(run("Generate", "Plan", [], { Start: [{ prompt: "x" }], "Read Settings": [], "Read Styles": [] })[0].json.error, /Laufkontext/);
});

test("Werkzeug: Ausgangsbild prüfen, Ergebnis als Smart File, Fehler ohne Prompt", () => {
  const pl = { route: "fixed", style: "portrait", model: "m", prompt: "P", mcpContextHeader: "h" };
  const ok = run("Generate", "Prepare Model Call", [{ json: { statusCode: 200 }, binary: { data: { mimeType: "image/jpeg; charset=x", bytes: 100 } } }], { Plan: [pl] })[0];
  assert.deepEqual(ok.json, { operation: "generate", model: "m", prompt: "P" }); assert.equal(ok.binary.data.mimeType, "image/jpeg");
  assert.match(run("Generate", "Prepare Model Call", [{ json: { statusCode: 302 } }], { Plan: [pl] })[0].json.error, /HTTP 302/);
  assert.match(run("Generate", "Prepare Model Call", [{ json: { statusCode: 200 }, binary: { data: { mimeType: "application/pdf" } } }], { Plan: [pl] })[0].json.error, /PNG, JPEG oder WebP/);
  assert.match(run("Generate", "Prepare Model Call", [{ json: { error: { message: "nicht im Scope" } } }], { Plan: [{ ...pl, route: "agent" }] })[0].json.error, /nicht verfügbar \(nicht im Scope\)/);
  assert.deepEqual(run("Generate", "Prepare Model Call", [{ json: {} }], { Plan: [{ ...pl, route: "none" }] })[0], { json: { operation: "generate", model: "m", prompt: "P" } });
  const st = run("Generate", "Prepare Store", [{ json: { model: "gpt-image-2.5-flare", provider: "openai" }, binary: { data: { mimeType: "image/png" } } }], { Plan: [pl] })[0];
  assert.equal(st.json.operation, "store"); assert.equal(st.binary.data.fileName, "bild-portrait.png");
  assert.match(run("Generate", "Prepare Store", [{ json: { error: { message: "Das Bildmodell hat die Anfrage abgelehnt." } } }], { Plan: [pl] })[0].json.error, /abgelehnt/);
  const res = run("Generate", "Result", [{ json: { reference: "asset:1", fileName: "bild-portrait.png", mimeType: "image/png", sizeBytes: 5, expiresAt: "x" } }], { Plan: [pl], "Prepare Store": [{ json: { model: "gpt-image-2.5-flare" } }] })[0].json;
  assert.equal(res.ok, true); assert.equal(res.image.reference, "asset:1"); assert.ok(!JSON.stringify(res).includes('"P"'), "nie der Prompt");
  assert.match(run("Generate", "Result", [{ json: { error: { message: "keine Smart Files im Lauf" } } }], { Plan: [pl] })[0].json.error, /zeitgesteuerten/);
});

const list = { version: 1, systemModel: { modelId: "gpt-image-2.5-flare", provider: "openai" }, providers: [{ provider: "openai", status: "ok" }, { provider: "gemini", status: "ok" }],
  models: [{ provider: "gemini", modelId: "gemini-3.1-flash-image", reference: true }, { provider: "gemini", modelId: "imagen-5", reference: false }, { provider: "openai", modelId: "gpt-image-2.5-flare", reference: true }] };
const page = (body, s = [settings], st = styles) => run("Page", "Plan Request", [], { Webhook: [{ body }], "Read Settings": s, "Read Styles": st, "List Models": [list] })[0].json;
const describe = (planJson, s = [settings], st = styles) => run("Page", "Describe", [], { "Plan Request": [planJson], "List Models": [list], "Read Settings After": s, "Read Styles After": st })[0].json.body;

test("Seite: erster Aufruf legt Einstellungen und Standard-Stilvorlagen an, Aktionen streng geprüft", () => {
  const init = page({ action: "describe" }, [], []);
  assert.equal(init.route, "init"); assert.equal(init.styles.length, 5); assert.equal(init.settings.modelNew, "system");
  assert.equal(page({ action: "describe" }).route, "describe");
  assert.equal(page({ action: "drop" }).status, 400);
  assert.deepEqual(page({ action: "models-save", values: { modelNew: "imagen-5", modelReference: "gemini-3.1-flash-image" } }).row.modelReference, "gemini-3.1-flash-image");
  assert.equal(page({ action: "models-save", values: { modelNew: "system", modelReference: "imagen-5" } }).status, 400, "mit Ausgangsbild nur Modelle, die eins annehmen");
  assert.equal(page({ action: "models-save", values: { modelNew: "gpt-6-luna", modelReference: "system" } }).status, 400);
  const ci = page({ action: "ci-save", values: { titleFont: " Inter ", brand: "", brandFont: "Arial", rules: "Zeile 1\r\nZeile 2" } });
  assert.deepEqual([ci.route, ci.id, ci.row.brand, ci.row.rules, ci.row.modelReference], ["settings", 1, "", "Zeile 1\nZeile 2", "gemini-nano-banana-2.1"]);
  const up = page({ action: "style-save", values: { name: "Social", format: "4:5", branding: "no", style: "S", image: "", imageNote: "" } });
  assert.deepEqual([up.route, up.id, up.row.name], ["style", 1, "social"], "gleicher Name ersetzt");
  assert.equal(page({ action: "style-save", values: { name: "neu", format: "agent", branding: "agent", style: "S" } }).id, null);
  assert.equal(page({ action: "style-save", values: { name: "x y", format: "4:5", branding: "no", style: "S" } }).status, 400);
  assert.equal(page({ action: "style-save", values: { name: "x", format: "4:5", branding: "no", style: "S", image: "http://a.de/x.png" } }).status, 400);
  assert.equal(page({ action: "style-save", values: { name: "x", format: "4:5", branding: "no", style: "S" } }, [settings], Array.from({ length: 30 }, (_, i) => ({ ...styles[0], id: i + 10, name: "s" + i }))).status, 409);
  const ed = page({ action: "style-edit", rowId: "2" });
  assert.equal(ed.route, "settings"); assert.equal(ed.row.editStyle, "portrait"); assert.equal(ed.row.brand, "beispiel.de");
  assert.deepEqual(up.clear, { id: 1, row: { ...ed.row, editStyle: "" } });
  assert.equal(page({ action: "style-remove", rowId: "3" }).clear.row.editStyle, "");
  assert.equal(page({ action: "style-remove", rowId: "3" }).id, 3);
  assert.equal(page({ action: "style-remove", rowId: "99" }).status, 404);
});

test("Seite: Abschnitte, vorbelegte Felder und Prompt-Vorschau", () => {
  const b = describe({ route: "describe" });
  assert.equal(b.title, "Bildgenerator"); assert.equal(b.status.label, "Modell prüfen", "gewähltes Modell nicht mehr verfügbar");
  assert.equal(describe({ route: "describe" }, [{ ...settings, modelReference: "gemini-3.1-flash-image" }]).status.label, "Bereit");
  assert.deepEqual(b.sections.map((s) => s.type + ":" + s.id), ["status:overview", "form:models", "form:ci", "rows:styles", "form:style", "text:preview"]);
  assert.ok(b.sections.length <= 12 && b.sections.every((s) => s.type !== "form" || s.fields.length <= 12));
  const models = b.sections[1].fields;
  assert.deepEqual(models[0].options.map((o) => o.value), ["system", "gemini-3.1-flash-image", "imagen-5", "gpt-image-2.5-flare"]);
  assert.deepEqual(models[1].options.map((o) => o.value), ["system", "gemini-3.1-flash-image", "gpt-image-2.5-flare", "gemini-nano-banana-2.1"], "gewähltes, nicht mehr verfügbares Modell bleibt wählbar");
  assert.match(models[1].options.at(-1).label, /nicht verfügbar/);
  for (const f of b.sections.flatMap((s) => s.fields ?? [])) if (f.type === "select" && f.default !== undefined) assert.ok(f.options.some((o) => o.value === f.default), f.name);
  assert.equal(b.sections[2].fields.find((f) => f.name === "rules").type, "textarea");
  assert.equal(b.sections[3].rows.find((r) => r.id === "2").cells.image, "bilder.beispiel.de · fest");
  assert.ok(b.sections[5].body.startsWith("Ein Team plant") && b.sections[5].monospace === true);
  assert.equal(b.sections[4].title, "Stilvorlage anlegen oder ändern");
  // Das Portal lädt nach jeder Aktion neu über describe: die Auswahl zum Ändern kommt aus den Einstellungen, nicht aus der Aktion.
  const e = describe({ route: "describe" }, [{ ...settings, editStyle: "portrait" }]);
  assert.equal(e.sections[4].title, "Stilvorlage „portrait“ ändern");
  assert.equal(e.sections[4].fields.find((f) => f.name === "name").default, "portrait");
  assert.equal(describe({ route: "describe" }, [{ ...settings, editStyle: "weg" }]).sections[4].title, "Stilvorlage anlegen oder ändern", "entfernte Vorlage");
  assert.equal(e.sections[4].fields.find((f) => f.name === "image").default, "https://bilder.beispiel.de/person.jpg");
  assert.match(e.sections[5].body, /<photo_preservation>\nPerson unverändert erhalten\.\n<\/photo_preservation>$/);
  assert.equal(describe({ route: "describe" }, [{ ...settings, modelReference: "system" }], []).status.label, "Einrichtung offen");
});
