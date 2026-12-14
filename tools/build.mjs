#!/usr/bin/env node
// Baut den Katalog: je plugins/<id>/plugin.json ein Paket in dist/ und einen Eintrag in catalog.json.
// Die Prüfsumme gilt der kanonischen Form JSON.stringify(JSON.parse(Paket)) (so prüft die Plugins API in n8n).
// usage: node tools/build.mjs [--check]   (--check: nur prüfen, ob dist/ und catalog.json aktuell sind)
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const BASE = "https://raw.githubusercontent.com/rgies/ai-xforce-plugins/main/dist/";
const meta = JSON.parse(readFileSync(join(root, "plugins.json"), "utf8"));
const fail = (m) => { console.error("FEHLER: " + m); process.exit(1); };
const ID = /^[a-z][a-z0-9-]{1,39}$/, VER = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/, TOOL = /^[A-Z][A-Za-z0-9]*(_[A-Z][A-Za-z0-9]*)+$/;
const ALLOWED_CONFIG = ["CONFIG:n8n API Base URL", "CONFIG:Internal n8n URL", "CONFIG:Public n8n URL"];
const check = process.argv.includes("--check");
const entries = [];
mkdirSync(join(root, "dist"), { recursive: true });
for (const id of readdirSync(join(root, "plugins")).sort()) {
  const p = JSON.parse(readFileSync(join(root, "plugins", id, "plugin.json"), "utf8"));
  const m = meta.plugins[id] ?? fail(`${id}: Eintrag in plugins.json fehlt (Autor, Lizenz, Stufe).`);
  if (p.format !== 1 || p.id !== id || !ID.test(id) || !VER.test(p.version) || p.pluginApi !== 1) fail(`${id}: Format, ID, Version oder Plugin-API ungültig.`);
  const text = JSON.stringify(p);
  const used = [...new Set([...text.matchAll(/\{\{(TABLE|WORKFLOW|CREDENTIAL|CONFIG):([^{}]+)\}\}/g)].map((x) => x[1] + ":" + x[2]))];
  const undeclared = used.filter((k) => !p.requires.includes(k));
  if (undeclared.length) fail(`${id}: Kernbezug nicht in requires: ${undeclared.join(", ")}`);
  if (p.requires.some((k) => k.startsWith("CONFIG:") && !ALLOWED_CONFIG.includes(k))) fail(`${id}: nur die n8n-Adressen sind als CONFIG erlaubt.`);
  for (const t of p.tools ?? []) if (!TOOL.test(t.name)) fail(`${id}: Werkzeugname ${t.name} folgt nicht <Objekt>_<Aktion>.`);
  for (const w of p.workflows) for (const n of w.workflow.nodes) if (/\.(webhook|mcpTrigger|formTrigger|chatTrigger)$/.test(n.type) && !String(n.parameters?.path ?? "").startsWith("ai-xforce/plugin/" + id)) fail(`${id}: Webhook-Pfad ${n.parameters?.path}`);
  const file = `${id}-${p.version}.xforce-plugin.json`;
  const body = JSON.stringify(p, null, 1) + "\n";
  const sha256 = createHash("sha256").update(JSON.stringify(JSON.parse(body))).digest("hex");
  if (check) { if (!existsSync(join(root, "dist", file)) || readFileSync(join(root, "dist", file), "utf8") !== body) fail(`${id}: dist/${file} ist nicht aktuell (node tools/build.mjs).`); }
  else writeFileSync(join(root, "dist", file), body);
  entries.push({ id, name: p.name, version: p.version, description: p.description, author: m.author, license: m.license, tier: m.tier, pluginApi: p.pluginApi,
    bundleUrl: BASE + file, sha256, access: p.access ?? {}, tools: (p.tools ?? []).map((t) => t.name) });
}
const catalog = JSON.stringify({ format: 1, plugins: entries }, null, 1) + "\n";
if (check) { if (readFileSync(join(root, "catalog.json"), "utf8") !== catalog) fail("catalog.json ist nicht aktuell (node tools/build.mjs)."); console.log("Katalog aktuell:", entries.length, "Plugin(s)"); }
else { writeFileSync(join(root, "catalog.json"), catalog); console.log("Katalog gebaut:", entries.map((e) => e.id + " " + e.version).join(", ")); }
