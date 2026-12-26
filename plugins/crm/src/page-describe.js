// Seiten: Einrichtung (ohne page), Vorgänge, Offene Fragen, Kontakte und die Akte eines Eintrags. Angeboten wird nur, was die Stufe erlaubt.
const b = $('Webhook').first().json.body ?? {}, state = load();
const level = { reader: 1, editor: 2, manager: 3 }[b.viewer?.level] ?? 0, edit = level >= 2, manage = level >= 3;
const DOC = 'https://github.com/rgies/ai-xforce-plugins/blob/main/plugins/crm/README.md';
const page = body => [{ json: { status: 200, body: { version: 1, ...body } } }];
const gone = error => [{ json: { status: 404, body: { version: 1, error } } }];
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const cut = (v, n) => { const s = String(v ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const questions = state.entries.filter(e => isOpenQuestion(e) && state.dealById.has(Number(e.dealId)))
  .sort((a, c) => dealOrder(state.dealById.get(Number(a.dealId)), state.dealById.get(Number(c.dealId))) || Number(a.id) - Number(c.id));
const running = state.deals.filter(d => !isClosed(d));
const counts = { questions: questions.length };
const openCount = id => state.entriesOf(id).filter(isOpenQuestion).length;

if (b.page === undefined) return page({ title: 'CRM', status: { label: 'Bereit', tone: 'ok' }, sections: [
  { type: 'status', id: 'overview', title: 'CRM', text: 'Kontakte, Vorgänge und offene Fragen an einem Ort. Gearbeitet wird im Hauptmenü unter „CRM“.', links: [{ label: 'Anleitung', url: DOC }],
    items: [{ label: 'Laufende Vorgänge', value: String(running.length) }, { label: 'Offene Fragen', value: String(questions.length), tone: questions.length ? 'warn' : 'ok' }, { label: 'Kontakte', value: String(state.contacts.length) }] },
  { type: 'status', id: 'next', title: 'So geht es weiter', items: [
    { label: 'Benutzer', value: 'Unter Einstellungen → Benutzer → Berechtigungen festlegen, wer das CRM lesen, bearbeiten oder verwalten darf. Administratoren und Systembetreuer dürfen alles.' },
    { label: 'KI-Mitarbeiter', value: 'In der Personalakte unter Fähigkeiten „Crm“ freigeben. Wer mit diesem KI-Mitarbeiter arbeitet, erreicht darüber auch Kundendaten.' }] },
] });

const contactOptions = first => {
  // Höchstens 200 Einträge je Auswahl; der gewählte Kontakt ist immer dabei.
  const sorted = [...state.contacts].sort((a, c) => who(a).localeCompare(who(c), 'de')), pick = first ? sorted.filter(c => Number(c.id) === first) : [];
  return [...pick, ...sorted.filter(c => Number(c.id) !== first)].slice(0, 199).map(c => ({ value: String(c.id), label: cut(who(c), 120) }));
};
const stageField = value => ({ name: 'stage', label: 'Stufe', type: 'select', required: true, default: value, options: STAGES.map(s => ({ value: s, label: s })) });
const contactFields = c => [{ name: 'name', label: 'Name', type: 'text', default: c?.name || undefined, placeholder: 'Erika Muster' }, { name: 'company', label: 'Firma', type: 'text', default: c?.company || undefined, placeholder: 'Beispiel GmbH' },
  { name: 'role', label: 'Funktion', type: 'text', default: c?.role || undefined }, { name: 'email', label: 'E-Mail', type: 'email', default: c?.email || undefined }, { name: 'phone', label: 'Telefon', type: 'text', default: c?.phone || undefined },
  { name: 'note', label: 'Notiz', type: 'textarea', default: c?.note || undefined }];
const dealRows = (deals, target) => deals.map(d => ({ id: String(d.id), note: cut(who(state.contactById.get(Number(d.contactId))), 200) || undefined, status: d.stage, tone: isClosed(d) ? 'neutral' : isOverdue(d) ? 'warn' : 'ok', open: target(d),
  cells: { title: d.title, nextStep: d.nextStep || '–', due: d.dueDate ? german(d.dueDate) + (isOverdue(d) ? ' · überfällig' : '') : '–', questions: openCount(d.id) ? String(openCount(d.id)) : '–', owner: d.owner || '–' } }));
const DEAL_COLUMNS = [{ key: 'title', label: 'Vorgang' }, { key: 'nextStep', label: 'Nächster Schritt' }, { key: 'due', label: 'Termin' }, { key: 'questions', label: 'Offene Fragen' }, { key: 'owner', label: 'Zuständig' }];
const REPLY = { label: 'Antworten', action: 'answer', placeholder: 'Ein bis zwei Sätze reichen' };

if (b.page === 'deals' && b.item === undefined) {
  const deals = [...state.deals].sort(dealOrder), overdue = running.filter(isOverdue).length;
  return page({ title: 'Vorgänge', counts, status: overdue ? { label: plural(overdue, 'Termin überfällig', 'Termine überfällig'), tone: 'warn' } : null, sections: [
    ...(edit ? [{ type: 'form', id: 'new', title: 'Neuer Vorgang', collapsed: true, submit: { label: 'Anlegen', action: 'deal-new' }, fields: [
      { name: 'title', label: 'Worum geht es?', type: 'text', required: true, placeholder: 'Workshop für das Führungsteam' },
      { name: 'contact', label: 'Kontakt', type: 'select', required: true, default: 'new', options: [{ value: 'new', label: 'Neuer Kontakt (unten eintragen)' }, ...contactOptions()] },
      { name: 'name', label: 'Neuer Kontakt: Name', type: 'text' }, { name: 'company', label: 'Neuer Kontakt: Firma', type: 'text' },
      { name: 'email', label: 'Neuer Kontakt: E-Mail', type: 'email' }, { name: 'phone', label: 'Neuer Kontakt: Telefon', type: 'text' },
      stageField('Kontakt'), { name: 'nextStep', label: 'Nächster Schritt', type: 'text' }, { name: 'dueDate', label: 'Termin', type: 'date' },
      { name: 'owner', label: 'Zuständig', type: 'text', default: line(b.viewer?.name, 120) || undefined }, { name: 'text', label: 'Erste Notiz', type: 'textarea' }] }] : []),
    { type: 'rows', id: 'deals', title: 'Vorgänge', search: true, columns: DEAL_COLUMNS, rows: dealRows(deals.slice(0, 500), d => ({ item: String(d.id) })),
      text: deals.length > 500 ? 'Angezeigt werden 500 von ' + deals.length + ' Vorgängen.' : deals.length ? undefined : 'Noch kein Vorgang.' + (edit ? ' „Neuer Vorgang“ legt den ersten an.' : ''),
      actions: manage ? [{ label: 'Löschen', action: 'deal-delete', danger: true }] : [] }] });
}

if (b.page === 'deals') {
  const d = state.dealById.get(Number(b.item)); if (!d) return gone('Diesen Vorgang gibt es nicht mehr.');
  const c = state.contactById.get(Number(d.contactId)), entries = state.entriesOf(d.id);
  // Bis zu drei offene Fragen stehen als Formular oben (Antwort und nächster Schritt in einem), weitere mit Antwortfeld im Verlauf.
  const asked = entries.filter(isOpenQuestion).sort((a, x) => Number(a.id) - Number(x.id)), top = edit ? asked.slice(0, 3) : [], shown = entries.filter(e => !top.includes(e));
  const entry = e => {
    const q = e.kind === 'Frage', open = isOpenQuestion(e), long = q && String(e.text).length > 300;
    return { id: String(e.id), title: q ? cut(e.text, 300) : e.kind === STAGE_CHANGE ? 'Stufe: ' + cut(e.text, 280) : e.kind, date: german(e.date) || undefined,
      text: q ? cut((long ? e.text + '\n\n' : '') + (e.answer ? 'Antwort: ' + e.answer : ''), 4000) || undefined : e.kind === STAGE_CHANGE ? undefined : e.text,
      note: cut([e.author, e.source && 'Quelle: ' + e.source, e.answeredBy && 'beantwortet von ' + e.answeredBy + (german(e.answeredAt) ? ' am ' + german(e.answeredAt) : '')].filter(Boolean).join(' · '), 300) || undefined,
      ...(q ? { status: open ? 'Offen' : 'Beantwortet', tone: open ? 'warn' : 'ok' } : {}), ...(open && edit ? { reply: REPLY } : {}) };
  };
  return page({ title: cut(d.title, 80), counts, status: { label: d.stage, tone: isOverdue(d) ? 'warn' : isClosed(d) ? 'neutral' : 'ok' }, sections: [
    ...top.map(q => ({ type: 'form', id: 'q' + q.id, title: 'Offene Frage', text: cut(q.text, 1200), submit: { label: 'Antwort speichern', action: 'answer-' + q.id }, fields: [
      { name: 'text', label: 'Antwort', type: 'textarea', required: true, placeholder: 'Ein bis zwei Sätze reichen' }, { name: 'nextStep', label: 'Nächster Schritt (leer = unverändert)', type: 'text' }, { name: 'dueDate', label: 'Termin (leer = unverändert)', type: 'date' }] })),
    ...(edit ? [{ type: 'form', id: 'entry', title: 'Eintrag hinzufügen', collapsed: true, submit: { label: 'Speichern', action: 'entry-new' }, fields: [
      { name: 'kind', label: 'Art', type: 'select', required: true, default: 'Telefonat', options: KINDS.map(k => ({ value: k, label: k })) }, { name: 'text', label: 'Was ist passiert, oder was ist offen?', type: 'textarea', required: true },
      { name: 'date', label: 'Datum', type: 'date', default: today }] },
    { type: 'form', id: 'edit', title: 'Vorgang bearbeiten', collapsed: true, submit: { label: 'Speichern', action: 'deal-edit' }, fields: [
      { name: 'title', label: 'Titel', type: 'text', required: true, default: d.title }, ...(state.contacts.length ? [{ name: 'contact', label: 'Kontakt', type: 'select', required: true, ...(c ? { default: String(c.id) } : {}), options: contactOptions(c ? Number(c.id) : 0) }] : []),
      stageField(stageOf(d.stage) ?? 'Kontakt'), { name: 'nextStep', label: 'Nächster Schritt', type: 'text', default: d.nextStep || undefined }, { name: 'dueDate', label: 'Termin', type: 'date', default: day(d.dueDate) || undefined },
      { name: 'owner', label: 'Zuständig', type: 'text', default: d.owner || undefined }] }] : []),
    { type: 'timeline', id: 'history', title: 'Verlauf', text: shown.length > 200 ? 'Angezeigt werden die neuesten 200 von ' + shown.length + ' Einträgen.' : shown.length ? undefined : 'Noch kein Eintrag.', entries: shown.slice(0, 200).map(entry) },
    { type: 'status', id: 'glance', title: 'Auf einen Blick', items: [{ label: 'Nächster Schritt', value: d.nextStep || '–' }, { label: 'Termin', value: german(d.dueDate) || '–', ...(isOverdue(d) ? { tone: 'warn' } : {}) }, { label: 'Zuständig', value: d.owner || '–' }] },
    ...(c ? [{ type: 'status', id: 'contact', title: 'Kontakt', items: [c.name && { label: 'Name', value: c.name }, c.company && { label: 'Firma', value: c.company }, c.role && { label: 'Funktion', value: c.role },
      c.email && { label: 'E-Mail', value: c.email, copy: true }, c.phone && { label: 'Telefon', value: c.phone, copy: true }, c.note && { label: 'Notiz', value: cut(c.note, 500) }].filter(Boolean) }] : []),
  ] });
}

if (b.page === 'questions' && b.item === undefined) return page({ title: 'Offene Fragen', counts, sections: [
  { type: 'timeline', id: 'questions', title: 'Offene Fragen', text: questions.length > 200 ? 'Angezeigt werden 200 von ' + questions.length + ' Fragen.' : questions.length ? undefined : 'Keine offene Frage.', entries: questions.slice(0, 200).map(e => {
    const d = state.dealById.get(Number(e.dealId)), long = String(e.text).length > 300;
    return { id: String(e.id), title: cut(e.text, 300), ...(long ? { text: e.text } : {}), date: german(e.date) || undefined, note: cut([d.title, who(state.contactById.get(Number(d.contactId))), e.author && 'gefragt von ' + e.author].filter(Boolean).join(' · '), 300),
      open: { page: 'deals', item: String(d.id) }, ...(edit ? { reply: REPLY } : {}) };
  }) }] });

if (b.page === 'contacts' && b.item === undefined) {
  const list = [...state.contacts].sort((a, c) => who(a).localeCompare(who(c), 'de'));
  return page({ title: 'Kontakte', counts, sections: [
    ...(edit ? [{ type: 'form', id: 'new', title: 'Neuer Kontakt', collapsed: true, submit: { label: 'Anlegen', action: 'contact-new' }, fields: contactFields() }] : []),
    { type: 'rows', id: 'contacts', title: 'Kontakte', search: true, text: list.length > 500 ? 'Angezeigt werden 500 von ' + list.length + ' Kontakten.' : manage && list.length ? 'Löschen entfernt den Kontakt endgültig, samt seinen Vorgängen und deren Verlauf.' : list.length ? undefined : 'Noch kein Kontakt.',
      columns: [{ key: 'name', label: 'Kontakt' }, { key: 'company', label: 'Firma' }, { key: 'email', label: 'E-Mail' }, { key: 'phone', label: 'Telefon' }, { key: 'deals', label: 'Laufende Vorgänge' }],
      rows: list.slice(0, 500).map(c => ({ id: String(c.id), note: c.role || undefined, open: { item: String(c.id) }, cells: { name: c.name || c.company, company: c.company || '–', email: c.email || '–', phone: c.phone || '–', deals: String(running.filter(d => Number(d.contactId) === Number(c.id)).length) } })),
      actions: manage ? [{ label: 'Löschen', action: 'contact-delete', danger: true }] : [] }] });
}

if (b.page === 'contacts') {
  const c = state.contactById.get(Number(b.item)); if (!c) return gone('Diesen Kontakt gibt es nicht mehr.');
  const deals = state.deals.filter(d => Number(d.contactId) === Number(c.id)).sort(dealOrder);
  return page({ title: cut(who(c), 80), counts, sections: [
    ...(edit ? [{ type: 'form', id: 'edit', title: 'Kontakt bearbeiten', collapsed: true, submit: { label: 'Speichern', action: 'contact-edit' }, fields: contactFields(c) }] : []),
    { type: 'rows', id: 'deals', title: 'Vorgänge', text: deals.length ? undefined : 'Noch kein Vorgang.', columns: DEAL_COLUMNS, rows: dealRows(deals.slice(0, 500), d => ({ page: 'deals', item: String(d.id) })), actions: [] },
    { type: 'status', id: 'contact', title: 'Auf einen Blick', items: [{ label: 'Name', value: c.name || '–' }, { label: 'Firma', value: c.company || '–' }, { label: 'Funktion', value: c.role || '–' }, { label: 'E-Mail', value: c.email || '–', copy: !!c.email }, { label: 'Telefon', value: c.phone || '–', copy: !!c.phone }, ...(c.note ? [{ label: 'Notiz', value: cut(c.note, 500) }] : [])] },
  ] });
}
return gone('Diese Seite gibt es nicht.');
