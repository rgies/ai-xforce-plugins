// Abgleich, Teil 2: Vorschläge des Modells prüfen und in Schreibaufträge übersetzen. Was nicht belegt oder erlaubt ist, fällt weg.
// Der Abgleich ergänzt nur: nie löschen, nie vorhandene Kontaktdaten überschreiben, Stufen nur vorwärts, abschließen darf nur ein Mensch.
const cfg = $('Configuration').first().json, plan = $('Plan Reviews').first().json, state = load(), answers = plan.calls.length ? $('Evaluate Mails').all().map(x => x.json) : [], problem = answers.find(a => a.error)?.error;
// Ältere E-Mails ergänzen nur Kontakte und Verlauf: keine Fragen, keine nächsten Schritte. Die Stufe setzen sie nur bei Vorgängen, die selbst aus älteren E-Mails stammen.
const imported = $('Gate').first().json.kind === 'import', AUTHOR = imported ? IMPORT_AUTHOR : 'E-Mail-Abgleich', own = x => Number(x.id) < 0 || isImported(state, state.dealById.get(Number(x.id)));
// Antwortet das Modell auf keinen von mehreren Aufrufen, ist es gestört: Das zählt beim Import nicht als Versuch.
const outage = imported && plan.calls.length > 1 && !answers.some(a => a.data);
const contacts = new Map(), deals = new Map(), entries = [], mails = [...plan.closed], stats = { logged: 0, created: 0, failed: 0 };
const clean = (v, n) => block(String(v ?? '').replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[Link]'), n), one = (v, n) => line(clean(v, 4000), n);
const contactOf = key => contacts.get(key) ?? (Number(key) > 0 && state.contactById.has(Number(key)) ? { key, id: Number(key), row: state.contactById.get(Number(key)), changed: false } : null);
const dealOf = id => { const key = String(id); if (!deals.has(key)) { const d = state.dealById.get(Number(id)); if (!d) return null; deals.set(key, { key, id: Number(d.id), row: dealRow(d, {}, AUTHOR, '').row, contactKey: null, changed: false }); } return deals.get(key); };
plan.calls.forEach((call, i) => {
  // Nur über die Kennung zuordnen: Scheitert ein Aufruf, fehlt seine Antwort und die übrigen rücken auf.
  const a = answers.find(x => x.ref === call.ref) ?? {}, d = a.data, seen = new Map(call.mails.map(m => [m.id, new Set()]));
  if (!d || typeof d !== 'object' || !Array.isArray(d.entries)) {
    const why = line(typeof problem === 'string' ? problem : problem?.message ?? 'Auswertung fehlgeschlagen', 200);
    for (const m of call.mails) { const attempts = m.attempts + (outage ? 0 : 1), over = attempts >= (imported ? cfg.importAttempts : cfg.maxAttempts); stats.failed++; mails.push({ id: m.id, status: over ? 'failed' : imported ? 'history' : 'pending', result: why, attempts }); }
    return;
  }
  const mailOf = n => call.mails[Number(n) - 1], parties = new Map(call.mails.flatMap(m => m.outside).map(p => [p.email, p]));
  // Bekannt im Gespräch dieser Firma: vorhandene Kontakte und die in diesem Lauf angelegten.
  const local = new Map(call.contactIds.map(id => [String(id), true]));
  const findLocal = email => [...local.keys()].find(k => String(contactOf(k)?.row.email ?? '').toLowerCase() === email);
  const wanted = (Array.isArray(d.contacts) ? d.contacts : []).slice(0, 5).map(c => ({ ...c, email: line(c?.email, 200).toLowerCase() })).filter(c => !c.email || parties.has(c.email));
  const values = c => Object.fromEntries(Object.keys(CONTACT).map(k => [k, one(c[k], CONTACT[k])]).filter(([, v]) => v));
  const fill = (key, v) => { const c = contactOf(key), add = Object.fromEntries(Object.entries(v).filter(([k]) => !String(c.row[k] ?? '').trim())); if (Object.keys(add).length) contacts.set(key, { ...c, row: contactRow(c.row, add), changed: true }); };
  const createContact = v => { const twin = findContacts(state, v); if (twin.length === 1 && v.email && String(twin[0].email ?? '').toLowerCase() === v.email) { local.set(String(twin[0].id), true); return String(twin[0].id); }
    const key = 'neu-' + (contacts.size + 1) + '-' + i, row = newContact(state, v); // Die Domain zählt mehr als die Schreibweise in einer Signatur.
    row.company = companyByDomain(state, v.email) || row.company; contacts.set(key, { key, id: -1, row, changed: true }); local.set(key, true); return key; };
  for (const c of wanted) { const v = values(c), key = Number(c.contact) > 0 && local.has(String(c.contact)) ? String(c.contact) : c.email ? findLocal(c.email) : null; if (key) { if (Object.keys(v).length) fill(key, v); } }
  const partner = m => {
    const emails = m.direction === 'in' ? [m.sender] : m.outside.map(p => p.email), key = emails.map(findLocal).find(Boolean); if (key) return key;
    const email = emails[0], v = values(wanted.find(c => c.email === email) ?? {}); if (!v.name && !v.company) { if (local.size) return [...local.keys()][0]; v.name = parties.get(email)?.name || email; }
    return createContact({ ...v, email });
  };
  const fresh = new Map();
  const target = (m, id, title, stage) => {
    if (Number(id) > 0) return call.dealIds.includes(Number(id)) ? dealOf(Number(id)) : null;
    const t = one(title, 160), k = norm(t); if (!k) return null;
    const twin = call.dealIds.map(dealOf).find(x => x && !isClosed(x.row) && norm(x.row.title) === k); if (twin) return twin;
    if (!fresh.has(k)) { if (fresh.size >= 2) return null; const key = 'neu-' + i + '-' + fresh.size, s = stageOf(stage), x = { key, id: -1, row: dealRow(null, { title: t, stage: s && (imported || !isClosed({ stage: s })) ? s : 'Interesse' }, AUTHOR, '').row, contactKey: partner(m), changed: true }; deals.set(key, x); fresh.set(k, x); stats.created++; }
    return fresh.get(k);
  };
  const source = m => line('E-Mail vom ' + german(m.day) + (m.direction === 'out' ? ' an ' + (m.outside[0]?.name || m.outside[0]?.email || '') : ' von ' + (m.senderName || m.sender)) + (m.subject ? ': „' + m.subject + '“' : ''), 200);
  const add = (x, m, kind, text, day) => entries.push({ dealKey: x.key, row: { ...entryRow({ kind, text, date: day }, AUTHOR, source(m)).row, mailId: m.messageId } });
  const ask = (x, m, text) => { if (imported) return; const t = one(text, 600), k = norm(t); if (!k) return; const old = Number(x.id) > 0 ? state.entriesOf(x.id).filter(e => e.kind === 'Frage').map(e => norm(e.text)) : []; if (old.includes(k) || entries.some(e => e.dealKey === x.key && e.row.kind === 'Frage' && norm(e.row.text) === k)) return; add(x, m, 'Frage', t, today); };
  for (const e of d.entries.slice(0, 20)) {
    const m = mailOf(e?.mail); let text = clean(e?.text, 1200); if (!m || !text) continue;
    const x = target(m, e.deal, e.newDeal, e.stage); if (!x || seen.get(m.id).has(x.key)) continue; seen.get(m.id).add(x.key);
    const s = stageOf(e.stage), before = x.row, change = {}, step = one(e.nextStep, 300), due = day(e.dueDate), date = due && due >= today ? due : '';
    if (imported) { if (s && own(x) && !isClosed(before) && STAGES.indexOf(s) > STAGES.indexOf(before.stage)) change.stage = s; }
    else if (!isClosed(before)) {
      if (s && !isClosed({ stage: s }) && STAGES.indexOf(s) > STAGES.indexOf(before.stage)) change.stage = s;
      if (step && norm(step) !== norm(before.nextStep)) { change.nextStep = step;
        // Ohne Termin: Sind wir am Zug, gleich wieder vorlegen; wartet ihr auf den Kunden, nach einer Woche.
        change.dueDate = date || (m.direction === 'out' || waits(step) ? addDays(today, FOLLOW_UP_DAYS) : today); if (before.nextStep) text += '\nNächster Schritt vorher: ' + before.nextStep + (before.dueDate ? ' (' + german(before.dueDate) + ')' : ''); }
      else if (date && date !== before.dueDate) change.dueDate = date;
    }
    add(x, m, 'E-Mail', text, m.day); stats.logged++;
    if (s && isClosed({ stage: s }) && !isClosed(before)) ask(x, m, 'Laut E-Mail vom ' + german(m.day) + ' ist der Vorgang „' + s + '“. Soll er abgeschlossen werden?');
    if (change.stage) add(x, m, STAGE_CHANGE, before.stage + ' → ' + change.stage, imported ? m.day : today);
    if (Object.keys(change).length) { x.row = { ...before, ...change, stepAt: nowIso(), mailedAt: '' }; x.changed = true; }
  }
  const q = d.question, qm = mailOf(q?.mail), qx = qm && Number(q.deal) > 0 && call.dealIds.includes(Number(q.deal)) ? dealOf(Number(q.deal)) : qm && fresh.size === 1 ? [...fresh.values()][0] : null;
  if (qx && !isClosed(qx.row)) ask(qx, qm, q.text);
  for (const m of call.mails) { const n = seen.get(m.id).size; mails.push({ id: m.id, status: 'done', result: n ? 'eingetragen' : 'nichts Kundenrelevantes', attempts: m.attempts }); }
});
// LinkedIn-Benachrichtigungen: Eintrag beim laufenden Vorgang der Person, ohne laufenden Vorgang keiner. Bei gleichen Namen fragt der Abgleich.
for (const n of plan.linkedin ?? []) {
  const hits = noticeContacts(state.contacts, n), done = result => mails.push({ id: n.id, status: result === 'eingetragen' ? 'done' : 'ignored', result, attempts: n.attempts }); if (!hits.length) { done('LinkedIn: niemand aus dem CRM'); continue; }
  const live = c => state.deals.filter(d => Number(d.contactId) === Number(c.id) && !isClosed(d)).sort(dealOrder)[0], c = hits.find(live) ?? hits[0], d = live(c), cid = Number(c.id);
  if (!d) { done('LinkedIn: kein laufender Vorgang'); continue; }
  const x = dealOf(d.id), quote = n.text ? '„' + n.text.replace(/[„“”]/g, '"') + '“' : '';
  const row = (kind, text, date) => entries.push({ dealKey: x.key, row: { ...entryRow({ kind, text, date }, AUTHOR, 'LinkedIn ' + n.type + ': ' + n.url).row, mailId: n.messageId } });
  if (hits.length > 1) row('Frage', n.name + (n.type === 'Kommentar' ? ' hat deinen LinkedIn-Beitrag kommentiert' + (quote ? ': ' + quote : '.') : ' hat dir bei LinkedIn geschrieben.') + ' Diesen Namen gibt es im CRM mehrmals (' + hits.slice(0, 5).map(who).join('; ') + '). Wer war es?', today);
  else { row('LinkedIn', n.type === 'Kommentar' ? 'Kommentar zu deinem Beitrag' + (quote ? ': ' + quote : '.') : 'Nachricht an dich.', n.day); const k = contactOf(String(cid)); if (n.profile && k && !k.row.linkedin) contacts.set(k.key, { ...k, row: contactRow(k.row, { linkedin: n.profile }), changed: true }); }
  stats.logged++; done('eingetragen');
}
// Erledigtes behält nur Datum und Ergebnis; Inhalt, Absender und Betreff werden gelöscht.
const original = new Map(rows('Read Mails').map(m => [Number(m.id), m])), keep = m => { const o = ['pending', 'history'].includes(m.status) ? original.get(m.id) : null; return { ...m, sender: o?.sender ?? '', senderName: o?.senderName ?? '', participants: o?.participants ?? '[]', subject: o?.subject ?? '', text: o?.text ?? '' }; };
// Neue Kontakte nur, wenn ein Vorgang sie braucht; Ergänzungen zu vorhandenen immer.
const needed = new Set([...deals.values()].map(x => x.contactKey).filter(Boolean));
return [{ json: { contacts: [...contacts.values()].filter(c => c.changed && (c.id > 0 || needed.has(c.key))).map(({ key, id, row }) => ({ key, id, row })),
  deals: [...deals.values()].filter(x => x.changed).map(({ key, id, row, contactKey }) => ({ key, id, row, contactKey })), entries: entries.map(e => ({ ...e, dealId: Number(e.dealKey) || 0 })), mails: mails.map(keep),
  stats: { ...stats, ...usageOf(answers), read: plan.read, calls: plan.calls.length, waiting: plan.waiting } } }];
