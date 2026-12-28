// Ergebnis der Prüfung. Eine Störung löscht nie das bekannte Konto.
const s = settingsOf(rows('Read Settings')), kinds = $('Requests').all().map(x => x.json.kind), all = $('Ask Zoom').all().map(x => x.json), of = k => all[kinds.indexOf(k)], me = of('user'), b = me?.body ?? {}, now = new Date().toISOString();
if (!good(me) || !b.id) return [{ json: { id: s.id, ok: false, row: { status: 'failed', statusText: reason(me), checkedAt: now, name: s.name ?? '', email: s.email ?? '', licensed: s.licensed ?? '', capacity: Number(s.capacity) || 0 } } }];
// type 1 = Basis (kostenlos), 2 = lizenziert. Alles andere hat keine Meeting-Lizenz.
const set = of('settings'), list = of('meetings'), seats = Number(set?.body?.feature?.meeting_capacity) || 0;
const trouble = [set, list].filter(r => !good(r)).map(reason);
return [{ json: { id: s.id, ok: !trouble.length, row: { status: trouble.length ? 'failed' : 'ok', statusText: [...new Set(trouble)].join('; '), checkedAt: now, name: line(b.display_name || [b.first_name, b.last_name].filter(Boolean).join(' '), 120) || 'Zoom-Konto', email: line(b.email, 200).toLowerCase(), licensed: Number(b.type) === 2 ? 'yes' : 'no', capacity: seats || Number(s.capacity) || 0 } } }];
