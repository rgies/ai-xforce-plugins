// Heute dran (Plugin crm): wann ein laufender Vorgang wieder dran ist und warum. Feste Regeln, kein Sprachmodell; Seite und Entwürfe nutzen dieselben.
const OWN_DAYS = 2, PAY_DAYS = 30, REST_DAYS = 90, SYNC_AUTHOR = 'E-Mail-Abgleich';
const daysSince = d => Math.max(0, Math.round((Date.parse(today) - Date.parse(d)) / 86400000));
const ago = d => { const n = daysSince(d); return n === 1 ? 'seit gestern' : 'seit ' + n + ' Tagen'; };
/** Richtung einer vom Abgleich eingetragenen E-Mail; alles andere hat keine. */
const mailWay = e => e?.author === SYNC_AUTHOR ? (String(e.source).match(/^E-Mail vom \S+ (von|an) /) ?? [])[1] ?? '' : '';
/** `checkedDay`: Tag des letzten Abgleichs, '' ohne verbundenes Postfach. Kleinerer `rank` steht weiter oben. */
const agendaOf = (state, d, checkedDay = '') => {
  const told = state.entriesOf(d.id).filter(e => e.kind !== STAGE_CHANGE && !isOpenQuestion(e) && e.date && e.date <= today), last = told[0], step = stepOf(d), stepDay = step.slice(0, 10) || last?.date || today, limit = Date.parse(step) + 600000;
  // Neu ist, was nach dem letzten Schritt dazukam; zehn Minuten Spielraum, weil Vorgang und Eintrag nacheinander gespeichert werden.
  const news = told.find(e => { const on = e.kind === 'Frage' ? e.answeredAt : e.date, at = Date.parse(e.kind === 'Frage' ? e.updatedAt : e.createdAt); return mailWay(e) !== 'an' && !(e.kind === 'Frage' && e.answeredBy === SYNC_AUTHOR) && !!on && on >= stepDay && (Number.isFinite(at) && Number.isFinite(limit) ? at > limit : on > stepDay); });
  if (news) return { kind: 'news', rank: 2, due: today, reason: 'Neues: Passt der nächste Schritt noch?', tone: 'warn', news };
  if (d.mailedAt && checkedDay > d.mailedAt && !told.some(e => mailWay(e) === 'an' && e.date >= d.mailedAt)) return { kind: 'sent', rank: 1, due: today, reason: 'Gesendet? Im Postfach nicht gefunden', tone: 'warn' };
  if (d.stage === 'Abgerechnet' && !d.nextStep) { const since = (state.entriesOf(d.id).find(e => e.kind === STAGE_CHANGE && /→ Abgerechnet$/.test(e.text)) ?? last)?.date || stepDay; return { kind: 'pay', rank: 4, due: d.dueDate || addDays(since, PAY_DAYS), reason: 'Zahlung offen ' + ago(since) }; }
  if (!d.nextStep) return { kind: 'none', rank: 3, due: d.dueDate || stepDay, reason: 'Kein nächster Schritt' };
  const waiting = waits(d.nextStep), touch = [stepDay, last?.date ?? ''].sort().at(-1), due = d.dueDate || (waiting ? addDays(touch, FOLLOW_UP_DAYS) : addDays(stepDay, OWN_DAYS));
  if (!waiting && mailWay(last) === 'von') return { kind: 'todo', rank: 0, due, reason: daysSince(last.date) ? 'Wartet ' + ago(last.date) + ' auf Antwort' : 'Wartet auf deine Antwort', tone: 'warn' };
  if (waiting) return { kind: 'todo', rank: 3, due, reason: 'Keine Antwort ' + ago(last?.date || stepDay) };
  if (d.dueDate) return { kind: 'todo', rank: 1, due, reason: d.dueDate < today ? 'Fällig ' + ago(d.dueDate) : 'Heute', ...(d.dueDate < today ? { tone: 'warn' } : {}) };
  return { kind: 'todo', rank: 3, due, reason: daysSince(stepDay) ? 'Offen ' + ago(stepDay) : 'Offen' };
};
/** Alle laufenden Vorgänge mit Wiedervorlage, die dringendsten zuerst. */
const agenda = (state, checkedDay) => state.deals.filter(d => !isClosed(d)).map(d => ({ d, ...agendaOf(state, d, checkedDay) })).sort((a, b) => a.rank - b.rank || a.due.localeCompare(b.due) || Number(a.d.id) - Number(b.d.id));

// Entwürfe: was das Modell sieht und woran Seite und Lauf erkennen, ob ein Entwurf noch passt.
const DRAFT_VERSION = 1, STYLE = 'Freundlich, klar und persönlich. Kurze Sätze. Gruß „Viele Grüße“.';
const draftsOn = (set, boxes) => set?.drafts ? set.drafts === 'on' : briefOn(set, boxes);
const styleOf = set => block(set?.style, 600) || STYLE;
const DRAFT_KINDS = ['todo', 'news', 'none'];
/** Eingabe ohne Adressen und Telefonnummern; ohne Vorgang mit Kontakt keine. */
const draftInput = (state, d, kind) => {
  const c = state.contactById.get(Number(d.contactId)), all = state.entriesOf(d.id).filter(e => e.kind !== STAGE_CHANGE);
  return { aufgabe: kind === 'todo' ? 'entwurf' : 'schritt', empfaenger: [c?.name, c?.role, c?.company].filter(Boolean).join(', '), anrede: c?.salutation || '', vorgang: { titel: d.title, stufe: d.stage, naechsterSchritt: hide(d.nextStep, 300), termin: german(d.dueDate) },
    verlauf: all.filter(e => !isOpenQuestion(e)).slice(0, 8).map(e => ({ datum: german(e.date), art: e.kind, text: hide(e.text, 400), ...(e.answer ? { antwort: hide(e.answer, 300), beantwortetAm: german(e.answeredAt) } : {}) })), offeneFragen: all.filter(isOpenQuestion).slice(0, 5).map(e => hide(e.text, 300)) };
};
const draftKey = (input, style) => hashOf(DRAFT_VERSION + style + JSON.stringify(input));
const parseDraft = d => { try { const x = JSON.parse(d.draft || 'null'); return x && typeof x === 'object' ? x : null; } catch { return null; } };
