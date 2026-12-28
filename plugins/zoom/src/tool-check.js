// Direkt vor dem Schreiben bei Zoom nachsehen: richtiges Meeting, noch nicht begonnen, Anmeldung eingeschaltet?
const p = $('Plan').first().json, r = $input.first().json, m = r.body ?? {};
const no = error => [{ json: { route: 'respond', result: { ok: false, meetingId: p.meetingId, error } } }];
// Anlegen: erst fragen, ob die Anmeldung gilt. Scheitert schon das, ist sicher nichts angelegt.
if (p.action === 'create') return good(r) ? [{ json: { ...p, route: 'create', url: p.target } }] : [{ json: { route: 'respond', result: { ok: false, error: reason(r) + '. Es wurde nichts angelegt.' } } }];
if (!good(r)) return no(reason(r) + '.');
if (!same(m.topic, p.meeting)) return no('Das Meeting ' + p.meetingId + ' heißt „' + line(m.topic, 200) + '“, nicht „' + p.meeting + '“. Es wurde nichts geändert.');
const begin = Date.parse(m.start_time ?? ''), minutes = Number(m.duration) || 60, over = !Number.isNaN(begin) && ![3, 8].includes(Number(m.type)) && begin + minutes * 60000 < Date.now();
if (over) return no('Das Meeting ist schon vorbei.');
if (p.action === 'register') {
  if (!needsRegistration(m)) return no('Dieses Meeting hat keine Anmeldung. Gästen den Link aus read schicken oder ein neues Meeting mit registration anlegen.');
  return [{ json: { ...p, route: 'register', title: line(m.topic, 200) } }];
}
if (m.status === 'started') return no('Das Meeting läuft gerade.');
const now = { title: line(m.topic, 200), startAt: Number.isNaN(begin) ? '' : new Date(begin).toISOString(), duration: minutes, registration: needsRegistration(m) ? 'yes' : 'no', createdBy: p.own.createdBy ?? '' };
if (p.action === 'cancel') return [{ json: { route: 'cancel', action: 'cancel', meetingId: p.meetingId, url: p.url + '?cancel_meeting_reminder=true', id: Number(p.own.id), row: { meetingId: p.meetingId, ...now, status: 'cancelled' } } }];
return [{ json: { route: 'change', action: 'update', meetingId: p.meetingId, url: p.url, body: p.body, id: Number(p.own.id),
  row: { meetingId: p.meetingId, ...now, ...(p.body.topic ? { title: p.body.topic } : {}), ...(p.body.start_time ? { startAt: new Date(p.body.start_time).toISOString() } : {}), ...(p.body.duration ? { duration: p.body.duration } : {}), status: 'active' } } }];
