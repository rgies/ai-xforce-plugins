// Plugin crm: Regeln von Seite und Werkzeug direkt aus dem Paket (ohne n8n). Die Schreibkette läuft hier gegen Tabellen im Speicher.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const p = JSON.parse(readFileSync(new URL("../plugins/crm/plugin.json", import.meta.url), "utf8"));
const wf = (key) => p.workflows.find((w) => w.key === key).workflow;
const TODAY = "2027-01-04", $now = { toFormat: () => TODAY, toUTC: () => ({ toISO: () => TODAY + "T08:00:00.000Z" }), zoneName: "Europe/Berlin" };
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
  assert.deepEqual(d.page(null, { action: "describe" }).sections.map((s) => s.id), ["users", "agents", "mail", "ai", "mailbox", "sync"]);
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
  assert.deepEqual(m.map((x) => [x.label, x.value, x.tone]), [["Laufend", "1", undefined], ["Heute dran", "1", "warn"], ["Offene Fragen", "1", "warn"]]);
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

const FIRMS = {
  Contacts: [{ id: 1, name: "Erika Muster", company: "Beispiel GmbH & Co. KG", role: "Leitung", email: "erika@beispiel.example", phone: "", note: "" }, { id: 2, name: "Ben Beispiel", company: "beispiel gmbh & co. kg", role: "", email: "", phone: "1", note: "" },
    { id: 3, name: "Carl Alt", company: "Alt AG", role: "", email: "carl@gmail.com", phone: "", note: "" }, { id: 4, name: "Dora Solo", company: "", role: "", email: "", phone: "", note: "" }, { id: 5, name: "", company: "Leer KG", role: "", email: "", phone: "", note: "" }],
  Deals: [{ id: 1, title: "Workshop", contactId: 1, stage: "Angebot", nextStep: "Nachfassen", dueDate: "2027-02-02", owner: "" }, { id: 2, title: "Vortrag", contactId: 2, stage: "Bezahlt", nextStep: "", dueDate: "", owner: "" }, { id: 3, title: "Training", contactId: 3, stage: "Beendet", nextStep: "", dueDate: "", owner: "" }],
  Entries: [{ id: 1, dealId: 1, kind: "Telefonat", text: "Neu", date: "2026-12-18", author: "Erik", source: "", answer: "" }, { id: 2, dealId: 2, kind: "Notiz", text: "Alt", date: "2024-05-01", author: "Erik", source: "", answer: "" }, { id: 3, dealId: 1, kind: "Frage", text: "Budget?", date: "2026-12-20", author: "Bea", source: "", answer: "" }, { id: 4, dealId: 1, kind: "Termin", text: "Kommt", date: "2027-03-01", author: "Erik", source: "", answer: "" }] };

test("Unternehmen: entstehen aus den Kontakten, laufende zuerst, Personen ohne Firma für sich", () => {
  const d = db(FIRMS), r = section(d.page("reader", { action: "describe", page: "companies" }), "companies");
  assert.deepEqual(r.rows.map((x) => [x.cells.name, x.status, x.cells.deals, x.cells.last]), [["Beispiel GmbH & Co. KG", "Laufend", "1 laufend, 1 früher", "18.12.2026"], ["Alt AG", "Früher", "1 früher", ""], ["Dora Solo", "Kontakt", "", ""], ["Leer KG", "Kontakt", "", ""]], "Zuletzt zählt weder künftige Termine noch offene Fragen");
  assert.equal(r.rows[0].note, "Erika Muster, Ben Beispiel", "über die Suche findet man auch die Person");
  assert.deepEqual([r.rows[0].open, r.rows[2].open], [{ item: "1" }, { page: "contacts", item: "4" }]);
  assert.deepEqual(actions(d.page("reader", { action: "describe", page: "companies" })), []);
  assert.deepEqual(actions(d.page("editor", { action: "describe", page: "companies", item: "1" })), ["deal-new", "person-new", "company-edit", "answer"]);
});
test("Unternehmen: Akte mit Personen, Vorgängen, Fragen und gemeinsamem Verlauf; jede Kontaktnummer führt hin", () => {
  const d = db(FIRMS), a = d.page("editor", { action: "describe", page: "companies", item: "2" });
  assert.deepEqual([a.title, a.subtitle, a.status.label], ["Beispiel GmbH & Co. KG", "2 Personen · 2 Vorgänge", "Laufend"]);
  assert.deepEqual(section(a, "history").entries.map((e) => e.id), ["4", "1", "2"]);
  assert.deepEqual(section(a, "questions").entries.map((e) => e.id), ["3"]);
  assert.equal(section(a, "people").rows.length, 2);
  assert.equal(d.page("editor", { action: "describe", page: "companies", item: "4" }).status, 404, "Person ohne Firma hat keine Unternehmensakte");
  assert.equal(section(d.page("reader", { action: "describe", page: "contacts", item: "2" }), "company").rows[0].open.page, "companies");
  assert.equal(d.page("editor", { action: "answer", page: "companies", item: "1", rowId: "3", values: { text: "10.000 €" } }).status, 200);
});
test("Unternehmen: umbenennen, eigene Angaben, zusammenführen; Personen bleiben unverändert", () => {
  const d = db(FIRMS), edit = (item, values) => d.page("editor", { action: "company-edit", page: "companies", item, values });
  assert.equal(d.page("reader", { action: "company-edit", page: "companies", item: "1", values: { company: "X" } }).status, 403);
  assert.equal(edit("1", { company: "Neu GmbH", phone: "0800" }).message, "Gespeichert.");
  assert.deepEqual(d.t.Contacts.filter((c) => c.company === "Neu GmbH").map((c) => [c.name, c.email, c.phone, c.role]), [["Erika Muster", "erika@beispiel.example", "", "Leitung"], ["Ben Beispiel", "", "1", ""], ["", "", "0800", ""]]);
  assert.equal(edit("1", { company: "Neu GmbH", phone: "0900" }).status, 200);
  assert.equal(d.t.Contacts.filter((c) => !c.name && c.company === "Neu GmbH").length, 1, "die Zeile des Unternehmens wird geändert, nicht verdoppelt");
  assert.match(edit("3", { company: "neu gmbh" }).message, /Mit „Neu GmbH“ zusammengeführt/);
  assert.equal(section(d.page("reader", { action: "describe", page: "companies" }), "companies").rows.length, 3);
  assert.equal(d.t.Deals.length, 3);
});
test("Unternehmen: anlegen, neue Person, neuer Vorgang aus der Akte", () => {
  const d = db(FIRMS), n = d.t.Contacts.length;
  assert.deepEqual(d.page("editor", { action: "company-new", page: "companies", values: { company: "Beispiel" } }).open, { page: "companies", item: "1" }, "auch ohne Rechtsform erkannt");
  assert.equal(d.t.Contacts.length, n);
  const fresh = d.page("editor", { action: "company-new", page: "companies", values: { company: "Frisch e.V.", name: "Fay Frisch" } });
  assert.deepEqual([fresh.message, fresh.open.page], ["Unternehmen angelegt.", "companies"]);
  assert.equal(d.page("editor", { action: "person-new", page: "companies", item: "1", values: { name: "Erika Muster" } }).status, 409);
  assert.equal(d.page("editor", { action: "person-new", page: "companies", item: "1", values: { name: "Gerd Neu" } }).status, 200);
  assert.equal(d.t.Contacts.at(-1).company, "Beispiel GmbH & Co. KG");
  const deal = d.page("editor", { action: "deal-new", page: "companies", item: "1", values: { title: "Schulung", contact: "new", name: "Hanna Neu", stage: "Kontakt" } });
  assert.equal(deal.open.page, "deals");
  assert.deepEqual([d.t.Contacts.at(-1).name, d.t.Contacts.at(-1).company, d.t.Deals.at(-1).contactId], ["Hanna Neu", "Beispiel GmbH & Co. KG", d.t.Contacts.at(-1).id]);
  // Ohne Person gilt der Vorgang dem Unternehmen selbst; ein zweiter legt es nicht noch einmal an.
  for (const title of ["A", "B"]) assert.equal(d.page("editor", { action: "deal-new", page: "companies", item: "1", values: { title, contact: "new", stage: "Kontakt" } }).status, 200);
  assert.equal(d.t.Contacts.filter((c) => !c.name && c.company.startsWith("Beispiel")).length, 1);
});
test("Unternehmen erkennen: Schreibweise und E-Mail-Domain, nie Freemail, nie mehrdeutig", () => {
  const d = db(FIRMS), add = (v) => { d.page("editor", { action: "contact-new", page: "contacts", values: v }); return d.t.Contacts.at(-1).company; };
  assert.equal(add({ name: "A", email: "a@beispiel.example" }), "Beispiel GmbH & Co. KG");
  assert.equal(add({ name: "B", company: "BEISPIEL GmbH" }), "Beispiel GmbH & Co. KG");
  assert.equal(add({ name: "C", email: "c@gmail.com" }), "");
  assert.equal(add({ name: "D", company: "Beispiel Süd GmbH", email: "d@beispiel.example" }), "Beispiel Süd GmbH", "eine andere Firma bleibt, was eingetragen wurde");
  assert.equal(add({ name: "E", email: "e@beispiel.example" }), "", "Domain jetzt mehrdeutig");
  assert.equal(d.tool({ action: "create", title: "Neu", contact: "Ida", company: "Alt" }).ok, true);
  assert.equal(d.t.Contacts.at(-1).company, "Alt AG");
});

// Heute dran: feste Regeln für die Wiedervorlage, Entwürfe aus einem nachgebildeten Modell.
const AT = (day, time = "08:00") => day + "T" + time + ":00.000Z", SYNC = "E-Mail-Abgleich";
const TODAY_SEED = (deal = {}, entries = [], more = {}) => ({ Contacts: [{ id: 1, name: "Erika Muster", company: "Beispiel GmbH", email: "erika@example.org", phone: "+49 30 1234567" }],
  Deals: [{ id: 1, title: "Workshop", contactId: 1, stage: "Interesse", nextStep: "Bei Erika nachfragen", dueDate: "", owner: "", stepAt: AT("2026-12-20"), ...deal }], Entries: entries.map((e, i) => ({ id: i + 1, dealId: 1, kind: "Notiz", text: "Text", author: "Erik", source: "", answer: "", ...e, createdAt: e.createdAt ?? AT(e.date) })), ...more });
const due = (seed, level = "editor") => { const r = db(seed).page(level, { action: "describe", page: "today" }); return { r, items: section(r, "today").items, next: section(r, "next")?.rows ?? [] }; };
const MAILBOX = { Mailboxes: [{ id: 1, address: "info@firma.de", status: "ok" }] };

test("Heute dran: wann ein Vorgang dran ist und warum", () => {
  const reason = (deal, entries, more) => { const { items, next } = due(TODAY_SEED(deal, entries, more)); return items[0]?.reason ?? next[0]?.cells.due; };
  assert.equal(reason({ dueDate: "2027-01-04" }), "Heute"); assert.equal(reason({ dueDate: "2027-01-01" }), "Fällig seit 3 Tagen"); assert.equal(reason({ dueDate: "2027-01-05" }), "05.01.2027");
  assert.equal(reason({}), "Offen seit 15 Tagen"); assert.equal(reason({ stepAt: AT("2027-01-03") }), "05.01.2027", "eigener Schritt ohne Termin: nach zwei Tagen");
  assert.equal(reason({ nextStep: "Auf Antwort von Erika warten", stepAt: AT("2026-12-28") }), "Keine Antwort seit 7 Tagen"); assert.equal(reason({ nextStep: "Auf Antwort von Erika warten", stepAt: AT("2026-12-29") }), "05.01.2027");
  assert.equal(reason({ nextStep: "" }), "Was ist als Nächstes zu tun?");
  assert.equal(reason({ stage: "Abgerechnet", nextStep: "" }, [{ kind: "Stufenwechsel", text: "Geleistet → Abgerechnet", date: "2026-12-01" }]), "Zahlung offen seit 34 Tagen"); assert.equal(reason({ stage: "Abgerechnet", nextStep: "" }, [{ kind: "Stufenwechsel", text: "Geleistet → Abgerechnet", date: "2026-12-10" }]), "09.01.2027");
  const mail = { kind: "E-Mail", date: "2027-01-02", author: SYNC, source: "E-Mail vom 02.01.2027 von Erika: „Termin“", createdAt: AT("2027-01-03") };
  assert.equal(reason({ stepAt: AT("2027-01-03"), nextStep: "Erika antworten", dueDate: "2027-01-03" }, [mail]), "Wartet seit 2 Tagen auf Antwort");
  assert.equal(reason({}, [mail]), "Was ist als Nächstes zu tun?", "der Abgleich trug etwas ein und ließ den Schritt stehen"); assert.equal(reason({ dueDate: "2027-03-01" }, [mail]), "Was ist als Nächstes zu tun?", "auch ein ruhender Vorgang meldet sich");
  assert.equal(reason({ dueDate: "2027-03-01" }, [{ ...mail, source: "E-Mail vom 02.01.2027 an Erika: „Termin“" }]), "Was ist als Nächstes zu tun?", "selbst geantwortet, ohne die Seite zu nutzen");
  assert.equal(reason({ nextStep: "Auf Antwort von Erika warten", dueDate: "2027-03-01" }, [{ ...mail, source: "E-Mail vom 02.01.2027 an Erika: „Termin“" }]), "01.03.2027", "die eigene E-Mail, auf deren Antwort wir warten");
  assert.equal(reason({ dueDate: "2027-03-01" }, [{ date: "2026-11-01", createdAt: AT("2027-01-03") }]), "01.03.2027", "nachgetragene alte Notiz"); assert.equal(reason({ dueDate: "2027-03-01" }, [{ kind: "Frage", text: "Budget?", date: "2027-01-02" }]), "01.03.2027", "offene Frage");
  assert.equal(reason({ dueDate: "2027-03-01" }, [{ kind: "Frage", text: "Budget?", date: "2026-12-01", answer: "Zurückgestellt", answeredBy: "Erik", answeredAt: "2026-12-27", updatedAt: AT("2026-12-27") }]), "Was ist als Nächstes zu tun?");
  assert.equal(due(TODAY_SEED({ stage: "Beendet" })).items.length, 0);
  // Zeilen aus älteren Versionen: Die letzte Änderung zählt.
  assert.equal(reason({ stepAt: null, updatedAt: AT("2027-01-03") }), "05.01.2027");
});

test("Heute dran: Reihenfolge, Zähler, Startseite; Lesen bekommt keine Knöpfe", () => {
  const seed = TODAY_SEED({}, [{ kind: "E-Mail", date: "2026-12-19", author: SYNC, source: "E-Mail vom 19.12.2026 von Erika" }]); seed.Deals.push({ id: 2, title: "Heute", contactId: 1, stage: "Angebot", nextStep: "Angebot besprechen", dueDate: "2027-01-04", stepAt: AT("2026-12-20") }, { id: 3, title: "Später", contactId: 1, stage: "Angebot", nextStep: "x", dueDate: "2027-02-01", stepAt: AT("2026-12-20") });
  const { r, items, next } = due(seed); assert.deepEqual(items.map((i) => i.id), ["1", "2"], "wartende Kunden zuerst"); assert.deepEqual([r.counts.today, r.metrics[1].value, r.metrics[1].open.page, next.map((x) => x.id)], [2, "2", "today", ["3"]]);
  assert.equal(p.menu.pages[0].key, "today"); assert.ok(p.menu.pages.length <= 6);
  assert.ok(due(seed, "reader").items.every((i) => !i.mail && !i.field && !i.actions.length));
  for (const action of ["today-mail", "today-later", "today-rest", "today-step", "today-done", "today-sent", "today-paid"]) assert.equal(db(seed).page("reader", { action, page: "today", rowId: "1", values: { text: "x", choice: "1" } }).status, 403);
  assert.equal(section(due(TODAY_SEED({ dueDate: "2027-02-01" })).r, "today").text, "Für heute ist alles erledigt.");
});

test("Heute dran: jeder Knopf setzt die nächste Wiedervorlage", () => {
  const act = (action, values, seed = TODAY_SEED()) => { const d = db(seed), r = d.page("editor", { action, page: "today", rowId: "1", values }); return { d, r, row: d.t.Deals[0], items: section(d.page("editor", { action: "describe", page: "today" }), "today").items }; };
  for (const [choice, date] of [["1", "2027-01-05"], ["7", "2027-01-11"], ["30", "2027-02-03"]]) { const x = act("today-later", { choice }); assert.deepEqual([x.row.dueDate, x.items.length, x.row.nextStep], [date, 0, "Bei Erika nachfragen"]); }
  assert.equal(act("today-later", { choice: "9" }).r.status, 400); let x = act("today-rest"); assert.deepEqual([x.row.dueDate, x.row.stage, x.r.message], ["2027-04-04", "Interesse", "Ruht bis 04.04.2027."]);
  x = act("today-paid", {}, TODAY_SEED({ stage: "Abgerechnet", nextStep: "" })); assert.deepEqual([x.row.stage, x.d.t.Entries.at(-1).text], ["Bezahlt", "Abgerechnet → Bezahlt"]);
  x = act("today-step", { text: "Auf Rückruf warten" }); assert.deepEqual([x.row.nextStep, x.row.dueDate, x.items.length], ["Auf Rückruf warten", "2027-01-11", 0]);
  x = act("today-step", { text: "Einladung annehmen" }); assert.deepEqual([x.row.dueDate, x.items[0].reason], [TODAY, "Heute"]);
  x = act("today-step", { text: "Bei Erika nachfragen" }, TODAY_SEED({}, [{ date: "2027-01-02" }])); assert.equal(x.items[0].reason, "Heute", "unverändert übernommen heißt bestätigt");
  x = act("today-step", { nextStep: "Call mit Erika", dueDate: "2027-01-20" }); assert.deepEqual([x.row.nextStep, x.row.dueDate, x.items.length], ["Call mit Erika", "2027-01-20", 0]);
  x = act("today-step", { nextStep: "Call mit Erika" }, TODAY_SEED({ nextStep: "Call mit Erika", dueDate: "2027-01-20" }, [{ date: "2027-01-02" }])); assert.equal(x.row.dueDate, "2027-01-20", "ein vereinbarter Termin bleibt"); assert.equal(act("today-step", { nextStep: "x", dueDate: "bald" }).r.status, 400);
  x = act("today-done", { text: "Gutes Gespräch." }); assert.deepEqual([x.d.t.Entries.at(-1).text, x.d.t.Entries.at(-1).author, x.row.nextStep, x.row.dueDate, x.items[0].form.submit.action], ["Erledigt: Bei Erika nachfragen\nGutes Gespräch.", "Erik", "", "", "today-step"], "ohne Modell fragt die Seite nach dem nächsten Schritt"); assert.ok(x.row.stepAt < AT(TODAY));
  assert.equal(act("today-done").d.t.Entries.at(-1).text, "Erledigt: Bei Erika nachfragen", "ein Klick genügt");
  assert.equal(act("today-later", { choice: "1" }, TODAY_SEED({ stage: "Beendet" })).r.status, 409); assert.equal(act("today-quatsch").r.status, 400);
});

test("Heute dran: E-Mail senden; der Abgleich prüft, ob sie hinausging", () => {
  let d = db(TODAY_SEED()); d.page("editor", { action: "today-mail", page: "today", rowId: "1", values: { text: "Kurze Frage" } });
  assert.deepEqual([d.t.Deals[0].nextStep, d.t.Deals[0].dueDate, d.t.Deals[0].mailedAt], ["Auf Antwort von Erika Muster warten", "2027-01-11", ""]); assert.deepEqual([d.t.Entries[0].kind, d.t.Entries[0].text], ["E-Mail", "E-Mail an Erika Muster: Kurze Frage"], "ohne Postfach steht sie gleich im Verlauf");
  d = db(TODAY_SEED({}, [], MAILBOX)); d.page("editor", { action: "today-mail", page: "today", rowId: "1", values: { text: "Kurze Frage" } }); assert.deepEqual([d.t.Deals[0].mailedAt, d.t.Entries.length], [TODAY, 0]);
  const sent = (day, entries = []) => due(TODAY_SEED({ nextStep: "Auf Antwort von Erika warten", dueDate: "2027-01-10", mailedAt: "2027-01-03", stepAt: AT("2027-01-03") }, entries, { ...MAILBOX, MailRuns: [{ id: 1, startedAt: AT(day, "00:45"), finishedAt: AT(day, "00:46") }] })).items;
  assert.equal(sent("2027-01-03").length, 0, "seitdem noch kein Abgleich"); assert.match(sent("2027-01-04")[0].reason, /Im Postfach nicht gefunden/);
  assert.equal(sent("2027-01-04", [{ kind: "E-Mail", date: "2027-01-03", author: SYNC, source: "E-Mail vom 03.01.2027 an Erika Muster" }]).length, 0);
  d = db(TODAY_SEED({ dueDate: "2027-01-10", mailedAt: "2027-01-03" }, [], MAILBOX)); d.page("editor", { action: "today-sent", page: "today", rowId: "1" }); assert.deepEqual([d.t.Deals[0].mailedAt, d.t.Deals[0].dueDate], ["", "2027-01-10"]);
});

/** Lauf von „Heute dran“ mit nachgebildetem Modell: erst nächste Schritte (answer.step), dann Texte (answer); gibt die Tabellen danach zurück. */
const draft = (seed, answer, { set = { drafts: "on" }, used = 0, dealId, step: choose, ask = {}, meanwhile } = {}) => {
  const nodes = { Configuration: [{ dailyCalls: 40, maxCalls: 20, ...(dealId ? { dealId } : {}), ...ask }], "Read Contacts": seed.Contacts, "Read Deals": seed.Deals, "Read Entries": seed.Entries, "Read Mailboxes": [], "Read Settings": [{ id: 1, ...set }], "Read Usage": [{ id: 2, day: TODAY, calls: used }] };
  const run = (name) => nodes[name] = new Function("$input", "$", "$now", wf("Drafts").nodes.find((n) => n.name === name).parameters.jsCode)(null, (n) => ({ first: () => items(nodes[n])[0], all: () => items(nodes[n]) }), $now).map((x) => x.json);
  const model = (calls, f) => calls.map((c) => ({ ref: c.request.ref, ...(f ? { data: f(JSON.parse(c.request.input)), usage: { inputTokens: 900, outputTokens: 200 }, costUsd: 0.0002 } : {}) }));
  const [steps] = run("Plan Steps"); nodes["Choose Steps"] = model(steps.calls, choose); run("Apply Steps");
  const after = structuredClone(seed); meanwhile?.(after); nodes["Read Deals Now"] = structuredClone(after.Deals);
  for (const x of run("Step Rows")) if (x.write) Object.assign(after.Deals.find((d) => d.id === x.id), x.row); run("Log Rows"); for (const x of nodes["Log Rows"]) if (x.write) after.Entries.push({ id: 900 + after.Entries.length, ...x.row, createdAt: AT(TODAY) });
  const [plan] = run("Plan Drafts"); nodes["Write Drafts"] = model(plan.calls, answer); const [result] = run("Apply Drafts");
  for (const x of result.saves) Object.assign(after.Deals.find((d) => d.id === x.id), x.row); after.MailRuns = [{ id: 1, kind: "settings", ...set }];
  return { steps: steps.calls, calls: plan.calls, saves: result.saves, usage: result.usage, after, deal: after.Deals[0], log: after.Entries.filter((e) => e.kind === "Nächster Schritt") };
};
const LETTER = { art: "mail", betreff: "Workshop", text: "Hallo Erika,\n\npasst dir ein Termin im Januar?\n\nLiebe Grüße\n[Name]", hinweis: "" };

test("Entwürfe: nur für Fällige, nur nach einer Änderung, ohne Adressen; Name des Betrachters eingesetzt", () => {
  const seed = TODAY_SEED({}, [{ kind: "E-Mail", text: "Bitte an erika@example.org, Tel. +49 30 1234567.", date: "2026-12-18" }]), r = draft(seed, () => LETTER);
  assert.equal(r.calls.length, 1); assert.doesNotMatch(r.calls[0].request.input, /@example|1234567/); assert.deepEqual([r.usage.calls, r.usage.cost], [1, 0.0002]);
  const item = due(r.after).items[0]; assert.deepEqual([item.mail.to, item.mail.subject, item.mail.action, item.form, item.actions.map((a) => a.label)], ["erika@example.org", "Workshop", "today-mail", undefined, ["Erledigt", "Später", "Ruht"]]); assert.match(item.mail.body, /Liebe Grüße\nErik$/);
  assert.equal(draft(r.after, null).calls.length, 0, "unverändert: kein Aufruf"); assert.equal(draft(r.after, null, { set: { drafts: "on", style: "Per Sie." } }).calls.length, 1, "neuer Stil");
  const changed = structuredClone(r.after); changed.Deals[0].nextStep = "Etwas anderes"; assert.equal(due(changed).items[0].mail, undefined, "veralteter Entwurf wird nicht gezeigt");
  assert.equal(draft(TODAY_SEED({ dueDate: "2027-02-01" }), null).calls.length, 0); assert.equal(draft(TODAY_SEED({ dueDate: "2027-02-01" }), null, { dealId: 1 }).calls.length, 0, "erst am Tag selbst");
  assert.equal(draft(seed, null, { set: { drafts: "off" } }).calls.length, 0); assert.equal(draft(seed, null, { set: {} }).calls.length, 0, "ohne Postfach und Einstellung aus"); assert.equal(draft(seed, null, { used: 40 }).calls.length, 0, "Tageslimit");
  assert.equal(draft(TODAY_SEED({ stage: "Abgerechnet", nextStep: "" }, [{ date: "2026-10-01" }]), null).calls.length, 0, "keine Mahnungen");
});

test("Entwürfe: erfundene Zahlen und Links fallen weg; Termin und Aufgabe bekommen ein Feld statt einer E-Mail", () => {
  const show = (answer, deal = {}, entries = []) => due(draft(TODAY_SEED(deal, entries), () => answer).after).items[0];
  let i = show({ ...LETTER, text: "Der Workshop kostet 1800 Euro." }); assert.equal(i.mail, undefined); assert.equal(i.form.submit.action, "today-done");
  i = show({ ...LETTER, text: LETTER.text + " https://boese.example/x fremd@boese.example" }); assert.doesNotMatch(i.mail.body, /boese/);
  i = show({ art: "termin", betreff: "", text: "", hinweis: "" }, { dueDate: TODAY, nextStep: "Call mit Erika" }); assert.deepEqual([i.reason, i.form.fields[0].label, i.form.fields[0].required], ["Termin heute", "Was kam heraus?", undefined]);
  assert.equal(show("kaputt").mail, undefined);
});

const STEP = (o = {}) => ({ passt: false, ruht: false, schritt: "", wann: "jetzt", datum: "", grund: "", ...o });
const INVITE = { kind: "E-Mail", text: "Erika lädt für den 12.01.2027 ein.", date: "2027-01-02", author: SYNC, source: "E-Mail vom 02.01.2027 von Erika: „Termin“", createdAt: AT("2027-01-03") };

test("Nächster Schritt: Neues führt ihn nach, ohne zu fragen; der alte steht im Verlauf", () => {
  const go = (step, deal = {}, entries = [INVITE], more = {}) => draft(TODAY_SEED(deal, entries), () => ({ art: "aufgabe", betreff: "", text: "", hinweis: "" }), { step: () => step, ...more });
  let r = go(STEP({ schritt: "Einladung von Erika annehmen", grund: "Erika hat eingeladen." })); assert.equal(r.steps.length, 1); assert.doesNotMatch(r.steps[0].request.input, /@example|1234567/);
  assert.deepEqual([r.deal.nextStep, r.deal.dueDate, r.log.map((e) => [e.text, e.author])], ["Einladung von Erika annehmen", TODAY, [["Einladung von Erika annehmen\nVorher: Bei Erika nachfragen\nGrund: Erika hat eingeladen.", "CRM"]]]); assert.deepEqual([r.calls.length, r.usage.calls, r.usage.cost], [1, 2, 0.0004]);
  let i = due(r.after).items[0]; assert.match(i.text, /^Zu tun: Einladung von Erika annehmen\nZuletzt am 02\.01\.2027: Erika lädt/); assert.deepEqual([i.reason, i.form.submit], ["Wartet seit 2 Tagen auf Antwort", { label: "Erledigt", action: "today-done" }]);
  const again = draft(r.after, null); assert.deepEqual([again.steps.length, again.calls.length], [0, 0], "der eigene Vermerk ist keine Neuigkeit");
  // Ein vereinbarter Termin bleibt und taucht bis dahin nicht auf; ein überfälliger bleibt fällig.
  const call = { nextStep: "Call mit Erika", dueDate: "2027-01-05" }; r = go(STEP({ passt: true }), call); assert.deepEqual([r.deal.nextStep, r.deal.dueDate, r.log.length, r.calls.length, due(r.after).items.length], ["Call mit Erika", "2027-01-05", 0, 0, 0]);
  r = go(STEP({ schritt: "call mit Erika." }), call); assert.deepEqual([r.deal.dueDate, r.log.length], ["2027-01-05", 0], "nur anders geschrieben"); assert.equal(go(STEP({ passt: true }), { nextStep: "Angebot schicken", dueDate: "2027-01-02" }).deal.dueDate, "2027-01-02");
  // Tag nur, wenn er im Verlauf steht; sonst eine Woche.
  const when = (o) => { const x = go(STEP({ schritt: "Call mit Erika", ...o })); return [x.deal.dueDate, due(x.after).items.length]; };
  assert.deepEqual(when({ wann: "termin", datum: "2027-01-12" }), ["2027-01-12", 0]); assert.deepEqual(when({ wann: "termin", datum: "2027-01-19" }), ["2027-01-11", 0], "erfundener Tag"); assert.deepEqual(when({ wann: "termin", datum: "2026-01-12" }), ["2027-01-11", 0], "vergangener Tag"); assert.deepEqual(when({ wann: "warten", schritt: "Auf Antwort von Erika warten" }), ["2027-01-11", 0]);
  r = go(STEP({ ruht: true, grund: "Das Thema pausiert." })); assert.deepEqual([r.deal.nextStep, r.deal.dueDate, r.log[0].text], ["Bei Erika nachfragen", "2027-04-04", "Ruht bis 04.04.2027\nGrund: Das Thema pausiert."]);
  // Nichts abzuleiten, eine erfundene Zahl oder kein Modell: Dann fragt die Seite, und das Modell erst nach der nächsten Änderung wieder.
  for (const x of [STEP(), STEP({ schritt: "1800 Euro einfordern" })]) { r = go(x); assert.deepEqual([r.deal.nextStep, r.log.length], ["Bei Erika nachfragen", 0]); i = due(r.after).items[0]; assert.deepEqual([i.form.submit.action, i.form.fields.map((f) => f.name), i.mail], ["today-step", ["nextStep", "dueDate"], undefined]); assert.equal(draft(r.after, null).steps.length, 0); }
  assert.equal(draft(TODAY_SEED({}, [INVITE]), null).deal.draftKey, undefined, "Modell nicht erreichbar: nächste Nacht erneut");
  // Zwischendurch von Hand geändert: Das gilt.
  r = go(STEP({ schritt: "Einladung von Erika annehmen" }), {}, [INVITE], { meanwhile: (t) => Object.assign(t.Deals[0], { nextStep: "Von Hand", stepAt: AT(TODAY) }) }); assert.deepEqual([r.deal.nextStep, r.log.length], ["Von Hand", 0]);
  assert.equal(go(STEP(), {}, [INVITE], { used: 40 }).steps.length, 0, "Tageslimit"); assert.equal(go(STEP(), {}, [INVITE], { set: { drafts: "off" } }).steps.length, 0); r = go(STEP({ schritt: "x" }), {}, [INVITE], { used: 39 }); assert.deepEqual([r.steps.length, r.calls.length], [1, 0], "Schritt und Entwurf teilen sich das Limit");
  // Rechnung gestellt, nur die Zahlung ist offen: keine Rückfrage.
  r = go(STEP(), { stage: "Abgerechnet", nextStep: "" }); assert.equal(due(r.after).items.length, 0);
  // Fehlt der Schritt nach „Erledigt“, wählt der Lauf den nächsten.
  const d = db(TODAY_SEED()); d.page("editor", { action: "today-done", page: "today", rowId: "1" }); d.t.Entries.at(-1).createdAt = AT(TODAY); r = draft({ ...d.t }, null, { step: (x) => { assert.equal(x.verlauf[0].text, "Erledigt: Bei Erika nachfragen"); return STEP({ schritt: "Auf Antwort von Erika warten", wann: "warten" }); }, dealId: 1 }); assert.deepEqual([r.deal.nextStep, r.deal.dueDate, r.log[0].text], ["Auf Antwort von Erika warten", "2027-01-11", "Auf Antwort von Erika warten (11.01.2027)"]);
});

test("Heute dran: gemeinsame Regeln wortgleich, Entwürfe ohne Läufe und ohne Versand; Anrede je Kontakt", () => {
  const rules = readFileSync(new URL("../plugins/crm/src/agenda.js", import.meta.url), "utf8").trim();
  for (const [k, n] of [["Drafts", "Plan Steps"], ["Drafts", "Apply Steps"], ["Drafts", "Plan Drafts"], ["Page", "Plan Request"], ["Page", "Describe"]]) assert.ok(wf(k).nodes.find((x) => x.name === n).parameters.jsCode.includes(rules), k + " " + n);
  assert.deepEqual([wf("Drafts").settings.saveDataSuccessExecution, wf("Drafts").settings.saveDataErrorExecution], ["none", "none"]);
  const d = db(SEED); d.page("editor", { action: "contact-edit", page: "contacts", item: "1", values: { name: "Erika Muster", company: "Beispiel GmbH", salutation: "Du" } }); assert.equal(d.t.Contacts[0].salutation, "Du"); d.page("editor", { action: "contact-edit", page: "contacts", item: "1", values: { name: "Erika Muster", salutation: "Ihr" } }); assert.equal(d.t.Contacts[0].salutation, "");
});

const LI_URL = "https://www.linkedin.com/feed/update/urn:li:activity:7000000000000000001/";
const GIVEN = (o = {}) => JSON.stringify({ id: 12, title: "Angebot ausarbeiten", who: "Bernd", kind: "agent", step: "Bei Erika nachfragen", ...o });
test("Abgeben: Vorlage ohne Adressen, verknüpfen, Ergebnis zurück in die Akte", () => {
  const seed = TODAY_SEED({ dueDate: TODAY }, [{ kind: "E-Mail", text: "Bitte an erika@example.org, Tel. +49 30 1234567.", date: "2026-12-18" }, { kind: "Frage", text: "Welches Budget?", date: "2026-12-19" }, { kind: "Nächster Schritt", text: "intern", date: "2026-12-19" }]), d = db(seed);
  const today = (level = "editor") => section(d.page(level, { action: "describe", page: "today" }), "today"), act = (action, rowId, values, level = "editor") => d.page(level, { action, page: "today", rowId, values });
  const h = today().items[0].handover; assert.deepEqual([h.label, h.action, h.title, h.due, h.note], ["Abgeben", "today-give", "Bei Erika nachfragen", TODAY, "text"]);
  assert.match(h.description, /Beispiel GmbH · Erika Muster · Workshop, Stufe Interesse \(Vorgang 1\)/); assert.match(h.description, /Welches Budget\?/); assert.doesNotMatch(h.description, /erika@|1234567|intern/); assert.equal(today("reader").items[0].handover, undefined);
  const task = { task: "12", title: "Angebot ausarbeiten", assignee: "Vertrieb", kind: "team", status: "open", result: "" };
  assert.equal(act("today-give", "1", task, "reader").status, 403); assert.equal(act("today-give", "1", { ...task, task: "x" }).status, 400);
  assert.match(act("today-give", "1", task).message, /^Abgegeben an Team Vertrieb\./); assert.equal(act("today-give", "1", task).status, 409, "nicht zweimal");
  assert.equal(d.t.Entries.at(-1).text, "Abgegeben an Team Vertrieb: Angebot ausarbeiten"); assert.equal(d.t.Deals[0].nextStep, "Bei Erika nachfragen");
  const page = d.page("editor", { action: "describe", page: "today" }), items = section(page, "today").items; assert.deepEqual([items.map((i) => i.id), page.counts.today, page.metrics.at(-1).value, section(page, "today").text, section(page, "next")], [["task-1"], 0, "1", "Sonst ist für heute nichts zu tun.", undefined]);
  assert.deepEqual([items[0].task, items[0].actions], [{ id: 12, title: "Angebot ausarbeiten", assignee: "Vertrieb", kind: "team", action: "today-result" }, [{ label: "Zurückholen", action: "today-back" }]]); assert.deepEqual([today("reader").items[0].task.action, today("reader").items[0].actions], [undefined, []]);
  assert.equal(section(d.page("editor", { action: "describe", page: "deals", item: "1" }), "glance").items.find((i) => i.label === "Abgegeben an").value, "Team Vertrieb: Angebot ausarbeiten");
  const done = { ...task, status: "done", result: "# Angebot\nWorkshop, zwei Tage." };
  assert.equal(act("today-result", "task-1", { ...done, status: "review" }).status, 409, "erst nach der Abnahme"); assert.equal(act("today-result", "task-1", { ...done, task: "13" }).status, 409); assert.equal(act("today-result", "task-1", done, "reader").status, 403);
  assert.match(d.tool({ action: "search" }).deals[0].handedTo, /^Team Vertrieb$/); assert.equal(act("today-result", "task-1", done).message, "Ergebnis von Team Vertrieb steht in der Akte."); assert.equal(act("today-result", "task-1", done).status, 409, "ein zweiter Tab trägt nichts doppelt ein");
  const e = d.t.Entries.at(-1); assert.deepEqual([e.text, e.author, e.source, e.kind], ["Erledigt: Bei Erika nachfragen\nErgebnis: # Angebot\nWorkshop, zwei Tage.", "Team Vertrieb", "Aufgabe 12 · Angebot ausarbeiten", "Notiz"]);
  assert.deepEqual([d.t.Deals[0].task, d.t.Deals[0].nextStep, d.t.Deals[0].dueDate], ["", "", ""]); assert.match(today().items[0].text, /Ergebnis: # Angebot/);
});

test("Abgeben mit E-Mail-Entwurf: Entwurf geht mit; nach dem Ergebnis ist die E-Mail noch zu verschicken", () => {
  const seed = draft(TODAY_SEED({ dueDate: TODAY }, [{ kind: "E-Mail", text: "Erika fragt nach Terminen.", date: "2026-12-18" }]), () => ({ ...LETTER, hinweis: "Termin klären." })).after, d = db(seed), items = () => section(d.page("editor", { action: "describe", page: "today" }), "today").items;
  const act = (action, rowId, values) => d.page("editor", { action, page: "today", rowId, values }), h = items()[0].handover; assert.ok(items()[0].mail, "E-Mail senden bleibt"); assert.equal(h.note, undefined, "ohne Formular kein Notizfeld");
  assert.match(h.description, /E-Mail an den Kunden[\s\S]*verschicken werde ich sie selbst[\s\S]*Betreff „Workshop“[\s\S]*passt dir ein Termin im Januar\?[\s\S]*Liebe Grüße\nErik\nNoch offen: Termin klären\.[\s\S]*Verlauf/); assert.match(h.outcome, /fertige Text der E-Mail/); assert.doesNotMatch(h.description, /@example/);
  const task = { task: "12", title: "Erika antworten", assignee: "Bernd", kind: "agent", status: "open", result: "" }; act("today-give", "1", task); assert.equal(JSON.parse(d.t.Deals[0].task).mail, true);
  assert.equal(act("today-result", "task-1", { ...task, status: "done", result: "Hallo Erika,\npasst dir der 12. Januar?" }).message, "Ergebnis von Bernd ist da. Die E-Mail verschickst du selbst.");
  const e = d.t.Entries.at(-1); assert.deepEqual([e.text, e.author], ["Vorarbeit zu: Bei Erika nachfragen\nErgebnis: Hallo Erika,\npasst dir der 12. Januar?", "Bernd"]); assert.deepEqual([d.t.Deals[0].nextStep, d.t.Deals[0].dueDate, d.t.Deals[0].task], ["Bei Erika nachfragen", TODAY, ""], "nicht erledigt");
  // Der neue Entwurf übernimmt das Ergebnis; es gilt nicht als Neuigkeit vom Kunden.
  e.createdAt = AT(TODAY, "08:00"); const long = structuredClone(d.t); long.Entries.at(-1).text = "Vorarbeit zu: x\nErgebnis: " + "wort ".repeat(300) + "ENDE";
  assert.match(draft(long, () => LETTER).calls[0].request.input, /ENDE/, "ganz, nicht nach 400 Zeichen gekürzt");
  const r = draft(d.t, (x) => { assert.match(x.verlauf[0].text, /^Vorarbeit zu: .*12\. Januar/); return { ...LETTER, text: "Hallo Erika,\n\npasst dir der 12. Januar?\n\nLiebe Grüße\n[Name]" }; }, { step: () => assert.fail("kein neuer Schritt") }); assert.equal(r.calls.length, 1);
  const i = due(r.after).items[0]; assert.match(i.mail.body, /12\. Januar/); assert.match(i.text, /^Zu tun: Bei Erika nachfragen\nBernd hat die E-Mail vorbereitet, das ganze Ergebnis steht in der Akte\.$/); assert.ok(i.handover);
  // Sie steht ganz oben und sagt, dass sie noch hinaus muss; nach dem Senden nicht mehr.
  const more = structuredClone(r.after); more.Contacts.push({ ...more.Contacts[0], id: 2, name: "Max", company: "Beispiel GmbH" }); more.Deals.push({ ...more.Deals[0], id: 2, contactId: 2, dueDate: "2026-12-01", nextStep: "Max anrufen", draft: "", draftKey: "" });
  assert.deepEqual([due(more).items[0].id, due(more).items[0].reason, due(more).items[0].tone], ["1", "Bernd hat die E-Mail vorbereitet, noch nicht verschickt", "warn"]);
  const sent = db(r.after); sent.page("editor", { action: "today-mail", page: "today", rowId: "1", values: { text: "Workshop" } }); assert.doesNotMatch(JSON.stringify(section(sent.page("editor", { action: "describe", page: "today" }), "today").items), /vorbereitet/);
});

test("Abgeben: Neues vom Kunden geht vor, zurückholen, abbrechen, beendeter Vorgang", () => {
  const act = (action, deal = {}, values = {}, entries = []) => { const d = db(TODAY_SEED({ task: GIVEN(), stepAt: AT("2027-01-03"), ...deal }, entries)), r = d.page("editor", { action, page: "today", rowId: "task-1", values }); return { d, r, row: d.t.Deals[0], last: d.t.Entries.at(-1), items: section(d.page("editor", { action: "describe", page: "today" }), "today").items }; };
  assert.deepEqual(due(TODAY_SEED({ task: GIVEN(), dueDate: TODAY })).items.map((i) => i.id), ["task-1"], "auch fällig bleibt es abgegeben");
  assert.deepEqual(due(TODAY_SEED({ task: GIVEN() }, [{ kind: "E-Mail", date: "2027-01-02", author: SYNC, source: "E-Mail vom 02.01.2027 von Erika" }])).items.map((i) => [i.id, i.reason])[0], ["1", "Was ist als Nächstes zu tun?"]);
  const own = due(TODAY_SEED({ task: GIVEN(), nextStep: "Erika zurückrufen", dueDate: TODAY })).items; assert.deepEqual([own.map((i) => i.id), own[0].handover], [["1", "task-1"], undefined], "ein neuer Schritt gehört uns, aber nur eine Aufgabe je Vorgang");
  let x = act("today-back"); assert.deepEqual([x.row.task, x.row.nextStep, x.items.map((i) => i.id), x.last.text], ["", "Bei Erika nachfragen", ["1"], "Zurückgeholt von Bernd: Angebot ausarbeiten"]); assert.ok(x.items[0].handover);
  x = act("today-result", {}, { task: "12", status: "cancelled" }); assert.deepEqual([x.row.task, x.row.nextStep, x.items.map((i) => i.id)], ["", "Bei Erika nachfragen", ["1"]]); assert.match(x.r.message, /ohne Ergebnis/);
  x = act("today-result", { nextStep: "Erika zurückrufen", dueDate: "2027-01-20" }, { task: "12", status: "done", result: "x".repeat(9000) }); assert.deepEqual([x.row.nextStep, x.row.dueDate, x.row.task], ["Erika zurückrufen", "2027-01-20", ""], "der neue Schritt bleibt"); assert.match(x.last.text, /… \(vollständig in der Aufgabe\)$/); assert.ok(x.last.text.length < 4000);
  x = act("today-result", { stage: "Beendet" }, { task: "12", status: "done", result: "Fertig" }); assert.deepEqual([x.row.task, x.row.stage, x.items.length], ["", "Beendet", 0]); assert.match(x.last.text, /Ergebnis: Fertig/);
  // Der Lauf fasst Abgegebenes nicht an, nach dem Ergebnis setzt er den nächsten Schritt.
  assert.equal(draft(TODAY_SEED({ task: GIVEN(), dueDate: TODAY }), null, { step: () => assert.fail("kein Modellaufruf") }).calls.length, 0);
  for (const task of ["", null, "kaputt", "{}"]) assert.equal(due(TODAY_SEED({ task, dueDate: TODAY })).items[0].id, "1");
});

const LI_SEED = (deal = {}, entries = [], contact = {}) => { const s = TODAY_SEED({ title: "Workshop", stage: "Kontakt", nextStep: "", dueDate: "", ...deal }, entries, { MailRuns: [{ id: 1, kind: "settings", drafts: "on" }] }); Object.assign(s.Contacts[0], { linkedin: "https://www.linkedin.com/in/erika-m", ...contact }); return s; };
const NOTICE = { kind: "LinkedIn", text: "Kommentar zu deinem Beitrag: „Es fehlt an Zuständigkeit.“", date: "2027-01-03", author: SYNC, source: "LinkedIn Kommentar: " + LI_URL, createdAt: AT(TODAY, "00:46") };

test("LinkedIn: Kommentar einer Person legt sofort vor, mit Entwurf; danach warten wir auf die Antwort", () => {
  const seed = LI_SEED({ dueDate: "2027-03-01" }, [NOTICE]); let i = due(seed).items[0];
  assert.deepEqual([i.reason, i.tone, i.text, i.links, i.copy, i.form], ["Hat deinen LinkedIn-Beitrag kommentiert", "warn", "Erika am 03.01.2027: „Es fehlt an Zuständigkeit.“", [{ label: "Kommentar öffnen", url: LI_URL }], undefined, undefined]); assert.equal(i.field.submit.action, "today-linkedin", "solange kein Entwurf da ist: selbst schreiben");
  const r = draft(seed, (x) => { assert.deepEqual([x.form, x.kommentar, x.beitrag], ["antwort auf kommentar", "Kommentar zu deinem Beitrag: „Es fehlt an Zuständigkeit.“", ""]); return { text: "Danke dir. Wer gibt bei euch frei?", hinweis: "" }; }); assert.equal(r.calls.length, 1); assert.doesNotMatch(r.calls[0].request.input, /@example|1234567|linkedin\.com/);
  i = due(r.after).items[0]; assert.deepEqual(i.copy, { label: "Deine Antwort", body: "Danke dir. Wer gibt bei euch frei?", url: LI_URL, button: "Kopieren und LinkedIn öffnen", action: "today-linkedin" }); assert.equal(draft(r.after, null).calls.length, 0, "unverändert: kein zweiter Aufruf");
  const d = db(r.after), a = d.page("editor", { action: "today-linkedin", page: "today", rowId: "1", values: { text: "Danke dir!" } });
  assert.deepEqual([a.status, d.t.Entries.at(-1).kind, d.t.Entries.at(-1).text, d.t.Entries.at(-1).author, d.t.Deals[0].nextStep, d.t.Deals[0].dueDate], [200, "LinkedIn", "Geantwortet: „Danke dir!“", "Erik", "Auf Antwort von Erika Muster bei LinkedIn warten", "2027-01-11"]);
  assert.equal(section(d.page("editor", { action: "describe", page: "today" }), "today").items.length, 0);
  // Ein laufendes Geschäft behält seinen nächsten Schritt und Termin.
  const b = db(LI_SEED({ title: "Workshop", stage: "Angebot", nextStep: "Angebot besprechen", dueDate: "2027-01-20" }, [NOTICE])); assert.equal(section(b.page("editor", { action: "describe", page: "today" }), "today").items[0].reason, "Hat deinen LinkedIn-Beitrag kommentiert");
  b.page("editor", { action: "today-linkedin", page: "today", rowId: "1", values: { text: "Danke!" } }); assert.deepEqual([b.t.Deals[0].nextStep, b.t.Deals[0].dueDate, section(b.page("editor", { action: "describe", page: "today" }), "today").items.length], ["Angebot besprechen", "2027-01-20", 0]);
  // Vertagt kommt sie als Kommentar wieder, nicht als leerer Schritt.
  const l = db(LI_SEED({ nextStep: "", dueDate: "" }, [NOTICE])); l.page("editor", { action: "today-later", page: "today", rowId: "1", values: { choice: "1" } }); assert.equal(l.t.Deals[0].nextStep, "Auf Kommentar bei LinkedIn antworten"); l.t.Deals[0].dueDate = TODAY; assert.match(section(l.page("editor", { action: "describe", page: "today" }), "today").items[0].text, /Zuständigkeit/);
});

test("LinkedIn: Nachricht ohne Wortlaut wird eingefügt; eigene Schritte mit „LinkedIn“ sind normale Schritte", () => {
  const MESSAGE = { ...NOTICE, text: "Nachricht an dich.", source: "LinkedIn Nachricht: https://www.linkedin.com/messaging/thread/2-A==/" }, seed = () => LI_SEED({}, [MESSAGE]);
  let i = due(seed()).items[0]; assert.deepEqual([i.reason, i.links[0].label, i.form.submit.action, i.form.fields.map((f) => f.label), i.actions.map((a) => a.action)], ["Hat dir bei LinkedIn geschrieben", "Nachricht öffnen", "today-draft", ["Nachricht von Erika einfügen", "Dein Gedanke in Stichworten"], ["today-later", "today-rest"]]);
  assert.equal(draft(seed(), null).calls.length, 0, "nachts kein Aufruf ohne Wortlaut");
  const paste = (answer, from = seed()) => { const r = draft(from, () => answer, { dealId: 1, ask: { post: "Habt ihr dafür Regeln? Kontakt: x@example.org", thought: "Erst Zuständigkeit klären" } }); return { input: JSON.parse(r.calls[0].request.input), after: r.after }; };
  const p1 = paste({ text: "Zuständigkeit zuerst. Wie habt ihr entschieden?", hinweis: "" }); assert.deepEqual([p1.input.form, p1.input.gedanke], ["antwort auf nachricht", "Erst Zuständigkeit klären"]); assert.match(p1.input.beitrag, /^Habt ihr/);
  i = due(p1.after).items[0]; assert.deepEqual([i.copy.label, i.copy.body, i.form], ["Deine Antwort", "Zuständigkeit zuerst. Wie habt ihr entschieden?", undefined]);
  assert.equal(paste({ text: "Neuer Text.", hinweis: "" }, p1.after).after.Deals[0].draft.includes("Neuer Text."), true, "mit neuem Wortlaut erneut"); assert.equal(due(paste({ text: "Bei uns waren es 47 Prozent.", hinweis: "" }).after).items[0].copy, undefined, "erfundene Zahl");
  // Auf der Seite: Ohne Entwurf eine Meldung, das Portal behält dann das Eingefügte.
  const d = db(seed()), stepAt = d.t.Deals[0].stepAt; assert.equal(d.page("editor", { action: "today-draft", page: "today", rowId: "1", values: { post: "Text" } }).status, 502); assert.equal(d.page("editor", { action: "today-draft", page: "today", rowId: "1", values: {} }).status, 400); assert.equal(d.t.Deals[0].stepAt, stepAt, "der Vorgang bleibt unverändert");
  assert.equal(d.page("editor", { action: "today-linkedin", page: "today", rowId: "1", values: {} }).status, 400); assert.equal(d.page("editor", { action: "today-linkedin", page: "today", rowId: "1", values: { text: "Ja, gern." } }).status, 200); assert.deepEqual([d.t.Entries.at(-1).text, d.t.Deals[0].nextStep], ["Nachricht geschrieben: „Ja, gern.“", "Auf Antwort von Erika Muster bei LinkedIn warten"]);
  // Ohne Benachrichtigung ist „LinkedIn“ im Schritt nichts Besonderes, auch ein gesetzter Schritt bleibt nach der Antwort stehen.
  for (const nextStep of ["Bei LinkedIn kommentieren", "Kontaktanfrage bei LinkedIn stellen", "Auf Antwort von Erika Muster bei LinkedIn warten"]) { i = due(LI_SEED({ nextStep, dueDate: TODAY })).items[0]; assert.deepEqual([i.form.submit.action, i.links], ["today-done", undefined], nextStep); }
  const k = db(LI_SEED({ nextStep: "Profil bei LinkedIn ansehen", dueDate: "2027-01-20" }, [MESSAGE])); k.page("editor", { action: "today-linkedin", page: "today", rowId: "1", values: { text: "Gern." } }); assert.deepEqual([k.t.Deals[0].nextStep, k.t.Deals[0].dueDate], ["Profil bei LinkedIn ansehen", "2027-01-20"]);
  for (const action of ["today-draft", "today-linkedin"]) { assert.equal(db(TODAY_SEED()).page("editor", { action, page: "today", rowId: "1", values: { text: "x", post: "x" } }).status, 409, "keine Benachrichtigung"); assert.equal(db(seed()).page("reader", { action, page: "today", rowId: "1", values: { text: "x", post: "x" } }).status, 403); }
  assert.ok(due(seed(), "reader").items.every((x) => !x.copy && !x.form && !x.links && !x.actions.length));
  // Entwürfe ausgeschaltet: ohne Modell nutzbar.
  const off = seed(); off.MailRuns = [{ id: 1, kind: "settings", drafts: "off" }]; assert.deepEqual([due(off).items[0].form, due(off).items[0].field.submit.action], [undefined, "today-linkedin"]);
});

test("Kein Wunschkontakt mehr: kein Formular, keine Stufe; alte zählen als Kontakt", () => {
  const d = db(LI_SEED({ title: "Wunschkontakt", stage: "Wunschkontakt", nextStep: "Bei LinkedIn kommentieren", dueDate: TODAY })), page = d.page("editor", { action: "describe", page: "today" });
  assert.deepEqual(page.sections.map((s) => s.id), ["today"]); assert.equal(page.metrics[0].value, "1"); assert.equal(section(page, "today").items[0].title, "Beispiel GmbH");
  assert.equal(d.page("editor", { action: "wish-new", page: "today", values: { name: "Neu" } }).status, 400); assert.equal(d.t.Deals.length, 1);
  const r = d.tool({ action: "create", stage: "Wunschkontakt", title: "x", contact: "Nina Neu" }); assert.ok(!r.ok && /Möglich: Kontakt, Interesse/.test(JSON.stringify(r)));
  assert.equal(d.tool({ action: "search" }).deals[0].stage, "Kontakt");
  d.page("editor", { action: "today-later", page: "today", rowId: "1", values: { choice: "7" } }); assert.equal(d.t.Deals[0].stage, "Kontakt"); assert.ok(!d.t.Entries.some((e) => e.kind === "Stufenwechsel"));
});

test("Original-E-Mail: Knopf nur mit Beleg und Postfach; geholt wird nur, was am Eintrag steht", () => {
  const entry = (id, over) => ({ id, dealId: 1, kind: "E-Mail", text: "Text " + id, date: "2026-12-20", author: "E-Mail-Abgleich", source: "E-Mail vom 19.12.2026 von Erika: „Workshop“", answer: "", mailId: "m" + id + "@x", ...over });
  const Entries = [entry(1), entry(2, { date: "2026-12-22", source: "E-Mail vom 22.12.2026 an Erika: „AW“" }), entry(3, { mailId: "" }), entry(4, { mailId: "uid-1-7" }), entry(5, { kind: "LinkedIn", source: "LinkedIn Kommentar: https://www.linkedin.com/x" }), entry(6, { kind: "Stufenwechsel", text: "Kontakt → Angebot" }), entry(7, { date: "2027-02-01" }), entry(8, { dealId: 2, author: "Sam", source: "E-Mail 11489", date: "2026-11-27" })];
  const Mailboxes = [{ id: 1, address: "info@firma.de", folder: "INBOX", credentialId: "CR1", status: "ok" }], d = db({ ...SEED, Entries, Mailboxes });
  const views = (x, page = { page: "deals", item: "1" }) => section(x.page("reader", { action: "describe", ...page }), "history").entries.filter((e) => e.view).map((e) => e.id).sort();
  assert.deepEqual(views(d), ["1", "2", "7"]); assert.deepEqual(views(d, { page: "companies", item: "1" }), ["1", "2", "7", "8"]); assert.deepEqual(views(db({ ...SEED, Entries })), [], "ohne Postfach kein Knopf");
  const item = section(d.page("reader", { action: "describe", page: "today" }), "today").items.find((x) => x.id === "1"); assert.deepEqual(item.view, { label: "Original-E-Mail anzeigen", action: "deal-mail" });
  // Der Plan steht im Aufruf des Workflows; hier läuft nur die Planung.
  const call = (body, seed = { ...SEED, Entries, Mailboxes }) => { const $ = (n) => ({ first: () => ({ json: { body: { page: "deals", viewer: { name: "Rita", level: "reader" }, ...body } } }), all: () => items(seed[n.replace("Read ", "")] ?? []) }); return new Function("$", "$now", wf("Page").nodes.find((n) => n.name === "Plan Request").parameters.jsCode)($, $now)[0].json; };
  assert.deepEqual(call({ action: "deal-mail", rowId: "1" }), { route: "mail", call: { mailId: "m1@x", days: ["2026-12-19"], partner: "@example.org" } }, "die E-Mail des Kunden, nicht die eigene neuere");
  assert.deepEqual(call({ action: "mail-view", rowId: "8", values: { mailId: "fremd@x" } }).call, { mailId: "m8@x", days: ["2026-11-27"], partner: "@example.org" });
  assert.deepEqual(call({ action: "mail-view", rowId: "8" }, { ...SEED, Mailboxes, Entries: [...Entries, entry(9, { mailId: "m8@x", source: "", date: "2026-08-26" })] }).call.days, ["2026-11-27", "2026-08-26"], "ein anderer Eintrag zu derselben E-Mail kennt den richtigen Tag");
  assert.equal(call({ action: "mail-view", rowId: "1" }, { ...SEED, Entries, Mailboxes, Contacts: [{ ...SEED.Contacts[0], email: "erika@gmail.com" }] }).call.partner, "erika@gmail.com", "Freemail: nur diese Adresse");
  assert.deepEqual([["mail-view", "3"], ["mail-view", "5"], ["mail-view", "99"], ["deal-mail", "99"]].map(([action, rowId]) => call({ action, rowId }).status), [404, 404, 404, 404]);
  assert.equal(call({ action: "mail-view", rowId: "1", viewer: {} }).status, 403); assert.equal(call({ action: "mail-view", rowId: "1" }, { ...SEED, Entries }).status, 409);
});
