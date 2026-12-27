// Gemeinsame Regeln von Seite und Werkzeug (Plugin crm): Menschen und KI-Mitarbeiter schreiben nach denselben Regeln.
const STAGES = ['Kontakt', 'Interesse', 'Angebot', 'Beauftragt', 'Geleistet', 'Abgerechnet', 'Bezahlt', 'Beendet'];
const CLOSED = ['Bezahlt', 'Beendet'];
const KINDS = ['Telefonat', 'E-Mail', 'Termin', 'Notiz', 'Frage'];
const STAGE_CHANGE = 'Stufenwechsel';
const line = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const block = (v, n) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n);
const norm = v => line(v, 4000).toLowerCase().replace(/[\s?!.,;:„“"'–-]+/g, ' ').trim();
const today = $now.toFormat('yyyy-MM-dd');
const german = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d ?? '')) ? d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4) : '';
/** Datum als JJJJ-MM-TT; '' = kein Datum, null = ungültig. Versteht auch TT.MM.JJJJ und Zeitstempel. */
const day = v => {
  const s = String(v ?? '').trim(); if (!s) return '';
  const g = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/), iso = g ? g[3] + '-' + g[2].padStart(2, '0') + '-' + g[1].padStart(2, '0') : (s.match(/^(\d{4}-\d{2}-\d{2})(?:$|[T ])/) ?? [])[1];
  const t = iso ? new Date(iso + 'T00:00:00Z') : null;
  return t && Number.isFinite(t.getTime()) && t.toISOString().startsWith(iso) ? iso : null;
};
const stageOf = v => STAGES.find(s => s.toLowerCase() === line(v, 40).toLowerCase()) ?? null;
const kindOf = v => KINDS.find(k => k.toLowerCase() === line(v, 40).toLowerCase()) ?? null;
class Refusal extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra ?? {}; } }
const no = (status, message, extra) => { throw new Refusal(status, message, extra); };

const rows = name => $(name).all().map(x => x.json).filter(r => r && r.id !== undefined);
const load = (history = 'Read Entries') => {
  // Die Tabellen sind auch direkt in n8n pflegbar: Lücken und fremde Datumsformate dürfen keine Seite unbrauchbar machen.
  const contacts = rows('Read Contacts').map(c => c.name || c.company ? c : { ...c, name: 'Kontakt ' + c.id });
  const deals = rows('Read Deals').map(d => ({ ...d, title: line(d.title, 160) || 'Vorgang ' + d.id, stage: line(d.stage, 60) || 'Kontakt', dueDate: day(d.dueDate) ?? '' }));
  const entries = rows(history).map(e => ({ ...e, kind: line(e.kind, 60) || 'Notiz', text: String(e.text ?? '').trim() || '–', date: day(e.date) ?? '' }));
  const contactById = new Map(contacts.map(c => [Number(c.id), c])), dealById = new Map(deals.map(d => [Number(d.id), d])), byDeal = new Map();
  for (const e of entries) { const k = Number(e.dealId); if (!byDeal.has(k)) byDeal.set(k, []); byDeal.get(k).push(e); }
  // Neueste zuerst; am selben Tag die zuletzt eingetragenen.
  for (const l of byDeal.values()) l.sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')) || Number(b.id) - Number(a.id));
  return { contacts, deals, entries, contactById, dealById, entriesOf: id => byDeal.get(Number(id)) ?? [] };
};
const isOpenQuestion = e => e.kind === 'Frage' && !String(e.answer ?? '').trim();
const isClosed = d => CLOSED.includes(d.stage);
const isOverdue = d => !isClosed(d) && !!d.dueDate && d.dueDate < today;
const who = c => c ? [c.company, c.name].filter(Boolean).join(' · ') : '';
/** Laufende vor beendeten, dann nach Termin (ohne Termin zuletzt), dann zuletzt angelegt. */
const dealOrder = (a, b) => Number(isClosed(a)) - Number(isClosed(b)) || (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || Number(b.id) - Number(a.id);

const CONTACT = { name: 120, company: 120, role: 120, email: 200, phone: 60 };
const contactRow = (old, v) => {
  const row = {};
  for (const [k, n] of Object.entries(CONTACT)) row[k] = v[k] === undefined ? String(old?.[k] ?? '') : line(v[k], n);
  row.note = v.note === undefined ? String(old?.note ?? '') : block(v.note, 4000);
  if (!row.name && !row.company) no(400, 'Name oder Firma fehlt.');
  if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) no(400, 'E-Mail-Adresse ungültig.');
  return row;
};
/** Vorhandenen Kontakt finden: E-Mail, sonst Name (und Firma, wenn beide sie nennen), sonst nur die Firma. Mehrere Treffer entscheidet der Aufrufer. */
const findContacts = (state, v) => {
  const mail = line(v.email, 200).toLowerCase(), name = norm(v.name), company = norm(v.company);
  const byMail = mail ? state.contacts.filter(c => String(c.email ?? '').toLowerCase() === mail) : [];
  if (byMail.length) return byMail;
  if (name) return state.contacts.filter(c => norm(c.name) === name && (!company || !norm(c.company) || norm(c.company) === company));
  return company ? state.contacts.filter(c => norm(c.company) === company) : [];
};
/** Angaben zum Vorgang übernehmen; undefined = unverändert, '' = leeren. Ein Stufenwechsel steht immer im Verlauf. */
const dealRow = (old, v, author, source) => {
  const row = { title: String(old?.title ?? ''), contactId: Number(old?.contactId ?? 0), stage: String(old?.stage ?? 'Kontakt'), nextStep: String(old?.nextStep ?? ''), dueDate: String(old?.dueDate ?? ''), owner: String(old?.owner ?? '') };
  if (v.title !== undefined) row.title = line(v.title, 160);
  if (!row.title) no(400, 'Titel des Vorgangs fehlt.');
  if (v.contactId !== undefined) row.contactId = Number(v.contactId);
  if (v.stage !== undefined) row.stage = stageOf(v.stage) ?? no(400, 'Stufe unbekannt. Möglich: ' + STAGES.join(', ') + '.');
  if (v.nextStep !== undefined) row.nextStep = line(v.nextStep, 300);
  if (v.dueDate !== undefined) row.dueDate = day(v.dueDate) ?? no(400, 'Termin ungültig (JJJJ-MM-TT).');
  if (v.owner !== undefined) row.owner = line(v.owner, 120);
  const changed = old ? Object.keys(row).some(k => String(old[k] ?? '') !== String(row[k])) : true;
  const entries = old && old.stage !== row.stage ? [entryRow({ kind: STAGE_CHANGE, text: old.stage + ' → ' + row.stage, date: today }, author, source)] : [];
  return { row, changed, entries };
};
const entryRow = (v, author, source) => {
  const text = block(v.text, 4000), date = v.date === undefined || v.date === '' ? today : day(v.date) ?? no(400, 'Datum ungültig (JJJJ-MM-TT).');
  if (!text) no(400, 'Text fehlt.');
  return { id: -1, row: { dealId: 0, kind: v.kind, text, date, author: line(author, 120), source: line(source, 200), answer: '', answeredBy: '', answeredAt: '' } };
};
const answerRow = (e, text, author) => {
  const answer = block(text, 4000); if (!answer) no(400, 'Antwort fehlt.');
  return { id: Number(e.id), row: { dealId: Number(e.dealId), kind: 'Frage', text: String(e.text ?? ''), date: String(e.date ?? ''), author: String(e.author ?? ''), source: String(e.source ?? ''), answer, answeredBy: line(author, 120), answeredAt: today } };
};
/** Schreibauftrag für die folgenden Knoten: Kontakt, dann Vorgang, dann Verlauf; id -1 = neu. */
const save = (o) => ({ route: 'save', contact: null, deal: null, entries: [], message: '', ...o });
