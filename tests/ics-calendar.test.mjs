// Plugin ics-calendar: ICS-Auswertung und Code-Knoten direkt aus dem Paket (ohne n8n, ohne Netz).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const p = JSON.parse(readFileSync(new URL("../plugins/ics-calendar/plugin.json", import.meta.url), "utf8"));
const wf = (key) => p.workflows.find((w) => w.key === key).workflow;
const code = (key, name) => wf(key).nodes.find((n) => n.name === name).parameters.jsCode;
function run(key, name, input, nodes) {
  const items = (rows) => rows.map((json) => ({ json }));
  const $ = (n) => ({ isExecuted: n in nodes, first: () => items(nodes[n])[0], all: () => items(nodes[n]) });
  return new Function("$input", "$", code(key, name))({ first: () => items(input)[0], all: () => items(input) }, $).map((i) => i.json);
}
const { icsEvents } = new Function(readFileSync(new URL("../plugins/ics-calendar/src/ics.js", import.meta.url), "utf8") + "; return { icsEvents };")();
const cal = (...events) => ["BEGIN:VCALENDAR", "X-WR-TIMEZONE:Europe/Berlin", ...events.flatMap((e) => ["BEGIN:VEVENT", ...e, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");
const SERIES = cal(
  ["UID:a", "DTSTART;TZID=Europe/Berlin:20260105T090000", "DTEND;TZID=Europe/Berlin:20260105T100000", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE", "EXDATE;TZID=Europe/Berlin:20261216T090000",
   "SUMMARY:Jour fixe\\, Team", "DESCRIPTION:Geheim", "ATTENDEE:mailto:x@y.de", "BEGIN:VALARM", "SUMMARY:Alarm", "END:VALARM"],
  ["UID:a", "RECURRENCE-ID;TZID=Europe/Berlin:20261214T090000", "DTSTART;TZID=Europe/Berlin:20261214T140000", "DTEND;TZID=Europe/Berlin:20261214T150000", "SUMMARY:Jour fixe verschoben"],
  ["UID:b", "DTSTART;VALUE=DATE:20261218", "DTEND;VALUE=DATE:20261219", "SUMMARY:Urlaub", "TRANSP:TRANSPARENT"],
  ["UID:c", "DTSTART:20261215T120000Z", "DURATION:PT30M", "SUMMARY:UTC"],
  ["UID:d", "DTSTART;TZID=W. Europe Standard Time:20260331T080000", "DTEND;TZID=W. Europe Standard Time:20260331T083000", "RRULE:FREQ=MONTHLY;BYDAY=-1TU;COUNT=24", "SUMMARY:Letzter Dienstag"],
  ["UID:e", "DTSTART;TZID=Europe/Berlin:20261215T100000", "DTEND;TZID=Europe/Berlin:20261215T110000", "STATUS:CANCELLED", "SUMMARY:Abgesagt"],
  ["UID:f", "DTSTART;TZID=Europe/Berlin:20100104T070000", "DTEND;TZID=Europe/Berlin:20100104T073000", "RRULE:FREQ=DAILY;INTERVAL=1", "SUMMARY:Seit 2010 täglich"],
  ["UID:g", "DTSTART;TZID=Europe/Berlin:20261201T100000", "RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=1", "SUMMARY:Selten"]);

test("ICS: Serien, Ausnahmen, verschobene Termine, ganztägig, Zeitzonen, abgesagt, nie Beschreibung oder Teilnehmer", () => {
  const r = icsEvents(SERIES, "2026-12-14T00:00:00+01:00", "2026-12-31T00:00:00+01:00", "Europe/Berlin");
  const by = (t) => r.events.filter((e) => e.title === t).map((e) => e.start);
  assert.deepEqual(by("Jour fixe, Team"), ["2026-12-21T09:00:00+01:00", "2026-12-23T09:00:00+01:00", "2026-12-28T09:00:00+01:00", "2026-12-30T09:00:00+01:00"], "16.12. ausgenommen, 14.12. verschoben");
  assert.deepEqual(by("Jour fixe verschoben"), ["2026-12-14T14:00:00+01:00"]);
  assert.deepEqual(r.events.find((e) => e.title === "Urlaub"), { start: "2026-12-18", end: "2026-12-19", title: "Urlaub", location: "", allDay: true, free: true });
  assert.deepEqual(by("UTC"), ["2026-12-15T13:00:00+01:00"]);
  assert.deepEqual(by("Letzter Dienstag"), ["2026-12-29T08:00:00+01:00"], "Windows-Zeitzone, letzter Dienstag, Winterzeit");
  assert.equal(by("Abgesagt").length, 0);
  assert.equal(by("Seit 2010 täglich").length, 17, "lange Serien ohne COUNT reichen bis ins Fenster");
  assert.deepEqual(by("Selten"), [], "seltene Regel: nur erster Termin (liegt vor dem Fenster)");
  assert.ok(!JSON.stringify(r).includes("Geheim") && !JSON.stringify(r).includes("mailto") && !JSON.stringify(r).includes("Alarm"));
  const summer = icsEvents(SERIES, "2026-07-01T00:00:00+02:00", "2026-07-02T00:00:00+02:00", "Europe/Berlin");
  assert.deepEqual(summer.events.filter((e) => e.title === "Jour fixe, Team").map((e) => e.start), ["2026-07-01T09:00:00+02:00"], "Sommerzeit: gleiche Wandzeit");
});

const xforce = (over = {}) => ({ version: 1, memberId: 3, agentName: "Eva", callerWorkflowId: "runtime-3", sourceChannel: "PortalChat", external: false, ...over });
const link = (name, url = "https://calendar.google.com/calendar/ical/x%40gmail.com/private-abc/basic.ics") => ({ id: name, memberId: 3, name, url, timeZone: "Europe/Berlin" });
const planCall = (start, links, x = xforce()) => run("Calendar", "Plan Call", [], { Start: [{ ...start, xforce: x }], "Read Links": links });

test("Werkzeug: nur lesen über das Gate, Kalender nach Namen, Kontext nur vom Gate", () => {
  assert.equal(p.pluginApi, 2); assert.deepEqual(p.tools.map((t) => [t.name, t.effect, t.workflow]), [["Ics_Calendar", "read", "Calendar"]]);
  assert.match(p.tools[0].description, /alle verfügbaren Kalender-Werkzeuge/);
  assert.equal(wf("Calendar").settings.callerIds, "{{WORKFLOW:Autonomy Gate}}");
  for (const k of ["Calendar", "Page"]) { assert.equal(wf(k).settings.saveDataSuccessExecution, "none"); assert.equal(wf(k).settings.saveDataErrorExecution, "none"); }
  const links = [link("Privat"), link("Familie", "webcal://p01-caldav.icloud.com/published/2/abc"), { ...link("Fremd"), memberId: 9 }];
  assert.deepEqual(planCall({}, links).map((c) => c.calendar), ["Familie", "Privat"]);
  assert.equal(planCall({}, links)[0].url, "https://p01-caldav.icloud.com/published/2/abc", "webcal wird https");
  assert.match(planCall({ calendar: "Fremd" }, links)[0].error, /nicht zugeordnet\. Verfügbar: Familie, Privat/);
  assert.match(planCall({}, links, null)[0].error, /Laufkontext/);
  assert.match(planCall({}, [])[0].error, /kein ICS-Kalender/);
  assert.match(planCall({ from: "2026-12-01T00:00:00Z", to: "2027-02-01T00:00:00Z" }, links)[0].error, /31 Tage/);
  const mixed = planCall({}, [link("Privat"), link("Intern", "https://192.168.1.5/cal.ics")]);
  assert.deepEqual([mixed.length, mixed[0].invalid], [1, ["Intern"]]);
});

test("Ergebnis: extern nur belegt ohne Namen, Fehler je Kalender, nie die Adresse", () => {
  const calls = planCall({ from: "2026-12-14T00:00:00+01:00", to: "2026-12-31T00:00:00+01:00" }, [link("Privat"), link("Familie")], xforce({ external: true }));
  const ok = { statusCode: 200, data: SERIES };
  const busy = run("Calendar", "Format Result", [ok, { statusCode: 404, data: "" }], { "Plan Call": calls })[0];
  assert.equal(busy.visibility, "busy"); assert.equal(busy.incomplete, true);
  assert.ok(busy.busy.length > 5 && !JSON.stringify(busy).match(/Jour|Privat|Familie|google/));
  const inner = planCall({ from: "2026-12-14T00:00:00+01:00", to: "2026-12-31T00:00:00+01:00" }, [link("Privat"), link("Familie")]);
  const details = run("Calendar", "Format Result", [ok, { statusCode: 301, data: "" }], { "Plan Call": inner })[0];
  assert.equal(details.calendars[0].calendar, "Familie"); assert.ok(details.calendars[0].events.length > 5);
  assert.match(details.calendars[1].error, /leitet weiter/);
  assert.ok(!JSON.stringify(details).includes("private-abc"));
  assert.match(run("Calendar", "Format Result", [{ statusCode: 200, data: "<html>" }], { "Plan Call": [inner[0]] })[0].error, /keine Kalenderdatei/);
  const fetchNode = wf("Calendar").nodes.find((n) => n.name === "Fetch ICS");
  assert.equal(fetchNode.parameters.options.redirect.redirect.followRedirects, false);
});

test("Seite: Adressen nur HTTPS mit öffentlichem Hostnamen, nie angezeigt", () => {
  const people = [{ id: 1, memberId: 3, name: "Eva", workflowId: "runtime-3", profile: "{}" }];
  const req = (body, links = []) => run("Page", "Plan Request", [], { Webhook: [{ body }], "Read Links": links, "Read Personnel": people })[0];
  const set = (url, over = {}) => req({ action: "link-set", values: { memberId: "3", name: "Privat", url, timeZone: "Europe/Berlin", ...over } });
  assert.equal(set("webcal://p01-caldav.icloud.com/published/2/abc").route, "test");
  for (const bad of ["http://calendar.example.com/x.ics", "https://localhost/x.ics", "https://10.0.0.1/x.ics", "https://n8n:5678/x", "https://user:pw@example.com/x", "https://intranet.corp/x.ics", "https://example.com:8443/x", "ftp://example.com/x"])
    assert.equal(set(bad).status, 400, bad);
  assert.equal(set("https://example.com/x.ics", { timeZone: "Mars/Base" }).status, 400);
  const t = req({ action: "link-set", values: { memberId: "3", name: "Privat", url: "https://example.com/x.ics", timeZone: "Europe/Berlin" } });
  const res = run("Page", "Test Result", [{ statusCode: 200, data: SERIES }], { "Plan Request": [t], "Read Links": [] })[0];
  assert.deepEqual([res.row.status, res.row.host, res.row.message], ["ok", "example.com", "8 Termine gefunden"]);
  const links = [{ id: 1, memberId: 3, name: "Privat", url: "https://example.com/geheim/x.ics", host: "example.com", status: "ok", message: "8 Termine gefunden" }];
  const page = run("Page", "Describe", [], { "Read Links": links, "Read Personnel": people })[0].body;
  assert.ok(!JSON.stringify(page).includes("geheim"));
  assert.equal(page.sections.find((s) => s.id === "link").fields.find((f) => f.name === "url").type, "secret");
});

test("Seite: Zuordnung bearbeiten ändert genau ihre Zeile, die Adresse bleibt geheim und geht nicht verloren", () => {
  const links = [
    { id: 7, memberId: 3, name: "Privat", url: "https://alt.example.com/geheim.ics", host: "alt.example.com", timeZone: "Europe/Berlin", status: "ok", checkedAt: "2026-12-26T08:00:00Z", message: "5 Termine gefunden" },
    { id: 8, memberId: 3, name: "Verein", url: "https://v.example.com/v.ics", host: "v.example.com", timeZone: "UTC", status: "ok", message: "1 Termine gefunden" },
    { id: 9, memberId: 4, name: "Robert", url: "http://kaputt", host: "", timeZone: "UTC", status: "error", message: "x" }];
  const base = { "Read Links": links, "Read Personnel": [{ id: 1, memberId: 3, name: "Eva", workflowId: "runtime-3" }] };
  const req = (values, rowId = "7", action = "link-edit") => run("Page", "Plan Request", [], { Webhook: [{ body: { action, rowId, values: { name: "Privat", timeZone: "Europe/Berlin", ...values } } }], ...base })[0];
  const save = (planned, answer) => { const t = run("Page", "Test Result", [answer], { ...base, "Plan Request": [planned] })[0];
    return { ...t, message: run("Page", "Action Message", [], { "Plan Request": [planned], "Test Result": [t] })[0].message }; };
  const good = { statusCode: 200, data: SERIES };
  // Ohne neue Adresse gilt die gespeicherte; ein mitgeschickter KI-Mitarbeiter ist wirkungslos.
  const renamed = req({ name: "Robert Privat", timeZone: "Europe/Vienna", memberId: "4" });
  assert.deepEqual([renamed.route, renamed.rowId, renamed.memberId, renamed.name, renamed.url, renamed.timeZone], ["test", 7, 3, "Robert Privat", "https://alt.example.com/geheim.ics", "Europe/Vienna"]);
  const saved = save(renamed, good);
  assert.deepEqual([saved.rowId, saved.row.name, saved.row.host, saved.row.status], [7, "Robert Privat", "alt.example.com", "ok"]);
  assert.match(saved.message, /^Gespeichert\. Geprüft: \d+ Termine gefunden\.$/);
  // Neue Adresse: nur übernommen, wenn lesbar; sonst bleibt die bisherige samt letztem Stand.
  const moved = req({ url: "webcal://neu.example.com/n.ics" });
  assert.equal(save(moved, good).row.url, "https://neu.example.com/n.ics");
  const kept = save(req({ name: "Neu", url: "webcal://neu.example.com/n.ics" }), { statusCode: 404 });
  assert.deepEqual([kept.row.name, kept.row.url, kept.row.host, kept.row.status, kept.row.message], ["Neu", "https://alt.example.com/geheim.ics", "alt.example.com", "ok", "5 Termine gefunden"]);
  assert.match(kept.message, /^Neue Adresse nicht übernommen: Nicht abrufbar \(HTTP 404\).*bisherige Adresse bleibt/);
  // Ist die gespeicherte Adresse nicht mehr abrufbar, zeigt der Test das wie bisher.
  assert.equal(save(req({}), { statusCode: 404 }).row.status, "error");
  assert.equal(req({ name: "PRIVAT" }).rowId, 7, "eigener Name in anderer Schreibweise");
  assert.match(req({ name: "verein" }).body.error, /schon einen Kalender mit dem Namen/);
  assert.match(req({ url: "http://neu.example.com/n.ics" }).body.error, /Adresse ungültig/);
  assert.equal(req({ name: "" }).status, 400);
  assert.equal(req({ timeZone: "Mond" }).status, 400);
  assert.equal(req({}, "99").status, 404);
  assert.match(req({ name: "Robert" }, "9").body.error, /neu eintragen/);
  assert.equal(req({ name: "Robert", url: "https://neu.example.com/n.ics" }, "9").route, "test");
  assert.equal(req({}, "8", "link-test").rowId, 8);
  // Seite: vorbelegt ohne Adresse, das Feld ist leer erlaubt.
  const body = run("Page", "Describe", [], { ...base, "Plan Request": [{ route: "describe" }] })[0].body, list = body.sections.find((s) => s.id === "links");
  assert.deepEqual(list.rows.find((r) => r.id === "7").values, { name: "Privat", timeZone: "Europe/Berlin" });
  assert.deepEqual(list.edit.fields.map((f) => [f.name, f.type, !!f.required]), [["name", "text", true], ["url", "secret", false], ["timeZone", "select", true]]);
  assert.doesNotMatch(JSON.stringify(body), /geheim\.ics|v\.ics/);
});
