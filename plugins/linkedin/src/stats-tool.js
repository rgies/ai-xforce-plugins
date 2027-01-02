// LinkedIn_Stats_Read: nur gespeicherte eigene Zahlen, kein Abruf bei LinkedIn, keine Personen.
const i = $('Start').first().json, x = i.xforce, s = settingsOf(rows('Read Settings')), no = error => [{ json: { ok: false, error } }], DAY = 86400000, now = Date.now();
if (!x || typeof x !== 'object' || x.version !== 1) return no('Kein gültiger Laufkontext.');
if (x.external) return no('Kennzahlen gibt es nur in internen Aufträgen.');
const int = (v, d, max) => { const n = Math.floor(Number(v)); return n >= 1 ? Math.min(n, max) : d; }, days = int(i.days, 30, 365), limit = int(i.limit, 10, 25), KEYS = METRICS.map(m => m[0]), target = { profil: 'person', unternehmensseite: 'organization' }[String(i.channel ?? '').trim().toLowerCase()];
const FORMAT = p => ({ image: 'Bild', document: 'Karussell' })[p.media] ?? 'Text', history = new Map(); for (const m of rows('Read Metrics')) { const k = Number(m.postId); if (!history.has(k)) history.set(k, []); history.get(k).push(m); }
const all = rows('Read Posts').filter(p => p.status === 'published' && (!target || p.target === target)).sort((a, c) => String(c.publishedAt).localeCompare(String(a.publishedAt))), live = all.filter(p => now - Date.parse(p.publishedAt) <= days * DAY);
// Was lief gut, was nicht: das letzte Jahr, unabhängig von days. Die Auswahl trifft Code, damit das Modell nicht aus Einzelwerten rät. Unter zehn Beiträgen entfällt sie.
const compare = t => {
  const list = mature(all, t).filter(p => now - Date.parse(p.publishedAt) <= 365 * DAY), mid = usual(all, t); if (list.length < 10 || !mid) return [];
  const by = f => list.slice().sort((a, c) => f(c) - f(a)), top = by(p => p.impressions).slice(0, 3), low = by(p => -p.impressions).slice(0, 3), talk = by(interactions).filter(p => interactions(p) > 0 && !top.includes(p) && !low.includes(p)).slice(0, 2);
  const brief = p => ({ published: local(p.publishedAt).day, format: FORMAT(p), text: cut(line(p.text, 400), 160), impressions: p.impressions, timesUsual: Math.round(p.impressions / mid * 10) / 10, ...(has(p.reactions) ? { reactions: p.reactions } : {}), ...(has(p.comments) ? { comments: p.comments } : {}) });
  return [{ target: TARGET[t], posts: list.length, usualImpressions: mid, mostViewed: top.map(brief), mostInteraction: talk.map(brief), leastViewed: low.map(brief) }];
};
const one = p => {
  const list = (history.get(Number(p.id)) ?? []).sort((a, c) => a.day.localeCompare(c.day)), last = list[list.length - 1], base = last && list.filter(m => Date.parse(m.day) <= Date.parse(last.day) - 7 * DAY).pop();
  return { post: Number(p.id), target: TARGET[p.target], published: local(p.publishedAt), format: FORMAT(p), text: cut(line(p.text, 400), 240), url: postUrl(p), ...(last ? { asOf: last.day, ...Object.fromEntries(KEYS.filter(k => has(p[k])).map(k => [k, p[k]])), interactionRate: rate(p) } : { asOf: null }),
    ...(base ? { last7Days: Object.fromEntries(['impressions', 'reactions', 'comments'].filter(k => has(last[k]) && has(base[k])).map(k => [k, last[k] - base[k]])) } : {}) };
};
const best = ['person', 'organization'].flatMap(compare), measured = live.filter(p => p.metricsAt), total = Object.fromEntries(KEYS.filter(k => k !== 'reached' && measured.some(p => has(p[k]))).map(k => [k, measured.reduce((t, p) => t + (has(p[k]) ? p[k] : 0), 0)])), prof = json(s.profile, null);
return [{ json: { ok: true, days, posts: live.length, withNumbers: measured.length, updatedAt: s.syncAt || null, total: { ...total, interactionRate: rate(total) }, ...(prof && target !== 'organization' ? { wholeProfileLast28Days: { note: 'alle Beiträge des Profils, auch von Hand geschriebene', impressions: prof.impressions, reached: prof.reached, reactions: prof.reactions, comments: prof.comments } } : {}), list: live.slice(0, limit).map(one), ...(best.length ? { lastYear: best } : {}),
  note: (s.stats === 'ok' ? '' : 'Die LinkedIn-App darf noch keine Kennzahlen lesen (Einrichtungsseite). ') + 'reached je Beitrag nicht addieren: dieselbe Person kann mehrere Beiträge sehen. Fehlende Werte sind unbekannt, nicht null. interactionRate = (Reaktionen + Kommentare + Reposts + Gespeichert) je Aufruf in Prozent.' + (best.length ? ' lastYear ist Anregung, kein Beweis: wenige Beiträge, Zeitpunkt und Zufall wirken mit.' : '') } }];
