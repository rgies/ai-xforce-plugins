// Prüfliste des Katalogs (tools/build.mjs): gleiche Regeln wie die Plugins API, plus Regeln für die Aufnahme.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate } from "../tools/build.mjs";

const cal = JSON.parse(readFileSync(new URL("../plugins/google-calendar/plugin.json", import.meta.url), "utf8"));
const copy = () => structuredClone(cal);
const errs = (p) => validate(p, "google-calendar").join(" | ");

test("Google Kalender erfüllt die Prüfliste", () => assert.equal(errs(cal), ""));

test("Kernschnittstelle, Werkzeuge, Webhooks, Läufe und feste IDs", () => {
  let p = copy(); p.requires.push("TABLE:Agent Logs"); assert.match(errs(p), /kein öffentlicher Kernbaustein/);
  p = copy(); p.requires.push("CREDENTIAL:Portal PostgreSQL"); assert.match(errs(p), /kein öffentlicher Kernbaustein/, "Datenbank nur Vertrag 1");
  p = copy(); p.tools[0].name = "Calendar_Read"; assert.match(errs(p), /Name muss zur Plugin-ID passen/);
  p = copy(); p.tools[0].params.push({ name: "xforce", type: "string", description: "x" }); assert.match(errs(p), /reserviert/);
  p = copy(); p.tools[0].node = {}; assert.match(errs(p), /ab Plugin-Vertrag 2 deklarativ/);
  p = copy(); p.tools[0].description = p.tools[0].description.replace("\n\n", " "); assert.match(errs(p), /kurzen Satz/, "Kurzsatz als eigener Absatz");
  p = copy(); p.tools[0].description = "x".repeat(121) + ".\n\nRegeln."; assert.match(errs(p), /kurzen Satz/, "Kurzsatz höchstens 120 Zeichen");
  p = copy(); p.workflows[0].workflow.settings.callerPolicy = "any"; assert.match(errs(p), /callerPolicy/);
  p = copy(); delete p.workflows[1].workflow.nodes[0].parameters.authentication; assert.match(errs(p), /Header-Auth/);
  p = copy(); p.workflows[1].workflow.nodes.push({ name: "Hook", type: "n8n-nodes-base.webhook", parameters: { path: "ai-xforce/plugin/google-calendar/public/cb" } });
  assert.match(errs(p), /access\.public/); p.access.public = ["ai-xforce/plugin/google-calendar/public/cb"]; assert.equal(errs(p), "");
  p = copy(); p.workflows[1].workflow.settings.saveDataSuccessExecution = "all"; assert.match(errs(p), /speichert Läufe/);
  p = copy(); p.workflows[0].workflow.nodes.find((n) => n.credentials).credentials.googleOAuth2Api.id = "AbCdEfGh12345678"; assert.match(errs(p), /Zugang ohne Platzhalter/);
  p = copy(); p.pluginApi = 13; assert.match(errs(p), /Plugin-API/);
  p = copy(); p.requires.push("WORKFLOW:Model Text"); assert.match(errs(p), /kein öffentlicher Kernbaustein/, "Model Text erst ab Vertrag 8");
  p = copy(); p.requires.push("WORKFLOW:Search Index"); p.pluginApi = 8; assert.match(errs(p), /kein öffentlicher Kernbaustein/, "Search Index erst ab Vertrag 9"); p.pluginApi = 9; assert.equal(errs(p), "");
  p = copy(); p.requires.push("WORKFLOW:Web Search"); p.pluginApi = 10; assert.match(errs(p), /kein öffentlicher Kernbaustein/, "Web Search erst ab Vertrag 11"); p.pluginApi = 11; assert.equal(errs(p), "");
  p = copy(); p.managed = { table: "Nichts", workflow: "x" }; p.pluginApi = 8; assert.match(errs(p), /managed/);
  p = copy(); p.tables[0].columns.push({ name: "updatedAt", type: "string" }); assert.match(errs(p), /reserviert n8n selbst/);
  p = copy(); p.requires.push("WORKFLOW:Plugin Ingress"); assert.match(errs(p), /kein öffentlicher Kernbaustein/, "Plugin Ingress erst ab Vertrag 6");
  p = copy(); p.requires.push("WORKFLOW:Plugin Files"); assert.match(errs(p), /kein öffentlicher Kernbaustein/, "Smart Files erst ab Vertrag 4");
  p = copy(); p.requires.push("WORKFLOW:Smart Files"); p.pluginApi = 4; assert.match(errs(p), /kein öffentlicher Kernbaustein/, "Smart Files nie direkt");
  p = copy(); p.workflows[0].workflow.nodes.push({ name: "Call", type: "n8n-nodes-base.executeWorkflow", parameters: { workflowId: { value: "{{PLUGIN_WORKFLOW:Page}}" } } });
  assert.match(errs(p), /rufen einander nur über einen Ausdruck auf/);
});

test("Hauptmenü (Vertrag 7): Unterseiten, Stufen und ihre Texte", () => {
  const crm = JSON.parse(readFileSync(new URL("../plugins/crm/plugin.json", import.meta.url), "utf8")), check = (change) => { const p = structuredClone(crm); change(p); return validate(p, "crm").join(" | "); };
  assert.equal(check(() => {}), "");
  assert.match(check((p) => { p.pluginApi = 6; }), /erst ab Plugin-Vertrag 7/);
  assert.match(check((p) => { delete p.api; }), /braucht die Plugin-Seite/);
  assert.match(check((p) => { p.menu.label = "x".repeat(21); }), /Menüpunkt: Name/);
  assert.match(check((p) => { p.menu.pages.push({ ...p.menu.pages[0] }); }), /Unterseiten/, "Schlüssel doppelt");
  assert.match(check((p) => { p.menu.pages[0].level = "admin"; }), /Unterseiten/);
  assert.match(check((p) => { delete p.menu.levels.editor; }), /levels/);
});

test("Zusatzpakete (Vertrag 12): fremde Knoten nur aus genannten Paketen mit fester Version, auch in eingebetteten Workflows", () => {
  for (const id of ["crm", "mail-brain"]) {
    const source = JSON.parse(readFileSync(new URL(`../plugins/${id}/plugin.json`, import.meta.url), "utf8")), check = (change) => { const p = structuredClone(source); change(p); return validate(p, id).join(" | "); };
    assert.equal(check(() => {}), "", id); assert.match(check((p) => { delete p.packages; }), /nicht in packages steht: n8n-nodes-imap/, id);
    assert.match(check((p) => { p.pluginApi = 11; }), /erst ab Plugin-Vertrag 12/); for (const version of ["latest", "^3.2.0", ""]) assert.match(check((p) => { p.packages[0].version = version; }), /feste Version/);
    assert.match(check((p) => { p.packages.push({ name: "lodash", version: "1.0.0" }); }), /Zusatzpakete/);
  }
  assert.deepEqual(JSON.parse(readFileSync(new URL("../catalog.json", import.meta.url), "utf8")).plugins.filter((p) => p.packages).map((p) => [p.id, p.packages]), [["crm", [{ name: "n8n-nodes-imap", version: "3.2.0" }]], ["mail-brain", [{ name: "n8n-nodes-imap", version: "3.2.0" }]]]);
});

test("Zugriffe: zu lange Texte fallen auf, bevor das Portal die ganze Liste ausblendet", () => {
  for (const [key, max] of [["notes", 200], ["coreData", 120], ["internet", 253]]) { const p = copy(); p.access = { ...p.access, [key]: ["x".repeat(max)] }; assert.doesNotMatch(errs(p), /access\./); p.access[key] = ["kurz", "x".repeat(max + 1)]; assert.match(errs(p), new RegExp("access\\." + key)); }
});
