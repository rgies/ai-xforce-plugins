// Plugin crm, ältere E-Mails: der ganze Weg über alle beteiligten Workflows, mit nachgebautem Postfach und Modell (ohne n8n).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const p = JSON.parse(readFileSync(new URL("../plugins/crm/plugin.json", import.meta.url), "utf8"));
const wf = (key) => p.workflows.find((w) => w.key === key).workflow;
const DAY = 86400000, iso = (d) => new Date(Date.now() - d * DAY).toISOString(), tag = (d) => iso(d).slice(0, 10);

/** Führt Workflows des Pakets wie n8n aus: Tabellen im Speicher, IMAP und Modell als Funktionen; Aufrufe ohne Warten laufen danach. */
function world({ mailbox = {}, folders = {}, model = () => ({}), tables = {}, clock = "1000", imap } = {}) {
  const w = { tables: { Contacts: [], Deals: [], Entries: [], Mails: [], MailRuns: [], Personnel: [], Mailboxes: [{ id: 1, address: "info@firma.de", folder: "INBOX, Gesendet", unknown: "check", history: 3, credentialId: "CR1", status: "ok", createdAt: iso(0), ...mailbox }], ...tables }, calls: [], queue: [], reads: 0, runs: 0, maxStaged: 0, clock };
  const $now = { toFormat: (f) => (f === "HHmm" ? w.clock : tag(0)), toUTC: () => ({ toISO: () => new Date().toISOString() }), zoneName: "Europe/Berlin" };
  const fakeImap = (item) => {
    const n = JSON.parse(item.workflow).nodes[1].parameters, { since, before } = n.emailDateRange, from = Number(n.emailSearchFilters.uid.split(":")[0]); w.reads++;
    const broken = imap?.(n.mailboxPath.value, w.reads); if (broken) return [{ error: broken }];
    return (folders[n.mailboxPath.value] ?? []).filter((m) => m.uid >= from && m.envelope.date.slice(0, 10) >= since.slice(0, 10) && m.envelope.date.slice(0, 10) < before.slice(0, 10)).slice(0, n.limit);
  };
  const execute = (key, trigger, start) => {
    const { nodes, connections } = wf(key), done = {}; let guard = 0;
    const $ = (n) => { assert.ok(nodes.some((x) => x.name === n), key + ": Knoten " + n + " fehlt"); return { isExecuted: n in done, all: () => { if (!(n in done)) throw Error(key + ": " + n + " lief nicht"); return done[n]; }, first: () => { if (!(n in done)) throw Error(key + ": " + n + " lief nicht"); return done[n][0]; } }; };
    const value = (v, $json) => (typeof v === "string" && v.startsWith("=") ? new Function("$json", "$", "$now", "return (" + v.replace(/^=\{\{|\}\}$/g, "") + ")")($json, $, $now) : v);
    const table = (n) => w.tables[n.parameters.dataTableId.value.replace(/^\{\{(PLUGIN_)?TABLE:|\}\}$/g, "")];
    const match = (n, j) => { const c = n.parameters.filters?.conditions ?? []; return (r) => c.every((x) => String(r[x.keyName]) === String(value(x.keyValue, j))); };
    const run = (n, items) => {
      const q = n.parameters, t = n.type.split(".").pop(), json = (l) => [l.map((x) => ({ json: x }))];
      if (t === "code") return [new Function("$input", "$", "$now", "$workflow", "$json", q.jsCode)({ all: () => items, first: () => items[0] }, $, $now, { id: "W" }, items[0]?.json)];
      if (t === "set") return json(items.map((i) => ({ ...i.json, ...Object.fromEntries(q.assignments.assignments.map((a) => [a.name, a.value])) })));
      if (t === "if") { const out = [[], []]; for (const i of items) out[value(q.conditions.conditions[0].leftValue, i.json) === true ? 0 : 1].push(i); return out; }
      if (t === "switch") { const keys = q.rules.values.map((r) => r.conditions.conditions[0].rightValue), out = keys.map(() => []); for (const i of items) out[keys.indexOf(i.json.route)]?.push(i); return out; }
      if (t === "wait") return [items];
      if (t === "dataTable") {
        const rows = table(n); assert.ok(rows, n.name); if (q.operation === "get") return json(rows.filter(match(n, {})).map((r) => ({ ...r })));
        return json(items.flatMap(({ json: j }) => {
          const hit = rows.filter(match(n, j)); if (q.operation === "deleteRows") { hit.forEach((r) => rows.splice(rows.indexOf(r), 1)); return hit; }
          const set = Object.fromEntries(Object.entries(q.columns.value).map(([k, v]) => [k, value(v, j) ?? null]));
          if (!hit.length && q.operation === "upsert") { const r = { id: (w.next = (w.next ?? 1000) + 1), createdAt: new Date().toISOString(), ...set }; rows.push(r); return [{ ...r }]; }
          return hit.map((r) => ({ ...Object.assign(r, set) }));
        }));
      }
      assert.equal(t, "executeWorkflow", n.name + " ist hier nicht nachgebaut");
      if (q.source === "parameter") return [items.flatMap((i, at) => fakeImap(i.json).map((m) => ({ json: m, pairedItem: { item: at } })))];
      const target = q.workflowId.value;
      if (target === "{{WORKFLOW:Model Text}}") return json(items.flatMap(({ json: j }) => {
        const input = JSON.parse(j.input), d = model(input, w); w.calls.push({ input, instructions: j.instructions });
        return d === null ? [] : [{ ref: j.ref, data: { entries: [], contacts: [], question: { mail: 0, deal: 0, text: "" }, ...d }, usage: { inputTokens: 100, outputTokens: 10 }, costUsd: 0.0005 }];
      }).concat(items.length && model.down ? [{ error: "Modell nicht erreichbar" }] : []));
      w.queue.push([target.match(/PLUGIN_WORKFLOW:([^}]+)/)[1], items[0].json]); return [items];
    };
    const visit = (name, items) => {
      assert.ok(++guard < 200, key + ": Schleife"); const n = nodes.find((x) => x.name === name); let out = run(n, n.executeOnce ? items.slice(0, 1) : items);
      if (n.alwaysOutputData && !out.some((o) => o.length)) out = [[{ json: {} }]]; done[name] = out.flat(); w.maxStaged = Math.max(w.maxStaged, w.tables.Mails.filter((m) => m.status === "history").length);
      (connections[name]?.main ?? []).forEach((next, o) => { if (out[o]?.length) for (const c of next) visit(c.node, out[o]); });
    };
    done[trigger] = [{ json: start }]; for (const c of connections[trigger].main[0]) visit(c.node, done[trigger]); w.runs++;
  };
  w.execute = execute;
  w.drain = (only) => { let n = 0; while (w.queue.length) { assert.ok(++n < 400, "endet nicht"); const [key, start] = w.queue.shift(); if (key !== "Drafts" && (!only || only(key))) execute(key, "Start", start); } return w; };
  w.tick = () => { execute("History", "Every 15 Minutes", {}); return w.drain(); };
  w.box = () => w.tables.Mailboxes[0]; w.state = () => JSON.parse(w.box().historyState ?? "{}");
  return w;
}

let uid = 0;
/** Die nächste Viertelstunde: Der letzte Schritt liegt lange genug zurück. */
const late = (w) => { w.box().historyState = JSON.stringify({ ...w.state(), at: iso(1) }); };
const mail = (d, from, to, subject, text = subject, headers = {}) => ({ uid: ++uid, envelope: { messageId: "<m" + uid + "@x>", date: iso(d), subject, from: [{ name: from.split("@")[0], address: from }], to: to.split(",").map((address) => ({ name: "", address })), cc: [] }, textContent: text, htmlContent: null, headers });
const US = "info@firma.de", ERIKA = "erika@beispiel.de";
const E = (over) => ({ mail: 1, deal: 0, newDeal: "", text: "Etwas geschah.", stage: "", nextStep: "", dueDate: "", ...over });
/** Modell, das Anfrage, Angebot und Rechnung erkennt und unerlaubt auch Schritt, Termin und Frage liefert. */
const seller = (input) => {
  const open = input.vorgaenge[0]?.nr ?? 0, hit = input.emails.map((m) => [m, { Anfrage: "Interesse", Angebot: "Angebot", Rechnung: "Abgerechnet", Zahlung: "Bezahlt" }[m.betreff]]).filter(([, s]) => s);
  return { entries: hit.map(([m, stage]) => E({ mail: m.nr, deal: open, newDeal: open ? "" : "Schulung", text: m.betreff + " vom " + m.datum, stage, nextStep: "Nachfassen", dueDate: "2099-01-01" })), contacts: hit.length && !input.bekannteKontakte.length ? [{ contact: 0, name: "Erika Muster", company: "Beispiel GmbH", role: "", email: ERIKA, phone: "", salutation: "" }] : [], question: { mail: 1, deal: open, text: "Wer leitet?" } };
};
const page = (w, name) => new Function("$", "$now", p.workflows.find((x) => x.key === "Page").workflow.nodes.find((n) => n.name === "Describe").parameters.jsCode)((n) => { const l = n === "Webhook" ? [{ body: name ? { page: name, viewer: { level: "manager", name: "Erik" } } : {} }] : w.tables[n.replace("Read ", "")] ?? w.tables.MailRuns.filter((r) => r.kind === { "Read Settings": "settings", "Read Usage": "day" }[n]); return { first: () => ({ json: l[0] }), all: () => l.map((json) => ({ json })) }; }, { toFormat: () => tag(0), toUTC: () => ({ toISO: () => iso(0) }), zoneName: "Europe/Berlin" })[0].json.body;

test("Ganzer Weg: Monat für Monat über beide Ordner, nur Kontakte und Verlauf, danach ist nichts zu erledigen", () => {
  const folders = { INBOX: [mail(80, ERIKA, US, "Anfrage"), mail(45, ERIKA, US, "Danke"), mail(20, "news@shop.de", US, "Rabatt", "x", { "list-unsubscribe": "<https://x>" }), mail(3, ERIKA, US, "Rechnungsfrage"), mail(200, ERIKA, US, "Zu alt")], Gesendet: [mail(75, US, ERIKA, "Angebot"), mail(10, US, ERIKA, "Rechnung"), mail(9, US, "fremd@lieferant.de", "Bestellung"), mail(8, US, "pia@firma.de", "Intern")] };
  const w = world({ folders, model: seller }).tick();
  assert.deepEqual(w.calls.map((c) => c.input.emails.map((m) => m.betreff)), [["Anfrage", "Angebot"], ["Danke"], ["Rechnung", "Rechnungsfrage"]], "Reihenfolge über beide Ordner; Newsletter, Internes und einseitig Angeschriebene kosten nichts");
  assert.ok(w.calls.every((c) => /Vorgeschichte/.test(c.instructions) && c.instructions.length < 12000));
  const [d] = w.tables.Deals; assert.equal(w.tables.Deals.length, 1); assert.deepEqual([d.title, d.stage, d.nextStep, d.dueDate], ["Schulung", "Abgerechnet", "", ""]);
  assert.deepEqual(w.tables.Contacts.map((c) => [c.name, c.company, c.email]), [["Erika Muster", "Beispiel GmbH", ERIKA]]);
  assert.ok(w.tables.Entries.every((e) => e.author === "E-Mail-Import" && e.dealId === d.id && e.kind !== "Frage")); assert.deepEqual(w.tables.Entries.filter((e) => e.kind === "E-Mail").map((e) => e.date), [tag(80), tag(75), tag(10)]); assert.ok(w.tables.Entries.filter((e) => e.kind === "Stufenwechsel").every((e) => e.date < tag(0)));
  assert.deepEqual([w.state().job, Object.keys(w.state().have)], [null, ["INBOX", "Gesendet"]]); assert.deepEqual(w.tables.Mails.filter((m) => m.text || m.sender), [], "kein Inhalt bleibt zurück");
  const before = [w.runs, w.reads, w.calls.length]; w.tick(); assert.deepEqual([w.runs - before[0], w.reads, w.calls.length], [1, before[1], before[2]], "fertig: kein Abruf, kein Modellaufruf");
  // Seite: nicht in „Heute dran“, als Vorgeschichte erkennbar, Kosten getrennt vom Tageslimit.
  assert.equal(page(w, "today").counts.today ?? 0, 0); assert.match(JSON.stringify(page(w, "deals")), /Aus älteren E-Mails/);
  const setup = page(w), box = setup.sections.find((s) => s.id === "mailboxes"); assert.equal(box.rows[0].cells.past, "3 Monate, fertig"); assert.ok(!setup.sections.some((s) => s.id === "runs"), "der Import füllt das Protokoll nicht");
  assert.match(setup.sections.find((s) => s.id === "sync").text, /Heute: 0 von höchstens 40\. Ältere E-Mails: .*3 Aufrufe, zählen nicht zum Tageslimit/);
  assert.deepEqual(w.tables.MailRuns.filter((r) => r.kind === "importday").map((r) => [r.calls, r.cost]), [[3, 0.0015]]); assert.ok(w.tables.MailRuns.filter((r) => r.kind === "import").length <= 1);
});

test("Vorhandene Vorgänge behalten Stufe, Schritt und Termin; keine doppelten Einträge", () => {
  const m = mail(20, ERIKA, US, "Zahlung"), tables = { Contacts: [{ id: 1, name: "Erika Muster", company: "Beispiel GmbH", role: "", email: ERIKA, phone: "", note: "" }], Deals: [{ id: 10, title: "Workshop", contactId: 1, stage: "Angebot", nextStep: "Anrufen", dueDate: "2099-02-02", owner: "Erik", stepAt: iso(30) }], Entries: [{ id: 5, dealId: 10, kind: "Notiz", text: "x", date: tag(40), author: "Erik", mailId: "" }, { id: 6, dealId: 10, kind: "E-Mail", text: "y", date: tag(35), author: "E-Mail-Abgleich", mailId: "schon@da" }] };
  const known = mail(25, ERIKA, US, "Angebot"); known.envelope.messageId = "<schon@da>";
  const w = world({ folders: { INBOX: [known, m], Gesendet: [{ ...m, uid: 900 }] }, model: seller, tables }).tick(), d = w.tables.Deals[0];
  assert.deepEqual([w.tables.Deals.length, d.stage, d.nextStep, d.dueDate, d.owner], [1, "Angebot", "Anrufen", "2099-02-02", "Erik"]); assert.deepEqual(w.tables.Entries.map((e) => e.mailId), ["", "schon@da", m.envelope.messageId.slice(1, -1)]);
  assert.equal(page(w, "today").counts.today ?? 0, 0, "Nachgetragenes ist nichts Neues");
});

test("Stapel, Abbruch und Störung: nichts geht verloren, nichts doppelt, der Lauf endet", () => {
  const many = Array.from({ length: 120 }, (_, i) => mail(20 - i / 10, ERIKA, US, "Info " + i)), first = new Set();
  const seen = (input) => { for (const m of input.emails) first.add(m.betreff); return {}; };
  const w = world({ folders: { INBOX: many }, model: seen }).tick(); assert.deepEqual([first.size, w.calls.length, w.state().job], [120, 8, null]); assert.equal(Math.max(...w.calls.map((c) => c.input.emails.length)), 15);
  // Postfach kurz nicht erreichbar: warten, Anzeige erst beim zweiten Mal, dann weiter.
  let down = true; const b = world({ folders: { INBOX: many }, model: seen, imap: (f) => down && f === "INBOX" && "Timeout" }).tick(); assert.deepEqual([b.state().tries, b.calls.length], [1, 0]); assert.equal(page(b).status.tone, "ok");
  b.tick(); assert.equal(b.state().tries, 1, "nicht sofort noch einmal"); late(b); b.tick(); assert.equal(b.state().tries, 2); assert.match(page(b).sections.find((s) => s.id === "mailboxes").rows[0].note, /„INBOX“: Timeout/);
  down = false; late(b); first.clear(); b.tick(); assert.deepEqual([first.size, b.state().job, b.state().error], [120, null, ""]);
  // Zusatzpaket fehlt: sofort sagen.
  const none = world({ imap: () => "Unrecognized node type: n8n-nodes-imap.imap" }).tick(); assert.match(page(none).sections.find((s) => s.id === "mailboxes").rows[0].note, /Zusatzpaket/);
  // Modell gestört: Mehrere gescheiterte Aufrufe zählen nicht als Versuch, die E-Mails bleiben liegen.
  let off = true; const model = (i) => (off ? null : seen(i)); Object.defineProperty(model, "down", { get: () => off });
  const two = [mail(20, ERIKA, US, "A"), mail(19, "max@kunde.de", US, "B")], g = world({ folders: { INBOX: two }, model }).tick();
  assert.deepEqual([g.calls.length, g.tables.Mails.map((m) => [m.status, m.attempts, m.text])], [2, [["history", 0, "A"], ["history", 0, "B"]]]); off = false; late(g); g.tick(); assert.deepEqual([g.calls.length, g.state().job], [4, null]);
});

test("Rücksicht: eigenes Kontingent, Nachtpause, Neues zuerst, Verlängern und Abschalten", () => {
  const folders = { INBOX: [mail(300, ERIKA, US, "Anfrage"), mail(20, ERIKA, US, "Angebot")] }, used = (calls) => ({ MailRuns: [{ id: 1, kind: "importday", day: tag(0), calls }] });
  assert.equal(world({ folders, tables: used(1000) }).tick().calls.length, 0, "Kontingent erschöpft"); assert.equal(world({ folders, clock: "0145" }).tick().calls.length, 0, "nachts hat der Abgleich Vorrang");
  const normal = world({ folders, model: seller, tables: { MailRuns: [{ id: 1, kind: "day", day: tag(0), calls: 40 }] } }).tick(); assert.equal(normal.calls.length, 1, "das Tageslimit gilt für neue E-Mails");
  // Neue E-Mail wartet: Nach dem nächsten Importlauf kommt sie dran, mit Schritt und Frage.
  const pending = { id: 7, mailboxId: 1, messageId: "neu", receivedAt: iso(0), sender: ERIKA, senderName: "Erika", participants: JSON.stringify([{ email: ERIKA, name: "Erika" }]), direction: "in", subject: "Zahlung", text: "x", status: "pending", attempts: 0 };
  const w = world({ folders, model: seller, tables: { Mails: [pending] } }).tick(); assert.deepEqual(w.calls.map((c) => c.input.emails[0].betreff), ["Angebot", "Zahlung"]); assert.ok(w.tables.Deals[0].nextStep, "ab jetzt ein normaler Vorgang"); assert.equal(w.state().job?.read, true); late(w); w.tick(); assert.equal(w.state().job, null);
  // Verlängern liest nur den älteren Teil nach, ein neuer Ordner kommt ganz dazu, „Nur neue“ beendet alles.
  const l = world({ folders, model: seller }).tick(), n = l.calls.length; l.box().history = 12; late(l); l.tick(); assert.deepEqual(l.calls.slice(n).map((c) => c.input.emails.map((m) => m.betreff)), [["Anfrage"]]);
  assert.equal(l.tables.Deals[0].stage, "Angebot", "ältere E-Mails drehen die Stufe nicht zurück");
  const stop = world({ folders, mailbox: { history: 0 } }).tick(); assert.deepEqual([stop.reads, stop.calls.length], [0, 0]); assert.equal(world({ folders, mailbox: { history: null } }).tick().reads, 0, "bestehende Postfächer lesen nichts nach");
});

test("Werkzeug und Laufschutz: Vorgeschichte ist gekennzeichnet und steht hinten; nur lesend, eigene Spalte", () => {
  const nodes = { Start: [{ action: "search", xforce: { version: 1, external: false } }], "Read Contacts": [{ id: 1, name: "Erika", company: "", email: "" }], "Read Deals": [{ id: 1, title: "Offen", contactId: 1, stage: "Interesse" }, { id: 2, title: "Alt", contactId: 1, stage: "Angebot" }], "Read Entries": [{ id: 1, dealId: 2, kind: "E-Mail", text: "x", date: tag(50), author: "E-Mail-Import" }, { id: 2, dealId: 1, kind: "Notiz", text: "x", date: tag(5), author: "Erik" }] };
  const $ = (n) => ({ first: () => ({ json: nodes[n][0] }), all: () => nodes[n].map((json) => ({ json })) }), r = new Function("$", "$now", wf("Tool").nodes.find((n) => n.name === "Plan Call").parameters.jsCode)($, { toFormat: () => tag(0) })[0].json.result;
  assert.deepEqual(r.deals.map((d) => [d.title, d.note ?? ""]), [["Offen", ""], ["Alt", "Vorgeschichte aus älteren E-Mails, nicht zu erledigen."]]);
  const h = wf("History"); assert.deepEqual([h.settings.saveDataSuccessExecution, h.settings.saveDataErrorExecution], ["none", "none"]); assert.equal(h.nodes.find((n) => n.name === "Save State").parameters.operation, "update");
  const row = wf("Mailbox").nodes.find((n) => n.name === "Save Mailbox").parameters.columns.value; assert.ok("history" in row && !("historyState" in row), "Bearbeiten überschreibt den Lesestand nicht");
});
