// Zoom_Meeting: prüft Aufrufer und Angaben und wählt den Weg. Aufrufer und Herkunft stehen nur in xforce (Autonomy Gate).
const i = $('Start').first().json, x = i.xforce, s = settingsOf(rows('Read Settings')), saved = rows('Read Meetings');
const no = error => [{ json: { route: 'respond', result: { ok: false, error } } }];
if (!x || typeof x !== 'object' || x.version !== 1) return no('Kein gültiger Laufkontext.');
if (x.external) return no('Zoom-Meetings gibt es nur aus internen Aufträgen.');
if (!s.status || s.status === 'open') return no('Zoom ist noch nicht verbunden (Einstellungen → Plugins → Zoom).');
const action = String(i.action ?? '').trim().toLowerCase(), basic = s.licensed === 'no';
if (!['list', 'read', 'registrants', 'attendance', 'create', 'update', 'cancel', 'register'].includes(action)) return no('Unbekannte Aktion: list, read, registrants, attendance, create, update, cancel oder register.');
if (action === 'list') return [{ json: { route: 'get', action, past: i.past === true, url: API + '/users/me/meetings?page_size=100&type=' + (i.past === true ? 'previous_meetings' : 'upcoming') } }];

// Angaben zum Meeting (create und update).
const title = line(i.title, 201), agenda = String(i.agenda ?? '').replace(/\r\n?/g, '\n').trim(), duration = Number(i.duration ?? 0), given = String(i.start ?? '').trim();
let startAt = '';
if (action === 'create' || action === 'update') {
  if (title.length > 200) return no('title ist zu lang (höchstens 200 Zeichen).');
  if (agenda.length > 2000) return no('agenda hat ' + agenda.length + ' Zeichen, Zoom erlaubt 2000.');
  if (duration && !(Number.isInteger(duration) && duration >= 5 && duration <= 1440)) return no('duration ungültig: 5 bis 1440 Minuten.');
  if (given) {
    startAt = parseStart(given) ?? ''; if (!startAt) return no('start ungültig: JJJJ-MM-TT HH:MM in Ortszeit (' + zone() + ').');
    if (Date.parse(startAt) < Date.now() + 60000) return no('Der Beginn (' + german(startAt) + ') liegt in der Vergangenheit.');
    if (Date.parse(startAt) > Date.now() + 730 * 86400000) return no('Der Beginn liegt mehr als zwei Jahre voraus.');
  }
}
if (action === 'create') {
  if (!title) return no('title fehlt.'); if (!startAt) return no('start fehlt.');
  const registration = i.registration === true, minutes = duration || 60;
  if (registration && basic) return no('Eine Anmeldung bietet Zoom nur mit bezahlter Lizenz an, das verbundene Konto ist kostenlos. Ohne registration anlegen oder die Lizenz ändern lassen.');
  const twin = saved.find(m => m.status === 'active' && same(m.title, title) && m.startAt === startAt);
  if (twin) return no('Dieses Meeting ist schon angelegt (meetingId ' + twin.meetingId + '). Es wurde nichts angelegt.');
  // approval_type 0: Anmeldungen sofort bestätigt, 2: keine Anmeldung. Ohne die beiden E-Mail-Schalter bekäme ein Gast keinen Link.
  return [{ json: { route: 'check', action, basic, url: API + '/users/me', target: API + '/users/me/meetings', body: { topic: title, type: 2, start_time: utc(startAt), timezone: zone(), duration: minutes, ...(agenda ? { agenda } : {}),
    settings: registration ? { approval_type: 0, registrants_email_notification: true, registrants_confirmation_email: true } : { approval_type: 2 } },
    id: -1, row: { meetingId: '', title, startAt, duration: minutes, registration: registration ? 'yes' : 'no', createdBy: line(x.agentName, 120) || 'KI-Mitarbeiter', status: 'active' } } }];
}

const meetingId = String(i.meetingId ?? '').replace(/[\s-]/g, '');
if (!/^\d{9,12}$/.test(meetingId)) return no('meetingId fehlt oder ist ungültig (9 bis 12 Ziffern, aus list).');
const at = API + '/meetings/' + meetingId;
if (action === 'read') return [{ json: { route: 'get', action, url: at } }];
if (action === 'registrants') return [{ json: { route: 'get', action, meetingId, url: at + '/registrants?status=approved&page_size=300' } }];
if (action === 'attendance') return [{ json: { route: 'attendance', action, meetingId, host: String(s.email ?? '').toLowerCase(), url: API + '/past_meetings/' + meetingId + '/participants?page_size=300&include_fields=registrant_id', registrants: at + '/registrants?status=approved&page_size=300' } }];

// Ab hier nach außen: Der Titel gehört dazu, damit ein Mensch in der Freigabe sieht, worum es geht („Check Meeting“ vergleicht ihn).
const meeting = line(i.meeting, 200); if (!meeting) return no('meeting fehlt: den genauen Titel des Meetings angeben (aus list).');
const own = saved.find(m => m.meetingId === meetingId && m.status === 'active'), base = { route: 'check', action, meetingId, meeting, own: own ?? null, url: at };
if (action !== 'register' && !own) return no('Dieses Meeting hat AI-XForce nicht angelegt. Ich darf es weder ändern noch absagen.');
if (action === 'cancel') return [{ json: base }];
if (action === 'update') {
  if (!title && !startAt && !duration && !agenda) return no('Nichts zu ändern: title, start, duration oder agenda angeben.');
  return [{ json: { ...base, body: { ...(title ? { topic: title } : {}), ...(agenda ? { agenda } : {}), ...(duration ? { duration } : {}), ...(startAt ? { start_time: utc(startAt), timezone: zone() } : {}) } } }];
}
// register: je Zeile oder durch Semikolon getrennt „Vorname Nachname <E-Mail>“.
const guests = [], bad = [];
for (const raw of String(i.guests ?? '').split(/[\n;]+/).map(v => line(v, 300)).filter(Boolean)) {
  const mail = (/[^\s<>,()"']+@[^\s<>,()"']+/.exec(raw) ?? [''])[0], email = mail.toLowerCase(), name = line(raw.replace(mail, ' ').replace(/[<>,()"]/g, ' '), 120), parts = name.split(' ');
  if (!name || email.length > 128 || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email)) { bad.push(raw.slice(0, 80)); continue; }
  if (!guests.some(g => g.email === email)) guests.push({ email, name, first_name: parts[0].slice(0, 64), ...(parts.length > 1 ? { last_name: parts.slice(1).join(' ').slice(0, 64) } : {}) });
}
if (bad.length) return no('Diese Angaben in guests sind unvollständig: ' + bad.slice(0, 5).join(' | ') + '. Je Gast „Vorname Nachname <E-Mail>“. Es wurde niemand angemeldet.');
if (!guests.length) return no('guests fehlt: je Gast „Vorname Nachname <E-Mail>“, mehrere durch Semikolon getrennt.');
if (guests.length > 30) return no('Höchstens 30 Gäste je Aufruf, das sind ' + guests.length + '. Es wurde niemand angemeldet.');
const language = { de: 'de-DE', en: 'en-US' }[String(i.language ?? '').trim().toLowerCase() || 'de']; if (!language) return no('language ungültig: de oder en.');
return [{ json: { ...base, guests, language, registrants: at + '/registrants?status=approved&page_size=300' } }];
