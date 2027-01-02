// Heute dran (Plugin crm): wann ein laufender Vorgang wieder dran ist und warum. Feste Regeln, kein Sprachmodell; Seite und Entwürfe nutzen dieselben.
const OWN_DAYS = 2, PAY_DAYS = 30, REST_DAYS = 90, SYNC_AUTHOR = 'E-Mail-Abgleich';
const daysSince = d => Math.max(0, Math.round((Date.parse(today) - Date.parse(d)) / 86400000));
const ago = d => { const n = daysSince(d); return n === 1 ? 'seit gestern' : 'seit ' + n + ' Tagen'; };
/** Richtung einer vom Abgleich eingetragenen E-Mail; alles andere hat keine. */
const mailWay = e => e?.author === SYNC_AUTHOR ? (String(e.source).match(/^E-Mail vom \S+ (von|an) /) ?? [])[1] ?? '' : '';
// LinkedIn: Das CRM kennt nur die Benachrichtigungen im Postfach. Menschen kennenlernen ist Sache des Plugins LinkedIn.
const REPLY_STEP = /^Auf (?:Kommentar|Nachricht) bei LinkedIn antworten/;
/** Benachrichtigung aus dem Postfach: Kommentar oder Nachricht, mit Adresse. */
const noticeOf = e => { const m = e?.kind === 'LinkedIn' && e.author === SYNC_AUTHOR ? String(e.source).match(/^LinkedIn (Kommentar|Nachricht): ?(https:\/\/www\.linkedin\.com\/\S+)?/) : null; return m ? { mode: m[1] === 'Kommentar' ? 'antwort' : 'post', url: m[2] ?? '' } : null; };
const LINKEDIN_REASON = { antwort: 'Hat deinen LinkedIn-Beitrag kommentiert', post: 'Hat dir bei LinkedIn geschrieben' };
/** `checkedDay`: Tag des letzten Abgleichs, '' ohne verbundenes Postfach. Kleinerer `rank` steht weiter oben. */
const agendaOf = (state, d, checkedDay = '') => {
  const told = state.entriesOf(d.id).filter(e => !isLog(e) && !isOpenQuestion(e) && e.date && e.date <= today), last = told[0], step = stepOf(d), stepDay = step.slice(0, 10) || last?.date || today, limit = Date.parse(step) + 600000;
  // Neu ist, was nach dem letzten Schritt dazukam; zehn Minuten Spielraum, weil Vorgang und Eintrag nacheinander gespeichert werden.
  // Die eigene E-Mail zählt mit, solange ihr nicht schon auf Antwort wartet: Wer außerhalb des CRM geantwortet hat, muss hier nichts abhaken.
  // Eine LinkedIn-Benachrichtigung schreibt nur der Abgleich, auch Tage später: Hier zählt allein, wann sie eingetragen wurde.
  // Nachgetragenes aus älteren E-Mails ist nie neu.
  const news = told.find(e => { if (e.author === IMPORT_AUTHOR) return false; if (noticeOf(e)) { const at = Date.parse(e.createdAt), from = Date.parse(step); return Number.isFinite(at) && Number.isFinite(from) ? at > from : e.date > stepDay; } const on = e.kind === 'Frage' ? e.answeredAt : e.date, at = Date.parse(e.kind === 'Frage' ? e.updatedAt : e.createdAt); return (mailWay(e) !== 'an' || !waits(d.nextStep)) && !(e.kind === 'Frage' && e.answeredBy === SYNC_AUTHOR) && !!on && on >= stepDay && (Number.isFinite(at) && Number.isFinite(limit) ? at > limit : on > stepDay); });
  if (noticeOf(news)) { const n = noticeOf(news); return { kind: 'linkedin', ...n, rank: 1, due: today, reason: LINKEDIN_REASON[n.mode], tone: 'warn', news }; }
  if (news) return { kind: 'news', rank: 2, due: today, reason: 'Was ist als Nächstes zu tun?', news };
  // Abgegeben: nichts zu tun, bis das Ergebnis da ist.
  if (isHanded(d)) return { kind: 'handed', rank: 9, due: '9999-12-31', reason: '' };
  if (d.mailedAt && checkedDay > d.mailedAt && !told.some(e => mailWay(e) === 'an' && e.date >= d.mailedAt)) return { kind: 'sent', rank: 1, due: today, reason: 'Gesendet? Im Postfach nicht gefunden', tone: 'warn' };
  if (d.stage === 'Abgerechnet' && !d.nextStep) { const since = (state.entriesOf(d.id).find(e => e.kind === STAGE_CHANGE && /→ Abgerechnet$/.test(e.text)) ?? last)?.date || stepDay; return { kind: 'pay', rank: 4, due: d.dueDate || addDays(since, PAY_DAYS), reason: 'Zahlung offen ' + ago(since) }; }
  if (!d.nextStep) return { kind: 'none', rank: 3, due: d.dueDate || stepDay, reason: 'Was ist als Nächstes zu tun?' };
  const waiting = waits(d.nextStep), touch = [stepDay, last?.date ?? ''].sort().at(-1), due = d.dueDate || (waiting ? addDays(touch, FOLLOW_UP_DAYS) : addDays(stepDay, OWN_DAYS));
  if (!waiting && mailWay(last) === 'von') return { kind: 'todo', rank: 0, due, reason: daysSince(last.date) ? 'Wartet ' + ago(last.date) + ' auf Antwort' : 'Wartet auf deine Antwort', tone: 'warn' };
  // Die abgenommene E-Mail eines KI-Mitarbeiters ist noch nicht verschickt: ganz nach oben, sonst sucht man sie.
  if (!waiting && isGroundwork(last)) return { kind: 'todo', rank: -1, due, reason: line(last.author, 60) + ' hat die E-Mail vorbereitet, noch nicht verschickt', tone: 'warn' };
  // Eine vertagte Benachrichtigung kommt als solche wieder.
  const late = REPLY_STEP.test(d.nextStep) ? told.find(noticeOf) : null;
  if (late) { const n = noticeOf(late); return { kind: 'linkedin', ...n, rank: 3, due, reason: LINKEDIN_REASON[n.mode], news: late }; }
  if (waiting) return { kind: 'todo', rank: 3, due, reason: 'Keine Antwort ' + ago(last?.date || stepDay) };
  if (d.dueDate) return { kind: 'todo', rank: 1, due, reason: d.dueDate < today ? 'Fällig ' + ago(d.dueDate) : 'Heute', ...(d.dueDate < today ? { tone: 'warn' } : {}) };
  return { kind: 'todo', rank: 3, due, reason: daysSince(stepDay) ? 'Offen ' + ago(stepDay) : 'Offen' };
};
/** Alle laufenden Vorgänge mit Wiedervorlage, die dringendsten zuerst; ohne die Vorgeschichte aus älteren E-Mails. */
const agenda = (state, checkedDay) => state.deals.filter(d => !isClosed(d) && !isImported(state, d)).map(d => ({ d, ...agendaOf(state, d, checkedDay) })).sort((a, b) => a.rank - b.rank || a.due.localeCompare(b.due) || Number(a.d.id) - Number(b.d.id));

// Entwürfe: was das Modell sieht und woran Seite und Lauf erkennen, ob ein Entwurf noch passt.
const DRAFT_VERSION = 2, STYLE = 'Freundlich, klar und persönlich. Kurze Sätze. Gruß „Viele Grüße“.';
const draftsOn = (set, boxes) => set?.drafts ? set.drafts === 'on' : briefOn(set, boxes);
const styleOf = set => block(set?.style, 600) || STYLE;
const DRAFT_KINDS = ['todo', 'news', 'none', 'linkedin'];
const LINKEDIN_FORM = { antwort: 'antwort auf kommentar', post: 'antwort auf nachricht' };
/** Den Wortlaut einer Nachricht schickt LinkedIn nicht mit: Dafür fügt der Benutzer den Text ein. */
const needsPaste = x => x.kind === 'linkedin' && (x.mode === 'post' || !/„/.test(x.news?.text ?? ''));
/** Diese Fälle klärt der Lauf selbst: Er setzt den nächsten Schritt, statt danach zu fragen. */
const SETTLE_KINDS = ['news', 'none'];
/** Ergebnis einer abgegebenen Aufgabe für eine E-Mail, die noch hinausgehen muss: Der Entwurf übernimmt es. */
const GROUNDWORK = 'Vorarbeit zu: ', isGroundwork = e => e?.kind === 'Notiz' && String(e.text).startsWith(GROUNDWORK);
/** Steht für diesen Vorgang gerade ein passender E-Mail-Entwurf da? */
const mailDraft = (state, d, set, boxes) => { const x = draftsOn(set, boxes) ? parseDraft(d) : null; return x?.art === 'mail' && draftKey(draftInput(state, d, 'todo'), styleOf(set)) === d.draftKey ? x : null; };
/** Eingabe ohne Adressen und Telefonnummern; ohne Vorgang mit Kontakt keine. */
const draftInput = (state, d, kind, x) => {
  const c = state.contactById.get(Number(d.contactId)), all = state.entriesOf(d.id).filter(e => !isLog(e));
  if (kind === 'linkedin') return { aufgabe: 'linkedin', form: LINKEDIN_FORM[x.mode] ?? '', person: [c?.name, c?.role, c?.company].filter(Boolean).join(', '), anrede: c?.salutation || '', kommentar: x.mode === 'antwort' ? hide(x.news?.text, 1500) : '', verlauf: all.filter(e => !isOpenQuestion(e) && e !== x.news).slice(0, 5).map(e => ({ datum: german(e.date), art: e.kind, text: hide(e.text, 300) })) };
  return { aufgabe: kind === 'todo' ? 'entwurf' : 'schritt', empfaenger: [c?.name, c?.role, c?.company].filter(Boolean).join(', '), anrede: c?.salutation || '', vorgang: { titel: d.title, stufe: d.stage, naechsterSchritt: hide(d.nextStep, 300), termin: german(d.dueDate) },
    verlauf: all.filter(e => !isOpenQuestion(e)).slice(0, 8).map((e, i) => ({ datum: german(e.date), art: e.kind, text: hide(e.text, !i && isGroundwork(e) ? 2500 : 400), ...(e.answer ? { antwort: hide(e.answer, 300), beantwortetAm: german(e.answeredAt) } : {}) })), offeneFragen: all.filter(isOpenQuestion).slice(0, 5).map(e => hide(e.text, 300)) };
};
const draftKey = (input, style) => hashOf(DRAFT_VERSION + style + JSON.stringify(input));
const parseDraft = d => { try { const x = JSON.parse(d.draft || 'null'); return x && typeof x === 'object' ? x : null; } catch { return null; } };
