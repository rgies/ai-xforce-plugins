// Gemeinsame Regeln von Seite und Werkzeug (Plugin crm): Menschen und KI-Mitarbeiter schreiben nach denselben Regeln.
const WISH = 'Wunschkontakt'; // Jemand, den ihr kennenlernen wollt: noch kein laufendes Geschäft.
const STAGES = [WISH, 'Kontakt', 'Interesse', 'Angebot', 'Beauftragt', 'Geleistet', 'Abgerechnet', 'Bezahlt', 'Beendet'];
const CLOSED = ['Bezahlt', 'Beendet'];
const KINDS = ['Telefonat', 'E-Mail', 'Termin', 'LinkedIn', 'Notiz', 'Frage'];
const STAGE_CHANGE = 'Stufenwechsel', STEP_CHANGE = 'Nächster Schritt';
/** Vermerke des CRM über eigene Änderungen: Sie stehen im Verlauf, sind aber keine Neuigkeit vom Kunden. */
const isLog = e => e.kind === STAGE_CHANGE || e.kind === STEP_CHANGE;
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
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const nowIso = () => $now.toUTC().toISO();
/** Zeitstempel als ISO-Text, '' wenn unbrauchbar. */
const isoOf = v => { const t = v ? new Date(v) : null; return t && Number.isFinite(t.getTime()) ? t.toISOString() : ''; };
/** Seit wann der nächste Schritt gilt; ältere Zeilen kennen nur ihre letzte Änderung. */
const stepOf = d => isoOf(d?.stepAt) || isoOf(d?.updatedAt) || isoOf(d?.createdAt);
/** Liegt der Ball beim Kunden? */
const waits = step => /abwarten|warte[nt]|meldet sich|melden sich|wollte sich melden/i.test(String(step ?? ''));
const FOLLOW_UP_DAYS = 7;
/** Abgegebener Schritt als Aufgabe im Portal (JSON): id, title, who, kind und der Schritt, um den es geht. Stand und Ergebnis kennt nur das Portal. */
const taskOf = d => { try { const t = JSON.parse(d?.task || 'null'); return Number(t?.id) > 0 ? t : null; } catch { return null; } };
const doer = t => t.kind === 'team' && !/^team\b/i.test(t.who) ? 'Team ' + t.who : t.who;
/** Liegt genau dieser Schritt bei jemand anderem? Ein neuer Schritt, etwa nach einer E-Mail des Kunden, gehört wieder uns. */
const isHanded = d => { const t = taskOf(d); return !!t && norm(t.step) === norm(d.nextStep); };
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
const isWish = d => d.stage === WISH;
const isOverdue = d => !isClosed(d) && !!d.dueDate && d.dueDate < today;
const who = c => c ? [c.company, c.name].filter(Boolean).join(' · ') : '';
/** Laufende vor Wunschkontakten vor beendeten, dann nach Termin (ohne Termin zuletzt), dann zuletzt angelegt. */
const dealOrder = (a, b) => Number(isClosed(a)) - Number(isClosed(b)) || Number(isWish(a)) - Number(isWish(b)) || (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || Number(b.id) - Number(a.id);

const CONTACT = { name: 120, company: 120, role: 120, email: 200, phone: 60, salutation: 10, linkedin: 300 };
/** Adresse eines LinkedIn-Profils in fester Form, ohne Anhängsel; '' = keine, null = keine Profiladresse. */
const profileOf = v => { const s = String(v ?? '').trim(); if (!s) return ''; const m = s.match(/^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/(?:comm\/)?in\/([^\s\/?#<>"']{1,200})/i); return m ? 'https://www.linkedin.com/in/' + m[1] : null; };
const contactRow = (old, v) => {
  const row = {};
  for (const [k, n] of Object.entries(CONTACT)) row[k] = v[k] === undefined ? String(old?.[k] ?? '') : line(v[k], n);
  if (!['Du', 'Sie'].includes(row.salutation)) row.salutation = '';
  row.note = v.note === undefined ? String(old?.note ?? '') : block(v.note, 4000);
  if (!row.name && !row.company) no(400, 'Name oder Firma fehlt.');
  if (v.linkedin !== undefined) row.linkedin = profileOf(v.linkedin) ?? no(400, 'LinkedIn-Profil ungültig. Gemeint ist eine Adresse wie linkedin.com/in/erika-muster.');
  if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) no(400, 'E-Mail-Adresse ungültig.');
  return row;
};
// Adressen, deren Domain nichts über das Unternehmen sagt.
const FREE = new Set(['gmail.com', 'googlemail.com', 'gmx.de', 'gmx.net', 'gmx.at', 'gmx.ch', 'web.de', 't-online.de', 'freenet.de', 'outlook.com', 'outlook.de', 'hotmail.com', 'hotmail.de', 'live.com', 'live.de', 'msn.com', 'icloud.com', 'me.com', 'mac.com', 'yahoo.com', 'yahoo.de', 'aol.com', 'posteo.de', 'mailbox.org', 'proton.me', 'protonmail.com', 'arcor.de', 'bluewin.ch', 'online.de', '1und1.de', 'email.de', 'mail.de', 'vodafone.de', 'kabelmail.de']);
const domainOf = m => String(m ?? '').toLowerCase().split('@')[1] ?? '';
// Unternehmen stehen in keiner eigenen Tabelle: Kontakte mit derselben Firma gehören zusammen, und ein Kontakt ohne Namen trägt die Angaben des Unternehmens selbst.
// So entsteht jedes Unternehmen von allein, und wer die Firma direkt in n8n ändert, sieht es sofort.
const companiesOf = state => {
  const groups = new Map();
  for (const c of state.contacts) { const k = norm(c.company); if (!k) continue; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
  return [...groups].map(([key, list]) => { const all = list.sort((a, b) => Number(a.id) - Number(b.id)), head = all.find(c => !c.name) ?? null; return { key, id: Number(all[0].id), name: line((head ?? all[0]).company, 120), head, contacts: all, people: all.filter(c => c !== head) }; });
};
/** Jede Kontaktnummer führt zu ihrem Unternehmen; so bleibt ein Link auch nach dem Umbenennen gültig. */
const companyByItem = (state, item) => { const c = state.contactById.get(Number(item)), k = norm(c?.company); return k ? companiesOf(state).find(g => g.key === k) ?? null : null; };
const oneCompany = list => { const names = new Map(list.filter(c => norm(c.company)).map(c => [norm(c.company), line(c.company, 120)])); return names.size === 1 ? [...names.values()][0] : ''; };
const companyByDomain = (state, mail) => { const d = domainOf(mail); return d && !FREE.has(d) ? oneCompany(state.contacts.filter(c => domainOf(c.email) === d)) : ''; };
const LEGAL = new Set(['gmbh', 'ggmbh', 'mbh', 'ag', 'kgaa', 'kg', 'ohg', 'gbr', 'ug', 'se', 'eg', 'co', 'inc', 'ltd', 'llc', 'plc', 'sa', 'sarl', 'bv', '&', '+', '(haftungsbeschränkt)']);
const coreName = v => norm(v).replace(/ e v$/, '').split(' ').filter(w => !LEGAL.has(w)).join(' ') || norm(v);
/** Firma eines neuen Kontakts: die schon bekannte Schreibweise (auch ohne Rechtsform genannt), ohne Angabe die der E-Mail-Domain. Nur eindeutige Treffer. */
const knownCompany = (state, v) => {
  const name = line(v.company, 120); if (!name) return companyByDomain(state, v.email);
  return oneCompany(state.contacts.filter(c => norm(c.company) === norm(name))) || oneCompany(state.contacts.filter(c => norm(c.company) && coreName(c.company) === coreName(name))) || name;
};
/** Neuer Kontakt mit erkanntem Unternehmen. */
const newContact = (state, v) => { const row = contactRow(null, v); return { ...row, company: knownCompany(state, row) }; };
/** Vorhandenen Kontakt finden: E-Mail, sonst Name (und Firma, wenn beide sie nennen), sonst nur die Firma. Mehrere Treffer entscheidet der Aufrufer. */
const findContacts = (state, v) => {
  const mail = line(v.email, 200).toLowerCase(), name = norm(v.name), company = norm(v.company);
  const byMail = mail ? state.contacts.filter(c => String(c.email ?? '').toLowerCase() === mail) : [];
  if (byMail.length) return byMail;
  if (name) return state.contacts.filter(c => norm(c.name) === name && (!company || !norm(c.company) || norm(c.company) === company));
  // Nur die Firma genannt: der Eintrag des Unternehmens selbst, sonst alle seine Personen.
  const all = company ? state.contacts.filter(c => norm(c.company) === company) : [], head = all.filter(c => !c.name);
  return head.length ? head.slice(0, 1) : all;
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
  // Wer Stufe, nächsten Schritt oder Termin setzt, bestätigt damit den Stand; eine geöffnete, noch nicht gefundene E-Mail ist dann erledigt.
  const touched = !old || ['stage', 'nextStep', 'dueDate'].some(k => String(old[k] ?? '') !== String(row[k]));
  row.stepAt = touched ? nowIso() : stepOf(old); row.mailedAt = touched ? '' : String(old.mailedAt ?? ''); row.task = String(old?.task ?? '');
  const entries = old && old.stage !== row.stage ? [entryRow({ kind: STAGE_CHANGE, text: old.stage + ' → ' + row.stage, date: today }, author, source)] : [];
  return { row, changed, entries };
};
// Wunschkontakte: höchstens so viele je Werktag, damit die Liste in einer Viertelstunde zu schaffen ist.
const WISH_PER_DAY = 5, COMMENT_STEP = 'Bei LinkedIn kommentieren';
/** Der nächste Werktag ab `from`, an dem noch Platz ist. */
const slotOf = (state, from, own = 0) => {
  const taken = new Map(); for (const d of state.deals) if (isWish(d) && d.dueDate && Number(d.id) !== Number(own)) taken.set(d.dueDate, (taken.get(d.dueDate) ?? 0) + 1);
  let at = from; for (let i = 0; i < 400 && ([0, 6].includes(new Date(at + 'T00:00:00Z').getUTCDay()) || (taken.get(at) ?? 0) >= WISH_PER_DAY); i++) at = addDays(at, 1);
  return at;
};
/** Ein Wunschkontakt beginnt ohne weitere Angaben mit einem Kommentar am nächsten freien Tag. */
const wishValues = (state, v) => stageOf(v.stage) !== WISH ? v : { ...v, title: line(v.title, 160) || WISH, nextStep: line(v.nextStep, 300) || COMMENT_STEP, dueDate: v.dueDate || slotOf(state, today) };
const entryRow = (v, author, source) => {
  const text = block(v.text, 4000), date = v.date === undefined || v.date === '' ? today : day(v.date) ?? no(400, 'Datum ungültig (JJJJ-MM-TT).');
  if (!text) no(400, 'Text fehlt.');
  return { id: -1, row: { dealId: 0, kind: v.kind, text, date, author: line(author, 120), source: line(source, 200), answer: '', answeredBy: '', answeredAt: '' } };
};
const answerRow = (e, text, author) => {
  const answer = block(text, 4000); if (!answer) no(400, 'Antwort fehlt.');
  return { id: Number(e.id), row: { dealId: Number(e.dealId), kind: 'Frage', text: String(e.text ?? ''), date: String(e.date ?? ''), author: String(e.author ?? ''), source: String(e.source ?? ''), answer, answeredBy: line(author, 120), answeredAt: today } };
};
/** Schreibauftrag für die folgenden Knoten: Kontakt (contacts = mehrere vorhandene, ohne Vorgang), dann Vorgang, dann Verlauf; id -1 = neu. */
const save = (o) => ({ route: 'save', contact: null, contacts: [], deal: null, entries: [], message: '', ...o });
