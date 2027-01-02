// Aktionen der CRM-Seiten. Person und Stufe hat der Portalserver geprüft (viewer); jede Schreibaktion prüft die Stufe hier erneut.
const b = $('Webhook').first().json.body ?? {}, state = load();
const LEVEL = { reader: 1, editor: 2, manager: 3 }, cut = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
const plan = () => {
  if (!b || typeof b !== 'object' || typeof b.action !== 'string') no(400, 'Ungültige Aktion.');
  if (b.action === 'describe') return { route: 'describe' };
  // Postfächer gibt es nur auf der Einrichtungsseite (ohne page), die das Portal Administratoren vorbehält.
  if (/^mailbox-/.test(b.action)) {
    if (b.page !== undefined) no(403, 'Dafür fehlt die Berechtigung.');
    if (b.action === 'mailbox-save') return { route: 'mailbox', call: { action: 'save', values: b.values ?? {} } };
    const edited = b.action.match(/^mailbox-edit-(\d{1,15})$/);
    if (edited) return { route: 'mailbox', call: { action: 'save', mailboxId: edited[1], values: b.values ?? {} } };
    if (b.action === 'mailbox-settings') {
      const v = b.values ?? {}, old = rows('Read Settings')[0], dailyCalls = Number(v.dailyCalls), mode = v.mode ?? old?.mode ?? 'night'; if (!['now', 'hour', 'night'].includes(mode) || !['on', 'off'].includes(v.brief) || ![undefined, 'on', 'off'].includes(v.drafts) || !Number.isInteger(dailyCalls) || dailyCalls < 1 || dailyCalls > 5000) no(400, 'Einstellung ungültig.');
      return { route: 'settings', settings: { id: Number(old?.id ?? -1), row: { kind: 'settings', mode, dailyCalls, brief: v.brief, drafts: v.drafts ?? old?.drafts ?? '', style: v.drafts === undefined ? old?.style ?? '' : block(v.style, 600) } } };
    }
    if (b.action === 'mailbox-sync') return { route: 'mailbox', call: { action: 'check', mailboxId: b.rowId }, sync: true };
    if (b.action === 'mailbox-remove') return { route: 'mailbox', call: { action: 'remove', mailboxId: b.rowId } };
    no(400, 'Ungültige Aktion.');
  }
  const level = LEVEL[b.viewer?.level] ?? 0, author = line(b.viewer?.name, 120) || 'Unbekannt', v = b.values && typeof b.values === 'object' ? b.values : {};
  const may = n => { if (level < n) no(403, 'Dafür fehlt die Berechtigung.'); };
  const deal = id => state.dealById.get(Number(id)) ?? no(404, 'Vorgang nicht gefunden.');
  const contact = id => state.contactById.get(Number(id)) ?? no(404, 'Kontakt nicht gefunden.');
  // Formulare schicken leere Felder nicht mit: Ein angezeigtes, geleertes Feld wird geleert.
  const all = (...keys) => Object.fromEntries(keys.map(k => [k, v[k] ?? '']));
  // Original-E-Mail lesen: nur zu einem Eintrag, der sie schon als Beleg trägt, nie eine frei gewählte aus dem Postfach.
  if (b.action === 'mail-view' || b.action === 'deal-mail') {
    may(1);
    const e = b.action === 'deal-mail' ? originOf(state, deal(b.rowId)) : state.entries.find(x => String(x.id) === String(b.rowId)), ref = mailRef(e);
    if (!ref) no(404, 'Zu diesem Eintrag ist keine E-Mail hinterlegt.'); if (!rows('Read Mailboxes').length) no(409, 'Es ist kein Postfach verbunden.');
    const mail = String(state.contactById.get(Number(state.dealById.get(Number(e.dealId))?.contactId))?.email ?? '').toLowerCase(), domain = domainOf(mail);
    // Der Tag eines Eintrags muss nicht der seiner E-Mail sein. Oft nennt ihn ein anderer Eintrag zu derselben E-Mail.
    const days = [...new Set([ref.day, ...state.entries.map(mailRef).filter(r => r?.mailId === ref.mailId).map(r => r.day)])].filter(Boolean).slice(0, 5);
    return { route: 'mail', call: { mailId: ref.mailId, days, partner: domain && !FREE.has(domain) ? '@' + domain : mail } };
  }
  // Heute dran: Jeder Knopf legt fest, wann der Vorgang wieder vorgelegt wird.
  if (/^today-/.test(b.action)) {
    may(2);
    const old = deal(String(b.rowId).replace(/^task-/, '')), on = german, step = (values, extra = {}) => { const r = dealRow(old, values, author, ''); return { deal: { id: Number(old.id), row: { ...r.row, stepAt: nowIso(), mailedAt: '', ...extra } }, entries: r.entries }; };
    // Aufgabe zurück oder zurückgeholt. Nummer, Zuständige, Stand und Ergebnis liest der Portalserver selbst.
    if (b.action === 'today-result' || b.action === 'today-back') {
      const t = taskOf(old), back = b.action === 'today-back'; if (!t || (!back && Number(v.task) !== Number(t.id))) no(409, 'Diese Aufgabe ist schon übernommen.');
      const who = doer(t), log = text => entryRow({ kind: STEP_CHANGE, text }, author, 'Aufgabe ' + t.id), mine = isHanded(old) && !isClosed(old), free = extra => ({ deal: { id: Number(old.id), row: { ...dealRow(old, {}, author, '').row, task: '', ...extra } } });
      if (back || v.status === 'cancelled') return save({ ...(mine ? step({ dueDate: old.dueDate || today }, { task: '' }) : free()), entries: [log((back ? 'Zurückgeholt von ' : 'Ohne Ergebnis beendet von ') + who + ': ' + t.title)], message: back ? 'Wieder bei dir. Die Aufgabe selbst bleibt unter Aufgaben bestehen.' : 'Die Aufgabe „' + cut(t.title, 100) + '“ endete ohne Ergebnis. Der Schritt ist wieder bei dir.' });
      if (v.status !== 'done') no(409, 'Diese Aufgabe ist noch nicht abgeschlossen.');
      // Eine E-Mail ist mit dem Ergebnis nicht verschickt: Der Schritt bleibt und kommt mit neuem Entwurf zurück.
      const text = block(v.result, 20000), letter = mine && t.mail === true, entry = entryRow({ kind: 'Notiz', text: (letter ? GROUNDWORK : 'Erledigt: ') + t.step + (text ? '\nErgebnis: ' + (text.length > 3400 ? text.slice(0, 3400) + '… (vollständig in der Aufgabe)' : text) : '') }, who, 'Aufgabe ' + t.id + ' · ' + t.title);
      if (letter) return save({ ...step({ dueDate: today }, { task: '' }), entries: [entry], draft: true, message: 'Ergebnis von ' + who + ' ist da. Die E-Mail verschickst du selbst.' });
      // Sonst wie „Erledigt“: Das Ergebnis zählt als Neuigkeit, daraus leitet das CRM den nächsten Schritt ab.
      return save({ ...(mine ? step({ nextStep: '', dueDate: '' }, { task: '', stepAt: new Date(Date.parse(nowIso()) - 3600000).toISOString() }) : free()), entries: [entry], draft: !isClosed(old), message: 'Ergebnis von ' + who + ' steht in der Akte.' });
    }
    if (isClosed(old)) no(409, 'Dieser Vorgang ist schon abgeschlossen.');
    if (b.action === 'today-give') {
      const id = Number(v.task), title = line(v.title, 150), who = line(v.assignee, 120); if (!(id > 0) || !title || !who) no(400, 'Aufgabe fehlt.');
      if (taskOf(old)) no(409, 'Dieser Vorgang ist schon abgegeben.'); if (!old.nextStep) no(409, 'Der Stand hat sich geändert. Bitte die Seite neu öffnen.');
      const t = { id, title, who, kind: line(v.kind, 20), step: old.nextStep, ...(mailDraft(state, old, rows('Read Settings')[0], rows('Read Mailboxes')) ? { mail: true } : {}) };
      return save({ ...step({}, { task: JSON.stringify(t) }), entries: [entryRow({ kind: STEP_CHANGE, text: 'Abgegeben an ' + doer(t) + ': ' + title }, author, 'Aufgabe ' + id)], message: 'Abgegeben an ' + doer(t) + '. Das Ergebnis kommt hierher zurück.' });
    }
    if (b.action === 'today-mail') {
      const c = state.contactById.get(Number(old.contactId)), due = addDays(today, FOLLOW_UP_DAYS), watched = rows('Read Mailboxes').length > 0, name = c?.name || c?.company || 'dem Kunden';
      // Mit Postfach trägt der Abgleich die gesendete E-Mail ein und prüft, ob sie hinausging; ohne steht sie gleich im Verlauf.
      const s = step({ nextStep: 'Auf Antwort von ' + name + ' warten', dueDate: due }, watched ? { mailedAt: today } : {});
      return save({ ...s, entries: watched ? s.entries : [entryRow({ kind: 'E-Mail', text: 'E-Mail an ' + name + (v.text ? ': ' + line(v.text, 300) : '') }, author, 'Heute dran'), ...s.entries], message: 'Dein Mailprogramm ist offen, bitte dort senden. Ohne Antwort ist ' + (who(c) || 'der Vorgang') + ' am ' + on(due) + ' wieder dran.' });
    }
    if (/^today-(draft|linkedin)$/.test(b.action)) {
      const x = agendaOf(state, old); if (x.kind !== 'linkedin') no(409, 'Der Stand hat sich geändert. Bitte die Seite neu öffnen.');
      if (b.action === 'today-draft') {
        if (!draftsOn(rows('Read Settings')[0], rows('Read Mailboxes'))) no(409, 'Entwürfe sind ausgeschaltet.');
        return save({ deal: { id: Number(old.id), row: null }, draft: true, ask: { post: block(v.post, 3000) || no(400, 'Der eingefügte Text fehlt.'), thought: block(v.thought, 600) }, message: 'Entwurf ist da. Bitte prüfen und selbst senden.' });
      }
      const c = state.contactById.get(Number(old.contactId)), text = block(v.text, 3900) || no(400, 'Text fehlt.'), entry = entryRow({ kind: 'LinkedIn', text: (x.mode === 'antwort' ? 'Geantwortet' : 'Nachricht geschrieben') + ': „' + text + '“' }, author, 'Heute dran');
      // Der nächste Schritt bleibt, wie er ist. Ohne einen warten wir auf die Antwort.
      if (old.nextStep && !REPLY_STEP.test(old.nextStep)) return save({ ...step({}), entries: [entry], message: 'Kopiert und eingetragen, bitte bei LinkedIn senden. Nächster Schritt bleibt: ' + old.nextStep });
      const nextStep = 'Auf Antwort von ' + (c?.name || 'der Person') + ' bei LinkedIn warten', dueDate = addDays(today, FOLLOW_UP_DAYS);
      return save({ ...step({ nextStep, dueDate }), entries: [entry], message: 'Kopiert und eingetragen, bitte bei LinkedIn senden. Wieder dran am ' + on(dueDate) + ': ' + nextStep + '.' });
    }
    if (b.action === 'today-sent') return save({ deal: { id: Number(old.id), row: { ...dealRow(old, {}, author, '').row, mailedAt: '' } }, message: 'Gut. Wieder dran am ' + on(old.dueDate || addDays(today, FOLLOW_UP_DAYS)) + '.' });
    if (b.action === 'today-later' || b.action === 'today-rest') {
      const n = b.action === 'today-rest' ? 90 : Number(v.choice); if (![1, 7, 30, 90].includes(n)) no(400, 'Zeitraum unbekannt.');
      // Eine vertagte Benachrichtigung soll als solche wiederkommen.
      const x = agendaOf(state, old), note = x.kind === 'linkedin' && x.news && !old.nextStep ? { nextStep: 'Auf ' + (x.mode === 'post' ? 'Nachricht' : 'Kommentar') + ' bei LinkedIn antworten' } : {};
      return save({ ...step({ ...note, dueDate: addDays(today, n) }), message: (n === 90 ? 'Ruht bis ' : 'Wieder dran am ') + on(addDays(today, n)) + '.' });
    }
    if (b.action === 'today-paid') return save({ ...step({ stage: 'Bezahlt', nextStep: '', dueDate: '' }), message: 'Als bezahlt abgeschlossen.' });
    if (b.action === 'today-step') {
      const text = line(v.nextStep ?? v.text, 300) || no(400, 'Nächster Schritt fehlt.'), given = day(v.dueDate) ?? no(400, 'Datum ungültig.');
      // Ein vereinbarter Termin bleibt, solange der Schritt derselbe ist.
      const dueDate = given || (norm(text) === norm(old.nextStep) && old.dueDate > today ? old.dueDate : waits(text) ? addDays(today, FOLLOW_UP_DAYS) : today);
      return save({ ...step({ nextStep: text, dueDate }), draft: dueDate <= today, message: dueDate > today ? 'Gespeichert. Wieder dran am ' + on(dueDate) + '.' : 'Gespeichert.' });
    }
    // Erledigt: Der Schritt steht im Verlauf, das CRM wählt gleich den nächsten. Er gilt als vor dem Eintrag gesetzt, sonst fiele der Eintrag nicht als neu auf.
    if (b.action === 'today-done') {
      const told = block(v.text, 3500), text = [old.nextStep ? 'Erledigt: ' + old.nextStep : told ? '' : 'Erledigt.', told].filter(Boolean).join('\n');
      return save({ ...step({ nextStep: '', dueDate: '' }, { stepAt: new Date(Date.parse(nowIso()) - 3600000).toISOString() }), entries: [entryRow({ kind: parseDraft(old)?.art === 'termin' ? 'Termin' : 'Notiz', text }, author, 'Heute dran')], draft: true, message: 'Erledigt.' });
    }
    no(400, 'Ungültige Aktion.');
  }
  const answered = b.action.match(/^answer-(\d{1,15})$/);
  const company = () => companyByItem(state, b.item) ?? no(404, 'Unternehmen nicht gefunden.');
  if (b.action === 'deal-new') {
    may(2);
    // In der Akte eines Unternehmens steht die Firma fest.
    if (b.page === 'companies') v.company = company().name;
    let found = v.contact && v.contact !== 'new' ? contact(v.contact) : null, create = null;
    if (!found) {
      const c = newContact(state, all('name', 'company', 'email', 'phone')), hits = findContacts(state, c);
      // Einen eindeutig vorhandenen Kontakt nicht doppelt anlegen. Nur eine Firma reicht dafür nicht, wenn dort schon Personen stehen.
      if (hits.length === 1 && (c.name || !hits[0].name)) found = hits[0]; else create = { id: -1, row: c };
    }
    const d = dealRow(null, { ...all('title', 'nextStep', 'dueDate', 'owner'), stage: v.stage ?? 'Kontakt', contactId: found ? Number(found.id) : 0 }, author, 'CRM');
    return save({ contact: create, deal: { id: -1, row: d.row }, entries: v.text ? [entryRow({ kind: 'Notiz', text: v.text }, author, '')] : [], message: 'Vorgang angelegt.', open: 'deal' });
  }
  if (b.action === 'deal-edit') {
    may(2);
    const old = deal(b.item), d = dealRow(old, { ...all('title', 'nextStep', 'dueDate', 'owner'), stage: v.stage, contactId: v.contact === undefined ? undefined : Number(contact(v.contact).id) }, author, '');
    return save({ deal: { id: Number(old.id), row: d.row }, entries: d.entries, message: d.changed ? 'Gespeichert.' : 'Nichts geändert.' });
  }
  if (b.action === 'entry-new') {
    may(2);
    const d = deal(b.item), kind = kindOf(v.kind) ?? no(400, 'Art unbekannt.');
    return save({ deal: { id: Number(d.id), row: null }, entries: [entryRow({ kind, text: v.text, date: v.date }, author, '')], draft: kind !== 'Frage', message: kind === 'Frage' ? 'Frage gestellt.' : 'Eintrag gespeichert.' });
  }
  if (b.action === 'answer' || answered) {
    may(2);
    const e = state.entries.find(x => String(x.id) === String(answered ? answered[1] : b.rowId) && x.kind === 'Frage') ?? no(404, 'Frage nicht gefunden.');
    if (!isOpenQuestion(e)) no(409, 'Diese Frage ist schon beantwortet.');
    const old = deal(e.dealId);
    // Das Formular in der Akte zeigt nächsten Schritt und Termin vorbelegt: geleert heißt leeren. Das Antwortfeld der Listen kennt nur den Text.
    const d = answered ? dealRow(old, all('nextStep', 'dueDate'), author, '') : null;
    // Wer den nächsten Schritt dabei vor sich sieht, bestätigt ihn mit.
    return save({ deal: { id: Number(old.id), row: d ? { ...d.row, stepAt: nowIso() } : null }, entries: [answerRow(e, v.text, author)], draft: !answered, message: 'Antwort gespeichert.' });
  }
  if (b.action === 'contact-new') { may(2); const row = newContact(state, all('name', 'company', 'role', 'email', 'phone', 'note', 'salutation', 'linkedin')); return save({ contact: { id: -1, row }, message: 'Kontakt angelegt.', open: 'contact' }); }
  if (b.action === 'contact-edit') { may(2); const c = contact(b.item); return save({ contact: { id: Number(c.id), row: contactRow(c, all('name', 'company', 'role', 'email', 'phone', 'note', 'salutation', 'linkedin')) }, message: 'Gespeichert.' }); }
  if (b.action === 'company-new') {
    may(2);
    const row = newContact(state, all('name', 'company', 'role', 'email', 'phone', 'note')); if (!row.company) no(400, 'Name des Unternehmens fehlt.');
    const old = companiesOf(state).find(g => g.key === norm(row.company)), hits = old ? findContacts(state, row) : [];
    // Nichts doppelt anlegen: bekanntes Unternehmen ohne neue Person, oder die Person gibt es dort schon.
    if (old && (!row.name || hits.length)) return { route: 'respond', status: 200, body: { version: 1, message: row.name ? row.name + ' gibt es schon, nichts angelegt.' : 'Dieses Unternehmen gibt es schon, nichts angelegt.', open: { page: 'companies', item: String(old.id) } } };
    return save({ contact: { id: -1, row }, message: old ? 'Person bei „' + old.name + '“ angelegt.' : 'Unternehmen angelegt.', open: 'company' });
  }
  if (b.action === 'person-new') {
    may(2);
    const g = company(), row = contactRow(null, { ...all('name', 'role', 'email', 'phone', 'note', 'salutation', 'linkedin'), company: g.name }); if (!row.name) no(400, 'Name fehlt.');
    const twin = findContacts(state, row)[0]; if (twin) no(409, 'Diesen Kontakt gibt es schon: ' + who(twin) + '.');
    return save({ contact: { id: -1, row }, message: 'Person angelegt.' });
  }
  if (b.action === 'company-edit') {
    may(2);
    const g = company(), name = line(v.company, 120) || no(400, 'Name des Unternehmens fehlt.'), own = all('email', 'phone', 'note'), target = companiesOf(state).find(x => x.key === norm(name) && x.key !== g.key);
    // Der Name steht bei jeder Person. Trägt ein anderes Unternehmen ihn schon, gehören danach beide zusammen.
    const spelled = target ? target.name : name, plain = c => Object.fromEntries([...Object.keys(CONTACT), 'note'].map(k => [k, String(c[k] ?? '')]));
    const contacts = g.people.filter(c => c.company !== spelled).map(c => ({ id: Number(c.id), row: { ...plain(c), company: spelled } }));
    if (g.head) contacts.push({ id: Number(g.head.id), row: contactRow(g.head, { ...own, company: spelled }) });
    else if (own.email || own.phone || own.note) contacts.push({ id: -1, row: contactRow(null, { ...own, company: spelled }) });
    return save({ contacts, message: target ? 'Mit „' + target.name + '“ zusammengeführt.' : 'Gespeichert.' });
  }
  if (b.action === 'deal-delete') { may(3); const d = deal(b.rowId); return { route: 'delete', dealIds: [Number(d.id)], contactId: -1, message: 'Vorgang mit Verlauf gelöscht.' }; }
  if (b.action === 'contact-delete') {
    may(3);
    const c = contact(b.rowId), dealIds = state.deals.filter(d => Number(d.contactId) === Number(c.id)).map(d => Number(d.id));
    return { route: 'delete', dealIds, contactId: Number(c.id), message: 'Kontakt gelöscht' + (dealIds.length ? ', dazu ' + dealIds.length + (dealIds.length === 1 ? ' Vorgang' : ' Vorgänge') + ' mit Verlauf.' : '.') };
  }
  no(400, 'Ungültige Aktion.');
};
try { return [{ json: plan() }]; }
catch (e) { if (!(e instanceof Refusal)) throw e; return [{ json: { route: 'respond', status: e.status, body: { version: 1, error: e.message } } }]; }
