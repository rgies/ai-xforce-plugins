// Plugin zoom: Werkzeug, Konto und Einrichtungsseite, Code-Knoten direkt aus dem Paket (ohne n8n, ohne Netz).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate } from "../tools/build.mjs";

const p = JSON.parse(readFileSync(new URL("../plugins/zoom/plugin.json", import.meta.url), "utf8"));
const wf = (key) => p.workflows.find((w) => w.key === key).workflow, node = (key, name) => wf(key).nodes.find((n) => n.name === name), items = (l) => l.map((x) => ({ json: x }));
function run(key, name, input, nodes = {}, zone = "Europe/Berlin") {
  const $ = (n) => ({ isExecuted: n in nodes, first: () => items(nodes[n])[0], all: () => items(nodes[n]) }), js = node(key, name).parameters.jsCode.replace("{{CONFIG:Public n8n URL}}", "https://n8n.example.org").replace("{{CONFIG:n8n API Base URL}}", "https://n8n.example.org/api/v1/");
  return new Function("$input", "$", "$now", js)({ first: () => items(input)[0], all: () => items(input) }, $, { zoneName: zone }).map((x) => x.json);
}
const core = new Function("$now", readFileSync(new URL("../plugins/zoom/src/core.js", import.meta.url), "utf8") + "; return { toIso, parseStart, isoLocal, german, local, reason, unclear };")({ zoneName: "Europe/Berlin" });
const S = { id: 1, status: "ok", name: "Erika Muster", email: "erika@example.org", licensed: "yes", capacity: 100 }, X = { version: 1, agentName: "Pia", external: false }, HOUR = 3600000, ID = "81234567890";
const START = new Date(Math.ceil(Date.now() / HOUR) * HOUR + 48 * HOUR).toISOString(), wall = (at) => { const l = core.local(at); return l.day + " " + l.time; };
const OWN = { id: 7, meetingId: ID, title: "AI-XForce live", startAt: START, duration: 90, status: "active", createdBy: "Pia" };
const M = (o = {}) => ({ id: Number(ID), topic: "AI-XForce live", type: 2, status: "waiting", start_time: START, duration: 90, join_url: "https://zoom.us/j/1", start_url: "https://zoom.us/s/geheim", registration_url: "https://zoom.us/meeting/register/x", settings: { approval_type: 0 }, ...o });
const plan = (args, { x = X, s = S, saved = [OWN] } = {}) => run("Meeting", "Plan", [], { Start: [{ ...args, xforce: x }], "Read Settings": [s], "Read Meetings": saved.length ? saved : [{}] })[0];
const check = (args, m, code = 200, opt) => { const a = plan(args, opt); return a.route === "check" ? run("Meeting", "Check Meeting", [{ statusCode: code, body: m }], { Plan: [a] })[0] : a; };
const result = (a, nodes) => run("Meeting", "Result", [{}], { Plan: [a], ...nodes })[0];

test("Paket: Prüfliste, Wirkung je Aktion, keine gespeicherten Läufe, Zugang nur an Zoom", () => {
  assert.deepEqual(validate(p, "zoom"), []); assert.equal(p.pluginApi, 2);
  const e = p.tools[0].effect; assert.equal(e.default, "external"); assert.deepEqual(Object.entries(e.map).filter(([, v]) => v === "external").map(([k]) => k), ["update", "cancel", "register"]); assert.equal(e.map.create, "internal");
  for (const { key, workflow: w } of p.workflows) { assert.equal(w.settings.saveDataSuccessExecution, "none", key); assert.ok(w.description && w.nodes.some((n) => n.type.endsWith("stickyNote")), key + " ohne Dokumentation"); }
  const http = p.workflows.flatMap((w) => w.workflow.nodes).filter((n) => n.type.endsWith("httpRequest")); assert.equal(http.length, 11);
  for (const n of http) { assert.equal(n.parameters.options.redirect.redirect.followRedirects, false, n.name); assert.match(n.parameters.url, /^=\{\{ \$json\.(url|registrants) \}\}$/, n.name); }
  // Jede Adresse entsteht aus einer festen Basis, die Meeting-ID besteht nur aus Ziffern.
  for (const a of [{ action: "list" }, { action: "read", meetingId: ID }, { action: "attendance", meetingId: ID }, { action: "create", title: "A", start: wall(START) }]) assert.match(plan(a).url, /^https:\/\/api\.zoom\.us\/v2\//);
  assert.equal(p.credentials[0].data.clientSecret, "not-configured");
});

test("Alle Verbindungen führen zu vorhandenen Knoten, jeder Knoten ist erreichbar", () => {
  for (const { key, workflow: w } of p.workflows) {
    const names = new Set(w.nodes.map((n) => n.name)), seen = new Set();
    for (const [from, c] of Object.entries(w.connections)) { assert.ok(names.has(from), key + ": " + from); for (const t of c.main.flat()) { assert.ok(names.has(t.node), key + ": " + t.node); seen.add(t.node); } }
    for (const n of w.nodes) assert.ok(seen.has(n.name) || /Trigger$|webhook$|stickyNote$/.test(n.type), key + ": " + n.name + " nicht verbunden");
  }
});

test("Zeit: Ortszeit, ISO mit Zeitzone, Sommerzeit, nicht vorhandene Stunde", () => {
  assert.equal(core.parseStart("2027-01-20 18:00"), "2027-01-20T17:00:00.000Z"); assert.equal(core.parseStart("2027-07-20T18:00"), "2027-07-20T16:00:00.000Z"); assert.equal(core.parseStart("2027-01-20T18:00:00+01:00"), "2027-01-20T17:00:00.000Z"); assert.equal(core.parseStart("2027-01-20T17:00:00Z"), "2027-01-20T17:00:00.000Z");
  for (const bad of ["2027-03-28 02:30", "2027-02-30 09:00", "20.01.2027 18:00", "morgen", "", null]) assert.equal(core.parseStart(bad), null, String(bad));
  assert.equal(core.isoLocal("2027-01-20T17:00:00Z"), "2027-01-20T18:00:00+01:00"); assert.equal(core.isoLocal("2027-07-20T16:00:00Z"), "2027-07-20T18:00:00+02:00"); assert.equal(core.german("2027-01-20T17:00:00Z"), "20.01.2027, 18:00 Uhr");
});

test("Anlegen: Anmeldung, Dauer, Zeitzone; nichts doppelt, nichts in der Vergangenheit", () => {
  const a = check({ action: "create", title: "Webinar", start: wall(START), duration: 90, registration: true }, {});
  assert.deepEqual([a.route, a.body.type, a.body.start_time, a.body.timezone, a.body.duration], ["create", 2, START.replace(".000Z", "Z"), "Europe/Berlin", 90]); assert.equal(a.url, "https://api.zoom.us/v2/users/me/meetings");
  assert.match(check({ action: "create", title: "Webinar", start: wall(START) }, {}, 401).result.error, /nichts angelegt/, "ohne gültige Anmeldung sicher nichts");
  assert.deepEqual(a.body.settings, { approval_type: 0, registrants_email_notification: true, registrants_confirmation_email: true }); assert.deepEqual([a.id, a.row.createdBy, a.row.registration], [-1, "Pia", "yes"]);
  const b = plan({ action: "create", title: "Kurz", start: wall(START) }); assert.deepEqual([b.body.duration, b.body.settings.approval_type], [60, 2]);
  const e = (o, opt) => plan({ action: "create", title: "A", start: wall(START), ...o }, opt).result.error;
  assert.match(e({ title: "ai-xforce  live" }), /schon angelegt/); assert.match(e({ title: "" }), /title fehlt/); assert.match(e({ start: "" }), /start fehlt/); assert.match(e({ start: "2020-01-01 09:00" }), /Vergangenheit/); assert.match(e({ start: "morgen" }), /start ungültig/); assert.match(e({ duration: 2000 }), /duration/);
  assert.match(e({ registration: true }, { s: { ...S, licensed: "no" } }), /bezahlter Lizenz/); assert.equal(plan({ action: "create", title: "A", start: wall(START) }, { s: { ...S, licensed: "no" } }).route, "check");
});

test("Anlegen: Antwort nennt Links, nie den Startlink; unklarer Ausgang wird nicht wiederholt", () => {
  const a = plan({ action: "create", title: "AI-XForce live", start: wall(START), duration: 90, registration: true }, { saved: [] }), go = { ...a, route: "create" }, said = (res, q = a) => result(q, { "Check Meeting": [{ ...q, route: "create" }], "Zoom Create": [res] }), r = said({ statusCode: 201, body: M() });
  assert.deepEqual([r.ok, r.status, r.meetingId, r.registration, r.registrationLink], [true, "created", ID, true, "https://zoom.us/meeting/register/x"]); assert.equal(JSON.stringify(r).includes("geheim"), false); assert.equal(Date.parse(r.end) - Date.parse(r.start), 90 * 60000);
  assert.match(said({ error: {} }).error, /Nicht wiederholen/); assert.match(said({ statusCode: 502, body: "" }).error, /Nicht wiederholen/); assert.match(said({ statusCode: 429, body: {} }).error, /nichts angelegt/);
  const row = (res) => run("Meeting", "Meeting Row", [res], { "Check Meeting": [go] })[0]; assert.deepEqual([row({ statusCode: 201, body: M() }).row.meetingId, row({ statusCode: 201, body: M() }).id], [ID, -1]); assert.equal(row({ statusCode: 400, body: {} }).write, false); assert.equal(row({ error: {} }).write, false);
  const free = plan({ action: "create", title: "A", start: wall(START) }, { s: { ...S, licensed: "no" } }); assert.match(said({ statusCode: 201, body: M({ duration: 60, settings: { approval_type: 2 } }) }, free).message, /40 Minuten/);
});

test("Zugriff: nur interne Läufe, nur verbunden, nur gültige IDs", () => {
  const e = (a, opt) => plan(a, opt).result.error;
  assert.match(e({ action: "list" }, { x: { ...X, external: true } }), /internen/); assert.match(e({ action: "list" }, { x: null }), /Laufkontext/); assert.match(e({ action: "list" }, { s: { id: 1, status: "open" } }), /nicht verbunden/); assert.match(e({ action: "list" }, { s: {} }), /nicht verbunden/);
  assert.match(e({ action: "delete" }), /Unbekannte Aktion/); for (const bad of ["", "123", "81234567890/../users", "abc"]) assert.match(e({ action: "read", meetingId: bad }), /meetingId/, bad); assert.equal(plan({ action: "read", meetingId: "812 3456 7890" }).url, "https://api.zoom.us/v2/meetings/" + ID);
});

test("Ändern und absagen: nur eigene, Titel muss stimmen, nicht während oder nach dem Meeting", () => {
  assert.match(check({ action: "cancel", meetingId: "99999999999", meeting: "X" }).result.error, /nicht angelegt/); assert.match(check({ action: "cancel", meetingId: ID, meeting: "x" }, M(), 200, { saved: [{ ...OWN, status: "cancelled" }] }).result.error, /nicht angelegt/);
  assert.match(check({ action: "cancel", meetingId: ID }).result.error, /meeting fehlt/); assert.match(check({ action: "cancel", meetingId: ID, meeting: "Anderes" }, M()).result.error, /heißt „AI-XForce live“/);
  assert.match(check({ action: "cancel", meetingId: ID, meeting: "AI-XForce live" }, M({ status: "started" })).result.error, /läuft gerade/); assert.match(check({ action: "cancel", meetingId: ID, meeting: "AI-XForce live" }, M({ start_time: "2026-01-01T10:00:00Z" })).result.error, /vorbei/); assert.match(check({ action: "cancel", meetingId: ID, meeting: "AI-XForce live" }, { code: 3001 }, 404).result.error, /gibt es/);
  const c = check({ action: "cancel", meetingId: ID, meeting: "ai-xforce live" }, M()); assert.deepEqual([c.route, c.id, c.row.status], ["cancel", 7, "cancelled"]); assert.match(c.url, /\?cancel_meeting_reminder=true$/);
  const base = plan({ action: "cancel", meetingId: ID, meeting: "AI-XForce live" }); assert.match(result(base, { "Check Meeting": [c], "Zoom Cancel": [{ statusCode: 204 }] }).message, /informiert die angemeldeten Gäste/); assert.match(result(base, { "Check Meeting": [c], "Zoom Cancel": [{ error: {} }] }).error, /Nicht wiederholen/);
  assert.match(check({ action: "update", meetingId: ID, meeting: "AI-XForce live" }).result.error, /Nichts zu ändern/);
  const later = new Date(Date.parse(START) + 24 * HOUR).toISOString(), u = check({ action: "update", meetingId: ID, meeting: "AI-XForce live", start: wall(later) }, M()); assert.deepEqual(Object.keys(u.body), ["start_time", "timezone"]); assert.deepEqual([u.row.title, u.row.startAt, u.row.duration, u.row.status], ["AI-XForce live", later, 90, "active"]);
  const done = result(plan({ action: "update", meetingId: ID, meeting: "AI-XForce live", start: wall(later) }), { "Check Meeting": [u], "Zoom Change": [{ statusCode: 204 }] }); assert.deepEqual([done.ok, done.start], [true, core.isoLocal(later)]);
});

test("Gäste: Angaben prüfen, Vorhandene überspringen, je Gast ein ehrliches Ergebnis", () => {
  const reg = (guests, o = {}) => plan({ action: "register", meetingId: ID, meeting: "AI-XForce live", guests, ...o }, { saved: [] });
  const a = reg("Anna Bach <Anna@Example.org>; Bo Van Dyk, bo@example.org\nCher <cher@example.org>;Anna B <anna@example.org>"); assert.deepEqual(a.guests.map((g) => [g.first_name, g.last_name, g.email]), [["Anna", "Bach", "anna@example.org"], ["Bo", "Van Dyk", "bo@example.org"], ["Cher", undefined, "cher@example.org"]]);
  assert.equal(a.language, "de-DE"); assert.equal(reg("A B <a@b.de>", { language: "en" }).language, "en-US");
  assert.match(reg("anna@example.org").result.error, /unvollständig/); assert.match(reg("Anna Bach").result.error, /niemand angemeldet/); assert.match(reg("").result.error, /guests fehlt/); assert.match(reg(Array.from({ length: 31 }, (_, n) => "G <g" + n + "@example.org>").join(";")).result.error, /Höchstens 30/);
  const chk = (m) => run("Meeting", "Check Meeting", [{ statusCode: 200, body: m }], { Plan: [a] })[0], c = chk(M()); assert.equal(c.route, "register"); assert.match(chk(M({ settings: { approval_type: 2 } })).result.error, /keine Anmeldung/);
  const g = run("Meeting", "Guests", [{ statusCode: 200, body: { registrants: [{ email: "BO@example.org" }] } }], { "Check Meeting": [c] }); assert.deepEqual(g.map((x) => x.email), ["anna@example.org", "cher@example.org"]); assert.equal(g[0].url, "https://api.zoom.us/v2/meetings/" + ID + "/registrants");
  const r = result(a, { "Check Meeting": [c], Guests: g, "Zoom Register": [{ statusCode: 201, body: {} }, { statusCode: 400, body: { code: 3043 } }] }); assert.deepEqual([r.ok, r.status, r.registered.length, r.alreadyRegistered[0].email], [false, "partly", 1, "bo@example.org"]); assert.match(r.failed[0].error, /voll/);
  const q = result(a, { "Check Meeting": [c], Guests: g, "Zoom Register": [{ error: {} }, { statusCode: 201 }] }); assert.equal(q.unclear[0].email, "anna@example.org"); assert.match(q.message, /nicht blind wiederholen/);
  const none = run("Meeting", "Guests", [{ statusCode: 200, body: { registrants: a.guests } }], { "Check Meeting": [c] }), n = result(a, { "Check Meeting": [c], Guests: none }); assert.deepEqual([n.ok, n.registered.length, n.alreadyRegistered.length], [true, 0, 3]);
  const stop = run("Meeting", "Guests", [{ statusCode: 400, body: { code: 4711, message: "x" } }], { "Check Meeting": [c] }); assert.match(result(a, { "Check Meeting": [c], Guests: stop }).error, /niemand angemeldet/);
});

test("Teilnahme: je Person zusammengefasst, Gastgeber und Warteraum zählen nicht, Fehlende nur mit Anmeldung", () => {
  const a = plan({ action: "attendance", meetingId: ID }), T = (o) => ({ status: "in_meeting", duration: 600, user_email: "", ...o });
  const part = { statusCode: 200, body: { participants: [T({ name: "Erika", user_email: "Erika@example.org", duration: 5400 }), T({ name: "Anna", registrant_id: "r1" }), T({ name: "Anna", registrant_id: "r1", duration: 1200 }), T({ name: "Bo Van Dyk" }), T({ name: "Gast ohne Anmeldung" }), T({ name: "Dora Echt", status: "in_waiting_room" })] } };
  const reg = { statusCode: 200, body: { total_records: 3, registrants: [{ id: "r1", first_name: "Anna", last_name: "Bach", email: "anna@example.org" }, { id: "r2", first_name: "Bo", last_name: "Van Dyk", email: "bo@example.org" }, { id: "r3", first_name: "Dora", last_name: "Echt", email: "dora@example.org" }] } };
  const r = result(a, { Participants: [part], Registrants: [reg] }); assert.deepEqual(r.attended.map((x) => [x.name, x.email, x.minutes, x.registered]), [["Anna", "anna@example.org", 30, true], ["Bo Van Dyk", "bo@example.org", 10, true], ["Gast ohne Anmeldung", "", 10, false]]); assert.deepEqual([r.registeredTotal, r.absent.map((x) => x.name)], [3, ["Dora Echt"]]);
  const open = result(a, { Participants: [part], Registrants: [{ statusCode: 400, body: { code: 300 } }] }); assert.equal("absent" in open, false); assert.match(open.hint, /nicht lesbar/);
  assert.match(result(a, { Participants: [{ statusCode: 404, body: { code: 3001 } }], Registrants: [reg] }).error, /noch nicht stattgefunden/); assert.match(result(a, { Participants: [{ statusCode: 400, body: { code: 200 } }], Registrants: [reg] }).error, /bezahlte Lizenz/);
});

test("Lesen: Liste, Einzelheiten und Gästeliste ohne Startlink", () => {
  const read = (a, body) => result(plan(a), { "Zoom Read": [{ statusCode: 200, body }] }), l = read({ action: "list" }, { meetings: [M()] }); assert.deepEqual([l.when, l.meetings[0].meetingId, l.meetings[0].link], ["upcoming", ID, "https://zoom.us/j/1"]);
  assert.match(plan({ action: "list", past: true }).url, /type=previous_meetings$/); assert.equal(read({ action: "list", past: true }, { meetings: [M({ id: 111111111, start_time: "2026-01-01T10:00:00Z" }), M()] }).meetings[0].meetingId, ID, "neueste zuerst");
  const d = read({ action: "read", meetingId: ID }, M()); assert.equal(d.registrationLink, M().registration_url); assert.equal(JSON.stringify([l, d]).includes("geheim"), false); assert.equal(read({ action: "read", meetingId: ID }, M({ settings: { approval_type: 2 } })).registrationLink, undefined);
  assert.deepEqual(read({ action: "registrants", meetingId: ID }, { total_records: 1, registrants: [{ first_name: "Anna", last_name: "Bach", email: "a@b.de", create_time: "2027-01-02T10:00:00Z" }] }).registrants, [{ name: "Anna Bach", email: "a@b.de", registeredAt: "02.01.2027, 11:00 Uhr" }]);
});

test("Fehler von Zoom: fehlende Rechte beim Namen nennen", () => {
  assert.match(core.reason({ statusCode: 400, body: { code: 4711, message: "Invalid access token, does not contain scopes:[user:read:settings:admin, user:read:settings]." } }), /fehlen Rechte \(user:read:settings\)/);
  assert.match(core.reason({ error: {} }), /fehlt oder ist abgelaufen/); assert.match(core.reason({ statusCode: 401, body: { code: 124 } }), /abgelaufen/); assert.match(core.reason({ statusCode: 400, body: { code: 300, message: "Falsch" } }), /Falsch/); assert.equal(core.unclear({ statusCode: 400 }), false); assert.equal(core.unclear({}), true);
});

test("Konto: Lizenz und Grenze, eine Störung löscht nichts, vor der Einrichtung kein Abruf", () => {
  const ask = (s) => run("Account", "Requests", [], { "Read Settings": [s] }); assert.deepEqual(ask({}), [{ write: false }]); assert.deepEqual(ask({ id: 1, status: "open" }).map((x) => x.kind), ["user", "settings", "meetings"]);
  const row = (all, s = S) => run("Account", "Account Row", [], { "Read Settings": [s], Requests: ask(s), "Ask Zoom": all })[0], me = (type) => ({ statusCode: 200, body: { id: "u1", type, first_name: "Erika", last_name: "Muster", email: "Erika@example.org" } }), ok = { statusCode: 200, body: { feature: { meeting_capacity: 100 }, meetings: [] } };
  const full = row([me(2), ok, ok], { id: 1, status: "open" }); assert.deepEqual([full.ok, full.row.licensed, full.row.capacity, full.row.name, full.row.email], [true, "yes", 100, "Erika Muster", "erika@example.org"]); assert.equal(row([me(1), ok, ok]).row.licensed, "no");
  const down = row([{ error: {} }, {}, {}]); assert.deepEqual([down.ok, down.row.status, down.row.email, down.row.licensed], [false, "failed", S.email, "yes"]);
  const part = row([me(2), ok, { statusCode: 400, body: { code: 4711, message: "does not contain scopes:[meeting:read:list_meetings]" } }]); assert.equal(part.ok, false); assert.match(part.row.statusText, /meeting:read:list_meetings/);
});

test("Einrichtungsseite: Client nur in den eigenen Zugang, Prüfung, Anzeige", () => {
  const act = (body, s = S) => run("Page", "Plan Request", [], { Webhook: [{ body }], "Read Settings": [s] })[0], c = act({ action: "client-set", values: { clientId: "AbCdEfGhIjKlMnOpQrStUv", clientSecret: "x".repeat(32) } });
  assert.equal(c.url, "https://n8n.example.org/api/v1/credentials/{{PLUGIN_CREDENTIAL:Zoom}}"); assert.deepEqual(Object.keys(c.request.data), ["clientId", "clientSecret"]); assert.equal(JSON.stringify(c.row).includes("xxx"), false); assert.equal(c.row.status, "open");
  assert.equal(act({ action: "client-set", values: { clientId: "a b", clientSecret: "x".repeat(32) } }).status, 400); assert.equal(act({ action: "check" }, {}).status, 409); assert.equal(act({ action: "x" }).status, 400);
  const reply = (r, nodes) => run("Page", "Reply", [], { "Plan Request": [r], ...nodes })[0]; assert.equal(reply(c, { "Access Saved": [{ write: true }] }).status, 200); assert.match(reply(c, { "Access Saved": [{ write: false }], "Save Access": [{ statusCode: 403 }] }).body.error, /Scopes/); assert.match(reply({ route: "check" }, { "Check Account": [{ ok: true, name: "Erika", licensed: "no" }] }).body.message, /kostenlos/); assert.equal(reply({ route: "check" }, { "Check Account": [{ error: "x" }] }).status, 502);
  const show = (s) => run("Page", "Describe", [], { "Read Settings": [s] })[0].body; assert.equal(show({}).status.label, "Nicht verbunden"); const v = show(S); assert.equal(v.status.label, "Verbunden"); assert.ok(v.sections[0].items.some((i) => i.value === "bis 100")); assert.ok(v.sections[0].items.some((i) => i.value === "https://n8n.example.org/rest/oauth2-credential/callback"));
});
