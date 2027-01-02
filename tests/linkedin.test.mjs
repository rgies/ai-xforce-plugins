// Plugin linkedin: Werkzeuge, Senden, Kennzahlen und Seiten, Code-Knoten direkt aus dem Paket (ohne n8n, ohne Netz).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate } from "../tools/build.mjs";

const p = JSON.parse(readFileSync(new URL("../plugins/linkedin/plugin.json", import.meta.url), "utf8"));
const wf = (key) => p.workflows.find((w) => w.key === key).workflow, node = (key, name) => wf(key).nodes.find((n) => n.name === name);
const Async = Object.getPrototypeOf(async function () {}).constructor, items = (l) => l.map((x) => (x && x.json ? x : { json: x }));
function run(key, name, input, nodes = {}, zone = "Europe/Berlin", self = {}) {
  const $ = (n) => ({ isExecuted: n in nodes, first: () => items(nodes[n])[0], all: () => items(nodes[n]) }), js = node(key, name).parameters.jsCode.replace("{{CONFIG:Public n8n URL}}", "https://n8n.example.org").replace("{{CONFIG:n8n API Base URL}}", "https://n8n.example.org/api/v1");
  const args = [{ first: () => items(input)[0], all: () => items(input) }, $, { zoneName: zone }];
  return /await /.test(js) ? new Async("$input", "$", "$now", js).apply(self, args) : new Function("$input", "$", "$now", js).apply(self, args);
}
const core = new Function("$now", readFileSync(new URL("../plugins/linkedin/src/core.js", import.meta.url), "utf8") + "; return { little, toIso, local, rate, reason, daysLeft };")({ zoneName: "Europe/Berlin" });
const DAY = 86400000, iso = (d) => new Date(Date.now() - d * DAY).toISOString();
const S = { id: 1, mode: "community", status: "ok", personUrn: "urn:li:person:Ab1", personName: "Erika Muster", orgUrn: "urn:li:organization:7", orgName: "Beispiel GmbH", pages: '[{"urn":"urn:li:organization:7","name":"Beispiel GmbH"}]', stats: "ok", connectedAt: iso(1), checkedAt: iso(0) };
const P = (o) => ({ text: "Text", target: "person", authorUrn: S.personUrn, authorName: S.personName, status: "draft", scheduledAt: "", urn: "", ...o });
const X = { version: 1, agentName: "Rudi", external: false }, ok = { ...X, approved: true };
const plan = (args, x = ok, posts = [], s = S) => run("Publish Tool", "Plan", [], { Start: [{ ...args, xforce: x, mcpContextHeader: "h" }], "Read Settings": [s], "Read Posts": posts.length ? posts : [{}] })[0].json;

test("Paket: Prüfliste, Rechte, keine gespeicherten Läufe, Zugang nur an LinkedIn", () => {
  assert.deepEqual(validate(p, "linkedin"), []); assert.equal(p.pluginApi, 11);
  assert.deepEqual(p.tools.map((t) => [t.name, t.effect]), [["LinkedIn_Post_Publish", "external"], ["LinkedIn_Stats_Read", "read"]]);
  for (const w of p.workflows) { assert.equal(w.workflow.settings.saveDataSuccessExecution, "none", w.key); assert.ok(w.workflow.description && w.workflow.nodes.some((n) => n.type.endsWith("stickyNote")), w.key + " ohne Dokumentation"); }
  for (const n of p.workflows.flatMap((w) => w.workflow.nodes).filter((x) => x.credentials?.oAuth2Api)) { assert.equal(n.parameters.options.redirect.redirect.followRedirects, false, n.name); assert.ok(/^https:\/\/api\.linkedin\.com\//.test(n.parameters.url) || /^=\{\{ \$json\.(url|login|uploadUrl) \}\}$/.test(n.parameters.url), n.name); }
  assert.ok(p.workflows.flatMap((w) => w.workflow.nodes).filter((n) => n.parameters?.headerParameters).every((n) => /^20\d{4}$/.test(n.parameters.headerParameters.parameters[0].value)));
  assert.match(p.credentials[0].data.clientSecret, /not-configured/);
});

test("Alle Verbindungen führen zu vorhandenen Knoten", () => {
  for (const { key, workflow: w } of p.workflows) { const names = new Set(w.nodes.map((n) => n.name)); for (const [from, c] of Object.entries(w.connections)) { assert.ok(names.has(from), key + ": " + from); for (const t of c.main.flat()) assert.ok(names.has(t.node), key + ": " + t.node); } }
});

test("Text: Sonderzeichen maskiert, Hashtags bleiben, auch mit Umlaut", () => {
  assert.equal(core.little("Lehren (kurz) *fett* a_b {x} [y] <z> 1|2 ~ @ \\"), "Lehren \\(kurz\\) \\*fett\\* a\\_b \\{x\\} \\[y\\] \\<z\\> 1\\|2 \\~ \\@ \\\\");
  assert.equal(core.little("#KI und #Führung, C# und Platz #1, a#b"), "#KI und #Führung, C\\# und Platz \\#1, a\\#b");
});

test("Zeit: Ortszeit, Sommerzeit, nicht vorhandene Stunde", () => {
  assert.equal(core.toIso("2027-01-04", "09:00"), "2027-01-04T08:00:00.000Z"); assert.equal(core.toIso("2027-07-05", "09:00"), "2027-07-05T07:00:00.000Z");
  assert.equal(core.toIso("2027-03-28", "02:30"), null); assert.equal(core.toIso("2027-02-30", "09:00"), null); assert.equal(core.toIso("2027-01-04", "24:00"), null);
});

test("Werkzeug: ohne Freigabe nur Entwurf, mit Freigabe sofort oder zum Termin", () => {
  assert.equal(plan({ text: "Hallo" }, X).mode, "draft", "Stufe 5 meldet keine Freigabe"); assert.equal(plan({ text: "Hallo" }, X).row.approvedBy, "");
  const now = plan({ text: "Hallo" }); assert.deepEqual([now.route, now.mode, now.row.status, now.row.authorUrn, now.row.createdBy], ["save", "now", "draft", S.personUrn, "Rudi"]);
  assert.equal(plan({ text: "Hallo", channel: "unternehmensseite" }).row.authorUrn, S.orgUrn);
  const at = core.local(new Date(Date.now() + 2 * DAY)), later = plan({ text: "Hallo", publishAt: at.day + " " + at.time }); assert.deepEqual([later.mode, later.row.status], ["scheduled", "scheduled"]);
  const missed = core.local(new Date(Date.now() - 2 * 3600000)), late = plan({ text: "Hallo", publishAt: missed.day + " " + missed.time }); assert.deepEqual([late.mode, late.late, late.row.approvedBy], ["draft", true, ""], "Freigabe nach dem Termin zählt nicht");
});

test("Werkzeug: Ablehnungen", () => {
  const e = (args, x, posts, s) => plan(args, x, posts, s).result.error;
  assert.match(e({ text: "x" }, { ...ok, external: true }), /internen/); assert.match(e({ text: "x" }, null), /Laufkontext/); assert.match(e({ text: " " }), /text fehlt/); assert.match(e({ text: "x".repeat(3001) }), /3001 Zeichen/);
  assert.match(e({ text: "x", channel: "twitter" }), /channel/); assert.match(e({ text: "x", media: "https://x.de/a.png" }), /asset:UUID/); assert.match(e({ text: "x", publishAt: "morgen" }), /publishAt/);
  assert.match(e({ text: "x" }, ok, [], { id: 1 }), /noch nicht verbunden/); assert.match(e({ text: "x", channel: "unternehmensseite" }, ok, [], { ...S, orgUrn: "none" }), /keine Unternehmensseite/);
  const twin = P({ id: 9, text: "Hallo  Welt", status: "published", urn: "urn:li:share:7000000000000000001" }); assert.match(e({ text: "Hallo Welt" }, ok, [twin]), /schon/);
  assert.equal(plan({ text: "Hallo Welt" }, ok, [{ ...twin, status: "draft", urn: "" }]).id, 9, "freigegeben: der vorhandene Entwurf geht online, kein zweiter");
});

test("Datei: nur echte Bilder und PDF, Upload nur zu LinkedIn", async () => {
  const file = (mime, head) => run("Publish Tool", "Check File", [{ json: { fileName: "Fünf Lehren.pdf" }, binary: { data: { mimeType: mime } } }], { Plan: [{ author: { urn: S.personUrn }, mediaTitle: "" }] }, undefined, { helpers: { getBinaryDataBuffer: async () => Buffer.from(head, "latin1") } });
  const pdf = (await file("application/pdf", "%PDF-1.7"))[0].json; assert.deepEqual([pdf.ok, pdf.kind, pdf.title, pdf.url], [true, "document", "Fünf Lehren", "https://api.linkedin.com/rest/documents?action=initializeUpload"]);
  assert.equal((await file("image/png", "\x89PNG"))[0].json.kind, "image"); assert.equal((await file("application/pdf", "<html"))[0].json.ok, false); assert.equal((await file("video/mp4", "xxxx"))[0].json.ok, false);
  const up = (url) => run("Publish Tool", "Check Upload", [{ statusCode: 200, body: { value: { uploadUrl: url, document: "urn:li:document:C4E10AQF" } } }], { "Check File": [{ json: { kind: "document" }, binary: {} }] })[0].json;
  assert.equal(up("https://www.linkedin.com/dms-uploads/x").ok, true); assert.equal(up("https://www.linkedin.com.boese.example/x").ok, false);
});

const send = (post, q = {}, s = S) => run("Publish", "Plan", [], { Start: [{ postId: 1, ...q }], "Read Post": [post], "Read Settings": [s] })[0].json;
test("Senden: nur offene Beiträge des verbundenen Kontos, Termine nicht zu früh und nicht viel zu spät", () => {
  const r = send(P({ id: 1, text: "Hallo (Welt)", media: "document", mediaUrn: "urn:li:document:C4", mediaTitle: "Titel" })); assert.equal(r.write, true); assert.equal(r.body.commentary, "Hallo \\(Welt\\)"); assert.deepEqual(r.body.content.media, { id: "urn:li:document:C4", title: "Titel" });
  for (const status of ["published", "publishing", "unclear"]) assert.equal(send(P({ id: 1, status })).write, false, status);
  assert.equal(send(P({ id: 1, authorUrn: "urn:li:person:Andere" })).row.status, "failed"); assert.equal(send(P({ id: 1 }), {}, { ...S, status: "open" }).row.status, "failed", "nach neuen App-Daten erst anmelden");
  assert.equal(send(P({ id: 1 }), { due: true }).write, false, "ein Entwurf ist nie fällig"); assert.equal(send(P({ id: 1, status: "scheduled", scheduledAt: iso(-1) }), { due: true }).write, false);
  assert.equal(send(P({ id: 1, status: "scheduled", scheduledAt: iso(0.01) }), { due: true }).write, true); assert.match(send(P({ id: 1, status: "scheduled", scheduledAt: iso(1) }), { due: true }).row.error, /verpasst/);
});

test("Senden: online, eindeutig abgelehnt, unklar; Anmeldeprobe vorher", () => {
  const got = (r) => run("Publish", "Evaluate", [r], { Plan: [{ id: 1 }] })[0].json.row;
  assert.deepEqual([got({ statusCode: 201, headers: { "x-restli-id": "urn:li:share:7000000000000000001" } }).status, got({ statusCode: 422, body: { message: "Content is a duplicate" } }).status], ["published", "failed"]);
  for (const r of [{ statusCode: 500, body: {} }, { error: {} }, { statusCode: 201, headers: {} }]) assert.equal(got(r).status, "unclear", JSON.stringify(r));
  const login = (r, due) => run("Publish", "Login", [r], { Plan: [{ id: 1, from: "draft", due, row: {} }] })[0].json;
  assert.equal(login({ statusCode: 200 }).write, true); assert.equal(login({ error: {} }).row.status, "failed"); assert.equal(login({ statusCode: 503 }, true).row.status, "scheduled", "ein Termin bleibt stehen");
  const due = (l) => run("Due", "Due", [], { "Read Scheduled": l }); assert.equal(due([{ id: 1, scheduledAt: iso(0.1), error: "x", attemptAt: iso(0.01) }]).length, 0, "nur stündlich erneut"); assert.equal(due([{ id: 1, scheduledAt: iso(0.1) }, { id: 2, scheduledAt: iso(-1) }]).length, 1);
  assert.deepEqual(node("Publish", "Claim").parameters.filters.conditions.map((c) => c.keyName), ["id", "status"], "nur ein Lauf bekommt den Beitrag");
});

const kinds = (full) => (full ? ["profile", "pages", "stats"] : ["profile"]).map((kind) => ({ kind }));
test("Konto: Profil, Seite und Rechte; eine Störung löscht nichts", () => {
  const row = (s, ask, pages = [{ write: false }], names) => run("Account", "Account Row", [], { "Read Settings": [s], Requests: kinds(s.mode === "community"), "Ask LinkedIn": ask, Pages: pages, ...(names ? { "Page Names": names } : {}), "List Access": [{ statusCode: 200, body: { data: [{ id: "{{PLUGIN_CREDENTIAL:LinkedIn}}", updatedAt: iso(2) }] } }] })[0].json;
  const me = { statusCode: 200, body: { id: "Ab1", localizedFirstName: "Erika", localizedLastName: "Muster" } }, full = row({ id: 1, mode: "community" }, [me, { statusCode: 200, body: {} }, { statusCode: 200 }], [{ write: true, id: "7" }], [{ body: { localizedName: "Beispiel GmbH" } }]);
  assert.deepEqual([full.ok, full.row.personName, full.row.orgName, full.row.stats], [true, "Erika Muster", "Beispiel GmbH", "ok"]);
  assert.equal(row({ ...S, orgUrn: "none" }, [me, { statusCode: 200, body: {} }, { statusCode: 403 }], [{ write: true, id: "7" }], [{}]).row.orgUrn, "none", "bewusst ohne Seite bleibt so");
  assert.equal(row({ id: 1, mode: "share" }, [{ statusCode: 200, body: { sub: "Ab1", name: "Erika Muster" } }]).row.stats, "no");
  const down = row(S, [{ error: {} }, {}, {}]); assert.deepEqual([down.ok, down.row.status, down.row.personUrn, down.row.orgUrn], [false, "failed", S.personUrn, S.orgUrn]);
});

const online = (o) => P({ id: 1, status: "published", urn: "urn:li:share:7000000000000000001", publishedAt: iso(3), ...o });
const ask = (posts, q = {}, s = S) => run("Stats", "Plan Requests", [], { Configuration: [{ maxPosts: 8 }], "Start Or Schedule": [{ manual: false, postId: 0, ...q }], "Read Settings": [s], "Read Posts": posts }).map((x) => x.json);
test("Kennzahlen: Abrufe bleiben unter dem Tageslimit, neue Beiträge zuerst", () => {
  const many = Array.from({ length: 30 }, (_, n) => online({ id: n + 1, urn: "urn:li:share:70000000000000000" + (10 + n), publishedAt: iso(n * 3) })), l = ask(many);
  assert.ok(l.length <= 86, String(l.length)); assert.ok(l.some((x) => x.postId === 1)); assert.equal(l.filter((x) => x.kind === "profile").length, 4);
  assert.equal(ask([online({ metricsAt: iso(0.1) })]).filter((x) => x.kind === "person").length, 0); assert.equal(ask([online({ publishedAt: iso(30), metricsAt: iso(1) })]).filter((x) => x.kind === "person").length, 0, "ältere alle 3 Tage");
  assert.equal(ask([online({ metricsAt: iso(0) })], { postId: 1, manual: true }).length, 9); assert.match(ask([online({ urn: "urn:li:ugcPost:7000000000000000001" })])[0].url, /entity=\(ugc:urn%3Ali%3AugcPost%3A7000000000000000001\)/);
  assert.match(ask([online({ target: "organization", authorUrn: S.orgUrn })])[0].url, /shares=List\(urn%3Ali%3Ashare%3A7000000000000000001\)$/); assert.equal(ask([online({})], {}, { ...S, stats: "no" })[0].write, false);
});

test("Kennzahlen: Fehler lassen alte Werte stehen, fehlende Seitenbeiträge sind Nullen", () => {
  const req = [{ kind: "person", postId: 1, key: "impressions" }, { kind: "person", postId: 1, key: "saves" }, { kind: "organization", posts: [{ id: 2, urn: "urn:li:share:2" }] }, { kind: "profile", key: "impressions" }];
  const r = run("Stats", "Evaluate", [{ statusCode: 200, body: { elements: [{ count: 5 }, { count: 7 }] } }, { statusCode: 429 }, { statusCode: 200, body: { elements: [] } }, { statusCode: 200, body: { elements: [{ count: 99 }] } }], { "Plan Requests": req, "Read Settings": [S], "Read Posts": [online({ saves: 3 }), online({ id: 2 })] })[0].json;
  assert.deepEqual([r.items[0].row.impressions, r.items[0].row.saves, r.items[0].row.clicks], [12, 3, null]); assert.equal(r.items[1].row.impressions, 0); assert.match(r.settings.row.syncText, /Tageslimit/); assert.equal(JSON.parse(r.settings.row.profile).impressions, 99);
});

test("Kennzahlen lesen: Summen, Zuwachs, keine internen Kennungen, nichts nach außen", () => {
  const today = core.local(Date.now()).day, before = core.local(Date.now() - 8 * DAY).day, read = (args, x = X) => run("Stats Tool", "Result", [], { Start: [{ ...args, xforce: x }], "Read Settings": [S], "Read Posts": [online({ publishedAt: iso(10), impressions: 200, reached: 150, reactions: 8, comments: 2, metricsAt: iso(0) }), online({ id: 2, target: "organization", publishedAt: iso(2) }), P({ id: 3, text: "Geheimer Entwurf" })], "Read Metrics": [{ id: 1, postId: 1, day: before, impressions: 50, reactions: 1, comments: 0 }, { id: 2, postId: 1, day: today, impressions: 200, reactions: 8, comments: 2 }] })[0].json;
  const r = read({}); assert.deepEqual([r.posts, r.withNumbers, r.total.impressions, r.total.interactionRate, r.total.reached], [2, 1, 200, 5, undefined]); assert.deepEqual(r.list[1].last7Days, { impressions: 150, reactions: 7, comments: 2 }); assert.equal(r.list[0].asOf, null);
  assert.ok(!JSON.stringify(r).includes("Geheimer")); assert.equal(read({ channel: "unternehmensseite" }).posts, 1); assert.equal(read({}, { ...X, external: true }).ok, false);
});

test("Kennzahlen lesen: Vergleich des letzten Jahres, unabhängig von days, erst ab zehn reifen Beiträgen", () => {
  const views = [50, 60, 70, 80, 90, 100, 110, 120, 600, 1200], post = (n, o = {}) => online({ id: n + 1, text: "Beitrag " + n + " " + "x".repeat(300), publishedAt: iso(100 + n), impressions: views[n], reactions: n === 5 ? 9 : 0, comments: n === 5 ? 4 : 0, metricsAt: iso(0), ...o });
  const all = views.map((_, n) => post(n)), read = (posts, args = {}) => run("Stats Tool", "Result", [], { Start: [{ ...args, xforce: X }], "Read Settings": [S], "Read Posts": posts, "Read Metrics": [{}] })[0].json;
  const r = read([...all, post(0, { id: 90, publishedAt: iso(2), impressions: 9999 }), post(0, { id: 91, publishedAt: iso(400), impressions: 8888 }), P({ id: 92, text: "Geheimer Entwurf", impressions: 7777 })]), y = r.lastYear[0], nums = (l) => l.map((x) => x.impressions);
  assert.equal(r.lastYear.length, 1); assert.deepEqual([y.target, y.posts, y.usualImpressions], ["Profil", 10, 100], "zu neue und zu alte Beiträge zählen nicht zum Vergleich"); assert.equal(r.posts, 1, "days gilt weiter für die Liste");
  assert.deepEqual([nums(y.mostViewed), nums(y.mostInteraction), nums(y.leastViewed)], [[1200, 600, 120], [100], [50, 60, 70]]); assert.deepEqual([y.mostViewed[0].timesUsual, y.mostInteraction[0].comments, y.mostViewed[0].text.length], [12, 4, 160]);
  assert.match(r.note, /kein Beweis/); assert.match(y.mostViewed[0].published, /^\d{4}-\d\d-\d\d$/); assert.ok(!JSON.stringify(r).includes("Geheimer")); assert.equal(read(all.slice(1)).lastYear, undefined); assert.equal(read(all, { channel: "unternehmensseite" }).lastYear, undefined);
});

const act = (body, posts = [], level = "manager", s = S, people = [{}]) => run("Page", "Plan Request", [], { Webhook: [{ body: body.page ? { viewer: { name: "Rita", level }, ...body } : body }], "Read Settings": [s], "Read Posts": posts.length ? posts : [{}], "Read People": people, "Read Mailbox": [{}] })[0].json;
test("Seite: Rechte bei jeder Aktion, Freigabe nur mit Verwalten", () => {
  const q = { page: "queue", item: "1" }, d = [P({ id: 1 })];
  assert.equal(act({ ...q, action: "post-edit", values: { text: "neu" } }, d, "reader").status, 403); assert.equal(act({ ...q, action: "post-release", values: { when: "now" } }, d, "editor").status, 403); assert.equal(act({ page: "queue", rowId: "1", action: "post-remove" }, d, "editor").status, 403);
  const now = act({ ...q, action: "post-release", values: { when: "now" } }, d); assert.deepEqual([now.route, now.publish, now.row.approvedBy, now.row.text], ["save", true, "Rita", "Text"], "ganze Zeile bleibt erhalten");
  const planned = [P({ id: 1, status: "scheduled", scheduledAt: iso(-3), approvedBy: "Rita" })], e = act({ ...q, action: "post-edit", values: { text: "anders" } }, planned, "editor"); assert.deepEqual([e.row.status, e.row.scheduledAt, e.row.approvedBy], ["draft", "", ""]);
  assert.equal(act({ ...q, action: "post-edit", values: { text: "anders" } }, planned).row.status, "scheduled"); assert.equal(act({ ...q, action: "post-edit", values: { text: "x" } }, [online({})]).status, 409); assert.equal(act({ ...q, action: "drop" }, d).status, 400);
  assert.equal(act({ ...q, action: "post-release", values: { when: "plan", date: "2020-01-01", time: "09:00" } }, d).status, 400); assert.equal(act({ ...q, action: "client-set", values: {} }, d).status, 400, "Einrichtung nicht über die Menüseite");
});

test("Seite: verfolgen, klären, App-Daten nur in den Zugang", () => {
  const track = (link) => act({ page: "posts", action: "post-track", values: { link, text: "Alt", date: "2026-12-01", target: "person" } });
  assert.equal(track("https://www.linkedin.com/posts/erika_x-share-7390000000000000009-abcd").row.urn, "urn:li:share:7390000000000000009"); assert.equal(track("https://www.linkedin.com/feed/update/urn%3Ali%3AugcPost%3A7390000000000000009").row.urn, "urn:li:ugcPost:7390000000000000009"); assert.equal(track("https://www.linkedin.com/posts/x-activity-7390000000000000009-abcd").status, 400);
  const stuck = [P({ id: 1, status: "publishing", attemptAt: iso(1) })]; assert.equal(act({ page: "queue", item: "1", action: "post-settle", values: { result: "offline" } }, stuck).row.status, "draft"); assert.equal(act({ page: "queue", item: "1", action: "post-release", values: { when: "now" } }, stuck).status, 409, "unklar: nie einfach nochmal senden");
  const c = act({ action: "client-set", values: { mode: "community", clientId: "86abcdefghij12", clientSecret: "WPL_AP1.abcDEF123456==" } }); assert.match(c.request.data.scope, /r_member_postAnalytics/); assert.ok(!JSON.stringify(c.row).includes("WPL_AP1")); assert.equal(act({ action: "client-set", values: { clientId: "x", clientSecret: "y" } }).status, 400);
});

test("Seite: jede Stufe sieht nur ihre Aktionen", () => {
  const show = (body, level = "manager", posts = [online({}), P({ id: 2 })], s = S) => run("Page", "Describe", [], { Webhook: [{ body: body.page ? { viewer: { name: "Rita", level }, ...body } : body }], "Read Settings": [s], "Read Posts": posts, "Read Metrics": [{}], "Read People": [{}], "Read Mailbox": [{}] })[0].json;
  const actions = (b) => b.sections.flatMap((x) => [...(x.actions ?? []).map((a) => a.action), ...(x.submit ? [x.submit.action] : [])]);
  assert.deepEqual(actions(show({ page: "posts" }, "reader").body), []); assert.deepEqual(actions(show({ page: "posts" }, "editor").body), ["post-new", "post-track", "post-stats"]); assert.ok(actions(show({ page: "posts" }).body).includes("post-remove"));
  assert.deepEqual(actions(show({ page: "queue", item: "2" }, "editor").body), ["post-edit"]); assert.deepEqual(actions(show({ page: "queue", item: "2" }).body), ["post-release", "post-edit"]); assert.equal(show({ page: "queue", item: "99" }).status, 404); assert.equal(show({ page: "nix" }).status, 404);
  const when = show({ page: "posts" }, "editor").body.sections.find((x) => x.id === "new").fields.find((f) => f.name === "when"); assert.deepEqual(when.options.map((o) => o.value), ["draft"]);
  assert.equal(show({}, "manager", [{}], {}).body.status.label, "Nicht verbunden"); assert.equal(show({}, "manager", [{}], { ...S, connectedAt: iso(55) }).body.status.label, "Anmeldung endet bald"); assert.equal(show({}, "manager", [{}], { ...S, connectedAt: iso(70) }).body.status.label, "Anmeldung abgelaufen");
});

// ---------- Kontakte ----------
const C = { ...S, roles: "Geschäftsführer, Personalleitung, Leitung Organisationsentwicklung", region: "München", topics: "KI im Team, OKR", exclude: "Berater", active: "recent", amount: 5, every: "week", style: "Du, kurz" };
const H = (o) => ({ id: 1, key: "k", kind: "suggest", slug: "erika-muster", name: "Erika Muster", role: "", company: "", place: "", text: "", post: "", link: "", eventAt: iso(0), status: "open", fit: "high", reason: "", draft: "", decidedAt: "", ...o });
const go = (q, people = [], s = C) => run("Contacts", "Plan", [], { "Start Or Schedule": [{ manual: false, live: false, paste: null, ...q }], "Read Settings": [s], "Read People": people.length ? people : [{}] })[0].json;
test("Kontakte: Takt, aus, von Hand, und keine Suche, solange genug offen ist", () => {
  const first = go({}); assert.equal(first.searches.length, 2); assert.match(first.searches[0].query, /Geschäftsführer oder Personalleitung; Region München.*KI im Team.*Nicht: Berater/); assert.equal(first.searches[0].include_domains, "linkedin.com"); assert.notEqual(first.searches[0].query, first.searches[1].query); assert.ok(first.searches.every((x) => x.query.length <= 2000));
  const ran = (d, o = {}) => ({ ...C, contactsRun: JSON.stringify({ autoAt: iso(d), startedAt: iso(d), finishedAt: iso(d), turn: 2 }), ...o });
  assert.equal(go({}, [], ran(2)).reason, "not due"); assert.equal(go({}, [], ran(7)).write, true); assert.equal(go({}, [], ran(1.01, { every: "day" })).write, true); assert.equal(go({}, [], ran(30, { every: "off" })).reason, "off"); assert.equal(go({ live: true }, [H({ status: "new", kind: "like" })], ran(1, { every: "off" })).reason, "off");
  assert.equal(go({ manual: true }, [], ran(0, { every: "off" })).write, true, "von Hand geht immer");
  const open = Array.from({ length: 5 }, (_, i) => H({ id: i + 1, slug: "p-" + i })); assert.equal(go({ manual: true }, open).reason, "full"); assert.equal(go({ manual: true }, open.slice(0, 3)).searches.length, 1); assert.match(go({ manual: true }, open.slice(0, 3)).searches[0].query, /Schon bekannt.*p-0/);
  const live = go({ live: true }, [H({ id: 9, kind: "comment", status: "new" })]); assert.deepEqual([live.searches.length, live.fresh], [0, [9]], "eine neue Mail löst nie eine Suche aus"); assert.equal(JSON.parse(live.row.contactsRun).autoAt, undefined);
  assert.equal(go({ manual: true }, [], { ...C, contactsRun: JSON.stringify({ startedAt: iso(0) }) }).reason, "busy"); assert.equal(go({ manual: true }, [], S).reason, "nothing", "ohne Parameter keine Suche");
});

const rate = (plan, web, people = []) => run("Contacts", "Plan Rating", [], { Plan: [plan], "Read Settings": [C], "Read People": people.length ? people : [{}], "Web Search": web ?? [] })[0].json;
const apply = (plan, rated, answers, web = [], people = []) => run("Contacts", "Evaluate", [], { Plan: [plan], "Plan Rating": [rated], "Rate People": answers, "Read Settings": [C], "Read People": people.length ? people : [{}], "Web Search": web })[0].json;
const WEB = [{ status: "ok", content: "Lena Hartwig | Personalleiterin | Hartwig AG | München | Beitrag vom 03.12.2026 zu KI im Team\nTimo Reiss | Berater", citations: [{ url: "https://de.linkedin.com/in/lena-hartwig?trk=x" }], sources: [{ url: "https://de.linkedin.com/in/timo-rei%C3%9F" }, { url: "https://de.linkedin.com/company/x" }, { url: "https://de.linkedin.com/posts/y_z" }] }];
const PICK = (o) => ({ adresse: "https://www.linkedin.com/in/lena-hartwig/", name: "Lena Hartwig", funktion: "Personalleiterin", firma: "Hartwig AG", ort: "München", passt: "hoch", warum: "Schrieb am 03.12.2026 über KI im Team.", text: "Wer entscheidet bei euch, welche Aufgaben die KI übernimmt?", ...o });
test("Kontakte: übernommen wird nur, was die Suche belegt", () => {
  const plan = go({ manual: true }), rated = rate(plan, WEB); assert.deepEqual(rated.calls[0].urls, ["https://www.linkedin.com/in/lena-hartwig/", "https://www.linkedin.com/in/timo-rei%C3%9F/"], "nur Personenprofile");
  const got = (l, people) => apply(plan, rated, [{ ref: "suggest", data: { personen: l }, costUsd: 0.002 }], WEB, people), r = got([PICK(), PICK({ adresse: "https://www.linkedin.com/in/erfunden/", name: "Lena Hartwig" }), PICK({ adresse: "https://www.linkedin.com/in/timo-rei%C3%9F/", name: "Timo Reiss", passt: "nein" }), PICK()]);
  assert.equal(r.items.length, 1); assert.deepEqual([r.items[0].id, r.items[0].row.slug, r.items[0].row.status, r.items[0].row.fit], [-1, "lena-hartwig", "open", "high"]); const st = JSON.parse(r.settings.row.contactsRun); assert.deepEqual([st.searches, st.cost, st.ok], [2, 0.072, true]);
  assert.equal(got([PICK({ name: "Ganz Anders" })]).items.length, 0, "Name steht nicht im Suchergebnis"); assert.equal(got([PICK({ text: "Ihr habt 250 Leute, oder?" })]).items[0].row.draft, "", "erfundene Zahl: kein Entwurf"); assert.ok(!/https|@/.test(got([PICK({ text: "Siehe https://boese.example und a@b.de" })]).items[0].row.draft));
  assert.equal(got([PICK()], [H({ slug: "lena-hartwig", status: "no" })]).items.length, 0, "abgelehnt bleibt abgelehnt"); assert.equal(got([PICK()], [H({ slug: "", kind: "comment", name: "Lena Hartwig" })]).items.length, 0, "schon als Kommentar da");
  const none = apply(plan, { calls: [] }, [], [{ error: "x" }]); assert.deepEqual([none.ok, none.items.length, none.text], [false, 0, "Websuche ohne Ergebnis"]); assert.equal(apply(plan, rated, [{ error: "x" }], WEB).ok, false);
});

test("Kontakte: Lesezeichen einfügen, nur eigene Reaktionen, nichts doppelt", () => {
  const data = "/notifications/\r\nlena-hartwig|Lena Hartwig hat auf Ihren Beitrag reagiert: Drei Lehren\r\ntimo-reiss|Timo Reiss hat den Beitrag von Nora Falk kommentiert\r\nnora-falk|Nora Falk folgt Ihnen jetzt", a = act({ page: "contacts", action: "contacts-paste", values: { data } }, [], "editor", C); assert.equal(a.route, "contacts"); assert.equal(a.call.paste.lines.length, 3);
  assert.equal(act({ page: "contacts", action: "contacts-paste", values: { data: "irgendein Text" } }, [], "editor", C).status, 400); assert.equal(act({ page: "contacts", action: "contacts-paste", values: { data } }, [], "reader", C).status, 403);
  const plan = go({ paste: a.call.paste }), rated = rate(plan); assert.deepEqual([plan.searches.length, rated.calls.length, rated.calls[0].ref], [0, 1, "react"]);
  const say = (nr, art, name) => ({ nr, art, name, funktion: "", firma: "", kommentar: "", passt: "mittel", warum: "", text: "Was beschäftigt dich gerade?" }), ans = [{ ref: "react", data: { personen: [say(1, "like", "Lena Hartwig"), say(2, "nein", "Timo Reiss"), say(3, "follower", "Nora Falk")] } }];
  const r = apply(plan, rated, ans); assert.deepEqual(r.items.map((x) => [x.row.kind, x.row.slug]), [["like", "lena-hartwig"], ["follow", "nora-falk"]]); assert.equal(r.added, 2); assert.deepEqual([r.items[0].row.fit, r.items[0].row.reason], ["", ""], "nur der Name bekannt: keine Einschätzung vortäuschen");
  assert.equal(apply(plan, rated, ans, [], [H({ kind: "like", slug: "", name: "Lena Hartwig", post: "7", eventAt: iso(3) }), H({ id: 2, kind: "follow", slug: "nora-falk", name: "Nora Falk", eventAt: iso(80), status: "done" })]).added, 0, "schon aus einer Mail oder früher");
});

const mail = (subject, o = {}) => ({ from: "LinkedIn <notifications-noreply@linkedin.com>", subject, date: iso(0), textPlain: "", metadata: {}, ...o }), box = { id: 1, createdAt: iso(5) };
const intake = (mails, people = [{}]) => run("Mail Intake", "Sort Mails", [], { Start: mails, "Read Mailbox": [box], "Read People": people }).map((x) => x.json.row);
test("Kontakte: aus Mails nur, was den eigenen Beitrag betrifft oder neu folgt", () => {
  const link = "https://www.linkedin.com/comm/feed/update/urn%3Ali%3Aactivity%3A7000000000000000001?commentUrn=urn%3Ali%3Acomment%3A%28activity%3A7000000000000000001%2C7000000000000000002%29&midToken=GEHEIM", r = intake([mail("Lena Hartwig commented on your post.", { textPlain: "Lena Hartwig commented\n\n„Es fehlt an Zuständigkeit.“\n" + link }), mail("Timo Reiss und 3 weitere Personen haben auf Ihren Beitrag reagiert"), mail("Nora Falk reacted to your post"), mail("Erika Muster folgt Ihnen jetzt")]);
  assert.deepEqual(r.map((x) => [x.kind, x.name, x.status]), [["comment", "Lena Hartwig", "new"], ["like", "Timo Reiss", "new"], ["like", "Nora Falk", "new"], ["follow", "Erika Muster", "new"]]); assert.equal(r[0].text, "Es fehlt an Zuständigkeit."); assert.match(r[0].link, /commentUrn=urn%3Ali%3Acomment/); assert.ok(!JSON.stringify(r).includes("GEHEIM"));
  for (const s of ["Harald Wild hat auf diesen Beitrag reagiert: Wie würden wir", "Du hast über 10 neue Einladungen", "Nora Falk hat den Beitrag von Timo Reiss kommentiert", "Nora Falk hat Ihren Beitrag geteilt"]) assert.equal(intake([mail(s)]).length, 0, s);
  assert.equal(intake([mail("Nora Falk folgt Ihnen jetzt", { from: "LinkedIn <x@linkedin.com.boese.example>" })]).length, 0); assert.equal(intake([mail("Nora Falk folgt Ihnen jetzt", { metadata: { "authentication-results": "mx; dmarc=fail" } })]).length, 0); assert.equal(intake([mail("Nora Falk folgt Ihnen jetzt", { date: iso(20) })]).length, 0, "vor der Verbindung");
  assert.equal(intake([mail("Lena Hartwig commented on your post.", { textPlain: link })], [H({ kind: "comment", name: "Lena Hartwig", slug: "", post: "7000000000000000002", status: "done" })]).length, 0);
});

test("Kontakte: Seite je Stufe, Entscheidung löscht Inhalte, Fristen", () => {
  const people = [H({ id: 1, role: "HR", reason: "Passt", draft: "Hallo?" }), H({ id: 2, kind: "comment", slug: "", name: "Nora Falk", text: "Stimmt.", link: "https://www.linkedin.com/feed/update/urn:li:share:7/", draft: "Danke dir." }), H({ id: 3, kind: "follow", slug: "timo", name: "Timo Reiss", status: "done" })];
  const show = (level, s = C, l = people) => run("Page", "Describe", [], { Webhook: [{ body: { page: "contacts", viewer: { name: "Rita", level } } }], "Read Settings": [s], "Read Posts": [{}], "Read Metrics": [{}], "Read People": l, "Read Mailbox": [{}] })[0].json.body, ids = (b) => b.sections.map((x) => x.id);
  const m = show("manager"), sec = (b, id) => b.sections.find((x) => x.id === id); assert.deepEqual(ids(m), ["suggest", "react", "follow", "update", "paste", "search"]); assert.equal(m.counts.contacts, 2); assert.deepEqual([sec(m, "suggest").items.length, sec(m, "react").items.length, sec(m, "follow").items.length], [1, 1, 0]);
  assert.equal(sec(m, "suggest").items[0].copy.url, "https://www.linkedin.com/in/erika-muster/"); assert.match(sec(m, "react").items[0].copy.url, /feed\/update/); assert.deepEqual(ids(show("editor")), ["suggest", "react", "follow", "update", "paste"]);
  const r = show("reader"); assert.ok(!JSON.stringify(r.sections).includes('"action"') && !sec(r, "suggest").items[0].copy); assert.match(sec(show("manager", S, [{}]), "suggest").text, /Suche einstellen/); assert.equal(sec(show("manager", S, [{}]), "search").collapsed, false);
  const no = act({ page: "contacts", action: "contact-no", rowId: "1" }, [], "editor", C, people); assert.deepEqual([no.route, no.row.status, no.row.slug, no.row.name, no.row.role, no.row.reason, no.row.draft], ["person", "no", "erika-muster", "Erika Muster", "", "", ""]); assert.equal(act({ page: "contacts", action: "contact-no", rowId: "1" }, [], "reader", C, people).status, 403); assert.equal(act({ page: "contacts", action: "contact-done", rowId: "3" }, [], "editor", C, people).status, 404);
  const v = { roles: "HR", region: "Bayern", active: "recent", amount: "5", every: "off" }; assert.equal(act({ page: "contacts", action: "contacts-settings", values: v }, [], "editor").status, 403); const set = act({ page: "contacts", action: "contacts-settings", values: v }, []); assert.deepEqual([set.route, set.row.every, set.row.amount, set.call], ["search", "off", 5, null]); assert.deepEqual(act({ page: "contacts", action: "contacts-settings", values: { ...v, every: "week" } }, []).call, { manual: true }); assert.equal(act({ page: "contacts", action: "contacts-settings", values: { ...v, roles: "" } }, []).status, 400);
  assert.equal(act({ page: "contacts", action: "contacts-refresh" }, [], "editor", C).route, "contacts"); assert.equal(act({ page: "contacts", action: "contacts-refresh" }, [], "editor", S).status, 409); assert.equal(act({ page: "contacts", action: "mailbox-save", values: {} }, [], "manager", C).status, 400, "Postfach nur auf der Einrichtungsseite"); assert.equal(act({ action: "mailbox-save", values: {} }).route, "mailbox");
  const old = run("Contacts", "Old Rows", [], { "Read Old": [H({ id: 1, eventAt: iso(91) }), H({ id: 2, status: "no", eventAt: iso(100), decidedAt: iso(99) }), H({ id: 3, status: "no", eventAt: iso(400), decidedAt: iso(366) }), H({ id: 4, kind: "like", status: "done", eventAt: iso(95), decidedAt: iso(91) }), H({ id: 5 })] }); assert.deepEqual(old.map((x) => x.json.id), [1, 3, 4]);
});

test("Kontakte: Postfach liest nur LinkedIn, Passwort nie an einen anderen Server", () => {
  const plan = (values, b) => run("Mailbox", "Plan", [], { Start: [{ action: "save", values }], Configuration: [{ n8nApiBaseUrl: "https://n8n.example.org/api/v1" }], "Read Mailbox": [b ?? {}] })[0].json, v = { address: "a@b.de", host: "imap.b.de", port: "993", password: "geheim" };
  const n = plan(v); assert.deepEqual([n.route, n.method, n.created], ["save", "POST", true]); assert.ok(!JSON.stringify(n.box).includes("geheim")); const have = { id: 1, ...v, password: undefined, port: 993, login: "a@b.de", credentialId: "C1", workflowId: "W1" };
  assert.equal(plan({ ...v, password: "" }, have).method, "PATCH"); assert.equal(plan({ ...v, password: "", host: "imap.boese.example" }, have).status, 400); assert.equal(plan({ ...v, password: "" }).status, 400); assert.match(node("Mailbox", "Plan Reader").parameters.jsCode, /"FROM", "linkedin\.com"/);
  assert.deepEqual(p.managed, { table: "Mailbox", workflow: "workflowId", credential: "credentialId" });
});

test("Lesezeichen: gültiges JavaScript, passt in das Feld des Portals, sendet nichts", () => {
  const code = run("Page", "Describe", [], { Webhook: [{ body: {} }], "Read Settings": [S], "Read Posts": [{}], "Read Metrics": [{}], "Read People": [{}], "Read Mailbox": [{}] })[0].json.body.sections.find((x) => x.id === "bookmark").items[0].copy.body;
  assert.ok(code.startsWith("javascript:") && code.length < 4000 && !/%|fetch|XMLHttp|cookie|\n/.test(code)); new Function(code.slice(11));
});

test("Kontakte: Ansprache mit Bezug zum Nutzer, offene Texte neu schreiben", () => {
  const about = "Ich helfe Teams, KI-Agenten einzubinden.", A = { ...C, about, contactsRun: JSON.stringify({ startedAt: iso(1), finishedAt: iso(1), autoAt: iso(1), turn: 2, text: "5 neue Vorschläge" }) }, people = [H({ id: 1, role: "HR", reason: "Passt", draft: "Alt." }), H({ id: 2, kind: "comment", slug: "", name: "Nora Falk", text: "Stimmt.", draft: "Alt 2." }), H({ id: 3, slug: "x-y", name: "X Y", status: "no" }), H({ id: 4, slug: "neu-eins", name: "Neu Eins", kind: "like", status: "new" })];
  const v = { roles: C.roles, region: C.region, topics: C.topics, exclude: C.exclude, active: "recent", amount: "5", every: "week", style: C.style, about };
  const save = (o, s = { ...A, about: "" }, l = people) => act({ page: "contacts", action: "contacts-settings", values: { ...v, ...o } }, [], "manager", s, l);
  assert.deepEqual(save({}).call, { rewrite: true }); assert.equal(save({}).row.about, about); assert.match(save({}).message, /neu geschrieben/); assert.equal(save({}, A).call, null, "nichts geändert"); assert.equal(save({ region: "Bayern" }, A).call, null, "nur die Suche geändert"); assert.equal(save({}, undefined, [{}]).call, null, "nichts offen");
  const plan = run("Contacts", "Plan", [], { "Start Or Schedule": [{ manual: false, live: false, rewrite: true, paste: null }], "Read Settings": [{ ...A, every: "off" }], "Read People": people })[0].json;
  assert.deepEqual([plan.searches.length, [...plan.rewrite].sort(), JSON.parse(plan.row.contactsRun).autoAt], [0, [1, 2], JSON.parse(A.contactsRun).autoAt], "keine Suche, Takt unverändert");
  const rated = run("Contacts", "Plan Rating", [], { Plan: [{ ...plan, fresh: [] }], "Read Settings": [A], "Read People": people, "Web Search": [] })[0].json; assert.deepEqual(rated.calls.map((x) => x.ref), ["write"]); const q = rated.calls[0].request, e = JSON.parse(q.input); assert.equal(e.ueber_mich, about); assert.match(q.instructions, /Worum|ueber_mich/); assert.ok(!/\$\{|undefined/.test(q.instructions));
  const r = (texts) => run("Contacts", "Evaluate", [], { Plan: [{ ...plan, fresh: [] }], "Plan Rating": [rated], "Rate People": [{ ref: "write", data: { personen: texts } }], "Read Settings": [A], "Read People": people, "Web Search": [] })[0].json;
  const ok = r(e.eintraege.map((x) => ({ nr: x.nr, text: "Hallo, neu." }))); assert.equal(ok.items.length, 2); assert.ok(ok.items.every((x) => x.row.draft === "Hallo, neu." && x.row.name && x.row.status === "open")); assert.equal(JSON.parse(ok.settings.row.contactsRun).text, "2 Texte neu geschrieben");
  assert.equal(r([{ nr: 1, text: "Dein Start ist ein guter Anknüpfungspunkt. Was treibt dich um?" }, { nr: 2, text: "Seit 7 Jahren?" }]).items.length, 0, "Metasatz und erfundene Zahl: alter Text bleibt");
});
