// Aktionen der CRM-Seiten. Person und Stufe hat der Portalserver geprüft (viewer); jede Schreibaktion prüft die Stufe hier erneut.
const b = $('Webhook').first().json.body ?? {}, state = load();
const LEVEL = { reader: 1, editor: 2, manager: 3 };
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
      const v = b.values ?? {}, dailyCalls = Number(v.dailyCalls); if (!['now', 'hour', 'night'].includes(v.mode) || !Number.isInteger(dailyCalls) || dailyCalls < 1 || dailyCalls > 5000) no(400, 'Einstellung ungültig.');
      return { route: 'settings', settings: { id: Number(rows('Read Settings')[0]?.id ?? -1), row: { kind: 'settings', mode: v.mode, dailyCalls } } };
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
  const answered = b.action.match(/^answer-(\d{1,15})$/);
  if (b.action === 'deal-new') {
    may(2);
    let found = v.contact && v.contact !== 'new' ? contact(v.contact) : null, create = null;
    if (!found) {
      const c = contactRow(null, all('name', 'company', 'email', 'phone')), hits = findContacts(state, c);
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
    return save({ deal: { id: Number(d.id), row: null }, entries: [entryRow({ kind, text: v.text, date: v.date }, author, '')], message: kind === 'Frage' ? 'Frage gestellt.' : 'Eintrag gespeichert.' });
  }
  if (b.action === 'answer' || answered) {
    may(2);
    const e = state.entries.find(x => String(x.id) === String(answered ? answered[1] : b.rowId) && x.kind === 'Frage') ?? no(404, 'Frage nicht gefunden.');
    if (!isOpenQuestion(e)) no(409, 'Diese Frage ist schon beantwortet.');
    const old = deal(e.dealId);
    // Das Formular in der Akte zeigt nächsten Schritt und Termin vorbelegt: geleert heißt leeren. Das Antwortfeld der Listen kennt nur den Text.
    const d = answered ? dealRow(old, all('nextStep', 'dueDate'), author, '') : null;
    return save({ deal: { id: Number(old.id), row: d?.changed ? d.row : null }, entries: [answerRow(e, v.text, author)], message: 'Antwort gespeichert.' });
  }
  if (b.action === 'contact-new') { may(2); const row = contactRow(null, all('name', 'company', 'role', 'email', 'phone', 'note')); return save({ contact: { id: -1, row }, message: 'Kontakt angelegt.', open: 'contact' }); }
  if (b.action === 'contact-edit') { may(2); const c = contact(b.item); return save({ contact: { id: Number(c.id), row: contactRow(c, all('name', 'company', 'role', 'email', 'phone', 'note')) }, message: 'Gespeichert.' }); }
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
