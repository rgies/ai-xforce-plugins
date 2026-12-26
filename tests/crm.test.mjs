// Plugin crm: Regeln von Seite und Werkzeug direkt aus dem Paket (ohne n8n). Die Schreibkette läuft hier gegen Tabellen im Speicher.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const p = JSON.parse(readFileSync(new URL("../plugins/crm/plugin.json", import.meta.url), "utf8"));
const wf = (key) => p.workflows.find((w) => w.key === key).workflow;
const TODAY = "2027-01-04", $now = { toFormat: () => TODAY, zoneName: "Europe/Berlin" };
const items = (rows) => rows.map((json) => ({ json }));

/** Führt den Workflow Knoten für Knoten aus; Data Tables, If und Switch sind nachgebildet. */
function db(seed = {}) {
  const t = { Contacts: [], Deals: [], Entries: [], Mailboxes: [], MailRuns: [], ...structuredClone(seed) };
  let next = 100;
  const value = (expr, json) => typeof expr === "string" && expr.startsWith("={{") ? new Function("$json", "return " + expr.slice(3, -2))(json) : expr;
  function run(key, start, input) {
    const w = wf(key), out = {}, by = Object.fromEntries(w.nodes.map((n) => [n.name, n]));
    const $ = (n) => ({ isExecuted: n in out, first: () => out[n][0], all: () => out[n] });
    let name = start, data = items([input]);
    out[start] = data;
    for (let i = 0; i < 40; i++) {
      const branch = by[name].type.endsWith(".if") ? (data[0].json.write === true ? 0 : 1)
        : by[name].type.endsWith(".switch") ? by[name].parameters.rules.values.findIndex((v) => v.outputKey === data[0].json.route) : 0;
      const target = w.connections[name]?.main?.[branch]?.[0]?.node;
      if (!target) return data;
      const n = by[target], P = n.parameters;
      if (n.type.endsWith(".code")) data = structuredClone(new Function("$input", "$", "$now", P.jsCode)({ first: () => data[0], all: () => data }, $, $now));
      else if (n.type.endsWith(".dataTable")) {
        const table = P.dataTableId.value.match(/PLUGIN_TABLE:(\w+)/)[1], c = P.filters?.conditions[0], match = (r, json) => r[c.keyName] === value(c.keyValue, json);
        if (P.operation === "get") data = t[table].length ? items(structuredClone(t[table])) : items([{}]);
        else if (P.operation === "deleteRows") { for (const { json } of data) t[table] = t[table].filter((r) => !match(r, json)); data = items([{}]); }
        else data = items(data.map(({ json }) => { const v = Object.fromEntries(Object.entries(P.columns.value).map(([k, e]) => [k, value(e, json)])); let row = t[table].find((r) => match(r, json)); if (row) Object.assign(row, v); else t[table].push(row = { id: ++next, ...v }); return structuredClone(row); }));
      }
      out[target] = data; name = target;
    }
    throw new Error("Schleife");
  }
  const NAMES = { reader: "Rita", editor: "Erik", manager: "Mona" };
  return { t,
    page: (level, body) => { const r = run("Page", "Webhook", { body: { ...body, ...(level ? { viewer: { personId: "x", name: NAMES[level] ?? level, level } } : {}) } })[0].json; return { status: r.status, ...r.body }; },
    tool: (args, xforce = {}) => run("Tool", "Start", { ...Object.fromEntries(p.tools[0].params.map((x) => [x.name, x.default])), ...args, xforce: { version: 1, memberId: 1, agentName: "Bea", external: false, ...xforce } })[0].json };
}
const SEED = {
  Contacts: [{ id: 1, name: "Erika Muster", company: "Beispiel GmbH", role: "", email: "erika@example.org", phone: "", note: "" }],
  Deals: [{ id: 1, title: "Workshop", contactId: 1, stage: "Angebot", nextStep: "Nachfassen", dueDate: "2027-01-02", owner: "Erik" }, { id: 2, title: "Vortrag", contactId: 1, stage: "Bezahlt", nextStep: "", dueDate: "2026-11-01", owner: "" }],
  Entries: [{ id: 1, dealId: 1, kind: "Telefonat", text: "Kurz gesprochen.", date: "2026-12-18", author: "Erik", source: "", answer: "", answeredBy: "", answeredAt: "" },
    { id: 2, dealId: 1, kind: "Frage", text: "Was kam heraus?", date: "2026-12-20", author: "Bea", source: "Kalender", answer: "", answeredBy: "", answeredAt: "" }] };
const section = (r, id) => r.sections.find((s) => s.id === id);
const actions = (r) => r.sections.flatMap((s) => [s.submit?.action, ...(s.actions ?? []).map((a) => a.action), ...(s.entries ?? []).map((e) => e.reply?.action)]).filter(Boolean);

test("Seiten: jede Stufe bekommt nur ihre Aktionen; Einrichtungsseite ohne Betrachter", () => {
  const d = db(SEED);
  assert.deepEqual(d.page(null, { action: "describe" }).sections.map((s) => s.id), ["users", "agents", "mail", "mailbox"]);
  for (const b of [{ page: "deals" }, { page: "deals", item: "1" }, { page: "questions" }, { page: "contacts" }, { page: "contacts", item: "1" }]) assert.deepEqual(actions(d.page("reader", { action: "describe", ...b })), [], JSON.stringify(b));
  assert.deepEqual(actions(d.page("editor", { action: "describe", page: "deals" })), ["deal-new"]);
  assert.deepEqual(actions(d.page("manager", { action: "describe", page: "contacts" })), ["contact-new", "contact-delete"]);
  assert.deepEqual(actions(d.page("editor", { action: "describe", page: "deals", item: "1" })), ["answer-2", "entry-new", "deal-edit"], "offene Frage als Formular, nicht doppelt im Verlauf");
  assert.equal(d.page("reader", { action: "describe", page: "deals", item: "9" }).status, 404);
  assert.equal(d.page("reader", { action: "describe", page: "quatsch" }).status, 404);
});

test("Rechte: Schreibaktionen prüft das Plugin selbst noch einmal", () => {
  const d = db(SEED), before = JSON.stringify(d.t);
  for (const [level, b] of [["reader", { action: "deal-new", values: { title: "x", name: "y" } }], ["reader", { action: "answer", rowId: "2", values: { text: "x" } }], ["reader", { action: "answer-2", values: { text: "x" } }], ["reader", { action: "deal-edit", item: "1", values: {} }],
    ["editor", { action: "contact-delete", rowId: "1" }], ["editor", { action: "deal-delete", rowId: "1" }], [null, { action: "contact-delete", rowId: "1" }], ["admin", { action: "deal-delete", rowId: "1" }]]) assert.equal(d.page(level, { page: "deals", ...b }).status, 403, level + " " + b.action);
  assert.equal(JSON.stringify(d.t), before);
});

test("Vorgang anlegen: neuer Kontakt, vorhandener Kontakt, fehlende und falsche Angaben", () => {
  const d = db(SEED);
  let r = d.page("editor", { action: "deal-new", page: "deals", values: { title: " Seminar ", contact: "new", name: "Max Muster", company: "Muster AG", stage: "Interesse", dueDate: "2027-02-01", text: "Erste Notiz" } });
  assert.equal(r.message, "Vorgang angelegt."); const deal = d.t.Deals.at(-1), contact = d.t.Contacts.at(-1);
  assert.deepEqual([r.open.item, deal.contactId, deal.title, contact.name], [String(deal.id), contact.id, "Seminar", "Max Muster"]);
  assert.deepEqual([d.t.Entries.at(-1).dealId, d.t.Entries.at(-1).kind, d.t.Entries.at(-1).author], [deal.id, "Notiz", "Erik"]);
  d.page("editor", { action: "deal-new", page: "deals", values: { title: "Folgeauftrag", contact: "new", name: "erika  muster" } });
  assert.deepEqual([d.t.Contacts.length, d.t.Deals.at(-1).contactId], [2, 1], "Kontakt am Namen erkannt");
  d.page("editor", { action: "deal-new", page: "deals", values: { title: "Neue Person", contact: "new", company: "Beispiel GmbH" } });
  assert.equal(d.t.Contacts.length, 3, "nur die Firma: nicht einer beliebigen Person dort zuschreiben");
  const n = JSON.stringify(d.t);
  assert.match(d.page("editor", { action: "deal-new", page: "deals", values: { title: "x", contact: "new" } }).error, /Name oder Firma/);
  assert.match(d.page("editor", { action: "deal-new", page: "deals", values: { contact: "1" } }).error, /Titel/);
  assert.match(d.page("editor", { action: "deal-new", page: "deals", values: { title: "x", contact: "1", dueDate: "2027-02-30" } }).error, /Termin ungültig/);
  assert.match(d.page("editor", { action: "deal-new", page: "deals", values: { title: "x", contact: "77" } }).error, /Kontakt nicht gefunden/);
  assert.equal(JSON.stringify(d.t), n);
});

test("Frage beantworten: Antwort, nächster Schritt und Termin in einem; nur einmal", () => {
  const d = db(SEED);
  assert.equal(d.page("editor", { action: "describe", page: "questions" }).counts.questions, 1);
  const r = d.page("editor", { action: "answer-2", page: "deals", item: "1", values: { text: "Entscheiden im Januar.", nextStep: "Nachfassen", dueDate: "2027-01-15" } });
  assert.equal(r.message, "Antwort gespeichert.");
  assert.deepEqual([d.t.Entries[1].answer, d.t.Entries[1].answeredBy, d.t.Entries[1].answeredAt, d.t.Entries[1].source], ["Entscheiden im Januar.", "Erik", TODAY, "Kalender"]);
  assert.deepEqual([d.t.Deals[0].nextStep, d.t.Deals[0].dueDate], ["Nachfassen", "2027-01-15"]);
  assert.equal(d.page("editor", { action: "answer", page: "questions", rowId: "2", values: { text: "anders" } }).status, 409);
  const entry = section(d.page("reader", { action: "describe", page: "deals", item: "1" }), "history").entries[0];
  assert.deepEqual([entry.title, entry.text, entry.status], ["Was kam heraus?", "Entscheiden im Januar.", "Beantwortet"]);
});

test("Antwort: Formular in der Akte leert geleerte Felder, das Antwortfeld der Liste ändert den Vorgang nie", () => {
  let d = db(SEED); d.page("editor", { action: "answer", page: "questions", rowId: "2", values: { text: "Ja." } }); assert.deepEqual([d.t.Deals[0].nextStep, d.t.Deals[0].dueDate], ["Nachfassen", "2027-01-02"]);
  d = db(SEED); const f = section(d.page("editor", { action: "describe", page: "deals", item: "1" }), "q2"); assert.deepEqual([f.title, f.text, f.fields[1].default, f.fields[2].default], ["Was kam heraus?", "Offene Frage von Bea · 20.12.2026", "Nachfassen", "2027-01-02"]);
  d.page("editor", { action: "answer-2", page: "deals", item: "1", values: { text: "Ja." } }); assert.deepEqual([d.t.Deals[0].nextStep, d.t.Deals[0].dueDate], ["", ""]);
});

test("Kopf und Stufenleiste: Kennzahlen auf den Listen, „Beendet“ ohne Leiste", () => {
  const d = db(SEED), m = d.page("reader", { action: "describe", page: "contacts" }).metrics;
  assert.deepEqual(m.map((x) => [x.label, x.value, x.tone]), [["Laufend", "1", undefined], ["Überfällig", "1", "warn"], ["Offene Fragen", "1", "warn"]]);
  assert.deepEqual(d.page("reader", { action: "describe", page: "deals", item: "1" }).steps, { labels: ["Kontakt", "Interesse", "Angebot", "Beauftragt", "Geleistet", "Abgerechnet", "Bezahlt"], current: 2 });
  d.page("editor", { action: "deal-edit", page: "deals", item: "1", values: { title: "Workshop", stage: "Beendet" } });
  const r = d.page("reader", { action: "describe", page: "deals", item: "1" }); assert.equal(r.steps, undefined); assert.equal(r.status.label, "Beendet");
  assert.equal(section(d.page("reader", { action: "describe", page: "deals" }), "deals").rows.find((x) => x.id === "1").progress, undefined);
});

test("Bearbeiten leert geleerte Felder, Stufenwechsel steht im Verlauf", () => {
  const d = db(SEED);
  d.page("editor", { action: "deal-edit", page: "deals", item: "1", values: { title: "Workshop", contact: "1", stage: "Beauftragt", owner: "Mona" } });
  assert.deepEqual([d.t.Deals[0].stage, d.t.Deals[0].nextStep, d.t.Deals[0].dueDate, d.t.Deals[0].owner], ["Beauftragt", "", "", "Mona"]);
  assert.deepEqual([d.t.Entries.at(-1).kind, d.t.Entries.at(-1).text, d.t.Entries.at(-1).date], ["Stufenwechsel", "Angebot → Beauftragt", TODAY]);
  const n = d.t.Entries.length; d.page("editor", { action: "deal-edit", page: "deals", item: "1", values: { title: "Workshop", stage: "Beauftragt", owner: "Mona" } });
  assert.equal(d.t.Entries.length, n); assert.equal(d.t.Deals[0].contactId, 1, "ohne Angabe bleibt der Kontakt");
});

test("Löschen: Kontakt mit Vorgängen und Verlauf, nichts Fremdes", () => {
  const seed = structuredClone(SEED); seed.Contacts.push({ id: 2, name: "", company: "Demo KG" }); seed.Deals.push({ id: 3, title: "Bleibt", contactId: 2, stage: "Kontakt" }); seed.Entries.push({ id: 3, dealId: 3, kind: "Notiz", text: "Bleibt", date: "2026-12-01" });
  const d = db(seed);
  assert.equal(section(d.page("manager", { action: "describe", page: "contacts" }), "contacts").rows.find((r) => r.id === "2").cells.name, "Demo KG", "Firma ohne Person hat im Löschdialog einen Namen");
  assert.equal(d.page("manager", { action: "contact-delete", page: "contacts", rowId: "1" }).message, "Kontakt gelöscht, dazu 2 Vorgänge mit Verlauf.");
  assert.deepEqual([d.t.Contacts.map((c) => c.id), d.t.Deals.map((x) => x.id), d.t.Entries.map((e) => e.id)], [[2], [3], [3]]);
  d.page("manager", { action: "deal-delete", page: "deals", rowId: "3" }); assert.deepEqual([d.t.Contacts.length, d.t.Deals.length, d.t.Entries.length], [1, 0, 0]);
  assert.equal(d.page("manager", { action: "contact-delete", page: "contacts", rowId: "2" }).message, "Kontakt gelöscht.");
});

test("Liste: Überfällige zuerst und markiert, Beendete zuletzt; Grenzen der Portalbausteine", () => {
  const d = db(SEED), rows = section(d.page("reader", { action: "describe", page: "deals" }), "deals").rows;
  assert.deepEqual(rows.map((r) => [r.id, r.tone, r.hints.nextStep.text, r.progress.value]), [["1", "warn", "02.01.2027 · überfällig", 3], ["2", "neutral", "01.11.2026", 7]]);
  const big = db({ Contacts: Array.from({ length: 700 }, (_, i) => ({ id: i + 1, name: "Person " + i, company: "F".repeat(120) })), Deals: Array.from({ length: 700 }, (_, i) => ({ id: i + 1, title: "T".repeat(160), contactId: i + 1, stage: "Kontakt" })),
    Entries: Array.from({ length: 900 }, (_, i) => ({ id: i + 1, dealId: 1, kind: i % 3 ? "Notiz" : "Frage", text: "Lang ".repeat(790), date: "2026-12-01", author: "A".repeat(120), source: "Q".repeat(200) })) });
  let r = big.page("editor", { action: "describe", page: "deals" }); assert.equal(section(r, "deals").rows.length, 500); assert.ok(section(r, "new").fields[1].options.length <= 200); assert.ok(section(r, "deals").rows.every((x) => x.note.length <= 200));
  r = big.page("editor", { action: "describe", page: "deals", item: "1" }); const h = section(r, "history").entries;
  assert.ok(r.sections.length <= 12 && r.title.length <= 80 && h.length === 200 && h.every((e) => e.title.length <= 300 && (e.text ?? "").length <= 4000 && e.note.length <= 300)); assert.equal(r.sections.filter((s) => s.id.startsWith("q")).length, 3);
  assert.equal(section(big.page("editor", { action: "describe", page: "questions" }), "questions").entries.length, 200);
  assert.ok(section(big.page("editor", { action: "describe", page: "deals", item: "700" }), "edit").fields[1].options.some((o) => o.value === "700"), "gewählter Kontakt immer in der Auswahl");
});

test("Direkt in n8n gepflegte, lückenhafte Zeilen machen keine Seite unbrauchbar", () => {
  const d = db({ Contacts: [{ id: 1, name: null, company: null }], Deals: [{ id: 1, title: null, contactId: null, stage: null, dueDate: "15.01.2027" }], Entries: [{ id: 1, dealId: 1, kind: null, text: null, date: null }] });
  const r = d.page("editor", { action: "describe", page: "deals", item: "1" });
  assert.equal(r.title, "Vorgang 1"); assert.equal(section(r, "glance").items[1].value, "15.01.2027"); assert.ok(section(r, "history").entries[0].title);
  assert.equal(section(d.page("editor", { action: "describe", page: "contacts" }), "contacts").rows[0].cells.name, "Kontakt 1");
});

test("Werkzeug: Läufe von außen oder ohne geprüften Kontext bekommen nichts", () => {
  const d = db(SEED), before = JSON.stringify(d.t);
  for (const x of [{ external: true }, { external: undefined }, { version: 2 }]) for (const a of [{ action: "search" }, { action: "log", deal: 1, kind: "Notiz", text: "x" }]) { const r = d.tool(a, x); assert.equal(r.ok, false); assert.deepEqual(Object.keys(r), ["ok", "error"]); }
  assert.equal(JSON.stringify(d.t), before);
});

test("Werkzeug: suchen und lesen", () => {
  const d = db(SEED);
  assert.deepEqual(d.tool({ action: "search" }).deals.map((x) => [x.deal, x.overdue, x.openQuestions]), [[1, true, 1]], "ohne Suchwort nur laufende");
  assert.deepEqual(d.tool({ action: "search", query: "beispiel vortrag" }).deals.map((x) => x.deal), [2], "mit Suchwort auch beendete");
  assert.match(d.tool({ action: "search", stage: "x" }).error, /Stufe unbekannt/);
  const r = d.tool({ action: "read", deal: 1 }); assert.equal(r.contact.email, "erika@example.org"); assert.deepEqual(r.entries.map((e) => e.entry), [2, 1]);
  assert.deepEqual(d.tool({ action: "questions" }).questions.map((q) => [q.question, q.deal]), [[2, 1]]);
  assert.match(d.tool({ action: "read" }).error, /search/);
});

test("Werkzeug: keine doppelten Fragen, Vorgänge und Kontakte", () => {
  const d = db(SEED);
  assert.equal(d.tool({ action: "log", deal: 1, kind: "Frage", text: "was kam heraus" }).existed, true);
  assert.equal(d.tool({ action: "answer", question: 2, text: "Zusage.", stage: "Beauftragt" }).ok, true);
  assert.equal(d.tool({ action: "log", deal: 1, kind: "Frage", text: "Was kam heraus?" }).answer, "Zusage.", "beantwortete Frage liefert die Antwort");
  assert.deepEqual(d.t.Entries.slice(2).map((e) => [e.kind, e.author]), [["Stufenwechsel", "Bea"]]);
  assert.equal(d.tool({ action: "create", title: "workshop", contact: "Erika Muster" }).existed, true);
  const r = d.tool({ action: "create", title: "Neu", contact: "Erika Muster", phone: "123", email: "erika@example.org", dueDate: "3.2.2027" });
  assert.equal(r.ok, true); assert.deepEqual([d.t.Contacts.length, d.t.Contacts[0].phone, d.t.Deals.at(-1).dueDate], [1, "123", "2027-02-03"], "leere Kontaktfelder ergänzt");
  d.tool({ action: "create", title: "Neu 2", contact: "Erika Muster", company: "Andere AG" }); assert.equal(d.t.Contacts.length, 2, "gleicher Name in anderer Firma ist eine andere Person");
  const c = d.tool({ action: "create", title: "Neu 3", contact: "Erika Muster" }); assert.equal(c.ok, false); assert.equal(c.contacts.length, 2);
  assert.equal(d.tool({ action: "create", title: "Neu 3", contact: "1" }).ok, true); assert.equal(d.t.Deals.at(-1).contactId, 1);
});

test("Werkzeug: ändern, leeren, ablehnen; löschen gibt es nicht", () => {
  const d = db(SEED);
  d.tool({ action: "update", deal: 1, nextStep: "-", role: "Leitung" }); assert.deepEqual([d.t.Deals[0].nextStep, d.t.Deals[0].dueDate, d.t.Contacts[0].role], ["", "2027-01-02", "Leitung"]);
  assert.match(d.tool({ action: "update", deal: 1 }).error, /Keine Änderung/);
  assert.match(d.tool({ action: "log", deal: 1, text: "x" }).error, /kind/); assert.match(d.tool({ action: "log", deal: 1, kind: "Stufenwechsel", text: "x" }).error, /kind/); assert.match(d.tool({ action: "delete", deal: 1 }).error, /action unbekannt/);
  const e = p.tools[0].effect; assert.deepEqual(Object.entries(e.map).filter(([, v]) => v === "read").map(([k]) => k), ["search", "read", "questions"]); assert.equal(e.default, "internal");
});

test("Paket: gemeinsame Regeln wortgleich, keine Läufe, keine Modelle, Dokumentation", () => {
  const core = readFileSync(new URL("../plugins/crm/src/core.js", import.meta.url), "utf8");
  for (const [k, n] of [["Tool", "Plan Call"], ["Page", "Plan Request"], ["Page", "Describe"]]) assert.ok(wf(k).nodes.find((x) => x.name === n).parameters.jsCode.startsWith(core.trim()), n);
  for (const k of ["Tool", "Page", "Mailbox", "Mail Intake", "Mail Sync"]) { const w = wf(k); assert.ok(w.description && w.nodes.some((n) => n.type.endsWith("stickyNote"))); assert.equal(w.settings.saveDataSuccessExecution, "none"); assert.equal(w.settings.saveDataErrorExecution, "none"); }
  const http = p.workflows.flatMap((w) => w.workflow.nodes.filter((n) => n.type.endsWith("httpRequest")).map((n) => [w.key, n.parameters.nodeCredentialType, n.parameters.url]));
  assert.ok(http.length && http.every(([k, cred, url]) => k === "Mailbox" && cred === "n8nApi" && !/https?:/.test(url)), "HTTP nur an die eigene n8n-API; das Postfach liest nur der IMAP-Knoten");
});
