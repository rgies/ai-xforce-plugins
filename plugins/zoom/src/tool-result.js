// Antwort an den KI-Mitarbeiter: was wirklich passiert ist, nie mehr.
const plan = $('Plan').first().json, ran = n => $(n).isExecuted, out = result => [{ json: result }], no = (error, more = {}) => out({ ok: false, ...more, error });
if (plan.route === 'respond') return out(plan.result);
const DOUBT = 'Zoom hat nicht eindeutig geantwortet. Nicht wiederholen, sondern mit list und read nachsehen, was gilt.';

if (plan.route === 'get') {
  const r = $('Zoom Read').first().json, b = r.body ?? {}; if (!good(r)) return no(reason(r) + '.');
  if (plan.action === 'list') {
    const all = (b.meetings ?? []).map(m => ({ ...meetingOf(m), ...(plan.past ? {} : { link: m.join_url ?? '' }) })), list = plan.past ? all.sort((a, c) => String(c.start).localeCompare(String(a.start))) : all;
    return out({ ok: true, when: plan.past ? 'past' : 'upcoming', meetings: list.slice(0, 50), ...(list.length > 50 || b.next_page_token ? { truncated: true } : {}) });
  }
  if (plan.action === 'read') return out({ ok: true, ...meetingOf(b), agenda: line(b.agenda, 2000), link: b.join_url ?? '', registration: needsRegistration(b), ...(needsRegistration(b) ? { registrationLink: b.registration_url ?? '', hint: 'Gästen den registrationLink geben, nicht link.' } : {}) });
  const l = (b.registrants ?? []).map(g => ({ name: line([g.first_name, g.last_name].filter(Boolean).join(' '), 130), email: g.email ?? '', registeredAt: german(g.create_time) }));
  return out({ ok: true, meetingId: plan.meetingId, total: Number(b.total_records ?? l.length), registrants: l, ...(b.next_page_token ? { truncated: true } : {}) });
}

if (plan.route === 'attendance') {
  const r = $('Participants').first().json; if (!good(r)) return no(Number(r.body?.code) === 3001 || Number(r.statusCode) === 404 ? 'Zu diesem Meeting gibt es keine Teilnahme: Es hat noch nicht stattgefunden, läuft noch, oder die meetingId stimmt nicht.' : reason(r) + '.');
  const g = $('Registrants').first().json, listed = good(g) ? (g.body?.registrants ?? []) : null, key = v => line(v, 130).toLowerCase(), nameOf = x => line([x.first_name, x.last_name].filter(Boolean).join(' '), 130);
  // Wer kurz die Verbindung verliert, steht mehrfach in der Liste: je Person zusammenfassen. Nur Zeit im Meeting zählt, nicht im Warteraum.
  const people = new Map();
  for (const t of (r.body?.participants ?? []).filter(t => t.status !== 'in_waiting_room')) {
    const email = String(t.user_email ?? '').toLowerCase(); if (plan.host && email === plan.host) continue;
    const id = t.registrant_id || email || key(t.name) || t.user_id, e = people.get(id) ?? { name: line(t.name, 130), email, registrantId: t.registrant_id || '', seconds: 0 };
    e.seconds += Number(t.duration) || 0; e.email ||= email; people.set(id, e);
  }
  const came = [...people.values()], used = new Set();
  const match = x => came.find(e => !used.has(e) && e.registrantId && e.registrantId === x.id) ?? came.find(e => !used.has(e) && e.email && e.email === String(x.email ?? '').toLowerCase()) ?? came.find(e => !used.has(e) && key(e.name) === key(nameOf(x)));
  const absent = []; for (const x of listed ?? []) { const e = match(x); if (e) { used.add(e); e.email ||= String(x.email ?? '').toLowerCase(); e.registered = true; } else absent.push({ name: nameOf(x), email: x.email ?? '' }); }
  const partial = !!r.body?.next_page_token || !!g.body?.next_page_token;
  return out({ ok: true, meetingId: plan.meetingId, attended: came.sort((a, c) => c.seconds - a.seconds).map(e => ({ name: e.name, email: e.email, minutes: Math.round(e.seconds / 60), ...(listed?.length ? { registered: !!e.registered } : {}) })),
    ...(listed?.length ? { registeredTotal: Number(g.body.total_records ?? listed.length), absent } : {}), ...(partial ? { truncated: true } : {}),
    hint: (listed?.length ? 'Wer unter anderem Namen und ohne Anmeldelink beitrat, kann unter absent stehen.' : listed ? 'Ohne Anmeldung gibt es keine Liste der Fehlenden, E-Mail-Adressen fehlen dann oft.' : 'Die Anmeldeliste war nicht lesbar, wer gefehlt hat, ist deshalb offen.') + ' Dauer in Minuten; steht überall 0, in einigen Minuten erneut abrufen.' });
}

const c = $('Check Meeting').first().json, ids = { meetingId: plan.meetingId, title: c.row?.title ?? c.title };
if (c.route === 'respond') return out(c.result);
if (c.route === 'create') {
  const r = $('Zoom Create').first().json, b = r.body ?? {};
  if (unclear(r)) return no(DOUBT); if (!good(r)) return no(reason(r) + '. Es wurde nichts angelegt.');
  const reg = needsRegistration(b);
  return out({ ok: true, status: 'created', ...meetingOf(b), link: b.join_url ?? '', registration: reg, ...(reg ? { registrationLink: b.registration_url ?? '' } : {}),
    message: 'Angelegt für ' + german(b.start_time) + '. ' + (reg ? 'Gästen den registrationLink geben; ihren persönlichen Zugang schickt Zoom nach der Anmeldung.' : 'Eingeladen ist noch niemand.') + (plan.basic && Number(b.duration) > 40 ? ' Achtung: Das Zoom-Konto ist kostenlos, Zoom beendet das Meeting nach 40 Minuten.' : '') });
}
if (c.route === 'cancel') {
  const r = $('Zoom Cancel').first().json; if (unclear(r)) return no(DOUBT, ids); if (!good(r)) return no(reason(r) + '. Es wurde nichts abgesagt.', ids);
  return out({ ok: true, status: 'cancelled', ...ids, message: 'Abgesagt. ' + (c.row.registration === 'yes' ? 'Zoom informiert die angemeldeten Gäste per E-Mail.' : 'Zoom informiert niemanden; wer den Link hat, muss es von uns erfahren.') + ' Einen Kalendereintrag gesondert löschen.' });
}
if (c.route === 'change') {
  const r = $('Zoom Change').first().json; if (unclear(r)) return no(DOUBT, ids); if (!good(r)) return no(reason(r) + '. Es wurde nichts geändert.', ids);
  return out({ ok: true, status: 'updated', ...ids, start: isoLocal(c.row.startAt), startText: german(c.row.startAt), duration: c.row.duration, message: 'Geändert, der Link bleibt gleich. Auf eine E-Mail von Zoom an die Gäste nicht verlassen: Bei neuem Termin selbst informieren und den Kalendereintrag anpassen.' });
}
// register
const g = $('Guests').all().map(x => x.json); if (g[0]?.error) return no(g[0].error, ids);
const asked = g.filter(x => x.write), answers = ran('Zoom Register') ? $('Zoom Register').all().map(x => x.json) : [], state = asked.map((x, n) => ({ ...x, r: answers[n] })), who = x => ({ name: x.name, email: x.email });
const done = state.filter(x => good(x.r)), doubt = state.filter(x => !good(x.r) && unclear(x.r)), failed = state.filter(x => !good(x.r) && !unclear(x.r)), already = c.guests.filter(x => !asked.some(y => y.email === x.email));
return out({ ok: !doubt.length && !failed.length, status: failed.length || doubt.length ? (done.length ? 'partly' : 'failed') : 'registered', ...ids, registered: done.map(who), ...(already.length ? { alreadyRegistered: already.map(who) } : {}),
  ...(failed.length ? { failed: failed.map(x => ({ ...who(x), error: reason(x.r) })) } : {}), ...(doubt.length ? { unclear: doubt.map(who) } : {}),
  message: (done.length ? done.length + (done.length === 1 ? ' Gast' : ' Gäste') + ' angemeldet, Zoom schickt den persönlichen Zugang per E-Mail.' : 'Niemand neu angemeldet.') + (doubt.length ? ' Bei unclear zuerst mit registrants nachsehen, nicht blind wiederholen.' : '') });
