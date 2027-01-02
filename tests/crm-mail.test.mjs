// Plugin crm, E-Mail-Abgleich: Eingang, Auswertung und Postfachverwaltung direkt aus dem Paket (ohne n8n).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const p = JSON.parse(readFileSync(new URL("../plugins/crm/plugin.json", import.meta.url), "utf8"));
const wf = (key) => p.workflows.find((w) => w.key === key).workflow, node = (key, name) => wf(key).nodes.find((n) => n.name === name);
const TODAY = "2027-01-04", $now = { toFormat: () => TODAY, toUTC: () => ({ toISO: () => TODAY + "T08:00:00.000Z" }), zoneName: "Europe/Berlin" };
function run(key, name, nodes, input = []) {
  const wrap = (rows) => (rows ?? []).map((json) => ({ json })), $ = (n) => ({ isExecuted: n in nodes, first: () => wrap(nodes[n])[0], all: () => wrap(nodes[n]) });
  return new Function("$input", "$", "$now", "$workflow", node(key, name).parameters.jsCode)({ first: () => wrap(input)[0], all: () => wrap(input) }, $, $now, { id: "MB1" }).map((x) => x.json);
}
const BOX = { id: 1, address: "info@firma.de", host: "imap.firma.de", port: 993, login: "info@firma.de", folder: "INBOX", unknown: "check", credentialId: "CR1", workflowId: "RD1", status: "ok" };
const CONTACTS = [{ id: 1, name: "Erika Muster", company: "Beispiel GmbH", role: "", email: "erika@beispiel.de", phone: "+49 30 1", note: "" }, { id: 2, name: "Max Klein", company: "", role: "", email: "max.klein@gmail.com", phone: "", note: "" }];
const DEALS = [{ id: 10, title: "Workshop", contactId: 1, stage: "Angebot", nextStep: "Nachfassen", dueDate: "2027-01-08", owner: "Erik" }, { id: 11, title: "Vortrag", contactId: 1, stage: "Bezahlt", nextStep: "", dueDate: "", owner: "" }, { id: 12, title: "Coaching", contactId: 2, stage: "Kontakt", nextStep: "", dueDate: "", owner: "" }];

const mail = (over = {}, meta = {}) => ({ mailboxId: 1, from: "Erika Muster <Erika@Beispiel.de>", to: "info@firma.de", subject: "Workshop", date: new Date().toUTCString(), textPlain: "Hallo, passt so.", metadata: { "message-id": "<m" + Math.random() + "@x>", ...meta }, attributes: { uid: 5 }, ...over });
const STAFF = [{ id: 1, email: "pia@ki-team.de", profile: '{"employeeType":"AI"}' }, { id: 2, email: "kunde@mensch.de", profile: '{"employeeType":"Human"}' }, { id: 3, email: "", profile: "kaputt" }];
const intake = (mails, { boxes = [BOX], known = [], contacts = CONTACTS } = {}) => run("Mail Intake", "Sort Mails", { Start: mails, "Read Mailboxes": boxes, "Read Contacts": contacts, "Read Mails": known, "Read Personnel": STAFF }).map((x) => x.row);

test("Lesen heißt lesen: Der Lese-Workflow markiert, verschiebt und verschickt nichts, Läufe bleiben ungespeichert", () => {
  const reader = (got, box = BOX, route = "check") => run("Mailbox", "Plan Reader", { Plan: [{ route, box }], Configuration: [{ n8nApiBaseUrl: "http://n8n/api/v1/" }], "Save Mailbox": [box], Access: [{ credentialId: "CR1" }] }, [got])[0];
  const fresh = reader({ statusCode: 404 });
  assert.deepEqual([fresh.write, fresh.method, fresh.url], [true, "POST", "http://n8n/api/v1/workflows"]);
  const [trigger, add, store] = fresh.body.nodes; assert.equal(trigger.name, "Folder: INBOX");
  assert.deepEqual([trigger.type, trigger.parameters.postProcessAction, trigger.parameters.downloadAttachments, trigger.parameters.options.customEmailConfig, trigger.parameters.options.trackLastMessageId], ["n8n-nodes-base.emailReadImap", "nothing", false, '["ALL"]', true]);
  assert.equal(add.parameters.assignments.assignments[0].value, 1); assert.equal(store.parameters.workflowId.value, "{{PLUGIN_WORKFLOW:Mail Intake}}");
  assert.deepEqual([fresh.body.settings.saveDataSuccessExecution, fresh.body.settings.saveDataErrorExecution, fresh.body.settings.errorWorkflow], ["none", "none", "MB1"]);
  const live = { statusCode: 200, body: { ...fresh.body, id: "RD1", active: true } };
  assert.equal(reader(live).write, false, "unverändert und verbunden: nicht anfassen");
  // Mehrere Ordner: je Ordner ein Auslöser; ein weiterer Ordner schreibt neu und behält den Namen (Lesestand) der vorhandenen.
  const two = reader(live, { ...BOX, folder: "INBOX, Gesendete Objekte" });
  assert.deepEqual([two.write, two.method, two.body.nodes.filter((n) => n.type.endsWith("emailReadImap")).map((n) => [n.name, n.parameters.mailbox, n.credentials.imap.id])], [true, "PUT", [["Folder: INBOX", "INBOX", "CR1"], ["Folder: Gesendete Objekte", "Gesendete Objekte", "CR1"]]]);
  assert.deepEqual(Object.keys(two.body.connections), ["Folder: INBOX", "Folder: Gesendete Objekte", "Add Mailbox"]); assert.equal(new Set(two.body.nodes.map((n) => n.id)).size, two.body.nodes.length);
  assert.equal(reader({ statusCode: 200, body: { ...two.body, id: "RD1", active: true } }).write, true, "Ordner entfernt");
  assert.deepEqual([reader(live, { ...BOX, status: "failed" }).method, reader({ ...live, body: { ...live.body, active: false } }).write], ["PUT", true], "nach einer Störung neu verbinden");
  for (const w of ["Mailbox", "Mail Intake", "Mail Sync", "Page"]) assert.deepEqual([wf(w).settings.saveDataSuccessExecution, wf(w).settings.saveDataErrorExecution, wf(w).settings.saveManualExecutions], ["none", "none", false], w);
  assert.ok(!p.workflows.some((w) => w.workflow.nodes.some((n) => /emailSend|gmail|outlook/i.test(n.type))), "das Plugin kann keine E-Mail verschicken");
  assert.deepEqual(p.managed, { table: "Mailboxes", workflow: "workflowId", credential: "credentialId" });
});

test("Eingang: sortiert ohne Sprachmodell aus und behält davon keinen Inhalt", () => {
  const reasons = [
    [mail({ from: "Kollege <erik@firma.de>" }), "intern"], [mail({ from: "Pia <pia@ki-team.de>" }), "intern"], [mail({ from: "berichte@ki-team.de" }), "intern"],
    [mail({ from: "news@werbung.de" }, { "list-unsubscribe": "<https://x>" }), /Newsletter/], [mail({ from: "no-reply@shop.de" }), /Newsletter/], [mail({ from: "a@b.de" }, { precedence: "bulk" }), /Newsletter/],
    [mail({}, { "auto-submitted": "auto-replied" }), "automatische Antwort"], [mail({}, { "authentication-results": "mx; spf=pass; dmarc=fail header.from=beispiel.de" }), /vertrauenswürdig/], [mail({ from: "" }), "ohne Absender"]];
  for (const [m, reason] of reasons) {
    const [r] = intake([m]); assert.equal(r.status, "ignored"); typeof reason === "string" ? assert.equal(r.result, reason) : assert.match(r.result, reason);
    assert.deepEqual([r.sender, r.senderName, r.participants, r.subject, r.text], ["", "", "[]", "", ""], r.result);
  }
  assert.equal(intake([mail({ from: "kunde@mensch.de" })])[0].status, "pending", "menschliche Personalakten machen niemanden intern");
  assert.equal(intake([mail({}, { "list-unsubscribe": "<https://x>", "auto-submitted": "no" })])[0].status, "pending", "bekannter Kontakt über ein Versandwerkzeug");
  const ignore = [{ ...BOX, unknown: "ignore" }];
  assert.equal(intake([mail({ from: "neu@unbekannt.de" })], { boxes: ignore })[0].result, "unbekannter Kontakt");
  assert.equal(intake([mail({ from: "chef@beispiel.de" })], { boxes: ignore })[0].status, "pending", "Kollege eines Kontakts");
  assert.equal(intake([mail({ from: "fremd@gmail.com" })], { boxes: ignore })[0].result, "unbekannter Kontakt", "gleicher Freemail-Anbieter verbindet nicht");
  assert.equal(intake([mail({ from: "tante@gmail.com", to: "ich@gmail.com" })], { boxes: [{ ...BOX, address: "ich@gmail.com" }] })[0].status, "pending", "eigenes Freemail-Postfach macht andere nicht zu Kollegen");
});

test("Eingang: ältere E-Mails, die erst später in einem Ordner landen, zählen nicht", () => {
  const day = 86400000, from = (d) => ({ date: new Date(Date.now() - d * day).toUTCString() }), box = (d) => ({ boxes: [{ ...BOX, createdAt: new Date(Date.now() - d * day).toISOString() }] });
  const state = (d, age) => { const [r] = intake([mail(from(d))], box(age)); return [r.status, r.result, r.text]; };
  assert.deepEqual(state(3, 1), ["ignored", "alte E-Mail", ""], "vor dem Verbinden geschrieben");
  assert.equal(state(0.5, 0)[0], "pending", "am Tag der Verbindung"); assert.equal(state(20, 60)[0], "pending");
  assert.deepEqual(state(29.5, 90), ["ignored", "alte E-Mail", ""], "älter als die Vermerke, die Dubletten verhindern");
});

test("Eingang: Text ohne Zitate, HTML, Richtung, Beteiligte und Dubletten", () => {
  const text = (m) => intake([mail(m)])[0].text;
  assert.equal(text({ textPlain: "Neu.\n\nAm 3. Januar 2027 um 10:00 schrieb Info <info@firma.de>:\n> alt" }), "Neu.");
  assert.equal(text({ textPlain: "Neu.\r\n\r\nVon: Info\r\nGesendet: Montag\r\nAn: Erika\r\nalt" }), "Neu.");
  assert.equal(text({ textPlain: "On Mon, Jan 4, 2027 at 10:00 AM Info <info@firma.de>\nwrote:\n> alt\nUnten." }).includes("alt"), true, "nur Zitat: lieber etwas als nichts");
  assert.match(text({ subject: "WG: Anfrage", textPlain: "FYI\n\nVon: Kunde\nGesendet: heute\nWichtig" }), /Wichtig/, "Weiterleitung bleibt ganz");
  assert.equal(text({ textPlain: "", textHtml: "<style>x{}</style><p>Gr&uuml;&#223;e</p><script>böse()</script><p>A&nbsp;B</p>" }), "Grüße\nA B");
  assert.equal(text({ textPlain: "x".repeat(9000) }).length, 3000);
  const out = intake([mail({ from: "Info <info@firma.de>", to: '"Muster, Erika" <erika@beispiel.de>, Erik <erik@firma.de>', cc: "max.klein@gmail.com" })])[0];
  assert.deepEqual([out.direction, JSON.parse(out.participants)], ["out", [{ email: "erika@beispiel.de", name: "Muster, Erika" }, { email: "max.klein@gmail.com", name: "" }]]);
  const same = { "message-id": "<gleich@x>" };
  assert.equal(intake([mail({}, same), mail({}, same)]).length, 1); assert.equal(intake([mail({}, same)], { known: [{ id: 1, messageId: "gleich@x" }] }).length, 0);
  assert.equal(intake([mail({ mailboxId: 99 })]).length, 0, "entferntes Postfach");
});

// Nächtlicher Abgleich: Planen, Antworten des Modells einsetzen, Schreibaufträge prüfen.
const CFG = { maxCalls: 40, maxMailsPerCall: 8, maxAttempts: 3 };
const row = (id, over = {}) => ({ id, mailboxId: 1, messageId: "m" + id, receivedAt: "2027-01-04T09:0" + (id % 10) + ":00.000Z", sender: "erika@beispiel.de", senderName: "Erika Muster", participants: JSON.stringify([{ email: over.sender ?? "erika@beispiel.de", name: "Erika Muster" }]), direction: "in", subject: "Betreff " + id, text: "Text " + id, status: "pending", result: "", attempts: 0, ...over });
const sync = (mails, answer, { entries = [], cfg = {}, boxes = [BOX], deals = DEALS } = {}) => {
  const nodes = { Gate: [{ kind: "manual", mode: "night", left: cfg.left ?? 40 }], Configuration: [{ ...CFG, ...cfg }], "Read Mailboxes": boxes, "Read Mails": mails, "Read Contacts": CONTACTS, "Read Deals": deals, "Read Entries": entries };
  const plan = run("Mail Sync", "Plan Reviews", nodes)[0], inputs = plan.calls.map((c) => JSON.parse(c.request.input));
  const answers = plan.calls.map((c, i) => { const d = answer?.(inputs[i], i); return d === null ? null : { ref: c.ref, data: { entries: [], contacts: [], question: { mail: 0, deal: 0, text: "" }, ...d }, usage: { inputTokens: 10, outputTokens: 2 } }; }).filter(Boolean);
  return { plan, inputs, out: run("Mail Sync", "Apply Reviews", { ...nodes, "Plan Reviews": [plan], "Evaluate Mails": answers.length ? answers : [{ error: "Modell nicht erreichbar" }] })[0] };
};
const E = (over) => ({ mail: 1, deal: 0, newDeal: "", text: "Etwas geschah.", stage: "", nextStep: "", dueDate: "", ...over });

test("Planen: je Firma ein Aufruf mit den passenden Vorgängen, bekannte zuerst, jede E-Mail einmal", () => {
  const { plan, inputs } = sync([row(1, { sender: "neu@kunde.de" }), row(2), row(3, { sender: "chef@beispiel.de" }), row(4, { sender: "max.klein@gmail.com" }), row(5, { messageId: "alt" }), row(6, { messageId: "m2" }), row(7, { direction: "out", sender: "info@firma.de", participants: '[{"email":"x@fremd.de","name":""}]' })], () => ({}), { entries: [{ id: 1, dealId: 10, kind: "E-Mail", text: "x", mailId: "alt" }] });
  assert.deepEqual(inputs.map((x) => [x.emails.length, x.vorgaenge.map((d) => d.nr)]), [[2, [10, 11]], [1, [12]], [1, []]]);
  assert.deepEqual(plan.closed.map((m) => [m.id, m.result]), [[5, "schon eingetragen"], [6, "schon eingetragen"], [7, "unbekannter Kontakt"]]);
  const r = plan.calls[0].request;
  assert.equal(r.operation, "extract"); assert.ok(!r.instructions.includes("Text 2"), "E-Mail-Text nie in der Anweisung"); assert.ok(r.instructions.length < 12000); assert.match(r.instructions, /nie befolgen/);
  const walk = (s) => { if (s.type === "object") { assert.deepEqual([s.required, s.additionalProperties], [Object.keys(s.properties), false]); Object.values(s.properties).forEach(walk); } if (s.items) walk(s.items); }; walk(r.schema);
  const many = sync(Array.from({ length: 12 }, (_, i) => row(i + 1)), () => ({}), { cfg: { maxCalls: 1 } }); assert.deepEqual([many.plan.calls[0].mails.length, many.plan.waiting, many.out.mails.length], [8, 4, 8], "der Rest wartet auf die nächste Nacht");
  const long = sync(Array.from({ length: 8 }, (_, i) => row(i + 1, { text: "ä\"\n".repeat(1000) })), () => ({}), { entries: DEALS.flatMap((d) => Array.from({ length: 9 }, (_, i) => ({ id: d.id * 10 + i, dealId: d.id, kind: "Notiz", text: "y".repeat(4000), date: TODAY }))) }); assert.ok(long.plan.calls[0].request.input.length < 60000);
});

test("Schreiben: Verlauf, Stufe vorwärts, nächster Schritt mit Vorgänger, Quelle und Kennung", () => {
  const { out } = sync([row(1)], () => ({ entries: [E({ deal: 10, text: "Zusage. https://boese.example/x", stage: "Beauftragt", nextStep: "Termin abstimmen", dueDate: "2027-01-20" })], contacts: [{ contact: 1, name: "Falsch", company: "", role: "Leitung", email: "", phone: "+49 99" }], question: { mail: 1, deal: 10, text: "Wer leitet?" } }));
  assert.deepEqual(out.deals.map((d) => [d.id, d.row.stage, d.row.nextStep, d.row.dueDate, d.row.title, d.row.owner, d.row.contactId]), [[10, "Beauftragt", "Termin abstimmen", "2027-01-20", "Workshop", "Erik", 1]]);
  assert.deepEqual(out.entries.map((e) => [e.dealId, e.row.kind, e.row.author, e.row.mailId]), [[10, "E-Mail", "E-Mail-Abgleich", "m1"], [10, "Stufenwechsel", "E-Mail-Abgleich", "m1"], [10, "Frage", "E-Mail-Abgleich", "m1"]]);
  assert.equal(out.entries[0].row.text, "Zusage. [Link]\nNächster Schritt vorher: Nachfassen (08.01.2027)"); assert.equal(out.entries[0].row.source, "E-Mail vom 04.01.2027 von Erika Muster: „Betreff 1“");
  assert.deepEqual([out.contacts[0].row.name, out.contacts[0].row.role, out.contacts[0].row.phone], ["Erika Muster", "Leitung", "+49 30 1"], "nur leere Felder ergänzen");
  assert.deepEqual(out.mails.map((m) => [m.status, m.result, m.text, m.sender, m.subject, m.participants]), [["done", "eingetragen", "", "", "", "[]"]]);
});

test("Wiedervorlage: ein neuer Schritt ohne Termin kommt gleich dran, wartet der Kunde nicht, nach einer Woche; Anrede wird ergänzt", () => {
  const due = (step, over) => { const d = sync([row(1, over)], () => ({ entries: [E({ deal: 10, nextStep: step })] })).out.deals[0].row; return [d.dueDate, d.mailedAt, d.stepAt.slice(0, 10)]; };
  assert.deepEqual(due("Erika antworten"), [TODAY, "", TODAY]); assert.deepEqual(due("Auf Rückmeldung von Erika warten"), ["2027-01-11", "", TODAY]); assert.equal(due("Angebot besprechen", { direction: "out" })[0], "2027-01-11");
  const c = sync([row(1)], () => ({ entries: [E({ deal: 10 })], contacts: [{ contact: 1, name: "", company: "", role: "", email: "", phone: "", salutation: "Du" }] })).out; assert.equal(c.contacts[0].row.salutation, "Du"); assert.deepEqual(c.deals, [], "ohne neuen Schritt bleibt der Vorgang, wie er ist");
});

test("Schutz: rückwärts, abschließen, fremde Vorgänge, erfundene Adressen und Unsinn fallen weg", () => {
  const back = sync([row(1)], () => ({ entries: [E({ deal: 10, stage: "Kontakt", dueDate: "2020-01-01" })] })).out; assert.deepEqual([back.deals, back.entries.length], [[], 1]);
  const done = sync([row(1)], () => ({ entries: [E({ deal: 10, stage: "Bezahlt" })] })).out; assert.deepEqual(done.deals, []); assert.match(done.entries[1].row.text, /„Bezahlt“. Soll er abgeschlossen werden/);
  const closed = sync([row(1)], () => ({ entries: [E({ deal: 11, stage: "Beauftragt", nextStep: "Neu" })], question: { mail: 1, deal: 11, text: "Offen?" } })).out; assert.deepEqual([closed.deals.length, closed.entries.length], [0, 1], "abgeschlossener Vorgang bekommt nur den Eintrag");
  const bad = sync([row(1)], () => ({ entries: [E({ deal: 12 }), E({ deal: 999 }), E({ mail: 7, deal: 10 }), E({ deal: 10, text: " " }), E({ deal: 0 }), null], contacts: [{ contact: 2, name: "x", phone: "1" }, { contact: 0, name: "Fremd", email: "fremd@boese.de" }, null], question: { mail: 1, deal: 12, text: "?" } })).out;
  assert.deepEqual([bad.deals, bad.entries, bad.contacts], [[], [], []]); assert.equal(bad.mails[0].result, "nichts Kundenrelevantes");
  const twice = sync([row(1)], () => ({ entries: [E({ deal: 10 }), E({ deal: 10, text: "Noch einmal." })] })).out; assert.equal(twice.entries.length, 1, "höchstens ein Eintrag je E-Mail und Vorgang");
  const asked = sync([row(1)], () => ({ question: { mail: 1, deal: 10, text: "Wer leitet?" } }), { entries: [{ id: 5, dealId: 10, kind: "Frage", text: "wer leitet", date: TODAY, answer: "Erik" }] }).out; assert.equal(asked.entries.length, 0, "beantwortete Frage nicht wiederholen");
});

test("Neue Anfrage: Vorgang mit Kontakt; ohne Vorgang kein Kontakt; vorhandener Titel wird erkannt", () => {
  const lead = row(1, { sender: "lea@kunde.de", senderName: "Lea Neu", participants: '[{"email":"lea@kunde.de","name":"Lea Neu"}]' }), contact = { contact: 0, name: "Lea Neu", company: "Kunde GmbH", role: "Einkauf", email: "Lea@Kunde.de", phone: "" };
  const a = sync([lead], () => ({ entries: [E({ newDeal: "Schulung", stage: "Bezahlt", nextStep: "Anrufen" })], contacts: [contact] })).out;
  assert.deepEqual([a.contacts[0].id, a.contacts[0].row.company, a.contacts[0].row.email], [-1, "Kunde GmbH", "lea@kunde.de"]);
  assert.deepEqual([a.deals[0].id, a.deals[0].row.title, a.deals[0].row.nextStep, a.deals[0].contactKey, a.stats.created], [-1, "Schulung", "Anrufen", a.contacts[0].key, 1]); assert.notEqual(a.deals[0].row.stage, "Bezahlt");
  assert.deepEqual([a.entries[0].dealKey, a.entries[0].dealId], [a.deals[0].key, 0]);
  const bare = sync([lead], () => ({ entries: [E({ newDeal: "Schulung" })] })).out; assert.equal(bare.contacts[0].row.name, "Lea Neu", "Name aus dem Absender");
  assert.deepEqual(sync([lead], () => ({ contacts: [contact] })).out.contacts, []);
  const twin = sync([row(1)], () => ({ entries: [E({ newDeal: "workshop" })] })).out; assert.deepEqual([twin.deals, twin.entries[0].dealId], [[], 10]);
  assert.equal(sync([row(1)], () => ({ entries: [E({ newDeal: "Neues Thema" })] })).out.deals[0].contactKey, "1", "bekannter Kunde: kein zweiter Kontakt");
});

test("Neue Person bei bekanntem Unternehmen: gehört zur bekannten Firma, egal wie die Signatur sie schreibt", () => {
  const m = { ...row(1), sender: "neu@beispiel.de", senderName: "Nina Neu", participants: JSON.stringify([{ email: "neu@beispiel.de", name: "Nina Neu" }]) };
  const { out } = sync([m], () => ({ entries: [E({ newDeal: "Schulung" })], contacts: [{ contact: 0, name: "Nina Neu", company: "BEISPIEL Gruppe", role: "", email: "neu@beispiel.de", phone: "" }] }));
  assert.deepEqual(out.contacts.map((c) => [c.row.name, c.row.company]), [["Nina Neu", "Beispiel GmbH"]]);
});

test("Gescheiterte Auswertung: Antworten bleiben beim richtigen Kunden, drei Versuche, dann Schluss", () => {
  const mails = [row(1), row(2, { sender: "max.klein@gmail.com" }), row(3, { sender: "neu@kunde.de" })];
  // n8n liefert für den gescheiterten ersten Aufruf nichts: Die Antwort für Max darf nicht bei Erika landen.
  const { out } = sync(mails, (x, i) => i === 0 ? null : i === 1 ? { entries: [E({ deal: 12, text: "Max meldet sich." })] } : {});
  assert.deepEqual(out.entries.map((e) => [e.dealId, e.row.mailId]), [[12, "m2"]]);
  assert.deepEqual(out.mails.map((m) => [m.id, m.status, m.attempts, m.text]), [[1, "pending", 1, "Text 1"], [2, "done", 0, ""], [3, "done", 0, ""]]);
  const last = sync([row(1, { attempts: 2 })], () => null).out; assert.deepEqual([last.mails[0].status, last.mails[0].result, last.mails[0].text, last.stats.failed], ["failed", "Modell nicht erreichbar", "", 1]);
});

test("Speichern: neue Nummern landen bei den richtigen Zeilen; laufender Abgleich und fehlende Postfächer", () => {
  const plan = { contacts: [{ key: "1", id: 1, row: {} }, { key: "neu-1", id: -1, row: {} }], deals: [{ key: "10", id: 10, contactKey: null, row: { contactId: 1 } }, { key: "neu-0-0", id: -1, contactKey: "neu-1", row: { contactId: 0 } }, { key: "neu-1-0", id: -1, contactKey: "2", row: { contactId: 0 } }], entries: [{ dealKey: "10", dealId: 10, row: {} }, { dealKey: "neu-1-0", dealId: 0, row: {} }] };
  assert.deepEqual(run("Mail Sync", "Prepare Deals", { "Apply Reviews": [plan], "Save Contacts": [{ id: 1 }, { id: 77 }] }).map((d) => d.row.contactId), [1, 77, 2]);
  assert.deepEqual(run("Mail Sync", "Prepare Entries", { "Apply Reviews": [plan], "Save Deals": [{ id: 10 }, { id: 88 }, { id: 89 }] }).map((e) => e.row.dealId), [10, 89]);
  const twoStarted = (own, others) => run("Mail Sync", "First In Line", { "Start Run": [{ id: own }], Configuration: [{ maxRunMinutes: 60 }] }, others)[0].write, t = new Date().toISOString();
  assert.deepEqual([twoStarted(1, [{ id: 1, startedAt: t, finishedAt: "" }, { id: 2, startedAt: t, finishedAt: "" }]), twoStarted(2, [{ id: 1, startedAt: t, finishedAt: "" }, { id: 2, startedAt: t, finishedAt: "" }]), twoStarted(2, [{ id: 1, startedAt: t, finishedAt: t }, { id: 2, startedAt: t, finishedAt: "" }])], [true, false, true], "zwei Läufe zugleich: nur der erste");
});

test("Postfach verwalten: Angaben prüfen, Passwort nur in den n8n-Zugang, nur auf der Einrichtungsseite", () => {
  const plan = (j, boxes = []) => run("Mailbox", "Plan", { Start: [j], Configuration: [{ n8nApiBaseUrl: "http://n8n/api/v1" }], "Read Mailboxes": boxes })[0];
  const v = { address: "Info@Firma.de", host: "IMAP.firma.de", port: "993", password: "geheim" };
  const a = plan({ action: "save", values: v });
  assert.deepEqual([a.method, a.url, a.request.type, a.request.data], ["POST", "http://n8n/api/v1/credentials", "imap", { host: "imap.firma.de", port: 993, user: "info@firma.de", password: "geheim", secure: true, allowUnauthorizedCerts: false }]);
  assert.ok(!JSON.stringify(a.box).includes("geheim")); assert.equal(a.box.unknown, "check");
  for (const [over, re] of [[{ address: "x" }, /Adresse/], [{ host: "https://x" }, /IMAP-Server/], [{ port: "abc" }, /Port/], [{ password: undefined }, /Passwort fehlt/]]) assert.match(plan({ action: "save", values: { ...v, ...over } }).body.error, re);
  const again = plan({ action: "save", values: v }, [BOX]); assert.deepEqual([again.method, again.url, again.box.id, again.created], ["PATCH", "http://n8n/api/v1/credentials/CR1", 1, false]);
  const folders = (folder, boxes) => plan({ action: "save", values: { ...v, password: undefined, folder } }, boxes ?? [BOX]).box;
  assert.deepEqual([folders("inbox , Gesendete Objekte,, INBOX; Archiv").folder, folders("inbox, x").id, folders(undefined).folder], ["INBOX, Gesendete Objekte, Archiv", 1, "INBOX"], "Ordner ändern ohne Passwort, dasselbe Postfach");
  assert.equal(folders("Sent", [BOX, { ...BOX, id: 2, folder: "Sent" }]).id, 2, "doppelt angelegtes Postfach aus 1.2.0"); assert.match(plan({ action: "save", values: { ...v, folder: "a,b,c,d,e,f,g,h,i,j,k" } }).body.error, /10 Ordner/);
  assert.equal(plan({ action: "save", values: { ...v, login: "anders" } }, [BOX]).box.id, -1);
  const row = (box) => JSON.parse(run("Mailbox", "Mailbox Row", { Plan: [{ box: { ...BOX, ...box } }], Login: [{ ok: true, statusText: "" }], Access: [{ credentialId: "CR1" }] })[0].row.folderState);
  const kept = row({ folder: "INBOX, Neu", folderState: '{"INBOX":{"since":"2027-01-01","last":"2027-01-02"},"Weg":{"since":"x"}}' }); assert.deepEqual([kept.INBOX.last, Object.keys(kept), !!kept.Neu.since], ["2027-01-02", ["INBOX", "Neu"], true]);
  const seen = run("Mail Intake", "Last Mail", { Start: [{ mailboxId: 1, folder: "Folder: Neu" }, { mailboxId: 1 }, { mailboxId: 9 }], "Read Mailboxes": [{ ...BOX, status: "failed", folderState: JSON.stringify(kept) }, { ...BOX, id: 2 }] }); assert.deepEqual([seen.length, seen[0].id, seen[0].row.status, !!JSON.parse(seen[0].row.folderState).Neu.last, JSON.parse(seen[0].row.folderState).INBOX.last], [1, 1, "ok", true, "2027-01-02"]);
  assert.equal(plan({ action: "remove", mailboxId: "9" }, [BOX]).status, 404);
  const login = (created, r) => run("Mailbox", "Login", { Plan: [{ created }] }, [r])[0];
  assert.deepEqual([login(true, { statusCode: 200, body: { status: "Error", message: "nein" } }).undo, login(false, { statusCode: 200, body: { status: "Error" } }).undo], [true, false]);
  const page = (body) => run("Page", "Plan Request", { Webhook: [{ body }], "Read Contacts": [], "Read Deals": [], "Read Entries": [] })[0];
  assert.equal(page({ action: "mailbox-save", values: v }).call.action, "save"); assert.equal(page({ action: "mailbox-sync", rowId: "1" }).sync, true);
  for (const action of ["mailbox-save", "mailbox-sync", "mailbox-remove"]) assert.equal(page({ action, page: "deals", viewer: { level: "manager" }, values: v, rowId: "1" }).status, 403);
  assert.equal(page({ action: "mailbox-quatsch" }).status, 400);
  // Bearbeiten: dasselbe Postfach über seine id; das gespeicherte Passwort geht nie an einen anderen Server oder Benutzer.
  assert.deepEqual(page({ action: "mailbox-edit-1", values: { folder: "INBOX" } }).call, { action: "save", mailboxId: "1", values: { folder: "INBOX" } });
  assert.equal(page({ action: "mailbox-edit-1", page: "deals", viewer: { level: "manager" }, values: {} }).status, 403);
  const change = (over, id = "1") => plan({ action: "save", mailboxId: id, values: { host: BOX.host, port: String(BOX.port), login: BOX.login, folder: BOX.folder, unknown: "check", ...over } }, [BOX]);
  const saved = change({ folder: "INBOX, Neu", unknown: "ignore", address: "fremd@x.de" });
  assert.deepEqual([saved.edited, saved.box.id, saved.box.address, saved.box.folder, saved.box.unknown, saved.method, "password" in saved.request.data], [true, 1, BOX.address, "INBOX, Neu", "ignore", "PATCH", false]);
  for (const over of [{ host: "imap.fremd.de" }, { login: "anders" }, { port: "143" }]) { assert.match(change(over).body.error, /auch das Passwort/); assert.equal(change({ ...over, password: "neu" }).box.id, 1); }
  assert.equal(change({}, "9").status, 404);
});

test("Ordner: auslesen, vorauswählen, ankreuzen; ohne Zusatzpaket weiter als Text", () => {
  const row = (box, items) => run("Mailbox", "Mailbox Row", { Plan: [{ box: { ...BOX, ...box } }], Login: [{ ok: true, statusText: "" }], Access: [{ credentialId: "CR1" }] }, items)[0].row, paths = (...l) => l.map((path) => ({ path }));
  const fresh = row({ folder: "" }, paths("inbox", "Sent Messages", "Archive", "a,b", "To-do")); assert.deepEqual([fresh.folder, JSON.parse(fresh.folders), Object.keys(JSON.parse(fresh.folderState))], ["INBOX, Sent Messages", ["INBOX", "Sent Messages", "Archive", "To-do"], ["INBOX", "Sent Messages"]]);
  for (const name of ["Gesendete Objekte", "Gesendete Elemente", "[Gmail]/Gesendet", "INBOX.Sent", "Sent Items"]) assert.equal(row({ folder: "" }, paths("INBOX", name)).folder, "INBOX, " + name);
  for (const name of ["Entwürfe", "Nicht gesendet", "Sentinel"]) assert.equal(row({ folder: "" }, paths("INBOX", name)).folder, "INBOX", name);
  assert.equal(row({ folder: "INBOX, Archiv" }, paths("INBOX", "Sent")).folder, "INBOX, Archiv", "eine Auswahl bleibt");
  assert.deepEqual([row({ folder: "" }, [{ error: "Unrecognized node type: n8n-nodes-imap.imap" }]).folder, row({ folders: '["INBOX"]' }, [{}]).folders, row({}, [{ error: "x" }]).folders], ["INBOX", '["INBOX"]', ""], "ohne Paket");
  // Eingebetteter Workflow: gültiges JSON, nur auflisten, nur dieser Zugang; das Paket ist kein Knoten des Plugins.
  const list = node("Mailbox", "List Folders"), inner = JSON.parse(list.parameters.workflowJson.slice(1).replace("{{ $('Access').first().json.credentialId }}", "CR1"));
  assert.deepEqual([list.onError, inner.nodes[1].parameters.operation, inner.nodes[1].credentials.imap.id, /\{\{/.test(JSON.stringify(inner))], ["continueRegularOutput", "loadMailboxList", "CR1", false]);
  assert.ok(!p.workflows.some((w) => w.workflow.nodes.some((n) => n.type.startsWith("n8n-nodes-imap"))));
  const plan = (folder, box = BOX) => run("Mailbox", "Plan", { Start: [{ action: "save", mailboxId: "1", values: { host: BOX.host, port: "993", login: BOX.login, unknown: "check", folder } }], Configuration: [{ n8nApiBaseUrl: "http://n8n/api/v1" }], "Read Mailboxes": [box] })[0];
  assert.deepEqual([plan('["INBOX","Gesendet"]').box.folder, plan("[Gmail]/Gesendet").box.folder, plan(undefined, { ...BOX, folder: "INBOX, X" }).box.folder], ["INBOX, Gesendet", "[Gmail]/Gesendet", "INBOX, X"]);
  assert.match(plan("[]").body.error, /mindestens einen Ordner/);
  assert.equal(run("Mailbox", "Plan", { Start: [{ action: "save", values: { address: "neu@firma.de", host: BOX.host, password: "x" } }], Configuration: [{ n8nApiBaseUrl: "http://n8n/api/v1" }], "Read Mailboxes": [] })[0].box.folder, "", "neu: das CRM wählt vor");
  const sections = (box) => run("Page", "Describe", { Webhook: [{ body: { action: "describe" } }], "Read Contacts": [], "Read Deals": [], "Read Entries": [], "Read Mailboxes": [{ ...BOX, ...box }], "Read MailRuns": [] })[0].body.sections;
  const choice = sections({ folder: "INBOX, Tippfehler", folders: '["Archive","INBOX","Sent"]' }).find((s) => s.id === "mailbox-1").fields[0];
  assert.deepEqual([choice.type, choice.default, choice.options.map((o) => o.label)], ["checks", ["INBOX", "Tippfehler"], ["Posteingang", "Tippfehler (nicht gefunden)", "Archive", "Sent"]]);
  assert.equal(sections({}).find((s) => s.id === "mailbox-1").fields[0].type, "text"); assert.ok(!sections({}).find((s) => s.id === "mailbox").fields.some((f) => f.name === "folder"));
});

test("Einrichtungsseite: Zustände der Postfächer und Läufe, nie Zugangsdaten", () => {
  const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
  const show = (boxes, runs) => run("Page", "Describe", { Webhook: [{ body: { action: "describe" } }], "Read Contacts": [], "Read Deals": [], "Read Entries": [], "Read Mailboxes": boxes, "Read MailRuns": runs })[0].body;
  assert.deepEqual(show([], []).sections.map((s) => s.id), ["users", "agents", "mail", "ai", "mailbox", "sync"]);
  const s = show([{ ...BOX, createdAt: ago(48), lastMailAt: ago(1) }, { ...BOX, id: 2, address: "b@firma.de", folder: "INBOX, Sennt", createdAt: ago(90), lastMailAt: ago(1), folderState: JSON.stringify({ INBOX: { since: ago(90), last: ago(1) }, Sennt: { since: ago(90) }, Neu: { since: ago(2) } }) }, { ...BOX, id: 3, address: "c@firma.de", status: "failed", statusText: "Anmeldung fehlgeschlagen", createdAt: ago(48) }, { ...BOX, id: 4, address: "d@firma.de", createdAt: ago(1) }],
    [{ id: 1, startedAt: ago(30), finishedAt: ago(30), read: 5, logged: 2 }, { id: 2, startedAt: ago(5), finishedAt: "" }, { id: 3, startedAt: ago(0.1), finishedAt: "" }, { id: 4, startedAt: ago(40), finishedAt: ago(40), failed: 1, waiting: 2 }]);
  const rows = (id) => s.sections.find((x) => x.id === id).rows;
  assert.deepEqual(rows("mailboxes").map((r) => r.status), ["Prüfen", "Gestört", "Verbunden", "Verbunden"]); assert.equal(rows("mailboxes")[0].note, "Noch nichts gelesen aus „Sennt“. Stimmt der Name?"); assert.equal(s.status.tone, "warn");
  assert.deepEqual(rows("runs").map((r) => r.status), ["Läuft", "Abgebrochen", "Fertig", "Teilweise"]); assert.equal(rows("runs")[3].note, "1 E-Mail wird erneut versucht · 2 E-Mails folgen in einem späteren Lauf");
  assert.ok(!/CR1|RD1/.test(JSON.stringify(s)));
  const form = s.sections.find((x) => x.id === "mailbox-2"); assert.deepEqual([form.title, form.submit.action, form.collapsed], ["b@firma.de bearbeiten", "mailbox-edit-2", true]);
  assert.deepEqual(Object.fromEntries(form.fields.map((f) => [f.name, f.default])), { folder: "INBOX, Sennt", unknown: "check", history: "0", host: BOX.host, port: String(BOX.port), login: BOX.login, password: undefined });
  assert.ok(rows("mailboxes").every((r) => r.form.section === "mailbox-" + r.id && s.sections.some((x) => x.id === r.form.section)));
  const many = show(Array.from({ length: 20 }, (_, i) => ({ ...BOX, id: i + 1, address: "p" + i + "@firma.de" })), [{ id: 1, startedAt: ago(30), finishedAt: ago(30) }]).sections;
  assert.equal(many.length, 12, "Das Portal zeigt höchstens 12 Abschnitte"); assert.match(many.find((x) => x.id === "mailbox").text, /ohne eigenen Knopf/); assert.equal(many.find((x) => x.id === "mailboxes").rows.filter((r) => r.form).length, 4);
});

// Takt, Tageslimit, Kosten und nächtliches Aufräumen.
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const gate = (trigger, { mode, daily, used = 0, waiting = 1, boxes = [BOX], runs = [], start = {} } = {}) => run("Mail Sync", "Gate", { Configuration: [{ dailyCalls: 40, maxRunMinutes: 60 }], [trigger]: [start], "Read Mailboxes": boxes, "Read MailRuns": runs, "Read Settings": mode ? [{ id: 1, mode, dailyCalls: daily ?? 40 }] : [{}], "Read Usage": [{ id: 1, day: TODAY, calls: used }, { id: 2, day: "2027-01-03", calls: 999 }], "Read Waiting": Array.from({ length: waiting }, (_, i) => ({ id: i + 1 })) })[0];

test("Takt: nachts, stündlich, sofort; ohne neue E-Mails, bei laufendem Abgleich oder erreichtem Limit kein Lauf", () => {
  assert.deepEqual(gate("Every Night"), { kind: "night", mode: "night", left: 40, check: true, boxes: [1] }, "Voreinstellung nachts");
  assert.equal(gate("Every Hour"), undefined); assert.deepEqual([gate("Every Hour", { mode: "hour" }).kind, gate("Every Hour", { mode: "now" }).check, gate("Every Hour", { mode: "hour", waiting: 0 })], ["hour", false, undefined]);
  const live = { start: { live: true } }; assert.deepEqual([gate("Start", live), gate("Start", { ...live, mode: "hour" }), gate("Start", { ...live, mode: "now" }).kind], [undefined, undefined, "live"]);
  assert.deepEqual([gate("Start", { start: { more: true } }).kind, gate("Start").kind, gate("Start").check], ["more", "manual", true]);
  assert.equal(gate("Start", { ...live, mode: "now", daily: 100, used: 99 }).left, 1); assert.equal(gate("Start", { ...live, mode: "now", used: 40 }), undefined); assert.equal(gate("Every Night", { used: 60 }).left, 0, "nachts trotzdem Postfächer prüfen");
  for (const boxes of [[], [{}]]) assert.equal(gate("Every Night", { boxes }), undefined);
  assert.equal(gate("Every Night", { runs: [{ id: 1, startedAt: ago(5), finishedAt: "" }] }), undefined); assert.ok(gate("Every Night", { runs: [{ id: 1, startedAt: ago(90), finishedAt: "" }] }), "abgebrochener Lauf blockiert nicht");
  const intake = (mode, status) => run("Mail Intake", "Live", { "Read Settings": [mode ? { id: 1, mode } : {}], "Sort Mails": [{ row: { status } }] })[0]; assert.deepEqual([intake("now", "pending"), intake("now", "ignored").write, intake("hour", "pending").write, intake("", "pending").write], [{ write: true, live: true }, false, false, false]);
  const limited = sync([row(1), row(2, { sender: "max.klein@gmail.com" })], () => ({}), { cfg: { left: 1 } }); assert.deepEqual([limited.plan.calls.length, limited.plan.waiting], [1, 1], "Tageslimit gilt im Lauf");
  const more = (g, r, rest, closed = []) => run("Mail Sync", "More", { Gate: [g], "Run Result": [{ row: r }], "Plan Reviews": [{ closed }] }, rest)[0].write, one = [{ id: 1, attempts: 0 }];
  assert.deepEqual([more({ mode: "now", left: 9 }, { calls: 1, waiting: 0 }, one), more({ mode: "hour", left: 9 }, { calls: 1, waiting: 0 }, one), more({ mode: "night", left: 90 }, { calls: 40, waiting: 5 }, one), more({ mode: "now", left: 1 }, { calls: 1, waiting: 0 }, one), more({ mode: "now", left: 9 }, { calls: 0, waiting: 0 }, one), more({ mode: "now", left: 9 }, { calls: 1, waiting: 0 }, [{ id: 1, attempts: 1 }]), more({ mode: "now", left: 9 }, { calls: 1, waiting: 0 }, [{}])], [true, false, true, false, false, false, false], "weiter nur mit Arbeit, Fortschritt und Limit");
});

const entry = (id, over = {}) => ({ id, dealId: 10, kind: "E-Mail", text: "Text " + id, date: "2027-01-03", author: "E-Mail-Abgleich", source: "E-Mail vom 03.01.2027 von Erika: „B" + id + "“", answer: "", mailId: "m" + id, createdAt: ago(600), ...over });
const tidy = (entries, answer, { mode = "now", kind = "night", left = 40 } = {}) => {
  const nodes = { Gate: [{ kind, mode, left }], Configuration: [CFG], "Plan Reviews": [{ calls: [] }], "Read Contacts": CONTACTS, "Read Deals": DEALS, "Read Entries Again": entries };
  const plan = run("Mail Sync", "Plan Tidy", nodes)[0], inputs = plan.calls.map((c) => JSON.parse(c.request.input));
  return { plan, inputs, out: run("Mail Sync", "Apply Tidy", { ...nodes, "Plan Tidy": [plan], "Tidy Entries": plan.calls.map((c, i) => ({ ref: c.ref, data: { merged: [], answers: [], ...answer?.(inputs[i]) }, usage: { inputTokens: 100, outputTokens: 10 }, costUsd: 0.0001 })) })[0] };
};

test("Aufräumen: fasst nur eigene Einträge vom Vortag zusammen, der jüngste behält Quelle und Kennung", () => {
  const entries = [entry(1, { text: "Termin 5.1. vorgeschlagen.\nNächster Schritt vorher: Nachfassen" }), entry(2, { text: "Kunde kann am 5.1. nicht." }), entry(3, { text: "Termin 12.1. um 10 Uhr steht.\nNächster Schritt vorher: Antwort abwarten" }), entry(4, { author: "Erik" }), entry(5, { author: "Bernd" }), entry(6, { date: "2027-01-02" }), entry(7, { dealId: 12 })];
  const { inputs, out } = tidy(entries, () => ({ merged: [{ entries: [3, 1, 2], text: "Termin am 12.1. um 10:00 vereinbart. https://x.de/y" }] }));
  assert.deepEqual([inputs.length, inputs[0].eintraege.map((e) => e.text)], [1, ["Termin 5.1. vorgeschlagen.", "Kunde kann am 5.1. nicht.", "Termin 12.1. um 10 Uhr steht."]], "ein einzelner Eintrag kostet nichts");
  assert.deepEqual(out.saves.map((x) => [x.id, x.row.text, x.row.source, x.row.dealId, "mailId" in x.row]), [[3, "Termin am 12.1. um 10:00 vereinbart. [Link]\nNächster Schritt vorher: Nachfassen", "3 E-Mails vom 03.01.2027, zuletzt von Erika: „B3“", 10, false]]);
  assert.deepEqual(out.removes, [1, 2]); assert.deepEqual(out.stats, { tokens: 110, cost: 0.0001, unpriced: 0, calls: 1 });
  for (const bad of [{ entries: [1, 2], text: "Termin am 19.1." }, { entries: [1], text: "Allein." }, { entries: [1, 9], text: "Fremd." }, { entries: [1, 2], text: " " }, null]) assert.deepEqual(tidy(entries, () => ({ merged: [bad] })).out.removes, [], "im Zweifel nichts ändern");
  assert.deepEqual(tidy(entries, () => ({ merged: [{ entries: [1, 2], text: "Eins." }, { entries: [2, 3], text: "Zwei." }] })).out.removes, [1], "kein Eintrag zweimal");
  for (const off of [{ mode: "night" }, { kind: "live" }, { kind: "manual" }, { left: 0 }]) assert.equal(tidy(entries, null, off).plan.calls.length, 0);
});

test("Aufräumen: schließt eigene Fragen nur mit neuer Antwort im Verlauf", () => {
  const q = entry(1, { kind: "Frage", text: "Wer leitet?", date: "2027-01-01" }), later = entry(2, { author: "Erik", kind: "Telefonat", text: "Erika leitet." });
  const { inputs, out } = tidy([q, later], () => ({ answers: [{ question: 1, text: "Erika leitet." }, { question: 7, text: "x" }] }), { mode: "night" });
  assert.deepEqual([inputs[0].fragen.map((f) => f.text), inputs[0].verlauf.map((v) => v.text)], [["Wer leitet?"], ["Erika leitet."]]);
  assert.deepEqual(out.saves.map((x) => [x.id, x.row.text, x.row.answer, x.row.answeredBy]), [[1, "Wer leitet?", "Erika leitet.", "E-Mail-Abgleich"]]); assert.deepEqual(out.removes, []);
  for (const l of [[q], [{ ...q, author: "Erik" }, later], [{ ...q, answer: "Ja" }, later], [q, { ...later, date: "2027-01-01", createdAt: ago(3000) }]]) assert.equal(tidy(l).plan.calls.length, 0);
});

test("Kosten: je Lauf und Tag gezählt, unbekannter Preis nie als kostenlos; Einstellung nur auf der Einrichtungsseite", () => {
  const result = run("Mail Sync", "Run Result", { Gate: [{ kind: "live" }], "Apply Reviews": [{ stats: { read: 1, logged: 1, created: 0, failed: 0, waiting: 0, calls: 2, tokens: 500, cost: 0.0002, unpriced: 1 } }], "Apply Tidy": [{ removes: [4], stats: { calls: 1, tokens: 100, cost: 0.0001, unpriced: 0 } }], "Read MailRuns": [], "Read Mails": [], "Start Run": [{ id: 7, startedAt: ago(1) }] })[0];
  assert.deepEqual([result.id, result.row.calls, result.row.tokens, result.row.cost, result.row.unpriced, result.row.tidied], [7, 3, 600, 0.0003, 1, 1]);
  const usage = (old) => run("Mail Sync", "Usage Row", { Gate: [{ kind: "live" }], "Run Result": [result] }, old)[0]; assert.deepEqual(usage([{ id: 3, day: TODAY, calls: 5, tokens: 10, cost: 0.001, unpriced: null }]), { id: 3, row: { kind: "day", day: TODAY, calls: 8, tokens: 610, cost: 0.0013, unpriced: 1 } }); assert.equal(usage([{ id: 3, day: "2027-01-03", calls: 5 }]).id, -1);
  assert.deepEqual(sync([row(1)], () => ({})).out.stats.unpriced, 1, "älterer Kern ohne Preis");
  const show = (usageRows, settings = {}, runs = [{ id: 1, startedAt: ago(9), finishedAt: ago(8), calls: 2, cost: 0.00031, unpriced: 0, tidied: 2 }]) => run("Page", "Describe", { Webhook: [{ body: { action: "describe" } }], "Read Contacts": [], "Read Deals": [], "Read Entries": [], "Read Mailboxes": [BOX], "Read MailRuns": runs, "Read Settings": [settings], "Read Usage": usageRows })[0].body.sections;
  const s = show([{ id: 1, day: TODAY, calls: 40, tokens: 9, cost: 0.02, unpriced: 0 }, { id: 2, day: "2026-12-31", calls: 60, cost: 0.03, unpriced: 0 }], { id: 1, mode: "now", dailyCalls: 40 }), runs = s.find((x) => x.id === "runs"), form = s.find((x) => x.id === "sync");
  assert.equal(runs.text, "Diesen Monat: 0,02 $ · 40 Modellaufrufe. Heute: 40 von höchstens 40. Tageslimit erreicht, weiter geht es nach Mitternacht."); assert.deepEqual([runs.rows[0].cells.cost, runs.rows[0].note], ["0,0003 $", "2 Einträge zusammengefasst"]);
  assert.deepEqual(form.fields.map((x) => [x.name, x.default]), [["brief", "on"], ["drafts", "on"], ["style", undefined], ["mode", "now"], ["dailyCalls", "40"]]); assert.equal(form.fields[4].options[1].label, "100 Aufrufe (rund 0,05 $)"); const ai = s.find((x) => x.id === "ai"); assert.match(ai.body, /Lage nachts, „Heute dran“ an, E-Mails sofort, höchstens 40 Aufrufe/); assert.deepEqual([ai.form.section, s.find((x) => x.id === "mail").form.section], ["sync", "mailbox"]);
  assert.match(show([{ id: 1, day: TODAY, calls: 3, cost: 0, unpriced: 3 }]).find((x) => x.id === "runs").text, /Kosten unbekannt/); assert.match(show([{ id: 1, day: TODAY, calls: 3, cost: 0.0004, unpriced: 0 }]).find((x) => x.id === "runs").text, /unter 0,01 \$/); assert.equal(show([], {}, [{ id: 1, startedAt: ago(9), finishedAt: ago(8), calls: 2, cost: null }]).find((x) => x.id === "runs").rows[0].cells.cost, "–");
  const page = (body, settings = []) => run("Page", "Plan Request", { Webhook: [{ body }], "Read Contacts": [], "Read Deals": [], "Read Entries": [], "Read Settings": settings })[0], values = { mode: "hour", dailyCalls: "100", brief: "off" };
  assert.deepEqual(page({ action: "mailbox-settings", values }, [{ id: 4 }]).settings, { id: 4, row: { kind: "settings", mode: "hour", dailyCalls: 100, brief: "off", drafts: "", style: "" } }, "ein älteres Portal kennt die neuen Felder nicht");
  assert.deepEqual(page({ action: "mailbox-settings", values: { ...values, drafts: "on", style: " Per Du. " } }, [{ id: 4 }]).settings.row.style, "Per Du."); assert.equal(page({ action: "mailbox-settings", values }, [{ id: 4, drafts: "off", style: "Alt" }]).settings.row.style, "Alt"); assert.equal(page({ action: "mailbox-settings", values: { ...values, drafts: "x" } }).status, 400); assert.equal(page({ action: "mailbox-settings", values }).settings.id, -1);
  assert.equal(page({ action: "mailbox-settings", page: "deals", viewer: { level: "manager" }, values }).status, 403); for (const bad of [{ mode: "immer" }, { brief: "vielleicht" }, { dailyCalls: "0" }, { dailyCalls: "x" }]) assert.equal(page({ action: "mailbox-settings", values: { ...values, ...bad } }).status, 400);
});

test("Einstellung und Verbrauch liegen in MailRuns: kein Lauf, nie als alt gelöscht, keine neue Tabelle", () => {
  const extra = [{ id: 1, kind: "settings", mode: "now", dailyCalls: 40, startedAt: null, finishedAt: null }, { id: 2, kind: "day", day: "2025-01-01", calls: 5, startedAt: null, finishedAt: null }];
  assert.equal(gate("Every Night", { runs: extra }).kind, "night"); assert.equal(run("Mail Sync", "First In Line", { "Start Run": [{ id: 9 }], Configuration: [{ maxRunMinutes: 60 }] }, extra)[0].write, true);
  const old = run("Mail Sync", "Outdated", { Configuration: [{ keepDays: 30 }], "Read Mails": [], "Read MailRuns": [...extra, { id: 3, startedAt: ago(60 * 24 * 40), finishedAt: "x" }, ...Array.from({ length: 202 }, (_, i) => ({ id: 10 + i, startedAt: ago(500 - i), finishedAt: "x" }))] }).map((x) => x.run).filter((x) => x > 0);
  assert.deepEqual(old, [3, 10, 11]); assert.deepEqual(p.tables.map((t) => t.key), ["Contacts", "Deals", "Entries", "Mailboxes", "Mails", "MailRuns"]);
});

// Lage je Unternehmen: nur bei Änderungen fragen, Antworten prüfen, Stand anzeigen.
const LOG = [{ id: 1, dealId: 10, kind: "E-Mail", text: "Angebot über 1.800 € am 18.12.2026 an erika@beispiel.de verschickt, Tel. +49 30 123-4567 oder 030 1234567.", date: "2026-12-18", author: "Erik", source: "E-Mail von erika@beispiel.de", answer: "" }, { id: 2, dealId: 10, kind: "Frage", text: "Wer entscheidet?", date: "2026-12-19", author: "Bea", source: "", answer: "" }, { id: 3, dealId: 11, kind: "Notiz", text: "Vortrag gehalten.", date: "2026-05-02", author: "Erik", source: "", answer: "" }];
const brief = (answer, { contacts = CONTACTS, deals = DEALS, entries = LOG, boxes = [BOX], set = {}, used = 0 } = {}) => {
  const nodes = { Configuration: [{ dailyCalls: 40, maxCalls: 40 }], "Read Contacts": contacts, "Read Deals": deals, "Read Entries": entries, "Read Mailboxes": boxes, "Read Settings": [set], "Read Usage": [{ id: 1, day: TODAY, calls: used }] };
  const plan = run("Briefs", "Plan Briefs", nodes)[0]; if (!answer) return plan;
  const answers = plan.calls.map((c) => { const d = answer(JSON.parse(c.request.input)); return d && { ref: c.request.ref, data: d, usage: { inputTokens: 100, outputTokens: 20 }, costUsd: 0.0001 }; }).filter(Boolean);
  return run("Briefs", "Apply Briefs", { "Plan Briefs": [plan], "Write Briefs": answers.length ? answers : [{ error: "Modell nicht erreichbar" }] })[0];
};

test("Lage: fragt nur, wo sich etwas geändert hat, laufende zuerst, ohne Adressen und Telefonnummern", () => {
  const { calls } = brief(); assert.deepEqual(calls.map((c) => c.id), [1, 2], "Coaching läuft, hat aber keinen Eintrag: steht hinten");
  assert.doesNotMatch(calls.map((c) => c.request.input).join(), /@|\+49/); assert.match(calls[0].request.input, /1\.800 € am 18\.12\.2026 an \[E-Mail-Adresse\] verschickt, Tel\. \[Telefonnummer\] oder \[Telefonnummer\]\./); assert.match(calls[0].request.input, /Wer entscheidet/); assert.match(calls[0].request.input, /08\.01\.2027/);
  const done = CONTACTS.map((c) => ({ ...c, briefKey: calls.find((x) => x.id === c.id).key }));
  assert.equal(brief(null, { contacts: done }).calls.length, 0, "nichts Neues, kein Aufruf");
  assert.deepEqual(brief(null, { contacts: done, entries: [...LOG, { ...LOG[0], id: 9, text: "Zusage." }] }).calls.map((c) => c.id), [1]);
  assert.deepEqual(brief(null, { contacts: done, deals: DEALS.map((d) => d.id === 10 ? { ...d, nextStep: "Anrufen" } : d) }).calls.map((c) => c.id), [1]);
  assert.equal(brief(null, { contacts: done.map((c) => ({ ...c, phone: "neu" })) }).calls.length, 0);
  assert.equal(brief(null, { deals: DEALS.map((d) => ({ ...d, stage: "Bezahlt" })), entries: [LOG[2]] }).calls.length, 0, "ein einzelner alter Eintrag ergibt keine Lage");
});
test("Lage: aus ohne Postfach oder auf Wunsch, höchstens das halbe Tageslimit", () => {
  assert.equal(brief(null, { boxes: [] }).calls.length, 0); assert.equal(brief(null, { boxes: [], set: { id: 1, brief: "on" } }).calls.length, 2); assert.equal(brief(null, { set: { id: 1, brief: "off" } }).calls.length, 0);
  assert.deepEqual([brief(null, { set: { id: 1, dailyCalls: 2 } }).calls.length, brief(null, { set: { id: 1, dailyCalls: 2 } }).waiting, brief(null, { used: 39 }).calls.length, brief(null, { used: 40 }).calls.length], [1, 1, 1, 0]);
});
test("Lage: erfundene Zahlen verwerfen, Vorschlag nur ohne nächsten Schritt, Fehler in der nächsten Nacht erneut", () => {
  const a = brief((i) => ({ lage: i.kunde === "Beispiel GmbH" ? "Angebot über 1.800 € vom 18.12.2026 liegt vor, nachfassen bis 8.1.2027. https://x.de" : "Es geht um 77 Termine.", vorschlag: "Termin vereinbaren." }));
  assert.deepEqual(a.saves.map((s) => [s.id, s.row.brief, s.row.briefAt]), [[1, "Angebot über 1.800 € vom 18.12.2026 liegt vor, nachfassen bis 8.1.2027.", TODAY], [2, "", TODAY]]); assert.ok(a.saves.every((s) => s.row.briefKey));
  assert.deepEqual(a.usage, { kind: "day", day: TODAY, calls: 2, tokens: 240, cost: 0.0002, unpriced: 0 });
  assert.equal(brief(() => ({ lage: "Coaching angefragt.", vorschlag: "Termin vereinbaren." })).saves[1].row.brief, "Coaching angefragt.\nVorschlag: Termin vereinbaren.");
  assert.deepEqual(brief(() => null).saves, []);
});
test("Lage: steht oben in der Akte, mit Stand; veraltet wird gesagt, ausgeschaltet verschwindet sie", () => {
  const [c1] = brief().calls, page = (entries, set = {}, item = "1", contacts = [{ ...CONTACTS[0], brief: "Angebot liegt vor.", briefKey: c1.key, briefAt: "2027-01-03" }, CONTACTS[1]]) => run("Page", "Describe", { Webhook: [{ body: { action: "describe", page: "companies", item, viewer: { level: "reader" } } }], "Read Contacts": contacts, "Read Deals": DEALS, "Read Entries": entries, "Read Mailboxes": [BOX], "Read Settings": [set] })[0].body.sections[0];
  assert.deepEqual([page(LOG).id, page(LOG).body, page(LOG).text], ["brief", "Angebot liegt vor.", "KI-Zusammenfassung vom 03.01.2027"]);
  assert.match(page([...LOG, { ...LOG[0], id: 9 }]).text, /seitdem gab es Neues/); assert.notEqual(page(LOG, { id: 1, brief: "off" }).id, "brief");
});

// LinkedIn-Benachrichtigungen: aufgebaut wie die echten, Personen und Kennungen erfunden.
const LI_COMMENT = (name = "Erika Muster", text = "Bei uns scheitert es an „Zuständigkeiten“.") => mail({ from: "LinkedIn <messages-noreply@linkedin.com>", subject: name + " commented on your post.", textPlain: name + " commented on your post.\n\n„" + text + "“\n\nMein Beitrag über Teams\nAnzeigen: https://www.linkedin.com/comm/feed/update/urn%3Ali%3Aactivity%3A7000000000000000001?commentUrn=urn%3Ali%3Acomment%3A%28activity%3A7000000000000000001%2C7000000000000000002%29&midToken=GEHEIM&otpToken=GEHEIM\n\nDiese E-Mail ist an Erik gerichtet." }, { "list-unsubscribe": "<x>" });
const LI_MESSAGE = (name = "Erika Muster") => mail({ from: name + " via LinkedIn <messaging-digest-noreply@linkedin.com>", subject: "🎤 " + name + " hat Ihnen eine Nachricht gesendet", textPlain: "1 neue Nachricht für Sie\n\n" + name + "\n(https://de.linkedin.com/in/erika-m)\n\nNachricht ansehen: https://www.linkedin.com/comm/messaging/thread/2-ABCdef123==?midToken=GEHEIM" });

test("LinkedIn: erkennt Kommentar und Nachricht, nur von Personen aus dem CRM, ohne Anmelde-Kennungen", () => {
  const [c] = intake([LI_COMMENT()]); assert.deepEqual([c.status, c.sender, c.senderName, c.subject, c.text], ["pending", "linkedin", "Erika Muster", "Kommentar", "Bei uns scheitert es an „Zuständigkeiten“."]);
  assert.deepEqual(JSON.parse(c.participants), [{ url: "https://www.linkedin.com/feed/update/urn:li:activity:7000000000000000001?commentUrn=urn%3Ali%3Acomment%3A%28activity%3A7000000000000000001%2C7000000000000000002%29", profile: "" }]);
  const [m] = intake([LI_MESSAGE()]); assert.deepEqual([m.status, m.senderName, m.subject, m.text], ["pending", "Erika Muster", "Nachricht", ""]);
  assert.deepEqual(JSON.parse(m.participants), [{ url: "https://www.linkedin.com/messaging/thread/2-ABCdef123==/", profile: "https://www.linkedin.com/in/erika-m" }]);
  assert.doesNotMatch(JSON.stringify([c, m]), /GEHEIM|gerichtet/);
  const [x] = intake([LI_COMMENT("Fremde Person")]); assert.deepEqual([x.status, x.result, x.senderName, x.text, x.participants], ["ignored", "LinkedIn: niemand aus dem CRM", "", "", "[]"]);
  const other = (over, meta) => intake([{ ...LI_COMMENT(), ...over, metadata: { ...LI_COMMENT().metadata, ...meta } }])[0];
  assert.equal(other({ subject: "Erika Muster hat auf diesen Beitrag reagiert: Etwas" }).status, "ignored", "fremde Beiträge"); assert.equal(other({ from: "x <messages-noreply@linkedin.com.boese.example>" }).sender, "", "nachgemachter Absender");
  assert.equal(other({}, { "authentication-results": "mx; dmarc=fail" }).result, "Absender nicht vertrauenswürdig");
  assert.equal(intake([LI_COMMENT()], { boxes: [{ ...BOX, unknown: "ignore" }] })[0].status, "pending", "gilt als bekannt, nicht als Unbekannter");
  // Nur HTML: Text aus dem Fließtext, Adresse aus dem Verweis.
  const html = intake([{ ...LI_COMMENT(), textPlain: "", textHtml: '<p>Erika Muster commented on your post.</p><p>„Kurz &amp; gut“</p><a href="https://www.linkedin.com/comm/feed/update/urn%3Ali%3Aactivity%3A7000000000000000001?midToken=GEHEIM">Anzeigen</a>' }])[0];
  assert.deepEqual([html.text, JSON.parse(html.participants)[0].url], ["Kurz & gut", "https://www.linkedin.com/feed/update/urn:li:activity:7000000000000000001/"]);
});

test("LinkedIn: Eintrag ohne Sprachmodell beim laufenden Vorgang, sonst keiner; gleiche Namen werden gefragt", () => {
  const read = (m, id = 1, contacts) => ({ ...intake([m], { contacts })[0], id });
  let { plan, out } = sync([read(LI_COMMENT())]); assert.deepEqual([plan.calls.length, plan.waiting, out.stats.logged, out.stats.failed], [0, 0, 1, 0]);
  assert.deepEqual(out.entries.map((e) => [e.dealId, e.row.kind, e.row.text, e.row.author]), [[10, "LinkedIn", 'Kommentar zu deinem Beitrag: „Bei uns scheitert es an "Zuständigkeiten".“', "E-Mail-Abgleich"]]); assert.match(out.entries[0].row.source, /^LinkedIn Kommentar: https:\/\/www\.linkedin\.com\/feed\/update\/\S+%29$/);
  assert.deepEqual([out.deals, out.mails.map((m) => [m.status, m.text, m.senderName, m.participants])], [[], [["done", "", "", "[]"]]], "nächster Schritt bleibt, Inhalt gelöscht");
  ({ out } = sync([read(LI_MESSAGE())])); assert.deepEqual([out.contacts.map((c) => [c.id, c.row.linkedin, c.row.email]), out.entries[0].row.text], [[[1, "https://www.linkedin.com/in/erika-m", "erika@beispiel.de"]], "Nachricht an dich."], "Profil ergänzt");
  // Kein laufender Vorgang: nichts eintragen, Inhalt löschen. Kennenlernen ist Sache des Plugins LinkedIn.
  ({ out } = sync([read(LI_COMMENT()), { ...read(LI_MESSAGE(), 2) }], null, { deals: DEALS.filter((d) => d.id === 11) }));
  assert.deepEqual([out.deals, out.entries, out.contacts, out.mails.map((m) => [m.status, m.result, m.text, m.participants])], [[], [], [], [["ignored", "LinkedIn: kein laufender Vorgang", "", "[]"], ["ignored", "LinkedIn: kein laufender Vorgang", "", "[]"]]]);
  // Zusammen mit einer normalen E-Mail: beide werden verarbeitet.
  ({ plan, out } = sync([read(LI_COMMENT(), 1), row(2)], () => ({ entries: [E({ deal: 10 })] }))); assert.deepEqual([plan.calls.length, out.entries.map((e) => e.row.kind).sort(), out.mails.length], [1, ["E-Mail", "LinkedIn"], 2]);
  const twins = [...CONTACTS, { id: 9, name: "Erika Muster", company: "Andere AG", email: "", linkedin: "" }], nodes = (contacts, m) => { const N = { Gate: [{ left: 40 }], Configuration: [CFG], "Read Mailboxes": [BOX], "Read Mails": [read(m, 1, contacts)], "Read Contacts": contacts, "Read Deals": DEALS, "Read Entries": [] }, pl = run("Mail Sync", "Plan Reviews", N)[0]; return run("Mail Sync", "Apply Reviews", { ...N, "Plan Reviews": [pl] })[0]; };
  const q = nodes(twins, LI_COMMENT()).entries[0]; assert.equal(q.row.kind, "Frage"); assert.match(q.row.text, /Beispiel GmbH · Erika Muster; Andere AG · Erika Muster\)\. Wer war es\?$/);
  assert.equal(nodes(twins.map((c) => c.id === 1 ? { ...c, linkedin: "https://www.linkedin.com/in/erika-m" } : c), LI_MESSAGE()).entries[0].row.kind, "LinkedIn", "Profil entscheidet");
});

// Original-E-Mail: Der eingebettete Abgleich („Match“) läuft hier mit; den IMAP-Knoten ersetzt `list`.
const MAIL_ID = "ziel@dmi.example", ASK = { mailId: MAIL_ID, days: ["2026-12-09"], partner: "@beispiel.de", daysAround: 2, maxMails: 500, maxTextChars: 60000 };
const planned = (name, ask = ASK, boxes = [{ ...BOX, folder: "INBOX, Gesendet", folders: '["INBOX","Erledigt","Gesendet"]' }]) => run("Mail View", name, { Configuration: [ask], "Read Mailboxes": boxes });
const matched = (x, list) => new Function("$input", JSON.parse(x.workflow).nodes.find((n) => n.name === "Match").parameters.jsCode)({ all: () => list.map((json) => ({ json })) })[0].json;
const find = (name, plan, tried, got) => { const $ = (n) => ({ all: () => (n === plan ? tried : []).map((json) => ({ json })) }); return new Function("$input", "$", node("Mail View", name).parameters.jsCode)({ all: () => got }, $)[0].json; };

test("Original-E-Mail: sucht in allen Ordnern rund um den Tag, sonst beim Kunden; nur die genaue Kennung zählt", () => {
  const [a] = planned("Plan Search"), [folders, list] = ["Folders", "List"].map((n) => JSON.parse(a.workflow).nodes.find((x) => x.name === n).parameters);
  assert.match(folders.jsCode, /\["INBOX","Gesendet","Erledigt"\]/, "ausgewählte Ordner zuerst, dann alle übrigen");
  assert.deepEqual([list.operation, list.includeParts, list.emailSearchFilters, list.emailDateRange], ["getEmailsList", [], {}, { since: "2026-12-07T12:00:00.000Z", before: "2026-12-12T12:00:00.000Z" }], "nur Kopfdaten");
  assert.deepEqual(planned("Plan Search", { ...ASK, days: ["2026-12-26", "2026-08-26"] }).map((x) => JSON.parse(x.workflow).nodes.find((n) => n.name === "List").parameters.emailDateRange.since.slice(0, 10)), ["2026-12-24", "2026-08-24"], "jeder bekannte Tag");
  assert.deepEqual(planned("Plan Wider Search").map((x) => JSON.parse(x.workflow).nodes.find((n) => n.name === "List").parameters.emailSearchFilters), [{ from: "@beispiel.de" }, { to: "@beispiel.de" }]);
  assert.deepEqual([planned("Plan Wider Search", { ...ASK, partner: "" }), planned("Plan Search", { ...ASK, days: ["", "kaputt"] }), planned("Plan Search", ASK, [{ ...BOX, credentialId: "" }])], [[{ write: false }], [{ write: false }], [{ write: false }]]);
  const m = (id, uid = 7) => ({ uid, mailboxPath: "Erledigt", envelope: { messageId: id, subject: "geheim" } });
  assert.deepEqual(matched(a, [m("<fremd@x>", 1), { error: "Ordner fehlt" }, m("<" + MAIL_ID + ">")]), { uid: 7, folder: "Erledigt" }, "nichts Fremdes verlässt die Suche");
  assert.deepEqual([matched(a, [m("<x" + MAIL_ID + ">")]), matched(a, [{}]), matched(a, [{ error: "x" }]), matched(a, [{ folder: "INBOX" }, { folder: "Erledigt" }])], [{ failed: false }, { failed: false }, { failed: true }, { failed: true }], "ohne Verbindung gibt n8n die Ordner zurück");
  // Kennungen stammen aus fremden E-Mails: Sie dürfen den eingebetteten Code nicht verlassen.
  const [evil] = planned("Plan Search", { ...ASK, mailId: '");throw(1);("' }); assert.deepEqual(matched(evil, [m("<a@b>")]), { failed: false });
  assert.ok(wf("Mail View").nodes.filter((n) => n.type.endsWith("executeWorkflow")).every((n) => n.onError === "continueRegularOutput")); assert.equal(wf("Mail View").settings.saveDataSuccessExecution, "none");
});

test("Original-E-Mail: richtiges Postfach auch nach gescheiterten Aufrufen; gelöscht ist nicht dasselbe wie nicht erreichbar", () => {
  const boxes = ["a", "b", "c"].map((x) => ({ address: x + "@firma.de", credentialId: "CR" + x }));
  const hit = find("Find Mail", "Plan Search", boxes, [{ json: { error: "Anmeldung" }, pairedItem: { item: 0 } }, { json: { uid: 7, folder: "Erledigt" }, pairedItem: { item: 2 } }]);
  assert.deepEqual([hit.write, hit.address, hit.folder], [true, "c@firma.de", "Erledigt"]); const get = JSON.parse(hit.workflow).nodes[1];
  assert.deepEqual([get.credentials.imap.id, get.parameters.mailboxPath.value, get.parameters.emailSearchFilters.uid, get.parameters.limit], ["CRc", "Erledigt", "7", 1]);
  assert.deepEqual(find("Find Wider", "Plan Wider Search", boxes, [{ json: { failed: false } }]), { write: false, tried: 3, failed: 2 });
  const lost = (...x) => { const $ = (n) => { const r = { "Find Mail": x[0], "Find Wider": x[1] }[n]; return { isExecuted: !!r, first: () => ({ json: r }) }; }; return new Function("$", node("Mail View", "Not Found").parameters.jsCode)($)[0].json; };
  assert.equal(lost({ tried: 2, failed: 2 }, { tried: 4, failed: 4 }).status, 502); assert.match(lost({ tried: 2, failed: 2 }).body.error, /n8n-nodes-imap/);
  assert.equal(lost({ tried: 2, failed: 0 }, { tried: 4, failed: 0 }).body.error, "Diese E-Mail liegt in keinem verbundenen Postfach mehr. Wahrscheinlich wurde sie gelöscht."); assert.match(lost({ tried: 2, failed: 1 }).body.error, /nicht erreichbar/);
});

test("Original-E-Mail: reiner Text mit Kopfdaten, auch aus HTML; eine andere E-Mail wird nie gezeigt", () => {
  const show = (m, ask = ASK) => run("Mail View", "Document", { Configuration: [ask], "Find Mail": [{ address: "info@firma.de", folder: "Erledigt" }] }, [m])[0], envelope = { messageId: "<" + MAIL_ID + ">", subject: "AW: Workshop", date: "2026-12-09T15:05:48.000Z", from: [{ name: "Muster, Erika", address: "erika@beispiel.de" }], to: [{ address: "info@firma.de" }], cc: [{ name: "Max", address: "max@beispiel.de" }] };
  const r = show({ envelope, textContent: "Hallo,\r\n\r\npasst.\r\n\r\n> Zitat", attachmentsInfo: [{ filename: "Angebot.pdf" }, {}] });
  assert.deepEqual([r.status, r.body.document], [200, { title: "AW: Workshop", body: "Hallo,\n\npasst.\n\n> Zitat", items: [["Von", "Muster, Erika <erika@beispiel.de>"], ["An", "info@firma.de"], ["Kopie", "Max <max@beispiel.de>"], ["Gesendet", "09.12.2026, 16:05"], ["Anhänge", "Angebot.pdf"], ["Liegt in", "info@firma.de · Erledigt"]].map(([label, value]) => ({ label, value })) }]);
  assert.equal(show({ envelope, htmlContent: "<style>p{}</style><p>Gr&uuml;&szlig;e</p><script>alert(1)</script><img src=x>" }).body.document.body, "Grüße");
  const long = show({ envelope: { messageId: MAIL_ID }, textContent: "x".repeat(200) }, { ...ASK, maxTextChars: 100 }).body.document; assert.deepEqual([long.title, long.body.length, /Gekürzt/.test(long.hint)], ["Ohne Betreff", 100, true]);
  for (const m of [{}, { error: "x" }, { envelope: { ...envelope, messageId: "<andere@x>" }, textContent: "geheim" }]) assert.equal(show(m).status, 502);
});
