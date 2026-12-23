// Plugin whatsapp: Code-Knoten direkt aus dem Paket (ohne n8n, ohne Netz).
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { validate } from "../tools/build.mjs";

const p = JSON.parse(readFileSync(new URL("../plugins/whatsapp/plugin.json", import.meta.url), "utf8"));
const wf = (key) => p.workflows.find((w) => w.key === key).workflow;
const node = (key, name) => wf(key).nodes.find((n) => n.name === name);
const items = (rows) => (rows ?? []).map((x) => (x && (x.json || x.binary) ? x : { json: x }));
const AsyncFunction = (async () => {}).constructor;
function run(key, name, input, nodes = {}, self = {}) {
  const $ = (n) => ({ isExecuted: n in nodes, first: () => items(nodes[n])[0], all: () => items(nodes[n]) });
  const js = node(key, name).parameters.jsCode, F = /\bawait\b/.test(js) ? AsyncFunction : Function;
  return new F("$input", "$", "$workflow", js).call(self, { first: () => items(input)[0], all: () => items(input) }, $, { id: "TriggerWf1" });
}
const errs = (x) => validate(x, "whatsapp").join(" | ");
const secret = "0123456789abcdef0123456789abcdef", PN = "1592260437299469";
const settings = { id: 1, key: "main", wabaId: "123456789012345", verifyToken: "v".repeat(40), configured: true };
const sign = (raw, s = secret) => createHmac("sha256", s).update(raw).digest("hex");
const event = (value) => JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "1", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: PN }, ...value } }] }] });
const verify = (raw, signature, hmac, s = [settings]) => run("Trigger", "Verify Event", s, { "Read Raw": [{ signature, raw }], "Sign Raw": [{ hmac }] });
const text = (id, body, more = {}) => ({ id, from: "491701234567", timestamp: "1766400000", type: "text", text: { body }, ...more });

test("Paket: Vertrag 6, Auslöser, öffentlicher Webhook, keine gespeicherten Läufe", () => {
  assert.equal(errs(p), "");
  assert.deepEqual(p.triggers, [{ type: "whatsapp", label: "WhatsApp-Nachrichten", workflow: "Trigger" }]);
  for (const w of p.workflows) assert.equal(w.workflow.settings.saveDataSuccessExecution + w.workflow.settings.saveDataErrorExecution, "nonenone", w.key);
  assert.equal(node("Trigger", "Meta Event (POST)").parameters.options.rawBody, true);
  assert.equal(p.credentials.find((c) => c.key === "App Secret").data.hmacSecret, "", "kein bekannter Startwert, mit dem sich Signaturen fälschen ließen");
  for (const w of p.workflows) for (const [from, c] of Object.entries(w.workflow.connections)) {
    assert.ok(w.workflow.nodes.some((n) => n.name === from), from);
    for (const o of c.main) for (const t of o) assert.ok(w.workflow.nodes.some((n) => n.name === t.node), t.node);
  }
  for (const w of p.workflows) for (const n of w.workflow.nodes) for (const m of (n.parameters?.jsCode ?? "").matchAll(/\$\('([^']+)'\)/g)) assert.ok(w.workflow.nodes.some((x) => x.name === m[1]), `${n.name} → ${m[1]}`);
});

test("Katalogprüfung: Auslöser nur ab Vertrag 6, im Namensraum, über Plugin Ingress, ohne gespeicherte Läufe", () => {
  const bad = (f) => { const x = structuredClone(p); f(x); return errs(x); };
  assert.match(bad((x) => { x.pluginApi = 5; }), /erst ab Plugin-Vertrag 6/);
  assert.match(bad((x) => { x.triggers[0].type = "email"; }), /Art muss zur Plugin-ID passen/);
  assert.match(bad((x) => { x.triggers[0].type = "sms"; }), /Art muss zur Plugin-ID passen/);
  assert.match(bad((x) => { x.triggers[0].workflow = "Send"; }), /nicht über Plugin Ingress/);
  assert.match(bad((x) => { x.triggers.push(x.triggers[0]); }), /doppelt/);
  assert.match(bad((x) => { x.workflows[0].workflow.settings.saveDataErrorExecution = "all"; }), /speichert Läufe/);
  assert.match(bad((x) => { x.requires = x.requires.filter((k) => k !== "WORKFLOW:Plugin Ingress"); }), /Plugin Ingress in requires/);
});

test("Handshake: Challenge nur mit dem richtigen Verify-Token", () => {
  const go = (q, s = [settings]) => run("Trigger", "Check Verify", s, { "Meta Verify (GET)": [{ query: q }] })[0].json;
  const q = { "hub.mode": "subscribe", "hub.verify_token": settings.verifyToken, "hub.challenge": "1158201444" };
  assert.deepEqual(go(q), { status: 200, body: "1158201444" });
  assert.equal(go({ ...q, "hub.verify_token": "falsch" }).status, 403);
  assert.equal(go({ ...q, "hub.challenge": "<script>" }).status, 403, "keine beliebigen Inhalte zurückgeben");
  assert.equal(go({ ...q, "hub.verify_token": "" }, []).status, 403, "ohne Einrichtung nie bestätigen");
});

test("Rohinhalt und Signatur: Umlaute, falsche, fehlende und uneingerichtete Signatur", async () => {
  const raw = event({ messages: [text("wamid.1", "Grüße aus Köln 🚐")] }), buf = Buffer.from(raw, "utf8"), sig = sign(buf);
  const self = { helpers: { getBinaryDataBuffer: async () => buf } }, item = (h) => [{ json: { headers: h }, binary: { data: {} } }];
  const out = await run("Trigger", "Read Raw", item({ "x-hub-signature-256": "sha256=" + sig }), {}, self);
  assert.equal(out[0].json.raw, raw); assert.equal(out[0].json.signature, sig);
  assert.deepEqual(await run("Trigger", "Read Raw", item({}), {}, self), []);
  assert.deepEqual(await run("Trigger", "Read Raw", item({ "x-hub-signature-256": "sha256=" + sig }), {}, { helpers: { getBinaryDataBuffer: async () => Buffer.alloc(1048577) } }), [], "Übergröße");
  assert.equal(verify(raw, sig, sig)[0].json.messages[0].text, "Grüße aus Köln 🚐");
  assert.deepEqual(verify(raw, sig, sign(buf, "f".repeat(32))), [], "falsches Secret");
  assert.deepEqual(verify(raw, sig, undefined), [], "Crypto-Knoten ohne Secret liefert keinen HMAC");
  assert.deepEqual(verify(raw, sig, sig, [{ ...settings, configured: false }]), [], "nicht eingerichtet");
});

test("Ereignis: Nachrichtenarten, Gruppen, Status, unbekannte Formate", () => {
  const raw = event({ messages: [text("a", "Hallo"), { id: "b", from: "491701234567", type: "audio", audio: { id: "12345", mime_type: "audio/ogg; codecs=opus", voice: true } }, { id: "c", from: "491701234567", type: "image", image: { id: "23456", caption: "Skizze" } },
    { id: "d", from: "491701234567", type: "document", document: { id: "34567", filename: "a/b.pdf", mime_type: "application/pdf" } }, { id: "e", from: "491701234567", type: "document", document: { id: "45678", filename: "x.docx", mime_type: "application/msword" } },
    { id: "f", from: "491701234567", type: "sticker", sticker: { id: "5" } }, text("g", "Gruppe", { group_id: "G1" }), { id: "h", from: "x", type: "text", text: { body: "ohne Nummer" } }, { id: "i", from: "491701234567", type: "image", image: { id: "../evil" } }],
    statuses: [{ status: "delivered" }, { status: "failed", errors: [{ code: 131047 }] }] });
  const r = verify(raw, sign(raw), sign(raw))[0].json;
  assert.deepEqual(r.messages.map((m) => [m.messageId, m.kind, m.sender]), [["a", "", "+491701234567"], ["b", "audio", "+491701234567"], ["c", "file", "+491701234567"], ["d", "file", "+491701234567"], ["e", "", "+491701234567"], ["h", "", ""]]);
  assert.equal(r.messages[0].sentAt, "2025-12-22T10:40:00.000Z");
  assert.equal(r.messages[3].fileName, "a b.pdf"); assert.match(r.messages[4].text, /x\.docx“ nicht übernommen/);
  assert.deepEqual(r.failed, [{ phoneNumberId: PN, code: 131047 }]);
  const delivered = event({ statuses: [{ status: "delivered" }] }); assert.deepEqual(verify(delivered, sign(delivered), sign(delivered)), []);
});

test("Medien: Token nur an Meta-Hosts, Größe, Format, Binärname audio bzw. attachment", () => {
  const m = { phoneNumberId: PN, messageId: "b", sender: "+491701234567", text: "", mediaId: "12345", kind: "audio", fileName: "" };
  const check = (body, x = m, statusCode = 200) => run("Trigger", "Check Media", [{ statusCode, body }], { "Load Media?": [x] })[0].json;
  const good = { url: "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1", mime_type: "audio/ogg; codecs=opus", file_size: 4000 };
  assert.equal(check(good).ok, true);
  for (const url of ["https://evil.example/x", "https://fbsbx.com.evil.example/x", "https://evilfbsbx.com/x", "http://lookaside.fbsbx.com/x", "https://a@evil.example/fbsbx.com/"]) assert.equal(check({ ...good, url }).ok, false, url);
  assert.equal(check({ ...good, file_size: 20971521 }).why, "größer als 20 MB");
  assert.equal(check({ ...good, mime_type: "text/html" }).why, "Format nicht unterstützt");
  assert.equal(check({}, m, 401).ok, false);
  const attach = (x, it) => run("Trigger", "Attach Media", [it], { "Media OK?": [x] })[0];
  const ok = { json: { statusCode: 200 }, binary: { data: { mimeType: "application/octet-stream", data: "x" } } };
  const voice = attach({ ...m, mime: "audio/ogg" }, ok);
  assert.deepEqual(Object.keys(voice.binary), ["audio"]); assert.equal(voice.binary.audio.mimeType, "audio/ogg"); assert.equal(voice.binary.audio.fileName, "Sprachnachricht.ogg");
  assert.equal(attach({ ...m, kind: "file", mime: "image/jpeg", fileName: "Bild" }, ok).binary.attachment.fileName, "Bild.jpg");
  const lost = attach({ ...m, mime: "audio/ogg" }, { json: { statusCode: 500 } }); assert.equal(lost.binary, undefined); assert.match(lost.json.text, /Sprachnachricht nicht übernommen/);
  const call = run("Trigger", "Prepare Call", [voice, { ...m, why: "größer als 20 MB", kind: "file", fileName: "Plan.pdf", text: "Bitte prüfen" }]);
  assert.deepEqual(call[0].json, { triggerWorkflowId: "TriggerWf1", routeKey: PN, externalId: "b", sender: "+491701234567", text: "" }); assert.ok(call[0].binary.audio);
  assert.equal(call[1].json.text, "Bitte prüfen\n\n[Anhang „Plan.pdf“ nicht übernommen: größer als 20 MB]");
});

test("Antwort: nur an angenommene Absender, feste Hinweise, Duplikate still", () => {
  const call = (id) => ({ routeKey: PN, externalId: id, sender: "+491701234567", text: "x" });
  const plan = (...rs) => run("Trigger", "Plan Reply", rs, { "Prepare Call": rs.map((_, i) => call("m" + i)), Messages: rs.map((_, i) => ({ messageId: "m" + i, sentAt: "2026-12-22T10:00:00.000Z" })) }).map((x) => x.json);
  const [a, b, c, d, e, f] = plan({ status: "done", output: "Fertig." }, { status: "failed", output: "" }, { status: "ignored", reason: "not_allowed" }, { status: "ignored", reason: "rate_limit_sender" }, { error: "Plugin-Eingang: Auslöser ist nicht eindeutig zugeordnet (…)" }, { status: "done", output: "" });
  assert.deepEqual([a.reply, a.to, a.lastResult, a.accepted, a.inboundAt], [true, "491701234567", "answered", true, "2026-12-22T10:00:00.000Z"]);
  assert.deepEqual([b.reply, b.lastResult, b.accepted], [true, "failed", true]);
  assert.deepEqual([c.reply, c.lastResult, c.accepted], [false, "not_allowed", false], "unbekannte Absender: keine Antwort, kein Fenster");
  assert.deepEqual([d.reply, d.accepted], [true, true]);
  assert.deepEqual([e.reply, e.lastResult, e.accepted], [false, "not_assigned", false]);
  assert.deepEqual([f.reply, f.lastResult], [false, "no_output"]);
  const dup = plan({ status: "duplicate" })[0]; assert.deepEqual([dup.reply, dup.accepted, dup.lastResult], [false, false, "duplicate"]);
  const chunksOut = run("Trigger", "Reply Chunks", [a]); assert.equal(chunksOut[0].json.url, `https://graph.facebook.com/v25.0/${PN}/messages`); assert.equal(chunksOut[0].json.body.to, "491701234567");
  const res = run("Trigger", "Reply Result", [{ statusCode: 200, body: {} }, { statusCode: 400, body: { error: { code: 131030 } } }, { statusCode: 200, body: {} }], { "Reply Chunks": [a, a, a] });
  assert.equal(res.length, 1); assert.equal(res[0].json.lastResult, "send_error:131030");
});

test("Format: Markdown nach WhatsApp, Aufteilen langer Texte", () => {
  const { toWhatsApp, chunks, graphError } = new Function(readFileSync(new URL("../plugins/whatsapp/src/shared.js", import.meta.url), "utf8") + "; return { toWhatsApp, chunks, graphError };")();
  assert.equal(toWhatsApp("## **Ergebnis**\n\n* **Umsatz:** 5\n* ~~alt~~\n\n[Bericht](https://x.de/a) und [https://x.de](https://x.de)"), "*Ergebnis*\n\n- *Umsatz:* 5\n- ~alt~\n\nBericht (https://x.de/a) und https://x.de");
  assert.equal(toWhatsApp("| A | B |\n|---|---|\n| 1 | 2 |"), "A | B\n1 | 2");
  assert.equal(toWhatsApp("```js\nconst a = '**x**';\n```"), "```\nconst a = '**x**';\n```");
  assert.equal(toWhatsApp("snake_case und __init__.py und 2 * 3 * 4"), "snake_case und *init*.py und 2 * 3 * 4".replace("*init*.py", toWhatsApp("__init__.py")));
  const long = chunks(("Wort ".repeat(300) + "\n\n").repeat(5)); assert.ok(long.length >= 2 && long.every((x) => x.length <= 4000));
  assert.equal(chunks("x".repeat(50000)).length, 4); assert.match(chunks("x".repeat(50000))[3], /gekürzt/); assert.ok(chunks("x".repeat(50000)).every((x) => x.length <= 4000));
  assert.deepEqual(chunks("  "), []); assert.equal(toWhatsApp("## Titel ##\n---\nText"), "*Titel*\nText");
  for (const s of ["-".repeat(20000) + "x", "| " + "- ".repeat(9999) + "x", "# " + " ".repeat(19000) + "x", "# a" + " ".repeat(19000) + "#x", "[".repeat(20000), "![".repeat(10000), "**a".repeat(6600), "__a ".repeat(5000), "|" + " |".repeat(9999), "```".repeat(6600), "\n".repeat(20000) + "x", "*".repeat(20000), "_".repeat(20000), "~".repeat(20000)]) {
    const t = performance.now(); chunks(toWhatsApp(s)); const ms = performance.now() - t; assert.ok(ms < 1000, `${s.slice(0, 6)}…: ${Math.round(ms)} ms`);
  }
  assert.equal(graphError({ statusCode: 200, body: {} }), null); assert.match(graphError({ statusCode: 401, body: { error: { code: 190 } } }).text, /abgelaufen/); assert.match(graphError({ error: "x" }).text, /nicht erreichbar/);
});

test("Whatsapp_Send: nur eigene Empfänger, 24-Stunden-Fenster, extern gesperrt", () => {
  const now = new Date().toISOString(), old = new Date(Date.now() - 25 * 36e5).toISOString();
  const rows = [{ id: 1, memberId: 3, name: "Robert", number: "+491701234567", phoneNumberId: PN, lastInboundAt: now }, { id: 2, memberId: 3, name: "Anna", number: "+491701234568", phoneNumberId: PN, lastInboundAt: old }, { id: 3, memberId: 4, name: "Fremd", number: "+491701234569", phoneNumberId: PN, lastInboundAt: now }];
  const go = (a, x = {}, r = rows) => run("Send", "Plan Send", r, { Start: [{ text: "Fertig **jetzt**", ...a, xforce: { version: 1, memberId: 3, external: false, ...x } }], "Read Recipients": r }).map((i) => i.json);
  const ok = go({ recipient: "robert" }); assert.equal(ok[0].ok, true); assert.equal(ok[0].body.to, "491701234567"); assert.equal(ok[0].body.text.body, "Fertig *jetzt*");
  assert.match(go({ recipient: "Anna" })[0].error, /24 Stunden/);
  assert.match(go({ recipient: "Fremd" })[0].error, /Verfügbar: Robert, Anna/); assert.match(go({ recipient: "+491701234567" })[0].error, /gibt es nicht/, "keine freien Nummern");
  assert.match(go({ recipient: "" })[0].error, /recipient fehlt/); assert.equal(go({ recipient: "" }, {}, [rows[0]])[0].ok, true);
  assert.match(go({ recipient: "Robert" }, { external: true })[0].error, /gesperrt/); assert.match(go({ recipient: "Robert" }, { version: 2 })[0].error, /Laufkontext/); assert.match(go({ recipient: "Robert", text: " " })[0].error, /text fehlt/);
  assert.match(go({ recipient: "Robert" }, {}, [{ ...rows[0], lastInboundAt: "" }])[0].error, /24 Stunden/);
  assert.ok(!JSON.stringify([go({ recipient: "Anna" }), go({ recipient: "" })]).includes("+49170"), "Fehler nennen keine Nummern");
  const fmt = (rs) => run("Send", "Format Result", rs, { "Plan Send": [{ recipient: "Robert" }] })[0].json;
  assert.equal(fmt([{ statusCode: 200, body: {} }]).ok, true); assert.match(fmt([{ statusCode: 200, body: {} }, { statusCode: 400, body: { error: { code: 131047 } } }]).error, /Nur 1 von 2/);
  assert.match(fmt([{ error: "timeout" }]).error, /unklar[\s\S]*Nicht erneut senden/);
});

const people = [{ id: 1, memberId: 3, name: "Eva", workflowId: "wf1", profile: '{"employeeType":"AI"}' }, { id: 2, memberId: 9, name: "Robert", workflowId: "", profile: '{"employeeType":"Human"}' }];
const page = (body, s = [settings], r = []) => run("Page", "Plan Request", [], { Webhook: [{ body }], "Read Settings": s, "Read Personnel": people, "Read Recipients": r, "New Verify Token": [{ token: "a".repeat(40) }] }).map((x) => x.json);

test("Seite: Verbindung schreibt nur in eigene Zugänge, Verify-Token bleibt stabil", () => {
  const v = { wabaId: "123456789012345", accessToken: "EAA" + "x".repeat(60), appSecret: secret.toUpperCase() };
  const first = page({ action: "connection-set", values: v }, []);
  assert.equal(first.length, 2); assert.match(first[0].url, /PLUGIN_CREDENTIAL:Meta/); assert.equal(first[0].verifyToken, "a".repeat(40)); assert.equal(first[1].body.data.hmacSecret, secret); assert.equal(first[1].body.isPartialData, true);
  assert.match(page({ action: "connection-set", values: { wabaId: v.wabaId } }, [])[0].body.error, /Beim ersten Einrichten/);
  const again = page({ action: "connection-set", values: { wabaId: v.wabaId } }); assert.equal(again.length, 1); assert.equal(again[0].verifyToken, settings.verifyToken); assert.deepEqual(again[0].body.data, { businessAccountId: v.wabaId });
  assert.match(page({ action: "connection-set", values: { ...v, appSecret: "kurz" } })[0].body.error, /App-Geheimcode/); assert.match(page({ action: "connection-set", values: { ...v, wabaId: "1/../2" } })[0].body.error, /nur Ziffern/);
  assert.equal(page({ action: "delete-all" })[0].status, 400);
  assert.equal(run("Page", "Check Saved", [{ statusCode: 200 }, { statusCode: 403 }], { "Plan Request": first })[0].json.saved, false);
});

test("Seite: Empfänger prüfen und vorhandenes Fenster übernehmen", () => {
  const v = { memberId: "3", name: " Robert ", phoneNumberId: PN, number: "0049 170 / 123-4567" };
  const r = [{ id: 7, memberId: 5, name: "Rob", phoneNumberId: PN, number: "+491701234567", lastInboundAt: "2026-12-22T10:00:00.000Z" }];
  assert.deepEqual(page({ action: "recipient-set", values: v }, [settings], r)[0], { route: "recipient", memberId: 3, name: "Robert", phoneNumberId: PN, number: "+491701234567", lastInboundAt: "2026-12-22T10:00:00.000Z" });
  assert.match(page({ action: "recipient-set", values: { ...v, number: "0170 1234567" } })[0].body.error, /Landesvorwahl/); assert.equal(page({ action: "recipient-set", values: { ...v, memberId: "9" } })[0].status, 400, "Menschen sind kein KI-Mitarbeiter");
  assert.equal(page({ action: "recipient-set", values: v }, [])[0].status, 409); assert.equal(page({ action: "recipient-remove", rowId: "7" }, [settings], r)[0].rowId, 7); assert.equal(page({ action: "recipient-remove", rowId: "8" }, [settings], r)[0].status, 404);
});

test("Seite: Beschreibung vor und nach der Einrichtung, ohne Geheimnisse", () => {
  const show = (nodes) => run("Page", "Describe", [], { "Read Settings": [], "Read Recipients": [], "Read Personnel": people, "Read Numbers": [], ...nodes })[0].json.body;
  const empty = show({}); assert.deepEqual(empty.sections.map((s) => s.id), ["connection", "connect"]); assert.equal(empty.status.label, "Einrichtung offen"); assert.equal(empty.sections[1].fields[1].required, true);
  const list = [{ statusCode: 200, body: { data: [{ id: PN, display_phone_number: "+1 555 675 5051", verified_name: "Test" }] } }];
  const full = show({ "Read Settings": [settings], "List Numbers": list, "Read Numbers": [{ id: 1, phoneNumberId: PN, lastMessageAt: "2026-12-22T10:00:00.000Z", lastResult: "send_error:131030" }], "Read Recipients": [{ id: 7, memberId: 3, name: "Robert", number: "+491701234567", phoneNumberId: PN, lastInboundAt: "" }] });
  assert.equal(full.status.label, "Letzte Nachricht prüfen"); assert.equal(full.sections.find((s) => s.id === "numbers").rows[0].status, "Antwort nicht zugestellt (131030)"); assert.equal(full.sections.find((s) => s.id === "recipients").rows[0].status, "Muss zuerst schreiben");
  assert.deepEqual(full.sections.find((s) => s.id === "recipient").fields[0].options, [{ value: "3", label: "Eva" }]);
  const state = (r) => show({ "Read Settings": [settings], "List Numbers": list, "Read Numbers": [{ id: 1, phoneNumberId: PN, ...r }] });
  assert.equal(state({ lastResult: "answered", lastMessageAt: "2026-12-22T10:00:00.000Z" }).status.label, "Bereit");
  assert.equal(state({ lastResult: "running", lastMessageAt: new Date().toISOString() }).sections.find((s) => s.id === "numbers").rows[0].status, "In Bearbeitung");
  assert.match(state({ lastResult: "running", lastMessageAt: "2026-12-22T10:00:00.000Z" }).sections.find((s) => s.id === "numbers").rows[0].status, /neu schreiben/);
  assert.ok(!full.sections.some((s) => s.id === "register"), "ohne offene Nummer kein Registrieren");
  const open = show({ "Read Settings": [settings], "List Numbers": [{ statusCode: 200, body: { data: [{ id: PN, display_phone_number: "+49 170 1", status: "PENDING" }] } }] });
  assert.equal(open.status.label, "Nummer registrieren"); assert.equal(open.sections.find((s) => s.id === "register").fields[0].default, PN);
  const testNumber = show({ "Read Settings": [settings], "List Numbers": [{ statusCode: 200, body: { data: [{ id: PN, display_phone_number: "+1 555-675-5051", verified_name: "Test Number", status: "PENDING" }] } }] });
  assert.ok(testNumber.sections.some((s) => s.id === "register"), "auch Metas Testnummer muss CONNECTED sein"); assert.match(testNumber.sections.find((s) => s.id === "numbers").rows[0].status, /Nicht registriert/);
  assert.ok(!show({ "Read Settings": [settings], "List Numbers": [{ statusCode: 200, body: { data: [{ id: PN, status: "CONNECTED" }] } }] }).sections.some((s) => s.id === "register"));
  const reg = page({ action: "number-register", values: { phoneNumberId: PN, pin: "123456" } })[0]; assert.deepEqual([reg.url, reg.body], [`https://graph.facebook.com/v25.0/${PN}/register`, { messaging_product: "whatsapp", pin: "123456" }]);
  assert.equal(page({ action: "number-register", values: { phoneNumberId: PN, pin: "12345" } })[0].status, 400);
  const broken = show({ "Read Settings": [settings], "List Numbers": [{ statusCode: 401, body: { error: { code: 190, message: "geheim" } } }] }); assert.equal(broken.status.label, "Verbindung prüfen"); assert.ok(!JSON.stringify(broken).includes("geheim"));
});

test("Vorprüfung: Medien erst laden, wenn der Kern den Absender zulässt; älterer Kern wie bisher", () => {
  const m = { phoneNumberId: PN, messageId: "b", sender: "+491701234567", text: "", mediaId: "12345", kind: "audio", fileName: "" };
  assert.deepEqual(run("Trigger", "Check Request", [m])[0].json, { triggerWorkflowId: "TriggerWf1", routeKey: PN, externalId: "", sender: "+491701234567", text: "", operation: "check" });
  const res = run("Trigger", "Check Result", [{ status: "allowed", reason: "" }, { status: "ignored", reason: "no_message_id" }, { status: "ignored", reason: "not_allowed" }, { status: "ignored", reason: "paused" }, { error: "Plugin-Eingang: …" }], { "Has Media?": [m, m, m, m, m] }).map((x) => x.json);
  assert.deepEqual(res.map((x) => x.load), [true, true, false, false, false]); assert.equal(res[0].why, undefined); assert.equal(res[2].mediaId, "12345");
  const c = wf("Trigger").connections, next = (n, o = 0) => c[n].main[o].map((t) => t.node);
  assert.deepEqual([next("Has Media?"), next("Load Media?"), next("Load Media?", 1)], [["Check Request"], ["Media Request"], ["Prepare Call"]], "kein Weg zum Download an der Prüfung vorbei");
  assert.deepEqual(Object.entries(c).filter(([, v]) => v.main.flat().some((t) => t.node === "Media Request")).map(([k]) => k), ["Load Media?"]);
  assert.equal(run("Trigger", "Prepare Call", [res[2]])[0].json.externalId, "b", "der abgelehnte Versuch wird im Kern protokolliert");
});

test("Neustart: abgebrochene Nachrichten einmal je Absender melden, älterer Kern ohne Wirkung", () => {
  const op = (nodes) => run("Trigger", "Interrupted Request", [{}], nodes)[0].json;
  const start = { event: "init", timestamp: "2026-12-23T01:00:40.000Z" };
  assert.equal(op({ "Instance Start": [start] }).before, "2026-12-23T01:00:10.000Z", "gleich nach dem Start mit Abstand"); assert.equal(op({ "Instance Start": [start], "Wait 10 Minutes": [start] }).before, "2026-12-23T01:00:40.000Z");
  assert.deepEqual(op({}), { triggerWorkflowId: "TriggerWf1", routeKey: "", externalId: "", sender: "", text: "", operation: "interrupted", before: "" });
  const e = (over = {}) => ({ routeKey: PN, sender: "+491701234567", externalId: "a", receivedAt: "2026-12-23T01:00:00.000Z", ...over });
  const out = run("Trigger", "Interrupted Replies", [{ status: "interrupted", closed: 4, entries: [e(), e({ externalId: "b", receivedAt: "2026-12-23T01:01:00.000Z" }), e({ sender: "+491701234568" }), e({ sender: "x" }), e({ routeKey: "../x" })] }]);
  assert.deepEqual(out.map((x) => [x.json.to, x.json.lastMessageAt]), [["491701234567", "2026-12-23T01:01:00.000Z"], ["491701234568", "2026-12-23T01:00:00.000Z"]]);
  assert.match(out[0].json.text, /Bitte schick sie noch einmal/); assert.equal(run("Trigger", "Reply Chunks", out)[0].json.lastResult, "interrupted");
  assert.deepEqual(run("Trigger", "Interrupted Replies", [{ error: "Plugin-Eingang: Auslöser ist nicht eindeutig zugeordnet" }]), []);
  assert.deepEqual(node("Trigger", "Instance Start").parameters.events, ["init"]);
  assert.ok(node("Trigger", "Wait 10 Minutes").position[1] > node("Trigger", "Interrupted Request").position[1], "sonst wartet n8n zuerst und die Sofortprüfung entfällt");
});
