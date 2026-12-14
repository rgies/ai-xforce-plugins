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
const link = (access = "write") => ({ memberId: 3, calendarId: "robert@example.com", access, timeZone: "Europe/Berlin" });
const plan = (over = {}) => ({ ok: true, op: "read", memberId: 3, agentName: "Eva", channel: "PortalChat", sender: "", link: link(), ...over });
const prepare = (start, p0, receipt = []) => run("Calendar", "Prepare Call", [], { "Plan Call": [p0], Start: [start], "Read Receipt": receipt })[0];

test("Werkzeuge: Namen <Objekt>_<Aktion>, über das Autonomy Gate, Wirkung Lesen bzw. Intern", () => {
  assert.deepEqual(p.tools.map((t) => [t.name, t.node.parameters.workflowInputs.value.effect]), [["Google_Calendar_Read", "read"], ["Google_Calendar_Write", "internal"]]);
  for (const t of p.tools) assert.equal(t.node.parameters.workflowId.value, "{{WORKFLOW:Autonomy Gate}}");
  assert.equal(wf("Calendar").settings.callerIds, "{{WORKFLOW:Autonomy Gate}}");
  assert.equal(wf("Page").settings.saveDataSuccessExecution, "none");
  assert.equal(wf("Page").settings.saveDataErrorExecution, "none");
});

test("Zuordnung: Kalender des aufrufenden KI-Mitarbeiters, sonst klare Absage", () => {
  const ctx = { callerWorkflowId: "runtime-3", agentName: "Eva", sourceChannel: "Email", sessionId: "Eva_dialog_email_Anna@Example.org" };
  const nodes = (links) => ({ Start: [{ op: "read" }], "Resolve MCP Context": [{ context: ctx }], "Read Personnel": [{ id: 1, memberId: 3, name: "Eva", workflowId: "runtime-3" }], "Read Links": links });
  const ok = run("Calendar", "Plan Call", [], nodes([{ id: 1, ...link() }]))[0];
  assert.equal(ok.memberId, 3); assert.equal(ok.sender, "anna@example.org");
  assert.match(run("Calendar", "Plan Call", [], nodes([]))[0].error, /kein Kalender zugeordnet/);
});

test("Lesen: externe E-Mail-Läufe nur belegt, interne mit Titel; nie Beschreibung oder Teilnehmer", () => {
  const ext = prepare({ op: "read", from: "2026-12-15T00:00:00+01:00", to: "2026-12-20T00:00:00+01:00" }, plan({ channel: "Email", sender: "anna@example.org" }), [{ sender_class: "external" }]);
  assert.equal(ext.external, true);
  assert.match(ext.url, /fields=timeZone,items\(summary,location,start,end,transparency,status\)/);
  const internal = prepare({ op: "read" }, plan({ channel: "Email" }), [{ sender_class: "internal" }]);
  assert.equal(internal.external, false);
  assert.match(prepare({ op: "read", from: "2026-12-01T00:00:00Z", to: "2027-01-15T00:00:00Z" }, plan()).error, /31 Tage/);
  const events = { statusCode: 200, body: { timeZone: "Europe/Berlin", items: [
    { summary: "Arzt", location: "Praxis", start: { dateTime: "2026-12-15T09:00:00+01:00" }, end: { dateTime: "2026-12-15T10:00:00+01:00" } },
    { summary: "Frei", transparency: "transparent", start: { date: "2026-12-16" }, end: { date: "2026-12-17" } },
    { summary: "Abgesagt", status: "cancelled", start: { dateTime: "x" }, end: { dateTime: "y" } }] } };
  const busy = run("Calendar", "Format Result", [events], { "Prepare Call": [ext] })[0];
  assert.deepEqual(busy.busy, [{ start: "2026-12-15T09:00:00+01:00", end: "2026-12-15T10:00:00+01:00" }]);
  assert.ok(!JSON.stringify(busy).includes("Arzt"));
  const details = run("Calendar", "Format Result", [events], { "Prepare Call": [internal] })[0];
  assert.deepEqual(details.events.map((e) => e.title), ["Arzt", "Frei"]);
});

test("Eintragen: nur mit Schreibrecht, ohne Gäste und Benachrichtigung, Zeitzone des Kalenders", () => {
  const w = prepare({ op: "write", title: "Abstimmung", start: "2026-12-18T10:00:00", end: "2026-12-18T11:00:00", location: "Video" }, plan({ op: "write" }));
  assert.match(w.url, /\/events\?sendUpdates=none$/);
  assert.equal(w.body.attendees, undefined);
  assert.deepEqual(w.body.start, { dateTime: "2026-12-18T10:00:00", timeZone: "Europe/Berlin" });
  assert.equal(w.body.extendedProperties.private.aiXforce, "1");
  assert.match(prepare({ op: "write", title: "X", start: "2026-12-18T10:00:00Z", end: "2026-12-18T11:00:00Z" }, plan({ op: "write", link: link("read") })).error, /nur lesen/);
  assert.match(prepare({ op: "write", title: "X", start: "2026-12-18T11:00:00Z", end: "2026-12-18T10:00:00Z" }, plan({ op: "write" })).error, /Ende nach Beginn/);
});

test("Seite: Upload prüft den Schlüssel; Zuordnung erst mit gültigem Schlüssel", () => {
  const base = { "Read Account": [], "Read Links": [], "Read Personnel": [{ id: 1, memberId: 3, name: "Eva", workflowId: "runtime-3" }] };
  const req = (body, more = {}) => run("Page", "Plan Request", [], { Webhook: [{ body }], ...base, ...more })[0];
  assert.equal(req({ action: "key-upload", values: { key: '{"type":"authorized_user"}' } }).status, 400);
  const key = { type: "service_account", client_email: "kal@proj.iam.gserviceaccount.com", private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n", project_id: "proj" };
  const up = req({ action: "key-upload", values: { key: JSON.stringify(key) } });
  assert.equal(up.route, "key"); assert.equal(up.method, "PATCH"); assert.equal(up.body.data.httpNode, true);
  assert.equal(req({ action: "link-set", values: { memberId: "3", calendarId: "robert@example.com" } }).status, 409);
  const ready = { "Read Account": [{ id: 1, keyStatus: "ok", email: key.client_email }] };
  assert.equal(req({ action: "link-set", values: { memberId: "3", calendarId: "robert@example.com" } }, ready).route, "test");
  assert.equal(req({ action: "link-set", values: { memberId: "9", calendarId: "robert@example.com" } }, ready).status, 400);
});

test("HTTP-Knoten: POST mit festem Körper, GET ohne (n8n wertet sendBody nicht als Ausdruck aus)", () => {
  const http = p.workflows.flatMap((w) => w.workflow.nodes).filter((n) => n.type === "n8n-nodes-base.httpRequest" && n.parameters.nodeCredentialType === "googleApi");
  assert.ok(http.length >= 5);
  for (const n of http) {
    assert.ok(["GET", "POST"].includes(n.parameters.method), n.name);
    if (n.parameters.method === "POST") assert.equal(n.parameters.sendBody, true, n.name);
    else assert.equal(n.parameters.sendBody, undefined, n.name);
  }
  assert.deepEqual(http.filter((n) => n.parameters.method === "POST").map((n) => n.name).sort(), ["Google Write", "Insert Into List"]);
});
