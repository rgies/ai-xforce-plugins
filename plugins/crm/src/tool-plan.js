// Werkzeug Crm: Aufrufer und Herkunft liefert das Autonomy Gate in xforce. Gelöscht wird hier nie.
const i = $('Start').first().json, x = i.xforce, state = load();
const brief = d => { const c = state.contactById.get(Number(d.contactId)), last = state.entriesOf(d.id)[0], open = state.entriesOf(d.id).filter(isOpenQuestion).length;
  return { deal: Number(d.id), title: d.title, contact: who(c), stage: d.stage, ...(d.nextStep ? { nextStep: d.nextStep } : {}), ...(d.dueDate ? { dueDate: d.dueDate } : {}), ...(isOverdue(d) ? { overdue: true } : {}), ...(d.owner ? { owner: d.owner } : {}), ...(isHanded(d) ? { handedTo: doer(taskOf(d)) } : {}), ...(open ? { openQuestions: open } : {}), ...(last?.date ? { lastEntry: last.date } : {}), ...(!isClosed(d) && isImported(state, d) ? { note: 'Vorgeschichte aus älteren E-Mails, nicht zu erledigen.' } : {}) }; };
const card = c => ({ contactId: Number(c.id), ...Object.fromEntries(['name', 'company', 'role', 'email', 'phone', 'linkedin', 'note'].filter(k => c[k]).map(k => [k, c[k]])) });
const done = o => ({ route: 'respond', result: { ok: true, ...o } });
const plan = () => {
  if (!x || typeof x !== 'object' || x.version !== 1) no(400, 'Kein gültiger Laufkontext.');
  // Läufe, die jemand von außen angestoßen hat (z. B. eine fremde E-Mail), sehen und ändern keine Kundendaten.
  if (x.external !== false) no(403, 'Das CRM ist in Läufen von außen nicht verfügbar.');
  const author = line(x.agentName, 120) || 'KI-Mitarbeiter', source = line(i.source, 200), action = line(i.action, 20).toLowerCase();
  // Leer = nicht angegeben, „-“ = Feld leeren.
  const given = keys => Object.fromEntries(keys.filter(k => typeof i[k] === 'string' && i[k].trim()).map(k => [k, i[k].trim() === '-' ? '' : i[k]]));
  const deal = () => state.dealById.get(Number(i.deal)) ?? no(404, Number(i.deal) ? 'Vorgang ' + Number(i.deal) + ' gibt es nicht. Mit search suchen.' : 'deal (Nummer des Vorgangs) fehlt. Mit search suchen.');
  const DEAL = ['title', 'stage', 'nextStep', 'dueDate', 'owner'];
  if (action === 'search') {
    const words = norm(i.query).split(' ').filter(Boolean), stage = line(i.stage, 40) ? stageOf(i.stage) ?? no(400, 'Stufe unbekannt. Möglich: ' + STAGES.join(', ') + '.') : null;
    const hit = t => words.every(w => norm(t).includes(w));
    // Ohne Suchwort und Stufe nur laufende Vorgänge; mit Suchwort auch beendete.
    const deals = state.deals.filter(d => (stage ? d.stage === stage : words.length || !isClosed(d)) && hit([d.title, who(state.contactById.get(Number(d.contactId))), d.nextStep, d.owner].join(' '))).sort((a, b) => Number(isImported(state, a)) - Number(isImported(state, b)) || dealOrder(a, b));
    const contacts = words.length ? state.contacts.filter(c => hit(who(c) + ' ' + (c.email ?? '')) && !deals.some(d => Number(d.contactId) === Number(c.id))) : [];
    return done({ total: deals.length, deals: deals.slice(0, 40).map(brief), ...(contacts.length ? { contactsWithoutDeal: contacts.slice(0, 10).map(card) } : {}) });
  }
  if (action === 'read') {
    const d = deal(), c = state.contactById.get(Number(d.contactId)), all = state.entriesOf(d.id);
    return done({ ...brief(d), contact: c ? card(c) : null, total: all.length, entries: all.slice(0, 30).map(e => ({ entry: Number(e.id), kind: e.kind, date: e.date, text: e.text, author: e.author, ...(e.source ? { source: e.source } : {}),
      ...(e.kind === 'Frage' ? (isOpenQuestion(e) ? { open: true } : { answer: e.answer, answeredBy: e.answeredBy, answeredAt: e.answeredAt }) : {}) })) });
  }
  if (action === 'questions') {
    const open = state.entries.filter(e => isOpenQuestion(e) && state.dealById.has(Number(e.dealId)) && (!Number(i.deal) || Number(e.dealId) === Number(i.deal)));
    return done({ total: open.length, questions: open.slice(0, 50).map(e => ({ question: Number(e.id), text: e.text, date: e.date, author: e.author, deal: Number(e.dealId), title: state.dealById.get(Number(e.dealId)).title })) });
  }
  if (action === 'create') {
    const c = given(['company', 'role', 'email', 'phone', 'linkedin']); if (line(i.contact, 120)) c.name = i.contact;
    const wanted = newContact(state, c), byId = /^\d{1,15}$/.test(line(i.contact, 120)) ? state.contactById.get(Number(i.contact)) ?? no(404, 'Kontakt ' + Number(i.contact) + ' gibt es nicht.') : null, hits = byId ? [byId] : findContacts(state, wanted);
    if (hits.length > 1) no(409, 'Mehrere Kontakte passen. contact = contactId des richtigen Kontakts angeben.', { contacts: hits.slice(0, 10).map(card) });
    const found = hits.length && (byId || wanted.name || !hits[0].name) ? hits[0] : null;
    const twin = found && state.deals.find(d => Number(d.contactId) === Number(found.id) && !isClosed(d) && norm(d.title) === norm(i.title));
    if (twin) return done({ existed: true, note: 'Dieser Vorgang läuft schon; nichts angelegt.', ...brief(twin) });
    // Bei einem vorhandenen Kontakt nur leere Felder ergänzen, nie überschreiben.
    const fill = found ? Object.fromEntries(['company', 'role', 'email', 'phone', 'linkedin'].filter(k => !found[k] && wanted[k]).map(k => [k, wanted[k]])) : {};
    const d = dealRow(null, { title: '', ...given(DEAL), contactId: found ? Number(found.id) : 0 }, author, source);
    return save({ contact: found ? (Object.keys(fill).length ? { id: Number(found.id), row: contactRow(found, fill) } : null) : { id: -1, row: wanted }, deal: { id: -1, row: d.row }, entries: line(i.text, 10) ? [entryRow({ kind: kindOf(i.kind) ?? 'Notiz', text: i.text, date: i.date }, author, source)] : [], message: 'Vorgang angelegt.' });
  }
  if (action === 'update') {
    const old = deal(), d = dealRow(old, given(DEAL), author, source), c = state.contactById.get(Number(old.contactId)), cv = given(['company', 'role', 'email', 'phone', 'linkedin']);
    const contact = c && Object.keys(cv).length ? { id: Number(c.id), row: contactRow(c, cv) } : null;
    if (!d.changed && !contact) no(400, 'Keine Änderung angegeben.');
    return save({ contact, deal: { id: Number(old.id), row: d.changed ? d.row : null }, entries: d.entries, message: 'Gespeichert.' });
  }
  if (action === 'log') {
    const old = deal(), kind = kindOf(i.kind) ?? no(400, 'kind fehlt oder ist unbekannt. Möglich: ' + KINDS.join(', ') + '.'), e = entryRow({ kind, text: i.text, date: i.date }, author, source), d = dealRow(old, given(DEAL.slice(1)), author, source);
    // Dieselbe Frage nicht zweimal stellen, auch wenn sie schon beantwortet ist; ebenso kein doppelter Eintrag desselben Tages.
    const twin = state.entriesOf(old.id).find(y => y.kind === kind && norm(y.text) === norm(e.row.text) && (kind === 'Frage' || y.date === e.row.date));
    if (twin && !d.changed) return done({ existed: true, entry: Number(twin.id), deal: Number(old.id), note: 'Steht schon im Verlauf; nichts eingetragen.', ...(twin.answer ? { answer: twin.answer } : {}) });
    return save({ deal: { id: Number(old.id), row: d.changed ? d.row : null }, entries: [...(twin ? [] : [e]), ...d.entries], message: twin ? 'Eintrag stand schon im Verlauf; Vorgang gespeichert.' : kind === 'Frage' ? 'Frage gestellt.' : 'Eingetragen.' });
  }
  if (action === 'answer') {
    const e = state.entries.find(y => Number(y.id) === Number(i.question) && y.kind === 'Frage') ?? no(404, 'Frage nicht gefunden. question = Nummer aus questions oder read.');
    if (!isOpenQuestion(e)) return done({ existed: true, note: 'Schon beantwortet; nichts geändert.', answer: e.answer });
    const old = state.dealById.get(Number(e.dealId)) ?? no(404, 'Vorgang nicht gefunden.'), d = dealRow(old, given(DEAL.slice(1)), author, source);
    return save({ deal: { id: Number(old.id), row: d.changed ? d.row : null }, entries: [answerRow(e, i.text, author), ...d.entries], message: 'Antwort gespeichert.' });
  }
  no(400, 'action unbekannt. Möglich: search, read, questions, create, update, log, answer.');
};
try { return [{ json: plan() }]; }
catch (e) { if (!(e instanceof Refusal)) throw e; return [{ json: { route: 'respond', result: { ok: false, error: e.message, ...e.extra } } }]; }
