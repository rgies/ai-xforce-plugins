// Ergebnis der Prüfung. Eine Störung löscht nie das bekannte Konto; ein anderes Konto ersetzt es samt Seite.
const s = settingsOf(rows('Read Settings')), kinds = $('Requests').all().map(x => x.json.kind), all = $('Ask LinkedIn').all().map(x => x.json), of = k => all[kinds.indexOf(k)], me = of('profile'), b = me?.body ?? {}, now = new Date().toISOString();
const pid = String(b.sub ?? b.id ?? ''), ok = Number(me?.statusCode) === 200 && /^[A-Za-z0-9_-]{3,60}$/.test(pid);
if (!ok) return [{ json: { id: s.id, ok: false, row: { status: 'failed', statusText: reason(me), checkedAt: now, connectedAt: s.connectedAt ?? '', personUrn: s.personUrn ?? '', personName: s.personName ?? '', orgUrn: s.orgUrn ?? '', orgName: s.orgName ?? '', pages: s.pages ?? '[]', stats: s.stats ?? '' } } }];
const named = v => typeof v === 'string' ? v : v?.localized ? Object.values(v.localized)[0] : '', name = line(b.name || [b.localizedFirstName ?? named(b.firstName), b.localizedLastName ?? named(b.lastName)].filter(Boolean).join(' '), 120);
const asked = $('Pages').all().map(x => x.json).filter(x => x.write), names = $('Page Names').isExecuted ? $('Page Names').all().map(x => x.json) : [], pages = asked.map((x, n) => ({ urn: 'urn:li:organization:' + x.id, name: line(names[n]?.body?.localizedName, 120) || 'Seite ' + x.id }));
const personUrn = 'urn:li:person:' + pid, full = s.mode === 'community', readable = Number(of('pages')?.statusCode) === 200;
// „none“ ist die bewusste Wahl ohne Seite. Ist die Liste gerade nicht lesbar, bleibt alles, wie es ist.
const known = !full ? [] : readable ? pages : json(s.pages, []), page = s.orgUrn === 'none' ? null : known.find(x => x.urn === s.orgUrn) ?? (known.length === 1 ? known[0] : null);
const st = Number(of('stats')?.statusCode ?? 0), stats = !full ? 'no' : st === 200 ? 'ok' : st === 403 ? 'no' : s.stats || '';
// n8n merkt sich, wann der Zugang zuletzt geändert wurde; bei LinkedIn ist das die Anmeldung.
const list = $('List Access').first().json, mine = Number(list.statusCode) === 200 ? (list.body?.data ?? []).find(c => c.id === '{{PLUGIN_CREDENTIAL:LinkedIn}}') : null;
return [{ json: { id: s.id, ok: true, row: { status: 'ok', statusText: '', checkedAt: now, connectedAt: String(mine?.updatedAt ?? s.connectedAt ?? ''), personUrn, personName: name || 'Profil', orgUrn: s.orgUrn === 'none' && full ? 'none' : page?.urn ?? '', orgName: page?.name ?? '', pages: JSON.stringify(known), stats } } }];
