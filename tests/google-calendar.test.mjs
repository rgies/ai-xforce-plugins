// Plugin google-calendar: Logik der Code-Knoten direkt aus dem Paket (ohne n8n, ohne Google).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const p = JSON.parse(readFileSync(new URL("../plugins/google-calendar/plugin.json", import.meta.url), "utf8"));
const wf = (key) => p.workflows.find((w) => w.key === key).workflow;
const code = (key, name) => wf(key).nodes.find((n) => n.name === name).parameters.jsCode;
function run(key, name, input, nodes) {
  const items = (rows) => rows.map((json) => ({ json }));
  const $ = (n) => ({ isExecuted: n in nodes, first: () => items(nodes[n])[0], all: () => items(nodes[n]) });
  return new Function("$input", "$", code(key, name))({ first: () => items(input)[0], all: () => items(input) }, $).map((i) => i.json);
}
const link = (name = "Robert", allow = "write", access = "write", calendarId = "robert@example.com") => ({ id: name, memberId: 3, name, calendarId, allow, access, timeZone: "Europe/Berlin" });
const plan = (over = {}) => ({ ok: true, action: "read", memberId: 3, agentName: "Eva", external: false, targets: [link()], ...over });
const prepare = (start, p0) => run("Calendar", "Prepare Call", [], { "Plan Call": [p0], Start: [start] });
// Geprüfter Kontext vom Autonomy Gate (Plugin-Vertrag 2).
const xforce = (over = {}) => ({ version: 1, memberId: 3, agentName: "Eva", callerWorkflowId: "runtime-3", sourceChannel: "Email", external: true, taskId: null, userContext: null, ...over });
const planCall = (start, links, x = xforce()) => run("Calendar", "Plan Call", [], { Start: [{ ...start, xforce: x }], "Read Links": links })[0];
const events = (summary) => ({ statusCode: 200, body: { timeZone: "Europe/Berlin", items: [
  { summary, location: "Praxis", start: { dateTime: "2026-12-15T09:00:00+01:00" }, end: { dateTime: "2026-12-15T10:00:00+01:00" } },
  { summary: "Frei", transparency: "transparent", start: { date: "2026-12-16" }, end: { date: "2026-12-17" } },
  { summary: "Abgesagt", status: "cancelled", start: { dateTime: "x" }, end: { dateTime: "y" } }] } });

test("Werkzeug Google_Calendar: über das Autonomy Gate, Wirkung je Aktion (read → Lesen, create → Intern, sonst Außenwirkung)", () => {
  assert.deepEqual(p.tools.map((t) => t.name), ["Google_Calendar"]);
  const t = p.tools[0];
  assert.equal(p.pluginApi, 2); assert.equal(t.node, undefined, "deklarativ: den Knoten baut der Kern");
  assert.equal(t.workflow, "Calendar");
  assert.deepEqual(t.effect, { field: "action", map: { read: "read", create: "internal", update: "internal", delete: "internal" }, default: "external" });
  assert.deepEqual(t.params.filter((x) => x.required).map((x) => x.name), ["action"]);
  assert.match(t.description, /alle verfügbaren Kalender-Werkzeuge/);
  assert.ok(!p.requires.includes("CREDENTIAL:Portal PostgreSQL"), "keine Kerntabellen über die Datenbank");
  assert.ok(wf("Calendar").nodes.every((n) => n.type !== "n8n-nodes-base.postgres"));
  assert.ok(wf("Calendar").nodes.find((n) => n.name === "Start").parameters.workflowInputs.values.some((v) => v.name === "xforce" && v.type === "object"));
  assert.equal(wf("Calendar").settings.callerIds, "{{WORKFLOW:Autonomy Gate}}");
  assert.equal(wf("Page").settings.saveDataSuccessExecution, "none");
  assert.equal(wf("Page").settings.saveDataErrorExecution, "none");
  assert.deepEqual(p.tables.find((t) => t.key === "Links").columns.map((c) => c.name), ["memberId", "name", "calendarId", "allow", "access", "timeZone", "checkedAt", "message"]);
});

test("Zuordnung: Kalender nach Namen, Lesen ohne Namen = alle, Eintragen nur mit Recht", () => {
  const links = [link("Vertrieb", "write"), link("Company", "read", "read", "company@example.com"), { ...link("Fremd"), memberId: 9 }];
  const all = planCall({ action: "read" }, links);
  assert.deepEqual(all.targets.map((t) => t.name), ["Company", "Vertrieb"]);
  assert.equal(all.external, true); assert.equal(all.memberId, 3);
  assert.equal(planCall({ action: "read" }, links, xforce({ external: false })).external, false);
  assert.match(planCall({ action: "read" }, links, null).error, /Laufkontext/);
  assert.match(planCall({ action: "read" }, links, { memberId: 3 }).error, /Laufkontext/, "nur Vertrag-1-Kontext vom Gate");
  assert.deepEqual(planCall({ action: "read", calendar: "vertrieb" }, links).targets.map((t) => t.name), ["Vertrieb"]);
  assert.match(planCall({ action: "read", calendar: "Fremd" }, links).error, /nicht zugeordnet\. Verfügbar: Company, Vertrieb/);
  assert.deepEqual(planCall({ action: "create" }, links).targets.map((t) => t.name), ["Vertrieb"]);
  assert.match(planCall({ action: "create", calendar: "Company" }, links).error, /„Company“ darf ich nur lesen/);
  assert.match(planCall({ action: "create" }, [...links, link("Privat")]).error, /Bitte den Kalender angeben: Privat, Vertrieb/);
  assert.match(planCall({ action: "create" }, [link("Company", "read")]).error, /in keinem meiner Kalender/);
  assert.match(planCall({ action: "move" }, links).error, /Unbekannte Aktion/);
  assert.match(planCall({ action: "read" }, []).error, /kein Kalender zugeordnet/);
});

test("Lesen: ein Abruf je Kalender; externe E-Mail-Läufe nur belegt und ohne Namen; nie Beschreibung oder Teilnehmer", () => {
  const two = plan({ external: true, targets: [link("Vertrieb"), link("Privat", "read", "read", "privat@example.com")] });
  const ext = prepare({ action: "read", from: "2026-12-15T00:00:00+01:00", to: "2026-12-20T00:00:00+01:00" }, two);
  assert.equal(ext.length, 2); assert.equal(ext[0].external, true);
  assert.match(ext[1].url, /calendars\/privat%40example\.com\/events\?/);
  assert.match(ext[0].url, /fields=timeZone,items\(id,summary,location,start,end,transparency,status,extendedProperties\/private\)/);
  assert.match(prepare({ action: "read", from: "2026-12-01T00:00:00Z", to: "2027-01-15T00:00:00Z" }, plan())[0].error, /31 Tage/);
  const busy = run("Calendar", "Format Result", [events("Arzt"), { statusCode: 404, body: {} }], { "Prepare Call": ext })[0];
  assert.deepEqual(busy.busy, [{ start: "2026-12-15T09:00:00+01:00", end: "2026-12-15T10:00:00+01:00" }]);
  assert.equal(busy.incomplete, true);
  for (const word of ["Arzt", "Vertrieb", "Privat"]) assert.ok(!JSON.stringify(busy).includes(word), word);
  const internal = prepare({ action: "read" }, { ...two, external: false });
  assert.equal(internal[0].external, false);
  const details = run("Calendar", "Format Result", [events("Arzt"), { statusCode: 404, body: {} }], { "Prepare Call": internal })[0];
  assert.deepEqual(details.calendars[0].events.map((e) => e.title), ["Arzt", "Frei"]);
  assert.deepEqual(details.calendars[1], { calendar: "Privat", error: "im verbundenen Google-Konto nicht sichtbar" });
  assert.equal(run("Calendar", "Format Result", [{ statusCode: 404 }, { statusCode: 500 }], { "Prepare Call": internal })[0].ok, false);
});

test("Eintragen: nur mit Google-Schreibrecht, ohne Gäste und Benachrichtigung, Zeitzone des Kalenders", () => {
  const w = prepare({ action: "create", title: "Abstimmung", start: "2026-12-18T10:00:00", end: "2026-12-18T11:00:00", location: "Video" }, plan({ action: "create" }))[0];
  assert.match(w.url, /\/events\?sendUpdates=none$/);
  assert.equal(w.calendar, "Robert");
  assert.equal(w.body.attendees, undefined);
  assert.deepEqual(w.body.start, { dateTime: "2026-12-18T10:00:00", timeZone: "Europe/Berlin" });
  assert.equal(w.body.extendedProperties.private.aiXforce, "1");
  assert.match(prepare({ action: "create", title: "X", start: "2026-12-18T10:00:00Z", end: "2026-12-18T11:00:00Z" }, plan({ action: "create", targets: [link("Robert", "write", "read")] }))[0].error, /Google erlaubt im Kalender „Robert“ nur das Lesen/);
  assert.match(prepare({ action: "create", title: "X", start: "2026-12-18T11:00:00Z", end: "2026-12-18T10:00:00Z" }, plan({ action: "create" }))[0].error, /Ende nach Beginn/);
  const done = run("Calendar", "Format Result", [{ statusCode: 200, body: { id: "e1", start: { dateTime: "a" }, end: { dateTime: "b" } } }], { "Prepare Call": [w] })[0];
  assert.equal(done.ok, true); assert.equal(done.calendar, "Robert");
});

const calendars = (items = [{ id: "robert@example.com", summary: "Robert", accessRole: "owner", primary: true, timeZone: "Europe/Berlin" },
  { id: "vertrieb@group.calendar.google.com", summary: "Vertrieb", accessRole: "writer", timeZone: "Europe/Berlin" },
  { id: "abc@import.calendar.google.com", summary: "Privat (Apple)", accessRole: "reader", timeZone: "Europe/Berlin" }]) => ({ statusCode: 200, body: { items } });

test("Seite: Zuordnung nur mit Google-Verbindung und nur für Kalender des verbundenen Kontos", () => {
  const base = { "Read Links": [], "Read Personnel": [{ id: 1, memberId: 3, name: "Eva", workflowId: "runtime-3" }], "List Calendars": [calendars()] };
  const req = (body, more = {}) => run("Page", "Plan Request", [], { Webhook: [{ body }], ...base, ...more })[0];
  assert.equal(req({ action: "key-upload", values: { key: "{}" } }).status, 400, "kein Schlüssel-Upload mehr");
  assert.equal(req({ action: "describe" }).route, "describe");
  const set = (v) => ({ action: "link-set", values: { memberId: "3", name: "Vertrieb", calendarId: "vertrieb@group.calendar.google.com", allow: "write", ...v } });
  assert.match(req(set(), { "List Calendars": [{ error: { message: "Unable to sign without access token" } }] }).body.error, /Google-Verbindung oben einrichten/);
  const ok = req(set());
  assert.deepEqual([ok.route, ok.name, ok.allow, ok.calendarId], ["test", "Vertrieb", "write", "vertrieb@group.calendar.google.com"]);
  assert.match(req(set({ calendarId: "fremd@example.com" })).body.error, /sieht das verbundene Google-Konto nicht/);
  assert.equal(req(set({ memberId: "9" })).status, 400);
  assert.equal(req(set({ name: "" })).status, 400);
  assert.equal(req(set({ allow: "admin" })).status, 400);
  const taken = { "Read Links": [{ id: 7, memberId: 3, name: "Team", calendarId: "vertrieb@group.calendar.google.com", allow: "read" }] };
  assert.match(req(set(), taken).body.error, /schon als „Team“/);
  assert.equal(req(set({ name: "team" }), taken).route, "test");
  const ids = Array.from({ length: 10 }, (_, k) => "k" + k + "@example.com");
  const full = { "Read Links": ids.map((id, k) => ({ id: k, memberId: 3, name: "K" + k, calendarId: id })), "List Calendars": [calendars(ids.map((id) => ({ id, summary: id, accessRole: "writer" })).concat(calendars().body.items))] };
  assert.match(req(set(), full).body.error, /Höchstens 10/);
  assert.equal(req(set({ name: "k3", calendarId: "k3@example.com" }), full).route, "test");
  assert.equal(req({ action: "link-test", rowId: "7" }, taken).route, "test");
  assert.equal(req({ action: "link-remove", rowId: "7" }, taken).route, "remove");
});

test("Seite: Zuordnung bearbeiten ändert genau ihre Zeile, der KI-Mitarbeiter bleibt", () => {
  const V = "vertrieb@group.calendar.google.com", links = [
    { id: 7, memberId: 3, name: "Team", calendarId: V, allow: "read" }, { id: 8, memberId: 3, name: "Robert", calendarId: "robert@example.com", allow: "write" }, { id: 9, memberId: 4, name: "Vertrieb", calendarId: V, allow: "read" }];
  const base = { "Read Links": links, "Read Personnel": [{ id: 1, memberId: 3, name: "Eva", workflowId: "runtime-3" }], "List Calendars": [calendars()] };
  const req = (values, rowId = "7", more = {}) => run("Page", "Plan Request", [], { Webhook: [{ body: { action: "link-edit", rowId, values: { name: "Team", calendarId: V, allow: "read", ...values } } }], ...base, ...more })[0];
  // Umbenennen, Recht ändern, fremde memberId wirkungslos; ein gleicher Name bei einem anderen KI-Mitarbeiter stört nicht.
  assert.deepEqual(req({ name: "Vertrieb", allow: "write", memberId: "4" }), { route: "test", rowId: 7, edited: true, memberId: 3, name: "Vertrieb", allow: "write", calendarId: V });
  assert.equal(req({ name: "TEAM" }).rowId, 7, "eigener Name in anderer Schreibweise");
  assert.match(req({ name: "robert" }).body.error, /schon einen Kalender mit dem Namen/);
  assert.match(req({ calendarId: "robert@example.com" }).body.error, /schon als „Robert“/);
  assert.match(req({ calendarId: "fremd@example.com" }).body.error, /sieht das verbundene Google-Konto nicht/);
  assert.equal(req({ allow: "admin" }).status, 400);
  assert.equal(req({ name: "" }).status, 400);
  assert.equal(req({}, "99").status, 404);
  assert.match(req({}, "7", { "List Calendars": [{ error: { message: "x" } }] }).body.error, /Google-Verbindung oben einrichten/);
  // Gespeichert wird über die Zeilen-ID, nicht über den (neuen) Namen; auch Testen trifft seine Zeile.
  const planned = req({ name: "Vertrieb", allow: "write" }), saved = run("Page", "Test Result", [], { ...base, "Plan Request": [planned] })[0];
  assert.deepEqual([saved.rowId, saved.row.memberId, saved.row.name, saved.row.allow, saved.row.message], [7, 3, "Vertrieb", "write", "Lesen und Eintragen"]);
  assert.equal(run("Page", "Action Message", [], { "Plan Request": [planned], "Test Result": [saved] })[0].message, "Gespeichert. Geprüft: Lesen und Eintragen.");
  assert.equal(run("Page", "Plan Request", [], { Webhook: [{ body: { action: "link-test", rowId: "8" } }], ...base })[0].rowId, 8);
  // Seite: ein Formular für alle Zeilen, vorbelegt; ohne Google-Verbindung kein Bearbeiten.
  const page = (list) => run("Page", "Describe", [], { ...base, "List Calendars": [list], "Plan Request": [{ route: "describe" }] })[0].body.sections.find((s) => s.id === "links");
  const on = page(calendars()), off = page({ statusCode: 401 });
  assert.deepEqual(on.edit.fields.map((f) => f.name), ["name", "calendarId", "allow"]);
  assert.equal(on.edit.submit.action, "link-edit");
  assert.deepEqual(on.rows.find((r) => r.id === "7").values, { name: "Team", calendarId: V, allow: "read" });
  assert.equal(off.edit, undefined); assert.ok(off.rows.every((r) => r.values === undefined));
});

test("HTTP-Knoten: POST mit festem Körper, GET ohne (n8n wertet sendBody nicht als Ausdruck aus)", () => {
  const http = p.workflows.flatMap((w) => w.workflow.nodes).filter((n) => n.type === "n8n-nodes-base.httpRequest" && n.parameters.nodeCredentialType === "googleOAuth2Api");
  assert.ok(http.every((n) => n.credentials.googleOAuth2Api.id === "{{PLUGIN_CREDENTIAL:Google}}"), "eigene Google-Verbindung des Plugins");
  assert.deepEqual(p.credentials.map((c) => [c.key, c.type, c.data.scope]), [["Google", "googleOAuth2Api", "https://www.googleapis.com/auth/calendar"]]);
  assert.ok(!p.requires.some((k) => /Google/.test(k)), "keine Google-Verbindung aus dem Kern");
  assert.ok(http.length >= 5);
  for (const n of http) {
    assert.ok(["GET", "POST", "PATCH", "DELETE"].includes(n.parameters.method), n.name);
    if (["POST", "PATCH"].includes(n.parameters.method)) assert.equal(n.parameters.sendBody, true, n.name);
    else assert.equal(n.parameters.sendBody, undefined, n.name);
  }
  assert.deepEqual(http.filter((n) => n.parameters.method === "POST").map((n) => n.name).sort(), ["Google Write"]);
  assert.deepEqual(http.filter((n) => ["PATCH", "DELETE"].includes(n.parameters.method)).map((n) => n.name + ":" + n.parameters.method).sort(), ["Google Delete:DELETE", "Google Patch:PATCH"]);
});

test("Seite: Test liest Googles Recht aus der Kalenderliste; Seite bietet die Kalender des Kontos zur Auswahl", () => {
  const t = { route: "test", memberId: 3, name: "Vertrieb", allow: "write", calendarId: "vertrieb@group.calendar.google.com" };
  const result = (role, allow = "write", links = [], list = calendars(calendars().body.items.map((c) => c.id === t.calendarId ? { ...c, accessRole: role } : c))) =>
    run("Page", "Test Result", [], { "Plan Request": [{ ...t, allow }], "List Calendars": [list], "Read Links": links })[0];
  assert.equal(result("writer").row.message, "Lesen und Eintragen");
  assert.equal(result("owner").row.access, "write");
  assert.equal(result("reader").row.message, "Nur Lesen – Google erlaubt kein Eintragen");
  assert.equal(result("freeBusyReader", "read").row.message, "Nur frei/belegt");
  assert.equal(result("writer", "read").row.message, "Nur Lesen");
  assert.equal(result("writer").row.timeZone, "Europe/Berlin");
  assert.deepEqual([result("writer", "write", [], calendars([])).row.access, result("writer", "write", [], calendars([])).row.message], ["none", "Im verbundenen Google-Konto nicht sichtbar"]);
  assert.equal(result("writer", "write", [], { error: { message: "x" } }).row.message, "Google-Verbindung fehlt");
  assert.equal(result("writer", "write", [{ id: 5, memberId: 3, name: "vertrieb" }]).rowId, 5);
  assert.equal(result("writer", "write", [{ id: 5, memberId: 3, name: "Company" }]).rowId, null);
  const rows = [{ id: 1, memberId: 3, name: "Vertrieb", calendarId: "vertrieb@group.calendar.google.com", allow: "write", access: "read", message: "x" },
                { id: 2, memberId: 3, name: "Company", calendarId: "c@example.com", allow: "read", access: "read", message: "y" }];
  const people = [{ id: 1, memberId: 3, name: "Eva", workflowId: "runtime-3", profile: "{}" }];
  const page = (list) => run("Page", "Describe", [], { "Read Links": rows, "Read Personnel": people, "List Calendars": [list], "Plan Request": [{ route: "describe" }] })[0].body;
  const ok = page(calendars());
  const list = ok.sections.find((s) => s.id === "links");
  assert.deepEqual(list.rows.map((r) => [r.cells.name, r.cells.calendar, r.cells.allow, r.tone]), [["Company", "c@example.com", "Nur lesen", "ok"], ["Vertrieb", "Vertrieb", "Lesen und Eintragen", "warn"]]);
  assert.equal(ok.status.label, "Prüfen");
  const form = ok.sections.find((s) => s.id === "link");
  assert.deepEqual(form.fields.map((f) => f.name), ["memberId", "name", "calendarId", "allow"]);
  assert.deepEqual(form.fields[2].options.map((o) => o.label), ["Robert · Inhaber", "Privat (Apple) · Lesen", "Vertrieb · Eintragen"], "Hauptkalender zuerst, abonnierte zur Auswahl");
  assert.equal(ok.sections[0].items.find((i) => i.label === "Google-Konto").value, "robert@example.com");
  assert.deepEqual(ok.sections.map((s) => s.id), ["connection", "client", "connect", "link", "links"]);
  assert.equal(ok.sections.find((s) => s.id === "client").title, "OAuth-Client ersetzen");
  const off = page({ error: { message: "Unable to sign without access token" } });
  assert.deepEqual(off.status, { label: "Einrichtung offen", tone: "warn" });
  assert.equal(off.sections.some((s) => s.id === "link"), false, "ohne Verbindung keine Zuordnung");
  assert.equal(off.sections.find((s) => s.id === "client").title, "Schritt 1 · OAuth-Client eintragen");
  assert.match(page({ statusCode: 401 }).sections[0].text, /neu verbinden/);
});

test("Lesen: id nur bei Terminen, die AI-XForce angelegt hat", () => {
  const internal = prepare({ action: "read" }, plan());
  const res = { statusCode: 200, body: { items: [
    { id: "own1", summary: "Abstimmung", extendedProperties: { private: { aiXforce: "1" } }, start: { dateTime: "a" }, end: { dateTime: "b" } },
    { id: "foreign", summary: "Arzt", start: { dateTime: "c" }, end: { dateTime: "d" } }] } };
  const ev = run("Calendar", "Format Result", [res], { "Prepare Call": internal })[0].calendars[0].events;
  assert.equal(ev[0].id, "own1"); assert.equal(ev[1].id, undefined);
  assert.ok(!JSON.stringify(ev).includes("aiXforce"));
});

test("Ändern und Löschen: nur eigene Termine, Prüfung vor der Ausführung, ohne Benachrichtigung", () => {
  const p0 = plan({ action: "update" });
  assert.match(prepare({ action: "update", eventId: "x" }, p0)[0].error, /Termin-ID/);
  assert.match(prepare({ action: "update", eventId: "own12345" }, p0)[0].error, /Nichts zu ändern/);
  assert.match(planCall({ action: "delete", calendar: "Company" }, [link("Company", "read")]).error, /nur lesen/);
  const get = prepare({ action: "update", eventId: "own12345", start: "2026-12-18T14:00:00" }, p0)[0];
  assert.equal(get.method, "GET"); assert.match(get.url, /\/events\/own12345\?fields=/);
  const event = (own, over = {}) => ({ statusCode: 200, body: { id: "own12345", status: "confirmed", start: { dateTime: "2026-12-18T10:00:00+01:00" }, end: { dateTime: "2026-12-18T11:00:00+01:00" },
    ...(own ? { extendedProperties: { private: { aiXforce: "1" } } } : {}), ...over } });
  const check = (c, r) => run("Calendar", "Check Own", [r], { "Prepare Call": [c] })[0];
  assert.match(check(get, event(false)).error, /nicht angelegt/);
  assert.match(check(get, { statusCode: 404, body: {} }).error, /nicht \(mehr\)/);
  assert.match(check(get, event(true, { status: "cancelled" })).error, /nicht \(mehr\)/);
  assert.match(check(get, event(true)).error, /Ende nach Beginn/);
  const moved = check(prepare({ action: "update", eventId: "own12345", start: "2026-12-18T09:00:00", title: "Neu" }, p0)[0], event(true));
  assert.equal(moved.action, "update"); assert.match(moved.url, /\/events\/own12345\?sendUpdates=none/);
  assert.deepEqual(moved.body, { summary: "Neu", start: { dateTime: "2026-12-18T09:00:00", timeZone: "Europe/Berlin" }, end: { dateTime: "2026-12-18T11:00:00+01:00" } });
  const rename = check(prepare({ action: "update", eventId: "own12345", title: "Nur Titel" }, p0)[0], event(true));
  assert.deepEqual(rename.body, { summary: "Nur Titel" });
  const delGet = prepare({ action: "delete", eventId: "own12345" }, plan({ action: "delete" }))[0];
  const del = check(delGet, event(true));
  assert.equal(del.action, "delete"); assert.match(del.url, /\/events\/own12345\?sendUpdates=none$/);
  const done = run("Calendar", "Format Result", [{ statusCode: 204, body: "" }], { "Prepare Call": [delGet] })[0];
  assert.equal(done.ok, true); assert.match(done.message, /gelöscht/);
  const patched = run("Calendar", "Format Result", [{ statusCode: 200, body: { id: "own12345", summary: "Neu", start: { dateTime: "s" }, end: { dateTime: "e" } } }], { "Prepare Call": [get] })[0];
  assert.deepEqual([patched.ok, patched.title, patched.start], [true, "Neu", "s"]);
});

test("Google-Verbindung im Plugin: OAuth-Client per n8n-API in den eigenen Zugang, Anmeldung in n8n verlinkt", () => {
  const base = { "Read Links": [], "Read Personnel": [{ id: 1, memberId: 3, name: "Eva", workflowId: "runtime-3" }], "List Calendars": [{ error: { message: "x" } }] };
  const req = (values) => run("Page", "Plan Request", [], { Webhook: [{ body: { action: "client-set", values } }], ...base })[0];
  assert.match(req({ clientId: "abc", clientSecret: "GOCSPX-1234567890abcdef" }).body.error, /Client-ID/);
  assert.match(req({ clientId: "123456789-abcdefghij.apps.googleusercontent.com", clientSecret: "x" }).body.error, /Client-Secret/);
  const ok = req({ clientId: "123456789-abcdefghij.apps.googleusercontent.com", clientSecret: "GOCSPX-1234567890abcdef" });
  assert.deepEqual([ok.route, ok.method], ["client", "PATCH"]);
  assert.equal(ok.url, "{{CONFIG:n8n API Base URL}}/credentials/{{PLUGIN_CREDENTIAL:Google}}");
  assert.deepEqual(ok.body, { data: { clientId: "123456789-abcdefghij.apps.googleusercontent.com", clientSecret: "GOCSPX-1234567890abcdef", scope: "https://www.googleapis.com/auth/calendar" } });
  assert.equal(run("Page", "Check Client", [{ statusCode: 200 }], {})[0].saved, true);
  assert.match(run("Page", "Check Client", [{ statusCode: 403 }], {})[0].body.error, /Rechte/);
  assert.deepEqual(p.requires.filter((k) => /n8n|Public/.test(k)).sort(), ["CONFIG:Public n8n URL", "CONFIG:n8n API Base URL", "CREDENTIAL:n8n API"]);
  const connect = run("Page", "Describe", [], { "Read Links": [], "Read Personnel": [], "List Calendars": [{ statusCode: 200, body: { items: [] } }], "Plan Request": [{ route: "describe" }] })[0].body.sections.find((s) => s.id === "connect");
  assert.deepEqual(connect.links, [], "ohne https-Adresse kein Link");
  assert.match(JSON.stringify(wf("Page")), /home\/credentials\/\{\{PLUGIN_CREDENTIAL:Google\}\}/);
  assert.equal(wf("Page").settings.saveDataErrorExecution, "none", "Client-Secret nie in gespeicherten Läufen");
});
