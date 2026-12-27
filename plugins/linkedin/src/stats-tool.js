// LinkedIn_Stats_Read: nur gespeicherte eigene Zahlen, kein Abruf bei LinkedIn, keine Personen.
const i = $('Start').first().json, x = i.xforce, s = settingsOf(rows('Read Settings')), no = error => [{ json: { ok: false, error } }], DAY = 86400000, now = Date.now();
if (!x || typeof x !== 'object' || x.version !== 1) return no('Kein gültiger Laufkontext.');
if (x.external) return no('Kennzahlen gibt es nur in internen Aufträgen.');
const int = (v, d, max) => { const n = Math.floor(Number(v)); return n >= 1 ? Math.min(n, max) : d; }, days = int(i.days, 30, 365), limit = int(i.limit, 10, 25), KEYS = METRICS.map(m => m[0]), target = { profil: 'person', unternehmensseite: 'organization' }[String(i.channel ?? '').trim().toLowerCase()];
const history = new Map(); for (const m of rows('Read Metrics')) { const k = Number(m.postId); if (!history.has(k)) history.set(k, []); history.get(k).push(m); }
const live = rows('Read Posts').filter(p => p.status === 'published' && now - Date.parse(p.publishedAt) <= days * DAY && (!target || p.target === target)).sort((a, c) => String(c.publishedAt).localeCompare(String(a.publishedAt)));
const one = p => {
  const list = (history.get(Number(p.id)) ?? []).sort((a, c) => a.day.localeCompare(c.day)), last = list[list.length - 1], base = last && list.filter(m => Date.parse(m.day) <= Date.parse(last.day) - 7 * DAY).pop();
  return { post: Number(p.id), target: TARGET[p.target], published: local(p.publishedAt), format: { image: 'Bild', document: 'Karussell' }[p.media] ?? 'Text', text: cut(line(p.text, 400), 240), url: postUrl(p), ...(last ? { asOf: last.day, ...Object.fromEntries(KEYS.filter(k => has(p[k])).map(k => [k, p[k]])), interactionRate: rate(p) } : { asOf: null }),
    ...(base ? { last7Days: Object.fromEntries(['impressions', 'reactions', 'comments'].filter(k => has(last[k]) && has(base[k])).map(k => [k, last[k] - base[k]])) } : {}) };
};
const measured = live.filter(p => p.metricsAt), total = Object.fromEntries(KEYS.filter(k => k !== 'reached' && measured.some(p => has(p[k]))).map(k => [k, measured.reduce((t, p) => t + (has(p[k]) ? p[k] : 0), 0)])), prof = json(s.profile, null);
return [{ json: { ok: true, days, posts: live.length, withNumbers: measured.length, updatedAt: s.syncAt || null, total: { ...total, interactionRate: rate(total) }, ...(prof && target !== 'organization' ? { wholeProfileLast28Days: { note: 'alle Beiträge des Profils, auch von Hand geschriebene', impressions: prof.impressions, reached: prof.reached, reactions: prof.reactions, comments: prof.comments } } : {}), list: live.slice(0, limit).map(one),
  note: (s.stats === 'ok' ? '' : 'Die LinkedIn-App darf noch keine Kennzahlen lesen (Einrichtungsseite). ') + 'reached je Beitrag nicht addieren: dieselbe Person kann mehrere Beiträge sehen. Fehlende Werte sind unbekannt, nicht null. interactionRate = (Reaktionen + Kommentare + Reposts + Gespeichert) je Aufruf in Prozent.' } }];
