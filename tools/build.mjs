#!/usr/bin/env node
// Baut und prüft den Katalog: je plugins/<id>/plugin.json ein Paket in dist/ und einen Eintrag in catalog.json.
// Die Prüfsumme gilt der kanonischen Form JSON.stringify(JSON.parse(Paket)) (so prüft die Plugins API in n8n).
// Die Prüfregeln entsprechen denen der Plugins API (Knoten „Plan Apply“) und gehen an einigen Stellen darüber hinaus (Prüfliste in README.md).
// usage: node tools/build.mjs [--check]   (--check: nur prüfen, ob dist/ und catalog.json aktuell sind)
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const BASE = "https://raw.githubusercontent.com/rgies/ai-xforce-plugins/main/dist/";
const PLUGIN_API = 12; // höchster Plugin-Vertrag, den der aktuelle Kern versteht
const meta = JSON.parse(readFileSync(join(root, "plugins.json"), "utf8"));
const fail = (m) => { console.error("FEHLER: " + m); process.exit(1); };
const ID = /^[a-z][a-z0-9-]{1,39}$/, VER = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/, TOOL = /^[A-Z][A-Za-z0-9]*(_[A-Z][A-Za-z0-9]*)*$/, KEY = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,59}$/;
const PUBLIC = ["WORKFLOW:Autonomy Gate", "TABLE:Personnel", "CREDENTIAL:Portal Header Auth", "CREDENTIAL:n8n API", "CONFIG:n8n API Base URL", "CONFIG:Internal n8n URL", "CONFIG:Public n8n URL"];
const LEGACY = ["CREDENTIAL:Portal PostgreSQL"]; // nur Plugin-Vertrag 1
const FILES = ["WORKFLOW:Plugin Files"]; // ab Plugin-Vertrag 4: Smart Files des Auftrags
const MODELS = ["WORKFLOW:Model Image"]; // ab Plugin-Vertrag 5: Bilder über die Anbieter des System Setup
const INGRESS = ["WORKFLOW:Plugin Ingress", "WORKFLOW:Model Transcribe"]; // ab Plugin-Vertrag 6: eigene Auslöser, Sprache zu Text
const TEXT = ["WORKFLOW:Model Text"]; // ab Plugin-Vertrag 8: Texte mit dem Systemmodell Schnell auswerten
const INDEX = ["WORKFLOW:Search Index"]; // ab Plugin-Vertrag 9: Suche nach Bedeutung und Wortlaut in eigenen Texten
const SEARCH = ["WORKFLOW:Web Search"]; // ab Plugin-Vertrag 11: belegte Websuche
// Plugin-Vertrag 12: freie n8n-Zusatzpakete (npm) mit fester Version; der Kern installiert sie mit.
const PACKAGE = /^(@[a-z0-9][a-z0-9._-]{0,60}\/)?n8n-nodes-[a-z0-9][a-z0-9._-]{0,80}$/;
const CHANNELS = ["email", "internalchat", "portalchat", "portalchatrestricted", "portalhumanchat", "teamdelegation", "teamplan", "mcp"]; // Kanäle des Kerns
// Plugin-Vertrag 5 (alle Verträge): Modelle nur über Kern-Workflows, keine Modell-Knoten und keine eigenen Zugänge zu Modellanbietern.
const MODEL_NODE = /^@n8n\/n8n-nodes-langchain\.(lmChat|lmOpenAi|lmCohere|embeddings|openAi$|googleGemini|anthropic|mistralAi|ollama|perplexity|xAiGrok|deepSeek|groq|agent|chainLlm|chainSummarization|chainRetrievalQa|informationExtractor|textClassifier|sentimentAnalysis)/;
const MODEL_CRED = /^(openAi|azureOpenAi|googlePalm|anthropic|mistralCloud|groq|ollama|xAi|deepSeek|openRouter|cohere|perplexity|huggingFace)Api$/;
const LEVELS = ["reader", "editor", "manager"]; // Rechtestufen des Kerns (ab Plugin-Vertrag 7)
const plain = (s, n) => typeof s === "string" && s.trim().length > 0 && s.length <= n && !/^\s*=/.test(s) && !/[\u0000-\u001f\u007f]/.test(s);
const RESERVED = ["mcpContextHeader", "xforce", "mode", "approvalId", "tool", "target", "effect", "args", "display"];
const EFFECTS = ["read", "internal", "external"];
const HEADER = "={{ $json.headers?.['x-xforce-context'] ?? '' }}";
const TRIGGER = /\.(webhook|mcpTrigger|formTrigger|chatTrigger)$/i;
const noTmpl = (s) => typeof s === "string" && !/\{\{|\}\}|`|\$\{/.test(s);
const cmp = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
const hash = (text) => createHash("sha256").update(JSON.stringify(JSON.parse(text))).digest("hex");

/** Prüfliste je Plugin (siehe README.md); gibt die Fehler als Liste zurück. */
export function validate(p, id) {
  const err = [];
  const need = (ok, m) => { if (!ok) err.push(m); };
  need(p.format === 1 && p.id === id && ID.test(id) && VER.test(p.version) && Number.isInteger(p.pluginApi) && p.pluginApi >= 1 && p.pluginApi <= PLUGIN_API, "Format, ID, Version oder Plugin-API ungültig");
  const tables = p.tables ?? [], creds = p.credentials ?? [], wfs = p.workflows ?? [], tools = p.tools ?? [], requires = p.requires ?? [];
  for (const [list, what] of [[tables, "Tabellen"], [creds, "Zugänge"], [wfs, "Workflows"]]) need(list.every((x) => KEY.test(x?.key)) && new Set(list.map((x) => x.key)).size === list.length, what + ": Schlüssel ungültig oder doppelt");
  need(tables.every((t) => t.columns?.every((c) => /^[A-Za-z][A-Za-z0-9_]{0,59}$/.test(c.name) && ["string", "number", "boolean", "date"].includes(c.type))), "Tabellenspalten ungültig");
  need(!tables.some((t) => t.columns?.some((c) => ["id", "createdat", "updatedat", "dryrunstate"].includes(String(c.name).toLowerCase()))), "Tabellenspalten id, createdAt, updatedAt und dryRunState reserviert n8n selbst");
  // Kernbezüge nur aus der öffentlichen Kernschnittstelle und nur über requires.
  const text = JSON.stringify({ wfs, tools });
  const used = [...new Set([...text.matchAll(/\{\{(TABLE|WORKFLOW|CREDENTIAL|CONFIG):([^{}]+)\}\}/g)].map((x) => x[1] + ":" + x[2]))];
  const undeclared = used.filter((k) => !requires.includes(k));
  need(!undeclared.length, "Kernbezug nicht in requires: " + undeclared.join(", "));
  const allowed = [...PUBLIC, ...(p.pluginApi < 2 ? LEGACY : []), ...(p.pluginApi >= 4 ? FILES : []), ...(p.pluginApi >= 5 ? MODELS : []), ...(p.pluginApi >= 6 ? INGRESS : []), ...(p.pluginApi >= 8 ? TEXT : []), ...(p.pluginApi >= 9 ? INDEX : []), ...(p.pluginApi >= 11 ? SEARCH : [])];
  const notPublic = requires.filter((k) => !allowed.includes(k));
  need(!notPublic.length, "kein öffentlicher Kernbaustein: " + notPublic.join(", "));
  const own = [...text.matchAll(/\{\{PLUGIN_(TABLE|WORKFLOW|CREDENTIAL):([^{}]+)\}\}/g)].filter((x) => !{ TABLE: tables, WORKFLOW: wfs, CREDENTIAL: creds }[x[1]].some((y) => y.key === x[2]));
  need(!own.length, "unbekannter Plugin-Bezug: " + own.map((x) => x[0]).join(", "));
  const modelNodes = wfs.flatMap((w) => (w.workflow?.nodes ?? []).filter((n) => MODEL_NODE.test(String(n?.type ?? ""))).map((n) => w.key + "/" + n.name));
  need(!modelNodes.length, "Modelle nur über Kern-Workflows (z. B. Model Image), keine Modell-Knoten: " + modelNodes.join(", "));
  need(!creds.some((c) => MODEL_CRED.test(String(c?.type ?? ""))), "keine eigenen Zugänge zu Modellanbietern; Modelle nur über Kern-Workflows");
  // Keine fest eingetragenen n8n-IDs: Zugänge, Tabellen und Workflows nur über Platzhalter oder Ausdrücke.
  const placeholder = (v) => typeof v === "string" && (/^\{\{(PLUGIN_)?(TABLE|WORKFLOW|CREDENTIAL):[^{}]+\}\}$/.test(v) || v.startsWith("="));
  for (const w of wfs) for (const n of w.workflow?.nodes ?? []) {
    for (const c of Object.values(n.credentials ?? {})) need(placeholder(c?.id), `${w.key}/${n.name}: Zugang ohne Platzhalter`);
    for (const k of ["dataTableId", "workflowId"]) if (n.parameters?.[k]) need(placeholder(n.parameters[k].value ?? n.parameters[k]), `${w.key}/${n.name}: ${k} ohne Platzhalter`);
  }
  // Die Plugins API veröffentlicht alle Workflows eines Plugins gleichzeitig; n8n lehnt feste Verweise auf unveröffentlichte Workflows ab.
  // Deshalb eigene Workflows nur als Ausdruck aufrufen ("={{ '{{PLUGIN_WORKFLOW:<key>}}' }}"); den prüft n8n erst beim Aufruf.
  need(!wfs.some((w) => (w.workflow?.nodes ?? []).some((n) => /^\{\{PLUGIN_WORKFLOW:/.test(String(n.parameters?.workflowId?.value ?? "")))), "Plugin-Workflows rufen einander nur über einen Ausdruck auf (sie werden gleichzeitig veröffentlicht)");
  // Zusatzpakete (ab Vertrag 12): fester Name und feste Version. Jeder Knoten, den n8n nicht mitbringt, muss aus einem genannten Paket stammen, auch in eingebetteten Workflows.
  const packages = p.packages ?? [];
  need(Array.isArray(packages) && packages.length <= 5 && packages.every((x) => PACKAGE.test(x?.name) && VER.test(x?.version)) && new Set(packages.map((x) => x?.name)).size === packages.length, "Zusatzpakete: höchstens 5, Name n8n-nodes-… und feste Version x.y.z");
  need(!packages.length || p.pluginApi >= 12, "Zusatzpakete erst ab Plugin-Vertrag 12");
  const foreign = [...new Set([...text.matchAll(/((?:@[a-z0-9._-]+\/)?n8n-nodes-[a-z0-9_-]+)\.[A-Za-z]/g)].map((x) => x[1]))].filter((n) => n !== "n8n-nodes-base" && n !== "@n8n/n8n-nodes-langchain");
  const unnamed = foreign.filter((n) => !(Array.isArray(packages) ? packages : []).some((x) => x?.name === n));
  need(!unnamed.length, "Knoten aus einem Zusatzpaket, das nicht in packages steht: " + unnamed.join(", "));
  // Zugriffe für die Bestätigung im Portal: Ist ein Text zu lang, blendet das Portal die ganze Liste aus.
  for (const [k, n] of [["internet", 253], ["coreData", 120], ["notes", 200]]) {
    const list = p.access?.[k] ?? [], long = Array.isArray(list) ? list.filter((x) => typeof x !== "string" || x.length > n) : [k];
    need(!long.length && list.length <= 20, `access.${k}: höchstens 20 Texte mit je ${n} Zeichen: ` + long.map((x) => String(x).slice(0, 50) + "…").join(", "));
  }
  // Selbst angelegte Workflows und Zugänge (ab Vertrag 8): Tabelle und Textspalten mit den IDs, damit der Kern sie beim Entfernen aufräumt.
  if (p.managed !== undefined) {
    const t = tables.find((x) => x.key === p.managed?.table), cols = [p.managed?.workflow, p.managed?.credential].filter((x) => x !== undefined);
    need(p.pluginApi >= 8 && t && cols.length > 0 && cols.every((c) => t.columns.some((x) => x.name === c && x.type === "string")), "managed: erst ab Plugin-Vertrag 8, mit eigener Tabelle und Textspalten");
  }
  // Webhooks: genau ai-xforce/plugin/<id> ist die Plugin-Seite (Header-Auth des Portals), öffentliche Endpunkte nur unter …/public/ und in access.public genannt.
  const page = "ai-xforce/plugin/" + id;
  for (const w of wfs) for (const n of (w.workflow?.nodes ?? []).filter((x) => TRIGGER.test(x.type))) {
    const path = String(n.parameters?.path ?? "");
    if (path === page) need(w.key === p.api && n.parameters?.authentication === "headerAuth" && n.credentials?.httpHeaderAuth?.id === "{{CREDENTIAL:Portal Header Auth}}", "Plugin-Seite ohne Header-Auth des Portals");
    else need(path.startsWith(page + "/public/") && (p.access?.public ?? []).includes(path), `Webhook ${path}: nur ${page} oder ${page}/public/… (in access.public genannt)`);
  }
  // Die Plugin-Seite trägt Geheimnisse (Schlüssel-Uploads): Läufe nie speichern.
  const api = wfs.find((w) => w.key === p.api);
  if (p.api !== undefined) need(api && api.workflow.settings?.saveDataSuccessExecution === "none" && api.workflow.settings?.saveDataErrorExecution === "none", "Seiten-Workflow speichert Läufe");
  // Werkzeuge: Name mit Plugin-ID, nur über das Autonomy Gate; ab Vertrag 2 deklarativ.
  const ns = (n) => n.toLowerCase().replace(/_/g, "-");
  for (const t of tools) {
    need(TOOL.test(t?.name) && t.name.length <= 64 && (ns(t.name) === id || ns(t.name).startsWith(id + "-")), `Werkzeug ${t?.name}: Name muss zur Plugin-ID passen (${id} → z. B. ${id.split("-").map((x) => x[0].toUpperCase() + x.slice(1)).join("_")})`);
    let target = null;
    if (t.node === undefined) {
      const params = t.params ?? [];
      target = t.workflow;
      need(noTmpl(t.description) && t.description.length <= 2000, `Werkzeug ${t.name}: Beschreibung`);
      // Erster Absatz: genau ein kurzer Satz für die Fähigkeitenansicht im Portal, dann Leerzeile, dann die Regeln für den Agenten.
      const lead = String(t.description ?? "").trim().split(/\n\s*\n/)[0].trim();
      need(lead.length <= 120 && /[.!?]$/.test(lead) && !/[.!?]\s/.test(lead), `Werkzeug ${t.name}: Beschreibung beginnt mit einem kurzen Satz (höchstens 120 Zeichen) und einer Leerzeile`);
      need(Array.isArray(params) && params.length <= 20 && new Set(params.map((x) => x.name)).size === params.length && params.every((x) => /^[a-z][A-Za-z0-9]{0,39}$/.test(x.name) && !RESERVED.includes(x.name)
        && ["string", "number", "boolean"].includes(x.type) && noTmpl(x.description) && x.description.length <= 300 && (x.default === undefined || typeof x.default === x.type)), `Werkzeug ${t.name}: Parameter (reserviert: ${RESERVED.join(", ")})`);
      const e = t.effect;
      need(EFFECTS.includes(e) || (e && params.some((x) => x.name === e.field) && Object.values(e.map ?? {}).every((v) => EFFECTS.includes(v)) && EFFECTS.includes(e.default ?? "external")), `Werkzeug ${t.name}: Wirkung`);
    } else {
      need(p.pluginApi < 2, `Werkzeug ${t.name}: ab Plugin-Vertrag 2 deklarativ (ohne node)`);
      const v = t.node?.parameters?.workflowInputs?.value ?? {};
      need(t.node?.name === t.name && t.node?.parameters?.workflowId?.value === "{{WORKFLOW:Autonomy Gate}}" && v.tool === t.name && v.mcpContextHeader === HEADER, `Werkzeug ${t.name}: nur über das Autonomy Gate`);
      target = (String(v.target ?? "").match(/^\{\{PLUGIN_WORKFLOW:([^{}]+)\}\}$/) ?? [])[1] ?? null;
    }
    const wf = wfs.find((w) => w.key === target);
    need(wf && wf.workflow.settings?.callerPolicy === "workflowsFromAList" && wf.workflow.settings?.callerIds === "{{WORKFLOW:Autonomy Gate}}", `Werkzeug ${t.name}: Ziel-Workflow nur vom Autonomy Gate aufrufbar (callerPolicy)`);
  }
  need(new Set(tools.map((t) => t.name)).size === tools.length, "Werkzeugnamen doppelt");
  // Auslöser (ab Vertrag 6): Art im Namensraum des Plugins, Start nur über Plugin Ingress; den KI-Mitarbeiter bestimmt die Zeile in Agent Triggers.
  const triggers = p.triggers ?? [];
  if (!Array.isArray(triggers) || triggers.length > 5) need(false, "Auslöser ungültig (höchstens 5)");
  else if (triggers.length) {
    need(p.pluginApi >= 6, "Auslöser erst ab Plugin-Vertrag 6");
    need(requires.includes("WORKFLOW:Plugin Ingress"), "Auslöser brauchen WORKFLOW:Plugin Ingress in requires");
    need(new Set(triggers.map((t) => t?.type)).size === triggers.length, "Auslöser doppelt");
    for (const t of triggers) {
      need(typeof t?.type === "string" && /^[a-z][a-z0-9-]{1,30}$/.test(t.type) && !CHANNELS.includes(t.type) && (t.type === id || t.type.startsWith(id + "-")), `Auslöser ${t?.type}: Art muss zur Plugin-ID passen`);
      need(typeof t?.label === "string" && t.label.trim() && t.label.length <= 60 && !/^\s*=/.test(t.label), `Auslöser ${t?.type}: Anzeigename`);
      const w = wfs.find((x) => x.key === t?.workflow)?.workflow;
      need(w && JSON.stringify(w).includes("{{WORKFLOW:Plugin Ingress}}"), `Auslöser ${t?.type}: Workflow fehlt oder startet nicht über Plugin Ingress`);
      need(w?.settings?.saveDataSuccessExecution === "none" && w?.settings?.saveDataErrorExecution === "none", `Auslöser ${t?.type}: Workflow speichert Läufe`);
    }
  }
  // Hauptmenü (ab Vertrag 7): ein Menüpunkt mit Unterseiten; Stufen gibt der Kern vor, wer sie hat, pflegt das Portal je Benutzer.
  const m = p.menu;
  if (m !== undefined) {
    need(p.pluginApi >= 7, "Menüpunkt erst ab Plugin-Vertrag 7");
    need(p.api !== undefined, "Menüpunkt braucht die Plugin-Seite (api)");
    const pages = Array.isArray(m?.pages) ? m.pages : [];
    need(plain(m?.label, 20) && pages.length >= 1 && pages.length <= 6 && new Set(pages.map((x) => x?.key)).size === pages.length
      && pages.every((x) => x && /^[a-z][a-z0-9-]{0,39}$/.test(x.key) && plain(x.label, 30) && LEVELS.includes(x.level ?? "reader")), "Menüpunkt: Name (höchstens 20 Zeichen) oder Unterseiten (1 bis 6) ungültig");
    // Strenger als der Kern: Wer Rechte vergibt, muss lesen können, was jede Stufe in diesem Plugin erlaubt.
    need(m?.levels && Object.keys(m.levels).every((k) => LEVELS.includes(k)) && LEVELS.every((k) => plain(m.levels[k], 160)), "Menüpunkt: levels braucht je einen Satz für reader, editor und manager");
  }
  // Reiter im Profil (ab Vertrag 10): Jeder Portal-Benutzer öffnet dort nur seine eigene Seite.
  if (p.profile !== undefined) need(p.pluginApi >= 10 && p.api !== undefined && plain(p.profile?.label, 30), "Reiter im Profil: erst ab Plugin-Vertrag 10, mit Plugin-Seite (api) und Namen bis 30 Zeichen");
  return err;
}

/** Icon: plugins/<id>/icon.png, PNG bis 128×128 Pixel und 12 KB; im Katalog als data-URL. */
function icon(id) {
  const f = join(root, "plugins", id, "icon.png");
  if (!existsSync(f)) return undefined;
  const b = readFileSync(f);
  if (b.length > 12288 || b.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" || b.subarray(12, 16).toString() !== "IHDR") fail(`${id}: icon.png ist kein PNG bis 12 KB.`);
  const wd = b.readUInt32BE(16), ht = b.readUInt32BE(20);
  if (wd > 128 || ht > 128 || wd !== ht) fail(`${id}: icon.png muss quadratisch und höchstens 128×128 Pixel sein.`);
  return "data:image/png;base64," + b.toString("base64");
}

const check = process.argv.includes("--check");
if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  const entries = [];
  mkdirSync(join(root, "dist"), { recursive: true });
  for (const id of readdirSync(join(root, "plugins")).sort()) {
    const p = JSON.parse(readFileSync(join(root, "plugins", id, "plugin.json"), "utf8"));
    const m = meta.plugins[id] ?? fail(`${id}: Eintrag in plugins.json fehlt (Autor, Lizenz, Stufe).`);
    if (!existsSync(join(root, "plugins", id, "README.md"))) fail(`${id}: README.md fehlt.`);
    const errors = validate(p, id);
    if (errors.length) fail(`${id}: ` + errors.join("; "));
    const file = `${id}-${p.version}.xforce-plugin.json`;
    const body = JSON.stringify(p, null, 1) + "\n";
    if (check) { if (!existsSync(join(root, "dist", file)) || readFileSync(join(root, "dist", file), "utf8") !== body) fail(`${id}: dist/${file} ist nicht aktuell (node tools/build.mjs).`); }
    else writeFileSync(join(root, "dist", file), body);
    // Ältere Versionen aus dist/ bleiben installierbar (Reparatur, Rückfall), jeweils mit Prüfsumme und Plugin-Vertrag.
    const previous = readdirSync(join(root, "dist")).map((f) => f.match(new RegExp(`^${id}-(\\d+\\.\\d+\\.\\d+)\\.xforce-plugin\\.json$`))).filter((x) => x && cmp(x[1], p.version) < 0)
      .sort((a, b) => cmp(b[1], a[1])).slice(0, 50).map((x) => { const t = readFileSync(join(root, "dist", x[0]), "utf8"); return { version: x[1], pluginApi: JSON.parse(t).pluginApi, bundleUrl: BASE + x[0], sha256: hash(t) }; });
    const ic = icon(id);
    entries.push({ id, name: p.name, version: p.version, description: p.description, author: m.author, license: m.license, tier: m.tier, pluginApi: p.pluginApi,
      bundleUrl: BASE + file, sha256: hash(body), access: p.access ?? {}, requires: p.requires ?? [], tools: (p.tools ?? []).map((t) => t.name), ...(p.packages?.length ? { packages: p.packages } : {}), ...(ic ? { icon: ic } : {}), previous });
  }
  const catalog = JSON.stringify({ format: 1, plugins: entries }, null, 1) + "\n";
  if (check) { if (readFileSync(join(root, "catalog.json"), "utf8") !== catalog) fail("catalog.json ist nicht aktuell (node tools/build.mjs)."); console.log("Katalog aktuell:", entries.length, "Plugin(s)"); }
  else { writeFileSync(join(root, "catalog.json"), catalog); console.log("Katalog gebaut:", entries.map((e) => e.id + " " + e.version).join(", ")); }
}
