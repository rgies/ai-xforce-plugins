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
      // Wie „Erledigt“: Das Ergebnis zählt als Neuigkeit, daraus leitet das CRM den nächsten Schritt ab.
      const text = block(v.result, 20000), entry = entryRow({ kind: 'Notiz', text: 'Erledigt: ' + t.step + (text ? '\nErgebnis: ' + (text.length > 3400 ? text.slice(0, 3400) + '… (vollständig in der Aufgabe)' : text) : '') }, who, 'Aufgabe ' + t.id + ' · ' + t.title);
      return save({ ...(mine ? step({ nextStep: '', dueDate: '' }, { task: '', stepAt: new Date(Date.parse(nowIso()) - 3600000).toISOString() }) : free()), entries: [entry], draft: !isClosed(old), message: 'Ergebnis von ' + who + ' steht in der Akte.' });
    }
    if (isClosed(old)) no(409, 'Dieser Vorgang ist schon abgeschlossen.');
    if (b.action === 'today-give') {
      const id = Number(v.task), title = line(v.title, 150), who = line(v.assignee, 120); if (!(id > 0) || !title || !who) no(400, 'Aufgabe fehlt.');
      if (taskOf(old)) no(409, 'Dieser Vorgang ist schon abgegeben.'); if (!old.nextStep) no(409, 'Der Stand hat sich geändert. Bitte die Seite neu öffnen.');
      const t = { id, title, who, kind: line(v.kind, 20), step: old.nextStep };
      return save({ ...step({}, { task: JSON.stringify(t) }), entries: [entryRow({ kind: STEP_CHANGE, text: 'Abgegeben an ' + doer(t) + ': ' + title }, author, 'Aufgabe ' + id)], message: 'Abgegeben an ' + doer(t) + '. Das Ergebnis kommt hierher zurück.' });
    }
    if (b.action === 'today-mail') {
      const c = state.contactById.get(Number(old.contactId)), due = addDays(today, FOLLOW_UP_DAYS), watched = rows('Read Mailboxes').length > 0, name = c?.name || c?.company || 'dem Kunden';
      // Mit Postfach trägt der Abgleich die gesendete E-Mail ein und prüft, ob sie hinausging; ohne steht sie gleich im Verlauf.
      const s = step({ nextStep: 'Auf Antwort von ' + name + ' warten', dueDate: due }, watched ? { mailedAt: today } : {});
      return save({ ...s, entries: watched ? s.entries : [entryRow({ kind: 'E-Mail', text: 'E-Mail an ' + name + (v.text ? ': ' + line(v.text, 300) : '') }, author, 'Heute dran'), ...s.entries], message: 'Dein Mailprogramm ist offen, bitte dort senden. Ohne Antwort ist ' + (who(c) || 'der Vorgang') + ' am ' + on(due) + ' wieder dran.' });
    }
    if (/^today-(draft|linkedin|asked)$/.test(b.action)) {
      const x = agendaOf(state, old); if (x.kind !== 'linkedin') no(409, 'Der Stand hat sich geändert. Bitte die Seite neu öffnen.');
      if (b.action === 'today-draft') {
        if (!draftsOn(rows('Read Settings')[0], rows('Read Mailboxes'))) no(409, 'Entwürfe sind ausgeschaltet.');
        return save({ deal: { id: Number(old.id), row: null }, draft: true, ask: { post: block(v.post, 3000) || no(400, 'Der eingefügte Text fehlt.'), thought: block(v.thought, 600) }, message: 'Entwurf ist da. Bitte prüfen und selbst senden.' });
      }
      const c = state.contactById.get(Number(old.contactId)), mode = b.action === 'today-asked' ? 'anfrage' : x.mode, text = block(v.text, 3900); if (mode !== 'anfrage' && !text) no(400, 'Text fehlt.');
      const own = state.entriesOf(old.id).filter(e => e.kind === 'LinkedIn' && !noticeOf(e)).map(e => String(e.text)), said = own.filter(t => /^(Kommentiert|Geantwortet):/.test(t)).length + 1, linked = own.some(t => /^Kontaktanfrage gestellt/.test(t)) || state.entriesOf(old.id).some(e => noticeOf(e)?.mode === 'post');
      const entry = entryRow({ kind: 'LinkedIn', text: mode === 'anfrage' ? 'Kontaktanfrage gestellt.' : { antwort: 'Geantwortet', kommentar: 'Kommentiert' }[mode] ? { antwort: 'Geantwortet', kommentar: 'Kommentiert' }[mode] + ': „' + text + '“' : 'Nachricht geschrieben: „' + text + '“' }, author, 'Heute dran');
      // Bei einem laufenden Geschäft bleibt der nächste Schritt, wie er ist; eine Antwort bei LinkedIn ändert ihn nicht.
      if (['antwort', 'post'].includes(mode) && old.nextStep && !LINKEDIN.test(old.nextStep)) return save({ ...step({}), entries: [entry], message: 'Kopiert und eingetragen, bitte bei LinkedIn senden. Nächster Schritt bleibt: ' + old.nextStep });
      // Kennenlernen in kleinen Schritten: kommentieren, vernetzen, schreiben. Bleibt eine Antwort aus, wieder kommentieren.
      const [nextStep, days] = mode === 'antwort' ? (linked ? [COMMENT_STEP, 7] : ['Kontaktanfrage bei LinkedIn stellen', 1]) : mode === 'kommentar' ? (!linked && said >= 2 ? ['Kontaktanfrage bei LinkedIn stellen', 7] : [COMMENT_STEP, 7]) : mode === 'anfrage' ? ['Nachricht bei LinkedIn schreiben', 7] : ['Auf Antwort von ' + (c?.name || 'der Person') + ' bei LinkedIn warten', 7];
      const at = addDays(today, days), dueDate = isWish(old) ? slotOf(state, at, old.id) : at;
      return save({ ...step({ nextStep, dueDate }), entries: [entry], message: (mode === 'anfrage' ? 'Eingetragen.' : 'Kopiert und eingetragen, bitte bei LinkedIn senden.') + ' Wieder dran am ' + on(dueDate) + ': ' + nextStep + '.' });
    }
    if (b.action === 'today-sent') return save({ deal: { id: Number(old.id), row: { ...dealRow(old, {}, author, '').row, mailedAt: '' } }, message: 'Gut. Wieder dran am ' + on(old.dueDate || addDays(today, FOLLOW_UP_DAYS)) + '.' });
    if (b.action === 'today-later' || b.action === 'today-rest') {
      const n = b.action === 'today-rest' ? 90 : Number(v.choice); if (![1, 7, 30, 90].includes(n)) no(400, 'Zeitraum unbekannt.');
      // Eine vertagte Benachrichtigung soll als solche wiederkommen.
      const x = agendaOf(state, old), note = x.kind === 'linkedin' && x.news && (!old.nextStep || LINKEDIN.test(old.nextStep)) ? { nextStep: 'Auf ' + (x.mode === 'post' ? 'Nachricht' : 'Kommentar') + ' bei LinkedIn antworten' } : {};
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
  if (b.action === 'wish-new') {
    may(2);
    const row = newContact(state, all('name', 'company', 'role', 'linkedin', 'salutation')); if (!row.name) no(400, 'Name fehlt.');
    const hits = findContacts(state, row); if (hits.length > 1) no(409, 'Diesen Namen gibt es mehrmals. Bitte die Firma dazuschreiben.');
    const c = hits[0], live = c && state.deals.find(d => Number(d.contactId) === Number(c.id) && !isClosed(d)); if (live) no(409, who(c) + ' hat schon einen laufenden Vorgang: „' + live.title + '“.');
    const d = dealRow(null, { ...wishValues(state, { stage: WISH, owner: author }), contactId: c ? Number(c.id) : 0 }, author, '');
    return save({ contact: c ? { id: Number(c.id), row: contactRow(c, Object.fromEntries(['company', 'role', 'linkedin', 'salutation'].filter(k => !c[k] && row[k]).map(k => [k, row[k]]))) } : { id: -1, row }, deal: { id: -1, row: d.row }, entries: v.text ? [entryRow({ kind: 'Notiz', text: v.text }, author, '')] : [], message: 'Wunschkontakt angelegt. Dran am ' + german(d.row.dueDate) + '.' });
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
    const d = dealRow(null, { ...wishValues(state, { ...all('title', 'nextStep', 'dueDate', 'owner'), stage: v.stage ?? 'Kontakt' }), contactId: found ? Number(found.id) : 0 }, author, 'CRM');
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
